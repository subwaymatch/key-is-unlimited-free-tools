/**
 * Parsers for ffmpeg's stderr.
 *
 * ffmpeg.wasm's core does not reliably ship `ffprobe`, so file metadata comes
 * from running `ffmpeg -i <input>` with no output file: ffmpeg prints the
 * stream table, then exits non-zero with "At least one output file must be
 * specified". That exit code is expected - the information we want is in the log.
 *
 * These functions are pure so they can be unit-tested without a browser.
 */
import type {
  AudioStreamInfo,
  ChapterInfo,
  ProbeResult,
  SubtitleStreamInfo,
  VideoStreamInfo,
} from "./types";

/** Named channel layouts ffmpeg prints, mapped to a channel count. */
const CHANNEL_LAYOUTS: Record<string, number> = {
  mono: 1,
  stereo: 2,
  downmix: 2,
  "2.1": 3,
  "3.0": 3,
  "3.1": 4,
  "4.0": 4,
  quad: 4,
  "5.0": 5,
  "5.1": 6,
  "6.0": 6,
  "6.1": 7,
  "7.0": 7,
  "7.1": 8,
  hexadecagonal: 16,
};

/**
 * Turns a channel-layout token into a count.
 * Handles "5.1(side)" and "8 channels" alongside the plain names.
 */
export function parseChannelCount(layout: string | null): number | null {
  if (!layout) return null;
  const base = layout.replace(/\([^)]*\)/g, "").trim().toLowerCase();
  if (base in CHANNEL_LAYOUTS) return CHANNEL_LAYOUTS[base];
  const explicit = base.match(/^(\d+)\s*channels?$/);
  if (explicit) return Number(explicit[1]);
  return null;
}

