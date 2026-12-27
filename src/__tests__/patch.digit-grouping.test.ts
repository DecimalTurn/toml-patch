import dedent from 'dedent';
import { parse } from '../';
import patch from '../patch';
import { TomlFormat } from '../toml-format';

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

type IntegerEdit = [existing: string, value: number | bigint, expected: string];

function expectIntegerEdit([existing, value, expected]: IntegerEdit): void {
  const result = patch(`amount = ${existing}\n`, { amount: value });

  expect(result).toEqual(`amount = ${expected}\n`);
  expect(parse(result)).toEqual({ amount: value });
}

// An underscore pattern is read as group sizes counted from the right, the last one repeating.
describe('inferred integer grouping', () => {
  describe('when the number of digits does not change', () => {
    test.each<IntegerEdit>([
      ['1_000_000', 2345678, '2_345_678'],
      ['1_00_000', 234567, '2_34_567'],
      ['1_00_00_000', 23456789, '2_34_56_789'],
      ['1_0000_0000', 234567891, '2_3456_7891'],
      ['1_2_3_4_5', 67891, '6_7_8_9_1'],
      ['12_3456_78', 87654321, '87_6543_21'],
      ['1000_000', 2345678, '2345_678'],
      ['-1_00_000', -234567, '-2_34_567'],
      ['1_00_000', -234567, '-2_34_567'],
      ['9_00_71_99_25_47_40_993', 9007199254740995n, '9_00_71_99_25_47_40_995'],
      ['0xdead_beef', 0xcafebabe, '0xcafe_babe'],
      ['0xFF_FFFF', 0xABCDEF, '0xAB_CDEF'],
      ['0b1010_0101', 0b11110000, '0b1111_0000'],
      ['0o7_55', 0o644, '0o6_44'],
    ])('%s edited to %s gives %s', (...edit) => expectIntegerEdit(edit));
  });

  describe('when digits are added', () => {
    test.each<IntegerEdit>([
      ['1_000', 1234567, '1_234_567'],
      ['999_999', 1000000, '1_000_000'],
      // The short leftmost group is filled before another separator is added.
      ['1_00_000', 1234567, '12_34_567'],
      ['1_00_000', 12345678, '1_23_45_678'],
      ['99_99_999', 123456789, '12_34_56_789'],
      ['53_49_221', 99999999, '9_99_99_999'],
      ['1_0000', 123456789, '1_2345_6789'],
      ['12_3456_78', 1234567891, '1234_5678_91'],
      // A leftmost group longer than its neighbor sets the size of the groups after it.
      ['1000_000', 12345678, '1_2345_678'],
      ['-99_99_999', -12345678, '-1_23_45_678'],
      ['0xff_ffff', 0x123456789, '0x1_2345_6789'],
      ['0b1111', 0b11111, '0b11111'],
      ['0b1111_1111', 0b100000000, '0b1_0000_0000'],
    ])('%s edited to %s gives %s', (...edit) => expectIntegerEdit(edit));
  });

  describe('when digits are removed', () => {
    test.each<IntegerEdit>([
      ['1_000_000', 12345, '12_345'],
      ['1_00_00_000', 1234567, '12_34_567'],
      ['1_00_00_000', 123456, '1_23_456'],
      ['1_00_00_000', 12345, '12_345'],
      ['1_0000_0000', 12345, '1_2345'],
      ['12_3456_78', 12345, '123_45'],
      ['-1_00_00_000', -123456, '-1_23_456'],
      ['0xdead_beef', 0x12345, '0x1_2345'],
      // No separator is left once the value fits in the rightmost group.
      ['1_00_000', 999, '999'],
      ['1_000', 0, '0'],
    ])('%s edited to %s gives %s', (...edit) => expectIntegerEdit(edit));
  });

  test('applies the grouping of each integer independently', () => {
    const existing = dedent`
      thousands = 1_000_000 # USD
      lakhs = [1_00_000, 99_99_999]
      nested = { crore = 1_00_00_000 }
      port = 8080
    ` + '\n';
    const updated = {
      thousands: 12345678,
      lakhs: [234567, 12345678],
      nested: { crore: 123456789 },
      port: 18080
    };

    expect(patch(existing, updated)).toEqual(dedent`
      thousands = 12_345_678 # USD
      lakhs = [2_34_567, 1_23_45_678]
      nested = { crore = 12_34_56_789 }
      port = 18080
    ` + '\n');
  });
});

