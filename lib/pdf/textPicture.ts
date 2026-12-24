/**
 * A line of text as a picture, for scripts a PDF's built-in fonts do not have.
 *
 * Embedding a font that covers Korean or Chinese would mean shipping one, at
 * several megabytes each. The browser already has one for whatever the
 * visitor can type, so it draws the line and the page carries the drawing.
 */
import { context2d, makeCanvas } from "../images/surface";

/** A picture of text around the text itself, in points or in ems. */
export interface TextBox {
  width: number;
  height: number;
  /** From the picture's left edge to where the text starts. */
  left: number;
  /** From the baseline down to the picture's bottom edge. */
  below: number;
}

export interface TextPicture extends TextBox {
  png: Uint8Array;
  /** How far the text runs, in ems like the rest: multiply by a font size. */
  textWidth: number;
}

/** Drawn this large, a 120-point stamp still prints at about 150 dots an inch. */
const FONT_PIXELS = 256;
/** Wide enough for a long line, and narrow enough for a phone to make a canvas of. */
const MAX_WIDTH = 4096;

const font = (pixels: number) => `700 ${pixels}px "Helvetica Neue", Helvetica, Arial, sans-serif`;

export interface TextStyle {
  fill: string;
  /** An outline round the letters, for text over a moving picture. */
  edge?: { colour: string; ems: number };
}

/** The text drawn on a transparent background, with its measurements in ems. */
export async function drawnText(text: string, style: TextStyle): Promise<TextPicture> {
  const measure = context2d(makeCanvas(1, 1));
  measure.font = font(FONT_PIXELS);
  const pixels = Math.max(16, Math.floor(FONT_PIXELS * Math.min(1, MAX_WIDTH / Math.max(1, measure.measureText(text).width))));
  measure.font = font(pixels);
  const size = measure.measureText(text);
  const pad = Math.ceil(pixels * 0.1 + (style.edge?.ems ?? 0) * pixels);
  const left = Math.ceil(Math.max(0, size.actualBoundingBoxLeft)) + pad;
  const right = Math.ceil(Math.max(size.width, size.actualBoundingBoxRight)) + pad;
  const above = Math.ceil(Math.max(size.actualBoundingBoxAscent, pixels * 0.72)) + pad;
  const below = Math.ceil(Math.max(size.actualBoundingBoxDescent, 0)) + pad;
  const canvas = makeCanvas(left + right, above + below);
  const context = context2d(canvas);
  context.font = font(pixels);
  if (style.edge) {
    context.lineJoin = "round";
    context.lineWidth = style.edge.ems * pixels * 2;
    context.strokeStyle = style.edge.colour;
    context.strokeText(text, left, above);
  }
  context.fillStyle = style.fill;
  context.fillText(text, left, above);
  const { encodeCanvas } = await import("../images/canvas");
  const blob = await encodeCanvas(canvas, "image/png");
  return {
    png: new Uint8Array(await blob.arrayBuffer()),
    textWidth: size.width / pixels,
    width: canvas.width / pixels,
    height: canvas.height / pixels,
    left: left / pixels,
    below: below / pixels,
  };
}

/** The text in one grey, 0 for black to 1 for white. */
export function textPicture(text: string, grey: number): Promise<TextPicture> {
  const level = Math.round(grey * 255);
  return drawnText(text, { fill: `rgb(${level}, ${level}, ${level})` });
}
