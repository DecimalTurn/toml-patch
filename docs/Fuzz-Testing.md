# Fuzz Testing for Patching

## The idea

The `patch` function has a hard guarantee to uphold: apply an edit to a TOML
document while preserving its comments, whitespace and formatting. But while those are nice to keep, the crucial part remains to make sure that we don't mangle the data as this is what actually matters in the end.

So, there's clearly a need to harden the patch function and a good way to discover bugs remain fuzzing: we *generate* TOML documents and
mutations at random, apply `patch`, and check that the result round-trips
correctly (see `src/__tests__/fuzz-patch.ts` and its `randomizer.ts`).

## The method

1. **Generate** a random TOML document and a random set of mutations (add key,
   delete key, change value, change type, add/remove array item, etc.).
2. **Apply** `patch(src, mutatedObj)` and verify the output re-parses to the
   expected object and preserves the source's comments and formatting.
3. When a seed fails, **distil** the failure into the smallest readable TOML +
   mutation that still reproduces the bug (see the distillation process below),
   and add it as a test marked `.fails`.
4. **Confirm** the distilled test fails in the same way as the original seed.
5. **Fix** the bug associated with that test.
6. **Run** the test to make sure it now passes, *and* re-run the specific seed
   to confirm the seed passes too.

Once every failing seed in a window is fixed and each previously-failing seed
re-runs clean, the window is done — there is no need to re-sweep the *entire*
range a second time. For variant 1, check just the previously failing seeds
with `scripts/fuzz-run1.ts --seed <N> --to <N>`. For variants 5 and 7, use
`scripts/fuzz-run5.ts` or `scripts/fuzz-run7.ts` the same way. A fresh full sweep only matters
when you change core logic and want a broad regression signal.

## Terminology

- **Fixture generator:** Creates the starting TOML document for a fuzz case,
  such as `generateDefaultSource` or `generateAotSource`. It does not apply
  mutations or verify the patched result.
- **Suite variant:** One of the numbered suites `fuzz1` through `fuzz10`. A
  variant combines fixture generation with its mutation, formatting and
  comparison policies, and has a range runner such as `scripts/fuzz-run5.ts`.
- **Composable profile:** A named `FuzzConfig` preset such as `aot-format`.
  Profiles compose a fixture generator and other policies for the shared
  `runFuzz` harness; they are distinct from the numbered suite variants.
- **Fuzz case:** One execution of a suite variant or composable profile for a
  particular seed.

The word **fuzzer** can refer either to the fixture generator or to the whole
fuzzing process, so this guide uses the more specific terms above.

## Fuzz suite variants

The numbered suites are complementary layers, not strictly cumulative
versions. Variant 1 is the original general harness. Variants 2, 3 and 4 reuse the general harness in
`src/__tests__/fuzz-patch.ts` and change the generated source, mutations or
format options. Variant 5 uses its own structure-first generator because the
general randomizer rarely creates the AOT ownership layouts it targets.

Each variant defines how many mutations a seed applies: three for variants 1
through 4 and 7, one for variants 5 and 6. Variant 8 replaces the whole
document once per seed. The runners and `pnpm run fuzzN`
use that count, so a seed number and a variant number identify one run. Pass
`--mutations N` to a runner only to override it while investigating a seed.

### Variant 1: general patch fuzzing

- **Implementation:** `src/__tests__/fuzz-patch1.ts`, backed by
  `src/__tests__/fuzz-patch.ts`
- **Runner:** `scripts/fuzz-run1.ts`, `pnpm run fuzz1`
- **Purpose:** Establish the broad baseline. It generates deterministic TOML
  with the shared randomizer, applies random additions deletions value changes
  type changes and array mutations, then checks that the patched output parses
  back to the mutated object.
- **Why it exists:** This is the general regression net and the source of the
  shared mutation and comparison helpers used by variants 2 through 4.

### Variant 2: spaced dotted keys

- **Implementation:** `src/__tests__/fuzz-patch2.ts`
- **Runner:** `scripts/fuzz-run2.ts`, `pnpm run fuzz2`
- **Purpose:** Reuses the baseline corpus but inserts whitespace around
  tokenizer-recognized dotted-key separators, such as `a . b = 1` and
  `[a . b]`.
- **Why it exists:** Dotted-key whitespace is syntactically insignificant but
  structurally important to a formatting-preserving patcher. The variant
  catches code that assumes compact `a.b` spelling or mistakes dots inside
  quoted keys strings dates or comments for separators.

