/**
 * Taking things out of a PDF for good.
 *
 * A PDF is a heap of numbered objects that refer to one another, and pdf-lib
 * writes every one it holds, whether or not anything still points at it. A
 * page taken off the page list is therefore still in the file, text and all,
 * for anything that reads the heap. And something usually does still point
 * at it: a bookmark, a link on another page, an accessibility tag, a form
 * field. Copying pages into a new document has the same trouble the other
 * way round, since a copied link brings along the whole page it points to.
 *
 * So removal here is two steps. First every reference to what is going is
 * taken out, along with whatever only described it: the bookmark with its
 * title, the tag with its spoken text, the field with its value. Then the
 * heap is walked from the top and every object nothing leads to is dropped.
 */
import type { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFPage, PDFPageLeaf, PDFRef } from "pdf-lib";

type PdfLib = typeof import("pdf-lib");

/** Set on pages while they are copied, so the copies can be told apart by where they came from. */
const SOURCE_PAGE = "KeyIsSourcePage";

/**
 * Copies pages into another document, each marked with where it came from.
 *
 * Add them to `out`, then call `dropOtherPages` with where each one went:
 * that is what makes a link between two copied pages land on the copy.
 */
export async function copyMarkedPages(source: PDFDocument, out: PDFDocument, indices: readonly number[]): Promise<PDFPage[]> {
  const { PDFName, PDFNumber } = await import("pdf-lib");
  const mark = PDFName.of(SOURCE_PAGE);
  const nodes = source.getPages().map((page) => page.node);
  nodes.forEach((node, index) => node.set(mark, PDFNumber.of(index)));
  try {
    return await out.copyPages(source, [...indices]);
  } finally {
    nodes.forEach((node) => node.delete(mark));
  }
}

/**
 * Drops every page that is not on the page list, and all that is left of it.
 *
 * `places` says where the pages of the document these were copied from went,
 * by index: a reference to a leftover copy of one is sent there instead.
 */
export async function dropOtherPages(document: PDFDocument, places?: ReadonlyMap<number, PDFRef>): Promise<void> {
  const lib = await import("pdf-lib");
  await document.flush();
  const { context } = document;
  const listed = new Set(listedPages(lib, document).map((page) => page.ref));
  const mark = lib.PDFName.of(SOURCE_PAGE);
  const others = new Map<PDFRef, PDFPageLeaf>();
  const moved = new Map<PDFRef, PDFRef>();
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof lib.PDFPageLeaf)) continue;
    const from = object.get(mark);
    object.delete(mark);
    if (listed.has(ref)) continue;
    others.set(ref, object);
    const place = from instanceof lib.PDFNumber ? places?.get(from.asNumber()) : undefined;
    if (place) moved.set(ref, place);
  }
  if (moved.size > 0) {
    for (const [, object] of context.enumerateIndirectObjects()) replaceRefs(lib, object, (ref) => moved.get(ref));
  }
  if (others.size > 0) {
    unshareResources(lib, document, [...others.values()]);
    const annotations = new Set([...others.values()].flatMap((page) => annotationsOf(page)));
    for (const page of listedPages(lib, document)) for (const annotation of annotationsOf(page.node)) annotations.delete(annotation);
    detach(lib, document, new Set(others.keys()), annotations);
  }
  sweep(lib, document);
}

/** Drops every annotation, form fields included, and all that is left of them. */
export async function dropAnnotations(document: PDFDocument): Promise<void> {
  const lib = await import("pdf-lib");
  await document.flush();
  const annotations = new Set(listedPages(lib, document).flatMap((page) => annotationsOf(page.node)));
  for (const page of listedPages(lib, document)) page.node.delete(lib.PDFName.of("Annots"));
  document.catalog.delete(lib.PDFName.of("AcroForm"));
  detach(lib, document, new Set(), annotations);
  sweep(lib, document);
}

