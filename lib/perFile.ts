"use client";

/**
 * Settings that describe one particular file.
 *
 * Most settings are a preference: the next picture wants the same shape as
 * the last. A few are about the file in hand - the pages to delete, a title,
 * the checksum a download page printed - and carrying those over is a
 * mistake waiting to happen: page 3 of the first PDF is not page 3 of the
 * second, and a file starts the moment it lands. So a tool names those
 * fields, and they are emptied once a drop has taken them.
 *
 * Emptied, not lost: the last entry can be put back with one press, for a
 * typo in a list of thirty chapters or a run of files that do share one.
 */
import { useCallback } from "react";

import { sameSettings } from "./plainQueue";

export interface PerFileFields {
  value: unknown;
  blank: unknown;
  set: (value: unknown) => void;
  /** Said once they have been emptied: "The page list was cleared for the next PDF." */
  cleared: string;
}

/** The fields of one tool, checked against each other here and opaque afterwards. */
export function perFileFields<T>(fields: { value: T; blank: T; set: (value: T) => void; cleared: string }): PerFileFields {
  return { ...fields, set: (value) => fields.set(value as T) };
}

/**
 * The entry each tool last emptied, by tool. Module level like the queues,
 * so a visit to another page and a press of Back still offers it.
 */
const taken = new Map<string, unknown>();

/** @internal - lets tests start from a clean page. */
export function resetPerFile(): void {
  taken.clear();
}

export function usePerFile(key: string, fields: PerFileFields | undefined) {
  const filled = fields !== undefined && !sameSettings(fields.value, fields.blank);
  /** Emptied after a drop and not filled in since. */
  const emptied = fields !== undefined && !filled && taken.has(key);

  /** Call once files have been queued with the settings as they stood. */
  const onAdded = useCallback(() => {
    if (!fields) return;
    if (sameSettings(fields.value, fields.blank)) {
      taken.delete(key);
      return;
    }
    taken.set(key, fields.value);
    fields.set(fields.blank);
  }, [fields, key]);

  const restore = useCallback(() => {
    if (!fields || !taken.has(key)) return;
    fields.set(taken.get(key));
    taken.delete(key);
  }, [fields, key]);

  return { filled, emptied, onAdded, restore };
}
