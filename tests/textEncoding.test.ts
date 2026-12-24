import { describe, expect, it } from "vitest";

import {
  countLineEndings,
  decodeChunks,
  describeLineEndings,
  detectEncoding,
  guessNote,
  encodeText,
  ensureFinalNewline,
  isValidUtf8,
  looksBinary,
  normalizeNewlines,
  trimTrailingSpaces,
} from "@/lib/text/encoding";

const utf8 = (text: string) => new TextEncoder().encode(text);

// An accented letter and a Chinese character, spelt as code points so this
// file stays ASCII as the policy asks: e with an acute accent, and "shadow".
const E_ACUTE = String.fromCharCode(0xe9);
const SHADOW = String.fromCharCode(0x5f71);

function utf16le(text: string, bom = true): Uint8Array {
  const out = new Uint8Array((bom ? 2 : 0) + text.length * 2);
  let at = 0;
  if (bom) {
    out[0] = 0xff;
    out[1] = 0xfe;
    at = 2;
  }
  for (let index = 0; index < text.length; index += 1) {
    out[at + index * 2] = text.charCodeAt(index) & 0xff;
    out[at + index * 2 + 1] = text.charCodeAt(index) >> 8;
  }
  return out;
}

describe("detecting an encoding", () => {
  it("reads the byte-order marks", () => {
    expect(detectEncoding(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toMatchObject({ encoding: "utf-8", bom: true, sure: true });
    expect(detectEncoding(utf16le("hi"))).toMatchObject({ encoding: "utf-16le", bom: true });
    expect(detectEncoding(new Uint8Array([0xfe, 0xff, 0x00, 0x41]))).toMatchObject({ encoding: "utf-16be", bom: true });
  });

  it("tells ASCII, UTF-8, UTF-16 without a mark and Windows-1252 apart", () => {
    expect(detectEncoding(utf8("plain text\n"))).toMatchObject({ encoding: "utf-8", bom: false, label: "ASCII, which is also UTF-8" });
    expect(detectEncoding(utf8(`caf${E_ACUTE}\n`))).toMatchObject({ encoding: "utf-8", label: "UTF-8" });
    expect(detectEncoding(utf16le("hello there", false))).toMatchObject({ encoding: "utf-16le", bom: false, sure: false });
    expect(detectEncoding(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x0a]))).toMatchObject({ encoding: "windows-1252", sure: false });
  });

  it("forgives a multi-byte sequence the sample cut in half", () => {
    const bytes = utf8(`caf${E_ACUTE} ${SHADOW}`);
    expect(isValidUtf8(bytes.subarray(0, bytes.length - 1))).toBe(true);
    expect(isValidUtf8(bytes.subarray(0, bytes.length - 2))).toBe(true);
    expect(isValidUtf8(new Uint8Array([0x41, 0xff, 0x42]))).toBe(false);
  });

  it("spots a binary file by its zero bytes, but not UTF-16", () => {
    expect(looksBinary(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00, 0x0d]))).toBe(true);
    expect(looksBinary(utf16le("hello", false))).toBe(false);
    expect(looksBinary(utf8("text"))).toBe(false);
  });
});

describe("decoding and encoding", () => {
  it("decodes chunks split inside a character", async () => {
    const bytes = utf8(`a${E_ACUTE}b${SHADOW}c`);
    async function* chunks() {
      yield bytes.subarray(0, 2);
      yield bytes.subarray(2, 5);
      yield bytes.subarray(5);
    }
    const parts: string[] = [];
    for await (const part of decodeChunks(chunks(), "utf-8")) parts.push(part);
    expect(parts.join("")).toBe(`a${E_ACUTE}b${SHADOW}c`);
  });

  it("drops a byte-order mark on the way in and writes one on the way out when asked", async () => {
    async function* chunks() {
      yield utf16le("hi");
    }
    const parts: string[] = [];
    for await (const part of decodeChunks(chunks(), "utf-16le")) parts.push(part);
    expect(parts.join("")).toBe("hi");
    expect(Array.from(encodeText("A", "utf-8"))).toEqual([0x41]);
    expect(Array.from(encodeText("A", "utf-8-bom"))).toEqual([0xef, 0xbb, 0xbf, 0x41]);
    expect(Array.from(encodeText(`A${E_ACUTE}`, "utf-16le"))).toEqual([0xff, 0xfe, 0x41, 0x00, 0xe9, 0x00]);
  });
});

describe("line endings", () => {
  it("counts and describes them", () => {
    expect(countLineEndings("a\r\nb\nc\rd")).toEqual({ crlf: 1, lf: 1, cr: 1 });
    expect(describeLineEndings({ crlf: 3, lf: 0, cr: 0 })).toBe("CRLF (Windows)");
    expect(describeLineEndings({ crlf: 0, lf: 3, cr: 0 })).toBe("LF (Unix, macOS and the web)");
    expect(describeLineEndings({ crlf: 2, lf: 1, cr: 0 })).toBe("mixed: 2 CRLF and 1 LF");
    expect(describeLineEndings({ crlf: 0, lf: 0, cr: 0 })).toBe("no line breaks");
  });

  it("rewrites, trims and finishes lines", () => {
    expect(normalizeNewlines("a\r\nb\rc\nd", "lf")).toBe("a\nb\nc\nd");
    expect(normalizeNewlines("a\r\nb\nc", "crlf")).toBe("a\r\nb\r\nc");
    expect(trimTrailingSpaces("a  \r\nb\t\nc ")).toBe("a\r\nb\nc");
    expect(ensureFinalNewline("a\nb", "\n")).toBe("a\nb\n");
    expect(ensureFinalNewline("a\nb\n", "\n")).toBe("a\nb\n");
    expect(ensureFinalNewline("", "\r\n")).toBe("");
  });
});

