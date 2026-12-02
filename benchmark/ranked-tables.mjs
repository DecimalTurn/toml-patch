/**
 * Shared rendering for the per-fixture ranked result tables used by the iarna,
 * smol-toml and patch benchmark summaries.
 *
 * Every fixture gets its own table with one row per implementation, fastest
 * first. Performance is the time per iteration so small documents stay
 * readable, and Slowdown is the ratio against the fastest implementation
 * measured in the same run.
 */

/** Formats a throughput as a time per iteration, in µs or ms. */
export function formatPerformance(hz) {
  if (!hz) return '**DNF**';
  const milliseconds = 1000 / hz;
  return milliseconds < 1
    ? `${(milliseconds * 1000).toFixed(2)} \u00b5s/iter`
    : `${milliseconds.toFixed(2)} ms/iter`;
}

/** Formats the slowdown against the fastest implementation, e.g. `1.44x`. */
export function formatSlowdown(hz, fastestHz) {
  if (!hz || !fastestHz) return '**DNF**';
  return `${(fastestHz / hz).toFixed(2).replace(/\.00$/, '')}x`;
}

/**
 * Explains the table columns, for the top of a report, as a collapsed details
 * block. The HTML comments around it let the benchmark workflow keep a single
 * copy at the top of the pull request comment, which joins several reports.
 */
export const TABLE_NOTE = [
  '<!-- table-note -->',
  '<details>',
  '<summary>How to read these tables</summary>',
  '',
  '- **Performance** is the time per iteration. Lower is better.',
  '- **Slowdown** is relative to the fastest implementation in the table.',
  '- **Change** is the throughput vs. the reference: + is faster, - is slower.',
  '  - It shows the range the change falls in with about 95% confidence, from the per-process ratios.',
  '  - 🟰: the range includes 0%, such as `[-3%, +5%]` or `[+0%, +8%]`. The run detected no change.',
  '  - 🐌: a one-sided t-test on the per-process ratios cannot rule out, at the 5% level, a slowdown of more than 10%, because the run measured one or was too noisy to tell.',
  '  - 🚀: the same for a speedup of more than 10%.',
  '  - 😵‍💫: shown instead of both 🐌 and 🚀 when neither is ruled out. The run was too noisy to say anything.',
  '',
  '</details>',
  '<!-- /table-note -->',
].join('\n');

/**
 * Formats a ratio as a percent change, e.g. `+9%`. The sign is the change's
 * own, so a small one keeps it, e.g. `+0%`.
 */
const formatPercent = (ratio) => {
  const percent = (ratio - 1) * 100;
  const sign = percent < 0 ? '-' : '+';
  return `${sign}${Math.round(Math.abs(percent))}%`;
};

/**
 * Formats a throughput change as its confidence range, e.g. `[+0%, +9%]`,
 * after a 🟰 when the range includes no change, a 🐌 when a slowdown of more
 * than 10% is not ruled out and a 🚀 when a speedup of more than 10% is not,
 * e.g. `🟰🐌 [-20%, +5%]`. When neither is ruled out, a 😵‍💫 takes the place of
 * both, as the run was too noisy to say anything, e.g. `🟰😵‍💫 [-25%, +25%]`.
 * Without a range, the change is the ratio of the two rates alone, e.g. `-9%`.
 *
 * @param {{ ratio: number, low: number, high: number, noChangeDetected?: boolean,
 *   possibleSlowdown?: boolean, possibleSpeedup?: boolean } | undefined} range
 * @param {number} fallbackRatio
 */
function formatChange(range, fallbackRatio) {
  if (!range) return formatPercent(fallbackRatio);
  const either = range.possibleSlowdown && range.possibleSpeedup;
  const marks = [
    range.noChangeDetected && '🟰',
    either && '😵‍💫',
    !either && range.possibleSlowdown && '🐌',
    !either && range.possibleSpeedup && '🚀',
  ].filter(Boolean).join('');
  const interval = `[${formatPercent(range.low)}, ${formatPercent(range.high)}]`;
  return marks ? `${marks} ${interval}` : interval;
}

