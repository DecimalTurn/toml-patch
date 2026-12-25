import { hasLeadingBom, stripLeadingBom } from './decode-utf8';
import type { IntegerGrouping } from './digit-grouping';
import parseTOML from './parse-toml';

// Default formatting values
export const DEFAULT_NEWLINE = '\n';
export const DEFAULT_TRAILING_NEWLINE = 1;
export const DEFAULT_TRAILING_COMMA = false;
export const DEFAULT_BRACKET_SPACING = true;
export const DEFAULT_INLINE_TABLE_START = 1;
export const DEFAULT_TRUNCATE_ZERO_TIME_IN_DATES = false;
export const DEFAULT_USE_TABS_FOR_INDENTATION = false;
export const DEFAULT_INDENT_WIDTH = 2;
export const DEFAULT_MINIMUM_DECIMALS = 0;
export const DEFAULT_MINIMUM_TIME_DECIMALS = 0;
export const DEFAULT_LEADING_BOM = false;
export const DEFAULT_UPDATE_ORDER = false;
export const DEFAULT_MULTILINE_TABLE = 'auto';
export const DEFAULT_MULTILINE_ARRAY = 'auto';
export const DEFAULT_ESCAPE_SEQUENCE_UPPER_CASE = true;
export const DEFAULT_INTEGER_GROUPING = 'auto';

export type MultilineContainerMode = boolean | number | 'auto' | 'parent';

// Detects if trailing commas are used in the existing TOML by examining the CST
// Returns true if trailing commas are used, false if not or comma-separated structures found (ie. default to false)
export function detectTrailingComma(cst: Iterable<any>): boolean {
  // Look for the first inline array or inline table to determine trailing comma preference
  for (const item of cst) {
    const result = findTrailingCommaInNode(item);
    if (result !== null) {
      return result;
    }
  }
  // Return default if no comma-separated structures are found
  return DEFAULT_TRAILING_COMMA;
}

// Detects if bracket spacing is used in inline arrays and tables by examining the raw string
// Returns true if bracket spacing is found, false if not or no bracket structures found (default to true)
export function detectBracketSpacing(tomlString: string, cst: Iterable<any>): boolean {
  // Look for inline arrays and tables
  for (const item of cst) {
    const result = findBracketSpacingInNode(item, tomlString);
    if (result !== null) {
      return result;
    }
  }
  // Return default if no bracket structures are found
  return DEFAULT_BRACKET_SPACING;
}

// Helper function to recursively search for bracket spacing in a node
function findBracketSpacingInNode(node: any, tomlString: string): boolean | null {
  if (!node || typeof node !== 'object') {
    return null;
  }

  // Check if this is an InlineArray or InlineTable
  if ((node.type === 'InlineArray' || node.type === 'InlineTable') && node.loc) {
    const bracketSpacing = checkBracketSpacingInLocation(node.loc, tomlString);
    if (bracketSpacing !== null) {
      return bracketSpacing;
    }
  }

  // Recursively check nested structures
  if (node.items && Array.isArray(node.items)) {
    for (const child of node.items) {
      const result = findBracketSpacingInNode(child, tomlString);
      if (result !== null) {
        return result;
      }
      // Also check nested item if it exists
      if (child.item) {
        const nestedResult = findBracketSpacingInNode(child.item, tomlString);
        if (nestedResult !== null) {
          return nestedResult;
        }
      }
    }
  }

  // Check other properties that might contain nodes
  for (const prop of ['value', 'key', 'item']) {
    if (node[prop]) {
      const result = findBracketSpacingInNode(node[prop], tomlString);
      if (result !== null) {
        return result;
      }
    }
  }

  return null;
}

