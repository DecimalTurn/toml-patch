import { runComposableProfile, type ComposableFuzzProfile } from './fuzz-profiles';

// Seeds a past sweep failed on and a fix repaired. Kept so a regression on one
// is easy to spot.
const historicalProfileSeeds: Partial<Record<ComposableFuzzProfile, number[]>> = {
  // Removing and inserting entries in one array of tables merged them into a
  // single edit of the whole array: patch() threw "Node not found".
  aot: [
    583, 1310, 1367, 1685, 1825, 2630, 2909,
    // An Add at the front shifted the index of the entry whose keys changed,
    // and the shifted keys were merged into a wrong edit of that entry.
    1399
  ],
  'aot-format': [
    583, 1310, 1367, 1685, 1825, 2630, 2909,
    1399,
    // The same merge with inlineTableStart 2 defined a key twice, and with
    // inlineTableStart 0 dropped the intermediate key of a nested array of
    // tables.
    1204, 2053, 2124,
    // Replacing a table with a nested array of tables whose entry has a
    // sub-table (inlineTableStart 2) flattened the sub-table into dotted keys
    // above the new `[[…]]` header.
    914, 2363
  ],
  // A table defined only by a sub-table header in a later array-of-tables entry
  // was replaced by a scalar inside an earlier entry's section with the same key.
  'aot-general': [
    237, 368, 373, 382, 533, 598, 660, 766, 793, 821, 904, 945, 1032, 1036, 1115, 1133,
    1155, 1314, 1443, 1457, 1458, 1489, 1654, 1982, 2072, 2079, 2194, 2278, 2333, 2338,
    2342, 2346, 2375, 2505, 2561, 2612, 2621, 2704, 2706, 2808, 2841, 2923, 3231, 3322,
    3399,
    // Replacing a nested array of tables inside an entry with an empty table
    // dropped the key.
    2402,
    // Removing an entry and inserting a scalar, which turns the array of
    // tables into an inline array, threw "Node not found".
    887
  ]
};

for (const [profile, list] of Object.entries(historicalProfileSeeds) as [ComposableFuzzProfile, number[]][]) {
  test.each(list)(`historical ${profile} seed %d still passes`, (seed) => {
    const result = runComposableProfile(seed, profile);
    expect(result.status, result.error).toBe('ok');
  });
}
