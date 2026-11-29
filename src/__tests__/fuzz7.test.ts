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

// Seeds that failed in a sweep of seeds 0–3499, beyond the range this suite
// scans, and that a fix repaired. Kept so a regression on one is easy to spot.
// Each has a readable reduction in the "known failures from fuzz7 sweep" block
// of patch.fuzz.test.ts.
const historicalSeeds = [
  // Removing and inserting entries in one array of tables merged them into a
  // single edit of the whole array: patch() threw "Node not found", or
  // `Incompatible child type "String"` with a string appended to a nested
  // array of tables.
  1145, 1894, 2630, 2881
];

test.each(historicalSeeds)('historical fuzz7 seed %d still passes', (seed) => {
  const result = fuzzOne7(seed);
  expect(result.status, result.error).toBe('ok');
});
