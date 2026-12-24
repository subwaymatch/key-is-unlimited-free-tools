/**
 * A canvas and its context, from one place.
 *
 * A browser can refuse a canvas for being too large. On an iPhone the limit
 * has long been about sixteen million pixels, which its own camera goes
 * past, and what comes back is no context at all, so the next line fails
 * with an error about null. Every canvas is made here so that each tool says
 * what happened instead.
 */
import { PlainError } from "../plainQueue";

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type AnyContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function tooLarge(width: number, height: number, cause?: unknown): PlainError {
  const megapixels = (width * height) / 1_000_000;
  return new PlainError(
    "This picture is too large for this browser to draw.",
    `It would be ${width.toLocaleString("en")} x ${height.toLocaleString("en")}, ${megapixels.toFixed(megapixels < 10 ? 1 : 0)} megapixels, and phones often stop at about 16. Make it smaller with Resize image first, or use a computer.`,
    { cause },
  );
}

/** A canvas of this size, in memory where the browser has that kind. */
export function makeCanvas(width: number, height: number): AnyCanvas {
  try {
    if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  } catch (error) {
    throw tooLarge(width, height, error);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** What draws on it, or the reason nothing can. */
export function context2d(canvas: AnyCanvas, options?: CanvasRenderingContext2DSettings): AnyContext {
  const context = canvas.getContext("2d", options) as AnyContext | null;
  if (!context) throw tooLarge(canvas.width, canvas.height);
  return context;
}
