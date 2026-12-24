import Link from "next/link";

import { toolPath, type ToolMeta } from "@/lib/tools";

import { IconTile } from "./IconTile";
import styles from "./ToolCard.module.css";

/**
 * One tool in a list: its icon in the category's colour, its name and its
 * tagline.
 *
 * The same on the index, under a tool and on the 404, so the catalogue looks
 * like one catalogue wherever a piece of it appears.
 */
export function ToolCard({ tool }: { tool: ToolMeta }) {
  return (
    <Link href={toolPath(tool)} className={styles.card}>
      <IconTile icon={tool.icon} category={tool.category} className={styles.icon} />
      <span className={styles.name}>{tool.name}</span>
      <span className={styles.tagline}>{tool.tagline}</span>
    </Link>
  );
}
