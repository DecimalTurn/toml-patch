/**
 * @file Utility functions for the TOML patch library.
 * @module utils
 */

/**
 * General utility functions
 */

export function last<TValue>(values: TValue[]): TValue | undefined {
  return values[values.length - 1];
}

export type BlankObject = { [key: string]: any };

export function blank(): BlankObject {
  return Object.create(null);
}

/**
 * Equality that keeps the sign of zero.
 *
 * `0 === -0` is true, but TOML spells the sign (`0` against `-0.0`), so an edit
 * that only flips the sign would otherwise look like no change at all.
 */
export function sameValue(a: any, b: any): boolean {
  return a === b && (typeof a !== 'number' || Object.is(a, b));
}

// Scratch buffer for reading the sign bit of a number. The value has to be
// written through DataView: `new Float64Array([value])` is not reliable for
// this, because the engine occasionally canonicalises the NaN payload on the
// way in, and a `-nan` then reads as positive (about one call in twenty
// thousand, which is enough to make NaN handling intermittent).
const signScratch = new DataView(new ArrayBuffer(8));

/**
 * Detects a negative NaN through its IEEE 754 sign bit.
 *
 * Arithmetic cannot tell the two apart, but `-nan` is a distinct TOML spelling
 * that round-trips, so the bit pattern is the only way to recognise it.
 */
export function isNegativeNan(value: number): boolean {
  if (!Number.isNaN(value)) return false;
  signScratch.setFloat64(0, value, true);
  return (signScratch.getUint32(4, true) & 0x80000000) !== 0;
}

export function isString(value: any): value is string {
  return typeof value === 'string';
}

export function isInteger(value: any): value is number {
  return typeof value === 'number'
    && value % 1 === 0
    && isFinite(value)
    && !Object.is(value, -0)
    && value >= Number.MIN_SAFE_INTEGER
    && value <= Number.MAX_SAFE_INTEGER;
}

export function isBigInt(value: any): value is bigint {
  return typeof value === 'bigint';
}

export function isFloat(value: any): value is number {
  return typeof value === 'number' && (!isInteger(value) || !isFinite(value) || Object.is(value, -0));
}

export function isBoolean(value: any): value is boolean {
  return typeof value === 'boolean';
}

export function isDate(value: any): value is Date {
  return Object.prototype.toString.call(value) === '[object Date]';
}

/**
 * Duck-type check for Temporal API objects.
 *
 * Works with both the native Temporal (constructor names like
 * "Temporal.PlainDate") and the @js-temporal/polyfill (constructor
 * names like "PlainDate"). Avoids instanceof issues across realms.
 *
 * Only the four TOML-relevant types are checked:
 * PlainDate, PlainTime, PlainDateTime, ZonedDateTime.
 */
const TEMPORAL_TYPE_NAMES = new Set([
  'Temporal.PlainDate', 'Temporal.PlainTime', 'Temporal.PlainDateTime', 'Temporal.ZonedDateTime',
  'PlainDate', 'PlainTime', 'PlainDateTime', 'ZonedDateTime'
]);

export function isTemporal(value: any): boolean {
  return value != null
    && typeof value === 'object'
    && TEMPORAL_TYPE_NAMES.has(value.constructor?.name)
    && typeof (value as any).equals === 'function';
}

/**
 * Converts a Temporal object to its TOML-compatible string representation.
 *
 * For ZonedDateTime, this strips the IANA timezone annotation (e.g. [Asia/Kolkata])
 * and normalizes +00:00 to Z, since TOML only supports offset-based timezones.
 * For other Temporal types, this is equivalent to toString().
 */
