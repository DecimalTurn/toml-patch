/**
 * Compare TOML editing workflows across a registry of patch scenarios.
 * Add a scenario by defining its fixtures, update function, and optional gate
 * alongside the existing entries below.
 *
 * Usage:
 *   pnpm run build
 *   pnpm run bench:patch
 *   node benchmark/patch-benchmark.mjs --verify-only
 *
 * BENCH_BASELINE may point to a built toml-patch.js for same-run comparison.
 * The report is written to benchmark/patch-benchmark.md.
 *
 * Timing is paired (see paired.mjs), to keep shared CI runners from tripping
 * the gates:
 * - A sample runs a fixed number of operations, set per implementation in the
 *   fixture's `iterations`, so every run measures the same work. The baseline
 *   builds use the counts of the build they are compared with.
 * - The script measures in several processes, which it starts itself. Each
 *   times every fixture for a few rounds; a round times every implementation
 *   once, in a rotating order, after a full collection. A full collection keeps
 *   the comparisons of two toml-patch builds within a few percent, but costs
 *   toml-patch part of its throughput relative to smol-toml; the budgets
 *   against smol-toml in thresholds.toml account for that.
 * - A gate compares two implementations through the median of their
 *   per-process ratios, and the reported rate is the median of the processes.
 * - A fixture that crosses its budget is measured in as many processes again,
 *   and fails only when the median over all of them still crosses it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse as parseSmol, stringify as stringifySmol } from 'smol-toml';
import { buildRankedTable, TABLE_NOTE } from './ranked-tables.mjs';
import { checkThresholds } from './check-thresholds.mjs';
import {
  combinedRate,
  combinedRatioRange,
  combinedSlowdown,
  combinedSpread,
  loadBaselineFirst,
  measureRounds,
  PROCESSES,
  reportToParent,
  ROUNDS_PER_PROCESS,
  runProcesses,
  workerTask,
} from './paired.mjs';
import { isEquivalentTomlValue, patchFixtures } from './patch-fixtures.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, '..');
const currentName = '@decimalturn/toml-patch (current)';
const liteName = 'toml-patch-lite';
const smolName = 'smol-toml';
const baselineName = 'toml-patch (baseline)';
const baselineLiteName = 'toml-patch-lite (baseline)';
const defaultImplementations = ['full', 'lite', 'smol', 'baseline', 'baseline-lite'];
const baselineVersion = process.env.BENCH_BASELINE_VERSION;
const smolVersion = JSON.parse(readFileSync(join(rootDir, 'node_modules/smol-toml/package.json'), 'utf8')).version;

const baselinePath = process.env.BENCH_BASELINE
  ? resolve(rootDir, process.env.BENCH_BASELINE)
  : undefined;
if (baselinePath && !existsSync(baselinePath)) {
  throw new Error(`Baseline build not found: ${baselinePath}`);
}
const baselineLitePath = baselinePath ? join(dirname(baselinePath), 'patch-lite.js') : undefined;
if (baselineLitePath && !existsSync(baselineLitePath)) {
  throw new Error(`Baseline lite build not found: ${baselineLitePath}`);
}

// Every other measuring process loads the baseline builds first, so load order
// cannot favor one side of the comparison.
/** @type {Record<string, string | undefined>} */
const buildPaths = {
  current: join(rootDir, 'dist', 'toml-patch.js'),
  lite: join(rootDir, 'dist', 'patch-lite.js'),
  baseline: baselinePath,
  baselineLite: baselineLitePath,
};
const loadOrder = loadBaselineFirst
  ? ['baseline', 'baselineLite', 'current', 'lite']
  : ['current', 'lite', 'baseline', 'baselineLite'];
/** @type {Record<string, any>} */
const builds = {};
for (const key of loadOrder) {
  builds[key] = buildPaths[key] ? await import(pathToFileURL(buildPaths[key]).href) : undefined;
}
const { current, lite, baseline, baselineLite } = builds;
// A separate instance of the current build, which the query string gives, for
// the work around the measurements: building each fixture's updated document
// and checking every implementation's output. Done with `current`, it ran the
// current build's parser on inputs the baseline's never sees, so V8 optimized
// the two identical builds differently, and the current build measured up to
// 10% slower than the baseline on unchanged code.
const helper = await import(`${pathToFileURL(join(rootDir, 'dist', 'toml-patch.js')).href}?helper`);

// Gates comparing the current full and lite builds with the same builds of the
// base branch. Their budgets live under `<operation>.baseline` and
// `<operation>.baseline-lite` in thresholds.toml; without BENCH_BASELINE the
// baseline is not benchmarked and these gates are skipped.
const baselineThresholds = (operation) => [
  { suite: 'fixtures.patch', operation: `${operation}.baseline` },
  { suite: 'fixtures.patch', operation: `${operation}.baseline-lite`, currentName: liteName },
];

