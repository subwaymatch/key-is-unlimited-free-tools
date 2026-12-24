"use client";

import { ArrowRight, Search, X } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { allOfCategory, CATEGORY_PAGES, categoryPath } from "@/lib/categories";
import {
  CATEGORY_BLURBS,
  CATEGORY_LABELS,
  liveToolsByCategory,
  type ToolCategory,
  type ToolMeta,
} from "@/lib/tools";
import { searchable, searchTools } from "@/lib/toolSearch";

import { CategoryArt } from "./CategoryArt";
import { ToolCard } from "./ToolCard";
import styles from "./ToolIndex.module.css";

interface ToolIndexProps {
  /** The hero's words, rendered above the search. */
  hero: ReactNode;
  /** The fine print under the search. */
  note?: ReactNode;
}

/**
 * The index of every live tool, with a search box over it.
 *
 * A hundred tools is more than anyone scans. Typing filters them as the
 * letters land, hides the categories left empty, and says how many are left;
 * the section links jump to a category when nothing is typed. The list is in
 * the server-rendered HTML in full, so a crawler and a visitor without
 * JavaScript get the whole catalogue either way. On a phone the stylesheet
 * shows the most wanted of each category and a link to the page with the
 * rest, until something is typed: in full it was twenty screens.
 */
export function ToolIndex({ hero, note }: ToolIndexProps) {
  const groups = useMemo(() => liveToolsByCategory(), []);
  const everyTool = useMemo(() => groups.flatMap((group) => group.tools).map(searchable), [groups]);
  const total = groups.reduce((sum, group) => sum + group.tools.length, 0);

  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const results = useMemo(() => searchTools(everyTool, deferred), [everyTool, deferred]);
  const searching = results !== null;

  const visible = groups.map((group) => ({
    category: group.category,
    tools: results ? group.tools.filter((tool) => results.slugs.has(tool.slug)) : group.tools,
  }));
  const shown = visible.reduce((sum, group) => sum + group.tools.length, 0);

  /*
   * "/" focuses the search from anywhere on the page, the way it does on
   * most sites with one search box, unless something else is being typed in.
   */
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const searchId = useId();

  return (
    <>
      <section>
        <div className={styles.heroInner}>
          {hero}

          <div className={styles.search}>
            <label htmlFor={searchId} className="visually-hidden">
              Search tools
            </label>
            <Search aria-hidden="true" size={18} strokeWidth={2} className={styles.searchIcon} />
            <input
              ref={inputRef}
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${total} tools: compress video, merge pdf, mp3...`}
              autoComplete="off"
              spellCheck={false}
              className={styles.searchInput}
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className={styles.searchClear}
              >
                <X aria-hidden="true" size={16} strokeWidth={2} />
              </button>
            ) : (
              <kbd aria-hidden="true" className={styles.searchKey}>
                /
              </kbd>
            )}
          </div>

          <p role="status" aria-live="polite" className={styles.count}>
            {searching
              ? shown === 0
                ? "No tool matches that."
                : results.exact
                  ? `${shown} of ${total} ${shown === 1 ? "tools matches" : "tools match"}.`
                  : `No tool matches every word. ${shown === 1 ? "This is" : `These ${shown} are`} the closest.`
              : note}
          </p>
        </div>
      </section>

      <nav aria-label="Categories" className={styles.chips}>
        {visible.map((group) => (
          <a
            key={group.category}
            href={`#${group.category}`}
            className={styles.chip}
            data-empty={group.tools.length === 0 ? "" : undefined}
          >
            <span className={styles.chipDot} aria-hidden="true" />
            {CATEGORY_LABELS[group.category]}
            <span className={styles.chipCount}>{group.tools.length}</span>
          </a>
        ))}
      </nav>

      {shown === 0 && (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>Nothing here matches &quot;{deferred.trim()}&quot;.</p>
          <p className={styles.emptyHint}>
            Try a format such as mp4 or pdf, a verb such as compress or merge, or clear the search
            and browse by category.
          </p>
          <button type="button" onClick={() => setQuery("")} className={styles.emptyButton}>
            Clear the search
          </button>
        </div>
      )}

      {visible.map(
        (group) =>
          group.tools.length > 0 && (
            <CategorySection key={group.category} category={group.category} tools={group.tools} searching={searching} />
          ),
      )}
    </>
  );
}

interface CategorySectionProps {
  category: ToolCategory;
  tools: ToolMeta[];
  searching: boolean;
}

function CategorySection({ category, tools, searching }: CategorySectionProps) {
  const { popular } = CATEGORY_PAGES[category];
  return (
    <section id={category} className={styles.group} aria-labelledby={`${category}-title`}>
      <header className={styles.groupHead}>
        <CategoryArt category={category} className={styles.art} />
        <h2 id={`${category}-title`} className={styles.groupTitle}>
          <Link href={categoryPath(category)} className={styles.groupLink}>
            {CATEGORY_LABELS[category]}
          </Link>
          <span className={styles.groupCount}>{tools.length}</span>
        </h2>
        <p className={styles.groupBlurb}>{CATEGORY_BLURBS[category]}</p>
      </header>
      <ul className={styles.grid}>
        {tools.map((tool) => (
          <li key={tool.slug} className={searching || popular.includes(tool.slug) ? undefined : styles.rest}>
            <ToolCard tool={tool} />
          </li>
        ))}
      </ul>
      {!searching && tools.length > popular.length && (
        <Link href={categoryPath(category)} className={styles.all}>
          {allOfCategory(category)}
          <ArrowRight aria-hidden="true" size={14} strokeWidth={2} />
        </Link>
      )}
    </section>
  );
}
