/**
 * Patch fuzz harness variant 8: whole-document replacement with Faker data.
 *
 * Every other variant starts from one document and applies a few targeted
 * edits. This one generates two unrelated documents `a` and `b` with Faker,
 * writes `a` with stringify() and patches it with `b`, so a single patch has to
 * add, remove, replace and retype values across the whole document at once.
 * Both documents draw their keys from one small pool, so they share enough
 * keys for the diff to pair values instead of replacing everything.
 *
 * The checks are the shared harness's: `parse(patch(stringify(a), b))` must
 * equal `b`, and smol-toml must read the patched output the same way.
 */
import { Faker, base, en } from '@faker-js/faker';
import { parse, stringify } from '../index';
import { deepEqual, runFuzz, type GeneratedSource, type PatchFuzzResult } from './fuzz-patch';

// Faker's date helpers default to the current time; a fixed reference date
// keeps every seed reproducible.
const REFERENCE_DATE = new Date('2026-01-01T00:00:00.000Z');
const MAX_DEPTH = 4;

// Keys that need quoting or escaping in TOML. One may join a seed's key pool.
const AWKWARD_KEYS = ['first name', 'a.b', 'quote"d', 'back\\slash', 'café', '', '123', '-dash', 'tab\tkey'];

interface FakerDocuments {
  /** The document written with stringify() as the patch source. */
  original: Record<string, unknown>;
  /** The document the source is patched with. */
  target: Record<string, unknown>;
}

function createFaker(seed: number): Faker {
  const faker = new Faker({ locale: [en, base] });
  faker.seed(seed);
  faker.setDefaultRefDate(REFERENCE_DATE);
  return faker;
}

/** weightedArrayElement() rejects a zero weight; drop those choices first. */
function pick<T>(faker: Faker, choices: { weight: number; value: T }[]): T {
  return faker.helpers.weightedArrayElement(choices.filter(choice => choice.weight > 0));
}

function keyPool(faker: Faker): string[] {
  const size = faker.number.int({ min: 6, max: 12 });
  const keys = faker.helpers.uniqueArray(() => faker.word.noun(), size);
  if (faker.datatype.boolean({ probability: 0.3 })) {
    keys.push(faker.helpers.arrayElement(AWKWARD_KEYS));
  }
  return keys;
}

function randomString(faker: Faker): string {
  return faker.helpers.arrayElement([
    () => faker.person.fullName(),
    () => faker.internet.email(),
    () => faker.lorem.words({ min: 1, max: 4 }),
    () => faker.lorem.sentence(),
    () => faker.lorem.lines({ min: 2, max: 3 }),
    () => faker.string.sample({ min: 1, max: 12 }),
    () => faker.location.city(),
    () => ''
  ])();
}

function randomScalar(faker: Faker): unknown {
  return pick<() => unknown>(faker, [
    { weight: 4, value: () => randomString(faker) },
    { weight: 2, value: () => faker.number.int({ min: -1_000_000_000, max: 1_000_000_000 }) },
    { weight: 1, value: () => faker.number.float({ min: -1_000_000, max: 1_000_000, fractionDigits: 3 }) },
    { weight: 1, value: () => faker.datatype.boolean() },
    { weight: 1, value: () => faker.date.past() }
  ])();
}

function randomArray(faker: Faker, keys: string[], depth: number): unknown[] {
  const length = faker.number.int({ min: 0, max: 4 });
  const kind = pick(faker, [
    { weight: 3, value: 'same-scalars' },
    { weight: 1, value: 'mixed-scalars' },
    { weight: depth < MAX_DEPTH ? 3 : 0, value: 'tables' },
    { weight: depth < MAX_DEPTH ? 1 : 0, value: 'arrays' }
  ]);
  if (kind === 'same-scalars') {
    const first = randomScalar(faker);
    const makeLike = (): unknown => {
      if (typeof first === 'string') return randomString(faker);
      if (typeof first === 'boolean') return faker.datatype.boolean();
      if (first instanceof Date) return faker.date.past();
      return faker.number.int({ min: -1000, max: 1000 });
    };
    return length === 0 ? [] : [first, ...Array.from({ length: length - 1 }, makeLike)];
  }
  if (kind === 'mixed-scalars') return Array.from({ length }, () => randomScalar(faker));
  if (kind === 'tables') return Array.from({ length }, () => randomTable(faker, keys, depth + 1));
  return Array.from({ length }, () => randomArray(faker, keys, depth + 1));
}

function randomTable(faker: Faker, keys: string[], depth: number): Record<string, unknown> {
  const table: Record<string, unknown> = {};
  const count = faker.number.int({ min: depth === 0 ? 2 : 0, max: depth === 0 ? 8 : 5 });
  for (const key of faker.helpers.arrayElements(keys, count)) {
    table[key] = pick<() => unknown>(faker, [
      { weight: 5, value: () => randomScalar(faker) },
      { weight: depth < MAX_DEPTH ? 2 : 0, value: () => randomTable(faker, keys, depth + 1) },
      { weight: 2, value: () => randomArray(faker, keys, depth) }
    ])();
  }
  return table;
}

/**
 * The two documents for a seed. Both are read back from stringify() output,
 * so they hold exactly what a TOML document can, for example an integral
 * float as an integer.
 */
export function generateFakerDocuments(seed: number): FakerDocuments {
  const faker = createFaker(seed);
  const keys = keyPool(faker);
  const roundTrip = (value: Record<string, unknown>, role: string) => {
    let toml: string;
    try {
      toml = stringify(value);
    } catch (error: any) {
      throw new Error(`stringify() threw on document ${role}: ${error.message}`);
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = parse(toml) as Record<string, unknown>;
    } catch (error: any) {
      throw new Error(`stringify() wrote document ${role} as invalid TOML: ${error.message}`);
    }
    if (!deepEqual(parsed, parse(stringify(parsed)))) {
      throw new Error(`stringify() does not round-trip document ${role}`);
    }
    return parsed;
  };
  const original = roundTrip(randomTable(faker, keys, 0), 'a');
  const target = roundTrip(randomTable(faker, keys, 0), 'b');
  return { original, target };
}

function generateFakerSource({ seed }: { seed: number }): GeneratedSource {
  const documents = generateFakerDocuments(seed);
  return {
    source: stringify(documents.original),
    description: 'faker documents a and b',
    metadata: documents
  };
}

export function fuzzOne8(seed: number): PatchFuzzResult {
  return runFuzz(seed, {
    mutationCount: 1,
    generateSource: generateFakerSource,
    generateFormat: () => undefined,
    mutate: ({ context }) => ({
      updated: (context.generated.metadata as FakerDocuments).target,
      descriptions: ['replace document a with document b']
    }),
    compare: deepEqual,
    variant: '8',
    profile: 'faker'
  });
}
