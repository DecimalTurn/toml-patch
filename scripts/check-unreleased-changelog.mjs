import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function validateUnreleasedChangelog(content) {
  const lines = content.split(/\r?\n/);
  const unreleasedIndex = lines.findIndex((line) => /^## \[Unreleased\][ \t]*$/.test(line));

  if (unreleasedIndex === -1) {
    return { missingUnreleasedSection: true, invalidEntries: [] };
  }

  const invalidEntries = [];
  for (let i = unreleasedIndex + 1; i < lines.length; i++) {
    if (/^## \[/.test(lines[i])) break;

    const entry = lines[i].match(/^-\s*(.*)$/);
    if (entry && !/^.+ \((?:full|lite|full\+lite)\):\s+\S/.test(entry[1])) {
      invalidEntries.push({ line: i + 1, text: lines[i] });
    }
  }

  return { missingUnreleasedSection: false, invalidEntries };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const changelogPath = process.argv[2]
    ? resolve(process.argv[2])
    : resolve(fileURLToPath(new URL('../CHANGELOG.md', import.meta.url)));
  const content = readFileSync(changelogPath, 'utf8');
  const { missingUnreleasedSection, invalidEntries } = validateUnreleasedChangelog(content);

  if (missingUnreleasedSection) {
    console.error('CHANGELOG.md must contain a "## [Unreleased]" section.');
    process.exitCode = 1;
  } else if (invalidEntries.length > 0) {
    for (const { line, text } of invalidEntries) {
      console.error(
        `CHANGELOG.md:${line}: add (full), (lite) or (full+lite) after the entry category: ${text}`
      );
    }
    process.exitCode = 1;
  } else {
    console.log('All Unreleased changelog entries specify the affected version.');
  }
}
