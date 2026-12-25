import { readdirSync, readFileSync } from 'fs';
import { basename, join } from 'path';
import dedent from 'dedent';
import { findPatchTests } from './patch-output-checks';
import { knownGaps } from './patch-output-known-gaps';

/**
 * Metatest: every test that calls `patch` must compare its whole output to an expected string.
 *
 * Reparsing the output only proves that the values are right. It says nothing about comments,
 * spacing, quote styles or anything else that `patch` is meant to preserve.
 */

const HOW_TO_FIX = dedent`
  Compare the whole patched string, preferably using dedent:

    expect(patch(existing, updated)).toBe(dedent\`
      [server]
      port = 8080
    \`);

  Join an array of lines instead when the test depends on CRLF or a lone CR.
  Reparsing the output is still welcome, but only in addition to this check.
`;

// Files where tests cannot spell out the expected output
const isExempt = (file: string) =>
  // Random documents and edits
  basename(file).includes('fuzz') ||
  // Compares the CST of every fixture file after calling TomlDocument.patch
  file === 'roundtrip.patch-parse.test.ts';

// Files dedicated to patch must have at least one full output check
const isNamedAfterPatch = (file: string) => basename(file).includes('patch');

// Every file with tests calling patch is checked, including the ones dedicated to formatting,
// comments and other features
const patchTestFiles = readdirSync(__dirname, { recursive: true, encoding: 'utf8' })
  .map(file => file.replaceAll('\\', '/'))
  .filter(file => /\.test\.(ts|mjs)$/.test(file))
  .filter(file => file !== basename(__filename))
  .filter(file => !isExempt(file))
  .map(file => ({ file, patchTests: findPatchTests(readFileSync(join(__dirname, file), 'utf8')) }))
  .filter(({ file, patchTests }) => patchTests.length > 0 || isNamedAfterPatch(file))
  .sort((a, b) => a.file.localeCompare(b.file));

const patchTestFileNames = patchTestFiles.map(({ file }) => file);

describe('test files calling patch check its full output', () => {
  test('should find the test files calling patch', () => {
    expect(patchTestFileNames).toContain('patch.test.ts');
    expect(patchTestFileNames).toContain('patch-lite.test.ts');
    expect(patchTestFileNames).toContain('comment-alignment.test.ts');
  });

  test('should only list known gaps for files that are checked', () => {
    const unknownFiles = Object.keys(knownGaps).filter(file => !patchTestFileNames.includes(file));
    expect(unknownFiles).toEqual([]);
  });

  describe.each(patchTestFiles)('$file', ({ file, patchTests }) => {
    const gaps = patchTests.filter(patchTest => !patchTest.checksFullOutput);
    const knownTitles = knownGaps[file] ?? [];

    if (isNamedAfterPatch(file)) {
      test('should have at least one test checking the full output', () => {
        expect(patchTests.some(patchTest => patchTest.checksFullOutput), HOW_TO_FIX).toBe(true);
      });
    }

    test('should check the full output in every test calling patch', () => {
      const newGaps = gaps
        .filter(gap => !knownTitles.includes(gap.title))
        .map(gap => `${file}:${gap.line} ${gap.title}`);

      expect(newGaps, HOW_TO_FIX).toEqual([]);
    });

    test('should not list known gaps that are now fixed', () => {
      const fixedTitles = knownTitles.filter(title => !gaps.some(gap => gap.title === title));

      expect(fixedTitles, 'Remove these titles from patch-output-known-gaps.ts').toEqual([]);
    });
  });
});

describe('findPatchTests', () => {
  const checksFullOutput = (testBody: string) => {
    const source = `test('example', () => { ${testBody} });`;
    return findPatchTests(source).map(patchTest => patchTest.checksFullOutput);
  };

  test.each([
    ['a direct comparison', 'expect(patch(a, b)).toBe("x = 1");'],
    ['a comparison through a variable', 'const out = patch(a, b); expect(out).toEqual("x = 1");'],
    ['a snapshot', 'expect(patch(a, b)).toMatchSnapshot();'],
    ['a full check next to a reparse', 'const out = patch(a, b); expect(parse(out)).toEqual(b); expect(out).toBe("x = 1");']
  ])('should accept %s', (_description, testBody) => {
    expect(checksFullOutput(testBody)).toEqual([true]);
  });

  test.each([
    ['a reparse', 'expect(parse(patch(a, b))).toEqual(b);'],
    ['a partial match', 'expect(patch(a, b)).toContain("x = 1");'],
    ['an asymmetric matcher', 'expect(patch(a, b)).toEqual(expect.stringContaining("x = 1"));'],
    ['a negated asymmetric matcher', 'expect(patch(a, b)).toEqual(expect.not.stringContaining("x = 1"));'],
    ['a negated comparison', 'expect(patch(a, b)).not.toBe("x = 1");'],
    ['a check that patch does not throw', 'expect(() => patch(a, b)).not.toThrow();'],
    ['a comparison of two outputs', 'const out = patch(a, b); expect(patch(out, b)).toBe(out);']
  ])('should reject %s', (_description, testBody) => {
    expect(checksFullOutput(testBody)).toEqual([false]);
  });

  test.each([
    ['tests that do not call patch', 'expect(parse(a)).toEqual(b);'],
    ['calls that are expected to throw', 'expect(() => patch(a, b)).toThrow();'],
    ['calls passed to an error helper', 'expectPatchError(() => patch(a, b), "code");']
  ])('should ignore %s', (_description, testBody) => {
    expect(checksFullOutput(testBody)).toEqual([]);
  });

  test('should recognize test modifiers and local helpers', () => {
    const source = dedent`
      function expectOutput(expected) {
        expect(patch(a, b)).toBe(expected);
      }
      test.fails('modifier', () => { patch(a, b); });
      test.each([1])('each', () => { patch(a, b); });
      it('helper', () => { expectOutput('x = 1'); });
    `;

    expect(findPatchTests(source)).toEqual([
      { title: 'modifier', line: 4, checksFullOutput: false },
      { title: 'each', line: 5, checksFullOutput: false },
      { title: 'helper', line: 6, checksFullOutput: true }
    ]);
  });
});
