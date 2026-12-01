/**
 * Patch benchmarks for CodSpeed.
 *
 * In CI, the CodSpeed action runs this script under CPU simulation: it counts
 * the instructions each benchmark executes instead of timing it, so the result
 * barely depends on the runner and a pull request is compared with the base
 * branch without the noise of shared runners. Outside the CodSpeed action the
 * plugin falls back to plain tinybench timing, which is enough to check the
 * script locally.
 *
 * Usage:
 *   pnpm run build
 *   pnpm run codspeed
 *
 * The fixtures are shared with benchmark/patch-benchmark.mjs. smol-toml is not
 * benchmarked here: CodSpeed tracks this package's own code over time, and the
 * comparison with smol-toml stays in the patch harness.
 */
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { Bench } from 'tinybench';
import { withCodSpeed } from '@codspeed/tinybench-plugin';
import { patchFixtures } from './patch-fixtures.mjs';

const distDir = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const importDist = (file) => import(pathToFileURL(join(distDir, file)).href);
const full = await importDist('toml-patch.js');
const lite = await importDist('patch-lite.js');

const implementations = [
  { name: 'full', patch: full.patch },
  { name: 'lite', patch: lite.patch },
];

// Local runs only: CodSpeed runs each benchmark under its own instrument.
const bench = withCodSpeed(new Bench({ time: 200, iterations: 5, warmupTime: 50 }));

for (const [scenario, fixtures] of Object.entries(patchFixtures)) {
  for (const fixture of fixtures) {
    const updated = full.parse(fixture.source);
    fixture.update(updated);

    for (const { name, patch } of implementations) {
      // Check the output once, outside the measured function.
      if (!isDeepStrictEqual(full.parse(patch(fixture.source, updated)), updated)) {
        throw new Error(`patch (${name}) gave the wrong result for ${scenario} ${fixture.name}`);
      }
      bench.add(`patch ${name}: ${scenario} ${fixture.name}`, () => {
        patch(fixture.source, updated);
      });
    }
  }
}

await bench.run();

// Under CodSpeed the plugin measures outside tinybench, which then has no
// results of its own and would print a table of `not-started` rows.
if (bench.tasks.some((task) => task.result.state === 'completed')) {
  console.table(bench.table());
}
