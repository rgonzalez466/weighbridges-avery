import { EventEmitter } from "node:events";

export interface SerialBufferOptions {
  /** Delimiter bytes that mark the end of a message, e.g. "\r\n". */
  terminator: string;
  /** Remove the terminator from the emitted frame. */
  stripTerminator: boolean;
  /**
   * If no terminator arrives within this many ms of the last byte, the
   * accumulated bytes are flushed as an "incomplete" frame so partial
   * traffic is never silently dropped or held forever.
   */
  timeoutMs: number;
}

/**
 * Turns a raw byte stream into discrete frames.
 *
 * Serial data does not arrive one message at a time: a single `data` event
 * may contain zero, one, or many messages, and a message may be split
 * across several `data` events. This buffer accumulates bytes and only
 * emits a `frame` once a configured terminator sequence is seen (or the
 * idle timeout elapses), regardless of how the underlying chunks arrived.
 */
export class SerialBuffer extends EventEmitter {
  private buffer: Buffer = Buffer.alloc(0);
  private readonly terminator: Buffer;
  private readonly stripTerminator: boolean;
  private readonly timeoutMs: number;
  private idleTimer: NodeJS.Timeout | null = null;

  constructor(options: SerialBufferOptions) {
    super();
    this.terminator = Buffer.from(options.terminator, "binary");
    this.stripTerminator = options.stripTerminator;
    this.timeoutMs = options.timeoutMs;
  }

  push(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    this.drain();
    this.armIdleTimer();
  }

  /** Force-emits any buffered bytes as an incomplete frame. */
  flush(): void {
    if (this.buffer.length === 0) return;
    const frame = this.buffer;
    this.buffer = Buffer.alloc(0);
    this.clearIdleTimer();
    this.emit("frame", frame, true);
  }

  reset(): void {
    this.buffer = Buffer.alloc(0);
    this.clearIdleTimer();
  }

  private drain(): void {
    if (this.terminator.length === 0) {
      // No terminator configured: treat every push as its own frame.
      if (this.buffer.length > 0) {
        const frame = this.buffer;
        this.buffer = Buffer.alloc(0);
        this.emit("frame", frame, false);
      }
      return;
    }

    let idx: number;
    while ((idx = this.buffer.indexOf(this.terminator)) !== -1) {
      const end = idx + this.terminator.length;
      const raw = this.buffer.subarray(0, this.stripTerminator ? idx : end);
      this.emit("frame", Buffer.from(raw), false);
      this.buffer = this.buffer.subarray(end);
    }
  }

  private armIdleTimer(): void {
    this.clearIdleTimer();
    if (this.timeoutMs <= 0 || this.buffer.length === 0) return;
    this.idleTimer = setTimeout(() => this.flush(), this.timeoutMs);
    this.idleTimer.unref?.();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }
}
