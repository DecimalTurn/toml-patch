import { join } from 'path';
import { readFileSync } from 'fs';

function read(filename: string): string {
  return readFileSync(join(__dirname, filename), { encoding: 'utf8' });
}

export const example = read('example.toml');
export const fruit = read('fruit.toml');
export const hard_example = read('hard-example.toml');
export const hard_example_unicode = read('hard-example-unicode.toml');
export const kitchen_sink = read('kitchen-sink.toml');
export const nested_tables = read('nested-tables.toml');
export const spec_01_example = read('0A-spec-01-example-v0.4.0.toml');
export const emoji = read('emoji.toml');
export const dotted_key_tabs = read('dotted-key-tabs.toml');
export const crlf_multiline_strings = read('crlf-multiline-strings.toml');
