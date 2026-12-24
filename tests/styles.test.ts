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
