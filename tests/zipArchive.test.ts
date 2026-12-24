import { describe, expect, it } from "vitest";

import { createZip, readZip, shouldStore, uniqueNames } from "@/lib/zip/archive";

function bytesOf(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(length));
  for (let i = 0; i < length; i += 1) out[i] = (i * 31 + 7) & 0xff;
  return out;
}

describe("ZIP archives", () => {
  it("stores what is already compressed and tells repeated names apart", () => {
    expect(shouldStore("photo.JPG")).toBe(true);
    expect(shouldStore("notes.txt")).toBe(false);
    expect(uniqueNames(["a.txt", "a.txt", "b", "b", "a.txt"])).toEqual(["a.txt", "a (2).txt", "b", "b (2)", "a (3).txt"]);
  });

  it("packs files and unpacks them back to the same bytes", async () => {
    const text = new File([new TextEncoder().encode("hello ".repeat(2000))], "notes.txt", { lastModified: 1_700_000_000_000 });
    const binary = new File([bytesOf(70_000)], "photo.png");
    const progress: number[] = [];
    const zip = await createZip([text, binary, text], (done) => progress.push(done));
    expect(zip.type).toBe("application/zip");
    // The text deflates; the "picture" is stored, so the archive is about its size.
    expect(zip.size).toBeGreaterThan(70_000);
    expect(zip.size).toBeLessThan(70_000 + 12_000 + 2000);
    expect(progress[progress.length - 1]).toBe(text.size * 2 + binary.size);

    const entries = await readZip(new File([zip], "bundle.zip"));
    expect(entries.map((entry) => entry.path)).toEqual(["notes.txt", "photo.png", "notes (2).txt"]);
    expect(new Uint8Array(await entries[1].blob.arrayBuffer())).toEqual(bytesOf(70_000));
    expect(await entries[0].blob.text()).toBe("hello ".repeat(2000));
  });

  it("skips folders and names each entry by its last part", async () => {
    const { zipSync } = await import("fflate");
    const packed = zipSync({ "docs/": new Uint8Array(0), "docs/readme.md": new TextEncoder().encode("# hi") });
    const entries = await readZip(new File([packed], "docs.zip"));
    expect(entries).toHaveLength(1);
    expect(entries[0].path).toBe("docs/readme.md");
    expect(entries[0].fileName).toBe("readme.md");
  });

  it("refuses what is not a ZIP, with the reason", async () => {
    await expect(readZip(new File([bytesOf(100)], "not.zip"))).rejects.toThrow(/could not be read as a ZIP|unpacked/);
  });
});

describe("archives made by other programs", () => {
  /** A stored ZIP by hand: what fflate will not write is what needs reading. */
  function zipOf(name: Uint8Array, data: Uint8Array, { zip64 = false, flags = 0, method = 0 } = {}): Uint8Array<ArrayBuffer> {
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(6, flags, true);
    local.setUint16(8, method, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    const extra = new DataView(new ArrayBuffer(zip64 ? 28 : 0));
    if (zip64) {
      extra.setUint16(0, 1, true);
      extra.setUint16(2, 24, true);
      extra.setBigUint64(4, BigInt(data.length), true);
      extra.setBigUint64(12, BigInt(data.length), true);
      extra.setBigUint64(20, BigInt(0), true);
    }
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(8, flags, true);
    central.setUint16(10, method, true);
    central.setUint32(20, zip64 ? 0xffffffff : data.length, true);
    central.setUint32(24, zip64 ? 0xffffffff : data.length, true);
    central.setUint16(28, name.length, true);
    central.setUint16(30, extra.byteLength, true);
    central.setUint32(42, zip64 ? 0xffffffff : 0, true);
    const at = 30 + name.length + data.length;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, 1, true);
    end.setUint16(10, 1, true);
    end.setUint32(12, 46 + name.length + extra.byteLength, true);
    end.setUint32(16, at, true);
    const parts = [local, name, data, central, name, extra, end].map((part) => (part instanceof Uint8Array ? part : new Uint8Array(part.buffer)));
    const out = new Uint8Array(new ArrayBuffer(parts.reduce((sum, part) => sum + part.length, 0)));
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.length;
    }
    return out;
  }
  const ascii = (text: string) => new TextEncoder().encode(text);

  it("takes a ZIP inside a ZIP as one file, not as the files in it", async () => {
    const { zipSync } = await import("fflate");
    // A Word document is a ZIP: its own signatures used to end the entry early.
    const document = zipSync({ "word/document.xml": ascii("<w/>"), "[Content_Types].xml": ascii("<t/>") });
    const zip = await createZip([new File([document as Uint8Array<ArrayBuffer>], "letter.docx"), new File(["hello"], "note.txt")]);
    const entries = await readZip(new File([zip], "both.zip"));
    expect(entries.map((entry) => entry.path)).toEqual(["letter.docx", "note.txt"]);
    expect(new Uint8Array(await entries[0].blob.arrayBuffer())).toEqual(new Uint8Array(document));
  });

  it("reads the sizes of a ZIP64 entry, and a UTF-8 name without its flag", async () => {
    const [large] = await readZip(new File([zipOf(ascii("big.bin"), ascii("data"), { zip64: true })], "z64.zip"));
    expect(await large.blob.text()).toBe("data");
    const accented = new Uint8Array([0x63, 0x61, 0x66, 0xc3, 0xa9, 0x2e, 0x74, 0x78, 0x74]);
    const [named] = await readZip(new File([zipOf(accented, ascii("x"))], "mac.zip"));
    expect(named.path).toBe("caf\u00e9.txt");
  });

  it("reads a Korean name as Windows wrote it, in the code page it used", async () => {
    const written = new Uint8Array([0xc8, 0xb8, 0xc0, 0xc7, 0xb7, 0xcf, 0x2e, 0x74, 0x78, 0x74]);
    const [named] = await readZip(new File([zipOf(written, ascii("x"))], "windows.zip"));
    expect(named.path).toBe("\ud68c\uc758\ub85d.txt");
  });

  it("says so when an entry is encrypted or packed in a way it cannot read", async () => {
    await expect(readZip(new File([zipOf(ascii("a.txt"), ascii("x"), { flags: 1 })], "locked.zip"))).rejects.toThrow(/password|encrypted/i);
    await expect(readZip(new File([zipOf(ascii("a.txt"), ascii("x"), { method: 99 })], "odd.zip"))).rejects.toThrow();
  });

  it("packs a file dated before 1980, and never gives two files one name", async () => {
    const zip = await createZip([new File(["x"], "old.txt", { lastModified: 0 })]);
    expect(await readZip(new File([zip], "old.zip"))).toHaveLength(1);
    const names = uniqueNames(["a.txt", "a.txt", "a (2).txt"]);
    expect(new Set(names).size).toBe(3);
  });
});
