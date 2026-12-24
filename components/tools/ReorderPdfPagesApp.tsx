"use client";

import { useMemo, useState } from "react";

import { PDF_ACCEPT, pdfBlob, pdfName, rejectNonPdf } from "@/lib/pdf/files";
import { describePdf, isIdentityOrder, loadPdf, pagesInOrder, reversedOrder, typedOrder } from "@/lib/pdf/pages";
import { pageIndices, parsePageRanges, rangeMarks, rangeSyntaxProblem, toggledRanges } from "@/lib/pdf/ranges";
import { perFileFields } from "@/lib/perFile";
import { storageKey, useStoredSettings } from "@/lib/persist";
import { PlainError, type PlainQueueOptions } from "@/lib/plainQueue";
import { requireTool } from "@/lib/tools";

import { PagePicker } from "../PagePicker";
import { PlainToolApp, type PlainSettings } from "../PlainToolApp";
import { RadioCards } from "../ui/RadioCards";
import styles from "../Settings.module.css";

const tool = requireTool("reorder-pdf-pages");

type OrderMode = "reverse" | "typed";

interface OrderSettings {
  mode: OrderMode;
  order: string;
}

function isOrderSettings(value: unknown): value is OrderSettings {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<OrderSettings>;
  return (candidate.mode === "reverse" || candidate.mode === "typed") && typeof candidate.order === "string";
}

const MODE_OPTIONS = [
  { value: "reverse", label: "Reverse the pages", blurb: "Last page first: a scan fed in backwards" },
  { value: "typed", label: "The order I choose", blurb: "Clicked, or typed as 3, 1, 2: the pages named go first, the rest follow" },
];

/** Pages put in another order. */
export function ReorderPdfPagesApp() {
  const [settings, setSettings] = useState<OrderSettings>({ mode: "reverse", order: "" });
  useStoredSettings(storageKey("settings", "reorder-pdf-pages"), settings, setSettings, isOrderSettings);

  const empty = settings.mode === "typed" && settings.order.trim() === "";
  const unreadable = settings.mode === "typed" ? rangeSyntaxProblem(settings.order) : null;

  const queue = useMemo<PlainQueueOptions<OrderSettings>>(
    () => ({
      key: "reorder-pdf-pages",
      settings,
      reject: rejectNonPdf,
      run: async (file, current, report) => {
        report("Reading...", null);
        const document = await loadPdf(new Uint8Array(await file.arrayBuffer()));
        const count = document.getPageCount();
        const facts = [describePdf(document)];
        const notes: string[] = [];
        let order: number[];
        if (current.mode === "reverse") {
          order = reversedOrder(count);
        } else {
          const parsed = parsePageRanges(current.order, count);
          if (parsed.ranges.length === 0) {
            throw new PlainError("No pages could be read from the order.", parsed.problems.join(" ") || "Type pages or ranges such as 3, 1, 2 in the panel.");
          }
          notes.push(...parsed.problems);
          const typed = typedOrder(count, pageIndices(parsed.ranges));
          order = typed.order;
          if (typed.appended > 0) notes.push(`The ${typed.appended} ${typed.appended === 1 ? "page" : "pages"} not named ${typed.appended === 1 ? "follows" : "follow"} in ${typed.appended === 1 ? "its" : "their"} own order.`);
        }
        if (isIdentityOrder(order)) {
          return { facts, notes, outputs: [], nothing: { message: "That is the order the pages are already in.", hint: count === 1 ? "A one-page document has only one order." : "Nothing would move." } };
        }
        report("Writing...", null);
        const bytes = await pagesInOrder(document, order);
        return {
          facts,
          notes,
          outputs: [{ label: current.mode === "reverse" ? "Reversed" : "Reordered", fileName: pdfName(file, current.mode === "reverse" ? "-reversed" : "-reordered"), blob: pdfBlob(bytes), kind: "pdf", note: `Pages now run ${order.slice(0, 8).map((index) => index + 1).join(", ")}${order.length > 8 ? ", ..." : ""}` }],
        };
      },
    }),
    [settings],
  );

  const toolSettings: PlainSettings = {
    title: "New order",
    defaultOpen: true,
    perFile: perFileFields({ value: settings.mode === "typed" ? settings.order : "", blank: "", set: (order) => setSettings((previous) => ({ ...previous, order })), cleared: "The order was cleared for the next PDF." }),
    invalid: () => (empty ? "Click the pages in the order they should come, or type it here." : unreadable),
    summary: () => (settings.mode === "reverse" ? "reversed" : settings.order.trim() || "no order yet"),
    render: () => (
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Order</legend>
        <RadioCards aria-label="Order" value={settings.mode} onValueChange={(mode) => setSettings((previous) => ({ ...previous, mode: mode as OrderMode }))} options={MODE_OPTIONS} columns={2} />
        {settings.mode === "typed" && (
          <div className={styles.panel}>
            <label>
              <span className={styles.fieldLabel}>Pages, in the order they should come</span>
              <input type="text" value={settings.order} placeholder="3, 1, 2" data-needed={empty || undefined} aria-invalid={!empty && unreadable !== null} onChange={(event) => setSettings((previous) => ({ ...previous, order: event.target.value }))} className={styles.input} style={{ width: "20rem" }} />
            </label>
            <p className={styles.panelNote}>Pages are numbered from 1; ranges such as 5-8 work too. Pages you do not name follow, in their own order, so &quot;7&quot; alone moves page 7 to the front.</p>
          </div>
        )}
      </fieldset>
    ),
  };

  return (
    <PlainToolApp
      tool={tool}
      lead="Drop a PDF and get its pages back in another order: reversed, for a scan that went through backwards, or in the order you click them, with the pages you leave out following in their own. Nothing is re-drawn."
      before={{
        always: true,
        action: () => (settings.mode === "reverse" ? "Reverse the pages" : "Reorder the pages"),
        render: (files) => (
          <PagePicker
            file={files[0]}
            hint={
              settings.mode === "reverse"
                ? "The number on each page is the place it moves to. Click a page to choose an order of your own, starting with it."
                : `Click the pages in the order they should come. The ones you leave out follow.${files.length > 1 ? ` These are the pages of ${files[0].name}; the others get the same order.` : ""}`
            }
            marks={(count) => (settings.mode === "reverse" ? (index) => String(count - index) : rangeMarks(settings.order, count))}
            onToggle={(index, count) => setSettings((previous) => ({ mode: "typed", order: toggledRanges(previous.mode === "typed" ? previous.order : "", index, count, true) }))}
          />
        ),
      }}
      queue={queue}
      settings={toolSettings}
      busyLabel="Reordering"
      dropZone={{ accept: PDF_ACCEPT, inputLabel: "Choose PDF files", headline: "Drop PDF files here", subhead: "Then choose the new order" }}
      note="The pages are copied with their fonts, images and links, and the document keeps its title and author; bookmarks do not carry over, since they point at page numbers that have just changed. A page named twice comes out once, and a page past the end is skipped with a note."
    />
  );
}
