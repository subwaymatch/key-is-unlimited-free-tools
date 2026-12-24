import type { ReactNode } from "react";

import { conversionJsonLd, conversionsOf, type Conversion } from "@/lib/conversions";
import { requireTool, toolPath } from "@/lib/tools";

import { RelatedTools } from "./RelatedTools";
import { HoverLink } from "./ui/HoverLink";
import styles from "./RelatedTools.module.css";
import pageStyles from "./ToolPage.module.css";

/** Links to the pages for single conversions this tool has, or to the others of them. */
export function ConversionLinks({ tool, except }: { tool: string; except?: string }) {
  const pages = conversionsOf(tool).filter(({ slug }) => slug !== except);
  if (pages.length === 0 && !except) return null;
  return (
    <section className={styles.section} aria-labelledby="conversions">
      <h2 id="conversions" className={styles.title}>
        {except ? (pages.length > 0 ? "Other conversions" : "Other formats") : "Common conversions"}
      </h2>
      <ul className={styles.names}>
        {pages.map(({ slug, name }) => (
          <li key={slug}>
            <HoverLink href={`/${slug}`}>{name}</HoverLink>
          </li>
        ))}
        {except && (
          <li>
            <HoverLink href={toolPath(requireTool(tool))}>{requireTool(tool).name}: every format</HoverLink>
          </li>
        )}
      </ul>
    </section>
  );
}

/** The page of one conversion: the tool, what there is to know about that pair, and where else to go. */
export function ConversionPage({ conversion, children }: { conversion: Conversion; children: ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(conversionJsonLd(conversion.slug)) }} />
      {children}
      <div className={pageStyles.below}>
        <section className={styles.section} aria-labelledby="about-conversion">
          <h2 id="about-conversion" className={styles.title}>
            About {conversion.name}
          </h2>
          <dl className={styles.about}>
            {conversion.about.map(({ question, answer }) => [<dt key={question}>{question}</dt>, <dd key={answer}>{answer}</dd>])}
          </dl>
        </section>
        <ConversionLinks tool={conversion.tool} except={conversion.slug} />
        <RelatedTools slug={conversion.tool} />
      </div>
    </>
  );
}
