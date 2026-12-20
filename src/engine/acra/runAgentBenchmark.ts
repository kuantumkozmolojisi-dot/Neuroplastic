import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {runAgentBenchmark} from './agentBenchmark';

const report = runAgentBenchmark();
const outputDir = join(process.cwd(), 'artifacts');
const outputPath = join(outputDir, 'agent-benchmark.json');
mkdirSync(outputDir, {recursive: true});
writeFileSync(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log('\nKOZA AGENT INTELLIGENCE BENCHMARK ' + report.benchmarkVersion);
console.log('Ajan: ' + report.totalAgents + ' | Vaka: ' + report.totalCases);
console.log('Genel sonuç: ' + report.passedCases + '/' + report.totalCases + ' (%' + report.overallPassRatePercent + ')');
for (const agent of report.agents) {
  console.log('\n' + agent.name + ' ' + agent.version + ' [' + agent.agentId + ']');
  console.log('Skor: %' + agent.scorePercent + ' (' + agent.passedCases + '/' + agent.totalCases + ')');
  for (const test of agent.cases) {
    console.log('  ' + (test.passed ? 'PASS' : 'FAIL') + ' ' + test.id + ' — ' + test.name);
    console.log('       ' + test.detail);
  }
}
console.log('\nJSON raporu: ' + outputPath);
console.log('Not: Bu oran sabit beklenen çıktılı yazılım test başarı oranıdır; IQ veya genel zekâ puanı değildir.');
if (report.failedCases > 0) process.exitCode = 1;
