export interface DecodedWeight {
  gross: number | null;
  tare: number | null;
  net: number | null;
  unit: string | null;
  stable: boolean | null;
}

/**
 * A decoder turns one framed message into a normalized weight reading, or
 * returns null if the frame carries no recognizable weight data (the frame
 * itself is never discarded - the caller still records it as "undecoded").
 */
export interface WeightDecoder {
  readonly name: string;
  decode(frame: Buffer): DecodedWeight | null;
}
