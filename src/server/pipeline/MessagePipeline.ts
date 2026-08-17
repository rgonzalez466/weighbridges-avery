import { EventEmitter } from "node:events";
import { SerialBuffer } from "../serial/SerialBuffer.js";
import type { WeightDecoder } from "../decoders/WeightDecoder.js";
import {
  bufferToAscii,
  bufferToHex,
  bufferToRawEvent,
  type DataSource,
  type FrameEvent,
  type SerialDirection,
  type SerialRawEvent
} from "../models/SerialEvent.js";
import type { DecodedMessage, WeightData } from "../models/WeightData.js";
import { createLogger } from "../logging/logger.js";

const log = createLogger("pipeline");

export interface MessagePipelineOptions {
  terminator: string;
  stripTerminator: boolean;
  bufferTimeoutMs: number;
  decoder: WeightDecoder;
}

/**
 * The single processing path shared by live serial data, replayed capture
 * data, and simulator data:
 *
 *   bytes -> SerialBuffer (framing) -> WeightDecoder -> WeightData
 *
 * Live, replay and simulator sources all call `ingest()` on the same
 * pipeline instance so decoding behaves identically regardless of where
 * the bytes came from.
 */
export class MessagePipeline extends EventEmitter {
  private readonly buffer: SerialBuffer;
  private decoder: WeightDecoder;
  private frameSequence = 0;

  constructor(options: MessagePipelineOptions) {
    super();
    this.decoder = options.decoder;
    this.buffer = new SerialBuffer({
      terminator: options.terminator,
      stripTerminator: options.stripTerminator,
      timeoutMs: options.bufferTimeoutMs
    });
    this.buffer.on("frame", (frame: Buffer, incomplete: boolean) => this.handleFrame(frame, incomplete));
  }

  setDecoder(decoder: WeightDecoder): void {
    this.decoder = decoder;
  }

  get decoderName(): string {
    return this.decoder.name;
  }

  private pendingSource: DataSource = "live";

  /** Feed raw bytes from any source into the shared pipeline. */
  ingest(chunk: Buffer, source: DataSource, direction: SerialDirection = "RX"): void {
    const rawEvent: SerialRawEvent = bufferToRawEvent(chunk, direction, source);
    this.emit("raw", rawEvent);
    // live/replay/simulator are mutually exclusive, so the source of the
    // frame(s) this push resolves is the source of this ingest() call.
    this.pendingSource = source;
    this.buffer.push(chunk);
  }

  /** Clears any partially-buffered bytes, e.g. on connect/disconnect/mode switch. */
  resetFraming(): void {
    this.buffer.reset();
  }

  private handleFrame(frame: Buffer, incomplete: boolean): void {
    const sequence = ++this.frameSequence;
    const timestamp = new Date().toISOString();

    const frameEvent: FrameEvent = {
      timestamp,
      source: this.pendingSource,
      sequence,
      length: frame.length,
      hex: bufferToHex(frame),
      ascii: bufferToAscii(frame),
      base64: frame.toString("base64"),
      incomplete
    };
    this.emit("frame", frameEvent);

    let decoded;
    try {
      decoded = this.decoder.decode(frame);
    } catch (err) {
      log.warn("Decoder threw while decoding frame; treating as undecoded", {
        error: (err as Error).message,
        hex: frameEvent.hex
      });
      decoded = null;
    }

    const rawText = frame.toString("ascii");

    if (decoded === null) {
      const message: DecodedMessage = {
        status: "undecoded",
        weight: null,
        reason: "Decoder did not recognize this frame",
        raw: rawText,
        sequence,
        timestamp,
        source: this.pendingSource,
        decoder: this.decoder.name
      };
      this.emit("message", message);
      return;
    }

    const weight: WeightData = {
      timestamp,
      gross: decoded.gross,
      tare: decoded.tare,
      net: decoded.net,
      unit: decoded.unit,
      stable: decoded.stable,
      raw: rawText,
      decoder: this.decoder.name,
      sequence,
      receivedAt: timestamp,
      frameTimestamp: timestamp,
      source: this.pendingSource
    };

    const message: DecodedMessage = {
      status: "decoded",
      weight,
      reason: null,
      raw: rawText,
      sequence,
      timestamp,
      source: this.pendingSource,
      decoder: this.decoder.name
    };
    this.emit("message", message);
    this.emit("weight", weight);
  }
}
