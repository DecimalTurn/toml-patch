
import patch from '../patch';
import { parse } from '../';
import diff from '../diff';
import dedent from 'dedent';
import { fuzzOne } from './fuzz-patch';
import { fuzzOne3 } from './fuzz-patch3';

const historicalFuzzSeeds = [
  16552, 19506, 21525, 30330, 31662, 32801, 35943, 37465, 39363, 40181, 41613,
  43159, 43199, 46522, 54607, 61827, 62163, 62263, 65785, 67221, 68244,
  68861, 78079, 79938, 80004, 82825, 86547, 86724, 121096, 129645, 136292,
  136865, 175924, 179377, 186384, 208822, 224081, 272851, 299772, 358055,
  377453, 421965, 460447, 599513, 742554, 771152, 863085, 863664, 1020868,
  1024477, 1112646, 1137525, 1285105, 1286183, 1383962, 1428499, 1657445,
  1674968, 1693919, 1845422, 1896226, 1947810, 2185943, 2497422, 2531104,
  2591153, 2667551, 2824408, 2858114
];

test.each(historicalFuzzSeeds)('historical fuzz seed %d still passes the full harness', (seed) => {
  const result = fuzzOne(seed, 3);
  expect(result.status, result.error).toBe('ok');
});

const historicalFuzzSeeds3 = [
  91, 
  1334,
  2151,
  3456, 
  3819,
  6045,
  7262,
  7490,
  7962,
  7997,
  8832,
  9322,
  14725,
  14739,
  17339,
  18515,
  18868
];

test.each(historicalFuzzSeeds3)('historical fuzz3 seed %d passes the full harness', (seed) => {
  const result = fuzzOne3(seed);
  expect(result.status, result.error).toBe('ok');
});

