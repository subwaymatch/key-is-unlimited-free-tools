/**
 * ZIP archives through fflate: several files packed into one, and one
 * unpacked into its files.
 *
 * fflate is plain JavaScript under the MIT licence, and streams: a file
 * is read in pieces and each piece deflated as it arrives, so the heap
 * holds the archive being written and not the files going in. It does not
 * write ZIP64, so an archive or an entry past 4 GB is refused with a reason
 * rather than corrupted. Reading is this file's own, from the list of files
 * at the end of the archive, ZIP64 included.
 */
import { Inflate, Zip, ZipDeflate, ZipPassThrough } from "fflate";

import { PlainError } from "../plainQueue";
import { detectEncoding, isValidUtf8 } from "../text/encoding";

/**
 * Formats that are already compressed, which deflate would only make slower.
 *
 * PDF is not one of them, whatever its reputation: a PDF's images are
 * already compressed but its page content, fonts and cross-reference tables
 * are usually not, and a text document typically deflates by 10 to 30 per
 * cent. The archives - zip, docx, apk and the rest - are containers whose
 * entries are deflated inside, so a second pass gains nothing.
 */
const STORED_EXTENSIONS: ReadonlySet<string> = new Set([
  "jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "heif",
  "mp3", "m4a", "aac", "ogg", "opus", "flac", "wma",
  "mp4", "m4v", "mov", "mkv", "webm", "avi", "wmv",
  "zip", "gz", "tgz", "bz2", "xz", "7z", "rar", "jar", "apk", "docx", "xlsx", "pptx", "epub", "odt", "woff", "woff2",
]);

/** The most a ZIP without ZIP64 can hold, per entry and in all. */
export const MAX_ZIP_BYTES = 4 * 1024 ** 3 - 1;

export function shouldStore(name: string): boolean {
  return STORED_EXTENSIONS.has(name.split(".").pop()?.toLowerCase() ?? "");
}

/** Names inside the archive, with a repeated one told apart by a number no other file has. */
export function uniqueNames(names: readonly string[]): string[] {
  const given = new Set(names);
  const used = new Set<string>();
  return names.map((name) => {
    let unique = name;
    const dot = name.lastIndexOf(".");
    for (let times = 2; used.has(unique) || (unique !== name && given.has(unique)); times += 1) {
      unique = dot > 0 ? `${name.slice(0, dot)} (${times})${name.slice(dot)}` : `${name} (${times})`;
    }
    used.add(unique);
    return unique;
  });
}

/** A ZIP keeps years from 1980 to 2099 and nothing else; a file from outside them gets the nearest. */
const FIRST_ZIP_DATE = new Date(1980, 0, 1).getTime();
const LAST_ZIP_DATE = new Date(2099, 11, 31).getTime();

async function* chunksOf(file: Blob, size = 4 * 1024 * 1024): AsyncGenerator<Uint8Array> {
  for (let at = 0; at < file.size; at += size) {
    yield new Uint8Array(await file.slice(at, at + size).arrayBuffer());
  }
}

/** One archive from these files, in order, deflated where that helps. */
export async function createZip(files: readonly File[], report?: (bytesDone: number) => void, signal?: AbortSignal): Promise<Blob> {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_ZIP_BYTES || files.some((file) => file.size > MAX_ZIP_BYTES)) {
    throw new PlainError("These files are too large for a ZIP without ZIP64.", "This writes classic ZIP, which holds up to 4 GB per file and in all. Make more than one archive.");
  }
  const parts: Uint8Array[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else parts.push(chunk);
  });
  const names = uniqueNames(files.map((file) => file.name));
  let done = 0;
  for (const [index, file] of files.entries()) {
    const name = names[index];
    const entry = shouldStore(name) ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 6 });
    entry.mtime = new Date(Math.min(LAST_ZIP_DATE, Math.max(FIRST_ZIP_DATE, file.lastModified)));
    zip.add(entry);
    for await (const chunk of chunksOf(file)) {
      if (signal?.aborted) throw new PlainError("Cancelled.");
      entry.push(chunk, false);
      done += chunk.length;
      report?.(done);
      if (failure) throw failure;
    }
    entry.push(new Uint8Array(0), true);
  }
  zip.end();
  if (failure) throw failure;
  return new Blob(parts as BlobPart[], { type: "application/zip" });
}

