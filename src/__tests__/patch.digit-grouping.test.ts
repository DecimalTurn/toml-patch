import dedent from 'dedent';
import { parse } from '../';
import patch from '../patch';

/**
 * Preservation of underscore digit separators by the full `patch()`.
 * Lite does not preserve them, so these tests stay out of `patch.common.test.ts`.
 */
describe('integer digit grouping', () => {
  test('Preserves underscore grouping in a decimal integer', () => {
    const src = dedent`
    a = 1_000_000
    ` + '\n';

    const obj = parse(src) as any;
    obj.a = obj.a + 1;

    expect(typeof obj.a).toBe('number');

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual(dedent`
    a = 1_000_001
    ` + '\n');
  });

  test('Re-groups a decimal integer using the existing grouping counted from the right', () => {
    const src = dedent`
    a = 1_000_000
    ` + '\n';

    const obj = parse(src) as any;
    obj.a = 10000;

    expect(typeof obj.a).toBe('number');

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual(dedent`
    a = 10_000
    ` + '\n');
  });

  test('Re-groups a negative decimal integer and keeps its sign', () => {
    const src = dedent`
    a = -1_000_000
    ` + '\n';

    const obj = parse(src) as any;
    obj.a = -10000;

    expect(typeof obj.a).toBe('number');

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual(dedent`
    a = -10_000
    ` + '\n');
  });
});

describe('fraction and exponent digit grouping', () => {
  test.fails('preserve underscore pattern for exponent when replaced by another exponent', () => {
    const existing = 'rate = 1.01e1_0\n';
    const updated = { rate: 1.01e1_1 };
    const result = patch(existing, updated);

    expect(result).toEqual('rate = 1.01e1_1\n');
    expect(parse(result)).toEqual(updated);
  });

  test.fails('preserve underscore pattern for exponent even if replaced by integer', () => {
    const existing = 'rate = 1.01e1_0\n';
    const updated = { rate: 202000000000 };
    const result = patch(existing, updated);

    expect(result).toEqual('rate = 2.02e1_1\n');
    expect(parse(result)).toEqual(updated);
  });

  test.fails('Preserves underscore grouping after the decimal point', () => {
    const src = 'a = 1.234_567\n';
    const obj = parse(src) as any;
    obj.a = 2.345678;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.345_678\n');
  });

  test.fails('Preserves fractional and exponent underscore grouping in scientific notation', () => {
    const src = 'a = 1.234_567e1_00\n';
    const obj = parse(src) as any;
    obj.a = 2.345678e101;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.345_678e1_01\n');
  });

  // When we have Fractional decimals underscore, We keep trying to preserve the pattern of underscores.
  // Our default assumption, is that it is a regular pattern: underscores appear every n digits.
  // If we can't reject that assumption (in the case where there is only one underscore), we insert a
  // underscore every n digits. We do so even if the number of digits is not divisible by n.
  test.fails('Extends fractional grouping when an exponent float gains digits', () => {
    const src = 'a = 1.234_567e1_00\n';
    const obj = parse(src) as any;
    obj.a = 2.34567891e101;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.345_678_91e1_01\n');
  });

  // Even if the last group of digits is shorter than the others, we still consider that it's a regular pattern and try to preserve it.
  test.fails('Preserves fractional and exponent underscore grouping even if last group is shorter for longer fractional part', () => {
    const src = 'a = 1.234_567_89e1_00\n';
    const obj = parse(src) as any;
    obj.a = 2.34567891e101;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.345_678_91e1_01\n');
  });

  // When the fractional part has an irregular underscore grouping, we try to preserve the existing pattern as much as possible.
  // But we consider the longest concrete group size as the one we use if the number of digits increase and we have to insert more underscores.
  // Eg. 'a = 1.23_4e1_00' becomes 'a = 1.23_45e1_00' if we add a digit to the fractional part.
  // a = 1.23_456_78e1_00 becomes a = 1.23_456_789e1_00 if we add a digit to the fractional part.
  test.fails('Fills a short last fractional group before adding a separator', () => {
    const src = 'a = 1.23_4e1_00\n';
    const obj = parse(src) as any;
    obj.a = 1.23_45e1_00;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 1.23_45e1_00\n');
  });

  test.fails('Preserves irregular fractional grouping when digits are added', () => {
    const src = 'a = 1.23_456_78e1_00\n';
    const obj = parse(src) as any;
    obj.a = 1.23_456_789e1_00;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 1.23_456_789e1_00\n');
  });

  test.fails('Preserves fractional underscore grouping when an exponent float becomes a whole number', () => {
    const src = 'a = 1.0_0e3\n';
    const obj = parse(src) as any;
    obj.a = 2000;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.0_0e3\n');
  });
});
