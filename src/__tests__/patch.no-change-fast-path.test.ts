import { vi, test, expect, beforeEach } from 'vitest';
import { parse } from '../';

const diffCalls = vi.hoisted(() => ({ count: 0 }));
vi.mock('../diff', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../diff')>();
  return {
    ...actual,
    default: (...args: Parameters<typeof actual.default>) => {
      diffCalls.count++;
      return actual.default(...args);
    }
  };
});

const { default: patch } = await import('../patch');

beforeEach(() => {
  diffCalls.count = 0;
});

test('unchanged non-finite values take the no-change fast path', () => {
  for (const source of [
    'a = nan\n',
    'a = +nan\n',
    'a = -nan\n',
    'a = inf\n',
    'a = +inf\n',
    'a = -inf\n',
    'a = 1e999\n',
    'a = nan\nb = inf\n',
    'a = [nan, inf]\n',
    'a = { x = -nan }\n'
  ]) {
    diffCalls.count = 0;
    expect(patch(source, parse(source))).toBe(source);
    expect(diffCalls.count).toBe(0);
  }
});

test.each([
  ['a = inf\n', { a: -Infinity }, 'a = -inf\n'],
  ['a = nan\n', { a: -NaN }, 'a = -nan\n']
])('a non-finite sign change remains an edit', (source, updated, expected) => {
  expect(patch(source, updated)).toBe(expected);
  expect(diffCalls.count).toBeGreaterThan(0);
});
