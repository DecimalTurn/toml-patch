/**
 * Paired timing shared by the fixture and patch benchmarks.
 *
 * Timing one implementation after another lets a slow period on a shared runner,
 * or the heap left behind by the previous implementation, land on one side of a
 * comparison only. Here:
 * - A sample runs a fixed number of operations, so every round measures the
 *   same work.
 * - Each round times every implementation once, in an order that rotates from
 *   round to round, so drift on the runner affects every implementation alike.
 * - Garbage is collected before each sample, so one implementation does not
 *   pay for the garbage another one left behind. The harness chooses between a
 *   full and a minor collection; see `collectGarbage`.
 * - Measurements run in several processes, a few rounds each. V8 compiles each
 *   loaded copy of the code on its own, so two identical builds in one process
 *   can differ by several percent for the whole process, in a direction that
 *   changes from one process to the next. The process is therefore the unit:
 *   a comparison is the median of the per-process ratios, each the median of
 *   that process's per-round ratios, and its confidence range comes from the
 *   spread between processes. Processes alternate which builds they load
 *   first and the direction of the rotation, and the rotation continues from
 *   one process to the next.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

/** Processes per measurement; `BENCH_PROCESSES` overrides it for quick local runs. */
export const PROCESSES = Number(process.env.BENCH_PROCESSES) || 10;
/** Rounds each process times. */
export const ROUNDS_PER_PROCESS = 3;

/**
 * In a measuring process, the task its parent gave it:
 * `{ index, firstRound, output, only? }`, where `only` restricts it to one
 * fixture and some implementations. `undefined` in the parent.
 */
export const workerTask = process.env.BENCH_WORKER_TASK
  ? JSON.parse(process.env.BENCH_WORKER_TASK)
  : undefined;

/** Whether this process loads the baseline builds before the current ones. */
export const loadBaselineFirst = (workerTask?.index ?? 0) % 2 === 1;

let gc;

/**
 * Collects garbage. `--expose-gc` cannot be passed through `pnpm run`, so the
 * flag is turned on here, and `gc` is fetched from a fresh context, where V8
 * defines it once the flag is set.
 *
 * A full collection also clears the long-lived garbage of the implementation
 * timed before, which keeps the patch comparisons of two toml-patch builds on
 * large documents within a few percent. It slows the calls that follow,
 * though, more for toml-patch, which allocates more: on the small spec
 * examples, it pushed the parse ratio against smol-toml from about 6x to 9-10x.
 * A minor collection only clears short-lived garbage and measured the same as
 * no collection at all.
 *
 * @param {'full' | 'minor'} collection
 */
function collectGarbage(collection) {
  if (!gc) {
    setFlagsFromString('--expose-gc');
    gc = runInNewContext('gc');
  }
  gc({ type: collection === 'minor' ? 'minor' : 'major' });
}

/** Median of a list of numbers. */
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Spread of the samples around their median, in percent of the median. */
export function spreadPercent(values) {
  const center = median(values);
  return (median(values.map((value) => Math.abs(value - center))) / center) * 100;
}

/**
 * Seconds that `count` calls of `run` take, after a collection.
 *
 * Untimed calls, a quarter of the sample, let `run` recover from the
 * collection and the implementation timed before it. A sample of fewer than
 * four calls has none: the garbage of a whole extra call would land in the
 * timed one.
 *
 * @param {() => unknown} run
 * @param {number} count
 * @param {'full' | 'minor'} [collection]
 */
export function timeRuns(run, count, collection = 'full') {
  collectGarbage(collection);
  for (let i = 0; i < Math.floor(count / 4); i++) run();
  const start = process.hrtime.bigint();
  for (let i = 0; i < count; i++) run();
  return Number(process.hrtime.bigint() - start) / 1e9;
}

/**
 * The number of calls of `run` that takes about `targetSeconds`, measured once.
 * Call it after warming `run` up.
 *
 * @param {() => unknown} run
 * @param {number} targetSeconds
 * @param {'full' | 'minor'} [collection]
 */
export function calibrateIterations(run, targetSeconds, collection = 'full') {
  let count = 1;
  for (;;) {
    const seconds = timeRuns(run, count, collection);
    if (seconds >= targetSeconds / 4 || count >= 1 << 20) {
      return Math.max(1, Math.round((count * targetSeconds) / seconds));
    }
    count *= 4;
  }
}

