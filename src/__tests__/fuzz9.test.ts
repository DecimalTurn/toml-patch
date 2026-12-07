import { fuzzOne9 } from './fuzz-patch9';

const directedSeeds = Array.from({ length: 27 }, (_, index) => index);

test.each(directedSeeds)('fuzz9 seed %d moves an equal-valued nested table subtree', (seed) => {
  const result = fuzzOne9(seed);

  expect(result.status, result.error).toBe('ok');
  expect(result.mutationDescs).toHaveLength(1);
  expect(result.mutationPlans).toHaveLength(1);

  const plan = result.mutationPlans?.[0];
  if (!plan) throw new Error(`fuzz9 seed ${seed} did not record its mutation plan.`);

  const normalizedSeed = Math.abs(seed);
  const parentDepth = normalizedSeed % 3 + 1;
  const subtreeDepth = Math.floor(normalizedSeed / 3) % 3 + 1;
  expect(plan.kind).toBe('move-equal-table-subtree');
  expect(plan.path).toHaveLength(parentDepth + 1);
  expect(plan.newValue).toEqual({
    toKey: parentDepth === 2 ? 'dev' : `dev_${normalizedSeed.toString(36)}`,
    parentDepth,
    subtreeDepth
  });

  const source = result.originalToml;
  if (source === undefined) throw new Error(`fuzz9 seed ${seed} did not retain its source TOML.`);
  expect(source).toContain(`[${plan.path.join('.')}.desired]`);
});
