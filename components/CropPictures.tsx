"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useReducer, useRef, useState } from "react";

import { drawImage, fitLongestSide, type Size } from "@/lib/images/canvas";
import { startingBox, wholeBox } from "@/lib/images/cropBox";
import type { CropRect } from "@/lib/images/edit";
import { readPicture } from "@/lib/images/run";
import { toPlainFailure } from "@/lib/plainQueue";

import { CropStage } from "./CropStage";
import { Button } from "./ui/Button";
import styles from "./CropPictures.module.css";

/** Sharp at the width of the page on a dense screen, and no more. */
const STAGE_PIXELS = 1600;

interface Placed {
  /** The shape it was drawn for: another shape starts from the middle again. */
  shape: string;
  /** Put there for this picture, rather than taken over from another. */
  own: boolean;
  /** As shares of the picture's width and height, so a box can go on a picture of another size. */
  part: CropRect;
}

/** The box on each picture. By file, so a picture brought back to be cropped again has the one it had. */
const boxes = new WeakMap<File, Placed>();

const partOf = (box: CropRect, size: Size): CropRect => ({ x: box.x / size.width, y: box.y / size.height, width: box.width / size.width, height: box.height / size.height });
const boxOf = (part: CropRect, size: Size): CropRect => ({ x: part.x * size.width, y: part.y * size.height, width: part.width * size.width, height: part.height * size.height });

function placedBox(file: File, shape: string, ratio: number | null, size: Size): CropRect {
  const placed = boxes.get(file);
  return placed?.shape === shape ? boxOf(placed.part, size) : startingBox(size, ratio);
}

/** The part of a picture to keep, in whole pixels: the box put on it, or where the box would have started. */
export function chosenCrop(file: File, shape: string, ratio: number | null, size: Size): CropRect {
  return wholeBox(placedBox(file, shape, ratio, size), size);
}

interface CropPicturesProps {
  files: readonly File[];
  shape: string;
  ratio: number | null;
}

/** The pictures waiting to be cropped, one at a time, with a box to drag over each. */
export function CropPictures({ files, shape, ratio }: CropPicturesProps) {
  const [at, setAt] = useState(0);
  const file = files[Math.min(at, files.length - 1)];
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [shown, setShown] = useState<{ file: File; size: Size } | null>(null);
  const [failure, setFailure] = useState<{ file: File; message: string } | null>(null);
  const [, redraw] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    let gone = false;
    void readPicture(file).then(
      (picture) => {
        if (!gone && canvas.current) {
          const size = { width: picture.width, height: picture.height };
          const small = fitLongestSide(size, STAGE_PIXELS);
          canvas.current.width = small.width;
          canvas.current.height = small.height;
          canvas.current.getContext("2d")?.drawImage(drawImage(picture, small, null), 0, 0);
          setShown({ file, size });
        }
        picture.close();
      },
      (error: unknown) => {
        const { message, hint } = toPlainFailure(error);
        if (!gone) setFailure({ file, message: `${message} ${hint ?? ""}` });
      },
    );
    return () => {
      gone = true;
    };
  }, [file]);

  const place = (box: CropRect, size: Size) => {
    const part = partOf(box, size);
    boxes.set(file, { shape, own: true, part });
    // With no shape to go by, a batch is most often the same thing cut off every picture.
    if (ratio === null) {
      for (const other of files) {
        const placed = boxes.get(other);
        if (other !== file && !(placed?.own && placed.shape === shape)) boxes.set(other, { shape, own: false, part });
      }
    }
    redraw();
  };

  const ready = shown?.file === file ? shown.size : null;
  const box = ready && placedBox(file, shape, ratio, ready);
  const whole = ready && chosenCrop(file, shape, ratio, ready);
  const failed = failure?.file === file ? failure.message : null;
  const others = files.length < 2 ? "" : ratio === null ? " The other pictures get the same box unless you move theirs." : " The other pictures are cropped from the middle unless you move their box.";

  return (
    <div className={styles.pictures}>
      {files.length > 1 && (
        <div className={styles.steps}>
          <Button onClick={() => setAt(Math.max(0, at - 1))} disabled={at === 0} aria-label="Previous picture">
            <ChevronLeft aria-hidden="true" size={15} strokeWidth={2} />
          </Button>
          <p className={styles.which} aria-live="polite">
            {Math.min(at, files.length - 1) + 1} of {files.length}: {file.name}
          </p>
          <Button onClick={() => setAt(Math.min(files.length - 1, at + 1))} disabled={at >= files.length - 1} aria-label="Next picture">
            <ChevronRight aria-hidden="true" size={15} strokeWidth={2} />
          </Button>
        </div>
      )}
      <p className={styles.hint}>
        {failed ?? (ready ? `Drag the box to move it, and its corners to resize it.${others}` : "Opening the picture...")}
      </p>
      <div hidden={!ready}>
        <CropStage size={ready ?? { width: 1, height: 1 }} box={box ?? { x: 0, y: 0, width: 1, height: 1 }} ratio={ratio} onChange={(next) => ready && place(next, ready)} label={`Crop of ${file.name}`}>
          <canvas ref={canvas} />
        </CropStage>
        {whole && ready && (
          <p className={styles.size}>
            {whole.width} x {whole.height} of {ready.width} x {ready.height} pixels
          </p>
        )}
      </div>
    </div>
  );
}
