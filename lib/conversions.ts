/**
 * Pages for one conversion each: HEIC to JPG, MP4 to MP3.
 *
 * Most people arrive with two formats in mind, not with the name of a tool,
 * and a page called "Convert image" asks them to work out that it is the one.
 * Each of these is a tool that is already here, set to that conversion, under
 * the name it is looked for by, with what there is to know about that pair.
 * There is a page only where there is something to say about it: one for
 * every pair of formats would be a hundred copies of the same page.
 */
import type { Metadata } from "next";

import { breadcrumbs, CATEGORY_PAGES, categoryPath } from "./categories";
import { pageMetadata, SITE_URL } from "./site";
import { requireTool, toolJsonLd } from "./tools";
import type { ConversionPageProps } from "./variant";

export interface Conversion {
  /** The address, permanent once shipped. */
  slug: string;
  /** The tool that does it. */
  tool: string;
  /** On the page: "HEIC to JPG". */
  name: string;
  /** In a search result, held to the same lengths as a tool's. */
  title: string;
  description: string;
  /** Under the name. */
  lead: string;
  /** What there is to know about this conversion, under the tool. */
  about: readonly { question: string; answer: string }[];
}

export const CONVERSIONS: readonly Conversion[] = [
  {
    slug: "heic-to-jpg",
    tool: "convert-image",
    name: "HEIC to JPG",
    title: "HEIC to JPG: convert iPhone photos",
    description: "Convert HEIC photos from an iPhone to JPG in any browser, as many at once as you like. Free, and the photos stay on your device.",
    lead: "Drop the photos from your iPhone and get JPGs that open everywhere, as many at once as you like, in any browser.",
    about: [
      { question: "Why are my photos HEIC?", answer: "iPhones have saved photos as HEIC since 2017, because it takes about half the room of a JPG. Many websites, older Windows computers and printers still do not open it. To have the phone save JPGs from now on, choose Settings, Camera, Formats, Most Compatible." },
      { question: "Do the photos lose quality?", answer: "A little, as with any JPG, and at the High setting not so that you would see it. If the picture is going into an editor, choose PNG instead, which loses nothing and is several times the size." },
      { question: "What about the date and the place?", answer: "The JPG carries neither: no date, camera or location. That is what you want for a photo you are about to post, and a reason to keep the originals." },
    ],
  },
  {
    slug: "webp-to-jpg",
    tool: "convert-image",
    name: "WebP to JPG",
    title: "WebP to JPG converter",
    description: "Convert WebP pictures saved from a website to JPG, in bulk and at the quality you choose. Free, and nothing is uploaded.",
    lead: "Drop the WebP pictures a website gave you and get JPGs any program opens, as many at once as you like.",
    about: [
      { question: "Why did my download come as WebP?", answer: "Websites send WebP because it is smaller than JPG at the same quality, and your browser saves what it was sent. Browsers all open it; many photo editors, office programs and upload forms still do not." },
      { question: "What happens to a transparent background?", answer: "JPG has no transparency, so it is painted white. To keep it, convert the picture to PNG instead." },
    ],
  },
  {
    slug: "webp-to-png",
    tool: "convert-image",
    name: "WebP to PNG",
    title: "WebP to PNG, with transparency kept",
    description: "Convert WebP to PNG with its transparent background kept and nothing lost, as many pictures at once as you like. Nothing is uploaded.",
    lead: "Drop WebP pictures and get PNGs with the transparent background kept and nothing lost in the conversion.",
    about: [
      { question: "PNG or JPG?", answer: "PNG for logos, stickers, screenshots and anything with a transparent background: every pixel is kept as it was. For a photo a JPG looks the same and is a fraction of the size." },
      { question: "Why is the PNG larger?", answer: "WebP throws away detail you would not notice, and PNG stores every pixel exactly, including the ones WebP had to invent. Three to ten times the size is normal for a photo." },
    ],
  },
  {
    slug: "png-to-jpg",
    tool: "convert-image",
    name: "PNG to JPG",
    title: "PNG to JPG converter, in bulk",
    description: "Convert PNG to JPG and make large screenshots and photos several times smaller, at the quality you choose. Nothing is uploaded.",
    lead: "Drop PNGs and get JPGs a fraction of the size, for an email, a form with a limit or a page that loads slowly.",
    about: [
      { question: "How much smaller will it be?", answer: "A photo saved as PNG usually becomes five to ten times smaller. A screenshot of text gains less, and small letters can get a faint haze around them; for those, keep the PNG or use Compress image." },
      { question: "What happens to a transparent background?", answer: "It is painted white, because JPG has no transparency." },
    ],
  },
  {
    slug: "jpg-to-png",
    tool: "convert-image",
    name: "JPG to PNG",
    title: "JPG to PNG converter",
    description: "Convert JPG or JPEG pictures to lossless PNG in your browser, as many at once as you like. Free, and nothing is uploaded.",
    lead: "Drop JPGs and get PNGs, for a program or a form that asks for PNG or a picture you are going to edit and save again and again.",
    about: [
      { question: "Will it look better?", answer: "No. A PNG keeps every pixel of the JPG as it is, including what the JPG had already lost, and is larger for it. What it does is stop the loss: saving a JPG over and over makes it worse each time, and saving a PNG does not." },
      { question: "Will the background become transparent?", answer: "Not by converting, since a JPG has no transparency to bring along. Make a colour transparent takes out a plain background." },
    ],
  },
  {
    slug: "jpg-to-pdf",
    tool: "images-to-pdf",
    name: "JPG to PDF",
    title: "JPG to PDF: photos into one PDF",
    description: "Put JPG photos or scans into one PDF, a page each, in the order you choose, on A4, Letter or the picture's own size. Nothing is uploaded.",
    lead: "Drop your JPGs, put them in order, and get one PDF with a page for each: receipts, a signed form, a handwritten assignment.",
    about: [
      { question: "Do the pictures lose quality?", answer: "No. An upright JPG goes into the PDF as it is. A photo the phone stored on its side is turned upright first, which means saving it once more at high quality." },
      { question: "How do I make the PDF smaller?", answer: "Phone photos are large, and twenty of them make a large PDF. Run the result through Compress PDF, or make the pictures smaller first with Resize image." },
    ],
  },
  {
    slug: "pdf-to-jpg",
    tool: "pdf-to-images",
    name: "PDF to JPG",
    title: "PDF to JPG: every page as a picture",
    description: "Turn every page of a PDF into a JPG, at screen or print resolution, and download them one by one or as a ZIP. Nothing is uploaded.",
    lead: "Drop a PDF and get each page as a JPG, sharp enough for a screen or for print, to download one by one or together.",
    about: [
      { question: "Which resolution should I choose?", answer: "150 dpi is sharp on a screen and right for most things. Choose 300 dpi for printing, and expect files about four times the size." },
      { question: "I want the photos inside the PDF, not the pages.", answer: "Use Extract images from PDF, which takes them out at their original size without drawing the page around them." },
    ],
  },
  {
    slug: "mp4-to-mp3",
    tool: "extract-audio",
    name: "MP4 to MP3",
    title: "MP4 to MP3: any length, any size",
    description: "Take the sound out of an MP4 and save it as an MP3, whole or just the part you want, with no limit on the length. Nothing is uploaded.",
    lead: "Drop an MP4 and get its sound as an MP3: a lecture to listen to on the way, a song from a recording, an interview to write up.",
    about: [
      { question: "Is there a limit on length?", answer: "Not on the video. A three-hour recording works, because the file is read from your disk piece by piece rather than sent anywhere. The first use downloads the converter, about 31 MB, and after that it starts at once." },
      { question: "Does the MP3 sound the same?", answer: "To most ears, yes. The sound in an MP4 is usually AAC, and making an MP3 of it means encoding it once more. To take it out untouched, choose M4A, which copies the AAC as it is and takes seconds." },
    ],
  },
  {
    slug: "mov-to-mp4",
    tool: "convert-video",
    name: "MOV to MP4",
    title: "MOV to MP4 converter, no upload",
    description: "Convert MOV videos from an iPhone or a Mac to MP4 that plays on Windows, Android and the web. No upload, so large files are fine.",
    lead: "Drop the MOV from your iPhone, camera or Mac and get an MP4 that plays on Windows, Android and any website.",
    about: [
      { question: "How long does it take?", answer: "Seconds, if the MOV holds H.264 video, as most older ones do: the picture is moved into an MP4 as it is, with no loss. Newer iPhones record HEVC, which many computers do not play, so that is encoded again: about as long as the video lasts for 1080p, and longer for 4K or on an older computer." },
      { question: "Can I have the phone record MP4-friendly video?", answer: "Yes. On the iPhone choose Settings, Camera, Formats, Most Compatible. New videos are then H.264, and converting them takes seconds." },
    ],
  },
  {
    slug: "mkv-to-mp4",
    tool: "convert-video",
    name: "MKV to MP4",
    title: "MKV to MP4 converter, no upload",
    description: "Convert MKV to MP4 for a TV, phone or editor that will not open it, often in seconds and without re-encoding. Nothing is uploaded.",
    lead: "Drop an MKV and get an MP4 for the TV, the phone or the editor that would not open it, often in seconds.",
    about: [
      { question: "Does it lose quality?", answer: "Usually not. MKV is a container, and the video inside is often already what an MP4 can hold, so it is copied across bit for bit. Only what an MP4 cannot hold is encoded again." },
      { question: "What about the subtitles and other languages?", answer: "The MP4 holds the picture and the main sound. Extract subtitles saves the subtitle tracks as files, and Extract audio tracks saves each language." },
    ],
  },
  {
    slug: "webm-to-mp4",
    tool: "convert-video",
    name: "WebM to MP4",
    title: "WebM to MP4 converter",
    description: "Convert WebM screen recordings and downloads to MP4 that opens in any player or editor. Free, and nothing is uploaded.",
    lead: "Drop a WebM - a screen recording, or a clip saved from the web - and get an MP4 that opens in any player or editor.",
    about: [
      { question: "Why does it take a while?", answer: "The video in a WebM is VP8, VP9 or AV1, which few players accept in an MP4, so every frame is encoded again. Expect about as long as the video lasts for 1080p, and longer on an older computer." },
      { question: "My recording has no length or cannot be skipped through.", answer: "Browsers write recordings without an end time. The MP4 has one, so the progress bar works again." },
    ],
  },
  {
    slug: "wav-to-mp3",
    tool: "convert-audio",
    name: "WAV to MP3",
    title: "WAV to MP3 converter, in bulk",
    description: "Convert WAV recordings to MP3 about a seventh of the size, any length and as many at once as you like. Free, and nothing is uploaded.",
    lead: "Drop WAV recordings and get MP3s about a seventh of the size, ready to email, post or put on a phone.",
    about: [
      { question: "How much smaller is it?", answer: "A minute of CD-quality WAV is about 10 MB, and the MP3 made of it here about 1.5 MB." },
      { question: "Should I keep the WAV?", answer: "If you may edit the recording again, yes: the MP3 leaves out what is hard to hear, and that does not come back. FLAC is about half the size of the WAV and loses nothing." },
    ],
  },
  {
    slug: "m4a-to-mp3",
    tool: "convert-audio",
    name: "M4A to MP3",
    title: "M4A to MP3: voice memos and more",
    description: "Convert M4A voice memos and recordings from an iPhone to MP3 that plays anywhere, any length. Free, and nothing is uploaded.",
    lead: "Drop voice memos and other M4A files from your phone and get MP3s that play in any car, player or program.",
    about: [
      { question: "Do I need to convert it?", answer: "Most phones and computers play M4A. An MP3 is for the ones that do not: older cars and players, some editors, and forms that accept nothing else." },
      { question: "Does it lose quality?", answer: "A little, because one compressed format becomes another. For speech you will not hear it. Keep the M4A if you mean to edit it later." },
    ],
  },
];

