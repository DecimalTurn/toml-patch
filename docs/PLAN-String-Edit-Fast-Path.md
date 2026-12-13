# Conservative String-Edit Fast Path

## Goal

Improve `patch()` performance for common value-only edits by writing the changed
values directly into the original TOML source. Keep the existing CST-based
serializer as the fallback and preserve exact output behavior.

This plan focuses on patch performance. Reducing the overall codebase size is
out of scope.

## Current implementation

`patch()` parses the input and attaches original source ranges to CST nodes.
`toTOMLCursor()` already copies source slices for clean subtrees, but still walks
the patched CST and handles dirty-node placement, comments, whitespace and
formatting. The final output also passes through inline-comment alignment.

The proposed fast path uses the source ranges as edit locations and bypasses
that output traversal when the patch is demonstrably limited to isolated scalar
replacements.

## Proposed approach

After diffing, capture the original source range for each eligible value edit.
After the regular patch mutation has formatted the replacement value, collect
its final TOML text. If every change meets the fast-path conditions, write the
replacements into the original source in one forward pass:

1. Sort edits by source offset.
2. Append unchanged source up to each edit.
3. Append the formatted replacement text.
4. Append the remaining source.

This handles replacements of different lengths without recalculating CST
positions. If the patch cannot be proven safe, use the existing serializer
without changing behavior.

## Initial eligibility conditions

The first implementation should be deliberately narrow:

- There is at least one change and every change is an `Edit`.
- Each edit resolves to an existing key-value pair on both sides.
- Both old and new values are supported scalar CST nodes.
- The edit does not truncate or otherwise change the key.
- Each old value has a valid source range whose source slice matches its
  original TOML representation.
- Each replacement has a valid scalar representation with no physical line
  endings.
- Source ranges are unique, non-overlapping and within the original source.
- The source has uniform line endings matching the resolved output format.
- The existing trailing-newline count matches the resolved format.
- The source contains no `#` character. This intentionally conservative check
  avoids the separate comment-alignment behavior; strings containing `#` may
  cause a safe patch to fall back.

Any failed condition selects the existing CST serializer. Structural changes,
reordering, comments, mixed line endings, multiline replacement values and
format requests that change document-level line endings remain on the fallback
path initially.

The outer `patch()` wrapper remains responsible for BOM handling. This keeps
source offsets relative to the BOM-stripped input, as they are today.

## Correctness and testing

Add focused tests for:

- One and multiple scalar replacements.
- Shorter and longer replacements.
- Nested table values.
- Preserved string, number and date/time formatting.
- Exact retention of unrelated source text and whitespace.
- Fallback for additions, removals, moves and type/structure changes.
- Fallback for comments, mixed or mismatched line endings, trailing-newline
  changes and replacements containing physical newlines.
- BOM handling through the public `patch()` entry point.

For eligible examples, assert the exact TOML output and that parsing it yields
the requested value. For ineligible cases, verify existing output behavior.
Compare fast-path output byte-for-byte against the existing serializer in
tests or a differential test harness before relying on the shortcut.

Run the focused patch tests, then the full test, typecheck, lint, build and spec
suites. Run fuzz tests with their existing fast-fail workflow.

## Performance validation

Measure before and after with the existing patch benchmark harness. Prioritize
the existing in-place scalar edit and large-document unrelated-scalar edit
fixtures. Use CPU profiles to confirm that output traversal and serialization
are meaningful costs, and that the fast path improves end-to-end `patch()`
throughput rather than only an isolated string-writing microbenchmark.

Retain the fast path only if it improves representative patch workloads without
regressions outside measurement noise. No performance target is assumed until
the baseline is measured.

## Deferred work

If measurements support expanding the fast path, consider comment-aware edits,
additional inline-container cases and further line-ending policies separately.
Do not broaden eligibility by weakening exact-output checks or bypassing the
existing fallback.