/**
 * Builds one fixture's ranked table.
 *
 * @param {object} options
 * @param {string} options.heading - Table heading, e.g. `Parse, 0A-spec-01-example`.
 * @param {Array<{ id: string, label?: string, hz?: number }>} options.rows - One
 *   row per implementation. `id` matches the ratio column, `label` is what the
 *   reader sees and defaults to the id. A missing or zero `hz` is a DNF row.
 * @param {boolean} [options.includeRank] - Adds the medal/number column. The
 *   render order already carries the ranking, so only the smol-toml README
 *   style uses it.
 * @param {{ compareId: string, currentId: string }} [options.ratio] - Adds a
 *   percentage-change column, filled in on the current build's row.
 * @param {Array<{ compareId: string, currentId: string }>} [options.changes] - Adds comparison
 *   mappings to the same percentage-change column.
 * @param {(currentId: string, compareId: string) =>
 *   { ratio: number, low: number, high: number, noChangeDetected?: boolean,
 *     possibleSlowdown?: boolean, possibleSpeedup?: boolean } | undefined} [options.changeFor] -
 *   Throughput ratio of the current row to its comparison row, from paired
 *   samples, with its confidence range, which the column shows. A range that
 *   includes no change adds a 🟰, and a slowdown or a speedup of more than 10%
 *   that is not ruled out adds a 🐌 or a 🚀, or a 😵‍💫 when both are not. The
 *   ratio of the two rows' rates is the fallback.
 * @returns {string} Markdown for the table, ending with a blank line.
 */
export function buildRankedTable({ heading, rows, includeRank = false, ratio, changes = [], changeFor }) {
  const ranked = [...rows].sort((left, right) => (right.hz ?? 0) - (left.hz ?? 0));
  const fastestHz = ranked[0]?.hz;
  const changeMappings = [...(ratio ? [ratio] : []), ...changes];
  const hasChange = changeMappings.length > 0;

  const headers = [];
  const separators = [];
  if (includeRank) {
    headers.push('');
    separators.push(':--:');
  }
  headers.push('Library', 'Performance', 'Slowdown');
  separators.push('---', '---', '---');
  if (hasChange) {
    headers.push('Change');
    separators.push('---');
  }

  let markdown = `#### ${heading}\n\n`;
  markdown += '|' + headers.map(header => header === '' ? '    ' : ` ${header} `).join('|') + '|\n';
  markdown += '|' + separators.join('|') + '|\n';

  for (const [index, { id, label, hz }] of ranked.entries()) {
    const cells = [];
    if (includeRank) {
      cells.push(hz ? (index < 3 ? ['\u{1F947}', '\u{1F948}', '\u{1F949}'][index] : index + 1) : '-');
    }
    cells.push(label ?? id, formatPerformance(hz), formatSlowdown(hz, fastestHz));
    if (hasChange) {
      const mapping = changeMappings.find(({ currentId }) => id === currentId);
      const compareHz = mapping
        ? ranked.find(({ id: compareId }) => compareId === mapping.compareId)?.hz
        : undefined;
      if (!mapping || !compareHz || !hz) {
        cells.push('');
      } else {
        cells.push(formatChange(changeFor?.(id, mapping.compareId), hz / compareHz));
      }
    }
    markdown += '| ' + cells.join(' | ') + ' |\n';
  }

  return markdown + '\n';
}

/**
 * Builds a complete summary document from per-fixture tables.
 *
 * @param {object} options
 * @param {string} options.title - Document title, e.g. `Parse Benchmark Results`.
 * @param {string[]} options.tables - Rendered tables, in report order.
 * @returns {string} Markdown for the whole summary.
 */
export function buildReport({ title, tables }) {
  let markdown = `# ${title}\n\n`;
  markdown += `${TABLE_NOTE}\n\n`;
  for (const table of tables) markdown += table;
  return markdown;
}
