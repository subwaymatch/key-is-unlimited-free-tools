"use client";

import { useMemo, useState } from "react";

import { stillFrameNote } from "@/lib/images/animation";
import { canEncode, describeSize, IMAGE_ACCEPT, MIME_LABELS, QUALITY_PRESETS, rejectNonImage, type DecodedImage, type ImageMime, type Size } from "@/lib/images/canvas";
import { encodePicture, pictureName, readPicture } from "@/lib/images/run";
import { storageKey, useStoredSettings } from "@/lib/persist";
import type { PlainQueueOptions } from "@/lib/plainQueue";
import { requireTool } from "@/lib/tools";
import { conversionTool, type ConversionPageProps } from "@/lib/variant";

import { PlainToolApp, type PlainSettings } from "../PlainToolApp";
import { RadioCards } from "../ui/RadioCards";
import styles from "../Settings.module.css";

const tool = requireTool("convert-image");

interface ConvertSettings {
  mime: ImageMime;
  qualityId: string;
}

const DEFAULT_SETTINGS: ConvertSettings = { mime: "image/jpeg", qualityId: "good" };

function isConvertSettings(value: unknown): value is ConvertSettings {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<ConvertSettings>;
  return (candidate.mime === "image/jpeg" || candidate.mime === "image/png" || candidate.mime === "image/webp") && QUALITY_PRESETS.some((preset) => preset.id === candidate.qualityId);
}

const FORMAT_OPTIONS: { value: ImageMime; label: string; blurb: string }[] = [
  { value: "image/jpeg", label: "JPEG", blurb: "Photos. Opens everywhere; no transparency, which is painted white" },
  { value: "image/png", label: "PNG", blurb: "Screenshots, graphics and anything with transparency. Lossless, and large for photos" },
  { value: "image/webp", label: "WebP", blurb: "Smaller than JPEG at the same quality, with transparency; every current browser opens it" },
];

/** One picture written as a format, with the line that goes under the row. */
async function writeAs(image: DecodedImage, file: File, size: Size, mime: ImageMime, qualityId: string): Promise<{ blob: Blob; note: string }> {
  const lossy = mime !== "image/png";
  const preset = QUALITY_PRESETS.find((entry) => entry.id === qualityId) ?? QUALITY_PRESETS[1];
  const { blob } = await encodePicture(image, file, size, mime, lossy ? preset.quality : null);
  return { blob, note: `${describeSize(size)}${lossy ? `, quality ${Math.round(preset.quality * 100)}` : ""}` };
}

interface ConvertImageAppProps {
  /** The page this is on when it is one conversion's own, which remembers its settings apart from the tool's. */
  page?: ConversionPageProps;
  /** The format it starts on there. */
  to?: ImageMime;
}

/** The converter: any picture the browser opens, and HEIC, out as JPEG, PNG or WebP. */
export function ConvertImageApp({ page, to = DEFAULT_SETTINGS.mime }: ConvertImageAppProps) {
  const key = page?.slug ?? "convert-image";
  const [settings, setSettings] = useState<ConvertSettings>({ ...DEFAULT_SETTINGS, mime: to });
  useStoredSettings(storageKey("settings", key), settings, setSettings, isConvertSettings);

  const quality = QUALITY_PRESETS.find((preset) => preset.id === settings.qualityId) ?? QUALITY_PRESETS[1];
  const webpUnsupported = typeof document !== "undefined" && !canEncode("image/webp");

  const queue = useMemo<PlainQueueOptions<ConvertSettings>>(
    () => ({
      key,
      settings,
      reject: rejectNonImage,
      preview: true,
      run: async (file, current, report) => {
        report("Decoding...", null);
        const moving = await stillFrameNote(file);
        const image = await readPicture(file);
        try {
          const size = { width: image.width, height: image.height };
          report(`Writing the ${MIME_LABELS[current.mime]}...`, null);
          const { blob, note } = await writeAs(image, file, size, current.mime, current.qualityId);
          return {
            facts: [describeSize(size)],
            outputs: [{ label: MIME_LABELS[current.mime], fileName: pictureName(file, current.mime), blob, kind: "image", note }],
            notes: ["Written without the source's metadata: no camera, date or location.", ...(moving ? [moving] : [])],
          };
        } finally {
          image.close();
        }
      },
      alsoAs: {
        label: "Also as:",
        // Whatever this card does not already hold, and nothing the browser
        // cannot write.
        options: (_current, job) =>
          FORMAT_OPTIONS.filter((option) => !job.outputs.some((output) => output.label === MIME_LABELS[option.value]) && canEncode(option.value)).map((option) => ({
            id: option.value,
            label: MIME_LABELS[option.value],
            blurb: option.blurb,
          })),
        run: async (file, current, id, report) => {
          const mime = id as ImageMime;
          report(`Writing the ${MIME_LABELS[mime]}...`, null);
          const image = await readPicture(file);
          try {
            const size = { width: image.width, height: image.height };
            const { blob, note } = await writeAs(image, file, size, mime, current.qualityId);
            return [{ label: MIME_LABELS[mime], fileName: pictureName(file, mime), blob, kind: "image" as const, note }];
          } finally {
            image.close();
          }
        },
      },
    }),
    [key, settings],
  );

  const toolSettings: PlainSettings = {
    title: "Format & quality",
    defaultOpen: true,
    invalid: () => (settings.mime === "image/webp" && webpUnsupported ? "This browser cannot write WebP. Choose JPEG or PNG." : null),
    summary: () => `${MIME_LABELS[settings.mime]}${settings.mime === "image/png" ? "" : `, ${quality.label.toLowerCase()} quality`}`,
    render: () => (
      <>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Format</legend>
          <RadioCards aria-label="Format" value={settings.mime} onValueChange={(mime) => setSettings((previous) => ({ ...previous, mime }))} options={FORMAT_OPTIONS} />
          {webpUnsupported && <p className={styles.warning}>This browser can open WebP but not write it; Safari is the usual case.</p>}
        </fieldset>
        {settings.mime !== "image/png" && (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Quality</legend>
            <RadioCards
              aria-label="Quality"
              value={settings.qualityId}
              onValueChange={(qualityId) => setSettings((previous) => ({ ...previous, qualityId }))}
              options={QUALITY_PRESETS.map((preset) => ({ value: preset.id, label: preset.label, blurb: preset.blurb }))}
            />
          </fieldset>
        )}
      </>
    ),
  };

  return (
    <PlainToolApp
      tool={conversionTool(tool, page)}
      lead={page?.lead ?? "Drop JPEG, PNG, WebP, HEIC, AVIF, GIF or BMP pictures and get them back as JPEG, PNG or WebP at the quality you choose, as many at once as you like."}
      queue={queue}
      settings={toolSettings}
      busyLabel="Converting"
      dropZone={{ accept: IMAGE_ACCEPT, inputLabel: "Choose image files", headline: "Drop image files here", subhead: `Converted to ${MIME_LABELS[settings.mime]} as they land - change it below` }}
      note="The picture is decoded and drawn again by the browser, so what comes out carries none of the source's metadata: no camera, date or location, and no embedded colour profile either, so a photo in a wide-gamut profile is converted to the ordinary sRGB most screens show. A rotated photo is turned the right way up on the way through. HEIC photos from an iPhone open in every browser: Safari does it itself, and the others download a small decoder, 1.5 MB, the first time one is dropped."
    />
  );
}