test('replacing an object in a nested multiline array preserves trailing siblings (seed 1112646)', () => {
  const src = dedent`
    values = [
      0,
      1,
      2,
      [
        { old = '''
    old content
    ''' },
        false,
        287173,
        "name",
        1984-04-16T12:37:13Z,
      ],
      "//gIXi=9%%vqm;y",
    ]
  `;

  const original = parse(src) as any;
  const obj = parse(src) as any;
  // Replace the inline table in the nested array with a new inline table that has a different structure and values.
  obj.values[3][0] = {
    primary: -4807.689925655723,
    details: { values: [-2765, new Date(Date.UTC(2016, 6, 12))] }
  };

  const changes = diff(original, obj);
  expect(changes).toHaveLength(3);
  expect(changes).toMatchInlineSnapshot(`
    Array [
      Object {
        "path": Array [
          "values",
          3,
          0,
          "old",
        ],
        "type": "Remove",
      },
      Object {
        "path": Array [
          "values",
          3,
          0,
          "primary",
        ],
        "type": "Add",
      },
      Object {
        "path": Array [
          "values",
          3,
          0,
          "details",
        ],
        "type": "Add",
      },
    ]
  `);

  // TODO: Decide if we should consider making the inline table multiline to preserve the
  // original formatting of the inline table that is being replaced (or using the fact
  // that we are already inside a multiline array). Alternatively, we could just have the
  // decision of using a multi-line inline table be based on the desired print-width (only
  // using MLIT if they allow to shrink the inline table to fit the print-width). 
  // Currently, it is being converted to a single-line inline table.
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    values = [
      0,
      1,
      2,
      [
        { primary = -4807.689925655723, details = { values = [ -2765, 2016-07-12T00:00:00.000Z, ], }, },
        false,
        287173,
        "name",
        1984-04-16T12:37:13Z,
      ],
      "//gIXi=9%%vqm;y",
    ]
  `);
});

  test('restoring anchored rows also restores their key and value nodes (seed 19506)', () => {
    // Removing a leading item moves the inline table left; its interior rows
    // are anchored to the preceding multiline string's end.  The rigid
    // shift moved the row and KeyValue back but left the Key value node at
    // its shifted column, so toTOML wrote it there — `END'''` became `EaD=`
    // and the re-parse failed with an unterminated multiline string.
    const src = dedent`
      k = [false, { x = '''
      END''', a = 1 }, 9, false]
    `;
    const obj = parse(src) as any;
    obj.k.splice(0, 1);
    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual(dedent`
      k = [{ x = '''
      END''', a = 1 }, 9, false]
    `);
  });

  test('restoring anchored rows with a nested inline table replacement (seed 19506 alt.1)', () => {
    const src = dedent`
      k = [false, { x = '''
      END''', a = 1 }, 9, false]
    `;
    const obj = parse(src) as any;
    obj.k.splice(0, 1);
    obj.k[0].a = { nested: true };
    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual(dedent`
      k = [{x = "END", a = {nested = true}}, 9, false]
    `);
  });

  test('restoring anchored rows after removing the trailing duplicate (seed 19506 alt.2)', () => {
    const src = dedent`
      k = [false, { x = '''
      END''', a = 1 }, 9, false]
    `;
    const obj = parse(src) as any;
    obj.k.splice(0, 1);
    obj.k.pop();
    obj.k[0].x = "changed";
    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual(dedent`
      k = [{x = "changed", a = 1}, 9]
    `);
  });

  test('appending an AOT entry keeps an emptied dotted-key parent in the previous entry (seed 21525)', () => {
    // Deleting the last key of a dotted key (`vyujik.bwe`) leaves `vyujik = {}`
    // inside entry 0. The following [[a]] entry must not absorb or replace it.
    const src = dedent`
      [[a]]
      vyujik.bwe = 1
    `;
    const obj = parse(src) as any;
    delete obj.a[0].vyujik.bwe;
    obj.a.push({ k93: true });
    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual(dedent`
      [[a]]
      vyujik = {}
      [[a]]
      k93 = true
    `);
  });

  test('appending an AOT entry after a nested array sub-table (seed 21525 alt.1)', () => {
    const src = dedent`
      [[a]]
      child.value = 1

      [a.child.deep]
      x = true
    `;
    const obj = parse(src) as any;
    obj.a.push({ child: { value: 2 }, tail: [1, 2] });
    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[a]]
      child.value = 1
      
      [a.child.deep]
      x = true

      [[a]]
      child.value = 2
      tail = [ 1, 2 ]
    `);
    expect(parse(result)).toEqual(obj);
  });

  test('preserves dotted keys when appending consecutive AOT entries', () => {
    const src = dedent`
      [[items]]
      child.value = 1
    `;
    const obj = parse(src) as any;
    obj.items.push({ child: { value: 2 } }, { child: { value: 3 } });

    const result = patch(src, obj);

    expect(result).toEqual(dedent`
      [[items]]
      child.value = 1

      [[items]]
      child.value = 2

      [[items]]
      child.value = 3
    `);
    expect(parse(result)).toEqual(obj);
  });

  test('appending an AOT entry does not drop an empty nested object during dotted-key flattening', () => {
    const src = dedent`
      [[a]]
      child.value = 1

      [a.child.deep]
      x = true
    `;
    const obj = parse(src) as any;
    obj.a.push({ child: { empty: {}, value: 2 }, tail: [1, 2] });

    const result = patch(src, obj);

    expect(result).toEqual(dedent`
      [[a]]
      child.value = 1

      [a.child.deep]
      x = true

      [[a]]
      child.empty = {}
      child.value = 2
      tail = [ 1, 2 ]
    `);
    expect(parse(result)).toEqual(obj);
  });

  test('appending an AOT entry while preserving an empty prefix sub-table (seed 21525 alt.2)', () => {
    const src = dedent`
      [[a]]
      vyujik.bwe = 1

      [a.vyujik.cvf]
    `;
    const obj = parse(src) as any;
    delete obj.a[0].vyujik.bwe;
    obj.a.push({ k93: { nested: false } });
    const result = patch(src, obj);
    expect(parse(result)).toEqual(obj);
    expect(result).toEqual(dedent`
      [[a]]

      [a.vyujik.cvf]

      [[a]]
      k93 = { nested = false }
    `);
  });

// FIXME(seed 30330): collapsing a dotted key whose value is a multiline array
// into a flat array leaked the old closing `]` delimiter.  The diff truncates
// `b.c` (an implicit table) to `b` and replaces its multiline-array value with
// the new array, but the preserved trailing comma (`preserveFormatting` copying
// the old array's trailing comma onto the regenerated value) was not accounted
// for in the replacement's `loc.end`, so the closing `]` collided with the
// comma and produced `b = [true, "x", "y",,` — "Consecutive commas in array".
// Fixed by widening the replacement's `loc.end` when a trailing comma is added.
test('collapsing a multiline-array dotted key into a flat array (seed 30330)', () => {
  const src = dedent`
    a5 = [1]

    h.z = {
        b.c = [
        true,
        8,
    ],
    }
  `;

  const obj = parse(src) as any;
  obj.h.z.b = [true, 'x', 'y'];

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a5 = [1]

    h.z = {
        b = [true, "x", "y",],
    }
  `);
});

test('collapsing a multiline-array dotted key into an inline table (seed 30330 alt.1)', () => {
  const src = dedent`
    a5 = [1]

    h.z = {
        b.c = [
        true,
        8,
    ],
    }
  `;
  const obj = parse(src) as any;
  obj.h.z.b = { x: true, y: 'tail' };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a5 = [1]

    h.z = {
        b.x = true,
        b.y = "tail",
    }
  `);
});

test('collapsing a multiline-array dotted key into an empty array (seed 30330 alt.2)', () => {
  const src = dedent`
    h.z = {
        b.c = [
        true,
        8,
    ],
        sibling = 1,
    }
  `;
  const obj = parse(src) as any;
  obj.h.z.b = [];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    h.z = {
        b = [],
        sibling = 1,
    }
  `);
});


// FIXME(seed 31662): collapsing a dotted key to a scalar while a section
// `[b.y]` (with its own leading comment) extends the `b` prefix threw
// "Cannot read properties of undefined (reading 'type')".  The key-truncation
// sibling sweep iterated the live items array while removeMember() spliced the
// section AND its leading comment, so the next index read past the shrunk
// array.  Fixed by iterating a snapshot of the items.
test('collapsing a dotted key whose prefix has a section sibling (seed 31662)', () => {
  const src = dedent`
      b.x = -inf
      # c
      [b.y]
    `;

  const obj = parse(src) as any;
  obj.b = 2244;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    b = 2244
  `);
});



// FIXME(seed 35943): removing one element from a multiline array that holds
// duplicate scalar values ABOVE a nested multiline array made the diff resolve
// the deletion as a chain of Moves (the duplicate `true`s are indistinguishable,
// so the walk treated the scalars after them as "moved" into place, drifting the
// nested array right one slot) instead of a single in-place Remove.  The writer
// then relocated the nested array and corrupted its tail — the closing `"""` of
// its last multiline string was dropped and the DateTime slid onto extra spaces
// ("Unterminated multiline").  Fixed by identifying the displaced element as a
// surplus duplicate (more copies in `before` than `after`) and removing it in
// place, matching the existing multiline-safety guard.
test('removing one of several duplicate scalars above a nested multiline array (seed 35943)', () => {
  const src = dedent`
      [[g--]]
      v = ['''
      a
      b
      ''', true, true, true, 50190.5, 826, ["""
      c
      d
      """, """
      e
      f
      """, 2068-08-05T05:20:32]]
    `;

  const obj = parse(src) as any;
  obj["g--"][0].v.splice(1, 1);

  const result = patch(src, obj, { trailingComma: true });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[g--]]
    v = ['''
    a
    b
    ''', true, true, 50190.5, 826, ["""
    c
    d
    """, """
    e
    f
    """, 2068-08-05T05:20:32]]
  `);
});


test('regression for fuzz seed 37465', () => {
  const src = dedent`
    [[n.a.x]]
    b = true

    [n]
    c = 1
  `;

  const obj = parse(src) as any;
  obj.n.a = 42;

  const result = patch(src, obj, { inlineTableStart: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [n]
    c = 1
    a = 42
    `);
});



test('regression for fuzz seed 40181', () => {
  const src = dedent`
    a = [1, false, [
        2,
        "x"
    ]]
  `;

  const obj = parse(src) as any;
  obj.a.splice(1, 1);

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = [1, [
        2,
        "x"
    ]]
    `);
});


test('regression for fuzz seed 41613', () => {
  const src = dedent`
    [a.b]
    x = 1
  `;

  const obj = parse(src) as any;
  obj.a.b = [{ p: false }];

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[a.b]]
    p = false
    `);
});

test('regression for fuzz seed 43159', () => {
  const src = dedent`
    a = """
    -x
    y"""
    "|t" = 99
    # c
    z = 1
  `;

  const obj = parse(src) as any;
  obj["|t"] = { k8: { k36: { k89: { k83: "x", k28: "y", k10: 865 } } } };

  const result = patch(src, obj, { inlineTableStart: 2, updateOrder: true, trailingNewline: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = """
    -x
    y"""
    # c
    z = 1

    ["|t"]
    k8 = { k36 = { k89 = { k83 = "x", k28 = "y", k10 = 865 } } }
    `);
});

test('regression for fuzz seed 43199', () => {
  const src = dedent`
    a.p37xq = 61459
    [[a.l1.zoyksoh]]
    x = 1
  `;

  const obj = parse(src) as any;
  obj.a.l1 = -4489;

  const result = patch(src, obj, { inlineTableStart: 0, updateOrder: true });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a.p37xq = 61459
    a.l1 = -4489
    `);
});

test('regression for fuzz seed 46522', () => {
  const src = dedent`
    [[y]]
    a.t = true
  `;

  const obj = parse(src) as any;
  const entry = obj.y[0].a;
  entry.k75 = entry.t;
  delete entry.t;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[y]]
    a.k75 = true
    `);
});

test('regression for fuzz seed 54607', () => {
  const src = dedent`
    vvyka = [{
        a = 1,
    }, """
    EY""", 'tail']
  `;

  const obj = parse(src) as any;
  obj.vvyka[1] = -3320;
  obj.vvyka.splice(2, 1);

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    vvyka = [{
        a = 1,
    }, -3320]
    `);
});

test('regression for fuzz seed 61827', () => {
  const src = dedent`
    q = {
        "".x = 1,
        "".y = 2,
    }
  `;

  const obj = parse(src) as any;
  obj.q = { k47: 2555 };

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    q = {
        k47 = 2555
    }
    `);
});

test('regression for fuzz seed 62163', () => {
  const src = dedent`
    [[""]]
    w4 = "x"
    [["".Lpfz]]
    xwd = 5
  `;

  const obj = parse(src) as any;
  obj[""][0]["Lpfz"] = [];

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    w4 = "x"
    Lpfz = []
    `);
});

test('regression for fuzz seed 62263', () => {
  const src = dedent`
    a = [1, [false, true, '''
    x
    y'''], { a."b" = """
    ,
    rOuMBE7LfK|o|RI""", c.d = """
    YI~(<
    $Km2l
    w#""" }, true, 2, "z"]
  `;

  const obj = parse(src) as any;
  obj.a[1] = true;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = [1, true, { a."b" = """
    ,
    rOuMBE7LfK|o|RI""", c.d = """
    YI~(<
    $Km2l
    w#""" }, true, 2, "z"]
    `);
});

test('regression for fuzz seed 65785', () => {
  const src = dedent`
    [a.b.c]

    [d]

    [f]
  `;

  const obj = parse(src) as any;
  obj.a.b = { k: 4 };
  delete obj.d;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [a]
    b = { k = 4 }

    [f]
    `);
});

test('regression for fuzz seed 67221', () => {
  const src = dedent`
    [""]
    a = 1

    [["".b.c]]
    d = 2
  `;

  const obj = parse(src) as any;
  obj[""].b.c.splice(0, 1);

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    a = 1
    b.c = []
    `);
});

test('regression for fuzz seed 68244', () => {
  const src = dedent`
    ["".a]
    x = 1

    ["".b.c]
    y = 2
  `;

  const obj = parse(src) as any;
  obj[""].b = 5;

  const result = patch(src, obj, { inlineTableStart: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    "".b = 5

    ["".a]
    x = 1
    `);
});

test('regression for fuzz seed 68861', () => {
  const src = dedent`
    [t]
    xepe5 = ['''
    n
    J
    ''', "v", -1, true, [
        -2,
        'x',
    ]]
  `;

  const obj = parse(src) as any;
  obj.t.xepe5.splice(2, 0, true);

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [t]
    xepe5 = ['''
    n
    J
    ''', "v", true, -1, true, [
        -2,
        'x',
    ]]
    `);
});

test('regression for fuzz seed 78079', () => {
  const src = dedent`
    ["".i3asc2k3y]
    a = false

    [""]
    b = 1
  `;

  const obj = parse(src) as any;
  obj[""].i3asc2k3y = "X";

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    b = 1
    i3asc2k3y = "X"
    `);
});

test('regression for fuzz seed 82825', () => {
  const src = dedent`
    x = { "".1.w46j = -916648, "".e-0cxz9.";" = "v" }
  `;

  const obj = parse(src) as any;
  obj.x[""] = "moq45";

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    x = { "" = "moq45" }
    `);
});

test('regression for fuzz seed 86547', () => {
  const src = dedent`
    b.c.d = [01:48:53, { iuqh = 7544.95655 }, "s", false]
  `;

  const obj = parse(src) as any;
  obj.b.c.d[0] = false;
  obj.b.c.d[1].iuqh = new Date('2010-12-09T00:00:00.000Z');

  const result = patch(src, obj, { trailingComma: true, bracketSpacing: true, inlineTableStart: 2 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    b.c.d = [false, { iuqh = 2010-12-09T00:00:00.000Z, }, "s", false]
    `);
});

test('regression for fuzz seed 86724', () => {
  const src = dedent`
    [[x_i42]]
    m = 1
    wxq = 2
  `;

  const obj = parse(src) as any;
  obj.x_i42 = [new Date('2008-09-12T00:00:00.000Z'), new Date('2031-08-14T00:00:00.000Z')];

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    x_i42 = [ 2008-09-12T00:00:00.000Z, 2031-08-14T00:00:00.000Z ]
    `);
});

test('regression for fuzz seed 121096', () => {
  const src = dedent`
    wn9c0 = [ 192915 ]
  `;

  const obj = parse(src) as any;
  obj.wn9c0[0] = { k21: 'zxZ' };

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    wn9c0 = [ { k21 = "zxZ" } ]
    `);
});

test('regression for fuzz seed 129645', () => {
  const src = dedent`
    [[""]]
    x = 1
    a = 2

    [[""."=M._!wD>]".l8401w1]]
    k.Bh = 1
    wix2 = 2
  `;

  const obj = parse(src) as any;
  obj[''][0]['=M._!wD>]']['l8401w1'][0] = 4567;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    x = 1
    a = 2

    [""."=M._!wD>]"]
    l8401w1 = [ 4567 ]
    `);
});

test('regression for fuzz seed 136292', () => {
  const src = dedent`
    [x]
    a = 1

    [[x.y]]
    b = 2
  `;

  const obj = parse(src) as any;
  delete obj.x;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent``);
});

test('regression for fuzz seed 136865', () => {
  const src = dedent`
    [[ng.tll]]
    a = 1
    b = 2
  `;

  const obj = parse(src) as any;
  obj.ng.tll = [{ k8: 187, k78: [3357.17] }, -4619];

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [ng]
    tll = [ { k8 = 187, k78 = [ 3357.17 ] }, -4619 ]
    `);
});

test('regression for fuzz seed 179377', () => {
  const src = dedent`
    o4s = [false, '''
    aaa''', 30325, false, '''
    bbb
    ccc''', false, "x", 'y']
  `;

  const obj = parse(src) as any;
  obj.o4s[1] = false;
  obj.o4s.splice(3, 1);

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    o4s = [false, false, 30325, '''
    bbb
    ccc''', false, "x", 'y']
    `);
});

test('regression for fuzz seed 186384', () => {
  const src = dedent`
    K = { iw.h6dhsnnqm.ho = false }
  `;

  const obj = parse(src) as any;
  obj.K.iw.h6dhsnnqm = { k75: false, k85: 66.66 };

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    K = { iw.h6dhsnnqm.k75 = false, iw.h6dhsnnqm.k85 = 66.66 }
    `);
});

test('regression for fuzz seed 208822', () => {
  const src = dedent`
    zrrm9 = ["a", ["fn", 1, false, true, "K", 2, "PLAIN", """
    q9
    FB""", 3], 4]
  `;

  const obj = parse(src) as any;
  obj.zrrm9[1][2] = true;
  obj.zrrm9[1].splice(6, 1);

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    zrrm9 = ["a", ["fn", 1, true, true, "K", 2, """
    q9
    FB""", 3], 4]
    `);
});

test('regression for fuzz seed 224081', () => {
  const src = dedent`
    [[""]]
    a = 1

    ["".o96]
    GD64qOzFQn = { x.fj = "abc" }
  `;

  const obj = parse(src) as any;
  delete obj[""][0].o96.GD64qOzFQn.x.fj;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1

    ["".o96]
    GD64qOzFQn = {  x = {} }
    `);
});

test('regression for fuzz seed 272851', () => {
  // A nested inline table whose only key holds a multiline string is emptied,
  // then re-populated with a short key. The multiline string's content lines
  // are not collapsed, so the trailing sibling of the enclosing inline table
  // is swallowed into the nested table.
  const src = dedent`
    o6z = { ut = { g7k5gct = { kr9 = """
    Bz5~
    5
    """ } }, w.x = 5 }
  `;

  const obj = parse(src) as any;
  obj.o6z.ut.g7k5gct = { k12: "OGB" };

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  // The sibling `w.x` must stay a sibling of `ut` inside `o6z`, not be
  // absorbed into `ut`.
  expect((parse(result) as any).o6z).toEqual({ ut: { g7k5gct: { k12: 'OGB' } }, w: { x: 5 } });
  expect(result).toEqual(dedent`
    o6z = { ut = { g7k5gct = { k12 = "OGB" } }, w.x = 5 }
  `);
});

test('regression for fuzz seed 299772 (AOT entry replaced by scalar)', () => {
  // Replacing the first entry of an array-of-tables with a scalar collapses
  // the whole AOT to a plain array — the regenerated `hc8v = [...]` KV must
  // replace ALL the old [[hc8v]] entries, not just entry 0.
  const src = dedent`
    [[hc8v]]
    a = 1
    [[hc8v]]
    b = 2
  `;

  const obj = parse(src) as any;
  obj.hc8v[0] = -1937;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    hc8v = [ -1937, { b = 2 } ]
  `);
});

test('regression for fuzz seed 299772 (LocalTime truncated by truncateZeroTimeInDates)', () => {
  // A LocalTime (time-only) must never be collapsed to a date when
  // truncateZeroTimeInDates is enabled — its internal base date is year 0,
  // so truncating it emitted `0NaN-NaN-NaN`.
  const src = dedent`
    nm5drkk.p9izjo3 = 00:00:00
    other = 1
  `;

  const obj = parse(src) as any;
  // Touch an unrelated key so patch() re-renders the untouched LocalTime.
  obj.other = 2;

  const result = patch(src, obj, { truncateZeroTimeInDates: true, minimumDecimals: 1 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    nm5drkk.p9izjo3 = 00:00:00
    other = 2.0
  `);
});

test('regression for fuzz seeds 358055 / 362151 (deleting the first table and collapsing a later table to a scalar)', () => {
  // Deleting the first table (`[v8]`) AND collapsing a later table (`[s]`) to
  // a scalar in the same patch left the hoisted `s = 282` KV on a phantom
  // (negative) line, crashing the writer with `undefined.length`.
  const src = dedent`
    [v8]
    x = 1

    [other]
    x = 1

    [s]
    y = 1
  `;

  const obj = parse(src) as any;
  obj.s = 282;
  delete obj.v8;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    s = 282

    [other]
    x = 1
  `);
});

test('regression for fuzz seed 421965 (moving a multiline string to the front and removing the tail)', () => {
  // Changing index 2 to `false` duplicates the leading `false`, so the diff
  // moves the multiline string from index 1 to index 0 and removes the tail.
  // The move relocates the multiline string across lines and drops its closing
  // delimiter, merging `false` into the string's content.
  const src = dedent`
    q7_8 = [false, """
    AAA
    """, "z"]
  `;

  const obj = parse(src) as any;
  obj.q7_8[2] = false;
  obj.q7_8.splice(0, 1);

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    q7_8 = ["""
    AAA
    """, false]
  `);
});

test('regression for fuzz seed 460447 (table replaced by an array-of-tables drops the second entry)', () => {
  // Replacing a plain table `[jv_c.g5y2632gh]` with a two-element array turns
  // it into an array-of-tables.  parseJS renders each array element as its
  // own `[[key]]` section, but the table→AOT branch only grabbed `items[0]`,
  // silently dropping entry 1 (and its nested sub-table).
  const src = dedent`
    [jv_c.g5y2632gh]
    k78 = "a"
    k59 = "b"
    k53 = 1
  `;

  const obj = parse(src) as any;
  obj.jv_c.g5y2632gh = [
    { k78: 'a', k59: 'b', k53: 1 },
    { k61: 'NGbdHzIsNOmfVz', k21: 3835, k9: { k10: 2198, k26: 'oGNuD5FeWfa6QP0AVy' } },
  ];

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[jv_c.g5y2632gh]]
    k78 = "a"
    k59 = "b"
    k53 = 1

    [[jv_c.g5y2632gh]]
    k61 = "NGbdHzIsNOmfVz"
    k21 = 3835
    k9 = { k10 = 2198, k26 = "oGNuD5FeWfa6QP0AVy" }
  `);
});

test('regression for fuzz7 seed 112 (removing nested AOT item before adding parent entry)', () => {
  const src = dedent`
    [[root]]
    id = "first"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "one"

    [[root.branch.items]]
    id = "two"

    [[root]]

    [root.branch]
    value = 2
  `;

  const obj = parse(src) as any;
  obj.root[0].branch.items.splice(0, 1);
  obj.root.splice(0, 0, { id: 'first', added: 1 });

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[root]]
    id = "first"
    added = 1

    [[root]]
    id = "first"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "two"

    [[root]]

    [root.branch]
    value = 2
  `);
});

test('regression for fuzz7 seed 112 with inline formatting', () => {
  const src = dedent`
    [[root]]
    id = "first"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "one"

    [[root.branch.items]]
    id = "two"

    [[root]]

    [root.branch]
    value = 2
  `;

  const obj = parse(src) as any;
  obj.root[0].branch.items.splice(0, 1);
  obj.root.splice(0, 0, { id: 'first', added: 1 });

  const result = patch(src, obj, { inlineTableStart: 1 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[root]]
    id = "first"
    added = 1

    [[root]]
    id = "first"
    branch = { value = 1, items = [ { id = "two" } ] }

    [[root]]

    [root.branch]
    value = 2
  `);
});

test('does not reuse nested AOT section formatting from an unrelated array', () => {
  const src = dedent`
    [[root]]
    id = "one"
    branch = { value = 1 }

    [[other]]
    id = "other"

    [other.branch]
    value = 2

    [[other.branch.items]]
    id = "source"
  `;

  const obj = parse(src) as any;
  obj.root.push({ id: 'two', branch: { value: 3 } });

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[root]]
    id = "one"
    branch = { value = 1 }

    [[root]]
    id = "two"
    branch = { value = 3 }

    [[other]]
    id = "other"

    [other.branch]
    value = 2

    [[other.branch.items]]
    id = "source"
  `);
});

test('keeps mixed arrays inline when a neighboring AOT entry uses table-array sections', () => {
  const src = dedent`
    [[root]]
    id = "one"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "old"
  `;

  const obj = parse(src) as any;
  obj.root.push({ id: 'two', branch: { value: 2, items: [{ id: 'new' }, 'text'] } });

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[root]]
    id = "one"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "old"

    [[root]]
    id = "two"

    [root.branch]
    value = 2
    items = [ { id = "new" }, "text" ]
  `);
});

test('keeps style of AOT of sibling when adding a new entry', () => {
  const src = dedent`
    [[root]]
    id = "one"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "old"
  `;

  const obj = parse(src) as any;
  obj.root.push({ id: 'two', branch: { value: 2, items: [{ id: 'new' }] } });

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[root]]
    id = "one"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "old"

    [[root]]
    id = "two"

    [root.branch]
    value = 2

    [[root.branch.items]]
    id = "new"
  `);
});

test('does not borrow nested AOT section style from another parent entry', () => {
  const src = dedent`
    [[root]]
    id = "first"

    [[root.items]]
    id = "section-style"

    [root.items.branch]
    value = 1

    [[root]]
    id = "second"

    [[root.items]]
    id = "inline-style"
    branch = { value = 2 }
  `;

  const obj = parse(src) as any;
  obj.root[1].items.push({ id: 'new', branch: { value: 3 } });

  const result = patch(src, obj);

  expect(parse(result)).toEqual(obj);
  expect(result.match(/^\[root\.items\.branch\]$/gm)).toHaveLength(1);
  expect(result).toContain('branch = { value = 3 }');
});

test('does not apply nested table style to an array value at the same path', () => {
  const src = dedent`
    [[root]]
    id = "one"

    [root.branch]
    value = 1
  `;

  const obj = parse(src) as any;
  obj.root.push({ id: 'two', branch: [{ value: 2 }] });

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[root]]
    id = "one"

    [root.branch]
    value = 1

    [[root]]
    id = "two"
    branch = [ { value = 2 } ]
  `);
});

test('preserves section headers through multiple nested AOT levels', () => {
  const src = dedent`
    [[root]]
    id = "one"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "old-item"

    [[root.branch.items.parts]]
    name = "old-part"
  `;

  const obj = parse(src) as any;
  obj.root.push({
    id: 'two',
    branch: { value: 2, items: [{ id: 'new-item', parts: [{ name: 'new-part' }] }] }
  });

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[root]]
    id = "one"

    [root.branch]
    value = 1

    [[root.branch.items]]
    id = "old-item"

    [[root.branch.items.parts]]
    name = "old-part"

    [[root]]
    id = "two"

    [root.branch]
    value = 2

    [[root.branch.items]]
    id = "new-item"

    [[root.branch.items.parts]]
    name = "new-part"
  `);
});


test('respects inlineTableStart when adding a nested branch table', () => {
  const src = dedent`
    [root]
    name = "r"
  `;

  const obj = parse(src) as any;
  obj.root.branch = { value: 1 };

  const result = patch(src, obj, { inlineTableStart: 1 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [root]
    name = "r"
    branch = { value = 1 }
  `);
});

test('regression for fuzz seed 599513: moving a multiline inline table left corrupts its interior rows', () => {
  // Changing index 0 from a long string to `true` makes the diff align the
  // pre-existing `true` (index 1) with it, producing a Move of the multiline
  // inline table toward the front of a shared-line array.  insert()'s rigid
  // horizontal translation dragged the table's interior rows to negative
  // columns, and toTOML then emitted `,-1.5nx=` (value before key, leading
  // comma) — invalid TOML.
  const src = dedent`
    a = ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', true, {
        nx = -1.5,
        bv = 94479.23159,
    }, true]
  `;

  const obj = parse(src) as any;
  obj.a[0] = true;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = [true, true, {
        nx = -1.5,
        bv = 94479.23159,
    }, true]
  `);
});

test('appending a primitive to a nested AOT after an interleaved table preserves the value', () => {
  const src = dedent`
    [[group.cluster]]
    id = "first"
    [[group.cluster.route]]
    id = "first-route"
    value = 1
    [[group.cluster.route]]
    id = "second-route"
    value = 2

    [[group.cluster]]
    id = "second"
    [[group.cluster.route]]
    id = "third-route"
    value = 3

    [noise]
    value = 0

    [[group.cluster]]
    id = "third"
    [group.cluster.route.args]
    value = 4
  `;

  const obj = parse(src) as any;
  obj.group.cluster[1].route[1] = 831;

  const result = patch(src, obj);
  expect(result).toEqual(dedent`
    [[group.cluster]]
    id = "first"
    [[group.cluster.route]]
    id = "first-route"
    value = 1
    [[group.cluster.route]]
    id = "second-route"
    value = 2

    [[group.cluster]]
    id = "second"
    route = [ { id = "third-route", value = 3 }, 831 ]

    [noise]
    value = 0

    [[group.cluster]]
    id = "third"
    [group.cluster.route.args]
    value = 4
  `);
  expect(parse(result)).toEqual(obj);
});

test('regression for fuzz seed 742554 (non-contiguous AOT sub-table skipped on append)', () => {
  // `[[y."!"]]` is a sub-table of `y` entry 0, but it is separated from the
  // `[[y]]` header by an unrelated `[[c]]` section.  Appending a new `y`
  // entry must land AFTER that trailing sub-table, or the new `[[y]]`
  // header cuts in front of it and TOML re-associates `!` with entry 1.
  const src = dedent`
    [[y]]
    a = 1

    [[c]]
    b = 2

    [[y."!"]]
    ll = 3
  `;
  const obj = parse(src, { integersAsBigInt: false }) as any;
  obj.y.push({ k33: 4597 });
  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    [[y]]
    a = 1

    [[c]]
    b = 2

    [[y."!"]]
    ll = 3

    [[y]]
    k33 = 4597
  `);
});

test('regression for fuzz seed 863085 (delete dotted key empties nested inline table)', () => {
  // A nested inline table `nn` holds a single dotted key `"k1".k2.k3` whose
  // value is a multiline string, so `nn` spans several lines. Deleting the
  // last segment (`k3`) empties the dotted prefix to `{}` and re-serialises
  // `nn` as `{  k1.k2 = {} }`. The re-materialisation collapsed `nn` to a
  // single line but left its `loc.end` on the multiline string's old end
  // line, so the enclosing table's trailing siblings `sib1`/`sib2` were
  // pulled inside `nn`.
  const src = dedent`
    root = { nn = { "k1".k2.k3 = '''
    AAA
    BBB''' }, sib1 = "x", sib2 = "y" }
  `;

  const obj = parse(src) as any;
  delete obj.root.nn.k1.k2.k3;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  // `sib1`/`sib2` must stay siblings of `nn` inside `root`, not be absorbed
  // into `nn`.
  expect((parse(result) as any).root).toEqual({
    nn: { k1: { k2: {} } },
    sib1: 'x',
    sib2: 'y',
  });
  expect(result).toEqual(dedent`
    root = { nn = {  k1.k2 = {} }, sib1 = "x", sib2 = "y" }
  `);
});

test('regression for fuzz seed 1020868 (empty sub-table of an AOT entry leaks the entry index)', () => {
  // Deleting `fv.dtmo2qe` empties `fv` to `{}`.  `change.path` is the JS-object
  // path `["", 0, "fv", "dtmo2qe"]`, whose parent prefix `["", 0, "fv"]`
  // interleaves the numeric AOT entry index.  Materialising the parent with
  // that prefix emitted `["".0.fv]` and the re-parse nested `fv` under a key
  // literally named "0".  The in-place materialisation must use the CST key
  // `["", "fv"]` instead.
  const src = dedent`
    [[""]]
    x = 1

    ["".fv.dtmo2qe]
    y = 2
  `;

  const obj = parse(src, { integersAsBigInt: false }) as any;
  delete obj[''][0].fv.dtmo2qe;

  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    x = 1

    ["".fv]
  `);
});

test('regression for fuzz seed 1024477 (table to AOT misplaces a nested sub-table)', () => {
  // Changing a table into an array-of-tables whose first entry holds a nested
  // object (depth >= inlineTableStart) forces that object out into a separate
  // `[key.sub]` section.  It must land directly after its `[[key]]` entry, not
  // after a later entry — otherwise the re-parse reassigns the sub-table to
  // the wrong array element.
  const src = dedent`
    tp6.":" = 451070
  `;

  const obj = parse(src) as any;
  obj.tp6 = [
    { k61: 439, k41: { k96: new Date('2012-04-07T00:00:00.000Z') } },
    { k76: -2790, k10: 1301, k89: 798.6 },
  ];

  const result = patch(src, obj, { inlineTableStart: 2, minimumDecimals: 2 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[tp6]]
    k61 = 439.00

    [tp6.k41]
    k96 = 2012-04-07T00:00:00.000Z

    [[tp6]]
    k76 = -2790.00
    k10 = 1301.00
    k89 = 798.60
  `);
});

// Regression for fuzz seed 1137525: the diff emits `Remove[1], Add[2], Add[3],
// Remove[6]` for a multiline array where a duplicate scalar was inserted and a
// scalar was removed.  reorder() used to move the higher-index `Remove[6]` in
// front of the two Adds, so it was applied against the ORIGINAL array — index 6
// is `"g"`, not the surplus duplicate `"f"` (source index 5) — and the wrong
// element was removed.  The fix: reorder() now treats a same-array Add or Move
// as a barrier (a Remove emitted after it is in post-shift coordinates and must
// stay after it), while still crossing length-preserving Edits (seed 50448) and
// Adds/Moves in a DIFFERENT array context (seeds 84522/473477).  The naive
// `removedBefore--` unconditional (commit d17e606) regressed seeds 761/3093.
test('regression for fuzz seed 1137525 (remove leaps past interleaved adds on reorder)', () => {
  // `"b"` becomes `"c"` (a duplicate of the existing `"c"`), `["x"]` is
  // inserted, a second `"c"` is inserted, and `"f"` is dropped.  The diff
  // emits `Remove[1], Add[2], Add[3], Remove[6]`; the last Remove must stay
  // after the Adds, where index 6 is the surplus duplicate `"f"`.
  const src = dedent`
    nea32 = ["a", "b", "c", "d", "e", "f", "g"]
  `;

  const obj = parse(src) as any;
  obj.nea32 = ['a', 'c', ['x'], 'c', 'd', 'e', 'g'];

  const result = patch(src, obj);
  expect(result).toEqual(dedent`
    nea32 = ["a", "c", ["x"], "c", "d", "e", "g"]
    `);
  expect(parse(result)).toEqual(obj);

});

// FIXME: patching a COMPACT inline array (no spaces after commas) with the
// interleaved remove/add pattern drops the commas between neighbouring
// elements.  The spaced form round-trips correctly (see the 1137525 regression
// above); only the compact form is affected.  Currently produces
// `arr = ["a""c", ["x"], "c","d","e""g"]` — the commas after `"a"` and `"e"`
// are lost, so the re-parse reads `"a""c"` / `"e""g"` as single strings and the
// round-trip fails.
test('compact inline array loses commas on interleaved remove/add (fuzz seed 1137525 variant)', () => {
  const src = dedent`
    arr = ["a","b","c","d","e","f","g"]
  `;

  const obj = parse(src) as any;
  obj.arr = ['a', 'c', ['x'], 'c', 'd', 'e', 'g'];

  const result = patch(src, obj);
  expect(result).toEqual(dedent`
    arr = ["a","c",["x"],"c","d","e","g"]
    `);

  expect(parse(result)).toEqual(obj);
});

test('regression for fuzz seed 1285105 (AOT collapsed to static array with non-contiguous sub-table)', () => {
  // A top-level `[[""]]` and a later non-contiguous sub-table
  // `["".c47eko_.bog8_vy3w]` (separated by an unrelated `[other]`) share the
  // `""` key prefix.  Collapsing `""` to a static (non-object) array leaves
  // the prefix-extended sub-table behind, which re-parse rejects with
  // "Cannot add to static array".  The sub-table must be removed too.
  const src = dedent`
    [[""]]
    a = 1

    [other]
    b = 2

    ["".c47eko_.bog8_vy3w]
    c = 3
  `;

  const obj = parse(src, { integersAsBigInt: false }) as any;
  obj[''] = [[1, 2]];

  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    "" = [ [ 1, 2 ] ]

    [other]
    b = 2
  `);
});

test('regression for fuzz seed 1428499 (delete implicit sub-table of an AOT entry)', () => {
  // Deleting the intermediate key of a nested array-of-tables inside a `""`
  // AOT entry.  The change path is `["", 0, "sub"]` — JS-object coordinates
  // carrying the numeric AOT entry index — but the nested AOT's CST key is
  // `["", "sub", "q"]` (no index, and `sub` is an implicit table with no
  // section of its own).  The remove handler must strip the AOT index and
  // sweep the prefix-extending sub-AOT, or findByPath throws "Node not found".
  const src = dedent`
    [[""]]
    a = 1

    [["".sub.q]]
    b = 2
  `;

  const obj = parse(src) as any;
  delete obj[''][0]['sub'];

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1
  `);
});

test('regression for fuzz seed 1657445 (AOT entry structural edit emitted as table is flattened back to dotted key)', () => {
  // Under an AOT entry, changing `rw109.kjzi` from an object-shaped subtree
  // (rendered as [["".rw109.kjzi]]) to a scalar must reinsert `rw109.kjzi =` in
  // that SAME entry. parseJS can render the replacement tail as `[rw109]` + row;
  // if we only accept root KeyValue nodes there, the replacement is dropped.
  const src = dedent`
    [[""]]
    a = 1

    [["".rw109.kjzi]]
    x = 2
  `;

  const obj = parse(src) as any;
  obj[''][0].rw109.kjzi = 3495.677246246487;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1
    rw109.kjzi = 3495.677246246487
  `);
});

test('regression for fuzz seed 1674968 (implicit dotted table collapsed to scalar leaves stale children)', () => {
  // `b.c` is an implicit table defined only by the dotted keys `b.c.k1` /
  // `b.c.k2`.  Collapsing `b.c` to a scalar must truncate the key to `b.c`
  // and remove the stale `b.c.k2` sibling — otherwise the surviving dotted
  // child re-defines `b.c` on re-parse ("Value already defined").  The fix:
  // the parent path resolves to a prefix-matched KV, so the sibling sweep has
  // to look in that KV's structural container (the AOT entry) instead.
  const src = dedent`
    [[a]]
    b.c.k1 = 1
    b.c.k2 = 2
  `;

  const obj = parse(src) as any;
  obj.a[0].b.c = 'X';

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[a]]
    b.c = "X"
  `);
});

test('regression for fuzz seed 1845422 (array index leaks into dotted key)', () => {
  const src = dedent`
    [[a]]

    [a.q]
    v = [0, 0, 0, { p.g.h = 3 }]
    `;

  const obj = parse(src) as any;
  // Deleting this dotted leaf should keep `p.g = {}` inside the inline table,
  // but patch injects the array index (`3`) into the key path.
  delete obj.a[0].q.v[3].p.g.h;

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[a]]

    [a.q]
    v = [0, 0, 0, {p.g = {}}]
  `);
});

test('regression for fuzz seed 1947810 (AOT entry edited to scalar under existing parent table)', () => {
  const src = dedent`
    [""]
    x = 1

    [["".u60ke_j3]]
    a = 2
  `;

  const obj = parse(src) as any;
  obj[""].u60ke_j3 = [-3754];

  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    x = 1
    u60ke_j3 = [ -3754 ]
  `);
});

test('collapsing a dotted key to an inline table beside a section sibling (seed 31662 alt.1)', () => {
  const src = dedent`
    b.x = -inf
    # c
    [b.y]
    z = 1
  `;
  const obj = parse(src) as any;
  obj.b = { value: 2244, nested: false };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    b.value = 2244
    b.nested = false
  `);
});

test('collapsing a dotted key to an array beside a section sibling (seed 31662 alt.2)', () => {
  const src = dedent`
    b.x = -inf
    # c
    [b.y]
    z = 1
  `;
  const obj = parse(src) as any;
  obj.b = [2244, 7];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    b = [ 2244, 7 ]
  `);
});

test('removing a duplicate after a nested multiline array (seed 35943 alt.1)', () => {
  const src = dedent`
    [[g--]]
    v = [true, true, 50190.5, ["""
    c
    d
    """, true], true]
  `;
  const obj = parse(src) as any;
  obj["g--"][0].v.splice(0, 1);
  const result = patch(src, obj, { trailingComma: true });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[g--]]
    v = [true, 50190.5, ["""
    c
    d
    """, true], true]
  `);
});

test('replacing a duplicate above a nested multiline array (seed 35943 alt.2)', () => {
  const src = dedent`
    [[g--]]
    v = [true, true, ["""
    c
    d
    """, 2068-08-05T05:20:32], false]
  `;
  const obj = parse(src) as any;
  obj["g--"][0].v[0] = false;
  obj["g--"][0].v.splice(1, 1);
  const result = patch(src, obj, { trailingComma: true });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[g--]]
    v = [
           false, ["""
    c
    d
    """, 2068-08-05T05:20:32], false]
  `);
});

test('collapsing an AOT child to an inline object while its parent table survives (seed 37465 alt.1)', () => {
  const src = dedent`
    [[n.a.x]]
    b = true

    [n]
    c = 1
  `;
  const obj = parse(src) as any;
  obj.n.a = { k: 42, nested: { ok: true } };
  const result = patch(src, obj, { inlineTableStart: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [n]
    c = 1
    a = { k = 42, nested = { ok = true } }
  `);
});

test('collapsing an AOT child to an array while its parent table survives (seed 37465 alt.2)', () => {
  const src = dedent`
    [[n.a.x]]
    b = true

    [n]
    c = 1
  `;
  const obj = parse(src) as any;
  obj.n.a = [42, false];
  const result = patch(src, obj, { inlineTableStart: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [n]
    c = 1
    a = [ 42, false ]
  `);
});

test('removing a scalar before a nested array (seed 40181 alt.1)', () => {
  const src = dedent`
    a = [1, false, [2, "x"], 3, true]
  `;
  const obj = parse(src) as any;
  obj.a.splice(3, 1);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = [1, false, [2, "x"], true]
  `);
});

test('replacing a nested array element while removing its preceding scalar (seed 40181 alt.2)', () => {
  const src = dedent`
    a = [1, false, [2, "x"], 3]
  `;
  const obj = parse(src) as any;
  obj.a[2] = { nested: [2, "x"] };
  obj.a.splice(1, 1);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = [1, {nested = [2, "x"]}, 3]
  `);
});

test('replacing a table with a two-entry array-of-tables (seed 41613 alt.1)', () => {
  const src = dedent`
    [a.b]
    x = 1
  `;
  const obj = parse(src) as any;
  obj.a.b = [{ p: false }, { p: true, nested: { x: 1 } }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[a.b]]
    p = false

    [[a.b]]
    p = true
    nested = { x = 1 }
  `);
});

test('replacing a table with an empty array-of-tables (seed 41613 alt.2)', () => {
  const src = dedent`
    [a.b]
    x = 1
  `;
  const obj = parse(src) as any;
  obj.a.b = [];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [a]
    b = []
  `);
});

test('moving a nested object behind a multiline string while preserving comments (seed 43159 alt.1)', () => {
  const src = dedent`
    a = """
    -x
    y"""
    "|t" = 99
    # c
    z = 1
  `;
  const obj = parse(src) as any;
  obj["|t"] = { k8: { leaf: "x", list: [1, 2] } };
  const result = patch(src, obj, { inlineTableStart: 2, updateOrder: true, trailingNewline: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = """
    -x
    y"""
    # c
    z = 1

    ["|t"]
    k8 = { leaf = "x", list = [ 1, 2 ] }
  `);
});

test('moving an array-valued quoted key behind a multiline string (seed 43159 alt.2)', () => {
  const src = dedent`
    a = """
    -x
    y"""
    "|t" = 99
    # c
    z = 1
  `;
  const obj = parse(src) as any;
  obj["|t"] = ["x", { k: false }];
  const result = patch(src, obj, { inlineTableStart: 2, updateOrder: true, trailingNewline: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = """
    -x
    y"""
    "|t" = [ "x", { k = false } ]
    # c
    z = 1
  `);
});

test('collapsing an AOT child to an inline object with a dotted sibling (seed 43199 alt.1)', () => {
  const src = dedent`
    a.p37xq = 61459
    [[a.l1.zoyksoh]]
    x = 1
  `;
  const obj = parse(src) as any;
  obj.a.l1 = { value: -4489, nested: true };
  const result = patch(src, obj, { inlineTableStart: 0, updateOrder: true });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a.p37xq = 61459
    a.l1 = { value = -4489, nested = true }
  `);
});

test('collapsing an AOT child to a mixed array with a dotted sibling (seed 43199 alt.2)', () => {
  const src = dedent`
    a.p37xq = 61459
    [[a.l1.zoyksoh]]
    x = 1
  `;
  const obj = parse(src) as any;
  obj.a.l1 = [-4489, { value: true }];
  const result = patch(src, obj, { inlineTableStart: 0, updateOrder: true });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a.p37xq = 61459
    a.l1 = [ -4489, { value = true } ]
  `);
});

test('renaming an AOT child while changing its value to an inline object (seed 46522 alt.1)', () => {
  const src = dedent`
    [[y]]
    a.t = true
  `;
  const obj = parse(src) as any;
  obj.y[0].a = { k75: { nested: false } };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[y]]
    a.k75 = { nested = false }
  `);
});

test('renaming an AOT child while changing its value to an array (seed 46522 alt.2)', () => {
  const src = dedent`
    [[y]]
    a.t = true
  `;
  const obj = parse(src) as any;
  obj.y[0].a.k75 = [true, false];
  delete obj.y[0].a.t;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[y]]
    a.k75 = [ true, false ]
  `);
});

test('replacing a multiline array entry and removing its following tail (seed 54607 alt.1)', () => {
  const src = dedent`
    vvyka = [{
        a = 1,
    }, """
    EY""", 'tail']
  `;
  const obj = parse(src) as any;
  obj.vvyka[0] = { a: 2, nested: false };
  obj.vvyka.splice(1, 1);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    vvyka = [{
        a = 2,
        nested = false,
    }, 'tail']
  `);
});

test('replacing a multiline array entry with an inline array and retaining the tail (seed 54607 alt.2)', () => {
  const src = dedent`
    vvyka = [{
        a = 1,
    }, """
    EY""", 'tail']
  `;
  const obj = parse(src) as any;
  obj.vvyka[1] = ["new", { ok: true }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    vvyka = [{
        a = 1,
    }, ["new", {ok = true}], 'tail']
  `);
});

test('replacing a dotted-key inline table with an array beside an empty key (seed 61827 alt.1)', () => {
  const src = dedent`
    q = {
        "".x = 1,
        "".y = 2,
    }
  `;
  const obj = parse(src) as any;
  obj.q = [{ x: 1 }, { y: 2 }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[q]]
    x = 1

    [[q]]
    y = 2
  `);
});

test('replacing a dotted-key inline table with a nested object (seed 61827 alt.2)', () => {
  const src = dedent`
    q = {
        "".x = 1,
        "".y = 2,
    }
  `;
  const obj = parse(src) as any;
  obj.q = { nested: { value: 2555 }, other: false };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    q = {
        nested = { value = 2555, },
        other = false
    }
  `);
});

test('changing an AOT nested table from an array to an inline object (seed 62163 alt.1)', () => {
  const src = dedent`
    [[""]]
    w4 = "x"
    [["".Lpfz]]
    xwd = 5
  `;
  const obj = parse(src) as any;
  obj[""][0].Lpfz = { value: 1, nested: true };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    w4 = "x"

    ["".Lpfz]
    value = 1
    nested = true
  `);
});

test('changing an AOT nested table from an array to a scalar (seed 62163 alt.2)', () => {
  const src = dedent`
    [[""]]
    w4 = "x"
    [["".Lpfz]]
    xwd = 5
  `;
  const obj = parse(src) as any;
  obj[""][0].Lpfz = 7;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    w4 = "x"
    Lpfz = 7
  `);
});

test('replacing a nested array item with a multiline literal string (seed 62263 alt.1)', () => {
  const src = dedent`
    a = [1, [false, true, '''
    x
    y'''], { a."b" = 1 }, true, 2, "z"]
  `;
  const obj = parse(src) as any;
  obj.a[1] = `replaced
value`;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(
    'a = [1, "replaced\\nvalue", { a."b" = 1 }, true, 2, "z"]'
  );
});

test('removing the multiline string from a nested array (seed 62263 alt.2)', () => {
  const src = dedent`
    a = [1, [false, true, '''
    x
    y'''], { a."b" = 1 }, true, 2, "z"]
  `;
  const obj = parse(src) as any;
  obj.a[1].splice(2, 1);
  obj.a[1].push({ tail: false });
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = [1, [false, true, {tail = false}], { a."b" = 1 }, true, 2, "z"]
  `);
});

test('collapsing one table while deleting a later sibling table (seed 65785 alt.1)', () => {
  const src = dedent`
    [a.b.c]

    [d]
    x = 1

    [f]
  `;
  const obj = parse(src) as any;
  obj.a.b = [1, 2];
  delete obj.d;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [a]
    b = [ 1, 2 ]

    [f]
  `);
});

test('collapsing one table to an inline object while deleting the last table (seed 65785 alt.2)', () => {
  const src = dedent`
    [a.b.c]

    [d]
    x = 1

    [f]
  `;
  const obj = parse(src) as any;
  obj.a.b = { k: 4, nested: true };
  delete obj.f;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [a]
    b = { k = 4, nested = true }

    [d]
    x = 1
  `);
});

test('emptying an AOT nested array and adding a sibling value (seed 67221 alt.1)', () => {
  const src = dedent`
    [""]
    a = 1

    [["".b.c]]
    d = 2
  `;
  const obj = parse(src) as any;
  obj[""].b.c = [{ value: true }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    a = 1

    [["".b.c]]
    value = true
  `);
});

test('emptying an AOT nested array while retaining the parent as an inline object (seed 67221 alt.2)', () => {
  const src = dedent`
    [""]
    a = 1

    [["".b.c]]
    d = 2
  `;
  const obj = parse(src) as any;
  obj[""].b = { c: [] };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    a = 1
    b.c = []
  `);
});

test('collapsing a section prefix to an inline object with another section before it (seed 68244 alt.1)', () => {
  const src = dedent`
    ["".a]
    x = 1

    ["".b.c]
    y = 2
  `;
  const obj = parse(src) as any;
  obj[""].b = { value: 5, nested: false };
  const result = patch(src, obj, { inlineTableStart: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    "".b = { value = 5, nested = false }

    ["".a]
    x = 1
  `);
});

test('collapsing a section prefix to an array with another section before it (seed 68244 alt.2)', () => {
  const src = dedent`
    ["".a]
    x = 1

    ["".b.c]
    y = 2
  `;
  const obj = parse(src) as any;
  obj[""].b = [5, 6];
  const result = patch(src, obj, { inlineTableStart: 0 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    "".b = [ 5, 6 ]

    ["".a]
    x = 1
  `);
});

test('inserting before a multiline array entry and changing its tail (seed 68861 alt.1)', () => {
  const src = dedent`
    [t]
    xepe5 = ['''
    n
    J
    ''', "v", -1, true, [-2, 'x']]
  `;
  const obj = parse(src) as any;
  obj.t.xepe5.splice(0, 0, { inserted: true });
  obj.t.xepe5[3] = 0;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [t]
    xepe5 = [{inserted = true}, '''
    n
    J
    ''', "v", 0, true, [-2, 'x']]
  `);
});

test('removing an item after a multiline array entry and appending a table (seed 68861 alt.2)', () => {
  const src = dedent`
    [t]
    xepe5 = ['''
    n
    J
    ''', "v", -1, true, [-2, 'x']]
  `;
  const obj = parse(src) as any;
  obj.t.xepe5.splice(2, 1);
  obj.t.xepe5.push({ tail: [1, 2] });
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [t]
    xepe5 = ['''
    n
    J
    ''', "v", true, [-2, 'x'], {tail = [1, 2]}]
  `);
});

test('replacing a section child with an array while retaining the parent table (seed 78079 alt.1)', () => {
  const src = dedent`
    ["".i3asc2k3y]
    a = false

    [""]
    b = 1
  `;
  const obj = parse(src) as any;
  obj[""].i3asc2k3y = ["X", false];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    b = 1
    i3asc2k3y = [ "X", false ]
  `);
});

test('deleting a section child while adding a nested parent value (seed 78079 alt.2)', () => {
  const src = dedent`
    ["".i3asc2k3y]
    a = false

    [""]
    b = 1
  `;
  const obj = parse(src) as any;
  delete obj[""].i3asc2k3y;
  obj[""].c = { nested: true };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    b = 1
    c = { nested = true }
  `);
});

test('collapsing an inline-table empty key to an array (seed 82825 alt.1)', () => {
  const src = dedent`
    x = { "".1.w46j = -916648, "".e-0cxz9.";" = "v" }
  `;
  const obj = parse(src) as any;
  obj.x[""] = ["moq45", 2];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    x = { "" = [ "moq45", 2 ] }
  `);
});

test('collapsing an inline-table empty key to an object with a dotted child (seed 82825 alt.2)', () => {
  const src = dedent`
    x = { "".1.w46j = -916648, "".e-0cxz9.";" = "v" }
  `;
  const obj = parse(src) as any;
  obj.x[""] = { nested: { value: "moq45" } };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    x = { "".nested = { value = "moq45" } }
  `);
});

test('editing an array Date and inserting an inline object (seed 86547 alt.1)', () => {
  const src = dedent`
    b.c.d = [01:48:53, { iuqh = 7544.95655 }, "s", false]
  `;
  const obj = parse(src) as any;
  obj.b.c.d[0] = { time: "01:48" };
  obj.b.c.d.splice(2, 0, [1, 2]);
  const result = patch(src, obj, { trailingComma: true, bracketSpacing: true, inlineTableStart: 2 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    b.c.d = [{ time = "01:48", }, { iuqh = 7544.95655 }, [ 1, 2, ], "s", false]
  `);
});

test('editing an array object and removing its Date neighbour (seed 86547 alt.2)', () => {
  const src = dedent`
    b.c.d = [01:48:53, { iuqh = 7544.95655 }, "s", false]
  `;
  const obj = parse(src) as any;
  obj.b.c.d[1].iuqh = { year: 2010 };
  obj.b.c.d.splice(0, 1);
  const result = patch(src, obj, { trailingComma: true, bracketSpacing: true, inlineTableStart: 2 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    b.c.d = [{ iuqh = { year = 2010, }, }, "s", false]
  `);
});

test('replacing an AOT with two inline objects (seed 86724 alt.1)', () => {
  const src = dedent`
    [[x_i42]]
    m = 1
    wxq = 2
  `;
  const obj = parse(src) as any;
  obj.x_i42 = [{ m: 3, nested: true }, { wxq: 4 }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[x_i42]]
    m = 3
    nested = true

    [[x_i42]]
    wxq = 4
  `);
});

test('replacing an AOT with a mixed array containing a multiline string (seed 86724 alt.2)', () => {
  const src = dedent`
    [[x_i42]]
    m = 1
    wxq = 2
  `;
  const obj = parse(src) as any;
  obj.x_i42 = ["first", `line\nvalue`];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(
    'x_i42 = [ "first", "line\\nvalue" ]'
  );
});

test('moving a multiline literal past duplicate scalars while removing the head (seed 179377 alt.1)', () => {
  const src = dedent`
    o4s = [false, '''
    aaa''', 30325, false, '''
    bbb
    ccc''', false, "x", 'y']
  `;
  const obj = parse(src) as any;
  obj.o4s[1] = false;
  obj.o4s[4] = "changed";
  obj.o4s.splice(0, 1);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    o4s = [false, 30325, false, '''
    changed''', false, "x", 'y']
  `);
});

test('removing a duplicate scalar while replacing the later multiline literal (seed 179377 alt.2)', () => {
  const src = dedent`
    o4s = [false, '''
    aaa''', 30325, false, '''
    bbb
    ccc''', false, "x", 'y']
  `;
  const obj = parse(src) as any;
  obj.o4s[1] = false;
  obj.o4s[4] = { value: "changed" };
  obj.o4s.splice(3, 1);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    o4s = [false, false, 30325, {value = "changed"}, false, "x", 'y']
  `);
});

test('shrinking a dotted inline-table key while adding a sibling key (seed 186384 alt.1)', () => {
  const src = dedent`
    K = { iw.h6dhsnnqm.ho = false }
  `;
  const obj = parse(src) as any;
  obj.K.iw.h6dhsnnqm = { k75: false };
  obj.K.iw.h6dhsnnqm.extra = "x";
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    K = { iw.h6dhsnnqm.k75 = false, iw.h6dhsnnqm.extra = "x" }
  `);
});

test('replacing a dotted inline-table leaf with an array and nested object (seed 186384 alt.2)', () => {
  const src = dedent`
    K = { iw.h6dhsnnqm.ho = false }
  `;
  const obj = parse(src) as any;
  obj.K.iw.h6dhsnnqm = { k75: [false, true], k85: { value: 66.66 } };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    K = { iw.h6dhsnnqm.k75 = [ false, true ], iw.h6dhsnnqm.k85 = { value = 66.66 } }
  `);
});

test('editing and trimming a nested multiline array in a different position (seed 208822 alt.1)', () => {
  const src = dedent`
    zrrm9 = ["a", ["fn", 1, false, true, "K", 2, "PLAIN", """
    q9
    FB""", 3], 4]
  `;
  const obj = parse(src) as any;
  obj.zrrm9[1][1] = { value: 1 };
  obj.zrrm9[1].splice(7, 1);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    zrrm9 = ["a", ["fn", {value = 1}, false, true, "K", 2, "PLAIN", 3], 4]
  `);
});

test('editing a duplicate in a nested multiline array and removing its head (seed 208822 alt.2)', () => {
  const src = dedent`
    zrrm9 = ["a", ["fn", 1, false, true, "K", 2, "PLAIN", """
    q9
    FB""", 3], 4]
  `;
  const obj = parse(src) as any;
  obj.zrrm9[1][2] = true;
  obj.zrrm9[1].splice(0, 1);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    zrrm9 = ["a", [1, true, true, "K", 2, "PLAIN", """
    q9
    FB""", 3], 4]
  `);
});

test('deleting a different dotted leaf inside an AOT inline table (seed 224081 alt.1)', () => {
  const src = dedent`
    [[""]]
    a = 1

    ["".o96]
    GD64qOzFQn = { x.fj = "abc", x.keep = true }
  `;
  const obj = parse(src) as any;
  delete obj[""][0].o96.GD64qOzFQn.x.fj;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1

    ["".o96]
    GD64qOzFQn = { x.keep = true }
  `);
});

test('deleting the last dotted leaf from an AOT inline table branch (seed 224081 alt.2)', () => {
  const src = dedent`
    [[""]]
    a = 1

    ["".o96]
    GD64qOzFQn = { x.fj = "abc" }
  `;
  const obj = parse(src) as any;
  delete obj[""][0].o96.GD64qOzFQn.x.fj;
  delete obj[""][0].o96.GD64qOzFQn.x;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1

    ["".o96]
    GD64qOzFQn = {}
  `);
});

test('repopulating an emptied multiline inline table with an array (seed 272851 alt.1)', () => {
  const src = dedent`
    o6z = { ut = { g7k5gct = { kr9 = """
    Bz5~
    5
    """ } }, w.x = 5 }
  `;
  const obj = parse(src) as any;
  obj.o6z.ut.g7k5gct = { k12: ["O", "G"] };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    o6z = { ut = { g7k5gct = { k12 = [ "O", "G" ] } }, w.x = 5 }
  `);
});

test('repopulating an emptied multiline inline table with a multiline value (seed 272851 alt.2)', () => {
  const src = dedent`
    o6z = { ut = { g7k5gct = { kr9 = """
    Bz5~
    5
    """ } }, w.x = 5 }
  `;
  const obj = parse(src) as any;
  obj.o6z.ut.g7k5gct = { k12: `O\nG` };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent.withOptions({ escapeSpecialCharacters: false })`
    o6z = { ut = { g7k5gct = { k12 = "O${String.fromCharCode(92)}nG" } }, w.x = 5 }
  `);
});

test('replacing the second AOT entry with a scalar (seed 299772 AOT alt.1)', () => {
  const src = dedent`
    [[hc8v]]
    a = 1
    [[hc8v]]
    b = 2
  `;
  const obj = parse(src) as any;
  obj.hc8v[1] = -1937;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    hc8v = [ { a = 1 }, -1937 ]
  `);
});

test('replacing both AOT entries with scalar values (seed 299772 AOT alt.2)', () => {
  const src = dedent`
    [[hc8v]]
    a = 1
    [[hc8v]]
    b = 2
  `;
  const obj = parse(src) as any;
  obj.hc8v = [-1937, 4];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    hc8v = [ -1937, 4 ]
  `);
});

test('preserving a LocalTime while changing an earlier dotted value (seed 299772 LocalTime alt.1)', () => {
  const src = dedent`
    nm5drkk.p9izjo3 = 00:00:00
    other = 1
  `;
  const obj = parse(src) as any;
  obj.nm5drkk.p9izjo3 = new Date('1970-01-01T12:34:56.000Z');
  obj.other = 2;
  const result = patch(src, obj, { truncateZeroTimeInDates: true, minimumDecimals: 1 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    nm5drkk.p9izjo3 = 1970-01-01T12:34:56.000Z
    other = 2.0
  `);
});

test('preserving a LocalTime while adding a sibling object (seed 299772 LocalTime alt.2)', () => {
  const src = dedent`
    nm5drkk.p9izjo3 = 00:00:00
    other = 1
  `;
  const obj = parse(src) as any;
  obj.other = { nested: 2 };
  obj.extra = false;
  const result = patch(src, obj, { truncateZeroTimeInDates: true });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    nm5drkk.p9izjo3 = 00:00:00
    extra = false
    [other]
    nested = 2
  `);
});

test('deleting the first table while collapsing a later table to an inline object (seed 358055 alt.1)', () => {
  const src = dedent`
    [v8]
    x = 1

    [other]
    x = 1

    [s]
    y = 1
  `;
  const obj = parse(src) as any;
  obj.s = { value: 282, nested: true };
  delete obj.v8;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [other]
    x = 1

    [s]
    value = 282
    nested = true
  `);
});

test('deleting the first table while collapsing a later table to an array (seed 358055 alt.2)', () => {
  const src = dedent`
    [v8]
    x = 1

    [other]
    x = 1

    [s]
    y = 1
  `;
  const obj = parse(src) as any;
  obj.s = [282, 283];
  delete obj.v8;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    s = [ 282, 283 ]

    [other]
    x = 1
  `);
});

test('moving a multiline string to the front while replacing the tail with an object (seed 421965 alt.1)', () => {
  const src = dedent`
    q7_8 = [false, """
    AAA
    """, "z"]
  `;
  const obj = parse(src) as any;
  obj.q7_8[2] = { value: false };
  obj.q7_8.splice(0, 1);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    q7_8 = [  """
    AAA
    """, {value = false}]
  `);
});

test('moving a multiline string to the front while keeping duplicate booleans (seed 421965 alt.2)', () => {
  const src = dedent`
    q7_8 = [false, """
    AAA
    """, "z"]
  `;
  const obj = parse(src) as any;
  obj.q7_8[2] = false;
  obj.q7_8.splice(0, 1);
  obj.q7_8.push(`tail\nvalue`);
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent.withOptions({ escapeSpecialCharacters: false })`
    q7_8 = ["""
    AAA
    """, false, "tail${String.fromCharCode(92)}nvalue"]
  `);
});

test('replacing a table with a three-entry array-of-tables (seed 460447 alt.1)', () => {
  const src = dedent`
    [jv_c.g5y2632gh]
    k78 = "a"
    k59 = "b"
    k53 = 1
  `;
  const obj = parse(src) as any;
  obj.jv_c.g5y2632gh = [{ k78: "a" }, { k59: "b" }, { k53: 1 }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[jv_c.g5y2632gh]]
    k78 = "a"

    [[jv_c.g5y2632gh]]
    k59 = "b"

    [[jv_c.g5y2632gh]]
    k53 = 1
  `);
});

test('replacing a table with an array-of-tables whose second entry is nested (seed 460447 alt.2)', () => {
  const src = dedent`
    [jv_c.g5y2632gh]
    k78 = "a"
    k59 = "b"
    k53 = 1
  `;
  const obj = parse(src) as any;
  obj.jv_c.g5y2632gh = [{ k78: "a", k59: "b" }, { nested: { k53: 1 } }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[jv_c.g5y2632gh]]
    k78 = "a"
    k59 = "b"

    [[jv_c.g5y2632gh]]
    nested = { k53 = 1 }
  `);
});

test('moving a multiline inline table left while editing its first row (seed 599513 alt.1)', () => {
  const src = dedent`
    a = ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', true, {
        nx = -1.5,
        bv = 94479.23159,
    }, true]
  `;
  const obj = parse(src) as any;
  obj.a[0] = true;
  obj.a[2].nx = { value: -1.5 };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = [true, true, {nx = {value = -1.5}, bv = 94479.23159}, true]
  `);
});

test('moving a multiline inline table left while inserting a nested sibling (seed 599513 alt.2)', () => {
  const src = dedent`
    a = ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', true, {
        nx = -1.5,
        bv = 94479.23159,
    }, true]
  `;
  const obj = parse(src) as any;
  obj.a[0] = true;
  obj.a[2].extra = { nested: [1, 2] };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    a = [true, true, {nx = -1.5, bv = 94479.23159, extra = {nested = [1, 2]}}, true]
  `);
});

test('appending an AOT entry after a non-contiguous sub-table with a nested value (seed 742554 alt.1)', () => {
  const src = dedent`
    [[y]]
    a = 1

    [[c]]
    b = 2

    [[y."!"]]
    ll = 3
  `;
  const obj = parse(src, { integersAsBigInt: false }) as any;
  obj.y.push({ k33: { nested: true } });
  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    [[y]]
    a = 1

    [[c]]
    b = 2

    [[y."!"]]
    ll = 3

    [[y]]
    k33 = { nested = true }
  `);
});

test('appending two AOT entries after a non-contiguous sub-table (seed 742554 alt.2)', () => {
  const src = dedent`
    [[y]]
    a = 1

    [[c]]
    b = 2

    [[y."!"]]
    ll = 3
  `;
  const obj = parse(src, { integersAsBigInt: false }) as any;
  obj.y.push({ k33: 4597 }, { k34: false });
  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    [[y]]
    a = 1

    [[c]]
    b = 2

    [[y."!"]]
    ll = 3

    [[y]]
    k33 = 4597

    [[y]]
    k34 = false
  `);
});

test('deleting a dotted key while adding a sibling to the enclosing inline table (seed 863085 alt.1)', () => {
  const src = dedent`
    root = { nn = { "k1".k2.k3 = '''
    AAA
    BBB''' }, sib1 = "x", sib2 = "y" }
  `;
  const obj = parse(src) as any;
  delete obj.root.nn.k1.k2.k3;
  obj.root.sib3 = { value: "z" };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    root = { nn = {  k1.k2 = {} }, sib1 = "x", sib2 = "y", sib3 = { value = "z" } }
  `);
});

test('deleting a dotted key while replacing a trailing sibling with an array (seed 863085 alt.2)', () => {
  const src = dedent`
    root = { nn = { "k1".k2.k3 = '''
    AAA
    BBB''' }, sib1 = "x", sib2 = "y" }
  `;
  const obj = parse(src) as any;
  delete obj.root.nn.k1.k2.k3;
  obj.root.sib2 = ["y", false];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    root = { nn = {  k1.k2 = {} }, sib1 = "x", sib2 = [ "y", false ] }
  `);
});

test('emptying an AOT sub-table while adding a sibling key in the same entry (seed 1020868 alt.1)', () => {
  const src = dedent`
    [[""]]
    x = 1

    ["".fv.dtmo2qe]
    y = 2
  `;
  const obj = parse(src, { integersAsBigInt: false }) as any;
  delete obj[""][0].fv.dtmo2qe;
  obj[""][0].newKey = { value: true };
  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    x = 1
    newKey = { value = true }

    ["".fv]
  `);
});

test('emptying an AOT sub-table while retaining another nested branch (seed 1020868 alt.2)', () => {
  const src = dedent`
    [[""]]
    x = 1

    ["".fv.dtmo2qe]
    y = 2

    ["".fv.keep]
    z = 3
  `;
  const obj = parse(src, { integersAsBigInt: false }) as any;
  delete obj[""][0].fv.dtmo2qe;
  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    x = 1

    ["".fv.keep]
    z = 3
  `);
});

test('converting a table to an AOT with a nested array in the first entry (seed 1024477 alt.1)', () => {
  const src = dedent`
    tp6.":" = 451070
  `;
  const obj = parse(src) as any;
  obj.tp6 = [
    { k61: 439, k41: { k96: [1, 2] } },
    { k76: -2790 },
  ];
  const result = patch(src, obj, { inlineTableStart: 2, minimumDecimals: 2 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[tp6]]
    k61 = 439.00

    [tp6.k41]
    k96 = [ 1.00, 2.00 ]

    [[tp6]]
    k76 = -2790.00
  `);
});

test('converting a table to a three-entry AOT with a nested second entry (seed 1024477 alt.2)', () => {
  const src = dedent`
    tp6.":" = 451070
  `;
  const obj = parse(src) as any;
  obj.tp6 = [
    { k61: 439 },
    { k41: { k96: new Date('2012-04-07T00:00:00.000Z') } },
    { k76: -2790 },
  ];
  const result = patch(src, obj, { inlineTableStart: 2, minimumDecimals: 2 });
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[tp6]]
    k61 = 439.00

    [[tp6]]

    [tp6.k41]
    k96 = 2012-04-07T00:00:00.000Z

    [[tp6]]
    k76 = -2790.00
  `);
});

test('reordering multiline-array duplicates while adding a nested value (seed 1137525 alt.1)', () => {
  const src = dedent`
    nea32 = ["a", "b", "c", "d", "e", "f", "g"]
  `;
  const obj = parse(src) as any;
  obj.nea32 = ['a', 'c', { nested: ['x'] }, 'c', 'd', 'e', 'g'];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    nea32 = ["a", "c", {nested = ["x"]}, "c", "d", "e", "g"]
  `);
});

test('reordering multiline-array duplicates while removing an earlier item (seed 1137525 alt.2)', () => {
  const src = dedent`
    nea32 = ["a", "b", "c", "d", "e", "f", "g"]
  `;
  const obj = parse(src) as any;
  obj.nea32 = ['c', ['x'], 'c', 'd', 'e', 'f'];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    nea32 = ["c", ["x"], "c", "d", "e", "f"]
  `);
});

test('compact inline array preserves commas when an object is inserted (seed 1137525 variant alt.1)', () => {
  const src = dedent`
    arr = ["a","b","c","d","e","f","g"]
  `;
  const obj = parse(src) as any;
  obj.arr = ['a', { nested: true }, 'c', 'd', 'e', 'g'];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    arr = ["a",{nested = true},"c","d","e","g"]
  `);
});

test('compact inline array preserves commas after duplicate removal and insertion (seed 1137525 variant alt.2)', () => {
  const src = dedent`
    arr = ["a","b","c","d","e","f","g"]
  `;
  const obj = parse(src) as any;
  obj.arr = ['a', 'c', ['x'], 'c', 'e', 'g'];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    arr = ["a","c",["x"],"c","e","g"]
  `);
});

test('collapsing an AOT with a non-contiguous sub-table to a nested static array (seed 1285105 alt.1)', () => {
  const src = dedent`
    [[""]]
    a = 1

    [other]
    b = 2

    ["".c47eko_.bog8_vy3w]
    c = 3
  `;
  const obj = parse(src, { integersAsBigInt: false }) as any;
  obj[""] = [[1, { value: 2 }]];
  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    "" = [ [ 1, { value = 2 } ] ]

    [other]
    b = 2
  `);
});

test('collapsing an AOT with a non-contiguous sub-table to a scalar array (seed 1285105 alt.2)', () => {
  const src = dedent`
    [[""]]
    a = 1

    [other]
    b = 2

    ["".c47eko_.bog8_vy3w]
    c = 3
  `;
  const obj = parse(src, { integersAsBigInt: false }) as any;
  obj[""] = [1, 2, 3];
  const result = patch(src, obj);
  expect(parse(result, { integersAsBigInt: false })).toEqual(obj);
  expect(result).toEqual(dedent`
    "" = [ 1, 2, 3 ]

    [other]
    b = 2
  `);
});

test('deleting an implicit AOT sub-table while adding a root sibling (seed 1428499 alt.1)', () => {
  const src = dedent`
    [[""]]
    a = 1

    [["".sub.q]]
    b = 2
  `;
  const obj = parse(src) as any;
  delete obj[""][0].sub;
  obj.extra = { value: true };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1

    [extra]
    value = true
  `);
});

test('replacing an implicit AOT sub-table with a scalar (seed 1428499 alt.2)', () => {
  const src = dedent`
    [[""]]
    a = 1

    [["".sub.q]]
    b = 2
  `;
  const obj = parse(src) as any;
  obj[""][0].sub = 7;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1
    sub = 7
  `);
});

test('flattening an AOT structural edit to a nested inline object (seed 1657445 alt.1)', () => {
  const src = dedent`
    [[""]]
    a = 1

    [["".rw109.kjzi]]
    x = 2
  `;
  const obj = parse(src) as any;
  obj[""][0].rw109.kjzi = { nested: { value: 3495.677246246487 } };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1
    rw109.kjzi = { nested = { value = 3495.677246246487 } }
  `);
});

test('flattening an AOT structural edit to an array-valued dotted key (seed 1657445 alt.2)', () => {
  const src = dedent`
    [[""]]
    a = 1

    [["".rw109.kjzi]]
    x = 2
  `;
  const obj = parse(src) as any;
  obj[""][0].rw109.kjzi = [3495.677246246487, false];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    a = 1
    rw109.kjzi = [ 3495.677246246487, false ]
  `);
});

test('collapsing an implicit dotted table to an inline object (seed 1674968 alt.1)', () => {
  const src = dedent`
    [[a]]
    b.c.k1 = 1
    b.c.k2 = 2
  `;
  const obj = parse(src) as any;
  obj.a[0].b.c = { value: "X", nested: true };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[a]]
    b.c.value = "X"
    b.c.nested = true
  `);
});

test('collapsing an implicit dotted table to an array (seed 1674968 alt.2)', () => {
  const src = dedent`
    [[a]]
    b.c.k1 = 1
    b.c.k2 = 2
  `;
  const obj = parse(src) as any;
  obj.a[0].b.c = ["X", 2];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[a]]
    b.c = [ "X", 2 ]
  `);
});

test('deleting an indexed dotted leaf while adding a sibling leaf (seed 1845422 alt.1)', () => {
  const src = dedent`
    [[a]]

    [a.q]
    v = [0, 0, 0, { p.g.h = 3 }]
  `;
  const obj = parse(src) as any;
  delete obj.a[0].q.v[3].p.g.h;
  obj.a[0].q.v[3].p.g.extra = false;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[a]]

    [a.q]
    v = [0, 0, 0, {p.g.extra = false}]
  `);
});

test('deleting an indexed dotted leaf while replacing its inline parent (seed 1845422 alt.2)', () => {
  const src = dedent`
    [[a]]

    [a.q]
    v = [0, 0, 0, { p.g.h = 3 }]
  `;
  const obj = parse(src) as any;
  delete obj.a[0].q.v[3].p.g.h;
  obj.a[0].q.v[3].p.g = { replacement: 4 };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[a]]

    [a.q]
    v = [0, 0, 0, {p.g.replacement = 4}]
  `);
});

test('editing an AOT entry to a nested inline object under its parent table (seed 1947810 alt.1)', () => {
  const src = dedent`
    [""]
    x = 1

    [["".u60ke_j3]]
    a = 2
  `;
  const obj = parse(src) as any;
  obj[""].u60ke_j3 = { nested: { value: -3754 } };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    x = 1
    u60ke_j3 = { nested = { value = -3754 } }
  `);
});

test('editing an AOT entry to a mixed array under its parent table (seed 1947810 alt.2)', () => {
  const src = dedent`
    [""]
    x = 1

    [["".u60ke_j3]]
    a = 2
  `;
  const obj = parse(src) as any;
  obj[""].u60ke_j3 = [{ value: -3754 }, false];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [""]
    x = 1
    u60ke_j3 = [ { value = -3754 }, false ]
  `);
});

test('replacing an inline array element with a nested multiline object (seed 121096 alt.1)', () => {
  const src = dedent`
    wn9c0 = [192915]
  `;
  const obj = parse(src) as any;
  obj.wn9c0[0] = { k21: { text: `line\nvalue` } };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent.withOptions({ escapeSpecialCharacters: false })`
    wn9c0 = [{k21 = {text = "line${String.fromCharCode(92)}nvalue"}}]
  `);
});

test('replacing an inline array element with a nested array (seed 121096 alt.2)', () => {
  const src = dedent`
    wn9c0 = [192915]
  `;
  const obj = parse(src) as any;
  obj.wn9c0[0] = ["zxZ", { nested: true }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    wn9c0 = [["zxZ", {nested = true}]]
  `);
});

test('changing a nested AOT scalar into an inline object (seed 129645 alt.1)', () => {
  const src = dedent`
    [[""]]
    x = 1
    a = 2

    [[""."=M._!wD>]".l8401w1]]
    k = 1
  `;
  const obj = parse(src) as any;
  obj[""][0]["=M._!wD>]"]["l8401w1"][0] = { value: 4567 };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    x = 1
    a = 2

    [[""."=M._!wD>]".l8401w1]]
    value = 4567
  `);
});

test('changing a nested AOT scalar into a two-element array (seed 129645 alt.2)', () => {
  const src = dedent`
    [[""]]
    x = 1
    a = 2

    [[""."=M._!wD>]".l8401w1]]
    k = 1
  `;
  const obj = parse(src) as any;
  obj[""][0]["=M._!wD>]"]["l8401w1"][0] = [4567, false];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [[""]]
    x = 1
    a = 2

    [""."=M._!wD>]"]
    l8401w1 = [ [ 4567, false ] ]
  `);
});

test('deleting a table while retaining its nested AOT child as an empty array (seed 136292 alt.1)', () => {
  const src = dedent`
    [x]
    a = 1

    [[x.y]]
    b = 2
  `;
  const obj = parse(src) as any;
  obj.x.y = [];
  delete obj.x.a;
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [x]
    y = []
  `);
});

test('collapsing a table while removing its nested AOT entirely (seed 136292 alt.2)', () => {
  const src = dedent`
    [x]
    a = 1

    [[x.y]]
    b = 2
  `;
  const obj = parse(src) as any;
  delete obj.x.y;
  obj.x = { replacement: true };
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [x]
    replacement = true
  `);
});

test('converting an AOT into a three-element mixed array (seed 136865 alt.1)', () => {
  const src = dedent`
    [[ng.tll]]
    a = 1
    b = 2
  `;
  const obj = parse(src) as any;
  obj.ng.tll = [{ k8: 187 }, -4619, { k78: [3357.17] }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [ng]
    tll = [ { k8 = 187 }, -4619, { k78 = [ 3357.17 ] } ]
  `);
});

test('converting an AOT into a scalar-first mixed array (seed 136865 alt.2)', () => {
  const src = dedent`
    [[ng.tll]]
    a = 1
    b = 2
  `;
  const obj = parse(src) as any;
  obj.ng.tll = [-4619, { k8: 187, k78: [3357.17] }];
  const result = patch(src, obj);
  expect(parse(result)).toEqual(obj);
  expect(result).toEqual(dedent`
    [ng]
    tll = [ -4619, { k8 = 187, k78 = [ 3357.17 ] } ]
  `);
});

test('preserves comments when converting an AOT into a mixed array', () => {
  const src = dedent`
    [[items]]
    a = 1 # keep
  `;
  const obj = parse(src) as any;
  obj.items.push(2);

  const result = patch(src, obj);

  expect(parse(result)).toEqual(obj);
  expect(result).toContain('# keep');
});


// The cases below are reductions of fuzz seeds, distilled down to the structure
// that actually triggers each bug: the random keys, values and padding the seed
// happened to generate are renamed or removed, since the reproduction depends on
// the shape (multiline strings inside multiline inline containers, how many
// writes land in one container) and not on the characters. The seeds themselves
// stay covered byte-for-byte by the historical harness test above.
//
// Each asserts the exact TOML produced, not just that the result round-trips.
// The expected text records the formatting that the direct emitter preserves.

// Deleting a root key shifts every offset below it, and the nested array is
// replaced by a shorter one plus a spliced duplicate. The removals are emitted
// in original-array coordinates, so reorder() has to place them before the
// same-array additions or a later removal addresses an index that is gone.
test('removing a root key while shrinking a nested array in a multiline inline table (seed 2591153)', () => {
  const src = dedent`
    removed = 2049-04-03T21:46:36.579301
    ["host config"]
    enabled = true
    options = {
        label = "a value",
        nested.items.list = [967985, -25027300000000694064, true, true, 50_953.25829, ["inner", 0b100101, -650416], """
    ml text"""],
        tail = 'another value',
    }
  `;

  const obj = parse(src) as any;
  delete obj.removed;
  obj['host config'].options.nested.items.list = [true, false, true, 3173];
  obj['host config'].options.nested.items.list.splice(3, 0, 3173);

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    ["host config"]
    enabled = true
    options = {
        label = "a value",
        nested.items.list = [true, false, true, 3173, 3173],
        tail = 'another value',
    }
  `);
  expect(parse(result)).toEqual(obj);
});

// The dotted key loses its last segment and becomes an array, while the
// multiline inline array below it must keep its own layout untouched.
test('replacing a dotted-key subtable with an array beside a multiline inline array (seed 1112646)', () => {
  const src = dedent`
    [["release notes"]]
    "doc path".summary.detail = '''
    ok'''
    items = [
        '''
    ,''',
        [{ "inner key" = '''
    text!''' }, false, 287_173, "a plain string value", 1984-04-16T12:37:13Z],
    ]
  `;

  const obj = parse(src) as any;
  obj['release notes'][0]['doc path'].summary = [new Date(Date.UTC(2018, 5, 14)), -2069, 784];

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    [["release notes"]]
    "doc path".summary = [ 2018-06-14T00:00:00.000Z, -2069, 784, ]
    items = [
        '''
    ,''',
        [{ "inner key" = '''
    text!''' }, false, 287_173, "a plain string value", 1984-04-16T12:37:13Z],
    ]
  `);
  expect(parse(result)).toEqual(obj);
});

// The deleted key is the first member of a multiline inline table whose
// remaining members span two more lines, so every following offset moves.
test('deleting a deep dotted key inside a multiline inline table (seed 1286183)', () => {
  const src = dedent`
    header = """
    ab"""
    [section]
    outer."quoted key" = {
        first.second.third = { alpha.beta.gamma = '''
    ''' },
        filler = { one.two.three = -65079.12231, flag = false, "q one".mid.leaf = false, group = { count.total = 770012, note.body = """
    first inline note""", a-b.c.d = 'short lit', e.f = 36740, "q two".g = false, empty = "", "q three".h = 527558, "q four".date.stamp = 2080-12-04, "q five" = 31256.58522, i.j = 819597, k = 0x08, l = -284092, MM = 0o64, n.o = true }, "q six".p.q = 2081-06-28T00:40:23Z, "q seven".r = """
    second inline note""", s.t = {}, u.v = 90692.79376, w."q eight" = true },
    }
  `;

  const obj = parse(src) as any;
  delete obj.section.outer['quoted key'].first.second.third.alpha.beta.gamma;

  const result = patch(src, obj, {
    inlineTableStart: 0,
    trailingComma: false,
    bracketSpacing: true,
    updateOrder: false,
    trailingNewline: 1,
    newLine: "\r\n",
    leadingBom: false,
    truncateZeroTimeInDates: true,
    useTabsForIndentation: false
  });
  expect(result).toEqual(dedent`
    header = """
    ab"""
    [section]
    outer."quoted key" = {
        first.second.third = {  alpha.beta = {} },
        filler = { one.two.three = -65079.12231, flag = false, "q one".mid.leaf = false, group = { count.total = 770012, note.body = """
    first inline note""", a-b.c.d = 'short lit', e.f = 36740, "q two".g = false, empty = "", "q three".h = 527558, "q four".date.stamp = 2080-12-04, "q five" = 31256.58522, i.j = 819597, k = 0x08, l = -284092, MM = 0o64, n.o = true }, "q six".p.q = 2081-06-28T00:40:23Z, "q seven".r = """
    second inline note""", s.t = {}, u.v = 90692.79376, w."q eight" = true },
    }
  `.replace(/\n/g, '\r\n') + '\r\n');
  expect(parse(result)).toEqual(obj);
});

// The array of tables entry collapses to a single date value while the
// multiline inline array above it, holding a bigint and -inf, stays put.
test('replacing an AOT subtable with a date beside a multiline inline array (seed 1383962)', () => {
  const src = dedent`
    "quoted key".items = [{ inner.values = [true, 47577.29573, true, 2077-04-05, 282_582, """
    ml""", 76968.6746, 'literal text', 2069-08-08T04:34:33, "basic text"] }, 574310, 28569, -63757100000000418476, """
    second ml""", -50759.88688, -inf, true]
    [[entries]]
    label.name = 'another literal'
  `;

  const obj = parse(src) as any;
  obj.entries[0].label = new Date(Date.UTC(2006, 1, 14));

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    "quoted key".items = [{ inner.values = [true, 47577.29573, true, 2077-04-05, 282_582, """
    ml""", 76968.6746, 'literal text', 2069-08-08T04:34:33, "basic text"] }, 574310, 28569, -63757100000000418476, """
    second ml""", -50759.88688, -inf, true]
    [[entries]]
    label = 2006-02-14T00:00:00.000Z
  `);
  expect(parse(result)).toEqual(obj);
});

// The replacement is deeper than what it replaces, so the container grows
// while a sibling multiline array below it has to keep its own positions.
test('replacing an inline-table member with a nested object in a multiline inline table (seed 1693919)', () => {
  const src = dedent`
    [outer.inner]
    "".middle.target = {
        first = { nested = """
     indented text""" },
        "quoted a"."quoted b" = ["""
    ml""", nan, "plain text"],
    }
  `;

  const obj = parse(src) as any;
  obj.outer.inner[''].middle.target.first = { alpha: { beta: false, gamma: false, delta: [new Date(Date.UTC(2036, 8, 23)), true, -1287.6224634237587] } };

  const result = patch(src, obj, {
    inlineTableStart: 1,
    trailingComma: true,
    bracketSpacing: true,
    updateOrder: false,
    trailingNewline: 1,
    newLine: "\r\n",
    leadingBom: false,
    truncateZeroTimeInDates: false,
    useTabsForIndentation: true
  });
  expect(result).toEqual(dedent`
    [outer.inner]
    "".middle.target = {
        first = { alpha = { beta = false, gamma = false, delta = [ 2036-09-23T00:00:00.000Z, true, -1287.6224634237587, ], } },
        "quoted a"."quoted b" = ["""
    ml""", nan, "plain text"],
    }
  `.replace(/\n/g, '\r\n') + '\r\n');
  expect(parse(result)).toEqual(obj);
});

// Emptying the inline table removes a multiline string, which shortens the
// enclosing array and leaves its closing bracket and comma offsets stale.
test('deleting the only member of an inline table inside a multiline array (seed 175924)', () => {
  const src = dedent`
    [[outer."=".inner]]
    empty = {
    }
    items = ["plain text", 1988-12-04T04:19:06, [
        0b000000110001011,
        { target = """
    ml""" },
        -907693,
    ], 65260.050825]
  `;

  const obj = parse(src) as any;
  delete obj.outer['='].inner[0].items[2][1].target;

  const result = patch(src, obj, {
    trailingComma: false,
    bracketSpacing: true,
    updateOrder: false,
    trailingNewline: 1,
    newLine: "\r\n",
    leadingBom: true,
    truncateZeroTimeInDates: false,
    useTabsForIndentation: false
  });
  expect(result).toEqual('\uFEFF' + dedent`
    [[outer."=".inner]]
    empty = {
    }
    items = ["plain text", 1988-12-04T04:19:06, [
        0b000000110001011,
        {},
        -907693,
    ], 65260.050825]
  `.replace(/\n/g, '\r\n') + '\r\n');
  expect(parse(result)).toEqual(obj);
});

// The removed inline table contains a multiline string, so the elements after
// it in the same array shift by more than one line.
test('deleting a nested inline table inside a multiline inline array (seed 1896226)', () => {
  const src = dedent`
    top = '''
    lit text'''
    [section.a.b]
    first.leaf = { one.two.three = true, four.five = "basic one", six.seven.eight = -792779, nine.ten.eleven = 0xd45, twelve = false }
    second.middle."quoted" = ["basic two", -836_768, { outer.inner = { "quoted a" = "basic three", nested.leaf = """
    """, deep.path."quoted b" = '', "quoted c" = 0o22, other = 0b010011 } }, {
    }, 2004-04-25T17:21:11, -51408.63582, 2006-12-08T20:27:41.624602Z, true, nan, 743736]
  `;

  const obj = parse(src) as any;
  delete obj.section.a.b.second.middle['quoted'][2].outer.inner;

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    top = '''
    lit text'''
    [section.a.b]
    first.leaf = { one.two.three = true, four.five = "basic one", six.seven.eight = -792779, nine.ten.eleven = 0xd45, twelve = false }
    second.middle."quoted" = ["basic two", -836_768, {  outer = {} }, {
    }, 2004-04-25T17:21:11, -51408.63582, 2006-12-08T20:27:41.624602Z, true, nan, 743736]
  `);
  expect(parse(result)).toEqual(obj);
});

// The deletion empties one branch of a dotted key while its sibling member,
// another multiline literal string, has to keep its own layout.
test('deleting a dotted key inside an inline table in a multiline array (seed 2185943)', () => {
  const src = dedent`
    top.name = """
    ml"""
    [[entries]]
    empty = [
    ]
    values = [46674.18719, 48559.13327, 2091-08-20T06:58:11, 2024-05-10, 275_068, {
        outer = { inner."quoted"."" = '''
    lit''' },
        other = '''
    lit two''',
    }, 22787.072880, 79051.79185, true]
    "quoted key".middle.leaf = """
    ml two"""
  `;

  const obj = parse(src) as any;
  delete obj.entries[0].values[5].outer.inner['quoted'];

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    top.name = """
    ml"""
    [[entries]]
    empty = [
    ]
    values = [46674.18719, 48559.13327, 2091-08-20T06:58:11, 2024-05-10, 275_068, {
        outer = {  inner = {} },
        other = '''
    lit two''',
    }, 22787.072880, 79051.79185, true]

    "quoted key".middle.leaf = """
    ml two"""
  `);
  expect(parse(result)).toEqual(obj);
});

// The inline table becomes empty mid-array, and the array continues with a
// nested array that itself spans lines.
test('deleting the only member of an inline table holding a multiline string (seed 2497422)', () => {
  const src = dedent`
    "quoted key" = [' ', -78860.81892, { target = """
    ml text""" }, "basic one", 36709.83314, [true, "basic two", 945e+85, -30134.83738, {
    }, """
    ml two""", "basic three", 17:57:10, false, false], -31687.66292]
  `;

  const obj = parse(src) as any;
  delete obj['quoted key'][2].target;

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    "quoted key" = [' ', -78860.81892, {}, "basic one", 36709.83314, [true, "basic two", 945e+85, -30134.83738, {
    }, """
    ml two""", "basic three", 17:57:10, false, false], -31687.66292]
  `);
  expect(parse(result)).toEqual(obj);
});

// The replacement drops the multiline string the original member held, so the
// array shrinks by a line while later elements keep their positions.
test('replacing an inline table inside a multiline array (seed 2531104)', () => {
  const src = dedent`
    top.name = '''
     lit text'''
    outer = {
        inner."quoted" = [true, { "a b".c.d = 115668, e.f."g h" = -92131.88369, flag = false, other.leaf = """
      ml""" }, 745102, 96226.27680, 0o21016, false, 802344, "basic text"],
        tail."other q" = 00:16:17,
    }
  `;

  const obj = parse(src) as any;
  obj.outer.inner['quoted'][1] = { alpha: 1640, beta: true };

  const result = patch(src, obj, {
    inlineTableStart: 1,
    trailingComma: true,
    bracketSpacing: false,
    updateOrder: true,
    trailingNewline: 1,
    newLine: "\n",
    leadingBom: true,
    truncateZeroTimeInDates: false,
    useTabsForIndentation: false,
    minimumDecimals: 1
  });
  expect(result).toEqual('\uFEFF' + dedent`
    top.name = '''
     lit text'''
    outer = {
        inner."quoted" = [true, {alpha = 1640.0, beta = true}, 745102, 96226.27680, 0o21016, false, 802344, "basic text"],
        tail."other q" = 00:16:17,
    }
  ` + '\n');
  expect(parse(result)).toEqual(obj);
});

// The removed element sits between two multiline basic strings, so the writer
// has to close the gap without disturbing either delimiter.
test('removing a date element from a multiline array of multiline strings (seed 2667551)', () => {
  const src = dedent`
    [[entries]]
    empty = {
    }
    outer.items = ['', """
    ml one""", 2088-10-24T00:54:56, """
    ml two"""]
  `;

  const obj = parse(src) as any;
  obj.entries[0].outer.items.splice(2, 1);

  const result = patch(src, obj, {
    inlineTableStart: 1,
    trailingComma: false,
    bracketSpacing: false,
    updateOrder: true,
    trailingNewline: 1,
    newLine: "\n",
    leadingBom: false,
    truncateZeroTimeInDates: true,
    useTabsForIndentation: false
  });
  expect(result).toEqual(dedent`
    [[entries]]
    empty = {
    }
    outer.items = ['', """
    ml one""", """
    ml two"""]
  ` + '\n');
  expect(parse(result)).toEqual(obj);
});

// The replaced member holds both a multiline literal and a multiline basic
// string, so the container collapses from three lines to one.
test('replacing an inline-table member with a single-key object (seed 2824408)', () => {
  const src = dedent`
    [build.rollout]
    job.settings = {
        artifacts = { logpath = "staging", db.host = true, deploy.stages.rollback = '''
    rollback plan a''', credential.id = """
    a generated token for the deploy job""" },
        "a b".r = "checked against the last recorded release set",
    }
    report.summaries.artifacts = [
    ]
    note.tag = {
    }
  `;

  const obj = parse(src) as any;
  obj.build.rollout.job.settings.artifacts = { alpha: -188 };

  const result = patch(src, obj, {
    trailingComma: true,
    bracketSpacing: false,
    updateOrder: true,
    trailingNewline: 2,
    newLine: "\n",
    leadingBom: false,
    truncateZeroTimeInDates: false,
    useTabsForIndentation: false,
    minimumDecimals: 1
  });
  expect(result).toEqual(dedent`
    [build.rollout]
    job.settings = {
        artifacts = {alpha = -188.0},
        "a b".r = "checked against the last recorded release set",
    }

    report.summaries.artifacts = [
    ]
    note.tag = {
    }
  ` + '\n\n');
  expect(parse(result)).toEqual(obj);
});

// The array holds a multiline string and ends with an inline table on its own
// lines, both of which have to survive the element removal.
test('removing an element from a multiline array before an inline table (seed 2858114)', () => {
  const src = dedent`
    outer.values = [true, 22866.4194, 890412, 399573, "one", 0x703714, "two", "three", """
    ml""", {
        inner = 59108.35246,
    }]
    other.name = '''
    lit'''
  `;

  const obj = parse(src) as any;
  obj.outer.values.splice(5, 1);

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    outer.values = [true, 22866.4194, 890412, 399573, "one", "two", "three", """
    ml""", {
        inner = 59108.35246,
    }]
    other.name = '''
    lit'''
  `);
  expect(parse(result)).toEqual(obj);
});

// The replaced element is a dense inline table spanning two lines; the array
// around it keeps its trailing scalars.
test('replacing an inline-table element inside a multiline array (seed 377453)', () => {
  const src = dedent`
    outer = {
        values = [false, true, '''
    lit with = sign''', -49_687.079945, { a."q one" = "basic one", b.c.d = 0x5c5fa0, "q two" = "basic two", e."q three".f = true, g.h.i = 0o26771, j.k.l = 0xcfe, m.n.o = 15:08:47, p."q four".r = """
    ml""" }, "basic three", 753862, 'z', -64864.2541],
        tail.leaf = 0o4755211,
    }
  `;

  const obj = parse(src) as any;
  obj.outer.values[4] = { alpha: -4472 };

  const result = patch(src, obj, {
    trailingComma: true,
    bracketSpacing: true,
    updateOrder: false,
    trailingNewline: 1,
    newLine: "\n",
    leadingBom: false,
    truncateZeroTimeInDates: true,
    useTabsForIndentation: false,
    minimumDecimals: 1
  });
  expect(result).toEqual(dedent`
    outer = {
        values = [false, true, '''
    lit with = sign''', -49_687.079945, { alpha = -4472.0 }, "basic three", 753862, 'z', -64864.2541],
        tail.leaf = 0o4755211,
    }
  ` + '\n');
  expect(parse(result)).toEqual(obj);
});

// Two writes land in the same multiline inline array through the nested inline
// table, and they overlap via the array's stale end position.
test('replacing a dotted-key subtable inside a nested inline table (seed 771152)', () => {
  const src = dedent`
    build.artifacts = [1, '''
    alpha''', 0o34, 2.5, true, [{ meta.notes.summary = """
    detail""" }, 1986-03-02]]
  `;

  const obj = parse(src) as any;
  obj.build.artifacts[5][0].meta.notes = { width: 3, label: 'measured value' };

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    build.artifacts = [1, '''
    alpha''', 0o34, 2.5, true, [{meta.notes.width = 3, meta.notes.label = "measured value"}, 1986-03-02]]
  `);
  expect(parse(result)).toEqual(obj);
});

// The replaced table is declared after a multiline array of tables value, so
// the whole preceding block has to keep its positions.
test('replacing a table with a scalar after a multiline AOT array (seed 863664)', () => {
  const src = dedent`
    [report."by target".details]
    summary."run label".entries = [
        { size.bytes = 0xd5c289d, built = 2075-01-15T23:10:01.402080, stats.counts = { lines.total = 597050, words.total = 939925, chars."with space" = 785203, files = 465053, dirs = 822110, "ratio a".value = 412e-33, cached = false, delta."ratio b".amount = -282456, mean.load.value = 70302.033641, min.load = -75001.099256, max.load = 54219.46102 }, "group a".index."sub key" = 482015, "group b"."sub b".enabled = true, "group c" = "basic one", tag = 'lit', "".marker."" = { note.body.text = """
    ml""" }, flags."opt in" = false, mask = 0b111111110111000 },
        '''
    ''',
    ]
    [replaced.sub.leaf]
  `;

  const obj = parse(src) as any;
  obj.replaced = 'replacement';

  const result = patch(src, obj, undefined);
  expect(result).toEqual(dedent`
    replaced = "replacement"

    [report."by target".details]
    summary."run label".entries = [
        { size.bytes = 0xd5c289d, built = 2075-01-15T23:10:01.402080, stats.counts = { lines.total = 597050, words.total = 939925, chars."with space" = 785203, files = 465053, dirs = 822110, "ratio a".value = 412e-33, cached = false, delta."ratio b".amount = -282456, mean.load.value = 70302.033641, min.load = -75001.099256, max.load = 54219.46102 }, "group a".index."sub key" = 482015, "group b"."sub b".enabled = true, "group c" = "basic one", tag = 'lit', "".marker."" = { note.body.text = """
    ml""" }, flags."opt in" = false, mask = 0b111111110111000 },
        '''
    ''',
    ]
  `);
  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz3 seed 91', () => {
  const src = dedent`
    [project."child]".details]
  `;

  const obj = parse(src) as any;
  obj.project = {
    name: 'demo',
    settings: { enabled: true },
  };

  const result = patch(src, obj, {
    trailingComma: true,
    bracketSpacing: false,
    updateOrder: true,
    truncateZeroTimeInDates: true,
    useTabsForIndentation: false,
    indentWidth: 1,
    multilineTable: 1,
    multilineArray: 'auto',
  });
  expect(result).toEqual(dedent`
    [project]
    name = "demo"
    settings = {
     enabled = true,
    }
  `);
  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz3 seed 1334', () => {
  const src = dedent`
    [[servers.entries]]
  `;

  const obj = parse(src) as any;
  obj.servers.entries = [1, 2];

  const result = patch(src, obj, {
    inlineTableStart: 2,
    trailingComma: false,
    bracketSpacing: true,
    updateOrder: false,
    truncateZeroTimeInDates: false,
    useTabsForIndentation: true,
    indentWidth: 1,
    minimumDecimals: 1,
    multilineTable: false,
    multilineArray: 0,
  });
  const expected = dedent`
    [servers]
    entries = [
    \t1.0,
    \t2.0
    ]
  `;
  expect(result).toEqual(expected);
  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz3 seed 2151', () => {
  const src = dedent`
    [root.group.table]
    s.f.f = 1
  `;

  const obj = parse(src) as any;
  // Transform the original s.f.f property into a nested array structure for testing.
  obj.root.group.table.s.f = [
    [true],
    [false, { flag: true }],
    'three',
  ];

  const result = patch(src, obj, {
    inlineTableStart: 2,
    trailingComma: true,
    bracketSpacing: false,
    updateOrder: true,
    truncateZeroTimeInDates: false,
    useTabsForIndentation: true,
    indentWidth: 2,
    multilineTable: true,
    multilineArray: 'auto',
  });
  const expected = dedent`
    [root.group.table]
    s.f = [[true,], [false, {
                              flag = true, 
                            },], "three",]
  `;
  expect(result).toEqual(expected);
  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz seed 7490', () => {
  const src = dedent`
    s1v = '''
    YdoF!'''
    a9 = [
    ]
    [ke.rzdb.llgh72pd]
  `;

  const obj = parse(src) as any;
  obj.ke.rzdb = [{ "k68": [new Date(Date.UTC(2019, 7, 13))] }, 4204];

  const result = patch(src, obj, {
  inlineTableStart: 2,
  trailingComma: false,
  bracketSpacing: true,
  updateOrder: false,
  truncateZeroTimeInDates: false,
  useTabsForIndentation: false,
  indentWidth: 4,
  minimumDecimals: 2,
  multilineTable: "auto",
  multilineArray: 0
  });

  expect(result).toEqual(dedent`
    s1v = '''
    YdoF!'''
    a9 = [
    ]

    [ke]
    rzdb = [
        { k68 = [
              2019-08-13T00:00:00.000Z
          ] },
        4204.00
    ]
  `);

  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz seed 7997', () => {
  const src = dedent`
    d2."abc".e9fd2 = {
    }
    x = """
    ^ #"""
    [cdf]
    xg.abcw8xtgc1 = '%F=i\`f~Z<mc8v.0[B\`4i<p=qv!_'
    "".c8a6o-3-u4.xnhbb = '''
    '''
  `;

  const obj = parse(src) as any;
  obj["cdf"].xg = [["4o0SPONABJgx3", false, "vk-X9lxxkT"], [[], 1705]];

  const result = patch(src, obj, {
    trailingComma: true,
    bracketSpacing: true,
    updateOrder: false,
    trailingNewline: 0,
    newLine: '\n',
    leadingBom: false,
    truncateZeroTimeInDates: true,
    useTabsForIndentation: true,
    indentWidth: 2,
    multilineTable: false,
    multilineArray: 2
  });

  expect(result).toEqual(dedent`
    d2."abc".e9fd2 = {
    }
    x = """
    ^ #"""
    [cdf]
    xg = [ [ "4o0SPONABJgx3", false, "vk-X9lxxkT", ], [ [], 1705, ], ]
    "".c8a6o-3-u4.xnhbb = '''
    '''
  `);

  expect(parse(result)).toEqual(obj);
});


test('distilled regression for fuzz seed 7997 alt1', () => {
  const src = dedent`
    d2."abc".e9fd2 = {
    }
    x = """
    ^ #"""
    [cdf]
    xg.abcw8xtgc1 = '%F=i\`f~Z<mc8v.0[B\`4i<p=qv!_'
    "".c8a6o-3-u4.xnhbb = '''
    '''
  `;

  const obj = parse(src) as any;
  obj["cdf"].xg = [["4o0SPONABJgx3", false, "vk-X9lxxkT"], [{}, 1705]];

  const result = patch(src, obj, {
    trailingComma: true,
    bracketSpacing: true,
    updateOrder: false,
    trailingNewline: 0,
    newLine: '\n',
    leadingBom: false,
    truncateZeroTimeInDates: true,
    useTabsForIndentation: true,
    indentWidth: 2,
    multilineTable: 2,
    multilineArray: 2
  });

  expect(result).toEqual(dedent`
    d2."abc".e9fd2 = {
    }
    x = """
    ^ #"""
    [cdf]
    xg = [ [ "4o0SPONABJgx3", false, "vk-X9lxxkT", ], [ {}, 1705, ], ]
    "".c8a6o-3-u4.xnhbb = '''
    '''
  `);

  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz seed 14725 (minimal)', () => {
  const src = dedent`
    root.branch = {
      target.nested = -1,
    }
  `;

  const obj = parse(src) as any;
  obj.root.branch.target = ["first", false, { child: [-2, new Date(Date.UTC(2019, 4, 19))] }];

  const result = patch(src, obj, {
    inlineTableStart: 0,
    trailingComma: false,
    bracketSpacing: false,
    updateOrder: false,
    trailingNewline: 2,
    truncateZeroTimeInDates: true,
    useTabsForIndentation: false,
    indentWidth: 2,
    multilineTable: "auto",
    multilineArray: true
  });

  expect(result).toEqual(dedent`
    root.branch = {
      target = [
        "first",
        false,
        {child = [
           -2,
           2019-05-19
         ]}
      ],
    }
  ` + '\n\n');

  expect(parse(result)).toEqual(obj);
});
test('distilled regression for fuzz seed 17339 (newline before the next table is lost)', () => {
  const src = dedent`
    [a]
    x = 1

    [b]
  `;

  const obj = parse(src) as any;
  obj.a = { c: { d: '2' } };

  const result = patch(src, obj, { multilineTable: true });

  expect(result).toEqual(dedent`
    [a]
    c = {
      d = "2"
    }

    [b]
  `);
  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz seed 17339 (multiline value overlaps the next table after two removals)', () => {
  const src = dedent`
    [a]
    x = 1
    y = 2

    [b]
  `;

  const obj = parse(src) as any;
  obj.a = { c: { d: '2' } };

  const result = patch(src, obj, { multilineTable: true });

  expect(result).toEqual(dedent`
    [a]
    c = {
      d = "2"
    }

    [b]
  `);
  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz seed 18515 (compact value holding a multiline child)', () => {
  const src = dedent`
    b.c = 1
  `;

  const obj = parse(src) as any;
  obj.b = [1, { d: { e: { f: 1 } } }];

  const result = patch(src, obj, {
    inlineTableStart: 1,
    trailingComma: true,
    multilineTable: 2,
    multilineArray: 1,
  });

  expect(result).toEqual(dedent`
    b = [ 1, { d = {
                 e = {
                   f = 1,
                 },
               }, }, ]
  `);
  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz3 seed 14739 (compact array inside a multiline table)', () => {
  // The inner array `d = [ 2, {...}, ]` stays compact even though its element
  // table is multiline, so its `]` belongs on the row the element's `}` closes
  // — snapping it to the key column instead puts it before that `}` and the
  // element's comma collides with it ("Consecutive commas in inline table").
  const src = dedent`
    b.c = 1
  `;

  const obj = parse(src) as any;
  obj.b = [1, { d: [2, { e: { f: 1 } }] }];

  const result = patch(src, obj, {
    inlineTableStart: 1,
    trailingComma: true,
    indentWidth: 2,
    multilineTable: 0,
    multilineArray: false,
  });

  expect(result).toEqual(dedent`
    b = [ 1, {
               d = [ 2, {
                          e = {
                            f = 1,
                          },
                        }, ], 
             }, ]
  `);
  expect(parse(result)).toEqual(obj);
});

test('distilled regression for fuzz seed 17339', () => {
  const src = dedent`
    g9suq18.pxa.f6xnljk = ' RO|*sL|<0Cue-QeSXY6M0*i~qTG'
    eo3l4.o.vlu69 = -928814
    tj0f8b43c = "C1IkIr 31dg!&o=L@Jg)$zg\`[E0|E7\`|7*o w|"
    giut = false
    # D&Y+Jj6$02P/v$Y,bIc%U}p6%Gf*4T.mOlnk\`_S7
    "".xjqvmdb.a9ftleq82 = "Kc:7xPLEt#<p@SVCd}ryS,F)dq="
    yt9v = 2039-04-17T15:13:24.036340Z
    # eB&[/o=\`K1bV9Pj\`o3BwUiW
    ["".e_h]
    # W1meln>OOb(D!N0
    uvyt5kjl = 661531
    
    [")"."?bc\`;?9?".xfogq3ww6u]
    sn4 = 2065-12-18
    r6jlue-9z4.u569tm.tv4k = [55173.56153, 84031.85882, "4> !KyoWHg mKs", "oT0G$kn))\`b@Y_D0", true, 0x9, "TTPUag%![)8Nii&]5@Je7I7:Ik;zZ-", 0b0, true, 2037-10-01T15:44:16.086721Z]
    p1o9yoz."fD9UR=W" = 2047-07-24T00:43:15
    
    [r_t5mzwo.w.q06]
    
    ["qD:+V/".lo4hhl30q.k35i]
    egsxgd."j$,=(Uqh" = 782733
    nprc7jz = -96331.19755
    "".vdmppsz-e = 0o47136317
    f5.ehxng66 = 658041
    # -h1oKHXA8,&7;S:A[>zv|iDL3L_<VRP-4O4z
    gpru72iky."9y@_7:AD:" = false
    
    [e]
    qyk.cvz = 493247
    tu.yspdb1 = ".0C+dkrcH@9cs nP)(GYa\`Ccn%_0diX^~gLo*"
    # PJH$GY+u}EkaSa<^1AdXR?}ZpFb>
    d = true
    jrcsv.w-xh1fu5j = 24159.9024
    # *xH-PR
    yic = ":Ip#FD"
    "" = 393480
    "XrD#}-rqK" = '''
    ju
    *M9'''
    "792/)U0,".kwnp_vdhn = 'JM6)]r.ao'
    t0tfh5xih = '''
    1X2gB
    Qt\`
    
    ^O<g
    IPjU
    |
    D/T(7J
    
    B:S{n?3'''
    # s 5=lVd]APf[I+^
    
    [wvdgw-."2OP/M\`l@1"]
    yaf.m = 971322
    # ]kvnop5GL{@YR*_\`u*q?4ko&t[PQ5JXA/$
    fzv7y."eza>Kpk" = [422282, true, nan, false, 'zD3B{![.lv&Fcs(|O3WC', 37_578.97025, "N=]/sHL%PZxFZ%Gm*M;j", 'Y[a#/j^F)bWwH0tA!b|i;8y]rIN>%>F0A_^rr4|>W>am4*', 604518]
    d1h28gbyzp.f.uowaw = 00:53:22.190521
    iLVWr_h17 = "3q$dp_;V2!R}t=?@2wmD(OnH{,"
    # PiaTw+{14D g69kIp9hkuN_hqw
    [dqj_cxo."ar;n2.LtHb"]
    t-tdfew.lr3unvsx.betw6o = '0v9k:rw{(0)(j{z!sV]n^ &|l0<Ck>4iQJo3?qF;P$bLpl#5)'
    # ;budX-M
    "MU6E[-iY".w-sot1f.c5qwc9ny = 'l]8S2p2?.wVm)}c9y(H@,[aD=cuH2:r92NgWv^1b2t$HI-NN'
    bjyyv.f = """
    Q<sW294CG9A@;"""
    j1.o.c0um0 = "C?6;bh!z\`jLc@YrOy\`my"
    vcxzw.wf9tg7.dx = 'VjS|Gu:mx1'
    "+!"."{p<8>ed".a = "#PHWOey_&d MJ54TTw/(kqja]%\`+fg;uyrD"
    c3gs8.mvblbhg = false
    "!W$-".k4 = '#6TXz'
    ny5onhkg29.yr.v_5tcq2bto = "J\`<=QY@]|i7bf&<#G~|o;*n/fW_U/v{I_DptK|Tm~BMkxnwNA"
    # e9 pEg:3Yl~4\`1^%,T)?7]89-i+3yS|cn,=
    
    [vxmsd7u.j0v.rg96-tbxaz]
    "S{+%z" = """
    OA
    y1qKr%_Qx,;[.v"""
    vcfq_f9m9."Vdh@1b~XOh" = 0x4f8bb
    o.ffbp.vt177 = [
        817426,
        'fp\`Qt8#@G:{9^b3lps|Kd,a$89+!EYsC[wAo9<(#&TY q8',
        343755,
        'L/lvdK-uq<rVMQWD{=4Qoy%8;rAxqQ!z$\`',
        """
    $(^-""",
        250887,
        2013-07-23,
        false,
        "t<WWtA",
        -819_532,
    ]
    # e}>.u
    # =,0s@z*V@>g$y[L]9>dAjAn0mRiV{
    # 4}b.sJgxM3XQt.sMXwQ{G/3.d.Y
    "u\`7oSX/".ie1.p0j7p = 550303
    "t;}" = 28322.58702
    3.j = 71026.4942
    hyx2tvv_u = 466407
    hj."W(l"."l(5c<?I" = "kp~|V?^(:;VN#F8p|$(*&)E&?)F6{}r#n_]q_~AlW>]_WW|"
    dco.d4f84jq1k = 90_668.033775
    nhwnc6s-5r.jcpq4a9s1 = true
    
    [uuh7]
    uc-pw.wo4fo36-6l = 0x2a09182e
    "b!\`Uvu-6I}".T.q9_2cq = "7O;0sokx"
    0.y2mhhcrk9- = 05:36:40
    
    [dm2wzqxtp9.rh3y.gl47l-4]
    q4y2n6p."K+:/^(".uylg-mnej = "Ca%L6p(tp~$Uk,+/~y@o\`}<ZA& ?_M.BC9&)[urnEmzNYr5"
    4.pm7k_zt3j."=H]aGZ" = 783e-30
    # vIJenp%
    tsf."/_bg]#"."fsR1X*" = 977545
    "|_To+9loQ".imh2x4zt1q.rjauqvm- = 0b10001001
    l.v6 = 0b10011110
    w9sxpe.o = 0o51
    w = """
    Hd
    D
    kxY<nKB,S1
    fS"""
    tjejny.r3p = false
    s.gy48-sxn = 502e-79
    r1nese = -92e+51
    u43_8yea7f.fmxldjro = 624_078
    z3azy = -148_356
    # }woSP&O0+{bG7:e1]{-G~bxj[b31sZjfy
  `;

  const obj = parse(src) as any;
  obj[""].e_h = { "k39": { "k12": "2" }, "k67": [3589] };

  const result = patch(src, obj, {
  trailingComma: false,
  bracketSpacing: true,
  updateOrder: true,
  trailingNewline: 2,
  newLine: '\n',
  leadingBom: false,
  truncateZeroTimeInDates: true,
  useTabsForIndentation: false,
  indentWidth: 2,
  minimumDecimals: 2,
  multilineTable: 2,
  multilineArray: "parent"
});
  expect(parse(result)).toEqual(obj);
  // expect(result).toEqual("g9suq18.pxa.f6xnljk = ' RO|*sL|<0Cue-QeSXY6M0*i~qTG'\neo3l4.o.vlu69 = -928814\ntj0f8b43c = \"C1IkIr 31dg!&o=L@Jg)$zg`[E0|E7`|7*o w|\"\ngiut = false\n# D&Y+Jj6$02P/v$Y,bIc%U}p6%Gf*4T.mOlnk`_S7\n\"\".xjqvmdb.a9ftleq82 = \"Kc:7xPLEt#<p@SVCd}ryS,F)dq=\"\nyt9v = 2039-04-17T15:13:24.036340Z\n# eB&[/o=`K1bV9Pj`o3BwUiW\n[\"\".e_h]\nk39 = {\nk12 = \"2\"\n}\nk67 = [ 3589.00 ] [\")\".\"?bc`;?9?\".xfogq3ww6u]\nsn4 = 2065-12-18\nr6jlue-9z4.u569tm.tv4k = [55173.56153, 84031.85882, \"4> !KyoWHg mKs\", \"oT0G$kn))`b@Y_D0\", true, 0x9, \"TTPUag%![)8Nii&]5@Je7I7:Ik;zZ-\", 0b0, true, 2037-10-01T15:44:16.086721Z]\np1o9yoz.\"fD9UR=W\" = 2047-07-24T00:43:15\n\n[r_t5mzwo.w.q06]\n\n[\"qD:+V/\".lo4hhl30q.k35i]\negsxgd.\"j$,=(Uqh\" = 782733\nnprc7jz = -96331.19755\n\"\".vdmppsz-e = 0o47136317\nf5.ehxng66 = 658041\n# -h1oKHXA8,&7;S:A[>zv|iDL3L_<VRP-4O4z\ngpru72iky.\"9y@_7:AD:\" = false\n\n[e]\nqyk.cvz = 493247\ntu.yspdb1 = \".0C+dkrcH@9cs nP)(GYa`Ccn%_0diX^~gLo*\"\n# PJH$GY+u}EkaSa<^1AdXR?}ZpFb>\nd = true\njrcsv.w-xh1fu5j = 24159.9024\n# *xH-PR\nyic = \":Ip#FD\"\n\"\" = 393480\n\"XrD#}-rqK\" = '''\nju\n*M9'''\n\"792/)U0,\".kwnp_vdhn = 'JM6)]r.ao'\nt0tfh5xih = '''\n1X2gB\nQt`\n\n^O<g\nIPjU\n|\nD/T(7J\n\nB:S{n?3'''\n# s 5=lVd]APf[I+^\n\n[wvdgw-.\"2OP/M`l@1\"]\nyaf.m = 971322\n# ]kvnop5GL{@YR*_`u*q?4ko&t[PQ5JXA/$\nfzv7y.\"eza>Kpk\" = [422282, true, nan, false, 'zD3B{![.lv&Fcs(|O3WC', 37_578.97025, \"N=]/sHL%PZxFZ%Gm*M;j\", 'Y[a#/j^F)bWwH0tA!b|i;8y]rIN>%>F0A_^rr4|>W>am4*', 604518]\nd1h28gbyzp.f.uowaw = 00:53:22.19\niLVWr_h17 = \"3q$dp_;V2!R}t=?@2wmD(OnH{,\"\n# PiaTw+{14D g69kIp9hkuN_hqw\n[dqj_cxo.\"ar;n2.LtHb\"]\nt-tdfew.lr3unvsx.betw6o = '0v9k:rw{(0)(j{z!sV]n^ &|l0<Ck>4iQJo3?qF;P$bLpl#5)'\n# ;budX-M\n\"MU6E[-iY\".w-sot1f.c5qwc9ny = 'l]8S2p2?.wVm)}c9y(H@,[aD=cuH2:r92NgWv^1b2t$HI-NN'\nbjyyv.f = \"\"\"\nQ<sW294CG9A@;\"\"\"\nj1.o.c0um0 = \"C?6;bh!z`jLc@YrOy`my\"\nvcxzw.wf9tg7.dx = 'VjS|Gu:mx1'\n\"+!\".\"{p<8>ed\".a = \"#PHWOey_&d MJ54TTw/(kqja]%`+fg;uyrD\"\nc3gs8.mvblbhg = false\n\"!W$-\".k4 = '#6TXz'\nny5onhkg29.yr.v_5tcq2bto = \"J`<=QY@]|i7bf&<#G~|o;*n/fW_U/v{I_DptK|Tm~BMkxnwNA\"\n# e9 pEg:3Yl~4`1^%,T)?7]89-i+3yS|cn,=\n\n[vxmsd7u.j0v.rg96-tbxaz]\n\"S{+%z\" = \"\"\"\nOA\ny1qKr%_Qx,;[.v\"\"\"\nvcfq_f9m9.\"Vdh@1b~XOh\" = 0x4f8bb\no.ffbp.vt177 = [\n    817426,\n    'fp`Qt8#@G:{9^b3lps|Kd,a$89+!EYsC[wAo9<(#&TY q8',\n    343755,\n    'L/lvdK-uq<rVMQWD{=4Qoy%8;rAxqQ!z$`',\n    \"\"\"\n$(^-\"\"\",\n    250887,\n    2013-07-23,\n    false,\n    \"t<WWtA\",\n    -819_532,\n]\n# e}>.u\n# =,0s@z*V@>g$y[L]9>dAjAn0mRiV{\n# 4}b.sJgxM3XQt.sMXwQ{G/3.d.Y\n\"u`7oSX/\".ie1.p0j7p = 550303\n\"t;}\" = 28322.58702\n3.j = 71026.4942\nhyx2tvv_u = 466407\nhj.\"W(l\".\"l(5c<?I\" = \"kp~|V?^(:;VN#F8p|$(*&)E&?)F6{}r#n_]q_~AlW>]_WW|\"\ndco.d4f84jq1k = 90_668.033775\nnhwnc6s-5r.jcpq4a9s1 = true\n\n[uuh7]\nuc-pw.wo4fo36-6l = 0x2a09182e\n\"b!`Uvu-6I}\".T.q9_2cq = \"7O;0sokx\"\n0.y2mhhcrk9- = 05:36:40\n\n[dm2wzqxtp9.rh3y.gl47l-4]\nq4y2n6p.\"K+:/^(\".uylg-mnej = \"Ca%L6p(tp~$Uk,+/~y@o`}<ZA& ?_M.BC9&)[urnEmzNYr5\"\n4.pm7k_zt3j.\"=H]aGZ\" = 783e-30\n# vIJenp%\ntsf.\"/_bg]#\".\"fsR1X*\" = 977545\n\"|_To+9loQ\".imh2x4zt1q.rjauqvm- = 0b10001001\nl.v6 = 0b10011110\nw9sxpe.o = 0o51\nw = \"\"\"\nHd\nD\nkxY<nKB,S1\nfS\"\"\"\ntjejny.r3p = false\ns.gy48-sxn = 502e-79\nr1nese = -92e+51\nu43_8yea7f.fmxldjro = 624_078\nz3azy = -148_356\n# }woSP&O0+{bG7:e1]{-G~bxj[b31sZjfy\n\n");
});

