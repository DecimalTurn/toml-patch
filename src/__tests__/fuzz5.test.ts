import { parse } from '../index';
import { fuzzOne5, generateAotSource } from './fuzz-patch5';
import { runProfile, type FuzzProfile } from './fuzz-profiles';

const structureSeeds = Array.from({ length: 100 }, (_, index) => index);

test('generates interleaved nested AOT ownership and empty subtables', () => {
  const seed = 17;
  const source = generateAotSource({ seed }).source;
  const parsed = parse(source) as any;
  const parent = parsed[`twist_${seed.toString(36)}_0`];

  expect(parent).toHaveLength(2);
  expect(parent[0].branch['leaf.items'].length).toBeGreaterThanOrEqual(2);
  expect(parent[0].branch.tail).toBeDefined();
  expect(parent[1].branch.empty).toEqual({});
  expect(parent[1].branch['leaf.items']).toHaveLength(1);
});

test('rotates deterministically through varied AOT mutation classes', () => {
  const expected = [
    'remove AOT entry',
    'add object AOT entry',
    'append non-object AOT value',
    'edit existing AOT value'
  ];
  const results = expected.map((_, seed) => fuzzOne5(seed, 1));

  expect(results.every(result => result.originalToml !== undefined && result.patchedToml !== undefined)).toBe(true);
  expect(results.map(result => result.mutationDescs?.[0]?.split(' at ')[0])).toEqual(expected);
  expect(results.every(result => result.status === 'ok')).toBe(true);
  expect(results.map(result => result.patchedToml)).toEqual(
    expected.map((_, seed) => fuzzOne5(seed, 1).patchedToml)
  );
});

test('fuzz5 seed 112 round-trips three varied AOT mutations', () => {
  const result = fuzzOne5(112, 3);
  expect(result.status, result.error).toBe('ok');
});

test.each(structureSeeds)('fuzz5 seed %d round-trips structure-first AOT edits', (seed) => {
  const result = fuzzOne5(seed, 1);
  expect(result.status, result.error).toBe('ok');
});

// Seeds that failed in a sweep of seeds 0–3499 with three mutations, beyond the
// ranges this suite scans. The `aot`, `aot-format` and `aot-general` profiles
// (fuzz-profiles.ts) run fuzz5's AOT generator with other mutation and format
// strategies. Each group names its readable reduction in the "known failures
// from the array-of-tables fuzz sweep" block of patch.fuzz.test.ts. When a fix
// makes a seed pass, `test.fails` reports it: remove the seed from this list.
type KnownFailureRunner = 'fuzz5' | FuzzProfile;

const knownFailures: { cause: string; seeds: Partial<Record<KnownFailureRunner, number[]>> }[] = [
  {
    cause: 'header-only table in a later entry shadowed by an earlier array of tables',
    seeds: {
      'aot-general': [
        237, 368, 373, 382, 533, 598, 660, 766, 793, 821, 904, 945, 1032, 1036, 1115, 1133,
        1155, 1314, 1443, 1457, 1458, 1489, 1654, 1982, 2072, 2079, 2194, 2278, 2333, 2338,
        2342, 2346, 2375, 2402, 2505, 2561, 2612, 2621, 2704, 2706, 2808, 2841, 2923, 3231,
        3322, 3399
      ]
    }
  },
  {
    cause: 'removing and inserting entries in one array of tables throws "Node not found"',
    seeds: {
      fuzz5: [1145, 2630, 2881],
      aot: [583, 1310, 1367, 1685, 1825, 2630, 2909],
      'aot-format': [583, 1310, 1367, 1685, 1825, 2630, 2909],
      'aot-general': [887]
    }
  },
  {
    cause: 'appending a string to a nested array of tables while reshuffling parent entries',
    seeds: { fuzz5: [1894] }
  },
  {
    cause: 'removing and inserting entries that own sub-tables duplicates a key (inlineTableStart 2)',
    seeds: { 'aot-format': [1204, 2053] }
  },
  {
    cause: 'removing nested and parent entries writes a dotted key before an array-of-tables header (inlineTableStart 2)',
    seeds: { 'aot-format': [914, 2363] }
  },
  {
    cause: 'removing the entry that owns a sub-table, then inserting around it',
    seeds: { aot: [1399], 'aot-format': [1399] }
  },
  {
    cause: 'inline rewrite of a nested array of tables drops its intermediate key (inlineTableStart 0)',
    seeds: { 'aot-format': [2124] }
  }
];

const runKnownFailure = (runner: KnownFailureRunner, seed: number) =>
  runner === 'fuzz5' ? fuzzOne5(seed, 3) : runProfile(seed, runner, 3);

describe.each(knownFailures)('known failure: $cause', ({ seeds }) => {
  for (const [runner, list] of Object.entries(seeds) as [KnownFailureRunner, number[]][]) {
    test.fails.each(list)(`${runner} seed %d with three mutations`, (seed) => {
      const result = runKnownFailure(runner, seed);
      expect(result.status, result.error).toBe('ok');
    });
  }
});