/**
 * Times implementations for this process's rounds and returns each one's rate
 * per round, in operations per second, keyed by name.
 *
 * @param {Array<{ name: string, run: () => unknown, iterations: number }>} implementations
 *   Warmed-up implementations, each with the number of calls in one sample.
 * @param {{ collection?: 'full' | 'minor' }} [options] The collection before
 *   each sample; full by default.
 * @returns {Map<string, number[]>}
 */
export function measureRounds(implementations, { collection = 'full' } = {}) {
  const firstRound = workerTask?.firstRound ?? 0;
  const samples = new Map(implementations.map(({ name }) => [name, []]));
  // A rotation keeps each implementation after the same neighbor; every other
  // process rotates the reversed list, so each follows both of its neighbors.
  const list = loadBaselineFirst ? [...implementations].reverse() : implementations;
  for (let round = firstRound; round < firstRound + ROUNDS_PER_PROCESS; round++) {
    const offset = round % list.length;
    const order = [...list.slice(offset), ...list.slice(0, offset)];
    for (const { name, run, iterations } of order) {
      samples.get(name).push(iterations / timeRuns(run, iterations, collection));
    }
  }
  return samples;
}

/**
 * Runs `count` measuring processes of the script at `scriptPath`, one after
 * another, and returns what each one measured: a Map from fixture key to the
 * per-round rates of each implementation.
 *
 * @param {string} scriptPath
 * @param {string[]} args Arguments for the script.
 * @param {{ only?: { key: string, names: string[] } }} [task]
 * @param {number} [count]
 * @param {number} [firstIndex] Index of the first process, so that a later
 *   batch continues the alternation and the rotation of an earlier one.
 * @returns {Array<Map<string, Map<string, number[]>>>}
 */
