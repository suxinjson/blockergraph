// demo-data.js — realistic mock dataset for offline development and tests.
//
// Story: team "PAY" is about to ship fixVersion v2.4 of a payments product.
// The dataset deliberately contains at least one instance of every risk the
// engine detects, plus distractors that must NOT be flagged:
//
//   * Critical path .... PAY-1 → PAY-2 → PAY-3 → PAY-4 → PAY-5 → PAY-6 (6 issues)
//   * Bottleneck ....... Alice Chen owns PAY-2, PAY-5, PAY-8, PAY-11 — blocking
//                        issues on three different chains, 6 downstream issues
//   * Zombie blockers .. PAY-3 (45 days stale) and PAY-13 (37 days stale)
//   * Missing docs ..... PAY-3, PAY-4, PAY-6 are key issues with no linked page
//   * Distractors ...... PAY-15 is Done (its edge to PAY-16 must not extend any
//                        chain); PAY-17 has no docs but is not a key issue, so
//                        it must not be flagged; Bob Li owns only one blocking
//                        issue, so he must not be flagged as a bottleneck.
//
// All timestamps are relative to MOCK_NOW so tests are reproducible.

export const MOCK_NOW = '2026-12-02T00:00:00.000Z';
export const MOCK_PROJECT = 'PAY';
export const MOCK_VERSION = 'v2.4';

const blocks = (otherKey) => ({ type: 'blocks', otherKey });
const blockedBy = (otherKey) => ({ type: 'is blocked by', otherKey });

function issue(key, summary, status, statusCategory, assignee, updated, opts = {}) {
  return {
    key,
    summary,
    status,
    statusCategory,
    assignee,
    updated,
    created: opts.created || '2026-10-05T09:00:00.000Z',
    priority: opts.priority || 'Medium',
    issueType: opts.issueType || 'Task',
    fixVersions: opts.fixVersions || ['v2.4'],
    epicKey: opts.epicKey ?? null,
    links: opts.links || [],
    hasDocs: opts.hasDocs ?? true,
    labels: opts.labels || [],
  };
}