/** Drops every object that nothing in the document leads to. */
export async function dropUnreachable(document: PDFDocument): Promise<void> {
  const lib = await import("pdf-lib");
  await document.flush();
  sweep(lib, document);
}

/**
 * Drops what a document says about itself beyond its Info dictionary: every
 * XMP block, the document's own and those inside its pictures, the working
 * data applications leave behind, and the identifier that ties copies of a
 * file together.
 */
export async function dropHiddenMetadata(document: PDFDocument): Promise<void> {
  const lib = await import("pdf-lib");
  await document.flush();
  const { context } = document;
  const [metadata, pieces, modified] = ["Metadata", "PieceInfo", "LastModified"].map((key) => lib.PDFName.of(key));
  for (const [, object] of context.enumerateIndirectObjects()) {
    eachDict(lib, object, (dict) => {
      if (context.lookup(dict.get(metadata)) instanceof lib.PDFStream) dict.delete(metadata);
      if (dict.has(pieces)) dict.delete(pieces);
      if (dict instanceof lib.PDFPageLeaf) dict.delete(modified);
    });
  }
  context.trailerInfo.ID = undefined;
  sweep(lib, document);
}

/* ---- Walking the heap ---------------------------------------------------- */

/** The pages on the page list as it is now; pdf-lib's own getPages remembers the ones removePage took off. */
function listedPages(lib: PdfLib, document: PDFDocument): { ref: PDFRef; node: PDFPageLeaf }[] {
  const pages: { ref: PDFRef; node: PDFPageLeaf }[] = [];
  document.catalog.Pages().traverse((node, ref) => {
    if (node instanceof lib.PDFPageLeaf) pages.push({ ref, node });
  });
  return pages;
}

/** The dictionary a dictionary or a stream has, or null for anything else. */
function dictOf(lib: PdfLib, object: PDFObject | undefined): PDFDict | null {
  if (object instanceof lib.PDFDict) return object;
  return object instanceof lib.PDFStream ? object.dict : null;
}

/** Every dictionary written inside an object, itself included, without following references. */
function eachDict(lib: PdfLib, object: PDFObject, visit: (dict: PDFDict) => void): void {
  const stack = [object];
  while (stack.length > 0) {
    const at = stack.pop();
    const dict = dictOf(lib, at);
    if (dict) {
      visit(dict);
      stack.push(...dict.values());
    } else if (at instanceof lib.PDFArray) stack.push(...at.asArray());
  }
}

/** Points the references written inside an object somewhere else; undefined leaves one alone, null takes it out. */
function replaceRefs(lib: PdfLib, object: PDFObject, change: (ref: PDFRef) => PDFRef | null | undefined): void {
  const stack = [object];
  while (stack.length > 0) {
    const at = stack.pop();
    const dict = dictOf(lib, at);
    if (dict) {
      for (const [key, value] of dict.entries()) {
        if (!(value instanceof lib.PDFRef)) stack.push(value);
        else {
          const next = change(value);
          if (next) dict.set(key, next);
          else if (next === null) dict.delete(key);
        }
      }
    } else if (at instanceof lib.PDFArray) {
      for (let index = 0; index < at.size(); index += 1) {
        const value = at.get(index);
        if (!(value instanceof lib.PDFRef)) stack.push(value);
        else {
          // The places in an array mean something, so what goes leaves a gap.
          const next = change(value);
          if (next !== undefined) at.set(index, next ?? lib.PDFNull);
        }
      }
    }
  }
}

function sweep(lib: PdfLib, document: PDFDocument): void {
  const { context } = document;
  const { Root, Info, ID, Encrypt } = context.trailerInfo;
  const reached = new Set<PDFRef>();
  const stack = [Root, Info, ID, Encrypt];
  while (stack.length > 0) {
    let at = stack.pop();
    if (at instanceof lib.PDFRef) {
      if (reached.has(at)) continue;
      reached.add(at);
      at = context.lookup(at);
    }
    const values = dictOf(lib, at)?.values() ?? (at instanceof lib.PDFArray ? at.asArray() : []);
    for (const value of values) stack.push(value);
  }
  for (const [ref] of context.enumerateIndirectObjects()) if (!reached.has(ref)) context.delete(ref);
}

