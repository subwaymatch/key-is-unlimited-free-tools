import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

/*
 * Everything may be crawled, and here is the list of it.
 *
 * Cloudflare's managed robots.txt, which says what may be used to train a
 * model, is put in front of this one when it is switched on for the zone; it
 * does not name the sitemap, so this has to.
 */
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
