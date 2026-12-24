/**
 * Browser verification of what the tools have in common: files that wait for
 * a setting, questions asked on a file's card, pages and crops chosen by eye,
 * HEIC photos, pasted files, a result taken on to another tool, search, the
 * way back to the defaults, and the pages for single conversions.
 *
 * Builds nothing itself: run `npm run build` first. The site is served with
 * the headers of public/_headers, so that a script or a worker the live site
 * would refuse is refused here too.
 *
 *   npm run build && node scripts/verify-workflows.mjs
 *
 * Requires a Chromium Playwright can find on its own, or one named in
 * CHROMIUM_PATH.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildSync } from "esbuild";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { chromium, devices } from "playwright-core";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURES = join(root, ".fixtures", "workflows");
const OUT = join(root, "out");
const PORT = 4181;
const SITE = `http://127.0.0.1:${PORT}`;

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".png": "image/png" };

const log = (...args) => console.log(...args);
const checks = [];
function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
  log(`  ${condition ? "PASS" : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
}

/* ---- Fixtures ----------------------------------------------------------- */

async function importTs(relative) {
  const outfile = join(FIXTURES, `${relative.replace(/[^\w]+/g, "-")}.mjs`);
  buildSync({ entryPoints: [join(root, relative)], bundle: true, format: "esm", platform: "node", outfile, logLevel: "silent" });
  return import(pathToFileURL(outfile).href);
}

/** Pages of 300, 310, 320... points wide, so that a page is known by its width wherever it ends up. */
async function numbered(pages, draw = () => {}) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < pages; index += 1) {
    const page = document.addPage([300 + index * 10, 400]);
    page.drawText(`Page ${index + 1}`, { x: 40, y: 200, size: 40, font });
    draw(page, index, font);
  }
  return document;
}

async function ensureFixtures() {
  mkdirSync(FIXTURES, { recursive: true });
  const write = (name, data) => {
    const path = join(FIXTURES, name);
    writeFileSync(path, data);
    return path;
  };
  const { heicPhoto } = await importTs("tests/heicFixture.ts");
  const { protectPdf } = await importTs("lib/pdf/security.ts");
  const five = await (await numbered(5)).save();
  // Page 2 is empty; page 3 carries nothing but white words, which a reader can select and a camera cannot see.
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  document.addPage([300, 400]).drawText("First", { x: 40, y: 200, size: 60, font });
  document.addPage([310, 400]);
  document.addPage([320, 400]).drawText("Hidden words", { x: 40, y: 200, size: 20, font, color: rgb(1, 1, 1) });
  return {
    five: write("five.pdf", five),
    second: write("second.pdf", await (await numbered(3)).save()),
    blanks: write("blanks.pdf", await document.save()),
    heic: write("IMG_0001.HEIC", heicPhoto()),
    protectPdf,
    fiveBytes: five,
    write,
  };
}

/* ---- Serving ------------------------------------------------------------ */

/** The headers for every page, as public/_headers has them. */
function siteHeaders() {
  const headers = {};
  let path = null;
  for (const line of readFileSync(join(root, "public", "_headers"), "utf8").split("\n")) {
    if (line.trim() === "" || line.startsWith("#")) continue;
    if (!/^\s/.test(line)) path = line.trim();
    else if (path === "/*") {
      const [, name, value] = /^\s+([\w-]+):\s*(.*)$/.exec(line) ?? [];
      if (name && !/^strict-transport/i.test(name)) headers[name] = value.replace(/;?\s*upgrade-insecure-requests/, "");
    }
  }
  return headers;
}

function startServer() {
  const headers = siteHeaders();
  const server = createServer((request, response) => {
    const url = new URL(request.url, SITE);
    let filePath = join(OUT, decodeURIComponent(url.pathname));
    if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
    if (!existsSync(filePath) && existsSync(`${filePath}.html`)) filePath = `${filePath}.html`;
    const found = existsSync(filePath);
    if (!found) filePath = join(OUT, "404.html");
    response.writeHead(found ? 200 : 404, { ...headers, "Content-Type": MIME[extname(filePath)] ?? "application/octet-stream", "Content-Length": statSync(filePath).size });
    createReadStream(filePath).pipe(response);
  });
  return new Promise((resolveServer) => server.listen(PORT, "127.0.0.1", () => resolveServer(server)));
}

