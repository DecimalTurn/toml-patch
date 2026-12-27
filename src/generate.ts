/**
 * @file Helpers to generate and update TOML CST nodes.
 * @module generate
 */

import {
  NodeType,
  Document,
  Table,
  TableKey,
  TableArray,
  TableArrayKey,
  Value,
  KeyValue,
  Key,
  String,
  Integer,
  Float,
  Boolean,
  DateTime,
  InlineArray,
  InlineItem,
  InlineTable,
  Comment
} from './cst';
import { zero, cloneLocation, clonePosition, Position } from './location';
import { LocalDate, LocalTime } from './parse-toml';
import { padFractionalSeconds } from './date-format';
import { shiftNode } from './writer';
import { rebuildLineContinuation } from './line-ending-backslash';
import { parseString } from './parse-string';
import { IS_BARE_KEY } from './tokenizer';
import { canUseLiteralString, canUseMultilineLiteral } from './literal-string';
import { escapeStringContent, upperCaseHexEscapes } from './escape-preference';
import { isBasicString, isMultilineBasicString, isLiteralString, isMultilineLiteralString, temporalToTomlString, assertNoLoneSurrogate, isNegativeNan } from './utils';

/**
 * Generates a new TOML document node.
 *
 * @returns A new Document node.
 */
export function generateDocument(): Document {
  return {
    type: NodeType.Document,
    loc: { start: zero(), end: zero() },
    items: []
  };
}

export function generateTable(key: string[], escapeSequenceUpperCase = true): Table {
  const table_key = generateTableKey(key, escapeSequenceUpperCase);

  return {
    type: NodeType.Table,
    loc: cloneLocation(table_key.loc),
    key: table_key,
    items: []
  };
}

export function generateTableKey(key: string[], escapeSequenceUpperCase = true): TableKey {
  const raw = keyValueToRaw(key, escapeSequenceUpperCase);

  return {
    type: NodeType.TableKey,
    loc: {
      start: zero(),
      end: { line: 1, column: raw.length + 2 }
    },
    item: {
      type: NodeType.Key,
      loc: {
        start: { line: 1, column: 1 },
        end: { line: 1, column: raw.length + 1 }
      },
      value: key,
      raw
    }
  };
}

export function generateTableArray(key: string[], escapeSequenceUpperCase = true): TableArray {
  const table_array_key = generateTableArrayKey(key, escapeSequenceUpperCase);

  return {
    type: NodeType.TableArray,
    loc: cloneLocation(table_array_key.loc),
    key: table_array_key,
    items: []
  };
}

export function generateTableArrayKey(key: string[], escapeSequenceUpperCase = true): TableArrayKey {
  const raw = keyValueToRaw(key, escapeSequenceUpperCase);

  return {
    type: NodeType.TableArrayKey,
    loc: {
      start: zero(),
      end: { line: 1, column: raw.length + 4 }
    },
    item: {
      type: NodeType.Key,
      loc: {
        start: { line: 1, column: 2 },
        end: { line: 1, column: raw.length + 2 }
      },
      value: key,
      raw
    }
  };
}

export function generateKeyValue(
  key: string[],
  value: Value,
  shiftGeneratedMultilineEnd = false,
  escapeSequenceUpperCase = true
): KeyValue {
  const key_node = generateKey(key, escapeSequenceUpperCase);
  const { column } = key_node.loc.end;

  const equals = column + 1;

  // Align the fresh value with the generated key.  The value's loc comes from
  // its own round-trip (regenerateValue), which can put it on a LATER line
  // than the key's line 1 — leaving the value one line below the `=` and
  // producing invalid TOML (fuzz seed 735).
  shiftNode(
    value,
    { lines: 1 - value.loc.start.line, columns: column + 3 - value.loc.start.column },
    {
      first_line_only: true,
      shift_generated_multiline_end: shiftGeneratedMultilineEnd
    }
  );

  return {
    type: NodeType.KeyValue,
    loc: {
      start: clonePosition(key_node.loc.start),
      end: clonePosition(value.loc.end)
    },
    key: key_node,
    equals,
    value
  };
}

function quoteTomlString(value: string, escapeSequenceUpperCase = true): string {
  // JSON.stringify leaves U+007F as a raw character, but TOML requires it escaped.
  const withDel = JSON.stringify(value).replace(/\x7f/g, '\\u007f');
  return escapeSequenceUpperCase ? upperCaseHexEscapes(withDel) : withDel;
}

function keyValueToRaw(value: string[], escapeSequenceUpperCase = true): string {
  return value.map(part => {
    // Keys are encoded too, so a lone surrogate is just as invalid here as in a value.
    // JSON.stringify escapes the offending unit, so the message stays printable rather than
    // carrying the raw unpaired surrogate into logs.
    assertNoLoneSurrogate(part, `Key ${JSON.stringify(part)}`);
    return IS_BARE_KEY.test(part) ? part : quoteTomlString(part, escapeSequenceUpperCase);
  }).join('.');
}