// Helper function to check bracket spacing in a specific location
function checkBracketSpacingInLocation(loc: any, tomlString: string): boolean | null {
  if (!loc || !loc.start || !loc.end) {
    return null;
  }

  // Extract the raw text for this location
  const lines = tomlString.split(/\r?\n/);
  const startLine = loc.start.line - 1; // Convert to 0-based
  const endLine = loc.end.line - 1;
  const startCol = loc.start.column;
  const endCol = loc.end.column;

  let rawText = '';
  if (startLine === endLine) {
    rawText = lines[startLine]?.substring(startCol, endCol + 1) || '';
  } else {
    // Multi-line case
    if (lines[startLine]) {
      rawText += lines[startLine].substring(startCol);
    }
    for (let i = startLine + 1; i < endLine; i++) {
      rawText += '\n' + (lines[i] || '');
    }
    if (lines[endLine]) {
      rawText += '\n' + lines[endLine].substring(0, endCol + 1);
    }
  }

  // Check for bracket spacing patterns
  // For arrays: [ elements ] vs [elements]
  // For tables: { elements } vs {elements}
  const arrayMatch = rawText.match(/^\[(\s*)/);
  const tableMatch = rawText.match(/^\{(\s*)/);
  
  if (arrayMatch) {
    // Check if there's a space after the opening bracket
    return arrayMatch[1].length > 0;
  }
  
  if (tableMatch) {
    // Check if there's a space after the opening brace
    return tableMatch[1].length > 0;
  }

  return null;
}

// Helper function to recursively search for comma usage in a node
function findTrailingCommaInNode(node: any): boolean | null {
  if (!node || typeof node !== 'object') {
    return null;
  }

  // Check if this is an InlineArray
  if (node.type === 'InlineArray' && node.items && Array.isArray(node.items)) {
    return checkTrailingCommaInItems(node.items);
  }

  // Check if this is an InlineTable
  if (node.type === 'InlineTable' && node.items && Array.isArray(node.items)) {
    return checkTrailingCommaInItems(node.items);
  }

  // Check if this is a KeyValue with a value that might contain arrays/tables
  if (node.type === 'KeyValue' && node.value) {
    return findTrailingCommaInNode(node.value);
  }

  // For other node types, recursively check any items array
  if (node.items && Array.isArray(node.items)) {
    for (const item of node.items) {
      const result = findTrailingCommaInNode(item);
      if (result !== null) {
        return result;
      }
    }
  }

  return null;
}

// Check trailing comma usage in an array of inline items
function checkTrailingCommaInItems(items: any[]): boolean | null {
  if (items.length === 0) {
    return null;
  }

  // Check the last item to see if it has a trailing comma
  const lastItem = items[items.length - 1];
  if (lastItem && typeof lastItem === 'object' && 'comma' in lastItem) {
    return lastItem.comma === true;
  }

  return false;
}

// Returns the detected newline (\n or \r\n) from a string, defaulting to \n.
// First occurrence wins: if \r\n appears anywhere before a bare \n, the document
// is considered CRLF even if later lines (or string values) use bare LF.
export function detectNewline(str: string): string {
  const lfIndex = str.indexOf('\n');
  if (lfIndex > 0 && str[lfIndex - 1] === '\r') {
    return '\r\n';
  }
  return '\n';
}

// Counts consecutive trailing newlines at the end of a string.
// Counts each \n (whether bare or as part of \r\n) as one newline unit,
// so mixed trailing line endings (e.g. a CRLF document with a bare \n at EOF)
// are still counted correctly.
export function countTrailingNewlines(str: string): number {
  let count = 0;
  let pos = str.length;
  while (pos > 0 && str[pos - 1] === '\n') {
    count++;
    pos--;
    if (pos > 0 && str[pos - 1] === '\r') {
      pos--; // consume the \r as part of CRLF
    }
  }
  return count;
}

// Returns the case (uppercase vs lowercase) of the first hex escape sequence found in a
// string's raw text, or null when the string contains no hex escape sequences.
function escapeCaseOfRaw(raw: string): boolean | null {
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '\\') continue;
    const n1 = raw[i + 1];
    if (!n1) return null;

    if (n1 === '\\') {
      // An escaped backslash: the character after it is content, so the second
      // backslash does not start a hex escape. `\\uabcd` is the text `\uabcd`
      // and must not decide the case of the escapes the library generates.
      i++;
      continue;
    }

    if (n1 === 'x' && /^[0-9A-Fa-f]{2}$/.test(raw.slice(i + 2, i + 4))) {
      return /[A-F]/.test(raw.slice(i + 2, i + 4));
    }
    if (n1 === 'u' && /^[0-9A-Fa-f]{4}$/.test(raw.slice(i + 2, i + 6))) {
      return /[A-F]/.test(raw.slice(i + 2, i + 6));
    }
    if (n1 === 'U' && /^[0-9A-Fa-f]{8}$/.test(raw.slice(i + 2, i + 10))) {
      return /[A-F]/.test(raw.slice(i + 2, i + 10));
    }
    // Simple escapes (\b, \t, \n, \f, \r, \", \\) carry no hex digits, so they
    // cannot inform the case preference and are skipped.
  }
  return null;
}

