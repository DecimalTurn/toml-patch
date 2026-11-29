import { fuzzOne5 } from './fuzz-patch5';
import { fuzzOne7 } from './fuzz-patch7';

test('replays variant 5 with three mutations per seed', () => {
  for (const seed of [0, 1, 2, 3, 112]) {
    const variant7 = fuzzOne7(seed);
    const variant5 = fuzzOne5(seed, 3);

    expect(variant7.variant).toBe('7');
    expect(variant7.mutationDescs).toHaveLength(3);
    expect(variant7.mutationDescs).toEqual(variant5.mutationDescs);
    expect(variant7.originalToml).toEqual(variant5.originalToml);
    expect(variant7.patchedToml).toEqual(variant5.patchedToml);
  }
});

test('fuzz7 seed 112 round-trips three varied AOT mutations', () => {
  const result = fuzzOne7(112);
  expect(result.status, result.error).toBe('ok');
});

// Seeds that failed in a sweep of seeds 0–99,999, beyond the range this suite
// scans, and that a fix repaired. Kept so a regression on one is easy to spot.
// Each has a readable reduction in the "regressions from fuzz7 sweep" block
// of patch.fuzz.test.ts.
const historicalSeeds = [
  // Removing and inserting entries in one array of tables merged them into a
  // single edit of the whole array: patch() threw "Node not found", or
  // `Incompatible child type "String"` with a string appended to a nested
  // array of tables.
  1145, 1894, 2630, 2881,
  // The same whole-array rebuild after a scalar is appended still applied the
  // move of a nested array of tables in one of its entries ("Node not found").
  16610, 52230, 79614, 93182,
  // Removing an entry shifted the index of a later entry whose nested array of
  // tables changed, and the shifted key changes were merged into a wrong edit.
  99741,
  // A scalar added to a nested array of tables rebuilt it as an inline array
  // from its updated value, and a later Add appended the scalar again.
  68378
];

test.each(historicalSeeds)('historical fuzz7 seed %d still passes', (seed) => {
  const result = fuzzOne7(seed);
  expect(result.status, result.error).toBe('ok');
});

// Seeds that failed in a sweep of seeds 100,000–499,999. Each group names its
// readable reduction in the "regressions from fuzz7 sweep" block of
// patch.fuzz.test.ts. When a fix makes a seed pass, `test.fails` reports it:
// move the seed to `historicalSeeds`.
const knownFailures: { cause: string; seeds: number[] }[] = [
  {
    cause: 'inserting into a nested array of tables in a later entry, then removing the first entry and a nested entry in front of others',
    seeds: [212949]
  }
];

describe.each(knownFailures)('known failure: $cause', ({ seeds }) => {
  test.fails.each(seeds)('fuzz7 seed %d', (seed) => {
    const result = fuzzOne7(seed);
    expect(result.status, result.error).toBe('ok');
  });
});
