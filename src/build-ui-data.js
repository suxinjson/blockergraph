// build-ui-data.js — generate the static data the Custom UI pages render in
// offline preview, and vendor the shared layout module into the global-page
// build (Forge static resources can only serve files inside their own
// directory, so the page cannot import from src/ at runtime).
//
// Usage: npm run build:ui-data
//
// In production (stage 3) the same shapes come from the Forge resolver via
// @forge/bridge — getVersionRisk / getIssueImpact in src/index.js already
// return exactly these structures. The generated data.json files are a
// preview fixture built from the mock dataset, not a second source of truth.

import { writeFile, copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzeRisks, analyzeIssueImpact } from './engine/risk-engine.js';
import { buildBlockingGraph } from './engine/graph.js';
import { MockTeamworkGraphAdapter } from './adapters/teamwork-graph-adapter.js';
import { mockIssues, MOCK_NOW, MOCK_PROJECT, MOCK_VERSION } from './mock/demo-data.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const adapter = new MockTeamworkGraphAdapter(mockIssues);
const issues = await adapter.fetchIssuesByVersion(MOCK_PROJECT, MOCK_VERSION);
const report = analyzeRisks(issues, { now: MOCK_NOW });

// Issues that participate in the blocking graph (the epic and standalone
// issues carry no signal for the DAG and are left to the risk list counts).
const { blocks, blockedBy } = buildBlockingGraph(issues);
const graphKeys = new Set([...blocks.keys(), ...blockedBy.keys()]);
const graphIssues = issues.filter((i) => graphKeys.has(i.key));

const globalData = {
  project: MOCK_PROJECT,
  version: MOCK_VERSION,
  generatedAt: report.generatedAt,
  source: 'mock dataset via MockTeamworkGraphAdapter (preview fixture)',
  issues: graphIssues,
  report,
};

const impacts = {};
for (const issue of graphIssues) {
  impacts[issue.key] = analyzeIssueImpact(issues, issue.key, { now: MOCK_NOW });
}
const panelData = {
  project: MOCK_PROJECT,
  version: MOCK_VERSION,
  generatedAt: report.generatedAt,
  source: 'mock dataset via MockTeamworkGraphAdapter (preview fixture)',
  defaultIssue: 'PAY-3', // zombie + critical path + missing docs: the demo star
  issueKeys: graphIssues.map((i) => i.key),
  impacts,
};

const targets = [
  ['static/global-page/build/data.json', globalData],
  ['static/issue-panel/build/data.json', panelData],
];
for (const [rel, data] of targets) {
  const path = join(root, rel);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 2) + '\n');
  console.log(`wrote ${rel} (${JSON.stringify(data).length} bytes)`);
}

await copyFile(
  join(root, 'src/ui/graph-layout.js'),
  join(root, 'static/global-page/build/graph-layout.js'),
);
console.log('copied src/ui/graph-layout.js -> static/global-page/build/graph-layout.js');