export function runProcesses(scriptPath, args, task = {}, count = PROCESSES, firstIndex = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'toml-patch-bench-'));
  try {
    return Array.from({ length: count }, (_, i) => {
      const index = firstIndex + i;
      const output = join(dir, `${index}.json`);
      const result = spawnSync(process.execPath, [...process.execArgv, scriptPath, ...args], {
        stdio: ['ignore', 'inherit', 'inherit'],
        env: {
          ...process.env,
          BENCH_WORKER_TASK: JSON.stringify({ ...task, index, firstRound: index * ROUNDS_PER_PROCESS, output }),
        },
      });
      if (result.status !== 0) {
        throw new Error(`Benchmark process ${index} failed with exit code ${result.status}`);
      }
      const measured = JSON.parse(readFileSync(output, 'utf8'));
      return new Map(Object.entries(measured).map(([key, byName]) => [key, new Map(Object.entries(byName))]));
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * In a measuring process, hands what it measured to the parent and exits.
 *
 * @param {Map<string, Map<string, number[]>>} measured
 */
export function reportToParent(measured) {
  const plain = Object.fromEntries([...measured].map(([key, byName]) => [key, Object.fromEntries(byName)]));
  writeFileSync(workerTask.output, JSON.stringify(plain));
  process.exit(0);
}

/** Median of one process's per-round ratios of `name`'s rate to `otherName`'s. */
function processRatio(samples, name, otherName) {
  const rates = samples?.get(name);
  const otherRates = samples?.get(otherName);
  if (!rates?.length || !otherRates?.length) return undefined;
  return median(rates.map((rate, round) => rate / otherRates[round]));
}

/** Per-process ratios of `name`'s rate to `otherName`'s. */
function processRatios(processes, name, otherName) {
  return (processes ?? [])
    .map((samples) => processRatio(samples, name, otherName))
    .filter((ratio) => ratio !== undefined);
}

/** An implementation's rate: the median of its per-process median rates. */
export function combinedRate(processes, name) {
  const rates = processes.map((samples) => samples.get(name)).filter(Boolean).map(median);
  return rates.length ? median(rates) : undefined;
}

/** Spread of an implementation's per-process median rates, in percent. */
export function combinedSpread(processes, name) {
  const rates = processes.map((samples) => samples.get(name)).filter(Boolean).map(median);
  return rates.length ? spreadPercent(rates) : undefined;
}

/** The change the slowdown and speedup tests look for: more than 10%. */
export const LARGE_CHANGE = 0.1;

// 95% quantiles of Student's t distribution, the one-sided 5% critical values,
// by degrees of freedom. Computed by bisecting the t distribution's CDF,
// 1 - I(nu / (nu + t^2); nu / 2, 1 / 2) / 2 with I the regularized incomplete
// beta function, and checked against the closed forms for 1 and 2 degrees of
// freedom. Beyond 30, the normal quantile, 1.645, stands in.
const T_95 = [
  6.314, 2.920, 2.353, 2.132, 2.015, 1.943, 1.895, 1.860, 1.833, 1.812,
  1.796, 1.782, 1.771, 1.761, 1.753, 1.746, 1.740, 1.734, 1.729, 1.725,
  1.721, 1.717, 1.714, 1.711, 1.708, 1.706, 1.703, 1.701, 1.699, 1.697,
];

/**
 * One-sided 95% confidence bounds of the geometric mean ratio, from a t
 * distribution fitted to the logarithms of the ratios. A ratio is a
 * multiplicative change, hence the logarithms. The lower bound being at least
 * 1 - `LARGE_CHANGE` is the same as a one-sided t-test rejecting, at the 5%
 * level, the null hypothesis that the ratio is below it: a slowdown of more
 * than 10%. The upper bound being at most 1 + `LARGE_CHANGE` rejects a speedup
 * of more than 10% the same way. Noisy ratios cannot rule either out. It needs
 * at least two ratios.
 *
 * @param {number[]} ratios
 * @returns {{ lower: number, upper: number } | undefined}
 */
function meanBounds(ratios) {
  const n = ratios.length;
  if (n < 2) return undefined;
  const logs = ratios.map(Math.log);
  const mean = logs.reduce((sum, value) => sum + value, 0) / n;
  const variance = logs.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1);
  const halfWidth = (T_95[n - 2] ?? 1.645) * Math.sqrt(variance / n);
  return { lower: Math.exp(mean - halfWidth), upper: Math.exp(mean + halfWidth) };
}

/**
 * A ratio as a percent change rounded to a whole percent, the way the reports
 * show it, e.g. 1.003 is 0 and 0.97 is -3.
 */
function wholePercent(ratio) {
  const percent = (ratio - 1) * 100;
  return Math.sign(percent) * Math.round(Math.abs(percent));
}

/**
 * The ratio of `name`'s rate to `otherName`'s, with the range its true value
 * falls in with about 95% confidence. The ratio is the median of the
 * per-process ratios, and the range comes from order statistics of them, so it
 * assumes nothing about how they are distributed: with 10 processes it spans
 * the 2nd smallest to the 2nd largest (98%), with 20 the 6th to the 15th (96%).
 * `noChangeDetected` is whether that range includes no change once its bounds
 * are rounded to whole percents, as the reports show them, so `[+0%, +8%]`
 * includes it even when its lower bound is +0.3%.
 * `possibleSlowdown` and `possibleSpeedup` are whether one-sided t-tests on
 * the per-process ratios fail to rule out, at the 5% level, that `name` is
 * more than 10% slower or faster than `otherName`.
 *
 * @returns {{ ratio: number, low: number, high: number, noChangeDetected: boolean,
 *   possibleSlowdown: boolean, possibleSpeedup: boolean } | undefined}
 */
export function combinedRatioRange(processes, name, otherName) {
  const ratios = processRatios(processes, name, otherName);
  const sorted = [...ratios].sort((a, b) => a - b);
  if (!sorted.length) return undefined;
  const k = Math.max(0, Math.floor((sorted.length - 1.96 * Math.sqrt(sorted.length)) / 2));
  const low = sorted[k];
  const high = sorted[sorted.length - 1 - k];
  const bounds = meanBounds(ratios);
  return {
    ratio: median(sorted),
    low,
    high,
    noChangeDetected: wholePercent(low) <= 0 && wholePercent(high) >= 0,
    possibleSlowdown: !bounds || bounds.lower < 1 - LARGE_CHANGE,
    possibleSpeedup: !bounds || bounds.upper > 1 + LARGE_CHANGE,
  };
}

/** How many times slower `currentName` is than `referenceName`, over the processes. */
export function combinedSlowdown(processes, currentName, referenceName) {
  const ratios = processRatios(processes, referenceName, currentName);
  return ratios.length ? median(ratios) : undefined;
}
