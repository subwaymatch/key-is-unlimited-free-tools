/**
 * The seven category pages, and the few tools of each that most people want.
 *
 * A page per category is what the header menu, the footer, the phone layout
 * of the home page and every breadcrumb point at, so that none of them has
 * to carry the whole catalogue: a hundred and fifty links three times over
 * made every page of the site a third of a megabyte of HTML.
 */
import type { Metadata } from "next";

import { pageMetadata, SITE_NAME, SITE_URL } from "./site";
import { CATEGORY_ORDER, liveTools, requireTool, toolPath, type ToolCategory, type ToolMeta } from "./tools";

export interface CategoryPage {
  category: ToolCategory;
  /** URL segment, permanent once shipped. */
  slug: string;
  /** What the group is called in a sentence and at the top of its page. */
  name: string;
  /** The title in a search result, held to the same rules as a tool's. */
  title: string;
  /** Under the title in a search result. */
  description: string;
  /** What is on the page and what it is good for. */
  intro: string;
  /** The tools shown where there is only room for a few, most wanted first. */
  popular: readonly string[];
}

/** The tools at the top of the home page: the few that most visitors come for, whatever category they are in. */
export const HOME_POPULAR: readonly string[] = [
  "convert-image",
  "merge-pdf",
  "compress-pdf",
  "convert-video",
  "compress-video",
  "extract-audio",
  "compress-image",
  "images-to-pdf",
  "video-to-gif",
  "split-pdf",
  "trim-video",
  "unlock-pdf",
];

export const CATEGORY_PAGES: Readonly<Record<ToolCategory, CategoryPage>> = {
  video: {
    category: "video",
    slug: "video-tools",
    name: "Video tools",
    title: "Video tools: convert, compress, trim, merge",
    description: "Free video tools that run in your browser: convert to MP4, compress to a size, trim, merge, resize, rotate and make GIFs. Nothing is uploaded.",
    intro:
      "Convert MOV, MKV and WebM to MP4, bring a clip under a size limit, cut out the part you want, join several clips, or turn one into a GIF. The video is worked on by your own browser, so there is no upload to wait for and no limit on how large a file you start from.",
    popular: ["convert-video", "compress-video", "trim-video", "merge-videos", "split-video", "video-to-gif"],
  },
  audio: {
    category: "audio",
    slug: "audio-tools",
    name: "Audio tools",
    title: "Audio tools: convert, trim, merge, compress",
    description: "Free audio tools that run in your browser: extract sound from video, convert to MP3 or WAV, trim, merge, split and level it. Nothing is uploaded.",
    intro:
      "Take the sound out of a video, convert between MP3, WAV, FLAC and M4A, trim or join recordings, even out the loudness, or cut an audiobook into its chapters. Wherever the format allows it, the sound is copied rather than re-encoded, so it loses nothing.",
    popular: ["extract-audio", "convert-audio", "trim-audio", "split-audio", "merge-audio", "compress-audio"],
  },
  subtitles: {
    category: "subtitles",
    slug: "subtitle-tools",
    name: "Subtitle tools",
    title: "Subtitle tools: convert, merge, burn in SRT",
    description: "Free subtitle tools that run in your browser: convert SRT, VTT and ASS, shift the timing, extract, merge or burn in captions. Nothing is uploaded.",
    intro:
      "Convert between SRT, VTT and ASS, move captions that are out of step, take the subtitles out of an MKV or MP4, put two languages on screen together, and add captions to a video as a track or as part of the picture.",
    popular: ["convert-subtitles", "extract-subtitles", "burn-subtitles", "merge-subtitles", "add-subtitles"],
  },
  images: {
    category: "images",
    slug: "image-tools",
    name: "Image tools",
    title: "Image tools: convert, compress, resize, crop",
    description: "Free image tools that run in your browser: convert to JPG or PNG, compress to a size, resize, crop and remove EXIF, in bulk. Nothing is uploaded.",
    intro:
      "Convert HEIC photos from an iPhone and WebP or AVIF pictures to JPG or PNG, bring a picture under a size limit, resize or crop a whole folder at once, take the location out of photos before sharing them, or make a QR code. Drop in as many pictures as you like and download them together.",
    popular: ["compress-image", "convert-image", "resize-image", "crop-image", "pad-image", "create-qr-code"],
  },
  documents: {
    category: "documents",
    slug: "pdf-tools",
    name: "PDF and document tools",
    title: "PDF tools: merge, split, compress, convert",
    description: "Free PDF tools that run in your browser: merge, split, compress, sign, protect and redact PDFs, or turn them into images. Nothing is uploaded.",
    intro:
      "Merge, split, reorder, compress, number, sign, protect and redact PDF files, turn pages into pictures and pictures into pages, and open EPUB books and saved e-mails. A contract or a bank statement never leaves your device, which is the reason to do this here.",
    popular: ["merge-pdf", "split-pdf", "compress-pdf", "images-to-pdf", "pdf-to-images", "edit-epub-metadata"],
  },
  files: {
    category: "files",
    slug: "file-tools",
    name: "File tools",
    title: "File tools: ZIP, encrypt, checksum, compare",
    description: "Free file tools that run in your browser: zip and unzip, split, encrypt, compare, rename and checksum files, or find secrets. Nothing is uploaded.",
    intro:
      "Zip and unzip, cut a large file into pieces and put it back together, encrypt a file with a passphrase, check a download against its hash, compare two versions, rename in bulk, and look inside certificates, tokens, fonts and logs.",
    popular: ["extract-zip", "create-zip", "split-file", "encrypt-file", "checksum", "preview-site"],
  },
  data: {
    category: "data",
    slug: "data-tools",
    name: "Data tools",
    title: "CSV, Excel and JSON tools: convert and clean",
    description: "Free data tools that run in your browser: convert CSV, Excel, JSON, XML and YAML, clean, merge, sort and compare tables. Nothing is uploaded.",
    intro:
      "Convert between CSV, Excel, JSON, XML, YAML and SQL, clean up a table, merge or join several, sort, split, compare and summarise them, and replace the personal data in one before you share it. Leading zeros and long numbers come through as they were written.",
    popular: ["csv-to-excel", "excel-to-csv", "convert-csv", "clean-csv", "json-to-csv", "format-json"],
  },
};

