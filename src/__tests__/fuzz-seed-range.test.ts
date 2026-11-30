import { parseSeedRange } from '../../scripts/fuzz-seed-range';

test('reads a seed range', () => {
  expect(parseSeedRange(['--seed', '10', '--to', '20'])).toEqual({ seed: 10, to: 20 });
});

test('defaults to seed 0, and the end to the start', () => {
  expect(parseSeedRange([])).toEqual({ seed: 0, to: 0 });
  expect(parseSeedRange(['--seed', '7'])).toEqual({ seed: 7, to: 7 });
});

// Each of these used to scan no seed and report `FAILURES: 0`.
test.each([
  [['--seed', 'oops'], '--seed must be a safe integer, got "oops".'],
  [['--seed', '0', '--to'], '--to must be a safe integer, got no value.'],
  [['--seed', '0', '--to', '--progress', '100'], '--to must be a safe integer, got "--progress".'],
  [['--seed', '1.5'], '--seed must be a safe integer, got "1.5".'],
  [['--to', '9007199254740993'], '--to must be a safe integer, got "9007199254740993".'],
  [['--seed', '5', '--to', '4'], '--to (4) must not be below --seed (5).']
])('rejects %j', (args, message) => {
  expect(() => parseSeedRange(args)).toThrow(message);
});
