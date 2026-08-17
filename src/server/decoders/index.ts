import type { AppConfig } from "../config.js";
import { CustomRegexDecoder } from "./CustomRegexDecoder.js";
import { RawDecoder } from "./RawDecoder.js";
import type { WeightDecoder } from "./WeightDecoder.js";
import { Zm305Decoder } from "./Zm305Decoder.js";

export function createDecoder(config: AppConfig): WeightDecoder {
  switch (config.decoder.type) {
    case "raw":
      return new RawDecoder();
    case "zm305":
      return new Zm305Decoder(config.decoder.zm305);
    case "custom-regex":
      return new CustomRegexDecoder(config.decoder.customPattern);
    default: {
      const exhaustive: never = config.decoder.type;
      throw new Error(`Unsupported decoder type: ${String(exhaustive)}`);
    }
  }
}

export type { WeightDecoder, DecodedWeight } from "./WeightDecoder.js";
