/** The stem of the K: a key's tag, with the hole it hangs from. */
export const LOGO_STEM =
  "M8 14A10 10 0 0 1 28 14V55A5 5 0 0 1 23 60H13A5 5 0 0 1 8 55ZM18 9A5 5 0 1 0 18 19A5 5 0 1 0 18 9Z";

/** The upper arm. */
export const LOGO_ARM = "M32 30V9A5 5 0 0 1 37 4H55A5 5 0 0 1 60 9C60 21 49 30 32 30Z";

/** The leg, which is the arm mirrored. */
export const LOGO_LEG = "M32 34C49 34 60 43 60 55A5 5 0 0 1 55 60H37A5 5 0 0 1 32 55Z";

/** The box the shapes are drawn in, cut to the letter. */
export const LOGO_VIEW_BOX = "8 4 52 56";

/*
 * The mark: a K built from three blocks.
 *
 * Drawn inline rather than loaded from public/logo.svg, which holds the same
 * shapes, because it needs the page's colours: the deep blue disappears on
 * navy, and the footer is navy in both colour schemes. A stylesheet sets
 * `--block-main`, `--block-light` and `--block-mid`; see globals.css.
 *
 * The view box is cut to the letter, where the file's is a square with a
 * margin, so the stem lines up with the text above and below it.
 *
 * It is decorative. The name is always written out beside it, so a label here
 * would have a screen reader read "key.is key.is".
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox={LOGO_VIEW_BOX} width={26} height={28} aria-hidden="true" focusable="false" className={className}>
      <path fill="var(--block-main)" d={LOGO_STEM} />
      <path fill="var(--block-light)" d={LOGO_ARM} />
      <path fill="var(--block-mid)" d={LOGO_LEG} />
    </svg>
  );
}
