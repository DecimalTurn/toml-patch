/**
 * Patch fixtures shared by the patch benchmark harness
 * (benchmark/patch-benchmark.mjs) and the CodSpeed benchmarks
 * (benchmark/codspeed.bench.mjs).
 *
 * A fixture has a TOML `source` and an `update` that edits the parsed document
 * into the patch target. `iterations` is the number of operations one sample of
 * the patch harness runs per implementation, sized for roughly 50–100 ms per
 * sample on the CI runners; CodSpeed ignores it.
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
};