function findEscapeCaseInNode(node: any): boolean | null {
  if (!node || typeof node !== 'object') return null;

  if (node.type === 'String' && typeof node.raw === 'string') {
    const result = escapeCaseOfRaw(node.raw);
    if (result !== null) return result;
  }

  for (const prop of ['key', 'item', 'value']) {
    if (node[prop] && typeof node[prop] === 'object') {
      const result = findEscapeCaseInNode(node[prop]);
      if (result !== null) return result;
    }
  }
  if (Array.isArray(node.items)) {
    for (const child of node.items) {
      const result = findEscapeCaseInNode(child);
      if (result !== null) return result;
    }
  }

  return null;
}

// Detects whether escape sequences in existing string values use uppercase hex digits.
// The first hex escape sequence encountered in document order wins: uppercase hex (A-F)
// selects uppercase output, lowercase selects lowercase output.
export function detectEscapeSequenceUpperCase(cstNodes: Iterable<any>): boolean {
  for (const node of cstNodes) {
    const result = findEscapeCaseInNode(node);
    if (result !== null) return result;
  }
  return DEFAULT_ESCAPE_SEQUENCE_UPPER_CASE;
}

// Detects if tabs are used for indentation by checking the first few indented lines
export function detectTabsForIndentation(str: string): boolean {
  const lines = str.split(/\r?\n/);
  let tabCount = 0;
  let spaceCount = 0;
  
  for (const line of lines) {
    // Skip empty lines
    if (line.length === 0) continue;
    
    // Check the first character of non-empty lines
    if (line[0] === '\t') {
      tabCount++;
    } else if (line[0] === ' ') {
      spaceCount++;
    }
    
    // If we've seen enough evidence, make a decision
    if (tabCount + spaceCount >= 5) {
      break;
    }
  }
  
  // Prefer tabs when they are at least as common as spaces, provided there is tab evidence.
  if (tabCount > 0) {
    return tabCount >= spaceCount;
  }
  return false; // default to spaces if no evidence
}
/*
  Detect the indentation width (number of spaces) used in the existing TOML by examining the CST.

  This function already assumes that the TOML document does not use tabs for indentation. 
  Do not use this function if tabs are used for indentation!

  It looks for the first indented line in the CST that is part of a nested 
  structure (like a table or array) and measures the number of leading spaces 
  to determine the indentation width.
*/
function countLeadingSpaces(line: string): number {
  let count = 0;
  while (count < line.length && line[count] === ' ') count++;
  return count;
}

export function detectIndentWidth(tomlString: string, syntaxTree?: Iterable<any>): number {
  const lines = tomlString.split(/\r?\n/);
  const widths: number[] = [];
  const containers = new Set(['Table', 'TableArray', 'InlineTable', 'InlineArray']);
  const rowNodes = new Set(['Table', 'TableArray', 'InlineTable', 'InlineArray', 'KeyValue', 'InlineItem', 'Comment']);

  const visit = (node: any, containerStartLine?: number): void => {
    if (!node || typeof node !== 'object') return;

    if (
      containerStartLine !== undefined &&
      rowNodes.has(node.type) &&
      node.loc?.start?.line > containerStartLine
    ) {
      const line = lines[node.loc.start.line - 1] ?? '';
      const leadingSpaces = countLeadingSpaces(line);
      if (leadingSpaces > 0) widths.push(leadingSpaces);
    }

    const nextContainerStartLine = containers.has(node.type) && node.loc?.end?.line > node.loc?.start?.line
      ? node.loc.start.line
      : containerStartLine;

    if (Array.isArray(node.items)) {
      for (const item of node.items) visit(item, nextContainerStartLine);
    }
    if (node.item) visit(node.item, nextContainerStartLine);
    if (node.value) visit(node.value, nextContainerStartLine);
  };

  const nodes = Array.isArray(syntaxTree)
    ? syntaxTree
    : Array.from(syntaxTree ?? []);
  for (const node of nodes) visit(node);

  if (widths.length > 0) return Math.min(...widths);

  // A document with only an indented root key has no nested CST row from which to
  // infer the width. Use its content indentation as a fallback, ignoring blank lines
  // and comments so a banner cannot become the detected indent.
  const rootIndentWidths = lines
    .filter(line => line.trim().length > 0 && !line.trimStart().startsWith('#'))
    .map(countLeadingSpaces)
    .filter(width => width > 0);
  return rootIndentWidths.length > 0 ? Math.min(...rootIndentWidths) : DEFAULT_INDENT_WIDTH;
}

/**
 * Validates a format object and warns about unsupported properties.
 * Throws errors for supported properties with invalid types.
 * @param format - The format object to validate
 * @returns The validated format object with only supported properties and correct types
 */