/** The category pages in the order the site shows them. */
export const CATEGORY_PAGE_LIST: readonly CategoryPage[] = CATEGORY_ORDER.map((category) => CATEGORY_PAGES[category]);

export function categoryPath(category: ToolCategory): string {
  return `/${CATEGORY_PAGES[category].slug}`;
}

export function categoryTools(category: ToolCategory): ToolMeta[] {
  return liveTools().filter((tool) => tool.category === category);
}

export function popularTools(category: ToolCategory): ToolMeta[] {
  return CATEGORY_PAGES[category].popular.map(requireTool);
}

/** "All 18 video tools", the way it reads in a link. */
export function allOfCategory(category: ToolCategory): string {
  const { name } = CATEGORY_PAGES[category];
  // Lowercase, unless the name starts with an abbreviation: "All 45 PDF and document tools".
  const inSentence = /^[A-Z]{2}/.test(name) ? name : name[0].toLowerCase() + name.slice(1);
  return `All ${categoryTools(category).length} ${inSentence}`;
}

export function categoryMetadata(page: CategoryPage): Metadata {
  return pageMetadata({ path: `/${page.slug}`, title: page.title, description: page.description, image: `/og/${page.slug}.png` });
}

/** Where a page sits, for the trail a search result shows in place of its address. */
export function breadcrumbs(...trail: { name: string; path: string }[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: SITE_NAME, path: "" }, ...trail].map(({ name, path }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: `${SITE_URL}${path}`,
    })),
  };
}

export function toolBreadcrumbs(slug: string): Record<string, unknown> {
  const tool = requireTool(slug);
  return breadcrumbs({ name: CATEGORY_PAGES[tool.category].name, path: categoryPath(tool.category) }, { name: tool.name, path: toolPath(tool) });
}

/** The page as a collection and its tools as a list, and the trail to it. */
export function categoryJsonLd(page: CategoryPage): Record<string, unknown>[] {
  return [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: page.name,
      url: `${SITE_URL}/${page.slug}`,
      description: page.description,
      isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
      mainEntity: {
        "@type": "ItemList",
        itemListElement: categoryTools(page.category).map((tool, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: tool.name,
          url: `${SITE_URL}${toolPath(tool)}`,
        })),
      },
    },
    breadcrumbs({ name: page.name, path: `/${page.slug}` }),
  ];
}
