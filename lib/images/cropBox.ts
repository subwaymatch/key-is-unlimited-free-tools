/**
 * The arithmetic of a crop box dragged over a picture.
 *
 * Everything is in the picture's own pixels, as fractions of one until the
 * crop is made, so that a small drag on a large photo is not lost to
 * rounding. The page scales pointer positions before they get here.
 */
import { centredCrop, type CropRect } from "./edit";
import type { Size } from "./canvas";

/** Which edges a handle moves: -1 the left or top one, 1 the right or bottom one, 0 neither. */
export interface Handle {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}

export const CORNERS: readonly Handle[] = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: 1, y: 1 },
];

/** Corners, and the middle of each side for a box that need not keep a shape. */
export const ALL_HANDLES: readonly Handle[] = [...CORNERS, { x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));

/** The box to start from: the largest of a shape, centred, or a little inside the edges where any shape goes. */
export function startingBox(size: Size, ratio: number | null): CropRect {
  if (ratio !== null) return centredCrop(size, { width: ratio, height: 1 });
  const x = size.width * 0.1;
  const y = size.height * 0.1;
  return { x, y, width: size.width - 2 * x, height: size.height - 2 * y };
}

/** The box moved, kept on the picture. */
export function movedBox(box: CropRect, dx: number, dy: number, size: Size): CropRect {
  return { ...box, x: clamp(box.x + dx, 0, size.width - box.width), y: clamp(box.y + dy, 0, size.height - box.height) };
}

/**
 * The box with one of its handles taken to a point, kept on the picture and,
 * given a ratio of width to height, in that shape. The opposite side stays
 * where it is, which is what a hand on a corner expects.
 */
export function resizedBox(box: CropRect, handle: Handle, point: { x: number; y: number }, size: Size, ratio: number | null): CropRect {
  const least = Math.max(1, Math.min(size.width, size.height) * 0.02);
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  // The room between the side that stays and the picture's edge.
  const roomX = handle.x < 0 ? right : size.width - box.x;
  const roomY = handle.y < 0 ? bottom : size.height - box.y;
  let width = handle.x === 0 ? box.width : clamp(handle.x < 0 ? right - point.x : point.x - box.x, least, roomX);
  let height = handle.y === 0 ? box.height : clamp(handle.y < 0 ? bottom - point.y : point.y - box.y, least, roomY);
  if (ratio !== null) {
    // The larger of what the two directions ask for, as far as there is room for it.
    width = Math.min(Math.max(width, height * ratio), roomX, roomY * ratio);
    height = width / ratio;
  }
  return { x: handle.x < 0 ? right - width : box.x, y: handle.y < 0 ? bottom - height : box.y, width, height };
}

/** The box in whole pixels, on the picture. */
export function wholeBox(box: CropRect, size: Size): CropRect {
  const x = clamp(Math.round(box.x), 0, size.width - 1);
  const y = clamp(Math.round(box.y), 0, size.height - 1);
  return { x, y, width: clamp(Math.round(box.width), 1, size.width - x), height: clamp(Math.round(box.height), 1, size.height - y) };
}