describe('integers edited inside an array', () => {
  test('keeps grouping when elements get longer or shorter', () => {
    expect(patch('a = [99_99_999, 1_000, 1_000_000] # mixed\n', { a: [12345678, 999, 12345] }))
      .toEqual('a = [1_23_45_678, 999, 12_345] # mixed\n');
  });

  test('keeps grouping and comments in a multiline array', () => {
    const existing = dedent`
      a = [
        99_999, # first
        2_00_000, # second
      ]
    ` + '\n';

    expect(patch(existing, { a: [100000, 1234567] })).toEqual(dedent`
      a = [
        100_000, # first
        12_34_567, # second
      ]
    ` + '\n');
  });

  test('keeps grouping in a nested array', () => {
    expect(patch('a = [[1_000, 2], [3_000]]\n', { a: [[1000000, 2], [3000]] }))
      .toEqual('a = [[1_000_000, 2], [3_000]]\n');
  });

  test('keeps the radix prefix', () => {
    expect(patch('a = [0xFF, 0b1111_0000]\n', { a: [0xAB, 0b10101010] }))
      .toEqual('a = [0xAB, 0b1010_1010]\n');
  });
});

describe('integers added to an array', () => {
  const expectArray = (existing: string, value: unknown[], expected: string) => {
    const result = patch(`amounts = ${existing}\n`, { amounts: value });
    expect(result).toEqual(`amounts = ${expected}\n`);
    expect(parse(result)).toEqual({ amounts: value });
  };

  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['at the end', '[1_000, 2_000]', [1000, 2000, 3000000], '[1_000, 2_000, 3_000_000]'],
    ['at the start', '[1_000, 2_000]', [-9000, 1000, 2000], '[-9_000, 1_000, 2_000]'],
    ['in the middle', '[1_000, 2_000]', [1000, 5000, 2000], '[1_000, 5_000, 2_000]'],
    ['with lakhs', '[1_00_000, 2_00_000]', [100000, 200000, 1234567], '[1_00_000, 2_00_000, 12_34_567]'],
    ['with a trailing comma', '[1_000, 2_000,]', [1000, 2000, 3000], '[1_000, 2_000, 3_000,]'],
    ['next to an integer too short to be grouped', '[500, 1_000]', [500, 1000, 2000], '[500, 1_000, 2_000]'],
    ['when the longest integer settles the pattern', '[1_000, 1_00_000]', [1000, 100000, 2000000], '[1_000, 1_00_000, 20_00_000]'],
    ['next to values that are not integers', '[1_000, "x"]', [1000, 'x', 3000], '[1_000, "x", 3_000]'],
  ])('follow the grouping of the other elements %s', (_label, existing, value, expected) => {
    expectArray(existing, value, expected);
  });

  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['no element is grouped', '[2020, 2021]', [2020, 2021, 2022], '[2020, 2021, 2022]'],
    ['only some elements are grouped', '[1000, 2_000]', [1000, 2000, 3000], '[1000, 2_000, 3000]'],
    ['the elements use different groupings', '[1_000_000, 1_00_000]', [1000000, 100000, 2000000], '[1_000_000, 1_00_000, 2000000]'],
    ['an element has a radix prefix', '[0xff_ff, 1_000]', [65535, 1000, 2000], '[0xff_ff, 1_000, 2000]'],
  ])('stay ungrouped when %s', (_label, existing, value, expected) => {
    expectArray(existing, value, expected);
  });

  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['the radix prefix', '[0xff, 0x10]', [255, 16, 32], '[0xff, 0x10, 0x20]'],
    ['the digit case', '[0x10, 0xAB]', [16, 171, 205], '[0x10, 0xAB, 0xCD]'],
    ['the leading zeros', '[0b0001, 0b1000]', [1, 8, 2], '[0b0001, 0b1000, 0b0010]'],
    ['the leading zeros of digits that look like a binary prefix', '[0x0bff]', [0x0bff, 1], '[0x0bff, 0x0001]'],
    ['the grouping of prefixed integers', '[0x00ff_0000]', [0xff0000, 1], '[0x00ff_0000, 0x0000_0001]'],
    ['the prefix in a nested array', '[[0o755], [0o644]]', [[0o755], [0o644], [0o600]], '[[0o755], [0o644], [0o600]]'],
    ['the plus sign', '[+1, -2]', [1, -2, 3, -4, 0], '[+1, -2, +3, -4, 0]'],
  ])('keep %s shared by the other elements', (_label, existing, value, expected) => {
    expectArray(existing, value, expected);
  });

  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['the radixes differ', '[0xff, 0b11]', [255, 3, 32], '[0xff, 0b11, 32]'],
    ['the new integer is negative', '[0xff, 0x10]', [255, 16, -32], '[0xff, 0x10, -32]'],
    ['only some positive integers have a plus sign', '[+1, 2]', [1, 2, 3], '[+1, 2, 3]'],
    ['no integer is positive', '[-1, 0]', [-1, 0, 3], '[-1, 0, 3]'],
  ])('are written as plain decimals when %s', (_label, existing, value, expected) => {
    expectArray(existing, value, expected);
  });

  test('are not padded when the leading zeros show no fixed width', () => {
    expectArray('[0x00ff, 0x1]', [255, 1, 2], '[0x00ff, 0x1, 0x2]');
  });

  test('keep the layout and comments of a multiline array', () => {
    const existing = dedent`
      amounts = [
        1_000, # first
        2_000, # second
      ]
      next = 1
    ` + '\n';

    expect(patch(existing, { amounts: [1000, 2000, 3000, 4000000], next: 1 })).toEqual(dedent`
      amounts = [
        1_000, # first
        2_000, # second
        3_000,
        4_000_000,
      ]
      next = 1
    ` + '\n');
  });
});