function annotationsOf(page: PDFPageLeaf): PDFRef[] {
  return (page.Annots()?.asArray() ?? []).filter((entry): entry is PDFRef => "objectNumber" in entry);
}

/* ---- References ---------------------------------------------------------- */

/** Takes out every reference to these pages and annotations, and what only described them. */
function detach(lib: PdfLib, document: PDFDocument, pages: ReadonlySet<PDFRef>, annotations: ReadonlySet<PDFRef>): void {
  const { context, catalog } = document;
  const key = (text: string) => lib.PDFName.of(text);
  const gone = new Set<PDFObject>([...pages, ...annotations]);
  const dictAt = (value: PDFObject | undefined) => {
    const found = context.lookup(value);
    return found instanceof lib.PDFDict ? found : undefined;
  };
  const arrayAt = (value: PDFObject | undefined) => {
    const found = context.lookup(value);
    return found instanceof lib.PDFArray ? found : undefined;
  };
  const listOf = (values: readonly PDFObject[]) => {
    const list = lib.PDFArray.withContext(context);
    for (const value of values) list.push(value);
    return list;
  };

  /* Destinations: an array starting with a page, a dictionary holding one, or a name for either. */
  const names = dictAt(catalog.get(key("Names")));
  const named = namedPlaces(lib, document, names?.get(key("Dests")));
  const placeByName = new Map<string | null, PDFObject>();
  const oldNamed = dictAt(catalog.get(key("Dests")));
  const placeText = (value: PDFObject | undefined) => (value instanceof lib.PDFString || value instanceof lib.PDFHexString ? value.decodeText() : null);
  for (const entry of named ?? []) placeByName.set(placeText(context.lookup(entry.name)), entry.place);
  const leadsAway = (value: PDFObject | undefined, depth = 0): boolean => {
    const place = context.lookup(value);
    if (depth > 4 || !place) return false;
    if (place instanceof lib.PDFArray) return place.size() > 0 && pages.has(place.get(0) as PDFRef);
    if (place instanceof lib.PDFDict) return leadsAway(place.get(key("D")), depth + 1);
    if (place instanceof lib.PDFName) return leadsAway(oldNamed?.get(place), depth + 1);
    const text = placeText(place);
    return text !== null && leadsAway(placeByName.get(text), depth + 1);
  };
  /** Whether a bookmark or a link goes to a page that is going. */
  const goesAway = (dict: PDFDict) => {
    if (dict.has(key("Dest"))) return leadsAway(dict.get(key("Dest")));
    const action = dictAt(dict.get(key("A")));
    return action?.get(key("S")) === key("GoTo") && leadsAway(action.get(key("D")));
  };

  if (pages.size > 0) {
    // Links on the pages that stay, and annotations that say they are on one that goes.
    for (const [ref, object] of context.enumerateIndirectObjects()) {
      if (object instanceof lib.PDFDict && object.has(key("Rect")) && pages.has(object.get(key("P")) as PDFRef)) gone.add(ref);
    }
    for (const page of listedPages(lib, document)) {
      const all = page.node.Annots()?.asArray() ?? [];
      const kept = all.filter((entry) => {
        const annotation = dictAt(entry);
        if (gone.has(entry) || (annotation?.get(key("Subtype")) === key("Link") && goesAway(annotation))) {
          gone.add(entry);
          return false;
        }
        return true;
      });
      if (kept.length < all.length) page.node.set(key("Annots"), listOf(kept));
    }

    const open = catalog.get(key("OpenAction"));
    if (leadsAway(open)) catalog.delete(key("OpenAction"));

    pruneBookmarks(lib, document, goesAway);

    if (named?.some((entry) => leadsAway(entry.place))) {
      names!.set(key("Dests"), context.obj({ Names: listOf(named.filter((entry) => !leadsAway(entry.place)).flatMap((entry) => [entry.name, entry.place])) }));
    }
    for (const [place, value] of oldNamed?.entries() ?? []) if (leadsAway(value)) oldNamed!.delete(place);
  }

  /* Form fields: one with no box left on any page goes, with its value. */
  const fields = new Map<PDFObject, boolean>();
  const keepField = (value: PDFObject): boolean => {
    const field = dictAt(value);
    if (gone.has(value) || !field) return false;
    const known = fields.get(field);
    if (known !== undefined) return known;
    fields.set(field, true);
    const kids = arrayAt(field.get(key("Kids")))?.asArray();
    if (!kids || kids.length === 0) return true;
    const kept = kids.filter(keepField);
    if (kept.length === 0) {
      gone.add(value);
      fields.set(field, false);
      return false;
    }
    if (kept.length < kids.length) field.set(key("Kids"), listOf(kept));
    return true;
  };
  const form = dictAt(catalog.get(key("AcroForm")));
  if (form) {
    for (const list of ["Fields", "CO"]) {
      const entries = arrayAt(form.get(key(list)))?.asArray();
      if (entries) form.set(key(list), listOf(entries.filter(keepField)));
    }
    // XFA is a second copy of the whole form, every page's values included.
    form.delete(key("XFA"));
  }
  // Pages copied without their form still lead to it, through the boxes on them.
  for (const page of listedPages(lib, document)) {
    for (const entry of page.node.Annots()?.asArray() ?? []) {
      let top: PDFObject | undefined = entry;
      for (let depth = 0; depth < 32 && dictAt(top)?.has(key("Parent")); depth += 1) top = dictAt(top)!.get(key("Parent"));
      if (top !== entry && top) keepField(top);
    }
  }

  pruneTags(lib, document, pages, gone);

  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!gone.has(ref)) replaceRefs(lib, object, (target) => (gone.has(target) ? null : undefined));
  }
}

