"use client";

/**
 * The queue for the tools with no engine: images through the canvas, PDFs
 * through pdf-lib, archives through fflate, checksums through plain
 * arithmetic.
 *
 * The same shape as the conversion queue, smaller: files are worked one at
 * a time by a function the tool supplies, each capturing the settings as
 * they stood when it was added, and the store lives at module level keyed
 * by tool so a visit to another page and a press of Back finds the work
 * where it was left. Two stores: one job per file, and one job over many
 * files for the tools that combine.
 */
import { useCallback, useSyncExternalStore } from "react";

import { nextBatch, type Batched } from "./batches";
import { holdPage } from "./unloadGuard";

export interface PlainFailure {
  message: string;
  hint?: string;
  /** Whether running again could end differently. */
  retryable: boolean;
  /** The slug of the tool that gets a file past this: Unlock PDF, for a locked one. */
  tool?: string;
}

/** Thrown by a runner for conditions the card explains rather than dumps. */
export class PlainError extends Error {
  readonly hint?: string;
  readonly retryable: boolean;
  readonly tool?: string;

  constructor(message: string, hint?: string, options?: { retryable?: boolean; cause?: unknown; tool?: string }) {
    super(message, { cause: options?.cause });
    this.name = "PlainError";
    this.hint = hint;
    this.retryable = options?.retryable ?? false;
    this.tool = options?.tool;
  }
}

export type OutputKind = "image" | "pdf" | "file" | "text";

export interface PlainOutputSpec {
  label: string;
  fileName: string;
  blob: Blob;
  kind: OutputKind;
  /** A line under the row: "1600x1200, quality 82". */
  note?: string;
  /** For a text output, what to show and copy: a hash. */
  text?: string;
}

export interface PlainOutput extends PlainOutputSpec {
  id: string;
  /** Object URL for download and preview; revoked with the job. */
  url: string;
  bytes: number;
}

/**
 * Something only the visitor can say, asked on the file's own card: the
 * password of this PDF, or which of these pages really are blank. The answer
 * goes back to the runner, which starts again with it.
 */
export type PlainAsk =
  | { kind: "password"; message: string; hint?: string; action: string }
  | { kind: "pages"; message: string; hint?: string; pages: readonly { index: number; label: string; picture: Blob }[]; noun: string; verb: string };

/** What a card shows of it: the pictures have addresses, for the page to draw. */
export type ShownAsk = Extract<PlainAsk, { kind: "password" }> | (Extract<PlainAsk, { kind: "pages" }> & { urls: readonly string[] });

export interface PlainResult {
  /** The job stops here until the visitor answers; `outputs` are not looked at. */
  ask?: PlainAsk;
  outputs: PlainOutputSpec[];
  /** Facts about the source worth showing: "3000x2000", the tags found. */
  facts?: string[];
  /** Something true about the result: "metadata removed". */
  notes?: string[];
  /**
   * The job had nothing to do: a file with no metadata, a PDF with one page
   * asked to split. Reported as a note rather than a failure.
   */
  nothing?: { message: string; hint?: string };
}

export type PlainReport = (phase: string, ratio: number | null) => void;

/** `answer` is what the visitor said to the runner's `ask`: a password, or a list of page numbers. */
export type PlainRunner<S> = (file: File, settings: S, report: PlainReport, signal: AbortSignal, answer?: unknown) => Promise<PlainResult>;

export type PlainStatus = "queued" | "working" | "asking" | "done" | "nothing" | "error";

export interface PlainJob extends Batched {
  id: string;
  file: File;
  status: PlainStatus;
  phase: string;
  ratio: number | null;
  facts: string[];
  notes: string[];
  outputs: PlainOutput[];
  error?: PlainFailure;
  /** The question on the card, while the status is "asking". */
  ask?: ShownAsk;
  /** The visitor's answer, for the run it starts. */
  answer?: unknown;
  /** Object URL of the source, for a thumbnail, when the tool asked for one. */
  previewUrl?: string;
  /** The settings this job runs with, captured when it was added or last rerun. */
  settings: unknown;
  /**
   * Turned away by the tool's `reject` before it ever ran: a text file on
   * the image resizer. The refusal is about the file, so no setting changes
   * it and a rerun passes it by.
   */
  rejected?: boolean;
  /**
   * Extra outputs asked for from the card and not yet produced, by id.
   *
   * "Also as WebP" on a finished file: the work is the same runner with one
   * more format, so it queues here rather than as a second job with a second
   * copy of the source.
   */
  extras: string[];
}