describe('numbers added to an array that is also edited', () => {
  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['every integer gets too short for underscores', '[1_000, 2_000]', [1, 2, 3000], '[1, 2, 3_000]'],
    ['an integer becomes a string', '[1_000, 2_000]', ['small', 'large', 3000], '["small", "large", 3_000]'],
    ['round floats get decimals', '[1.0, 2.0]', [1.5, 2.5, 3], '[1.5, 2.5, 3.0]'],
    ['a nested array changes', '[[1_000], [2_000]]', [[1], [2], [3000]], '[[1], [2], [3_000]]'],
  ])('keep the original style when %s', (_label, existing, value, expected) => {
    const result = patch(`sizes = ${existing}\n`, { sizes: value });
    expect(result).toBe(`sizes = ${expected}\n`);
    expect(parse(result)).toEqual({ sizes: value });
  });
});

describe('floats added to an array', () => {
  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['the decimals of round floats', '[1.0, 2.0]', [1, 2, 3], '[1.0, 2.0, 3.0]'],
    ['two decimals', '[1_000.00]', [1000, 2000], '[1_000.00, 2_000.00]'],
    ['no more decimals than needed', '[1.0, 2.0]', [1, 2, 2.55], '[1.0, 2.0, 2.55]'],
    ['the grouping of each part', '[1_234.567_8]', [1234.5678, 23456.789123], '[1_234.567_8, 23_456.789_123]'],
    ['the plus sign', '[+1.5, -2.5]', [1.5, -2.5, 3.5, -4.5], '[+1.5, -2.5, +3.5, -4.5]'],
    ['the style of a nested array', '[[1.0], [2.0]]', [[1], [2], [3, 4]], '[[1.0], [2.0], [3.0, 4.0]]'],
    ['the style next to infinity', '[1.0, inf]', [1, Infinity, 3], '[1.0, inf, 3.0]'],
  ])('keep %s', (_label, existing, value, expected) => {
    const result = patch(`rates = ${existing}\n`, { rates: value });
    expect(result).toBe(`rates = ${expected}\n`);
    expect(parse(result)).toEqual({ rates: value });
  });

  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['an integer is present', '[1.0, 2]', [1, 2, 3], '[1.0, 2, 3]'],
    ['the number of zeros differs', '[1.0, 2.00]', [1, 2, 3], '[1.0, 2.00, 3]'],
    ['a float has decimals', '[1.5, 2.0]', [1.5, 2, 3], '[1.5, 2.0, 3]'],
    ['a float uses an exponent', '[1.0e3, 2.0]', [1000, 2, 3], '[1.0e3, 2.0, 3]'],
    ['only some floats are grouped', '[1000.5, 2_000.5]', [1000.5, 2000.5, 3000.5], '[1000.5, 2_000.5, 3000.5]'],
  ])('are written plainly when %s', (_label, existing, value, expected) => {
    expect(patch(`rates = ${existing}\n`, { rates: value })).toBe(`rates = ${expected}\n`);
  });
});