### Variant 3: indentation and multiline layout

- **Implementation:** `src/__tests__/fuzz-patch3.ts`
- **Runner:** `scripts/fuzz-run3.ts`, `pnpm run fuzz3`
- **Purpose:** Reuses the baseline corpus while randomizing indentation width
  and multiline table or array formatting.
- **Why it exists:** The baseline mostly exercises compact output. This
  variant targets row alignment closing delimiters generated indentation and
  edits that move content across multiline containers.

### Variant 4: date precision and full formatting options

- **Implementation:** `src/__tests__/fuzz-patch4.ts`
- **Runner:** `scripts/fuzz-run4.ts`, `pnpm run fuzz4`
- **Purpose:** Rewrites source fractions to one or two digits, generates
  replacement dates with random milliseconds and enables the format options
  omitted by earlier variants, including `minimumTimeDecimals` and
  `escapeSequenceUpperCase`.
- **Why it exists:** Earlier mutations commonly used whole-second dates or
  source fractions wide enough to hide precision loss. Variant 4 creates the
  narrower-source and sub-second-replacement combination that exposes date
  truncation, then compares dates by instant rather than by spelling.
- **Coverage boundary:** It keeps the general random document generator. It
  does not deliberately create specialized AOT ownership topologies.

### Variant 5: structure-first AOT fuzzing

- **Implementation:** `src/__tests__/fuzz-patch5.ts`
- **Runner:** `scripts/fuzz-run5.ts`, `pnpm run fuzz5`
- **Purpose:** Builds TOML from an abstract AOT model instead of relying on the
  general randomizer. It varies AOT family count parent-key depth entry count
  entry-owned sub-tables nested AOTs and unrelated sections between entries.
  The first mutation rotates by seed across removing an AOT entry, inserting a
  flat object entry, appending a non-object value, and editing an existing
  scalar. Later mutations choose between removing an entry, inserting an
  object entry and editing a scalar.
- **Why it exists:** The general randomizer can produce AOT nodes but rarely
  produces repeated entries with document-level sub-tables scoped to each
  entry. That missing shape allowed the AOT sub-table deletion bug to escape
  broad fuzz sweeps.
