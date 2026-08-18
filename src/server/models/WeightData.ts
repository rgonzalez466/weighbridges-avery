import type { DataSource } from "./SerialEvent.js";

/**
 * Canonical, normalized weight reading. All measurement fields are
 * nullable because a real ZM305 message is not guaranteed to contain all
 * of gross/tare/net, and no value is ever fabricated when it is absent.
 */
export interface WeightData {
  timestamp: string;
  gross: number | null;
  tare: number | null;
  net: number | null;
  unit: string | null;
  stable: boolean | null;
  raw: string;

  decoder: string;
  sequence: number;
  receivedAt: string;
  frameTimestamp: string;
  source: DataSource;
}

export type CaptureState = "capturing" | "captured";

/**
 * WeightData enriched with the CAPTURE_TIMER-derived capture state (see
 * AppState). This is an application-level, cross-message concept - not
 * something any single decoded frame can know on its own - so it's kept
 * out of WeightData/WeightDecoder and only added at the point AppState
 * broadcasts a weight update.
 */
export interface WeightUpdate extends WeightData {
  captureState: CaptureState;
  /** How long (ms) the value has held unchanged and stable, for display/debugging. */
  stableForMs: number;
}

/**
 * Outcome of attempting to decode a single framed message. Undecodable
 * messages are never discarded - they are reported with a reason so the
 * raw traffic remains visible and diagnosable.
 */
export type DecodeStatus = "decoded" | "undecoded";

export interface DecodedMessage {
  status: DecodeStatus;
  weight: WeightData | null;
  reason: string | null;
  raw: string;
  sequence: number;
  timestamp: string;
  source: DataSource;
  decoder: string;
}