describe('numbers added to an array that uses exponents', () => {
  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['the notation', '[1e5, 2e6]', [1e5, 2e6, 3e7], '[1e5, 2e6, 3e7]'],
    ['the notation for a small value', '[1e5]', [1e5, 2.5, 0], '[1e5, 2.5e0, 0e0]'],
    ['the leading zeros', '[1e05, 2e06]', [1e5, 2e6, 3e7], '[1e05, 2e06, 3e07]'],
    ['the leading zeros of negative exponents', '[1e-05, 2e-06]', [1e-5, 2e-6, 3e-7], '[1e-05, 2e-06, 3e-07]'],
    ['the leading zeros next to a full-width exponent', '[1e05, 2e10]', [1e5, 2e10, 3e7], '[1e05, 2e10, 3e07]'],
    ['the leading zeros when exponent signs differ', '[1e-05, 2e06]', [1e-5, 2e6, 3e-7, 3e7], '[1e-05, 2e06, 3e-07, 3e07]'],
    ['the plus signs', '[+1e+05, +2e-06]', [1e5, 2e-6, 3e7, 4e-7], '[+1e+05, +2e-06, +3e+07, +4e-07]'],
    ['the uppercase E and decimals', '[1.0E5, 2.0E6]', [1e5, 2e6, 3e7, 2.55e7], '[1.0E5, 2.0E6, 3.0E7, 2.55E7]'],
    ['the grouping of each part', '[1.234_567e1_00]', [1.234567e100, 2.345678e101], '[1.234_567e1_00, 2.345_678e1_01]'],
    ['the style of a nested array', '[[1e05], [2e06]]', [[1e5], [2e6], [3e7, 4e8]], '[[1e05], [2e06], [3e07, 4e08]]'],
    ['the style next to infinity', '[1e05, inf]', [1e5, Infinity, 3e7, -Infinity], '[1e05, inf, 3e07, -inf]'],
    ['the original style when another number is edited', '[1e05, 2e06]', [4e10, 5e10, 3e7], '[4e10, 5e10, 3e07]'],
    ['the plain form of negative zero', '[1e05]', [1e5, -0], '[1e05, -0.0]'],
  ])('keep %s', (_label, existing, value, expected) => {
    const result = patch(`rates = ${existing} # note\n`, { rates: value });
    expect(result).toBe(`rates = ${expected} # note\n`);
    expect(parse(result)).toEqual({ rates: value });
  });

  test.each<[label: string, existing: string, value: unknown[], expected: string]>([
    ['the notation when a float has no exponent', '[1e05, 2.5]', [1e5, 2.5, 3e7], '[1e05, 2.5, 30000000]'],
    ['the notation when an integer is present', '[1e05, 2]', [1e5, 2, 3e7], '[1e05, 2, 30000000]'],
    ['leading zeros that show no fixed width', '[1e05, 2e6]', [1e5, 2e6, 3e7], '[1e05, 2e6, 3e7]'],
    ['an E that is not always uppercase', '[1E5, 2e6]', [1e5, 2e6, 3e7], '[1E5, 2e6, 3e7]'],
    ['a plus sign that some exponents lack', '[1e+5, 2e6]', [1e5, 2e6, 3e7], '[1e+5, 2e6, 3e7]'],
  ])('do not copy %s', (_label, existing, value, expected) => {
    expect(patch(`rates = ${existing}\n`, { rates: value })).toBe(`rates = ${expected}\n`);
  });

  test('follow minimumDecimals', () => {
    const format = TomlFormat.default();
    format.minimumDecimals = 2;
    expect(patch('rates = [1e05]\n', { rates: [1e5, 3e7] }, format)).toBe('rates = [1e05, 3.00e07]\n');
  });

  test('stay integers when written in hexadecimal with an e digit', () => {
    expect(patch('masks = [0x00ff]\n', { masks: [255, 254] })).toBe('masks = [0x00ff, 0x00fe]\n');
  });
});

