// risk-engine.js — deterministic, explainable release-risk rules.
//
// No LLM, no randomness, no platform calls: the same input always yields the
// same report, and every risk carries a human-readable `explanation` stating
// exactly which rule fired and on what evidence. This is deliberate — judges
// (and release managers) can audit every line of the report.
//
// Four risk types:
//   CRITICAL_PATH          — the longest chain of unfinished blocking issues
//   SINGLE_POINT_BOTTLENECK— one person whose unfinished work holds up many chains
//   ZOMBIE_BLOCKER         — a stale (long-unupdated) issue that still blocks others
//   MISSING_DOCS           — a key issue (on the critical path or blocking others)
//                            with no linked documentation page

import {
  buildBlockingGraph,
  findLongestChain,
  downstreamImpact,
  upstreamBlockers,
  isDone,
} from './graph.js';

export const RISK_TYPES = {
  CRITICAL_PATH: 'CRITICAL_PATH',
  BOTTLENECK: 'SINGLE_POINT_BOTTLENECK',
  ZOMBIE: 'ZOMBIE_BLOCKER',
  MISSING_DOCS: 'MISSING_DOCS',
};

export const DEFAULT_CONFIG = {
  /** An unfinished blocker untouched for longer than this is a zombie. */
  zombieDays: 14,
  /** Minimum chain length (issues) for the critical-path risk to fire. */
  longChainMinLength: 3,
  /** Bottleneck rule: at least this many unfinished blocking issues owned… */
  bottleneckMinBlockingIssues: 2,
  /** …holding up at least this many distinct downstream unfinished issues. */
  bottleneckMinDownstream: 3,
};

const SEVERITY_WEIGHT = { critical: 25, high: 15, medium: 8, low: 3 };
const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };
const DAY_MS = 86_400_000;

/**
 * Analyse a set of engine-format issues and return a full risk report:
 * { generatedAt, issueCount, openCount, criticalPath, risks, score, counts }
 * Pass `options.now` (ISO string or Date) to make the output reproducible.
 */
