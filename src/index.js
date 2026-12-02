// index.js — Forge resolver entry point (stage 3 wiring, NOT yet deployable).
//
// The offline skeleton keeps every piece of real logic in src/engine/ and
// src/adapters/, which have zero Forge dependencies and are fully unit
// tested. This file is the thin platform shell that will, inside Forge:
//
//   1. receive requests from the Custom UI (global page / issue panel) and
//      from the Rovo actions declared in manifest.yml,
//   2. fetch issues through the Teamwork Graph adapter, falling back to the
//      Jira REST adapter when the Graph channel returns an empty set
//      (the known silent-empty behaviour when graph scopes were not granted),
//   3. run the deterministic risk engine and return its report.
//
// The @forge/resolver wiring is sketched in comments because the Forge
// packages are only installed by `forge create` in the deploy environment:
//
//   import Resolver from '@forge/resolver';
//   import { fetchIssues } from './data/fetch-issues.js'; // stage 3
//   const resolver = new Resolver();
//   resolver.define('getVersionRisk', async ({ payload }) => { ... });
//   resolver.define('getIssueImpact', async ({ payload }) => { ... });
//   resolver.define('getPersonLoad',  async ({ payload }) => { ... });
//   export const handler = resolver.getDefinitions();

import { analyzeRisks, analyzeIssueImpact } from './engine/risk-engine.js';
import { MockTeamworkGraphAdapter } from './adapters/teamwork-graph-adapter.js';
import { mockIssues } from './mock/demo-data.js';

// Offline/dev handler: same shapes the Forge definitions will return, served
// from the mock dataset so the UI can be developed before stage 3 lands.
const devAdapter = new MockTeamworkGraphAdapter(mockIssues);

export async function getVersionRisk({ projectKey, version, now } = {}) {
  const issues = await devAdapter.fetchIssuesByVersion(projectKey, version);
  return analyzeRisks(issues, { now });
}

export async function getIssueImpact({ issueKey, projectKey, version, now } = {}) {
  const issues = await devAdapter.fetchIssuesByVersion(projectKey, version);
  return analyzeIssueImpact(issues, issueKey, { now });
}

export async function handler() {
  throw new Error(
    'BlockerGraph resolver is an offline skeleton: use getVersionRisk/getIssueImpact ' +
      'for development, and wire @forge/resolver here during stage 3.',
  );
}
