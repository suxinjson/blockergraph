import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseBlockEdgesPage,
  fetchGraphBlockEdges,
  mergeGraphEdges,
} from '../src/teamwork-graph.js';

function page(rows, pageInfo = { hasNextPage: false }) {
  return {
    data: {
      customQuery: {
        edges: rows.map(([blocker, blocked]) => ({
          node: {
            columns: [
              { key: 'blocker', value: { data: { key: blocker } } },
              { key: 'blocked', value: { data: { key: blocked } } },
            ],
          },
        })),
        pageInfo,
      },
    },
  };
}

test('parseBlockEdgesPage extracts blocker→blocked pairs', () => {
  const parsed = parseBlockEdgesPage(page([['PAY-1', 'PAY-2'], ['PAY-2', 'PAY-3']]));
  assert.deepEqual(parsed.edges, [
    { from: 'PAY-1', to: 'PAY-2' },
    { from: 'PAY-2', to: 'PAY-3' },
  ]);
  assert.equal(parseBlockEdgesPage({ data: {} }), null);
  assert.equal(parseBlockEdgesPage(null), null);
});

test('fetchGraphBlockEdges returns null until a query key is registered', async () => {
  let called = false;
  const fake = async () => { called = true; return page([]); };
  assert.equal(await fetchGraphBlockEdges(fake, ['PAY-1'], ''), null);
  assert.equal(called, false);
});

test('fetchGraphBlockEdges paginates and passes key + params', async () => {
  const calls = [];
  const fake = async (query, variables) => {
    calls.push(variables);
    return calls.length === 1
      ? page([['PAY-1', 'PAY-2']], { hasNextPage: true, endCursor: 'c1' })
      : page([['PAY-2', 'PAY-3']]);
  };
  const edges = await fetchGraphBlockEdges(fake, ['PAY-1', 'PAY-2', 'PAY-3'], 'qk-1');
  assert.deepEqual(edges, [{ from: 'PAY-1', to: 'PAY-2' }, { from: 'PAY-2', to: 'PAY-3' }]);
  assert.equal(calls[0].queryKey, 'qk-1');
  assert.deepEqual(calls[0].queryParams, { keys: ['PAY-1', 'PAY-2', 'PAY-3'] });
  assert.equal(calls[1].after, 'c1');
});

test('fetchGraphBlockEdges degrades to null on GraphQL errors', async () => {
  const fake = async () => ({ data: { customQuery: null }, errors: [{ message: 'nope' }] });
  assert.equal(await fetchGraphBlockEdges(fake, ['PAY-1'], 'qk-1'), null);
  const boom = async () => { throw new Error('down'); };
  assert.equal(await fetchGraphBlockEdges(boom, ['PAY-1'], 'qk-1'), null);
});

test('mergeGraphEdges unions Graph edges without duplicating REST links', () => {
  const issues = [
    { key: 'PAY-1', links: [{ type: 'blocks', otherKey: 'PAY-2' }] },
    { key: 'PAY-2', links: [{ type: 'is blocked by', otherKey: 'PAY-1' }] },
    { key: 'PAY-3', links: [] },
  ];
  const merged = mergeGraphEdges(issues, [
    { from: 'PAY-1', to: 'PAY-2' },
    { from: 'PAY-2', to: 'PAY-3' },
    { from: 'PAY-9', to: 'PAY-3' },
  ]);
  assert.equal(merged[0].links.length, 1);
  assert.deepEqual(merged[1].links, [
    { type: 'is blocked by', otherKey: 'PAY-1' },
    { type: 'blocks', otherKey: 'PAY-3' },
  ]);
  assert.deepEqual(merged[2].links, [{ type: 'is blocked by', otherKey: 'PAY-2' }]);
  assert.equal(issues[1].links.length, 1, 'input not mutated');
});
