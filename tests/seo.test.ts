import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { CATEGORY_PAGE_LIST, categoryJsonLd, categoryMetadata, categoryTools, popularTools, toolBreadcrumbs } from "@/lib/categories";
import { CONVERSIONS, conversionJsonLd, conversionMetadata, conversionsOf } from "@/lib/conversions";
import { HOME_DESCRIPTION, HOME_TITLE, MAX_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { liveTools, relatedTools, toolMetadata, toolPath } from "@/lib/tools";
import { TOOL_TITLES } from "@/lib/toolTitles";

/** About where a result page cuts a title off, the site's name included. */
const MAX_TITLE = 60;

const pages = [
  { path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION },
  ...CATEGORY_PAGE_LIST.map((page) => ({ path: `/${page.slug}`, title: page.title, description: String(categoryMetadata(page).description) })),
  ...liveTools().map((tool) => ({ path: toolPath(tool), title: String(toolMetadata(tool.slug).title), description: String(toolMetadata(tool.slug).description) })),
  ...CONVERSIONS.map(({ slug }) => ({ path: `/${slug}`, title: String(conversionMetadata(slug).title), description: String(conversionMetadata(slug).description) })),
];

describe("what a search result shows", () => {
  it("has a title written for every live tool, and none for a tool that is gone", () => {
    expect(Object.keys(TOOL_TITLES).sort()).toEqual(liveTools().map((tool) => tool.slug).sort());
  });

  it("never cuts a title or a description short", () => {
    for (const { path, title, description } of pages) {
      expect(`${title} | ${SITE_NAME}`.length, `${path}: ${title}`).toBeLessThanOrEqual(MAX_TITLE);
      expect(description.length, `${path}: ${description}`).toBeLessThanOrEqual(MAX_DESCRIPTION);
      expect(description.length, path).toBeGreaterThan(60);
    }
  });

  it("says something different for every page", () => {
    expect(new Set(pages.map((page) => page.title.toLowerCase())).size).toBe(pages.length);
    expect(new Set(pages.map((page) => page.description)).size).toBe(pages.length);
  });

  it("gives every page its own address and share picture", () => {
    for (const tool of liveTools()) {
      const { alternates, openGraph, twitter } = toolMetadata(tool.slug);
      expect(alternates?.canonical).toBe(`/${tool.slug}`);
      expect(JSON.stringify(openGraph?.images)).toContain(`/og/${tool.slug}.png`);
      expect(twitter).toMatchObject({ card: "summary_large_image" });
    }
  });
});

describe("the category pages", () => {
  it("hold every live tool between them, each once", () => {
    expect(CATEGORY_PAGE_LIST.flatMap((page) => categoryTools(page.category)).map((tool) => tool.slug).sort()).toEqual(liveTools().map((tool) => tool.slug).sort());
  });

  it("list as popular only tools of their own", () => {
    for (const { category, popular } of CATEGORY_PAGE_LIST) {
      expect(new Set(popular).size, category).toBe(popular.length);
      for (const tool of popularTools(category)) expect(tool.category, tool.slug).toBe(category);
    }
  });

  it("do not take a tool's address", () => {
    for (const { slug } of CATEGORY_PAGE_LIST) expect(existsSync(resolve("app", slug)), slug).toBe(false);
  });

  it("describe themselves and the way to each tool", () => {
    const [collection] = categoryJsonLd(CATEGORY_PAGE_LIST[0]) as [{ mainEntity: { itemListElement: unknown[] } }];
    expect(collection.mainEntity.itemListElement).toHaveLength(categoryTools("video").length);
    const trail = toolBreadcrumbs("merge-pdf") as { itemListElement: { item: string }[] };
    expect(trail.itemListElement.map(({ item }) => item)).toEqual([SITE_URL, `${SITE_URL}/pdf-tools`, `${SITE_URL}/merge-pdf`]);
  });
});

describe("the pages for one conversion", () => {
  it("each have a page of their own, a live tool behind it, and something to say", () => {
    const live = new Set(liveTools().map((tool) => tool.slug));
    for (const { slug, tool, about, lead } of CONVERSIONS) {
      expect(live, slug).toContain(tool);
      expect(live, slug).not.toContain(slug);
      const source = readFileSync(resolve("app", slug, "page.tsx"), "utf8");
      expect(source, slug).toContain(`requireConversion("${slug}")`);
      expect(about.length, slug).toBeGreaterThanOrEqual(2);
      expect(lead.length, slug).toBeGreaterThan(60);
    }
    const answers = CONVERSIONS.flatMap((entry) => entry.about.map(({ answer }) => answer));
    expect(new Set(answers).size).toBe(answers.length);
  });

  it("are linked from their tool, and lead back through its category", () => {
    expect(conversionsOf("convert-image").map(({ slug }) => slug)).toContain("heic-to-jpg");
    const [application, trail] = conversionJsonLd("heic-to-jpg") as [{ name: string; url: string }, { itemListElement: { item: string }[] }];
    expect(application).toMatchObject({ name: "HEIC to JPG", url: `${SITE_URL}/heic-to-jpg` });
    expect(trail.itemListElement.map(({ item }) => item)).toEqual([SITE_URL, `${SITE_URL}/image-tools`, `${SITE_URL}/heic-to-jpg`]);
  });
});

describe("finding every page", () => {
  it("names the sitemap in robots.txt, and every page in the sitemap", () => {
    expect(robots().sitemap).toBe(`${SITE_URL}/sitemap.xml`);
    const listed = new Set(sitemap().map(({ url }) => url));
    for (const { path } of pages) expect(listed, path).toContain(path === "/" ? SITE_URL : `${SITE_URL}${path}`);
  });

  it("links to every tool from at least three others", () => {
    const links = new Map<string, number>();
    for (const tool of liveTools()) for (const { slug } of relatedTools(tool.slug)) links.set(slug, (links.get(slug) ?? 0) + 1);
    for (const { slug } of liveTools()) expect(links.get(slug) ?? 0, slug).toBeGreaterThanOrEqual(3);
  });

  it("redirects a guess to a page that exists, and never away from one", () => {
    const real = new Set([...pages.map((page) => page.path), "/privacy"]);
    const rules = readFileSync("public/_redirects", "utf8").split("\n").filter((line) => line.trim() && !line.startsWith("#")).map((line) => line.trim().split(/\s+/));
    expect(rules.length).toBeGreaterThan(50);
    expect(new Set(rules.map(([from]) => from)).size).toBe(rules.length);
    for (const [from, to, status] of rules) {
      expect(real, from).not.toContain(from);
      expect(real, `${from} goes to ${to}`).toContain(to);
      expect(status).toBe("301");
    }
  });
});
