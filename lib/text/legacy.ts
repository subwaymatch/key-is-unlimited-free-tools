/**
 * Which of the encodings from before Unicode a text is in, by the letters it
 * gives when read as each.
 *
 * None of them says what it is, and a wrong one rarely fails: the bytes of a
 * Korean page are also a page of Chinese characters nobody would write in a
 * row, and read as Windows-1252 they are a page of accents. What tells them
 * apart is that people write with a language's common letters. Korean is
 * Hangul almost throughout, Japanese has kana between its characters, and
 * the everyday characters of either Chinese encoding sit in one part of its
 * table. Western text is known by its accents standing alone among plain
 * letters, where every other script comes in runs.
 */

export type LegacyEncoding =
  | "windows-1252"
  | "euc-kr"
  | "shift_jis"
  | "euc-jp"
  | "gb18030"
  | "big5"
  | "windows-1251"
  | "koi8-r"
  | "windows-1250"
  | "windows-1253"
  | "windows-1254"
  | "windows-1255"
  | "windows-1256"
  | "windows-874";

/** Fewer letters than this say nothing: two accents side by side are also a Korean syllable. */
const MIN_LETTERS = 2;

interface Letters {
  /** Every character that is not ASCII. */
  total: number;
  hangul: number;
  kana: number;
  han: number;
  /** Bytes that were no letter in this encoding. */
  broken: number;
}

function lettersIn(bytes: Uint8Array, encoding: LegacyEncoding): Letters {
  // Streaming, so that a letter cut in half by the end of the sample is not counted against it.
  const text = new TextDecoder(encoding).decode(bytes, { stream: true });
  const letters: Letters = { total: 0, hangul: 0, kana: 0, han: 0, broken: 0 };
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x80) continue;
    letters.total += 1;
    if (code === 0xfffd) letters.broken += 1;
    else if (code >= 0xac00 && code <= 0xd7a3) letters.hangul += 1;
    else if (code >= 0x3041 && code <= 0x30fe) letters.kana += 1;
    else if (code >= 0x4e00 && code <= 0x9fff) letters.han += 1;
  }
  return letters;
}

/** Of the pairs a two-byte encoding would read, how many start in a range, and how many end in a plain letter. */
function pairs(bytes: Uint8Array, from: number, to: number): { common: number; low: number } {
  let count = 0;
  let common = 0;
  let low = 0;
  for (let at = 0; at + 1 < bytes.length; at += 1) {
    if (bytes[at] < 0x80) continue;
    count += 1;
    if (bytes[at] >= from && bytes[at] <= to) common += 1;
    if (bytes[at + 1] < 0x80) low += 1;
    at += 1;
  }
  return count === 0 ? { common: 0, low: 0 } : { common: common / count, low: low / count };
}

/** The share of high bytes with another beside them, and the share that are a Russian text's commonest letters. */
function highBytes(bytes: Uint8Array, frequent: ReadonlySet<number>): { count: number; together: number; frequent: number } {
  let count = 0;
  let together = 0;
  let found = 0;
  for (let at = 0; at < bytes.length; at += 1) {
    if (bytes[at] < 0x80) continue;
    count += 1;
    if ((at > 0 && bytes[at - 1] >= 0x80) || (at + 1 < bytes.length && bytes[at + 1] >= 0x80)) together += 1;
    if (frequent.has(bytes[at])) found += 1;
  }
  return count === 0 ? { count, together: 0, frequent: 0 } : { count, together: together / count, frequent: found / count };
}

/** The letters o, e, a, i, n and t of Russian: some four in ten of all it is written with. */
const FREQUENT_1251: ReadonlySet<number> = new Set([0xee, 0xe5, 0xe0, 0xe8, 0xed, 0xf2]);
const FREQUENT_KOI8: ReadonlySet<number> = new Set([0xcf, 0xc5, 0xc1, 0xc9, 0xce, 0xd4]);

/** The likeliest encoding of text that is not UTF-8. `bytes` start at its first letter that is not ASCII. */
export function guessLegacy(bytes: Uint8Array): LegacyEncoding {
  const readable = (letters: Letters) => letters.total >= MIN_LETTERS && letters.broken <= letters.total * 0.01;

  // Its kana start with the bytes 0x82 and 0x83, which no other encoding here uses for its common letters.
  const shiftJis = lettersIn(bytes, "shift_jis");
  if (readable(shiftJis) && shiftJis.kana >= shiftJis.total * 0.2 && shiftJis.kana + shiftJis.han >= shiftJis.total * 0.6) return "shift_jis";

  const { count, together, frequent } = highBytes(bytes, FREQUENT_1251);
  // A run of high bytes with an accent alone here and there: no Western language writes that way.
  if (together >= 0.6) {
    const japanese = lettersIn(bytes, "euc-jp");
    if (readable(japanese) && japanese.kana >= japanese.total * 0.25) return "euc-jp";

    const korean = lettersIn(bytes, "euc-kr");
    if (readable(korean) && korean.hangul >= (korean.hangul + korean.han) * 0.9 && korean.hangul >= korean.total * 0.5) return "euc-kr";

    if (count >= 6 && frequent >= 0.33) return "windows-1251";
    if (count >= 6 && highBytes(bytes, FREQUENT_KOI8).frequent >= 0.33) return "koi8-r";

    const traditional = lettersIn(bytes, "big5");
    const shape = pairs(bytes, 0xa4, 0xc6);
    if (readable(traditional) && shape.low >= 0.15 && shape.common >= 0.7 && traditional.han >= traditional.total * 0.6) return "big5";

    const simplified = lettersIn(bytes, "gb18030");
    if (readable(simplified) && simplified.han >= simplified.total * 0.6 && pairs(bytes, 0xb0, 0xd7).common >= 0.6) return "gb18030";
  }
  return "windows-1252";
}
