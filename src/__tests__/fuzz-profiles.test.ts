import { runProfile, type FuzzProfile } from './fuzz-profiles';

// Seeds a past sweep failed on and a fix repaired. Kept so a regression on one
// is easy to spot.
const historicalProfileSeeds: Partial<Record<FuzzProfile, number[]>> = {
  // A table defined only by a sub-table header in a later array-of-tables entry
  // was replaced by a scalar inside an earlier entry's section with the same key.
  'aot-general': [
    237, 368, 373, 382, 533, 598, 660, 766, 793, 821, 904, 945, 1032, 1036, 1115, 1133,
    1155, 1314, 1443, 1457, 1458, 1489, 1654, 1982, 2072, 2079, 2194, 2278, 2333, 2338,
    2342, 2346, 2375, 2505, 2561, 2612, 2621, 2704, 2706, 2808, 2841, 2923, 3231, 3322,
    3399
  ]
};

for (const [profile, list] of Object.entries(historicalProfileSeeds) as [FuzzProfile, number[]][]) {
  test.each(list)(`historical ${profile} seed %d still passes`, (seed) => {
    const result = runProfile(seed, profile);
    expect(result.status, result.error).toBe('ok');
  });
}

// Seeds that failed in a sweep of seeds 0–3499 of the AOT profiles, each run
// with the mutation count its profile defines. Each group names its readable
// reduction in the "known failures from fuzz7 sweep" block
// of patch.fuzz.test.ts. When a fix makes a seed pass, `test.fails` reports it:
// remove the seed from this list.
const knownFailures: { cause: string; seeds: Partial<Record<FuzzProfile, number[]>> }[] = [
  {
    cause: 'emptying a header-only table in a later entry and removing the earlier entry',
    seeds: { 'aot-general': [2402] }
  },
  {
    cause: 'removing and inserting entries in one array of tables throws "Node not found"',
    seeds: {
      aot: [583, 1310, 1367, 1685, 1825, 2630, 2909],
      'aot-format': [583, 1310, 1367, 1685, 1825, 2630, 2909],
      'aot-general': [887]
    }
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

describe.each(knownFailures)('known failure: $cause', ({ seeds }) => {
  for (const [profile, list] of Object.entries(seeds) as [FuzzProfile, number[]][]) {
    test.fails.each(list)(`${profile} seed %d`, (seed) => {
      const result = runProfile(seed, profile);
      expect(result.status, result.error).toBe('ok');
    });
  }
});
