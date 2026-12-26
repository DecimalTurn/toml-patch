import dedent from 'dedent';
import { parse } from '../';
import patch from '../patch';

/**
 * One patch that edits many floats at once, to compare the grouping rules side by side.
 * Group sizes are read outward from the decimal point and the last one repeats.
 * The comments in `existing` are only there for the reader and are removed before patching.
 */
test('groups the digits of many edited floats in a single patch', () => {
  const existing = dedent`
    [decimals]
    same_length           = 1.234_567              # Changed to 2.345678 => 2.345_678
    more_digits           = 1.234_567              # Changed to 2.34567891 => 2.345_678_91
    fewer_digits          = 1.234_567_89           # Changed to 2.3456 => 2.345_6
    below_one_group       = 1.234_567              # Changed to 2.5 => 2.5
    short_last_group      = 1.234_5                # Changed to 2.3456789 => 2.345_678_9
    pairs                 = 1.23_45                # Changed to 2.345678 => 2.34_56_78
    groups_of_five        = 3.14159_26535          # Changed to 2.718281828459 => 2.71828_18284_59
    no_underscore         = 1.234567               # Changed to 2.34567891 => 2.34567891

    [irregular_decimals]
    short_first           = 1.23_456               # Changed to 2.3456789123 => 2.34_567_891_23
    long_first            = 1.2345_67              # Changed to 2.34567891 => 2.3456_7891
    fill_last             = 1.23_4                 # Changed to 1.2345 => 1.23_45
    fill_last_of_three    = 1.23_456_78            # Changed to 1.23456789 => 1.23_456_789
    mixed_short_last      = 1.234_56_7             # Changed to 2.34567891 => 2.345_67_89_1
    mixed_fewer           = 1.23_456_78            # Changed to 2.345 => 2.34_5
    mixed_long_first      = 1.2345_678_91          # Changed to 2.34567891234 => 2.3456_789_123_4

    [integer_part]
    price                 = 1_234.56               # Changed to 12345.67 => 12_345.67
    price_in_lakhs        = 1_00_000.5             # Changed to 1234567.5 => 12_34_567.5
    both_sides            = 1_234.567_8            # Changed to 12345.678912 => 12_345.678_912
    left_side_only        = 1_000.5                # Changed to 2000.123456 => 2_000.123456
    right_side_only       = 1000.234_567           # Changed to 20000.345678 => 20000.345_678
    fewer_digits          = 1_000.5                # Changed to 999.5 => 999.5
    negative              = -1_000.5               # Changed to -2000.5 => -2_000.5
    plus_sign             = +1_000.5               # Changed to 2000.5 => +2_000.5

    [whole_numbers]
    round                 = 1.0_0                  # Changed to 2 => 2.0_0
    round_millionths      = 1.000_000              # Changed to 2 => 2.000_000
    round_price           = 1_000.00               # Changed to 2000 => 2_000.00
    round_gets_decimals   = 1.000_000              # Changed to 2.5 => 2.5
    decimals_removed      = 1.234_567              # Changed to 2 => 2

    [exponents]
    exponent_only         = 1.01e1_0               # Changed to 1.01e11 => 1.01e1_1
    written_as_integer    = 1.01e1_0               # Changed to 202000000000 => 2.02e1_1
    both_parts            = 1.234_567e1_00         # Changed to 2.345678e101 => 2.345_678e1_01
    more_decimals         = 1.234_567e1_00         # Changed to 2.34567891e101 => 2.345_678_91e1_01
    round                 = 1.0_0e3                # Changed to 2000 => 2.0_0e3
    longer_exponent       = 1e1_0                  # Changed to 2e100 => 2e1_0_0
    shorter_exponent      = 1e1_00                 # Changed to 2e5 => 2e5
    negative_exponent     = 1e-1_0                 # Changed to 2e-11 => 2e-1_1
    plus_exponent         = 1e+1_0                 # Changed to 2e11 => 2e+1_1

    [arrays]
    edited                = [1.234_567, 2.345_678] # Changed to [3.456789, 2.345678] => [3.456_789, 2.345_678]
    added                 = [1.234_567, 2.345_678] # Changed to [1.234567, 2.345678, 3.456789] => [1.234_567, 2.345_678, 3.456_789]
    added_price           = [1_000.50, 2_000.75]   # Changed to [1000.5, 2000.75, 3000.25] => [1_000.50, 2_000.75, 3_000.25]
    added_whole_number    = [1.0, 2.0]             # Changed to [1, 2, 3] => [1.0, 2.0, 3.0]
  ` + '\n';

  const updated = {
    decimals: {
      same_length: 2.345678,
      more_digits: 2.34567891,
      fewer_digits: 2.3456,
      below_one_group: 2.5,
      short_last_group: 2.3456789,
      pairs: 2.345678,
      groups_of_five: 2.718281828459,
      no_underscore: 2.34567891,
    },
    irregular_decimals: {
      short_first: 2.3456789123,
      long_first: 2.34567891,
      fill_last: 1.2345,
      fill_last_of_three: 1.23456789,
      mixed_short_last: 2.34567891,
      mixed_fewer: 2.345,
      mixed_long_first: 2.34567891234,
    },
    integer_part: {
      price: 12345.67,
      price_in_lakhs: 1234567.5,
      both_sides: 12345.678912,
      left_side_only: 2000.123456,
      right_side_only: 20000.345678,
      fewer_digits: 999.5,
      negative: -2000.5,
      plus_sign: 2000.5,
    },
    whole_numbers: {
      round: 2,
      round_millionths: 2,
      round_price: 2000,
      round_gets_decimals: 2.5,
      decimals_removed: 2,
    },
    exponents: {
      exponent_only: 1.01e11,
      written_as_integer: 202000000000,
      both_parts: 2.345678e101,
      more_decimals: 2.34567891e101,
      round: 2000,
      longer_exponent: 2e100,
      shorter_exponent: 2e5,
      negative_exponent: 2e-11,
      plus_exponent: 2e11,
    },
    arrays: {
      edited: [3.456789, 2.345678],
      added: [1.234567, 2.345678, 3.456789],
      added_price: [1000.5, 2000.75, 3000.25],
      added_whole_number: [1, 2, 3],
    },
  };

  const result = patch(existing.replace(/ +#.*$/gm, ''), updated);

  expect(result).toEqual(dedent`
    [decimals]
    same_length           = 2.345_678
    more_digits           = 2.345_678_91
    fewer_digits          = 2.345_6
    below_one_group       = 2.5
    short_last_group      = 2.345_678_9
    pairs                 = 2.34_56_78
    groups_of_five        = 2.71828_18284_59
    no_underscore         = 2.34567891

    [irregular_decimals]
    short_first           = 2.34_567_891_23
    long_first            = 2.3456_7891
    fill_last             = 1.23_45
    fill_last_of_three    = 1.23_456_789
    mixed_short_last      = 2.345_67_89_1
    mixed_fewer           = 2.34_5
    mixed_long_first      = 2.3456_789_123_4

    [integer_part]
    price                 = 12_345.67
    price_in_lakhs        = 12_34_567.5
    both_sides            = 12_345.678_912
    left_side_only        = 2_000.123456
    right_side_only       = 20000.345_678
    fewer_digits          = 999.5
    negative              = -2_000.5
    plus_sign             = +2_000.5

    [whole_numbers]
    round                 = 2.0_0
    round_millionths      = 2.000_000
    round_price           = 2_000.00
    round_gets_decimals   = 2.5
    decimals_removed      = 2

    [exponents]
    exponent_only         = 1.01e1_1
    written_as_integer    = 2.02e1_1
    both_parts            = 2.345_678e1_01
    more_decimals         = 2.345_678_91e1_01
    round                 = 2.0_0e3
    longer_exponent       = 2e1_0_0
    shorter_exponent      = 2e5
    negative_exponent     = 2e-1_1
    plus_exponent         = 2e+1_1

    [arrays]
    edited                = [3.456_789, 2.345_678]
    added                 = [1.234_567, 2.345_678, 3.456_789]
    added_price           = [1_000.50, 2_000.75, 3_000.25]
    added_whole_number    = [1.0, 2.0, 3.0]
  ` + '\n');
  expect(parse(result)).toEqual(updated);
});
