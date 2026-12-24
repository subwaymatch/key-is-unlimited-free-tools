"use client";

import { useMemo, useState } from "react";

import { describeSize, fitLongestSide, IMAGE_ACCEPT, MIME_LABELS, QUALITY_PRESETS, rejectNonImage, sameFormatMime } from "@/lib/images/canvas";
import { ASPECTS, drawCrop } from "@/lib/images/edit";
import { pictureName, readPicture } from "@/lib/images/run";
import { encodeCanvas, mayHaveTransparency } from "@/lib/images/canvas";
import { storageKey, useStoredSettings } from "@/lib/persist";
import type { PlainQueueOptions } from "@/lib/plainQueue";
import { requireTool } from "@/lib/tools";

import { chosenCrop, CropPictures } from "../CropPictures";
import { PlainToolApp, type PlainSettings } from "../PlainToolApp";
import { RadioCards } from "../ui/RadioCards";
import styles from "../Settings.module.css";

const tool = requireTool("crop-image");

interface CropSettings {
  aspect: string;
  /** Longest side to scale the crop to, or null to keep its pixels. */
  longest: number | null;
}

const LONGEST_OPTIONS = [
  { value: "keep", label: "Keep the pixels", blurb: "The crop at the picture's own resolution" },
  { value: "1080", label: "1080 px", blurb: "Longest side 1080: a feed post" },
  { value: "1920", label: "1920 px", blurb: "Longest side 1920: full HD" },
];

function isCropSettings(value: unknown): value is CropSettings {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<CropSettings>;
  return SHAPE_OPTIONS.some((option) => option.value === candidate.aspect) && (candidate.longest === null || (typeof candidate.longest === "number" && candidate.longest > 0));
}

/** The shapes a box can keep to, or none of them. */
const FREE = "free";
const SHAPE_OPTIONS = [{ value: FREE, label: "Any shape", blurb: "Drag the box to whatever you want to keep" }, ...ASPECTS.map((entry) => ({ value: entry.id, label: entry.label, blurb: entry.blurb }))];

function ratioOf(shape: string): number | null {
  const aspect = ASPECTS.find((entry) => entry.id === shape);
  return aspect ? aspect.width / aspect.height : null;
}

/** Pictures cropped to a box dragged over them. */
export function CropImageApp() {
  const [settings, setSettings] = useState<CropSettings>({ aspect: FREE, longest: null });
  useStoredSettings(storageKey("settings", "crop-image"), settings, setSettings, isCropSettings);

  const queue = useMemo<PlainQueueOptions<CropSettings>>(
    () => ({
      key: "crop-image",
      settings,
      reject: rejectNonImage,
      preview: true,
      run: async (file, current, report) => {
        const shape = ASPECTS.find((entry) => entry.id === current.aspect);
        report("Decoding...", null);
        const image = await readPicture(file);
        try {
          const source = { width: image.width, height: image.height };
          const rect = chosenCrop(file, current.aspect, ratioOf(current.aspect), source);
          const size = current.longest ? fitLongestSide(rect, current.longest) : { width: rect.width, height: rect.height };
          if (rect.width === source.width && rect.height === source.height && size.width === rect.width) {
            return { facts: [describeSize(source)], outputs: [], nothing: { message: shape ? `This picture is already ${shape.label.toLowerCase()}.` : "The box takes in the whole picture.", hint: `It is ${describeSize(source)}, and nothing would be cut off.` } };
          }
          const mime = sameFormatMime(file);
          report(`Cropping to ${describeSize(rect)}...`, null);
          const canvas = drawCrop(image, rect, size, mime === "image/jpeg" && mayHaveTransparency(file) ? "#ffffff" : null);
          const blob = await encodeCanvas(canvas, mime, mime === "image/png" ? undefined : QUALITY_PRESETS[0].quality);
          return {
            facts: [describeSize(source)],
            outputs: [{ label: `${shape?.label ?? "Cropped"} ${MIME_LABELS[mime]}`, fileName: pictureName(file, mime, shape ? `-${shape.id.replace(":", "x")}` : "-cropped"), blob, kind: "image", note: `${describeSize(size)} from ${describeSize(source)}` }],
          };
        } finally {
          image.close();
        }
      },
    }),
    [settings],
  );

  const toolSettings: PlainSettings = {
    title: "Shape & size",
    defaultOpen: true,
    summary: () => `${SHAPE_OPTIONS.find((option) => option.value === settings.aspect)?.label}${settings.longest ? `, longest side ${settings.longest} px` : ""}`,
    render: () => (
      <>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Shape</legend>
          <RadioCards aria-label="Shape" value={settings.aspect} onValueChange={(aspect) => setSettings((previous) => ({ ...previous, aspect }))} options={SHAPE_OPTIONS} />
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Then</legend>
          <RadioCards aria-label="Then" value={settings.longest === null ? "keep" : String(settings.longest)} onValueChange={(value) => setSettings((previous) => ({ ...previous, longest: value === "keep" ? null : Number(value) }))} options={LONGEST_OPTIONS} />
        </fieldset>
      </>
    ),
  };

  return (
    <PlainToolApp
      tool={tool}
      lead="Drop a picture and drag a box over the part to keep, in any shape or a fixed one - square for a profile, 4:5 or 9:16 for a feed or a story, 16:9 for a thumbnail, 3:2 for a print. Several pictures go through together, each in the format it came in."
      before={{
        always: true,
        action: (files) => (files.length === 1 ? "Crop the picture" : `Crop ${files.length} pictures`),
        render: (files) => <CropPictures files={files} shape={settings.aspect} ratio={ratioOf(settings.aspect)} />,
      }}
      queue={queue}
      settings={toolSettings}
      busyLabel="Cropping"
      dropZone={{ accept: IMAGE_ACCEPT, inputLabel: "Choose image files", headline: "Drop image files here", subhead: "Then drag a box over the part to keep" }}
      note="JPEG and WebP are written at high quality, PNG losslessly; what comes out carries none of the source's metadata."
    />
  );
}