// Known failures from a sweep of seeds 0–3499 across fuzz7 (the structure-first
// AOT harness with three mutations) and the `aot`, `aot-format` and
// `aot-general` profiles. Each test is a readable reduction of one root cause;
// `fuzz7.test.ts` and `fuzz-profiles.test.ts` replay the original seeds.
// Each asserts the exact TOML produced and that it round-trips. The expected
// text is what patch() produces when the same edits are applied one at a time,
// since each edit alone patches correctly (the header-only table case follows
// the output written when no earlier entry shadows the key). Once a fix lands,
// drop the `.fails`.
describe('regressions from fuzz7 sweep', () => {
  // `servers[1].ports` exists only through its `[servers.ports.config]` header,
  // while `servers[0].ports` is an array of tables. Dropping the header and
  // writing `config` resolves `servers.ports` by key and lands in the first
  // entry's `[[servers.ports]]` instead.
  // Reduced from aot-general seed 3399 (also 2561 and 44 other aot-general seeds).
  test('replacing a header-only table in a later entry with a scalar, when an earlier entry has an array of tables under the same key', () => {
    const src = dedent`
      [[servers]]
      name = "alpha"

      [[servers.ports]]
      number = 80

      [[servers]]
      name = "beta"

      [servers.ports.config]
      mode = "strict"
    `;

    const obj = parse(src) as any;
    obj.servers[1].ports.config = 'strict';

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[servers]]
      name = "alpha"

      [[servers.ports]]
      number = 80

      [[servers]]
      name = "beta"

      [servers.ports]
      config = "strict"
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The earlier entry's section is a plain table rather than an array of
  // tables: the same key lookup merged `config` into `servers[0]`'s
  // `[servers.ports]`.
  test('replacing a header-only table in a later entry with a scalar, when an earlier entry has a table under the same key', () => {
    const src = dedent`
      [[servers]]
      name = "alpha"

      [servers.ports]
      number = 80

      [[servers]]
      name = "beta"

      [servers.ports.config]
      mode = "strict"
    `;

    const obj = parse(src) as any;
    obj.servers[1].ports.config = 'strict';

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[servers]]
      name = "alpha"

      [servers.ports]
      number = 80

      [[servers]]
      name = "beta"

      [servers.ports]
      config = "strict"
    `);
    expect(parse(result)).toEqual(obj);
  });

  // Complement: the later entry has its own explicit `[servers.ports]`. The
  // replacement must join that section, not the earlier entry's
  // `[[servers.ports]]` with the same key.
  test('replacing a sub-table of an explicit table in a later entry with a scalar, when an earlier entry has an array of tables under the same key', () => {
    const src = dedent`
      [[servers]]
      name = "alpha"

      [[servers.ports]]
      number = 80

      [[servers]]
      name = "beta"

      [servers.ports]
      number = 8080

      [servers.ports.config]
      mode = "strict"
    `;

    const obj = parse(src) as any;
    obj.servers[1].ports.config = 'strict';

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[servers]]
      name = "alpha"

      [[servers.ports]]
      number = 80

      [[servers]]
      name = "beta"

      [servers.ports]
      number = 8080
      config = "strict"
    `);
    expect(parse(result)).toEqual(obj);
  });

  // Same shape. The diff pairs the entries by position: it edits `servers[0]`
  // in place, turning its `[[servers.ports]]` into an empty table, and removes
  // `servers[1]`. Replacing the nested array of tables with `{}` dropped
  // `ports` instead of writing an empty `[servers.ports]` section.
  // Reduced from aot-general seed 2402.
  test('emptying a header-only table in a later entry and removing the earlier entry', () => {
    const src = dedent`
      [[servers]]
      name = "alpha"

      [[servers.ports]]
      number = 80

      [[servers]]
      name = "beta"

      [servers.ports.config]
      mode = "strict"
    `;

    const obj = parse(src) as any;
    delete obj.servers[1].ports.config;
    obj.servers.splice(0, 1);

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[servers]]
      name = "beta"

      [servers.ports]
    `);
    expect(parse(result)).toEqual(obj);
  });

  // Complement: the later entry has its own explicit `[servers.ports]`. The
  // diff again edits `servers[0]` in place, turning `[[servers.ports]]` into
  // `{ number = 8080 }`. That path used to flatten the table into a dotted
  // `ports.number = 8080` row, which round-trips but loses the
  // `[servers.ports]` section that applying the edits one at a time keeps.
  test('deleting a sub-table of an explicit table in a later entry and removing the earlier entry keeps the section', () => {
    const src = dedent`
      [[servers]]
      name = "alpha"

      [[servers.ports]]
      number = 80

      [[servers]]
      name = "beta"

      [servers.ports]
      number = 8080

      [servers.ports.config]
      mode = "strict"
    `;

    const obj = parse(src) as any;
    delete obj.servers[1].ports.config;
    obj.servers.splice(0, 1);

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[servers]]
      name = "beta"

      [servers.ports]
      number = 8080
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The replacement for `ports` used to be rendered as if it sat at the
  // document root, so under inlineTableStart 2 `config` (depth 2, counting
  // `servers`) came out as a `[ports.config]` sub-table. Once
  // `[servers.ports]` was kept as a section, that sub-table was flattened
  // into a dotted `ports.config.mode = "strict"` above it, which defines
  // `ports` before its header. `config` is now inline, as stringify() writes
  // it. Found in review of the fix for aot-general seed 2402.
  test('replacing a nested array of tables in an entry with a table that has a sub-table (inlineTableStart 2)', () => {
    const src = dedent`
      [[servers]]
      name = "alpha"

      [[servers.ports]]
      number = 80
    `;

    const obj = parse(src) as any;
    obj.servers[0].ports = { number: 8080, config: { mode: 'strict' } };

    const result = patch(src, obj, { inlineTableStart: 2 });
    expect(result).toEqual(dedent`
      [[servers]]
      name = "alpha"

      [servers.ports]
      number = 8080
      config = { mode = "strict" }
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The same with two levels of sub-tables under inlineTableStart 3: `config`
  // (depth 2) is a section after `[servers.ports]`, and `limits` (depth 3)
  // is inline.
  test('replacing a nested array of tables in an entry with a table that has nested sub-tables (inlineTableStart 3)', () => {
    const src = dedent`
      [[servers]]
      name = "alpha"

      [[servers.ports]]
      number = 80
    `;

    const obj = parse(src) as any;
    obj.servers[0].ports = { number: 8080, config: { mode: 'strict', limits: { max: 5 } } };

    const result = patch(src, obj, { inlineTableStart: 3 });
    expect(result).toEqual(dedent`
      [[servers]]
      name = "alpha"

      [servers.ports]
      number = 8080

      [servers.ports.config]
      mode = "strict"
      limits = { max = 5 }
    `);
    expect(parse(result)).toEqual(obj);
  });

  // patch() used to throw "Node not found at lines.3": the insertion and the
  // removal were merged into a single edit of the whole array, leaving a move
  // of the remaining entries pointing at indexes the insertion would have
  // shifted. Reduced from aot seed 2909 (also aot-format seed 2909, aot and aot-format
  // seeds 583, 1310, 1367, 1685, 1825 and 2630, and fuzz7 seeds 2630 and 2881).
  test('removing an array-of-tables entry and inserting one at the front', () => {
    const src = dedent`
      [[lines]]

      [[lines]]
      sku = "banana"

      [[lines]]
    `;

    const obj = parse(src) as any;
    obj.lines.splice(1, 1);
    obj.lines.splice(0, 0, { sku: 'cherry' });

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[lines]]
      sku = "cherry"

      [[lines]]

      [[lines]]
    `);
    expect(parse(result)).toEqual(obj);
  });

  // Reduced from fuzz7 seed 1145.
  test('inserting an array-of-tables entry at the front and then removing a later one', () => {
    const src = dedent`
      [[lines]]

      [[lines]]
      sku = "banana"

      [[lines]]
    `;

    const obj = parse(src) as any;
    obj.lines.splice(0, 0, { sku: 'cherry' });
    obj.lines.splice(2, 1);

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[lines]]
      sku = "cherry"

      [[lines]]

      [[lines]]
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The scalar turns the array of tables into an inline array, which is
  // rebuilt as a whole. patch() used to throw "Node not found at lines.4": a
  // move of the old entries was still applied, with indexes that counted the
  // inserted scalar. Reduced from aot-general seed 887.
  test('removing an array-of-tables entry and inserting a scalar at the front', () => {
    const src = dedent`
      [[lines]]

      [[lines]]

      [[lines]]
      sku = "banana"

      [[lines]]
    `;

    const obj = parse(src) as any;
    obj.lines.splice(2, 1);
    obj.lines.splice(0, 0, 'note');

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      lines = [ "note", {}, {}, {} ]
    `);
    expect(parse(result)).toEqual(obj);
  });

  // patch() used to throw `Incompatible child type "String"`, while each edit
  // alone, or the string append with only one of the parent edits,
  // round-tripped. Reduced from fuzz7 seed 1894.
  test('appending a string to a nested array of tables while removing and inserting parent entries', () => {
    const src = dedent`
      [[orders]]

      [[orders]]

      [[orders.lines]]

      [[orders.lines]]

      [[orders]]
      id = 3
    `;

    const obj = parse(src) as any;
    obj.orders[1].lines.push('note');
    obj.orders.splice(2, 1);
    obj.orders.splice(0, 0, { id: 0 });

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[orders]]
      id = 0

      [[orders]]

      [[orders]]
      lines = [ {}, {}, "note" ]
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The output used to keep the `[routes.args]` of the removed entry's
  // neighbour and merge the other entry's `value` into it, defining `value`
  // twice. Reduced from aot-format seed 1204.
  test('removing the first entry and appending one, when entries own sub-tables (inlineTableStart 2)', () => {
    const src = dedent`
      [[routes]]

      [[routes]]

      [routes.args]
      value = 1

      [[routes]]

      [routes.args]
      value = 2
    `;

    const obj = parse(src) as any;
    obj.routes.push({ name: 'new' });
    obj.routes.splice(0, 1);

    const result = patch(src, obj, { inlineTableStart: 2 });
    expect(result).toEqual(dedent`
      [[routes]]

      [routes.args]
      value = 1

      [[routes]]

      [routes.args]
      value = 2

      [[routes]]
      name = "new"
    `);
    expect(parse(result)).toEqual(obj);
  });

  // Reduced from aot-format seed 2053.
  test('removing the last entry and inserting one in the middle, when entries own sub-tables (inlineTableStart 2)', () => {
    const src = dedent`
      [[routes]]

      [routes.args]
      value = 1

      [[routes]]

      [routes.args]
      value = 2

      [[routes]]
    `;

    const obj = parse(src) as any;
    obj.routes.splice(2, 1);
    obj.routes.splice(1, 0, { name: 'new', weight: 3 });

    const result = patch(src, obj, { inlineTableStart: 2 });
    expect(result).toEqual(dedent`
      [[routes]]

      [routes.args]
      value = 1

      [[routes]]
      name = "new"
      weight = 3

      [[routes]]

      [routes.args]
      value = 2
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The diff edits `groups[1].route` from `{ args = {} }` into the nested
  // array of tables of the removed entry. Rendered as `[[route]]` plus a
  // `[route.args]` sub-table, the sub-table used to be flattened into a dotted
  // `route.args.value = 1` above the `[[groups.route]]` header, which
  // redefines `route`. The diff rewrites `route`, so `args` (depth 2,
  // counting `groups`) follows inlineTableStart and is inline, unlike the
  // `[groups.route.args]` section that applying the edits one at a time
  // keeps. Reduced from aot-format seed 2363 (also aot-format seed 914).
  test('removing a nested array-of-tables entry and a parent entry (inlineTableStart 2)', () => {
    const src = dedent`
      [[groups]]

      [[groups]]

      [groups.route.args]

      [[groups]]

      [[groups.route]]

      [[groups.route]]

      [groups.route.args]
      value = 1
    `;

    const obj = parse(src) as any;
    obj.groups[2].route.splice(0, 1);
    obj.groups.splice(1, 1);

    const result = patch(src, obj, { inlineTableStart: 2 });
    expect(result).toEqual(dedent`
      [[groups]]

      [[groups]]

      [[groups.route]]
      args = { value = 1 }
    `);
    expect(parse(result)).toEqual(obj);
  });

  // Complement with the default format: the sub-table stays inline. The new
  // `[[groups.route]]` header follows the blank-line spacing of the
  // `[groups.route.args]` section it replaces.
  test('removing a nested array-of-tables entry and a parent entry', () => {
    const src = dedent`
      [[groups]]

      [[groups]]

      [groups.route.args]

      [[groups]]

      [[groups.route]]

      [[groups.route]]

      [groups.route.args]
      value = 1
    `;

    const obj = parse(src) as any;
    obj.groups[2].route.splice(0, 1);
    obj.groups.splice(1, 1);

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[groups]]

      [[groups]]

      [[groups.route]]
      args = { value = 1 }
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The diff inserts the front entry, then removes `discount` from and adds
  // `sku` to `lines[3]`, which only exists after that insertion. Those two
  // changes used to be merged into one edit of the entry, so the output wrote
  // the first inserted entry twice, lost the second one, and left
  // `[lines.discount]` behind although its entry was removed.
  // Reduced from aot seed 1399 (also aot-format seed 1399).
  test('removing the entry that owns a sub-table, then inserting entries at the front and the end', () => {
    const src = dedent`
      [[lines]]

      [[lines]]

      [[lines]]

      [lines.discount]
    `;

    const obj = parse(src) as any;
    obj.lines.splice(2, 1);
    obj.lines.splice(0, 0, { sku: 'apple' });
    obj.lines.splice(3, 0, { sku: 'banana' });

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[lines]]
      sku = "apple"

      [[lines]]

      [[lines]]

      [[lines]]
      sku = "banana"
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The rewritten array used to be emitted as `items = [...]` directly under
  // `[[catalog]]`, dropping the `section` segment of its key.
  // Reduced from aot-format seed 2124.
  test('rewriting a nested array of tables as an inline array keeps its intermediate key (inlineTableStart 0)', () => {
    const src = dedent`
      [[catalog]]

      [[catalog.section.items]]

      [[catalog.section.items]]

      [[catalog.section.items]]
      sku = "cherry"
    `;

    const obj = parse(src) as any;
    obj.catalog[0].section.items.splice(2, 1);
    obj.catalog[0].section.items.splice(1, 0, { sku: 'banana' });

    const result = patch(src, obj, { inlineTableStart: 0 });
    expect(result).toEqual(dedent`
      [[catalog]]

      [[catalog.section.items]]

      [[catalog.section.items]]
      sku = "banana"

      [[catalog.section.items]]
    `);
    expect(parse(result)).toEqual(obj);
  });

  // patch() used to throw "Node not found at orders.0.lines.3". The scalar
  // turns `orders` into an inline array, rebuilt as a whole, but the move of
  // the nested `lines` entries was still applied to the old `[[orders.lines]]`.
  // Reduced from fuzz7 seed 16610 (also fuzz7 seeds 52230, 79614 and 93182).
  test('appending a scalar to an array of tables while removing and inserting entries of a nested one', () => {
    const src = dedent`
      [[orders]]

      [[orders.lines]]
      sku = "a"

      [[orders.lines]]
      sku = "b"

      [[orders.lines]]
      sku = "c"

      [[orders]]
    `;

    const obj = parse(src) as any;
    obj.orders.push('note');
    obj.orders[0].lines.splice(0, 0, { sku: 'z' });
    obj.orders[0].lines.splice(2, 1);

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      orders = [ { lines = [ { sku = "z" }, { sku = "a" }, { sku = "c" } ] }, {}, "note" ]
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The round trip used to keep `[groups.routes.args]` and lose `weight`. The
  // diff removes `groups[0]` first, so `groups[1].routes[1]` is the old third
  // entry's second route, but its key changes were merged into one edit
  // because the original `groups[1]` has no `routes[1]`.
  // Reduced from fuzz7 seed 99741.
  test('inserting into a nested array of tables in a later entry, then removing the first entry and a nested entry', () => {
    const src = dedent`
      [[groups]]

      [[groups.routes]]
      id = "a"

      [[groups]]

      [groups.routes.args]
      value = 1

      [[groups]]

      [[groups.routes]]
      id = "b"

      [[groups.routes]]
      id = "c"

      [groups.routes.args]
      value = 2
    `;

    const obj = parse(src) as any;
    obj.groups[2].routes.splice(1, 0, { id: 'b', weight: 5 });
    obj.groups.splice(0, 1);
    obj.groups[1].routes.splice(2, 1);

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[groups]]

      [groups.routes.args]
      value = 1

      [[groups]]

      [[groups.routes]]
      id = "b"

      [[groups.routes]]
      id = "b"
      weight = 5
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The output used to write "note" twice. The diff removes `groups[0]`
  // first, so the changes to `groups[1].routes` target the old fourth entry.
  // The first Add rebuilt `routes` as an inline array from its updated value,
  // "note" included, and the next Add appended "note" again.
  // Reduced from fuzz7 seed 68378.
  test('appending a scalar to a nested array of tables in a later entry, then removing two entries', () => {
    const src = dedent`
      [[groups]]

      [[groups.routes]]
      id = "a"

      [[groups]]

      [groups.routes.args]
      value = 1

      [[groups]]

      [[groups.routes]]
      id = "b"

      [[groups]]

      [[groups.routes]]
      id = "c"

      [[groups.routes]]
      id = "d"

      [groups.routes.args]
      value = 2
    `;

    const obj = parse(src) as any;
    obj.groups[3].routes.splice(2, 0, 'note');
    obj.groups.splice(0, 1);
    obj.groups.splice(1, 1);

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[groups]]

      [groups.routes.args]
      value = 1

      [[groups]]
      routes = [ { id = "c" }, { id = "d", args = { value = 2 } }, "note" ]
    `);
    expect(parse(result)).toEqual(obj);
  });

  // patch() used to throw "Node not found at groups.1.routes.3". The diff
  // removes `groups[0]` first, then inserts at the front of
  // `groups[1].routes`, moves and removes routes. The original `groups[1]` is
  // the entry whose `routes` is a plain table, so the insert and the removal
  // were merged into one edit and the move pointed at a route that doesn't
  // exist.
  // Reduced from fuzz7 seed 212949.
  test('inserting into a nested array of tables in a later entry, then removing the first entry and a nested entry in front of others', () => {
    const src = dedent`
      [[groups]]

      [[groups]]

      [groups.routes.args]
      value = 1

      [[groups]]

      [[groups.routes]]
      id = "c"

      [[groups.routes]]
      id = "d"

      [[groups.routes]]
      id = "e"
    `;

    const obj = parse(src) as any;
    obj.groups[2].routes.splice(0, 0, { id: 'c', weight: 5 });
    obj.groups.splice(0, 1);
    obj.groups[1].routes.splice(2, 1);

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[groups]]

      [groups.routes.args]
      value = 1

      [[groups]]

      [[groups.routes]]
      id = "c"
      weight = 5

      [[groups.routes]]
      id = "c"

      [[groups.routes]]
      id = "e"
    `);
    expect(parse(result)).toEqual(obj);
  });
});

describe('regressions from fuzz8 sweep', () => {
  // patch() used to throw "Node not found at items": the Add for the new key
  // looked `items` up in the updated document, where an array of tables has
  // no node of its own, only its `[[items]]` entries. Failed on 3.3.2 too.
  // Reduced from fuzz8 seed 102 (and most failures of seeds 0–999).
  test('adding an array of tables at the root', () => {
    const src = dedent`
      name = "alpha"

      [settings]
      mode = "strict"
    `;

    const obj = parse(src) as any;
    obj.items = [{ sku: 'apple' }, { sku: 'banana' }];

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      name = "alpha"

      [settings]
      mode = "strict"

      [[items]]
      sku = "apple"

      [[items]]
      sku = "banana"
    `);
    expect(parse(result)).toEqual(obj);
  });

  // patch() used to throw "Item not found in parent for replace". The diff
  // reports a key that keeps its inline-table value under a new name as a
  // Rename, and the writer looked for the key among the inline table's items
  // instead of swapping the key itself. Renaming a key with a scalar value
  // worked. Failed on 3.3.2 too. Reduced from fuzz8 seed 735 (also fuzz8 seed
  // 454).
  test('renaming a key whose value is an inline table', () => {
    const src = dedent`
      [server]
      name = "alpha"
      limits = { cpu = 2 }
    `;

    const obj = parse(src) as any;
    obj.server = { name: 'alpha', quota: { cpu: 2 } };

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [server]
      name = "alpha"
      quota = { cpu = 2 }
    `);
    expect(parse(result)).toEqual(obj);
  });

  // patch() used to throw "Node not found at items". The diff reports the
  // array as renamed, but the rename only handled a key with a node of its own
  // or a single `[a.b]`-style section, and an array of tables with two entries
  // has neither. A one-entry array renamed fine. Failed on 3.3.2 too.
  // Reduced from fuzz8 seed 486765.
  test('renaming an array of tables with several entries', () => {
    const src = dedent`
      name = "x"

      [[items]]
      sku = "a"

      [items.price]
      usd = 1

      [[items]]
      sku = "b"
    `;

    const obj = parse(src) as any;
    obj.products = obj.items;
    delete obj.items;

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      name = "x"

      [[products]]
      sku = "a"

      [products.price]
      usd = 1

      [[products]]
      sku = "b"
    `);
    expect(parse(result)).toEqual(obj);
  });

  // Complement: a table defined only by two sub-table headers has no node of
  // its own either, and renaming it threw the same way.
  test('renaming a table defined only by several sub-table headers', () => {
    const src = dedent`
      [server.limits]
      cpu = 1

      [server.ports]
      http = 80
    `;

    const obj = parse(src) as any;
    obj.host = obj.server;
    delete obj.server;

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [host.limits]
      cpu = 1

      [host.ports]
      http = 80
    `);
    expect(parse(result)).toEqual(obj);
  });

  // The output used to be invalid TOML: the edited `cpu` value landed three
  // lines below its `=`, inside the inline table, and the added `burst` went
  // first instead of last. Once `servers[0]` is removed, `servers.1.limits`
  // names the third entry's table, but the original `servers[1]` has no
  // `limits`, so the key changes were merged into an Edit of the whole table
  // as if it were implicit. The same edits without the removal worked.
  // Reduced from fuzz8 seed 45012 (also fuzz8 seed 458229).
  test('editing, removing and adding keys of an inline table in a later entry after removing the first entry', () => {
    const src = dedent`
      [[servers]]
      name = "alpha"

      [[servers]]

      [[servers]]
      limits = { cpu = 1, mode = "strict" }
    `;

    const obj = parse(src) as any;
    obj.servers.splice(0, 1);
    obj.servers[1].limits = { burst: true, cpu: 2 };

    const result = patch(src, obj);
    expect(result).toEqual(dedent`
      [[servers]]

      [[servers]]
      limits = { cpu = 2, burst = true }
    `);
    expect(parse(result)).toEqual(obj);
  });
});
