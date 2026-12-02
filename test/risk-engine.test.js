import { test } from 'node:test';
import assert from 'node:assert/strict';

import { analyzeRisks, analyzeIssueImpact, RISK_TYPES } from '../src/engine/risk-engine.js';
import { mockIssues, MOCK_NOW } from '../src/mock/demo-data.js';

const report = analyzeRisks(mockIssues, { now: MOCK_NOW });
const byType = (type) => report.risks.filter((r) => r.type === type);

test('dataset sanity: 25 issues, all four risk types fire', () => {
  assert.equal(mockIssues.length, 25);
  assert.equal(report.issueCount, 25);
  for (const type of Object.values(RISK_TYPES)) {
    assert.ok(byType(type).length >= 1, `expected at least one ${type}`);
  }
});

test('critical path risk reports the full chain', () => {
  const risks = byType(RISK_TYPES.CRITICAL_PATH);
  assert.equal(risks.length, 1);
  assert.deepEqual(risks[0].details.chain, ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4', 'PAY-5', 'PAY-6']);
  assert.equal(risks[0].severity, 'critical');
});

test('bottleneck: Alice Chen is flagged, Bob Li is not', () => {
  const risks = byType(RISK_TYPES.BOTTLENECK);
  assert.equal(risks.length, 1);
  const risk = risks[0];
  assert.equal(risk.details.assignee, 'Alice Chen');
  assert.deepEqual(risk.details.blockingIssues, ['PAY-11', 'PAY-2', 'PAY-5', 'PAY-8']);
  assert.equal(risk.details.downstreamCount, 6);
  assert.deepEqual(risk.details.onCriticalPath, ['PAY-2', 'PAY-5']);
});

test('zombie blockers: exactly PAY-3 and PAY-13', () => {
  const keys = byType(RISK_TYPES.ZOMBIE).map((r) => r.issueKeys[0]).sort();
  assert.deepEqual(keys, ['PAY-13', 'PAY-3']);
  const pay3 = byType(RISK_TYPES.ZOMBIE).find((r) => r.issueKeys[0] === 'PAY-3');
  assert.equal(pay3.details.daysStale, 45);
  assert.deepEqual(pay3.details.blockedKeys, ['PAY-4']);
});

test('missing docs: exactly PAY-3, PAY-4, PAY-6 (distractors excluded)', () => {
  const keys = byType(RISK_TYPES.MISSING_DOCS).map((r) => r.issueKeys[0]).sort();
  assert.deepEqual(keys, ['PAY-3', 'PAY-4', 'PAY-6']);
});

test('every risk is explainable', () => {
  for (const risk of report.risks) {
    assert.ok(risk.explanation && risk.explanation.length > 40, `${risk.type} needs a reason`);
    assert.ok(risk.title.length > 0);
    assert.ok(['critical', 'high', 'medium', 'low'].includes(risk.severity));
  }
});

test('score is bounded and the report is deterministic', () => {
  assert.ok(report.score.value >= 0 && report.score.value <= 100);
  assert.equal(report.score.level, 'critical'); // dataset is deliberately risky
  const again = analyzeRisks(mockIssues, { now: MOCK_NOW });
  assert.deepEqual(again, report);
});

test('issue impact view: PAY-6 is blocked by the whole chain and named in risks', () => {
  const impact = analyzeIssueImpact(mockIssues, 'PAY-6', { now: MOCK_NOW });
  assert.equal(impact.downstream.openTransitive.length, 0);
  assert.equal(impact.upstream.openTransitive.length, 5);
  assert.ok(impact.risks.some((r) => r.type === RISK_TYPES.MISSING_DOCS));
  assert.equal(analyzeIssueImpact(mockIssues, 'NOPE-1', { now: MOCK_NOW }), null);
});

test('empty input yields an empty, low-risk report', () => {
  const empty = analyzeRisks([], { now: MOCK_NOW });
  assert.deepEqual(empty.risks, []);
  assert.equal(empty.score.value, 0);
  assert.equal(empty.score.level, 'low');
});
