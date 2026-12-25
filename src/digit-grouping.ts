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

/** Reverses digits, so a fraction can use the integer functions with the decimal point as its origin. */
function mirrorDigits(digits: string): string {
  return digits.split('').reverse().join('');
}

/** Infers group sizes from fractional digits, counted from the decimal point. */
export function inferFractionGrouping(digits: string): number[] | undefined {
  return inferIntegerGrouping(mirrorDigits(digits));
}

/** Inserts separators into fractional digits, counting groups from the decimal point. */
export function groupFractionDigits(digits: string, sizes: readonly number[]): string {
  return mirrorDigits(groupIntegerDigits(mirrorDigits(digits), sizes));
}

/**
 * Finds the grouping shared by the decimal integers of an array, given their
 * digits (no sign). Returns undefined when none has a separator or when they
 * do not all follow one pattern, as in `[1_000, 2000]` or `[1_0000, 1_000]`.
 * An integer too short to need a separator fits any pattern.
 */
export function sharedIntegerGrouping(
  literals: readonly string[],
  integerGrouping: IntegerGrouping
): readonly number[] | undefined {
  const grouped = literals.filter(digits => digits.includes('_'));
  if (grouped.length === 0) return undefined;

  // The longest literal shows the most groups: `1_00_000` settles what `1_000` leaves open.
  const longest = grouped.reduce((a, b) => (b.length > a.length ? b : a));
  const sizes = integerGrouping === 'auto' ? inferIntegerGrouping(longest)! : integerGrouping;
  // Requested sizes replace the ones in the source, so only a missing separator counts against them.
  const toCheck = integerGrouping === 'auto' ? literals : literals.filter(digits => !digits.includes('_'));
  return toCheck.every(digits => groupIntegerDigits(digits.replace(/_/g, ''), sizes) === digits)
    ? sizes
    : undefined;
}

/** Finds the grouping shared by the fractional digits of an array's floats. */
export function sharedFractionGrouping(fractions: readonly string[]): readonly number[] | undefined {
  return sharedIntegerGrouping(fractions.map(mirrorDigits), 'auto');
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
