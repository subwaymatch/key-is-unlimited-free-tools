import type { ToolIconName } from "@/lib/tools";

import { ToolIcon } from "./ToolIcon";
import styles from "./IconTile.module.css";

interface IconTileProps {
  icon: ToolIconName;
  size?: "md" | "lg";
  className?: string;
}

/** A tool's icon, in the blue everything on the page that means something is in. */
export function IconTile({ icon, size = "md", className }: IconTileProps) {
  return (
    <span
      className={className ? `${styles.tile} ${className}` : styles.tile}
      data-size={size}
    >
      <ToolIcon name={icon} className={styles.icon} />
    </span>
  );
}
