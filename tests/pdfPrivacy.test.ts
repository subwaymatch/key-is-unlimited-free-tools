import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFString, type PDFObject } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { assembleRedacted } from "@/lib/pdf/redact";
import { extractPages, flattenPdf, loadPdf, loadPdfForMetadata, pagesInOrder, removePages, rewriteMetadata } from "@/lib/pdf/pages";

/*
 * What is taken out of a PDF has to be out of the file, not only out of
 * sight. These read every object a saved file holds, whether or not anything
 * points at it, which is what a recovery tool does.
 */

const latin1 = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));
const name = (text: string) => PDFName.of(text);

/** Everything in the file as text: every object, every stream decoded. */
async function everything(bytes: Uint8Array): Promise<string> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const parts = [document.context.trailerInfo.ID?.toString() ?? ""];
  for (const [ref, object] of document.context.enumerateIndirectObjects()) {
    parts.push(`${ref.toString()} ${object instanceof PDFRawStream ? object.dict.toString() : object.toString()}`);
    if (object instanceof PDFRawStream) parts.push(Buffer.from(decodePDFRawStream(object).decode()).toString("latin1"));
  }
  return parts.join("\n");
}

const secretsIn = (text: string) => [...new Set(text.match(/SECRET-[a-z-]+/g) ?? [])].sort();

/** A pdf-lib document with a flat stream registered in it. */
function stream(document: PDFDocument, text: string, dict: Record<string, PDFObject | string | number> = {}): PDFRef {
  return document.context.register(document.context.stream(latin1(text), dict));
}

/**
 * Three pages, the second of them secret and referred to from everywhere a
 * PDF can refer to a page from: bookmarks, named places, a link on page 1,
 * the page the file opens on, the accessibility tags, a form, a comment, and
 * one resource dictionary shared by all three pages, as scanners write.
 */
