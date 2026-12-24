"use client";

import { useMemo, useState } from "react";

import { BLANK_DPI, BLANK_OPTIONS, describePages, inkShare, isBlank, type BlankSensitivity } from "@/lib/pdf/blank";
import { pagePixels } from "@/lib/pdf/extract";
import { PDF_ACCEPT, pdfBlob, pdfName, rejectNonPdf } from "@/lib/pdf/files";
import { describePdf, loadPdf, removePages } from "@/lib/pdf/pages";
import { closePdf, openPdf, pageSaysSomething, renderPage } from "@/lib/pdf/render";
import { storageKey, useStoredSettings } from "@/lib/persist";
import { PlainError, type PlainQueueOptions } from "@/lib/plainQueue";
import { requireTool } from "@/lib/tools";

import { PlainToolApp, type PlainSettings } from "../PlainToolApp";
import { RadioCards } from "../ui/RadioCards";
import styles from "../Settings.module.css";

const tool = requireTool("remove-blank-pages");

interface BlankSettings {
  sensitivity: BlankSensitivity;
}

function isBlankSettings(value: unknown): value is BlankSettings {
  return typeof value === "object" && value !== null && BLANK_OPTIONS.some((option) => option.id === (value as Partial<BlankSettings>).sensitivity);
}

/** The empty pages of a scan taken out. */
export function RemoveBlankPagesApp() {
  const [settings, setSettings] = useState<BlankSettings>({ sensitivity: "normal" });
  useStoredSettings(storageKey("settings", "remove-blank-pages"), settings, setSettings, isBlankSettings);

  const queue = useMemo<PlainQueueOptions<BlankSettings>>(
    () => ({
      key: "remove-blank-pages",
      settings,
      reject: rejectNonPdf,
      run: async (file, current, report, signal, answer) => {
        report("Opening...", null);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const source = await loadPdf(bytes);
        const count = source.getPageCount();
        const facts = [describePdf(source)];
        if (Array.isArray(answer)) {
          const blank = answer as number[];
          if (blank.length === count) throw new PlainError("That is every page of the PDF.", "There would be nothing left. Leave at least one page.", { retryable: true });
          report("Writing...", null);
          const out = await removePages(source, blank);
          return {
            facts,
            notes: [`${blank.length} ${blank.length === 1 ? "page" : "pages"} removed: ${describePages(blank)}.`],
            outputs: [{ label: "Without the blank pages", fileName: pdfName(file, "-no-blank-pages"), blob: pdfBlob(out), kind: "pdf", note: `${count - blank.length} ${count - blank.length === 1 ? "page" : "pages"} left of ${count}` }],
          };
        }
        const pictures: { index: number; label: string; picture: Blob }[] = [];
        const rendered = await openPdf(bytes.slice());
        try {
          for (let index = 0; index < count; index += 1) {
            if (signal.aborted) throw new PlainError("Cancelled.");
            report(`Looking at page ${index + 1} of ${count}...`, index / count);
            const pixels = await pagePixels(rendered, index, BLANK_DPI);
            if (!isBlank(inkShare(pixels.data, pixels.width, pixels.height), current.sensitivity)) continue;
            if (await pageSaysSomething(rendered, index)) continue;
            pictures.push({ index, label: `Page ${index + 1}`, picture: (await renderPage(rendered, index, BLANK_DPI, "image/png", null)).blob });
          }
        } finally {
          await closePdf(rendered);
        }
        if (pictures.length === 0) return { facts, outputs: [], nothing: { message: "No page in this PDF is blank.", hint: "Every page has something on it at this sensitivity. A looser one counts a page with only specks or a punch hole as blank; a page with text on it is never blank." } };
        return {
          facts,
          ask: {
            kind: "pages",
            message: pictures.length === 1 ? "1 page looks blank." : `${pictures.length} pages look blank.`,
            hint: "Click a page to keep it. Nothing is removed until you press the button.",
            pages: pictures,
            noun: "page",
            verb: "Remove",
          },
          outputs: [],
        };
      },
    }),
    [settings],
  );

  const toolSettings: PlainSettings = {
    title: "What counts as blank",
    summary: () => BLANK_OPTIONS.find((option) => option.id === settings.sensitivity)?.label.toLowerCase() ?? settings.sensitivity,
    render: () => (
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>A page is blank when it has</legend>
        <RadioCards aria-label="A page is blank when it has" value={settings.sensitivity} onValueChange={(sensitivity) => setSettings({ sensitivity: sensitivity as BlankSensitivity })} options={BLANK_OPTIONS.map((option) => ({ value: option.id, label: option.label, blurb: option.blurb }))} />
      </fieldset>
    ),
  };

  return (
    <PlainToolApp
      tool={tool}
      lead="Drop a scanned PDF and get it back without its blank pages: the backs of single-sided sheets a duplex scanner adds, the separator sheets, the empty page at the end. You see the pages found before any of them goes, and a page with text on it is never one of them."
      queue={queue}
      settings={toolSettings}
      busyLabel="Looking"
      dropZone={{ accept: PDF_ACCEPT, inputLabel: "Choose PDF files", headline: "Drop PDF files here", subhead: "You see the blank pages before they are removed" }}
      note="Every page is drawn small by PDF.js and the share of dark pixels counted: under the threshold chosen above, the page is shown to you as blank. A page with text that can be selected, a form field or a comment never is, however little ink it has. The pages that stay are copied as they are, nothing redrawn."
    />
  );
}
