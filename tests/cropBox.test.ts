import { describe, expect, it } from "vitest";

import { movedBox, resizedBox, startingBox, wholeBox } from "@/lib/images/cropBox";

const size = { width: 400, height: 200 };

describe("the crop box", () => {
  it("starts as the largest of a shape, or a little inside the edges for any shape", () => {
    expect(startingBox(size, 1)).toMatchObject({ x: 100, y: 0, width: 200, height: 200 });
    expect(startingBox(size, null)).toEqual({ x: 40, y: 20, width: 320, height: 160 });
  });

  it("stops at the picture's edges when it is moved", () => {
    const box = { x: 100, y: 50, width: 100, height: 100 };
    expect(movedBox(box, 30, -10, size)).toMatchObject({ x: 130, y: 40 });
    expect(movedBox(box, 5000, 5000, size)).toMatchObject({ x: 300, y: 100, width: 100, height: 100 });
    expect(movedBox(box, -5000, -5000, size)).toMatchObject({ x: 0, y: 0 });
  });

  it("keeps the far side still while a corner or an edge is dragged", () => {
    const box = { x: 100, y: 50, width: 100, height: 100 };
    expect(resizedBox(box, { x: -1, y: -1 }, { x: 60, y: 20 }, size, null)).toEqual({ x: 60, y: 20, width: 140, height: 130 });
    expect(resizedBox(box, { x: 1, y: 0 }, { x: 350, y: 0 }, size, null)).toEqual({ x: 100, y: 50, width: 250, height: 100 });
  });

  it("never turns inside out or leaves the picture", () => {
    const box = { x: 100, y: 50, width: 100, height: 100 };
    for (const point of [{ x: -900, y: -900 }, { x: 900, y: 900 }, { x: 150, y: 100 }]) {
      for (const x of [-1, 1] as const) {
        for (const y of [-1, 1] as const) {
          for (const ratio of [null, 1, 16 / 9, 9 / 16]) {
            const next = resizedBox(box, { x, y }, point, size, ratio);
            expect(next.width).toBeGreaterThan(0);
            expect(next.height).toBeGreaterThan(0);
            expect(next.x).toBeGreaterThanOrEqual(-1e-9);
            expect(next.y).toBeGreaterThanOrEqual(-1e-9);
            expect(next.x + next.width).toBeLessThanOrEqual(400 + 1e-9);
            expect(next.y + next.height).toBeLessThanOrEqual(200 + 1e-9);
            if (ratio !== null) expect(next.width / next.height).toBeCloseTo(ratio, 6);
          }
        }
      }
    }
  });

  it("comes out in whole pixels, all of them on the picture", () => {
    expect(wholeBox({ x: 10.4, y: 0.6, width: 389.9, height: 199.7 }, size)).toEqual({ x: 10, y: 1, width: 390, height: 199 });
    expect(wholeBox({ x: 399.9, y: 0, width: 0.2, height: 0.2 }, size)).toEqual({ x: 399, y: 0, width: 1, height: 1 });
  });
});