async function awkwardPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create({ updateMetadata: false });
  const { context, catalog } = document;
  const pages = [1, 2, 3].map(() => document.addPage([200, 200]));
  const refs = pages.map((page) => page.ref);
  const label = (index: number) => (index === 1 ? "SECRET" : `page${index + 1}`);

  const image = (index: number) => stream(document, `${label(index)}-scan`, { Type: "XObject", Subtype: "Image", Width: 1, Height: 1, ColorSpace: "DeviceGray", BitsPerComponent: 8 });
  const resources = context.register(context.obj({ XObject: { Im0: image(0), Im1: image(1), Im2: image(2) }, Font: {} }));
  for (const [index, page] of pages.entries()) {
    page.node.set(name("Contents"), stream(document, `BT (${label(index)}-body) Tj ET q /Im${index} Do Q`));
    page.node.set(name("Resources"), resources);
    page.node.set(name("StructParents"), PDFNumber.of(index));
  }

  const to = (index: number) => context.obj([refs[index], "Fit"]);
  const link = (index: number) => context.register(context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 10, 10], Dest: to(index), Contents: PDFString.of(`${label(index)}-link`) }));
  const comment = context.register(context.obj({ Type: "Annot", Subtype: "Text", Rect: [0, 0, 10, 10], P: refs[1], Contents: PDFString.of("SECRET-comment") }));

  // One field on page 2 alone, and one with a box on each of pages 1 and 2.
  const alone = context.register(context.obj({ Type: "Annot", Subtype: "Widget", FT: "Tx", Rect: [0, 0, 10, 10], P: refs[1], T: PDFString.of("SECRET-field"), V: PDFString.of("SECRET-value"), DA: PDFString.of("/Helv 0 Tf") }));
  const both = context.obj({ FT: "Tx", T: PDFString.of("shared"), V: PDFString.of("kept value"), DA: PDFString.of("/Helv 0 Tf") }) as PDFDict;
  const bothRef = context.register(both);
  const boxes = [0, 1].map((index) => context.register(context.obj({ Type: "Annot", Subtype: "Widget", Rect: [0, 0, 10, 10], P: refs[index], Parent: bothRef, TU: PDFString.of(`${label(index)}-box`) })));
  both.set(name("Kids"), context.obj(boxes));
  catalog.set(name("AcroForm"), context.obj({ Fields: [alone, bothRef], CO: [alone, bothRef], XFA: stream(document, "<data>SECRET-xfa</data>") }));

  pages[0].node.set(name("Annots"), context.obj([link(1), link(2), boxes[0]]));
  pages[1].node.set(name("Annots"), context.obj([comment, alone, boxes[1], link(0)]));

  // Bookmarks: page 1, page 2 with a child of its own, page 3; and one on page 2 whose child is on page 3.
  const items = ["page1-mark", "SECRET-mark", "SECRET-submark", "page3-mark", "part two", "page3-submark"].map((title) => context.obj({ Title: PDFString.of(title) }) as PDFDict);
  const itemRefs = items.map((item) => context.register(item));
  const outlines = context.obj({ Type: "Outlines", First: itemRefs[0], Last: itemRefs[4], Count: 6 }) as PDFDict;
  const outlinesRef = context.register(outlines);
  const set = (index: number, entries: Record<string, PDFObject>) => Object.entries(entries).forEach(([key, value]) => items[index].set(name(key), value));
  set(0, { Parent: outlinesRef, Dest: to(0), Next: itemRefs[1] });
  set(1, { Parent: outlinesRef, Dest: PDFString.of("SECRET-place"), Prev: itemRefs[0], Next: itemRefs[3], First: itemRefs[2], Last: itemRefs[2], Count: PDFNumber.of(1) });
  set(2, { Parent: itemRefs[1], A: context.obj({ S: "GoTo", D: to(1) }) });
  set(3, { Parent: outlinesRef, Dest: PDFString.of("place3"), Prev: itemRefs[1], Next: itemRefs[4] });
  set(4, { Parent: outlinesRef, Dest: to(1), Prev: itemRefs[3], First: itemRefs[5], Last: itemRefs[5], Count: PDFNumber.of(1) });
  set(5, { Parent: itemRefs[4], Dest: to(2) });
  catalog.set(name("Outlines"), outlinesRef);
  catalog.set(name("OpenAction"), context.obj({ S: "GoTo", D: to(1) }));
  const leaf = context.register(context.obj({ Limits: [PDFString.of("SECRET-place"), PDFString.of("place3")], Names: [PDFString.of("SECRET-place"), context.obj({ D: to(1) }), PDFString.of("place3"), to(2)] }));
  catalog.set(name("Names"), context.obj({ Dests: { Kids: [leaf] } }));

  // Accessibility tags: a paragraph a page, one that runs from page 1 to 2, and a tag for the link.
  const root = context.obj({ Type: "StructTreeRoot" }) as PDFDict;
  const rootRef = context.register(root);
  const body = context.obj({ Type: "StructElem", S: "Document", P: rootRef }) as PDFDict;
  const bodyRef = context.register(body);
  const paragraphs = refs.map((ref, index) => context.register(context.obj({ Type: "StructElem", S: "P", P: bodyRef, Pg: ref, K: 0, ActualText: PDFString.of(`${label(index)}-spoken`) })));
  const across = context.register(context.obj({ Type: "StructElem", S: "P", P: bodyRef, Pg: refs[0], K: [1, { Type: "MCR", Pg: refs[1], MCID: 1 }], ActualText: PDFString.of("both SECRET-across") }));
  const linkTag = context.register(context.obj({ Type: "StructElem", S: "Link", P: bodyRef, K: { Type: "OBJR", Pg: refs[1], Obj: comment }, Alt: PDFString.of("SECRET-alt") }));
  body.set(name("K"), context.obj([...paragraphs, across, linkTag]));
  root.set(name("K"), bodyRef);
  root.set(name("ParentTree"), context.obj({ Nums: [0, [paragraphs[0], across], 1, [paragraphs[1], across], 2, [paragraphs[2]]] }));
  catalog.set(name("StructTreeRoot"), rootRef);
  catalog.set(name("MarkInfo"), context.obj({ Marked: true }));
  return document.save({ updateFieldAppearances: false });
}

/** The outline as nested titles, walked by its own links, checking they agree with each other. */
function bookmarks(document: PDFDocument, parent = document.catalog.lookupMaybe(name("Outlines"), PDFDict)): unknown[] {
  const found: unknown[] = [];
  let at = parent?.lookupMaybe(name("First"), PDFDict);
  let before: PDFDict | undefined;
  while (at) {
    expect(at.lookupMaybe(name("Prev"), PDFDict)).toBe(before);
    expect(at.lookupMaybe(name("Parent"), PDFDict)).toBe(parent);
    const title = at.lookup(name("Title"), PDFString).asString();
    const children = bookmarks(document, at);
    found.push(children.length > 0 ? [title, children] : title);
    before = at;
    at = at.lookupMaybe(name("Next"), PDFDict);
  }
  expect(parent?.lookupMaybe(name("Last"), PDFDict)).toBe(before);
  return found;
}

