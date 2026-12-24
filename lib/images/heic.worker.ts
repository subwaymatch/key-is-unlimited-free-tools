/**
 * Decodes HEIC with libheif, off the page's own thread: a 12-megapixel photo
 * takes about a second, and the page has to stay usable for it.
 */
import type { HeicReply, HeicRequest } from "./heic";

interface HeifImage {
  get_width(): number;
  get_height(): number;
  is_primary(): boolean;
  display(target: ImageData, done: (filled: ImageData | null) => void): void;
  free?(): void;
}

interface Heif {
  HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] };
}

/** The classic worker's globals this uses, which the page's types do not have. */
const scope = self as unknown as {
  importScripts(url: string): void;
  libheif: (options: { locateFile: (name: string) => string; onRuntimeInitialized: () => void; onAbort: (reason: unknown) => void }) => Heif;
  onmessage: ((event: MessageEvent<HeicRequest>) => void) | null;
  postMessage(reply: HeicReply, transfer?: Transferable[]): void;
};

let library: Promise<Heif> | null = null;

function load(from: string): Promise<Heif> {
  library ??= new Promise<Heif>((resolve, reject) => {
    scope.importScripts(`${from}libheif.js`);
    const heif = scope.libheif({
      locateFile: (name) => `${from}${name}`,
      onRuntimeInitialized: () => queueMicrotask(() => resolve(heif)),
      onAbort: (reason) => reject(new Error(String(reason))),
    });
  });
  return library;
}

async function decode({ bytes, library: from }: HeicRequest): Promise<ImageBitmap> {
  const heif = await load(from);
  const images = new heif.HeifDecoder().decode(new Uint8Array(bytes));
  if (images.length === 0) throw new Error("There is no picture in this HEIC file that could be read.");
  const image = images.find((entry) => entry.is_primary()) ?? images[0];
  const target = new ImageData(image.get_width(), image.get_height());
  const filled = await new Promise<ImageData | null>((resolve) => image.display(target, resolve));
  for (const entry of images) entry.free?.();
  if (!filled) throw new Error("The picture in this HEIC file is damaged.");
  return createImageBitmap(filled);
}

scope.onmessage = (event) => {
  const { id } = event.data;
  decode(event.data).then(
    (bitmap) => scope.postMessage({ id, bitmap }, [bitmap]),
    (error: unknown) => scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) }),
  );
};
