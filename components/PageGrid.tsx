"use client";

import type { ReactNode } from "react";

import styles from "./PageGrid.module.css";

export interface GridPage {
  /** 0-based. */
  index: number;
  label: string;
  url: string | null;
}

interface PageGridProps {
  "aria-label": string;
  pages: readonly GridPage[];
  /** How a page is marked: a word for the chosen ones ("Remove"), or its place in an order. Null when it is not. */
  mark: (index: number) => string | null;
  /** Without it the pages are only for looking at. */
  onToggle?: (index: number) => void;
  /** Quarter turns to show a page with. */
  turn?: (index: number) => number;
  /** Watches each page's element, so that a page can be drawn when it comes into view. */
  watch?: (element: HTMLElement | null, index: number) => void;
  children?: ReactNode;
}

/** The pages of a document as small pictures, to look at and to pick from. */
export function PageGrid({ "aria-label": label, pages, mark, onToggle, turn, watch }: PageGridProps) {
  return (
    <ul className={styles.grid} aria-label={label}>
      {pages.map((page) => {
        const marked = mark(page.index);
        const degrees = turn?.(page.index) ?? 0;
        const face = (
          <>
            <span className={styles.sheet} style={degrees ? { transform: `rotate(${degrees}deg)` } : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {page.url && <img src={page.url} alt="" className={styles.picture} />}
            </span>
            <span className={styles.label}>{page.label}</span>
            {marked !== null && <span className={styles.mark}>{marked}</span>}
          </>
        );
        return (
          <li key={page.index} ref={(element) => watch?.(element, page.index)} data-page={page.index}>
            {onToggle ? (
              <button type="button" className={`${styles.page} ${marked !== null ? styles.chosen : ""}`} aria-pressed={marked !== null} aria-label={page.label} onClick={() => onToggle(page.index)}>
                {face}
              </button>
            ) : (
              <span className={styles.page}>{face}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