async function main() {
  const fixtures = await ensureFixtures();
  if (!existsSync(join(OUT, "index.html"))) throw new Error("out/index.html missing - run `npm run build` first.");
  const server = await startServer();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const downloadDir = join(tmpdir(), `workflows-verify-${Date.now()}`);
  mkdirSync(downloadDir, { recursive: true });
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  const listen = (target) => {
    target.on("pageerror", (error) => pageErrors.push(String(error)));
    target.on("console", (message) => message.type() === "error" && pageErrors.push(message.text()));
  };
  listen(page);

  const open = async (path) => page.goto(`${SITE}/${path}`, { waitUntil: "networkidle" });
  const drop = async (paths) => page.locator('input[type="file"][multiple]').setInputFiles(paths);
  const held = page.getByLabel("Files ready to start");
  const start = async () => held.getByRole("button").last().click();
  const cardFor = (name) => page.locator("li", { hasText: name }).first();
  const done = async (card) => card.getByText("Done", { exact: true }).waitFor({ timeout: 60_000 });
  const download = async (locator) => {
    const [event] = await Promise.all([page.waitForEvent("download"), locator.click()]);
    const path = join(downloadDir, event.suggestedFilename());
    await event.saveAs(path);
    return { path, name: event.suggestedFilename(), bytes: readFileSync(path) };
  };
  const downloadNamed = (scope, name) => download(scope.getByRole("link", { name: `Download ${name}` }));
  const widths = async (bytes) => (await PDFDocument.load(bytes)).getPages().map((entry) => Math.round(entry.getWidth()));
  const shot = (name, target = page) => target.screenshot({ path: join(FIXTURES, `verify-${name}.png`), fullPage: true });
  /** The colours of points of a picture, read back in the page. */
  const pixels = (bytes, type, points) =>
    page.evaluate(
      async ({ data, type, points }) => {
        const image = await createImageBitmap(new Blob([new Uint8Array(data)], { type }));
        const canvas = new OffscreenCanvas(image.width, image.height);
        const drawing = canvas.getContext("2d");
        drawing.drawImage(image, 0, 0);
        return { width: image.width, height: image.height, at: points.map(([x, y]) => [...drawing.getImageData(x, y, 1, 1).data]) };
      },
      { data: [...bytes], type, points },
    );
  const near = (a, b) => a.every((value, index) => index > 2 || Math.abs(value - b[index]) < 40);

  const step = async (title, run) => {
    log(`\n${title}:`);
    try {
      await run();
    } catch (error) {
      check(`${title} runs to the end`, false, String(error).split("\n").slice(0, 3).join(" "));
      await shot("failed").catch(() => {});
    }
  };

  await step("Pages picked by eye", async () => {
    await open("delete-pdf-pages");
    await drop(fixtures.five);
    const pages = held.getByRole("list", { name: "Pages of five.pdf" });
    await pages.getByRole("button", { name: "Page 5" }).waitFor({ timeout: 30_000 });
    await page.waitForFunction(() => document.querySelectorAll("[data-page] img").length === 5, null, { timeout: 30_000 });
    check("a picture of every page is shown, and nothing is done yet", (await page.getByRole("link", { name: /^Download/ }).count()) === 0);
    check("the button waits for a page to be picked", await held.getByRole("button").last().isDisabled());
    await pages.getByRole("button", { name: "Page 2" }).click();
    await pages.getByRole("button", { name: "Page 4" }).click();
    check("the pages picked are written in the field", (await page.getByLabel("Pages to remove").inputValue()) === "2, 4", await page.getByLabel("Pages to remove").inputValue());
    await shot("delete-pages");
    await start();
    const card = cardFor("five.pdf");
    await done(card);
    const kept = await widths((await downloadNamed(card, "five-pages-removed.pdf")).bytes);
    check("and they are the ones removed", JSON.stringify(kept) === "[300,320,340]", JSON.stringify(kept));

    await open("extract-pdf-pages");
    await drop(fixtures.five);
    for (const name of ["Page 4", "Page 1"]) await held.getByRole("button", { name, exact: true }).click();
    await start();
    await done(cardFor("five.pdf"));
    const taken = await widths((await download(cardFor("five.pdf").getByRole("link", { name: /^Download/ }))).bytes);
    check("extracted pages come in the order they were clicked", JSON.stringify(taken) === "[330,300]", JSON.stringify(taken));

    await open("split-pdf");
    await drop(fixtures.five);
    await held.getByRole("button", { name: "Page 2", exact: true }).waitFor({ timeout: 30_000 });
    await shot("split");
    await start();
    await done(cardFor("five.pdf"));

    await open("rotate-pdf");
    await drop(fixtures.five);
    await held.getByRole("button").last().waitFor();
    await start();
    await done(cardFor("five.pdf"));
    const turned = await PDFDocument.load((await download(cardFor("five.pdf").getByRole("link", { name: /^Download/ }))).bytes);
    check("rotating turns every page unless pages are picked", turned.getPages().every((entry) => entry.getRotation().angle === 90));
  });

  await step("Blank pages are shown before they go", async () => {
    await open("remove-blank-pages");
    await drop(fixtures.blanks);
    const card = cardFor("blanks.pdf");
    await card.getByRole("button", { name: "Remove 1 page" }).waitFor({ timeout: 60_000 });
    const shown = await card.locator("[data-page]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-page")));
    check("the page of white words is not taken for blank", JSON.stringify(shown) === '["1"]', JSON.stringify(shown));
    await shot("blank-pages");
    await card.getByRole("button", { name: "Remove 1 page" }).click();
    await done(card);
    const kept = await widths((await downloadNamed(card, "blanks-no-blank-pages.pdf")).bytes);
    check("only the blank page is gone", JSON.stringify(kept) === "[300,320]", JSON.stringify(kept));
  });

  let locked = null;
  await step("Files wait for a password", async () => {
    await open("protect-pdf");
    await drop(fixtures.five);
    check("the file is taken and waits", (await held.getByText("five.pdf").count()) > 0 && (await held.getByRole("button", { name: "Start" }).isDisabled()));
    await page.getByLabel("Password", { exact: true }).fill("open sesame");
    await page.getByLabel("The same again").fill("open sesame");
    await start();
    const card = cardFor("five.pdf");
    await done(card);
    locked = await downloadNamed(card, "five-protected.pdf");
    check("the waiting list is gone once it starts", (await held.count()) === 0);
  });

  await step("A locked PDF leads to Unlock PDF, and takes the file along", async () => {
    await open("compress-pdf");
    await drop(locked.path);
    const card = cardFor("five-protected.pdf");
    await card.getByRole("link", { name: /Unlock/ }).click();
    await page.waitForURL(/unlock-pdf$/);
    const unlockCard = cardFor("five-protected.pdf");
    const field = unlockCard.getByLabel("Password of five-protected.pdf");
    await field.waitFor({ timeout: 30_000 });
    await field.fill("wrong");
    await field.press("Enter");
    await unlockCard.getByText(/does not open this PDF/).waitFor({ timeout: 30_000 });
    check("a wrong password is asked for again on the same card", (await field.count()) === 1);
    await shot("unlock");
    await field.fill("open sesame");
    await field.press("Enter");
    await done(unlockCard);
    const unlocked = await download(unlockCard.getByRole("link", { name: /^Download/ }));
    check("the right one opens it", JSON.stringify(await widths(unlocked.bytes)) === "[300,310,320,330,340]");
    // And on to the next tool, without saving it in between.
    await unlockCard.getByRole("link", { name: "Add page numbers" }).click();
    await page.waitForURL(/add-page-numbers$/);
    await done(cardFor("unlocked.pdf"));
    check("a result can be taken on to another tool", true);
  });

  await step("HEIC photos", async () => {
    await open("heic-to-jpg");
    check("the page has its own name", (await page.locator("h1").innerText()) === "HEIC to JPG");
    await drop(fixtures.heic);
    const card = cardFor("IMG_0001.HEIC");
    await done(card);
    const jpeg = await download(card.getByRole("link", { name: /^Download/ }).first());
    check("saved as a .jpg", jpeg.name === "IMG_0001.jpg", jpeg.name);
    const read = await pixels(jpeg.bytes, "image/jpeg", [[20, 32], [76, 32]]);
    check("the picture is right: 96 by 64, red and blue", read.width === 96 && read.height === 64 && near(read.at[0], [200, 30, 30]) && near(read.at[1], [20, 60, 200]), JSON.stringify(read));
    check("and the camera's name is not in it", !jpeg.bytes.includes("SECRETCAM"));
    await shot("heic");
  });

  await step("Crop by dragging", async () => {
    const jpeg = fixtures.write("wide.png", Buffer.from(await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(400, 200);
      const drawing = canvas.getContext("2d");
      drawing.fillStyle = "#c81e1e";
      drawing.fillRect(0, 0, 200, 200);
      drawing.fillStyle = "#143cc8";
      drawing.fillRect(200, 0, 200, 200);
      return [...new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer())];
    })));
    await open("crop-image");
    await drop(jpeg);
    const handle = held.locator('[data-handle="1,1"]');
    await handle.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(700); // the page glides to the picture
    check("the picture is brought into view", (await held.locator("canvas").boundingBox()).y < 600);
    await handle.scrollIntoViewIfNeeded();
    const corner = await handle.boundingBox();
    const stage = await held.locator("canvas").boundingBox();
    const move = async (from, to) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
      await page.mouse.move(to.x, to.y);
      await page.mouse.up();
    };
    const middle = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    // The far corner to the middle of the picture, and the near one to the top left.
    await move(middle(corner), { x: stage.x + stage.width / 2, y: stage.y + stage.height });
    const first = await held.locator('[data-handle="-1,-1"], [data-handle="0,0"]').first().boundingBox();
    await move(middle(first), { x: stage.x, y: stage.y });
    const size = await held.getByText(/pixels$/).innerText();
    await shot("crop");
    await start();
    const card = cardFor("wide.png");
    await done(card);
    const cropped = await download(card.getByRole("link", { name: /^Download/ }));
    const read = await pixels(cropped.bytes, "image/png", [[5, 5], [150, 150]]);
    check("the half under the box is what comes out", Math.abs(read.width - 200) < 8 && read.height === 200 && near(read.at[0], [200, 30, 30]) && near(read.at[1], [200, 30, 30]), `${size}: ${JSON.stringify(read)}`);
  });

  await step("A PDF cropped by its first page", async () => {
    await open("crop-pdf");
    await page.getByRole("radio", { name: /^To a box I choose/ }).click();
    await drop(fixtures.five);
    const edge = held.locator('[data-handle="0,-1"]');
    await edge.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(700);
    await edge.scrollIntoViewIfNeeded();
    const from = await edge.boundingBox();
    const sheet = await held.locator("img").boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, sheet.y + sheet.height / 4);
    await page.mouse.up();
    const [top, bottom] = [Number(await page.getByLabel("Top").inputValue()), Number(await page.getByLabel("Bottom").inputValue())];
    check("dragging the top edge a quarter of the way down sets the top margin", Math.abs(top - 100 / 2.8346) < 2, `${top} mm of a 141 mm page`);
    await shot("crop-pdf");
    await start();
    await done(cardFor("five.pdf"));
    const cropped = await PDFDocument.load((await download(cardFor("five.pdf").getByRole("link", { name: /^Download/ }))).bytes);
    check("and that much comes off every page", cropped.getPages().every((entry) => Math.abs(400 - entry.getCropBox().height - (top + bottom) * 2.8346) < 1), cropped.getPages().map((entry) => entry.getCropBox().height.toFixed(0)).join(" "));
  });

  await step("A stamp in Korean", async () => {
    await open("watermark-pdf");
    await page.locator('main input[type="text"]').first().fill("\uae30\ubc00 \ubb38\uc11c");
    await drop(fixtures.second);
    const card = cardFor("second.pdf");
    await done(card);
    const stamped = await download(card.getByRole("link", { name: /^Download/ }));
    const document = await PDFDocument.load(stamped.bytes);
    check("goes on every page as a picture", document.getPages().every((entry) => (entry.node.normalizedEntries().XObject?.keys().length ?? 0) > 0));
    await open("pdf-to-images");
    await drop(stamped.path);
    const drawn = cardFor(stamped.name);
    await done(drawn);
    const picture = await download(drawn.getByRole("link", { name: /^Download/ }).first());
    const ink = await page.evaluate(async (data) => {
      const image = await createImageBitmap(new Blob([new Uint8Array(data)]));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const drawing = canvas.getContext("2d");
      drawing.drawImage(image, 0, 0);
      const { data: values } = drawing.getImageData(0, 0, image.width, image.height);
      let grey = 0;
      for (let at = 0; at < values.length; at += 4) if (values[at] < 245 && values[at] > 120) grey += 1;
      return grey / (values.length / 4);
    }, [...picture.bytes]);
    check("and is there to be seen", ink > 0.01, `${(ink * 100).toFixed(1)}% of the page`);
    await shot("korean-stamp");
  });

  await step("Pasted pictures", async () => {
    await open("compress-image");
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(300, 200);
      canvas.getContext("2d").fillRect(10, 10, 100, 100);
      const blob = await canvas.convertToBlob({ type: "image/png" });
      const data = new DataTransfer();
      data.items.add(new File([blob], "image.png", { type: "image/png" }));
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
    });
    await cardFor("pasted-image.png").waitFor({ timeout: 30_000 });
    check("a screenshot pasted on the page is taken like a dropped one", true);
  });

  await step("Back to the defaults", async () => {
    await open("png-to-jpg");
    check("the page starts on its own format", await page.getByRole("radio", { name: /^JPEG/ }).isChecked());
    check("nothing to reset at first", (await page.getByRole("button", { name: "Reset to defaults" }).count()) === 0);
    await page.getByRole("radio", { name: /^PNG/ }).click();
    await page.getByRole("button", { name: "Reset to defaults" }).click();
    check("one press puts it back", (await page.getByRole("radio", { name: /^JPEG/ }).isChecked()) && (await page.getByRole("button", { name: "Reset to defaults" }).count()) === 0);
    await open("jpg-to-png");
    check("JPG to PNG starts on PNG", await page.getByRole("radio", { name: /^PNG/ }).isChecked());
    await open("convert-image");
    check("and the converter itself is not moved by either", await page.getByRole("radio", { name: /^JPEG/ }).isChecked());
    check("it links to the conversions", (await page.getByRole("link", { name: "HEIC to JPG" }).count()) === 1);
    await open("mp4-to-mp3");
    check("MP4 to MP3 starts on MP3 alone, and leads to every other format", (await page.getByRole("button", { name: /^Output formats.*1 format$/ }).count()) === 1 && (await page.getByRole("link", { name: "Extract audio from video: every format" }).count()) === 1);
    await page.getByRole("button", { name: /^Output formats/ }).click();
    check("the video tools offer no reset until something changes", (await page.getByRole("button", { name: "Reset to defaults" }).count()) === 0);
    await page.getByRole("checkbox", { name: /WAV/ }).first().click();
    await page.getByRole("button", { name: "Reset to defaults" }).click();
    check("and put their formats back too", !(await page.getByRole("checkbox", { name: /WAV/ }).first().isChecked()));
  });

  await step("Search", async () => {
    await open("");
    const box = page.locator('main input[type="search"]');
    await box.fill("comrpess pdf");
    await page.getByText(/^Showing \d+ for "compress pdf"/).waitFor();
    await box.press("Enter");
    await page.waitForURL(/compress-pdf$/);
    check("a slip of the finger still finds it, and Enter opens it", true);
    await page.getByRole("button", { name: /All tools/ }).click();
    const inMenu = page.getByRole("searchbox", { name: "Search every tool" });
    await inMenu.click();
    await page.keyboard.type("rotate image", { delay: 15 });
    check("the menu's search takes typing, letters and spaces", (await inMenu.inputValue()) === "rotate image", await inMenu.inputValue());
    await shot("menu-search");
    await inMenu.press("Enter");
    await page.waitForURL(/rotate-image$/);
    check("and opens the first result", true);
  });

  await step("On a phone", async () => {
    const phone = await browser.newContext({ ...devices["iPhone 13"], acceptDownloads: true });
    const small = await phone.newPage();
    listen(small);
    for (const slug of ["delete-pdf-pages", "protect-pdf", "add-watermark", "create-qr-code", "trim-video", ""]) {
      await small.goto(`${SITE}/${slug}`, { waitUntil: "networkidle" });
      const sizes = await small.locator('input:not([type="checkbox"],[type="radio"],[type="range"],[type="file"],[type="color"]), textarea, select').evaluateAll((nodes) => nodes.map((node) => parseFloat(getComputedStyle(node).fontSize)));
      check(`/${slug}: no field small enough for iOS to zoom in on`, sizes.every((size) => size >= 16), sizes.join(" "));
      const over = await small.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`/${slug}: nothing hangs over the side`, over <= 0, String(over));
    }
    await small.goto(`${SITE}/delete-pdf-pages`, { waitUntil: "networkidle" });
    await small.locator('input[type="file"][multiple]').setInputFiles(fixtures.five);
    await small.waitForFunction(() => document.querySelectorAll("[data-page] img").length === 5, null, { timeout: 30_000 });
    check("the pages are brought into view", (await small.locator("[data-page]").first().boundingBox()).y < 700);
    check("the pages fit", (await small.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0);
    await shot("phone-pages", small);
    await phone.close();
  });

  check("no page reported an error", pageErrors.length === 0, [...new Set(pageErrors)].slice(0, 4).join(" | "));

  await browser.close();
  server.close();
  const failed = checks.filter((entry) => !entry.ok);
  log(`\n${checks.length - failed.length} of ${checks.length} checks passed.`);
  if (failed.length > 0) {
    for (const entry of failed) log(`  FAIL ${entry.name}${entry.detail ? ` - ${entry.detail}` : ""}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