// Each scenario takes its fixtures from patch-fixtures.mjs, which the CodSpeed
// benchmarks share. Implementations and reporting are shared, so adding a new
// workload does not require new runners. A sample runs the operation
// `iterations[implementation]` times.
const scenarios = [
  {
    id: 'in-place-edit',
    title: 'Edit existing scalar values',
    description: 'Change several existing root and nested scalar values.',
    implementations: defaultImplementations,
    thresholds: [
      { suite: 'fixtures.patch', operation: 'in-place-edit' },
      ...baselineThresholds('in-place-edit'),
    ],
    fixtures: patchFixtures['in-place-edit'],
  },
  {
    id: 'aot-unrelated-scalar-edit',
    title: 'Edit an unrelated scalar with many top-level AOT scopes',
    description: 'Change one root value while each named AOT owns a nested subtable.',
    implementations: defaultImplementations,
    thresholds: [
      {
        suite: 'fixtures.patch',
        operation: 'aot-unrelated-scalar-edit',
      },
      {
        suite: 'fixtures.patch',
        operation: 'aot-unrelated-scalar-edit.lite',
        currentName: liteName,
      },
      ...baselineThresholds('aot-unrelated-scalar-edit'),
    ],
    fixtures: patchFixtures['aot-unrelated-scalar-edit'],
  },
  {
    id: 'large-document-structural-edit',
    title: 'Add a scalar to a large existing document',
    description: 'Add one root key so patching copies thousands of untouched source ranges.',
    implementations: ['full'],
    fixtures: patchFixtures['large-document-structural-edit'],
  },
  {
    id: 'aot-bulk-add',
    title: 'Add many array-of-tables entries',
    description: 'Add 2,000 entries to a new or existing array of tables.',
    implementations: patchFixtures['aot-bulk-add'][0].implementations,
    fixtures: patchFixtures['aot-bulk-add'],
  },
];

// `iterations` names the fixture count each implementation uses.
const adapters = {
  full: {
    iterations: 'full',
    name: currentName,
    run: (fixture) => current.patch(fixture.source, fixture.updated),
  },
  lite: {
    iterations: 'lite',
    name: liteName,
    run: (fixture) => lite.patch(fixture.source, fixture.updated),
  },
  smol: {
    iterations: 'smol',
    name: smolName,
    run(fixture) {
      const document = parseSmol(fixture.source);
      fixture.update(document);
      return stringifySmol(document);
    },
  },
  baseline: baseline && {
    iterations: 'full',
    name: baselineName,
    run: (fixture) => baseline.patch(fixture.source, fixture.updated),
  },
  'baseline-lite': baselineLite && {
    iterations: 'lite',
    name: baselineLiteName,
    run: (fixture) => baselineLite.patch(fixture.source, fixture.updated),
  },
};

const fixtures = scenarios.flatMap((scenario) => scenario.fixtures.map((fixture) => ({
  ...fixture,
  scenario,
  key: `${scenario.id}:${fixture.name}`,
  updated: (() => {
    const document = helper.parse(fixture.source);
    fixture.update(document);
    return document;
  })(),
})));

function adaptersFor(scenario) {
  return scenario.implementations
    .map((key) => {
      const adapter = adapters[key];
      if (key.startsWith('baseline') && !baseline) return undefined;
      if (!adapter) throw new Error(`Unknown implementation adapter "${key}" in scenario "${scenario.id}"`);
      return adapter;
    })
    .filter(Boolean);
}

/**
 * Times every implementation of a fixture for this process's rounds, after a
 * warm-up, and returns each one's rate per round (operations per second).
 *
 * @param {any} fixture
 * @param {Array<{ name: string, iterations: string, run: (fixture: any) => unknown }>} scenarioAdapters
 */
function measureFixture(fixture, scenarioAdapters) {
  const implementations = scenarioAdapters.map((adapter) => {
    const iterations = fixture.iterations?.[adapter.iterations];
    if (!Number.isInteger(iterations) || iterations < 1) {
      throw new Error(`${fixture.key} has no iteration count for ${adapter.name}`);
    }
    for (let i = 0; i < 3; i++) adapter.run(fixture);
    return { name: adapter.name, iterations, run: () => adapter.run(fixture) };
  });
  return measureRounds(implementations);
}

// A measuring process times the fixtures its task names and hands the samples
// to the parent, which does everything else.
if (workerTask) {
  const { only } = workerTask;
  const measured = new Map();
  for (const fixture of fixtures) {
    if (only && only.key !== fixture.key) continue;
    const scenarioAdapters = adaptersFor(fixture.scenario)
      .filter((adapter) => !only || only.names.includes(adapter.name));
    measured.set(fixture.key, measureFixture(fixture, scenarioAdapters));
  }
  reportToParent(measured);
}

function verifyFixture(fixture) {
  for (const adapter of adaptersFor(fixture.scenario)) {
    const output = adapter.run(fixture);
    const actual = helper.parse(output);
    if (!isEquivalentTomlValue(actual, fixture.updated)) {
      throw new Error(`${adapter.name} failed semantic validation for ${fixture.key}`);
    }
  }
}

for (const fixture of fixtures) verifyFixture(fixture);

if (process.argv.includes('--verify-only')) {
  console.log(`Verified ${fixtures.length} fixtures across ${scenarios.length} scenarios without timing.`);
  process.exit(0);
}

