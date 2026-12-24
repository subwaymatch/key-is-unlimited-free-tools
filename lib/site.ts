import type { Metadata } from "next";

/** Canonical origin, used for metadata and the sitemap. */
export const SITE_URL = "https://key.is";

export const SITE_NAME = "key.is";

/**
 * The promise, in one place.
 *
 * It appears on every page, and it is only honest with the qualifier attached,
 * so the two are exported together and rendered together. See section 7.3 of
 * agent-outputs/browser-tool-catalogue-and-build-order.md.
 */
export const PROMISE = "Free. Unlimited. No file size limit.";

export const PROMISE_REASON =
  "Everything runs in your browser. Nothing is uploaded, so there is no server to charge you, throttle you, or cap your file.";

/*
 * The qualifier has to resolve the one contradiction a careful reader will
 * find: the headline says "no file size limit" while the tool pages say an
 * output caps out near 1.5 GB. Both are true and they are about different
 * ends of the job - there is no limit on what you put in, and a ceiling on
 * what one output file can be - so the qualifier now says which is which
 * rather than leaving the two claims to argue with each other.
 */
export const PROMISE_QUALIFIER =
  "The only limits are your device's: memory, storage and the browser tab. There is no limit on the file you start from; a single output file caps out near 1.5 GB.";

/** The short form, for a tool page's footer note. */
export const OUTPUT_LIMIT_NOTE =
  "No upload limit. Outputs up to about 1.5 GB each.";

export const HOME_TITLE = "Free online tools for video, PDF and images";

export const HOME_DESCRIPTION =
  "Convert, compress and edit video, audio, images, PDFs and data in your browser. Free, no account, no file size limit, and nothing is uploaded.";

/** The site itself, for a search engine: its name, its mark and what it is. */
export function siteJsonLd(): Record<string, unknown>[] {
  return [
    { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, alternateName: "Key", url: SITE_URL, description: HOME_DESCRIPTION },
    { "@context": "https://schema.org", "@type": "Organization", name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/icons/icon-512.png` },
  ];
}

/** The end of a page's description in a search result, where there is room for it. */
const SEARCH_PROMISES = [" Free and private: it runs in your browser and nothing is uploaded.", " Free, in your browser, with nothing uploaded.", ""];

/** Past about this many characters a result cuts a description off mid-sentence. */
export const MAX_DESCRIPTION = 160;

/** What a tool does and the promise, as long as both fit. */
export function searchDescription(sentence: string): string {
  const whole = /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
  return SEARCH_PROMISES.map((promise) => whole + promise).find((text) => text.length <= MAX_DESCRIPTION) ?? whole;
}

interface PageDetails {
  path: string;
  /** Without the site's name, which the root layout's template adds. */
  title: string;
  description: string;
  /** The picture a shared link shows: 1200 by 630, drawn at build time by app/og. */
  image: string;
}

/** The metadata of any page: what a search result shows, and what a shared link does. */
export function pageMetadata({ path, title, description, image }: PageDetails): Metadata {
  const shared = { title: `${title} | ${SITE_NAME}`, description, images: [{ url: image, width: 1200, height: 630, alt: title }] };
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", url: path, siteName: SITE_NAME, ...shared },
    twitter: { card: "summary_large_image", ...shared },
  };
}
