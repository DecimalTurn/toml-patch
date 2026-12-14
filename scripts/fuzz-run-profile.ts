// Run an inclusive seed range for one composable fuzz profile.
//
// Example:
//   npx -y tsx scripts/fuzz-run-profile.ts --profile aot-format --seed 0 --to 999
import {
  runComposableProfile,
  type ComposableFuzzProfile
} from '../src/__tests__/fuzz-profiles';
import { parseSeedRange } from './fuzz-seed-range';

const profiles: ComposableFuzzProfile[] = ['aot', 'aot-format', 'aot-general', 'general-format'];
const args = process.argv.slice(2);
const param = (name: string, fallback: number) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const hasFlag = (name: string) => args.includes(`--${name}`);
const profileIndex = args.indexOf('--profile');
const profileValue = profileIndex >= 0 ? args[profileIndex + 1] : undefined;

if (profileValue === undefined || !profiles.includes(profileValue as ComposableFuzzProfile)) {
  throw new Error(`--profile must be one of: ${profiles.join(', ')}.`);
}

const profile = profileValue as ComposableFuzzProfile;
const { seed, to } = parseSeedRange(args);
const progress = param('progress', 0);
const fastFail = hasFlag('fast-fail');
const failures: string[] = [];
let scanned = 0;

if (!Number.isInteger(progress) || progress < 0) {
  throw new Error('--progress must be a non-negative integer.');
}

for (let current = seed; current <= to; current++) {
  scanned++;
  const result = runComposableProfile(current, profile);
  if (progress > 0 && scanned % progress === 0) {
    console.log(`PROGRESS: scanned ${scanned} seeds (${seed}..${current})`);
  }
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
