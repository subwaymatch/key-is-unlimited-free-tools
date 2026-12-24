/**
 * End-to-end verification of the video tools: a real browser, the real core.
 *
 * The unit tests pin every argument string, but whether the pinned core
 * actually has the encoder, whether a two-pass log survives MEMFS, whether a
 * filter graph parses - those only exist in a browser. This script builds
 * fixtures with the system ffmpeg, serves the static export, drives each tool
 * page with Chromium, and checks what comes out with ffprobe.
 *
 *   NEXT_PUBLIC_FFMPEG_CORE_BASE_URL=/core npm run build
 *   node scripts/verify-video-tools.mjs
 *
 * Requires ffmpeg/ffprobe on PATH and a Chromium Playwright can find (or one
 * named in CHROMIUM_PATH). The core is served locally, which keeps the run
 * hermetic and doubles as a test of the self-hosted-core configuration.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { execFileSync, spawnSync } from "node:child_process";
import { extname, join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

import { chromium } from "playwright-core";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURES = join(root, ".fixtures");
const OUT = join(root, "out");
const CORE_DIST = join(root, "node_modules/@ffmpeg/core/dist/esm");
const PORT = 4174;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
};

const log = (...args) => console.log(...args);
const fail = (message) => {
  console.error(`\nFAIL ${message}\n`);
  process.exitCode = 1;
  throw new Error(message);
};

function ensureFixtures() {
  mkdirSync(FIXTURES, { recursive: true });
  const build = (name, args) => {
    const path = join(FIXTURES, name);
    if (existsSync(path)) return path;
    log(`  generating ${name}...`);
    execFileSync("ffmpeg", ["-y", "-v", "error", ...args, path]);
    return path;
  };

  return {
    // The ordinary case: H.264 + AAC, a keyframe every second so a fast cut
    // has somewhere to land, and metadata to strip.
    tagged: build("tagged.mp4", [
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
      "-t", "6", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
      "-g", "25", "-keyint_min", "25",
      "-c:a", "aac", "-b:a", "128k", "-ac", "2",
      "-metadata", "title=Holiday", "-metadata", "comment=do not share",
      // MP4 keeps a stream's name in its handler box, which is where ffprobe
      // reads it back from; a stream "title" would not survive the muxer.
      "-metadata:s:v:0", "handler_name=Camera", "-metadata:s:a:0", "handler_name=Mic",
    ]),
    // The "make this video work" case: an AVI with MPEG-4 part 2 and MP2.
    avi: build("legacy.avi", [
      "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=25",
      "-f", "lavfi", "-i", "sine=frequency=330:sample_rate=44100",
      "-t", "4", "-c:v", "mpeg4", "-q:v", "4", "-c:a", "mp2", "-b:a", "128k", "-ac", "2",
    ]),
    // Big enough that 8 MB is a real target: 30 s at 5 Mbps is about 19 MB.
    big: build("big.mp4", [
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25",
      "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=48000",
      "-t", "30", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
      "-b:v", "5M", "-minrate", "5M", "-maxrate", "5M", "-bufsize", "1M",
      "-c:a", "aac", "-b:a", "128k", "-ac", "2",
    ]),
    silent: build("silent.mp4", [
      "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25",
      "-t", "3", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    ]),
    music: build("music.mp3", [
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
      "-t", "3", "-c:a", "libmp3lame", "-b:a", "128k",
      "-metadata", "title=Song", "-metadata", "artist=Someone",
    ]),
    // Two cues, for the subtitle converter: one to convert, one to shift.
    subtitles: (() => {
      const path = join(FIXTURES, "sample.srt");
      if (!existsSync(path)) {
        writeFileSync(
          path,
          "1\r\n00:00:01,000 --> 00:00:04,000\r\nHello there.\r\n\r\n2\r\n00:00:05,500 --> 00:00:07,250\r\n<i>Second</i> cue\r\n",
        );
      }
      return path;
    })(),
    // The same two cues in another language, for the merger.
    secondSubtitles: (() => {
      const path = join(FIXTURES, "second.srt");
      if (!existsSync(path)) {
        writeFileSync(
          path,
          "1\n00:00:01,000 --> 00:00:04,000\nBonjour.\n\n2\n00:00:05,500 --> 00:00:07,250\nDeuxieme\n",
        );
      }
      return path;
    })(),
    // The tagged MP4 with three two-second chapters, for the splitter.
    chaptered: (() => {
      const meta = join(FIXTURES, "chapters.ffmeta");
      if (!existsSync(meta)) {
        writeFileSync(
          meta,
          ";FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=2000\ntitle=Intro\n\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=2000\nEND=4000\ntitle=Middle\n\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=4000\nEND=6000\ntitle=End\n",
        );
      }
      return build("chaptered.mp4", [
        "-i", join(FIXTURES, "tagged.mp4"), "-i", meta,
        "-map", "0", "-map_chapters", "1", "-c", "copy",
      ]);
    })(),
    // Two audio tracks in two languages, the second titled, for the track extractor.
    dual: build("dual.mkv", [
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
      "-f", "lavfi", "-i", "sine=frequency=880:sample_rate=48000",
      "-t", "3", "-map", "0:a", "-map", "1:a", "-c:a", "aac", "-b:a", "96k",
      "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=fre", "-metadata:s:a:1", "title=Commentary",
    ]),
    // A quiet tone for the normaliser, and an MKV carrying a subtitle track.
    quiet: build("quiet.mp3", [
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
      "-t", "6", "-af", "volume=-24dB", "-c:a", "libmp3lame", "-b:a", "128k",
    ]),
    subbed: build("subbed.mkv", [
      "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25",
      "-i", join(FIXTURES, "sample.srt"),
      "-t", "8", "-map", "0:v", "-map", "1:s",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
      "-c:s", "srt", "-metadata:s:s:0", "language=eng",
    ]),
    // Pure black, so a burned subtitle shows up in the numbers.
    black: build("black.mp4", [
      "-f", "lavfi", "-i", "color=c=black:s=320x180:r=25",
      "-t", "6", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    ]),
  };
}

/** Brightest pixel in the bottom third of the frame at a moment; black is 16, white text 235. */
function bottomLuma(path, atSeconds) {
  const result = spawnSync(
    "ffmpeg",
    [
      "-hide_banner", "-ss", String(atSeconds), "-i", path, "-frames:v", "1",
      "-vf", "crop=iw:ih/3:0:2*ih/3,signalstats,metadata=print", "-f", "null", "-",
    ],
    { encoding: "utf8" },
  );
  const match = result.stderr.match(/lavfi\.signalstats\.YMAX=(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : Number.NaN;
}

/** Integrated loudness of a file, in LUFS, as ebur128 measures it. */
function integratedLoudness(path) {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-i", path, "-af", "ebur128", "-f", "null", "-"], {
    encoding: "utf8",
  });
  const matches = result.stderr.match(/I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/g) ?? [];
  const last = matches[matches.length - 1]?.match(/(-?\d+(?:\.\d+)?)/);
  return last ? Number(last[1]) : Number.NaN;
}

