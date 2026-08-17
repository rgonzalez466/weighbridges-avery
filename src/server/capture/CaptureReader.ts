import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createLogger } from "../logging/logger.js";

const log = createLogger("capture-reader");

export interface CaptureStartRecord {
  type: "capture-start";
  version: number;
  startedAt: string;
  serial?: Record<string, unknown>;
  decoder?: string;
}

export interface CaptureRxRecord {
  type: "rx";
  timestamp: string;
  direction: string;
  dataHex?: string;
  dataBase64: string;
  ascii?: string;
  length: number;
}

export interface CaptureEndRecord {
  type: "capture-end";
  endedAt: string;
}

export type CaptureRecord = CaptureStartRecord | CaptureRxRecord | CaptureEndRecord;

/**
 * Streams a capture file line-by-line rather than loading it fully into
 * memory, so multi-hour captures can still be replayed. Malformed lines
 * are skipped (and logged) instead of aborting the whole replay.
 */
export async function* readCaptureFile(filePath: string): AsyncGenerator<CaptureRecord> {
  const rl = createInterface({ input: createReadStream(filePath, { encoding: "utf-8" }), crlfDelay: Infinity });
  let lineNumber = 0;
  for await (const line of rl) {
    lineNumber += 1;
    const trimmed = line.trim();
    if (!trimmed) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      log.warn("Skipping corrupt capture line (invalid JSON)", { filePath, lineNumber });
      continue;
    }
    if (!isCaptureRecord(parsed)) {
      log.warn("Skipping corrupt capture line (unrecognized shape)", { filePath, lineNumber });
      continue;
    }
    yield parsed;
  }
}

function isCaptureRecord(value: unknown): value is CaptureRecord {
  if (typeof value !== "object" || value === null) return false;
  const type = (value as { type?: unknown }).type;
  if (type === "capture-start" || type === "capture-end") return true;
  if (type === "rx") {
    return typeof (value as CaptureRxRecord).dataBase64 === "string";
  }
  return false;
}
