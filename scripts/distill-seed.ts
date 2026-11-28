import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

interface Mutation {
  kind: string;
  path: (string | number)[];
  newValue?: unknown;
}

function arg(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const seed = Number(arg('--seed'));
const target = resolve(arg('--target', process.cwd())!);
const output = arg('--out');
const maxPasses = Number(arg('--passes', '4'));
const variant = Number(arg('--variant', '1'));
if (!Number.isInteger(seed) || !output) {
  throw new Error('Usage: npx -y tsx scripts/distill-seed.ts --seed N --out path [--target path] [--variant 2|3|4]');
}

const importFromTarget = async (relativePath: string) => {
  const url = pathToFileURL(resolve(target, relativePath)).href;
  return import(url);
};
const randomizer = await importFromTarget('src/__tests__/randomizer.ts');
const fuzz = await importFromTarget('src/__tests__/fuzz-patch.ts');
const api = await importFromTarget('src/index.ts');
const fuzz2 = variant === 2 ? await importFromTarget('src/__tests__/fuzz-patch2.ts') : undefined;
const fuzz3 = variant === 3 ? await importFromTarget('src/__tests__/fuzz-patch3.ts') : undefined;
const fuzz4 = variant === 4 ? await importFromTarget('src/__tests__/fuzz-patch4.ts') : undefined;
// Older targets predate the cross-parser check; without it the distiller
// classifies seeds the way those targets' harnesses did.
const crossParser = await importFromTarget('src/__tests__/fuzz-cross-parser.ts').catch(() => undefined);
const crossParserMismatch: ((toml: string, ours: unknown) => string | undefined) | undefined =
  crossParser?.crossParserMismatch;
const { randomToml, SeededRandom } = randomizer;
const { parse, patch } = api;
const { generateMutation, applyMutation, deepClone, randomTomlFormat } = fuzz;

const generated = randomToml({ seed });
const generatedSource =
  variant === 2
    ? fuzz2!.spaceDottedKeySeparators(generated.toml)
    : variant === 4
      ? fuzz.shortenFractionalSeconds(generated.toml, new SeededRandom(seed + 700_000))
      : generated.toml;
const sourceObject = deepClone(parse(generatedSource));
const mutationCount = 3;
const mutationRng = new SeededRandom(seed + mutationCount * 1_000_000);
const mutations: Mutation[] = [];
const mutationObject = sourceObject as any;
const aotKeyPaths = new Set<string>();
const collectAotKeys = (node: any) => {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'TableArray' && node.key?.item) {
    aotKeyPaths.add((node.key.item.value as string[]).join('.'));
  }
  if (Array.isArray(node.items)) for (const item of node.items) collectAotKeys(item);
  if (node.value) collectAotKeys(node.value);
  if (node.item) collectAotKeys(node.item);
};
collectAotKeys(generated.document);
const isTableLike = (value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
let attempts = 0;
while (mutations.length < mutationCount && attempts < mutationCount * 5) {
  attempts++;
  const mutation = generateMutation(mutationObject, mutationRng, variant === 4, variant === 4);
  if (!mutation) break;
  if (mutation.newValue !== undefined && !isTableLike(mutation.newValue)) {
    const last = mutation.path.at(-1);
    const parentPath = mutation.path.slice(0, -1);
    const stringPath = parentPath.filter(segment => typeof segment === 'string').join('.');
    if (typeof last === 'number' && aotKeyPaths.has(stringPath)) continue;
  }
  applyMutation(mutationObject, mutation);
  mutations.push(mutation);
}
const format = randomTomlFormat(
  new SeededRandom(seed + 500_000),
  variant >= 2,
  variant >= 2,
  variant === 4
);
const targetStatus = (
  variant === 2
    ? fuzz2!.fuzzOne2(seed, mutationCount)
    : variant === 3
      ? fuzz3!.fuzzOne3(seed, mutationCount)
      : variant === 4
        ? fuzz4!.fuzzOne4(seed, mutationCount)
        : fuzz.fuzzOne(seed, mutationCount)
).status;

function normalize(value: unknown): unknown {
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'NaN';
    if (value === Infinity) return 'Infinity';
    if (value === -Infinity) return '-Infinity';
    return value;
  }
  if (value instanceof Date) {
    // Variant 4 compares dates by instant, so the fractional spelling must not
    // count as a difference: writing 750 ms as `.75` and reading back `.750` is
    // a formatting choice, not a round-trip failure.
    return variant === 4
      ? `Date:${value.getTime()}`
      : `Date:${value.constructor.name}:${value.getTime()}:${value.toISOString()}`;
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value)) result[key] = normalize((value as any)[key]);
    return result;
  }
  return value;
}