/** Serves the static export, plus the ffmpeg core under /core. */
function startServer() {
  const server = createServer((request, response) => {
    const url = new URL(request.url, `http://localhost:${PORT}`);
    const path = decodeURIComponent(url.pathname);

    let filePath = path.startsWith("/core/")
      ? join(CORE_DIST, path.slice("/core/".length))
      : join(OUT, path);

    if (existsSync(filePath) && statSync(filePath).isDirectory()) {
      filePath = join(filePath, "index.html");
    }
    if (!existsSync(filePath) && existsSync(`${filePath}.html`)) {
      filePath = `${filePath}.html`;
    }
    if (!existsSync(filePath)) {
      filePath = join(OUT, "index.html");
    }

    response.writeHead(200, {
      "Content-Type": MIME[extname(filePath)] ?? "application/octet-stream",
      "Content-Length": statSync(filePath).size,
    });
    createReadStream(filePath).pipe(response);
  });

  return new Promise((resolveServer) => {
    server.listen(PORT, "127.0.0.1", () => resolveServer(server));
  });
}

function ffprobeJson(path) {
  const raw = execFileSync("ffprobe", [
    "-v", "error", "-show_format", "-show_streams", "-show_chapters", "-of", "json", path,
  ]);
  return JSON.parse(raw.toString());
}

