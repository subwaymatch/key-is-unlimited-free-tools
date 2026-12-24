/**
 * Finding a tool by what someone types.
 *
 * People ask for the job in their own words - "heic to jpg", "combine pdf",
 * "unzip" - and the names on the page are ours. So a search looks through
 * the name, the one-line description and a few extra words, takes one word
 * for another that means the same, skips the words that say nothing, and
 * reads "x to y" as a direction, since MP4 to MP3 and MP3 to MP4 are two
 * different tools. A word nobody here uses is taken for the nearest one that
 * somebody does, and what is found comes back with the likeliest tool first,
 * which is the one Enter opens.
 */
import { CATEGORY_PAGES } from "./categories";
import { CATEGORY_LABELS, type ToolMeta } from "./tools";

/** Words a tool should be found by that are nowhere in its name or tagline. */
const EXTRA_WORDS: Readonly<Record<string, string>> = {
  "convert-video": "mp4 mov mkv avi webm m4v ts flv wmv mpeg h264 iphone",
  "compress-video": "discord whatsapp gmail 8mb 25mb mp4",
  "trim-video": "clip shorten mp4",
  "video-to-gif": "mp4 meme animated",
  "remove-audio": "silence sound mp4",
  "remove-metadata": "gps exif privacy anonymous",
  "change-speed": "fast slow motion timelapse time lapse 2x",
  "merge-videos": "mp4 append",
  "resize-video": "1080p 720p 4k instagram tiktok reels shorts story aspect ratio dimensions",
  "rotate-video": "flip sideways 90 degrees",
  "video-thumbnails": "screenshot still poster preview",
  "add-audio": "soundtrack background replace narration song",
  "sync-audio": "lip delay offset out",
  "gif-to-video": "animated",
  "add-watermark": "logo copyright text",
  "extract-frames": "screenshot stills images",
  "extract-audio": "mp3 m4a wav soundtrack rip youtube podcast",
  "convert-audio": "aac opus aiff alac wma",
  "normalize-audio": "volume level louder even spotify podcast",
  "compress-audio": "bitrate reduce size",
  "audio-channels": "stereo karaoke instrumental vocal remover",
  "audio-waveform": "visualizer spectrogram",
  "change-volume": "boost amplify gain louder decibel db",
  "change-audio-speed": "tempo slow fast podcast",
  "trim-audio": "ringtone clip shorten",
  "edit-tags": "id3 metadata mp3 artwork cover",
  "audio-to-video": "youtube podcast visualizer",
  "convert-subtitles": "sync shift delay captions timing",
  "burn-subtitles": "hardcode captions",
  "add-subtitles": "captions softsubs",
  "convert-image": "heif jpg tiff bmp gif iphone photo",
  "compress-image": "jpg png webp reduce kb",
  "resize-image": "pixels dimensions scale percent jpg png",
  "remove-image-metadata": "gps location privacy strip",
  "crop-image": "instagram aspect ratio",
  favicon: "ico icon",
  "merge-images": "collage join combine side by side",
  "extract-colours": "color palette picker hex",
  "pad-image": "square instagram border background no crop",
  "adjust-image": "greyscale brightness contrast invert filter",
  "round-image": "circle avatar profile",
  "split-image": "instagram grid carousel slice",
  "make-transparent": "remove background white png",
  "optimize-svg": "minify svgo",
  "passport-photo": "visa id 2x2",
  "create-qr-code": "barcode wifi",
  "read-qr-code": "scan decode barcode",
  "redact-image": "censor hide blur screenshot",
  "optimize-gif": "compress reduce smaller",
  "create-sprite-sheet": "spritesheet texture atlas",
  "images-to-pdf": "jpg jpeg png scan photo",
  "merge-pdf": "combine append",
  "split-pdf": "separate burst",
  "delete-pdf-pages": "remove",
  "pdf-to-images": "jpg jpeg png picture",
  "compress-pdf": "reduce size smaller email",
  "pdf-to-text": "txt copy",
  "extract-pdf-pages": "save separate",
  "reorder-pdf-pages": "rearrange move organize",
  "pdf-booklet": "2-up n-up imposition print",
  "resize-pdf-pages": "a4 letter scale",
  "crop-pdf": "trim",
  "remove-blank-pages": "empty delete",
  "add-image-to-pdf": "sign signature esign",
  "add-pdf-bookmarks": "outline contents toc",
  "protect-pdf": "encrypt lock",
  "unlock-pdf": "decrypt remove password restrictions",
  "epub-to-text": "ebook txt kindle",
  "edit-epub-metadata": "ebook calibre cover",
  "extract-email": "eml attachments",
  "open-msg": "msg viewer",
  "redact-pdf": "censor hide black out",
  "markdown-to-html": "md readme",
  checksum: "hash md5sum verify",
  "create-zip": "compress folder archive",
  "extract-zip": "unzip unpack decompress open",
  "convert-text-file": "utf8 utf-8 ansi crlf lf unicode",
  "encrypt-file": "password aes lock protect",
  "compare-files": "diff difference",
  "identify-file": "mime unknown extension",
  "extract-tar": "untar gunzip tgz unpack decompress open",
  "rename-files": "batch",
  "create-tar": "gzip compress archive",
  "inspect-certificate": "ssl tls x509 pem crt cer csr",
  "find-secrets": "leak credentials scan",
  "search-files": "grep find text",
  "inspect-font": "ttf otf woff woff2",
  "repair-3d-model": "stl fix mesh",
  "password-strength": "generator random",
  "secure-package": "encrypt password share",
  "encrypt-note": "secret message text share",
  "preview-site": "html viewer host",
  "convert-csv": "json jsonl tsv",
  "format-json": "pretty print beautify validate minify viewer",
  "clean-notebook": "ipynb nbstripout",
  "csv-to-excel": "xlsx spreadsheet xls",
  "excel-to-csv": "xls spreadsheet",
  "clean-csv": "dedupe trim",
  "csv-to-sql": "database insert mysql postgres",
  "subtitles-to-text": "txt captions",
  "sort-lines": "alphabetical unique dedupe",
  "join-csv": "vlookup merge",
  "compare-csv": "diff",
  "anonymize-csv": "gdpr mask redact pii",
  "format-xml": "pretty print beautify validate minify",
  "yaml-to-json": "yml",
  "notebook-to-html": "ipynb",
};

