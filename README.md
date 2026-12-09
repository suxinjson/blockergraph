# BlockerGraph — Release Risk Radar for Jira

> Codegeist 2026 entry (Apps for Software Teams; bonus targets: Teamwork Graph
> integration, Best Agents, Atlassian MCP). Submission deadline: Dec 22, 2026
> 12:00 PT. **Status: deployable wiring done (2026-12-09) — real Forge
> resolver + Rovo action handlers, live Jira REST data fetching, Teamwork
> Graph connectivity probe, Custom UI bridge bundle, 33/33 tests. Deployment
> itself waits on `forge login` (Atlassian API token from the account owner);
> until then the app id in manifest.yml is still a placeholder.**

## What it is

Release managers find out too late that a version is in trouble: a key issue
is blocked by a chain of unfinished work in other projects, the person who
owns the blocker also holds up three other chains, the blocking ticket has
not been touched in six weeks, and nobody wrote the docs. Jira shows links
one issue at a time, so none of this is visible until the release slips.

BlockerGraph traverses the whole blocking graph behind a fixVersion (or
Epic) in one pass and produces an **explainable risk report**:

| Risk | Rule (deterministic, no LLM) |
| --- | --- |
| **Critical path** | Longest chain of unfinished `blocks` links; every slip at the head pushes the whole chain |
| **Single-person bottleneck** | One assignee owns ≥2 unfinished blocking issues holding up ≥3 distinct downstream issues (or ≥2 issues on the critical path) |
| **Zombie blocker** | Unfinished issue, untouched for >14 days (configurable), that still blocks open work |
| **Missing docs** | Key issue — on the critical path or blocking others — with no linked Confluence page |

Every risk in the report carries the evidence and a plain-language
explanation of why it fired. The report ends with a 0–100 risk score whose
formula is printed in the output itself. No Forge LLMs are used anywhere
(they have no free quota); the conversational layer is a Rovo agent whose
actions call this same engine, so answers are grounded in computed data.

## Layout

```
manifest.yml                  Forge manifest (globalPage, issuePanel, rovo:agent + 3 actions, optional rovo:mcp)
src/
  engine/
    graph.js                  Blocking-graph build, longest-chain (critical path), up/downstream impact
    risk-engine.js            The four risk rules + scoring + per-issue impact view
  adapters/
    teamwork-graph-adapter.js PRIMARY channel: interface + curated-node mapper + mock implementation
    jira-rest-adapter.js      FALLBACK channel: Jira REST issue JSON -> engine format
  mock/
    demo-data.js              25-issue dataset (v2.4) containing every risk type + distractors
    jira-raw-sample.js        Raw Jira REST payload sample for adapter tests
  ui/
    graph-layout.js           Pure layered-DAG layout for the SVG graph (unit-tested)
  index.js                    Resolver entry (stage-3 wiring sketch; dev handlers run on mock data)
  demo.js                     Prints a full risk report for the mock dataset
  build-ui-data.js            Generates the UI preview data.json files from the engine + mock data
static/
  global-page/build/          Release risk report: score, counts, SVG blocking graph, risk list
  issue-panel/build/          Single-issue impact view (blocked-by / blocks / risk tags)
tools/preview.mjs             Zero-dependency static server for the UI preview
test/                         Node built-in test runner suites (no dependencies)
```

### Data channels and degradation

Both adapters expose the same contract —
`fetchIssuesByVersion(projectKey, version) -> engine issue[]` — and the
engine does not care which one answered. This matters because Teamwork Graph
queries **silently return empty** when the installing admin did not grant
the graph scopes; in that case the resolver falls back to Jira REST issue
links and builds the identical graph locally. The feature degrades, it never
blanks.

### Engine issue format

```js
{
  key, summary, status, statusCategory: 'todo'|'indeterminate'|'done',
  assignee /* display name or null */, updated, created /* ISO strings */,
  priority, issueType, fixVersions: [], epicKey /* or null */,
  links: [{ type: 'blocks'|'is blocked by', otherKey }],
  hasDocs /* has a linked Confluence page */, labels: []
}
```

## Run the engine / demo

Requires Node ≥ 22. No `npm install` needed — zero dependencies.

```bash
npm run demo     # full risk report for the mock dataset (fixed "now": 2026-12-02)
```

Expected headline output: critical path `PAY-1 → … → PAY-6`, bottleneck
Alice Chen, zombies PAY-3 (45 days) and PAY-13, missing docs PAY-3/PAY-4/PAY-6.

## Run the tests

```bash
npm test         # node --test "test/*.test.js" — 33 tests
```

## Preview the UI (offline)

The two Custom UI pages render the engine's real output over the mock
dataset. The generated `data.json` fixtures have exactly the shape the Forge
resolver returns (`getVersionRisk` / `getIssueImpact` in `src/index.js`), so
in production the pages will swap `fetch('./data.json')` for
`@forge/bridge` invokes without markup changes.

```bash
npm run build:ui-data   # regenerate data.json + vendor graph-layout.js into the static build
npm run preview         # serves the repo on http://localhost:4173
```

Then open:

- Global Page: <http://localhost:4173/static/global-page/build/>
- Issue Panel: <http://localhost:4173/static/issue-panel/build/?issue=PAY-3>
  (any graph issue works; the picker on the page switches between them)

Serve over HTTP — opening the files via `file://` will not work, because the
pages use ES modules and `fetch`.

Coverage: longest-chain computation (incl. done-blocker exclusion and
determinism), all four risk rules with positive *and* negative cases
(distractor issues that must not be flagged), explanation/score invariants,
the Jira REST mapper (both link directions, non-Blocks links dropped,
`docKeys` handling), the Graph node mapper, the mock adapter contract, and
the graph layout (critical-path layering, edge flagging, no node overlap).

## What is NOT done yet (next stages)

1. **Stage 0 (blocker):** Forge CLI fails on this VM (`EPERM … chown` on its
   config rewrite) and no Atlassian account exists yet — deploy/install
   cannot be verified until the execution environment is fixed and the user
   registers. Everything in this repo is therefore offline-only so far.
2. **Stage 1 remainder:** real Teamwork Graph curated queries inside Forge
   (`requestTeamworkGraph`), Jira REST fetching + Forge Storage caching.
3. ~~**Stage 2:** Custom UI~~ — **done (offline preview)**: SVG DAG with the
   critical path highlighted, risk list, issue-panel impact view. See
   "Preview the UI" above.
4. **Stage 3:** Rovo agent/actions live on the free Forge demo site
   (Rovo Enterprise, 90 days), production deploy, judge installation link.
5. **Stage 4:** Devpost copy — English draft written 2026-12-02
   (`~/workspace/goals/devpost-codegeist/hidden_files/submission-copy-draft.md`,
   live-only claims flagged); ≤3-minute demo video still to record.
