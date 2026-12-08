/**
 * Directed patch fuzzer for moving implicit tables defined by dotted keys.
 *
 * Each seed rekeys an equal-valued nested table while varying the quoted key
 * characters and parent/descendant depth.
 */
import {
  deepClone,
  deepEqual,
  runFuzz,
  type FuzzContext,
  type GeneratedSource,
  type MutationRun,
  type PatchFuzzResult
} from './fuzz-patch';

interface QuotedKeyMoveSpec {
  parentPath: string[];
  fromKey: string;
  toKey: string;
  subtreeDepth: number;
  mode: 'move-equal' | 'move-plus-edit';
}

const KEY_CASES = [
  { parent: 'root.name', from: 'release', to: 'dev.key' },
  { parent: 'root with spaces', from: 'release key', to: 'dev key' },
  { parent: 'root"quoted', from: 'release\\key', to: 'dev\\key' },
  { parent: 'root\tkey', from: 'release\tkey', to: 'dev\tkey' },
  { parent: '', from: 'release.name', to: 'dev.name' },
  { parent: 'root', from: 'release.name', to: 'dev name' }
];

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

function tomlKey(key: string): string {
  return /^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key);
}

function tableHeader(path: string[]): string {
  return `[${path.map(tomlKey).join('.')}]`;
}

function dottedKey(path: string[]): string {
  return path.map(tomlKey).join('.');
}

function generateDottedKeySource({ seed }: Pick<FuzzContext, 'seed'>): GeneratedSource {
  const normalizedSeed = Math.abs(seed);
  const keyCase = KEY_CASES[Math.floor(normalizedSeed / 18) % KEY_CASES.length];
  const parentDepth = normalizedSeed % 3 + 1;
  const subtreeDepth = Math.floor(normalizedSeed / 3) % 3 + 1;
  const mode = Math.floor(normalizedSeed / 9) % 2 === 0 ? 'move-equal' : 'move-plus-edit';
  const suffix = normalizedSeed.toString(36);
  const parentPath = [
    keyCase.parent,
    ...Array.from({ length: parentDepth - 1 }, (_, index) => `branch_${suffix}_${index}`)
  ];
  const lines = [tableHeader(parentPath), 'main.keep = true'];
  for (let level = 0; level < subtreeDepth; level++) {
    const descendantPath = [
      keyCase.from,
      'desired',
      ...Array.from({ length: level }, (_, index) => `nested_${index}`)
    ];
    const isLastLevel = level === subtreeDepth - 1;
    const leafKey = isLastLevel ? 'approvals' : 'enabled';
    const leafValue = isLastLevel ? normalizedSeed % 5 + 1 : 'true';
    lines.push(`${dottedKey([...descendantPath, leafKey])} = ${leafValue}`);
  }
  lines.push(`${dottedKey([keyCase.from, 'source'])} = "codehost"`);
  lines.push(`${dottedKey([keyCase.from, 'metadata', 'required'])} = true`);

  const spec: QuotedKeyMoveSpec = {
    parentPath,
    fromKey: keyCase.from,
    toKey: keyCase.to,
    subtreeDepth,
    mode
  };
  return {
    source: `${lines.join('\n').trimEnd()}\n`,
    description: 'move dotted-key-defined subtree to a new sibling key',
    metadata: spec
  };
}

function moveQuotedKeySubtree({
  updated,
  context
}: {
  original: unknown;
  updated: unknown;
  context: FuzzContext;
}): MutationRun {
  const spec = context.generated.metadata as QuotedKeyMoveSpec;
  const parent = recordAtPath(updated, spec.parentPath);
  const subtree = parent[spec.fromKey];
  if (!isRecord(subtree)) {
    throw new Error(`Expected a table at ${[...spec.parentPath, spec.fromKey].join('.')}.`);
  }
  if (Object.prototype.hasOwnProperty.call(parent, spec.toKey)) {
    throw new Error(`Destination table ${[...spec.parentPath, spec.toKey].join('.')} already exists.`);
  }

  const movedSubtree = deepClone(subtree);
  if (!isRecord(movedSubtree)) {
    throw new Error(`Could not clone table ${[...spec.parentPath, spec.fromKey].join('.')}.`);
  }
  if (spec.mode === 'move-plus-edit') {
    let editedTable: unknown = movedSubtree.desired;
    for (let level = 0; level < spec.subtreeDepth; level++) {
      if (!isRecord(editedTable)) {
        throw new Error(`Expected a nested table at ${[...spec.parentPath, spec.fromKey, 'desired'].join('.')}.`);
      }
      if (level === spec.subtreeDepth - 1) {
        const approvals = editedTable.approvals;
        if (typeof approvals !== 'number') {
          throw new Error('Expected the moved subtree to end with a numeric approvals value.');
        }
        editedTable.approvals = approvals + 1;
      } else {
        editedTable = editedTable[`nested_${level}`];
      }
    }
  }

  parent[spec.toKey] = movedSubtree;
  delete parent[spec.fromKey];

  return {
    updated,
    descriptions: [
      `${spec.mode} dotted-key table subtree ${[...spec.parentPath, spec.fromKey].join('.')} to ${spec.toKey}`
    ],
    plans: [{
      kind: spec.mode === 'move-equal'
        ? 'move-equal-dotted-key-table-subtree'
        : 'move-plus-edit-dotted-key-table-subtree',
      path: [...spec.parentPath, spec.fromKey],
      newValue: {
        toKey: spec.toKey,
        parentDepth: spec.parentPath.length,
        subtreeDepth: spec.subtreeDepth,
        mode: spec.mode
      }
    }]
  };
}

export function fuzzOne10(seed: number): PatchFuzzResult {
  return runFuzz(seed, {
    mutationCount: 1,
    generateSource: generateDottedKeySource,
    generateFormat: () => undefined,
    mutate: moveQuotedKeySubtree,
    compare: deepEqual,
    variant: '10',
    profile: 'dotted-key-subtree-move'
  });
}
