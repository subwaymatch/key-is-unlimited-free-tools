import Link from "next/link";

import { allOfCategory, CATEGORY_PAGE_LIST, categoryPath } from "@/lib/categories";
import type { ToolCategory } from "@/lib/tools";

import { CategoryArt } from "./CategoryArt";
import styles from "./CategoryLinks.module.css";

/** A link to each category page, or to all of them but one. */
export function CategoryLinks({ except }: { except?: ToolCategory }) {
  return (
    <ul className={styles.list}>
      {CATEGORY_PAGE_LIST.filter((page) => page.category !== except).map(({ category }) => (
        <li key={category}>
          <Link href={categoryPath(category)} className={styles.link}>
            <CategoryArt category={category} className={styles.art} />
            {allOfCategory(category)}
          </Link>
        </li>
      ))}
    </ul>
  );
}