/**
 * Spellings accepted for `newLine`, mapped to the line ending they denote.
 * A Map rather than an object literal so that a key like `constructor` cannot
 * resolve through Object.prototype.
 */
const NEW_LINE_ALIASES = new Map<string, string>([
  ['\n', '\n'],
  ['\r\n', '\r\n'],
  ['\\n', '\n'],
  ['\\r\\n', '\r\n'],
  ['LF', '\n'],
  ['CRLF', '\r\n'],
  ['UNIX', '\n'],
  ['DOS', '\r\n']
]);

/**
 * Resolves an accepted `newLine` spelling to the literal it denotes.
 *
 * TOML permits only LF and CRLF, so anything else would silently produce a
 * document that does not parse (a bare '\\r', or the literal text 'LF' written
 * between every pair of lines). Rejecting it here means every entry point that
 * resolves a format gets the check, rather than just `patch()`.
 *
 * @throws TypeError when the value denotes neither LF nor CRLF
 */
export function normalizeNewLine(value: string): string {
  const resolved = NEW_LINE_ALIASES.get(value) ?? NEW_LINE_ALIASES.get(value.toUpperCase());
  if (resolved === undefined) {
    throw new TypeError('Invalid newLine value: expected LF or CRLF');
  }
  return resolved;
}

export function validateFormatObject(format: any): any {
  if (!format || typeof format !== 'object') {
    return {};
  }

  // Schema-driven validation: each key maps to a validator returning an error string or null
  const isBool = (v: any): string | null =>
    typeof v === 'boolean' ? null : `expected boolean, got ${typeof v}`;
  const isMultilineContainerMode = (v: any): string | null =>
    v == null ||
    typeof v === 'boolean' ||
    v === 'auto' ||
    v === 'parent' ||
    (typeof v === 'number' && Number.isInteger(v) && v >= 0)
      ? null
      : `expected boolean, non-negative integer, "auto" or "parent", got ${typeof v}`;
  const schema: Record<string, (v: any) => string | null> = {
    newLine: v => typeof v === 'string' ? null : `expected string, got ${typeof v}`,
    trailingNewline: v => typeof v === 'boolean' || typeof v === 'number' ? null : `expected boolean or number, got ${typeof v}`,
    trailingComma: isBool,
    bracketSpacing: isBool,
    leadingBom: isBool,
    inlineTableStart: v => v == null || (typeof v === 'number' && Number.isInteger(v) && v >= 0)
      ? null : `expected non-negative integer or undefined, got ${typeof v}`,
    truncateZeroTimeInDates: isBool,
    useTabsForIndentation: isBool,
    indentWidth: v => v == null || (typeof v === 'number' && Number.isInteger(v) && v > 0)
      ? null : `expected positive integer or undefined, got ${typeof v}`,
    minimumDecimals: v => v == null || (typeof v === 'number' && Number.isInteger(v) && v >= 0)
      ? null : `expected non-negative integer or undefined, got ${typeof v}`,
    minimumTimeDecimals: v => v == null || (typeof v === 'number' && Number.isInteger(v) && v >= 0)
      ? null : `expected non-negative integer or undefined, got ${typeof v}`,
    updateOrder: isBool,
    multilineTable: isMultilineContainerMode,
    multilineArray: isMultilineContainerMode,
    escapeSequenceUpperCase: isBool,
    integerGrouping: v => v == null || v === 'auto' ||
      (Array.isArray(v) && v.length > 0 && v.every(size => Number.isInteger(size) && size > 0))
      ? null : 'expected "auto" or a non-empty array of positive integers',
  };

  const validatedFormat: any = {};
  const unsupported: string[] = [];
  const invalid: string[] = [];

  for (const key in format) {
    const validator = Object.prototype.hasOwnProperty.call(schema, key) ? schema[key] : undefined;
    if (validator) {
      const value = format[key];
      const error = validator(value);
      if (error) {
        invalid.push(`${key} (${error})`);
      } else {
        validatedFormat[key] = value;
      }
    } else if (Object.prototype.hasOwnProperty.call(format, key)) {
      unsupported.push(key);
    }
  }

  if (unsupported.length > 0) {
    console.warn(`toml-patch: Ignoring unsupported format properties: ${unsupported.join(', ')}. Supported properties are: ${Object.keys(schema).join(', ')}`);
  }
  if (invalid.length > 0) {
    throw new TypeError(`Invalid types for format properties: ${invalid.join(', ')}`);
  }

  // Runs after the type checks so a non-string newLine is still reported as a
  // type error rather than an unsupported value.
  if ('newLine' in validatedFormat) {
    validatedFormat.newLine = normalizeNewLine(validatedFormat.newLine);
  }

  return validatedFormat;
}