function getAt(object: any, path: (string | number)[]): unknown {
  let current = object;
  for (const segment of path) {
    if (current == null) return undefined;
    current = current[segment as any];
  }
  return current;
}

function canReplay(object: any, mutation: Mutation): boolean {
  const parent = getAt(object, mutation.path.slice(0, -1));
  if (parent == null || typeof parent !== 'object') return false;
  const last = mutation.path[mutation.path.length - 1];
  if (mutation.kind === 'delete-key' || mutation.kind === 'remove-array-item') {
    return getAt(object, mutation.path) !== undefined;
  }
  if (mutation.kind === 'add-array-item') {
    return Array.isArray(parent) && typeof last === 'number' && last <= parent.length;
  }
  return getAt(object, mutation.path) !== undefined;
}

// The harness reports both cross-parser checks as `cross-parser-mismatch`. The
// distiller keeps them apart so reduction cannot trade an output disagreement
// for a source one, and so the generated test asserts the right thing.
const SOURCE_MISMATCH = 'cross-parser-mismatch:source';
const OUTPUT_MISMATCH = 'cross-parser-mismatch:output';

function failureStatus(source: string, testMutations: Mutation[] = mutations): string {
  let object: any;
  try {
    object = deepClone(parse(source));
  } catch {
    return 'invalid-source';
  }
  // Mirror the harness, which checks the source against smol-toml first.
  if (crossParserMismatch?.(source, parse(source))) return SOURCE_MISMATCH;
  try {
    for (const mutation of testMutations) {
      if (!canReplay(object, mutation)) return 'invalid-mutations';
      applyMutation(object, mutation);
    }
    const result = patch(source, object, format);
    // The harness classifies an unparseable patch output as a round-trip
    // mismatch (fuzz-patch.ts step 6), so mirror that here. Letting the parse
    // throw reach the outer catch would report `patch-fail` and the distiller
    // would refuse a seed the harness just flagged.
    let reparsed: any;
    try {
      reparsed = parse(result);
    } catch {
      return 'roundtrip-mismatch';
    }
    if (JSON.stringify(normalize(object)) !== JSON.stringify(normalize(reparsed))) {
      return 'roundtrip-mismatch';
    }
    return crossParserMismatch?.(result, reparsed) ? OUTPUT_MISMATCH : 'ok';
  } catch {
    return 'patch-fail';
  }
}

function removeRange(lines: string[], start: number, end: number): string {
  return lines.slice(0, start).concat(lines.slice(end)).join('\n');
}

let lines = generatedSource.split(/\r?\n/);
if (lines.at(-1) === '') lines.pop();
const targetFailure =
  targetStatus === 'cross-parser-mismatch' ? failureStatus(lines.join('\n')) : targetStatus;

function isFailure(source: string, testMutations: Mutation[] = mutations): boolean {
  return failureStatus(source, testMutations) === targetFailure;
}

if (!isFailure(lines.join('\n')) || !targetFailure.startsWith(targetStatus)) {
  throw new Error(`Seed ${seed} is not a ${targetStatus} failure under target ${target}`);
}

for (let pass = 0; pass < maxPasses; pass++) {
  let granularity = 2;
  let changed = false;
  while (granularity <= lines.length) {
    const chunkSize = Math.ceil(lines.length / granularity);
    let removed = false;
    for (let start = 0; start < lines.length; start += chunkSize) {
      const end = Math.min(lines.length, start + chunkSize);
      const candidate = removeRange(lines, start, end);
      if (!candidate || isFailure(candidate)) {
        lines.splice(start, end - start);
        removed = true;
        changed = true;
        break;
      }
    }
    if (removed) {
      granularity = Math.max(2, granularity - 1);
    } else if (granularity < lines.length) {
      granularity = Math.min(lines.length, granularity * 2);
    } else {
      break;
    }
  }
  if (!changed) break;
}

// Remove mutations that do not contribute to the failure, then run the line reducer
// again because a shorter mutation list often makes unrelated source structure removable.
for (let index = mutations.length - 1; index >= 0; index--) {
  const candidateMutations = mutations.slice(0, index).concat(mutations.slice(index + 1));
  if (candidateMutations.length > 0 && isFailure(lines.join('\n'), candidateMutations)) {
    mutations.splice(index, 1);
  }
}
for (let pass = 0; pass < maxPasses; pass++) {
  let changed = false;
  for (let index = lines.length - 1; index >= 0; index--) {
    const candidate = lines.slice(0, index).concat(lines.slice(index + 1)).join('\n');
    if (candidate && isFailure(candidate)) {
      lines.splice(index, 1);
      changed = true;
    }
  }
  if (!changed) break;
}

