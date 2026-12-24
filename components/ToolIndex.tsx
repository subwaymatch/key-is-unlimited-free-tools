"use client";

import { ArrowRight, Search, X } from "lucide-react";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { allOfCategory, CATEGORY_PAGES, categoryPath, HOME_POPULAR } from "@/lib/categories";
import {
  CATEGORY_BLURBS,
  CATEGORY_LABELS,
  liveToolsByCategory,
  requireTool,
  toolPath,
  type ToolCategory,
  type ToolMeta,
} from "@/lib/tools";
import { searchable, searchTools } from "@/lib/toolSearch";

import { CategoryArt } from "./CategoryArt";
import { ToolCard } from "./ToolCard";
import { ToolIcon } from "./ToolIcon";
import { HoverLink } from "./ui/HoverLink";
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
 * letters land into one list, the likeliest first, and Enter opens that one;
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

  const shown = results?.slugs.length ?? total;

  /** Opens the likeliest tool for what is in the box now, which the list may be a moment behind. */
  const listRef = useRef<HTMLUListElement | null>(null);
  const openFirst = () => {
    const slug = searchTools(everyTool, query)?.slugs[0];
    if (!slug) return;
    const path = toolPath(requireTool(slug));
    const link = listRef.current?.querySelector<HTMLAnchorElement>(`a[href="${path}"]`);
    if (link) link.click();
    else window.location.assign(path);
  };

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

          <form
            role="search"
            className={styles.search}
            onSubmit={(event) => {
              event.preventDefault();
              openFirst();
            }}
          >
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
          </form>

          <p role="status" aria-live="polite" className={styles.count}>
            {searching
              ? shown === 0
                ? "No tool matches that."
                : `${
                    results.readAs
                      ? `Showing ${shown} for "${results.readAs}".`
                      : results.exact
                        ? `${shown} of ${total} ${shown === 1 ? "tools matches" : "tools match"}.`
                        : `No tool matches every word. ${shown === 1 ? "This is" : `These ${shown} are`} the closest.`
                  } Enter opens the first.`
              : note}
          </p>
        </div>
      </section>

      {!searching && (
        <>
          <nav aria-label="Categories" className={styles.chips}>
            {groups.map((group) => (
              <a key={group.category} href={`#${group.category}`} className={styles.chip}>
                <CategoryArt category={group.category} className={styles.chipArt} />
                {CATEGORY_LABELS[group.category]}
                <span className={styles.chipCount}>{group.tools.length}</span>
              </a>
            ))}
          </nav>

          <section className={styles.popular} aria-labelledby="popular-title">
            <h2 id="popular-title" className={styles.popularTitle}>
              Popular
            </h2>
            <ul className={styles.popularList}>
              {HOME_POPULAR.map((slug) => {
                const tool = requireTool(slug);
                return (
                  <li key={slug}>
                    <HoverLink href={toolPath(tool)} className={styles.popularLink}>
                      <ToolIcon name={tool.icon} className={styles.popularIcon} />
                      {tool.name}
                    </HoverLink>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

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

      {/* What was searched for comes in one list, the likeliest first; the catalogue comes by category. */}
      {results ? (
        <ul ref={listRef} aria-label="Tools found" className={`${styles.grid} ${styles.found}`}>
          {results.slugs.map((slug) => (
            <li key={slug}>
              <ToolCard tool={requireTool(slug)} />
            </li>
          ))}
        </ul>
      ) : (
        groups.map((group) => <CategorySection key={group.category} category={group.category} tools={group.tools} />)
      )}
    </>
  );
}

interface CategorySectionProps {
  category: ToolCategory;
  tools: ToolMeta[];
}

function CategorySection({ category, tools }: CategorySectionProps) {
  const { popular } = CATEGORY_PAGES[category];
  return (
    <section id={category} className={styles.group} aria-labelledby={`${category}-title`}>
      <header className={styles.groupHead}>
        <CategoryArt category={category} className={styles.art} />
        <h2 id={`${category}-title`} className={styles.groupTitle}>
          <HoverLink href={categoryPath(category)} className={styles.groupLink}>
            {CATEGORY_LABELS[category]}
          </HoverLink>
          <span className={styles.groupCount}>{tools.length}</span>
        </h2>
        <p className={styles.groupBlurb}>{CATEGORY_BLURBS[category]}</p>
      </header>
      <ul className={styles.grid}>
        {tools.map((tool) => (
          <li key={tool.slug} className={popular.includes(tool.slug) ? undefined : styles.rest}>
            <ToolCard tool={tool} />
          </li>
        ))}
      </ul>
      {tools.length > popular.length && (
        <HoverLink href={categoryPath(category)} className={styles.all}>
          {allOfCategory(category)}
          <ArrowRight aria-hidden="true" size={14} strokeWidth={2} />
        </HoverLink>
      )}
    </section>
  );
}
