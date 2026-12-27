import patch from '../patch';
import { parse } from '../';
import { crlf_multiline_strings as existing } from '../__fixtures__';

/**
 * Demonstrates what happens to a bare LF in a new value when the document uses CRLF.
 *
 * A newline written as a real line break takes the line ending of the document, so the value
 * reads back with CRLF. A newline written as a `\n` escape reads back unchanged.
 */

// Replaces one part of the fixture, leaving the rest of the document as is
const replaceInFixture = (original: string[], replacement: string[]): string => {
  const source = original.join('\r\n');
  expect(existing.split(source)).toHaveLength(2);
  return existing.replace(source, () => replacement.join('\r\n'));
};

describe('patching a CRLF document with a value containing a bare LF', () => {
  test('the fixture should only use CRLF line endings', () => {
    expect(existing).toContain('\r\n');
    expect(existing.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  });

  describe('LF becomes CRLF when written as a real line break', () => {
    test('in a basic multiline string', () => {
      const patched = patch(existing, { ...parse(existing), basic: 'new\nvalue' });

      expect(patched).toEqual(replaceInFixture(
        ['basic = """', 'old', 'text"""'],
        ['basic = """', 'new', 'value"""']
      ));
      expect(parse(patched).basic).toEqual('new\r\nvalue');
    });

    test('in a literal multiline string', () => {
      const patched = patch(existing, { ...parse(existing), literal: 'new\nvalue' });

      expect(patched).toEqual(replaceInFixture(
        ["literal = '''", 'old', "text'''"],
        ["literal = '''", 'new', "value'''"]
      ));
      expect(parse(patched).literal).toEqual('new\r\nvalue');
    });

    test('in a string that cannot keep its line-ending backslashes', () => {
      // The original layout ends with a line break that is not in the new value, so regular
      // formatting is used
      const patched = patch(existing, { ...parse(existing), closed: 'new\nvalue' });

      expect(patched).toEqual(replaceInFixture(
        ['closed = """', 'old \\', '  text', '"""'],
        ['closed = """', 'new', 'value"""']
      ));
      expect(parse(patched).closed).toEqual('new\r\nvalue');
    });
  });

  describe('LF is kept when written as an escape sequence', () => {
    test('in a single-line string', () => {
      const patched = patch(existing, { ...parse(existing), single: 'new\nvalue' });

      expect(patched).toEqual(replaceInFixture(['single = "old"'], ['single = "new\\nvalue"']));
      expect(parse(patched).single).toEqual('new\nvalue');
    });

    test('in a string that keeps its line-ending backslashes', () => {
      const patched = patch(existing, { ...parse(existing), continued: 'new\nvalue' });

      expect(patched).toEqual(replaceInFixture(
        ['continued = """\\', '  old \\', '  text"""'],
        ['continued = """\\', '  new\\nvalue"""']
      ));
      expect(parse(patched).continued).toEqual('new\nvalue');
    });
  });
});
