import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { CATEGORY_ART } from "@/components/CategoryArt";
import { LOGO_ARM, LOGO_LEG, LOGO_STEM, LOGO_VIEW_BOX } from "@/components/Logo";
import { allOfCategory, CATEGORY_PAGE_LIST } from "@/lib/categories";
import { PROMISE, SITE_NAME } from "@/lib/site";
import { findTool, liveTools, type ToolCategory } from "@/lib/tools";

/*
 * The picture a shared link shows, one for each page: the page's name beside
 * its category's blocks. Drawn when the site is built and served as a plain
 * PNG, so nothing here ever runs for a visitor.
 */
export const dynamic = "force-static";
export const dynamicParams = false;

const SIZE = { width: 1200, height: 630 };

/** The page's own colours; a stylesheet's variables do not reach in here. */
const BLOCKS = { main: "#1c5fb8", light: "#5ec2ff", mid: "#2f8ee0" };
const MARK = [
  ["main", LOGO_STEM],
  ["light", LOGO_ARM],
  ["mid", LOGO_LEG],
] as const;
const INK = "#0f1729";
const QUIET = "#4b5565";

/** A list and not a component: this renderer takes only plain elements inside an SVG. */
const drawn = (blocks: readonly (readonly [keyof typeof BLOCKS, string])[]) => blocks.map(([colour, path]) => <path key={colour} fill={BLOCKS[colour]} fillRule="evenodd" d={path} />);

interface Picture {
  title: string;
  line: string;
  /** Whose blocks to draw; the mark itself when there is none. */
  category?: ToolCategory;
}

function pictureFor(name: string): Picture | undefined {
  if (name === "home") return { title: PROMISE, line: `${liveTools().length} tools that run in your browser` };
  const page = CATEGORY_PAGE_LIST.find(({ slug }) => slug === name);
  if (page) return { title: page.name, line: `${allOfCategory(page.category)}, free and in your browser`, category: page.category };
  const tool = findTool(name);
  return tool && { title: tool.name, line: tool.tagline, category: tool.category };
}

export function generateStaticParams() {
  return ["home", ...CATEGORY_PAGE_LIST.map(({ slug }) => slug), ...liveTools().map(({ slug }) => slug)].map((name) => ({ file: `${name}.png` }));
}

/** WOFF, which is the one web format this renderer reads. */
const inter = (weight: 400 | 600) => readFile(join(process.cwd(), `node_modules/@fontsource/inter/files/inter-latin-${weight}-normal.woff`));
const fonts = Promise.all([inter(400), inter(600)]);

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const picture = pictureFor(file.replace(/\.png$/, ""));
  if (!picture) return new Response("Not found", { status: 404 });
  const [regular, semibold] = await fonts;
  const art = picture.category ? CATEGORY_ART[picture.category] : MARK;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffffff", padding: "72px 80px", fontFamily: "Inter", color: INK }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 40, fontWeight: 600, letterSpacing: "-0.02em" }}>
          <svg viewBox={LOGO_VIEW_BOX} width={45} height={48} style={{ marginRight: 20 }}>
            {drawn(MARK)}
          </svg>
          {SITE_NAME}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 740 }}>
            <div style={{ fontSize: picture.title.length > 26 ? 68 : 84, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1.08 }}>{picture.title}</div>
            <div style={{ marginTop: 24, fontSize: 32, lineHeight: 1.4, color: QUIET }}>{picture.line}</div>
          </div>
          <svg viewBox={picture.category ? "4 4 56 56" : LOGO_VIEW_BOX} width={picture.category ? 220 : 204} height={220}>
            {drawn(art)}
          </svg>
        </div>
        <div style={{ display: "flex", fontSize: 28, fontWeight: 600, color: BLOCKS.main }}>Runs in your browser. Nothing is uploaded.</div>
      </div>
    ),
    {
      ...SIZE,
      fonts: [
        { name: "Inter", data: regular, weight: 400, style: "normal" },
        { name: "Inter", data: semibold, weight: 600, style: "normal" },
      ],
    },
  );
}
