// index.js — Forge entry points: Custom UI resolver + Rovo action handlers.
//
// Wired 2026-12-09 (deploy-prep session). Live data comes from Jira REST via
// @forge/api asUser (see src/forge-data.js for why REST builds the blocking
// graph today and what the Teamwork Graph channel does/doesn't do yet).
// When no project/version is known, or Jira returns nothing for it, the
// labelled demo dataset is served instead so the UI always renders — the
// `source` field says exactly which happened; demo numbers are never
// presented as a live report.

import ResolverModule from '@forge/resolver';
import apiModule, { assumeTrustedRoute } from '@forge/api';
import { pickDefault } from './interop.js';

// @forge/* are CJS with exports.default; under Forge's webpack bundling a
// plain default import binds to the namespace object, not the class/client
// (2026-12-09: "out_namespaceObject is not a constructor" killed every
// resolver invoke). Unwrap defensively — see src/interop.js.
const Resolver = pickDefault(ResolverModule, (c) => typeof c === 'function');
const api = pickDefault(apiModule, (c) => typeof c?.asUser === 'function');
const trustedRoute =
  assumeTrustedRoute ?? apiModule?.assumeTrustedRoute ?? apiModule?.default?.assumeTrustedRoute;

import { analyzeRisks, analyzeIssueImpact } from './engine/risk-engine.js';
import { buildBlockingGraph, downstreamImpact } from './engine/graph.js';
import {
  fetchVersionIssues,
  fetchIssueGraph,
  fetchProjectIssues,
  probeTeamworkGraph,
  fetchGraphAssigneeLoad,
} from './forge-data.js';
import { fetchGraphBlockEdges, mergeGraphEdges } from './teamwork-graph.js';
import { mockIssues, MOCK_PROJECT, MOCK_VERSION } from './mock/demo-data.js';

// Paths are built internally (JQL values escaped in forge-data.js, query
// string via URLSearchParams), so assumeTrustedRoute is safe here. The
// route`` tag must NOT be used with a whole path interpolated: it rejects
// parameters containing "/" or "?" as path manipulation.
const requestJira = (path) => api.asUser().requestJira(trustedRoute(path));
const requestTeamworkGraph = (query, variables) =>
  api.asUser().requestTeamworkGraph(query, variables);

function graphIssuesOf(issues) {
  const { blocks, blockedBy } = buildBlockingGraph(issues);
  const keys = new Set([...blocks.keys(), ...blockedBy.keys()]);
  return issues.filter((i) => keys.has(i.key));
}

function demoVersionData(reason) {
  const issues = mockIssues.filter(
    (i) => i.key.startsWith(`${MOCK_PROJECT}-`) && i.fixVersions.includes(MOCK_VERSION),
  );
  return {
    project: MOCK_PROJECT,
    version: MOCK_VERSION,
    source: `demo dataset (${reason}) — enter a project key and fixVersion for a live report`,
    demo: true,
    issues: graphIssuesOf(issues),
    report: analyzeRisks(issues),
  };
}

export async function getVersionRisk({ projectKey, version } = {}) {
  if (!projectKey || !version) return demoVersionData('no project/version selected');
  const [fetched, graphOk] = await Promise.all([
    fetchVersionIssues(requestJira, projectKey, version),
    probeTeamworkGraph(requestTeamworkGraph),
  ]);
  if (!fetched.length) {
    return demoVersionData(`no Jira issues found for ${projectKey} ${version}`);
  }
  // Persisted Cypher traversal (src/teamwork-graph.js): when the query is
  // registered, Graph `blocks` edges are unioned with REST links; until
  // then this returns null and REST links alone build the graph.
  const graphEdges = await fetchGraphBlockEdges(
    requestTeamworkGraph,
    fetched.map((i) => i.key),
  );
  const issues = mergeGraphEdges(fetched, graphEdges);
  // Curated Teamwork Graph context (no registration needed): how much
  // assigned work the busiest blocker owner carries, per the Graph.
  const blockerOwners = issues.filter(
    (i) => i.assigneeAccountId && (i.links || []).some((l) => l.type === 'blocks'),
  );
  const graphLoad = blockerOwners.length
    ? await fetchGraphAssigneeLoad(requestTeamworkGraph, blockerOwners[0].assigneeAccountId)
    : null;
  const graphContext = graphLoad
    ? `; Teamwork Graph curated query: blocker owner ${blockerOwners[0].assignee} ` +
      `has ${graphLoad.count}${graphLoad.hasMore ? '+' : ''} assigned work items in the Graph`
    : '';
  return {
    project: projectKey,
    version,
    source: graphEdges
      ? `live Jira issue links + Teamwork Graph persisted Cypher traversal (${graphEdges.length} blocks edges)`
      : graphOk
        ? `live Jira issue links (Teamwork Graph endpoint reachable; persisted Cypher traversal pending registration)${graphContext}`
        : 'live Jira issue links (Teamwork Graph not answering — scopes not granted or Preview unavailable)',
    demo: false,
    issues: graphIssuesOf(issues),
    report: analyzeRisks(issues),
  };
}

