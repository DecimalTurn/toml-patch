import { parse } from '../';
import ParseError from '../parse-error';
import dedent from 'dedent';

test('it should parse example from readme', () => {
  const parsed = parse(dedent`
    # This is a TOML document.

    title = "TOML Example"

    [owner]
    name = "Tim"
  `);

  expect(parsed).toEqual({
    title: 'TOML Example',
    owner: {
      name: 'Tim'
    }
  });
});

describe('table definition order', () => {
  // TOML 1.0.0, Table section: "Dotted keys create and define a table for each key part
  // before the last one" and "redefining such tables using a [table] header is not allowed."
  test.each([
    [
      'rejects a header redefining tables created by a dotted key',
      dedent`
        [a]
        b.c.d = 1

        [a.b]
      `
    ],
    [
      'rejects a dotted key redefining a table created by a header',
      dedent`
        [a.b.c]
        x = 1
        [a]
        b.c.d = 1
      `
    ],
    [
      'rejects a header redefining a table created by a dotted key in an array entry',
      dedent`
        [[fruit]]
        id = "red"
        apple.color = "red"

        [fruit.apple]
        texture = "matte"
      `
    ]
  ])('%s', (_description, source) => {
    expect(() => parse(source)).toThrow();
  });

  // TOML 1.0.0, Table section: "Defining tables out-of-order is discouraged." The example
  // explicitly says "defining a super-table afterward is ok." It also says, "The [table] form
  // can, however, be used to define sub-tables within tables defined via dotted keys."
  test('allows defining an omitted parent table after its child header', () => {
    const parsed = parse(dedent`
      [a.b.c]
      d = 1

      [a.b]
      more = "something"
    `);

    expect(parsed).toEqual({
      a: {
        b: {
          c: { d: 1 },
          more: 'something'
        }
      }
    });
  });

  test('allows defining an omitted super-table after a deeper header', () => {
    const parsed = parse(dedent`
      [x.y.z.w]

      [x]
    `);

    expect(parsed).toEqual({ x: { y: { z: { w: {} } } } });
  });
});

describe('dotted keys after table headers', () => {
  test('allows adding a sibling dotted-key table beneath an implicit parent table', () => {
    const parsed = parse(dedent`
      [a.b.c1]
      d = 1
      [a]
      b.c2.d = 1
    `);

    expect(parsed).toEqual({
      a: {
        b: {
          c1: { d: 1 },
          c2: { d: 1 }
        }
      }
    });
  });

  test('allows defining a sibling subtable beneath an implicit parent table', () => {
    const parsed = parse(dedent`
      [a.b.c]
      x = 1
      [a]
      [a.b.d]
      y = 2
    `);

    expect(parsed).toEqual({
      a: {
        b: {
          c: { x: 1 },
          d: { y: 2 }
        }
      }
    });
  });

  test('rejects a header redefining a table created by a dotted key', () => {
    const source = dedent`
      [a.b.c]
      x = 1
      [a]
      b.e.f = 1
      [a.b.e]
    `;

    let error: unknown;
    try {
      parse(source);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ParseError);
    expect((error as Error).message).toBe(
      'Error parsing TOML (5, 1):\n[a.b.e]\n^\nImplicit table already defined: a.b.e'
    );
  });
});

test('it should parse special float values including negative zero', () => {
  const parsed = parse(dedent`
    # Special float values
    positive_infinity = inf
    negative_infinity = -inf
    not_a_number = nan
    zero = 0
    negative_zero = -0.0
    regular_float = 3.14
  `);

  expect(parsed).toEqual({
    positive_infinity: Infinity,
    negative_infinity: -Infinity,
    not_a_number: NaN,
    zero: 0,
    negative_zero: -0,
    regular_float: 3.14
  });

  // Verify the distinction between 0 and -0
  expect(Object.is(parsed.zero, 0)).toBe(true);
  expect(Object.is(parsed.zero, -0)).toBe(false);
  expect(Object.is(parsed.negative_zero, -0)).toBe(true);
  expect(Object.is(parsed.negative_zero, 0)).toBe(false);

  // Verify NaN
  expect(Number.isNaN(parsed.not_a_number)).toBe(true);
});

