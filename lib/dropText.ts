/**
 * What the drop zone says once there is already a file on the page.
 *
 * "Drop PDF files here" is an instruction for an empty page. Under it, with
 * a finished file below, a visitor cannot tell whether the next file joins
 * the last one or replaces it, so the zone says "Add another PDF file"
 * instead. The words come from the tool's own headline, so a new tool gets
 * this without writing a second one.
 */
const GENERIC = "Add another file";

export function nextHeadline(headline: string): string {
  const match = /^Drop (?:any |an? )?(.+) here$/.exec(headline);
  if (!match) return GENERIC;
  // "pictures with QR codes" is about pictures.
  const [subject] = match[1].split(" with ");
  // "two PDFs", "the pieces": a set with a fixed shape, not one more of a kind.
  if (/^(two|the) /.test(subject)) return headline;
  if (/^files?$/.test(subject)) return GENERIC;
  if (/^image files?$/.test(subject)) return "Add another picture";
  if (/ files?$/.test(subject)) return `Add another ${subject.replace(/s$/, "")}`;
  // "files or ZIPs", "git bundles or packfiles": no singular worth guessing at.
  if (/ or /.test(subject)) return GENERIC;
  return `Add another ${subject.replace(/s$/, "")}`;
}

/** The line under it, for a tool with settings: a file starts on them the moment it lands, or waits for them. */
export function nextSubhead(waits: boolean): string {
  return waits ? "It waits below until you start it" : "Starts right away with the settings below";
}
