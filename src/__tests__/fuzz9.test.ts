import { fuzzOne9 } from './fuzz-patch9';

const directedSeeds = Array.from({ length: 36 }, (_, index) => index);

test.each(directedSeeds)('fuzz9 seed %d exercises its directed table move', (seed) => {
  const result = fuzzOne9(seed);

  expect(result.status, result.error).toBe('ok');
  expect(result.mutationDescs).toHaveLength(1);
  expect(result.mutationPlans).toHaveLength(1);

  const plan = result.mutationPlans?.[0];
  if (!plan) throw new Error(`fuzz9 seed ${seed} did not record its mutation plan.`);

  const normalizedSeed = Math.abs(seed);
  const parentDepth = normalizedSeed % 3 + 1;
  const subtreeDepth = Math.floor(normalizedSeed / 3) % 3 + 1;
  const mode = Math.floor(normalizedSeed / 9) % 2 === 0 ? 'move-equal' : 'move-plus-edit';
  const toKey = parentDepth === 2 ? 'dev' : `dev_${normalizedSeed.toString(36)}`;
  const editedPath = [
    'desired',
    ...Array.from({ length: subtreeDepth - 1 }, (_, index) => `nested_${index}`),
    'approvals'
  ];
  expect(plan.kind).toBe(mode === 'move-equal'
    ? 'move-equal-table-subtree'
    : 'move-plus-edit-table-subtree');
  expect(plan.path).toHaveLength(parentDepth + 1);
  expect(plan.newValue).toEqual({
    toKey,
    parentDepth,
    subtreeDepth,
    mode,
    editedPath: mode === 'move-plus-edit' ? editedPath : []
  });

  const source = result.originalToml;
  if (source === undefined) throw new Error(`fuzz9 seed ${seed} did not retain its source TOML.`);
  expect(source).toContain(`[${plan.path.join('.')}.desired]`);

  const patched = result.patchedToml;
  if (patched === undefined) throw new Error(`fuzz9 seed ${seed} did not retain its patched TOML.`);
  const oldPath = plan.path.join('.');
  expect(patched).not.toContain(`[${oldPath}.desired]`);
});
