"use client";

import { ArrowRight, ChevronUp, Copy, Download, DownloadCloud, Plus, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useState, type ReactNode, type SyntheticEvent } from "react";

import { archiveName, downloadAllAsZip } from "@/lib/download";
import { nextSubhead } from "@/lib/dropText";
import { formatBytes } from "@/lib/format-utils";
import { handTo, nextTools, useHandoff } from "@/lib/handoff";
import type { PerFileFields } from "@/lib/perFile";
import { needsRerun, usePlainQueue, type PlainJob, type PlainOutput, type PlainQueueOptions } from "@/lib/plainQueue";
import { requireTool, toolPath, type ToolMeta } from "@/lib/tools";

import { AskPanel } from "./AskPanel";
import { DropZone } from "./DropZone";
import { HeldFiles, useHeldFiles } from "./HeldFiles";
import { JobLists, useRevealNewest, type JobSummary } from "./JobLists";
import { ProgressBar } from "./ProgressBar";
import { RerunNotice } from "./RerunNotice";
import { SettingsPanel, useSettingsPanel } from "./SettingsPanel";
import { ToolFrame } from "./ToolFrame";
import type { ToolDropZone } from "./ToolApp";
import { Button } from "./ui/Button";
import styles from "./PlainToolApp.module.css";
import toolStyles from "./ToolApp.module.css";

export interface PlainSettings {
  title: string;
  summary: () => string;
  render: () => ReactNode;
  /** Why the settings cannot start a job, or null when they can. A file that arrives waits until they can. */
  invalid?: () => string | null;
  defaultOpen?: boolean;
  /** The fields that are about one file rather than a preference: emptied once a drop has used them. */
  perFile?: PerFileFields;
}

/** What a tool shows between a file arriving and the work starting. */
export interface BeforeStart {
  /** Hold every file until the button is pressed, not only one whose settings are missing. */
  always: boolean;
  /** The button, for what is about to happen: "Remove 3 pages". */
  action?: (files: readonly File[]) => string;
  /** The pages or the picture, to look at and choose from. */
  render?: (files: readonly File[]) => ReactNode;
}

export interface PlainToolAppProps<S> {
  tool: ToolMeta;
  lead: ReactNode;
  queue: PlainQueueOptions<S>;
  settings?: PlainSettings;
  dropZone?: ToolDropZone;
  /** A note for the fine print, for anything this tool has to say about its limits. */
  note?: ReactNode;
  /** Word for what a running file is doing: "Converting". */
  busyLabel?: string;
  before?: BeforeStart;
}

/** The fine print every no-engine tool ends with. */
export function PlainFootnote({ note }: { note?: ReactNode }) {
  return (
    <>
      {note && <p>{note}</p>}
      <p>This tool is plain JavaScript run by your browser, with no server behind it.</p>
    </>
  );
}

/** Saves several files as one archive, written by the site's own ZIP writer. */
export function downloadAll(outputs: readonly PlainOutput[], slug: string): Promise<void> {
  return downloadAllAsZip(
    outputs.map((output) => ({ fileName: output.fileName, blob: output.blob, url: output.url })),
    archiveName(slug),
  );
}

function copyText(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => {});
}

/**
 * How much of a text output the card shows.
 *
 * A data URI for a 165 KB photo is 220 KB of text, and putting it in the
 * page three times - the URI, the img tag, the CSS rule - is most of a
 * megabyte of DOM for something nobody reads. Copy and Download still hand
 * over every character.
 */
const MAX_SHOWN_TEXT = 320;

