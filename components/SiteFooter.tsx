
import { allOfCategory, CATEGORY_PAGE_LIST, categoryPath, popularTools } from "@/lib/categories";
import { PROMISE, PROMISE_QUALIFIER, SITE_NAME } from "@/lib/site";
import { CATEGORY_LABELS, liveTools, toolPath } from "@/lib/tools";

import { Logo } from "./Logo";
import { HoverLink } from "./ui/HoverLink";
import styles from "./SiteFooter.module.css";

/*
 * The way to every tool, as ordinary anchors in the server-rendered HTML:
 * the most wanted of each category, and the page with all of them.
 *
 * This is the list that does not depend on hydration: if the header menu ever
 * fails to open, or a crawler ignores JavaScript entirely, the whole catalogue
 * is still two steps away from every page. It used to be all of it, which was
 * seven screens of links at the end of every page on a phone.
 *
 * Navy in both colour schemes, so the page ends on something solid.
 */
export function SiteFooter() {
  const count = liveTools().length;

  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.top}>
          <div className={styles.brand}>
            <HoverLink href="/" className={styles.wordmark}>
              <Logo className={styles.mark} />
              {SITE_NAME}
            </HoverLink>
            <p className={styles.promise}>{PROMISE}</p>
            <p className={styles.qualifier}>{PROMISE_QUALIFIER}</p>
          </div>

          <nav aria-label="Tools by category" className={styles.groups}>
            {CATEGORY_PAGE_LIST.map(({ category }) => (
              <section key={category} className={styles.group}>
                <h2 className={styles.groupTitle}>{CATEGORY_LABELS[category]}</h2>
                <ul className={styles.list}>
                  {popularTools(category).map((tool) => (
                    <li key={tool.slug}>
                      <HoverLink href={toolPath(tool)} className={styles.link}>
                        {tool.name}
                      </HoverLink>
                    </li>
                  ))}
                  <li>
                    <HoverLink href={categoryPath(category)} className={styles.all}>
                      {allOfCategory(category)}
                    </HoverLink>
                  </li>
                </ul>
              </section>
            ))}
          </nav>
        </div>

        <div className={styles.bottom}>
          <p className={styles.privacy}>
            {SITE_NAME} runs entirely in your browser.{" "}
            <HoverLink href="/privacy" className={styles.privacyLink}>
              Privacy
            </HoverLink>
          </p>
          <p className={styles.count}>
            {count} tools, all free, no account.
          </p>
        </div>
      </div>
    </footer>
  );
}
