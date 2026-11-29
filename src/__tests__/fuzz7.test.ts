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
// scans. Each group names its readable reduction in the "known failures from
// the array-of-tables fuzz sweep" block of patch.fuzz.test.ts. When a fix makes
// a seed pass, `test.fails` reports it: remove the seed from this list.
const knownFailures: { cause: string; seeds: number[] }[] = [
  {
    cause: 'removing and inserting entries in one array of tables throws "Node not found"',
    seeds: [1145, 2630, 2881]
  },
  {
    cause: 'appending a string to a nested array of tables while reshuffling parent entries',
    seeds: [1894]
  }
];

describe.each(knownFailures)('known failure: $cause', ({ seeds }) => {
  test.fails.each(seeds)('fuzz7 seed %d', (seed) => {
    const result = fuzzOne7(seed);
    expect(result.status, result.error).toBe('ok');
  });
});
