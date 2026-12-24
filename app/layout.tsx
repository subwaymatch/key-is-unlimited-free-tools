import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";

import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { HOME_DESCRIPTION, HOME_TITLE, pageMetadata, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

/*
 * Inter, self-hosted by next/font: the files are fetched at build time and
 * served from this origin, so no request leaves the visitor's browser for a
 * font. `opsz` is Inter 4's optical-size axis, which picks the tighter display
 * cut at heading sizes on its own; the tracking token in globals.css does the
 * rest, and most of the work at body size where opsz is close to neutral.
 */
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  axes: ["opsz"],
});

export const metadata: Metadata = {
  /* The home page's own; every other page brings its own in place of it. */
  ...pageMetadata({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION, image: "/og/home.png" }),
  metadataBase: new URL(SITE_URL),
  /*
   * Tool pages set a bare `title` and this wraps it, so a page stays
   * responsible for naming itself and nothing repeats the site name by hand.
   */
  title: {
    default: `${HOME_TITLE} | ${SITE_NAME}`,
    template: `%s | ${SITE_NAME}`,
  },
  applicationName: SITE_NAME,
  /* app/favicon.ico is added to these by Next, for browsers that take no SVG. */
  icons: {
    icon: [{ url: "/logo.svg", type: "image/svg+xml", sizes: "any" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1220" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
