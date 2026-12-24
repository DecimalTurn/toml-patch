import { Value, Document, InlineArray, InlineTable, InlineItem, isKeyValue, isInlineArray, isInlineTable } from './cst';
import {
  generateDocument,
  generateKeyValue,
  generateInlineItem,
  generateString,
  generateInteger,
  generateFloat,
  generateBoolean,
  generateDateTime,
  generateTemporalDateTime,
  generateInlineArray,
  generateInlineTable
} from './generate';
import { TomlFormat } from './toml-format';
import { formatTopLevel, formatEmptyLines, formatNestedTablesMultiline, normalizeGeneratedInlineRows } from './formatter';
import { isString, isBigInt, isInteger, isFloat, isBoolean, isDate, isTemporal } from './utils';
import { isSmolTomlDate, smolTomlDateToNative } from './smol-toml-date';
import { insert, applyWrites, applyBracketSpacing, applyTrailingComma, markStringifyRoot, setRootIndentWidth, shiftNode } from './writer';
import { prepareInsertedNestedInlineContainer } from './inline-layout';
import { resolveInlineContainerLayout, setInlineContainerLayout } from './inline-format';

/**
 * Parses a JavaScript object into a CST Document, applying formatting options from TomlFormat.
 * @param value - The JavaScript object to parse.
 * @param format - The formatting options to apply.
 * @returns The resulting CST Document.
 */
export default function parseJS(
  value: any,
  format: TomlFormat = TomlFormat.default(),
  depth = 0,
  parentIsMultiline = false
): Document {
  const originalReferences = new WeakSet<object>();
  const originalRoot = isTrackableReference(value) ? value : undefined;
  if (originalRoot) originalReferences.add(originalRoot);

  value = toJSON(value);
  if (value === null || typeof value !== 'object') {
    const type = value === null ? 'null' : typeof value;
    throw new TypeError(`Unsupported value type ${type} at (root)`);
  }

  const document = generateDocument();
  // Enable stringify fast paths in the writer — no comments, no removals.
  markStringifyRoot(document);
  setRootIndentWidth(document, format.indentWidth);
  const context: WalkContext = { format, path: [], active: new WeakSet([value]), originalReferences };
  for (const key of Object.keys(value)) {
    const rawValue = value[key];
    if (rawValue === undefined) continue;
    context.path.push(key);
    const childValue = walkNormalizedValue(rawValue, context, depth, parentIsMultiline);
    context.path.pop();
    if (childValue === undefined) continue;
    insert(document, document, generateKeyValue(
      [key],
      childValue,
      depth > 0 && !parentIsMultiline,
      format.escapeSequenceUpperCase
    ));
  }
  applyWrites(document);

  // Heuristics:
  // 1. Top-level objects/arrays should be tables/table arrays
  // 2. Convert nested inline tables to separate tables based on preferNestedTablesMultiline
  formatTopLevel(document, format);

  // `formatNestedTablesMultiline` only extracts tables when inlineTableStart > 1
  // (depth-0 tables were already handled by formatTopLevel), and
  // `normalizeGeneratedInlineRows` only moves rows when a multiline container
  // was generated. Skip both full-tree passes when the format cannot trigger
  // them, which is the common default-format case.
  if ((format.inlineTableStart ?? 1) > 1) {
    formatNestedTablesMultiline(document, format);
  }
  if (format.multilineTable !== 'auto' || format.multilineArray !== 'auto') {
    for (const item of document.items) {
      if (item.type === 'Table' || item.type === 'TableArray') {
        normalizeGeneratedInlineRows(item, format.indentWidth, format.bracketSpacing);
      } else if (isKeyValue(item) && (isInlineArray(item.value) || isInlineTable(item.value))) {
        // Root key-values stay key-values when `inlineTableStart` is 0, so they
        // never reach formatTopLevel/formatNestedTablesMultiline. Their nested
        // multiline containers still need the same row/key alignment as the rows
        // of a converted table (fuzz3 seed 18515).
        normalizeGeneratedInlineRows(item, format.indentWidth, format.bracketSpacing);
      }
    }
  }

  return formatEmptyLines(document);
}

interface WalkContext {
  format: TomlFormat;
  /** Path of the value being visited, used in error messages. */
  path: Array<string | number>;
  /** Objects currently being walked, after `toJSON()`. */
  active: WeakSet<object>;
  /** Objects currently being walked, before `toJSON()`. */
  originalReferences: WeakSet<object>;
}