/** Every reference in the file goes somewhere. */
async function expectNoDanglingReferences(bytes: Uint8Array): Promise<void> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const visit = (object: PDFObject, from: string) => {
    if (object instanceof PDFRef) expect(document.context.lookup(object), `${object.toString()} from ${from}`).toBeDefined();
    else if (object instanceof PDFDict) for (const [key, value] of object.entries()) visit(value, `${from}${key.toString()}`);
    else if (object instanceof PDFArray) object.asArray().forEach((value) => visit(value, from));
    else if (object instanceof PDFRawStream) visit(object.dict, from);
  };
  for (const [ref, object] of document.context.enumerateIndirectObjects()) visit(object, ref.toString());
}

describe("deleting pages", () => {
  it("starts from a file whose secrets can all be read", async () => {
    expect(secretsIn(await everything(await awkwardPdf()))).toEqual(
      ["across", "alt", "body", "box", "comment", "field", "link", "mark", "place", "scan", "spoken", "submark", "value", "xfa"].map((what) => `SECRET-${what}`),
    );
  });

  it("leaves nothing of a deleted page in the file", async () => {
    const out = await removePages(await loadPdf(await awkwardPdf()), [1]);
    expect(secretsIn(await everything(out))).toEqual([]);
    await expectNoDanglingReferences(out);
  });

  it("leaves everything about the other pages as it was", async () => {
    const out = await removePages(await loadPdf(await awkwardPdf()), [1]);
    const text = await everything(out);
    for (const kept of ["page1-body", "page3-body", "page1-scan", "page3-scan", "page3-link", "page1-box", "kept value", "page1-spoken", "page3-spoken"]) expect(text).toContain(kept);

    const document = await loadPdf(out);
    expect(document.getPageCount()).toBe(2);
    expect(document.catalog.has(name("OpenAction"))).toBe(false);
    expect(bookmarks(document)).toEqual(["page1-mark", "page3-mark", ["part two", ["page3-submark"]]]);
    expect(document.catalog.lookup(name("Outlines"), PDFDict).lookup(name("Count"), PDFNumber).asNumber()).toBe(4);
    // Page 1 keeps its link to page 3, which still lands there, and its half of the shared field.
    const annotations = document.getPage(0).node.Annots()!;
    expect(annotations.size()).toBe(2);
    expect(annotations.lookup(0, PDFDict).lookup(name("Dest"), PDFArray).get(0)).toBe(document.getPage(1).ref);
    expect(document.getForm().getFields().map((field) => field.getName())).toEqual(["shared"]);
    expect(document.getForm().getTextField("shared").getText()).toBe("kept value");
    // The named place that is left is still found by its name.
    expect(document.catalog.lookup(name("Names"), PDFDict).lookup(name("Dests"), PDFDict).lookup(name("Names"), PDFArray).size()).toBe(2);
  });

  it("keeps a picture both pages use, and one whose page cannot be read", async () => {
    const source = await PDFDocument.create({ updateMetadata: false });
    const pages = [source.addPage([100, 100]), source.addPage([100, 100])];
    const picture = stream(source, "shared-logo", { Type: "XObject", Subtype: "Image" });
    const other = stream(source, "maybe-used", { Type: "XObject", Subtype: "Image" });
    for (const page of pages) page.node.set(name("Resources"), source.context.obj({ XObject: { Logo: picture, Other: other } }));
    pages[0].node.set(name("Contents"), stream(source, "/Lo#67o Do"));
    pages[1].node.set(name("Contents"), stream(source, "/Logo Do /Other Do"));
    const text = await everything(await removePages(await loadPdf(await source.save()), [1]));
    expect(text).toContain("shared-logo");
    expect(text).not.toContain("maybe-used");

    pages[0].node.set(name("Contents"), stream(source, "not really compressed", { Filter: "JBIG2Decode" }));
    const document = await loadPdf(await source.save());
    const out = await PDFDocument.load(await removePages(document, [1]));
    const xobjects = out.getPage(0).node.Resources()!.lookup(name("XObject"), PDFDict);
    expect(xobjects.keys().map(String)).toEqual(["/Logo", "/Other"]);
  });
});

