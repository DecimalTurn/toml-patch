import { isDeepStrictEqual } from 'node:util';

/**
 * Patch fixtures shared by the patch benchmark harness
 * (benchmark/patch-benchmark.mjs) and the CodSpeed benchmarks
 * (benchmark/codspeed.bench.mjs).
 *
 * A fixture has a TOML `source` and an `update` that edits the parsed document
 * into the patch target. `iterations` is the number of operations one sample of
 * the patch harness runs per implementation. The bulk-add fixtures intentionally
 * use one operation per sample; CodSpeed ignores this value.
 */

const representativeSource = [
  'title = "TOML Example"',
  'description = "A representative document for benchmarking"',
  'version = "1.0.0"',
  'enabled = true',
  'port = 8080',
  'threshold = 0.75',
  '',
  '[server]',
  'host = "localhost"',
  'ports = [8000, 8001, 8002]',
  '',
  '[owner]',
  'name = "Tom Preston-Werner"',
  'dob = 1979-05-27',
  '',
].join('\n');

function makeAotSource(familyCount) {
  const lines = ['unrelated_value = 0', ''];
  for (let family = 0; family < familyCount; family++) {
    const key = `scope_${String(family).padStart(4, '0')}`;
    lines.push(
      `[[${key}.entries]]`,
      `id = ${family}`,
      '',
      `[${key}.entries.options]`,
      'enabled = true',
      ''
    );
  }
  return `${lines.join('\n')}\n`;
}

function makeFlatPrimitiveSource(keyCount) {
  const lines = Array.from({ length: keyCount }, (_, index) =>
    `setting_${String(index).padStart(4, '0')} = ${index}`
  );
  return `${lines.join('\n')}\n`;
}

const largeFlatPrimitiveSource = makeFlatPrimitiveSource(4096);

function makeAotEntries(count) {
  return Array.from({ length: count }, (_, id) => ({ id, name: `item ${id}` }));
}

export function isEquivalentTomlValue(actual, expected) {
  if (isDeepStrictEqual(actual, expected)) return true;
  if (Array.isArray(actual) || Array.isArray(expected)) {
    return Array.isArray(actual) && Array.isArray(expected) &&
      actual.length === expected.length &&
      actual.every((value, index) => isEquivalentTomlValue(value, expected[index]));
  }
  if (actual === null || expected === null || typeof actual !== 'object' || typeof expected !== 'object') {
    return false;
  }

  const isPlainRecord = (value) => {
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || prototype === Object.prototype;
  };
  if (!isPlainRecord(actual) || !isPlainRecord(expected)) return false;

  const actualKeys = Object.keys(actual);
  const expectedKeys = Object.keys(expected);
  return actualKeys.length === expectedKeys.length &&
    actualKeys.every(key =>
      Object.prototype.hasOwnProperty.call(expected, key) &&
      isEquivalentTomlValue(actual[key], expected[key])
    );
}

/** Fixtures by scenario id. */
export const patchFixtures = {
  'in-place-edit': [{
    name: 'representative-document',
    source: representativeSource,
    iterations: { full: 100, lite: 400, smol: 8000 },
    update(document) {
      document.version = '1.0.1';
      document.port = 9090;
      document.enabled = false;
      document.server.host = '127.0.0.1';
    },
  }],
  'primitive-source-edit': [{
    name: 'large-flat-document-first-primitive',
    source: largeFlatPrimitiveSource,
    expectedOutput: largeFlatPrimitiveSource.replace(
      'setting_0000 = 0\n',
      'setting_0000 = 999999\n'
    ),
    iterations: { full: 1 },
    implementations: ['full'],
    update(document) {
      document.setting_0000 = 999999;
    },
  }],
  'large-document-structural-edit': [{
    name: 'large-flat-document-add-scalar',
    source: largeFlatPrimitiveSource,
    expectedOutput: `${largeFlatPrimitiveSource}added_setting = 999999\n`,
    iterations: { full: 1 },
    implementations: ['full'],
    update(document) {
      document.added_setting = 999999;
    },
  }],
  'aot-unrelated-scalar-edit': [
    { familyCount: 64, iterations: { full: 8, lite: 30, smol: 400 } },
    { familyCount: 256, iterations: { full: 2, lite: 8, smol: 100 } },
    { familyCount: 1024, iterations: { full: 1, lite: 2, smol: 25 } },
  ].map(({ familyCount, iterations }) => ({
    name: `aot-scopes-${familyCount}`,
    source: makeAotSource(familyCount),
    iterations,
    update(document) {
      document.unrelated_value = 1;
    },
  })),
  'aot-bulk-add': [
    {
      name: 'new-array-2000',
      source: 'title = "x"\n',
      iterations: { full: 1 },
      implementations: ['full'],
      update(document) {
        document.items = makeAotEntries(2000);
      },
    },
    {
      name: 'existing-array-2000',
      source: 'title = "x"\n\n[[items]]\nid = -1\nname = "seed"\n',
      iterations: { full: 1 },
      implementations: ['full'],
      update(document) {
        document.items = [{ id: -1, name: 'seed' }, ...makeAotEntries(2000)];
      },
    },
  ],
};