function valueToSource(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'NaN';
    if (value === Infinity) return 'Infinity';
    if (value === -Infinity) return '-Infinity';
    return String(value);
  }
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (value instanceof Date) {
    return `new Date(Date.UTC(${value.getUTCFullYear()}, ${value.getUTCMonth()}, ${value.getUTCDate()}))`;
  }
  if (Array.isArray(value)) return `[${value.map(valueToSource).join(', ')}]`;
  if (value && typeof value === 'object') {
    return `{ ${Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${JSON.stringify(key)}: ${valueToSource(item)}`).join(', ')} }`;
  }
  return JSON.stringify(value);
}

function accessor(path: (string | number)[]): string {
  return 'obj' + path.map(segment => typeof segment === 'number'
    ? `[${segment}]`
    : /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(segment)
      ? `.${segment}`
      : `[${JSON.stringify(segment)}]`).join('');
}

function mutationSource(mutation: Mutation): string {
  const last = mutation.path.at(-1);
  if (mutation.kind === 'delete-key') return `delete ${accessor(mutation.path)};`;
  if (mutation.kind === 'remove-array-item') return `${accessor(mutation.path.slice(0, -1))}.splice(${last}, 1);`;
  if (mutation.kind === 'add-array-item') {
    return `${accessor(mutation.path.slice(0, -1))}.splice(${last}, 0, ${valueToSource(mutation.newValue)});`;
  }
  return `${accessor(mutation.path)} = ${valueToSource(mutation.newValue)};`;
}

function formatSource(value: unknown): string {
  if (value === undefined) return 'undefined';
  return JSON.stringify(value, null, 2)
    .replace(/"([A-Za-z_$][A-Za-z0-9_$]*)":/g, '$1:')
    .replace(/"\\r\\n"/g, "'\\r\\n'")
    .replace(/"\\n"/g, "'\\n'");
}

const source = lines.join('\n');
const postFixObject: any = deepClone(parse(source));
for (const mutation of mutations) applyMutation(postFixObject, mutation);
let expected: string | undefined;
try {
  expected = patch(source, postFixObject, format);
} catch {
  // Failing seeds often fail before a patched document can be rendered.
}
const srcLines = [
  '  const src = dedent`',
  ...source.split('\n').map(line => `    ${line.replaceAll('`', '\\`').replaceAll('${', '\\${')}`),
  '  `;',
  ''
];
// Imported inside the test so an appended regression needs no new top-level
// import in the target file (an unused one would fail lint).
const importCrossParser = "  const { crossParserMismatch } = await import('./fuzz-cross-parser');";
let testLines: string[];
if (targetFailure === SOURCE_MISMATCH) {
  // The source itself is the bug: a parser regression, with no patch step.
  const rejected = crossParserMismatch!(source, parse(source))!.startsWith('smol-toml rejected');
  testLines = rejected
    ? [
        `test.fails('distilled regression for fuzz seed ${seed}', () => {`,
        ...srcLines,
        '  // smol-toml rejects this document, so toml-patch should too.',
        '  expect(() => parse(src)).toThrow();',
        '});'
      ]
    : [
        `test.fails('distilled regression for fuzz seed ${seed}', async () => {`,
        importCrossParser,
        ...srcLines,
        '  // toml-patch and smol-toml read this document differently.',
        '  expect(crossParserMismatch(src, parse(src))).toBeUndefined();',
        '});'
      ];
} else {
  const outputMismatch = targetFailure === OUTPUT_MISMATCH;
  testLines = [
    `test.fails('distilled regression for fuzz seed ${seed}', ${outputMismatch ? 'async ' : ''}() => {`,
    ...(outputMismatch ? [importCrossParser] : []),
    ...srcLines,
    '  const obj = parse(src) as any;',
    ...mutations.map(mutation => `  ${mutationSource(mutation)}`),
    '',
    `  const result = patch(src, obj, ${formatSource(format)});`,
    '  expect(parse(result)).toEqual(obj);',
    ...(outputMismatch
      ? ['  // The output round-trips, but smol-toml rejects it or reads it differently.',
         '  expect(crossParserMismatch(result, parse(result))).toBeUndefined();']
      : []),
    expected === undefined
      ? '  // TODO: assert exact output after the implementation fix.'
      : `  // expect(result).toEqual(${JSON.stringify(expected)});`,
    '});'
  ];
}
const body = [...testLines, ''].join('\n');
writeFileSync(resolve(output), body);
console.log(JSON.stringify({ seed, target, lines: lines.length, mutations: mutations.map(mutation => `${mutation.kind} ${mutation.path.join('.')}`) }));
