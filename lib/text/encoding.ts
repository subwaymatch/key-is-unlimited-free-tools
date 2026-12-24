/**
 * What encoding a text file is in, what line endings it uses, and the same
 * text written another way.
 *
 * The browser decodes anything with a name, but it has to be told the name,
 * and a file does not carry one: a byte-order mark says UTF-8 or UTF-16
 * outright, a file that decodes as UTF-8 without a fault almost certainly
 * is, a run of zero bytes in every other position is UTF-16 without a mark,
 * and what is left is read as Windows-1252, which is what most old text
 * files from Windows are. Line endings are counted rather than guessed.
 *
 * Before Windows-1252 come the encodings of old Korean, Japanese, Chinese and
 * Russian files, which lib/text/legacy.ts tells apart by the letters they give.
 *
 * What tells UTF-8 from Windows-1252 is the first accented letter, wherever
 * in the file it is. The start of a long English export is plain ASCII and
 * says nothing about the name ten thousand rows down, so the search goes on
 * until it finds one.
 *
 * Pure, and tested on byte arrays.
 */
import { guessLegacy, type LegacyEncoding } from "./legacy";

export type TextEncoding = "utf-8" | "utf-16le" | "utf-16be" | LegacyEncoding;

/** What a file can be read as when the guess was wrong, named as people know them. */
export const INPUT_ENCODINGS: readonly { id: TextEncoding; label: string }[] = [
  { id: "utf-8", label: "UTF-8" },
  { id: "utf-16le", label: "UTF-16, little-endian" },
  { id: "utf-16be", label: "UTF-16, big-endian" },
  { id: "windows-1252", label: "Western European (Windows-1252)" },
  { id: "euc-kr", label: "Korean (CP949, EUC-KR)" },
  { id: "shift_jis", label: "Japanese (Shift-JIS)" },
  { id: "euc-jp", label: "Japanese (EUC-JP)" },
  { id: "gb18030", label: "Chinese, simplified (GBK, GB18030)" },
  { id: "big5", label: "Chinese, traditional (Big5)" },
  { id: "windows-1251", label: "Cyrillic (Windows-1251)" },
  { id: "koi8-r", label: "Cyrillic (KOI8-R)" },
  { id: "windows-1250", label: "Central European (Windows-1250)" },
  { id: "windows-1253", label: "Greek (Windows-1253)" },
  { id: "windows-1254", label: "Turkish (Windows-1254)" },
  { id: "windows-1255", label: "Hebrew (Windows-1255)" },
  { id: "windows-1256", label: "Arabic (Windows-1256)" },
  { id: "windows-874", label: "Thai (Windows-874)" },
];

/** "Korean (CP949, EUC-KR)". */
export function encodingName(encoding: TextEncoding): string {
  return INPUT_ENCODINGS.find((entry) => entry.id === encoding)?.label ?? encoding;
}

/** The line a card adds when the encoding was a guess, and what to do about a wrong one. */
export function guessNote(detected: DetectedEncoding, elsewhere = true): string {
  return `The file is not UTF-8 and does not say what it is, so it was read as ${encodingName(detected.encoding)}. If its letters look wrong, ${elsewhere ? "run it through Convert text encoding first, where you can say what it is" : 'choose what it is under "Read as" and run it again'}.`;
}

export interface DetectedEncoding {
  encoding: TextEncoding;
  /** The file starts with a byte-order mark. */
  bom: boolean;
  /** Worded for a card: "UTF-8 with a byte-order mark". */
  label: string;
  /** False when the encoding was assumed rather than shown by the bytes. */
  sure: boolean;
}

const UTF8_LABEL = "UTF-8";

/** Whether the bytes are valid UTF-8, allowing for a sequence cut short at the end of a sample unless told they are whole. */
export function isValidUtf8(bytes: Uint8Array, cut = true): boolean {
  let end = bytes.length;
  // Walk back over a multi-byte sequence the sample may have cut in half.
  for (let back = 1; cut && back <= 3 && end - back >= 0; back += 1) {
    const byte = bytes[end - back];
    if ((byte & 0xc0) === 0x80) continue;
    if (byte >= 0xc0) end -= back;
    break;
  }
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, end));
    return true;
  } catch {
    return false;
  }
}