export function generateKey(value: string[], escapeSequenceUpperCase = true): Key {
  const raw = keyValueToRaw(value, escapeSequenceUpperCase);

  return {
    type: NodeType.Key,
    loc: { start: zero(), end: { line: 1, column: raw.length } },
    raw,
    value
  };
}

/**
 * Generates a new String node, preserving multiline format if existingRaw is provided.
 *
 * @param value - The string value.
 * @param existingRaw - The existing raw string to determine multiline format (optional).
 * @returns A new String node.
 */
export function generateString(value: string, existingRaw?: string, escapeSequenceUpperCase = true): String {
  // Single choke point for string values from both stringify and patch — reject unpaired
  // surrogates here rather than emitting a document that isn't valid UTF-8.
  assertNoLoneSurrogate(value, 'String value');

  if (!existingRaw) {
    return generateBasicString(value, undefined, escapeSequenceUpperCase);
  }
  return generateStringKeepFormatting(value, existingRaw, escapeSequenceUpperCase);
}

function generateStringKeepFormatting(value: string, existingRaw: string, escapeSequenceUpperCase: boolean): String {
  if (isBasicString(existingRaw)) {
    return generateBasicString(value, existingRaw, escapeSequenceUpperCase);
  }

  if (isLiteralString(existingRaw)) {
    // A literal string cannot escape anything, so the value has to be writable
    // verbatim. Move up to MLLS when only the single-line form is ruled out and
    // fall back to a basic string when the value cannot be literal at all.
    if (canUseLiteralString(value)) {
      return generateLiteralString(value);
    }
    if (canUseMultilineLiteral(value)) {
      const existingValue = existingRaw.slice(1, -1);
      const multilineRaw = `'''${existingValue}'''`;
      return generateMultilineLiteralString(value, multilineRaw);
    }
    return generateBasicString(value, undefined, escapeSequenceUpperCase);
  }

  if (isMultilineLiteralString(existingRaw)) {
    // Literal strings cannot hold ''' or a control character: fall back to a
    // basic multi-line string when the value needs escaping.
    if (canUseMultilineLiteral(value)) {
      return generateMultilineLiteralString(value, existingRaw);
    }
    const existingValue = existingRaw.slice(3, -3);
    const multilineRaw = `"""${existingValue}"""`;
    return generateMultilineBasicString(value, multilineRaw, escapeSequenceUpperCase);
  }

  if (isMultilineBasicString(existingRaw)) {
    return generateMultilineBasicString(value, existingRaw, escapeSequenceUpperCase);
  }

  // existingRaw is misformatted. This should be impossible
  throw new Error(`Existing raw string value is not valid: ${existingRaw}`);
}

function generateBasicString(value: string, existingRaw?: string, escapeSequenceUpperCase = true): String {
  let raw = '';
  if (!existingRaw) {
    raw = quoteTomlString(value, escapeSequenceUpperCase);
  } else {
    raw = `"${escapeStringContent(value, existingRaw, 'singleline-basic', escapeSequenceUpperCase)}"`;
  }
   
  return {
    type: NodeType.String,
    loc: { start: zero(), end: { line: 1, column: raw.length } },
    raw,
    value
  };
}

function generateLiteralString(value: string): String {
  const raw = `'${value}'`;

  let endLocation;
  if (raw.includes('\n')) {
    const lines = raw.split(/\r\n|\n/);
    const lastLine = lines[lines.length - 1];
    endLocation = {
      line: lines.length,
      column: lastLine.length
    };
  } else {
    endLocation = { line: 1, column: raw.length };
  }

  return {
    type: NodeType.String,
    loc: { start: zero(), end: endLocation },
    raw,
    value
  };
}

/**
 * Returns the newline to write directly after a multiline delimiter.
 *
 * TOML drops a newline that immediately follows the opening delimiter, so a
 * value that starts with one needs an extra, disposable newline in front of it
 * to survive the round trip.
 */
function multilineLeadingNewLine(existingRaw: string, delimiter: string, content: string): string {
  if (existingRaw.startsWith(delimiter + '\r\n')) return '\r\n';
  if (existingRaw.startsWith(delimiter + '\n')) return '\n';
  if (content.startsWith('\r\n')) return '\r\n';
  return content.startsWith('\n') ? '\n' : '';
}

/** Checks that a raw string is valid and decodes to the expected value. */
function isDecodedAs(raw: string, value: string): boolean {
  try {
    return parseString(raw) === value;
  } catch {
    return false;
  }
}