/**
 * Resolves a format parameter to a TomlFormat instance.
 * Handles TomlFormat instances and partial TomlFormat objects as well as undefined.
 * 
 * @param format - The format parameter to resolve (TomlFormat instance, partial format object, or undefined)
 * @param fallbackFormat - The fallback TomlFormat to use when no format is provided
 * @returns A resolved TomlFormat instance
 */
export function resolveTomlFormat(format: Partial<TomlFormat> | TomlFormat | undefined, fallbackFormat: TomlFormat): TomlFormat {
  if (format) {
    // If format is provided, validate and merge it with fallback
    if (format instanceof TomlFormat) {
      return format;
    } else {
      // Validate the format object and warn about unsupported properties
      const validatedFormat = validateFormatObject(format);
      
      // Create a new TomlFormat instance with validated properties
      return new TomlFormat(
        validatedFormat.newLine ?? fallbackFormat.newLine,
        validatedFormat.trailingNewline ?? fallbackFormat.trailingNewline,
        validatedFormat.trailingComma ?? fallbackFormat.trailingComma,
        validatedFormat.bracketSpacing ?? fallbackFormat.bracketSpacing,
        'inlineTableStart' in validatedFormat ? validatedFormat.inlineTableStart : fallbackFormat.inlineTableStart,
        validatedFormat.truncateZeroTimeInDates ?? fallbackFormat.truncateZeroTimeInDates,
        validatedFormat.useTabsForIndentation ?? fallbackFormat.useTabsForIndentation,
        validatedFormat.minimumDecimals ?? fallbackFormat.minimumDecimals,
        validatedFormat.leadingBom ?? fallbackFormat.leadingBom,
        validatedFormat.updateOrder ?? fallbackFormat.updateOrder,
        validatedFormat.indentWidth ?? fallbackFormat.indentWidth,
        validatedFormat.multilineTable ?? fallbackFormat.multilineTable,
        validatedFormat.multilineArray ?? fallbackFormat.multilineArray,
        validatedFormat.escapeSequenceUpperCase ?? fallbackFormat.escapeSequenceUpperCase,
        validatedFormat.minimumTimeDecimals ?? fallbackFormat.minimumTimeDecimals,
        validatedFormat.integerGrouping ?? fallbackFormat.integerGrouping,
      );
    }
  } else {
    // Use fallback format when no format is provided
    return fallbackFormat;
  }
}

export class TomlFormat {
  
  /**
   * The line ending character(s) to use in the output TOML.
   * This option affects only the stringification process, not the internal representation (CST).
   * 
   * @example
   * - '\n' for Unix/Linux line endings
   * - '\r\n' for Windows line endings
   */
  newLine: string;
  
  /**
   * The number of trailing newlines to add at the end of the TOML document.
   * This option affects only the stringification process, not the internal representation (CST).
   * 
   * @example
   * - 0: No trailing newline
   * - 1: One trailing newline (standard)
   * - 2: Two trailing newlines (adds extra spacing)
   */
  trailingNewline: number;
  
  /**
   * Whether to add trailing commas after the last element in arrays and inline tables.
   * 
   * @example
   * - true:  [1, 2, 3,] and { x = 1, y = 2, }
   * - false: [1, 2, 3] and { x = 1, y = 2 }
   */
  trailingComma: boolean;
  
  /**
   * Whether to add spaces after opening brackets/braces and before closing brackets/braces
   * in arrays and inline tables.
   * 
   * @example
   * - true:  [ 1, 2, 3 ] and { x = 1, y = 2 }
   * - false: [1, 2, 3] and {x = 1, y = 2}
   */
  bracketSpacing: boolean;

  /**
   * Whether the output should include a leading UTF-8 BOM marker (U+FEFF).
   *
   * This is auto-detected from the source TOML and preserved during patching.
   */
  leadingBom: boolean;

  /**
   * The nesting depth at which new tables should start being formatted as inline tables.
   * When adding new tables during patching or stringifying objects:
   * - Tables at depth >= inlineTableStart will be formatted as inline tables
   * - Tables at depth < inlineTableStart will be formatted as separate table sections
   * 
   * @example
   * - 0: All tables are inline tables including top-level tables (root level)
   * - 1: Top-level tables as sections, nested tables as inline (default)
   * - 2: Two levels as sections, deeper nesting as inline
   */
  inlineTableStart?: number;