/*
 * Real words in each encoding, as bytes, and the same words as UTF-16 code
 * units, so this file stays ASCII: "name, age, city" and a row under it, the
 * subject of a note, a greeting, and accents, quotes and umlauts in Windows-1252.
 */
const OLD_TEXTS: readonly [encoding: string, bytes: string, text: string][] = [
    ["euc-kr", "c0ccb8a72cb3aac0cc2cb5b5bdc30ab1e8b9cebcf62c33342cbcadbfef", "c774b984002cb098c774002cb3c4c2dc000aae40bbfcc218002c00330034002cc11cc6b8"],
    ["euc-kr", "4120717569636b206e6f74653a20b1e2c8b920b9aebcad", "004100200071007500690063006b0020006e006f00740065003a0020ae30d68d0020bb38c11c"],
    ["shift_jis", "96bc914f2c944e97ee0d0a8e52936391be98592c33340d0a8366815b835e82c582b7", "540d524d002c5e749f62000d000a5c717530592a90ce002c00330034000d000a30c730fc30bf30673059"],
    ["euc-jp", "a4b3a4f3a4cba4c1a4cfa1a3b2f1b5c4a4cebbf1cec1a4f2c5bac9d5a4b7a4dea4b9a1a3", "30533093306b3061306f30024f1a8b70306e8cc7659930926dfb4ed83057307e30593002"],
    ["gb18030", "d0d5c3fb2cc4eac1e42cb3c7cad00d0acdf5ceb02c33342cb1b1bea90d0ac0eec4c82c32382cc9cfbaa3", "59d3540d002c5e749f84002c57ce5e02000d000a738b4f1f002c00330034002c53174eac000d000a674e5a1c002c00320038002c4e0a6d77"],
    ["big5", "a96da6572ca67ec4d62cabb0a5ab0d0aa4fdb0b62c33342cbb4fa55f0d0ab3afacfcacc22c32382cb0aab6af", "59d3540d002c5e749f61002c57ce5e02000d000a738b5049002c00330034002c81fa5317000d000a96737f8e73b2002c00320038002c9ad896c4"],
    ["windows-1251", "cde0e7e2e0ede8e53a20eef2f7b8f220e7e020ece0f0f2", "041d0430043704320430043d04380435003a0020043e04420447045104420020043704300020043c043004400442"],
    ["koi8-r", "f0d2c9d7c5d42c20dcd4cf20cdc1d4c5d2c9c1ccd920cb20d7d3d4d2c5dec52e", "041f04400438043204350442002c0020044d0442043e0020043c043004420435044004380430043b044b0020043a00200432044104420440043504470435002e"],
    ["windows-1252", "636166e92072e973756de9206e61ef7665", "00630061006600e90020007200e900730075006d00e90020006e006100ef00760065"],
    ["windows-1252", "4772f6df653a20313220b0432c2053747261df65", "0047007200f600df0065003a002000310032002000b00043002c0020005300740072006100df0065"],
    ["windows-1252", "93536d6172742071756f7465739420962069749273", "201c0053006d006100720074002000710075006f007400650073201d0020201300200069007420190073"],
    ["windows-1252", "c4d6dc20e4f6fc20df", "00c400d600dc002000e400f600fc002000df"],
];

const fromHex = (hex: string) => new Uint8Array(hex.match(/../g)!.map((byte) => Number.parseInt(byte, 16)));

describe("the encodings from before Unicode", () => {
  it.each(OLD_TEXTS)("knows %s by its letters", (encoding, bytes, text) => {
    const found = detectEncoding(fromHex(bytes));
    expect(found).toMatchObject({ encoding, sure: false });
    expect(new TextDecoder(found.encoding).decode(fromHex(bytes))).toBe(new TextDecoder("utf-16be").decode(fromHex(text)));
  });

  it("does not mind a letter cut in half by the end of the sample, or a long file", () => {
    const korean = fromHex(OLD_TEXTS[0][1]);
    expect(detectEncoding(korean.subarray(0, 3), true).encoding).toBe("windows-1252");
    const long = new Uint8Array(200_001);
    for (let at = 0; at < long.length; at += korean.length) long.set(korean.subarray(0, long.length - at), at);
    expect(detectEncoding(long).encoding).toBe("euc-kr");
  });

  it("says what it guessed and what to do if it guessed wrong", () => {
    const found = detectEncoding(fromHex(OLD_TEXTS[0][1]));
    expect(guessNote(found)).toMatch(/read as Korean \(CP949, EUC-KR\)\. .*Convert text encoding/);
    expect(guessNote(found, false)).toContain('under "Read as"');
  });
});
