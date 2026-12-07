// Fuzz runner variant 10: move table subtrees defined through dotted keys.
//
// Run a range:
//   npx -y tsx scripts/fuzz-run10.ts --seed 0 --to 9999 --fast-fail
import { fuzzOne10 } from '../src/__tests__/fuzz-patch10';
import { parseSeedRange } from './fuzz-seed-range';

const args = process.argv.slice(2);
const param = (name: string, fallback: number) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const hasFlag = (name: string) => args.includes(`--${name}`);

const { seed, to } = parseSeedRange(args);
const progress = param('progress', 0);
const fastFail = hasFlag('fast-fail');
let scanned = 0;
const failures: string[] = [];

if (!Number.isInteger(progress) || progress < 0) {
  throw new Error('--progress must be a non-negative integer.');
}

for (let current = seed; current <= to; current++) {
  scanned++;
  const result = fuzzOne10(current);
  if (progress > 0 && scanned % progress === 0) {
    console.log(`PROGRESS: scanned ${scanned} seeds (${seed}..${current})`);
  }
  if (result.status !== 'ok') {
    failures.push(`SEED ${current} : ${result.status}${result.error ? ` | ${result.error}` : ''}`);
    console.log(failures[failures.length - 1]);
    if (result.originalToml !== undefined) console.log(`SOURCE:\n${result.originalToml}`);
    if (result.patchedToml !== undefined) console.log(`PATCHED:\n${result.patchedToml}`);
    if (fastFail) break;
  }
}

const end = seed + scanned - 1;
console.log(`FAILURES: ${failures.length} (scanned ${scanned} seeds: ${seed}..${end})`);
if (failures.length > 0) process.exit(1);
