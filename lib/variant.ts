import type { ToolMeta } from "./tools";

/** What a tool shows on a page of its own for one conversion, from lib/conversions.ts. */
export interface ConversionPageProps {
  slug: string;
  name: string;
  lead: string;
}

/** The tool as such a page shows it: the same tool, under the name of the conversion. */
export function conversionTool(tool: ToolMeta, page: ConversionPageProps | undefined): ToolMeta {
  return page ? { ...tool, slug: page.slug, name: page.name, variantOf: tool.slug } : tool;
}
