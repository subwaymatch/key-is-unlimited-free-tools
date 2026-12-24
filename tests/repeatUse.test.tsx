// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

import { PlainToolApp } from "@/components/PlainToolApp";
import { nextBatch, splitBatches } from "@/lib/batches";
import { nextHeadline, nextSubhead } from "@/lib/dropText";
import { perFileFields, resetPerFile, usePerFile } from "@/lib/perFile";
import { resetPlainStores, type PlainResult } from "@/lib/plainQueue";
import { requireTool } from "@/lib/tools";

describe("batches", () => {
  const job = (id: string, batch: number) => ({ id, batch });

  it("numbers each drop after the ones still on the page", () => {
    expect(nextBatch([])).toBe(1);
    expect(nextBatch([job("a", 1), job("b", 4)])).toBe(5);
  });

  it("puts the latest drop first in its own order, and the rest newest first", () => {
    const { latest, earlier } = splitBatches([job("a", 1), job("b", 1), job("c", 2), job("d", 3), job("e", 3)]);
    expect(latest.map((entry) => entry.id)).toEqual(["d", "e"]);
    expect(earlier.map((entry) => entry.id)).toEqual(["c", "a", "b"]);
    expect(splitBatches([])).toEqual({ latest: [], earlier: [] });
  });
});

describe("the drop zone's words for the next file", () => {
  it.each([
    ["Drop image files here", "Add another picture"],
    ["Drop PDF files here", "Add another PDF file"],
    ["Drop CSV or TSV files here", "Add another CSV or TSV file"],
    ["Drop files here", "Add another file"],
    ["Drop any files here", "Add another file"],
    ["Drop any file here", "Add another file"],
    ["Drop files or ZIPs here", "Add another file"],
    ["Drop GIFs here", "Add another GIF"],
    ["Drop a portrait here", "Add another portrait"],
    ["Drop pictures with QR codes here", "Add another picture"],
    ["Drop two PDFs here", "Drop two PDFs here"],
    ["Something else entirely", "Add another file"],
  ])("%s -> %s", (from, to) => {
    expect(nextHeadline(from)).toBe(to);
  });

  it("says whether the settings are ready", () => {
    expect(nextSubhead(false)).toMatch(/Starts right away/);
    expect(nextSubhead(true)).toMatch(/waits below/);
  });
});

describe("settings for one file", () => {
  afterEach(() => resetPerFile());

  it("empties them after a drop, and can put them back once", () => {
    const hook = renderHook(() => {
      const [value, set] = useState("");
      return { value, set, ...usePerFile("t", perFileFields({ value, blank: "", set, cleared: "Cleared." })) };
    });
    expect(hook.result.current).toMatchObject({ filled: false, emptied: false });
    act(() => hook.result.current.set("3"));
    expect(hook.result.current.filled).toBe(true);
    act(() => hook.result.current.onAdded());
    expect(hook.result.current).toMatchObject({ value: "", filled: false, emptied: true });
    act(() => hook.result.current.restore());
    expect(hook.result.current).toMatchObject({ value: "3", filled: true, emptied: false });
    // A drop with nothing typed leaves nothing to put back.
    act(() => hook.result.current.set(""));
    act(() => hook.result.current.onAdded());
    expect(hook.result.current.emptied).toBe(false);
  });
});

/** A page in the shape of the page removers: a list that has to be typed, one result per file. */
function Page({ run }: { run: (file: File, settings: { pages: string }) => Promise<PlainResult> }) {
  const [pages, setPages] = useState("");
  return (
    <PlainToolApp
      tool={requireTool("delete-pdf-pages")}
      lead="Lead"
      note="Note"
      queue={{ key: "repeat", settings: { pages }, run }}
      settings={{
        title: "Pages",
        defaultOpen: true,
        invalid: () => (pages === "" ? "Type the pages first." : null),
        summary: () => pages || "none yet",
        perFile: perFileFields({ value: pages, blank: "", set: setPages, cleared: "The page list was cleared." }),
        render: () => <input aria-label="Pages" type="text" value={pages} onChange={(event) => setPages(event.target.value)} />,
      }}
      dropZone={{ headline: "Drop PDF files here", inputLabel: "Choose PDF files" }}
    />
  );
}

describe("using one tool several times", () => {
  beforeEach(() => {
    let urls = 0;
    URL.createObjectURL = vi.fn(() => `blob:${(urls += 1)}`);
    URL.revokeObjectURL = vi.fn();
    window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    resetPlainStores();
    resetPerFile();
  });

  const type = (value: string) => fireEvent.change(screen.getByLabelText("Pages"), { target: { value } });
  const drop = (name: string) => fireEvent.change(screen.getByLabelText("Choose PDF files"), { target: { files: [new File(["x"], name)] } });

  it("clears the page list, asks for a new one, and shows the newest file first", async () => {
    const run = vi.fn(async (file: File, settings: { pages: string }): Promise<PlainResult> => ({
      outputs: [{ label: `Without ${settings.pages}`, fileName: `out-${file.name}`, blob: new Blob(["x"]), kind: "pdf" }],
    }));
    render(<Page run={run} />);
    // Nothing typed yet is a step, not an error.
    expect(screen.getByText("Type the pages first.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    type("3");
    drop("one.pdf");
    await waitFor(() => expect(screen.getByText("Without 3")).toBeTruthy());
    expect(run.mock.calls[0][1]).toEqual({ pages: "3" });
    expect(screen.getByText("Add another PDF file")).toBeTruthy();
    expect(screen.getByText(/The page list was cleared\./)).toBeTruthy();
    // Emptying the field is not a change of settings for the finished file.
    expect(screen.queryByText(/before the settings changed/)).toBeNull();

    // A second file cannot go in on the first one's pages: it waits for its own.
    drop("two.pdf");
    expect(run).toHaveBeenCalledTimes(1);
    const waiting = screen.getByLabelText("Files ready to start");
    expect(within(waiting).getByText("two.pdf")).toBeTruthy();
    expect(within(waiting).getByRole("button", { name: "Start" }).getAttribute("aria-disabled") ?? within(waiting).getByRole("button", { name: "Start" }).hasAttribute("disabled")).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText("Pages")).toBeTruthy());

    type("5");
    fireEvent.click(within(waiting).getByRole("button", { name: "Start" }));
    expect(screen.queryByLabelText("Files ready to start")).toBeNull();
    await waitFor(() => expect(screen.getByText("Without 5")).toBeTruthy());
    expect(run.mock.calls[1][1]).toEqual({ pages: "5" });

    const names = within(screen.getByLabelText("Files")).getAllByText(/^(one|two)\.pdf$/).map((node) => node.textContent);
    expect(names).toEqual(["two.pdf", "one.pdf"]);
    expect(screen.getByRole("heading", { name: "Earlier" })).toBeTruthy();
    const row = screen.getByTitle("Show everything for one.pdf");
    expect(row.textContent).toContain("Without 3, 1 B");
    expect(screen.getByLabelText("Download out-one.pdf").getAttribute("href")).toBe("blob:1");

    // The line opens into the card again, and folds back.
    fireEvent.click(row);
    expect(screen.queryByTitle("Show everything for one.pdf")).toBeNull();
    fireEvent.click(screen.getByLabelText("Show less of one.pdf"));
    expect(screen.getByTitle("Show everything for one.pdf")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Remove one.pdf"));
    expect(screen.queryByText("Earlier")).toBeNull();
  });
});
