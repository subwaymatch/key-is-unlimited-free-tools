import type { MetadataRoute } from "next";

import { CATEGORY_PAGE_LIST } from "@/lib/categories";
import { CONVERSIONS } from "@/lib/conversions";
import { SITE_URL } from "@/lib/site";
import { liveToolsInDisplayOrder, toolPath } from "@/lib/tools";

/*
 * Derived from the registry, so a new tool is listed the moment it goes live.
 * Planned tools are excluded along with everything else that does not render.
 */
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: "weekly", priority: 1 },
    ...CATEGORY_PAGE_LIST.map((page) => ({
      url: `${SITE_URL}/${page.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
    ...liveToolsInDisplayOrder().map((tool) => ({
      url: `${SITE_URL}${toolPath(tool)}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...CONVERSIONS.map(({ slug }) => ({ url: `${SITE_URL}/${slug}`, changeFrequency: "monthly" as const, priority: 0.8 })),
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly" as const, priority: 0.3 },
  ];
}