test('it should parse special float values in arrays and nested structures', () => {
  const parsed = parse(dedent`
    # Arrays with special float values
    mixed_numbers = [1.5, inf, -inf, nan, -0.0, 42]

    [math_constants]
    infinity = inf
    negative_infinity = -inf

    [calculations]
    result = nan
    negative_zero = -0.0
    other_negative_zero = -0 # This form should not resolve to -0 in JS Object format
  `);

  expect(parsed).toEqual({
    mixed_numbers: [1.5, Infinity, -Infinity, NaN, -0, 42],
    math_constants: {
      infinity: Infinity,
      negative_infinity: -Infinity
    },
    calculations: {
      result: NaN,
      negative_zero: -0,
      other_negative_zero: 0
    }
  });

  // Verify array values
  expect(parsed.mixed_numbers[1]).toBe(Infinity);
  expect(parsed.mixed_numbers[2]).toBe(-Infinity);
  expect(Number.isNaN(parsed.mixed_numbers[3])).toBe(true);
  expect(Object.is(parsed.mixed_numbers[4], -0)).toBe(true);

  // Verify nested object values
  expect(parsed.math_constants.infinity).toBe(Infinity);
  expect(parsed.math_constants.negative_infinity).toBe(-Infinity);
  expect(Number.isNaN(parsed.calculations.result)).toBe(true);
  expect(Object.is(parsed.calculations.negative_zero, -0)).toBe(true);
  expect(Object.is(parsed.calculations.other_negative_zero, 0)).toBe(true);
  
});

test('it should parse MLBS with \\r\\n newlines and preserve them in the value', () => {
  const parsed = parse([
    'a = 1', '\r\n',
    'text = """', '\r\n',
    'Hello world ', '\r\n',
    'This is a test. ', '\r\n',
    'Goodbye world."""'
  ].join(''));

  expect(parsed).toEqual({
    a: 1,
    text: 'Hello world \r\nThis is a test. \r\nGoodbye world.'
  });

});

test('it should parse MLBS with \\r\\n newlines and preserve them in the value - even with LF at TOML file level', () => {
  const parsed = parse([
    'a = 1', '\n',
    'text = """', '\r\n',
    'Hello world ', '\r\n',
    'This is a test. ', '\r\n',
    'Goodbye world."""'
  ].join(''));

  expect(parsed).toEqual({
    a: 1,
    text: 'Hello world \r\nThis is a test. \r\nGoodbye world.'
  });

});

test('it should parse MLBS with mixed newlines and preserve them in the value', () => {
  const parsed = parse([
    'a = 1', '\n',
    'text = """', '\r\n',
    'Hello world ', '\n',
    'This is a test. ', '\r\n',
    'Goodbye world."""', '\n'
  ].join(''));

  expect(parsed).toEqual({
    a: 1,
    text: 'Hello world \nThis is a test. \r\nGoodbye world.'
  });

});

test('it should parse unsafe integers as bigint by default', () => {
  const parsed = parse(dedent`
    big_pos = 9223372036854775807
    big_neg = -9223372036854775808
  `);

  expect(typeof parsed.big_pos).toBe('bigint');
  expect(typeof parsed.big_neg).toBe('bigint');
  expect(parsed.big_pos).toBe(BigInt('9223372036854775807'));
  expect(parsed.big_neg).toBe(BigInt('-9223372036854775808'));
});

test('it should keep safe integers as number by default', () => {
  const parsed = parse(dedent`
    small = 42
    safe_max = 9007199254740991
    safe_min = -9007199254740991
  `);

  expect(typeof parsed.small).toBe('number');
  expect(typeof parsed.safe_max).toBe('number');
  expect(typeof parsed.safe_min).toBe('number');
  expect(parsed.small).toBe(42);
  expect(parsed.safe_max).toBe(Number.MAX_SAFE_INTEGER);
  expect(parsed.safe_min).toBe(Number.MIN_SAFE_INTEGER);
});

test('it should accept string input that starts with UTF-8 BOM', () => {
  const parsed = parse('\uFEFFa=1\n');
  expect(parsed).toEqual({ a: 1 });
});

test('it should accept raw UTF-8 bytes that start with UTF-8 BOM', () => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('a=1\n')]);
  const parsed = parse(bytes);
  expect(parsed).toEqual({ a: 1 });
});

test('it should parse array-of-tables with non-contiguous nested sub-tables', () => {
  const parsed = parse(dedent`
    [[y]]
    a = 1

    [[c]]
    b = 2

    [[y."!"]]
    ll = 3

    [[y]]
    k33 = 4597
  `);

  // `[[y]]` is an array-of-tables: each `[[y]]` header starts a new entry.
  // `[[y."!"]]` is a nested array-of-tables under the FIRST entry's `!` key
  // (it is non-contiguous — separated from `[[y]]` by `[[c]]` — but still
  // belongs to entry 0 because it precedes the second `[[y]]` header).
  // `[[c]]` is also an array-of-tables, so `c` is an array too.
  expect(parsed).toEqual({
    y: [
      {
        a: 1,
        '!': [{ ll: 3 }]
      },
      { k33: 4597 }
    ],
    c: [{ b: 2 }]
  });
});

