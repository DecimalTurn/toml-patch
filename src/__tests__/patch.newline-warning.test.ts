import patch from '../patch';
import { parse, TomlDocument } from '../';
import { crlf_multiline_strings as existing } from '../__fixtures__';

describe('warning when line endings in string values are normalized', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  const warning = (newLine: string, keys: string) =>
    `toml-patch: Line endings in string values were normalized to ${newLine} (keys: ${keys})`;

  test('should warn when LF becomes CRLF', () => {
    const patched = patch('text = """\r\nold"""\r\n', { text: 'new\nvalue' });

    expect(patched).toEqual('text = """\r\nnew\r\nvalue"""\r\n');
    expect(warn.mock.calls).toEqual([[warning('CRLF', 'text')]]);
  });

  test('should warn when CRLF becomes LF', () => {
    const patched = patch("text = '''\nold'''\n", { text: 'new\r\nvalue' });

    expect(patched).toEqual("text = '''\nnew\nvalue'''\n");
    expect(warn.mock.calls).toEqual([[warning('LF', 'text')]]);
  });

  test('should warn once with every affected key', () => {
    const source = [
      'list = ["""a""", """b"""]',
      'inline = { text = """c""" }',
      'kept = """d"""',
      '[[servers]]',
      '"my key" = """e"""',
      ''
    ].join('\r\n');

    const patched = patch(source, {
      list: ['a', 'b\n2'],
      inline: { text: 'c\n2' },
      kept: 'd2',
      servers: [{ 'my key': 'e\n2' }]
    });

    expect(patched).toEqual([
      'list = ["""a""", """b',
      '2"""]',
      'inline = { text = """c',
      '2""" }',
      'kept = """d2"""',
      '[[servers]]',
      '"my key" = """e',
      '2"""',
      ''
    ].join('\r\n'));
    expect(warn).toHaveBeenCalledTimes(1);
    for (const key of ['list[1]', 'inline.text', 'servers[0]."my key"']) {
      expect(warn.mock.calls[0][0]).toContain(key);
    }
    expect(warn.mock.calls[0][0]).not.toContain('kept');
  });

  test('should warn when patching a TomlDocument', () => {
    const document = new TomlDocument('text = """old"""\r\n');
    document.patch({ text: 'new\nvalue' });

    expect(document.toTomlString).toEqual('text = """new\r\nvalue"""\r\n');
    expect(warn.mock.calls).toEqual([[warning('CRLF', 'text')]]);
  });

  test('should warn when only the format changes the line endings', () => {
    const patched = patch('text = """a\nb"""\n', { text: 'a\nb' }, { newLine: '\r\n' });

    expect(patched).toEqual('text = """a\r\nb"""\r\n');
    expect(warn.mock.calls).toEqual([[warning('CRLF', 'text')]]);
  });

  test('should warn about unchanged strings when another key is edited', () => {
    const patched = patch(
      'text = """a\nb"""\ncount = 1\n',
      { text: 'a\nb', count: 2 },
      { newLine: '\r\n' }
    );

    expect(patched).toEqual('text = """a\r\nb"""\r\ncount = 2\r\n');
    expect(warn.mock.calls).toEqual([[warning('CRLF', 'text')]]);
  });

  test('should warn about unchanged strings in a document with mixed line endings', () => {
    const patched = patch('count = 1\r\ntext = """a\nb"""\r\n', { count: 1, text: 'a\nb' });

    expect(patched).toEqual('count = 1\r\ntext = """a\r\nb"""\r\n');
    expect(warn.mock.calls).toContainEqual([warning('CRLF', 'text')]);
  });

  test('should not warn when the format only changes line endings outside of values', () => {
    const patched = patch(
      'escaped = "a\\nb"\ntext = """\\\n  one \\\n  two"""\n',
      { escaped: 'a\nb', text: 'one two' },
      { newLine: '\r\n' }
    );

    expect(patched).toEqual('escaped = "a\\nb"\r\ntext = """\\\r\n  one \\\r\n  two"""\r\n');
    expect(warn).not.toHaveBeenCalled();
  });

  test('should not warn when the newline already matches the document', () => {
    const patched = patch('text = """old"""\r\n', { text: 'new\r\nvalue' });

    expect(patched).toEqual('text = """new\r\nvalue"""\r\n');
    expect(warn).not.toHaveBeenCalled();
  });

  test('should not warn when the newline is written as an escape sequence', () => {
    const patched = patch(existing, { ...parse(existing), single: 'new\nvalue', continued: 'new\nvalue' });

    expect(patched).toEqual(
      existing
        .replace('"old"', () => '"new\\nvalue"')
        .replace('  old \\\r\n  text"""', () => '  new\\nvalue"""')
    );
    expect(warn).not.toHaveBeenCalled();
  });

  test('should not warn when only the layout contains newlines', () => {
    const patched = patch('text = """\\\r\n  old \\\r\n  text"""\r\n', { text: 'new text' });

    expect(patched).toEqual('text = """\\\r\n  new \\\r\n  text"""\r\n');
    expect(warn).not.toHaveBeenCalled();
  });
});
