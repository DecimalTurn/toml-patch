/**
 * Directed patch fuzzer for relocating value-identical regular-table subtrees.
 *
 * Each seed creates explicit nested section headers, then moves one table to a
 * fresh sibling key without changing its value. This forces diff() to infer a
 * rename while patch() must update the descendant section headers too.
 */
import {
  createFormatGenerator,
  deepClone,
  deepEqual,
  runFuzz,
  type FuzzContext,
  type GeneratedSource,
  type MutationRun,
  type PatchFuzzResult
} from './fuzz-patch';
import { SeededRandom } from './randomizer';

interface TableMoveSpec {
  parentPath: string[];
  fromKey: string;
  toKey: string;
  subtreeDepth: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

function recordAtPath(value: unknown, path: string[]): Record<string, unknown> {
  let current = value;
  for (const segment of path) {
    if (!isRecord(current) || !isRecord(current[segment])) {
      throw new Error(`Expected a table at ${path.join('.')}.`);
    }
    current = current[segment];
  }
  if (!isRecord(current)) {
    throw new Error(`Expected a table at ${path.join('.') || '<root>'}.`);
  }
  return current;
}

function tableHeader(path: string[]): string {
  return `[${path.join('.')}]`;
}

function generateTableMoveSource({ seed }: Pick<FuzzContext, 'seed'>): GeneratedSource {
  const normalizedSeed = Math.abs(seed);
  const suffix = normalizedSeed.toString(36);
  const parentDepth = normalizedSeed % 3 + 1;
  const subtreeDepth = Math.floor(normalizedSeed / 3) % 3 + 1;
  const parentPath = ['r', 'ref-rule', `scope_${suffix}`].slice(0, parentDepth);
  const isReportedShape = parentDepth === 2;
  const fromKey = isReportedShape ? 'release' : `release_${suffix}`;
  const toKey = isReportedShape ? 'dev' : `dev_${suffix}`;
  const keepKey = isReportedShape ? 'main' : `main_${suffix}`;
  const rng = new SeededRandom(normalizedSeed + 9_000_000);
  const sourcePath = [...parentPath, fromKey];
  const lines = [
    tableHeader([...parentPath, keepKey]),
    'source = "codehost"',
    'keep = true',
    '',
    tableHeader(sourcePath),
    'source = "codehost"',
    `revision = ${rng.nextRange(1, 9999)}`,
    ''
  ];

  let descendantPath = [...sourcePath, 'desired'];
  for (let level = 0; level < subtreeDepth; level++) {
    lines.push(tableHeader(descendantPath));
    lines.push(level === subtreeDepth - 1
      ? `approvals = ${rng.nextRange(1, 5)}`
      : `enabled = ${rng.chance(0.5)}`);
    lines.push('');
    descendantPath = [...descendantPath, `nested_${level}`];
  }

  lines.push(
    tableHeader([...sourcePath, 'metadata']),
    `required = ${rng.chance(0.5)}`
  );

  const spec: TableMoveSpec = { parentPath, fromKey, toKey, subtreeDepth };
  return {
    source: `${lines.join('\n').trimEnd()}\n`,
    description: 'directed equal-valued nested table move',
    metadata: spec
  };
}

function moveEqualTableSubtree({
  updated,
  context
}: {
  original: unknown;
  updated: unknown;
  context: FuzzContext;
}): MutationRun {
  const spec = context.generated.metadata as TableMoveSpec;
  const parent = recordAtPath(updated, spec.parentPath);
  const subtree = parent[spec.fromKey];

  if (!isRecord(subtree)) {
    throw new Error(`Expected ${[...spec.parentPath, spec.fromKey].join('.')} to be a table.`);
  }
  if (Object.prototype.hasOwnProperty.call(parent, spec.toKey)) {
    throw new Error(`Destination table ${[...spec.parentPath, spec.toKey].join('.')} already exists.`);
  }

  parent[spec.toKey] = deepClone(subtree);
  delete parent[spec.fromKey];

  return {
    updated,
    descriptions: [
      `move equal-valued table subtree ${[...spec.parentPath, spec.fromKey].join('.')} to ${spec.toKey}`
    ],
    plans: [{
      kind: 'move-equal-table-subtree',
      path: [...spec.parentPath, spec.fromKey],
      newValue: {
        toKey: spec.toKey,
        parentDepth: spec.parentPath.length,
        subtreeDepth: spec.subtreeDepth
      }
    }]
  };
}

export function fuzzOne9(seed: number): PatchFuzzResult {
  return runFuzz(seed, {
    mutationCount: 1,
    generateSource: generateTableMoveSource,
    generateFormat: createFormatGenerator(true, true, false),
    mutate: moveEqualTableSubtree,
    compare: deepEqual,
    variant: '9',
    profile: 'equal-subtree-rename'
  });
}