const PICTURES = ["jpg", "png", "webp"];
const SOUNDS = ["mp3", "wav", "flac", "m4a", "ogg", "opus", "aac"];
const FILMS = ["mp4", "mov", "mkv", "avi", "webm", "m4v", "ts", "flv", "wmv", "video"];

/** What a tool turns into what, for a search that names both. */
const CONVERSIONS: Readonly<Record<string, readonly { from: readonly string[]; to: readonly string[] }[]>> = {
  "convert-video": [{ from: FILMS, to: ["mp4", "webm", "mkv", "mov"] }],
  "video-to-gif": [{ from: FILMS, to: ["gif"] }],
  "gif-to-video": [{ from: ["gif"], to: ["mp4", "webm", "video"] }],
  "extract-frames": [{ from: FILMS, to: ["jpg", "png", "image", "frame"] }],
  "extract-audio": [{ from: FILMS, to: [...SOUNDS, "audio"] }],
  "convert-audio": [{ from: [...SOUNDS, "wma", "aiff", "audio", ...FILMS], to: [...SOUNDS, "audio"] }],
  "audio-to-video": [{ from: [...SOUNDS, "audio"], to: ["mp4", "video"] }],
  "convert-subtitles": [{ from: ["srt", "vtt", "ass", "subtitle"], to: ["srt", "vtt", "ass"] }],
  "extract-subtitles": [{ from: FILMS, to: ["srt", "vtt", "subtitle"] }],
  "subtitles-to-text": [{ from: ["srt", "vtt", "ass", "subtitle"], to: ["txt", "text", "csv", "transcript"] }],
  "convert-image": [{ from: ["heic", "heif", "avif", "bmp", "gif", "image", ...PICTURES], to: PICTURES }],
  "svg-to-png": [{ from: ["svg"], to: PICTURES }],
  favicon: [{ from: ["png", "jpg", "svg", "image"], to: ["ico", "favicon"] }],
  "image-to-base64": [{ from: ["image", "gif", "svg", ...PICTURES], to: ["base64"] }],
  "images-to-pdf": [{ from: ["heic", "image", "scan", ...PICTURES], to: ["pdf"] }],
  "pdf-to-images": [{ from: ["pdf"], to: ["jpg", "png", "image"] }],
  "pdf-to-text": [{ from: ["pdf"], to: ["txt", "text"] }],
  "epub-to-text": [{ from: ["epub", "ebook"], to: ["txt", "text", "md", "markdown"] }],
  "open-msg": [{ from: ["msg", "outlook"], to: ["eml", "html", "text"] }],
  "markdown-to-html": [{ from: ["md", "markdown"], to: ["html"] }],
  "convert-csv": [{ from: ["csv", "tsv"], to: ["json", "jsonl", "csv", "tsv"] }],
  "json-to-csv": [{ from: ["json", "jsonl"], to: ["csv"] }],
  "csv-to-excel": [{ from: ["csv", "tsv"], to: ["excel", "xlsx", "xls"] }],
  "excel-to-csv": [{ from: ["excel", "xlsx"], to: ["csv"] }],
  "excel-to-json": [{ from: ["excel", "xlsx"], to: ["json", "jsonl"] }],
  "json-to-excel": [{ from: ["json", "jsonl"], to: ["excel", "xlsx", "xls"] }],
  "csv-to-markdown": [{ from: ["csv", "tsv"], to: ["md", "markdown", "html"] }],
  "csv-to-sql": [{ from: ["csv", "tsv"], to: ["sql", "mysql", "postgres", "sqlite"] }],
  "sqlite-to-csv": [{ from: ["sqlite", "db"], to: ["csv", "json", "excel", "xlsx"] }],
  "xml-to-json": [
    { from: ["xml"], to: ["json"] },
    { from: ["json"], to: ["xml"] },
  ],
  "yaml-to-json": [
    { from: ["yaml"], to: ["json"] },
    { from: ["json"], to: ["yaml"] },
  ],
  "notebook-to-html": [{ from: ["notebook", "ipynb", "jupyter"], to: ["html"] }],
  "convert-gps": [{ from: ["gpx", "kml", "geojson", "tcx"], to: ["gpx", "kml", "geojson", "tcx", "csv"] }],
  "convert-3d-model": [{ from: ["stl", "obj", "ply", "gltf", "glb", "3mf"], to: ["stl", "obj", "ply", "gltf", "glb", "3mf"] }],
};

