import { beforeEach, expect, test, vi } from 'vitest';
import { parse } from '../';

const cursorCalls = vi.hoisted(() => ({ count: 0 }));
vi.mock('../to-toml', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../to-toml')>();
  return {
    ...actual,
    toTOMLCursor: (...args: Parameters<typeof actual.toTOMLCursor>) => {
      cursorCalls.count++;
      return actual.toTOMLCursor(...args);
    }
  };
});

const { default: patch } = await import('../patch');

beforeEach(() => {
  cursorCalls.count = 0;
});

test.each([
  ['LF', 'a = 1\n', 'a = 2\n'],
  ['CRLF', 'a = 1\r\n', 'a = 2\r\n']
])('uses source edits for primitive changes in %s documents', (_lineEnding, source, expected) => {
  const updated = parse(source);
  updated.a = 2;

  expect(patch(source, updated)).toBe(expected);
  expect(cursorCalls.count).toBe(0);
});

test.each([
  ['spaces to tabs', '  a = 1\r\n', { useTabsForIndentation: true }, '\t\ta = 2\r\n'],
  ['tabs to spaces', '\t\ta = 1\r\n', { useTabsForIndentation: false }, '  a = 2\r\n']
])('falls back when formatting changes indentation from %s', (_description, source, format, expected) => {
  const updated = parse(source);
  updated.a = 2;

  expect(patch(source, updated, format)).toBe(expected);
  expect(cursorCalls.count).toBe(1);
});

test('falls back to CST serialization when the source has comments', () => {
  const source = 'a = 1 # keep this comment\n';
  const updated = parse(source);
  updated.a = 2;

  expect(patch(source, updated)).toBe('a = 2 # keep this comment\n');
  expect(cursorCalls.count).toBe(1);
});

test('falls back to CST serialization for mixed line endings', () => {
  const source = 'a = 1\r\nb = 2\n';
  const updated = parse(source);
  updated.a = 3;
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

  try {
    expect(patch(source, updated)).toBe('a = 3\r\nb = 2\r\n');
    expect(cursorCalls.count).toBe(1);
    expect(warning).toHaveBeenCalledOnce();
  } finally {
    warning.mockRestore();
  }
});
