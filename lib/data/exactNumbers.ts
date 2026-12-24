/**
 * JSON numbers kept as they were written.
 *
 * `JSON.parse` reads every number as a double, so 1234567890123456789, which
 * is somebody's order ID, is written back as 1234567890123456800, 1e400 as
 * null and 1.50 as 1.5. A number that would not come back as it was is
 * therefore carried through as a string with a mark in front, and the mark is
 * taken off again wherever the value is written down. Everything else is left
 * to the browser's own parser, which is a great deal faster than one of ours.
 */

/** A private-use character and a word, so no text anyone has written starts with it. */
const MARK = `${String.fromCharCode(0xe000)}number:`;
const QUOTED_MARK = new RegExp(`"${MARK}([^"]*)"`, "g");

const QUOTE = 34;
const BACKSLASH = 92;
const MINUS = 45;
const ZERO = 48;
const NINE = 57;

/** The offset just past the string whose opening quote is at `start`. */
export function endOfString(text: string, start: number): number {
  let from = start + 1;
  for (;;) {
    const quote = text.indexOf('"', from);
    if (quote === -1) return text.length;
    let slashes = 0;
    while (text.charCodeAt(quote - 1 - slashes) === BACKSLASH) slashes += 1;
    if (slashes % 2 === 0) return quote + 1;
    from = quote + 1;
  }
}

/** The offset just past the number, or the word, that starts at `start`. */
export function endOfScalar(text: string, start: number): number {
  let at = start;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    // The letters, digits, dots and signs of a number, true, false and null.
    if (!((code >= ZERO && code <= NINE) || (code >= 97 && code <= 122) || code === 69 || code === 43 || code === MINUS || code === 46)) break;
    at += 1;
  }
  return at;
}

/** Valid JSON with each number a double cannot hold as written put in as a marked string. */
export function markNumbers(text: string): string {
  const out: string[] = [];
  let kept = 0;
  let at = 0;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (code === QUOTE) {
      at = endOfString(text, at);
    } else if (code === MINUS || (code >= ZERO && code <= NINE)) {
      const end = endOfScalar(text, at);
      const raw = text.slice(at, end);
      if (String(Number(raw)) !== raw) {
        out.push(text.slice(kept, at), `"${MARK}${raw}"`);
        kept = end;
      }
      at = end;
    } else {
      at += 1;
    }
  }
  if (out.length === 0) return text;
  out.push(text.slice(kept));
  return out.join("");
}

/** The number as it was written, when the value is one that was marked. */
export function markedNumber(value: unknown): string | null {
  return typeof value === "string" && value.startsWith(MARK) ? value.slice(MARK.length) : null;
}

/** JSON written from a value with marked numbers in it, the numbers put back as they were. */
export function unmarkNumbers(json: string): string {
  return json.includes(MARK) ? json.replace(QUOTED_MARK, "$1") : json;
}
