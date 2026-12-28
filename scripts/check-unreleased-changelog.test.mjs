import assert from 'node:assert/strict';
import test from 'node:test';
import { validateUnreleasedChangelog } from './check-unreleased-changelog.mjs';

test('accepts each supported distribution label and ignores released entries', () => {
  const changelog = `## [Unreleased]

### Changed
- Parsing (full): detailed diagnostics.
- Parsing (lite): concise diagnostics.
- Parsing (full+lite): reject malformed input.

## [1.0.0]
- An older entry without a label.
`;

  assert.deepEqual(validateUnreleasedChangelog(changelog), {
    missingUnreleasedSection: false,
    misplacedUnreleasedSection: false,
    invalidEntries: [],
  });
});

test('reports Unreleased entries without a supported label and their line number', () => {
  const changelog = `## [Unreleased]

### Changed
- Parsing (full): detailed diagnostics.
- Missing a version label.

## [1.0.0]
`;

  assert.deepEqual(validateUnreleasedChangelog(changelog), {
    missingUnreleasedSection: false,
    misplacedUnreleasedSection: false,
    invalidEntries: [{ line: 5, text: '- Missing a version label.' }],
  });
});

test('reports a missing Unreleased section', () => {
  assert.deepEqual(validateUnreleasedChangelog('## [1.0.0]\n'), {
    missingUnreleasedSection: true,
    misplacedUnreleasedSection: false,
    invalidEntries: [],
  });
});

test('reports an Unreleased section placed below a released version', () => {
  assert.deepEqual(validateUnreleasedChangelog('## [1.0.0]\n\n## [Unreleased]\n'), {
    missingUnreleasedSection: false,
    misplacedUnreleasedSection: true,
    invalidEntries: [],
  });
});