export function analyzeRisks(issues, options = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...options };
  const now = cfg.now ? new Date(cfg.now) : new Date();
  const { byKey, blocks } = buildBlockingGraph(issues);
  const chain = findLongestChain(issues);
  const chainSet = new Set(chain);
  const impacts = new Map(issues.map((i) => [i.key, downstreamImpact(issues, i.key)]));
  const openDirectBlocked = (key) =>
    (blocks.get(key) || []).filter((k) => byKey.has(k) && !isDone(byKey.get(k)));

  const risks = [];

  // ── 1. Critical path: longest chain of unfinished blockers ───────────────
  if (chain.length >= cfg.longChainMinLength) {
    risks.push({
      type: RISK_TYPES.CRITICAL_PATH,
      severity: chain.length >= 5 ? 'critical' : 'high',
      title: `Critical blocking chain of ${chain.length} issues`,
      issueKeys: [...chain],
      details: { chain: [...chain], chainLength: chain.length },
      explanation:
        `Longest open blocking chain: ${chain.join(' → ')}. ` +
        `All ${chain.length} issues are unfinished, so any slip at the head of the chain ` +
        `pushes every downstream issue — and the release that depends on them — with it.`,
    });
  }

  // ── 2. Single-person bottleneck ──────────────────────────────────────────
  const blockingByAssignee = new Map();
  for (const issue of issues) {
    if (isDone(issue) || !issue.assignee) continue;
    if (openDirectBlocked(issue.key).length === 0) continue;
    if (!blockingByAssignee.has(issue.assignee)) blockingByAssignee.set(issue.assignee, []);
    blockingByAssignee.get(issue.assignee).push(issue.key);
  }
  for (const [assignee, ownedKeys] of [...blockingByAssignee.entries()].sort()) {
    const owned = [...ownedKeys].sort();
    const downstream = new Set();
    for (const key of owned) {
      for (const d of impacts.get(key).openTransitive) downstream.add(d);
    }
    const onChain = owned.filter((k) => chainSet.has(k));
    const holdsManyChains =
      owned.length >= cfg.bottleneckMinBlockingIssues &&
      downstream.size >= cfg.bottleneckMinDownstream;
    if (holdsManyChains || onChain.length >= 2) {
      risks.push({
        type: RISK_TYPES.BOTTLENECK,
        severity: downstream.size >= 5 ? 'critical' : 'high',
        title: `${assignee} is a single point of failure`,
        issueKeys: owned,
        details: {
          assignee,
          blockingIssues: owned,
          downstreamCount: downstream.size,
          downstreamKeys: [...downstream].sort(),
          onCriticalPath: onChain,
        },
        explanation:
          `${assignee} owns ${owned.length} unfinished blocking issues (${owned.join(', ')}), ` +
          `which together hold up ${downstream.size} downstream unfinished issues ` +
          `(${[...downstream].sort().join(', ')}). ` +
          (onChain.length > 0
            ? `${onChain.length} of them sit on the critical path (${onChain.join(', ')}). `
            : '') +
          `If ${assignee} is unavailable or overloaded, all of these chains stall at once.`,
      });
    }
  }

  // ── 3. Zombie blockers: stale, unfinished, and still blocking others ────
  for (const issue of [...issues].sort((a, b) => a.key.localeCompare(b.key))) {
    if (isDone(issue)) continue;
    const blockedKeys = openDirectBlocked(issue.key);
    if (blockedKeys.length === 0) continue;
    const daysStale = Math.floor((now - new Date(issue.updated)) / DAY_MS);
    if (daysStale > cfg.zombieDays) {
      risks.push({
        type: RISK_TYPES.ZOMBIE,
        severity: daysStale >= 30 ? 'high' : 'medium',
        title: `${issue.key} has blocked others for ${daysStale} days without an update`,
        issueKeys: [issue.key],
        details: { daysStale, blockedKeys, lastUpdated: issue.updated },
        explanation:
          `${issue.key} ("${issue.summary}") is unfinished and has not been updated for ` +
          `${daysStale} days (threshold: ${cfg.zombieDays}), yet it still blocks ` +
          `${blockedKeys.join(', ')}. Stale blockers are the most common cause of ` +
          `surprise release slips because nobody is actively working them.`,
      });
    }
  }

  // ── 4. Key issues with no linked documentation ───────────────────────────
  for (const issue of [...issues].sort((a, b) => a.key.localeCompare(b.key))) {
    if (isDone(issue) || issue.hasDocs !== false) continue;
    const blockedKeys = openDirectBlocked(issue.key);
    const onChain = chainSet.has(issue.key);
    if (!onChain && blockedKeys.length === 0) continue; // not a "key" issue
    const reasons = [];
    if (onChain) reasons.push('it sits on the critical blocking path');
    if (blockedKeys.length > 0)
      reasons.push(`it blocks ${blockedKeys.join(', ')}`);
    risks.push({
      type: RISK_TYPES.MISSING_DOCS,
      severity: onChain ? 'high' : 'medium',
      title: `${issue.key} is a key issue with no linked documentation`,
      issueKeys: [issue.key],
      details: { onCriticalPath: onChain, blockedKeys },
      explanation:
        `${issue.key} ("${issue.summary}") has no linked Confluence page, and it matters ` +
        `because ${reasons.join(' and ')}. Whoever picks it up has no written context ` +
        `for decisions already made, which slows the whole chain.`,
    });
  }

  // ── Deterministic ordering + explainable score ───────────────────────────
  risks.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      a.type.localeCompare(b.type) ||
      a.issueKeys[0].localeCompare(b.issueKeys[0]),
  );
  const rawScore = risks.reduce((sum, r) => sum + SEVERITY_WEIGHT[r.severity], 0);
  const value = Math.min(100, rawScore);
  const level = value >= 60 ? 'critical' : value >= 35 ? 'high' : value >= 15 ? 'medium' : 'low';
  const counts = {};
  for (const r of risks) counts[r.type] = (counts[r.type] || 0) + 1;

  return {
    generatedAt: now.toISOString(),
    issueCount: issues.length,
    openCount: issues.filter((i) => !isDone(i)).length,
    criticalPath: chain,
    risks,
    score: {
      value,
      level,
      method:
        'Sum of severity weights (critical=25, high=15, medium=8, low=3) over all risks, capped at 100.',
    },
    counts,
  };
}

/**
 * Per-issue view used by the Jira Issue Panel and the Rovo "issue impact"
 * action: what blocks this issue, what it holds up, and which risks name it.
 */
export function analyzeIssueImpact(issues, key, options = {}) {
  const byKey = new Map(issues.map((i) => [i.key, i]));
  const issue = byKey.get(key);
  if (!issue) return null;
  const report = analyzeRisks(issues, options);
  return {
    issue,
    upstream: upstreamBlockers(issues, key),
    downstream: downstreamImpact(issues, key),
    risks: report.risks.filter((r) => r.issueKeys.includes(key)),
  };
}
