"use client";

/**
 * A file handed from one tool's page to another's, without being saved and
 * dropped again: a merged PDF to be compressed, a locked one to be unlocked.
 *
 * It waits here, in the page's memory, for the tool it is for. Following a
 * link inside the site keeps the page, so nothing is stored anywhere, and a
 * full reload simply loses it.
 */
import { useEffect, useRef } from "react";

let waiting: { slug: string; files: File[] } | null = null;

/** Leaves files for the page of one tool, which takes them as it opens. */
export function handTo(slug: string, files: File[]): void {
  waiting = { slug, files };
}

/** The files left for a tool, once. Files left for another are let go: that link was not followed. */
export function takeHandoff(slug: string): File[] {
  const files = waiting?.slug === slug ? waiting.files : [];
  waiting = null;
  return files;
}

/** Gives a tool's page the files left for it, as if they had just been dropped there. */
export function useHandoff(slug: string, onFiles: (files: File[]) => void): void {
  const take = useRef(onFiles);
  take.current = onFiles;
  useEffect(() => {
    // After the page's own first effects, which put its remembered settings in place.
    const timer = setTimeout(() => {
      const files = takeHandoff(slug);
      if (files.length > 0) take.current(files);
    }, 0);
    return () => clearTimeout(timer);
  }, [slug]);
}

/** Where a finished file is most often taken next, by what it is. */
const NEXT_TOOLS: Readonly<Record<"pdf" | "image", readonly string[]>> = {
  pdf: ["compress-pdf", "merge-pdf", "add-page-numbers", "protect-pdf"],
  image: ["compress-image", "resize-image", "convert-image", "images-to-pdf"],
};

export function nextTools(kind: string, from: string): readonly string[] {
  return kind === "pdf" || kind === "image" ? NEXT_TOOLS[kind].filter((slug) => slug !== from) : [];
}
