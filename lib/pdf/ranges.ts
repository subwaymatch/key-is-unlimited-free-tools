/**
 * Page ranges the way a print dialog takes them: "1-3, 5, 8-".
 *
 * Pure, so the parsing is tested without a PDF in sight.
 */

export interface PageRange {
  /** 1-based, inclusive. */
  from: number;
  to: number;
}

export interface ParsedRanges {
  ranges: PageRange[];
  /** What could not be read, worded for the panel. */
  problems: string[];
}

/** A word processor turns the dash of "1-3" into a longer one, and a copied minus is a third. */
function plainDashes(text: string): string {
  return text.replace(/[\u2010-\u2015\u2212]/g, "-");
}

/**
 * Reads a range list against a page count. "8-" runs to the end, "-3" from
 * the start; a range past the end is clipped and said so; nonsense is
 * skipped and said so.
 */
export function parsePageRanges(text: string, pageCount: number): ParsedRanges {
  const ranges: PageRange[] = [];
  const problems: string[] = [];
  // "3 - 4" is one range; the spaces around a dash are not separators.
  for (const raw of plainDashes(text).replace(/\s*-\s*/g, "-").split(/[,;\s]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const match = part.match(/^(\d*)(?:\s*-\s*(\d*))?$/);
    if (!match || (match[1] === "" && (match[2] === undefined || match[2] === ""))) {
      problems.push(`"${part}" is not a page or a range.`);
      continue;
    }
    const from = match[1] === "" ? 1 : Number(match[1]);
    const to = match[2] === undefined ? from : match[2] === "" ? pageCount : Number(match[2]);
    if (from < 1 || to < 1) {
      problems.push(`"${part}" starts before page 1.`);
      continue;
    }
    if (from > pageCount) {
      problems.push(`"${part}" is past the last page, ${pageCount}.`);
      continue;
    }
    if (to < from) {
      problems.push(`"${part}" ends before it starts.`);
      continue;
    }
    if (to > pageCount) problems.push(`"${part}" was cut at the last page, ${pageCount}.`);
    ranges.push({ from, to: Math.min(to, pageCount) });
  }
  return { ranges, problems };
}

/**
 * What is wrong with a range list, read on its own, or null when it reads.
 *
 * The panel has no page count to check against until a file is dropped, but
 * "abc" is not a range whatever the document turns out to be. Catching that
 * in the panel is what stops a typo from being accepted into the box and
 * failing every file added after it.
 */
export function rangeSyntaxProblem(text: string): string | null {
  const parts = plainDashes(text).replace(/\s*-\s*/g, "-").split(/[,;\s]+/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  for (const part of parts) {
    const match = part.match(/^(\d*)(?:-(\d*))?$/);
    if (!match || (match[1] === "" && (match[2] === undefined || match[2] === ""))) return `"${part}" is not a page or a range.`;
    const from = match[1] === "" ? 1 : Number(match[1]);
    if (from < 1) return `"${part}" starts before page 1.`;
    if (match[2] !== undefined && match[2] !== "") {
      const to = Number(match[2]);
      if (to < 1) return `"${part}" ends before page 1.`;
      if (to < from) return `"${part}" ends before it starts.`;
    }
  }
  return null;
}

/** The 0-based page indices a range list names, in order, without repeats. */
export function pageIndices(ranges: readonly PageRange[]): number[] {
  const seen = new Set<number>();
  const indices: number[] = [];
  for (const range of ranges) {
    for (let page = range.from; page <= range.to; page += 1) {
      if (seen.has(page)) continue;
      seen.add(page);
      indices.push(page - 1);
    }
  }
  return indices;
}

/** Page indices as someone would type them, in the order given: 0, 1, 2, 4 is "1-3, 5". */
export function rangesText(indices: readonly number[]): string {
  const parts: string[] = [];
  for (let at = 0; at < indices.length; ) {
    let end = at;
    while (end + 1 < indices.length && indices[end + 1] === indices[end] + 1) end += 1;
    // Two in a row read better as two pages than as a range of them.
    if (end - at >= 2) parts.push(`${indices[at] + 1}-${indices[end] + 1}`);
    else for (let one = at; one <= end; one += 1) parts.push(String(indices[one] + 1));
    at = end + 1;
  }
  return parts.join(", ");
}

/** What every page a list names is marked with: the same word, or with none given its place in the list. */
export function rangeMarks(text: string, pageCount: number, word?: string): (index: number) => string | null {
  const places = new Map(pageIndices(parsePageRanges(text, pageCount).ranges).map((page, at) => [page, at + 1]));
  return (index) => (places.has(index) ? (word ?? String(places.get(index))) : null);
}

/** How many pages a list names, for a button: "3 pages", or the list itself where it runs to the end. */
export function describePicked(text: string): string {
  const parts = plainDashes(text).replace(/\s*-\s*/g, "-").split(/[,;\s]+/).filter(Boolean);
  if (parts.some((part) => part.endsWith("-"))) return `pages ${parts.join(", ")}`;
  const count = pageIndices(parsePageRanges(text, MOST_PAGES).ranges).length;
  return `${count} ${count === 1 ? "page" : "pages"}`;
}

/** No PDF anybody has has more pages, and a slip such as "1-99999999" is not worth counting out. */
const MOST_PAGES = 100_000;

/** The list with one page put in or taken out, in page order, or at the end where the order is the point. */
export function toggledRanges(text: string, index: number, pageCount: number, ordered = false): string {
  const chosen = pageIndices(parsePageRanges(text, pageCount).ranges);
  const next = chosen.includes(index) ? chosen.filter((page) => page !== index) : [...chosen, index];
  return rangesText(ordered ? next : next.sort((a, b) => a - b));
}

/** Which piece each page is in, for pieces that do not have to cover the document. */
export function pieceMarks(pieces: readonly PageRange[]): (index: number) => string | null {
  return (index) => {
    const at = pieces.findIndex((piece) => index + 1 >= piece.from && index + 1 <= piece.to);
    return at === -1 ? null : String(at + 1);
  };
}

/**
 * The pieces as a list, with a new one started at a page, or the one that
 * starts there joined to the one before it.
 */
export function toggledCut(pieces: readonly PageRange[], index: number, pageCount: number): string {
  const starts = new Set(pieces.map((piece) => piece.from));
  if (!starts.delete(index + 1)) starts.add(index + 1);
  starts.add(1);
  const sorted = [...starts].filter((page) => page <= pageCount).sort((a, b) => a - b);
  return sorted.map((from, at) => describeRange({ from, to: (sorted[at + 1] ?? pageCount + 1) - 1 })).join(", ");
}

/** "1-3", "5", "8-12": a range as the panel and the filename say it. */
export function describeRange(range: PageRange): string {
  return range.from === range.to ? String(range.from) : `${range.from}-${range.to}`;
}

/** Every N pages, as ranges. */
export function everyPages(pageCount: number, size: number): PageRange[] {
  const ranges: PageRange[] = [];
  for (let from = 1; from <= pageCount; from += size) ranges.push({ from, to: Math.min(pageCount, from + size - 1) });
  return ranges;
}
