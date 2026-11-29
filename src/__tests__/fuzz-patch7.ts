/**
 * Patch fuzz harness variant 7: variant 5's structure-first AOT generator and
 * mutation rotation, with three mutations per seed instead of one.
 *
 * A single mutation keeps variant 5 failures easy to attribute, but most AOT
 * bugs only appear when edits combine, such as removing one entry and
 * inserting another in the same array. For a given seed and mutation count the
 * generated source and mutations are identical to variant 5's; only the
 * default mutation count and the reported variant differ.
 */
import { deepEqual, runFuzz, type PatchFuzzResult } from './fuzz-patch';
import { aotMutationStrategy, generateAotSource } from './fuzz-patch5';

export function fuzzOne7(seed: number, mutationCount = 3): PatchFuzzResult {
  return runFuzz(seed, {
    mutationCount,
    generateSource: generateAotSource,
    generateFormat: () => undefined,
    mutate: aotMutationStrategy,
    compare: deepEqual,
    variant: '7',
    profile: 'aot'
  });
}