/** One finished output: a picture, a document, a file or a line of text. */
export function OutputRow({ output, from }: { output: PlainOutput; from?: string }) {
  const extension = output.fileName.split(".").pop() ?? "";
  const next = from === undefined ? [] : nextTools(output.kind, from);
  return (
    <li className={styles.row}>
      <div className={styles.rowLabel}>
        <span className={styles.formatName}>{output.label}</span>
        {output.kind !== "text" && <span className={styles.tag}>.{extension}</span>}
      </div>
      <div className={styles.rowState}>
        {output.kind !== "text" && <span className={styles.rowMeta}>{formatBytes(output.bytes)}</span>}
        {output.kind === "text" && output.text && (
          <Button onClick={() => copyText(output.text!)} aria-label={`Copy ${output.label}`}>
            <Copy aria-hidden="true" size={14} strokeWidth={2} />
            Copy
          </Button>
        )}
        <a href={output.url} download={output.fileName} className={styles.download} aria-label={`Download ${output.fileName}`}>
          <Download aria-hidden="true" size={14} strokeWidth={2} />
          Download
        </a>
      </div>
      {output.kind === "text" && output.text && (
        <div className={styles.textOutput}>
          <code className={styles.textValue}>{output.text.length > MAX_SHOWN_TEXT ? `${output.text.slice(0, MAX_SHOWN_TEXT)}...` : output.text}</code>
          {output.text.length > MAX_SHOWN_TEXT && (
            <p className={styles.rowNote}>
              The first {MAX_SHOWN_TEXT} characters of {output.text.length.toLocaleString("en")}. Copy takes the whole string, and so does the download.
            </p>
          )}
        </div>
      )}
      {output.note && <p className={output.note.startsWith("Matches") ? styles.match : output.note.startsWith("Does not match") ? styles.mismatch : styles.rowNote}>{output.note}</p>}
      {output.kind === "image" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={output.url} alt="" className={styles.preview} />
      )}
      {next.length > 0 && (
        <p className={styles.next}>
          <span className={styles.chipsLabel}>Use it in:</span>
          {next.map((slug) => (
            <ToolJump key={slug} slug={slug} files={() => [new File([output.blob], output.fileName, { type: output.blob.type })]} />
          ))}
        </p>
      )}
    </li>
  );
}

/** Takes away a thumbnail the browser cannot draw: a HEIC photo's, anywhere but Safari. */
export function hideBroken(event: SyntheticEvent<HTMLImageElement>): void {
  event.currentTarget.style.display = "none";
}

/** A link to another tool that takes these files along. */
export function ToolJump({ slug, files, label }: { slug: string; files: () => File[]; label?: string }) {
  return (
    <Link href={toolPath(requireTool(slug))} prefetch={false} onClick={() => handTo(slug, files())} className={styles.jump}>
      {label ?? requireTool(slug).name}
      <ArrowRight aria-hidden="true" size={13} strokeWidth={2} />
    </Link>
  );
}

/** A finished file on one line, or null while there is still something to watch. */
function summarizeJob(job: PlainJob): JobSummary | null {
  if (job.status === "queued" || job.status === "working" || job.status === "asking" || job.extras.length > 0) return null;
  const [first] = job.outputs;
  const bytes = job.outputs.reduce((total, output) => total + output.bytes, 0);
  return {
    name: job.file.name,
    thumbUrl: job.previewUrl,
    failed: job.status === "error",
    detail:
      job.status !== "done"
        ? (job.error?.message ?? "Nothing to do")
        : job.outputs.length === 0
          ? "Done"
          : job.outputs.length === 1
            ? `${first.label}, ${formatBytes(first.bytes)}`
            : `${job.outputs.length} results, ${formatBytes(bytes)}`,
    download: job.outputs.length === 1 ? { url: first.url, fileName: first.fileName } : undefined,
  };
}

