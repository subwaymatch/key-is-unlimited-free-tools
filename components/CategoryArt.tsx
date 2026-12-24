import type { ToolCategory } from "@/lib/tools";

type Block = readonly [colour: "main" | "light" | "mid", path: string];

/*
 * A picture for each category, drawn the way the mark is: a few flat blocks,
 * one in each blue, on the same 56-unit square.
 *
 * The rules that make them a set, for whoever draws the next one: blocks are
 * 4 units apart and never touch; corners on the outside have a radius of 5 and
 * the ones facing another block are square; and anything round is a hole or
 * one big curve. They are shown small, beside a heading, so nothing in them is
 * finer than the gaps.
 */
export const CATEGORY_ART: Record<ToolCategory, readonly Block[]> = {
  // A strip of film, and a play button cut along the middle.
  video: [
    ["main", "M9 4H15A5 5 0 0 1 20 9V55A5 5 0 0 1 15 60H9A5 5 0 0 1 4 55V9A5 5 0 0 1 9 4ZM12 10A4 4 0 1 0 12 18A4 4 0 1 0 12 10ZM12 28A4 4 0 1 0 12 36A4 4 0 1 0 12 28ZM12 46A4 4 0 1 0 12 54A4 4 0 1 0 12 46Z"],
    ["light", "M24 9A5 5 0 0 1 31.5 4.67L55.5 18.52C58.6 20.3 60 24 60 30H24Z"],
    ["mid", "M24 34H60C60 40 58.6 43.7 55.5 45.48L31.5 59.33A5 5 0 0 1 24 55Z"],
  ],
  // Two notes under one beam.
  audio: [
    ["light", "M18 9A5 5 0 0 1 23 4H55A5 5 0 0 1 60 9V18H18Z"],
    ["main", "M18 22H30V47A13 13 0 1 1 18 34ZM17 42A5 5 0 1 0 17 52A5 5 0 1 0 17 42Z"],
    ["mid", "M48 22H60V43A13 13 0 1 1 48 30ZM47 38A5 5 0 1 0 47 48A5 5 0 1 0 47 38Z"],
  ],
  // A speech bubble with two lines in it, and its tail.
  subtitles: [
    ["main", "M9 4H55A5 5 0 0 1 60 9V36H4V9A5 5 0 0 1 9 4ZM15 12A3 3 0 0 0 15 18H33A3 3 0 0 0 33 12ZM43 12A3 3 0 0 0 43 18H49A3 3 0 0 0 49 12ZM15 22A3 3 0 0 0 15 28H21A3 3 0 0 0 21 22ZM31 22A3 3 0 0 0 31 28H49A3 3 0 0 0 49 22Z"],
    ["light", "M4 40H28C28 52 20 60 9 60A5 5 0 0 1 4 55Z"],
    ["mid", "M32 40H60V45A5 5 0 0 1 55 50H37A5 5 0 0 1 32 45Z"],
  ],
  // Two hills with the sun over them.
  images: [
    ["main", "M9 4H55A5 5 0 0 1 60 9V28C50 28 42 34 39 42C32 34 20 28 4 28V9A5 5 0 0 1 9 4ZM43 10A6 6 0 1 0 43 22A6 6 0 1 0 43 10Z"],
    ["light", "M4 32C24 32 37 42 37 55A5 5 0 0 1 32 60H9A5 5 0 0 1 4 55Z"],
    ["mid", "M60 32C49 32 41 42 41 55A5 5 0 0 0 46 60H55A5 5 0 0 0 60 55Z"],
  ],
  // A written page with its corner turned, and the page behind it.
  documents: [
    ["main", "M9 4H24V26H44V55A5 5 0 0 1 39 60H9A5 5 0 0 1 4 55V9A5 5 0 0 1 9 4ZM15 34A3 3 0 0 0 15 40H33A3 3 0 0 0 33 34ZM15 45A3 3 0 0 0 15 51H25A3 3 0 0 0 25 45Z"],
    ["light", "M28 4C38 4 44 11 44 22H28Z"],
    ["mid", "M48 14H55A5 5 0 0 1 60 19V55A5 5 0 0 1 55 60H48Z"],
  ],
  // A folder, with the tab of another behind it.
  files: [
    ["light", "M9 4H21C29 4 33 9 34 20H4V9A5 5 0 0 1 9 4Z"],
    ["mid", "M43 10H55A5 5 0 0 1 60 15V20H38V15A5 5 0 0 1 43 10Z"],
    ["main", "M4 24H60V55A5 5 0 0 1 55 60H9A5 5 0 0 1 4 55ZM32 37A5 5 0 1 0 32 47A5 5 0 1 0 32 37Z"],
  ],
  // Three bars, the tallest of them the stem of the K.
  data: [
    ["light", "M9 36H15A5 5 0 0 1 20 41V55A5 5 0 0 1 15 60H9A5 5 0 0 1 4 55V41A5 5 0 0 1 9 36Z"],
    ["mid", "M29 20H35A5 5 0 0 1 40 25V55A5 5 0 0 1 35 60H29A5 5 0 0 1 24 55V25A5 5 0 0 1 29 20Z"],
    ["main", "M44 12A8 8 0 0 1 60 12V55A5 5 0 0 1 55 60H49A5 5 0 0 1 44 55ZM52 9A4 4 0 1 0 52 17A4 4 0 1 0 52 9Z"],
  ],
};

/** Decorative: the category's name is the heading beside it. */
export function CategoryArt({ category, className }: { category: ToolCategory; className?: string }) {
  return (
    <svg viewBox="4 4 56 56" width={24} height={24} aria-hidden="true" focusable="false" className={className}>
      {CATEGORY_ART[category].map(([colour, path]) => (
        <path key={colour} fill={`var(--block-${colour})`} fillRule="evenodd" d={path} />
      ))}
    </svg>
  );
}
