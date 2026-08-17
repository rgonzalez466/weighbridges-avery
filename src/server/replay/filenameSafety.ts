import path from "node:path";

const SAFE_FILENAME = /^[A-Za-z0-9._-]+\.jsonl$/;

/**
 * Validates a user-supplied capture filename before it ever touches the
 * filesystem: must be a bare basename (no directory separators, no `..`)
 * matching a strict allow-list of characters and the .jsonl extension.
 * Throws on anything else so callers cannot accidentally read/write
 * outside the capture directory.
 */
export function sanitizeCaptureFilename(input: string): string {
  const trimmed = (input ?? "").trim();
  if (!trimmed) {
    throw new Error("Filename is required");
  }
  const base = path.basename(trimmed);
  if (base !== trimmed) {
    throw new Error("Filename must not contain path separators");
  }
  if (trimmed.includes("..")) {
    throw new Error("Filename must not contain '..'");
  }
  if (!SAFE_FILENAME.test(trimmed)) {
    throw new Error("Filename must match [A-Za-z0-9._-]+.jsonl");
  }
  return trimmed;
}