/** Whether a sample has the zero bytes of a text file that is not text at all. */
export function looksBinary(sample: Uint8Array): boolean {
  let zeros = 0;
  for (const byte of sample) if (byte === 0) zeros += 1;
  return zeros > 0 && !looksUtf16(sample);
}

/** UTF-16 without a mark: zero bytes in most of the odd positions (little-endian) or the even ones (big-endian). */
function looksUtf16(sample: Uint8Array): "utf-16le" | "utf-16be" | null {
  if (sample.length < 4) return null;
  let even = 0;
  let odd = 0;
  const pairs = Math.floor(sample.length / 2);
  for (let index = 0; index < pairs * 2; index += 2) {
    if (sample[index] === 0) even += 1;
    if (sample[index + 1] === 0) odd += 1;
  }
  if (odd > pairs * 0.3 && even < pairs * 0.05) return "utf-16le";
  if (even > pairs * 0.3 && odd < pairs * 0.05) return "utf-16be";
  return null;
}

/** As much as is read to tell one encoding from another. */
const SAMPLE_BYTES = 64 * 1024;

/** Where the first byte that is not ASCII is, or -1. */
function firstNonAscii(bytes: Uint8Array): number {
  for (let index = 0; index < bytes.length; index += 1) if (bytes[index] >= 0x80) return index;
  return -1;
}

/** UTF-8 or Windows-1252, from bytes that start with the file's first accented letter. */
function encodingOfAccents(bytes: Uint8Array, cut: boolean): DetectedEncoding {
  if (isValidUtf8(bytes, cut)) return { encoding: "utf-8", bom: false, label: UTF8_LABEL, sure: true };
  const encoding = guessLegacy(bytes);
  if (encoding !== "windows-1252") return { encoding, bom: false, label: `${encodingName(encoding)}, probably: judged by its letters`, sure: false };
  return { encoding, bom: false, label: "Windows-1252, probably: not UTF-8, so read as the Windows default", sure: false };
}

/** What a byte-order mark or the zero bytes of UTF-16 say outright, or null. */
function encodingOfStart(sample: Uint8Array): DetectedEncoding | null {
  if (sample.length >= 3 && sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf) {
    return { encoding: "utf-8", bom: true, label: `${UTF8_LABEL} with a byte-order mark`, sure: true };
  }
  if (sample.length >= 2 && sample[0] === 0xff && sample[1] === 0xfe) {
    return { encoding: "utf-16le", bom: true, label: "UTF-16 little-endian with a byte-order mark", sure: true };
  }
  if (sample.length >= 2 && sample[0] === 0xfe && sample[1] === 0xff) {
    return { encoding: "utf-16be", bom: true, label: "UTF-16 big-endian with a byte-order mark", sure: true };
  }
  const utf16 = looksUtf16(sample);
  if (utf16) {
    return { encoding: utf16, bom: false, label: `UTF-16 ${utf16 === "utf-16le" ? "little" : "big"}-endian without a byte-order mark`, sure: false };
  }
  return null;
}

const ASCII: DetectedEncoding = { encoding: "utf-8", bom: false, label: "ASCII, which is also UTF-8", sure: true };

/**
 * The encoding of a file whose bytes are in hand, all of them. `cut` says
 * they are only its start, so a letter split by the end is not held
 * against it.
 */
export function detectEncoding(bytes: Uint8Array, cut = false): DetectedEncoding {
  const start = encodingOfStart(bytes.subarray(0, SAMPLE_BYTES));
  if (start) return start;
  const at = firstNonAscii(bytes);
  if (at === -1) return ASCII;
  return encodingOfAccents(bytes.subarray(at, at + SAMPLE_BYTES), cut || at + SAMPLE_BYTES < bytes.length);
}

/** The encoding of a file too large to hold, read only as far as its first accented letter. */
export async function detectFileEncoding(file: Blob): Promise<DetectedEncoding> {
  const read = async (from: number, to: number) => new Uint8Array(await file.slice(from, to).arrayBuffer());
  const start = encodingOfStart(await read(0, SAMPLE_BYTES));
  if (start) return start;
  const step = 4 * 1024 * 1024;
  for (let from = 0; from < file.size; from += step) {
    const found = firstNonAscii(await read(from, from + step));
    if (found === -1) continue;
    const at = from + found;
    return encodingOfAccents(await read(at, at + SAMPLE_BYTES), at + SAMPLE_BYTES < file.size);
  }
  return ASCII;
}

