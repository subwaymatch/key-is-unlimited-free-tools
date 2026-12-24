"use client";

import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { useCallback, useEffect, useRef, useState } from "react";

import { closePdf, openPdf, renderPage } from "@/lib/pdf/render";
import { toPlainFailure, type PlainFailure } from "@/lib/plainQueue";

import { PageGrid } from "./PageGrid";
import { ToolJump } from "./PlainToolApp";
import styles from "./PagePicker.module.css";

/** The pictures are shown about 100 pixels wide; twice that is sharp on every screen. */
const THUMB_DPI = 26;

interface PagePickerProps {
  file: File;
  /** What a click does, said above the pages. */
  hint: string;
  /** Given how many pages there are, what each one is marked with. */
  marks: (count: number) => (index: number) => string | null;
  /** Given the page clicked, and how many there are. */
  onToggle?: (index: number, count: number) => void;
  /** Given how many pages there are, the degrees each one is shown turned by. */
  turns?: (count: number) => (index: number) => number;
}

/**
 * A PDF's pages, drawn small as they come into view.
 *
 * One page at a time: PDF.js draws on this thread, and a 300-page document
 * asked for all at once would hold up the click that picks the first.
 */
export function PagePicker({ file, hint, marks, onToggle, turns }: PagePickerProps) {
  const [count, setCount] = useState(0);
  const [urls, setUrls] = useState<ReadonlyMap<number, string>>(new Map());
  const [failure, setFailure] = useState<PlainFailure | null>(null);
  const draw = useRef<(index: number) => void>(() => {});
  const observer = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    let gone = false;
    let document: PDFDocumentProxy | null = null;
    const made: string[] = [];
    const wanted: number[] = [];
    const asked = new Set<number>();
    let drawing = false;

    const work = async () => {
      if (drawing) return;
      drawing = true;
      while (!gone && document && wanted.length > 0) {
        const index = wanted.shift()!;
        try {
          const { blob } = await renderPage(document, index, THUMB_DPI * 2, "image/jpeg", 0.8);
          if (gone) break;
          const url = URL.createObjectURL(blob);
          made.push(url);
          setUrls((previous) => new Map(previous).set(index, url));
        } catch {
          // A page that cannot be drawn keeps its number, and can still be picked by it.
        }
      }
      drawing = false;
    };
    draw.current = (index) => {
      if (asked.has(index)) return;
      asked.add(index);
      wanted.push(index);
      void work();
    };

    setCount(0);
    setUrls(new Map());
    setFailure(null);
    void (async () => {
      try {
        const opened = await openPdf(new Uint8Array(await file.arrayBuffer()));
        if (gone) {
          void closePdf(opened);
          return;
        }
        document = opened;
        setCount(opened.numPages);
      } catch (error) {
        if (!gone) setFailure(toPlainFailure(error));
      }
    })();
    return () => {
      gone = true;
      if (document) void closePdf(document);
      for (const url of made) URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => () => observer.current?.disconnect(), []);
  const watch = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    observer.current ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          draw.current(Number((entry.target as HTMLElement).dataset.page));
          observer.current?.unobserve(entry.target);
        }
      },
      { rootMargin: "200px" },
    );
    observer.current.observe(element);
  }, []);

  if (failure) {
    return (
      <div role="alert" className={styles.failure}>
        <p>
          {failure.message} {failure.hint}
        </p>
        {failure.tool && <ToolJump slug={failure.tool} files={() => [file]} />}
      </div>
    );
  }
  return (
    <div className={styles.picker}>
      <p className={styles.hint}>{count === 0 ? "Opening the pages..." : hint}</p>
      {count > 0 && (
        <PageGrid
          key={file.name + count}
          aria-label={`Pages of ${file.name}`}
          pages={Array.from({ length: count }, (_, index) => ({ index, label: `Page ${index + 1}`, url: urls.get(index) ?? null }))}
          mark={marks(count)}
          onToggle={onToggle && ((index) => onToggle(index, count))}
          turn={turns?.(count)}
          watch={watch}
        />
      )}
    </div>
  );
}
