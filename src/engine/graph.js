// graph.js — pure blocking-graph utilities over engine-format issues.
//
// Engine issue format (platform independent, see README):
//   {
//     key: 'PAY-101', summary: string,
//     status: string, statusCategory: 'todo' | 'indeterminate' | 'done',
//     assignee: string | null,            // display name
//     updated: ISO-8601 string, created: ISO-8601 string,
//     priority: 'Highest'|'High'|'Medium'|'Low',
//     issueType: string,
//     fixVersions: string[], epicKey: string | null,
//     links: [{ type: 'blocks' | 'is blocked by', otherKey: string }],
//     hasDocs: boolean,                   // has at least one linked Confluence page
//     labels: string[]
//   }
//
// All functions are deterministic: keys are processed in lexicographic order
// and ties are broken lexicographically, so the same input always produces
// byte-identical output (important for unit tests and explainable reports).

export function isDone(issue) {
  return issue.statusCategory === 'done';
}

/**
 * Build adjacency maps for the "blocks" relation.
 * Returns { byKey, blocks, blockedBy } where blocks.get(k) is the sorted list
 * of issue keys that k directly blocks, and blockedBy is the reverse map.
 * Links pointing at issues outside the set are ignored; duplicates removed.
 */
export function buildBlockingGraph(issues) {
  const byKey = new Map(issues.map((i) => [i.key, i]));
  const blocks = new Map();
  const blockedBy = new Map();
  const add = (map, from, to) => {
    if (!map.has(from)) map.set(from, []);
    const arr = map.get(from);
    if (!arr.includes(to)) arr.push(to);
  };
  for (const issue of issues) {
    for (const link of issue.links || []) {
      if (!byKey.has(link.otherKey)) continue;
      if (link.type === 'blocks') {
        add(blocks, issue.key, link.otherKey);
        add(blockedBy, link.otherKey, issue.key);
      } else if (link.type === 'is blocked by') {
        add(blocks, link.otherKey, issue.key);
        add(blockedBy, issue.key, link.otherKey);
      }
    }
  }
  for (const map of [blocks, blockedBy]) {
    for (const arr of map.values()) arr.sort();
  }
  return { byKey, blocks, blockedBy };
}

/**
 * Longest chain of unfinished issues connected by "blocks" edges
 * (blocker -> blocked -> blocked -> ...). Done issues never appear on the
 * chain: a finished blocker no longer blocks anyone.
 * Returns an array of issue keys, head (first blocker) first.
 * Cycles are guarded against (the back edge is ignored).
 */
export function findLongestChain(issues) {
  const { blocks } = buildBlockingGraph(issues);
  const open = new Set(issues.filter((i) => !isDone(i)).map((i) => i.key));
  const memo = new Map();
  const visiting = new Set();

  function bestFrom(key) {
    if (memo.has(key)) return memo.get(key);
    if (visiting.has(key)) return [key]; // cycle guard: ignore back edge
    visiting.add(key);
    let best = [key];
    const nexts = (blocks.get(key) || []).filter((k) => open.has(k)).sort();
    for (const next of nexts) {
      const candidate = [key, ...bestFrom(next)];
      if (
        candidate.length > best.length ||
        (candidate.length === best.length && candidate.join('>') < best.join('>'))
      ) {
        best = candidate;
      }
    }
    visiting.delete(key);
    memo.set(key, best);
    return best;
  }

  let overall = [];
  for (const key of [...open].sort()) {
    const candidate = bestFrom(key);
    if (
      candidate.length > overall.length ||
      (candidate.length === overall.length &&
        overall.length > 0 &&
        candidate.join('>') < overall.join('>'))
    ) {
      overall = candidate;
    }
  }
  return overall;
}

/** Everything an issue blocks, directly and transitively (BFS over blocks edges). */
export function downstreamImpact(issues, key) {
  const { byKey, blocks } = buildBlockingGraph(issues);
  const direct = [...(blocks.get(key) || [])];
  const seen = new Set();
  const queue = [...direct];
  while (queue.length > 0) {
    const current = queue.shift();
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of blocks.get(current) || []) {
      if (!seen.has(next)) queue.push(next);
    }
  }
  const transitive = [...seen].sort();
  const openTransitive = transitive.filter((k) => {
    const issue = byKey.get(k);
    return issue && !isDone(issue);
  });
  const versions = [
    ...new Set(transitive.flatMap((k) => byKey.get(k)?.fixVersions || [])),
  ].sort();
  const projects = [...new Set(transitive.map((k) => k.split('-')[0]))].sort();
  return { key, direct, transitive, openTransitive, versions, projects };
}

/** Everything that blocks an issue, directly and transitively. */
export function upstreamBlockers(issues, key) {
  const { byKey, blockedBy } = buildBlockingGraph(issues);
  const direct = [...(blockedBy.get(key) || [])];
  const seen = new Set();
  const queue = [...direct];
  while (queue.length > 0) {
    const current = queue.shift();
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of blockedBy.get(current) || []) {
      if (!seen.has(next)) queue.push(next);
    }
  }
  const transitive = [...seen].sort();
  const openTransitive = transitive.filter((k) => {
    const issue = byKey.get(k);
    return issue && !isDone(issue);
  });
  return { key, direct, transitive, openTransitive };
}
