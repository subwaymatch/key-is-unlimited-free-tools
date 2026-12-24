import type { Metadata } from "next";
import Link from "next/link";

import { CORE_VERSION, FFMPEG_VERSION } from "@/lib/engine/constants";
import { pageMetadata, SITE_NAME } from "@/lib/site";

import styles from "./page.module.css";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: "Privacy: your files are never uploaded",
  description: "What key.is does and does not collect. Your files are worked on in your browser and never uploaded; page views are counted without cookies.",
  image: "/og/home.png",
});

/*
 * The privacy page.
 *
 * A site whose entire pitch is "nothing is uploaded" had no page saying so in
 * a form anyone could check, while running an analytics beacon. This is that
 * page: what leaves the browser, what does not, and why the two requests to
 * someone else's server exist. public/_headers allows those two and no other.
 */
export default function Page() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Privacy</h1>
        <p className={styles.lead}>
          {SITE_NAME} converts files in your browser. Your files are never uploaded, and there is
          no account, no login and nothing to sign up for.
        </p>
      </header>

      <section className={styles.section}>
        <h2 className={styles.heading}>Your files</h2>
        <p>
          Every tool runs on your own device: video and audio through ffmpeg compiled to
          WebAssembly, everything else through code that is part of the page. A file you drop in is
          read by the page and worked on there; it is never sent anywhere, and no server ever sees
          it. There is no upload, so there is nothing to delete afterwards and no retention period
          to quote you.
        </p>
        <p>
          Large files are not even copied into memory: they are mounted and read on demand
          straight from disk, which is what lets videos far past the usual WebAssembly ceiling
          work at all.
        </p>
        <p>
          Finished files live in your browser tab until you download them or close it. Nothing is
          written to permanent storage on your device except the settings below.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>What the browser stores</h2>
        <p>
          Two things, both in your browser and neither readable by us. The ffmpeg engine
          (@ffmpeg/ffmpeg {FFMPEG_VERSION}, core {CORE_VERSION}) is cached by the browser after
          its first download so later visits start immediately. Your tool settings - which output
          formats are ticked, the compression target, whether metadata is removed - are kept in
          local storage so a tool remembers how you left it. Clearing site data removes both.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>Requests that do leave your browser</h2>
        <p>
          The page itself and its fonts are served from this site. Beyond that there are two
          requests to anyone else, and neither carries anything about your files. A tool that works
          on video or audio fetches its engine, the ~31 MB ffmpeg core, from the jsDelivr CDN the
          first time it is needed: it is too large for this site&apos;s own asset hosting, which
          caps a single file at 25 MiB. The PDF, picture, file and data tools never ask for it. The
          other is the page counter described below.
        </p>
        <p>
          Because the engine runs with full access to whatever file you are converting, its bytes
          are checked against a SHA-256 digest pinned into this app before it is allowed to run.
          A CDN serving anything other than the exact build this site was tested against is
          refused rather than executed.
        </p>
        <p>
          Every page loads Cloudflare Web Analytics, which counts page views and referrers without
          cookies and without building a profile of you or following you across sites. It records
          nothing about the files you convert, because nothing about them ever leaves the tab.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>What there is none of</h2>
        <ul className={styles.list}>
          <li>No accounts, logins or email addresses.</li>
          <li>No advertising, and no advertising or tracking cookies.</li>
          <li>No file uploads, and so no copies of your files anywhere but your own device.</li>
          <li>No selling or sharing of anything, because there is nothing to sell or share.</li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>Metadata in your outputs</h2>
        <p>
          Files carry more than picture and sound. A clip from a phone records the time it was
          taken, the model of the phone and often the GPS position of where you were standing. The
          video, audio and picture tools leave that out of the files they make unless you ask for
          it: the video and audio tools have a switch for it in their settings, and the tag
          editor, whose job is tags, keeps the ones a file has.
        </p>
        <p>
          The PDF tools that rearrange a document - split, merge, rotate, reorder, delete and the
          rest - are different. They keep its title, its author and the program that made it,
          because those are usually part of the document.{" "}
          <Link href="/pdf-metadata" className={styles.link}>
            Edit PDF metadata
          </Link>{" "}
          shows what a PDF says about itself and clears it. For files you already have there are a{" "}
          <Link href="/remove-metadata" className={styles.link}>
            remover for video and audio
          </Link>{" "}
          and one{" "}
          <Link href="/remove-image-metadata" className={styles.link}>
            for photos
          </Link>
          .
        </p>
      </section>

      <p className={styles.back}>
        <Link href="/" className={styles.link}>
          All tools
        </Link>
      </p>
    </main>
  );
}
