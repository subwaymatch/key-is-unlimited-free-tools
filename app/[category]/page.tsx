import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CategoryArt } from "@/components/CategoryArt";
import { CategoryLinks } from "@/components/CategoryLinks";
import { ToolCard } from "@/components/ToolCard";
import { CATEGORY_PAGE_LIST, categoryJsonLd, categoryMetadata, categoryTools, type CategoryPage } from "@/lib/categories";

import { HoverLink } from "@/components/ui/HoverLink";
import styles from "./page.module.css";

interface PageProps {
  params: Promise<{ category: string }>;
}

/** The seven pages below and nothing else: any other address is a 404. */
export const dynamicParams = false;

export function generateStaticParams() {
  return CATEGORY_PAGE_LIST.map((page) => ({ category: page.slug }));
}

async function pageOf({ params }: PageProps): Promise<CategoryPage> {
  const { category } = await params;
  return CATEGORY_PAGE_LIST.find((page) => page.slug === category) ?? notFound();
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  return categoryMetadata(await pageOf(props));
}

/** Every tool of one category, on a page that can be linked to and found. */
export default async function Page(props: PageProps) {
  const page = await pageOf(props);

  return (
    <main className={styles.page}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(categoryJsonLd(page)) }} />
      <header className={styles.header}>
        <nav aria-label="Breadcrumb" className={styles.crumbs}>
          <HoverLink href="/" className={styles.crumb}>
            All tools
          </HoverLink>
          <ChevronRight aria-hidden="true" size={14} strokeWidth={2} className={styles.crumbSep} />
          <span aria-current="page">{page.name}</span>
        </nav>
        <div className={styles.titleRow}>
          <CategoryArt category={page.category} className={styles.art} />
          <h1 className={styles.title}>{page.name}</h1>
        </div>
        <p className={styles.intro}>{page.intro}</p>
      </header>

      <ul className={styles.grid}>
        {categoryTools(page.category).map((tool) => (
          <li key={tool.slug}>
            <ToolCard tool={tool} />
          </li>
        ))}
      </ul>

      <section className={styles.others} aria-labelledby="other-categories">
        <h2 id="other-categories" className={styles.othersTitle}>
          Other tools
        </h2>
        <CategoryLinks except={page.category} />
      </section>
    </main>
  );
}