export interface ZipEntry {
  /** The path inside the archive. */
  path: string;
  /** The last part of it, for the download. */
  fileName: string;
  blob: Blob;
  size: number;
}

/* ---- Reading ------------------------------------------------------------ */

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_RECORD = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_END_RECORD = 0x06064b50;
/** The end record, and the longest comment that can follow it. */
const END_RECORD_BYTES = 22;
const MAX_COMMENT_BYTES = 0xffff;
/** What a 32-bit field holds when the real number is in the ZIP64 one. */
const IN_ZIP64 = 0xffffffff;

interface CentralEntry {
  path: string;
  method: number;
  encrypted: boolean;
  compressedBytes: number;
  bytes: number;
  headerAt: number;
}

async function viewOf(file: Blob, from: number, to: number): Promise<DataView> {
  return new DataView(await file.slice(Math.max(0, from), to).arrayBuffer());
}

function damaged(hint: string): PlainError {
  return new PlainError("This archive is damaged or cut short.", hint);
}

/**
 * The names as text: UTF-8 where the archive says so or the bytes are. The
 * rest are in whatever Windows was set to where the archive was made, which
 * is one encoding for all of them and easier to tell from all of them.
 */
function entryNames(names: readonly { bytes: Uint8Array; utf8: boolean }[]): string[] {
  const old = names.filter((name) => !name.utf8 && !isValidUtf8(name.bytes, false));
  const together = new Uint8Array(old.reduce((total, name) => total + name.bytes.length + 1, 0)).fill(10);
  let at = 0;
  for (const name of old) {
    together.set(name.bytes, at);
    at += name.bytes.length + 1;
  }
  const encoding = old.length > 0 ? detectEncoding(together).encoding : "utf-8";
  const guessed = new Set(old);
  return names.map((name) => new TextDecoder(guessed.has(name) ? encoding : "utf-8").decode(name.bytes));
}

/** Where the list of files is and how long, from the record at the end of the archive. */
async function findDirectory(file: File): Promise<{ from: number; to: number; shift: number }> {
  const tailAt = Math.max(0, file.size - END_RECORD_BYTES - MAX_COMMENT_BYTES);
  const tail = await viewOf(file, tailAt, file.size);
  let at = tail.byteLength - END_RECORD_BYTES;
  while (at >= 0 && !(tail.getUint32(at, true) === END_RECORD && at + END_RECORD_BYTES + tail.getUint16(at + 20, true) <= tail.byteLength)) at -= 1;
  if (at < 0) throw damaged("A ZIP ends with a list of the files in it, and this one has none. The download may not have finished; get the file again.");
  let size = tail.getUint32(at + 12, true);
  let from = tail.getUint32(at + 16, true);
  let end = tailAt + at;
  if (at >= 20 && tail.getUint32(at - 20, true) === ZIP64_LOCATOR) {
    const recordAt = Number(tail.getBigUint64(at - 12, true));
    const record = await viewOf(file, recordAt, recordAt + 56);
    if (record.byteLength < 56 || record.getUint32(0, true) !== ZIP64_END_RECORD) throw damaged("The record of where its files are is not where it says.");
    size = Number(record.getBigUint64(40, true));
    from = Number(record.getBigUint64(48, true));
    end = recordAt;
  }
  // Something put in front of the archive, such as an unpacker, moves everything along by its length.
  const shift = end - size - from;
  if (shift < 0) throw damaged("Its list of files does not fit in it.");
  return { from: from + shift, to: from + shift + size, shift };
}

