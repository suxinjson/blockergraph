// jira-rest-adapter.js — fallback data channel.
//
// Maps raw Jira REST API issue JSON (as returned by
// GET /rest/api/3/search/jql or /rest/api/3/issue/{key}) into the
// platform-independent engine issue format used by src/engine/.
//
// This adapter is the DEGRADATION PATH for BlockerGraph: the primary data
// source is the Teamwork Graph (see teamwork-graph-adapter.js), but Graph
// queries silently return empty results when the installing admin has not
// granted the graph scopes. When that happens the app falls back to plain
// Jira REST issue links and builds exactly the same graph locally, so the
// risk report is never empty just because a scope is missing.
//
// No network calls live here — functions are pure mappings, unit-testable
// offline. The Forge resolver (stage 3) will do the actual fetching with
// @forge/api and pass the JSON through these mappers.
//
// Known limitation: the Jira REST issue payload does not say whether an
// issue has linked Confluence pages (those are remote links, a separate
// endpoint). Callers that know the doc-linked keys (e.g. from the Graph
// channel or the remote-links endpoint) pass them via options.docKeys;
// otherwise `hasDocs` falls back to a `hasConfluenceLink` hint field if the
// caller attached one, and defaults to false.

const STATUS_CATEGORY_BY_NAME = {
  'to do': 'todo',
  'new': 'todo',
  'open': 'todo',
  'in progress': 'indeterminate',
  'in review': 'indeterminate',
  'in development': 'indeterminate',
  'done': 'done',
  'closed': 'done',
  'resolved': 'done',
};

function mapStatusCategory(fields) {
  const key = fields.status?.statusCategory?.key;
  if (key === 'done' || key === 'indeterminate' || key === 'new') {
    return key === 'new' ? 'todo' : key;
  }
  const byName = STATUS_CATEGORY_BY_NAME[(fields.status?.name || '').toLowerCase()];
  return byName || 'todo';
}

function mapLinks(fields) {
  const links = [];
  for (const link of fields.issuelinks || []) {
    // Only the Blocks relation feeds the blocking graph. Jira represents it
    // as type.name === 'Blocks' with outward = "blocks", inward = "is blocked by".
    if ((link.type?.name || '').toLowerCase() !== 'blocks') continue;
    if (link.outwardIssue?.key) {
      links.push({ type: 'blocks', otherKey: link.outwardIssue.key });
    }
    if (link.inwardIssue?.key) {
      links.push({ type: 'is blocked by', otherKey: link.inwardIssue.key });
    }
  }
  return links;
}

function mapEpicKey(fields) {
  // Modern Jira: the epic is the parent when the parent is an Epic.
  if (fields.parent?.key && fields.parent?.fields?.issuetype?.name === 'Epic') {
    return fields.parent.key;
  }
  // Legacy custom field, when the caller includes it in the fields list.
  if (typeof fields.epicKey === 'string') return fields.epicKey;
  return null;
}

/**
 * Map one raw Jira issue to engine format.
 * options.docKeys: optional Set<string> of issue keys known to have at
 * least one linked Confluence page.
 */
export function mapJiraIssue(raw, options = {}) {
  const fields = raw.fields || {};
  const hasDocs = options.docKeys
    ? options.docKeys.has(raw.key)
    : Boolean(fields.hasConfluenceLink);
  return {
    key: raw.key,
    summary: fields.summary || '',
    status: fields.status?.name || 'Unknown',
    statusCategory: mapStatusCategory(fields),
    assignee: fields.assignee?.displayName || null,
    assigneeAccountId: fields.assignee?.accountId || null,
    updated: fields.updated || null,
    created: fields.created || null,
    priority: fields.priority?.name || 'Medium',
    issueType: fields.issuetype?.name || 'Task',
    fixVersions: (fields.fixVersions || []).map((v) => v.name),
    epicKey: mapEpicKey(fields),
    links: mapLinks(fields),
    hasDocs,
    labels: fields.labels || [],
  };
}

/** Map a Jira search response ({ issues: [...] }) to engine issues. */
export function mapJiraSearchResponse(json, options = {}) {
  return (json.issues || []).map((raw) => mapJiraIssue(raw, options));
}