describe('integers edited in different document structures', () => {
  test.each<[label: string, existing: string, updated: any, expected: string]>([
    ['a table', '[bank]\nbalance = 1_00_000 # INR\n', { bank: { balance: 1234567 } },
      '[bank]\nbalance = 12_34_567 # INR\n'],
    ['an array of tables', '[[bank]]\nbalance = 1_00_000\n\n[[bank]]\nbalance = 2_00_000\n',
      { bank: [{ balance: 1234567 }, { balance: 200000 }] },
      '[[bank]]\nbalance = 12_34_567\n\n[[bank]]\nbalance = 2_00_000\n'],
    ['a dotted key', 'bank.balance = 1_00_000\n', { bank: { balance: 1234567 } },
      'bank.balance = 12_34_567\n'],
    ['an inline table inside an array', 'banks = [{ balance = 1_00_000 }]\n',
      { banks: [{ balance: 1234567 }] }, 'banks = [{ balance = 12_34_567 }]\n'],
    ['an array inside an inline table', 'bank = { balances = [1_00_000, 5] }\n',
      { bank: { balances: [1234567, 5] } }, 'bank = { balances = [12_34_567, 5] }\n'],
    ['an array that also loses an element', 'balances = [1_00_000, 2_00_000, 3_00_000]\n',
      { balances: [1234567, 300000] }, 'balances = [12_34_567, 3_00_000]\n'],
  ])('keeps grouping in %s', (_label, existing, updated, expected) => {
    const result = patch(existing, updated);

    expect(result).toEqual(expected);
    expect(parse(result)).toEqual(updated);
  });
});

describe('explicit plus sign', () => {
  test.each<IntegerEdit>([
    ['+1_000', 2000, '+2_000'],
    ['+1_00_000', 1234567, '+12_34_567'],
    ['+5', 6, '+6'],
    ['+1_000', -2000, '-2_000'],
    ['+5', 0, '0'],
    ['-1_000', 2000, '2_000'],
  ])('%s -> %s', (existing, value, expected) => {
    expectIntegerEdit([existing, value, expected]);
  });
});

describe('zero-padded prefixed integers', () => {
  test.each<IntegerEdit>([
    ['0x00ff_0000', 0xfe0000, '0x00fe_0000'],
    ['0x00FF', 0xab, '0x00AB'],
    ['0b0000_0001', 2, '0b0000_0010'],
    ['0o0755', 0o644, '0o0644'],
    ['0x0000', 1, '0x0001'],
    ['0x00ff', 0, '0x0000'],
  ])('%s -> %s keeps its width', (existing, value, expected) => {
    expectIntegerEdit([existing, value, expected]);
  });

  test('grows past the padded width when the value needs more digits', () => {
    expectIntegerEdit(['0x00ff', 0x12345, '0x12345']);
    expectIntegerEdit(['0x00_ff', 0x12345, '0x1_23_45']);
  });

  test('does not pad an integer written without leading zeros', () => {
    expectIntegerEdit(['0xffff', 1, '0x1']);
    expectIntegerEdit(['0x0', 16, '0x10']);
  });
});

describe('integers without separators', () => {
  test('do not gain any', () => {
    expectIntegerEdit(['8080', 1234567, '1234567']);
  });

  // Without an underscore left in the source, nothing marks the integer as grouped.
  test('do not get them back once an edit has removed the last one', () => {
    const shortened = patch('amount = 1_000\n', { amount: 999 });
    expect(shortened).toEqual('amount = 999\n');
    expect(patch(shortened, { amount: 1000 })).toEqual('amount = 1000\n');
  });
});

describe('signs and integer part of floats', () => {
  test.each<[existing: string, value: number, expected: string]>([
    ['+1.5', 2.5, '+2.5'],
    ['+1.5', -2.5, '-2.5'],
    ['+1.0', 0, '0.0'],
    ['1e+10', 2e11, '2e+11'],
    ['1e+10', 2e-11, '2e-11'],
    ['+1.0E+1_0', 2e11, '+2.0E+1_1'],
    ['+inf', 2.5, '2.5'],
    ['1_000.5', Infinity, 'inf'],
    ['1_000.0', 1e21, '1e+21'],
  ])('%s -> %d', (existing, value, expected) => {
    const result = patch(`rate = ${existing}\n`, { rate: value });
    expect(result).toBe(`rate = ${expected}\n`);
    expect(parse(result)).toEqual({ rate: value });
  });
});