interface NamedPlace {
  name: PDFObject;
  place: PDFObject;
}

/** The named places of a document in order, or null when it has none that can be read. */
function namedPlaces(lib: PdfLib, document: PDFDocument, root: PDFObject | undefined): NamedPlace[] | null {
  const { context } = document;
  const found: NamedPlace[] = [];
  const seen = new Set<PDFObject>();
  const visit = (value: PDFObject | undefined) => {
    const node = context.lookup(value);
    if (!(node instanceof lib.PDFDict) || seen.has(node)) return;
    seen.add(node);
    const pairs = context.lookup(node.get(lib.PDFName.of("Names")));
    if (pairs instanceof lib.PDFArray) {
      for (let index = 0; index + 1 < pairs.size(); index += 2) found.push({ name: pairs.get(index), place: pairs.get(index + 1) });
    }
    const kids = context.lookup(node.get(lib.PDFName.of("Kids")));
    if (kids instanceof lib.PDFArray) kids.asArray().forEach(visit);
  };
  visit(root);
  return found.length > 0 ? found : null;
}

/**
 * Takes out the bookmarks to pages that are going. One with a surviving
 * bookmark under it stays as a heading that leads nowhere itself.
 */
function pruneBookmarks(lib: PdfLib, document: PDFDocument, goesAway: (item: PDFDict) => boolean): void {
  const { context, catalog } = document;
  const key = (text: string) => lib.PDFName.of(text);
  const root = context.lookup(catalog.get(key("Outlines")));
  if (!(root instanceof lib.PDFDict)) return;
  const seen = new Set<PDFObject>([root]);
  let changed = false;

  /** Relinks what is left under a bookmark, and says how many of those show when it is open. */
  const prune = (parent: PDFDict): number => {
    const kept: { ref: PDFObject; item: PDFDict; shown: number }[] = [];
    let at = parent.get(key("First"));
    while (at) {
      const item = context.lookup(at);
      if (!(item instanceof lib.PDFDict) || seen.has(item)) break;
      seen.add(item);
      const count = item.get(key("Count"));
      const open = count instanceof lib.PDFNumber && count.asNumber() > 0;
      const under = prune(item);
      if (under > 0) item.set(key("Count"), lib.PDFNumber.of(open ? under : -under));
      const away = goesAway(item);
      if (away) {
        changed = true;
        item.delete(key("Dest"));
        item.delete(key("A"));
      }
      if (!away || under > 0) kept.push({ ref: at, item, shown: 1 + (open ? under : 0) });
      at = item.get(key("Next"));
    }
    for (const [index, { item }] of kept.entries()) {
      link(item, "Prev", kept[index - 1]?.ref);
      link(item, "Next", kept[index + 1]?.ref);
    }
    link(parent, "First", kept[0]?.ref);
    link(parent, "Last", kept.at(-1)?.ref);
    if (kept.length === 0) parent.delete(key("Count"));
    return kept.reduce((total, entry) => total + entry.shown, 0);
  };
  const link = (dict: PDFDict, entry: string, to: PDFObject | undefined) => {
    if (to) dict.set(key(entry), to);
    else dict.delete(key(entry));
  };

  const shown = prune(root);
  if (shown === 0) catalog.delete(key("Outlines"));
  else if (changed) root.set(key("Count"), lib.PDFNumber.of(shown));
}

