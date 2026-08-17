import type { DecodedWeight, WeightDecoder } from "./WeightDecoder.js";

/**
 * Never decodes anything. Useful as the default when the message format
 * for an installation has not yet been determined from a real capture -
 * raw traffic still flows through the pipeline and gets displayed/recorded
 * normally, it is just never interpreted as a weight.
 */
export class RawDecoder implements WeightDecoder {
  readonly name = "raw";

  decode(_frame: Buffer): DecodedWeight | null {
    return null;
  }
}
