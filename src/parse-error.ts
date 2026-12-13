import { Position, getLine } from './location';

const IS_LITE_BUILD =
  typeof __TOML_PATCH_LITE__ !== 'undefined' && __TOML_PATCH_LITE__;

export default class ParseError extends Error {
  line: number;
  column: number;

  constructor(input: string, position: Position, message: string) {
    let error_message = `Error parsing TOML (${position.line}, ${position.column + 1}):`;

    if (IS_LITE_BUILD) {
      error_message += ` ${message}`;
    } else {
      error_message += '\n';

      if (input) {
        const line = getLine(input, position);
        const pointer = `${whitespace(position.column)}^`;

        if (line) error_message += `${line}\n${pointer}\n`;
      }
      error_message += message;
    }

    super(error_message);

    this.line = position.line;
    this.column = position.column;
  }
}

export function isParseError(error: Error): error is ParseError {
  return error && Object.prototype.hasOwnProperty.call(error, 'line');
}

function whitespace(count: number, character: string = ' '): string {
  return character.repeat(count);
}
