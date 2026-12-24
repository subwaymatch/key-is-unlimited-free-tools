import { describe, expect, it } from "vitest";

import { describeJson, formatJson, jsonDepth, locateJsonError, looksLikeJsonLines, parseExact, parseJson, parseJsonLines, reformatJson, scanJsonError, sortKeysDeep, stringifyJson } from "@/lib/data/json";
import { recordsOf, tabulate, typedValue } from "@/lib/data/csv";
import { toYaml } from "@/lib/data/yaml";
import { jsonToXml } from "@/lib/text/xml";

describe("reading JSON", () => {
  it("parses, dropping a byte-order mark", () => {
    // The mark as a code point, so this file stays ASCII as the policy asks.
    const result = parseJson(`${String.fromCharCode(0xfeff)}{"a": 1}`);
    expect("value" in result && result.value).toEqual({ a: 1 });
  });

  it("says where a broken file broke, from a byte position or a line and column", () => {
    const text = '{\n  "a": 1,\n  "b": }\n';
    const result = parseJson(text);
    if (!("problem" in result)) throw new Error("expected a problem");
    expect(result.problem.line).toBe(3);
    expect(result.problem.column).toBeGreaterThanOrEqual(7);
    expect(result.problem.near).toContain('"b": }');

    const fromPosition = locateJsonError("[1, 2,\n3, oops]", new SyntaxError("Unexpected token o in JSON at position 10"));
    expect(fromPosition).toMatchObject({ line: 2, column: 4 });
    const fromLine = locateJsonError("[1,\n oops]", new SyntaxError("JSON.parse: unexpected character at line 2 column 2 of the JSON data"));
    expect(fromLine).toMatchObject({ line: 2, column: 2, message: "unexpected character at line 2 column 2 of the JSON data" });
    expect(locateJsonError("x", new Error("no clue")).line).toBe(1);
    expect(locateJsonError("[1]", new Error("no clue")).line).toBeNull();
  });

  it("scans for the first place the grammar breaks", () => {
    expect(scanJsonError('{"a": 1}')).toBeNull();
    expect(scanJsonError(' [1, "two", {"three": [true, false, null, -1.5e3]}] ')).toBeNull();
    expect(scanJsonError('{"a": }')).toBe(6);
    expect(scanJsonError("[1, 2,]")).toBe(6);
    expect(scanJsonError('"abc')).toBe(4);
    expect(scanJsonError("{'a': 1}")).toBe(1);
    expect(scanJsonError("[1] x")).toBe(4);
    expect(scanJsonError('"bad \\q escape"')).toBe(6);
    expect(scanJsonError("01")).toBe(1);
  });

  it("recognises and reads JSON Lines", () => {
    expect(looksLikeJsonLines('{"a":1}\n{"a":2}\n')).toBe(true);
    expect(looksLikeJsonLines('{"a":1}')).toBe(false);
    expect(looksLikeJsonLines("{\n}")).toBe(false);
    const read = parseJsonLines('{"a":1}\n\n{"a":2}\n');
    expect("values" in read && read.values).toEqual([{ a: 1 }, { a: 2 }]);
    const broken = parseJsonLines('{"a":1}\n{oops}\n');
    expect("problem" in broken && broken.problem.line).toBe(2);
  });
});

describe("writing JSON", () => {
  it("sorts keys at every depth", () => {
    expect(JSON.stringify(sortKeysDeep({ b: [{ d: 1, c: 2 }], a: null }))).toBe('{"a":null,"b":[{"c":2,"d":1}]}');
  });

  it("formats at each indent, with a final newline unless minified", () => {
    const value = { a: [1, { b: 2 }] };
    expect(formatJson(value, 2)).toBe('{\n  "a": [\n    1,\n    {\n      "b": 2\n    }\n  ]\n}\n');
    expect(formatJson(value, "tab")).toContain("\n\t\"a\"");
    expect(formatJson(value, 4)).toContain('\n    "a"');
    expect(formatJson(value, "none")).toBe('{"a":[1,{"b":2}]}');
  });

  it("describes a value", () => {
    expect(describeJson([1, 2])).toBe("an array of 2 items");
    expect(describeJson({ a: 1 })).toBe("an object with 1 key");
    expect(describeJson("x")).toBe("a string");
    expect(describeJson(null)).toBe("null");
    expect(jsonDepth({ a: [{ b: 1 }] })).toBe(3);
    expect(jsonDepth(1)).toBe(0);
  });
});

describe("numbers a double cannot hold", () => {
  const text = '{"id": 1234567890123456789, "far": 1e400, "price": 1.50, "neg": -0, "n": [12, 0.1, 9007199254740993], "say": "1234567890123456789 \\" 1.50"}';

  it("come back digit for digit, whatever is written from them", () => {
    const value = parseExact(text);
    expect(stringifyJson(value)).toBe(text.replace(/([:,]) /g, "$1"));
    expect((value as { n: unknown[] }).n.slice(0, 2)).toEqual([12, 0.1]);
    const { rows } = tabulate(recordsOf(value).records);
    expect([...rows[0].entries()]).toEqual([["id", "1234567890123456789"], ["far", "1e400"], ["price", "1.50"], ["neg", "-0"], ["n", "12; 0.1; 9007199254740993"], ["say", '1234567890123456789 " 1.50']]);
    expect(toYaml(value)).toContain("id: 1234567890123456789\nfar: 1e400\nprice: 1.50\n");
    expect(jsonToXml(value)).toContain("<id>1234567890123456789</id>");
    expect(tabulate([parseExact('{"a": [{"b": 1234567890123456789}]}')]).rows[0].get("a")).toBe('[{"b":1234567890123456789}]');
  });

  it("stay text in a sheet when they would be rounded, with or without a decimal point", () => {
    expect(typedValue("1234567890123456789")).toBe("1234567890123456789");
    expect(typedValue("1234567890123456.78")).toBe("1234567890123456.78");
    expect(typedValue("1e400")).toBe("1e400");
    expect(typedValue("0.30000000000000004")).toBe(0.30000000000000004);
    expect(typedValue("0.000000123456")).toBe(0.000000123456);
    expect(typedValue("19.90")).toBe(19.9);
  });
});

describe("laying JSON out again", () => {
  const source = '{"b":1,"10":{"z":[],"y":{ }, "x":[1,[2.0,"a\\/\\u00e9,{"]]},\n"a" : null,"b":1e5}';

  it("changes the space and nothing else", () => {
    expect(reformatJson(source, "none")).toBe('{"b":1,"10":{"z":[],"y":{},"x":[1,[2.0,"a\\/\\u00e9,{"]]},"a":null,"b":1e5}');
    expect(reformatJson(source, 2)).toBe('{\n  "b": 1,\n  "10": {\n    "z": [],\n    "y": {},\n    "x": [\n      1,\n      [\n        2.0,\n        "a\\/\\u00e9,{"\n      ]\n    ]\n  },\n  "a": null,\n  "b": 1e5\n}\n');
    expect(reformatJson(" 5 ", 2)).toBe("5\n");
    expect(reformatJson('"x"', "none")).toBe('"x"');
  });

  it("agrees with JSON.stringify where that loses nothing, sorted or not", () => {
    const value = { a: [1, 2, { c: "d", b: [true, false, null] }], e: {}, f: "g\nh", A: -1.5 };
    for (const indent of [2, 4, "tab", "none"] as const) {
      expect(reformatJson(JSON.stringify(value), indent)).toBe(formatJson(value, indent));
      expect(reformatJson(JSON.stringify(value, null, 3), indent, true)).toBe(formatJson(sortKeysDeep(value), indent));
    }
  });
});
