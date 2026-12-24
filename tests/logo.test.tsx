import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { LOGO_ARM, LOGO_LEG, LOGO_STEM } from "@/components/Logo";
import { ICO_SIZES } from "@/lib/images/edit";

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));

describe("the mark", () => {
  it("is the same drawing in the page and in the file the icons are made from", () => {
    const paths = [...file("public/logo.svg").toString().matchAll(/<path class="(\w+)" d="([^"]+)"/g)].map(([, name, d]) => [name, d]);
    expect(paths).toEqual([["stem", LOGO_STEM], ["arm", LOGO_ARM], ["leg", LOGO_LEG]]);
  });

  it("has every icon at the size it is announced as", () => {
    const pngSize = (bytes: Buffer) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    expect(pngSize(file("public/icons/apple-touch-icon.png"))).toEqual([180, 180]);
    expect(pngSize(file("public/icons/icon-192.png"))).toEqual([192, 192]);
    expect(pngSize(file("public/icons/icon-512.png"))).toEqual([512, 512]);
    expect(pngSize(file("public/icons/icon-maskable-512.png"))).toEqual([512, 512]);

    const ico = file("app/favicon.ico");
    expect(Array.from({ length: ico.readUInt16LE(4) }, (_, index) => ico[6 + index * 16])).toEqual([...ICO_SIZES]);
  });
});
