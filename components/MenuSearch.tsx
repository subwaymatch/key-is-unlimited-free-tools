"use client";

import { Search } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";

import { liveToolsInDisplayOrder, toolPath } from "@/lib/tools";
import { searchable, searchTools } from "@/lib/toolSearch";

import { ToolIcon } from "./ToolIcon";
import { HoverLink } from "./ui/HoverLink";
import styles from "./SiteHeader.module.css";

const SHOWN = 8;

/** A search box over the menu's links, which it replaces with what it finds. */
export function MenuSearch({ onLeave, children }: { onLeave: () => void; children: ReactNode }) {
  const [query, setQuery] = useState("");
  const tools = useMemo(() => liveToolsInDisplayOrder().map(searchable), []);
  const results = useMemo(() => searchTools(tools, query), [tools, query]);
  const list = useRef<HTMLUListElement | null>(null);
  const found = (results?.slugs ?? []).slice(0, SHOWN).map((slug) => tools.find((entry) => entry.tool.slug === slug)!.tool);

  return (
    <>
      <form
        role="search"
        className={styles.search}
        onSubmit={(event) => {
          event.preventDefault();
          list.current?.querySelector("a")?.click();
        }}
      >
        <Search aria-hidden="true" size={15} strokeWidth={2} className={styles.searchIcon} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          // The menu moves between its links on arrow keys and letters; in here they are typing.
          onKeyDown={(event) => event.key !== "Escape" && event.key !== "Tab" && event.stopPropagation()}
          aria-label="Search every tool"
          placeholder={`Search all ${tools.length} tools`}
          autoComplete="off"
          spellCheck={false}
          className={styles.searchInput}
        />
      </form>
      {results === null ? (
        children
      ) : (
        <div className={styles.results}>
          <p role="status" className={styles.resultsNote}>
            {found.length === 0
              ? "No tool matches that."
              : `${results.readAs ? `Showing "${results.readAs}". ` : results.exact ? "" : "The closest there are. "}Enter opens the first${results.slugs.length > found.length ? `; ${results.slugs.length - found.length} more on the home page` : ""}.`}
          </p>
          <ul ref={list} className={styles.resultsList}>
            {found.map((tool) => (
              <li key={tool.slug}>
                <HoverLink href={toolPath(tool)} className={styles.link} onClick={onLeave}>
                  <ToolIcon name={tool.icon} className={styles.linkIcon} />
                  {tool.name}
                </HoverLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
