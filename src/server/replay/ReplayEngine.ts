import { EventEmitter } from "node:events";
import path from "node:path";
import { access } from "node:fs/promises";
import type { MessagePipeline } from "../pipeline/MessagePipeline.js";
import { readCaptureFile } from "../capture/CaptureReader.js";
import { createLogger } from "../logging/logger.js";
import { sanitizeCaptureFilename } from "./filenameSafety.js";

const log = createLogger("replay");

export type ReplayState = "idle" | "playing" | "paused" | "stopped";

export const REPLAY_SPEEDS = [0.25, 0.5, 1, 2, 5, 10] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

export interface ReplayStatus {
  state: ReplayState;
  filename: string | null;
  speed: number;
  withoutTiming: boolean;
  position: number;
  total: number;
}

export interface ReplayStartOptions {
  filename: string;
  speed?: number;
  withoutTiming?: boolean;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Replays a previously captured .jsonl file through the exact same
 * MessagePipeline used for live serial data, so decoding logic is never
 * duplicated between live and replay paths. Never opens the physical
 * serial port.
 */
export class ReplayEngine extends EventEmitter {
  private state: ReplayState = "idle";
  private filename: string | null = null;
  private speed = 1;
  private withoutTiming = false;
  private position = 0;
  private total = 0;
  private abortController: AbortController | null = null;
  private runPromise: Promise<void> | null = null;

  constructor(
    private readonly pipeline: MessagePipeline,
    private readonly captureDirectory: string
  ) {
    super();
  }

  getStatus(): ReplayStatus {
    return {
      state: this.state,
      filename: this.filename,
      speed: this.speed,
      withoutTiming: this.withoutTiming,
      position: this.position,
      total: this.total
    };
  }

  isActive(): boolean {
    return this.state === "playing" || this.state === "paused";
  }

  async start(options: ReplayStartOptions): Promise<ReplayStatus> {
    if (this.isActive()) {
      throw new Error("A replay is already in progress; stop it first");
    }

    const safeName = sanitizeCaptureFilename(options.filename);
    const fullPath = path.join(this.captureDirectory, safeName);
    try {
      await access(fullPath);
    } catch {
      throw new Error(`Capture file not found: ${safeName}`);
    }

    this.filename = safeName;
    this.speed = options.speed ?? 1;
    this.withoutTiming = options.withoutTiming ?? false;
    this.position = 0;
    this.state = "playing";
    this.abortController = new AbortController();

    this.pipeline.resetFraming();
    this.total = await this.countRecords(fullPath);

    log.info("Replay started", { filename: safeName, speed: this.speed, withoutTiming: this.withoutTiming, total: this.total });
    this.emitStatus();

    this.runPromise = this.run(fullPath).catch((err) => {
      log.error("Replay run failed", { error: (err as Error).message });
    });

    return this.getStatus();
  }

  pause(): ReplayStatus {
    if (this.state === "playing") {
      this.state = "paused";
      this.emitStatus();
      log.info("Replay paused", { filename: this.filename, position: this.position });
    }
    return this.getStatus();
  }

  resume(): ReplayStatus {
    if (this.state === "paused") {
      this.state = "playing";
      this.emit("__wake");
      this.emitStatus();
      log.info("Replay resumed", { filename: this.filename, position: this.position });
    }
    return this.getStatus();
  }

  setSpeed(speed: number): ReplayStatus {
    this.speed = speed;
    this.emitStatus();
    return this.getStatus();
  }

  async stop(): Promise<ReplayStatus> {
    if (this.state === "idle") return this.getStatus();
    this.state = "stopped";
    this.abortController?.abort();
    this.emit("__wake");
    if (this.runPromise) await this.runPromise;
    this.state = "idle";
    this.filename = null;
    this.emitStatus();
    log.info("Replay stopped");
    return this.getStatus();
  }

  private async countRecords(fullPath: string): Promise<number> {
    let count = 0;
    for await (const record of readCaptureFile(fullPath)) {
      if (record.type === "rx") count += 1;
    }
    return count;
  }

  private async waitWhilePaused(): Promise<void> {
    while (this.state === "paused") {
      await new Promise<void>((resolve) => this.once("__wake", resolve));
    }
  }

  private async run(fullPath: string): Promise<void> {
    const signal = this.abortController!.signal;
    let prevTimestampMs: number | null = null;

    try {
      for await (const record of readCaptureFile(fullPath)) {
        if ((this.state as ReplayState) === "stopped") break;

        await this.waitWhilePaused();
        if ((this.state as ReplayState) === "stopped") break;

        if (record.type !== "rx") continue;

        const tsMs = Date.parse(record.timestamp);
        if (!this.withoutTiming && prevTimestampMs !== null && Number.isFinite(tsMs)) {
          const deltaMs = Math.max(0, tsMs - prevTimestampMs);
          await sleep(deltaMs / this.speed, signal);
        }
        if (Number.isFinite(tsMs)) prevTimestampMs = tsMs;

        if ((this.state as ReplayState) === "stopped") break;

        const buf = Buffer.from(record.dataBase64, "base64");
        this.pipeline.ingest(buf, "replay", record.direction === "TX" ? "TX" : "RX");
        this.position += 1;
        this.emitStatus();
      }
    } finally {
      if ((this.state as ReplayState) !== "stopped") {
        this.state = "idle";
        this.filename = null;
        this.emitStatus();
        log.info("Replay finished");
      }
    }
  }

  private emitStatus(): void {
    this.emit("status", this.getStatus());
  }
}
