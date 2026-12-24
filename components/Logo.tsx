/** The leg of the K, which is the bit of the key. */
export const LOGO_BIT =
  "M26 38L34.5 29.5L59.4 54.4A2 2 0 0 1 60 55.8V58A2 2 0 0 1 58 60H48.8A2 2 0 0 1 47.4 59.4Z";

/** The stem and the upper arm, which is the shaft of the key and its bow. */
export const LOGO_KEY =
  "M6 4H14A2 2 0 0 1 16 6V39.9L32.7 23.2A14.25 14.25 0 1 1 40.8 31.3L16 56.1V58A2 2 0 0 1 14 60H6A2 2 0 0 1 4 58V6A2 2 0 0 1 6 4ZM46 12.25A5.75 5.75 0 1 0 46 23.75A5.75 5.75 0 1 0 46 12.25Z";

/*
 * The mark: a K whose upper arm is a key.
 *
 * Drawn inline rather than loaded from public/logo.svg, which holds the same
 * shapes, because it needs the page's colours: the deep blue disappears on
 * navy, and the footer is navy in both colour schemes. A stylesheet sets
 * `--logo-key` and `--logo-bit`; see globals.css.
 *
 * It is decorative. The name is always written out beside it, so a label here
 * would have a screen reader read "key.is key.is".
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={28} height={28} aria-hidden="true" focusable="false" className={className}>
      <path fill="var(--logo-bit)" d={LOGO_BIT} />
      <path fill="var(--logo-key)" d={LOGO_KEY} />
    </svg>
  );
}
