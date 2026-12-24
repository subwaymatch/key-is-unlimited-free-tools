import { describe, expect, it } from "vitest";

import { describePicked, describeRange, everyPages, pageIndices, parsePageRanges, pieceMarks, rangeMarks, rangesText, rangeSyntaxProblem, toggledCut, toggledRanges } from "@/lib/pdf/ranges";

describe("page ranges", () => {
  it("reads what a print dialog takes", () => {
    const { ranges, problems } = parsePageRanges("1-3, 5; 8-", 10);
    expect(ranges).toEqual([
      { from: 1, to: 3 },
      { from: 5, to: 5 },
      { from: 8, to: 10 },
    ]);
    expect(problems).toEqual([]);
    expect(parsePageRanges("-2", 10).ranges).toEqual([{ from: 1, to: 2 }]);
    expect(parsePageRanges("3 - 4", 10).ranges).toEqual([{ from: 3, to: 4 }]);
  });

  it("clips, skips and explains", () => {
    const { ranges, problems } = parsePageRanges("2-40, 50, x, 0, 6-4, -", 10);
    expect(ranges).toEqual([{ from: 2, to: 10 }]);
    expect(problems).toEqual([
      '"2-40" was cut at the last page, 10.',
      '"50" is past the last page, 10.',
      '"x" is not a page or a range.',
      '"0" starts before page 1.',
      '"6-4" ends before it starts.',
      '"-" is not a page or a range.',
    ]);
  });

  it("turns ranges into indices without repeats, and describes them", () => {
    expect(pageIndices([{ from: 1, to: 3 }, { from: 3, to: 4 }, { from: 2, to: 2 }])).toEqual([0, 1, 2, 3]);
    expect(describeRange({ from: 5, to: 5 })).toBe("5");
    expect(describeRange({ from: 1, to: 3 })).toBe("1-3");
    expect(everyPages(7, 3)).toEqual([
      { from: 1, to: 3 },
      { from: 4, to: 6 },
      { from: 7, to: 7 },
    ]);
  });
});

describe("range syntax, before a file is there", () => {
  it("accepts every form the parser takes", () => {
    for (const text of ["", "  ", "1-3, 5; 8-", "-3", "2", "3 - 4", "1,2,3"]) {
      expect(rangeSyntaxProblem(text), text).toBeNull();
    }
  });

  it("names what cannot be a range, so a typo never reaches a file", () => {
    expect(rangeSyntaxProblem("abc")).toBe('"abc" is not a page or a range.');
    expect(rangeSyntaxProblem("1-3, abc")).toBe('"abc" is not a page or a range.');
    expect(rangeSyntaxProblem("5-2")).toBe('"5-2" ends before it starts.');
    expect(rangeSyntaxProblem("0")).toBe('"0" starts before page 1.');
  });
});

describe("a range pasted from a document", () => {
  it("reads the longer dashes a word processor makes", () => {
    expect(parsePageRanges("1\u20133, 5 \u2014 6", 10).ranges).toEqual([{ from: 1, to: 3 }, { from: 5, to: 6 }]);
    expect(rangeSyntaxProblem("2\u20134")).toBeNull();
  });
});

describe("pages picked by eye", () => {
  it("writes the pages as somebody would type them, and reads them back", () => {
    expect(rangesText([0, 1, 2, 4, 7, 8])).toBe("1-3, 5, 8, 9");
    expect(rangesText([4, 0])).toBe("5, 1");
    expect(pageIndices(parsePageRanges(rangesText([0, 1, 2, 4, 7, 8]), 10).ranges)).toEqual([0, 1, 2, 4, 7, 8]);
  });

  it("puts a page in and takes it out again, in page order or in the order clicked", () => {
    expect(toggledRanges("2", 3, 5)).toBe("2, 4");
    expect(toggledRanges("4", 1, 5)).toBe("2, 4");
    expect(toggledRanges("4", 1, 5, true)).toBe("4, 2");
    expect(toggledRanges("2-4", 2, 5)).toBe("2, 4");
    expect(toggledRanges("2", 1, 5)).toBe("");
  });

  it("marks the pages a typed list names", () => {
    const removed = rangeMarks("2, 4-", 5, "Remove");
    expect([0, 1, 2, 3, 4].map(removed)).toEqual([null, "Remove", null, "Remove", "Remove"]);
    const ordered = rangeMarks("5, 1", 5);
    expect([0, 1, 4].map(ordered)).toEqual(["2", null, "1"]);
  });

  it("says how many pages a button is about", () => {
    expect(describePicked("2")).toBe("1 page");
    expect(describePicked("1-3, 5")).toBe("4 pages");
    expect(describePicked("3, 7-")).toBe("pages 3, 7-");
    // A slip of the finger is not counted out page by page.
    expect(describePicked("1-99999999")).toMatch(/pages$/);
  });

  it("cuts a document at a page, and joins the pieces again", () => {
    const whole = parsePageRanges("1-6", 6).ranges;
    expect(toggledCut(whole, 3, 6)).toBe("1-3, 4-6");
    expect(toggledCut(parsePageRanges("1-3, 4-6", 6).ranges, 3, 6)).toBe("1-6");
    expect(toggledCut(parsePageRanges("1-3, 4-6", 6).ranges, 0, 6)).toBe("1-3, 4-6");
    expect([0, 2, 3, 5].map(pieceMarks(parsePageRanges("1-3, 4-6", 6).ranges))).toEqual(["1", "1", "2", "2"]);
  });
});