export function temporalToTomlString(value: any): string {
  const name: string = value.constructor?.name ?? '';

  if (name === 'Temporal.ZonedDateTime' || name === 'ZonedDateTime') {
    // Reject IANA timezone annotations — TOML only supports offsets.
    const full = value.toString();
    const bracketMatch = full.match(/\[(.+)\]$/);
    if (bracketMatch && !/^[+-]\d{2}:\d{2}$/.test(bracketMatch[1])) {
      throw new Error(
        `ZonedDateTime with IANA timezone "${full}" cannot be represented in TOML. ` +
        'TOML only supports offset-based timezones (+05:30, Z).'
      );
    }
    // Strip bracket annotation, then normalize +00:00 offset suffix to Z
    return full.replace(/\[.*\]$/, '').replace(/(\+00:00)$/, 'Z');
  }

  const raw = value.toString();
  // Reject bracket annotations on non-ZonedDateTime types too
  // (non-ISO calendars like [u-ca=...] are not valid TOML).
  if (/\[.*\]/.test(raw)) {
    throw new Error(
      `Temporal value contains unsupported annotation: "${raw}". ` +
      'TOML only supports ISO 8601 calendar.'
    );
  }
  return raw;
}

/**
 * True when `value`, or anything nested inside it, is a Temporal object.
 *
 * Both `patch()` and `patch-lite()` use this to decide whether to parse the
 * existing document into Temporal objects: when the caller supplies Temporal
 * values, the diff has to compare like with like, or an unchanged value would
 * look like an edit. `seen` guards against circular structures.
 */
export function hasTemporal(value: any, seen: WeakSet<object> = new WeakSet()): boolean {
  if (value == null || typeof value !== 'object') return false;
  if (isTemporal(value)) return true;
  if (seen.has(value)) return false;
  seen.add(value);
  return Object.values(value).some((child) => hasTemporal(child, seen));
}

export function isObject(value: any): boolean {
  return value && typeof value === 'object' && !isDate(value) && !isTemporal(value) && !Array.isArray(value);
}

export function isIterable<T>(value: any): value is Iterable<T> {
  return value != null && typeof value[Symbol.iterator] === 'function';
}

/**
 * String type detection functions
 *
 * These functions identify the type of TOML string representation from the raw string.
 * The library preserves the preference for escape sequences by maintaining the original
 * string type (basic vs literal, single-line vs multiline) when possible during patching.
 */

export function isBasicString(raw: string): boolean {
  return raw.startsWith('"') && !raw.startsWith('"""');
}

export function isMultilineBasicString(raw: string): boolean {
  return raw.startsWith('"""');
}

export function isLiteralString(raw: string): boolean {
  return raw.startsWith("'") && !raw.startsWith("'''");
}

export function isMultilineLiteralString(raw: string): boolean {
  return raw.startsWith("'''");
}

/**
 * Object and array utilities
 */

export function has(object: any, key: string): boolean {
  // All objects come from blank() (Object.create(null)) so there is no
  // prototype chain — `key in object` is safe and avoids the slow
  // Object.prototype.hasOwnProperty.call indirection.
  return key in object;
}

export function arraysEqual<TItem>(a: TItem[], b: TItem[]): boolean {
  if (a.length !== b.length) return false;

  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }

  return true;
}

/**
 * Classifies a rendered date by its TOML shape: date-only, time-only, local
 * datetime or offset datetime. Derived from the rendered text so it works for
 * toml-patch's own classes and duck-typed smol-toml `TomlDate` values alike,
 * without importing the date module here.
 */
function dateKind(iso: string): 'date' | 'time' | 'datetime' | 'offset' {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'date';
  if (/^\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(iso)) return 'time';
  if (/(?:[Zz]|[+-]\d{2}:\d{2})$/.test(iso)) return 'offset';
  return 'datetime';
}

/**
 * Fractional-second digits of a rendered date/time with trailing zeros
 * removed, so the same instant spelled `.5` and `.500` agrees.
 */
function fractionDigits(iso: string): string {
  const match = iso.match(/\.(\d+)/);
  return match ? match[1].replace(/0+$/, '') : '';
}

