/**
 * A picture as pdf-lib takes it: a JPEG or PNG that is already upright goes
 * in as it is, and anything else is drawn again by the browser first.
 *
 * What the file is comes from its bytes, not its name, and a photo with a
 * turn in its Exif is redrawn turned: pdf-lib embeds the pixels as they are
 * stored, so a phone's portrait would lie on its side.
 */
import { imageContainer, stripImageMetadata } from "../images/metadata";
import { encodePicture, readPicture } from "../images/run";

export interface PdfPicture {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png";
  width: number;
  height: number;
}

/** `redrawAs` is the format for a picture that has to be redrawn: PNG keeps its clear parts clear. */
export async function pictureForPdf(file: File, redrawAs: "image/jpeg" | "image/png"): Promise<PdfPicture> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const container = imageContainer(bytes);
  const image = await readPicture(file);
  try {
    const size = { width: image.width, height: image.height };
    if (container === "jpeg" || container === "png") {
      const { orientation } = stripImageMetadata(bytes).metadata;
      if (orientation === null || orientation === 1) return { bytes, mime: container === "jpeg" ? "image/jpeg" : "image/png", ...size };
    }
    const mime = container === "jpeg" ? "image/jpeg" : redrawAs;
    const { blob } = await encodePicture(image, file, size, mime, mime === "image/jpeg" ? 0.92 : null);
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime, ...size };
  } finally {
    image.close();
  }
}
