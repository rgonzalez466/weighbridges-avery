import { describe, expect, it } from "vitest";
import { CustomRegexDecoder } from "./CustomRegexDecoder.js";
import { RawDecoder } from "./RawDecoder.js";

describe("CustomRegexDecoder", () => {
  it("decodes using named capture groups", () => {
    const decoder = new CustomRegexDecoder(
      "G:(?<gross>-?\\d+(?:\\.\\d+)?) T:(?<tare>-?\\d+(?:\\.\\d+)?) N:(?<net>-?\\d+(?:\\.\\d+)?) U:(?<unit>\\w+) S:(?<stable>\\d)"
    );
    const result = decoder.decode(Buffer.from("G:100 T:20 N:80 U:kg S:1"));
    expect(result).toEqual({ gross: 100, tare: 20, net: 80, unit: "kg", stable: true });
  });

  it("returns null when none of the weight groups match", () => {
    const decoder = new CustomRegexDecoder("(?<unit>kg|lb)");
    expect(decoder.decode(Buffer.from("kg"))).toBeNull();
  });
});

describe("RawDecoder", () => {
  it("never decodes anything", () => {
    const decoder = new RawDecoder();
    expect(decoder.decode(Buffer.from("Gross 100 kg"))).toBeNull();
  });
});
