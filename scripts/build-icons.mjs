#!/usr/bin/env node
/**
 * Makes every bitmap icon from public/logo.svg: app/favicon.ico and the home
 * screen icons in public/icons/. Run it after changing the mark, and commit
 * what it writes; the build does not run it, since it needs a browser.
 *
 *   node scripts/build-icons.mjs
 *
 * Set CHROMIUM_PATH if Chromium is not where playwright-core looks for it.
 *
 * The tab icon has no background. Browsers that take an SVG icon use
 * logo.svg itself, which turns lighter in dark mode; the .ico is for the rest.
 * A phone's home screen wants a filled square, so there the mark is white and
 * two pale blues on the deep blue: with rounded corners for the manifest, and to
 * the edges for iOS and for Android's maskable shape, which cut their own.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const shapes = [...readFileSync(join(root, "public/logo.svg"), "utf8").matchAll(/<path class="(\w+)" d="([^"]+)"/g)];

const draw = (colours) => shapes.map(([, name, d]) => `<path fill="${colours[name]}" d="${d}"/>`).join("");
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`;
/** The mark at `scale` of a deep blue square, moved over by the 2 units its margins differ by. */
const tile = (scale, radius) =>
  svg(`<rect width="64" height="64" rx="${radius}" fill="#1C5FB8"/><g transform="translate(${32 - 34 * scale} ${32 - 32 * scale}) scale(${scale})">${draw({ stem: "#FFFFFF", arm: "#A9DEFF", leg: "#5EC2FF" })}</g>`);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage();

async function png(source, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  return page.screenshot({ omitBackground: true });
}

/** An ICO is a six-byte header, a sixteen-byte entry a picture, and the PNGs. */
function ico(entries) {
  const header = Buffer.alloc(6 + entries.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach(({ size, bytes }, index) => {
    const at = 6 + index * 16;
    header[at] = size;
    header[at + 1] = size;
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(bytes.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += bytes.length;
  });
  return Buffer.concat([header, ...entries.map(({ bytes }) => bytes)]);
}

const mark = svg(draw({ stem: "#1C5FB8", arm: "#5EC2FF", leg: "#2F8EE0" }));
const entries = [];
for (const size of [16, 32, 48]) entries.push({ size, bytes: await png(mark, size) });

const files = {
  "app/favicon.ico": ico(entries),
  "public/icons/apple-touch-icon.png": await png(tile(0.66, 0), 180),
  "public/icons/icon-192.png": await png(tile(0.7, 14), 192),
  "public/icons/icon-512.png": await png(tile(0.7, 14), 512),
  "public/icons/icon-maskable-512.png": await png(tile(0.56, 0), 512),
};
await browser.close();

for (const [path, bytes] of Object.entries(files)) {
  writeFileSync(join(root, path), bytes);
  console.log(`${path}  ${bytes.length} bytes`);
}