/** Words that mean the same here. The first of each is what the others become. */
const SAME: readonly (readonly string[])[] = [
  ["merge", "combine", "join", "concatenate", "concat", "stitch", "append"],
  ["compress", "shrink", "reduce", "smaller"],
  ["trim", "cut", "shorten"],
  ["remove", "delete", "strip", "erase"],
  ["extract", "unpack", "decompress"],
  ["image", "picture", "photo", "pic", "photograph"],
  ["video", "movie", "film"],
  ["audio", "sound", "music", "song"],
  ["subtitle", "caption", "sub"],
  ["colour", "color"],
  ["encrypt", "password", "lock", "protect"],
  ["compare", "diff", "difference"],
  ["rotate", "flip", "turn"],
  ["spreadsheet", "excel", "xlsx"],
];

/** One spelling for a format that has several. */
const SPELLINGS: Readonly<Record<string, string>> = { jpeg: "jpg", jfif: "jpg", yml: "yaml", converter: "convert", converting: "convert", htm: "html", heif: "heic", mpeg4: "mp4", movie: "video", photo: "image", picture: "image" };

/** Words that say nothing about which tool is meant. */
const FILLER = new Set(
  "a an and any app are as at best by can change convert converter converting creator do editor file files for free from help how i in into is it make maker me my need of on one online or please program quickly site software the this to tool tools turn two using want website with without your".split(" "),
);

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+(?:[.'][a-z0-9]+)*/g) ?? [];

/** "images" as "image", "jpeg" as "jpg"; "gps" and "vs" are not plurals. */
function plain(word: string): string {
  const single = word.length > 3 && word.endsWith("s") && !word.endsWith("ss") && word !== "gps" ? word.slice(0, -1) : word;
  return SPELLINGS[single] ?? single;
}

export interface SearchableTool {
  tool: ToolMeta;
  /** Every word it can be found by, each with a space in front. */
  text: string;
  /** The words of its name, and the ones it was given by hand. */
  name: ReadonlySet<string>;
  extra: ReadonlySet<string>;
  popular: boolean;
}

export function searchable(tool: ToolMeta): SearchableTool {
  const text = [tool.name, tool.tagline, tool.accepts, tool.slug, CATEGORY_LABELS[tool.category], EXTRA_WORDS[tool.slug] ?? ""].join(" ");
  const words = wordsOf(text);
  const setOf = (source: string) => new Set(wordsOf(source).flatMap((word) => [word, plain(word)]));
  return {
    tool,
    text: ` ${[...new Set([...words, ...words.map(plain)])].join(" ")} `,
    name: setOf(tool.name),
    extra: setOf(EXTRA_WORDS[tool.slug] ?? ""),
    popular: CATEGORY_PAGES[tool.category].popular.includes(tool.slug),
  };
}

/** The word itself, then any that mean the same. */
function variants(word: string): string[] {
  const same = SAME.find((group) => group.includes(word) || group.includes(plain(word)));
  return [...new Set([word, plain(word), ...(same ?? [])])];
}

/** Whether a tool has a word that starts this way, or one that means the same. */
function has(text: string, word: string): boolean {
  return variants(word).some((variant) => text.includes(` ${variant}`));
}

/** "heic to jpg" as from HEIC to JPG, or null when the search is not of that kind. */
function direction(words: readonly string[]): { from: string; to: string } | null {
  const at = words.findIndex((word, index) => (word === "to" || word === "into" || word === "2") && index > 0 && index < words.length - 1);
  return at === -1 ? null : { from: plain(words[at - 1]), to: plain(words[at + 1]) };
}

/** How much a tool is about a word: its name says it, we said it for it, or it is only mentioned. */
function weight(entry: SearchableTool, word: string): number {
  const [typed, ...same] = variants(word);
  const single = plain(typed);
  if (entry.name.has(typed) || entry.name.has(single)) return 10;
  if ([...entry.name].some((part) => part.startsWith(typed))) return 8;
  if (entry.extra.has(typed) || entry.extra.has(single)) return 7;
  if (same.some((variant) => entry.name.has(variant))) return 6;
  if (entry.text.includes(` ${typed} `) || entry.text.includes(` ${single} `)) return 3;
  return has(entry.text, word) ? 1 : 0;
}

/** The likeliest first. Between equals, the one more people come for, and then the shorter name. */
function ranked(list: readonly SearchableTool[], words: readonly string[]): SearchableTool[] {
  const score = new Map(list.map((entry) => [entry, words.reduce((sum, word) => sum + weight(entry, word), entry.popular ? 1.5 : 0) - entry.name.size / 100]));
  return [...list].sort((a, b) => score.get(b)! - score.get(a)!);
}

/** How many letters added, dropped, changed or swapped with the next one it takes to get from one word to the other. */
function slips(a: string, b: string): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = last;
    last = row;
  }
  return last[b.length];
}

