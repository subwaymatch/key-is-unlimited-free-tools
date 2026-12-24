"use client";

import { ChevronDown } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";

import { useResetSettings } from "@/lib/persist";
import { usePerFile, type PerFileFields } from "@/lib/perFile";

import { Button } from "./ui/Button";
import styles from "./ToolApp.module.css";

/** A field marked as wrong, or as still empty and needed. */
const BLOCKING = '[aria-invalid="true"], [data-needed]';
/** Failing that, the first thing in a panel that can be typed into, or a file chooser. */
const FIELD = 'textarea, input[type="text"], input[type="number"], input[type="password"], input[type="file"]';

/**
 * The state behind a settings panel: open or not, and what becomes of the
 * fields that were about one particular file once a drop has taken them.
 */
export function useSettingsPanel(key: string, defaultOpen: boolean, perFile?: PerFileFields) {
  const [open, setOpen] = useState(defaultOpen);
  const ref = useRef<HTMLDivElement | null>(null);
  const { filled, emptied, onAdded, restore } = usePerFile(key, perFile);

  /** Folds the panel out of the results' way, and empties what was for one file. */
  const settle = useCallback(() => {
    onAdded();
    setOpen(false);
  }, [onAdded]);

  /** Opens the panel at the field that is stopping the next file. */
  const reveal = useCallback(() => {
    setOpen(true);
    // The panel's fields exist once this has rendered.
    requestAnimationFrame(() => {
      const field = ref.current?.querySelector<HTMLElement>(BLOCKING) ?? ref.current?.querySelector<HTMLElement>(FIELD);
      field?.focus({ preventScroll: true });
      (field ?? ref.current)?.scrollIntoView({ block: "center" });
    });
  }, []);

  return { open, setOpen, ref, filled, emptied, settle, reveal, restore, perFile };
}

interface SettingsPanelProps {
  panel: ReturnType<typeof useSettingsPanel>;
  title: string;
  summary: string;
  /** Why the settings cannot start a job, or null when they can. */
  invalid: string | null;
  children: ReactNode;
  /** The rerun offer, under everything else. */
  footer?: ReactNode;
}

/** The disclosure row under the drop zone, and the settings that open beneath it. */
export function SettingsPanel({ panel, title, summary, invalid, children, footer }: SettingsPanelProps) {
  const { open, setOpen, ref, filled, emptied, reveal, restore, perFile } = panel;
  /*
   * What a page asks for before anything has been done on it is a step to
   * take, not a mistake, and it used to be the first thing on the page in
   * red. It stays a plain line, and anything it changes to once they are
   * typing is about what they typed.
   */
  const { changed, reset } = useResetSettings();
  const [touched, setTouched] = useState(false);
  const [firstStep, setFirstStep] = useState(invalid);
  if (!touched && firstStep !== invalid) setFirstStep(invalid);
  const waiting = invalid !== null && ((perFile !== undefined && !filled) || invalid === firstStep);

  return (
    <div className={styles.settings} ref={ref} onInput={() => setTouched(true)} onClickCapture={() => setTouched(true)}>
      <button type="button" onClick={() => setOpen((previous) => !previous)} aria-expanded={open} className={styles.settingsToggle}>
        <span className={styles.settingsTitle}>
          {title}
          <span className={styles.settingsSummary}>{summary}</span>
        </span>
        <ChevronDown aria-hidden="true" size={18} className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`} />
      </button>
      {open && (
        <div className={styles.settingsBody}>
          {children}
          {/* What was typed for one file is not a setting, and it empties itself. */}
          {changed && !emptied && !(perFile && filled) && (
            <p className={styles.settingsReset}>
              <Button onClick={reset}>Reset to defaults</Button>
            </p>
          )}
        </div>
      )}
      {emptied ? (
        <div role="status" className={styles.settingsNext}>
          <p className={styles.settingsNextText}>
            {perFile?.cleared} {invalid}
          </p>
          {invalid !== null && !open && <Button onClick={reveal}>Enter new</Button>}
          <Button onClick={restore} variant={invalid !== null && !open ? "ghost" : "secondary"}>
            Use the last entry again
          </Button>
        </div>
      ) : waiting ? (
        <p className={styles.settingsHint}>{invalid}</p>
      ) : (
        invalid && (
          <p role="alert" className={styles.settingsError}>
            {invalid}
          </p>
        )
      )}
      {footer}
    </div>
  );
}
