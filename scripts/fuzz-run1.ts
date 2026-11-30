// Fuzz runner variant 1: the general patch baseline.
//
// Run an inclusive range:
//   npx -y tsx scripts/fuzz-run1.ts --seed 0 --to 9999
// Stop at the first failure:
//   npx -y tsx scripts/fuzz-run1.ts --seed 0 --to 9999 --fast-fail
import { fuzzOne1 } from '../src/__tests__/fuzz-patch1';
import { parseSeedRange } from './fuzz-seed-range';

const args = process.argv.slice(2);
const param = (name: string, fallback: number) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const hasFlag = (name: string) => args.includes(`--${name}`);

const { seed, to } = parseSeedRange(args);
// Each variant defines its mutation count; --mutations N overrides it.
const mutations = args.includes('--mutations') ? param('mutations', 0) : undefined;
const fastFail = hasFlag('fast-fail');
const failures: string[] = [];
let scanned = 0;

for (let current = seed; current <= to; current++) {
  scanned++;
  const result = fuzzOne1(current, mutations);
  if (result.status !== 'ok') {
    const line = `SEED ${current} : ${result.status}${result.error ? ` | ${result.error.split('\n')[0]}` : ''}`;
    failures.push(line);
    console.log(line);
    if (fastFail) break;
  }
}

const end = seed + scanned - 1;
console.log(`FAILURES: ${failures.length} (scanned ${scanned} seeds: ${seed}..${end})`);
if (failures.length > 0) process.exit(1);