function generateMultilineBasicString(value: string, existingRaw: string, escapeSequenceUpperCase = true): String {
  const escaped = escapeStringContent(value, existingRaw, 'multiline-basic', escapeSequenceUpperCase);

  const leadingNewLine = multilineLeadingNewLine(existingRaw, '"""', escaped);

  let raw = '"""' + leadingNewLine + escaped + '"""';

  const existingValue = existingRaw.slice(3, -3);
  // Line continuation is indicated by an odd number of backslashes at the end of any line.
  // Match: (start-of-line or a non-backslash), then zero or more escaped-backslash pairs,
  // then a single trailing backslash at end-of-line.
  if (/(^|[^\\])(\\\\)*\\$/m.test(existingValue)) {
    const rebuilt = rebuildLineContinuation(existingRaw, escaped);
    // Keeping the original layout can change the value, since whitespace around a
    // line-ending backslash is not always content. The regular formatting is always exact.
    if (rebuilt !== null && isDecodedAs(rebuilt, value)) {
      raw = rebuilt;
    }
  }

  const endLocation = endlocation(raw);

  return {
    type: NodeType.String,
    loc: { start: zero(), end: endLocation },
    raw,
    value
  };
}

function generateMultilineLiteralString(value: string, existingRaw: string): String {

  const leadingNewLine = multilineLeadingNewLine(existingRaw, "'''", value);

  const raw = "'''" + leadingNewLine + value + "'''";
  const endLocation = endlocation(raw);
  return {
    type: NodeType.String,
    loc: { start: zero(), end: endLocation },
    raw,
    value
  };
}

function endlocation (raw: string): Position {
  if (raw.includes('\n')) {
    const lines = raw.split(/\r\n|\n/);
    const lastLine = lines[lines.length - 1];
    return {
      line: lines.length,
      column: lastLine.length
    };
  } else {
    return { line: 1, column: raw.length };
  }
}


/**
 * Generates a new Integer node.
 *
 * @param value - The integer value.
 * @returns A new Integer node.
 */
export function generateInteger(value: number | bigint): Integer {
  const raw = value.toString();
  return {
    type: NodeType.Integer,
    loc: { start: zero(), end: { line: 1, column: raw.length } },
    raw,
    value
  };
}

export function generateFloat(value: number, minimumDecimals: number = 1): Float {
  let raw: string;
  let nanSign: '+' | '-' | undefined;
  
  if (value === Infinity) {
    raw = 'inf';
  } else if (value === -Infinity) {
    raw = '-inf';
  } else if (Number.isNaN(value)) {
    // Detect a negative NaN through its IEEE 754 sign bit.
    const isNegative = isNegativeNan(value);
    nanSign = isNegative ? '-' : undefined;
    raw = isNegative ? '-nan' : 'nan';
  } else if (Object.is(value, -0)) {
    raw = '-0.' + '0'.repeat(Math.max(minimumDecimals, 1));
  } else {
    raw = value.toString();
    const exponentIndex = raw.search(/[eE]/);

    if (exponentIndex !== -1) {
      const mantissa = raw.slice(0, exponentIndex);
      const exponent = raw.slice(exponentIndex);
      const dotIndex = mantissa.indexOf('.');

      if (dotIndex === -1) {
        raw = `${mantissa}.${'0'.repeat(Math.max(minimumDecimals, 1))}${exponent}`;
      } else {
        const currentDecimals = mantissa.length - dotIndex - 1;
        raw = currentDecimals < minimumDecimals
          ? `${mantissa}${'0'.repeat(minimumDecimals - currentDecimals)}${exponent}`
          : `${mantissa}${exponent}`;
      }
    } else {
      const dotIndex = raw.indexOf('.');
      if (dotIndex === -1) {
        raw += '.' + '0'.repeat(Math.max(minimumDecimals, 1));
      } else {
        const currentDecimals = raw.length - dotIndex - 1;
        if (currentDecimals < minimumDecimals) {
          raw += '0'.repeat(minimumDecimals - currentDecimals);
        }
      }
    }
  }

  return {
    type: NodeType.Float,
    loc: { start: zero(), end: { line: 1, column: raw.length } },
    raw,
    value,
    ...(nanSign !== undefined ? { nanSign } : {})
  };
}

export function generateBoolean(value: boolean): Boolean {
  return {
    type: NodeType.Boolean,
    loc: { start: zero(), end: { line: 1, column: value ? 4 : 5 } },
    value
  };
}

