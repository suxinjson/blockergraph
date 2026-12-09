// teamwork-graph.js — persisted Cypher traversal of `blocks` edges.
//
// Status (2026-12-09): execution side implemented and unit-tested;
// registration is the remaining step. Persisted Cypher queries must be
// registered once against this app by a contributor (TWG Labs UI at
// https://teamwork-graph.atlassian.com/query-builder, or POST
// https://<site>.atlassian.net/gateway/api/twg/cypher-queries with
// { appId, name, cypher, paramsSchema }). Registration returns a queryKey;
// paste it into BLOCKS_QUERY_KEY below and redeploy — no other code change
// is needed. Until then BLOCKS_QUERY_KEY is empty and every caller falls
// back to Jira REST links, with the report `source` saying so.
//
// The traversal uses the canonical relationship
// `jira_work_item_blocks_jira_work_item`
// (developer.atlassian.com/platform/teamwork-graph/api-reference/
// relationship-types/jira-work-item-blocks-jira-work-item/).
// NOTE: the `key` property filter still needs validation at registration
// time (TWG Labs validates interactively); if `key` is not a Cypher
// property of JiraWorkItem, switch the anchor to `ari` and pass ARIs.

export const BLOCKS_CYPHER =
  'MATCH (blocker:JiraWorkItem)-[:jira_work_item_blocks_jira_work_item]->(blocked:JiraWorkItem) ' +
  'WHERE blocker.key IN $keys AND blocked.key IN $keys RETURN blocker, blocked';

export const BLOCKS_QUERY_NAME = 'blockergraph-blocks-edges';

export const BLOCKS_PARAMS_SCHEMA = [{ name: 'keys', type: 'JSON', required: true }];

// Filled in after registration (see header). Empty = not registered yet.
export const BLOCKS_QUERY_KEY = '';

const CUSTOM_QUERY = `
query blockergraph_blocks($queryKey: String!, $queryParams: CypherRequestParams, $after: String) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25, after: $after) {
    edges {
      node {
        columns {
          key
          value {
            __typename
            ... on CypherQueryResultNode {
              id
              data {
                __typename
                ... on JiraWorkItem { key }
              }
            }
          }
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

/** Parse one customQuery page into [{from, to}] blocker→blocked edges. */
export function parseBlockEdgesPage(json) {
  const conn = json?.data?.customQuery;
  if (!conn || !Array.isArray(conn.edges)) return null;
  const edges = [];
  for (const edge of conn.edges) {
    const cols = edge?.node?.columns || [];
    const byKey = {};
    for (const col of cols) byKey[col.key] = col.value?.data?.key;
    if (byKey.blocker && byKey.blocked) edges.push({ from: byKey.blocker, to: byKey.blocked });
  }
  return { edges, pageInfo: conn.pageInfo || {} };
}

/**
 * Fetch blocks edges among `keys` from Teamwork Graph.
 * Returns an array of {from, to} (possibly empty) when the Graph answered,
 * or null when unavailable (no query key registered, endpoint error,
 * malformed payload) — callers then keep REST links only. Never throws.
 */
export async function fetchGraphBlockEdges(requestTeamworkGraph, keys, queryKey = BLOCKS_QUERY_KEY) {
  if (!queryKey || typeof requestTeamworkGraph !== 'function' || !keys?.length) return null;
  try {
    const edges = [];
    let after;
    for (let page = 0; page < 20; page += 1) {
      const res = await requestTeamworkGraph(CUSTOM_QUERY, {
        queryKey,
        queryParams: { keys },
        ...(after ? { after } : {}),
      });
      const json = typeof res?.json === 'function' ? await res.json() : res;
      if (json?.errors?.length) return null;
      const parsed = parseBlockEdgesPage(json);
      if (!parsed) return null;
      edges.push(...parsed.edges);
      if (!parsed.pageInfo.hasNextPage || !parsed.pageInfo.endCursor) break;
      after = parsed.pageInfo.endCursor;
    }
    return edges;
  } catch {
    return null;
  }
}

/**
 * Union Graph edges into engine issues' links (mutates copies, returns new
 * array). Existing REST links are kept; Graph-only edges are added in both
 * directions so the engine sees the same shape either way.
 */
export function mergeGraphEdges(issues, edges) {
  if (!edges?.length) return issues;
  const byKey = new Map(issues.map((i) => [i.key, { ...i, links: [...(i.links || [])] }]));
  const has = (issue, type, otherKey) =>
    issue.links.some((l) => l.type === type && l.otherKey === otherKey);
  for (const { from, to } of edges) {
    const blocker = byKey.get(from);
    const blocked = byKey.get(to);
    if (!blocker || !blocked) continue;
    if (!has(blocker, 'blocks', to)) blocker.links.push({ type: 'blocks', otherKey: to });
    if (!has(blocked, 'is blocked by', from)) {
      blocked.links.push({ type: 'is blocked by', otherKey: from });
    }
  }
  return [...byKey.values()];
}
