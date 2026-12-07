import dedent from 'dedent';
import { parse } from '../';
import patch from '../patch';
import { fuzzOne10 } from './fuzz-patch10';

const directedSeeds = Array.from({ length: 108 }, (_, index) => index);

test.each(directedSeeds)('fuzz10 seed %d moves a dotted-key-defined subtree', (seed) => {
  const result = fuzzOne10(seed);

  expect(result.status, result.error).toBe('ok');
  expect(result.mutationDescs).toHaveLength(1);
  expect(result.mutationPlans).toHaveLength(1);
  const plan = result.mutationPlans?.[0];
  if (!plan) throw new Error(`fuzz10 seed ${seed} did not record its mutation plan.`);
  const normalizedSeed = Math.abs(seed);
  const mode = Math.floor(normalizedSeed / 9) % 2 === 0 ? 'move-equal' : 'move-plus-edit';
  expect(plan.kind).toBe(mode === 'move-equal'
    ? 'move-equal-dotted-key-table-subtree'
    : 'move-plus-edit-dotted-key-table-subtree');
  expect(plan.newValue).toMatchObject({
    parentDepth: normalizedSeed % 3 + 1,
    subtreeDepth: Math.floor(normalizedSeed / 3) % 3 + 1,
    mode
  });
  expect(result.originalToml).toContain(' = "codehost"');
});

test('fuzz10 seed 0 moves the dotted-key-defined subtree', () => {
  const result = fuzzOne10(0);
  expect(result.originalToml).toEqual(dedent`
    ["root.name"]
    main.keep = true
    release.desired.approvals = 1
    release.source = "codehost"
    release.metadata.required = true
  ` + '\n');
  expect(result.status, result.error).toBe('ok');
});

test('moving an implicit table defined by dotted keys (fuzz10 seed 0)', () => {
  const source = dedent`
    [root]
    main.keep = true
    release.source = "codehost"
    release.desired.approvals = 1
  `;
  const value = parse(source) as Record<string, Record<string, unknown>>;
  value.root.dev = structuredClone(value.root.release);
  delete value.root.release;

  const result = patch(source, value);
  expect(result).toEqual(dedent`
    [root]
    main.keep = true
    dev.source = "codehost"
    dev.desired.approvals = 1
  `);
  expect(parse(result)).toEqual(value);
});
