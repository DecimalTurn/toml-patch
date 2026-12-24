/**
 * Digit grouping is described by a list of group sizes, counted from the least
 * significant digit. The last size repeats, so `[3]` writes `1_000_000` and
 * `[3, 2]` writes `1_00_00_000`. Sizes inferred from a source literal and sizes
 * requested through `TomlFormat.integerGrouping` share this representation.
 */
export type IntegerGrouping = 'auto' | readonly number[];

/**
 * Infers group sizes from the digits of an integer literal (no sign or radix
 * prefix). Returns undefined when the literal has no separator.
 *
 * Every group except the leftmost one is complete, so its size is kept as is.
 * The leftmost group may still have room for more digits: when it is shorter
 * than its neighbor it is assumed to grow to the neighbor's size, which reads
 * `1_00_000` as `[3, 2]` rather than `[3, 2, 1]`.
 */
export function inferIntegerGrouping(digits: string): number[] | undefined {
  if (!digits.includes('_')) return undefined;

  const sizes = digits.split('_').map(group => group.length).reverse();
  const leftmost = sizes.length - 1;
  sizes[leftmost] = Math.max(sizes[leftmost], sizes[leftmost - 1]);
  return sizes;
}

/** Inserts separators into integer digits, counting groups from the right. */
export function groupIntegerDigits(digits: string, sizes: readonly number[]): string {
  const groups: string[] = [];
  let end = digits.length;
  for (let index = 0; end > 0; index++) {
    const size = sizes[Math.min(index, sizes.length - 1)];
    // A TomlFormat instance is not validated, so never loop on an unusable size.
    if (!(size >= 1)) return digits;
    groups.unshift(digits.slice(Math.max(0, end - size), end));
    end -= size;
  }
  return groups.join('_');
}
