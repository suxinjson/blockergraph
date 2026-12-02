import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildBlockingGraph,
  findLongestChain,
  downstreamImpact,
  upstreamBlockers,
} from '../src/engine/graph.js';
import { mockIssues } from '../src/mock/demo-data.js';

test('critical path is the 6-issue chain A', () => {
  const chain = findLongestChain(mockIssues);
  assert.deepEqual(chain, ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4', 'PAY-5', 'PAY-6']);
});

test('done issues never appear on the critical path', () => {
  const chain = findLongestChain(mockIssues);
  assert.ok(!chain.includes('PAY-15'), 'done blocker PAY-15 must be excluded');
  assert.ok(!chain.includes('PAY-16'), 'PAY-16 is only blocked by a done issue');
});

test('graph dedupes the same edge expressed from both sides', () => {
  const { blocks, blockedBy } = buildBlockingGraph(mockIssues);
  assert.deepEqual(blocks.get('PAY-13'), ['PAY-14']);
  assert.deepEqual(blockedBy.get('PAY-14'), ['PAY-13']);
});

test('downstream impact of the chain head reaches the whole chain', () => {
  const impact = downstreamImpact(mockIssues, 'PAY-1');
  assert.deepEqual(impact.direct, ['PAY-2']);
  assert.deepEqual(impact.openTransitive, ['PAY-2', 'PAY-3', 'PAY-4', 'PAY-5', 'PAY-6']);
  assert.deepEqual(impact.versions, ['v2.4']);
  assert.deepEqual(impact.projects, ['PAY']);
});

test('upstream blockers of the chain tail reach back to the head', () => {
  const upstream = upstreamBlockers(mockIssues, 'PAY-6');
  assert.deepEqual(upstream.direct, ['PAY-5']);
  assert.deepEqual(upstream.openTransitive, ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4', 'PAY-5']);
});

test('longest chain is deterministic across runs', () => {
  assert.deepEqual(findLongestChain(mockIssues), findLongestChain(mockIssues));
});
