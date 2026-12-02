/**
 * Benchmark parse and stringify on every fixture the project tracks.
 *
 * Compares toml-patch (the current build) against smol-toml and @iarna/toml on
 * smol-toml's two benchmark documents plus three representative small documents
 * from the iarna corpus.
 *
 * Usage:
 *   pnpm run bench
 *   pnpm run bench:all
 *   pnpm run bench -- --versions 3.0.2
 *
 * Options:
 *   --all              Benchmark every fixture in both corpora instead of the
 *                      curated set, covering the single-type and scaling
 *                      documents the curated set leaves out.
 *   --list             Print the fixtures that would run and exit.
 *   --versions <list>  Comma-separated published toml-patch versions to also
 *                      benchmark (installed to .bench-cache on first use).
 *   --type <type>      Run only `parse` or `stringify`; defaults to both.
 *
 * Timing is paired (see paired.mjs). The script measures in several processes,
 * which it starts itself. Each times every fixture for a few rounds; a round
 * times every implementation once, in a rotating order, after a minor garbage
 * collection. A full collection would slow toml-patch more than smol-toml; see
 * paired.mjs. Comparisons use the median of the per-process ratios. A sample
 * makes a fixed number of calls, calibrated per fixture on the current build;
 * the baseline and published versions make as many, and the baseline's Temporal
 * variant as many as the current one, so the comparison with them measures the
 * same work. A fixture that crosses its budget is measured in as many processes
 * again, and fails only when the median over all of them still crosses it.
 */