  /**
   * Whether to truncate time components in UTC date fields when they are zero.
   * This setting affects only the stringification process.
   * 
   * @example  
   * - true:  Date('2024-01-15T00:00:00.000Z') serializes as 2024-01-15
   * - false: Date('2024-01-15T00:00:00.000Z') serializes as 2024-01-15T00:00:00.000Z
   * 
   */
  truncateZeroTimeInDates?: boolean;

  /**
   * Whether to use tabs instead of spaces for indentation/padding.
   * When enabled, lines that need to be indented will use tabs.
   * 
   * @example  
   * - true:  Uses tabs for indentation
   * - false: Uses spaces for indentation (default)
   * 
   */
  useTabsForIndentation?: boolean;

  /**
   * The number of columns used for one indentation level in generated multiline values.
   * This is auto-detected when patching and defaults to two columns.
   */
  indentWidth: number;

  /**
   * The minimum number of decimal places to use when serializing JS numbers as TOML floats.
   * When greater than 0, plain JS integer values are serialized as TOML floats padded with
   * zeros to reach the specified decimal count. BigInt values are always serialized as integers
   * regardless of this setting.
   *
   * @example
   * - 0: stringify({ x: 1, y: 1.5 })  →  x = 1 / y = 1.5   (default)
   * - 1: stringify({ x: 1, y: 1.5 })  →  x = 1.0 / y = 1.5
   * - 2: stringify({ x: 1, y: 1.5 })  →  x = 1.00 / y = 1.50
   */
  minimumDecimals?: number;

  /**
   * The minimum number of fractional-second digits to write for date/time values.
   *
   * When greater than 0, a time or datetime is padded with zeros to reach the specified digit
   * count, and a time written as `HH:MM` gains `:00` before its fraction. Digits already written
   * are never removed, so a value with more digits keeps them, and a date-only value is
   * unaffected because it carries no time. This is separate from `minimumDecimals`, which
   * applies to numbers, so the two can be set independently.
   *
   * Not auto-detectable — caller must set explicitly.
   *
   * @example
   * - 0: t = 07:32:00  (default)
   * - 3: t = 07:32:00.000
   */
  minimumTimeDecimals?: number;

  /**
   * Whether `patch()` should reorder root key-values, `[table]`/`[[array]]` section blocks,
   * and rows inside table bodies to match the key order of the JS object passed to `patch()`,
   * carrying each entry's owned comments along with it (see docs/CommentOwnership.md).
   *
   * Off by default: with the option unset or `false`, `patch()` only ever changes values that
   * actually differ between the existing document and the updated object, preserving the
   * existing document's order even when the JS object's key order differs.
   *
   * Not auto-detectable — the existing document's order says nothing about the caller's
   * intent, so `autoDetectFormatWithCst` always resolves this to `false`.
   *
   * See docs/PLAN-Update-Order.md for the full behavior and current scope limitations.
   */
  updateOrder?: boolean;

  /**
   * Whether newly generated inline tables should use multiline layout.
   *
   * `true` and `false` select a layout directly. A non-negative integer selects
   * multiline layout at that structural container depth or deeper. `'auto'`
   * keeps new containers compact and `'parent'` follows the immediate parent.
   */
  multilineTable: MultilineContainerMode;

  /**
   * Whether newly generated inline arrays should use multiline layout.
   *
   * `true` and `false` select a layout directly. A non-negative integer selects
   * multiline layout at that structural container depth or deeper. `'auto'`
   * keeps new containers compact and `'parent'` follows the immediate parent.
   */
  multilineArray: MultilineContainerMode;

  /**
   * Whether to write `\uXXXX` / `\UXXXXXXXX` / `\xHH` escape sequences with
   * uppercase hex digits. Auto-detected from the first hex escape sequence in
   * the document during patching; defaults to `true` (uppercase hex).
   */
  escapeSequenceUpperCase: boolean;

  /**
   * How `patch()` groups the digits of an edited decimal integer that already uses underscores.
   *
   * `'auto'` infers the grouping from the integer being replaced. An array lists the group sizes
   * from the right and repeats the last one, which settles the cases a short integer leaves
   * ambiguous. Integers added to an array are grouped when the other ones there all are. Any
   * other integer written without underscores stays that way, and prefixed integers
   * (`0x`, `0o`, `0b`) always use `'auto'`. The option also covers the integer part of floats. `stringify()` does not use this option.
   *
   * Not auto-detectable from the whole document. The caller must set it explicitly.
   *
   * @example
   * - 'auto': 1_00_000 -> 2_00_000 (default)
   * - [3]: 1_000_000
   * - [3, 2]: 10_00_000
   */
  integerGrouping: IntegerGrouping;

