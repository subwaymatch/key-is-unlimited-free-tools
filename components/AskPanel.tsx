"use client";

import { useState } from "react";

import type { ShownAsk } from "@/lib/plainQueue";

import { PageGrid } from "./PageGrid";
import { Button } from "./ui/Button";
import settingsStyles from "./Settings.module.css";
import styles from "./AskPanel.module.css";

interface AskPanelProps {
  ask: ShownAsk;
  fileName: string;
  onAnswer: (answer: unknown) => void;
}

function PasswordAsk({ ask, fileName, onAnswer }: AskPanelProps & { ask: Extract<ShownAsk, { kind: "password" }> }) {
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  return (
    <form
      className={styles.row}
      onSubmit={(event) => {
        event.preventDefault();
        if (password !== "") onAnswer(password);
      }}
    >
      <input
        type={shown ? "text" : "password"}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        aria-label={`Password of ${fileName}`}
        placeholder="Password"
        autoComplete="off"
        spellCheck={false}
        // The question has just been put, and this is the only thing that answers it.
        autoFocus
        className={settingsStyles.input}
        style={{ width: "14rem" }}
      />
      <Button onClick={() => setShown((previous) => !previous)} variant="ghost" aria-pressed={shown}>
        {shown ? "Hide" : "Show"}
      </Button>
      <Button type="submit" variant="primary" size="md" disabled={password === ""}>
        {ask.action}
      </Button>
    </form>
  );
}

function PagesAsk({ ask, onAnswer }: AskPanelProps & { ask: Extract<ShownAsk, { kind: "pages" }> }) {
  const [chosen, setChosen] = useState<ReadonlySet<number>>(() => new Set(ask.pages.map((page) => page.index)));
  const toggle = (index: number) =>
    setChosen((previous) => {
      const next = new Set(previous);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  return (
    <>
      <PageGrid aria-label={ask.message} pages={ask.pages.map((page, at) => ({ index: page.index, label: page.label, url: ask.urls[at] }))} mark={(index) => (chosen.has(index) ? ask.verb : null)} onToggle={toggle} />
      <div className={styles.row}>
        <Button onClick={() => onAnswer([...chosen].sort((a, b) => a - b))} variant="primary" size="md" disabled={chosen.size === 0}>
          {ask.verb} {chosen.size} {chosen.size === 1 ? ask.noun : `${ask.noun}s`}
        </Button>
      </div>
    </>
  );
}

/** Something only the visitor can say, asked on the file's own card. */
export function AskPanel(props: AskPanelProps) {
  const { ask } = props;
  return (
    <div className={styles.ask} role="group" aria-label={ask.message}>
      <p className={styles.message} role="status">
        {ask.message}
      </p>
      {ask.hint && <p className={styles.hint}>{ask.hint}</p>}
      {ask.kind === "password" ? <PasswordAsk {...props} ask={ask} /> : <PagesAsk {...props} ask={ask} />}
    </div>
  );
}
