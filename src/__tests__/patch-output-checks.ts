import { parseAst } from 'vitest/node';

/**
 * Static analysis used by meta.patch-output.test.ts.
 *
 * Finds the tests that call `patch` without ever comparing its whole output to an expected
 * string. Such tests usually only reparse the output, which misses formatting regressions.
 */

export interface PatchTest {
  title: string;
  line: number;
  /** Whether the test compares the whole string returned by `patch` */
  checksFullOutput: boolean;
}

type Node = { type: string; start: number; [key: string]: any };

// `patch` and the names it is imported as when a file tests both distributions
const PATCH_FUNCTION_NAMES = new Set(['patch', 'patchFull', 'patchLite']);
const TEST_FUNCTION_NAMES = new Set(['test', 'it']);
const FULL_OUTPUT_MATCHERS = new Set([
  'toBe',
  'toEqual',
  'toStrictEqual',
  'toMatchSnapshot',
  'toMatchInlineSnapshot'
]);

/**
 * Lists the tests of a file that call `patch`, directly or through a helper of the same file.
 * Calls that are only expected to throw are ignored since they have no output to check.
 */
export function findPatchTests(source: string): PatchTest[] {
  const program = parseAst(source, { lang: 'ts' }) as unknown as Node;
  const helpers = collectNamedFunctions(program);
  const tests: PatchTest[] = [];

  walk(program, node => {
    const callback = getTestCallback(node);
    if (!callback) return true;

    const reachableCode = [callback, ...collectCalledHelpers(callback, helpers)];
    if (reachableCode.some(callsPatch)) {
      tests.push({
        title: getTitle(node, source),
        line: source.slice(0, node.start).split('\n').length,
        checksFullOutput: reachableCode.some(checksFullOutput)
      });
    }
    return false;
  });

  return tests;
}

/** Visits every node. Children are skipped when the visitor returns false. */
function walk(node: Node, visit: (node: Node) => boolean): void {
  if (!visit(node)) return;
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child.type === 'string') walk(child, visit);
    }
  }
}

function isFunction(node: Node | null | undefined): node is Node {
  return node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression' ||
    node?.type === 'FunctionDeclaration';
}

/** Returns the name at the root of a callee: `test` for `test.fails.each(cases)(...)` */
function getRootName(callee: Node): string | undefined {
  switch (callee.type) {
    case 'Identifier': return callee.name;
    case 'MemberExpression': return getRootName(callee.object);
    case 'CallExpression': return getRootName(callee.callee);
    case 'TaggedTemplateExpression': return getRootName(callee.tag);
    default: return undefined;
  }
}

function getTestCallback(node: Node): Node | undefined {
  if (node.type !== 'CallExpression' || !TEST_FUNCTION_NAMES.has(getRootName(node.callee) ?? '')) {
    return undefined;
  }
  return node.arguments.find(isFunction);
}

function getTitle(testCall: Node, source: string): string {
  const title = testCall.arguments[0];
  return title.type === 'Literal' ? title.value : source.slice(title.start, title.end);
}

function collectNamedFunctions(program: Node): Map<string, Node> {
  const functions = new Map<string, Node>();
  walk(program, node => {
    if (node.type === 'FunctionDeclaration') functions.set(node.id.name, node);
    if (node.type === 'VariableDeclarator' && isFunction(node.init)) functions.set(node.id.name, node.init);
    return true;
  });
  return functions;
}

function collectCalledHelpers(code: Node, helpers: Map<string, Node>, found = new Set<Node>()): Set<Node> {
  walk(code, node => {
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier') {
      const helper = helpers.get(node.callee.name);
      if (helper && !found.has(helper)) {
        found.add(helper);
        collectCalledHelpers(helper, helpers, found);
      }
    }
    return true;
  });
  return found;
}

function isPatchCall(node: Node): boolean {
  return node.type === 'CallExpression' && node.callee.type === 'Identifier' &&
    PATCH_FUNCTION_NAMES.has(node.callee.name);
}

/**
 * Matches `expect(() => patch(...)).toThrow()` and helpers such as
 * `expectPatchError(() => patch(...))`. A `.not.toThrow()` check does not match since the
 * call succeeds and returns an output.
 */
function isErrorCheck(node: Node): boolean {
  if (node.type !== 'CallExpression') return false;
  const { callee } = node;

  if (callee.type === 'Identifier') {
    return /^expect\w*Error$/.test(callee.name) && isFunction(node.arguments[0]);
  }

  return callee.type === 'MemberExpression' && /^toThrow/.test(callee.property.name) &&
    callee.object.type === 'CallExpression' && callee.object.callee.name === 'expect' &&
    isFunction(callee.object.arguments[0]);
}

function callsPatch(code: Node): boolean {
  let found = false;
  walk(code, node => {
    if (isPatchCall(node)) found = true;
    return !found && !isErrorCheck(node);
  });
  return found;
}

/** Whether a node is a partial matcher such as `expect.stringContaining('x = 1')` */
function isAsymmetricMatcher(node: Node): boolean {
  return node.type === 'CallExpression' && getRootName(node.callee) === 'expect';
}

function checksFullOutput(code: Node): boolean {
  // Variables holding the exact string returned by `patch`
  const outputNames = new Set<string>();
  const isPatchOutput = (node: Node): boolean => {
    if (node.type === 'ParenthesizedExpression' || node.type === 'TSAsExpression') {
      return isPatchOutput(node.expression);
    }
    return isPatchCall(node) || (node.type === 'Identifier' && outputNames.has(node.name));
  };

  let found = false;
  walk(code, node => {
    if (node.type === 'VariableDeclarator' && node.init && isPatchOutput(node.init)) {
      outputNames.add(node.id.name);
    }
    if (node.type === 'AssignmentExpression' && isPatchOutput(node.right)) {
      outputNames.add(node.left.name);
    }

    // expect(<patch output>).<matcher>(<expected>)
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' &&
        FULL_OUTPUT_MATCHERS.has(node.callee.property.name)) {
      const expectCall = node.callee.object;
      const [expected] = node.arguments;
      if (expectCall.type === 'CallExpression' && expectCall.callee.name === 'expect' &&
          isPatchOutput(expectCall.arguments[0]) &&
          // Comparing two patch outputs says nothing about what they contain
          !(expected && (isPatchOutput(expected) || isAsymmetricMatcher(expected)))) {
        found = true;
      }
    }
    return !found;
  });
  return found;
}
