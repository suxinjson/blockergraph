// teamwork-graph-adapter.js — primary data channel (interface + mock).
//
// The Teamwork Graph is BlockerGraph's primary data source: curated GraphQL
// queries traverse work items, their links, assignees and linked Confluence
// pages in one pass. The real implementation must run inside Forge
// (api.asUser().requestTeamworkGraph(...) from @forge/api, or the same call
// via @forge/bridge from Custom UI) and therefore cannot run in this offline
// skeleton. What lives here instead:
//
//   1. TeamworkGraphAdapter      — the interface the resolver will implement
//                                  in stage 3 (throws until then, loudly).
//   2. mapGraphNode              — maps a curated-query work-item node into
//                                  engine format, so the stage-3 code only
//                                  has to fetch, not translate.
//   3. MockTeamworkGraphAdapter  — returns a local dataset through the same
//                                  interface, for offline dev and tests.
//
// Channel contract (both adapters, plus the Jira REST fallback):
//   fetchIssuesByVersion(projectKey, versionName) -> Promise<engine issue[]>
// The risk engine consumes whichever channel answered; if the Graph channel
// returns an empty set (the known silent-empty behaviour when graph scopes
// were not granted at install time), the resolver falls back to Jira REST.

export class TeamworkGraphAdapter {
  // eslint-disable-next-line no-unused-vars
  async fetchIssuesByVersion(projectKey, versionName) {
    throw new Error(
      'TeamworkGraphAdapter.fetchIssuesByVersion is not implemented in the offline skeleton. ' +
        'Stage 3 wires this to @forge/api requestTeamworkGraph curated queries inside Forge.',
    );
  }
}

/**
 * Map one Teamwork Graph work-item node (curated query shape, as documented
 * for the Preview API) into engine format. The node shape is a best-effort
 * mirror of the curated fields BlockerGraph requests:
 *   { key, summary, status: { name, category }, assignee: { name },
 *     updatedAt, priority, type, fixVersions: [name], epicKey,
 *     blocksKeys: [], blockedByKeys: [], hasLinkedPages: bool }
 * If the Preview API renames fields, only this function should need changes.
 */
export function mapGraphNode(node) {
  const links = [
    ...(node.blocksKeys || []).map((otherKey) => ({ type: 'blocks', otherKey })),
    ...(node.blockedByKeys || []).map((otherKey) => ({
      type: 'is blocked by',
      otherKey,
    })),
  ];
  return {
    key: node.key,
    summary: node.summary || '',
    status: node.status?.name || 'Unknown',
    statusCategory:
      node.status?.category === 'done'
        ? 'done'
        : node.status?.category === 'indeterminate'
          ? 'indeterminate'
          : 'todo',
    assignee: node.assignee?.name || null,
    updated: node.updatedAt || null,
    created: node.createdAt || null,
    priority: node.priority || 'Medium',
    issueType: node.type || 'Task',
    fixVersions: node.fixVersions || [],
    epicKey: node.epicKey || null,
    links,
    hasDocs: Boolean(node.hasLinkedPages),
    labels: node.labels || [],
  };
}

/** Offline stand-in: serves a fixed engine-format dataset via the interface. */
export class MockTeamworkGraphAdapter extends TeamworkGraphAdapter {
  constructor(dataset) {
    super();
    this.dataset = dataset;
  }

  async fetchIssuesByVersion(projectKey, versionName) {
    return structuredClone(
      this.dataset.filter(
        (issue) =>
          issue.key.startsWith(`${projectKey}-`) &&
          (versionName == null || issue.fixVersions.includes(versionName)),
      ),
    );
  }
}
