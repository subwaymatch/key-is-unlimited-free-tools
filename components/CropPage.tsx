"use client";

import { useEffect, useState } from "react";

import type { Size } from "@/lib/images/canvas";
import type { CropRect } from "@/lib/images/edit";
import { closePdf, openPdf, renderPage } from "@/lib/pdf/render";
import { toPlainFailure, type PlainFailure } from "@/lib/plainQueue";

import { CropStage } from "./CropStage";
import { ToolJump } from "./PlainToolApp";
import styles from "./CropPictures.module.css";
import pickerStyles from "./PagePicker.module.css";

/** Millimetres off each edge. */
export interface PageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const POINTS_PER_MM = 72 / 25.4;
/** To the half millimetre, which is what the fields under the page step by. */
const halfMm = (points: number) => Math.max(0, Math.round((points / POINTS_PER_MM) * 2) / 2);

/** The first page of a PDF, with the margins to take off shown as a box to drag. */
export function CropPage({ file, margins, onChange }: { file: File; margins: PageMargins; onChange: (margins: PageMargins) => void }) {
  const [page, setPage] = useState<{ file: File; url: string; size: Size; count: number } | null>(null);
  const [failure, setFailure] = useState<{ file: File; why: PlainFailure } | null>(null);

  useEffect(() => {
    let gone = false;
    let url: string | null = null;
    void (async () => {
      try {
        const document = await openPdf(new Uint8Array(await file.arrayBuffer()));
        try {
          const { blob, pointWidth, pointHeight } = await renderPage(document, 0, 120, "image/jpeg", 0.85);
          if (gone) return;
          url = URL.createObjectURL(blob);
          setPage({ file, url, size: { width: pointWidth, height: pointHeight }, count: document.numPages });
        } finally {
          await closePdf(document);
        }
      } catch (error) {
        if (!gone) setFailure({ file, why: toPlainFailure(error) });
      }
    })();
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  if (failure?.file === file) {
    return (
      <div role="alert" className={pickerStyles.failure}>
        <p>
          {failure.why.message} {failure.why.hint}
        </p>
        {failure.why.tool && <ToolJump slug={failure.why.tool} files={() => [file]} />}
      </div>
    );
  }
  if (page?.file !== file) return <p className={styles.hint}>Opening the first page...</p>;
  const { size } = page;
  const left = Math.min(margins.left * POINTS_PER_MM, size.width - 1);
  const top = Math.min(margins.top * POINTS_PER_MM, size.height - 1);
  const box: CropRect = {
    x: left,
    y: top,
    width: Math.max(1, size.width - left - margins.right * POINTS_PER_MM),
    height: Math.max(1, size.height - top - margins.bottom * POINTS_PER_MM),
  };
  return (
    <div className={styles.pictures}>
      <p className={styles.hint}>Drag the edges of the box to the part to keep. {page.count > 1 ? `This is page 1 of ${page.count}; the same margins come off every page.` : ""}</p>
      <CropStage
        size={size}
        box={box}
        ratio={null}
        label={`Crop of ${file.name}`}
        onChange={(next) => onChange({ top: halfMm(next.y), left: halfMm(next.x), right: halfMm(size.width - next.x - next.width), bottom: halfMm(size.height - next.y - next.height) })}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={page.url} alt="" draggable={false} />
      </CropStage>
    </div>
  );
}