/** An inline container whose children are still being generated. */
interface ContainerFrame {
  source: any;
  /** The object's keys, or undefined when `source` is an array. */
  keys: string[] | undefined;
  /** Index of the child being visited. */
  index: number;
  container: InlineArray | InlineTable;
  multiline: boolean;
  /** Depth of the container's children. */
  depth: number;
  /** The value before `toJSON()`, when it is tracked for circular references. */
  original: object | undefined;
}

function appendCompactInlineItem(
  parent: InlineArray | InlineTable,
  child: InlineItem,
  format: TomlFormat
): void {
  const previous = parent.items[parent.items.length - 1];
  if (previous) previous.comma = true;

  const start = previous
    ? {
        line: previous.loc.end.line,
        column: previous.loc.end.column + 2
      }
    : {
        line: parent.loc.start.line,
        column: parent.loc.start.column + (format.bracketSpacing ? 2 : 1)
      };

  shiftNode(child, {
    lines: start.line - child.loc.start.line,
    columns: start.column - child.loc.start.column
  });
  (parent.items as InlineItem[]).push(child);

  child.comma = false;
  parent.loc.end = {
    line: child.loc.end.line,
    column: child.loc.end.column + (format.bracketSpacing ? 2 : 1)
  };
}

/**
 * Generates the node for a primitive value, or returns undefined when `value`
 * is an array or object that needs a container.
 */
function generatePrimitive(value: any, { format, path }: WalkContext): Value | undefined {
  const minimumDecimals = format.minimumDecimals ?? 0;

  if (value === null) {
    throw new TypeError(`"null" values are not supported at ${formatValuePath(path)}`);
  }
  if (value === undefined) {
    throw new TypeError(`"undefined" values are not supported inside arrays at ${formatValuePath(path)}`);
  }

  if (isString(value)) {
    return generateString(value, undefined, format.escapeSequenceUpperCase);
  } else if (isBigInt(value)) {
    return generateInteger(value);
  } else if (isInteger(value)) {
    return minimumDecimals > 0 ? generateFloat(value, minimumDecimals) : generateInteger(value);
  } else if (isFloat(value)) {
    return generateFloat(value, Math.max(minimumDecimals, 1));
  } else if (isBoolean(value)) {
    return generateBoolean(value);
  } else if (isTemporal(value)) {
    return generateTemporalDateTime(value, format.truncateZeroTimeInDates, format.minimumTimeDecimals ?? 0);
  } else if (isSmolTomlDate(value)) {
    // smol-toml's TomlDate renders zero fractions as `.000`, which would not
    // compare equal to a value parsed from TOML without a fraction. Convert to
    // the matching toml-patch class first so stringify and patching emit the
    // canonical form.
    return generateDateTime(smolTomlDateToNative(value), format.truncateZeroTimeInDates, format.minimumTimeDecimals ?? 0);
  } else if (isDate(value)) {
    return generateDateTime(value, format.truncateZeroTimeInDates, format.minimumTimeDecimals ?? 0);
  } else if (typeof value !== 'object') {
    throw new TypeError(`Unsupported value type ${typeof value} at ${formatValuePath(path)}`);
  }
  return undefined;
}

/**
 * Generates the node for a value and everything nested in it.
 *
 * Open containers are kept on an explicit stack instead of the call stack, so
 * that the nesting depth of the input cannot overflow it.
 *
 * Returns undefined when `toJSON()` omits the value itself.
 */
