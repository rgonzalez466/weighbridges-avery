export type SerialDirection = "RX" | "TX";

export type DataSource = "live" | "replay" | "simulator";

/**
 * A single, unmodified chunk of serial traffic. This is the raw capture
 * unit - it is never mutated once created, regardless of what the framing
 * or decoding layers later make of it.
 */
export interface SerialRawEvent {
  timestamp: string;
  direction: SerialDirection;
  source: DataSource;
  length: number;
  hex: string;
  ascii: string;
  base64: string;
}

/**
 * A byte range that the FrameParser has determined is a complete message,
 * ready to be handed to a decoder.
 */
export interface FrameEvent {
  timestamp: string;
  source: DataSource;
  sequence: number;
  length: number;
  hex: string;
  ascii: string;
  base64: string;
  /** true if the frame parser had to force-flush an unterminated buffer */
  incomplete: boolean;
}

export function bufferToRawEvent(
  buf: Buffer,
  direction: SerialDirection,
  source: DataSource,
  timestamp: string = new Date().toISOString()
): SerialRawEvent {
  return {
    timestamp,
    direction,
    source,
    length: buf.length,
    hex: bufferToHex(buf),
    ascii: bufferToAscii(buf),
    base64: buf.toString("base64")
  };
}

export function bufferToHex(buf: Buffer): string {
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(" ");
}

export function bufferToAscii(buf: Buffer): string {
  let out = "";
  for (const byte of buf) {
    if (byte === 0x0d) out += "\\r";
    else if (byte === 0x0a) out += "\\n";
    else if (byte >= 0x20 && byte <= 0x7e) out += String.fromCharCode(byte);
    else out += ".";
  }
  return out;
}
