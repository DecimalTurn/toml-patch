# Formatting

The `TomlFormat` class controls how TOML documents are formatted during stringification and patching.

## `TomlFormat` class

```typescript
class TomlFormat {
  newLine: string
  trailingNewline: number
  trailingComma: boolean
  bracketSpacing: boolean
  inlineTableStart?: number
  truncateZeroTimeInDates: boolean
  useTabsForIndentation?: boolean
  indentWidth: number
  minimumDecimals?: number
  minimumTimeDecimals?: number
  leadingBom: boolean
  escapeSequenceUpperCase: boolean
  integerGrouping: 'auto' | readonly number[]
  updateOrder?: boolean
  multilineTable: boolean | number | 'auto' | 'parent'
  multilineArray: boolean | number | 'auto' | 'parent'

  static default(): TomlFormat
  static autoDetectFormat(tomlString: string): TomlFormat
}
```

## Basic usage

Start with `TomlFormat.default()` and override the options you need:

```js
import { stringify, TomlFormat } from '@decimalturn/toml-patch';

const format = TomlFormat.default();
format.newLine = '\r\n';
format.trailingNewline = 0;
format.trailingComma = true;
format.bracketSpacing = false;

const toml = stringify({
  title: 'My App',
  tags: ['dev', 'config'],
  database: { host: 'localhost', port: 5432 }
}, format);
```

## Formatting options

### `newLine`

- **Type:** `string`
- **Default:** `\n`
- **Description:** The line ending to use in output TOML. This affects stringification, not the internal concrete syntax tree.

```js
const format = TomlFormat.default();
format.newLine = '\n';
format.newLine = '\r\n';
```

### `trailingNewline`

- **Type:** `number`
- **Default:** `1`
- **Description:** The number of trailing newlines to add at the end of the TOML document.

```js
const format = TomlFormat.default();
format.trailingNewline = 0;
format.trailingNewline = 1;
format.trailingNewline = 2;
```

### `trailingComma`

- **Type:** `boolean`
- **Default:** `false`
- **Description:** Whether to add a trailing comma after the last element in arrays and inline tables.

```js
const format = TomlFormat.default();
format.trailingComma = false;  // [1, 2, 3] and { x = 1, y = 2 }
format.trailingComma = true;   // [1, 2, 3,] and { x = 1, y = 2, }
```

### `bracketSpacing`

- **Type:** `boolean`
- **Default:** `true`
- **Description:** Whether to add spaces after opening brackets or braces and before closing brackets or braces in arrays and inline tables.

```js
const format = TomlFormat.default();
format.bracketSpacing = true;   // [ 1, 2, 3 ] and { x = 1, y = 2 }
format.bracketSpacing = false;  // [1, 2, 3] and {x = 1, y = 2}
```

### `indentWidth`

- **Type:** `number`
- **Default:** `2`
- **Description:** The number of spaces used for one generated structural indentation level. This affects generated multiline arrays, inline tables and table rows, not the contents of multiline strings. The value must be a positive integer. During patching, this value will be used only if the indentation can't be inferred from siblings or other neighboring multiline structures. Note that when using tabs for indentation (`useTabsForIndentation = true`), `indentWidth` is automatically set to `1`.

```js
stringify({ values: [[1, 2]] }, {
  multilineArray: true,
  indentWidth: 4
});
// values = [
//     [
//         1,
//         2
//     ]
// ]
```

### `useTabsForIndentation`

- **Type:** `boolean` (optional)
- **Default:** `false`, auto-detected when patching
- **Description:** Whether generated structural indentation uses tabs instead of spaces. Existing source formatting and multiline string content are preserved.

```js
stringify({ values: [1, 2] }, {
  multilineArray: true,
  useTabsForIndentation: true
});
// values = [
//	1,
//	2
// ]
```

### `leadingBom`

- **Type:** `boolean`
- **Default:** `false`, auto-detected from input
- **Description:** Whether to prepend a UTF-8 BOM (byte order mark, U+FEFF) to output TOML. The option is automatically detected from input strings and maintained through patch and stringify operations.

### `inlineTableStart`

- **Type:** `number` (optional)
- **Default:** `1`
- **Description:** The nesting depth at which new tables start being formatted as inline tables. Tables at a depth greater than or equal to `inlineTableStart` are inline tables. Tables at a smaller depth are separate table sections. A top-level table has depth 0.

```js
const format = TomlFormat.default();
format.inlineTableStart = 0;  // All tables are inline tables, including top-level tables.
format.inlineTableStart = 1;  // Top-level tables are sections, nested tables are inline.
format.inlineTableStart = 2;  // Two levels are sections, deeper nesting is inline.
```

With `inlineTableStart = 0`, all tables are inline tables:

```js
const format = TomlFormat.default();
format.inlineTableStart = 0;
stringify({ database: { host: 'localhost', port: 5432 } }, format);
// database = { host = "localhost", port = 5432 }
```

With `inlineTableStart = 1`, top-level tables are sections:

```js
const format = TomlFormat.default();
format.inlineTableStart = 1;
stringify({ database: { host: 'localhost', port: 5432 } }, format);
// [database]
// host = "localhost"
// port = 5432
```

### `multilineTable` and `multilineArray`

- **Type:** `boolean | number | 'auto' | 'parent'`
- **Default:** `'auto'`
- **Description:** Controls the physical layout of newly generated inline tables and inline arrays. This is separate from `inlineTableStart`, which decides whether an object is written as an inline table or a table section.

`true` writes every generated container of that kind with one structural row per line. `false` and `'auto'` keep new containers compact. A non-negative number selects multiline layout at that structural container depth or deeper. A root-level inline container has depth `0`. `'parent'` follows the immediate inline parent only.

The options apply independently and use container nesting for depth. Existing multiline source containers keep their layout when patching. Use `indentWidth` and `useTabsForIndentation` to control generated structural indentation.

```js
stringify({
  values: [{ name: 'new', tags: ['one', 'two'] }]
}, {
  inlineTableStart: 0,
  multilineArray: true,
  multilineTable: 'parent'
});
// values = [
//   {
//     name = "new",
//     tags = [
//       "one",
//       "two"
//     ]
//   }
// ]
```

Empty containers also use separate delimiter rows when multiline layout is selected:

```js
stringify({ config: {}, values: [] }, {
  inlineTableStart: 0,
  multilineTable: true,
  multilineArray: true
});
// config = {
// }
// values = [
// ]
```

#### Numeric depth

A number is a threshold compared against the container's structural depth. A container is written multiline when its depth is greater than or equal to that number. The same rule applies to `multilineArray` and `multilineTable`, so `0` selects every container of that kind, `1` selects everything except the root-level containers and a number larger than the deepest container selects nothing.

Depth counts levels of container nesting. A container that is the direct value of a top-level key has depth `0` and each level you descend adds one:

| TOML | Container | Depth |
| --- | --- | --- |
| `list = [1, 2]` | `list` | 0 |
| `matrix = [[1, 2]]` | `matrix` | 0 |
| `matrix = [[1, 2]]` | `matrix[0]` | 1 |
| `a.list = [1, 2]` | `a.list` | 1 |
| `holder = { list = [1, 2] }` | `holder.list` | 1 |
| `points = [{ tags = [1] }]` | `points[0]` | 1 |
| `points = [{ tags = [1] }]` | `points[0].tags` | 2 |

A dotted key such as `a.list` counts the same as the body of an `[a]` section. Depth follows that nesting and not the rendered layout, so a table that `inlineTableStart` promotes to a `[section]` block still adds one level to its children.

```js
const data = {
  list: [1, 2],
  a: { list: [3, 4] }
};

stringify(data, { multilineArray: 0 });
// list = [
//   1,
//   2
// ]
//
// [a]
// list = [
//   3,
//   4
// ]

stringify(data, { multilineArray: 1 });
// list = [ 1, 2 ]
//
// [a]
// list = [
//   3,
//   4
// ]

stringify(data, { multilineArray: 2 });
// list = [ 1, 2 ]
//
// [a]
// list = [ 3, 4 ]
```

The same applies to tables. In the next example `b` has depth `1` even though it renders inside a section:

```js
const data = { a: { b: { c: 1 } } };

stringify(data, { multilineTable: 1 });
// [a]
// b = {
//   c = 1
// }

stringify(data, { multilineTable: 2 });
// [a]
// b = { c = 1 }
```

When patching, depth comes from where the new or replaced value lands. A top-level value has depth `0`, and the same nesting rules apply to the rest. Existing source containers keep their layout, so a numeric mode only decides the layout of the values the patch generates.

```toml
value = 0
```

```js
patch(existing, { value: [1, 2] }, { multilineArray: 0 });
```

```toml
value = [
  1,
  2
]
```

```js
patch(existing, { value: [1, 2] }, { multilineArray: 1 });
```

```toml
value = [ 1, 2 ]
```

The value in the next document sits inside a section, so its depth is `1`:

```toml
[a]
list = 0
```

```js
patch(existing, { a: { list: [1, 2] } }, { multilineArray: 1 });
```

```toml
[a]
list = [
  1,
  2
]
```

```js
patch(existing, { a: { list: [1, 2] } }, { multilineArray: 2 });
```

```toml
[a]
list = [ 1, 2 ]
```

### `truncateZeroTimeInDates`

- **Type:** `boolean`
- **Default:** `false`
- **Description:** When `true`, JavaScript `Date` objects with all time components set to zero, or midnight UTC, are serialized as date-only values in TOML. This affects new values during stringification. Existing TOML dates keep their original format during patching.