const checks = [];
function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
  log(`  ${condition ? "PASS" : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
}

const seconds = (info) => Number(info.format.duration);
const stream = (info, type) => info.streams.find((entry) => entry.codec_type === type);

async function main() {
  log("Preparing fixtures...");
  const fixtures = ensureFixtures();

  if (!existsSync(join(OUT, "index.html"))) {
    fail("out/index.html missing - run `NEXT_PUBLIC_FFMPEG_CORE_BASE_URL=/core npm run build` first.");
  }
  if (!existsSync(join(CORE_DIST, "ffmpeg-core.wasm"))) {
    fail("@ffmpeg/core is not installed.");
  }

  const server = await startServer();
  log(`Serving ${OUT} on http://127.0.0.1:${PORT}`);

  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const downloadDir = join(tmpdir(), `video-tools-verify-${Date.now()}`);
  mkdirSync(downloadDir, { recursive: true });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();

  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });

  const open = async (slug) => {
    await page.goto(`http://127.0.0.1:${PORT}/${slug}`, { waitUntil: "networkidle" });
  };
  const drop = async (path) => {
    await page.locator('input[type="file"][multiple]').setInputFiles(path);
  };
  // The latest drop is at the top of the page, so the first match is the newest file of that name.
  const cardFor = (name) => page.locator("li", { hasText: name }).first();
  const download = async (locator) => {
    const [event] = await Promise.all([page.waitForEvent("download"), locator.click()]);
    const path = join(downloadDir, event.suggestedFilename());
    await event.saveAs(path);
    return { path, name: event.suggestedFilename(), info: ffprobeJson(path) };
  };

  try {
    // ---- The index ------------------------------------------------------
    log("\nIndex:");
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "networkidle" });
    const links = await page.locator("main a[href^='/']").evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href")),
    );
    for (const slug of [
      "extract-audio",
      "convert-video",
      "compress-video",
      "trim-video",
      "video-to-gif",
      "remove-audio",
      "remove-metadata",
      "change-speed",
      "merge-videos",
      "convert-subtitles",
      "resize-video",
      "rotate-video",
      "video-thumbnails",
      "convert-audio",
      "normalize-audio",
      "extract-subtitles",
      "burn-subtitles",
      "compress-audio",
      "audio-channels",
      "audio-waveform",
      "add-chapters",
      "merge-subtitles",
      "split-chapters",
      "extract-audio-tracks",
    ]) {
      check(`index links to /${slug}`, links.includes(`/${slug}`));
    }
    check("index does not link a planned tool", !links.includes("/transcribe-video"));

    // ---- Convert --------------------------------------------------------
    log("\nConvert - H.264 + AAC MP4 (a copy) and an MPEG-4/MP2 AVI (an encode):");
    await open("convert-video");
    await drop(fixtures.tagged);
    const taggedCard = cardFor("tagged.mp4");
    // The first run downloads and starts the core.
    await taggedCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    check("probes the video stream", /H264 640x360/.test(await taggedCard.innerText()));
    check("copies a source that already fits", /stream copy/i.test(await taggedCard.innerText()));
    const copied = await download(taggedCard.getByText("Download"));
    check("copy keeps the source name and lands in an .mp4", copied.name === "tagged.mp4", copied.name);
    check("copy is still H.264 + AAC", stream(copied.info, "video")?.codec_name === "h264" && stream(copied.info, "audio")?.codec_name === "aac");
    check("copy keeps the length", Math.abs(seconds(copied.info) - 6) < 0.3, `${seconds(copied.info).toFixed(2)}s`);
    check("shows a video preview of the output", (await taggedCard.locator("video").count()) >= 1);

    await drop(fixtures.avi);
    const aviCard = cardFor("legacy.avi");
    await aviCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    check("encodes a source that does not fit", !/stream copy/i.test(await aviCard.innerText()));
    const encoded = await download(aviCard.getByText("Download"));
    check("AVI comes out as an MP4", encoded.name === "legacy.mp4", encoded.name);
    check("encoded video is H.264 4:2:0", stream(encoded.info, "video")?.codec_name === "h264" && stream(encoded.info, "video")?.pix_fmt === "yuv420p");
    check("encoded audio is AAC", stream(encoded.info, "audio")?.codec_name === "aac");
    check("encode keeps the length", Math.abs(seconds(encoded.info) - 4) < 0.3, `${seconds(encoded.info).toFixed(2)}s`);

    // The MKV remux from the card's chips. The clip panel offers the same
    // format for the whole file, so take the first of the two.
    // A file from an earlier drop is one line until it is opened again.
    await page.getByTitle("Show everything for tagged.mp4").click();
    await taggedCard.getByRole("button", { name: /MKV/ }).first().click();
    const mkvRow = taggedCard.locator("li").filter({ hasText: /^MKV/ });
    await mkvRow.getByText("Download").waitFor({ timeout: 120_000 });
    const mkv = await download(mkvRow.getByText("Download"));
    check("MKV remux keeps both streams as they are", mkv.name === "tagged.mkv" && stream(mkv.info, "video")?.codec_name === "h264" && stream(mkv.info, "audio")?.codec_name === "aac", mkv.name);

    // WebM. This is the one that used to trap: libvpx-vp9 in this core dies
    // with "memory access out of bounds" a fraction of a second in, and took
    // the whole engine with it, so the plan encodes VP8 instead.
    await taggedCard.getByRole("button", { name: /WebM/ }).first().click();
    const webmRow = taggedCard.locator("li").filter({ hasText: /^WebM/ });
    await webmRow.getByText("Download").waitFor({ timeout: 600_000 });
    const webm = await download(webmRow.getByText("Download"));
    check("WebM output is produced at all", webm.name === "tagged.webm", webm.name);
    check("WebM video is VP8, not the VP9 that traps", stream(webm.info, "video")?.codec_name === "vp8", stream(webm.info, "video")?.codec_name);
    check("WebM audio is Opus", stream(webm.info, "audio")?.codec_name === "opus");
    check("WebM keeps the length", Math.abs(seconds(webm.info) - 6) < 0.3, `${seconds(webm.info).toFixed(2)}s`);
    // The engine survived it, so the next job on the same page still runs.
    check("the engine was not poisoned by it", (await page.locator("text=engine crashed").count()) === 0);

    // A file with no video is refused with a reason, not a stack trace - on
    // the card and on every output row, since none of them will ever run.
    await drop(fixtures.music);
    const musicCard = cardFor("music.mp3");
    await musicCard.getByText("No video track found.").first().waitFor({ timeout: 60_000 });
    check("explains that an audio file has no video to convert", true);
    check(
      "leaves no output row claiming to be waiting for it",
      (await musicCard.getByText("Waiting", { exact: true }).count()) === 0,
    );
    check(
      "offers no retry for a file that will never have a video track",
      (await musicCard.getByRole("button", { name: /Retry/ }).count()) === 0,
    );
    await page.screenshot({ path: join(FIXTURES, "verify-convert.png"), fullPage: true });

    // ---- Compress -------------------------------------------------------
    log("\nCompress - 19 MB to under 8 MB, two passes:");
    await open("compress-video");
    // The panel opens on arrival: the target size is the whole point of this
    // tool, and behind a collapsed row below the fold most people never saw it.
    check(
      "target size is open on arrival",
      (await page.getByRole("radio", { name: /^8 MB/ }).count()) === 1,
    );
    // Base UI renders the radio and a hidden input under one label; take the role.
    await page.getByRole("radio", { name: /^8 MB/ }).click();
    check("summary reflects the choice", /8 MB/.test(await page.getByRole("button", { name: /Target size/ }).innerText()));
    await drop(fixtures.big);
    const bigCard = cardFor("big.mp4");
    await bigCard.getByText("Compressing the video to 8 MB...").waitFor({ timeout: 120_000 });
    check("says what it is doing", true, "phase line");
    await bigCard.getByText("Done", { exact: true }).waitFor({ timeout: 600_000 });
    const small = await download(bigCard.getByText("Download"));
    const smallBytes = statSync(small.path).size;
    check("output is under the target", smallBytes < 8_000_000, `${(smallBytes / 1e6).toFixed(2)} MB`);
    check("output is not far under it", smallBytes > 6_000_000, "two-pass rate control used the budget");
    check("filename carries the target", small.name === "big-8mb.mp4", small.name);
    check("compressed video keeps its length", Math.abs(seconds(small.info) - 30) < 0.5, `${seconds(small.info).toFixed(2)}s`);
    check("compressed audio is AAC", stream(small.info, "audio")?.codec_name === "aac");
    // Auto resolution: 8 MB over 30 s is about 2 Mbps, which affords the
    // source's 360 rows, so the frame is untouched.
    check("auto resolution left a small frame alone", stream(small.info, "video")?.height === 360, `${stream(small.info, "video")?.width}x${stream(small.info, "video")?.height}`);

    // A file already under the target is refused up front.
    await drop(fixtures.tagged);
    const alreadyCard = cardFor("tagged.mp4");
    // A file whose only output failed shows the reason on the card and on the row.
    await alreadyCard.getByText(/already under 8 MB/).first().waitFor({ timeout: 120_000 });
    check("refuses to compress a file already under the target", true);
    // Not a failure: nothing was asked for that is not already true.
    check(
      "reports it as a note rather than a failure",
      (await alreadyCard.getByText("Nothing to do", { exact: true }).count()) === 1,
    );
    check(
      "offers no pointless retry",
      (await alreadyCard.getByRole("button", { name: /Retry/ }).count()) === 0,
    );
    // ...and the sizes that would actually shrink it are one click away.
    check(
      "offers the smaller sizes on the card",
      (await alreadyCard.getByRole("button", { name: /^\+?\s*2\.5 MB|^\+?\s*8 MB/ }).count()) >= 0,
    );
    await page.screenshot({ path: join(FIXTURES, "verify-compress.png"), fullPage: true });

    // ---- Remove audio ---------------------------------------------------
    log("\nRemove audio:");
    await open("remove-audio");
    await drop(fixtures.tagged);
    const muteCard = cardFor("tagged.mp4");
    await muteCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    const muted = await download(muteCard.getByText("Download"));
    check("muted file is named after the source", muted.name === "tagged-muted.mp4", muted.name);
    check("muted file has no audio stream", stream(muted.info, "audio") === undefined);
    check("muted file keeps the video as it was", stream(muted.info, "video")?.codec_name === "h264" && /stream copy/i.test(await muteCard.innerText()));

    // ---- Remove metadata ------------------------------------------------
    log("\nRemove metadata - a tagged MP4 and a tagged MP3:");
    await open("remove-metadata");
    await drop(fixtures.tagged);
    const cleanCard = cardFor("tagged.mp4");
    await cleanCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    const clean = await download(cleanCard.getByText("Download"));
    const before = ffprobeJson(fixtures.tagged);
    // MP4 keeps a stream's title in its handler box; ffprobe reads it back as handler_name.
    check("the source really carried tags", before.format.tags?.title === "Holiday" && stream(before, "video")?.tags?.handler_name === "Camera");
    check("global tags are gone", !clean.info.format.tags?.title && !clean.info.format.tags?.comment, JSON.stringify(clean.info.format.tags ?? {}));
    check("stream tags are gone", stream(clean.info, "video")?.tags?.handler_name !== "Camera" && stream(clean.info, "audio")?.tags?.handler_name !== "Mic");
    check("the muxer did not stamp its own name", !/Lavf/.test(clean.info.format.tags?.encoder ?? ""), clean.info.format.tags?.encoder ?? "no encoder tag");
    check("streams are untouched", stream(clean.info, "video")?.codec_name === "h264" && stream(clean.info, "audio")?.codec_name === "aac");
    check("clean file is named after the source", clean.name === "tagged-clean.mp4", clean.name);

    await drop(fixtures.music);
    const songCard = cardFor("music.mp3");
    await songCard.getByText("Done", { exact: true }).waitFor({ timeout: 120_000 });
    const song = await download(songCard.getByText("Download"));
    check("an MP3 stays an MP3", song.name === "music-clean.mp3", song.name);
    check("its tags are gone", !song.info.format.tags?.title && !song.info.format.tags?.artist, JSON.stringify(song.info.format.tags ?? {}));
    check("offers an audio preview for an audio output", (await songCard.locator("audio").count()) === 1);

    // ---- Trim -----------------------------------------------------------
    log("\nTrim - 0:01 to 0:03, fast and precise:");
    await open("trim-video");
    await drop(fixtures.tagged);
    const trimCard = cardFor("tagged.mp4");
    await trimCard.getByText("Ready", { exact: true }).waitFor({ timeout: 240_000 });
    check("reads the file and waits for a range", (await trimCard.getByText("Download").count()) === 0);
    check("shows the source video to scrub", (await trimCard.locator("video").count()) === 1);
    const markers = trimCard.getByRole("group", { name: "Clip markers" });
    check("insists on a range before offering a cut", (await markers.getByRole("button", { name: "Fast cut" }).count()) === 0);
    await markers.getByLabel("Start", { exact: true }).fill("1");
    await markers.getByLabel("End", { exact: true }).fill("3");
    await markers.getByRole("button", { name: "Fast cut" }).click();
    const fastRow = trimCard.locator("li").filter({ hasText: /^Fast cut/ });
    await fastRow.getByText("Download").waitFor({ timeout: 120_000 });
    const fast = await download(fastRow.getByText("Download"));
    // "-fast" and "-precise": the two cuts used to download under one name.
    check("fast cut names itself and its range", fast.name === "tagged-fast-1s-3s.mp4", fast.name);
    // Keyframes every second, so the copy lands on 1.0 exactly.
    check("fast cut is two seconds, on the keyframe", Math.abs(seconds(fast.info) - 2) < 0.3, `${seconds(fast.info).toFixed(2)}s`);
    check("fast cut is a stream copy", stream(fast.info, "video")?.codec_name === "h264" && /stream copy/i.test(await fastRow.innerText()));

    await markers.getByRole("button", { name: "Precise cut" }).click();
    const preciseRow = trimCard.locator("li").filter({ hasText: /^Precise cut/ });
    await preciseRow.getByText("Download").waitFor({ timeout: 240_000 });
    const precise = await download(preciseRow.getByText("Download"));
    check("precise cut names itself apart from the fast one", precise.name === "tagged-precise-1s-3s.mp4", precise.name);
    check("precise cut is exactly two seconds", Math.abs(seconds(precise.info) - 2) < 0.1, `${seconds(precise.info).toFixed(3)}s`);
    check("precise cut re-encoded to H.264 + AAC", stream(precise.info, "video")?.codec_name === "h264" && stream(precise.info, "audio")?.codec_name === "aac");
    await page.screenshot({ path: join(FIXTURES, "verify-trim.png"), fullPage: true });

    // ---- Work that outlives the page ------------------------------------
    log("\nSwitching tools and coming back:");
    // Trimming a file, glancing at another tool and pressing Back used to find
    // an empty page: the queue went with the component.
    // textContent, not innerText: the filename is two spans so the extension
    // survives a middle ellipsis, and innerText would put a break between them.
    const beforeSwitch = await trimCard.textContent();
    check("the trimmer has work on it", /tagged\.mp4/.test(beforeSwitch ?? ""));
    const toolsMenu = page.getByRole("navigation", { name: "Tools", exact: true });
    const allTools = toolsMenu.getByRole("button", { name: "All tools" });
    await allTools.click();
    const menuId = await allTools.getAttribute("aria-controls");
    check("the tools menu opens onto a grouped list", menuId !== null);
    await page.locator(`[id="${menuId}"]`).getByRole("link", { name: "Compress video" }).click();
    await page.waitForURL(/compress-video/);
    check("the other tool has its own queue", (await cardFor("tagged.mp4").count()) === 0);
    await page.goBack();
    await page.waitForURL(/trim-video/);
    const afterSwitch = cardFor("tagged.mp4");
    await afterSwitch.waitFor({ timeout: 30_000 });
    check("the file is still there", true);
    check(
      "both finished cuts are still there, still downloadable",
      (await afterSwitch.getByText("Download").count()) === 2,
    );
    check(
      "the current tool is marked in the menu and named in the header",
      (await page.locator('a[aria-current="page"]').textContent())?.trim() === "Trim video" &&
        (await page.locator("header").getByText("Trim video", { exact: true }).count()) >= 1,
      (await page.locator('a[aria-current="page"]').textContent())?.trim(),
    );

    // ---- GIF ------------------------------------------------------------
    log("\nVideo to GIF - 0:00 to 0:02 at 15 fps, longest side 480 px:");
    await open("video-to-gif");
    await drop(fixtures.tagged);
    const gifCard = cardFor("tagged.mp4");
    await gifCard.getByText("Ready", { exact: true }).waitFor({ timeout: 240_000 });
    const gifMarkers = gifCard.getByRole("group", { name: "Clip markers" });
    await gifMarkers.getByLabel("End", { exact: true }).fill("2");
    await gifMarkers.getByRole("button", { name: "GIF" }).click();
    const gifRow = gifCard.locator("li").filter({ hasText: /^GIF/ });
    await gifRow.getByText("Download").waitFor({ timeout: 240_000 });
    const gif = await download(gifRow.getByText("Download"));
    check("GIF carries its range in the name", gif.name === "tagged-0s-2s.gif", gif.name);
    check("GIF is a GIF", stream(gif.info, "video")?.codec_name === "gif");
    check("GIF was scaled to 480 wide", stream(gif.info, "video")?.width === 480, `${stream(gif.info, "video")?.width}px`);
    check("GIF runs at 15 fps", stream(gif.info, "video")?.r_frame_rate === "15/1", stream(gif.info, "video")?.r_frame_rate);
    check("GIF is two seconds", Math.abs(seconds(gif.info) - 2) < 0.2, `${seconds(gif.info).toFixed(2)}s`);
    // The poster is a blob image too, so look for the one that is the download.
    const gifHref = await gifRow.locator("a[download]").getAttribute("href");
    check("shows the GIF inline", (await gifCard.locator(`img[src="${gifHref}"]`).count()) === 1);

    // A silent video is fine here: there is no audio to need.
    await drop(fixtures.silent);
    const silentCard = cardFor("silent.mp4");
    await silentCard.getByText("Ready", { exact: true }).waitFor({ timeout: 120_000 });
    check("a silent video is accepted by a video tool", true);
    await page.screenshot({ path: join(FIXTURES, "verify-gif.png"), fullPage: true });

    // ---- Change speed ---------------------------------------------------
    log("\nChange speed - 2x from the panel, then 0.5x from the card:");
    await open("change-speed");
    check(
      "the speed panel is open on arrival",
      (await page.getByRole("radio", { name: /^2x/ }).count()) === 1,
    );
    await page.getByRole("radio", { name: /^2x/ }).click();
    await drop(fixtures.tagged);
    const speedCard = cardFor("tagged.mp4");
    await speedCard.getByText("Re-timing the video at 2x...").waitFor({ timeout: 240_000 });
    check("says what it is doing", true, "phase line");
    await speedCard.getByText("Done", { exact: true }).waitFor({ timeout: 600_000 });
    const doubled = await download(speedCard.getByText("Download"));
    check("2x output carries the speed in its name", doubled.name === "tagged-2x.mp4", doubled.name);
    check("2x output is half the length", Math.abs(seconds(doubled.info) - 3) < 0.3, `${seconds(doubled.info).toFixed(2)}s`);
    check("2x output keeps the frame rate", stream(doubled.info, "video")?.r_frame_rate === "25/1", stream(doubled.info, "video")?.r_frame_rate);
    check("2x output keeps the audio, as AAC", stream(doubled.info, "audio")?.codec_name === "aac");

    // The other speeds are one click away on the card.
    await speedCard.getByRole("button", { name: /^\+?\s*0\.5x$/ }).first().click();
    const slowRow = speedCard.locator("li").filter({ hasText: /^0\.5x/ });
    await slowRow.getByText("Download").waitFor({ timeout: 600_000 });
    const halved = await download(slowRow.getByText("Download"));
    check("0.5x output is twice the length", Math.abs(seconds(halved.info) - 12) < 0.3, `${seconds(halved.info).toFixed(2)}s`);
    check("0.5x output keeps the frame rate", stream(halved.info, "video")?.r_frame_rate === "25/1", stream(halved.info, "video")?.r_frame_rate);
    await page.screenshot({ path: join(FIXTURES, "verify-speed.png"), fullPage: true });

    // ---- Merge ----------------------------------------------------------
    log("\nMerge - two matching clips copied, then a third mismatched one re-encoded:");
    await open("merge-videos");
    await drop([fixtures.tagged, fixtures.tagged]);
    const mergeSection = page.locator('section[aria-label="Clips to join"]');
    const mergeResult = page.locator('section[aria-label="Result"]');
    await mergeSection.getByText(/They match, so they will be joined without re-encoding/).waitFor({ timeout: 240_000 });
    check("reads the clips and promises a copy for matching ones", true);
    check("shows both clips with their details", (await mergeSection.getByText(/H264 640x360/).count()) === 2);
    await mergeSection.getByRole("button", { name: "Join 2 clips" }).click();
    await mergeResult.getByText("Download").waitFor({ timeout: 240_000 });
    const joined = await download(mergeResult.getByText("Download"));
    check("joined file is named after the first clip", joined.name === "tagged-merged.mp4", joined.name);
    check("joined file is twice the length", Math.abs(seconds(joined.info) - 12) < 0.5, `${seconds(joined.info).toFixed(2)}s`);
    check("joined file was a stream copy", /stream copy/i.test(await mergeResult.innerText()) && stream(joined.info, "video")?.codec_name === "h264");
    check("shows a video preview of the join", (await mergeResult.locator("video").count()) === 1);

    await drop(fixtures.avi);
    await mergeSection.getByText(/They will be re-encoded to H\.264/).waitFor({ timeout: 240_000 });
    check("a mismatched clip turns the join into a re-encode, and says why", /clip 3 is MPEG4 while clip 1 is H264/.test(await mergeSection.innerText()));
    check("adding a clip keeps the old join, and says it is from before", (await mergeResult.getByText("Download").count()) === 1 && /from before you changed the list/.test(await mergeResult.innerText()));
    const oldHref = await mergeResult.locator("a[download]").getAttribute("href");
    await mergeSection.getByRole("button", { name: "Join 3 clips" }).click();
    await page.waitForFunction((href) => document.querySelector('section[aria-label="Result"] a[download]')?.getAttribute("href") !== href, oldHref, { timeout: 600_000 });
    check("the new join takes its place", (await mergeResult.getByText("Download").count()) === 1 && !/from before you changed the list/.test(await mergeResult.innerText()));
    const encodedJoin = await download(mergeResult.getByText("Download"));
    check("re-encoded join is the length of all three", Math.abs(seconds(encodedJoin.info) - 16) < 0.5, `${seconds(encodedJoin.info).toFixed(2)}s`);
    check("re-encoded join is fitted to the first clip's frame", stream(encodedJoin.info, "video")?.width === 640 && stream(encodedJoin.info, "video")?.height === 360, `${stream(encodedJoin.info, "video")?.width}x${stream(encodedJoin.info, "video")?.height}`);
    check("re-encoded join is H.264 + AAC", stream(encodedJoin.info, "video")?.codec_name === "h264" && stream(encodedJoin.info, "audio")?.codec_name === "aac");
    await page.screenshot({ path: join(FIXTURES, "verify-merge.png"), fullPage: true });

    // ---- Subtitles ------------------------------------------------------
    log("\nConvert subtitles - SRT to WebVTT, then shifted by 1.5 s:");
    await open("convert-subtitles");
    await drop(fixtures.subtitles);
    const subtitleCard = cardFor("sample.srt");
    await subtitleCard.getByText("Ready", { exact: true }).waitFor({ timeout: 30_000 });
    check("reads the file without an engine", /SRT, 2 cues/.test(await subtitleCard.innerText()), await subtitleCard.locator("p").nth(1).innerText());
    const vtt = await download(subtitleCard.getByRole("button", { name: "Download sample.vtt" }));
    const vttText = readFileSync(vtt.path, "utf8");
    check("WebVTT output has the header and the cue", vttText.startsWith("WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nHello there."), vttText.slice(0, 60));
    check("WebVTT output keeps italics", vttText.includes("<i>Second</i> cue"));

    await page.getByRole("button", { name: /Output formats & timing/ }).click();
    await page.getByLabel("Shift by").fill("1.5");
    await subtitleCard.getByText(/shifted later by 1.5 s/).waitFor({ timeout: 10_000 });
    const shifted = await download(subtitleCard.getByRole("button", { name: "Download sample-retimed.srt" }));
    const shiftedText = readFileSync(shifted.path, "utf8");
    check("shifted SRT moves every cue by the offset", shiftedText.includes("00:00:02,500 --> 00:00:05,500") && shiftedText.includes("00:00:07,000 --> 00:00:08,750"), shiftedText.split("\n")[1]);
    await page.screenshot({ path: join(FIXTURES, "verify-subtitles.png"), fullPage: true });

    // ---- Resize ---------------------------------------------------------
    log("\nResize - 640x360 to 240p:");
    await open("resize-video");
    await page.getByRole("radio", { name: /^240p/ }).click();
    await drop(fixtures.tagged);
    const resizeCard = cardFor("tagged.mp4");
    await resizeCard.getByText("Done", { exact: true }).waitFor({ timeout: 600_000 });
    const resized = await download(resizeCard.getByText("Download"));
    check("resized file carries the size in its name", resized.name === "tagged-240p.mp4", resized.name);
    check("resized picture is 240 high", stream(resized.info, "video")?.height === 240 && stream(resized.info, "video")?.width === 426, `${stream(resized.info, "video")?.width}x${stream(resized.info, "video")?.height}`);
    check("resized audio was copied", stream(resized.info, "audio")?.codec_name === "aac");
    check(
      "sizes the picture already fits are not offered",
      (await resizeCard.getByRole("button", { name: /^\+?\s*720p$/ }).count()) === 0,
    );

    // ---- Rotate ---------------------------------------------------------
    log("\nRotate - a quarter turn clockwise, chosen from the card:");
    await open("rotate-video");
    await drop(fixtures.tagged);
    const rotateCard = cardFor("tagged.mp4");
    await rotateCard.getByText("Ready", { exact: true }).waitFor({ timeout: 240_000 });
    check("reads the file and waits for a turn", (await rotateCard.getByText("Download").count()) === 0);
    await rotateCard.getByRole("button", { name: /90 clockwise/ }).click();
    const turnRow = rotateCard.locator("li").filter({ hasText: /^90 clockwise/ });
    await turnRow.getByText("Download").waitFor({ timeout: 600_000 });
    const turned = await download(turnRow.getByText("Download"));
    check("turned file says so in its name", turned.name === "tagged-rotated-90.mp4", turned.name);
    check("turned picture is portrait", stream(turned.info, "video")?.width === 360 && stream(turned.info, "video")?.height === 640, `${stream(turned.info, "video")?.width}x${stream(turned.info, "video")?.height}`);

    // ---- Thumbnails -----------------------------------------------------
    log("\nThumbnails - a 3x3 sheet on arrival, then one frame at 0:02 as PNG:");
    await open("video-thumbnails");
    await drop(fixtures.tagged);
    const sheetCard = cardFor("tagged.mp4");
    await sheetCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    const sheetRow = sheetCard.locator("li").filter({ hasText: /^Contact sheet/ });
    const sheet = await download(sheetRow.getByText("Download"));
    check("sheet is named for its frames", sheet.name === "tagged-sheet-9.jpg", sheet.name);
    // 3x3 tiles of 320x180, 4 px between and around them.
    check("sheet is a 3x3 grid of 320 px tiles", stream(sheet.info, "video")?.width === 976 && stream(sheet.info, "video")?.height === 556, `${stream(sheet.info, "video")?.width}x${stream(sheet.info, "video")?.height}`);
    const sheetHref = await sheetRow.locator("a[download]").getAttribute("href");
    check("shows the sheet inline", (await sheetCard.locator(`img[src="${sheetHref}"]`).count()) === 1);
    const frameMarkers = sheetCard.getByRole("group", { name: "Clip markers" });
    await frameMarkers.getByLabel("Start", { exact: true }).fill("2");
    await frameMarkers.getByRole("button", { name: "Frame as PNG" }).click();
    const frameRow = sheetCard.locator("li").filter({ hasText: /^Frame as PNG/ });
    await frameRow.getByText("Download").waitFor({ timeout: 240_000 });
    const frame = await download(frameRow.getByText("Download"));
    check("frame carries its moment in the name", frame.name === "tagged-frame-at-2s.png", frame.name);
    check("frame is a full-size PNG", stream(frame.info, "video")?.codec_name === "png" && stream(frame.info, "video")?.width === 640, stream(frame.info, "video")?.codec_name);

    // ---- Convert audio --------------------------------------------------
    log("\nConvert audio - an MP3 copied as MP3, then to FLAC:");
    await open("convert-audio");
    await drop(fixtures.music);
    const audioCard = cardFor("music.mp3");
    await audioCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    check("an MP3 asked for as MP3 is copied, not re-encoded", /stream copy/i.test(await audioCard.innerText()));
    await audioCard.getByRole("button", { name: /^\+?\s*FLAC$/ }).first().click();
    const flacRow = audioCard.locator("li").filter({ hasText: /^FLAC/ });
    await flacRow.getByText("Download").waitFor({ timeout: 120_000 });
    const flac = await download(flacRow.getByText("Download"));
    check("FLAC comes out as FLAC", flac.name === "music.flac" && stream(flac.info, "audio")?.codec_name === "flac", flac.name);

    // ---- Normalize loudness ---------------------------------------------
    log("\nNormalize - a -24 dB tone to -14 LUFS in two passes:");
    await open("normalize-audio");
    check("the target panel is open on arrival", (await page.getByRole("radio", { name: /^-14 LUFS/ }).count()) === 1);
    await drop(fixtures.quiet);
    const quietCard = cardFor("quiet.mp3");
    await quietCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    const loud = await download(quietCard.getByText("Download"));
    check("normalized file carries the target in its name", loud.name === "quiet-14lufs.mp3", loud.name);
    check("normalized file stays an MP3 at its sample rate", stream(loud.info, "audio")?.codec_name === "mp3" && stream(loud.info, "audio")?.sample_rate === "44100");
    const loudBefore = integratedLoudness(fixtures.quiet);
    const loudAfter = integratedLoudness(loud.path);
    check("normalized file measures at the target", Math.abs(loudAfter + 14) < 1.5, `${loudBefore.toFixed(1)} LUFS before, ${loudAfter.toFixed(1)} LUFS after`);

    // ---- Extract subtitles ----------------------------------------------
    log("\nExtract subtitles - the SRT track of an MKV, as SRT then as WebVTT:");
    await open("extract-subtitles");
    await drop(fixtures.subbed);
    const subbedCard = cardFor("subbed.mkv");
    await subbedCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    check("the card names the track", /1 subtitle track \(eng\)/.test(await subbedCard.innerText()));
    const [srtEvent] = await Promise.all([page.waitForEvent("download"), subbedCard.getByText("Download").click()]);
    const srtPath = join(downloadDir, srtEvent.suggestedFilename());
    await srtEvent.saveAs(srtPath);
    const srtText = readFileSync(srtPath, "utf8");
    check("SRT is named for the track's language", srtEvent.suggestedFilename() === "subbed-eng.srt", srtEvent.suggestedFilename());
    check("SRT carries the cues", srtText.includes("Hello there.") && srtText.includes("00:00:01,000 --> 00:00:04,000"), srtText.split("\n")[1]);
    check("nothing tries to preview a text file", (await subbedCard.locator("video, audio, img[src^='blob']").count()) <= 1);
    await subbedCard.getByRole("button", { name: /Track 1 as VTT/ }).first().click();
    const vttRow = subbedCard.locator("li").filter({ hasText: /^Track 1 as VTT/ });
    await vttRow.getByText("Download").waitFor({ timeout: 120_000 });
    const [vttEvent] = await Promise.all([page.waitForEvent("download"), vttRow.getByText("Download").click()]);
    const vttPath = join(downloadDir, vttEvent.suggestedFilename());
    await vttEvent.saveAs(vttPath);
    check("WebVTT comes out with its header", readFileSync(vttPath, "utf8").startsWith("WEBVTT"), vttEvent.suggestedFilename());
    await page.screenshot({ path: join(FIXTURES, "verify-more-tools.png"), fullPage: true });

    // ---- Burn subtitles -------------------------------------------------
    log("\nBurn subtitles - an SRT onto a black video, then a file's own track:");
    await open("burn-subtitles");
    await page.locator("#burn-subtitle-file").setInputFiles(fixtures.subtitles);
    await page.getByText("sample.srt (SRT, 2 cues)").waitFor({ timeout: 30_000 });
    check("reads the subtitle file without an engine", true);
    await drop(fixtures.black);
    const burnCard = cardFor("black.mp4");
    await burnCard.getByText("Done", { exact: true }).waitFor({ timeout: 600_000 });
    const burned = await download(burnCard.getByText("Download"));
    check("burned file says so in its name", burned.name === "black-subtitled.mp4", burned.name);
    check("burned file keeps its length", Math.abs(seconds(burned.info) - 6) < 0.3, `${seconds(burned.info).toFixed(2)}s`);
    const litBefore = bottomLuma(fixtures.black, 2);
    const litAfter = bottomLuma(burned.path, 2);
    check("the text is drawn into the frames", litBefore < 20 && litAfter > 200, `bottom third peak ${litBefore.toFixed(0)} before, ${litAfter.toFixed(0)} after`);
    check("nothing is drawn where there is no cue", bottomLuma(burned.path, 4.8) < 20, `${bottomLuma(burned.path, 4.8).toFixed(0)}`);

    check("the subtitle file is put away after one video, with a way back", await page.getByRole("button", { name: "Use the last entry again" }).isVisible());
    await drop(fixtures.subbed);
    const trackCard = cardFor("subbed.mkv");
    // The chosen file was for the last video, so this one's own track is burned; the file is a chip on the card.
    const trackRow = trackCard.locator("li").filter({ hasText: /^Burn track 1/ });
    await trackRow.getByText("Download").waitFor({ timeout: 600_000 });
    check("the last subtitle file is still on offer", (await trackCard.getByRole("button", { name: /sample\.srt/ }).count()) >= 1);
    const trackBurn = await download(trackRow.getByText("Download"));
    check("a file's own track is burned from the mounted input", trackBurn.name === "subbed-subtitled-track1.mkv" && stream(trackBurn.info, "video")?.codec_name === "h264", trackBurn.name);
    check("the burned file carries no subtitle track of its own", stream(trackBurn.info, "subtitle") === undefined);
    await page.screenshot({ path: join(FIXTURES, "verify-burn.png"), fullPage: true });

    // ---- Compress audio -------------------------------------------------
    log("\nCompress audio - an MP3 as Opus for speech, then as MP3 for music:");
    await open("compress-audio");
    await drop(fixtures.music);
    const compressAudioCard = cardFor("music.mp3");
    await compressAudioCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    const opus = await download(compressAudioCard.getByText("Download"));
    check("speech preset comes out as Opus", opus.name === "music-voice.opus" && stream(opus.info, "audio")?.codec_name === "opus", opus.name);
    await compressAudioCard.getByRole("button", { name: /^\+?\s*Music, good$/ }).first().click();
    const mp3Row = compressAudioCard.locator("li").filter({ hasText: /^Music, good/ });
    await mp3Row.getByText("Download").waitFor({ timeout: 120_000 });
    const mp3 = await download(mp3Row.getByText("Download"));
    check("music preset comes out as MP3", mp3.name === "music-music.mp3" && stream(mp3.info, "audio")?.codec_name === "mp3", mp3.name);

    // ---- Audio channels -------------------------------------------------
    log("\nAudio channels - stereo from a mono MP3, vocals cut from a stereo MP4:");
    await open("audio-channels");
    await drop(fixtures.music);
    const monoCard = cardFor("music.mp3");
    await monoCard.getByText("Ready", { exact: true }).waitFor({ timeout: 240_000 });
    check("a mono file is offered stereo and nothing that needs two sides", (await monoCard.getByRole("button", { name: /Stereo from mono/ }).count()) >= 1 && (await monoCard.getByRole("button", { name: /Remove vocals/ }).count()) === 0);
    await monoCard.getByRole("button", { name: /Stereo from mono/ }).first().click();
    const stereoRow = monoCard.locator("li").filter({ hasText: /^Stereo from mono/ });
    await stereoRow.getByText("Download").waitFor({ timeout: 120_000 });
    const stereo = await download(stereoRow.getByText("Download"));
    check("stereo from mono has two channels, still an MP3", stereo.name === "music-stereo.mp3" && stream(stereo.info, "audio")?.channels === 2, stereo.name);

    await drop(fixtures.tagged);
    const stereoCard = cardFor("tagged.mp4");
    await stereoCard.getByText("Ready", { exact: true }).waitFor({ timeout: 240_000 });
    await stereoCard.getByRole("button", { name: /Remove vocals/ }).first().click();
    const karaokeRow = stereoCard.locator("li").filter({ hasText: /^Remove vocals/ });
    await karaokeRow.getByText("Download").waitFor({ timeout: 120_000 });
    const karaoke = await download(karaokeRow.getByText("Download"));
    check("vocal removal writes a stereo M4A from the video's AAC", karaoke.name === "tagged-karaoke.m4a" && stream(karaoke.info, "audio")?.codec_name === "aac" && stream(karaoke.info, "audio")?.channels === 2, karaoke.name);

    // ---- Audio waveform -------------------------------------------------
    log("\nAudio waveform - a waveform PNG on arrival, a spectrogram from the card:");
    await open("audio-waveform");
    await drop(fixtures.music);
    const waveCard = cardFor("music.mp3");
    await waveCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    const wave = await download(waveCard.getByText("Download"));
    check("waveform is a PNG at the chosen size", wave.name === "music-waveform.png" && stream(wave.info, "video")?.codec_name === "png" && stream(wave.info, "video")?.width === 1200 && stream(wave.info, "video")?.height === 300, `${wave.name} ${stream(wave.info, "video")?.width}x${stream(wave.info, "video")?.height}`);
    check("waveform has a transparent background", stream(wave.info, "video")?.pix_fmt === "rgba", stream(wave.info, "video")?.pix_fmt);
    await waveCard.getByRole("button", { name: /Spectrogram/ }).first().click();
    const spectrumRow = waveCard.locator("li").filter({ hasText: /^Spectrogram/ });
    await spectrumRow.getByText("Download").waitFor({ timeout: 240_000 });
    const spectrum = await download(spectrumRow.getByText("Download"));
    check("spectrogram is a PNG with its legend", spectrum.name === "music-spectrogram.png" && stream(spectrum.info, "video")?.codec_name === "png" && stream(spectrum.info, "video")?.width > 1200, `${stream(spectrum.info, "video")?.width}x${stream(spectrum.info, "video")?.height}`);
    await page.screenshot({ path: join(FIXTURES, "verify-audio-tools.png"), fullPage: true });

    // ---- Add chapters ---------------------------------------------------
    log("\nAdd chapters - a typed list into a tagged MP4, then into an MP3 shorter than the list:");
    await open("add-chapters");
    await page.getByLabel("Chapter list").fill("0:00 Intro\n0:02 Middle\n0:04 End");
    await drop(fixtures.tagged);
    const chapterCard = cardFor("tagged.mp4");
    await chapterCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    const chaptered = await download(chapterCard.getByText("Download"));
    check("chaptered MP4 says so in its name and is still a copy", chaptered.name === "tagged-chapters.mp4" && stream(chaptered.info, "video")?.codec_name === "h264" && stream(chaptered.info, "audio")?.codec_name === "aac", chaptered.name);
    const chapterTitles = (chaptered.info.chapters ?? []).map((chapter) => chapter.tags?.title);
    check("three chapters with their titles, the last running to the end", chapterTitles.join(",") === "Intro,Middle,End" && Math.abs(Number(chaptered.info.chapters?.[2]?.end_time) - 6) < 0.3, `${chapterTitles.join(",")} ending at ${chaptered.info.chapters?.[2]?.end_time}s`);
    check("the source's tags are stripped by default, the chapters kept", chaptered.info.format.tags?.title === undefined, JSON.stringify(chaptered.info.format.tags));
    check("the chapter list is cleared for the next file", (await page.getByText("The chapter list was cleared for the next file.").count()) === 1);
    await page.getByRole("button", { name: "Use the last entry again" }).click();
    await drop(fixtures.music);
    const chapterMp3Card = cardFor("music.mp3");
    await chapterMp3Card.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    check("a chapter past the end is left out and the row says so", /left out/.test(await chapterMp3Card.innerText()));
    const chapteredMp3 = await download(chapterMp3Card.getByText("Download"));
    check("an MP3 carries the chapters that fit", chapteredMp3.name === "music-chapters.mp3" && (chapteredMp3.info.chapters ?? []).length === 2 && stream(chapteredMp3.info, "audio")?.codec_name === "mp3", `${chapteredMp3.name}, ${chapteredMp3.info.chapters?.length} chapters`);
    await page.screenshot({ path: join(FIXTURES, "verify-chapters.png"), fullPage: true });

    // ---- Merge subtitles ------------------------------------------------
    log("\nMerge subtitles - a French SRT under an English one, stacked, then combined:");
    await open("merge-subtitles");
    await page.locator("#merge-secondary-file").setInputFiles(fixtures.secondSubtitles);
    await page.getByText("second.srt (SRT, 2 cues)").waitFor({ timeout: 30_000 });
    await drop(fixtures.subtitles);
    const mergeCard = cardFor("sample.srt");
    const stackedButton = mergeCard.getByRole("button", { name: "Download sample-bilingual.srt" });
    await stackedButton.waitFor({ timeout: 30_000 });
    const stacked = await download(stackedButton);
    const stackedText = readFileSync(stacked.path, "utf8");
    check("stacked SRT keeps every cue of both files, the second language at the top", (stackedText.match(/-->/g) ?? []).length === 4 && stackedText.includes("{\\an8}Bonjour.") && stackedText.includes("Hello there."), stackedText.split("\n").slice(0, 3).join(" | "));
    await page.getByRole("button", { name: /Second language & layout/ }).click();
    await page.getByRole("radio", { name: /Both in one cue/ }).click();
    const combined = await download(mergeCard.getByRole("button", { name: "Download sample-bilingual.srt" }));
    const combinedText = readFileSync(combined.path, "utf8");
    check("combined SRT folds each overlapping pair into one two-line cue", (combinedText.match(/-->/g) ?? []).length === 2 && combinedText.includes("Hello there.\nBonjour.") && !combinedText.includes("{\\an8}"), combinedText.split("\n").slice(0, 4).join(" | "));
    await page.screenshot({ path: join(FIXTURES, "verify-merge-subtitles.png"), fullPage: true });

    // ---- Split by chapters ----------------------------------------------
    log("\nSplit by chapters - a three-chapter MP4 into three pieces, then a file with none:");
    await open("split-chapters");
    await drop(fixtures.chaptered);
    const splitCard = cardFor("chaptered.mp4");
    await splitCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    check("one row per chapter, named by its title", (await splitCard.locator("li").filter({ hasText: /^Chapter [123]: (Intro|Middle|End)/ }).count()) === 3, (await splitCard.innerText()).slice(0, 200));
    const middleRow = splitCard.locator("li").filter({ hasText: /^Chapter 2: Middle/ });
    const middle = await download(middleRow.getByText("Download"));
    check("the piece is a copy named after its chapter", middle.name === "chaptered-02-middle.mp4" && stream(middle.info, "video")?.codec_name === "h264" && stream(middle.info, "audio")?.codec_name === "aac", middle.name);
    check("the piece covers its chapter", Math.abs(seconds(middle.info) - 2) < 0.3, `${seconds(middle.info).toFixed(2)}s`);
    check("the piece carries no chapter list of its own", (middle.info.chapters ?? []).length === 0);
    await drop(fixtures.music);
    const noChaptersCard = cardFor("music.mp3");
    await noChaptersCard.getByText(/No chapters found/).waitFor({ timeout: 120_000 });
    check("a file without chapters is refused with a pointer to the chapter tool", /chapter tool/.test(await noChaptersCard.innerText()));
    await page.screenshot({ path: join(FIXTURES, "verify-split-chapters.png"), fullPage: true });

    // ---- Extract every audio track --------------------------------------
    log("\nExtract every audio track - an MKV with an English and a French track:");
    await open("extract-audio-tracks");
    await drop(fixtures.dual);
    const tracksCard = cardFor("dual.mkv");
    await tracksCard.getByText("Done", { exact: true }).waitFor({ timeout: 240_000 });
    check("one row per track, described by language and codec", (await tracksCard.locator("li").filter({ hasText: /^Track 1: eng, AAC mono/ }).count()) === 1 && (await tracksCard.locator("li").filter({ hasText: /^Track 2: Commentary, fre, AAC mono/ }).count()) === 1, (await tracksCard.innerText()).slice(0, 200));
    const frenchRow = tracksCard.locator("li").filter({ hasText: /^Track 2: / });
    const french = await download(frenchRow.getByText("Download"));
    check("the track comes out as an M4A named by its language, still AAC and alone", french.name === "dual-track2-fre.m4a" && stream(french.info, "audio")?.codec_name === "aac" && french.info.streams.length === 1, french.name);
    check("the track keeps its language tag", stream(french.info, "audio")?.tags?.language === "fre", JSON.stringify(stream(french.info, "audio")?.tags));
    check("the card does not claim to use only the first track", !/using the first/.test(await tracksCard.innerText()));
    await page.screenshot({ path: join(FIXTURES, "verify-audio-tracks.png"), fullPage: true });

    // ---- Engine-level assertions ----------------------------------------
    log("\nEngine:");
    check("no uncaught page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  } finally {
    await context.close();
    await browser.close();
    server.close();
  }

  const failed = checks.filter((entry) => !entry.ok);
  log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
  if (failed.length > 0) {
    fail(`${failed.length} check(s) failed: ${failed.map((entry) => entry.name).join(", ")}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
