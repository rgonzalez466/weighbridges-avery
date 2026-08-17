import { EventEmitter } from "node:events";
import type { AppConfig } from "./config.js";
import { createDecoder } from "./decoders/index.js";
import { MessagePipeline } from "./pipeline/MessagePipeline.js";
import { SerialConnectionManager } from "./serial/SerialConnectionManager.js";
import { CaptureRecorder } from "./capture/CaptureRecorder.js";
import { ReplayEngine, type ReplayStartOptions } from "./replay/ReplayEngine.js";
import { Simulator } from "./simulator/Simulator.js";
import { createLogger } from "./logging/logger.js";
import type { SerialRawEvent } from "./models/SerialEvent.js";

const log = createLogger("app-state");

export type ActiveMode = "idle" | "live" | "replay" | "simulator";

export interface CommsStats {
  bytesReceived: number;
  framesReceived: number;
  decodedMessages: number;
  undecodedMessages: number;
  lastRxAt: string | null;
}

export interface AppStatus {
  mode: ActiveMode;
  decoder: string;
  serial: ReturnType<SerialConnectionManager["getStatus"]>;
  capture: ReturnType<CaptureRecorder["getStatus"]>;
  replay: ReturnType<ReplayEngine["getStatus"]>;
  simulator: { enabled: boolean; running: boolean };
  stats: CommsStats;
}

/**
 * Composition root / orchestrator: owns the single MessagePipeline and
 * arbitrates which source (live serial, replay, simulator) is allowed to
 * feed it. Only one source is ever active at a time so the UI's LIVE /
 * REPLAY / SIMULATOR indicator is never ambiguous.
 */
export class AppState extends EventEmitter {
  readonly pipeline: MessagePipeline;
  readonly serial: SerialConnectionManager;
  readonly capture: CaptureRecorder;
  readonly replay: ReplayEngine;
  readonly simulator: Simulator;

  private stats: CommsStats = {
    bytesReceived: 0,
    framesReceived: 0,
    decodedMessages: 0,
    undecodedMessages: 0,
    lastRxAt: null
  };

  constructor(public readonly config: AppConfig) {
    super();

    this.pipeline = new MessagePipeline({
      terminator: config.frame.terminator,
      stripTerminator: config.frame.stripTerminator,
      bufferTimeoutMs: config.serial.bufferTimeoutMs,
      decoder: createDecoder(config)
    });

    this.serial = new SerialConnectionManager(config);
    this.capture = new CaptureRecorder(config.captureDirectory);
    this.replay = new ReplayEngine(this.pipeline, config.captureDirectory);
    this.simulator = new Simulator(this.pipeline, config.simulator.intervalMs);

    this.wireEvents();
  }

  private wireEvents(): void {
    this.serial.on("data", (chunk: Buffer) => this.pipeline.ingest(chunk, "live", "RX"));
    this.serial.on("status", (status) => this.emit("serial:status", status));

    this.pipeline.on("raw", (event: SerialRawEvent) => {
      this.stats.bytesReceived += event.length;
      this.stats.lastRxAt = event.timestamp;
      // Live and simulator traffic can be captured (the simulator exists
      // specifically so capture/replay can be exercised without hardware).
      // Replay output is never re-captured - recording a replay of a
      // capture back into a new capture file would be misleading.
      if (event.source !== "replay" && this.capture.isActive()) {
        this.capture.write(event);
      }
      this.emit("serial:raw", event);
    });

    this.pipeline.on("frame", (frameEvent) => {
      this.stats.framesReceived += 1;
      this.emit("serial:frame", frameEvent);
    });

    this.pipeline.on("message", (message) => {
      if (message.status === "decoded") this.stats.decodedMessages += 1;
      else this.stats.undecodedMessages += 1;
      this.emit("message", message);
    });

    this.pipeline.on("weight", (weight) => this.emit("weight:update", weight));

    this.capture.on("status", (status) => this.emit("capture:status", status));
    this.replay.on("status", (status) => this.emit("replay:status", status));
  }

  getMode(): ActiveMode {
    if (this.serial.isConnected()) return "live";
    if (this.replay.isActive()) return "replay";
    if (this.simulator.isRunning()) return "simulator";
    return "idle";
  }

  getStatus(): AppStatus {
    return {
      mode: this.getMode(),
      decoder: this.pipeline.decoderName,
      serial: this.serial.getStatus(),
      capture: this.capture.getStatus(),
      replay: this.replay.getStatus(),
      simulator: { enabled: this.config.simulator.enabled, running: this.simulator.isRunning() },
      stats: this.stats
    };
  }

  private resetStats(): void {
    this.stats = { bytesReceived: 0, framesReceived: 0, decodedMessages: 0, undecodedMessages: 0, lastRxAt: null };
  }

  async connectSerial(): Promise<void> {
    if (this.replay.isActive()) {
      throw new Error("Stop the active replay before connecting to the live serial port");
    }
    if (this.simulator.isRunning()) this.simulator.stop();
    this.pipeline.resetFraming();
    this.resetStats();
    await this.serial.connect();
  }

  async disconnectSerial(): Promise<void> {
    await this.serial.disconnect();
  }

  startSimulator(): void {
    if (this.serial.isConnected()) {
      throw new Error("Disconnect the live serial port before starting the simulator");
    }
    if (this.replay.isActive()) {
      throw new Error("Stop the active replay before starting the simulator");
    }
    this.pipeline.resetFraming();
    this.resetStats();
    this.simulator.start();
    this.emit("simulator:status", { running: true });
  }

  stopSimulator(): void {
    this.simulator.stop();
    this.emit("simulator:status", { running: false });
  }

  async startReplay(options: ReplayStartOptions): Promise<void> {
    if (this.serial.isConnected()) {
      throw new Error("Disconnect the live serial port before starting a replay");
    }
    if (this.simulator.isRunning()) this.simulator.stop();
    this.resetStats();
    await this.replay.start(options);
  }

  async stopReplay(): Promise<void> {
    await this.replay.stop();
  }

  async shutdown(): Promise<void> {
    log.info("Shutting down application state");
    this.simulator.stop();
    await this.replay.stop().catch(() => {});
    await this.capture.stop().catch(() => {});
    await this.serial.shutdown().catch(() => {});
  }
}