/** Fractional digits a millisecond count needs, without trailing zeros. */
function exactMillisecondDigits(ms: number): number {
  if (ms === 0) return 0;
  return String(ms).padStart(3, '0').replace(/0+$/, '').length;
}

/**
 * The digits a rendered date/time spells out beyond its millisecond part, or
 * `undefined` when it only carries the three digits a `Date` holds. Only the
 * former asserts a sub-millisecond instant; a millisecond-precision value is
 * compatible with whatever fraction the document spelled.
 */
function subMillisecondDigits(value: Date, iso: string): string | undefined {
  const digits = fractionDigits(iso);
  return digits.length > exactMillisecondDigits(value.getUTCMilliseconds()) ? digits : undefined;
}

export function datesEqual(a: any, b: any): boolean {
  // Temporal objects: compare via toString(). Two ZonedDateTime values
  // with different IANA zones are NOT the same even if their offsets match.
  if (isTemporal(a) && isTemporal(b)) {
    return a.toString() === b.toString();
  }
  // Custom Date subclasses: compare by instant, kind and sub-millisecond
  // digits, never by rendered text as a whole. Trailing zeros are spelling
  // only, so `.5` equals `.500`, and a millisecond-precision value matches any
  // spelling of its instant. Two values that each spell out digits past the
  // millisecond are different instants and must produce an edit.
  if (isDate(a) && isDate(b)) {
    if (a.getTime() !== b.getTime()) return false;
    const isoA = a.toISOString();
    const isoB = b.toISOString();
    if (dateKind(isoA) !== dateKind(isoB)) return false;

    const digitsA = subMillisecondDigits(a, isoA);
    const digitsB = subMillisecondDigits(b, isoB);
    return digitsA === undefined || digitsB === undefined || digitsA === digitsB;
  }
  return false;
}

export function stableStringify(object: any): string {
  const output: string[] = [];
  const active = new WeakSet<object>();
  const pending: Array<{ value: any } | { text: string } | { leave: object; text: string }> = [{ value: object }];

  while (pending.length > 0) {
    const token = pending.pop()!;
    if ('text' in token) {
      output.push(token.text);
      if ('leave' in token) active.delete(token.leave);
      continue;
    }

    const value = token.value;
    if (isObject(value)) {
      if (active.has(value)) {
        throw new TypeError('Cannot stableStringify a circular structure');
      }
      active.add(value);
      const keys = Object.keys(value).sort();
      output.push('{');
      pending.push({ leave: value, text: '}' });
      for (let index = keys.length - 1; index >= 0; index--) {
        const key = keys[index];
        if (index < keys.length - 1) pending.push({ text: ',' });
        pending.push({ value: value[key] });
        pending.push({ text: ':' });
        pending.push({ text: JSON.stringify(key) });
      }
    } else if (Array.isArray(value)) {
      if (active.has(value)) {
        throw new TypeError('Cannot stableStringify a circular structure');
      }
      active.add(value);
      output.push('[');
      pending.push({ leave: value, text: ']' });
      for (let index = value.length - 1; index >= 0; index--) {
        if (index < value.length - 1) pending.push({ text: ',' });
        pending.push({ value: value[index] });
      }
    } else if (isTemporal(value)) {
      // Temporal and Date values share a tag so that the same date matches in either
      // form, while the tag keeps both distinct from a string with the same text.
      output.push(`d${JSON.stringify(value.toString())}`);
    } else if (isDate(value)) {
      output.push(`d${JSON.stringify(value.toISOString())}`);
    } else if (typeof value === 'bigint') {
      output.push(value.toString() + 'n');
    } else if (typeof value === 'number' && !Number.isFinite(value)) {
    // NaN, Infinity and -Infinity all round-trip through JSON.stringify as
    // "null", so they collapse into one another (and into a literal `null`
    // value) in the diff's stable form — an array like `[1, inf, 2, nan]`
    // then diffs `inf` and `nan` as the same element and removes the wrong
    // one (fuzz seed 22629).  Tag them by their IEEE 754 sign bit so every
    // distinct non-finite number (including -NaN vs +NaN) stays unique.
      const sign = Number.isNaN(value)
        ? (isNegativeNan(value) ? '-' : '+')
        : (value < 0 ? '-' : '+');
      output.push(`${sign}${String(value)}`);
    } else if (typeof value === 'number' && Object.is(value, -0)) {
      // JSON.stringify(-0) is "0", so negative zero would compare equal to a
      // plain zero and an edit that only flips the sign would be skipped.
      // TOML spells the sign (`0` against `-0.0`), so keep them apart here too.
      output.push('-0');
    } else {
      output.push(JSON.stringify(value));
    }
  }

  return output.join('');
}

