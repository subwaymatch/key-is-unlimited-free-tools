"use client";

import { Play, X } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { formatBytes } from "@/lib/format-utils";

import { useRevealNewest } from "./JobLists";
import { Button } from "./ui/Button";
import styles from "./HeldFiles.module.css";
import toolStyles from "./ToolApp.module.css";

/**
 * Files that have arrived and not started: a tool that needs a password or a
 * list of pages keeps what is dropped on it until it has one, and a tool that
 * shows a file's pages shows them before anything is done to them.
 *
 * Module level like the queues, so a visit to another page and a press of
 * Back finds them.
 */
const kept = new Map<string, File[]>();

/** @internal - lets tests start from a clean page. */
export function resetHeldFiles(): void {
  kept.clear();
}

/** The same file on the disk, chosen a second time: by its details, since a browser gives each choice an object of its own. */
const sameFile = (a: File, b: File) => a === b || (a.name === b.name && a.size === b.size && a.lastModified === b.lastModified);

export function useHeldFiles(key: string) {
  const [files, setFiles] = useState<File[]>(() => kept.get(key) ?? []);
  const keep = useCallback(
    (next: File[]) => {
      kept.set(key, next);
      setFiles(next);
    },
    [key],
  );
  const hold = useCallback((added: File[]) => keep([...(kept.get(key) ?? []).filter((file) => !added.some((other) => sameFile(file, other))), ...added]), [keep, key]);
  const release = useCallback((file: File) => keep((kept.get(key) ?? []).filter((entry) => entry !== file)), [keep, key]);
  /** Everything held, which is then held no more, with any files that have just come to go with it. */
  const take = useCallback(
    (added: File[] = []) => {
      const files = kept.get(key) ?? [];
      keep([]);
      return [...files.filter((file) => !added.some((other) => sameFile(file, other))), ...added];
    },
    [keep, key],
  );
  return { files, hold, release, take };
}

interface HeldFilesProps {
  files: readonly File[];
  /** Why they cannot start, or null when they can. */
  reason: string | null;
  onStart: () => void;
  onRelease: (file: File) => void;
  /** The button: "Remove 3 pages". */
  action?: string;
  /** What there is to look at or choose before starting: the pages, the picture. */
  children?: ReactNode;
}

/** How much of a file waiting to be looked at has to be on screen: its name and most of its picture. */
const PICTURE_PEEK_PX = 560;

/** The files waiting, what they are waiting for, and the button that starts them. */
export function HeldFiles({ files, reason, onStart, onRelease, action, children }: HeldFilesProps) {
  const { ref, revealNext } = useRevealNewest(files.length, PICTURE_PEEK_PX);
  const before = useRef(files.length);
  // What has to be typed is above, and the panel brings its own field into view; what has to be looked at is here.
  const look = children !== undefined && children !== false;
  useLayoutEffect(() => {
    if (files.length > before.current && look) revealNext();
    before.current = files.length;
  }, [files.length, look, revealNext]);
  if (files.length === 0) return null;
  return (
    <section aria-label="Files ready to start" className={styles.held} ref={ref}>
      <h2 className={toolStyles.queueCount}>{files.length === 1 ? "Your file" : `${files.length} files`}</h2>
      <ul className={styles.list}>
        {files.map((file, index) => (
          <li key={`${index}-${file.name}`} className={styles.file}>
            <span className={styles.name} title={file.name}>
              {file.name}
            </span>
            <span className={styles.size}>{formatBytes(file.size)}</span>
            <Button variant="ghost" onClick={() => onRelease(file)} aria-label={`Remove ${file.name}`}>
              <X aria-hidden="true" size={13} strokeWidth={2} />
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {children}
      <div className={styles.start}>
        <Button variant="primary" size="md" onClick={onStart} disabled={reason !== null}>
          <Play aria-hidden="true" size={15} strokeWidth={2} />
          {action ?? "Start"}
        </Button>
        {reason && (
          <p role="status" className={styles.reason}>
            {reason}
          </p>
        )}
      </div>
    </section>
  );
}