/**
 * Takes out the accessibility tags of what is going, and adds them to `gone`.
 *
 * A tag can spell out the text it stands for. One that loses part of what it
 * covered, a paragraph running over two pages, loses that text with it, since
 * the words of the missing part are in there too.
 */
function pruneTags(lib: PdfLib, document: PDFDocument, pages: ReadonlySet<PDFRef>, gone: Set<PDFObject>): void {
  const { context, catalog } = document;
  const key = (text: string) => lib.PDFName.of(text);
  const root = context.lookup(catalog.get(key("StructTreeRoot")));
  if (!(root instanceof lib.PDFDict)) return;
  const seen = new Map<PDFObject, "whole" | "part" | "none">();

  const prune = (element: PDFDict, inherited: PDFObject | undefined): "whole" | "part" | "none" => {
    const known = seen.get(element);
    if (known) return known;
    seen.set(element, "whole");
    const page = element.get(key("Pg")) ?? inherited;
    const lost = pages.has(page as PDFRef);
    const content = context.lookup(element.get(key("K")));
    const kids = content instanceof lib.PDFArray ? content.asArray() : element.has(key("K")) ? [element.get(key("K"))!] : [];
    let state: "whole" | "part" | "none" = "whole";
    const kept = kids.filter((kid) => {
      const item = context.lookup(kid);
      if (!(item instanceof lib.PDFDict)) return !lost;
      const type = item.get(key("Type"));
      if (type === key("MCR") || type === key("OBJR")) return !pages.has((item.get(key("Pg")) ?? page) as PDFRef) && !gone.has(item.get(key("Obj"))!);
      const under = prune(item, page);
      if (under === "none") gone.add(kid);
      else if (under === "part") state = "part";
      return under !== "none";
    });
    if (kids.length > 0 ? kept.length === 0 : lost) state = "none";
    else if (kept.length < kids.length) state = "part";
    if (state === "part") {
      for (const spoken of ["ActualText", "Alt", "E"]) element.delete(key(spoken));
      if (kept.length < kids.length) {
        const list = lib.PDFArray.withContext(context);
        for (const kid of kept) list.push(kid);
        element.set(key("K"), list);
      }
    }
    seen.set(element, state);
    return state;
  };

  if (prune(root, undefined) === "none") {
    catalog.delete(key("StructTreeRoot"));
    catalog.delete(key("MarkInfo"));
  }
}

/* ---- Shared pictures ----------------------------------------------------- */

