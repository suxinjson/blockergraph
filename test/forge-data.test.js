import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  searchJql,
  missingLinkedKeys,
  fetchVersionIssues,
  probeTeamworkGraph,
  fetchGraphAssigneeLoad,
} from '../src/forge-data.js';

function rawIssue(key, { blocks = [], blockedBy = [], assignee = 'Alice Chen' } = {}) {
  return {
    key,
    fields: {
      summary: `Issue ${key}`,
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      assignee: { displayName: assignee },
      updated: '2026-12-01T00:00:00.000Z',
      priority: { name: 'High' },
      issuetype: { name: 'Task' },
      fixVersions: [{ name: 'v2.4' }],
      issuelinks: [
        ...blocks.map((k) => ({
          type: { name: 'Blocks' },
          outwardIssue: { key: k },
        })),
        ...blockedBy.map((k) => ({
          type: { name: 'Blocks' },
          inwardIssue: { key: k },
        })),
      ],
      labels: [],
    },
  };
}

const ok = (json) => ({ ok: true, status: 200, json: async () => json });

test('searchJql paginates with nextPageToken', async () => {
  const calls = [];
  const requestJira = async (path) => {
    calls.push(path);
    return calls.length === 1
      ? ok({ issues: [rawIssue('PAY-1')], nextPageToken: 'tok', isLast: false })
      : ok({ issues: [rawIssue('PAY-2')], isLast: true });
  };
  const issues = await searchJql(requestJira, 'project = "PAY"');
  assert.deepEqual(issues.map((i) => i.key), ['PAY-1', 'PAY-2']);
  assert.match(calls[1], /nextPageToken=tok/);
});

test('searchJql throws with status on HTTP error', async () => {
  const requestJira = async () => ({ ok: false, status: 403, json: async () => ({}) });
  await assert.rejects(() => searchJql(requestJira, 'project = "PAY"'), /HTTP 403/);
});

test('missingLinkedKeys finds referenced-but-absent keys', () => {
  const issues = [
    { key: 'PAY-1', links: [{ type: 'blocks', otherKey: 'PAY-2' }, { type: 'blocks', otherKey: 'PAY-9' }] },
    { key: 'PAY-2', links: [] },
  ];
  assert.deepEqual(missingLinkedKeys(issues), ['PAY-9']);
});

test('fetchVersionIssues expands linked issues outside the version', async () => {
  const requestJira = async (path) => {
    const jql = decodeURIComponent(new URLSearchParams(path.split('?')[1]).get('jql'));
    if (jql.includes('fixVersion')) {
      return ok({ issues: [rawIssue('PAY-2', { blockedBy: ['PAY-1'] })], isLast: true });
    }
    assert.match(jql, /key IN \("PAY-1"\)/);
    return ok({ issues: [rawIssue('PAY-1', { blocks: ['PAY-2'] })], isLast: true });
  };
  const issues = await fetchVersionIssues(requestJira, 'PAY', 'v2.4');
  assert.deepEqual(issues.map((i) => i.key).sort(), ['PAY-1', 'PAY-2']);
});

test('probeTeamworkGraph: true only on a real echo answer, never throws', async () => {
  assert.equal(await probeTeamworkGraph(async () => ok({ data: { echo: 'blockergraph' } })), true);
  assert.equal(await probeTeamworkGraph(async () => ok({ data: {} })), false);
  assert.equal(await probeTeamworkGraph(async () => { throw new Error('no scope'); }), false);
  assert.equal(await probeTeamworkGraph(undefined), false);
});

test('fetchGraphAssigneeLoad: curated query parses keys, fail-soft on error', async () => {
  const fake = async (q, vars) => {
    assert.match(q, /atlassianUserAssignedJiraWorkItems/);
    assert.equal(vars.userId, 'ari:cloud:identity::user/acc-1');
    return ok({ data: { atlassianUserAssignedJiraWorkItems: {
      edges: [{ node: { key: 'PLAT-1' } }, { node: { key: 'PLAT-2' } }],
      pageInfo: { hasNextPage: true },
    } } });
  };
  assert.deepEqual(await fetchGraphAssigneeLoad(fake, 'acc-1'),
    { count: 2, hasMore: true, keys: ['PLAT-1', 'PLAT-2'] });
  assert.equal(await fetchGraphAssigneeLoad(async () => { throw new Error('x'); }, 'acc-1'), null);
  assert.equal(await fetchGraphAssigneeLoad(fake, null), null);
});
