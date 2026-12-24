import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { CATEGORY_ART } from "@/components/CategoryArt";
import { CATEGORY_ORDER } from "@/lib/tools";

const root = fileURLToPath(new URL("..", import.meta.url));
const sheets = ["app", "components"]
  .flatMap((directory) => readdirSync(join(root, directory), { recursive: true, encoding: "utf8" }).map((name) => join(directory, name)))
  .filter((path) => path.endsWith(".css"))
  .map((path) => ({ path, css: readFileSync(join(root, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));

describe("the type scale", () => {
  const scale = new Map(sheets.flatMap(({ css }) => [...css.matchAll(/(--text-[\w-]+):\s*([\d.]+)rem/g)].map(([, name, rem]) => [name, Number(rem) * 16] as const)));

  it("has nothing under 14px", () => {
    expect(scale.size).toBeGreaterThan(0);
    expect([...scale].filter(([, pixels]) => pixels < 14)).toEqual([]);
  });

  it("is what every rule takes its size from, or a larger size written out", () => {
    const offenders = sheets.flatMap(({ path, css }) =>
      [...css.matchAll(/font-size:\s*([^;}]+)/g)]
        .map(([, value]) => value.trim())
        .filter((value) => {
          const token = /^var\((--text-[\w-]+)\)$/.exec(value);
          if (token) return !scale.has(token[1]);
          const rem = /^([\d.]+)rem$/.exec(value);
          return value !== "inherit" && !(rem && Number(rem[1]) * 16 >= 14);
        })
        .map((value) => `${path}: ${value}`),
    );
    expect(offenders).toEqual([]);
  });
});

describe("the palette", () => {
  it("is blues and blue greys, but for the red of an error and the amber of a warning", () => {
    const offenders = sheets.flatMap(({ path, css }) =>
      css
        .split(/[;{}]/)
        .filter((line) => !/^\s*--(destructive|warning)(-soft)?:/.test(line))
        .flatMap((line) => [
          ...[...line.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map(([text, hex]) => ({ text, rgb: (hex.length === 3 ? [...hex].map((digit) => digit + digit) : hex.match(/../g)!).map((part) => parseInt(part, 16)) })),
          ...[...line.matchAll(/rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/g)].map(([text, ...rgb]) => ({ text, rgb: rgb.map(Number) })),
        ])
        // Blue is the most of it and red the least, or it is a grey, black or white.
        .filter(({ rgb: [red, green, blue] }) => !(red <= green && green <= blue))
        .map(({ text }) => `${path}: ${text}`),
    );
    expect(offenders).toEqual([]);
    // Nor a colour by name, which the check above would not see.
    const named = sheets.flatMap(({ path, css }) => [...css.matchAll(/(?:color|background|border[\w-]*|fill|stroke):[^;}]*\b(red|green|orange|purple|pink|yellow|teal|violet)\b/g)].map(([, name]) => `${path}: ${name}`));
    expect(named).toEqual([]);
  });
});

describe("corners", () => {
  it("are at most 8px, and only a dot, a radio button or a bar is fully round", () => {
    const tokens = sheets.flatMap(({ css }) => [...css.matchAll(/(--radius(?:-(?!full)\w+)?):\s*(\d+)px/g)].map(([, name, pixels]) => [name, Number(pixels)] as const));
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.filter(([, pixels]) => pixels > 8)).toEqual([]);
    const offenders = sheets.flatMap(({ path, css }) =>
      [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
        .filter(([, selector, body]) => {
          const radius = /border-radius:\s*([^;]+)/.exec(body)?.[1].trim();
          if (!radius || radius === "inherit") return false;
          if (radius === "var(--radius-full)") return !/::before|Dot\b|\.controlRadio|\.track|\.fill|\.segment/.test(selector);
          return !/^var\(--radius(-sm|-lg|-xl)?\)$/.test(radius);
        })
        .map(([, selector]) => `${path}: ${selector.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});

describe("what is under the pointer", () => {
  it("changes colour and never gains a fill; one that has a fill may deepen it", () => {
    const offenders = sheets.flatMap(({ path, css }) =>
      [...css.matchAll(/([^{}]*(?::hover|\[data-highlighted\])[^{}]*)\{([^{}]*)\}/g)]
        .filter(([, , body]) => /background(-color)?:/.test(body) && !/background: var\(--primary-hover\)/.test(body))
        .map(([, selector]) => `${path}: ${selector.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});

describe("the category pictures", () => {
  it("are one block in each blue, inside the square, for every category", () => {
    for (const category of CATEGORY_ORDER) {
      const blocks = CATEGORY_ART[category];
      expect(blocks.map(([colour]) => colour).sort(), category).toEqual(["light", "main", "mid"]);
      // Every coordinate an H or a V goes to is on the 4 to 60 square.
      for (const [, path] of blocks) for (const [, at] of path.matchAll(/[HV]([\d.]+)/g)) expect(Number(at) >= 4 && Number(at) <= 60, `${category} ${at}`).toBe(true);
    }
  });
});
