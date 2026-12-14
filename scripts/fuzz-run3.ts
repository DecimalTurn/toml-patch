// Fuzz-runner variant for TOML with the generator's normal compact dotted-key syntax.
//
// Run a single seed:
//   npx -y tsx scripts/fuzz-run3.ts --seed 103
// Run an inclusive range:
//   npx -y tsx scripts/fuzz-run3.ts --seed 0 --to 100000
// Stop at the first failure:
//   npx -y tsx scripts/fuzz-run3.ts --seed 0 --to 100000 --fast-fail
import { fuzzOne3 } from '../src/__tests__/fuzz-patch3';
import { parseSeedRange } from './fuzz-seed-range';

const args = process.argv.slice(2);
const param = (name: string, def: number) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? parseInt(args[index + 1], 10) : def;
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
  const result = fuzzOne3(current, mutations);
  if (result.status !== 'ok') {
    const line = `SEED ${current} : ${result.status}${result.error ? ' | ' + result.error.split('\n')[0] : ''}`;
    failures.push(line);
    console.log(line);
    if (fastFail) break;
  }
}

const end = seed + scanned - 1;
console.log(`FAILURES: ${failures.length} (scanned ${scanned} seeds: ${seed}..${end})`);
if (failures.length > 0) process.exit(1);