describe("pages copied into a new file", () => {
  it("does not bring along a page that was only linked to", async () => {
    const out = await extractPages(await loadPdf(await awkwardPdf()), [{ from: 1, to: 1 }]);
    const text = await everything(out);
    expect(secretsIn(text)).toEqual([]);
    expect(text).not.toContain("page3-body");
    expect(text).toContain("page1-body");
    await expectNoDanglingReferences(out);
  });

  it("keeps a link between two of the pages, wherever they end up", async () => {
    const out = await loadPdf(await pagesInOrder(await loadPdf(await awkwardPdf()), [2, 0]));
    const links = out.getPage(1).node.Annots()!.asArray().map((entry) => out.context.lookup(entry, PDFDict)).filter((annotation) => annotation.has(name("Dest")));
    expect(links).toHaveLength(1);
    expect(links[0].lookup(name("Dest"), PDFArray).get(0)).toBe(out.getPage(0).ref);
  });

  it("does not bring the original of a redacted page along", async () => {
    const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
    const out = await assembleRedacted(await awkwardPdf(), new Map([[1, { image: png, kind: "png" as const, width: 200, height: 200 }]]));
    // All that is left is on page 1, which had nothing to redact: its link, which now lands on the picture.
    expect(secretsIn(await everything(out))).toEqual(["SECRET-link"]);
    const document = await loadPdf(out);
    expect(document.getPageCount()).toBe(3);
    expect(document.getPage(0).node.Annots()!.lookup(0, PDFDict).lookup(name("Dest"), PDFArray).get(0)).toBe(document.getPage(1).ref);
    await expectNoDanglingReferences(out);
  });
});

describe("flattening", () => {
  it("takes comments out of the file, not only off the page", async () => {
    const out = await flattenPdf(await loadPdf(await awkwardPdf()), { fields: false, annotations: true });
    const text = await everything(out);
    for (const gone of ["SECRET-comment", "SECRET-value", "SECRET-xfa", "SECRET-link"]) expect(text).not.toContain(gone);
    for (const kept of ["SECRET-body", "SECRET-mark", "SECRET-spoken"]) expect(text).toContain(kept);
    await expectNoDanglingReferences(out);
  });
});

describe("removing metadata", () => {
  async function withMetadata(): Promise<Uint8Array> {
    const document = await PDFDocument.create({ updateMetadata: false });
    const page = document.addPage([100, 100]);
    const { context, catalog } = document;
    const xmp = (what: string) => stream(document, `<x:xmpmeta>SECRET-${what}</x:xmpmeta>`, { Type: "Metadata", Subtype: "XML" });
    const picture = stream(document, "the picture", { Type: "XObject", Subtype: "Image", Metadata: xmp("camera") });
    page.node.set(name("Resources"), context.obj({ XObject: { Im0: picture } }));
    page.node.set(name("Contents"), stream(document, "/Im0 Do"));
    page.node.set(name("PieceInfo"), context.obj({ App: { LastModified: PDFString.of("D:2024"), Private: stream(document, "SECRET-draft") } }));
    catalog.set(name("Metadata"), xmp("author"));
    document.setTitle("SECRET-title");
    context.trailerInfo.Info = context.register(context.obj({ Author: PDFString.of("SECRET-writer"), Company: PDFString.of("SECRET-company") }));
    context.trailerInfo.ID = context.obj([PDFString.of("SECRET-id"), PDFString.of("SECRET-id")]);
    return document.save();
  }

  it("leaves none of it in the file: the document's, a picture's or an app's own", async () => {
    const bytes = await withMetadata();
    expect(secretsIn(await everything(bytes))).toEqual(["author", "camera", "company", "draft", "id", "title", "writer"].map((what) => `SECRET-${what}`).filter((what) => what !== "SECRET-title"));
    const out = await rewriteMetadata(await loadPdfForMetadata(bytes), null, true);
    const text = await everything(out);
    expect(secretsIn(text)).toEqual([]);
    expect(text).toContain("the picture");
    await expectNoDanglingReferences(out);
  });

  it("keeps it all when only setting a field", async () => {
    const out = await rewriteMetadata(await loadPdfForMetadata(await withMetadata()), { title: "New", author: "", subject: "", keywords: "" }, false);
    expect(secretsIn(await everything(out))).toEqual(["author", "camera", "company", "draft", "id", "writer"].map((what) => `SECRET-${what}`));
  });
});