const scriptArgs = process.argv.slice(2);
console.log(`Measuring in ${PROCESSES} processes of ${ROUNDS_PER_PROCESS} rounds each.`);
const runs = runProcesses(__filename, scriptArgs);
/** Per fixture key, what each process measured. */
const processesByFixture = new Map(fixtures.map((fixture) => [fixture.key, runs.map((run) => run.get(fixture.key))]));

const rates = new Map();
for (const fixture of fixtures) {
  console.log(`${fixture.scenario.id} ${fixture.name}`);
  const processes = processesByFixture.get(fixture.key);
  for (const adapter of adaptersFor(fixture.scenario)) {
    const hz = combinedRate(processes, adapter.name);
    rates.set(`${adapterKeyForName(adapter.name)}:${fixture.key}`, hz);
    console.log(
      `  ${adapter.name} x ${hz.toLocaleString('en-US', { maximumFractionDigits: hz < 100 ? 2 : 0 })} ops/sec ` +
      `±${combinedSpread(processes, adapter.name).toFixed(2)}% ` +
      `(median of ${processes.length} processes × ${ROUNDS_PER_PROCESS} rounds)`
    );
  }
}

function adapterKeyForName(name) {
  return Object.entries(adapters).find(([, adapter]) => adapter?.name === name)?.[0];
}

let thresholdFailed = false;
for (const scenario of scenarios.filter((item) => item.thresholds)) {
  for (const { suite, operation, currentName: thresholdCurrentName = currentName } of scenario.thresholds) {
    const failed = checkThresholds({
      suite,
      currentName: thresholdCurrentName,
      operations: [{
        name: operation,
        fixtures: scenario.fixtures.map((fixture) => fixture.name),
        hzFor: (implementation, fixtureName) =>
          rates.get(`${adapterKeyForName(implementation)}:${scenario.id}:${fixtureName}`),
        slowdownFor: (current, reference, fixtureName) =>
          combinedSlowdown(processesByFixture.get(`${scenario.id}:${fixtureName}`), current, reference),
        recheck: (current, reference, fixtureName) => {
          const key = `${scenario.id}:${fixtureName}`;
          const again = runProcesses(__filename, scriptArgs, { only: { key, names: [current, reference] } },
            PROCESSES, PROCESSES);
          return combinedSlowdown([...processesByFixture.get(key), ...again.map((run) => run.get(key))],
            current, reference);
        },
      }],
    });
    thresholdFailed = failed || thresholdFailed;
  }
}

const reportLines = [
  '# 🧩 Patch benchmarks',
  '',
  'Full and lite patching are compared with smol-toml. The smol-toml method parses the document, updates the object, and stringifies it. Timings include each implementation’s complete operation; fixture creation and correctness checks are outside the timed section.',
  '',
  '⚠️ These performance numbers can be volatile.',
  '',
  TABLE_NOTE,
  '',
  baseline
    ? 'Current and base-branch full and lite patch builds are compared in the same run.'
    : 'No base build was supplied; the current-versus-baseline performance gate is skipped.',
  '',
];

/** @param {string | undefined} version */
const packageLabel = (version) => version
  ? `@decimalturn/toml-patch@${version}`
  : '@decimalturn/toml-patch';
const implementationLabels = new Map([
  [currentName, '@decimalturn/toml-patch (full, current)'],
  [liteName, '@decimalturn/toml-patch (lite, current)'],
  [smolName, `smol-toml@${smolVersion}`],
  [baselineName, `${packageLabel(baselineVersion)} (full, baseline)`],
  [baselineLiteName, `${packageLabel(baselineVersion)} (lite, baseline)`],
]);

for (const scenario of scenarios) {
  const scenarioAdapters = adaptersFor(scenario);
  const nameById = new Map(scenarioAdapters.map((adapter) => [adapterKeyForName(adapter.name), adapter.name]));
  reportLines.push(`## ${scenario.title}`, '', scenario.description, '');

  for (const fixture of scenario.fixtures) {
    const key = `${scenario.id}:${fixture.name}`;
    reportLines.push(buildRankedTable({
      heading: `🧩 ${scenario.title}, ${fixture.name}`,
      rows: scenarioAdapters.map((adapter) => ({
        id: adapterKeyForName(adapter.name),
        label: implementationLabels.get(adapter.name) ?? adapter.name,
        hz: rates.get(`${adapterKeyForName(adapter.name)}:${key}`),
      })),
      includeRank: true,
      changes: baseline ? [
        { compareId: 'baseline', currentId: 'full' },
        { compareId: 'baseline-lite', currentId: 'lite' },
      ] : [],
      changeFor: (currentId, compareId) => combinedRatioRange(
        processesByFixture.get(key), nameById.get(currentId), nameById.get(compareId)),
    }));
  }
}

const reportPath = join(__dirname, 'patch-benchmark.md');
writeFileSync(reportPath, `${reportLines.join('\n')}\n`);
console.log(`Report written to ${reportPath}`);
if (thresholdFailed) process.exitCode = 1;