import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { execSync } from 'child_process';
import mri from 'mri';
import { Temporal } from '@js-temporal/polyfill';
import { checkThresholds } from './check-thresholds.mjs';
import { buildRankedTable, buildReport } from './ranked-tables.mjs';
import {
  calibrateIterations,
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

const __dirname = dirname(fileURLToPath(import.meta.url));

const CURRENT_IMPL = 'toml-patch (current)';
const BASELINE_IMPL = 'toml-patch (baseline)';
const BASELINE_VERSION = process.env.BENCH_BASELINE_VERSION;
const SMOL_TEMPORAL = 'smol-toml (Temporal)';
const CURRENT_TEMPORAL = 'toml-patch (current, Temporal)';
const BASELINE_TEMPORAL = 'toml-patch (baseline, Temporal)';
const MARKDOWN_PATH = join(__dirname, '..', 'benchmark-fixtures.md');

globalThis.Temporal ??= Temporal;

const { versions, baseline, all, list, type } = mri(process.argv.slice(2).filter((arg) => arg !== '--'), {
  boolean: ['all', 'list'],
  string: ['versions', 'baseline', 'type'],
});
if (type && !['parse', 'stringify'].includes(type)) {
  throw new Error(`Unknown benchmark type "${type}"; expected "parse" or "stringify".`);
}
const runParse = !type || type === 'parse';
const runStringify = !type || type === 'stringify';

const SMOL_FIXTURES_DIR = join(__dirname, '../submodules/smol-toml/bench/testfiles');
const IARNA_FIXTURES_DIR = join(__dirname, '../submodules/iarna-toml/benchmark');

// The curated set the pull request gate runs: the two smol-toml documents plus
// the iarna spec example.
const CURATED_FIXTURES = [
  { dir: SMOL_FIXTURES_DIR, name: 'toml-spec-example', label: 'smol-toml spec example' },
  { dir: SMOL_FIXTURES_DIR, name: '5mb-mixed', label: 'smol-toml 5MB mixed' },
  { dir: IARNA_FIXTURES_DIR, name: '0A-spec-01-example-v0.4.0', label: 'iarna spec example v0.4.0' },
];

/** Every `.toml` file in both corpora, labelled where a curated label exists. */
function corpusFixtures() {
  const labels = new Map(CURATED_FIXTURES.map(({ name, label }) => [name, label]));
  return [SMOL_FIXTURES_DIR, IARNA_FIXTURES_DIR]
    .flatMap((dir) => readdirSync(dir)
      .filter((file) => file.endsWith('.toml'))
      .sort()
      .map((file) => ({ dir, name: file.slice(0, -'.toml'.length) })))
    .map(({ dir, name }) => ({ dir, name, label: labels.get(name) }));
}

const FIXTURES = (all ? corpusFixtures() : CURATED_FIXTURES).map(({ dir, name, label }) => ({
  name,
  label,
  title: label ? `${label} (${name}.toml)` : `${name}.toml`,
  data: readFileSync(join(dir, `${name}.toml`), 'utf8'),
}));

if (list) {
  for (const fixture of FIXTURES) console.log(fixture.title);
  process.exit(0);
}

const IMPLEMENTATIONS = [
  { name: CURRENT_IMPL, path: join(__dirname, '../dist/toml-patch.js') },
  { name: 'smol-toml', path: join(__dirname, '../node_modules/smol-toml') },
  { name: '@iarna/toml', path: join(__dirname, '../submodules/iarna-toml/toml.js') },
];

/** Installs a published version of @decimalturn/toml-patch to a cache directory. */
function installPackageToCache(packageName, version) {
  const cacheDir = join(__dirname, '../.bench-cache');
  const cacheKey = version ? `${packageName.replace(/[/@ ]/g, '-')}-${version}` : packageName.replace(/[/@ ]/g, '-');
  const versionDir = join(cacheDir, cacheKey);
  const modulePath = join(versionDir, 'node_modules', packageName);
  const spec = version ? `${packageName}@${version}` : packageName;

  // A measuring process uses what its parent installed.
  if ((version !== 'latest' || workerTask) && existsSync(modulePath)) {
    return modulePath;
  }
  if (version === 'latest' && existsSync(versionDir)) {
    rmSync(versionDir, { recursive: true, force: true });
  }
  if (!existsSync(versionDir)) {
    mkdirSync(versionDir, { recursive: true });
  }
  console.log(`  Installing ${spec} to cache...`);
  try {
    execSync(
      `npm install --prefix "${versionDir}" --no-save --no-package-lock ${spec}`,
      { stdio: 'pipe' }
    );
    if (existsSync(modulePath)) {
      console.log(`  Cached ${spec}`);
      return modulePath;
    }
    throw new Error('Installation completed but module not found');
  } catch (error) {
    console.error(`  Failed to install ${spec}: ${error.message}`);
    return null;
  }
}

// Prepend published versions requested via --versions (e.g. "3.0.5").
if (versions) {
  const versionImpls = [];
  for (const version of versions.split(',').map((v) => v.trim())) {
    const modulePath = installPackageToCache('@decimalturn/toml-patch', version);
    if (modulePath) {
      const pkgPath = join(modulePath, 'package.json');
      const resolvedVersion = existsSync(pkgPath)
        ? JSON.parse(readFileSync(pkgPath, 'utf8')).version || version
        : version;
      versionImpls.push({ name: `toml-patch (v${resolvedVersion})`, path: modulePath });
    }
  }
  IMPLEMENTATIONS.unshift(...versionImpls);
}

// Add the build to compare against. CI points this at the base branch, so the
// Ratio column reports the branch against branch comparison. Relative paths are
// resolved from the repository root.
const baselinePath = baseline ?? process.env.BENCH_BASELINE;
if (baselinePath) {
  const resolvedBaseline = resolve(join(__dirname, '..'), baselinePath);
  if (!existsSync(resolvedBaseline)) {
    throw new Error(`Baseline build not found: ${resolvedBaseline}`);
  }
  IMPLEMENTATIONS.push({ name: BASELINE_IMPL, path: resolvedBaseline });
}

/** Resolves a package directory to its entry point and imports it. */
async function loadModule(modulePath) {
  const absPath = resolve(__dirname, modulePath);
  let importPath = absPath;

  const pkgJsonPath = join(absPath, 'package.json');
  if (existsSync(pkgJsonPath)) {
    const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
    const entry =
      (pkg.exports && (typeof pkg.exports === 'string'
        ? pkg.exports
        : pkg.exports.import ||
          (pkg.exports['.'] && (typeof pkg.exports['.'] === 'string'
            ? pkg.exports['.']
            : pkg.exports['.'].import)))) ||
      pkg.module ||
      pkg.main;
    if (entry) importPath = join(absPath, entry);
  }

  return import(pathToFileURL(importPath).href);
}

function createParseRunner(TOML, name) {
  if (name === 'smol-toml') return (toml) => TOML.parse(toml, { useLegacyDate: true, maxDepth: 1010 });
  if (name === SMOL_TEMPORAL) return (toml) => TOML.parse(toml, { useLegacyDate: false, maxDepth: 1010 });
  if (name === CURRENT_IMPL) return (toml) => TOML.parse(toml, { temporal: false });
  if (name === CURRENT_TEMPORAL || name === BASELINE_TEMPORAL) return (toml) => TOML.parse(toml, { temporal: true });
  return (toml) => TOML.parse(toml);
}

// Match the smol-toml README: every implementation stringifies the same object,
// parsed by smol-toml with legacy Date values. A fixture smol-toml cannot parse
// has no shared input, so it stays parse-only.
const referenceToml = await loadModule(join(__dirname, '../node_modules/smol-toml'));
const parsedFixtures = [];
if (runStringify) {
  for (const fixture of FIXTURES) {
    try {
      parsedFixtures.push({
        ...fixture,
        value: referenceToml.parse(fixture.data, { useLegacyDate: true, maxDepth: 1010 }),
      });
    } catch (error) {
      console.warn(`Skipping ${fixture.name} stringify: smol-toml could not parse it (${error.message})`);
    }
  }
}

// A sample lasts about this long for the fastest-running fixtures; a call that
// takes longer than this is timed once per sample.
const SAMPLE_SECONDS = 0.1;
const LARGE_FIXTURE_BYTES = 1_000_000;
// A full collection before each sample would slow toml-patch more than
// smol-toml; see paired.mjs.
const COLLECTION = 'minor';

/** The fixtures of each operation, with the input its runners take. */
const operations = [
  ...(runParse ? [{ name: 'parse', fixtures: FIXTURES.map((fixture) => ({ ...fixture, input: fixture.data })) }] : []),
  ...(runStringify ? [{ name: 'stringify', fixtures: parsedFixtures.map((fixture) => ({ ...fixture, input: fixture.value })) }] : []),
];

// A measuring process loads the implementations, times the fixtures its task
// names and hands the samples to the parent, which does everything else.
if (workerTask) {
  // Every other process loads the baseline before the current build, so load
  // order cannot favor one side of the comparison.
  const modules = new Map();
  for (const impl of loadBaselineFirst ? [...IMPLEMENTATIONS].reverse() : IMPLEMENTATIONS) {
    try {
      modules.set(impl.name, await loadModule(impl.path));
    } catch (error) {
      console.error(`Skipping ${impl.name}: could not load (${error.message})`);
    }
  }

  // Every runner of an operation: one per implementation, plus the Date and
  // Temporal parse variants, as in the upstream README. Published versions and
  // the baseline time as many calls per sample as the current build, and the
  // baseline's Temporal variant as many as the current one, so the comparison
  // with it measures the same work.
  const runners = { parse: [], stringify: [] };
  for (const impl of IMPLEMENTATIONS) {
    const TOML = modules.get(impl.name);
    if (!TOML) continue;
    const countFrom = impl.name === BASELINE_IMPL || impl.name.startsWith('toml-patch (v')
      ? CURRENT_IMPL
      : undefined;
    const parseNames = [impl.name];
    if (impl.name === 'smol-toml') parseNames.push(SMOL_TEMPORAL);
    if (impl.name === CURRENT_IMPL) parseNames.push(CURRENT_TEMPORAL);
    if (impl.name === BASELINE_IMPL) parseNames.push(BASELINE_TEMPORAL);
    for (const name of parseNames) {
      runners.parse.push({
        name,
        countFrom: name === BASELINE_TEMPORAL ? CURRENT_TEMPORAL : countFrom,
        fn: createParseRunner(TOML, name),
      });
    }
    if (typeof TOML.stringify === 'function') {
      runners.stringify.push({ name: impl.name, countFrom, fn: (value) => TOML.stringify(value) });
    }
  }

  const { only } = workerTask;
  const measured = new Map();
  for (const operation of operations) {
    for (const fixture of operation.fixtures) {
      const key = `${operation.name}:${fixture.name}`;
      if (only && only.key !== key) continue;
      const fixtureRunners = runners[operation.name].filter((runner) => !only || only.names.includes(runner.name));
      measured.set(key, measureFixture(fixture, fixtureRunners));
    }
  }
  reportToParent(measured);
}

/**
 * Times every runner that handles the fixture's input for this process's
 * rounds and returns each one's rate per round. The current build's calls per
 * sample are calibrated once, after a warm-up; the builds compared with it
 * reuse its count.
 */
function measureFixture({ name, data, input }, runners) {
  const large = data.length > LARGE_FIXTURE_BYTES;
  const iterations = new Map();
  const usable = [];
  for (const runner of runners) {
    const run = () => runner.fn(input);
    try {
      run();
    } catch {
      console.warn(`Skipping ${runner.name} on ${name}: failed`);
      continue;
    }
    // A call on a large document is long enough to warm itself up.
    for (let i = 0; i < (large ? 1 : 50); i++) run();
    if (!runner.countFrom) iterations.set(runner.name, calibrateIterations(run, SAMPLE_SECONDS, COLLECTION));
    usable.push({ runner, run });
  }
  return measureRounds(usable.map(({ runner, run }) => ({
    name: runner.name,
    run,
    iterations: iterations.get(runner.name) ||
      iterations.get(runner.countFrom) ||
      calibrateIterations(run, SAMPLE_SECONDS, COLLECTION),
  })), { collection: COLLECTION });
}

const scriptArgs = process.argv.slice(2);
console.log(`Measuring in ${PROCESSES} processes of ${ROUNDS_PER_PROCESS} rounds each.`);
const runs = runProcesses(fileURLToPath(import.meta.url), scriptArgs);

/**
 * Combines what the processes measured for one operation. Returns the rates for
 * the report and, per fixture, the per-process samples that the gates and the
 * Change column compare.
 */
function combineOperation({ name: operation, fixtures }) {
  const results = [];
  const measured = new Map();
  for (const fixture of fixtures) {
    const key = `${operation}:${fixture.name}`;
    const processes = runs.map((run) => run.get(key)).filter(Boolean);
    measured.set(fixture.name, processes);
    console.log(`${operation} ${fixture.name}`);
    for (const impl of new Set(processes.flatMap((samples) => [...samples.keys()]))) {
      const hz = combinedRate(processes, impl);
      results.push({ fixture: fixture.name, impl, hz });
      console.log(
        `  ${impl} x ${hz.toLocaleString('en-US', { maximumFractionDigits: hz < 100 ? 2 : 0 })} ops/sec ` +
        `±${combinedSpread(processes, impl).toFixed(2)}% ` +
        `(median of ${processes.length} processes × ${ROUNDS_PER_PROCESS} rounds)`
      );
    }
  }
  return { operation, results, measured };
}

const [parse, stringify] = ['parse', 'stringify'].map((name) => {
  const operation = operations.find((item) => item.name === name);
  return operation && combineOperation(operation);
});

/**
 * Writes per-fixture ranked tables like the smol-toml README. A baseline run
 * keeps the CI Ratio column comparing the current build with the baseline.
 */
function writeMarkdown() {
  const comparisonName = IMPLEMENTATIONS.some((impl) => impl.name === BASELINE_IMPL)
    ? BASELINE_IMPL
    : null;
  const smolVersion = JSON.parse(readFileSync(join(__dirname, '../node_modules/smol-toml/package.json'), 'utf8')).version;
  const versions = {
    [CURRENT_IMPL]: '@decimalturn/toml-patch',
    [BASELINE_IMPL]: BASELINE_VERSION
      ? `@decimalturn/toml-patch@${BASELINE_VERSION} (baseline)`
      : '@decimalturn/toml-patch (baseline)',
    [CURRENT_TEMPORAL]: '@decimalturn/toml-patch (Temporal, current)',
    [BASELINE_TEMPORAL]: BASELINE_VERSION
      ? `@decimalturn/toml-patch@${BASELINE_VERSION} (Temporal, baseline)`
      : '@decimalturn/toml-patch (Temporal, baseline)',
    'smol-toml': `smol-toml@${smolVersion}`,
    [SMOL_TEMPORAL]: `smol-toml@${smolVersion} (Temporal)`,
    '@iarna/toml': `@iarna/toml@${JSON.parse(readFileSync(join(__dirname, '../submodules/iarna-toml/package.json'), 'utf8')).version}`,
  };

  /** Reader-facing implementation name, e.g. `smol-toml@1.9.0 (Date)`. */
  const implementationLabel = (name, benchmarkType) => {
    const suffix = name === CURRENT_IMPL
      ? benchmarkType === 'Parse' ? ' (Date, current)' : ' (current)'
      : name === 'smol-toml' && benchmarkType === 'Parse' ? ' (Date)' : '';
    return (versions[name] ?? name) + suffix;
  };

  /** One ranked table per fixture, with the parse Date/Temporal variants. */
  const tablesFor = (benchmarkType, { results, measured }, tableFixtures) => {
    const ids = [...new Set([
      ...IMPLEMENTATIONS.map(({ name }) => name),
      ...(benchmarkType === 'Parse' ? [SMOL_TEMPORAL, CURRENT_TEMPORAL] : []),
      ...(benchmarkType === 'Parse' && comparisonName ? [BASELINE_TEMPORAL] : []),
    ])];
    return tableFixtures.map((fixture) => buildRankedTable({
      heading: `${benchmarkType === 'Parse' ? '📖' : '✍️'} ${benchmarkType}, ${fixture.title}`,
      rows: ids.map((id) => ({
        id,
        label: implementationLabel(id, benchmarkType),
        hz: results.find((result) => result.fixture === fixture.name && result.impl === id)?.hz,
      })),
      includeRank: true,
      ratio: comparisonName ? { compareId: comparisonName, currentId: CURRENT_IMPL } : undefined,
      changes: benchmarkType === 'Parse' && comparisonName
        ? [{ compareId: BASELINE_TEMPORAL, currentId: CURRENT_TEMPORAL }]
        : [],
      changeFor: (currentId, compareId) =>
        combinedRatioRange(measured.get(fixture.name), currentId, compareId),
    }));
  };

  const markdown = buildReport({
    title: type ? `${type === 'parse' ? 'Parse' : 'Stringify'} Benchmark Results` : 'Fixture Benchmark Results',
    tables: [
      ...(parse ? tablesFor('Parse', parse, FIXTURES) : []),
      ...(stringify ? tablesFor('Stringify', stringify, parsedFixtures) : []),
    ],
  });

  const reportPath = type
    ? join(__dirname, `../benchmark-fixtures-${type}.md`)
    : MARKDOWN_PATH;
  writeFileSync(reportPath, markdown, 'utf8');
  console.log(`\n${markdown}`);
  console.log(`\nBenchmark results written to ${reportPath}`);
}

writeMarkdown();

// CI gate: fail when the current build's throughput drops below the budgets
// configured for the fixture suite in thresholds.toml: against smol-toml under
// `<operation>`, and against the base branch build under `<operation>.baseline`.
/** Gate inputs for one measured operation, with paired slowdowns and rechecks. */
function gateOperations({ operation: name, results, measured }) {
  const operation = {
    fixtures: [...measured.keys()],
    hzFor: (impl, fixture) =>
      results.find((result) => result.fixture === fixture && result.impl === impl)?.hz,
    slowdownFor: (current, reference, fixture) =>
      combinedSlowdown(measured.get(fixture), current, reference),
    recheck: (current, reference, fixture) => {
      const key = `${name}:${fixture}`;
      const again = runProcesses(fileURLToPath(import.meta.url), scriptArgs,
        { only: { key, names: [current, reference] } }, PROCESSES, PROCESSES);
      return combinedSlowdown([...measured.get(fixture), ...again.map((run) => run.get(key))], current, reference);
    },
  };
  return [{ ...operation, name }, { ...operation, name: `${name}.baseline` }];
}

const thresholdFailed = checkThresholds({
  suite: 'fixtures',
  currentName: CURRENT_IMPL,
  operations: [
    ...(parse ? gateOperations(parse) : []),
    ...(stringify ? gateOperations(stringify) : []),
  ],
});

if (thresholdFailed) process.exitCode = 1;
