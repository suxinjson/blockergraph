import { test } from 'node:test';
import assert from 'node:assert/strict';

import { layoutGraph, edgePath } from '../src/ui/graph-layout.js';
import { buildBlockingGraph } from '../src/engine/graph.js';
import { mockIssues } from '../src/mock/demo-data.js';

function mockLayout() {
  const { blocks } = buildBlockingGraph(mockIssues);
  const keys = new Set([...blocks.keys(), ...[...blocks.values()].flat()]);
  const nodes = mockIssues.filter((i) => keys.has(i.key)).map((i) => ({ key: i.key }));
  const edges = [...blocks.entries()].flatMap(([from, tos]) => tos.map((to) => ({ from, to })));
  return layoutGraph(nodes, edges, {
    criticalPath: ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4', 'PAY-5', 'PAY-6'],
  });
}

test('critical path nodes advance one layer per step', () => {
  const layout = mockLayout();
  const layerOf = Object.fromEntries(layout.nodes.map((n) => [n.key, n.layer]));
  assert.deepEqual(
    ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4', 'PAY-5', 'PAY-6'].map((k) => layerOf[k]),
    [0, 1, 2, 3, 4, 5],
  );
});

test('every edge points to a strictly later layer', () => {
  const layout = mockLayout();
  for (const e of layout.edges) assert.ok(e.toNode.layer > e.fromNode.layer, `${e.from}->${e.to}`);
});

test('critical edges are flagged, others are not', () => {
  const layout = mockLayout();
  const crit = layout.edges.filter((e) => e.critical).map((e) => `${e.from}>${e.to}`);
  assert.deepEqual(crit.sort(), ['PAY-1>PAY-2', 'PAY-2>PAY-3', 'PAY-3>PAY-4', 'PAY-4>PAY-5', 'PAY-5>PAY-6']);
});

test('no two nodes overlap and layout is deterministic', () => {
  const a = mockLayout();
  const b = mockLayout();
  assert.deepEqual(a.nodes.map((n) => [n.key, n.x, n.y]), b.nodes.map((n) => [n.key, n.x, n.y]));
  const boxes = a.nodes.map((n) => [n.x, n.y, n.x + n.width, n.y + n.height]);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [x1, y1, x2, y2] = boxes[i];
      const [a1, b1, a2, b2] = boxes[j];
      assert.ok(x2 <= a1 || a2 <= x1 || y2 <= b1 || b2 <= y1, `nodes ${i} and ${j} overlap`);
    }
  }
});

test('unknown endpoints and duplicate edges are dropped', () => {
  const layout = layoutGraph(
    [{ key: 'A' }, { key: 'B' }],
    [{ from: 'A', to: 'B' }, { from: 'A', to: 'B' }, { from: 'A', to: 'ZZ' }],
  );
  assert.equal(layout.edges.length, 1);
});

test('edgePath produces a cubic path between node edges', () => {
  const layout = layoutGraph([{ key: 'A' }, { key: 'B' }], [{ from: 'A', to: 'B' }]);
  const d = edgePath(layout.edges[0]);
  assert.match(d, /^M \d+ \d+ C /);
});
