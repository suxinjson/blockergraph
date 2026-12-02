// demo.js — run the risk engine over the mock dataset and print the report.
// Usage: npm run demo   (or: node src/demo.js)

import { analyzeRisks } from './engine/risk-engine.js';
import { mockIssues, MOCK_NOW, MOCK_PROJECT, MOCK_VERSION } from './mock/demo-data.js';

const report = analyzeRisks(mockIssues, { now: MOCK_NOW });

console.log(`BlockerGraph risk report — project ${MOCK_PROJECT}, version ${MOCK_VERSION}`);
console.log(`Issues: ${report.issueCount} (${report.openCount} open)`);
console.log(`Risk score: ${report.score.value}/100 (${report.score.level})`);
console.log(`Critical path: ${report.criticalPath.join(' → ')}`);
console.log('');
for (const risk of report.risks) {
  console.log(`[${risk.severity.toUpperCase()}] ${risk.type}: ${risk.title}`);
  console.log(`  ${risk.explanation}`);
}