```js
const format = TomlFormat.default();
format.truncateZeroTimeInDates = false;
// new Date('2024-01-15T00:00:00.000Z') -> 2024-01-15T00:00:00.000Z

format.truncateZeroTimeInDates = true;
// new Date('2024-01-15T00:00:00.000Z') -> 2024-01-15
```

Example with mixed dates:

```js
import { stringify, TomlFormat } from '@decimalturn/toml-patch';

const format = TomlFormat.default();
format.truncateZeroTimeInDates = true;

const data = {
  startDate: new Date('2024-01-15T00:00:00.000Z'),
  endDate: new Date('2024-12-31T23:59:59.999Z')
};

stringify(data, format);
// startDate = 2024-01-15
// endDate = 2024-12-31T23:59:59.999Z
```

### `minimumDecimals`

- **Type:** `number` (optional)
- **Default:** `0`
- **Description:** The minimum number of decimal places to use when serializing JavaScript numbers as TOML floats. When greater than `0`, plain JavaScript integer values are serialized as TOML floats padded with zeros to reach the specified decimal count. `bigint` values are always serialized as TOML integers.

```js
const format = TomlFormat.default();
format.minimumDecimals = 0;  // { x: 1, y: 1.5 } -> { x = 1, y = 1.5 }
format.minimumDecimals = 1;  // { x: 1, y: 1.5 } -> { x = 1.0, y = 1.5 }
format.minimumDecimals = 2;  // { x: 1, y: 1.5 } -> { x = 1.00, y = 1.50 }
```

### `minimumTimeDecimals`

- **Type:** `number` (optional)
- **Default:** `0`
- **Description:** The minimum number of fractional-second digits to write for date/time values. This is separate from `minimumDecimals`, which applies to numbers, so the two can be set independently. Not auto-detectable: set it explicitly.

Padding only, never truncation: digits already written are kept, so a value with more digits is left alone. A date-only value carries no time and is unaffected, and a time written as `HH:MM` gains `:00` before its fraction.

An edited value otherwise writes only the digits it needs, so it can narrow the fraction — this option is how a document asks for a wider one, the way `minimumDecimals` does for numbers.

```js
const format = TomlFormat.default();
format.minimumTimeDecimals = 0;  // meeting = 09:30:00        (default)
format.minimumTimeDecimals = 3;  // meeting = 09:30:00.000
```

`patch()` pads a value it rewrites and leaves untouched rows exactly as they are, the same way `minimumDecimals` behaves for floats:

```js
stringify(parse('meeting = 09:30:00\n'), { minimumTimeDecimals: 3 });
// 'meeting = 09:30:00.000\n'

stringify(parse('meeting = 09:30:00.123456\n'), { minimumTimeDecimals: 3 });
// 'meeting = 09:30:00.123456\n' (already more digits than the floor)
```

### `updateOrder`

- **Type:** `boolean` (optional)
- **Default:** `false`
- **Description:** Whether `patch()` should reorder entries to match the key order of the JavaScript object, instead of preserving the existing document's order. This applies to root key-values, `[table]` and `[[array-of-tables]]` section blocks, and rows inside table bodies. Each entry's comments travel with it. See [Comment ownership](Comment-Ownership.md).

This option only affects `patch()` and is never auto-detected. With the option off, `patch()` changes values that differ and leaves their order alone:

```toml
b = 2
a = 1
```

```js
patch(existing, { a: 1, b: 2 });
// unchanged: b = 2 then a = 1

patch(existing, { a: 1, b: 2 }, { updateOrder: true });
// reordered: a = 1 then b = 2
```

Comments travel with their entry:

```toml
# the second one
b = 2

# the first one
a = 1
```

```js
patch(existing, { a: 1, b: 2 }, { updateOrder: true });
```

```toml
# the first one
a = 1

# the second one
b = 2
```

TOML validity takes precedence over the requested order. A root key-value cannot appear after a section header because it would bind to that section. Root keys and section blocks are therefore reordered independently. A section is never pulled ahead of a root key, regardless of where it sits in the object.

```toml
[section]
key = "value"
```

```js
patch(existing, { new_root: 42, section: { key: 'value' } }, { updateOrder: true });
```

```toml
new_root = 42

[section]
key = "value"
```

Some shapes are not reordered yet: the interiors of inline tables (`{ a = 1, b = 2 }`) and `[[array-of-tables]]` entries, dotted-key implicit tables, and documents where a table's sub-tables are non-contiguous (`[a]`, `[b]`, `[a.c]`). In each case, the affected entry is left where it was and `patch()` emits a `console.warn` naming what it could not place.

### `escapeSequenceUpperCase`

- **Type:** `boolean`
- **Default:** `true`
- **Description:** Whether hex escape sequences generated by the library use uppercase digits, so `\u007F` rather than `\u007f`.

