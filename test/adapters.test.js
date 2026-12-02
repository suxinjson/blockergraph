import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mapJiraIssue, mapJiraSearchResponse } from '../src/adapters/jira-rest-adapter.js';
import {
  TeamworkGraphAdapter,
  MockTeamworkGraphAdapter,
  mapGraphNode,
} from '../src/adapters/teamwork-graph-adapter.js';
import { analyzeRisks } from '../src/engine/risk-engine.js';
import { mockIssues, MOCK_NOW } from '../src/mock/demo-data.js';
import { jiraRawSample } from '../src/mock/jira-raw-sample.js';

test('jira adapter maps fields, status category and assignee', () => {
  const issue = mapJiraIssue(jiraRawSample.issues[0]);
  assert.equal(issue.key, 'PAY-2');
  assert.equal(issue.statusCategory, 'indeterminate');
  assert.equal(issue.assignee, 'Alice Chen');
  assert.deepEqual(issue.fixVersions, ['v2.4']);
  assert.equal(issue.epicKey, 'PAY-100');
});

test('jira adapter keeps only Blocks links, both directions', () => {
  const pay2 = mapJiraIssue(jiraRawSample.issues[0]);
  assert.deepEqual(pay2.links, [{ type: 'blocks', otherKey: 'PAY-3' }]); // "Relates" dropped
  const pay3 = mapJiraIssue(jiraRawSample.issues[1]);
  assert.deepEqual(pay3.links, [
    { type: 'blocks', otherKey: 'PAY-4' },
    { type: 'is blocked by', otherKey: 'PAY-2' },
  ]);
  assert.equal(pay3.statusCategory, 'todo'); // Jira "new" category maps to todo
});

test('jira adapter: unassigned issue and docKeys option', () => {
  const pay4 = mapJiraIssue(jiraRawSample.issues[2], { docKeys: new Set(['PAY-4']) });
  assert.equal(pay4.assignee, null);
  assert.equal(pay4.hasDocs, true);
  const pay4NoDocs = mapJiraIssue(jiraRawSample.issues[2], { docKeys: new Set() });
  assert.equal(pay4NoDocs.hasDocs, false);
});

test('jira search response feeds the engine end to end', () => {
  const issues = mapJiraSearchResponse(jiraRawSample);
  assert.equal(issues.length, 3);
  const report = analyzeRisks(issues, { now: MOCK_NOW });
  // PAY-2 → PAY-3 → PAY-4 is a chain of 3, and PAY-3 is 45 days stale.
  assert.ok(report.risks.some((r) => r.type === 'CRITICAL_PATH'));
  assert.ok(report.risks.some((r) => r.type === 'ZOMBIE_BLOCKER' && r.issueKeys[0] === 'PAY-3'));
});

test('graph node mapper produces engine format', () => {
  const issue = mapGraphNode({
    key: 'PAY-2',
    summary: 'Payment gateway integration',
    status: { name: 'In Progress', category: 'indeterminate' },
    assignee: { name: 'Alice Chen' },
    updatedAt: '2026-11-29T09:00:00.000Z',
    priority: 'High',
    type: 'Task',
    fixVersions: ['v2.4'],
    epicKey: 'PAY-100',
    blocksKeys: ['PAY-3'],
    blockedByKeys: ['PAY-1'],
    hasLinkedPages: true,
  });
  assert.equal(issue.statusCategory, 'indeterminate');
  assert.equal(issue.hasDocs, true);
  assert.deepEqual(issue.links, [
    { type: 'blocks', otherKey: 'PAY-3' },
    { type: 'is blocked by', otherKey: 'PAY-1' },
  ]);
});

test('mock graph adapter honours the channel contract (project + version filter)', async () => {
  const adapter = new MockTeamworkGraphAdapter(mockIssues);
  const v24 = await adapter.fetchIssuesByVersion('PAY', 'v2.4');
  assert.ok(v24.length > 0);
  assert.ok(v24.every((i) => i.fixVersions.includes('v2.4')));
  const none = await adapter.fetchIssuesByVersion('PAY', 'v9.9');
  assert.deepEqual(none, []);
  // Returned data is a copy: mutating it must not corrupt the dataset.
  v24[0].summary = 'mutated';
  const again = await adapter.fetchIssuesByVersion('PAY', 'v2.4');
  assert.notEqual(again[0].summary, 'mutated');
});

test('real graph adapter fails loudly until stage 3 wires it to Forge', async () => {
  const adapter = new TeamworkGraphAdapter();
  await assert.rejects(() => adapter.fetchIssuesByVersion('PAY', 'v2.4'), /not implemented/);
});