export function merge<TValue>(target: TValue[], values: TValue[]) {
  // __mutating__: merge values into target
  // Reference: https://dev.to/uilicious/javascript-array-push-is-945x-faster-than-array-concat-1oki
  const original_length = target.length;
  const added_length = values.length;
  target.length = original_length + added_length;

  for (let i = 0; i < added_length; i++) {
    target[original_length + i] = values[i];
  }
}

/**
 * `String.prototype.isWellFormed`, when the runtime has it (Node 20+; this package supports
 * Node 16, so it has to be optional). Returns false exactly when a string contains an unpaired
 * surrogate — the same predicate as `findLoneSurrogate`, but far cheaper.
 * 
 * It only yields a boolean, so locating the offending unit for the error message still needs
 * `findLoneSurrogate` — but that only runs on the failing path.
 */
const nativeIsWellFormed: ((this: string) => boolean) | undefined =
  typeof String.prototype.isWellFormed === 'function' ? String.prototype.isWellFormed : undefined;

/**
 * Finds the first unpaired surrogate code unit in `value`, if any.
 *
 * JS strings are UTF-16, so an astral character is legitimately stored as a high/low surrogate
 * *pair* — those are fine. An unpaired one is not a Unicode scalar value, so it has no valid
 * UTF-8 encoding and cannot be represented in TOML.
 */
function findLoneSurrogate(value: string): { index: number; code: number } | undefined {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0xd800 || code > 0xdfff) continue;

    // A high surrogate is valid only when immediately followed by a low one.
    if (code <= 0xdbff) {
      const next = value.charCodeAt(i + 1); // NaN past the end — fails the range test below
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++; // consume the pair
        continue;
      }
    }

    // Either an unpaired high surrogate, or a low surrogate with no high before it (a paired
    // low is always consumed by the branch above).
    return { index: i, code };
  }

  return undefined;
}

/**
 * Throws if `value` contains an unpaired surrogate. `describe` names what is being encoded
 * (e.g. `'String value'`, `'Key "a"'`) so the message points at the offending input.
 */
export function assertNoLoneSurrogate(value: string, describe: string): void {
  // Fast path for the overwhelmingly common case of a clean string. When the native check is
  // missing we fall through and scan, which is the same work as before.
  if (nativeIsWellFormed !== undefined && nativeIsWellFormed.call(value)) return;

  const found = findLoneSurrogate(value);
  if (!found) return;

  const hex = found.code.toString(16).toUpperCase().padStart(4, '0');
  throw new Error(
    `${describe} contains a lone surrogate (U+${hex}) at index ${found.index}. ` +
    `Unpaired surrogates are not Unicode scalar values and cannot be encoded as TOML.`
  );
}



/**
 * Pads a decimal literal (no exponent) with zeros up to `minimumDecimals` decimals.
 * Works on the text because `toFixed()` can change the last significant digit
 * and rejects more than 100 decimals.
 */
export function padDecimals(raw: string, minimumDecimals: number): string {
  const [whole, fraction = ''] = raw.split('.');
  const padded = fraction.padEnd(minimumDecimals, '0');
  return padded ? `${whole}.${padded}` : whole;
}
