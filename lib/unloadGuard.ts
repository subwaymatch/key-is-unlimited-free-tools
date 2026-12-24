/**
 * The warning before a page is closed on work that cannot be resumed.
 *
 * One for the whole page rather than one per tool: a file goes on converting
 * after its tool has been left for another, and closing the page there
 * loses it just the same.
 */
let working = 0;

function warn(event: BeforeUnloadEvent): void {
  event.preventDefault();
  // Older Safari and Chrome only honour the legacy form.
  event.returnValue = "";
}

/**
 * Says that something is being worked on; call what comes back once it has
 * finished. Work that is cancelled through the signal lets go at once: it is
 * not worth a warning, however long it takes to notice.
 */
export function holdPage(signal?: AbortSignal): () => void {
  working += 1;
  if (working === 1 && typeof window !== "undefined") window.addEventListener("beforeunload", warn);
  let held = true;
  const letGo = () => {
    if (!held) return;
    held = false;
    working -= 1;
    if (working === 0 && typeof window !== "undefined") window.removeEventListener("beforeunload", warn);
  };
  signal?.addEventListener("abort", letGo, { once: true });
  return letGo;
}
