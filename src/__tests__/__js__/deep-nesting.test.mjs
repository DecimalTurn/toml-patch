import { spawnSync } from 'node:child_process';

// Each case runs in a fresh process with a fixed stack size. In a shared worker,
// earlier tests let V8 optimize the code, which shrinks its stack frames and can
// hide an overflow.
const libraryUrl = new URL('../../../dist/toml-patch.js', import.meta.url).href;

function runInFreshProcess(body) {
  const script = `
    import { patch, stringify } from ${JSON.stringify(libraryUrl)};
    const nest = wrap => {
      let value = 1;
      for (let i = 0; i < 1000; i++) value = wrap(value, i);
      return value;
    };
    ${body}
  `;
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['--stack-size=984', '--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  return { status, stdout, stderr };
}

const shapes = {
  tables: {
    wrap: 'child => ({ child })',
    expected: '{ child = '.repeat(1000) + '1' + ' }'.repeat(1000),
  },
  arrays: {
    wrap: 'child => [child]',
    expected: '[ '.repeat(1000) + '1' + ' ]'.repeat(1000),
  },
  'alternating tables and arrays': {
    wrap: '(child, i) => (i % 2 ? { child } : [child])',
    expected: '{ child = [ '.repeat(500) + '1' + ' ] }'.repeat(500),
  },
};

describe.each(Object.entries(shapes))('1000 levels of nested %s', (_name, { wrap, expected }) => {
  test('stringify does not overflow the call stack', () => {
    const result = runInFreshProcess(
      `process.stdout.write(stringify({ matrix: [0, nest(${wrap})] }));`
    );
    expect(result).toEqual({ status: 0, stdout: `matrix = [ 0, ${expected} ]\n`, stderr: '' });
  });

  test('patch does not overflow the call stack', () => {
    const result = runInFreshProcess(
      `process.stdout.write(patch('matrix = [ 0, 1 ]\\n', { matrix: [0, nest(${wrap})] }));`
    );
    expect(result).toEqual({ status: 0, stdout: `matrix = [ 0, ${expected} ]\n`, stderr: '' });
  });
});
