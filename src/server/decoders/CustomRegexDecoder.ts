import type { DecodedWeight, WeightDecoder } from "./WeightDecoder.js";

/**
 * Generic decoder for future/other scale formats: a single regular
 * expression with named capture groups (gross, tare, net, unit, stable).
 * Configured entirely via CUSTOM_DECODER_PATTERN in .env - no code change
 * required to support a new message layout of this shape.
 */
export class CustomRegexDecoder implements WeightDecoder {
  readonly name = "custom-regex";

  private readonly pattern: RegExp;

  constructor(patternSource: string) {
    this.pattern = new RegExp(patternSource);
  }

  decode(frame: Buffer): DecodedWeight | null {
    const text = frame.toString("ascii");
    const match = this.pattern.exec(text);
    if (!match || !match.groups) return null;

    const g = match.groups;
    const num = (v: string | undefined): number | null => {
      if (v === undefined) return null;
      const n = Number(v);
      return Number.isNaN(n) ? null : n;
    };

    if (g.gross === undefined && g.tare === undefined && g.net === undefined) {
      return null;
    }

    return {
      gross: num(g.gross),
      tare: num(g.tare),
      net: num(g.net),
      unit: g.unit ?? null,
      stable: g.stable === undefined ? null : /^(1|true|yes|stable)$/i.test(g.stable)
    };
  }
}
