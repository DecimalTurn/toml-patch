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

// Seeds that failed in a sweep of seeds 0–999. Each group names its readable
// reduction in the "regressions from fuzz8 sweep" block of patch.fuzz.test.ts.
// When a fix makes a seed pass, `test.fails` reports it: move the seed to a
// list of passing seeds.
const knownFailures: { cause: string; seeds: number[] }[] = [
  {
    // 149 of the 1,000 seeds; these are the first ten.
    cause: 'adding an array of tables at the root throws "Node not found"',
    seeds: [0, 2, 4, 5, 6, 14, 26, 51, 59, 70]
  }
];

describe.each(knownFailures)('known failure: $cause', ({ seeds }) => {
  test.fails.each(seeds)('fuzz8 seed %d', (seed) => {
    const result = fuzzOne8(seed);
    expect(result.status, result.error).toBe('ok');
  });
});
