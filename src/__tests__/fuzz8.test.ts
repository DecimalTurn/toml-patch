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
