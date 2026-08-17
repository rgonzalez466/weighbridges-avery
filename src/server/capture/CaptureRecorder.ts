import { EventEmitter } from "node:events";
import { createWriteStream, type WriteStream } from "node:fs";
import { mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import type { AppConfig } from "../config.js";
import type { SerialRawEvent } from "../models/SerialEvent.js";
import { createLogger } from "../logging/logger.js";

const log = createLogger("capture");
const APP_VERSION = 1;

export interface CaptureStatus {
  active: boolean;
  filename: string | null;
  startedAt: string | null;
  bytesCaptured: number;
  recordsCaptured: number;
}

export interface CaptureFileInfo {
  filename: string;
  sizeBytes: number;
  modifiedAt: string;
}

function timestampForFilename(date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, "-");
}

/**
 * Writes serial traffic incrementally to a JSON Lines file so captures of
 * arbitrary length never need to be held fully in memory. `dataBase64` is
 * the byte-exact, authoritative representation; hex/ascii are diagnostic
 * conveniences alongside it.
 */
export class CaptureRecorder extends EventEmitter {
  private stream: WriteStream | null = null;
  private filename: string | null = null;
  private startedAt: string | null = null;
  private bytesCaptured = 0;
  private recordsCaptured = 0;

  constructor(private readonly directory: string) {
    super();
  }

  getStatus(): CaptureStatus {
    return {
      active: this.stream !== null,
      filename: this.filename,
      startedAt: this.startedAt,
      bytesCaptured: this.bytesCaptured,
      recordsCaptured: this.recordsCaptured
    };
  }

  isActive(): boolean {
    return this.stream !== null;
  }

  async start(serial: AppConfig["serial"], decoderType: string, sourceMode: string = "live"): Promise<CaptureStatus> {
    if (this.stream) {
      throw new Error("A capture is already in progress");
    }
    await mkdir(this.directory, { recursive: true });

    const filename = `zm305_${timestampForFilename()}.jsonl`;
    const filePath = path.join(this.directory, filename);

    const stream = createWriteStream(filePath, { flags: "wx" });
    await new Promise<void>((resolve, reject) => {
      stream.once("open", () => resolve());
      stream.once("error", reject);
    });

    this.stream = stream;
    this.filename = filename;
    this.startedAt = new Date().toISOString();
    this.bytesCaptured = 0;
    this.recordsCaptured = 0;

    const startRecord = {
      type: "capture-start",
      version: APP_VERSION,
      startedAt: this.startedAt,
      serial: {
        port: serial.port,
        baudRate: serial.baudRate,
        dataBits: serial.dataBits,
        parity: serial.parity,
        stopBits: serial.stopBits,
        flowControl: serial.flowControl
      },
      decoder: decoderType,
      // "simulator" marks this file as SYNTHETIC test data, not real
      // traffic from the physical indicator - never confuse the two.
      sourceMode
    };
    this.writeLine(startRecord);
    log.info("Capture started", { filename });
    this.emit("status", this.getStatus());
    return this.getStatus();
  }

  write(event: SerialRawEvent): void {
    if (!this.stream) return;
    const record = {
      type: "rx",
      timestamp: event.timestamp,
      direction: event.direction,
      dataHex: event.hex,
      dataBase64: event.base64,
      ascii: event.ascii,
      length: event.length
    };
    this.writeLine(record);
    this.bytesCaptured += event.length;
    this.recordsCaptured += 1;
    this.emit("status", this.getStatus());
  }

  async stop(): Promise<CaptureStatus> {
    if (!this.stream) {
      return this.getStatus();
    }
    const endRecord = { type: "capture-end", endedAt: new Date().toISOString() };
    this.writeLine(endRecord);

    const stream = this.stream;
    await new Promise<void>((resolve) => stream.end(() => resolve()));

    const finalStatus = this.getStatus();
    log.info("Capture stopped", { filename: this.filename, records: this.recordsCaptured });

    this.stream = null;
    this.filename = null;
    this.startedAt = null;
    this.emit("status", { ...finalStatus, active: false });
    return { ...finalStatus, active: false };
  }

  private writeLine(record: unknown): void {
    this.stream?.write(JSON.stringify(record) + "\n");
  }

  async listCaptures(): Promise<CaptureFileInfo[]> {
    await mkdir(this.directory, { recursive: true });
    const entries = await readdir(this.directory);
    const files = entries.filter((f) => f.endsWith(".jsonl"));
    const infos = await Promise.all(
      files.map(async (filename) => {
        const s = await stat(path.join(this.directory, filename));
        return { filename, sizeBytes: s.size, modifiedAt: s.mtime.toISOString() };
      })
    );
    return infos.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  }
}