  // These options were part of the original TimHall's version and are not yet implemented
  //printWidth?: number;
  //tabWidth?: number;

  constructor(
    newLine?: string,
    trailingNewline?: number,
    trailingComma?: boolean,
    bracketSpacing?: boolean,
    inlineTableStart?: number,
    truncateZeroTimeInDates?: boolean,
    useTabsForIndentation?: boolean,
    minimumDecimals?: number,
    leadingBom?: boolean,
      updateOrder?: boolean,
    indentWidth?: number,
    multilineTable?: MultilineContainerMode | null,
    multilineArray?: MultilineContainerMode | null,
    escapeSequenceUpperCase?: boolean,
    minimumTimeDecimals?: number,
    integerGrouping?: IntegerGrouping
  ) {
    // Use provided values or fall back to defaults
    this.newLine = newLine == null ? DEFAULT_NEWLINE : normalizeNewLine(newLine);
    this.trailingNewline = trailingNewline ?? DEFAULT_TRAILING_NEWLINE;
    this.trailingComma = trailingComma ?? DEFAULT_TRAILING_COMMA;
    this.bracketSpacing = bracketSpacing ?? DEFAULT_BRACKET_SPACING;
    this.inlineTableStart = inlineTableStart ?? DEFAULT_INLINE_TABLE_START;
    this.truncateZeroTimeInDates = truncateZeroTimeInDates ?? DEFAULT_TRUNCATE_ZERO_TIME_IN_DATES;
    this.useTabsForIndentation = useTabsForIndentation ?? DEFAULT_USE_TABS_FOR_INDENTATION;
    this.indentWidth = this.useTabsForIndentation ? 1 : indentWidth ?? DEFAULT_INDENT_WIDTH;
    this.minimumDecimals = minimumDecimals ?? DEFAULT_MINIMUM_DECIMALS;
    this.minimumTimeDecimals = minimumTimeDecimals ?? DEFAULT_MINIMUM_TIME_DECIMALS;
    this.leadingBom = leadingBom ?? DEFAULT_LEADING_BOM;
    this.updateOrder = updateOrder ?? DEFAULT_UPDATE_ORDER;
    this.multilineTable = multilineTable ?? DEFAULT_MULTILINE_TABLE;
    this.multilineArray = multilineArray ?? DEFAULT_MULTILINE_ARRAY;
    this.escapeSequenceUpperCase = escapeSequenceUpperCase ?? DEFAULT_ESCAPE_SEQUENCE_UPPER_CASE;
    this.integerGrouping = integerGrouping ?? DEFAULT_INTEGER_GROUPING;
  }

  /**
   * Creates a new TomlFormat instance with default formatting preferences.
   * 
   * @returns A new TomlFormat instance with default values:
   *   - newLine: '\n'
   *   - trailingNewline: 1
   *   - trailingComma: false
   *   - bracketSpacing: true
   *   - leadingBom: false
   *   - inlineTableStart: 1
   *   - truncateZeroTimeInDates: false
   *   - useTabsForIndentation: false
   *   - minimumDecimals: 0
   *   - minimumTimeDecimals: 0
   *   - updateOrder: false
   *   - integerGrouping: 'auto'
   */
  static default(): TomlFormat {
    return new TomlFormat(
      DEFAULT_NEWLINE,
      DEFAULT_TRAILING_NEWLINE,
      DEFAULT_TRAILING_COMMA,
      DEFAULT_BRACKET_SPACING,
      DEFAULT_INLINE_TABLE_START,
      DEFAULT_TRUNCATE_ZERO_TIME_IN_DATES,
      DEFAULT_USE_TABS_FOR_INDENTATION,
      DEFAULT_MINIMUM_DECIMALS,
      DEFAULT_LEADING_BOM,
      DEFAULT_UPDATE_ORDER,
      DEFAULT_INDENT_WIDTH,
      DEFAULT_MULTILINE_TABLE,
      DEFAULT_MULTILINE_ARRAY,
      DEFAULT_ESCAPE_SEQUENCE_UPPER_CASE,
      DEFAULT_MINIMUM_TIME_DECIMALS,
      DEFAULT_INTEGER_GROUPING
    );
  }

