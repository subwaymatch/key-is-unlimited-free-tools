"use client";

import { ChevronDown, Download, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { splitBatches, type Batched } from "@/lib/batches";

import { Button } from "./ui/Button";
import styles from "./JobLists.module.css";

/** What a finished file from an earlier drop comes down to on one line. */
export interface JobSummary {
  name: string;
  /** "Square PNG, 197 KB", or why nothing came out. */
  detail: string;
  failed?: boolean;
  thumbUrl?: string;
  /** The one file that came out, when there is exactly one. */
  download?: { url: string; fileName: string };
}

interface JobListsProps<T> {
  jobs: readonly T[];
  /** The line for a job that is over, or null while it still needs its card. */
  summarize: (job: T) => JobSummary | null;
  /** The whole card. `onCollapse` is there when it can go back to being a line. */
  renderCard: (job: T, onCollapse?: () => void) => ReactNode;
  onRemove: (id: string) => void;
}

function EarlierRow({ summary, onExpand, onRemove }: { summary: JobSummary; onExpand: () => void; onRemove: () => void }) {
  return (
    <li className={styles.row}>
      <button type="button" aria-expanded={false} onClick={onExpand} className={styles.toggle} title={`Show everything for ${summary.name}`}>
        {summary.thumbUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={summary.thumbUrl} alt="" className={styles.thumb} />
        )}
        <span className={styles.text}>
          <span className={styles.name}>{summary.name}</span>
          <span className={summary.failed ? styles.failed : styles.detail}>{summary.detail}</span>
        </span>
        <ChevronDown aria-hidden="true" size={16} strokeWidth={2} className={styles.chevron} />
      </button>
      {summary.download && (
        <a href={summary.download.url} download={summary.download.fileName} className={styles.download} aria-label={`Download ${summary.download.fileName}`}>
          <Download aria-hidden="true" size={14} strokeWidth={2} />
          <span className={styles.downloadText}>Download</span>
        </a>
      )}
      <Button onClick={onRemove} aria-label={`Remove ${summary.name}`} title="Remove" variant="ghost">
        <X aria-hidden="true" size={14} strokeWidth={2} />
      </Button>
    </li>
  );
}

/**
 * The files on a tool page: the latest drop in full at the top, and the ones
 * before it a line each underneath, to open again when they are wanted.
 */
export function JobLists<T extends Batched & { id: string }>({ jobs, summarize, renderCard, onRemove }: JobListsProps<T>) {
  const { latest, earlier } = splitBatches(jobs);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      <ul className={styles.cards}>
        {latest.map((job) => (
          <Fragment key={job.id}>{renderCard(job)}</Fragment>
        ))}
      </ul>
      {earlier.length > 0 && (
        <>
          <h3 className={styles.heading}>Earlier</h3>
          <ul className={styles.rows}>
            {earlier.map((job) => {
              const summary = summarize(job);
              return summary && !expanded.has(job.id) ? (
                <EarlierRow key={job.id} summary={summary} onExpand={() => toggle(job.id)} onRemove={() => onRemove(job.id)} />
              ) : (
                <Fragment key={job.id}>{renderCard(job, summary ? () => toggle(job.id) : undefined)}</Fragment>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

/** How much of a new card has to be on screen: its name, its progress and the first download. */
const CARD_PEEK_PX = 260;
const EDGE_PX = 16;

/**
 * Brings a new file's card into view when it lands below the fold.
 *
 * On a phone the drop zone and the settings fill the screen, so a file chosen
 * there started and finished without anything visible changing. Scrolls no
 * further than it takes, and not at all when the card can already be seen.
 */
export function useRevealNewest(count: number, peek = CARD_PEEK_PX) {
  const ref = useRef<HTMLElement | null>(null);
  const pending = useRef(false);
  const revealNext = useCallback(() => {
    pending.current = true;
  }, []);

  useEffect(() => {
    if (!pending.current || !ref.current) return;
    pending.current = false;
    const { top } = ref.current.getBoundingClientRect();
    const hidden = top + peek + EDGE_PX - window.innerHeight;
    // The page's own scroll-behavior decides whether this glides, so a
    // visitor who asked for less motion gets a jump.
    if (hidden > 0) window.scrollBy(0, Math.min(hidden, top - EDGE_PX));
  }, [count, peek]);

  return { ref, revealNext };
}