/**
 * Many writers give every page the same list of pictures, so a page that
 * stays can hold on to a scan only the page that went ever drew. Each page
 * gets a list of its own without those. A page whose drawing cannot be read
 * keeps its list as it is: better a picture too many than a blank page.
 */
function unshareResources(lib: PdfLib, document: PDFDocument, removed: readonly PDFPageLeaf[]): void {
  const { context } = document;
  const key = (text: string) => lib.PDFName.of(text);
  const pictures = (resources: PDFDict | undefined) => {
    const found = context.lookup(resources?.get(key("XObject")));
    return found instanceof lib.PDFDict ? found : undefined;
  };
  const suspects = new Set(removed.flatMap((page) => pictures(page.Resources())?.values() ?? []));
  if (suspects.size === 0) return;

  let changed = false;
  for (const { node } of listedPages(lib, document)) {
    const resources = node.Resources();
    const list = pictures(resources);
    if (!resources || !list || !list.values().some((picture) => suspects.has(picture))) continue;
    const drawn = namesDrawn(lib, node, resources);
    const unused = drawn ? list.entries().filter(([name, picture]) => suspects.has(picture) && !drawn.has(name)) : [];
    if (unused.length === 0) continue;
    const ownList = list.clone(context);
    for (const [name] of unused) ownList.delete(name);
    const own = resources.clone(context);
    own.set(key("XObject"), ownList);
    node.set(key("Resources"), own);
    changed = true;
  }
  if (!changed) return;
  // A list can also be handed down from the page tree, where it would stay behind.
  for (const { node } of listedPages(lib, document)) {
    const resources = node.Resources();
    if (resources && !node.has(key("Resources"))) node.set(key("Resources"), resources);
  }
  for (const [, object] of context.enumerateIndirectObjects()) if (object instanceof lib.PDFPageTree) object.delete(key("Resources"));
}

/** Every name a page's drawing mentions, or null when some of it cannot be read. */
function namesDrawn(lib: PdfLib, page: PDFPageLeaf, resources: PDFDict): Set<PDFName> | null {
  const { context } = page;
  const key = (text: string) => lib.PDFName.of(text);
  const names = new Set<PDFName>();
  const read = (value: PDFObject): boolean => {
    const stream = context.lookup(value);
    if (!(stream instanceof lib.PDFRawStream)) return stream === undefined;
    try {
      const text = new TextDecoder("latin1").decode(lib.decodePDFRawStream(stream).decode());
      for (const [, name] of text.matchAll(/\/([^\0\t\n\f\r ()<>[\]{}/%]+)/g)) names.add(key(name));
      return true;
    } catch {
      return false;
    }
  };
  const contents = page.Contents();
  if (contents && !(contents instanceof lib.PDFArray ? (contents as PDFArray).asArray() : [contents]).every(read)) return null;

  // Old files let a form, a pattern or a drawn letter use the page's own list.
  const borrowers: PDFObject[] = [];
  const collect = (value: PDFObject | undefined, depth = 0) => {
    const found = context.lookup(value);
    if (found instanceof lib.PDFStream) {
      if (!found.dict.has(key("Resources")) && found.dict.get(key("Subtype")) !== key("Image")) borrowers.push(found);
    } else if (found instanceof lib.PDFDict && depth < 3) found.values().forEach((inner) => collect(inner, depth + 1));
  };
  for (const list of ["XObject", "Pattern"]) collect(resources.get(key(list)));
  const fonts = context.lookup(resources.get(key("Font")));
  if (fonts instanceof lib.PDFDict) {
    for (const value of fonts.values()) {
      const font = context.lookup(value);
      if (font instanceof lib.PDFDict && !font.has(key("Resources"))) collect(font.get(key("CharProcs")));
    }
  }
  for (const entry of page.Annots()?.asArray() ?? []) {
    const annotation = context.lookup(entry);
    if (annotation instanceof lib.PDFDict) collect(annotation.get(key("AP")));
  }
  return borrowers.every(read) ? names : null;
}
