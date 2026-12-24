// @vitest-environment jsdom
/** What the tool pages have in common: files that wait, questions on a card, files carried to another tool, paste. */
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

import { resetHeldFiles, useHeldFiles } from "@/components/HeldFiles";
import { PlainToolApp, type PlainToolAppProps } from "@/components/PlainToolApp";
import { handTo, nextTools, takeHandoff } from "@/lib/handoff";
import { resetPlainStores, type PlainQueueOptions, type PlainResult } from "@/lib/plainQueue";
import { requireTool } from "@/lib/tools";
import { heicPhoto } from "./heicFixture";

const pdf = (name: string) => new File(["x"], name, { type: "application/pdf", lastModified: 1 });
const out = (name: string): PlainResult => ({ outputs: [{ label: "Out", fileName: name, blob: new Blob(["x"]), kind: "pdf" }] });

beforeEach(() => {
  let urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:${(urls += 1)}`);
  URL.revokeObjectURL = vi.fn();
  window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  resetPlainStores();
  resetHeldFiles();
  takeHandoff("");
});

function Tool({ queue, ...rest }: { queue: PlainQueueOptions<object> } & Partial<PlainToolAppProps<object>>) {
  return <PlainToolApp tool={requireTool("merge-pdf")} lead="Lead" note="Note" queue={queue} dropZone={{ headline: "Drop PDF files here", inputLabel: "Choose PDF files" }} {...rest} />;
}
const drop = (...files: File[]) => fireEvent.change(screen.getByLabelText("Choose PDF files"), { target: { files } });

describe("files that wait", () => {
  it("are kept, once each, until they are taken", () => {
    const hook = renderHook(() => useHeldFiles("held"));
    act(() => hook.result.current.hold([pdf("a.pdf"), pdf("b.pdf")]));
    act(() => hook.result.current.hold([pdf("a.pdf")]));
    expect(hook.result.current.files.map((file) => file.name)).toEqual(["b.pdf", "a.pdf"]);
    // Leaving the page and coming back finds them.
    hook.unmount();
    const again = renderHook(() => useHeldFiles("held"));
    expect(again.result.current.files).toHaveLength(2);
    let taken: File[] = [];
    act(() => (taken = again.result.current.take([pdf("b.pdf"), pdf("c.pdf")])));
    expect(taken.map((file) => file.name)).toEqual(["a.pdf", "b.pdf", "c.pdf"]);
    expect(again.result.current.files).toEqual([]);
  });

  it("start with the settings as they are then, not as they were when dropped", async () => {
    const run = vi.fn(async (file: File) => out(`out-${file.name}`));
    function Page() {
      const [word, setWord] = useState("");
      return (
        <Tool
          queue={{ key: "waits", settings: { word }, run, reject: (file) => (file.name.endsWith(".pdf") ? null : { message: "Not a PDF.", hint: "Drop a PDF.", retryable: false }) }}
          settings={{ title: "Word", defaultOpen: true, invalid: () => (word ? null : "Type a word first."), summary: () => word, render: () => <input aria-label="Word" value={word} onChange={(event) => setWord(event.target.value)} /> }}
        />
      );
    }
    render(<Page />);
    drop(pdf("a.pdf"), new File(["x"], "notes.txt"));
    const waiting = screen.getByLabelText("Files ready to start");
    expect(within(waiting).getByText("a.pdf")).toBeTruthy();
    // One the tool cannot open is told so at once, with nothing to fill in for it.
    expect(within(waiting).queryByText("notes.txt")).toBeNull();
    expect(await screen.findByText("Not a PDF.")).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Word"), { target: { value: "yes" } });
    fireEvent.click(within(waiting).getByRole("button", { name: "Start" }));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect((run.mock.calls[0] as unknown[])[1]).toEqual({ word: "yes" });
  });

  it("wait on a tool that shows them first, whatever its settings", async () => {
    const run = vi.fn(async (file: File) => out(`out-${file.name}`));
    render(<Tool queue={{ key: "looks", settings: {}, run }} before={{ always: true, action: (files) => `Do ${files.length}`, render: (files) => <p>Looking at {files[0].name}</p> }} />);
    drop(pdf("a.pdf"));
    expect(screen.getByText("Looking at a.pdf")).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Do 1" }));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    // And again from its card, for another go at the same file.
    fireEvent.click(await screen.findByRole("button", { name: /Choose again/ }));
    expect(screen.getByText("Looking at a.pdf")).toBeTruthy();
  });
});

describe("a question on a file's card", () => {
  it("is answered there, and asked again until the answer will do", async () => {
    const run = vi.fn(async (_file: File, _settings: object, _report: unknown, _signal: unknown, answer?: unknown): Promise<PlainResult> => {
      if (answer === "right") return out("open.pdf");
      return { outputs: [], ask: { kind: "password", message: answer === undefined ? "It needs its password." : "Not that one.", action: "Unlock" } };
    });
    render(<Tool queue={{ key: "asks", settings: {}, run }} />);
    drop(pdf("locked.pdf"));
    const field = await screen.findByLabelText("Password of locked.pdf");
    expect((screen.getByRole("button", { name: "Unlock" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    expect(await screen.findByText("Not that one.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Password of locked.pdf"), { target: { value: "right" } });
    fireEvent.submit(screen.getByLabelText("Password of locked.pdf").closest("form")!);
    expect(await screen.findByRole("link", { name: "Download open.pdf" })).toBeTruthy();
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("lets a page be kept before the rest are removed", async () => {
    const answers: unknown[] = [];
    const run = async (_file: File, _settings: object, _report: unknown, _signal: unknown, answer?: unknown): Promise<PlainResult> => {
      if (answer !== undefined) {
        answers.push(answer);
        return out("less.pdf");
      }
      const picture = new Blob(["p"]);
      return { outputs: [], ask: { kind: "pages", message: "2 pages look blank.", pages: [{ index: 1, label: "Page 2", picture }, { index: 3, label: "Page 4", picture }], noun: "page", verb: "Remove" } };
    };
    render(<Tool queue={{ key: "pages", settings: {}, run }} />);
    drop(pdf("scan.pdf"));
    await screen.findByRole("button", { name: "Remove 2 pages" });
    fireEvent.click(screen.getByRole("button", { name: "Page 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove 1 page" }));
    await waitFor(() => expect(answers).toEqual([[1]]));
  });
});

describe("a file carried to another tool", () => {
  it("is given to that tool once, and to no other", () => {
    const file = pdf("merged.pdf");
    handTo("compress-pdf", [file]);
    expect(takeHandoff("compress-pdf")).toEqual([file]);
    expect(takeHandoff("compress-pdf")).toEqual([]);
    handTo("compress-pdf", [file]);
    expect(takeHandoff("split-pdf")).toEqual([]);
    expect(takeHandoff("compress-pdf")).toEqual([]);
  });

  it("arrives as if it had been dropped", async () => {
    const run = vi.fn(async (file: File) => out(`out-${file.name}`));
    handTo("merge-pdf", [pdf("carried.pdf")]);
    render(<Tool queue={{ key: "carried", settings: {}, run }} />);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  });

  it("is offered only tools that exist, and never the one it came from", () => {
    for (const kind of ["pdf", "image"]) {
      const offered = nextTools(kind, "compress-pdf");
      expect(offered.length).toBeGreaterThan(1);
      expect(offered).not.toContain("compress-pdf");
      for (const slug of offered) expect(requireTool(slug).status).toBe("live");
    }
    expect(nextTools("file", "x")).toEqual([]);
  });
});

describe("pasting", () => {
  const paste = (files: File[], target: Element = document.body) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { files, items: [], types: files.length ? ["Files"] : ["text/plain"] } });
    act(() => void target.dispatchEvent(event));
  };

  it("takes a file like a drop, and leaves pasted text alone", async () => {
    const run = vi.fn(async (file: File) => out(`out-${file.name}`));
    render(<Tool queue={{ key: "paste", settings: {}, run }} />);
    paste([]);
    paste([new File(["x"], "image.png", { type: "image/png" })]);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(run.mock.calls[0][0].name).toBe("pasted-image.png");
  });
});

describe("knowing a HEIC photo", () => {
  it("goes by the bytes, and leaves AVIF to the browser", async () => {
    const { isHeic } = await import("@/lib/images/heic");
    const photo = heicPhoto();
    expect(isHeic(photo.subarray(0, 32))).toBe(true);
    const avif = photo.slice(0, 32);
    avif.set([0x61, 0x76, 0x69, 0x66], 8);
    expect(isHeic(avif)).toBe(false);
    expect(isHeic(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(false);
  });
});
