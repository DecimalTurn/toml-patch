/**
 * Directed patch fuzzer for moving regular-table subtrees, with and without edits.
 *
 * Each seed creates explicit nested section headers, then moves one table to a
 * fresh sibling key. Alternating seeds preserve or edit a nested value to cover
 * both inferred renames and remove-plus-add patches.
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
  mode: 'move-equal' | 'move-plus-edit';
  approvalPath: string[];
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
  const mode = Math.floor(normalizedSeed / 9) % 2 === 0 ? 'move-equal' : 'move-plus-edit';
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

  const approvalPath = [
    'desired',
    ...Array.from({ length: subtreeDepth - 1 }, (_, index) => `nested_${index}`),
    'approvals'
  ];
  const spec: TableMoveSpec = { parentPath, fromKey, toKey, subtreeDepth, mode, approvalPath };
  return {
    source: `${lines.join('\n').trimEnd()}\n`,
    description: 'directed nested table move with equal and edited subtree cases',
    metadata: spec
  };
}

function moveTableSubtree({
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

  const movedSubtree = deepClone(subtree);
  if (!isRecord(movedSubtree)) {
    throw new Error(`Could not clone table ${[...spec.parentPath, spec.fromKey].join('.')}.`);
  }
  if (spec.mode === 'move-plus-edit') {
    let editedTable = movedSubtree;
    for (const segment of spec.approvalPath.slice(0, -1)) {
      const child = editedTable[segment];
      if (!isRecord(child)) {
        throw new Error(`Expected a nested table at ${spec.approvalPath.join('.')}.`);
      }
      editedTable = child;
    }

    const approvalKey = spec.approvalPath[spec.approvalPath.length - 1];
    const approvals = editedTable[approvalKey];
    if (typeof approvals !== 'number') {
      throw new Error(`Expected a numeric leaf at ${spec.approvalPath.join('.')}.`);
    }
    editedTable[approvalKey] = approvals + 1;
  }

  parent[spec.toKey] = movedSubtree;
  delete parent[spec.fromKey];

  return {
    updated,
    descriptions: [
      spec.mode === 'move-equal'
        ? `move equal-valued table subtree ${[...spec.parentPath, spec.fromKey].join('.')} to ${spec.toKey}`
        : `move and edit table subtree ${[...spec.parentPath, spec.fromKey].join('.')} at ${spec.approvalPath.join('.')} to ${spec.toKey}`
    ],
    plans: [{
      kind: spec.mode === 'move-equal' ? 'move-equal-table-subtree' : 'move-plus-edit-table-subtree',
      path: [...spec.parentPath, spec.fromKey],
      newValue: {
        toKey: spec.toKey,
        parentDepth: spec.parentPath.length,
        subtreeDepth: spec.subtreeDepth,
        mode: spec.mode,
        editedPath: spec.mode === 'move-plus-edit' ? spec.approvalPath : []
      }
    }]
  };
}

export function fuzzOne9(seed: number): PatchFuzzResult {
  return runFuzz(seed, {
    mutationCount: 1,
    generateSource: generateTableMoveSource,
    generateFormat: createFormatGenerator(true, true, false),
    mutate: moveTableSubtree,
    compare: deepEqual,
    variant: '9',
    profile: 'table-subtree-move'
  });
}