export async function getIssueImpact({ issueKey } = {}) {
  if (!issueKey) return { error: 'issueKey is required' };
  const issues = await fetchIssueGraph(requestJira, issueKey);
  const impact = analyzeIssueImpact(issues, issueKey);
  if (!impact) {
    const demo = analyzeIssueImpact(mockIssues, issueKey);
    if (demo) return { ...demo, demo: true, source: 'demo dataset' };
    return { error: `Issue ${issueKey} not found or not visible to you.` };
  }
  return { ...impact, demo: false, source: 'live Jira issue links' };
}

export async function getPersonLoad({ projectKey, person } = {}) {
  if (!projectKey || !person) return { error: 'projectKey and person are required' };
  let issues = await fetchProjectIssues(requestJira, projectKey);
  let demo = false;
  if (!issues.length && projectKey === MOCK_PROJECT) {
    issues = mockIssues;
    demo = true;
  }
  const mine = issues.filter(
    (i) => i.assignee === person && i.statusCategory !== 'done',
  );
  const blocking = mine
    .map((i) => ({ key: i.key, summary: i.summary, downstream: downstreamImpact(issues, i.key) }))
    .filter((i) => i.downstream.openTransitive.length > 0);
  const heldUp = new Set(blocking.flatMap((i) => i.downstream.openTransitive));
  return {
    person,
    project: projectKey,
    demo,
    openIssues: mine.length,
    blockingIssues: blocking,
    downstreamHeldUp: heldUp.size,
    summary:
      `${person} owns ${mine.length} open issue(s) in ${projectKey}; ` +
      `${blocking.length} of them block other open work, holding up ` +
      `${heldUp.size} downstream issue(s) in total.`,
  };
}

// ── Custom UI resolver ──────────────────────────────────────────────────────
const resolver = new Resolver();
resolver.define('getVersionRisk', async ({ payload }) => getVersionRisk(payload || {}));
resolver.define('getIssueImpact', async ({ payload, context }) =>
  getIssueImpact({
    issueKey: payload?.issueKey || context?.extension?.issue?.key,
  }),
);
resolver.define('getPersonLoad', async ({ payload }) => getPersonLoad(payload || {}));
export const handler = resolver.getDefinitions();

// ── Rovo actions (direct named exports; never throw, return {error}) ───────
async function asAction(fn, payload) {
  try {
    const result = await fn(payload || {});
    return result?.error ? result : { found: true, ...result };
  } catch (e) {
    return { error: `BlockerGraph could not compute that: ${e.message}` };
  }
}

export const versionRiskAction = (payload) =>
  asAction(async (p) => {
    const data = await getVersionRisk(p);
    return {
      project: data.project,
      version: data.version,
      demo: data.demo,
      source: data.source,
      score: data.report.score,
      criticalPath: data.report.criticalPath,
      risks: data.report.risks.map((r) => ({
        type: r.type,
        severity: r.severity,
        title: r.title,
        issueKeys: r.issueKeys,
        explanation: r.explanation,
      })),
    };
  }, payload);

export const issueImpactAction = (payload) => asAction(getIssueImpact, payload);
export const personLoadAction = (payload) => asAction(getPersonLoad, payload);
