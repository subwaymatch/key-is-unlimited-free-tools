import type { Metadata } from "next";

import { CategoryLinks } from "@/components/CategoryLinks";
import { ToolCard } from "@/components/ToolCard";
import { CATEGORY_PAGE_LIST, popularTools } from "@/lib/categories";

import styles from "./not-found.module.css";

export const metadata: Metadata = {
  title: "Page not found",
};

/*
 * A 404 that is worth landing on.
 *
 * The default Next.js page says "This page could not be found." under the
 * homepage's own title, which is both a dead end and a duplicate title in
 * search results. Someone who mistyped a URL is one click from what they came
 * for, so the page is every category and the tools most people want.
 *
 * Common aliases (/compress, /gif, /mp4, ...) never get here at all: they are
 * redirected by public/_redirects before the request reaches an asset.
 */
export default function NotFound() {
  const tools = CATEGORY_PAGE_LIST.flatMap((page) => popularTools(page.category));

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p className={styles.code}>404</p>
        <h1 className={styles.title}>There is no page at that address.</h1>
        <p className={styles.lead}>
          It may have been a typo, or a link that was never right. Every tool is one of these
          pages away, and the ones people use most are below them.
        </p>
      </header>

      <div className={styles.categories}>
        <CategoryLinks />
      </div>

      <ul className={styles.list}>
        {tools.map((tool) => (
          <li key={tool.slug}>
            <ToolCard tool={tool} />
          </li>
        ))}
      </ul>
    </main>
  );
}
