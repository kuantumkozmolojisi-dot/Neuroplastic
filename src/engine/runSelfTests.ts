import {runEngineSelfTests} from './selfTests';

const results = runEngineSelfTests();
let failed = 0;

for (const r of results) {
  const mark = r.passed ? 'PASS' : 'FAIL';
  if (!r.passed) failed += 1;
  console.log(`[${mark}] ${r.name} — ${r.detail}`);
}

console.log(`\nToplam: ${results.length - failed}/${results.length} test başarılı.`);
if (failed > 0) process.exit(1);
