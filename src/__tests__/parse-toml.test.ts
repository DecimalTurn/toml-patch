import parseTOML from '../parse-toml';
import {
  Table,
  KeyValue,
  InlineArray,
  DateTime,
  TreeNode,
  hasItems,
  isInlineItem,
  isKeyValue,
  isTable,
  isTableArray
} from '../cst';
import { example, fruit, hard_example, hard_example_unicode, kitchen_sink } from '../__fixtures__';
import dedent from 'dedent';
import { createLocate } from '../location';
import { attachSources } from '../cst-source';

test('it should parse inline table', () => {
  expect([...parseTOML(`key = { end = true}`)]).toMatchSnapshot();
});

test('parsed CST ranges agree with node locations', () => {
  const source = `# heading\n[section]\nvalue = [1, { nested = """\ntext""" }, 3]\n`;
  const locate = createLocate(source);
  const blocks = [...parseTOML(source)];
  attachSources(blocks, source);

  function check(node: TreeNode): void {
    expect(node.range).toBeDefined();
    expect(locate(node.range![0], node.range![1])).toEqual(node.loc);

    if (isKeyValue(node)) {
      check(node.key);
      check(node.value);
    } else if (isInlineItem(node)) {
      check(node.item);
    } else if (isTable(node) || isTableArray(node)) {
      check(node.key);
      for (const item of node.items as TreeNode[]) check(item);
    } else if (hasItems(node)) {
      for (const item of node.items as TreeNode[]) check(item);
    }
  }

  for (const block of blocks) check(block);
});

test('it should parse examples', () => {
  expect([...parseTOML(example)]).toMatchSnapshot();
  expect([...parseTOML(fruit)]).toMatchSnapshot();
});

test('it should parse kitchen sink', () => {
  const parsed = [...parseTOML(kitchen_sink)];

  // Normalize local dates and times
  const date_local = (parsed[2] as Table).items[5] as KeyValue;
  const array_items = (date_local.value as InlineArray<DateTime>).items;
  array_items.forEach(array_item => {
    // @ts-ignore Type 'string' is not assignable to type 'Date'
    array_item.item.value = `${Object.prototype.toString.call(array_item.item.value)}`;
  });

  expect(parsed).toMatchSnapshot();
});

test('it should parse hard examples', () => {
  expect([...parseTOML(hard_example)]).toMatchSnapshot();
  expect([...parseTOML(hard_example_unicode)]).toMatchSnapshot();
});

test('it should parse table key', () => {
  expect([...parseTOML(`[a.b.c]`)]).toMatchSnapshot();
});

test('it should parse table array key', () => {
  expect([...parseTOML(`[[a.b.c]]`)]).toMatchSnapshot();
});

test('it should parse -0', () => {
  expect([...parseTOML(`a = -0`)]).toMatchSnapshot();
});

test('should parse newlines in string', () => {
  expect([
    ...parseTOML(`
    a = "val\\nue"
    b = """value\\n"""
  `)
  ]).toMatchSnapshot();
});

test('should return correct error for invalid toml', () => {
  const invalid_toml = dedent`
  [package]
  name: Package Name
  `;

  // Expect that calling parseTOML with invalid_toml throws an error
  expect(() => {
    // Convert generator to array to force execution
    Array.from(parseTOML(invalid_toml));
  }).toThrow(/Error parsing TOML \(2, 5\):[\s\S]*name: Package Name[\s\S]*\^[\s\S]*Use '=' to separate keys and values, not ':'/);
});

test('should return correct error for invalid escape sequence in string value', () => {
  const invalid_escape = `key = "\\q"`;
  
  expect(() => {
    Array.from(parseTOML(invalid_escape));
  }).toThrow(/Invalid escape sequence: \\q/);
});

test('should return correct error for invalid escape sequence in key', () => {
  const invalid_escape = `"key\\q" = "value"`;
  
  expect(() => {
    Array.from(parseTOML(invalid_escape));
  }).toThrow(/Invalid escape sequence: \\q/);
});

test('should return correct error for invalid escape sequence in table key', () => {
  const invalid_escape = `["table\\q"]`;
  
  expect(() => {
    Array.from(parseTOML(invalid_escape));
  }).toThrow(/Invalid escape sequence: \\q/);
});

test('should return correct error for invalid escape sequence in dotted key', () => {
  const invalid_escape = `a."b\\q".c = 1`;
  
  expect(() => {
    Array.from(parseTOML(invalid_escape));
  }).toThrow(/Invalid escape sequence: \\q/);
});

test('should return correct ParseError (not TypeError) for incomplete table at EOF', () => {
  const incomplete_table = `[`;
  
  expect(() => {
    Array.from(parseTOML(incomplete_table));
  }).toThrow(/Expected table key, reached end of file/);
});