An escape sequence that is already present in the document is reused as written when its value is patched, so this option only decides the case of the escapes the library has to generate. When patching, that case is auto-detected from the first hex escape in the document, and passing the option overrides the detection. `stringify` writes uppercase unless the option says otherwise.

The lite distribution always writes uppercase and has no equivalent option (see the [Patch-lite guide](Patch-Lite.md)).

```js
const format = TomlFormat.default();
format.escapeSequenceUpperCase = true;  // \u007F
format.escapeSequenceUpperCase = false; // \u007f
```

### `integerGrouping`

- **Type:** `'auto' | readonly number[]`
- **Default:** `'auto'`
- **Description:** How `patch()` groups the digits of an edited decimal integer, or the integer part of an edited float, that already uses underscores.

With `'auto'`, the grouping is inferred from the integer being replaced. Group sizes are read from the right, the last one repeats and a short leftmost group is filled before another underscore is added: `1_00_000` edited to `12345678` becomes `1_23_45_678`.

A short integer can be ambiguous. `99_999` is written the same way with thousands and with lakhs, and `'auto'` continues it as `100_000`. Pass the group sizes to choose, again from the right and with the last one repeating:

```js
patch('a = 99_999\n', { a: 100000 });                              // a = 100_000
patch('a = 99_999\n', { a: 100000 }, { integerGrouping: [3, 2] }); // a = 1_00_000
patch('a = 9_9999\n', { a: 123456789 }, { integerGrouping: [4] }); // a = 1_2345_6789
```

An integer added to an array follows the other decimal integers there when they all share one grouping: adding `300000` to `[1_00_000, 2_00_000]` writes `3_00_000`. The same goes for the integers of a nested array: adding `[3000]` to `[[1_000], [2_000]]` writes `[3_000]`. If only some of the integers that are long enough use underscores, or if their groupings differ, the new one is written without underscores. When `integerGrouping` is set, its sizes are used instead and only a missing underscore counts as a difference. Added integers also take the radix prefix (`0x`, `0o`, `0b`) when all the others share one, and a plus sign when all the positive ones have it. Numbers added to an array that only holds floats follow the same rules for each part, and a whole number keeps the decimals of round floats: adding `3` to `[1.0, 2.0]` writes `3.0`.

Apart from that, the option only affects edited integers that already contain an underscore, so `port = 8080` never gains one. For the same reason, `1_000` edited to `999` and later to `1000` stays `1000`. Hexadecimal, octal and binary integers always use `'auto'`, and so do the decimals and exponent of a float. Decimals are grouped from the decimal point, so `1.234_567` edited to `2.34567891` becomes `2.345_678_91`. `stringify()` and the lite distribution do not use this option.

## Auto-detection and patching

`TomlFormat.autoDetectFormat()` analyzes an existing TOML string to detect and preserve its current formatting. If you do not supply the `format` argument when patching an existing document, toml-patch uses the detected format when inserting new elements.

Formatting of existing elements is not affected by the `format` passed to `patch()`, except for `newLine` and `trailingNewline`, which apply at the document level.

## Complete example

```js
import { stringify, TomlFormat } from '@decimalturn/toml-patch';

const data = {
  title: 'Configuration Example',
  settings: {
    debug: true,
    timeout: 30
  },
  servers: ['web1', 'web2', 'db1'],
  database: {
    host: 'localhost',
    port: 5432,
    ssl: true
  }
};

const compact = TomlFormat.default();
compact.bracketSpacing = false;
compact.trailingNewline = 0;

console.log(stringify(data, compact));
// title = "Configuration Example"
// servers = ["web1", "web2", "db1"]
//
// [settings]
// debug = true
// timeout = 30
//
// [database]
// host = "localhost"
// port = 5432
// ssl = true

const spacious = TomlFormat.default();
spacious.trailingComma = true;
spacious.bracketSpacing = true;
spacious.trailingNewline = 2;

console.log(stringify(data, spacious));
// title = "Configuration Example"
// servers = [ "web1", "web2", "db1", ]
//
// [settings]
// debug = true
// timeout = 30
//
// [database]
// host = "localhost"
// port = 5432
// ssl = true

const windows = TomlFormat.default();
windows.newLine = '\r\n';
windows.bracketSpacing = false;
windows.trailingNewline = 1;

console.log(stringify(data, windows));
// Same structure as compact, with \r\n line endings.
```

## Legacy format objects

Anonymous objects are still supported for backward compatibility:

```js
// This approach still works
const result = stringify(data, {
  trailingComma: true,
  bracketSpacing: false
});

// But this equivalent approach is the new recommended type safe way to use the library.
const format = TomlFormat.default();
format.trailingComma = true;
format.bracketSpacing = false;
const recommendedResult = stringify(data, format);
```
