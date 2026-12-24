/**
 * Copies libheif, which decodes HEIC photos, into public/libheif/<version>/.
 *
 * Safari opens HEIC on its own and no other browser does, so everyone else
 * gets this decoder: 1.5 MB of WebAssembly that nothing fetches until a HEIC
 * file is actually dropped. It is served as the two files it is published
 * as, unmodified and next to its licence (LGPL-3.0), rather than bundled, so
 * it stays a separate library that can be swapped for another build of it.
 * The directory is named after the version for the same reason as PDF.js's:
 * public/_headers caches it for good.
 */
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fail = (message) => {
  console.error(`\n[copy-libheif] ${message}\n`);
  process.exit(1);
};

const pinned = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies?.["libheif-js"];
const declared = readFileSync(join(root, "lib/images/heic.ts"), "utf8").match(/export const LIBHEIF_VERSION = "([^"]+)"/)?.[1];
if (!declared) fail("could not find LIBHEIF_VERSION in lib/images/heic.ts");
if (pinned !== declared) fail(`version drift: package.json pins libheif-js@${pinned} but lib/images/heic.ts declares "${declared}". Update both.`);
const from = join(root, "node_modules/libheif-js");
const installed = JSON.parse(readFileSync(join(from, "package.json"), "utf8")).version;
if (installed !== declared) fail(`libheif-js ${installed} is installed but ${declared} is declared. Run npm install.`);

const to = join(root, "public/libheif", declared);
rmSync(join(root, "public/libheif"), { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const file of ["libheif.js", "libheif.wasm", "LICENSE"]) cpSync(join(from, "libheif-wasm", file), join(to, file));
console.log(`[copy-libheif] copied libheif ${declared} to public/libheif/${declared}/`);