function walkNormalizedValue(
  rawValue: any,
  context: WalkContext,
  depth: number,
  parentIsMultiline: boolean
): Value | undefined {
  const { format, path, active, originalReferences } = context;
  const frames: ContainerFrame[] = [];

  while (true) {
    // Descend: generate the node for `rawValue`, or open a container for it.
    const parent: ContainerFrame | undefined = frames[frames.length - 1];
    const original = isTrackableReference(rawValue) ? rawValue : undefined;
    if (original && originalReferences.has(original)) {
      throw new TypeError(`Cannot stringify a circular structure at ${formatValuePath(path)}`);
    }
    if (original) originalReferences.add(original);

    const value = toJSON(rawValue);
    // Undefined object entries are omitted, undefined array items are rejected.
    const omitted = value === undefined && (!parent || parent.keys !== undefined);
    let node = omitted ? undefined : generatePrimitive(value, context);
    if (omitted || node) {
      if (original) originalReferences.delete(original);
    } else {
      if (active.has(value)) {
        throw new TypeError(`Cannot stringify a circular structure at ${formatValuePath(path)}`);
      }
      active.add(value);
      frames.push(openContainer(
        value,
        original,
        format,
        parent ? parent.depth : depth,
        parent ? parent.multiline : parentIsMultiline
      ));
    }

    // Ascend: attach finished nodes until a container has another child to visit.
    let hasNextChild = false;
    while (!hasNextChild) {
      const frame = frames[frames.length - 1];
      if (!frame) return node;

      if (frame.index >= 0) {
        path.pop();
        if (node) appendChild(frame, node, format);
      }

      const { source, keys } = frame;
      const length = keys ? keys.length : source.length;
      while (++frame.index < length) {
        const key = keys ? keys[frame.index] : frame.index;
        rawValue = source[key];
        if (keys && rawValue === undefined) continue;
        path.push(key);
        hasNextChild = true;
        break;
      }

      if (!hasNextChild) {
        node = closeContainer(frame, format);
        active.delete(source);
        if (frame.original) originalReferences.delete(frame.original);
        frames.pop();
      }
    }
  }
}

function formatValuePath(path: Array<string | number>): string {
  let result = '';
  for (const segment of path) {
    if (typeof segment === 'number') {
      result += `[${segment}]`;
      continue;
    }

    if (result) result += '.';
    result += /^[A-Za-z0-9_-]+$/.test(segment) ? segment : JSON.stringify(segment);
  }
  return result || '(root)';
}

function openContainer(
  source: any,
  original: object | undefined,
  format: TomlFormat,
  depth: number,
  parentIsMultiline: boolean
): ContainerFrame {
  const keys = Array.isArray(source) ? undefined : Object.keys(source);
  const container = keys ? generateInlineTable() : generateInlineArray();
  const isEmpty = (keys ?? source).length === 0;
  const multiline = !(isEmpty && depth > 0) &&
    resolveInlineContainerLayout(keys ? 'table' : 'array', depth, parentIsMultiline, format);
  setInlineContainerLayout(container, multiline);
  setRootIndentWidth(container, format.indentWidth);
  markStringifyRoot(container);
  return { source, keys, index: -1, container, multiline, depth: depth + 1, original };
}

function appendChild(frame: ContainerFrame, node: Value, format: TomlFormat): void {
  const { container, keys, index, multiline } = frame;
  const item = generateInlineItem(
    keys
      ? generateKeyValue([keys[index]], node, !multiline, format.escapeSequenceUpperCase)
      : node
  );
  if (!multiline) {
    appendCompactInlineItem(container, item, format);
    return;
  }
  if (!keys) prepareInsertedNestedInlineContainer(container, item, format.indentWidth);
  insert(container, container, item);
}

function closeContainer(
  { container, multiline }: ContainerFrame,
  format: TomlFormat
): InlineArray | InlineTable {
  if (!multiline) {
    if (container.items.length > 0 && format.trailingComma) {
      const last = container.items[container.items.length - 1];
      last.comma = true;
      container.loc.end.column++;
    }
    return container;
  }
  applyBracketSpacing(container, container, format.bracketSpacing);
  applyTrailingComma(container, container, format.trailingComma);
  applyWrites(container);
  return container;
}

function isTrackableReference(value: any): value is object {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    !isDate(value) &&
    !isTemporal(value)
  );
}

/**
 * Handles custom object serialization by checking for and using toJSON methods
 * 
 * @param value - The value to potentially convert
 * @returns The result of value.toJSON() if available, otherwise the original value
 */
function toJSON(value: any): any {
  // Skip null/undefined values
  if (!value) {
    return value;
  }
  
  // Skip Date objects (they have special handling)
  if (isDate(value)) {
    return value;
  }

  // Skip Temporal objects (they represent themselves, don't call toJSON())
  if (isTemporal(value)) {
    return value;
  }
  
  // Use object's custom toJSON method if available
  if (typeof value.toJSON === 'function') {
    return value.toJSON();
  }
  
  // Otherwise return unmodified
  return value;
}