// BUG: a single-line literal string cannot hold an odd number of double quotes.
// Literal strings have no escaping at all -- everything between the delimiters is
// taken verbatim -- so `'has " inside'` is valid TOML and should parse. It does
// not: an odd count fails while an even count succeeds, which means the tokenizer
// is pairing double quotes in a context where they carry no meaning.
//
//   a = '"'    -> throws        a = '""'   -> ok
//   a = '"""'  -> throws        a = '""""' -> ok
//
// Multiline literal strings are unaffected, so this is specific to the
// single-quote scanner. Predates the current work and is reproducible on 3.0.3.
// The official toml-test suite passes, so it does not cover this case.
test('a single-line literal string holds an odd number of double quotes', () => {
  expect(parse(`a = '"'\n`)).toEqual({ a: '"' });
  expect(parse(`a = '"""'\n`)).toEqual({ a: '"""' });
});

test('a single-line literal string holds an even number of double quotes', () => {
  expect(parse(`a = '""'\n`)).toEqual({ a: '""' });
});

test('a multiline literal string holds double quotes at any count', () => {
  expect(parse(`a = '''"'''\n`)).toEqual({ a: '"' });
  expect(parse(`a = '''"""'''\n`)).toEqual({ a: '"""' });
});

test('rejects the invalid float 1.e06 (fraction must start with a digit)', () => {
  expect(() => parse('x = 1.e06\n')).toThrow(/fraction must start with digit/);
});

describe('quoted strings end at their closing quote', () => {
  test.each([
    'a = "x"-\n',
    "v = 'C'T\n",
    "h = { v = 'C'T, w = 1 }\n",
    'a = ["x"y]\n',
    '"k"x = 1\n'
  ])('rejects trailing characters: %j', source => {
    expect(() => parse(source)).toThrow(ParseError);
  });

  test('preserves escaped quotes and empty strings', () => {
    expect(parse('a = "quote: \\"x\\""\nb = \'\'\nc = ""\n')).toEqual({
      a: 'quote: "x"',
      b: '',
      c: ''
    });
  });
});

describe('numeric and date-time components cannot be split by whitespace', () => {
  test.each([
    'a = 1. 5\n',
    'a = 1 .5\n',
    'a = 1.\n5\n',
    'a = 1\n.5\n',
    'a = [1.\n5]\n',
    'a = 07:32:00 .5\n',
    'a = 1979-05-27T07:32:00\n.5\n'
  ])('rejects a split value: %j', source => {
    expect(() => parse(source)).toThrow(ParseError);
  });
});

describe('date and time separators', () => {
  test.each([
    'a = 2083-08-17\t08:55:03\n',
    'a = 2083-08-17  08:55:03\n',
    'a = [2083-08-17\t08:55:03]\n'
  ])('rejects invalid separators: %j', source => {
    expect(() => parse(source)).toThrow(ParseError);
  });

  test('joins a date and time across one space', () => {
    expect(parse('a = 2083-08-17 08:55:03Z\n').a.getTime()).toBe(
      Date.UTC(2083, 7, 17, 8, 55, 3)
    );
  });
});

describe('fractional seconds require a seconds component', () => {
  test.each([
    'a = 09:36.33\n',
    'a = 2020-01-01T09:36.33\n',
    'a = 2020-01-01T09:36.33Z\n',
    'a = 2020-01-01 09:36.5+01:00\n'
  ])('rejects %j', source => {
    expect(() => parse(source)).toThrow(ParseError);
  });

  test('accepts a time without seconds and seconds with a fraction', () => {
    const { a, b } = parse('a = 09:36\nb = 09:36:00.5\n');
    expect([Number.isNaN(a.getTime()), Number.isNaN(b.getTime())]).toEqual([false, false]);
  });
});

describe('dotted keys stay on one line and require a segment after each dot', () => {
  test.each([
    'a.\nb = 1\n',
    'a\n.b = 1\n',
    'a.',
    'nan.',
    '[a.\nb]\n',
    '[a\n.b]\n',
    '[[a.\nb]]\n',
    '[a.',
    'x = { a.\nb = 1 }\n'
  ])('rejects %j', source => {
    expect(() => parse(source)).toThrow(ParseError);
  });

  test('allows horizontal whitespace around dotted-key separators', () => {
    expect(parse('a . b = 1\n[ c . d ]\ne = 2\n')).toEqual({
      a: { b: 1 },
      c: { d: { e: 2 } }
    });
  });
});
