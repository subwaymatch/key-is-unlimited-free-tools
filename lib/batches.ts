/**
 * Which files a tool page shows in full.
 *
 * Every drop is a batch. The latest one is what the visitor is looking for,
 * so it goes to the top and is shown in full; a file from an earlier drop
 * that has finished shrinks to a line. Without this a second file's result
 * landed under the first one's, off the bottom of the screen, and the page
 * looked as if nothing had happened.
 */
export interface Batched {
  /** Which drop this file arrived in, counting up. */
  batch: number;
}

/** The number for the files being added now. */
export function nextBatch(jobs: readonly Batched[]): number {
  return jobs.reduce((highest, job) => Math.max(highest, job.batch), 0) + 1;
}

/**
 * The files split into the latest drop and the ones before it.
 *
 * Within a drop the files keep the order they are worked in; the drops
 * themselves run newest first.
 */
export function splitBatches<T extends Batched>(jobs: readonly T[]): { latest: T[]; earlier: T[] } {
  const newest = nextBatch(jobs) - 1;
  return {
    latest: jobs.filter((job) => job.batch === newest),
    // Array.prototype.sort is stable, so a drop's own order survives.
    earlier: jobs.filter((job) => job.batch !== newest).sort((a, b) => b.batch - a.batch),
  };
}
