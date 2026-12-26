import dedent from 'dedent';
import { parse } from '../';
import patch from '../patch';

/**
 * One patch that edits many integers at once, to compare the grouping rules side by side.
 * Group sizes are read from the right and the last one repeats.
 * The comments in `existing` are only there for the reader and are removed before patching.
 */
test('groups the digits of many edited integers in a single patch', () => {
  const existing = dedent`
    [regular]
    thousands        = 1_000_000            # Changed to 12345678 => 12_345_678
    thousands_short  = 1_000                # Changed to 12345678 => 12_345_678
    ten_thousands    = 1_0000               # Changed to 12345678 => 1234_5678
    ten_thousands2   = 1_0000               # Changed to 123456789 => 1_2345_6789
    pairs            = 12_34                # Changed to 12345678 => 12_34_56_78
    single_digits    = 1_2_3                # Changed to 12345678 => 1_2_3_4_5_6_7_8

    [indian]
    lakh             = 1_00_000             # Changed to 12345678 => 1_23_45_678
    crore            = 1_00_00_000          # Changed to 1234567890 => 1_23_45_67_890
    fewer_digits     = 12_34_567            # Changed to 12345 => 12_345

    [ambiguous]
    thousand_or_lakh = 99_999               # Changed to 12345678 => 12_345_678 (thousand style prevails)

    [irregular]
    phone            = 555_123_4567         # Changed to 15551234567 => 1_555_123_4567
    long_left_group  = 1234_567             # Changed to 12345678 => 1_2345_678
    amount_in_cents  = 1234_56              # Changed to 12345678 => 12_3456_78
    no_pattern       = 1_23_456_7           # Changed to 123456789 => 1_23_45_678_9

    phone_fewer      = 555_123_4567         # Changed to 5551234 => 555_1234
    long_left_fewer  = 1234_567             # Changed to 123456 => 123_456
    long_left_least  = 1234_567             # Changed to 1234 => 1_234
    cents_fewer      = 1234_56              # Changed to 12345 => 123_45
    cents_least      = 1234_56              # Changed to 12 => 12
    no_pattern_fewer = 1_23_456_7           # Changed to 123456 => 12_345_6
    no_pattern_least = 1_23_456_7           # Changed to 123 => 12_3

    [other]
    below_one_group  = 1_000                # Changed to 999 => 999
    no_underscore    = 8080                 # Changed to 12345678 => 12345678
    negative         = -1_000               # Changed to -12345678 => -12_345_678
    plus_sign        = +1_000               # Changed to 12345678 => +12_345_678
    hexadecimal      = 0x00ff_0000          # Changed to 0xfe0000 => 0x00fe_0000
  ` + '\n';

  const updated = {
    regular: {
      thousands: 12345678,
      thousands_short: 12345678,
      ten_thousands: 12345678,
      ten_thousands2: 123456789,
      pairs: 12345678,
      single_digits: 12345678,
    },
    indian: {
      lakh: 12345678,
      crore: 1234567890,
      fewer_digits: 12345,
    },
    ambiguous: {
      thousand_or_lakh: 12345678,
    },
    irregular: {
      phone: 15551234567,
      long_left_group: 12345678,
      amount_in_cents: 12345678,
      no_pattern: 123456789,
      phone_fewer: 5551234,
      long_left_fewer: 123456,
      long_left_least: 1234,
      cents_fewer: 12345,
      cents_least: 12,
      no_pattern_fewer: 123456,
      no_pattern_least: 123,
    },
    other: {
      below_one_group: 999,
      no_underscore: 12345678,
      negative: -12345678,
      plus_sign: 12345678,
      hexadecimal: 0xfe0000,
    },
  };

  const result = patch(existing.replace(/ +#.*$/gm, ''), updated);

  expect(result).toEqual(dedent`
    [regular]
    thousands        = 12_345_678
    thousands_short  = 12_345_678
    ten_thousands    = 1234_5678
    ten_thousands2   = 1_2345_6789
    pairs            = 12_34_56_78
    single_digits    = 1_2_3_4_5_6_7_8

    [indian]
    lakh             = 1_23_45_678
    crore            = 1_23_45_67_890
    fewer_digits     = 12_345

    [ambiguous]
    thousand_or_lakh = 12_345_678

    [irregular]
    phone            = 1_555_123_4567
    long_left_group  = 1_2345_678
    amount_in_cents  = 12_3456_78
    no_pattern       = 1_23_45_678_9

    phone_fewer      = 555_1234
    long_left_fewer  = 123_456
    long_left_least  = 1_234
    cents_fewer      = 123_45
    cents_least      = 12
    no_pattern_fewer = 12_345_6
    no_pattern_least = 12_3

    [other]
    below_one_group  = 999
    no_underscore    = 12345678
    negative         = -12_345_678
    plus_sign        = +12_345_678
    hexadecimal      = 0x00fe_0000
  ` + '\n');
  expect(parse(result)).toEqual(updated);
});

/**
 * One patch that adds integers to many arrays at once. An added integer is written
 * like the integers already in the array when they all follow the same style.
 * The comments in `existing` are only there for the reader and are removed before patching.
 */
test('groups the digits of integers added to many arrays in a single patch', () => {
  const existing = dedent`
    [position]
    at_the_end        = [1_000, 2_000]        # Added 12345678 => [1_000, 2_000, 12_345_678]
    at_the_start      = [1_000, 2_000]        # Added 12345678 => [12_345_678, 1_000, 2_000]
    in_the_middle     = [1_000, 2_000]        # Added 12345678 => [1_000, 12_345_678, 2_000]
    several           = [1_000, 2_000]        # Added 3000 and 12345678 => [1_000, 2_000, 3_000, 12_345_678]
    with_an_edit      = [1_000, 2_000]        # Added 12345678 and changed 1000 to 5000 => [5_000, 2_000, 12_345_678]

    [shared_pattern]
    one_element       = [1_000]               # Added 12345678 => [1_000, 12_345_678]
    lakhs             = [1_00_000, 2_00_000]  # Added 12345678 => [1_00_000, 2_00_000, 1_23_45_678]
    ten_thousands     = [1_0000, 2_0000]      # Added 12345678 => [1_0000, 2_0000, 1234_5678]
    thousand_and_lakh = [1_000, 1_00_000]     # Added 12345678 => [1_000, 1_00_000, 1_23_45_678]
    cents             = [1234_56, 7890_12]    # Added 12345678 => [1234_56, 7890_12, 12_3456_78]
    short_neighbor    = [500, 1_000]          # Added 12345678 => [500, 1_000, 12_345_678]
    short_addition    = [1_000, 2_000]        # Added 500 => [1_000, 2_000, 500]
    negative          = [1_000, 2_000]        # Added -12345678 => [1_000, 2_000, -12_345_678]
    plus_signs        = [+1_000, +2_000]      # Added 12345678 => [+1_000, +2_000, +12_345_678]

    [no_shared_pattern]
    no_underscores    = [2020, 2021]          # Added 12345678 => [2020, 2021, 12345678]
    some_missing      = [1000, 2_000]         # Added 12345678 => [1000, 2_000, 12345678]
    different_groups  = [1_000_000, 1_00_000] # Added 12345678 => [1_000_000, 1_00_000, 12345678]
    empty             = []                    # Added 12345678 => [12345678]

    [other_types]
    with_a_string     = [1_000, "x"]          # Added 12345678 => [1_000, "x", 12_345_678]
    with_a_float      = [1_000, 2.5]          # Added 12345678 => [1_000, 2.5, 12_345_678]
    with_hexadecimal  = [0xff_ff, 1_000]      # Added 12345678 => [0xff_ff, 1_000, 12345678]
    only_hexadecimal  = [0x00ff, 0x0100]      # Added 0x200 => [0x00ff, 0x0100, 0x0200]

    [nested]
    inner_array       = [[1_000], [2_000]]    # Added 12345678 to the first array => [[1_000, 12_345_678], [2_000]]
    new_inner_array   = [[1_000], [2_000]]    # Added [12345678] => [[1_000], [2_000], [12_345_678]]
  ` + '\n';

  const updated = {
    position: {
      at_the_end: [1000, 2000, 12345678],
      at_the_start: [12345678, 1000, 2000],
      in_the_middle: [1000, 12345678, 2000],
      several: [1000, 2000, 3000, 12345678],
      with_an_edit: [5000, 2000, 12345678],
    },
    shared_pattern: {
      one_element: [1000, 12345678],
      lakhs: [100000, 200000, 12345678],
      ten_thousands: [10000, 20000, 12345678],
      thousand_and_lakh: [1000, 100000, 12345678],
      cents: [123456, 789012, 12345678],
      short_neighbor: [500, 1000, 12345678],
      short_addition: [1000, 2000, 500],
      negative: [1000, 2000, -12345678],
      plus_signs: [1000, 2000, 12345678],
    },
    no_shared_pattern: {
      no_underscores: [2020, 2021, 12345678],
      some_missing: [1000, 2000, 12345678],
      different_groups: [1000000, 100000, 12345678],
      empty: [12345678],
    },
    other_types: {
      with_a_string: [1000, 'x', 12345678],
      with_a_float: [1000, 2.5, 12345678],
      with_hexadecimal: [0xffff, 1000, 12345678],
      only_hexadecimal: [0xff, 0x100, 0x200],
    },
    nested: {
      inner_array: [[1000, 12345678], [2000]],
      new_inner_array: [[1000], [2000], [12345678]],
    },
  };

  const result = patch(existing.replace(/ +#.*$/gm, ''), updated);

  expect(result).toEqual(dedent`
    [position]
    at_the_end        = [1_000, 2_000, 12_345_678]
    at_the_start      = [12_345_678, 1_000, 2_000]
    in_the_middle     = [1_000, 12_345_678, 2_000]
    several           = [1_000, 2_000, 3_000, 12_345_678]
    with_an_edit      = [5_000, 2_000, 12_345_678]

    [shared_pattern]
    one_element       = [1_000, 12_345_678]
    lakhs             = [1_00_000, 2_00_000, 1_23_45_678]
    ten_thousands     = [1_0000, 2_0000, 1234_5678]
    thousand_and_lakh = [1_000, 1_00_000, 1_23_45_678]
    cents             = [1234_56, 7890_12, 12_3456_78]
    short_neighbor    = [500, 1_000, 12_345_678]
    short_addition    = [1_000, 2_000, 500]
    negative          = [1_000, 2_000, -12_345_678]
    plus_signs        = [+1_000, +2_000, +12_345_678]

    [no_shared_pattern]
    no_underscores    = [2020, 2021, 12345678]
    some_missing      = [1000, 2_000, 12345678]
    different_groups  = [1_000_000, 1_00_000, 12345678]
    empty             = [12345678]

    [other_types]
    with_a_string     = [1_000, "x", 12_345_678]
    with_a_float      = [1_000, 2.5, 12_345_678]
    with_hexadecimal  = [0xff_ff, 1_000, 12345678]
    only_hexadecimal  = [0x00ff, 0x0100, 0x0200]

    [nested]
    inner_array       = [[1_000, 12_345_678], [2_000]]
    new_inner_array   = [[1_000], [2_000], [12_345_678]]
  ` + '\n');
  expect(parse(result)).toEqual(updated);
});
