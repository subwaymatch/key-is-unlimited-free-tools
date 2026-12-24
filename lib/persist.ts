"use client";

/**
 * Remembering a tool's settings between visits.
 *
 * Deliberately small: `localStorage`, one key per setting, and a validator the
 * caller supplies. Anything that fails to parse or fails validation is
 * discarded rather than repaired, because a stored value from an older build
 * is not worth a migration and a wrong one is worse than a default.
 *
 * Reads never happen during render. A static export prerenders the page at
 * build time, so a first render that took the stored value would disagree with
 * the HTML the browser already has and React would throw the whole tree away.
 * `useStoredSettings` applies stored values in an effect instead, which costs
 * one extra render and no correctness.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const PREFIX = "key.is";

export function storageKey(...parts: string[]): string {
  return [PREFIX, ...parts].join(":");
}

/** Reads and validates a stored value, or null when there is not a usable one. */
export function readStored<T>(key: string, isValid: (value: unknown) => value is T): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValid(parsed) ? parsed : null;
  } catch {
    // Private mode, a quota-exhausted profile, or something that is not JSON.
    return null;
  }
}

export function writeStored(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked outright; remembering is a convenience.
  }
}

/* ---- Back to the defaults ----------------------------------------------- */

/** One remembered setting on the page that is showing. */
interface LiveSetting {
  /** Whether it is something other than what the page came with. */
  changed: () => boolean;
  reset: () => void;
}

const live = new Map<string, LiveSetting>();
const watchers = new Set<() => void>();
let anyChanged = false;

function settingsMoved(): void {
  const now = [...live.values()].some((setting) => setting.changed());
  if (now === anyChanged) return;
  anyChanged = now;
  for (const watcher of watchers) watcher();
}

function watchSettings(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}

/**
 * Whether the settings on this page have been changed, today or on an earlier
 * visit, and a way to put them back. A page keeps them from visit to visit,
 * and a file starts on them the moment it lands, so there has to be a way out
 * of a 20 KB target somebody set last month.
 */
export function useResetSettings(): { changed: boolean; reset: () => void } {
  const changed = useSyncExternalStore(watchSettings, () => anyChanged, () => false);
  return { changed, reset: () => live.forEach((setting) => setting.reset()) };
}

/** Offers one setting to the page's "Reset to defaults", for as long as the page is showing. */
export function useResettable<T>(key: string, value: T, defaults: T, apply: (value: T) => void): void {
  const latest = useRef({ value, defaults, apply });
  latest.current = { value, defaults, apply };
  useEffect(() => {
    live.set(key, { changed: () => !sameStored(latest.current.value, latest.current.defaults), reset: () => latest.current.apply(latest.current.defaults) });
    return () => {
      live.delete(key);
      settingsMoved();
    };
  }, [key]);
  useEffect(settingsMoved, [key, value]);
}

/** Whether two values would be stored as the same thing. */
function sameStored(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Applies a stored value once on mount, then writes every later change back.
 *
 * `apply` is called at most once per mount and only when something valid was
 * stored, so a component's own defaults stand until then.
 */
export function useStoredSettings<T>(
  key: string,
  value: T,
  apply: (stored: T) => void,
  isValid: (value: unknown) => value is T,
): void {
  const applied = useRef(false);
  const applyRef = useRef(apply);
  applyRef.current = apply;
  /** What the page came with, before anything stored was put in its place. */
  const [defaults] = useState(value);
  useResettable(key, value, defaults, apply);

  useEffect(() => {
    if (applied.current) return;
    applied.current = true;
    const stored = readStored(key, isValid);
    if (stored !== null) applyRef.current(stored);
    // `isValid` is a module-level predicate in every caller; `key` is a constant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    // Nothing is written before the stored value has had its chance, or the
    // defaults this render started with would overwrite it.
    if (!applied.current) return;
    writeStored(key, value);
  }, [key, value]);
}
