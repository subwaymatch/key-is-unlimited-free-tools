"use client";

import { NavigationMenu } from "@base-ui/react/navigation-menu";
import { ChevronDown, LayoutGrid, ShieldCheck } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { allOfCategory, CATEGORY_PAGE_LIST, categoryPath, popularTools } from "@/lib/categories";
import { SITE_NAME } from "@/lib/site";
import { CATEGORY_LABELS, toolPath } from "@/lib/tools";

import { CategoryArt } from "./CategoryArt";
import { Logo } from "./Logo";
import { MenuSearch } from "./MenuSearch";
import { ToolIcon } from "./ToolIcon";
import { HoverLink } from "./ui/HoverLink";
import styles from "./SiteHeader.module.css";

/*
 * Wordmark, an "All tools" menu grouped by category, and the promise in three
 * words at the far end. The tool being used is named by the breadcrumb and
 * the title right under this, so not here as well.
 *
 * The plain row of links this replaced wrapped to three lines once the
 * catalogue passed a dozen tools, which spent the top of every page on
 * navigation before the tool began. The menu that replaced it listed every
 * tool in turn until it, too, was more than a screen: three categories were
 * below the fold of a scrolling box nobody knew scrolled. So it holds the
 * tools most people want and a link to the page with the rest, all seven
 * categories in sight at once, under a search box that looks through the lot. It is only rendered when it opens; the footer
 * carries the same links as plain anchors in the HTML.
 *
 * It is a client component for one reason: the current tool should look
 * current in the menu.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState<string | null>(null);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <HoverLink href="/" className={styles.wordmark}>
          <Logo className={styles.mark} />
          <span className={styles.name}>{SITE_NAME}</span>
        </HoverLink>

        <nav aria-label="Tools" className={styles.nav}>
          <NavigationMenu.Root className={styles.menu} value={open} onValueChange={(value) => setOpen(value as string | null)}>
            <NavigationMenu.List className={styles.list}>
              <NavigationMenu.Item value="tools">
                <NavigationMenu.Trigger className={styles.trigger}>
                  <LayoutGrid aria-hidden="true" size={15} strokeWidth={2} />
                  All tools
                  <NavigationMenu.Icon className={styles.icon}>
                    <ChevronDown aria-hidden="true" size={15} strokeWidth={2} />
                  </NavigationMenu.Icon>
                </NavigationMenu.Trigger>
                <NavigationMenu.Content className={styles.content}>
                  <MenuSearch onLeave={() => setOpen(null)}>
                    {CATEGORY_PAGE_LIST.map(({ category }) => (
                      <div key={category} className={styles.group}>
                        <p className={styles.groupTitle}>{CATEGORY_LABELS[category]}</p>
                        <ul className={styles.groupList}>
                          {popularTools(category).map((tool) => {
                            const path = toolPath(tool);
                            return (
                              <li key={tool.slug} className={styles.popular}>
                                <NavigationMenu.Link
                                  render={<HoverLink href={path} />}
                                  active={pathname === path}
                                  className={styles.link}
                                >
                                  <ToolIcon name={tool.icon} className={styles.linkIcon} />
                                  {tool.name}
                                </NavigationMenu.Link>
                              </li>
                            );
                          })}
                          <li>
                            <NavigationMenu.Link
                              render={<HoverLink href={categoryPath(category)} />}
                              active={pathname === categoryPath(category)}
                              className={`${styles.link} ${styles.all}`}
                            >
                              <CategoryArt category={category} className={styles.allArt} />
                              {allOfCategory(category)}
                            </NavigationMenu.Link>
                          </li>
                        </ul>
                      </div>
                    ))}
                  </MenuSearch>
                </NavigationMenu.Content>
              </NavigationMenu.Item>
            </NavigationMenu.List>

            <NavigationMenu.Portal>
              <NavigationMenu.Positioner
                sideOffset={10}
                align="start"
                collisionPadding={16}
                className={styles.positioner}
              >
                <NavigationMenu.Popup className={styles.popup}>
                  <NavigationMenu.Viewport className={styles.viewport} />
                </NavigationMenu.Popup>
              </NavigationMenu.Positioner>
            </NavigationMenu.Portal>
          </NavigationMenu.Root>
        </nav>

        <span className={styles.spacer} />

        {/*
         * The promise, where the eye lands last on every page. The header is
         * the one part of the site a visitor sees before they know what the
         * site is, so this is the first thing it says about itself.
         */}
        <span className={styles.badge}>
          <ShieldCheck aria-hidden="true" size={15} strokeWidth={2} />
          Nothing is uploaded
        </span>
      </div>
    </header>
  );
}
