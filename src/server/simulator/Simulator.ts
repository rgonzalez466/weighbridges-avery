import type { MessagePipeline } from "../pipeline/MessagePipeline.js";
import { createLogger } from "../logging/logger.js";

const log = createLogger("simulator");

/**
 * Generates synthetic ZM305-shaped serial traffic for development without
 * the physical indicator. This is test data, clearly labeled as such, and
 * it is fed into the SAME MessagePipeline used for live serial data (see
 * MessagePipeline) - there is no separate simulator decoding path.
 *
 * The message shape mirrors the demand-print format shown in the ZM305
 * manual (Chapter 5.1) as a plausible example only; it is not a claim
 * about the real continuous-output protocol.
 */
export class Simulator {
  private timer: NodeJS.Timeout | null = null;
  private grossBaseline = 12000;
  private tareValue = 500;
  private unstableTicksRemaining = 0;
  private tick = 0;

  constructor(
    private readonly pipeline: MessagePipeline,
    private readonly intervalMs: number
  ) {}

  isRunning(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer) return;
    log.info("Simulator started", { intervalMs: this.intervalMs });
    this.timer = setInterval(() => this.emitReading(), this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      log.info("Simulator stopped");
    }
  }

  private emitReading(): void {
    this.tick += 1;

    // Random-walk the gross weight and occasionally go "unstable".
    this.grossBaseline += Math.round((Math.random() - 0.5) * 40);
    if (this.grossBaseline < 0) this.grossBaseline = 0;

    if (this.unstableTicksRemaining > 0) {
      this.unstableTicksRemaining -= 1;
    } else if (Math.random() < 0.15) {
      this.unstableTicksRemaining = 1 + Math.floor(Math.random() * 3);
    }
    const unstable = this.unstableTicksRemaining > 0;
    const motionSuffix = unstable ? " ?" : "";

    const gross = this.grossBaseline;
    const net = Math.max(0, gross - this.tareValue);
    const includeTare = this.tick % 5 !== 0; // occasionally omit a field, like real hardware might

    let text = `Gross    ${gross} kg${motionSuffix}\r\n`;
    if (includeTare) {
      text += `Tare     ${this.tareValue} kg${motionSuffix}\r\n`;
    }
    text += `Net      ${net} kg${motionSuffix}\r\n`;

    this.pipeline.ingest(Buffer.from(text, "ascii"), "simulator", "RX");
  }
}
