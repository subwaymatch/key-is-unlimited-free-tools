import { describe, expect, it } from "vitest";

import { searchable, searchTools } from "@/lib/toolSearch";
import { liveToolsInDisplayOrder } from "@/lib/tools";

const tools = liveToolsInDisplayOrder().map(searchable);
const find = (query: string) => [...(searchTools(tools, query)?.slugs ?? [])];

describe("searching for a tool", () => {
  it.each([
    ["heic to jpg", "convert-image"],
    ["jpg to png", "convert-image"],
    ["JPEG into PNG", "convert-image"],
    ["unzip", "extract-zip"],
    ["combine pdf", "merge-pdf"],
    ["join pdfs", "merge-pdf"],
    ["how to combine two pdf files into one", "merge-pdf"],
    ["reduce pdf size", "compress-pdf"],
    ["mp4 to mp3", "extract-audio"],
    ["mov to mp4", "convert-video"],
    ["jpg to pdf", "images-to-pdf"],
    ["pdf to jpg", "pdf-to-images"],
    ["xlsx to csv", "excel-to-csv"],
    ["yml to json", "yaml-to-json"],
    ["json to yaml", "yaml-to-json"],
    ["cut video", "trim-video"],
    ["photo smaller", "compress-image"],
    ["sign pdf", "add-image-to-pdf"],
    ["color palette", "extract-colours"],
    ["md5", "checksum"],
    ["diff", "compare-files"],
    ["blur screenshot", "redact-image"],
    ["compress video for discord", "compress-video"],
    ["remove password from pdf", "unlock-pdf"],
  ])("%s finds %s", (query, slug) => {
    expect(find(query)).toContain(slug);
  });

  it("reads x to y as a direction", () => {
    expect(find("mp4 to mp3")).not.toContain("audio-to-video");
    expect(find("mp3 to mp4")).toEqual(["audio-to-video"]);
    expect(find("csv to json")).not.toContain("json-to-csv");
  });

  it("narrows as letters land", () => {
    expect(find("vid").length).toBeGreaterThan(10);
    expect(find("comp")).toEqual(expect.arrayContaining(["compress-image", "compress-video", "compare-pdfs"]));
    expect(searchTools(tools, "  ")).toBeNull();
  });

  it("offers the nearest when nothing has every word, and nothing for nonsense", () => {
    const near = searchTools(tools, "compress pdf magically")!;
    expect(near.exact).toBe(false);
    expect([...near.slugs]).toContain("compress-pdf");
    expect(find("qwertyuiop")).toEqual([]);
    expect(find("qwerty asdfgh")).toEqual([]);
  });
});