export function generateDateTime(value: Date, truncateZeroTimeInDates: boolean = false, minimumTimeDecimals: number = 0): DateTime {
  
    // Convert Date objects with zero time components to LocalDate
    // so they are serialized as date-only in TOML.
    // LocalTime is time-only (its internal date is a meaningless year-0000
    // base), so it must never be truncated — round-tripping a LocalTime with
    // truncateZeroTimeInDates enabled would otherwise collapse it to a
    // LocalDate("0000-01-01") and emit `0NaN-NaN-NaN` (fuzz seed 299772).
    if (truncateZeroTimeInDates &&
        !(value instanceof LocalTime) &&
        value.getUTCHours() === 0 &&
        value.getUTCMinutes() === 0 &&
        value.getUTCSeconds() === 0 &&
        value.getUTCMilliseconds() === 0) {
      value = new LocalDate(value.toISOString().split('T')[0]);
    }
  
  // Custom date classes have their own toISOString() implementations
  // that return the properly formatted strings for each TOML date/time type
  const raw = padFractionalSeconds(value.toISOString(), minimumTimeDecimals);

  return {
    type: NodeType.DateTime,
    loc: { start: zero(), end: { line: 1, column: raw.length } },
    raw,
    value
  };
}

/**
 * Generates a DateTime CST node from a Temporal API object.
 *
 * Each Temporal type serializes to the corresponding TOML date/time format:
 * - Temporal.PlainDate      → "2024-01-15"
 * - Temporal.PlainTime      → "10:30:00.123"
 * - Temporal.PlainDateTime  → "2024-01-15T10:30:00.123"
 * - Temporal.ZonedDateTime  → "2024-01-15T10:30:00.123+05:30" (no IANA annotation)
 *
 * @param value - A Temporal object (PlainDate, PlainTime, PlainDateTime, or ZonedDateTime).
 * @param truncateZeroTimeInDates - If true, a PlainDateTime with all-zero time is
 *   downgraded to a PlainDate (date-only output). Has no effect on other Temporal types.
 */
export function generateTemporalDateTime(
  value: any,
  truncateZeroTimeInDates: boolean = false,
  minimumTimeDecimals: number = 0
): DateTime {
  const constructorName: string = value.constructor?.name ?? '';

  // Detect the Temporal type from the constructor name.
  // Supports both native ("Temporal.PlainDate") and polyfill ("PlainDate") naming.
  const isPlainDate = constructorName === 'Temporal.PlainDate' || constructorName === 'PlainDate';
  const isPlainTime = constructorName === 'Temporal.PlainTime' || constructorName === 'PlainTime';
  const isPlainDateTime = constructorName === 'Temporal.PlainDateTime' || constructorName === 'PlainDateTime';
  const isZonedDateTime = constructorName === 'Temporal.ZonedDateTime' || constructorName === 'ZonedDateTime';

  let raw: string;

  if (isPlainDate) {
    raw = temporalToTomlString(value);
  } else if (isPlainTime) {
    raw = temporalToTomlString(value);
  } else if (isPlainDateTime) {
    // Optionally truncate zero time components to date-only
    if (truncateZeroTimeInDates) {
      const T = (globalThis as any).Temporal;
      if (!T) {
        throw new Error(
          'Temporal API is not available in this runtime. ' +
          'Set temporal: false or use a runtime with Temporal support.'
        );
      }
      const plainDate = T.PlainDate.from(value.toString().split('T')[0]);
      if (plainDate.toString() + 'T00:00:00' === value.toString().slice(0, 19)) {
        raw = padFractionalSeconds(temporalToTomlString(plainDate), minimumTimeDecimals);
        return {
          type: NodeType.DateTime,
          loc: { start: zero(), end: { line: 1, column: raw.length } },
          raw,
          value: plainDate
        };
      }
    }
    raw = temporalToTomlString(value);
  } else if (isZonedDateTime) {
    // TOML only supports offset, not IANA timezone names.
    raw = temporalToTomlString(value);
  } else {
    // Unknown Temporal type — fall back to temporalToTomlString()
    raw = temporalToTomlString(value);
  }

  // A Temporal value carries its own precision, so this only ever pads.
  raw = padFractionalSeconds(raw, minimumTimeDecimals);

  return {
    type: NodeType.DateTime,
    loc: { start: zero(), end: { line: 1, column: raw.length } },
    raw,
    value
  };
}

export function generateInlineArray(): InlineArray {
  return {
    type: NodeType.InlineArray,
    loc: { start: zero(), end: { line: 1, column: 2 } },
    items: []
  };
}

export function generateInlineItem(item: KeyValue | Value): InlineItem {
  return {
    type: NodeType.InlineItem,
    loc: cloneLocation(item.loc),
    item,
    comma: false
  };
}

export function generateInlineTable(): InlineTable {
  return {
    type: NodeType.InlineTable,
    loc: { start: zero(), end: { line: 1, column: 2 } },
    items: []
  };
}

export function generateComment(comment: string): Comment {
  if (!comment.startsWith('#')) comment = `# ${comment}`;

  return {
    type: NodeType.Comment,
    loc: { start: zero(), end: { line: 1, column: comment.length } },
    raw: comment
  };
}