test('regression for fuzz seed 40593: date-only value followed by a quoted key', () => {
  const src = dedent`
    a = 2017-04-13
    "Bo5:6" = "x"
  `;

  const result = Array.from(parseTOML(src));
  expect(result).toHaveLength(2);
});

describe('ParseError messages', () => {
  test('includes expected and found digit counts in invalid times', () => {
    expect(() => Array.from(parseTOML('a = 1:02:03'))).toThrow(
      'Invalid time "1:02:03": hour must be exactly 2 digits, found 1'
    );
  });

  test('includes expected and found lines for multiline table headers', () => {
    expect(() => Array.from(parseTOML('[table\nname]'))).toThrow(
      "Table header must not contain newlines. Expected closing ']' on line 1, found on line 2"
    );
  });

  test('includes expected and found lines for multiline table headers with CRLF', () => {
    expect(() => Array.from(parseTOML('[table\r\nname]'))).toThrow(
      "Table header must not contain newlines. Expected closing ']' on line 1, found on line 2"
    );
  });

  test('rejects a lone CR in a table header', () => {
    expect(() => Array.from(parseTOML('[table\rname]'))).toThrow(
      'Error parsing TOML (1, 7):\n[table\n      ^\nTOML does not allow a lone carriage return (CR) outside a string. Use LF or CRLF for a structural newline; to encode CR in a string, use the escape sequence \\r in a basic string.'
    );
  });

  test.each([
    {
      context: 'single-line basic string',
      input: 'a = "foo\rbar"',
      message: 'TOML does not allow a raw carriage return (CR) in a single-line basic string. Use the escape sequence \\r to encode CR.'
    },
    {
      context: 'single-line literal string',
      input: "a = 'foo\rbar'",
      message: 'TOML does not allow a raw carriage return (CR) in a single-line literal string. Literal strings do not support escapes; use a basic string with the escape sequence \\r to encode CR.'
    },
    {
      context: 'multiline basic string',
      input: 'a = """foo\rbar"""',
      message: 'TOML does not allow a lone carriage return (CR) in a multiline basic string. Use LF or CRLF for a newline, or the escape sequence \\r to include CR as content.'
    },
    {
      context: 'multiline literal string',
      input: "a = '''foo\rbar'''",
      message: 'TOML does not allow a lone carriage return (CR) in a multiline literal string. Use LF or CRLF for a newline; literal strings do not support escape sequences.'
    }
  ])('reports a raw CR in a $context', ({ input, message }) => {
    expect(() => Array.from(parseTOML(input))).toThrow(message);
  });

  test('accepts U+2028 and U+2029 inside quoted table keys', () => {
    for (const separator of ['\u2028', '\u2029']) {
      expect(() => Array.from(parseTOML(`["table${separator}name"]`))).not.toThrow();
    }
  });

  test('preserves raw U+2028 and U+2029 in basic string values', () => {
    for (const separator of ['\u2028', '\u2029']) {
      const value = `before${separator}after`;
      expect(Array.from(parseTOML(`value = "${value}"`))[0]).toMatchObject({
        value: expect.objectContaining({ value })
      });
    }
  });

  test('preserves raw U+2028 and U+2029 in multiline basic string values', () => {
    for (const separator of ['\u2028', '\u2029']) {
      const value = `before${separator}after`;
      expect(Array.from(parseTOML(`value = """${value}"""`))[0]).toMatchObject({
        value: expect.objectContaining({ value })
      });
    }
  });

  test('explains why U+2028 and U+2029 are invalid in bare table keys', () => {
    for (const separator of ['\u2028', '\u2029']) {
      expect(() => Array.from(parseTOML(`[table${separator}name]`))).toThrow(
        'This character is not allowed in a bare key. Bare keys may only contain ASCII letters, ASCII digits, underscores and dashes (A-Za-z0-9_-).'
      );
    }
  });

  test('should show correct error for leading zeros in integers', () => {
    expect(() => {
      Array.from(parseTOML('a = 01'));
    }).toThrow(/Leading zeros are not allowed in decimal integers/);
  });

  test('should show correct error for consecutive underscores in numbers', () => {
    expect(() => {
      Array.from(parseTOML('a = 1__2'));
    }).toThrow(/Consecutive underscores not allowed/);
  });

  test('should show correct error for trailing underscore in numbers', () => {
    expect(() => {
      Array.from(parseTOML('a = 123_'));
    }).toThrow(/Underscore must be between digits/);
  });

  test.each([
    'a = 1e++2',
    'a = 1e+-2',
    'a = 1.5e++3',
    'a = [1e++2]',
    'a = { y = -1e--5 }',
    'a = 1e--2'
  ])('should reject multiple signs in an exponent: %s', toml => {
    expect(() => {
      Array.from(parseTOML(toml));
    }).toThrow(/Invalid float/);
  });

  test('should parse a single signed exponent correctly', () => {
    expect(Array.from(parseTOML('a = 1e+2'))[0]).toMatchObject({
      value: expect.objectContaining({ value: 100 })
    });
    expect(Array.from(parseTOML('a = 1e-2'))[0]).toMatchObject({
      value: expect.objectContaining({ value: 0.01 })
    });
  });

  test('should show correct error for hexadecimal with sign', () => {
    expect(() => {
      Array.from(parseTOML('a = +0x1A'));
    }).toThrow(/Hexadecimal numbers cannot have a sign prefix/);
  });

  test('should show correct error for octal with sign', () => {
    expect(() => {
      Array.from(parseTOML('a = -0o755'));
    }).toThrow(/Octal numbers cannot have a sign prefix/);
  });

  test('should show correct error for binary with sign', () => {
    expect(() => {
      Array.from(parseTOML('a = +0b1010'));
    }).toThrow(/Binary numbers cannot have a sign prefix/);
  });

  test('should show correct error for uppercase hex prefix', () => {
    expect(() => {
      Array.from(parseTOML('a = 0X1A'));
    }).toThrow(/Hexadecimal prefix must be lowercase "0x"/);
  });

  test('should show correct error for uppercase octal prefix', () => {
    expect(() => {
      Array.from(parseTOML('a = 0O755'));
    }).toThrow(/Octal prefix must be lowercase "0o"/);
  });

  test('should show correct error for uppercase binary prefix', () => {
    expect(() => {
      Array.from(parseTOML('a = 0B1010'));
    }).toThrow(/Binary prefix must be lowercase "0b"/);
  });

  test('should show correct error for invalid hexadecimal digits', () => {
    expect(() => {
      Array.from(parseTOML('a = 0xGHI'));
    }).toThrow(/Invalid hexadecimal digits/);
  });

  test('should show correct error for invalid octal digits', () => {
    expect(() => {
      Array.from(parseTOML('a = 0o789'));
    }).toThrow(/Invalid octal digits \(must be 0-7\)/);
  });

  test('should show correct error for invalid binary digits', () => {
    expect(() => {
      Array.from(parseTOML('a = 0b102'));
    }).toThrow(/Invalid binary digits \(must be 0 or 1\)/);
  });

  test('should show correct error for invalid date with wrong day', () => {
    expect(() => {
      Array.from(parseTOML('a = 2024-02-30'));
    }).toThrow(/day 30 invalid for 2024-02/);
  });

  test('should show correct error for date with trailing T but no time', () => {
    expect(() => {
      Array.from(parseTOML('a = 2065-12-05T'));
    }).toThrow(/'T' requires time component/);
  });

  test('should show correct error for invalid month', () => {
    expect(() => {
      Array.from(parseTOML('a = 2024-13-01'));
    }).toThrow(/month must be 01-12/);
  });

  test('should show correct error for invalid hour (24)', () => {
    expect(() => {
      Array.from(parseTOML('a = 24:15:00'));
    }).toThrow(/hour must be 00-23/);
  });

  test('should show correct error for invalid hour (25)', () => {
    expect(() => {
      Array.from(parseTOML('a = 25:00:00'));
    }).toThrow(/hour must be 00-23/);
  });

  test('should show correct error for invalid minute', () => {
    expect(() => {
      Array.from(parseTOML('a = 12:60:00'));
    }).toThrow(/minute must be 00-59/);
  });

  test('should show correct error for invalid second', () => {
    expect(() => {
      Array.from(parseTOML('a = 12:00:61'));
    }).toThrow(/second must be 00-60/);
  });

  test('should show correct error for multiline string as table key', () => {
    expect(() => {
      Array.from(parseTOML('["""key"""]'));
    }).toThrow(/Multiline strings cannot be keys/);
  });

  test('should show correct error for array of tables with whitespace between brackets', () => {
    expect(() => {
      Array.from(parseTOML('[ [table]]'));
    }).toThrow(/"\[\[" brackets must be adjacent/);
  });

  test('should show correct error for leading zeros in float integer part', () => {
    expect(() => {
      Array.from(parseTOML('a = 01.5'));
    }).toThrow(/Leading zeros are not allowed in the integer part of a float/);
  });

  test('should show correct error for incomplete hexadecimal', () => {
    expect(() => {
      Array.from(parseTOML('a = 0x'));
    }).toThrow(/Incomplete hexadecimal number/);
  });

  test('should show correct error for incomplete octal', () => {
    expect(() => {
      Array.from(parseTOML('a = 0o'));
    }).toThrow(/Incomplete octal number/);
  });

  test('should show correct error for incomplete binary', () => {
    expect(() => {
      Array.from(parseTOML('a = 0b'));
    }).toThrow(/Incomplete binary number/);
  });
});