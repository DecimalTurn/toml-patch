import { fuzzOne8, generateFakerDocuments } from './fuzz-patch8';

test('fuzz8 generates the same two documents for a seed', () => {
  const first = generateFakerDocuments(5);
  const second = generateFakerDocuments(5);

  expect(first).toEqual(second);
  expect(first.original).not.toEqual(first.target);
});

test('fuzz8 seed 1 patches one Faker document into another', () => {
  const result = fuzzOne8(1);
  expect(result.status, result.error).toBe('ok');
  expect(result.mutationDescs).toEqual(['replace document a with document b']);
});

// Seeds that failed in a sweep of seeds 0–999 and that a fix repaired. Kept so
// a regression on one is easy to spot. Each has a readable reduction in the
// "regressions from fuzz8 sweep" block of patch.fuzz.test.ts.
const historicalSeeds = [
  // Adding an array of tables at the root threw "Node not found" (149 of the
  // 1,000 seeds; these are the first ten).
  0, 2, 4, 5, 6, 14, 26, 51, 59, 70,
  // Renaming a key whose value is an inline table threw "Item not found in
  // parent for replace".
  454, 735
];

test.each(historicalSeeds)('historical fuzz8 seed %d still passes', (seed) => {
  const result = fuzzOne8(seed);
  expect(result.status, result.error).toBe('ok');
});

// Seeds that failed in a sweep of seeds 0–999,999. Each group names its
// readable reduction in the "regressions from fuzz8 sweep" block of
// patch.fuzz.test.ts. When a fix makes a seed pass, `test.fails` reports it:
// move the seed to `historicalSeeds`.
const knownFailures: { cause: string; seeds: number[] }[] = [
  {
    cause: 'renaming an array of tables with several entries throws "Node not found"',
    seeds: [486765]
  },
  {
    cause: 'editing an inline table in a later entry after removing an entry writes a value below its "="',
    seeds: [45012, 458229]
  }
];

describe.each(knownFailures)('known failure: $cause', ({ seeds }) => {
  test.fails.each(seeds)('fuzz8 seed %d', (seed) => {
    const result = fuzzOne8(seed);
    expect(result.status, result.error).toBe('ok');
  });
});
