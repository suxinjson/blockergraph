// graph-layout.js — pure, dependency-free layered layout for the blocking
// graph, shared by the Global Page UI (copied into the static build by
// src/build-ui-data.js) and by the Node test-suite.
//
// Input is deliberately minimal so this module never needs to import the
// engine: callers pass the nodes they want drawn and the "blocks" edges
// between them.
//
//   layoutGraph(
//     [{ key: 'PAY-1' }, { key: 'PAY-2' }],
//     [{ from: 'PAY-1', to: 'PAY-2' }],
//     { criticalPath: ['PAY-1', 'PAY-2'] },
//   )
//
// Layout: each node gets a column ("layer") equal to the length of the
// longest blocking chain that leads into it, so blockers sit left of the
// issues they block and the critical path reads as a straight left-to-right
// line of columns. Rows inside a column are ordered by key. Everything is
// deterministic — same input, same coordinates.

export const DEFAULT_LAYOUT = {
  nodeWidth: 152,
  nodeHeight: 46,
  columnGap: 64,
  rowGap: 22,
  padding: 24,
};

/**
 * @param {Array<{key:string}>} nodes  nodes to draw (extra fields are kept)
 * @param {Array<{from:string,to:string}>} edges  "from blocks to" edges;
 *        edges referencing unknown nodes are dropped, duplicates removed
 * @param {object} [options]  { criticalPath?: string[], ...DEFAULT_LAYOUT }
 * @returns {{ nodes: Array, edges: Array, width: number, height: number,
 *             layers: number }} nodes carry x/y (top-left), cx/cy (centre),
 *             layer and row; edges carry `critical: boolean`.
 */
export function layoutGraph(nodes, edges, options = {}) {
  const opts = { ...DEFAULT_LAYOUT, ...options };
  const keys = nodes.map((n) => n.key);
  const known = new Set(keys);

  const cleanEdges = [];
  const seenEdge = new Set();
  for (const e of edges) {
    if (!known.has(e.from) || !known.has(e.to) || e.from === e.to) continue;
    const id = `${e.from}>${e.to}`;
    if (seenEdge.has(id)) continue;
    seenEdge.add(id);
    cleanEdges.push({ from: e.from, to: e.to });
  }

  // Longest-path layering with iterative relaxation (cycle-safe: at most
  // N passes, a back edge simply stops improving).
  const layer = new Map(keys.map((k) => [k, 0]));
  for (let pass = 0; pass < keys.length; pass++) {
    let changed = false;
    for (const e of cleanEdges) {
      if (layer.get(e.to) < layer.get(e.from) + 1) {
        layer.set(e.to, layer.get(e.from) + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Group by layer, order rows by key, centre each column vertically.
  const byLayer = new Map();
  for (const node of nodes) {
    const l = layer.get(node.key);
    if (!byLayer.has(l)) byLayer.set(l, []);
    byLayer.get(l).push(node);
  }
  const layerCount = byLayer.size ? Math.max(...byLayer.keys()) + 1 : 0;
  const maxRows = byLayer.size ? Math.max(...[...byLayer.values()].map((a) => a.length)) : 0;
  const contentHeight = maxRows * opts.nodeHeight + Math.max(0, maxRows - 1) * opts.rowGap;

  const placed = new Map();
  for (const [l, group] of [...byLayer.entries()].sort((a, b) => a[0] - b[0])) {
    const sorted = [...group].sort((a, b) => a.key.localeCompare(b.key));
    const groupHeight =
      sorted.length * opts.nodeHeight + Math.max(0, sorted.length - 1) * opts.rowGap;
    const yOffset = opts.padding + (contentHeight - groupHeight) / 2;
    sorted.forEach((node, row) => {
      const x = opts.padding + l * (opts.nodeWidth + opts.columnGap);
      const y = yOffset + row * (opts.nodeHeight + opts.rowGap);
      placed.set(node.key, {
        ...node,
        layer: l,
        row,
        x,
        y,
        cx: x + opts.nodeWidth / 2,
        cy: y + opts.nodeHeight / 2,
        width: opts.nodeWidth,
        height: opts.nodeHeight,
      });
    });
  }

  const critical = new Set(options.criticalPath || []);
  const criticalEdges = new Set();
  const cp = options.criticalPath || [];
  for (let i = 0; i + 1 < cp.length; i++) criticalEdges.add(`${cp[i]}>${cp[i + 1]}`);

  return {
    nodes: keys.map((k) => placed.get(k)),
    edges: cleanEdges.map((e) => ({
      ...e,
      critical: criticalEdges.has(`${e.from}>${e.to}`),
      fromNode: placed.get(e.from),
      toNode: placed.get(e.to),
    })),
    width: opts.padding * 2 + layerCount * opts.nodeWidth + Math.max(0, layerCount - 1) * opts.columnGap,
    height: opts.padding * 2 + contentHeight,
    layers: layerCount,
    criticalPath: [...critical],
  };
}

/** SVG path for one edge: a smooth cubic from the right edge of the source
 *  node to the left edge of the target node. Pure string math, testable. */
export function edgePath(edge) {
  const x1 = edge.fromNode.x + edge.fromNode.width;
  const y1 = edge.fromNode.cy;
  const x2 = edge.toNode.x;
  const y2 = edge.toNode.cy;
  const bend = Math.max(24, (x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
}