describe('fraction and exponent digit grouping', () => {
  test('preserve underscore pattern for exponent when replaced by another exponent', () => {
    const existing = 'rate = 1.01e1_0\n';
    const updated = { rate: 1.01e1_1 };
    const result = patch(existing, updated);

    expect(result).toEqual('rate = 1.01e1_1\n');
    expect(parse(result)).toEqual(updated);
  });

  test('preserve underscore pattern for exponent even if replaced by integer', () => {
    const existing = 'rate = 1.01e1_0\n';
    const updated = { rate: 202000000000 };
    const result = patch(existing, updated);

    expect(result).toEqual('rate = 2.02e1_1\n');
    expect(parse(result)).toEqual(updated);
  });

  test('Preserves underscore grouping after the decimal point', () => {
    const src = 'a = 1.234_567\n';
    const obj = parse(src) as any;
    obj.a = 2.345678;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.345_678\n');
  });

  test('Preserves fractional and exponent underscore grouping in scientific notation', () => {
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
  test('Extends fractional grouping when an exponent float gains digits', () => {
    const src = 'a = 1.234_567e1_00\n';
    const obj = parse(src) as any;
    obj.a = 2.34567891e101;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.345_678_91e1_01\n');
  });

  // Even if the last group of digits is shorter than the others, we still consider that it's a regular pattern and try to preserve it.
  test('Preserves fractional and exponent underscore grouping even if last group is shorter for longer fractional part', () => {
    const src = 'a = 1.234_567_89e1_00\n';
    const obj = parse(src) as any;
    obj.a = 2.34567891e101;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.345_678_91e1_01\n');
  });

  test('Fills a short last fractional group before adding a separator', () => {
    const src = 'a = 1.23_4e1_00\n';
    const obj = parse(src) as any;
    obj.a = 1.23_45e1_00;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 1.23_45e1_00\n');
  });

  test('Preserves irregular fractional grouping when digits are added', () => {
    const src = 'a = 1.23_456_78e1_00\n';
    const obj = parse(src) as any;
    obj.a = 1.23_456_789e1_00;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 1.23_456_789e1_00\n');
  });

  test('Preserves fractional underscore grouping when an exponent float becomes a whole number', () => {
    const src = 'a = 1.0_0e3\n';
    const obj = parse(src) as any;
    obj.a = 2000;

    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual('a = 2.0_0e3\n');
  });
});

describe('leading zeros in an exponent', () => {
  test.each<[label: string, existing: string, value: number, expected: string]>([
    ['are kept', '1e05', 2e6, '2e06'],
    ['are kept after a minus sign', '1e-05', 2e-6, '2e-06'],
    ['are kept after a plus sign', '1e+05', 2e6, '2e+06'],
    ['are kept when the exponent changes sign', '1e-05', 2e6, '2e06'],
    ['are kept with an uppercase E and decimals', '1.50E05', 2.25e6, '2.25E06'],
    ['are replaced when more digits are needed', '1e005', 2e10, '2e010'],
    ['are added when fewer digits are needed', '1e010', 2e5, '2e005'],
    ['are kept when the exponent becomes zero', '1e05', 2, '2e00'],
    ['are dropped when none is left to replace', '1e05', 2e100, '2e100'],
    ['are not added when the original has none', '1e10', 2e5, '2e5'],
    ['are not added to a single zero', '1e0', 2e10, '2e10'],
    ['are kept with underscore grouping', '1e0_005', 2e10, '2e0_010'],
  ])('%s: %s changed to %d', (_label, existing, value, expected) => {
    const result = patch(`rate = ${existing} # note\n`, { rate: value });
    expect(result).toBe(`rate = ${expected} # note\n`);
    expect(parse(result)).toEqual({ rate: value });
  });

  test('are kept in floats edited inside an array', () => {
    const updated = { rates: [2e6, 2e10] };
    const result = patch('rates = [1e05, 1e010]\n', updated);
    expect(result).toBe('rates = [2e06, 2e010]\n');
    expect(parse(result)).toEqual(updated);
  });
});
