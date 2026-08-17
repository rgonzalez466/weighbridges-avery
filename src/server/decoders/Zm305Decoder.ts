import type { DecodedWeight, WeightDecoder } from "./WeightDecoder.js";

export interface Zm305DecoderOptions {
  grossPattern: string;
  tarePattern: string;
  netPattern: string;
  motionPattern: string;
  defaultUnit: string;
}

/**
 * Configurable, text-pattern based decoder for the ZM305 indicator.
 *
 * IMPORTANT: Avery Weigh-Tronix does not publish the ZM305's continuous
 * RS232 output frame layout in the user manual (see Chapter 5,
 * "Communications" - it only documents on-demand print/ticket formats such
 * as "Gross 3000 lb"). The default patterns below are a best-effort
 * starting point derived from that print format. They are UNVERIFIED
 * against real hardware output and must be confirmed - or replaced - once
 * a genuine capture from the indicator is available. Until then, treat any
 * decoded value from this decoder as provisional; the raw traffic is
 * always preserved and displayed regardless of whether decoding succeeds.
 *
 * All field patterns are configurable via .env so the parser can be
 * adjusted without touching the serial/capture/replay layers.
 */
export class Zm305Decoder implements WeightDecoder {
  readonly name = "zm305";

  private readonly grossRe: RegExp;
  private readonly tareRe: RegExp;
  private readonly netRe: RegExp;
  private readonly motionRe: RegExp | null;
  private readonly defaultUnit: string;

  constructor(options: Zm305DecoderOptions) {
    this.grossRe = new RegExp(options.grossPattern);
    this.tareRe = new RegExp(options.tarePattern);
    this.netRe = new RegExp(options.netPattern);
    this.motionRe = options.motionPattern ? new RegExp(options.motionPattern) : null;
    this.defaultUnit = options.defaultUnit;
  }

  decode(frame: Buffer): DecodedWeight | null {
    const text = frame.toString("ascii");

    const gross = this.extract(text, this.grossRe);
    const tare = this.extract(text, this.tareRe);
    const net = this.extract(text, this.netRe);

    if (gross === null && tare === null && net === null) {
      return null;
    }

    const unit = gross?.unit ?? tare?.unit ?? net?.unit ?? this.defaultUnit ?? null;
    const stable = this.motionRe ? !this.motionRe.test(text) : null;

    return {
      gross: gross?.value ?? null,
      tare: tare?.value ?? null,
      net: net?.value ?? null,
      unit,
      stable
    };
  }

  private extract(text: string, re: RegExp): { value: number; unit: string | null } | null {
    const match = re.exec(text);
    if (!match) return null;
    const value = Number(match[1]);
    if (Number.isNaN(value)) return null;
    return { value, unit: match[2] ?? null };
  }
}