export const mockIssues = [
  // ── Epic ────────────────────────────────────────────────────────────────
  issue('PAY-100', 'Payments v2.4 launch', 'In Progress', 'indeterminate', 'Bob Li',
    '2026-11-30T10:00:00.000Z', { issueType: 'Epic', priority: 'High' }),

  // ── Chain A: the critical path (6 issues) ───────────────────────────────
  issue('PAY-1', 'Set up payments DB schema', 'In Progress', 'indeterminate', 'Bob Li',
    '2026-11-30T09:00:00.000Z', { priority: 'High', epicKey: 'PAY-100', links: [blocks('PAY-2')] }),
  issue('PAY-2', 'Payment gateway integration', 'In Progress', 'indeterminate', 'Alice Chen',
    '2026-11-29T09:00:00.000Z', { priority: 'High', epicKey: 'PAY-100', links: [blocks('PAY-3')] }),
  // PAY-3: zombie (45 days stale) AND on the critical path AND no docs.
  issue('PAY-3', 'Fraud check service hookup', 'To Do', 'todo', 'Carol Wang',
    '2026-10-17T09:00:00.000Z', { priority: 'High', epicKey: 'PAY-100', hasDocs: false, links: [blocks('PAY-4')] }),
  issue('PAY-4', 'Checkout flow rework', 'To Do', 'todo', 'Dave Kim',
    '2026-11-28T09:00:00.000Z', { priority: 'High', epicKey: 'PAY-100', hasDocs: false, links: [blocks('PAY-5')] }),
  issue('PAY-5', 'Refund path implementation', 'To Do', 'todo', 'Alice Chen',
    '2026-11-27T09:00:00.000Z', { epicKey: 'PAY-100', links: [blocks('PAY-6')] }),
  issue('PAY-6', 'Release hardening and rollout', 'To Do', 'todo', 'Erin Zhao',
    '2026-11-26T09:00:00.000Z', { priority: 'High', epicKey: 'PAY-100', hasDocs: false }),

  // ── Chain B: inventory (3 issues) ───────────────────────────────────────
  issue('PAY-7', 'Inventory sync API', 'In Progress', 'indeterminate', 'Frank Liu',
    '2026-11-30T08:00:00.000Z', { links: [blocks('PAY-8')] }),
  issue('PAY-8', 'Stock reservation logic', 'In Progress', 'indeterminate', 'Alice Chen',
    '2026-11-25T09:00:00.000Z', { links: [blocks('PAY-9')] }),
  issue('PAY-9', 'Admin stock dashboard', 'To Do', 'todo', 'Frank Liu',
    '2026-11-24T09:00:00.000Z'),

  // ── Chain C: SSO migration (3 issues) ───────────────────────────────────
  issue('PAY-10', 'SSO provider migration', 'In Progress', 'indeterminate', 'Grace Sun',
    '2026-11-29T08:00:00.000Z', { links: [blocks('PAY-11')] }),
  issue('PAY-11', 'Session token refresh', 'To Do', 'todo', 'Alice Chen',
    '2026-11-23T09:00:00.000Z', { links: [blocks('PAY-12')] }),
  issue('PAY-12', 'Login page copy update', 'To Do', 'todo', 'Heidi Wu',
    '2026-11-22T09:00:00.000Z'),

  // ── Zombie chain D ──────────────────────────────────────────────────────
  // PAY-13: zombie (37 days stale) but has docs — zombie only, not missing-docs.
  issue('PAY-13', 'Legacy webhook retirement', 'To Do', 'todo', 'Ivan Petrov',
    '2026-10-25T09:00:00.000Z', { links: [blocks('PAY-14')] }),
  // PAY-14 also exercises the "is blocked by" link direction (same edge, deduped).
  issue('PAY-14', 'Email template refresh', 'To Do', 'todo', 'Judy Ma',
    '2026-11-28T08:00:00.000Z', { links: [blockedBy('PAY-13')] }),

  // ── Done blocker (distractor) ───────────────────────────────────────────
  issue('PAY-15', 'Migrate CI to new runner', 'Done', 'done', 'Bob Li',
    '2026-11-20T09:00:00.000Z', { links: [blocks('PAY-16')] }),
  issue('PAY-16', 'Pipeline badge for README', 'To Do', 'todo', 'Karl Deng',
    '2026-11-27T08:00:00.000Z'),

  // ── Standalone issues (distractors / filler) ────────────────────────────
  // PAY-17: no docs, but blocks nothing and is not on the critical path → must NOT be flagged.
  issue('PAY-17', 'Improve search relevance', 'In Progress', 'indeterminate', 'Mallory Zhou',
    '2026-11-29T07:00:00.000Z', { priority: 'High', fixVersions: ['v2.5'], hasDocs: false }),
  issue('PAY-18', 'Fix CSV export encoding', 'In Review', 'indeterminate', 'Bob Li',
    '2026-11-30T07:00:00.000Z', { fixVersions: ['v2.5'] }),
  issue('PAY-19', 'Crash on empty cart', 'To Do', 'todo', 'Carol Wang',
    '2026-11-28T07:00:00.000Z', { issueType: 'Bug', priority: 'Highest', fixVersions: ['v2.5'] }),
  issue('PAY-20', 'Load test checkout endpoint', 'Done', 'done', 'Dave Kim',
    '2026-11-15T09:00:00.000Z'),
  issue('PAY-21', 'Audit log retention policy', 'Done', 'done', 'Erin Zhao',
    '2026-11-10T09:00:00.000Z', { hasDocs: false }),
  issue('PAY-22', 'Dark mode for settings', 'To Do', 'todo', 'Erin Zhao',
    '2026-11-26T07:00:00.000Z', { fixVersions: ['v2.5'] }),
  issue('PAY-23', 'API rate limit headers', 'In Progress', 'indeterminate', 'Frank Liu',
    '2026-11-29T06:00:00.000Z', { fixVersions: ['v2.5'] }),
  issue('PAY-24', 'Onboarding email sequence', 'To Do', 'todo', 'Grace Sun',
    '2026-11-25T07:00:00.000Z', { fixVersions: ['v2.5'] }),
];
