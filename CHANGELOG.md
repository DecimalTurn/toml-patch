# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Version labels identify the affected distribution: (full) is the standard package, (lite) is the lite package and (full+lite) affects both.

## [Unreleased]

## [3.3.7] - 2026-12-27

### Changed

- Patching (full): warn when the line endings in a string value are normalized to match the document or the `newLine` option, since the value then reads back differently. ([#366])
- Patching (full): keep line-ending backslashes in edited multiline strings when the new value has different leading or trailing spaces. ([#366])
- Patching (full): keep line-ending backslashes in edited multiline strings when the closing delimiter is on its own line, whether or not the new value ends with a newline. ([#368])
- Patching (full): keep line-ending backslashes in edited multiline strings when the new value contains Unicode spaces, such as a non-breaking space. ([#369])
- Patching (full): keep line-ending backslashes in edited multiline strings when the first line is removed and the next one is indented. ([#372])

### Fixed

- Patching (full): avoid corrupting escape sequences when editing multiline strings that use line-ending backslashes. ([#357])
- Patching (full): stop losing or adding spaces when editing multiline strings that use line-ending backslashes. ([#359])
- Stringify and patching (full): writing values with around 800 or more levels of nested inline tables or arrays no longer throws "Maximum call stack size exceeded" at the default stack size. ([#358])
- Patching (full+lite): distinguish date values from strings with matching text when detecting array edits and reorders. ([#360])
- Patching (full): preserve mixed underscore group sizes in edited integers (`53_49_221` -> `99_99_999`) instead of repeating the size of the rightmost group. ([#362])
- Patching (full): preserve underscore grouping and radix prefixes when editing integers inside an array. ([#362])
- Patching (full): keep the leading zeros of fixed-width hexadecimal, octal and binary integers (`0x00ff` -> `0x00fe`). ([#362])
- Patching (full): keep an explicit plus sign when an edited integer stays positive (`+1_000` -> `+2_000`). ([#362])
- Patching (full): group the digits of integers added to an array, including in nested arrays, when its other integers all use the same underscore grouping. ([#362])
- Patching (full): write integers added to an array with the radix prefix or plus sign that its other integers share (`[0x00ff]` -> `[0x00ff, 0x0100]`). ([#362])
- Patching (full): preserve underscore grouping in the integer part, decimals and exponent of edited floats (`1_234.567_8` -> `12_345.678_912`). ([#362])
- Patching (full): write floats added to an array with the decimals, grouping and plus sign that its other numbers share (`[1.0, 2.0]` -> `[1.0, 2.0, 3.0]`). ([#362])
- Patching (full): keep an explicit plus sign on edited floats and their exponents (`1e+10` -> `2e+11`). ([#362])
- Patching (full+lite): write the exact value when editing a number in exponent notation. Some values with 16 significant digits were off by one in the last digit. ([#362])
- Patching (full+lite): editing a float written with more than 100 decimals no longer throws a `RangeError`. ([#362])
- Patching (full): stop adding zeros that the value does not need when editing a number in exponent notation (`1e10` -> `2e100` instead of `2.0e100`). ([#362])
- Patching (lite): stop counting underscores as decimals when editing a number in exponent notation (`1.0_0e3` -> `2.00e3` instead of `2.000e3`). ([#362])
- Patching (full): keep the decimals and exponent notation of floats edited inside an array (`[1.0, 2.0]` -> `[3.0, 2.0]`). ([#362])
- Patching (full): write `-nan` when a signed NaN is replaced by a negative one (`+nan` -> `-nan`). ([#362])
- Patching (full): keep the leading zeros in the exponent of edited floats (`1e05` -> `2e06`). ([#364])
- Patching (full): write numbers added to an array in exponent notation when its other numbers all use it (`[1e05, 2e06]` -> `[1e05, 2e06, 3e07]`). ([#364])

## [3.3.6] - 2026-12-14

### Changed

- Patching (full): speed up eligible edits to primitive values by writing replacements directly into the original TOML source. ([#354])
- Stringify (full): improve performance for large TOML documents. ([#341])
- Patching (full): improve performance when adding many entries to an array of tables. ([#351])
- Patching (full): improve performance when editing large TOML documents. ([#355])
- Patching (full): skip diffing unchanged infinities and same-sign NaNs while still applying sign changes. ([#350])
- Parsing (lite): use shorter parser errors to help stay within the bundle size budget. ([#350])

### Fixed

- Patching (full): renaming a table via remove-and-add now carries its dotted-key values and descendant sections to the new key, including within array-of-table entries; trailing comments remain attached. ([#349])
- Parsing (full+lite): reject malformed strings, whitespace-split numeric and date-time values, invalid fractional times and multiline dotted keys. ([#350])
- Parsing (full): provide detailed, source-contextual diagnostics for malformed input, including bare-key and standalone-CR syntax guidance. ([#350])
- Stringify (full): report unsupported values and circular references with their TOML paths, including cycles retained through `toJSON()` while allowing serializers to remove them. ([#350])

## [3.3.5] - 2026-11-30

### Fixed

- Parsing: reject redefining a date value as a table, either with dotted keys (`released = 1979-05-27` followed by `released.note = "first"`) or with a `[released.notes]` / `[[released.notes]]` header. This is invalid TOML and the extra keys were silently dropped from the result. ([#344])
- Patching: replacing a table that a later `[[array]]` entry defines only through a sub-table header (`[servers.ports.config]`) with a primitive value now writes the value in that entry, instead of in an earlier entry's `[[servers.ports]]` or `[servers.ports]` section. ([#345])
- Patching: replacing an array of tables nested in an `[[array]]` entry (`[[servers.ports]]`) with a table now keeps it as a `[servers.ports]` section in that entry. An empty table no longer drops the key, and a table with values is no longer rewritten as dotted keys (`ports.number = 8080`). ([#345])
- Patching: removing and inserting entries in the same `[[array]]` no longer throws "Node not found", including in an `[[array]]` nested in a later entry when an earlier entry is removed. It also no longer defines a key twice in entries that own sub-tables, or drops the intermediate key of a nested `[[catalog.section.items]]`. ([#345])
- Patching: adding a primitive value to an `[[array]]`, which rewrites it as an inline array, no longer throws "Node not found" when the same patch also removes or inserts entries in that array or in an `[[array]]` nested in one of its entries. ([#345])
- Patching: replacing a value in an `[[array]]` entry with tables nested deeper than `inlineTableStart` allows as sections no longer writes their keys as dotted keys above the new `[servers.ports]` or `[[groups.route]]` header, which redefined the key. Those tables are now inline, and the ones that `inlineTableStart` allows as sections follow their parent section. `inlineTableStart` now counts the depth from the document root for these values, as `stringify()` does, instead of from the entry. New sections follow the blank-line spacing of the sections they replace. ([#345])
- Patching: removing an `[[array]]` entry that owns a sub-table while inserting entries before it no longer writes an inserted entry twice, loses another, or leaves the removed entry's `[lines.discount]` sub-table behind. ([#345])
- Patching: removing an `[[array]]` entry while changing the keys of an entry in an `[[array]]` nested in a later entry now applies those changes. The old keys were kept and the new ones dropped. ([#345])
- Patching: adding a primitive value to an `[[array]]` along with other entries no longer writes the primitive value twice in the resulting inline array. ([#345])
- Patching: an object added to an `[[array]]` entry, in a new `[[array]]` entry, or under a sub-table such as `[servers.ports]` or `[server.ports]`, now follows `inlineTableStart`: it is written as a section when the option asks for one, instead of always inline, and the section stays right after its parent, inside the same `[[array]]` entry. ([#345])
- Patching: adding a new array of tables at the root of a document (`items = [{ sku = "apple" }]`) no longer throws "Node not found". The entries are written as `[[items]]` sections at the end of the document. ([#346])
- Patching: when a key keeps its inline-table value under a new name (`limits = { cpu = 2 }` becomes `quota = { cpu = 2 }`), the key is renamed in place instead of throwing "Item not found in parent for replace". The same holds for a root key holding an array of inline tables, which threw "Node not found". ([#346])
- Patching: renaming a key that has no node of its own, such as an array of tables with several `[[items]]` entries or a table defined only by `[server.limits]` and `[server.ports]` headers, now renames every header instead of throwing "Node not found". ([#346])
- Patching: renaming a section header (`[[a]] # note` → `[[products]] # note`, or `[db.primary]` → `[database.primary]`) keeps its trailing comment on the header line. The comment used to stay at its old column, which moved it onto a separate indented line and dropped the blank line before the next section. ([#346])
- Patching: removing an `[[array]]` entry while editing, removing and adding keys of an inline table in a later entry now writes valid TOML. The edited value used to land several lines below its `=`. ([#346])

## [3.3.4] - 2026-11-27

### Fixed

- Patching: preserve comments after a root-level empty array when another value changes. ([#342])
- Patching: keep following values and sections correctly positioned when emptying commented nested arrays. ([#342])

## [3.3.3] - 2026-11-16

### Fixed

- Patching: correctly replace and delete tables split across dotted keys and headers, including nested inline-table paths. ([#335])
- Patching: keep nested sub-table replacements scoped to the selected array-of-tables entry and prevent table redefinition ([27a02a7]).

## [3.3.2] - 2026-10-31

### Fixed

- Patching: remove descendant table headers when replacing a dotted-key table with a primitive value, including inside array-of-tables entries. ([#333])
- Patching: preserve nested table and array-of-tables formatting when rebuilding array-of-tables entries and correctly handle appending primitive values to mixed arrays. ([#328])
- Parsing: reject dotted assignments that traverse inherited properties of date values such as `.toISOString()`. ([#332])
- Patching: reject array-of-tables headers that conflict with an implicit parent table. ([#332])
- Patching: prevent applying changes in the wrong place for nested table-array entries when removing sub-tables, resolving nested AOT paths, materialising emptied arrays, replacing values inside an entry and appending new entries. ([#329])
- Parsing: accept dotted keys that extend a sub-table path an earlier `[[array]]` entry defined with a header. ([#329])
- Patching: replacing a value two or more keys below its nearest `[table]` header no longer produces invalid TOML when a sibling header still extends the table in between. ([#329])
- Patching: removing a table no longer deletes the comment directly above the next header. ([#329])
- Patching: a new root key-value is inserted above the comment that introduces the first section, instead of between that comment and its header. ([#329])

### Changed

- Patching: emptying a dotted-key parent now leaves  an empty inline table instead of an empty table with header. ([#329])

## [3.3.1] - 2026-10-17

### Fixed

- Patching: removing one `[[table]]` entry no longer deletes the sub-tables of the other entries. ([#321])

## [3.3.0] - 2026-09-27

### Added

- Patching (lite): accept `Temporal` objects for date/time values, matching the full `patch()`. The temporal type decides the date/time kind and precision, and the source's separator and zero-offset spelling are kept. Requires `Temporal` at runtime, as `parse({ temporal: true })` does. ([#316])
- Formatting: add a `minimumTimeDecimals` option for the fractional-second digits of date/time values. It is a floor, so digits are only ever added: `07:32:00` with `minimumTimeDecimals: 3` serializes as `07:32:00.000`, a time written without seconds gains `:00` before its fraction, a value that already wrote at least as many digits is left as it is, and a floor above them pads in zeros (`07:32:00.123456` with `minimumTimeDecimals: 9` becomes `07:32:00.123456000`). `patch()` pads a value it rewrites and leaves untouched rows byte-for-byte. ([#316])

### Fixed

- Dates: an edited value is no longer rounded down to the source's fractional-digit count, which silently changed it. 750 ms written against a source of `07:32:00.5` became `09:15:30.7`, that is 700 ms. The new value now writes the digits it needs, widened to the source's width when the source declared zeros there: `.5` becomes `.75`, `.500` becomes `.750` and `.500000` becomes `.750000`, while a source of `07:32:00.123456`, whose digits were all significant, becomes `09:15:30.5` instead of keeping a width the value cannot fill. ([#316])
- Dates: preserve sub-millisecond fractional seconds. `parse()` → `stringify()` keeps every source digit (`07:32:00.123456` stays six digits), `temporal: true` returns the full precision, and patching an untouched value no longer shortens it to milliseconds. A source value and an updated value that only differ in how the fraction is spelled (`.5` against `.500`) count as equal, while an edit below the millisecond (`.123456` to `.123999`) is applied instead of being dropped. ([#316])

## [3.2.1] - 2026-09-26

### Changed

- Packaging: the main package no longer ships the lite build or a `./patch-lite` subpath. `patch-lite` is published only under the `lite` npm dist-tag, whose root export is the lite build, so the import line is unchanged for either install.

## [3.2.0] - 2026-09-26

### Added

- Packaging: Ship an edit-only `patch-lite` distribution that updates existing values while preserving comments formatting. ([#309])
- Patching: accept smol-toml date objects when patching and stringifying values. ([#309])
- Formatting: Add `escapeSequenceUpperCase` option to `TomlFormat` to control the case of generated hex escape sequences. When patching, the case is auto-detected from the first hex escape in the document. ([#309])
- Patching: keep the sign of a negative zero. Editing a value to `-0` writes it as `-0.0` instead of leaving the existing zero in place. ([#309])

### Changed

- Stringify: Improve stringification performance for inline arrays and tables that fit on one line ([#314])

### Fixed

- Patching: preserve the number formatting of edited values. Floats with an explicit zero fraction keep their decimal places (`1.0` -> `2.0`, `1.00` -> `2.00`), exponent notation is kept when the source used it (`1.0e10` -> `1.0e11`), and floats with a non-zero fraction collapse to a plain integer when their value becomes whole (`1.5` -> `2`, `1.25e10` -> `1e11`). `minimumDecimals` still forces the requested decimal places. ([#309])
- Patching: preserve underscore grouping in integer literals, counted from the right, when the value changes (`1_000_000` -> `10000` becomes `10_000`). ([#309])
- Patching: preserve hexadecimal, octal and binary integer notation (`0x`, `0o`, `0b`) and the exponent marker case (`e` vs `E`) when editing numbers. ([#309])
- Patching: fall back to a multiline literal (`'''...'''`) or a basic string when an edited literal string value cannot be written literally, instead of emitting TOML that the parser rejects. ([#309])
- Patching: keep escape sequences that are string content intact when writing basic strings. A value holding text such as `\u000c` was written back as `\u000C`, changing the value, in both `patch()` and `stringify()`. ([#309])
- Patching: escape a standalone carriage return written into a multiline basic string, instead of emitting a raw CR that the parser rejects when the document is read back. ([#309])
- Patching: keep a leading newline in an edited multiline string. ([#309])
- Patching: keep the raw form of `inf`, `nan` and `-0` when the edited value came from a document that used exponent notation. ([#309])
- Escape sequences: do not take the document's escape sequence case from escaped content such as the text `\uabcd`. ([#309])
- Patching: keep the sign of a negative NaN reliably. The sign was read through a typed array that occasionally loses it, so `patch()` or `stringify()` could write `nan` where the value was `-nan`. ([#309])

## [3.1.2] - 2026-09-22

### Changed

- Parsing: Improve performance for parsing object outside of a patching operation. Attach extra data lazily during patching (or for TomlDocument instances) instead of on every parse ([#312])
- Stringify: Improve stringification performance when no formatting options are provided ([#313])

## [3.1.1] - 2026-09-21

### Fixed

- Parsing: Cache line indexes used by getLine to avoid performance issues ([#311])

## [3.1.0] - 2026-09-13

### Added

- Build: Ship a separate unbundled, unminified development build with source maps, published under the `dev` npm dist-tag for debugging and downstream tree-shaking. 
- Formatting: add `indentWidth` for controlling generated structural indentation. ([#291])
- Formatting: add `multilineTable` and `multilineArray` for controlling generated inline container layout. ([#298])

### Fixed

- Formatting: align generated multiline inline tables and arrays with the key that owns them, so their rows and closing brackets stay in the key's column. ([#298])
- Patching: preserve the multiline layout of a nested inline array or table when its last element is removed, instead of collapsing the emptied container to one line. ([#303])
- Patching: preserve indentation for inline and nested elements, including nested multiline inline tables and arrays and mixed tab and space indentation. ([#291])
- Patching: preserve comment associations on surviving groups and entries when inserting or removing nested inline elements, including trailing comments after closing delimiters. ([#303])
- Patching: preserve whitespace around dots in dotted-keys and dotted-table titles. ([#297])

## [3.0.5] - 2026-08-30

### Changed

- Patching: remove extra validation by enforcing validity on the first pass.

### Fixed

- Parsing: allow an odd number of double quotes in single-line literal strings (`a = '"'`) ([f97d571])

## [3.0.4] - 2026-08-24

### Fixed

- Patching: Resolve additional patching roundtrip errors from fuzzing harness (3M seeds) ([#293])
- Stringify: `newLine` is now normalized and validated wherever a format is resolved ([#293])
- Patching: `TomlDocument.patch()` no longer widens TOML dates when re-applying an object read from `toJsObject` ([#293])

## [3.0.3] - 2026-08-21

### Fixed

- Stringify: Fix extra blank lines when extracting nested inline tables via `inlineTableStart` ([#281])
- Patching: Fix extra blank lines after tables emptied ([#281])
- Patching: Fix dotted-key truncation and whitespace bugs ([#282])
- Patching: Fixing 54+ patching bugs discovered with fuzzing harness (2M seeds) ([#288])
- Patching: preserve dotted-key formatting when appending array-of-tables entries after nested sub-tables ([#289])
- Patching: reorder dotted-key members inside array-of-tables entries when `updateOrder` is enabled ([#290])
- Patching: fix `updateOrder` handling for dotted keys and inline-table members while preserving comments ([#292])

### Changed
- Improve stringification performance ([#280])

## [3.0.2] - 2026-08-09

### Fixed

- Patching: add an element to an inline array of tables (`xs = [{ ... }]`) as an inline element rather than emitting a `[[xs]]` section alongside it, which defined the key twice. ([#267])
- Patching: match a sibling's inner trailing comma when adding an inline table to an array, instead of taking it from the array's own separator (`{ z = 0, }` beside `{ a = 1 }`). ([#267])
- Patching: match sibling bracket spacing when adding an inline table to an inline array (`{ z = 0 }` beside `{ a = 1 }`). ([#270])
- Patching: keep an implicit parent table as an empty header when its last child is removed (`[a.b]` → `{ a: {} }` now produces `[a]` instead of an empty document). Covers both table (`[a.b]`) and array-of-tables (`[[a.b]]`) cases. ([#270])
- Patching: pair renames one target each, so collapsing several equal-valued keys onto one no longer emits a key with an empty name. Keys sharing a value are matched in order, keeping their comments, and only the leftovers become removes or adds. ([#269])
- Patching: rename a `[table]` section key instead of throwing. The rename path read the key node directly, which only works for a key-value — a section wraps it in a `TableKey`. ([#269])
- Patching: rename a segment of a dotted section key (e.g. `[a.b]` → `[x.b]`, `[a.b]` → `[a.y]`, `[a.b.c]` → `[a.x.c]`) instead of throwing. The Rename handler now falls back to key-prefix search and handles segment-count mismatches when the target is rendered as a plain nested key. ([#269])
- Patching: avoid extra blank line when the first array-of-tables entry is converted to a table in-place during implicit parent materialisation. ([#271])
- Stringify: prevent float-to-bigint type change on round-trip. Whole-number values exceeding `Number.MAX_SAFE_INTEGER` (e.g. `743000000000000000` from TOML `743e+15`) are now always emitted with a decimal point so they stay as `number` on re-parse instead of being promoted to `bigint`. ([#273])
- Patching: modifying nested dotted-key values that change from a table to a primitive (e.g. `a.b.c = 1` → `a.b = 42` under `[a.b]`) no longer emits conflicting inline tables or misplaces the value. ([#274])
- Patching: adding a key to a nested table array element (e.g. `[[a.b]]`) no longer throws "Incompatible child type 'InlineItem'". ([#274])
- Patching: Move entire AOT entry + owned comments as a unit during reorder so comments follow their entries when updateOrder is enabled.
- Patching: tighten empty single-line inline tables and propagate to parent containers  ([#276])
- Patching: unwrap InlineArrayItem when inserting into nested inline array ([#276])
- Patching: adjust commented out kv behavior to match expected behavior of comment ownership rules ([#277])
- Patching: ensure inline container tightening for deletions ([#278])

## [3.0.1] - 2026-08-03

### Fixed

- Parsing: reject surrogates in `\UXXXXXXXX` escapes. ([#261])
- Stringify/Patching: reject unpaired surrogates in string values and keys instead of emitting invalid UTF-8. ([#261])
- Patching: indent a new first element of a multi-line array to match its sibling rows instead of the opening bracket. ([#263])
- Patching: give each element its own row when inserting more than one into the same multi-line array in a single patch. ([#264])
- Patching: drop an array element's comment with it when the array is the value of a multi-line inline table key. ([#264])
- Patching: reclaim a removed section's blank separator, so deleting sections no longer accumulates blank lines. ([#265])
- Patching: stop reading the removal of a key whose value matches an untouched sibling as a rename onto that sibling, which emitted the key twice and produced invalid TOML. ([#262])
- Patching: remove an array-of-tables key entirely when it is deleted, instead of bringing it back as `key = []`. ([#266])
- Patching: re-materialise an emptied nested array-of-tables as `a.b = []` rather than a root key quoted `"a.b"`. ([#266])

## [3.0.0] - 2026-07-29

### Changed

- **BREAKING**: Raise minimum supported Node.js version from `>=14` to `>=16`.
- Patching: introducing explicit comment ownership. Comments describing a key, table, array-of-tables entry or an element inside a multi-line array or inline table now travel with it when removed or reordered via `patch()`, instead of being left behind to describe whatever ends up in that spot. See [docs/CommentOwnership.md](docs/CommentOwnership.md). ([#259])
- Improve stringification performance ([0e66e68])

### Added

- TomlDocument: New `parseDocument` function that parses a TOML string into a `TomlDocument`
- Patching: New `updateOrder` option in `TomlFormat`. When `true`, `patch()` reorders root key-values, section blocks and table-body rows to match the JS object's key order, carrying each entry's comments along. Off by default. Shapes not yet reordered are left in place and reported via `console.warn`. ([#260])

### Fixed

- Patching: Ensure all elements of nested tables are preserved when using `inlineTableStart` is 2 or higher. ([#253])
- Patching: prevent whitespace errors when swaping keys between tables.
- Patching: handle BigInt values in documents without throwing. ([#255])
- Patching: handle commented multiline arrays correctly when adding keys or emptying them. ([#255])
- Patching: fix wrong section nesting when replacing a table with a primitive value. ([#255])
- Patching: preserve key with inline empty array when emptying an array-of-tables. ([#255])
- Patching: fix `Node not found` errors on structural type replacements like nested table-to-primitive and AOT-to-primitive. ([#255])
- Patching: fix remaining structural type replacement bugs — offset corruption when removing multiple sibling tables/AOTs, outer key loss when replacing a table/AOT with an inline object, and errors converting an array-of-tables to a plain array.
- Patching: preserve `+nan` / `-nan` sign through parse and round-trip. ([#255])
- Patching: keep a regenerated root key at root level when a section header survives alongside it — emptying an array-of-tables appended the key past the header, which silently reparented it into that section. ([#260])

## [2.1.0] - 2026-07-21

### Added

- Parsing: New `temporal` option in `ParseOptions`. When `true`, TOML date/time values are returned as [Temporal](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Temporal) objects (`Temporal.PlainDate`, `Temporal.PlainTime`, `Temporal.PlainDateTime`, `Temporal.ZonedDateTime`) instead of custom `Date` subclasses.
- Stringify: Auto-detect Temporal objects in the input JS and serialize them to the correct TOML date/time type. Note that `ZonedDateTime` with IANA timezone annotations will throws an error (TOML only supports numerical offsets).

## [2.0.1] - 2026-07-19

### Fixed
- Patching: prevent error during implicit intermediate key/table removal for dotted table keys


## [2.0.0] - 2026-05-31

### Changed

- Build: Update TypeScript `target` and `lib` to `es2025`.
- **BREAKING**: Raise minimum supported Node.js version from `>=12` to `>=14`.

## [1.3.0] - 2026-05-10

### Added

- Formatting: Add `leadingBom` option to `TomlFormat` to preserve or add UTF-8 BOM (byte order mark) on output. This option is auto-detected from input strings and maintained through patch, stringify, and document update operations ([#198]).

## [1.2.2] - 2026-05-08

### Fixed

- Parsing: Strip leading UTF-8 BOM (byte order mark) from input strings and byte buffers ([#189]).
- Parsing: Reject disallowed control characters in bare tokens ([#189]).
- Parsing: Reject Arabic numerals and other Unicode digits in decimal integers ([#187]).

## [1.2.1] - 2026-05-05

### Fixed

- Patching: Correctly append to nested AOT (array of tables) ([#176]).
- Patching: Fixed `findByPath` scanning in AOT scope to continue looking at sibling entries after a partial prefix match fails ([#176]).
- Patching: Support replacement of a entire table section with a primitive value ([#176]).

## [1.2.0] - 2026-04-29

### Added

- Patching: Preserve trailing comments alignement when element of a row changes width ([#165]).

### Fixed

- Patching: New root-level key-values are now inserted at the top within the implicit root table scope (before the first `[table]` or `[[array]]` header) instead of being appended at the end of the document ([#171]).
- Patching: Ensure deleting last key of inline-table is done cleanly ([#164]).
- Patching: Preserving trailing comments on inline tables when deleting keys ([#164]).
- Patching: Support nested multiline inline-table patching inside arrays ([#164]).

## [1.1.1] - 2026-04-20

### Fixed

- Patching: Preserve inline comment alignment when patching existing TOML date values with regular JavaScript `Date` objects.

## [1.1.0] - 2026-04-15

### Added
- Patching: Preserve preferred escape sequence representation in basic strings ([#131])
- Parsing: Add support for raw UTF-8 bytes (`Uint8Array`/`Buffer`) as input for `parse()` and `TomlDocument` ([#153]).
- Parsing: Add parsing options for `integersAsBigInt` modes (`'asNeeded'`, `true`, `false`) with `'asNeeded'` as default ([#153]).
- Formatting: Add `minimumDecimals` option to `TomlFormat` to control float decimal padding during serialization ([#153]).
- Parsing: Add support for rejection of invalid UTF-8 encoding as specified in `toml-test` ([#153]).

### Fixed
- Patching: Editing a multiline basic string that uses a line ending backslash now preserves the original line-break structure and indentation. When the new value cannot be faithfully represented with a line ending backslash (e.g., values with leading or trailing whitespace), the format falls back to a regular multiline basic string to preserve content integrity ([#131]).
- Parsing: Preserve full integer precision by returning `BigInt` for values outside the JS safe integer range. Fallback to `Number` when integer cannot be parsed as a `BigInt` ([#153] & [#158]).
- Patching: Fixed mixed line endings bugs ([#131]).
- Date formatting: Ensure UTC year output is zero-padded to 4 digits for RFC3339 compliance ([#153]).
- Encoding: Fix encoding issue with DEL control character ([#153] & [#131]).

## [1.0.7] - 2026-04-08

### Fixed
- Stringifying: `undefined` values in objects are now silently ignored, matching `JSON.stringify` behavior ([#148]).
- Patching: Setting a key to `undefined` now correctly removes it, including in nested tables and inline tables ([#148]).
- Patching: Deleting a key from an inline table nested inside an inline array (e.g. `items = [{ name = "x", color = "y" }]`) now works correctly ([#148]).

## [1.0.6] - 2026-04-06

### Fixed
- Patching: Support patching multiline inline tables ([#127]).
- Styling: Respect `inlineTableStart` inside Table Arrays (ie. Array of Tables) ([#144]).

## [1.0.5] - 2026-03-17

### Fixed
- Patching: Adding keys to nested inline tables (e.g. `config = { server = { host = "localhost" } }`) now works correctly

### Changed
- Remove circular dependency between `toml-format` and `generate` modules ([#118])
- Reduce bundle size by deduplicating internal parsing and date-formatting helpers, implementing schema-based validation and shortening error messages ([#122])
- Improve internal representation handling for faster write performance (~3–4% speedup in benchmarks) by fixing inconsistencies in how positions are tracked internally ([#125])

## [1.0.2] - 2026-02-14

### Changed
- Improve stringification performance ([#106])

## [1.0.1] - 2026-02-14

### Changed
- Improve parsing and conversion performance ([#105])
- Better benchmarking ([#104])
  - Migrate benchmarks from CommonJS to ESM modules
  - Improve benchmark output with colored tables and formatted results
  - Support benchmarking multiple package versions with automatic caching (`--versions`)
  - Add CLI filters for benchmarks (`--package`, `--file`, `--example`)

### Added
- Profiling support via `npm run profile` ([#105])

## [1.0.0] - 2026-02-12

### Changed
- **BREAKING**: Migrate to ESM-only distribution, removing CommonJS and UMD builds ([#100])
  - Package.json now declares `"type": "module"` and uses a modern `exports` field
  - Single ESM build: `dist/toml-patch.js`
  - Removed: `dist/toml-patch.cjs.min.js`, `dist/toml-patch.umd.min.js`, and all source maps
  - Package size reduced by 90%
  - Node.js 22.12.0+/23.3.0+ can directly `require()` this ESM package
  - Users on older Node.js versions should use dynamic `import()` or stay on v0.x


## [0.7.0] - 2026-02-08

### Fixed
- Per official [toml-test](https://github.com/toml-lang/toml-test), return error for invalid TOML inputs (keys, strings, inline tables, tables, date/time, control characters, and newline handling) except for encoding issues ([#94]).

## [0.6.0] - 2026-02-01

### Added
- TOML v1.1 support

## [0.5.2] - 2026-01-19

### Fixed 
- Remove circular reference warning ([#90])

## [0.5.1] - 2026-01-18

### Added
- Add CHANGELOG.md

### Fixed
- Fix multiline string handling when patching ([#87])
- Fix LocalTime timezone parsing issue (2dea07ffd8377ad2aa30678e7025dcbe6753a8e9)

## [0.5.0] - 2025-12-26

### Added
- Add `truncateZeroTimeInDates` formatting option for date serialization ([#86])

### Changed
- Update dependency dedent to v1.7.1

## [0.4.1] - 2025-12-25

### Added
- Introduce `TomlDocument` class ([#66])
- Add `TomlFormat` class ([#77])
- Better Inline vs Multiline Tables formatting ([#79])
- Handle TOML date formats when patching ([#82])

### Fixed
- Dates will now preserve their formatting when patched

### Changed
- Updated submodules/toml-test digest to b54f9ff
- Update actions/checkout action to v6
- Update actions/upload-artifact action to v6
- Updated Node.js to v24
- Updated glob to v13
- Updated rimraf to v6.1.2
- Updated js-yaml to v4.1.1
- Updated ts-jest to v29.4.6
- Updated rollup-plugin-dts to v6.3.0
- Skipped rollup v4.53.0 due to upstream issues

## [0.3.8] - 2025-10-25

### Fixed
- Add roundtrip tests and fix related issues ([#64])
  - Ensure trailing end-of-line (EOL) preservation at the end-of-file (ie. if the original TOML doesn't have any EOL at EOF, don't add one and if there's more than one include them)
  - Fix issues with float values (`Infinity`, `-Infinity`, `NaN`, `-0`)
  - Fix the regular expression for bare TOML keys ensuring correct quoted keys interpretation (`"tater.man"` != `tater.man`)
  - Fix nested inline tables issues
  - Fix ghost offset when TOML has no top-level key/value pairs
- Fix regex for newline matching

### Security
- Add Socket Free Firewall ([#53])

### Changed
- Updated submodules/toml-test digest to 1d35870
- Update actions/upload-artifact action to v5
- Updated rollup to versions up to v4.52.5
- Updated TypeScript to v5.9.3
- Updated ts-jest to v29.4.5
- Updated jest monorepo to v30
- Updated dedent to v1.7.0
- Updated js-yaml to v4
- Updated @rollup/plugin-typescript to v12.3.0
- Updated actions/setup-node to v6
- Updated socketdev/action to v1.2.0

### Other
- Expand benchmarks ([#61])

## [0.3.7] - 2025-08-20

### Added
- Package is now available on jsr.io: https://jsr.io/@decimalturn/toml-patch

### Changed
- Documentation and package description update

## [0.3.3] - 2025-05-10

### Fixed
- Handle key-value vs inline-item mixup ([#4])

## [0.3.2] - 2025-04-13

### Fixed
- Fix replacement from Inline-Table to String Value ([#3])

## [0.3.1] - 2025-04-12

### Fixed
- Fix inline-table element deletion ([#1])
- Fix inline-table edition ([#2])

## [0.3.0] - 2025-04-12

This first forked version from [timhall/toml-patch](https://github.com/timhall/toml-patch):

### Added
- Now available from npm: https://www.npmjs.com/package/@decimalturn/toml-patch

### Fixed
- Fix [timhall/toml-patch#27](https://github.com/timhall/toml-patch/issues/27)
- Fix [timhall/toml-patch#25](https://github.com/timhall/toml-patch/issues/25)
- Fix [timhall/toml-patch#10](https://github.com/timhall/toml-patch/issues/10)

### Changed
- Updates dependencies
- Ensures all latest spec tests from https://github.com/iarna/toml-spec-tests are passing (1880b1a)


[#1]: https://github.com/DecimalTurn/toml-patch/pull/1
[#2]: https://github.com/DecimalTurn/toml-patch/pull/2
[#3]: https://github.com/DecimalTurn/toml-patch/pull/3
[#4]: https://github.com/DecimalTurn/toml-patch/pull/4
[#53]: https://github.com/DecimalTurn/toml-patch/pull/53
[#61]: https://github.com/DecimalTurn/toml-patch/pull/61
[#64]: https://github.com/DecimalTurn/toml-patch/pull/64
[#66]: https://github.com/DecimalTurn/toml-patch/pull/66
[#77]: https://github.com/DecimalTurn/toml-patch/pull/77
[#79]: https://github.com/DecimalTurn/toml-patch/pull/79
[#82]: https://github.com/DecimalTurn/toml-patch/pull/82
[#86]: https://github.com/DecimalTurn/toml-patch/pull/86
[#87]: https://github.com/DecimalTurn/toml-patch/pull/87
[#90]: https://github.com/DecimalTurn/toml-patch/pull/90
[#94]: https://github.com/DecimalTurn/toml-patch/pull/94
[#100]: https://github.com/DecimalTurn/toml-patch/pull/100
[#104]: https://github.com/DecimalTurn/toml-patch/pull/104
[#105]: https://github.com/DecimalTurn/toml-patch/pull/105
[#106]: https://github.com/DecimalTurn/toml-patch/pull/106
[#118]: https://github.com/DecimalTurn/toml-patch/pull/118
[#122]: https://github.com/DecimalTurn/toml-patch/pull/122
[#125]: https://github.com/DecimalTurn/toml-patch/pull/125
[#127]: https://github.com/DecimalTurn/toml-patch/pull/127
[#131]: https://github.com/DecimalTurn/toml-patch/pull/131
[#144]: https://github.com/DecimalTurn/toml-patch/pull/144
[#148]: https://github.com/DecimalTurn/toml-patch/pull/148
[#153]: https://github.com/DecimalTurn/toml-patch/pull/153
[#158]: https://github.com/DecimalTurn/toml-patch/pull/158
[#164]: https://github.com/DecimalTurn/toml-patch/pull/164
[#165]: https://github.com/DecimalTurn/toml-patch/pull/165
[#176]: https://github.com/DecimalTurn/toml-patch/pull/176
[#187]: https://github.com/DecimalTurn/toml-patch/pull/187
[#189]: https://github.com/DecimalTurn/toml-patch/pull/189
[#198]: https://github.com/DecimalTurn/toml-patch/pull/198
[#255]: https://github.com/DecimalTurn/toml-patch/pull/255
[#253]: https://github.com/DecimalTurn/toml-patch/pull/253
[#259]: https://github.com/DecimalTurn/toml-patch/pull/259
[#260]: https://github.com/DecimalTurn/toml-patch/pull/260
[#261]: https://github.com/DecimalTurn/toml-patch/pull/261
[#262]: https://github.com/DecimalTurn/toml-patch/issues/262
[#263]: https://github.com/DecimalTurn/toml-patch/pull/263
[#264]: https://github.com/DecimalTurn/toml-patch/pull/264
[#265]: https://github.com/DecimalTurn/toml-patch/pull/265
[#266]: https://github.com/DecimalTurn/toml-patch/pull/266
[#267]: https://github.com/DecimalTurn/toml-patch/pull/267
[#269]: https://github.com/DecimalTurn/toml-patch/pull/269
[#270]: https://github.com/DecimalTurn/toml-patch/pull/270
[#271]: https://github.com/DecimalTurn/toml-patch/pull/271
[#273]: https://github.com/DecimalTurn/toml-patch/pull/273
[#274]: https://github.com/DecimalTurn/toml-patch/pull/274
[#276]: https://github.com/DecimalTurn/toml-patch/pull/276
[#277]: https://github.com/DecimalTurn/toml-patch/pull/277
[#278]: https://github.com/DecimalTurn/toml-patch/pull/278
[#280]: https://github.com/DecimalTurn/toml-patch/pull/280
[#281]: https://github.com/DecimalTurn/toml-patch/pull/281
[#282]: https://github.com/DecimalTurn/toml-patch/pull/282
[#288]: https://github.com/DecimalTurn/toml-patch/pull/288
[#289]: https://github.com/DecimalTurn/toml-patch/pull/289
[#290]: https://github.com/DecimalTurn/toml-patch/pull/290
[#291]: https://github.com/DecimalTurn/toml-patch/pull/291
[#292]: https://github.com/DecimalTurn/toml-patch/pull/292
[#293]: https://github.com/DecimalTurn/toml-patch/pull/293
[#297]: https://github.com/DecimalTurn/toml-patch/pull/297
[#298]: https://github.com/DecimalTurn/toml-patch/pull/298
[#303]: https://github.com/DecimalTurn/toml-patch/pull/303
[#309]: https://github.com/DecimalTurn/toml-patch/pull/309
[#311]: https://github.com/DecimalTurn/toml-patch/pull/311
[#312]: https://github.com/DecimalTurn/toml-patch/pull/312
[#313]: https://github.com/DecimalTurn/toml-patch/pull/313
[#314]: https://github.com/DecimalTurn/toml-patch/pull/314
[#316]: https://github.com/DecimalTurn/toml-patch/pull/316
[#321]: https://github.com/DecimalTurn/toml-patch/pull/321
[#328]: https://github.com/DecimalTurn/toml-patch/pull/328
[#329]: https://github.com/DecimalTurn/toml-patch/pull/329
[#332]: https://github.com/DecimalTurn/toml-patch/pull/332
[#333]: https://github.com/DecimalTurn/toml-patch/pull/333
[#335]: https://github.com/DecimalTurn/toml-patch/issues/335
[#341]: https://github.com/DecimalTurn/toml-patch/pull/341
[#342]: https://github.com/DecimalTurn/toml-patch/issues/342
[#344]: https://github.com/DecimalTurn/toml-patch/pull/344
[#345]: https://github.com/DecimalTurn/toml-patch/pull/345
[#346]: https://github.com/DecimalTurn/toml-patch/pull/346
[#349]: https://github.com/DecimalTurn/toml-patch/pull/349
[#350]: https://github.com/DecimalTurn/toml-patch/issues/350
[#351]: https://github.com/DecimalTurn/toml-patch/pull/351
[#354]: https://github.com/DecimalTurn/toml-patch/pull/354
[#355]: https://github.com/DecimalTurn/toml-patch/pull/355
[#357]: https://github.com/DecimalTurn/toml-patch/pull/357
[#358]: https://github.com/DecimalTurn/toml-patch/pull/358
[#359]: https://github.com/DecimalTurn/toml-patch/issues/359
[#360]: https://github.com/DecimalTurn/toml-patch/pull/360
[#362]: https://github.com/DecimalTurn/toml-patch/pull/362
[#364]: https://github.com/DecimalTurn/toml-patch/issues/364
[#366]: https://github.com/DecimalTurn/toml-patch/pull/366
[#368]: https://github.com/DecimalTurn/toml-patch/issues/368
[#369]: https://github.com/DecimalTurn/toml-patch/issues/369
[#372]: https://github.com/DecimalTurn/toml-patch/issues/372
[0e66e68]: https://github.com/DecimalTurn/toml-patch/commit/0e66e68cbf42a07bc44445e46c3ea7bea97f95c1
[f97d571]: https://github.com/DecimalTurn/toml-patch/commit/f97d57194952b6603f0fcd686c32d3ae52a2c903
[27a02a7]: https://github.com/DecimalTurn/toml-patch/commit/27a02a746533d82026fe6f1fb6771f8e1ba5ac27