function JobCard({
  job,
  busyLabel,
  alsoAs,
  from,
  onRemove,
  onRetry,
  onAnswer,
  onAgain,
  onAddExtra,
  onCollapse,
}: {
  job: PlainJob;
  busyLabel: string;
  alsoAs?: { label: string; options: readonly { id: string; label: string; blurb?: string }[] };
  /** The tool this is, whose results can be taken on to another. */
  from: string;
  onRemove: () => void;
  onRetry: () => void;
  onAnswer: (answer: unknown) => void;
  /** Back to choosing, for a tool that shows a file before it works on it. */
  onAgain?: () => void;
  onAddExtra: (formatId: string) => void;
  /** Back to one line, for a file from an earlier drop. */
  onCollapse?: () => void;
}) {
  const status =
    job.status === "done" ? "Done" : job.status === "error" ? "Failed" : job.status === "nothing" ? "Nothing to do" : job.status === "working" ? busyLabel : job.status === "asking" ? "Waiting for you" : "Waiting";
  const tone = job.status === "done" ? styles.statusDone : job.status === "error" ? styles.statusError : styles.statusIdle;
  const facts = job.facts.map((fact) => {
    const colon = fact.indexOf(": ");
    return colon > 0 ? { label: fact.slice(0, colon), value: fact.slice(colon + 2) } : { label: "", value: fact };
  });
  const plainFacts = facts.filter((fact) => fact.label === "").map((fact) => fact.value);
  const labelledFacts = facts.filter((fact) => fact.label !== "");

  return (
    <li className={styles.card}>
      <div className={styles.header}>
        <div className={styles.identity}>
          {job.previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={job.previewUrl} alt="" className={styles.thumb} onError={hideBroken} />
          )}
          <div className={styles.names}>
            <p className={styles.fileName} title={job.file.name}>
              {job.file.name}
            </p>
            <p className={styles.meta}>{[formatBytes(job.file.size), ...plainFacts].join(", ")}</p>
          </div>
        </div>
        <div className={styles.actions}>
          <span className={`${styles.status} ${tone}`}>{status}</span>
          {job.status === "error" && job.error?.retryable && (
            <Button onClick={onRetry}>
              <RotateCcw aria-hidden="true" size={13} strokeWidth={2} />
              Retry
            </Button>
          )}
          {onAgain && (job.status === "done" || job.status === "nothing") && (
            <Button onClick={onAgain} aria-label={`Choose again for ${job.file.name}`}>
              <RotateCcw aria-hidden="true" size={13} strokeWidth={2} />
              Choose again
            </Button>
          )}
          <Button onClick={onRemove} aria-label={`Remove ${job.file.name}`} variant="ghost">
            <X aria-hidden="true" size={13} strokeWidth={2} />
            Remove
          </Button>
          {onCollapse && (
            <Button onClick={onCollapse} aria-label={`Show less of ${job.file.name}`} aria-expanded title="Show less" variant="ghost">
              <ChevronUp aria-hidden="true" size={16} strokeWidth={2} />
            </Button>
          )}
        </div>
      </div>

      {job.status === "working" && (
        <div className={styles.progress}>
          <p className={styles.phase} aria-live="polite">
            {job.phase}
          </p>
          <ProgressBar ratio={job.ratio} label={`${busyLabel} ${job.file.name}`} />
        </div>
      )}

      {(job.status === "error" || job.status === "nothing") && job.error && (
        <div role={job.status === "error" ? "alert" : "status"} className={`${styles.alert} ${job.status === "nothing" ? styles.alertInfo : ""}`}>
          <p className={styles.alertMessage}>{job.error.message}</p>
          {job.error.hint && <p className={styles.alertHint}>{job.error.hint}</p>}
          {job.error.tool && (
            <p className={styles.next}>
              <ToolJump slug={job.error.tool} files={() => [job.file]} />
            </p>
          )}
        </div>
      )}

      {job.status === "asking" && job.ask && <AskPanel key={job.phase + job.ask.message} ask={job.ask} fileName={job.file.name} onAnswer={onAnswer} />}

      {labelledFacts.length > 0 && (
        <dl className={styles.facts}>
          {labelledFacts.map((fact, index) => (
            <div key={index} style={{ display: "contents" }}>
              <dt className={styles.factLabel}>{fact.label}</dt>
              <dd className={styles.factValue}>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {job.notes.map((note) => (
        <p key={note} className={styles.note}>
          {note}
        </p>
      ))}

      {job.outputs.length > 0 && (
        <ul className={styles.outputs}>
          {job.outputs.map((output) => (
            <OutputRow key={output.id} output={output} from={job.outputs.length === 1 ? from : undefined} />
          ))}
        </ul>
      )}

      {job.status === "done" && alsoAs && alsoAs.options.length > 0 && (
        <div className={styles.chips}>
          <span className={styles.chipsLabel}>{alsoAs.label}</span>
          {alsoAs.options.map((option) => (
            <Button key={option.id} onClick={() => onAddExtra(option.id)} title={option.blurb} className={styles.chip}>
              <Plus aria-hidden="true" size={13} strokeWidth={2} />
              {option.label}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}

/**
 * The page every no-engine tool is built from: a drop zone, a settings
 * panel, and a card per file with what came out of it.
 *
 * Everything a tool supplies is a function of one file and the settings;
 * the queue runs them one at a time and this shows the result.
 */
export function PlainToolApp<S>({ tool, lead, queue: options, settings, dropZone, note, busyLabel = "Working", before }: PlainToolAppProps<S>) {
  const { jobs, addFiles, addExtra, removeJob, retryJob, answerJob, rerunJobs, clearFinished, activeCount } = usePlainQueue(options);
  const panel = useSettingsPanel(tool.slug, settings?.defaultOpen ?? false, settings?.perFile);
  const { ref: filesRef, revealNext } = useRevealNewest(jobs.length);
  const invalid = settings?.invalid?.() ?? null;
  // Fields emptied after a drop are not a change of mind about that drop.
  const outdated = invalid || panel.emptied ? 0 : jobs.filter((job) => needsRerun(job, options.settings)).length;

  const { settle, reveal } = panel;
  const { files: held, hold, release, take } = useHeldFiles(tool.slug);
  const start = useCallback(
    (files: File[]) => {
      addFiles(files);
      settle();
      revealNext();
    },
    [addFiles, revealNext, settle],
  );
  const { reject } = options;
  const waits = invalid !== null || (before?.always ?? false);
  const handleFiles = useCallback(
    (files: File[]) => {
      if (!waits) {
        start(take(files));
        return;
      }
      // One this tool cannot open says so now, rather than after the settings have been filled in for it.
      const refused = files.filter((file) => reject?.(file));
      if (refused.length > 0) addFiles(refused);
      if (refused.length === files.length) return;
      hold(files.filter((file) => !refused.includes(file)));
      if (invalid !== null && !before?.render) reveal();
    },
    [addFiles, before?.render, hold, invalid, reject, reveal, start, take, waits],
  );
  useHandoff(tool.slug, handleFiles);

  const [packing, setPacking] = useState(false);
  const finished = jobs.filter((job) => job.status !== "queued" && job.status !== "working" && job.status !== "asking").length;
  const completed = jobs.flatMap((job) => job.outputs.filter((output) => output.kind !== "text"));

  return (
    <ToolFrame tool={tool} lead={lead} footer={<PlainFootnote note={note} />}>
      <DropZone
        onFiles={handleFiles}
        compact={jobs.length > 0 || held.length > 0}
        warmsEngine={false}
        {...dropZone}
        {...(settings && jobs.length + held.length > 0 ? { subhead: nextSubhead(waits) } : {})}
      />

      {settings && (
        <SettingsPanel
          panel={panel}
          title={settings.title}
          summary={settings.summary()}
          invalid={invalid}
          footer={<RerunNotice count={outdated} onRerun={rerunJobs} effect="A rerun works them again, and each card shows the new result in place of the old." />}
        >
          {settings.render()}
        </SettingsPanel>
      )}

      <HeldFiles files={held} reason={invalid} onStart={() => start(take())} onRelease={release} action={before?.action?.(held)}>
        {held.length > 0 && before?.render?.(held)}
      </HeldFiles>

      {jobs.length > 0 && (
        <section aria-label="Files" ref={filesRef}>
          <div className={toolStyles.queueHeader}>
            <h2 className={toolStyles.queueCount}>
              {jobs.length} {jobs.length === 1 ? "file" : "files"}
              {activeCount > 0 && (
                <span className={toolStyles.queueRemaining} aria-live="polite">
                  {activeCount} remaining
                </span>
              )}
            </h2>
            {finished > 0 && (
              <Button onClick={clearFinished} variant="ghost">
                Clear finished
              </Button>
            )}
          </div>
          <JobLists
            jobs={jobs}
            summarize={summarizeJob}
            onRemove={removeJob}
            renderCard={(job, onCollapse) => (
              <JobCard
                job={job}
                busyLabel={busyLabel}
                from={tool.variantOf ?? tool.slug}
                alsoAs={options.alsoAs ? { label: options.alsoAs.label, options: options.alsoAs.options(options.settings, job) } : undefined}
                onRemove={() => removeJob(job.id)}
                onRetry={() => retryJob(job.id)}
                onAnswer={(answer) => answerJob(job.id, answer)}
                onAgain={
                  before?.always
                    ? () => {
                        removeJob(job.id);
                        hold([job.file]);
                      }
                    : undefined
                }
                onAddExtra={(formatId) => addExtra(job.id, formatId)}
                onCollapse={onCollapse}
              />
            )}
          />
          {completed.length > 1 && (
            <div className={toolStyles.totalRow}>
              <p className={toolStyles.total}>
                {completed.length} files ready - {formatBytes(completed.reduce((total, output) => total + output.bytes, 0))} total
              </p>
              <Button
                disabled={packing}
                onClick={() => {
                  setPacking(true);
                  void downloadAll(completed, tool.slug).finally(() => setPacking(false));
                }}
              >
                <DownloadCloud aria-hidden="true" size={14} strokeWidth={2} />
                {packing ? "Packing..." : "Download all as a ZIP"}
              </Button>
            </div>
          )}
        </section>
      )}
    </ToolFrame>
  );
}
