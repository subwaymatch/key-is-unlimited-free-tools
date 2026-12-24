// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { needsRerun, PlainError, resetPlainStores, sameSettings, useCombineQueue, usePlainQueue, type PlainResult } from "@/lib/plainQueue";

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);

interface Deferred {
  resolve: (value: PlainResult) => void;
  reject: (reason: unknown) => void;
  file: File;
  settings: unknown;
  signal: AbortSignal;
}

beforeEach(() => {
  let urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:${(urls += 1)}`);
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  resetPlainStores();
});

describe("the plain queue", () => {
  it("works files one at a time with the settings they were added under", async () => {
    const calls: Deferred[] = [];
    const run = vi.fn(
      (input: File, settings: unknown, _report: unknown, signal: AbortSignal) =>
        new Promise<PlainResult>((resolve, reject) => calls.push({ resolve, reject, file: input, settings, signal })),
    );
    const hook = renderHook(({ quality }: { quality: number }) => usePlainQueue({ key: "t", run, settings: { quality }, preview: true }), {
      initialProps: { quality: 80 },
    });
    act(() => hook.result.current.addFiles([file("a.png"), file("b.png")]));
    hook.rerender({ quality: 50 });
    act(() => hook.result.current.addFiles([file("c.png")]));
    expect(hook.result.current.jobs.map((job) => job.batch)).toEqual([1, 1, 2]);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(hook.result.current.jobs.map((job) => job.status)).toEqual(["working", "queued", "queued"]);
    expect(hook.result.current.jobs[0].previewUrl).toBe("blob:1");
    expect(calls[0].settings).toEqual({ quality: 80 });

    await act(async () => {
      calls[0].resolve({ outputs: [{ label: "PNG", fileName: "a.png", blob: new Blob([new Uint8Array(3)]), kind: "image", note: "1x1" }], facts: ["1x1"], notes: ["done"] });
    });
    await waitFor(() => expect(hook.result.current.jobs[0].status).toBe("done"));
    expect(hook.result.current.jobs[0].outputs[0]).toMatchObject({ label: "PNG", bytes: 3, url: "blob:4" });
    expect(hook.result.current.jobs[0].facts).toEqual(["1x1"]);

    await waitFor(() => expect(calls).toHaveLength(2));
    await act(async () => calls[1].reject(new PlainError("No good.", "Because.", { retryable: true })));
    await waitFor(() => expect(hook.result.current.jobs[1].status).toBe("error"));
    expect(hook.result.current.jobs[1].error).toEqual({ message: "No good.", hint: "Because.", retryable: true });

    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2].settings).toEqual({ quality: 50 });
    await act(async () => calls[2].resolve({ outputs: [], nothing: { message: "Nothing here." } }));
    await waitFor(() => expect(hook.result.current.jobs[2].status).toBe("nothing"));
    expect(hook.result.current.activeCount).toBe(0);

    // Retry re-runs the failed one with the settings it had.
    act(() => hook.result.current.retryJob(hook.result.current.jobs[1].id));
    await waitFor(() => expect(calls).toHaveLength(4));
    expect(calls[3].settings).toEqual({ quality: 80 });
    await act(async () => calls[3].resolve({ outputs: [] }));
    await waitFor(() => expect(hook.result.current.jobs[1].status).toBe("done"));

    act(() => hook.result.current.clearFinished());
    expect(hook.result.current.jobs).toHaveLength(0);
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it("adds one more output to a finished card, then forgets the request", async () => {
    const run = vi.fn(async () => ({ outputs: [{ label: "JPEG", fileName: "a.jpg", blob: new Blob([new Uint8Array(3)]), kind: "image" as const }] }));
    const alsoRun = vi.fn(async (_file: File, _settings: unknown, id: string) => [
      { label: id.toUpperCase(), fileName: `a.${id}`, blob: new Blob([new Uint8Array(5)]), kind: "image" as const },
    ]);
    const hook = renderHook(() =>
      usePlainQueue({
        key: "also",
        run,
        settings: { quality: 80 },
        alsoAs: {
          label: "Also as:",
          options: (_settings, job) => ["png", "webp"].filter((id) => !job.outputs.some((output) => output.label === id.toUpperCase())).map((id) => ({ id, label: id })),
          run: alsoRun,
        },
      }),
    );
    act(() => hook.result.current.addFiles([file("a.png")]));
    await waitFor(() => expect(hook.result.current.jobs[0].status).toBe("done"));

    act(() => hook.result.current.addExtra(hook.result.current.jobs[0].id, "webp"));
    await waitFor(() => expect(hook.result.current.jobs[0].outputs).toHaveLength(2));
    // The settings the job was added under, not whatever the panel says now.
    expect(alsoRun).toHaveBeenCalledWith(expect.any(File), { quality: 80 }, "webp", expect.any(Function), expect.any(AbortSignal));
    expect(hook.result.current.jobs[0].outputs[1]).toMatchObject({ label: "WEBP", bytes: 5 });
    expect(hook.result.current.jobs[0].extras).toEqual([]);
    expect(hook.result.current.jobs[0].status).toBe("done");
    expect(hook.result.current.activeCount).toBe(0);
    // The source is read again, not re-run: one call to the main runner.
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("keeps the finished outputs when one more of them fails", async () => {
    const run = vi.fn(async () => ({ outputs: [{ label: "JPEG", fileName: "a.jpg", blob: new Blob([new Uint8Array(3)]), kind: "image" as const }] }));
    const hook = renderHook(() =>
      usePlainQueue({
        key: "also-bad",
        run,
        settings: {},
        alsoAs: {
          label: "Also as:",
          options: () => [{ id: "webp", label: "WebP" }],
          run: async () => {
            throw new PlainError("This browser cannot write WebP.");
          },
        },
      }),
    );
    act(() => hook.result.current.addFiles([file("a.png")]));
    await waitFor(() => expect(hook.result.current.jobs[0].status).toBe("done"));
    act(() => hook.result.current.addExtra(hook.result.current.jobs[0].id, "webp"));
    await waitFor(() => expect(hook.result.current.jobs[0].notes).toHaveLength(1));
    expect(hook.result.current.jobs[0].notes[0]).toBe("This browser cannot write WebP.");
    expect(hook.result.current.jobs[0].outputs).toHaveLength(1);
    expect(hook.result.current.jobs[0].status).toBe("done");
    expect(hook.result.current.jobs[0].extras).toEqual([]);
  });

  it("refuses what the tool rejects, and aborts a job that is removed while working", async () => {
    const calls: Deferred[] = [];
    const run = vi.fn(
      (input: File, settings: unknown, _report: unknown, signal: AbortSignal) =>
        new Promise<PlainResult>((resolve, reject) => calls.push({ resolve, reject, file: input, settings, signal })),
    );
    const hook = renderHook(() =>
      usePlainQueue({ key: "u", run, settings: {}, reject: (candidate) => (candidate.name.endsWith(".txt") ? { message: "Not a picture.", hint: "Nope." } : null) }),
    );
    act(() => hook.result.current.addFiles([file("notes.txt"), file("a.png")]));
    expect(hook.result.current.jobs[0].status).toBe("error");
    expect(hook.result.current.jobs[0].error?.message).toBe("Not a picture.");
    await waitFor(() => expect(calls).toHaveLength(1));
    act(() => hook.result.current.removeJob(hook.result.current.jobs[1].id));
    expect(calls[0].signal.aborted).toBe(true);
    expect(hook.result.current.jobs).toHaveLength(1);
  });
});

describe("rerunning with new settings", () => {
  it("compares settings by value, and anything that is not plain data by identity", () => {
    const logo = file("logo.png");
    expect(sameSettings({ rule: { kind: "longest", pixels: 1024 }, mime: "same" }, { rule: { kind: "longest", pixels: 1024 }, mime: "same" })).toBe(true);
    expect(sameSettings({ rule: { kind: "longest", pixels: 1024 } }, { rule: { kind: "longest", pixels: 2048 } })).toBe(false);
    expect(sameSettings({ formats: ["gpx", "kml"] }, { formats: ["gpx"] })).toBe(false);
    expect(sameSettings({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameSettings({}, {})).toBe(true);
    expect(sameSettings({ logo }, { logo })).toBe(true);
    expect(sameSettings({ logo }, { logo: file("logo.png") })).toBe(false);
  });

  it("works files again under the settings as they stand, leaving the running and the refused alone", async () => {
    const calls: Deferred[] = [];
    const run = vi.fn(
      (input: File, settings: unknown, _report: unknown, signal: AbortSignal) =>
        new Promise<PlainResult>((resolve, reject) => calls.push({ resolve, reject, file: input, settings, signal })),
    );
    const picture = { label: "PNG", fileName: "a.png", blob: new Blob([new Uint8Array(3)]), kind: "image" as const };
    const hook = renderHook(
      ({ pixels }: { pixels: number }) =>
        usePlainQueue({ key: "rerun", run, settings: { pixels }, reject: (candidate) => (candidate.name.endsWith(".txt") ? { message: "Not a picture.", hint: "Nope." } : null) }),
      { initialProps: { pixels: 1024 } },
    );
    const outdated = () => hook.result.current.jobs.filter((job) => needsRerun(job, { pixels: 2048 })).map((job) => job.file.name);

    act(() => hook.result.current.addFiles([file("a.png"), file("b.png"), file("notes.txt")]));
    await waitFor(() => expect(calls).toHaveLength(1));
    hook.rerender({ pixels: 2048 });
    // The running one finishes on what it started with, and a refusal is
    // about the file, so only the one still waiting is out of date.
    expect(outdated()).toEqual(["b.png"]);
    act(() => hook.result.current.rerunJobs());
    expect(hook.result.current.jobs[1]).toMatchObject({ status: "queued", settings: { pixels: 2048 } });

    await act(async () => calls[0].resolve({ outputs: [picture] }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].settings).toEqual({ pixels: 2048 });
    expect(outdated()).toEqual(["a.png"]);
    await act(async () => calls[1].resolve({ outputs: [picture] }));
    await waitFor(() => expect(hook.result.current.jobs[1].status).toBe("done"));

    const stale = hook.result.current.jobs[0].outputs[0].url;
    act(() => hook.result.current.rerunJobs());
    // Straight back to work: nothing else is waiting.
    expect(hook.result.current.jobs[0]).toMatchObject({ status: "working", outputs: [], settings: { pixels: 2048 } });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(stale);
    expect(hook.result.current.jobs[2]).toMatchObject({ status: "error", error: { message: "Not a picture." } });

    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2].file.name).toBe("a.png");
    expect(calls[2].settings).toEqual({ pixels: 2048 });
    await act(async () => calls[2].resolve({ outputs: [picture] }));
    await waitFor(() => expect(hook.result.current.jobs[0].status).toBe("done"));
    expect(hook.result.current.jobs[0].outputs).toHaveLength(1);
    expect(outdated()).toEqual([]);

    // Nothing out of date: nothing runs.
    act(() => hook.result.current.rerunJobs());
    expect(run).toHaveBeenCalledTimes(3);
  });
});

describe("the combine queue", () => {
  it("reads files as they arrive, keeps their order, and runs them as one job", async () => {
    const run = vi.fn(async (files: File[]) => ({ outputs: [{ label: "PDF", fileName: "merged.pdf", blob: new Blob([new Uint8Array(files.length)]), kind: "pdf" as const }] }));
    const inspect = vi.fn(async (candidate: File) => ({ facts: [`${candidate.size} bytes`] }));
    const hook = renderHook(() => useCombineQueue({ key: "c", run, settings: {}, inspect }));
    act(() => hook.result.current.addFiles([file("a.pdf", 1), file("b.pdf", 2)]));
    await waitFor(() => expect(hook.result.current.files.every((entry) => entry.status === "ready")).toBe(true));
    expect(hook.result.current.files.map((entry) => entry.facts[0])).toEqual(["1 bytes", "2 bytes"]);

    act(() => hook.result.current.moveFile(hook.result.current.files[1].id, -1));
    expect(hook.result.current.files.map((entry) => entry.file.name)).toEqual(["b.pdf", "a.pdf"]);
    act(() => hook.result.current.moveFile(hook.result.current.files[0].id, -1));
    expect(hook.result.current.files.map((entry) => entry.file.name)).toEqual(["b.pdf", "a.pdf"]);

    await act(async () => hook.result.current.run());
    expect(run).toHaveBeenCalledWith([hook.result.current.files[0].file, hook.result.current.files[1].file], {}, expect.any(Function), expect.any(AbortSignal));
    expect(hook.result.current.status).toBe("done");
    expect(hook.result.current.outputs[0]).toMatchObject({ fileName: "merged.pdf", bytes: 2 });

    expect(hook.result.current.stale).toBe(false);

    // A change to the list keeps the output, marked as being from before it.
    act(() => hook.result.current.removeFile(hook.result.current.files[0].id));
    expect(hook.result.current.status).toBe("idle");
    expect(hook.result.current.outputs).toHaveLength(1);
    expect(hook.result.current.stale).toBe(true);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    // The next run puts its own in place of it.
    const before = hook.result.current.outputs[0].url;
    await act(async () => hook.result.current.run());
    expect(hook.result.current.outputs).toHaveLength(1);
    expect(hook.result.current.outputs[0].bytes).toBe(1);
    expect(hook.result.current.stale).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(before);

    act(() => hook.result.current.clear());
    expect(hook.result.current.files).toHaveLength(0);
    expect(hook.result.current.outputs).toHaveLength(0);
  });

  it("keeps the last output when the run meant to replace it fails or is cancelled", async () => {
    let fail = false;
    let hang = false;
    const run = vi.fn(async (_files: File[], _settings: unknown, _report: unknown, signal: AbortSignal) => {
      if (fail) throw new PlainError("Broke.");
      if (hang) await new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("", "AbortError"))));
      return { outputs: [{ label: "PDF", fileName: "merged.pdf", blob: new Blob(["x"]), kind: "pdf" as const }] };
    });
    const hook = renderHook(() => useCombineQueue({ key: "keep", run, settings: {} }));
    act(() => hook.result.current.addFiles([file("a.pdf"), file("b.pdf")]));
    await act(async () => hook.result.current.run());
    act(() => hook.result.current.addFiles([file("c.pdf")]));

    fail = true;
    await act(async () => hook.result.current.run());
    expect(hook.result.current.status).toBe("error");
    expect(hook.result.current.outputs).toHaveLength(1);
    expect(hook.result.current.stale).toBe(true);

    fail = false;
    hang = true;
    act(() => void hook.result.current.run());
    expect(hook.result.current.status).toBe("working");
    await act(async () => hook.result.current.cancel());
    expect(hook.result.current.status).toBe("idle");
    expect(hook.result.current.outputs).toHaveLength(1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("keeps showing the run when a file is added during it", async () => {
    let finish!: (value: PlainResult) => void;
    const run = vi.fn(() => new Promise<PlainResult>((resolve) => (finish = resolve)));
    const hook = renderHook(() => useCombineQueue({ key: "during", run, settings: {} }));
    act(() => hook.result.current.addFiles([file("a.pdf"), file("b.pdf")]));
    act(() => void hook.result.current.run());
    await waitFor(() => expect(hook.result.current.status).toBe("working"));
    act(() => hook.result.current.addFiles([file("c.pdf")]));
    expect(hook.result.current.status).toBe("working");
    await act(async () => finish({ outputs: [{ label: "Out", fileName: "out.pdf", blob: new Blob(["x"]), kind: "file" }] }));
    await waitFor(() => expect(hook.result.current.status).not.toBe("working"));
  });

  it("asks before the page is closed on a run, and not after", async () => {
    const asks = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    let finish!: (value: PlainResult) => void;
    const hook = renderHook(() => useCombineQueue({ key: "unload", run: () => new Promise<PlainResult>((resolve) => (finish = resolve)), settings: {} }));
    act(() => hook.result.current.addFiles([file("a.pdf")]));
    expect(asks()).toBe(false);
    act(() => void hook.result.current.run());
    await waitFor(() => expect(hook.result.current.status).toBe("working"));
    expect(asks()).toBe(true);
    await act(async () => finish({ outputs: [] }));
    await waitFor(() => expect(asks()).toBe(false));
  });

  it("never shows a programming error as the reason", async () => {
    const hook = renderHook(() => useCombineQueue({ key: "raw", settings: {}, run: async () => { throw new TypeError("Cannot read properties of undefined (reading 'x')"); } }));
    act(() => hook.result.current.addFiles([file("a.pdf")]));
    await act(async () => hook.result.current.run());
    expect(JSON.stringify(hook.result.current.error)).not.toMatch(/properties of undefined/);
  });

  it("reports a failed run on the whole job", async () => {
    const run = vi.fn(async () => {
      throw new PlainError("Broke.", "Why.");
    });
    const hook = renderHook(() => useCombineQueue({ key: "d", run, settings: {} }));
    act(() => hook.result.current.addFiles([file("a.pdf")]));
    await act(async () => hook.result.current.run());
    expect(hook.result.current.status).toBe("error");
    expect(hook.result.current.error).toEqual({ message: "Broke.", hint: "Why.", retryable: false });
  });
});
