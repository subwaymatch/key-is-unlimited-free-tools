"use client";

import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import type { Size } from "@/lib/images/canvas";
import { ALL_HANDLES, CORNERS, movedBox, resizedBox, type Handle } from "@/lib/images/cropBox";
import type { CropRect } from "@/lib/images/edit";

import styles from "./CropStage.module.css";

interface CropStageProps {
  /** What is being cropped, drawn to fill the stage. */
  children: ReactNode;
  /** Its size in its own units: pixels of a picture, points of a page. */
  size: Size;
  box: CropRect;
  /** Width over height to keep, or null for any shape. */
  ratio: number | null;
  onChange: (box: CropRect) => void;
  /** What the box is of, for a screen reader: "Crop of photo.jpg". */
  label: string;
}

const ARROWS: Readonly<Record<string, [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** A picture with a box over it to drag, by its middle to move it and by its handles to resize it. */
export function CropStage({ children, size, box, ratio, onChange, label }: CropStageProps) {
  const stage = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ handle: Handle | null; from: { x: number; y: number }; box: CropRect } | null>(null);

  const at = (event: PointerEvent): { x: number; y: number } => {
    const bounds = stage.current!.getBoundingClientRect();
    return { x: ((event.clientX - bounds.left) / bounds.width) * size.width, y: ((event.clientY - bounds.top) / bounds.height) * size.height };
  };
  const begin = (event: PointerEvent<HTMLElement>, handle: Handle | null) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    stage.current!.setPointerCapture(event.pointerId);
    drag.current = { handle, from: at(event), box };
  };
  const move = (event: PointerEvent) => {
    const held = drag.current;
    if (!held) return;
    const to = at(event);
    const dx = to.x - held.from.x;
    const dy = to.y - held.from.y;
    if (!held.handle) {
      onChange(movedBox(held.box, dx, dy, size));
      return;
    }
    // The corner goes with the pointer by as much as the pointer moved, wherever on the handle it was caught.
    const corner = { x: held.box.x + (held.handle.x > 0 ? held.box.width : 0) + dx, y: held.box.y + (held.handle.y > 0 ? held.box.height : 0) + dy };
    onChange(resizedBox(held.box, held.handle, corner, size, ratio));
  };
  const end = () => {
    drag.current = null;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    event.preventDefault();
    const step = Math.max(size.width, size.height) / 100;
    const [dx, dy] = [arrow[0] * step, arrow[1] * step];
    if (!event.shiftKey) onChange(movedBox(box, dx, dy, size));
    else onChange(resizedBox(box, { x: 1, y: 1 }, { x: box.x + box.width + dx + (ratio !== null && dx === 0 ? dy * ratio : 0), y: box.y + box.height + dy + (ratio !== null && dy === 0 ? dx / ratio : 0) }, size, ratio));
  };

  const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;
  const place = { left: percent(box.x, size.width), top: percent(box.y, size.height), width: percent(box.width, size.width), height: percent(box.height, size.height) };
  return (
    <div ref={stage} className={styles.stage} onPointerMove={move} onPointerUp={end} onPointerCancel={end} style={{ aspectRatio: `${size.width} / ${size.height}`, maxWidth: `calc(65vh * ${size.width / size.height})` }}>
      <div className={styles.picture}>
        {children}
        <div className={styles.shade} style={place} />
      </div>
      <div
        className={styles.box}
        role="group"
        tabIndex={0}
        aria-label={`${label}. Arrow keys move it, Shift with an arrow key resizes it.`}
        style={place}
        onPointerDown={(event) => begin(event, null)}
        onKeyDown={onKeyDown}
      >
        {(ratio === null ? ALL_HANDLES : CORNERS).map((handle) => (
          <span
            key={`${handle.x}${handle.y}`}
            data-handle={`${handle.x},${handle.y}`}
            className={styles.handle}
            style={{ left: `${(handle.x + 1) * 50}%`, top: `${(handle.y + 1) * 50}%`, cursor: handle.x === 0 ? "ns-resize" : handle.y === 0 ? "ew-resize" : handle.x === handle.y ? "nwse-resize" : "nesw-resize" }}
            onPointerDown={(event) => begin(event, handle)}
          />
        ))}
      </div>
    </div>
  );
}
