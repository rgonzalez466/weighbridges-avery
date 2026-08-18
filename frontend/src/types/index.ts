export type ConnectionState = "DISCONNECTED" | "CONNECTING" | "CONNECTED" | "ERROR" | "RECONNECTING";
export type ActiveMode = "idle" | "live" | "replay" | "simulator";
export type DataSource = "live" | "replay" | "simulator";

export interface SerialStatus {
  port: string;
  baudRate: number;
  dataBits: number;
  parity: string;
  stopBits: number;
  flowControl: string;
  state: ConnectionState;
  connectedAt: string | null;
  disconnectedAt: string | null;
  bytesReceived: number;
  lastDataAt: string | null;
  lastError: string | null;
}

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

export type ReplayState = "idle" | "playing" | "paused" | "stopped";

export interface ReplayStatus {
  state: ReplayState;
  filename: string | null;
  speed: number;
  withoutTiming: boolean;
  position: number;
  total: number;
}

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
  serial: SerialStatus;
  capture: CaptureStatus;
  replay: ReplayStatus;
  simulator: { enabled: boolean; running: boolean };
  stats: CommsStats;
}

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

export interface WeightUpdate extends WeightData {
  captureState: CaptureState;
  stableForMs: number;
}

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

export interface SerialRawEvent {
  timestamp: string;
  direction: "RX" | "TX";
  source: DataSource;
  length: number;
  hex: string;
  ascii: string;
  base64: string;
}

export interface SerialFrameEvent {
  timestamp: string;
  source: DataSource;
  sequence: number;
  length: number;
  hex: string;
  ascii: string;
  base64: string;
  incomplete: boolean;
}

export type WsMessage =
  | { type: "system:snapshot"; payload: { status: AppStatus; lastWeight: WeightUpdate | null } }
  | { type: "serial:status"; payload: SerialStatus }
  | { type: "serial:raw"; payload: SerialRawEvent }
  | { type: "serial:frame"; payload: SerialFrameEvent }
  | { type: "message"; payload: DecodedMessage }
  | { type: "weight:update"; payload: WeightUpdate }
  | { type: "capture:status"; payload: CaptureStatus }
  | { type: "replay:status"; payload: ReplayStatus }
  | { type: "simulator:status"; payload: { running: boolean } };