/** Text out of bytes in pieces, in the encoding named, with a byte-order mark dropped. */
export async function* decodeChunks(chunks: AsyncIterable<Uint8Array>, encoding: TextEncoding): AsyncGenerator<string> {
  const decoder = new TextDecoder(encoding);
  for await (const chunk of chunks) {
    const text = decoder.decode(chunk, { stream: true });
    if (text) yield text;
  }
  const tail = decoder.decode();
  if (tail) yield tail;
}

export type OutputEncoding = "utf-8" | "utf-8-bom" | "utf-16le";

export const OUTPUT_ENCODINGS: readonly { id: OutputEncoding; label: string; blurb: string }[] = [
  { id: "utf-8", label: "UTF-8", blurb: "What everything reads and writes today; no byte-order mark" },
  { id: "utf-8-bom", label: "UTF-8 with a byte-order mark", blurb: "What Excel needs to read accents in a CSV" },
  { id: "utf-16le", label: "UTF-16 (Windows)", blurb: "Little-endian with a byte-order mark, as Notepad's Unicode" },
];

/** The text as bytes in an output encoding. */
export function encodeText(text: string, encoding: OutputEncoding): Uint8Array {
  if (encoding === "utf-16le") {
    const out = new Uint8Array(2 + text.length * 2);
    out[0] = 0xff;
    out[1] = 0xfe;
    for (let index = 0; index < text.length; index += 1) {
      const unit = text.charCodeAt(index);
      out[2 + index * 2] = unit & 0xff;
      out[3 + index * 2] = unit >> 8;
    }
    return out;
  }
  const body = new TextEncoder().encode(text);
  if (encoding === "utf-8") return body;
  const out = new Uint8Array(3 + body.length);
  out.set([0xef, 0xbb, 0xbf]);
  out.set(body, 3);
  return out;
}

export interface LineEndingCounts {
  crlf: number;
  lf: number;
  cr: number;
}

export function countLineEndings(text: string): LineEndingCounts {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text.charCodeAt(index);
    if (ch === 13) {
      if (text.charCodeAt(index + 1) === 10) {
        crlf += 1;
        index += 1;
      } else {
        cr += 1;
      }
    } else if (ch === 10) {
      lf += 1;
    }
  }
  return { crlf, lf, cr };
}

/** "CRLF (Windows)", "LF (Unix)", "mixed: 12 CRLF and 3 LF", or "one line". */
export function describeLineEndings(counts: LineEndingCounts): string {
  const kinds = [
    { name: "CRLF", count: counts.crlf, note: "Windows" },
    { name: "LF", count: counts.lf, note: "Unix, macOS and the web" },
    { name: "CR", count: counts.cr, note: "classic Mac OS" },
  ].filter((kind) => kind.count > 0);
  if (kinds.length === 0) return "no line breaks";
  if (kinds.length === 1) return `${kinds[0].name} (${kinds[0].note})`;
  return `mixed: ${kinds.map((kind) => `${kind.count} ${kind.name}`).join(" and ")}`;
}

export type NewlineChoice = "keep" | "lf" | "crlf";

export const NEWLINE_OPTIONS: readonly { id: NewlineChoice; label: string; blurb: string }[] = [
  { id: "keep", label: "Keep them", blurb: "Only the encoding changes" },
  { id: "lf", label: "LF", blurb: "Unix, macOS, Git and the web" },
  { id: "crlf", label: "CRLF", blurb: "Windows, and what Notepad expects" },
];

/** Every line break made the same. */
export function normalizeNewlines(text: string, newline: Exclude<NewlineChoice, "keep">): string {
  return text.replace(/\r\n|\r|\n/g, newline === "lf" ? "\n" : "\r\n");
}

/** Spaces and tabs at the end of every line gone. */
export function trimTrailingSpaces(text: string): string {
  return text.replace(/[ \t]+(?=\r\n|\r|\n|$)/g, "");
}

/** A line break at the end of the file, if it lacked one. */
export function ensureFinalNewline(text: string, newline: "\n" | "\r\n"): string {
  if (text === "" || /[\r\n]$/.test(text)) return text;
  return `${text}${newline}`;
}