/** "00:04:03.15" -> 243.15 */
export function parseTimestamp(value: string): number | null {
  const match = value.match(/^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/**
 * Parses one `Stream #0:1...: Audio: <detail>` detail string.
 *
 * Example detail:
 *   aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s (default)
 */
function parseAudioDetail(detail: string): Omit<AudioStreamInfo, "language" | "title"> {
  const codec = detail.match(/^([A-Za-z0-9_]+)/)?.[1] ?? "unknown";

  // The parenthetical straight after the codec is the profile ("LC", "HE-AAC"),
  // unless it is the fourcc tag, which always contains a slash.
  const firstParen = detail.match(/^[A-Za-z0-9_]+\s*\(([^)]*)\)/)?.[1] ?? null;
  const profile = firstParen && !firstParen.includes("/") ? firstParen : null;

  const sampleRate = detail.match(/(\d+)\s*Hz/)?.[1];
  const bitrate = detail.match(/(\d+)\s*kb\/s/)?.[1];

  // Channel layout is a bare comma-separated token; find whichever one we know.
  let channelLayout: string | null = null;
  for (const rawPart of detail.split(",")) {
    const part = rawPart.trim();
    if (parseChannelCount(part) !== null) {
      channelLayout = part;
      break;
    }
  }

  return {
    codec,
    profile,
    sampleRate: sampleRate ? Number(sampleRate) : null,
    channels: parseChannelCount(channelLayout),
    channelLayout,
    bitrateKbps: bitrate ? Number(bitrate) : null,
  };
}

/**
 * Splits a stream detail on the commas that separate its fields, leaving the
 * commas inside parentheses ("yuv420p(tv, bt709)") alone.
 */
function splitDetail(detail: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of detail) {
    if (char === "(") depth += 1;
    if (char === ")") depth = Math.max(0, depth - 1);
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/**
 * Parses one `Stream #0:0...: Video: <detail>` detail string.
 *
 * Example details:
 *   h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1920x1080 [SAR 1:1 DAR 16:9], 4522 kb/s, 23.98 fps, 23.98 tbr, 24k tbn (default)
 *   hevc (Main 10), yuv420p10le(tv), 3840x2160, 23.98 fps
 *   vp9 (Profile 0), yuv420p(tv, bt709), 1280x720, SAR 1:1 DAR 16:9, 30 fps, 30 tbr, 1k tbn (default)
 */
function parseVideoDetail(detail: string): VideoStreamInfo {
  const codec = detail.match(/^([A-Za-z0-9_]+)/)?.[1] ?? "unknown";

  const firstParen = detail.match(/^[A-Za-z0-9_]+\s*\(([^)]*)\)/)?.[1] ?? null;
  const profile = firstParen && !firstParen.includes("/") ? firstParen : null;

  // The pixel format is the field straight after the codec, unless the stream
  // has none and the dimensions come first.
  const fields = splitDetail(detail);
  const second = fields[1]?.replace(/\([^)]*\)/g, "").trim() ?? "";
  const pixelFormat = /^[a-z][a-z0-9]*$/.test(second) && !/^\d+x\d+$/.test(second) ? second : null;

  // Two or more digits on each side, so the "0x31637661" of a fourcc tag is
  // not mistaken for a width of zero.
  const size = detail.match(/(?:^|[\s,])(\d{2,5})x(\d{2,5})(?=[\s,[]|$)/);
  const fps = detail.match(/(\d+(?:\.\d+)?)\s*fps/)?.[1] ?? detail.match(/(\d+(?:\.\d+)?)\s*tbr/)?.[1];
  const bitrate = detail.match(/(\d+)\s*kb\/s/)?.[1];

  return {
    codec,
    profile,
    pixelFormat,
    width: size ? Number(size[1]) : null,
    height: size ? Number(size[2]) : null,
    fps: fps ? Number(fps) : null,
    bitrateKbps: bitrate ? Number(bitrate) : null,
    // Filled in from the side-data lines that follow the stream, if any.
    rotationDegrees: null,
  };
}

/**
 * Reads a display-matrix rotation off a side-data line, in degrees.
 *
 * ffmpeg prints it under the stream it belongs to:
 *   Side data:
 *     displaymatrix: rotation of -90.00 degrees
 *
 * The sign convention differs between ffmpeg versions and is not worth
 * chasing: what the card needs is whether the picture is turned on its side,
 * which is the same question for -90 and 270.
 */
export function parseDisplayRotation(line: string): number | null {
  const match = line.match(/displaymatrix:\s*rotation of\s*(-?\d+(?:\.\d+)?)\s*degrees/i);
  if (!match) return null;
  const degrees = Number(match[1]);
  return Number.isFinite(degrees) ? degrees : null;
}

/** True when a display rotation turns a landscape frame into a portrait one. */
export function isQuarterTurn(rotationDegrees: number | null): boolean {
  if (rotationDegrees === null) return false;
  const normalized = ((Math.round(rotationDegrees) % 360) + 360) % 360;
  return normalized === 90 || normalized === 270;
}

/**
 * The language in the parentheses after a stream's index, when it has one:
 * `Stream #0:1(eng): Audio: ...`. "und" is ffmpeg for "not set".
 */
function streamLanguage(line: string): string | null {
  const language = line.match(/Stream #\d+:\d+(?:\[[^\]]*\])?\(([^)]*)\)/)?.[1] ?? null;
  return language && language !== "und" ? language : null;
}

/**
 * Parses one `Stream #0:2(eng): Subtitle: <detail>` line.
 *
 * The language sits in the parentheses after the index; the codec is the
 * first word of the detail. A title, when the track has one, is on a
 * Metadata line underneath and is filled in afterwards.
 */
function parseSubtitleStream(line: string, detail: string): SubtitleStreamInfo {
  return {
    codec: detail.match(/^([A-Za-z0-9_]+)/)?.[1] ?? "unknown",
    language: streamLanguage(line),
    title: null,
  };
}

/** Builds a ProbeResult from the lines ffmpeg printed for `ffmpeg -i <input>`. */
export function parseProbeOutput(log: string[]): ProbeResult {
  let durationSeconds: number | null = null;
  let bitrateKbps: number | null = null;
  let formatName: string | null = null;
  const audioStreams: AudioStreamInfo[] = [];
  const videoStreams: VideoStreamInfo[] = [];
  const subtitleStreams: SubtitleStreamInfo[] = [];
  const chapters: ChapterInfo[] = [];
  // The side-data block belongs to the stream printed above it, so the last
  // video stream stays in hand until another Stream line replaces it.
  let openVideo: VideoStreamInfo | null = null;
  // Likewise a subtitle track's title is on the Metadata lines under it.
  let openSubtitle: SubtitleStreamInfo | null = null;
  // An audio track's title is under it the same way.
  let openAudio: AudioStreamInfo | null = null;
  // And a chapter's, on the lines under its "Chapter #0:n" line.
  let openChapter: ChapterInfo | null = null;

  for (const line of log) {
    if (formatName === null) {
      const input = line.match(/Input #\d+,\s*(.+?),\s*from\s/);
      if (input) formatName = input[1].trim();
    }

    if (durationSeconds === null) {
      const duration = line.match(/Duration:\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)/);
      if (duration) {
        durationSeconds = parseTimestamp(duration[1]);
        const bitrate = line.match(/bitrate:\s*(\d+)\s*kb\/s/);
        if (bitrate) bitrateKbps = Number(bitrate[1]);
      }
    }

    /*
     * Chapters are printed before the streams:
     *   Chapter #0:0: start 0.000000, end 90.500000
     *     Metadata:
     *       title           : Intro
     */
    const chapter = line.match(/Chapter #\d+:\d+:\s*start\s+(-?\d+(?:\.\d+)?),\s*end\s+(-?\d+(?:\.\d+)?)/);
    if (chapter) {
      openChapter = {
        startSeconds: Math.max(0, Number(chapter[1])),
        endSeconds: Math.max(0, Number(chapter[2])),
        title: null,
      };
      chapters.push(openChapter);
      continue;
    }

    const stream = line.match(
      /Stream #\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?:\s*(Audio|Video|Subtitle):\s*(.+)$/,
    );
    if (!stream) {
      const rotation = openVideo === null ? null : parseDisplayRotation(line);
      if (rotation !== null && openVideo !== null) openVideo.rotationDegrees = rotation;
      const title = line.match(/^\s+title\s*:\s*(.+?)\s*$/)?.[1];
      if (title && openSubtitle !== null) openSubtitle.title = title;
      else if (title && openAudio !== null) openAudio.title = title;
      else if (title && openChapter !== null) openChapter.title = title;
      continue;
    }

    openVideo = null;
    openSubtitle = null;
    openAudio = null;
    openChapter = null;

    if (stream[1] === "Audio") {
      const audio: AudioStreamInfo = {
        ...parseAudioDetail(stream[2]),
        language: streamLanguage(line),
        title: null,
      };
      audioStreams.push(audio);
      openAudio = audio;
      continue;
    }

    if (stream[1] === "Subtitle") {
      const subtitle = parseSubtitleStream(line, stream[2]);
      subtitleStreams.push(subtitle);
      openSubtitle = subtitle;
      continue;
    }

    // Embedded cover art is reported as a video stream, but a music file with
    // artwork is not a video, so it should not count as one.
    const isCoverArt =
      /attached pic/i.test(line) && /\b(?:mjpeg|png|bmp|gif|webp)\b/i.test(stream[2]);
    if (!isCoverArt) {
      const video = parseVideoDetail(stream[2]);
      videoStreams.push(video);
      openVideo = video;
    }
  }

  return {
    durationSeconds,
    bitrateKbps,
    audioStreams,
    audio: audioStreams[0] ?? null,
    videoStreams,
    video: videoStreams[0] ?? null,
    hasVideo: videoStreams.length > 0,
    subtitleStreams,
    chapters,
    formatName,
    log,
  };
}

/**
 * Parses `ffmpeg -encoders` output into the set of available encoder names.
 *
 * The table looks like:
 *   Encoders:
 *    V..... = Video
 *    ...
 *    ------
 *    A....D aac                  AAC (Advanced Audio Coding)
 */
export function parseEncoders(log: string[]): Set<string> {
  const encoders = new Set<string>();
  let inTable = false;

  for (const line of log) {
    if (!inTable) {
      if (/^\s*-{4,}\s*$/.test(line)) inTable = true;
      continue;
    }
    const match = line.match(/^\s*[VAS.][F.][S.][X.][B.][D.]\s+(\S+)/);
    if (match) encoders.add(match[1]);
  }

  return encoders;
}

/**
 * A line of ffmpeg's without the paths files have inside the engine.
 *
 * "/input/source.mp4: Invalid data found when processing input" names a
 * folder and a file the visitor never had, and says of a damaged file only
 * that it is not valid.
 */
function withoutPaths(line: string): string {
  if (/Invalid data found when processing input|moov atom not found|End of file/i.test(line)) {
    return "It may be damaged, cut short, or a different kind of file from what its name says.";
  }
  return line
    .replace(/^\/(?:input|out)[^\s:]*:\s*/, "")
    .replace(/\s*'?\/(?:input|scratch|fonts|watermark)\/[^\s:']*'?/g, " the file")
    .replace(/\s*'?\/out[^\s:']*'?/g, " the output")
    .trim();
}

/**
 * Extracts a useful one-line reason from a failed ffmpeg run.
 *
 * ffmpeg's last lines are usually the actionable ones ("Invalid data found...",
 * "Unknown encoder ..."); everything before is banner and stream tables.
 */
export function summarizeFailure(log: string[]): string | null {
  const noise =
    /^(ffmpeg version|built with|configuration:|\s*lib(av|sw|postproc)|\s*Metadata:|\s*Duration:|\s*Stream #|\s*encoder\s*:|Input #|Output #|\s*Side data:|\s*displaymatrix|\s*handler_name|\s*vendor_id|\s*compatible_brands|\s*major_brand|\s*minor_version|Stream mapping:|\s*frame=|size=|video:|\[.*\] Using)/i;

  // Emscripten's own trap output. It is the runtime saying the wasm module
  // stopped, not a reason a person can act on, and showing it under a message
  // that already explains the failure reads as a second, cryptic error.
  const runtimeNoise =
    /^(Aborted\(\)|Aborted\(.*\)|abort\(.*\)|RuntimeError:|exiting due to|Assertion failed|.*native code called abort)/i;

  for (let i = log.length - 1; i >= 0; i -= 1) {
    const line = log[i].trim();
    if (!line || noise.test(line) || runtimeNoise.test(line)) continue;
    // The last line left is the most informative there is.
    return withoutPaths(line);
  }
  return null;
}
