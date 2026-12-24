"use client";

/**
 * HEIC photos, for every browser that does not open them itself.
 *
 * An iPhone has saved its photos as HEIC since 2017 and only Safari decodes
 * them, so a picture tool that leaves it to the browser refuses the most
 * common photo there is in Chrome, Edge and Firefox. libheif compiled to
 * WebAssembly does it here, on a worker, fetched the first time a HEIC file
 * turns up and never otherwise.
 */
import type { DecodedImage } from "./canvas";

/** Must match package.json; scripts/copy-libheif.mjs checks. */
export const LIBHEIF_VERSION = "1.23.7";

/** Brands of HEIF that hold HEVC, and the generic ones a phone's burst or live photo may lead with. */
const BRANDS = ["heic", "heix", "heim", "heis", "hevc", "hevx", "hevm", "hevs", "mif1", "msf1"];

/** Whether these first bytes are a HEIC file's, whatever its name says. */
export function isHeic(head: Uint8Array): boolean {
  const text = (at: number) => String.fromCharCode(...head.subarray(at, at + 4));
  if (head.length < 12 || text(4) !== "ftyp") return false;
  if (["avif", "avis"].includes(text(8))) return false;
  return BRANDS.includes(text(8));
}

export interface HeicRequest {
  id: number;
  bytes: ArrayBuffer;
  /** Where libheif.js and libheif.wasm are served from. */
  library: string;
}

export type HeicReply = { id: number; bitmap: ImageBitmap } | { id: number; error: string };

/** The worker is let go once it has had nothing to do for this long: it holds a decoded photo's worth of memory. */
const IDLE_MS = 15_000;

let worker: Worker | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const waiting = new Map<number, { resolve: (bitmap: ImageBitmap) => void; reject: (error: Error) => void }>();

function letGo(error?: Error): void {
  worker?.terminate();
  worker = null;
  for (const { reject } of waiting.values()) reject(error ?? new Error("The decoder stopped."));
  waiting.clear();
}

function decoder(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./heic.worker.ts", import.meta.url));
  worker.onmessage = (event: MessageEvent<HeicReply>) => {
    const reply = event.data;
    const entry = waiting.get(reply.id);
    waiting.delete(reply.id);
    if ("bitmap" in reply) entry?.resolve(reply.bitmap);
    else entry?.reject(new Error(reply.error));
    if (waiting.size === 0) idle = setTimeout(() => letGo(), IDLE_MS);
  };
  worker.onerror = (event) => letGo(new Error(event.message || "The HEIC decoder could not be loaded."));
  return worker;
}

/** The main picture of a HEIC file, turned the way the file says to show it. */
export async function decodeHeic(file: File): Promise<DecodedImage> {
  const bytes = await file.arrayBuffer();
  clearTimeout(idle);
  const bitmap = await new Promise<ImageBitmap>((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    const request: HeicRequest = { id, bytes, library: new URL(`/libheif/${LIBHEIF_VERSION}/`, location.href).href };
    decoder().postMessage(request, [bytes]);
  });
  return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
}
