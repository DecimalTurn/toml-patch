import {
  createDefaultMutationStrategy,
  createFormatGenerator,
  deepEqual,
  normalizeNewlines,
  runFuzz,
  shortenFractionalSeconds,
  type FuzzConfig,
  type FuzzComparator,
  type PatchFuzzResult
} from './fuzz-patch';
import { aotRemovalMutationStrategy, generateAotSource } from './fuzz-patch5';
import { SeededRandom } from './randomizer';

/** A reusable configuration for the shared fuzz harness, distinct from a numbered suite variant. */
export type ComposableFuzzProfile = 'aot' | 'aot-format' | 'aot-general' | 'general-format';

const formatComparator: FuzzComparator = (expected, actual, format) =>
  deepEqual(normalizeNewlines(expected, format), normalizeNewlines(actual, format));

// Each profile defines how many mutations a seed applies; pass `mutationCount`
// only to override it while investigating a seed.
export function composableProfileConfig(
  profile: ComposableFuzzProfile,
  mutationCount?: number
): FuzzConfig {
  const config = baseComposableProfileConfig(profile);
  return mutationCount === undefined ? config : { ...config, mutationCount };
}

function baseComposableProfileConfig(profile: ComposableFuzzProfile): FuzzConfig {
  switch (profile) {
    case 'aot':
      return {
        mutationCount: 3,
        generateSource: generateAotSource,
        generateFormat: () => undefined,
        mutate: aotRemovalMutationStrategy,
        compare: deepEqual,
        variant: '5',
        profile
      };
    case 'aot-format':
      return {
        mutationCount: 3,
        generateSource: generateAotSource,
        generateFormat: createFormatGenerator(true, true, true),
        mutate: aotRemovalMutationStrategy,
        compare: formatComparator,
        variant: '5',
        profile
      };
    case 'aot-general':
      return {
        mutationCount: 3,
        generateSource: generateAotSource,
        generateFormat: () => undefined,
        mutate: createDefaultMutationStrategy(),
        variant: '5',
        profile
      };
    case 'general-format':
      return {
        mutationCount: 3,
        sourceTransforms: [
          (source, context) => shortenFractionalSeconds(
            source,
            new SeededRandom(context.seed + 700_000)
          )
        ],
        generateFormat: createFormatGenerator(true, true, true),
        mutate: createDefaultMutationStrategy({ subSecondDates: true, dateFocus: true }),
        compare: formatComparator,
        variant: '1',
        profile
      };
  }
}

export function runComposableProfile(
  seed: number,
  profile: ComposableFuzzProfile,
  mutationCount?: number
): PatchFuzzResult {
  return runFuzz(seed, composableProfileConfig(profile, mutationCount));
}