export function requireConversion(slug: string): Conversion {
  const found = CONVERSIONS.find((entry) => entry.slug === slug);
  if (!found) throw new Error(`No conversion page called "${slug}".`);
  return found;
}

/** The pages one tool has, for a link to each under it. */
export function conversionsOf(tool: string): readonly Conversion[] {
  return CONVERSIONS.filter((entry) => entry.tool === tool);
}

/** As much of it as the tool's own code needs, which is what is sent to the browser with it. */
export function variantOf({ slug, name, lead }: Conversion): ConversionPageProps {
  return { slug, name, lead };
}

export function conversionMetadata(slug: string): Metadata {
  const { title, description, tool } = requireConversion(slug);
  return pageMetadata({ path: `/${slug}`, title, description, image: `/og/${tool}.png` });
}

/** The page as an application, the way to it, and the questions it answers. */
export function conversionJsonLd(slug: string): Record<string, unknown>[] {
  const conversion = requireConversion(slug);
  const { category } = requireTool(conversion.tool);
  return [
    { ...toolJsonLd(conversion.tool), name: conversion.name, alternateName: conversion.title, url: `${SITE_URL}/${slug}`, description: conversion.description },
    breadcrumbs({ name: CATEGORY_PAGES[category].name, path: categoryPath(category) }, { name: conversion.name, path: `/${slug}` }),
  ];
}
