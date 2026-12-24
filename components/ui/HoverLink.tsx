"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link whose page is fetched ahead once a pointer or the keyboard is on it.
 *
 * Next fetches the page behind every link that scrolls into view. On a page
 * with 158 of them that took the home page from 1.1 MB to 6.5 MB for a
 * visitor who only scrolled, most of it for tools nobody was about to open.
 * Waiting for a sign of interest still has the page ready by the click.
 */
export function HoverLink({ onPointerEnter, onFocus, ...props }: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [near, setNear] = useState(false);
  return (
    <Link
      {...props}
      prefetch={near ? null : false}
      onPointerEnter={(event) => {
        setNear(true);
        onPointerEnter?.(event);
      }}
      onFocus={(event) => {
        setNear(true);
        onFocus?.(event);
      }}
    />
  );
}