  /**
   * Auto-detects formatting preferences from an existing TOML string.
   * 
   * This method analyzes the provided TOML string to determine formatting
   * preferences such as line endings, trailing newlines, and comma usage.
   * 
   * @param tomlString - The TOML string to analyze for formatting patterns
   * @returns A new TomlFormat instance with detected formatting preferences
   * 
   * @example
   * ```typescript
   * const toml = 'array = ["a", "b", "c",]\ntable = { x = 1, y = 2, }';
   * const format = TomlFormat.autoDetectFormat(toml);
   * // format.trailingComma will be true
   * // format.newLine will be '\n'
   * // format.trailingNewline will be 0 (no trailing newline)
   * ```
   */
  static autoDetectFormat(tomlString: string): TomlFormat {
    return TomlFormat.autoDetectFormatWithCst(tomlString);
  }

  /**
   * Internal method: Auto-detects formatting preferences from a TOML string with optional pre-parsed CST.
   * 
   * This is used internally to avoid redundant parsing when the CST is already available.
   * External callers should use `autoDetectFormat(tomlString)` instead.
   * 
   * @internal
   * @param tomlString - The TOML string to analyze for formatting patterns
   * @param syntaxTree - Optional pre-parsed CST to avoid redundant parsing
   * @returns A new TomlFormat instance with detected formatting preferences
   */
  static autoDetectFormatWithCst(tomlString: string, syntaxTree?: Iterable<any>): TomlFormat {
    const format = TomlFormat.default();
    format.leadingBom = hasLeadingBom(tomlString);
    // Strip the BOM before other formatting detection to avoid interference.
    const tomlContent = stripLeadingBom(tomlString);
    let cstNodes: any[] = [];
    
    // Detect line ending style
    format.newLine = detectNewline(tomlContent);
    
    // Detect trailing newline count
    format.trailingNewline = countTrailingNewlines(tomlContent);
    
    // Get TOML syntax tree to detect comma and bracket spacing usage patterns
    try {
      // Materialize only when needed so we can traverse the same CST twice.
      cstNodes = Array.isArray(syntaxTree)
        ? syntaxTree
        : Array.from(syntaxTree ?? parseTOML(tomlContent));
      format.trailingComma = detectTrailingComma(cstNodes);
      format.bracketSpacing = detectBracketSpacing(tomlContent, cstNodes);
    } catch (error) {
      // If parsing fails, fall back to defaults
      // This ensures the method is robust against malformed TOML
      format.trailingComma = DEFAULT_TRAILING_COMMA;
      format.bracketSpacing = DEFAULT_BRACKET_SPACING;
    }
    
    // Detect if tabs are used for indentation
    format.useTabsForIndentation = detectTabsForIndentation(tomlContent);
    if (format.useTabsForIndentation) {
      // If tabs are used, indentWidth is effectively 1 (one tab character)
      format.indentWidth = 1;
    } else {
      // Otherwise, detect the number of spaces used for indentation
      format.indentWidth = detectIndentWidth(tomlContent, cstNodes);
    }
    
    
    // inlineTableStart uses default value since auto-detection would require
    // complex analysis of nested table formatting preferences
    format.inlineTableStart = DEFAULT_INLINE_TABLE_START;

    // truncateZeroTimeInDates uses default value as well
    // We could always implement detection logic if needed
    // That would imply checking if all dates have no time component in the TOML.
    // However, it's not because all dates have no time component that a new key-value can't be introduced where the time component corresponds to midnight.
    format.truncateZeroTimeInDates = DEFAULT_TRUNCATE_ZERO_TIME_IN_DATES;

    // minimumDecimals uses default value (0) — caller must set explicitly
    format.minimumDecimals = DEFAULT_MINIMUM_DECIMALS;

    // minimumTimeDecimals uses default value (0) too — caller must set explicitly
    format.minimumTimeDecimals = DEFAULT_MINIMUM_TIME_DECIMALS;

    // updateOrder uses default value (false) as well — the existing document's order says
    // nothing about the caller's intent, so this is never auto-detected.
    format.updateOrder = DEFAULT_UPDATE_ORDER;

    // Multiline container layout is caller intent, so it is never auto-detected.
    format.multilineTable = DEFAULT_MULTILINE_TABLE;
    format.multilineArray = DEFAULT_MULTILINE_ARRAY;

    // Escape sequence case follows the first hex escape found in the document.
    format.escapeSequenceUpperCase = detectEscapeSequenceUpperCase(cstNodes);

    return format;
  }

  /** @deprecated Use autoDetectFormatWithCst instead. */
  static autoDetectFormatWithAst(tomlString: string, syntaxTree?: Iterable<any>): TomlFormat {
    return TomlFormat.autoDetectFormatWithCst(tomlString, syntaxTree);
  }
}
