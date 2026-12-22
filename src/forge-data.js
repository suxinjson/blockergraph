// forge-data.js — live data fetching for the Forge resolver / Rovo actions.
//
// Pure with respect to Forge: the caller injects `requestJira(path)` (which
// returns a fetch-like Response) and optionally `requestTeamworkGraph(query)`.
// src/index.js wires those to @forge/api; tests inject fakes. All mapping to
// engine format goes through src/adapters/jira-rest-adapter.js.
//
// Data strategy (honest version, 2026-12-09):
//   - The blocking graph itself is built from Jira REST issue links — that is
//     the only channel that returns `blocks` edges today. The curated
//     Teamwork Graph catalog has no issue-to-issue link traversal field
//     (checked against the catalog 2026-12-09), so the Graph channel is used
//     as a connectivity/scope probe (echo) plus, when it answers, recorded in
//     the report's `source` — it is NOT silently presented as the graph
//     source. Persisted Cypher registration is the path to a real Graph
//     traversal and needs a registered app + site (deploy session).
//   - If no project/version is supplied (global page first open, Rovo asking
//     vaguely), we do NOT invent a report: callers fall back to the labelled
//     demo dataset so the UI renders, with source saying so.

import { mapJiraSearchResponse } from './adapters/jira-rest-adapter.js';

export const ISSUE_FIELDS =
  'summary,status,assignee,updated,created,priority,issuetype,fixVersions,parent,issuelinks,labels,project';

const MAX_ISSUES = 500;

function jqlString(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export async function searchJql(requestJira, jql, { max = MAX_ISSUES } = {}) {
  const issues = [];
  let nextPageToken;
  while (issues.length < max) {
    const params = new URLSearchParams({
      jql,
      fields: ISSUE_FIELDS,
      maxResults: String(Math.min(100, max - issues.length)),
    });
    if (nextPageToken) params.set('nextPageToken', nextPageToken);
    const res = await requestJira(`/rest/api/3/search/jql?${params}`);
    if (!res.ok) {
      throw new Error(`Jira search failed: HTTP ${res.status} for JQL ${jql}`);
    }
    const json = await res.json();
    issues.push(...(json.issues || []));
    nextPageToken = json.nextPageToken;
    if (!nextPageToken || json.isLast) break;
  }
  return issues;
}

/** Keys referenced by Blocks links but not present in the fetched set. */
export function missingLinkedKeys(engineIssues) {
  const present = new Set(engineIssues.map((i) => i.key));
  const missing = new Set();
  for (const issue of engineIssues) {
    for (const link of issue.links || []) {
      if (!present.has(link.otherKey)) missing.add(link.otherKey);
    }
  }
  return [...missing].sort();
}

async function expandLinked(requestJira, engineIssues, rounds = 2) {
  let all = engineIssues;
  for (let round = 0; round < rounds; round += 1) {
    const missing = missingLinkedKeys(all).slice(0, 200);
    if (!missing.length || all.length >= MAX_ISSUES) break;
    const raw = await searchJql(
      requestJira,
      `key IN (${missing.map(jqlString).join(',')})`,
      { max: MAX_ISSUES - all.length },
    );
    if (!raw.length) break;
    all = [...all, ...mapJiraSearchResponse({ issues: raw })];
  }
  return all;
}

/** All issues in a fixVersion plus their linked blockers/blocked (2 rounds). */
export async function fetchVersionIssues(requestJira, projectKey, version) {
  const raw = await searchJql(
    requestJira,
    `project = ${jqlString(projectKey)} AND fixVersion = ${jqlString(version)} ORDER BY key ASC`,
  );
  return expandLinked(requestJira, mapJiraSearchResponse({ issues: raw }));
}

/** One issue plus its blocking neighbourhood (BFS over Blocks links). */
export async function fetchIssueGraph(requestJira, issueKey) {
  const raw = await searchJql(requestJira, `key = ${jqlString(issueKey)}`, { max: 1 });
  if (!raw.length) return [];
  return expandLinked(requestJira, mapJiraSearchResponse({ issues: raw }), 3);
}

/** All open blocking-relevant issues assigned to / in a project (person load). */
export async function fetchProjectIssues(requestJira, projectKey) {
  const raw = await searchJql(
    requestJira,
    `project = ${jqlString(projectKey)} AND statusCategory != Done ORDER BY updated ASC`,
  );
  return expandLinked(requestJira, mapJiraSearchResponse({ issues: raw }), 1);
}

/**
 * Teamwork Graph connectivity probe. Returns true only when the Graph
 * endpoint actually answers the documented echo query; any error, missing
 * scope (silent-empty) or malformed payload returns false. Never throws —
 * the report must degrade to REST, never blank.
 */
export async function probeTeamworkGraph(requestTeamworkGraph) {
  if (typeof requestTeamworkGraph !== 'function') return false;
  try {
    const res = await requestTeamworkGraph(
      'query blockergraph_echo { echo(myString: "blockergraph") }',
    );
    const json = typeof res?.json === 'function' ? await res.json() : res;
    return json?.data?.echo === 'blockergraph';
  } catch {
    return false;
  }
}

/**
 * Curated Teamwork Graph query (no registration needed): work items
 * assigned to a user, via the official `atlassianUserAssignedJiraWorkItems`
 * field. Used to enrich the risk report with Graph context — how much
 * other work the busiest blocker owner carries. Fail-soft: returns null on
 * any error/missing scope, never throws.
 */
export async function fetchGraphAssigneeLoad(requestTeamworkGraph, accountId) {
  if (typeof requestTeamworkGraph !== 'function' || !accountId) return null;
  try {
    const res = await requestTeamworkGraph(
      `query blockergraph_assignee_load($userId: ID!) {
         atlassianUserAssignedJiraWorkItems(userId: $userId, first: 25) {
           edges { node { __typename ... on JiraWorkItem { key } } }
           pageInfo { hasNextPage }
         }
       }`,
      { userId: `ari:cloud:identity::user/${accountId}` },
    );
    const json = typeof res?.json === 'function' ? await res.json() : res;
    if (json?.errors?.length) return null;
    const conn = json?.data?.atlassianUserAssignedJiraWorkItems;
    if (!conn || !Array.isArray(conn.edges)) return null;
    const keys = conn.edges.map((e) => e?.node?.key).filter(Boolean);
    return { count: keys.length, hasMore: Boolean(conn.pageInfo?.hasNextPage), keys };
  } catch {
    return null;
  }
}