- **Coverage boundary:** Variant 5 is intentionally AOT-focused. It currently
  does not provide variant 4's date precision and full format randomization.
  It applies one mutation per seed. Every four consecutive seeds cover all
  four mutation classes, while keeping failures easy to reproduce. Variant 7
  runs the same generator with three mutations per seed. It does not generate dotted-key assignments
  or inline tables, delete arbitrary table properties, or replace a table
  property with a scalar. Those are the key shapes and operations in
  [issue #335](https://github.com/DecimalTurn/toml-patch/issues/335).
- **Latest clean sweep:** On 2026-11-14, seeds 0 through 100,000 inclusive
  (100,001 seeds, one mutation per seed, `--fast-fail`) completed with zero
  failures.

### Variant 6: deletion and structural replacement fuzzing

- **Implementation:** `src/__tests__/fuzz-patch6.ts`
- **Runner:** `scripts/fuzz-run6.ts`, `pnpm run fuzz6`
- **Purpose:** Generates block tables with dotted-key assignments, tables with
  nested AOT descendants, and inline tables with overlapping dotted paths. The
  seed rotates among replacing a header-defined table with a scalar, deleting
  a table that owns an AOT descendant, and replacing a nested inline-table
  path.
- **Why it exists:** These source shapes and edits target the failures reported
  in [issue #335](https://github.com/DecimalTurn/toml-patch/issues/335), which
  the AOT-only generator in variant 5 cannot produce.
- **Reproducing the three targeted cases:** Seeds 0, 1 and 2 select each case
  once. Use `--to 2` to run all three without stopping at the first failure.
- **Coverage boundary:** Variant 6 focuses on structural deletion and
  replacement cases. A clean run is evidence only for the generated source
  shapes and mutations, not a proof that every structural edit is correct.
- **Latest clean sweep:** On 2026-11-14, seeds 0 through 100,000 inclusive
  (100,001 seeds, one mutation per seed) passed after rebasing onto `fix-335`.

### Variant 7: combined structure-first AOT edits

- **Implementation:** `src/__tests__/fuzz-patch7.ts`
- **Runner:** `scripts/fuzz-run7.ts`, `pnpm run fuzz7`
- **Purpose:** Runs variant 5's generator and mutation rotation with three
  mutations per seed. For the same seed, the source and the first three
  mutations match variant 5 run with three mutations.
- **Why it exists:** Most AOT bugs only appear when edits combine, such as
  removing one entry and inserting another in the same array. Over seeds 0
  through 3,499, variant 5 finds no failures with one mutation per seed, while
  three mutations find four.
- **Coverage boundary:** The same as variant 5. A failure is harder to
  attribute to one edit; distill it before investigating.

### Variant 8: whole-document replacement with Faker data

- **Implementation:** `src/__tests__/fuzz-patch8.ts`
- **Runner:** `scripts/fuzz-run8.ts`, `pnpm run fuzz8`
- **Purpose:** Generates two unrelated documents `a` and `b` with
  [Faker](https://fakerjs.dev/), writes `a` with `stringify()` and patches it
  with `b`. The usual checks apply: the patched output must parse back to `b`,
  and smol-toml must read it the same way.
- **Why it exists:** The other variants apply a few targeted edits to one
  document. Patching with a second, unrelated document makes one patch add,
  remove, replace and retype values across the whole document, much like a
  caller who rebuilds their data from scratch. Both documents draw their keys
  from one small pool per seed, so they share enough keys for the diff to pair
  values rather than replace everything. A pool sometimes includes a key that
  needs quoting, such as `a.b` or `first name`.
- **Values:** strings (names, emails, sentences, multiline lines, random
  characters, empty), integers, floats, booleans, dates, nested tables, arrays
  of scalars, mixed arrays, arrays of tables and nested arrays, up to four
  levels deep. Both documents are read back from `stringify()` output, so they
  only hold values TOML can represent. A document that `stringify()` cannot
  write and read back fails the seed with status `error`.
- **Coverage boundary:** The source is always `stringify()` output, so it has
  no comments and only the default layout. A failure involves the whole
  document; reduce it before investigating. Seeds are deterministic: Faker is
  seeded per run and uses a fixed reference date.

### Patch-lite fuzzing

- **Implementation:** `src/__tests__/fuzz-patch-lite.ts`
- **Runner:** `src/__tests__/fuzz-patch-lite.ts` and
  `src/__tests__/patch-lite.fuzz.test.ts`
- **Purpose:** Exercises the separate `patch-lite` contract. It edits existing
  scalar and date leaves with hostile values and verifies round trips. A
  companion rejection pass checks that unsupported structural changes raise
  `PatchLiteError` rather than partially modifying the document.
- **Why it exists:** `patch-lite` intentionally supports a narrower operation
  set than full `patch()`, so its valid edits and expected failures need a
  separate oracle and mutation policy.

### Choosing a variant

Use variant 1 for broad general coverage, variant 2 for dotted-key spacing,
variant 3 for layout and multiline behavior, variant 4 for date and format
precision, variant 5 for AOT ownership boundaries, variant 6 for structural
deletion and replacement, variant 7 for combined AOT edits and variant 8 for
replacing a whole document with an unrelated one. A future variant should
prefer composing a new structure generator or mutation strategy with the
shared format-aware harness rather than silently replacing another variant's
coverage. In particular, variant 5 is an AOT topology mode, not a replacement
for variant 4.

### Composable profiles

The shared lifecycle is exposed by `runFuzz` in
`src/__tests__/fuzz-patch.ts`. `ComposableFuzzProfile` values in
`src/__tests__/fuzz-profiles.ts` combine fixture generators, source transforms,
mutation strategies, format generators and comparators without duplicating
patch and round-trip handling. Each profile defines its mutation count (three
for every profile below). `runComposableProfile` takes an optional count, and
the seed inspector and `distill-profile.ts` take `--mutations` only to override
it. The `variant` and `profile` fields in `FuzzConfig` and `PatchFuzzResult`
identify these two different concepts.

- `aot`: the structure-first generator with AOT removals only;
- `aot-format`: AOT topology with randomized layout and full format options;
- `aot-general`: AOT topology with the general random mutation strategy;
- `general-format`: the general generator with variant 4 date and format policies.

Inspect a profile with its generator metadata and resolved result:

```powershell
npx -y tsx src/__tests__/inspect-fuzz-seed.ts 17 --profile aot-format --mutations 1
```

For a failing AOT profile, write a `.fails` scaffold that replays the
strategy's serialized paths and values:

```powershell
npx -y tsx scripts/distill-profile.ts --seed <N> --profile aot --out src/__tests__/distilled-aot.test.ts
```

### GitHub Actions sweeps

The **Fuzz suite variants** workflow checks out the `latest` branch and runs
all ten numbered variants for 100 seeds each every day, covering 1,000
variant-seed runs daily. Use **Run workflow** to
select `fuzz1` through `fuzz10` or all variants and set the seed count per
variant. The workflow dispatch input is named `variant` to distinguish it
from the composable profiles. It starts at the next seed recorded for that
variant on the current `latest` tip.

Progress is stored in a small JSON file in the GitHub Actions cache, not in a
repository variable or commit. Each run restores the most recent cache entry
and saves a new one. The state includes the `latest` branch commit SHA and the
next seed for each variant, so a changed SHA resets all variants to seed 0.
Manual runs must be dispatched from `latest` so they share the scheduled
workflow's cache scope.

GitHub may evict caches that have not been accessed for more than seven days
or when storage limits are reached, so a long pause in scheduled runs can
reset progress. Failed variants keep their starting seed while the workflow
continues with the other selected variants; successful variants advance. The
workflow reports failure after all selected variants have been attempted.

Composable profiles can also be run locally over a seed range:

```powershell
npx -y tsx scripts/fuzz-run-profile.ts --profile aot-format --seed 0 --to 249
```

### Seed-generation compatibility tests

`src/__tests__/fuzz-composable.test.ts` pins selected seeds so changes to the
profiling and composition code do not silently change existing fuzz inputs.
SHA-256 expectations cover the default generator, composed source transforms
and AOT generator. The `legacySeedExpectations` table checks mutation
descriptions and format settings for variants 1 through 4. Additional fixed
fingerprints cover complete mutation plans, including generated values, and
resolved format settings for variants 1 through 4 at seeds 0, 3 and 19506
(three mutations), and for every composable profile at seeds 1, 3 and 4 (one
mutation). The variant 1 through 4 fingerprints were captured from the original
runner on `latest` commit `83cc17388601db8091c0014a6aa80d01307a3e8d`; the
`general-format` profile is also checked against the original variant 4 runner
at matching seeds. The AOT profiles have no pre-refactor equivalent, so their
fingerprints check determinism rather than migration parity. These are static
goldens, not a live branch comparison.

When adding a numbered variant or profile, extend these checks with fixed-seed
expectations for its generator or transforms, complete mutation plans and
resolved format behavior. Keep existing expectations stable unless changing
those seeds is intentional; review and update any changed hashes or expectations
as part of that change. Run the focused test with
`pnpm exec vitest run src/__tests__/fuzz-composable.test.ts`.

## Date precision and the format surface (variant 4)

`src/__tests__/fuzz-patch4.ts` targets the fraction formatting path, which the
earlier variants could not reach:

- the source fractions are rewritten down to one or two digits, the state where
a truncating edit changes the value;
- replacement dates carry a time of day and a random millisecond, and most
mutations aim at date leaves;
- the format options the earlier variants never set (`minimumTimeDecimals`,
`escapeSequenceUpperCase`) are randomized too.

Dates are compared by instant, so writing `09:15:30.7` where the value holds
750 ms fails the round trip instead of passing as a formatting difference.

```powershell
npx -y tsx scripts/fuzz-run4.ts --seed 0 --to 2000
```

`src/__tests__/fuzz4.test.ts` runs a bounded seed range on every test run.
Distill a seed with `--variant 4`; the distiller compares dates by instant for
this variant, so a fraction written with a different digit count is not
mistaken for a failure.

## Structure-first AOT fuzzing (variant 5)

`src/__tests__/fuzz-patch5.ts` uses a different generation algorithm instead
of extending the general randomizer. It builds an abstract document from
multiple AOT families, randomly varies parent-key depth and entry counts, and
places entry-owned tables and nested AOTs between unrelated sections. The
`fuzz5` runner rotates its first mutation by seed across removing an entry,
adding an object entry, appending a non-object value and editing a scalar. This
targets ownership boundaries such as `[route.args]` after `[[route]]` and
`[group.route.args]` after a later `[[group]]` entry.

Run the focused corpus with:

```powershell
pnpm run fuzz5
```

Variant 5 applies one mutation per seed, so each failure points to the seed's
selected operation. `pnpm run fuzz7` runs the same corpus with two more
deterministic AOT mutations after that first operation. Pass
`--progress N` to report the scanned seed range every N seeds.

This runner behavior differs from the composable profiles above: `aot` and
`aot-format` always remove an AOT entry first, while `aot-general` uses the
shared general mutation strategy. `fuzzOne5` and `fuzzOne7` disable generated format options;
use `aot-format` to fuzz layout and format options with the AOT removal strategy.

## Patch-lite

`patch-lite` is edit-only, so its harness (`src/__tests__/fuzz-patch-lite.ts`)
differs from the `patch` one:

1. **Edits, not structural changes.** It mutates leaf values in place and then
   re-parses the output and checks it equals the edited object, and re-applies
   the same edit to confirm the result is unchanged. Scalars are replaced with
   deliberately hostile values: embedded quotes, backslashes, control
   characters, astral characters, negative zero, non-finite numbers and
   out-of-safe-range bigints. Date/time leaves get a new instant of the same
   TOML kind, keeping the source's separator, offset style and fractional-digit
   count.
2. **Rejections.** For the same random document it applies structural mutations
   (added and removed keys, a primitive replaced by a container, added array
   elements, array reordering) and asserts each throws a `PatchLiteError`
   rather than crashing or returning partial output.

Sweep locally with:

```powershell
npx -y tsx src/__tests__/fuzz-patch-lite.ts --count 5000 --seed 0 --mutations 5
```

The committed suite (`src/__tests__/patch-lite.fuzz.test.ts`) runs a bounded
seed range on every test run. Widen `SWEEP_SEED_COUNT` for more coverage, and
add any seed a wider sweep surfaces to `historicalFuzzSeeds` so it stays pinned.

`src/__tests__/roundtrip.parse-patch-lite.test.ts` complements the fuzzing with
an identity round-trip and an all-leaves-edited round-trip over the same TOML
corpus used by `roundtrip.parse-patch.test.ts`.

## Fixing the bugs discovered by the fuzzing suite

When a seed fails, the first step is to create a reproduction of the TOML input
and the mutations that triggered it. We then run that test to confirm that it
fails, so we are sure it replicates the bug the seed flagged.


### Generating the seed's test scaffold automatically

Rather than copying a seed's TOML and mutations by hand, a helper script
generates a test from a seed and appends it to `src/__tests__/patch.fuzz.test.ts`:

```powershell
npx -y tsx scripts/generate-seed-test.ts --seed <N> [--mutations <N>] [--dry-run]
```

What it does:

- recomputes the seed's deterministic TOML document and mutations using the
  same RNG offsets as `fuzzOne` (`seed + mutationCount * 1000000`);
- emits a `test('regression for fuzz seed <N>', …)` that holds the TOML in a
  `dedent` template, and replays each mutation as a plain-JS statement
  (`obj.x = …`, `delete obj.x`, `obj.arr.splice(…)`) — no fuzz internals are
  needed in the test file;
- asserts `expect(parse(result)).toEqual(obj)`;
- when the patch round-trips cleanly, it also emits an exact
  `expect(result).toEqual(dedent…)` expectation; when it does not (a failing
  seed), it leaves a `// TODO` placeholder instead, reminding the next agent to
  fill in the exact-output expectation after the bug is fixed.

Use `--dry-run` to print the generated body to stdout instead of writing to the
file.

Be aware that the script only produces the *scaffold*: the seed's full TOML is
rarely the minimal repro, so the distillation step below must be applied.

### Generating only a seed's TOML input

To inspect the deterministic TOML document for a seed without generating a test
scaffold, run this from the repository root:

```powershell
pnpm run seed-toml -- <N>
```

For example, seed `16552` is written to `tmp-seed-16552.toml` at the repository
root:

```powershell
pnpm run seed-toml -- 16552
```

### Distillation of seed tests

Because the TOML input might be too big to be a minimal example of the bug, we
must start removing elements of the TOML input, simplifying keys to
make it more readable to a human (unless the keys have special characters or arrangement that are needed to trigger the bug) and remove mutations that don't contribute to the bug. After every change to the originally created test, we make
sure that the test still fails in the same way as the original. When we reach
the simplest version of the test we can think of, that is when the test is
considered distilled.
Once the test is distilled, commit it (in its failing, `.fails`-marked state) as
a self-contained regression: the distilled TOML + mutations together with the
`src/__tests__/patch.fuzz.test.ts` entry. This keeps a clean history where every bug
lands as one "failing test" commit followed by one "fix" commit, and lets the
distillation be reviewed independently of the eventual code change.
Note that if we then fix the code to make the test pass and the seed still
doesn't pass, this would indicate that the seed was illustrating more than one
problem, so we would need to restart the process of distillation for this issue
as well, starting from the full TOML input.


### Fixing the bug

Once the test is distilled and confirmed to fail, the associated bug in
`patch.ts` (or elsewhere in the source) is fixed. After the fix:

- the distilled test must pass, and
- the original seed must also pass.

If the test passes but the seed still does not, the seed was exhibiting more
than one distinct bug, so the distillation loop above starts again from the
full TOML input.

## Why the diff algorithm struggles with simultaneous edits

A core design choice makes the public API almost trivially easy to use: `patch`
accepts a plain JavaScript object and applies all of its differences to the
TOML document in one go. For the consumer that is very convenient, the object
encodes an arbitrary amount of changes at once.

But it comes at the price of predictability. The alternative, the approach
taken by the `toml-edit` package (a single modification at a time), makes it
far easier to anticipate how offsets shift as the document is rewritten. When
many changes are applied simultaneously, deletions, renames and moves can
collapse onto and overlap each other, producing a much larger and subtler space
of edge cases.

In short, the diff algorithm was never really designed to accommodate too many
changes at the same time and that mismatch is where a lot of the patching
bugs come from.

## The downside

Fuzzing converges on a fix fast, but the fixes tend to be narrow. AI agents, in
particular, will often add a few lines of guarded code to handle the exact case
the seed exposed, rather than rethinking the underlying logic. Over many seeds
this leads to:

- **Code bloat** — many small conditional branches accumulate in `patch.ts`,
  inflating the shipped bundle even though each individual fix is tiny. This
  shows up as a larger `dist/toml-patch.js`. To measure the impact of a branch
  of fixes against the `latest` branch, run:

  ```powershell
  pnpm compare-branch-size latest
  ```

  (see `scripts/compare-branch-size.mjs`, which builds both branches and prints
  a minified and gzipped size comparison table).

- **Performance cost** — each added check runs on *every* patch, even though
  most only matter for rare edge cases. The common path pays a small toll for
  correctness in the long tail.

This tendency to patch the symptom rather than the architecture is the reason
the edge cases keep multiplying. Agents, left unattended, naturally avoid
restructuring the diff paradigm and instead go straight into `patch.ts` to add
conditional logic for whichever case just surfaced. At a small scale this is
fine, but the sheer volume of changes needed to make `patch` robust means the
edge cases (caused by deletions, renames, moves, collapsing and overlapping
rows) never really end.

> **Important:** if there is a paradigm-level way to rethink
> how edits are applied that would eliminate a whole class of bugs, prefer that
> over endlessly adding new lines to `patch.ts`. Narrow guards accumulate into
> bloat and slow down the common path, and they do not fix the underlying
> mismatch explained above.

## The upside

In exchange, bugs are fixed fast, and the patch feature stays trustworthy. A
single mangled TOML document can be catastrophic for a user who depends on
format preservation (config files, generated content, round-trip edits). Fuzz
testing keeps the core promise intact, one distilled regression test at a time.

## Debugging strategies

A distilled `.fails` test narrows the *what*, but not the *why*; the remaining
work is finding the faulty line in the writer/diff and the exact offset that is
wrong. These techniques have repeatedly shortened that loop:

### 1. Use the runner that matches the variant

Use `scripts/fuzz-run1.ts` to sweep or confirm variant 1 seeds and
`scripts/fuzz-run5.ts` for the structure-first AOT variant. For composable
profiles, `src/__tests__/inspect-fuzz-seed.ts --profile <name>` runs the same
profile configuration used by the profile suite and prints its mutations,
format and patched TOML. `scripts/distill-profile.ts` generates a replay test
for a failing `aot`, `aot-format` or `aot-general` profile.

`scripts/fuzz-investigate.ts` is a diagnostic helper for the general random
generator, not a fuzz5 investigator or pass/fail authority. It independently
recreates three general mutations and reports raw object differences, so its
result can differ from a numbered runner's result. In particular, use the
fuzz5 runner or profile inspector for structure-first AOT seeds.

### 2. Reproduce general-generator seeds faithfully

A reproducible case is identified by its seed, variant or profile, and mutation
count. The seed alone is not enough because variants and profiles can select
different generators, source transforms, mutation strategies and format
policies. Record all three when reporting or saving a failure.

For variant 1, hand-transcribing a seed's TOML or array literals can change the
failure. The runner derives the source, mutation sequence and format from the
seed. Its mutation RNG uses `seed + mutationCount * 1_000_000`, and its format
RNG uses `seed + 500_000`. Prefer `scripts/fuzz-run1.ts` to confirm the seed and
`scripts/fuzz-investigate.ts` to inspect a general-generator mismatch.

Do not use this RNG recipe for fuzz5. It has a structure-first AOT generator
and a seed-selected first mutation; use the runner or profile inspector above
to reproduce those cases.

The **format** is also part of a general-generator reproduction: options such
as `truncateZeroTimeInDates`, `minimumDecimals` and `newLine` can affect the
result (for example, seed 299772's LocalTime corruption only appeared with
`truncateZeroTimeInDates: true`).

### 3. `dedent`-based fixtures strip the trailing newline

Tests written with `dedent` (most of the suite) produce input with **no**
trailing newline, and `patch` round-trips that faithfully. When asserting an
exact `toEqual(dedent…)`, compute the expected string from the *actual* output
(not a guessed `\n`-suffixed string) — a stray trailing `\n` or a `2` vs `2.0`
(`minimumDecimals`) is the classic way a freshly-written exact-output assertion
fails.

### 4. Dump the CST to see the *positions*, not just the rendered text

The rendered string is the symptom; the bug is almost always a stale
`loc` (start/end line/column) on some node. `parseDocument(src).cst` exposes the
tree, and it is quick to write a small recursive dumper that prints each node's
`type`, `key`, and `loc`. Comparing the CST **before** vs **after** `patch`
(and against the node you expect to move) pinpoints exactly which node kept a
stale end line/column — the root cause behind the inline-table-absorption bug
(seed 272851) and most writer-offset bugs.

### 5. Trace the offsets through the writer

`writer.remove()`/`writer.insert()` register *enter/exit* offsets that
`applyWrites` then applies in a single depth-first pass with running
`offsetLines`/`offsetColumns` accumulators. When a collapse "doesn't propagate"
up to an enclosing container's sibling, the offset is being zeroed or placed on
the wrong target (an enter offset on the inner container vs. an exit offset that
reaches the sibling). Knowing the target selection rules in `remove()`
(`previous` → exit offset; first item of a Table/TableArray → the table's key;
otherwise the parent itself) is the fastest way to see *why* a shift is missing
or double-counted.

### 6. Simplify nesting level-by-level, keeping each failure

Reach a minimal repro by deleting structure while re-running after each change;
only continue when the distilled test still fails in the same way. If a
reduction *stops* failing, you removed something load-bearing (e.g. the nested
inline table, the trailing sibling, or the multiline-string value) — put it back
and cut elsewhere. A seed often encodes **more than one** independent bug (seed
299772 had both an AOT-entry-collapse bug and a `LocalTime` truncation bug); fix
one, and re-run the full seed to see whether a second remains — then distill and
repeat.

### 7. Guarded fixes: keep them as narrow as possible, and prefer `instanceof`

Narrow guards are the norm (see "The downside"), but scope them to the exact
shape that reproduces the seed (e.g. skip truncation only for `value
instanceof LocalTime`, not "any value with year < 1"). A broad fix that looks
more general almost always regresses other seeds — the `addedBefore` diff change
regressed ~38 seeds and was reverted; the surviving fix touched only the one
refused-move Add branch.

### 8. Commit discipline keeps the history reviewable

One distilled `.fails` test commit, then one fix commit (test flipped to
`test`), then the sweep-notes doc. If the seed still fails after the fix, it has
more than one bug — start a new `.fails` from the *full* seed, not the
just-distilled fragment.

The sweep-notes doc **must be committed** too — write it to
`docs/bug-notes/fuzz-sweep-<from>-<to>-roundtrip-fixes.md` (one per window, e.g.
`fuzz-sweep-350000-400000-roundtrip-fixes.md`) and commit it with a
`docs: add sweep notes for <from>-<to>` message. A *clean* window (0 failures)
gets no notes file, but a window that needed fixes gets one, listing each seed,
its distilled minimal repro, and the root cause + fix commit.
