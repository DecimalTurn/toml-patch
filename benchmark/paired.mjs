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
 * - Two implementations are compared through the median of their per-round
 *   ratios, and the reported rate is the median of the rounds.
 */
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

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
 * Times implementations in `rounds` rounds and returns each one's rate per
 * round, in operations per second, keyed by name.
 *
 * @param {Array<{ name: string, run: () => unknown, iterations: number }>} implementations
 *   Warmed-up implementations, each with the number of calls in one sample.
 * @param {number} rounds
 * @param {{ collection?: 'full' | 'minor' }} [options] The collection before
 *   each sample; full by default.
 * @returns {Map<string, number[]>}
 */
export function measureRounds(implementations, rounds, { collection = 'full' } = {}) {
  const samples = new Map(implementations.map(({ name }) => [name, []]));
  for (let round = 0; round < rounds; round++) {
    const offset = round % implementations.length;
    const order = [...implementations.slice(offset), ...implementations.slice(0, offset)];
    for (const { name, run, iterations } of order) {
      samples.get(name).push(iterations / timeRuns(run, iterations, collection));
    }
  }
  return samples;
}

/** Per-round ratios of `name`'s rate to `otherName`'s, or `undefined`. */
function roundRatios(samples, name, otherName) {
  const rates = samples?.get(name);
  const otherRates = samples?.get(otherName);
  if (!rates?.length || !otherRates?.length) return undefined;
  return rates.map((rate, round) => rate / otherRates[round]);
}

/**
 * Median of the per-round ratios of `name`'s rate to `otherName`'s, or
 * `undefined` when either was not measured.
 */
export function pairedRatio(samples, name, otherName) {
  const ratios = roundRatios(samples, name, otherName);
  return ratios && median(ratios);
}

/**
 * The paired ratio with the range its true value falls in with about 95%
 * confidence. The range comes from order statistics of the per-round ratios,
 * so it assumes nothing about how they are distributed: with 15 rounds it
 * spans the 4th to the 12th smallest ratio (96.5%), with 11 rounds the 3rd to
 * the 9th (93.5%).
 *
 * @returns {{ ratio: number, low: number, high: number } | undefined}
 */
export function pairedRatioRange(samples, name, otherName) {
  const ratios = roundRatios(samples, name, otherName);
  if (!ratios) return undefined;
  const sorted = [...ratios].sort((a, b) => a - b);
  const k = Math.max(0, Math.floor((sorted.length - 1.96 * Math.sqrt(sorted.length)) / 2));
  return { ratio: median(sorted), low: sorted[k], high: sorted[sorted.length - 1 - k] };
}

/** Median of the per-round slowdowns of `currentName` against `referenceName`. */
export function pairedSlowdown(samples, currentName, referenceName) {
  return pairedRatio(samples, referenceName, currentName);
}
