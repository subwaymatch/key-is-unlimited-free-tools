import { PlainError } from "../plainQueue";

/** Why a locked PDF stops here, with the way past it: the card links to the tool named. */
export function lockedPdf(cause?: unknown): PlainError {
  return new PlainError("This PDF is password-protected.", "Take the password off with Unlock PDF first, then use the copy it gives you here.", { cause, tool: "unlock-pdf" });
}
