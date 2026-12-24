import dedent from 'dedent';
import { Temporal } from '@js-temporal/polyfill';
import { parse } from '../';
import { LocalDate, LocalTime, LocalDateTime, OffsetDateTime } from '../parse-toml';
import { patch } from '../patch-lite-entry';
import { PatchLiteError, PatchLiteErrorCode } from '../diff-lite';

function expectPatchError(fn: () => unknown, code: PatchLiteErrorCode): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(PatchLiteError);
    expect((err as PatchLiteError).code).toBe(code);
    return;
  }
  throw new Error('Expected PatchLiteError to be thrown');
}

describe('edits', () => {
  test('edits a top-level string value', () => {
    const existing = dedent`
      title = "TOML example"
    `;

    const updated = parse(existing);
    updated.title = 'TOML patched';

    expect(patch(existing, updated)).toBe(dedent`
      title = "TOML patched"
    `);
  });

  test('edits a version-like string value', () => {
    const existing = 'version = "1.0.0"\n';

    expect(patch(existing, { version: '1.0.1' })).toBe('version = "1.0.1"\n');
  });

  test('edits a number value', () => {
    const existing = 'port = 8080\n';

    expect(patch(existing, { port: 9090 })).toBe('port = 9090\n');
  });

  test('edits a boolean value', () => {
    const existing = 'enabled = true\n';

    expect(patch(existing, { enabled: false })).toBe('enabled = false\n');
  });

  test('edits a bigint value', () => {
    const existing = 'big = 9223372036854775808\n';

    const updated = parse(existing);
    expect(typeof updated.big).toBe('bigint');
    updated.big = 9223372036854775809n;

    expect(patch(existing, updated)).toBe('big = 9223372036854775809\n');
  });

  test('edits a nested table value', () => {
    const existing = dedent`
      [database]
      enabled = true
      port = 5432
    `;

    const updated = parse(existing);
    updated.database.enabled = false;
    updated.database.port = 5433;

    expect(patch(existing, updated)).toBe(dedent`
      [database]
      enabled = false
      port = 5433
    `);
  });

  test('edits a dotted key value', () => {
    const existing = dedent`
      owner.name = "Bob"
      owner.age = 42
    `;

    expect(patch(existing, { owner: { name: 'Tim', age: 42 } })).toBe(dedent`
      owner.name = "Tim"
      owner.age = 42
    `);
  });

  test('edits a value inside an inline table', () => {
    const existing = 'point = { x = 1, y = 2 }\n';

    expect(patch(existing, { point: { x: 3, y: 2 } })).toBe('point = { x = 3, y = 2 }\n');
  });

  test('edits an existing array element', () => {
    const existing = dedent`
      ports = [8000, 8001, 8002]
    `;

    const updated = parse(existing);
    updated.ports[1] = 9000;

    expect(patch(existing, updated)).toBe(dedent`
      ports = [8000, 9000, 8002]
    `);
  });

  test('edits a value inside an array of tables', () => {
    const existing = dedent`
      [[product]]
      name = "Hammer"
      sku = 738594937

      [[product]]
      name = "Nail"
      sku = 284758393
    `;

    const updated = parse(existing);
    updated.product[0].sku = 999;

    expect(patch(existing, updated)).toBe(dedent`
      [[product]]
      name = "Hammer"
      sku = 999

      [[product]]
      name = "Nail"
      sku = 284758393
    `);
  });

  test('applies multiple edits in one call', () => {
    const existing = dedent`
      title = "Before"
      count = 1
      enabled = false

      [server]
      host = "localhost"
      port = 8080
    `;

    const updated = parse(existing);
    updated.title = 'After';
    updated.count = 2;
    updated.enabled = true;
    updated.server.host = 'example.com';
    updated.server.port = 9090;

    expect(patch(existing, updated)).toBe(dedent`
      title = "After"
      count = 2
      enabled = true

      [server]
      host = "example.com"
      port = 9090
    `);
  });

  test('distinguishes a quoted key containing a dot from a dotted path', () => {
    const existing = dedent`
      "app.version" = 'old' # literal key
      app.version = "old" # nested key
    `;
    const updated = { 'app.version': 'stable', app: { version: 'beta' } };
    const result = patch(existing, updated);

    expect(result).toEqual(dedent`
      "app.version" = 'stable' # literal key
      app.version = "beta" # nested key
    `);
    expect(parse(result)).toEqual(updated);
  });

  test('edits only the second occurrence of a subtable in an array of tables', () => {
    const existing = dedent`
      [[servers]]
      [servers.http]
      port = 80 # first

      [[servers]]
      [servers.http]
      port = 80 # second
    `;
    const updated = { servers: [{ http: { port: 80 } }, { http: { port: 8080 } }] };
    const result = patch(existing, updated);

    expect(result).toEqual(dedent`
      [[servers]]
      [servers.http]
      port = 80 # first

      [[servers]]
      [servers.http]
      port = 8080 # second
    `);
    expect(parse(result)).toEqual(updated);
  });

  test('grows and shrinks values on the same row inside a multiline array', () => {
    const existing = dedent`
      items = [
        { name = "a", count = 1000 }, # keep
        { name = "a", count = 1000 },
      ]
    `;
    const updated = { items: [{ name: 'a, #1', count: 2 }, { name: 'a', count: 1000 }] };
    const result = patch(existing, updated);

    expect(result).toEqual(dedent`
      items = [
        { name = "a, #1", count = 2 }, # keep
        { name = "a", count = 1000 },
      ]
    `);
    expect(parse(result)).toEqual(updated);
  });

  test('keeps later edits aligned after replacing a multiline string in a CRLF document', () => {
    const existing = 'note = """first\r\nsecond""" # note\r\nactive = false # flag\r\n';
    const updated = { note: 'one\ntwo\nthree', active: true };
    const result = patch(existing, updated);

    expect(result).toEqual('note = """one\ntwo\nthree""" # note\r\nactive = true # flag\r\n');
    expect(parse(result)).toEqual(updated);
  });

  test('preserves untouched multiline content', () => {
    const existing = dedent`
      description = """
      Line one
      Line two
      """
      name = "Before"
    `;

    const updated = parse(existing);
    updated.name = 'After';

    expect(patch(existing, updated)).toBe(dedent`
      description = """
      Line one
      Line two
      """
      name = "After"
    `);
  });

  test('preserves inline comments and surrounding whitespace', () => {
    const existing = 'name    =    "Alice"    # primary user\n';

    expect(patch(existing, { name: 'Bob' })).toBe('name    =    "Bob"    # primary user\n');
  });

  test('preserves CRLF line endings', () => {
    const existing = 'name = "Alice"\r\nage = 30\r\n';

    expect(patch(existing, { name: 'Bob', age: 30 })).toBe('name = "Bob"\r\nage = 30\r\n');
  });

  test('preserves a leading BOM', () => {
    const existing = '\uFEFFname = "Alice"\n';

    expect(patch(existing, { name: 'Bob' })).toBe('\uFEFFname = "Bob"\n');
  });

  test('preserves float type when replacing a float value', () => {
    const existing = 'ratio = 1.0\n';

    expect(patch(existing, { ratio: 2 })).toBe('ratio = 2.0\n');
  });

  test('keeps a fractional float as a float when the new value is a whole number', () => {
    const existing = 'a = 1.5\n';
    const updated = { a: 2 };
    const once = patch(existing, updated);

    expect(once).toBe('a = 2.0\n');
    expect(parse(once)).toEqual(updated);
  });

  test('preserves exponent notation when replacing an exponent float', () => {
    const existing = 'a = 1.0e10\n';
    const updated = { a: 1e11 };
    const once = patch(existing, updated);

    expect(once).toBe('a = 1.0e11\n');
    expect(parse(once)).toEqual(updated);
  });

  test('drops an insignificant fraction when an exponent float becomes a whole number', () => {
    const existing = 'a = 1.25e10\n';
    const updated = { a: 1e11 };
    const once = patch(existing, updated);

    expect(once).toBe('a = 1e11\n');
    expect(parse(once)).toEqual(updated);
  });

  // There is not reason to lose precision when converting large safe integers to exponent notation
  test.fails('keeps the last significant digit when converting a safe integer to exponent notation', () => {
    const existing = 'distance = 1E15 # metres\n';
    const updated = { distance: 8_000_000_000_000_001 };
    const result = patch(existing, updated);

    expect(result).toEqual('distance = 8.000000000000001E15 # metres\n');
    expect(parse(result)).toEqual(updated);
  });

  //Even if lite version does not fully support digit separators, it should not count them as decimal places in an mantissa
  test.fails('does not count digit separators as decimal places in a mantissa', () => {
    const existing = 'rate = 1.0_0e3\n';
    const updated = { rate: 2000 };
    const result = patch(existing, updated);

    expect(result).toEqual('rate = 2.00e3\n');
    expect(parse(result)).toEqual(updated);
  });


  test.fails('edits a valid mantissa longer than the toFixed precision limit', () => {
    const zeros = '0'.repeat(101);
    const existing = `rate = 1.${zeros}e3\n`;
    const updated = { rate: 2000 };
    const result = patch(existing, updated);

    expect(result).toEqual(`rate = 2.${zeros}e3\n`);
    expect(parse(result)).toEqual(updated);
  });

  test('encodes replacement strings with proper escaping', () => {
    const existing = 's = "old"\n';

    expect(patch(existing, { s: 'a"b\\c\nd' })).toBe('s = "a\\"b\\\\c\\nd"\n');
  });

  test('preserves a single-line literal string when editing a string', () => {
    const existing = "s = 'old'\n";

    expect(patch(existing, { s: 'new' })).toBe("s = 'new'\n");
  });

  test('grows a single-line literal to a multiline literal when the value contains a newline', () => {
    // The full patch() keeps the single-line delimiters and writes a raw
    // newline into `'one\ntwo'`, which is not valid TOML.
    const existing = "s = 'old'\n";
    const updated = { s: 'one\ntwo' };
    const result = patch(existing, updated);

    expect(result).toBe("s = '''one\ntwo'''\n");
    expect(parse(result)).toEqual(updated);
  });

  test('falls back to a basic string when no literal string can hold the value', () => {
    // A literal string cannot represent DEL, and `'''` cannot appear in a
    // multiline literal, so a basic string is the only valid rendering.
    const existing = "s = 'old'\n";
    const updated = { s: 'del\x7fchar' };
    const result = patch(existing, updated);

    expect(result).toBe('s = "del\\u007Fchar"\n');
    expect(parse(result)).toEqual(updated);
  });

  test('classifies unsafe integer-valued numbers as floats', () => {
    const existing = 'count = 5\n';
    const updated = { count: 1e21 };
    const once = patch(existing, updated);

    expect(once).toBe('count = 1e+21\n');
    expect(parse(once)).toEqual(updated);
  });

  test('preserves negative zero as a float', () => {
    const existing = 'x = 1\n';
    const updated = { x: -0 };
    const once = patch(existing, updated);

    expect(once).toBe('x = -0.0\n');
    expect(parse(once)).toEqual(updated);
  });

  test('rejects a format argument instead of ignoring it', () => {
    let error: any;
    try {
      (patch as any)('x = 1\n', { x: 2 }, { trailingComma: false });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(PatchLiteError);
    expect(error.code).toBe('UnsupportedOption');
    expect(error.message).toMatch(/does not support formatting options/);

    // An empty third argument is still fine: wrappers pass one through.
    expect((patch as any)('x = 1\n', { x: 2 }, undefined)).toBe('x = 2\n');
    expect((patch as any)('x = 1\n', { x: 2 }, null)).toBe('x = 2\n');
  });

  test('returns the original string for a no-op update', () => {
    const existing = dedent`
      title = "TOML example"

      [database]
      enabled = true
    `;

    const updated = parse(existing);

    expect(patch(existing, updated)).toBe(existing);
  });

  test('returns the original string for a no-op update with a BOM', () => {
    const existing = '\uFEFFtitle = "TOML example"\n';

    expect(patch(existing, { title: 'TOML example' })).toBe(existing);
  });

  test('leaves date and time text untouched when other values are edited', () => {
    const existing = dedent`
      released = 1979-05-27 07:32:00
      version = "1.0.0"
    `;

    const updated = parse(existing);
    updated.version = '1.0.1';

    expect(patch(existing, updated)).toBe(dedent`
      released = 1979-05-27 07:32:00
      version = "1.0.1"
    `);
  });

  test('re-applying the same edit is stable', () => {
    const existing = dedent`
      title = "Before"

      [server]
      port = 8080
    `;

    const updated = parse(existing);
    updated.title = 'After';
    updated.server.port = 9090;

    const once = patch(existing, updated);

    expect(patch(once, updated)).toBe(once);
    expect(parse(once)).toEqual(updated);
  });

  test('applying an edit twice in sequence keeps only the last value', () => {
    const existing = 'version = "1.0.0"\n';
    const first = patch(existing, { version: '1.0.1' });

    expect(patch(first, { version: '1.0.2' })).toBe('version = "1.0.2"\n');
  });

  test('accepts the two-argument public signature', () => {
    expect(patch('version = "1.0.0"\n', { version: '1.0.1' })).toBe('version = "1.0.1"\n');
  });
});

/**
 * The full `patch()` mirrors the case of the first hex escape found in the
 * document, and `escapeSequenceUpperCase` can override it (see `patch.test.ts`
 * > "escape sequence case"). `patch-lite()` takes no formatting options and
 * always writes uppercase hex, so a lowercase source document is NOT mirrored.
 * Spans that are not rewritten are left alone, so an existing `\u263a` keeps
 * its lowercase spelling. These tests pin that asymmetry deliberately.
 */
describe('escape sequence case', () => {
  test('always emits uppercase hex escapes even when the source uses lowercase', () => {
    const existing = 'msg = "\\u263a"\nother = "hello"\n';

    const updated = parse(existing);
    updated.other = 'del\x7Fchar';

    expect(patch(existing, updated)).toBe('msg = "\\u263a"\nother = "del\\u007Fchar"\n');
  });

  test('always emits uppercase for a control character the source spells in lowercase', () => {
    const existing = 'msg = "\\u001b"\nother = "hello"\n';

    const updated = parse(existing);
    updated.other = '\x1bX';

    expect(patch(existing, updated)).toBe('msg = "\\u001b"\nother = "\\u001BX"\n');
  });

  test('always emits uppercase hex escapes inside a multiline basic string', () => {
    const existing = 'msg = "\\u263a"\nother = """\nhello\n"""\n';

    const updated = parse(existing);
    updated.other = 'del\x7Fchar';

    expect(patch(existing, updated)).toBe('msg = "\\u263a"\nother = """\ndel\\u007Fchar"""\n');
  });
});

describe('date edits', () => {
  test('edits a local date', () => {
    const existing = 'date = 1979-05-27\n';

    const updated = parse(existing);
    updated.date = new LocalDate('1984-02-14');

    expect(patch(existing, updated)).toBe('date = 1984-02-14\n');
  });

  test('edits a local time', () => {
    const existing = 'time = 07:32:00\n';

    const updated = parse(existing);
    updated.time = new LocalTime('09:15:30', '09:15:30');

    expect(patch(existing, updated)).toBe('time = 09:15:30\n');
  });

  test('edits a local datetime', () => {
    const existing = 'dt = 1979-05-27T07:32:00\n';

    const updated = parse(existing);
    updated.dt = new LocalDateTime('1984-02-14T09:15:30', false);

    expect(patch(existing, updated)).toBe('dt = 1984-02-14T09:15:30\n');
  });

  test('edits an offset datetime', () => {
    const existing = 'ts = 1979-05-27T07:32:00Z\n';

    const updated = parse(existing);
    updated.ts = new OffsetDateTime('1984-02-14T09:15:30Z', false);

    expect(patch(existing, updated)).toBe('ts = 1984-02-14T09:15:30Z\n');
  });

  test('keeps the offset when editing an offset datetime with a fraction', () => {
    const existing = 'ts = 1979-05-27T07:32:00.25-07:00\n';

    const updated = parse(existing);
    updated.ts = new OffsetDateTime('1984-02-14T09:15:30.5-07:00', false);

    // The source's two digits were significant, so the edit writes the single
    // digit the new value needs while the offset survives.
    expect(patch(existing, updated)).toBe('ts = 1984-02-14T09:15:30.5-07:00\n');
  });

  test('edits a nested date value', () => {
    const existing = 'server = { started = 1979-05-27 }\n';

    const updated = parse(existing);
    updated.server.started = new LocalDate('1984-02-14');

    expect(patch(existing, updated)).toBe('server = { started = 1984-02-14 }\n');
  });
});

describe('date edits with Temporal', () => {
  test('edits a local date', () => {
    const existing = 'date = 1979-05-27\n';

    expect(patch(existing, { date: Temporal.PlainDate.from('1984-02-14') })).toBe('date = 1984-02-14\n');
  });

  test('edits a local time', () => {
    const existing = 'time = 07:32:00\n';

    expect(patch(existing, { time: Temporal.PlainTime.from('09:15:30') })).toBe('time = 09:15:30\n');
  });

  test('edits a local datetime', () => {
    const existing = 'dt = 1979-05-27T07:32:00\n';

    expect(patch(existing, { dt: Temporal.PlainDateTime.from('1984-02-14T09:15:30') })).toBe(
      'dt = 1984-02-14T09:15:30\n'
    );
  });

  test('edits an offset datetime and keeps its offset', () => {
    const existing = 'ts = 1979-05-27T07:32:00+05:30\n';

    expect(
      patch(existing, { ts: Temporal.ZonedDateTime.from('1984-02-14T09:15:30+05:30[+05:30]') })
    ).toBe('ts = 1984-02-14T09:15:30+05:30\n');
  });

  test('keeps a space separator and a spelled-out zero offset', () => {
    const existing = 'ts = 1979-05-27 07:32:00+00:00\n';

    expect(
      patch(existing, { ts: Temporal.ZonedDateTime.from('1984-02-14T09:15:30Z[+00:00]') })
    ).toBe('ts = 1984-02-14 09:15:30+00:00\n');
  });

  test('lets the Temporal type decide the kind, upgrading and downgrading the source', () => {
    expect(patch('d = 1979-05-27\n', { d: Temporal.PlainDateTime.from('1984-02-14T09:15:30') })).toBe(
      'd = 1984-02-14T09:15:30\n'
    );
    expect(patch('dt = 1979-05-27T07:32:00\n', { dt: Temporal.PlainDate.from('1984-02-14') })).toBe(
      'dt = 1984-02-14\n'
    );
  });

  test('returns the original string when the Temporal value did not change', () => {
    const existing = 'date = 1979-05-27\ntime = 07:32:00.123456\n';

    expect(
      patch(existing, {
        date: Temporal.PlainDate.from('1979-05-27'),
        time: Temporal.PlainTime.from('07:32:00.123456')
      })
    ).toBe(existing);
  });

  test('accepts a Date subclass for one key while another key is Temporal', () => {
    const existing = 'a = 1979-05-27\nb = 1979-05-27\n';

    const updated = parse(existing);
    updated.a = new LocalDate('1984-02-14');
    updated.b = Temporal.PlainDate.from('1984-02-15');

    expect(patch(existing, updated)).toBe('a = 1984-02-14\nb = 1984-02-15\n');
  });

  test('rejects a Temporal value replacing a non-date', () => {
    expectPatchError(
      () => patch('s = "hello"\n', { s: Temporal.PlainDate.from('1984-02-14') }),
      'TypeChange'
    );
  });

  test('rejects a non-date replacing a date, even with Temporal elsewhere in the object', () => {
    expectPatchError(
      () =>
        patch('d = 1979-05-27\ns = "hello"\n', {
          d: Temporal.PlainDate.from('1984-02-14'),
          s: { nested: 1 }
        }),
      'TypeChange'
    );
  });

  test('rejects a ZonedDateTime with an IANA timezone', () => {
    expect(() =>
      patch('z = 1979-05-27T07:32:00+05:30\n', {
        z: Temporal.ZonedDateTime.from('1984-02-14T09:15:30+05:30[Asia/Kolkata]')
      })
    ).toThrow('cannot be represented in TOML');
  });
});

describe('rejections', () => {
  test('rejects added keys', () => {
    const existing = dedent`
      a = 1
    `;

    expectPatchError(() => patch(existing, { a: 1, b: 2 }), 'AddedKey');
  });

  test('rejects removed keys', () => {
    const existing = dedent`
      a = 1
      b = 2
    `;

    expectPatchError(() => patch(existing, { a: 1 }), 'RemovedKey');
  });

  test('rejects key renames', () => {
    const existing = dedent`
      a = 1
    `;

    expectPatchError(() => patch(existing, { b: 1 }), 'RemovedKey');
  });

  test('rejects array length changes', () => {
    const existing = dedent`
      ports = [1, 2]
    `;

    expectPatchError(() => patch(existing, { ports: [1, 2, 3] }), 'ArrayLengthChange');
  });

  test('rejects array reordering', () => {
    const existing = dedent`
      ports = [1, 2, 3]
    `;

    expectPatchError(() => patch(existing, { ports: [2, 1, 3] }), 'ArrayReorder');
  });

  test('rejects swapping a date and its identical string representation as a reorder', () => {
    const existing = 'row = [2025-01-01, "2025-01-01"]\n';
    const updated = { row: ['2025-01-01', new LocalDate('2025-01-01')] };

    expectPatchError(() => patch(existing, updated), 'ArrayReorder');
  });

  // This records the current behavior for an edge case rather than a supported use.
  // An updated object is expected to use either Temporal objects or Date objects, not both.
  // One Temporal object makes patch() read every existing date as Temporal, so both kinds
  // must compare as equal for a swap to be recognized as a reorder.
  test('rejects a date reorder when Temporal and Date objects are mixed in the array', () => {
    const existing = 'days = [2025-01-01, 2025-01-02]\n';
    const updated = { days: [new LocalDate('2025-01-02'), Temporal.PlainDate.from('2025-01-01')] };

    expectPatchError(() => patch(existing, updated), 'ArrayReorder');
  });

  // Same edge case, with the Temporal object outside of the reordered array.
  test('rejects a Date reorder when another key holds a Temporal object', () => {
    const existing = dedent`
      start = 2024-12-31
      days = [2025-01-01, 2025-01-02]
    `;
    const updated = {
      start: Temporal.PlainDate.from('2024-12-31'),
      days: [new LocalDate('2025-01-02'), new LocalDate('2025-01-01')]
    };

    expectPatchError(() => patch(existing, updated), 'ArrayReorder');
  });

  test('rejects a nested array reorder with duplicate values alongside a valid edit', () => {
    const existing = dedent`
      enabled = false
      config = { ports = [80, 80, 443] }
    `;
    const updated = { enabled: true, config: { ports: [80, 443, 80] } };

    expectPatchError(() => patch(existing, updated), 'ArrayReorder');
  });

  test('rejects scalar to container changes', () => {
    const existing = dedent`
      value = 1
    `;

    expectPatchError(() => patch(existing, { value: { nested: 2 } }), 'TypeChange');
  });

  test('rejects container to scalar changes', () => {
    const existing = dedent`
      point = { x = 1, y = 2 }
    `;

    expectPatchError(() => patch(existing, { point: 5 }), 'TypeChange');
  });

  test('rejects edits to paths that do not exist in the source', () => {
    const existing = dedent`
      a = 1
    `;

    expectPatchError(() => patch(existing, { a: { b: 2 } }), 'TypeChange');
  });

  test('rejects unsupported value types', () => {
    const existing = dedent`
      value = "hello"
    `;

    expectPatchError(() => patch(existing, { value: undefined }), 'UnsupportedValue');
  });

  test('rejects changing a date to a non-date value', () => {
    const existing = dedent`
      date = 1979-05-27
    `;

    const updated = parse(existing);
    updated.date = 'hello';

    expectPatchError(() => patch(existing, updated), 'TypeChange');
  });

  test('throws before producing any partial output', () => {
    const existing = dedent`
      a = 1
      b = 2
    `;

    // The added key makes the whole update invalid even though a and b would edit fine.
    expectPatchError(() => patch(existing, { a: 10, b: 20, c: 3 }), 'AddedKey');
  });

  test('rejects every non-Edit change before source mutation', () => {
    const existing = dedent`
      scalar = 1
      list = [1, 2, 3]
      table = { x = 1 }
    `;

    expectPatchError(() => patch(existing, { scalar: 1, list: [1, 2], table: { x: 1 } }), 'ArrayLengthChange');
    expectPatchError(() => patch(existing, { scalar: 1, list: [2, 1, 3], table: { x: 1 } }), 'ArrayReorder');
    expectPatchError(() => patch(existing, { scalar: 1, list: [1, 2, 3], table: { x: 1, y: 2 } }), 'AddedKey');
    expectPatchError(() => patch(existing, { scalar: 1, list: [1, 2, 3], table: 'text' }), 'TypeChange');
  });

  test('rejects the invalid float 1.e06 in the source', () => {
    expect(() => patch('x = 1.e06\n', { x: 5 })).toThrow(/fraction must start with digit/);
  });
});