/** Every word a search can find something by, with how many tools have it. */
function vocabulary(tools: readonly SearchableTool[]): Map<string, number> {
  const known = new Map<string, number>();
  const add = (word: string) => known.set(word, (known.get(word) ?? 0) + 1);
  for (const { text } of tools) for (const word of text.split(" ")) if (word) add(word);
  for (const group of SAME) group.forEach(add);
  for (const list of Object.values(CONVERSIONS)) for (const { from, to } of list) [...from, ...to].forEach(add);
  return known;
}

const vocabularies = new WeakMap<readonly SearchableTool[], Map<string, number>>();

/** The word meant by one that finds nothing: "comrpess" is compress. Null when it is fine, or past guessing. */
function corrected(tools: readonly SearchableTool[], word: string): string | null {
  if (word.length < 4 || !/^[a-z]+$/.test(word) || FILLER.has(word)) return null;
  let known = vocabularies.get(tools);
  if (!known) vocabularies.set(tools, (known = vocabulary(tools)));
  let best: string | null = null;
  let fewest = word.length >= 8 ? 2 : 1;
  for (const [candidate, uses] of known) {
    // It is a word here, or on its way to being one.
    if (candidate.startsWith(word)) return null;
    if (candidate.length < 4 || Math.abs(candidate.length - word.length) > fewest) continue;
    const distance = slips(word, candidate);
    if (distance < fewest || (distance === fewest && (best === null || uses > known.get(best)!))) {
      best = candidate;
      fewest = distance;
    }
  }
  return best;
}

export interface SearchResult {
  /** The tools found, the likeliest first. */
  slugs: readonly string[];
  /** False when nothing has every word and these are the nearest there are. */
  exact: boolean;
  /** The search as it was read, where a word of it was taken for a slip: "compress pdf". */
  readAs: string | null;
}

/** The tools a search finds, or null when nothing has been typed that could be looked for. */
export function searchTools(tools: readonly SearchableTool[], query: string): SearchResult | null {
  const asTyped = wordsOf(query);
  if (asTyped.length === 0) return null;
  const typed = asTyped.map((word) => corrected(tools, word) ?? word);
  const readAs = typed.some((word, at) => word !== asTyped[at]) ? typed.join(" ") : null;
  const found = (list: readonly SearchableTool[], by: readonly string[], exact = true): SearchResult => ({ slugs: ranked(list, by).map((entry) => entry.tool.slug), exact, readAs: list.length > 0 ? readAs : null });

  const wanted = direction(typed);
  if (wanted) {
    const converts = tools.filter((entry) => CONVERSIONS[entry.tool.slug]?.some(({ from, to }) => from.some((format) => plain(format) === wanted.from) && to.some((format) => plain(format) === wanted.to)));
    if (converts.length > 0) return found(converts, [wanted.from, wanted.to]);
  }

  // The last word may still be being typed, and "fo" is not yet "for".
  const telling = typed.filter((word) => !FILLER.has(word));
  const words = telling.length > 0 ? telling : typed;
  const all = tools.filter((entry) => words.every((word) => has(entry.text, word)));
  if (all.length > 0 || words.length === 1) return found(all, words);

  const scored = tools.map((entry) => ({ entry, hits: words.filter((word) => has(entry.text, word)).length }));
  const most = Math.max(...scored.map(({ hits }) => hits));
  if (most * 2 < words.length || most === 0) return found([], words);
  return found(scored.filter(({ hits }) => hits === most).map(({ entry }) => entry), words, false);
}