/** The list of files a ZIP ends with, which is the one record of where each starts and how long it is. */
async function readDirectory(file: File): Promise<CentralEntry[]> {
  const { from, to, shift } = await findDirectory(file);
  const view = await viewOf(file, from, to);
  const entries: CentralEntry[] = [];
  const names: { bytes: Uint8Array; utf8: boolean }[] = [];
  for (let at = 0; at + 46 <= view.byteLength && view.getUint32(at, true) === CENTRAL_HEADER; ) {
    const flags = view.getUint16(at + 8, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const next = at + 46 + nameLength + extraLength + view.getUint16(at + 32, true);
    if (next > view.byteLength) throw damaged("Its list of files is cut short.");
    let compressedBytes = view.getUint32(at + 20, true);
    let bytes = view.getUint32(at + 24, true);
    let headerAt = view.getUint32(at + 42, true);
    const extraAt = at + 46 + nameLength;
    for (let field = extraAt; field + 4 <= extraAt + extraLength; field += 4 + view.getUint16(field + 2, true)) {
      if (view.getUint16(field, true) !== 1) continue;
      // Only the numbers that did not fit are here, in this order.
      let value = field + 4;
      const take = () => {
        value += 8;
        if (value > extraAt + extraLength) throw damaged("Its list of files is cut short.");
        return Number(view.getBigUint64(value - 8, true));
      };
      if (bytes === IN_ZIP64) bytes = take();
      if (compressedBytes === IN_ZIP64) compressedBytes = take();
      if (headerAt === IN_ZIP64) headerAt = take();
      break;
    }
    names.push({ bytes: new Uint8Array(view.buffer, at + 46, nameLength), utf8: (flags & 0x800) !== 0 });
    entries.push({
      path: "",
      method: view.getUint16(at + 10, true),
      encrypted: (flags & 1) !== 0,
      compressedBytes,
      bytes,
      headerAt: headerAt + shift,
    });
    at = next;
  }
  for (const [index, path] of entryNames(names).entries()) entries[index].path = path;
  return entries;
}

/** One entry's bytes, stored or deflated. */
async function unpackEntry(file: File, entry: CentralEntry, onRead: (bytes: number) => void, signal?: AbortSignal): Promise<Blob> {
  const header = await viewOf(file, entry.headerAt, entry.headerAt + 30);
  if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL_HEADER) throw damaged(`${entry.path} is not where the archive says it is.`);
  const start = entry.headerAt + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const packed = file.slice(start, start + entry.compressedBytes);
  if (packed.size !== entry.compressedBytes) throw damaged(`${entry.path} is cut short.`);
  const parts: Uint8Array[] = [];
  const inflate = entry.method === 8 ? new Inflate((chunk) => void parts.push(chunk)) : null;
  try {
    for await (const chunk of chunksOf(packed)) {
      if (signal?.aborted) throw new PlainError("Cancelled.");
      if (inflate) inflate.push(chunk, false);
      else parts.push(chunk);
      onRead(chunk.length);
    }
    inflate?.push(new Uint8Array(0), true);
  } catch (error) {
    if (error instanceof PlainError) throw error;
    throw new PlainError("The archive could not be unpacked completely.", `The data of ${entry.path} is damaged.`, { cause: error });
  }
  const blob = new Blob(parts as BlobPart[]);
  if (blob.size !== entry.bytes) throw damaged(`${entry.path} came out at a different size from the one the archive gives.`);
  return blob;
}

/**
 * Every file in the archive, unpacked, in archive order. Folders themselves
 * are skipped.
 *
 * Read from the list at the end of the archive rather than from the front:
 * an archive written as a stream, which Create ZIP's are, does not say how
 * long an entry is until after it, and a .docx or another ZIP stored inside
 * has the same marks between its own files as this one has between its.
 */
export async function readZip(file: File, report?: (bytesDone: number) => void, signal?: AbortSignal): Promise<ZipEntry[]> {
  const start = await viewOf(file, 0, 2);
  const found = start.byteLength === 2 && start.getUint16(0, true) === (LOCAL_HEADER & 0xffff);
  if (!found) {
    throw new PlainError("This file could not be read as a ZIP.", "It does not start the way a ZIP archive does. It may be another kind of archive, such as 7z or RAR, which this does not open.");
  }
  const listed = (await readDirectory(file)).filter((entry) => !entry.path.endsWith("/"));
  if (listed.some((entry) => entry.encrypted)) {
    throw new PlainError("This archive is password-protected.", "Encrypted ZIPs cannot be opened here. Unpack it with the password on your computer first.");
  }
  const unknown = listed.find((entry) => entry.method !== 0 && entry.method !== 8);
  if (unknown) {
    throw new PlainError("This archive is packed in a way this cannot unpack.", `${unknown.path} uses compression method ${unknown.method}; this reads stored and deflated files, which is what nearly every ZIP holds. Unpack it on your computer.`);
  }
  const entries: ZipEntry[] = [];
  let done = 0;
  for (const entry of listed) {
    const blob = await unpackEntry(file, entry, (bytes) => report?.((done += bytes)), signal);
    entries.push({ path: entry.path, fileName: entry.path.split("/").pop() || entry.path, blob, size: blob.size });
  }
  report?.(file.size);
  return entries;
}