export interface FileRejection {
  message: string;
  hint: string;
}

export interface PlainQueueOptions<S> {
  /** Which store this tool's work lives in. */
  key: string;
  run: PlainRunner<S>;
  /** The settings a file added next is worked with. */
  settings: S;
  /** Why a file will not be taken, or null when it is worth trying. */
  reject?: (file: File) => FileRejection | null;
  /** Keep an object URL of the source for a thumbnail: images. */
  preview?: boolean;
  /**
   * The other formats this file could also come back as, offered on its card
   * once it is done, the way every engine-backed converter offers them.
   */
  alsoAs?: {
    /** The word before the chips: "Also as:". */
    label: string;
    /** What is still worth offering, given what the card already holds. */
    options: (settings: S, job: PlainJob) => readonly { id: string; label: string; blurb?: string }[];
    /** One more output for a file already done. */
    run: (file: File, settings: S, id: string, report: PlainReport, signal: AbortSignal) => Promise<PlainOutputSpec[]>;
  };
}

interface PlainStore {
  jobs: PlainJob[];
  options: PlainQueueOptions<unknown>;
  pumping: boolean;
  active: { jobId: string; controller: AbortController } | null;
  listeners: Set<() => void>;
}

const stores = new Map<string, PlainStore>();

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${(counter += 1)}-${Date.now().toString(36)}`;

function getStore(options: PlainQueueOptions<unknown>): PlainStore {
  let store = stores.get(options.key);
  if (!store) {
    store = { jobs: [], options, pumping: false, active: null, listeners: new Set() };
    stores.set(options.key, store);
  }
  return store;
}

function notify(store: PlainStore): void {
  for (const listener of store.listeners) listener();
}

function releaseAsk(job: PlainJob): void {
  if (job.ask?.kind === "pages") for (const url of job.ask.urls) URL.revokeObjectURL(url);
}

function showAsk(ask: PlainAsk): ShownAsk {
  return ask.kind === "password" ? ask : { ...ask, urls: ask.pages.map((page) => URL.createObjectURL(page.picture)) };
}

/** Back in the queue as if it had just been added, its old results released. */
function requeued(job: PlainJob, changes: Partial<PlainJob> = {}): PlainJob {
  for (const output of job.outputs) URL.revokeObjectURL(output.url);
  releaseAsk(job);
  return { ...job, status: "queued", phase: "Waiting", ratio: null, outputs: [], error: undefined, ask: undefined, answer: undefined, notes: [], extras: [], ...changes };
}

function releaseJob(job: PlainJob): void {
  releaseAsk(job);
  for (const output of job.outputs) URL.revokeObjectURL(output.url);
  if (job.previewUrl) URL.revokeObjectURL(job.previewUrl);
}

/** What a thrown value means on a card. */
export function toPlainFailure(error: unknown): PlainFailure {
  if (error instanceof PlainError) return { message: error.message, hint: error.hint, retryable: error.retryable, tool: error.tool };
  if (error instanceof Error) {
    // A slip in the code, or in a library's, over a file it did not expect: what
    // it was reading when it slipped is no use to anyone.
    const internal = error instanceof TypeError || error instanceof RangeError || error instanceof ReferenceError;
    return { message: "This file could not be processed.", hint: internal ? "It may be damaged, or saved in a way this tool does not read." : error.message, retryable: true };
  }
  return { message: "This file could not be processed.", retryable: true };
}

/** Outputs with their URLs and sizes filled in. */
export function materializeOutputs(specs: readonly PlainOutputSpec[]): PlainOutput[] {
  return specs.map((spec) => ({ ...spec, id: nextId("output"), url: URL.createObjectURL(spec.blob), bytes: spec.blob.size }));
}

/**
 * Whether two settings values say the same thing.
 *
 * A tool hands the queue a fresh object whenever its panel changes, and some
 * build one on every render - `{ ...settings, picture }` - so identity says
 * nothing. Plain data is compared by value; anything else (a File chosen as
 * a watermark, a font's bytes) by identity, which is what changes when
 * someone picks another one.
 */
export function sameSettings(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((entry, index) => sameSettings(entry, b[index]));
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameSettings(a[key], b[key]));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Whether a job would come out differently under these settings.
 *
 * A job still waiting counts: it has not started, so it may as well start on
 * what the panel says now. The one running does not; it finishes on the
 * settings it began with and is offered again once it has.
 */
export function needsRerun(job: PlainJob, settings: unknown): boolean {
  return !job.rejected && job.status !== "working" && !sameSettings(job.settings, settings);
}

/** @internal - lets tests start from a clean page. */
export function resetPlainStores(): void {
  for (const store of stores.values()) {
    store.active?.controller.abort();
    for (const job of store.jobs) releaseJob(job);
  }
  stores.clear();
  for (const store of combineStores.values()) {
    store.active?.abort();
    for (const output of store.state.outputs) URL.revokeObjectURL(output.url);
  }
  combineStores.clear();
}

/** One more output on a file already done: the "also as" chips. */
async function pumpExtra(store: PlainStore, job: PlainJob): Promise<void> {
  const also = store.options.alsoAs;
  const id = job.extras[0];
  const patch = (changes: Partial<PlainJob>) => {
    store.jobs = store.jobs.map((entry) => (entry.id === job.id ? { ...entry, ...changes } : entry));
    notify(store);
  };
  // Nothing to run it with: drop the request rather than leaving the pump
  // something it will find again on every pass.
  if (!also || id === undefined) {
    patch({ extras: [] });
    return;
  }
  const controller = new AbortController();
  store.active = { jobId: job.id, controller };
  const letGo = holdPage(controller.signal);
  patch({ status: "working", phase: "Working...", ratio: null });
  try {
    const specs = await also.run(
      job.file,
      job.settings,
      id,
      (phase, ratio) => {
        if (!controller.signal.aborted) patch({ phase, ratio });
      },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    const current = store.jobs.find((entry) => entry.id === job.id);
    patch({
      status: "done",
      phase: "Done",
      ratio: 1,
      extras: (current?.extras ?? []).filter((entry) => entry !== id),
      outputs: [...(current?.outputs ?? []), ...materializeOutputs(specs)],
    });
  } catch (error) {
    if (controller.signal.aborted) return;
    const current = store.jobs.find((entry) => entry.id === job.id);
    // The outputs already on the card are finished files and stay; only the
    // one that was just asked for failed.
    patch({
      status: "done",
      phase: "Done",
      ratio: 1,
      extras: (current?.extras ?? []).filter((entry) => entry !== id),
      notes: [...(current?.notes ?? []), toPlainFailure(error).message],
    });
  } finally {
    letGo();
    store.active = null;
  }
}

async function pump(store: PlainStore): Promise<void> {
  if (store.pumping) return;
  store.pumping = true;
  try {
    for (;;) {
      const job = store.jobs.find((entry) => entry.status === "queued");
      if (!job) {
        const waiting = store.jobs.find((entry) => entry.status === "done" && entry.extras.length > 0);
        if (!waiting) break;
        await pumpExtra(store, waiting);
        continue;
      }
      const controller = new AbortController();
      store.active = { jobId: job.id, controller };
      const letGo = holdPage(controller.signal);
      const patch = (changes: Partial<PlainJob>) => {
        store.jobs = store.jobs.map((entry) => (entry.id === job.id ? { ...entry, ...changes } : entry));
        notify(store);
      };
      patch({ status: "working", phase: "Working...", ratio: null });
      try {
        const result = await store.options.run(
          job.file,
          job.settings,
          (phase, ratio) => {
            if (!controller.signal.aborted) patch({ phase, ratio });
          },
          controller.signal,
          job.answer,
        );
        if (controller.signal.aborted) continue;
        if (result.ask) {
          patch({ status: "asking", phase: "Waiting for you", ratio: null, facts: result.facts ?? [], notes: result.notes ?? [], ask: showAsk(result.ask), answer: undefined });
        } else if (result.nothing) {
          patch({
            status: "nothing",
            phase: "Nothing to do",
            ratio: null,
            facts: result.facts ?? [],
            notes: result.notes ?? [],
            error: { message: result.nothing.message, hint: result.nothing.hint, retryable: false },
          });
        } else {
          patch({ status: "done", phase: "Done", ratio: 1, facts: result.facts ?? [], notes: result.notes ?? [], outputs: materializeOutputs(result.outputs) });
        }
      } catch (error) {
        if (controller.signal.aborted) continue;
        patch({ status: "error", phase: "Failed", ratio: null, error: toPlainFailure(error) });
      } finally {
        letGo();
        store.active = null;
      }
    }
  } finally {
    store.pumping = false;
  }
}

export function usePlainQueue<S>(options: PlainQueueOptions<S>) {
  const store = getStore(options as PlainQueueOptions<unknown>);
  // The settings as they stand on this render, for the next file added.
  store.options = options as PlainQueueOptions<unknown>;

  const subscribe = useCallback(
    (listener: () => void) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    [store],
  );
  const getJobs = useCallback(() => store.jobs, [store]);
  const jobs = useSyncExternalStore(subscribe, getJobs, getJobs);

  const addFiles = useCallback(
    (files: File[]) => {
      const { reject, preview, settings } = store.options;
      const batch = nextBatch(store.jobs);
      const added: PlainJob[] = files.map((file) => {
        const rejection = reject?.(file) ?? null;
        const base: PlainJob = {
          id: nextId("job"),
          batch,
          file,
          status: rejection ? "error" : "queued",
          phase: rejection ? "Failed" : "Waiting",
          ratio: null,
          facts: [],
          notes: [],
          outputs: [],
          settings,
          extras: [],
        };
        if (rejection) {
          base.error = { ...rejection, retryable: false };
          base.rejected = true;
        } else if (preview) base.previewUrl = URL.createObjectURL(file);
        return base;
      });
      store.jobs = [...store.jobs, ...added];
      notify(store);
      void pump(store);
    },
    [store],
  );

  const removeJob = useCallback(
    (id: string) => {
      const job = store.jobs.find((entry) => entry.id === id);
      if (!job) return;
      if (store.active?.jobId === id) store.active.controller.abort();
      releaseJob(job);
      store.jobs = store.jobs.filter((entry) => entry.id !== id);
      notify(store);
    },
    [store],
  );

  const retryJob = useCallback(
    (id: string) => {
      store.jobs = store.jobs.map((job) => {
        if (job.id !== id || job.status === "working" || job.status === "queued") return job;
        return requeued(job);
      });
      notify(store);
      void pump(store);
    },
    [store],
  );

  /** The visitor's answer to what a card asked: the job goes again, with it. */
  const answerJob = useCallback(
    (id: string, answer: unknown) => {
      store.jobs = store.jobs.map((job) => (job.id === id && job.status === "asking" ? requeued(job, { answer, facts: job.facts }) : job));
      notify(store);
      void pump(store);
    },
    [store],
  );

  /**
   * Works files again with the settings as they stand now.
   *
   * The resizer that made a file 1024 pixels wide is asked for 2048: the
   * file is already on the page, and dropping it again to get there is a
   * chore. Each job takes the current settings and goes back in the queue,
   * its old outputs released, since the card shows what one set of settings
   * made of the file. Only the jobs `needsRerun` picks out are touched.
   */
  const rerunJobs = useCallback(() => {
    const { settings } = store.options;
    let changed = false;
    store.jobs = store.jobs.map((job) => {
      if (!needsRerun(job, settings)) return job;
      changed = true;
      if (job.status === "queued") return { ...job, settings };
      return requeued(job, { settings });
    });
    if (!changed) return;
    notify(store);
    void pump(store);
  }, [store]);

  const addExtra = useCallback(
    (id: string, formatId: string) => {
      store.jobs = store.jobs.map((job) => (job.id === id && !job.extras.includes(formatId) ? { ...job, extras: [...job.extras, formatId] } : job));
      notify(store);
      void pump(store);
    },
    [store],
  );

  const clearFinished = useCallback(() => {
    const keep: PlainJob[] = [];
    for (const job of store.jobs) {
      if (job.status === "queued" || job.status === "working" || job.status === "asking") keep.push(job);
      else releaseJob(job);
    }
    store.jobs = keep;
    notify(store);
  }, [store]);

  const activeCount = jobs.filter((job) => job.status === "queued" || job.status === "working" || job.extras.length > 0).length;

  return { jobs, addFiles, addExtra, removeJob, retryJob, answerJob, rerunJobs, clearFinished, activeCount };
}

/* ---- Many files, one job ------------------------------------------------ */

export type CombineFileStatus = "reading" | "ready" | "error";

export interface CombineFile {
  id: string;
  file: File;
  status: CombineFileStatus;
  facts: string[];
  previewUrl?: string;
  error?: PlainFailure;
}

export type CombineStatus = "idle" | "working" | "done" | "error";

export interface CombineInspection {
  facts: string[];
  /** An object URL the store owns and revokes. */
  previewUrl?: string;
}

export interface CombineOptions<S> {
  key: string;
  run: (files: File[], settings: S, report: PlainReport, signal: AbortSignal) => Promise<PlainResult>;
  settings: S;
  /** Something to say about each file as it arrives: pages, size, a thumbnail. */
  inspect?: (file: File) => Promise<CombineInspection>;
  reject?: (file: File) => FileRejection | null;
}

/** What the page sees. Replaced whole on every change, so the snapshot's identity says when. */
export interface CombineState {
  files: CombineFile[];
  status: CombineStatus;
  phase: string;
  ratio: number | null;
  outputs: PlainOutput[];
  /** The outputs are from before the list changed: kept until a new run replaces them. */
  stale: boolean;
  notes: string[];
  error: PlainFailure | null;
}

interface CombineStore {
  state: CombineState;
  options: CombineOptions<unknown>;
  active: AbortController | null;
  listeners: Set<() => void>;
}

const combineStores = new Map<string, CombineStore>();

const IDLE: CombineState = { files: [], status: "idle", phase: "", ratio: null, outputs: [], stale: false, notes: [], error: null };

function getCombineStore(options: CombineOptions<unknown>): CombineStore {
  let store = combineStores.get(options.key);
  if (!store) {
    store = { state: IDLE, options, active: null, listeners: new Set() };
    combineStores.set(options.key, store);
  }
  return store;
}

function patchCombine(store: CombineStore, changes: Partial<CombineState>): void {
  store.state = { ...store.state, ...changes };
  for (const listener of store.listeners) listener();
}

function releaseOutputs(store: CombineStore): void {
  for (const output of store.state.outputs) URL.revokeObjectURL(output.url);
}

/**
 * The list is not the one the outputs were made from any more.
 *
 * They are marked rather than dropped: adding one more PDF to a finished
 * merge used to take the merged file off the page without a word, whether
 * or not it had been saved.
 */
function listChanged(store: CombineStore): Partial<CombineState> {
  // A run in progress carries on with the list it began with, and says when it
  // is done that the list has changed; its progress and Cancel stay up.
  if (store.state.status === "working") return {};
  return { status: "idle", error: null, phase: "", ratio: null, stale: store.state.outputs.length > 0 };
}

export function useCombineQueue<S>(options: CombineOptions<S>) {
  const store = getCombineStore(options as CombineOptions<unknown>);
  store.options = options as CombineOptions<unknown>;

  const subscribe = useCallback(
    (listener: () => void) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    [store],
  );
  const snapshot = useCallback(() => store.state, [store]);
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);

  const addFiles = useCallback(
    (files: File[]) => {
      const { reject, inspect } = store.options;
      const added: CombineFile[] = files.map((file) => {
        const rejection = reject?.(file) ?? null;
        return {
          id: nextId("file"),
          file,
          status: rejection ? "error" : inspect ? "reading" : "ready",
          facts: [],
          error: rejection ? { ...rejection, retryable: false } : undefined,
        };
      });
      patchCombine(store, { ...listChanged(store), files: [...store.state.files, ...added] });
      if (!inspect) return;
      for (const entry of added) {
        if (entry.status !== "reading") continue;
        void inspect(entry.file)
          .then((inspection) => {
            if (!store.state.files.some((candidate) => candidate.id === entry.id)) {
              if (inspection.previewUrl) URL.revokeObjectURL(inspection.previewUrl);
              return;
            }
            patchCombine(store, {
              files: store.state.files.map((candidate) =>
                candidate.id === entry.id ? { ...candidate, status: "ready", facts: inspection.facts, previewUrl: inspection.previewUrl } : candidate,
              ),
            });
          })
          .catch((error: unknown) => {
            patchCombine(store, {
              files: store.state.files.map((candidate) =>
                candidate.id === entry.id ? { ...candidate, status: "error", error: toPlainFailure(error) } : candidate,
              ),
            });
          });
      }
    },
    [store],
  );

  const removeFile = useCallback(
    (id: string) => {
      const entry = store.state.files.find((candidate) => candidate.id === id);
      if (entry?.previewUrl) URL.revokeObjectURL(entry.previewUrl);
      patchCombine(store, { ...listChanged(store), files: store.state.files.filter((candidate) => candidate.id !== id) });
    },
    [store],
  );

  const moveFile = useCallback(
    (id: string, direction: -1 | 1) => {
      const files = [...store.state.files];
      const index = files.findIndex((candidate) => candidate.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= files.length) return;
      [files[index], files[target]] = [files[target], files[index]];
      patchCombine(store, { ...listChanged(store), files });
    },
    [store],
  );

  const clear = useCallback(() => {
    store.active?.abort();
    store.active = null;
    for (const entry of store.state.files) if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    releaseOutputs(store);
    patchCombine(store, IDLE);
  }, [store]);

  const run = useCallback(async () => {
    if (store.state.status === "working") return;
    const ready = store.state.files.filter((entry) => entry.status === "ready");
    const list = () => store.state.files.map((entry) => entry.id).join("|");
    const started = list();
    const controller = new AbortController();
    store.active = controller;
    const letGo = holdPage(controller.signal);
    // What the last run made stays until this one has something to put in its place.
    patchCombine(store, { status: "working", phase: "Working...", ratio: null, error: null });
    try {
      const result = await store.options.run(
        ready.map((entry) => entry.file),
        store.options.settings,
        (phase, ratio) => {
          if (!controller.signal.aborted) patchCombine(store, { phase, ratio });
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result.nothing) {
        patchCombine(store, { status: "error", phase: "Nothing to do", ratio: null, error: { message: result.nothing.message, hint: result.nothing.hint, retryable: false } });
      } else {
        releaseOutputs(store);
        patchCombine(store, { status: "done", phase: "Done", ratio: 1, outputs: materializeOutputs(result.outputs), stale: list() !== started, notes: result.notes ?? [] });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      patchCombine(store, { status: "error", phase: "Failed", ratio: null, error: toPlainFailure(error) });
    } finally {
      letGo();
      if (store.active === controller) store.active = null;
    }
  }, [store]);

  const cancel = useCallback(() => {
    store.active?.abort();
    store.active = null;
    patchCombine(store, { status: "idle", phase: "", ratio: null });
  }, [store]);

  return { ...state, addFiles, removeFile, moveFile, clear, run, cancel };
}
