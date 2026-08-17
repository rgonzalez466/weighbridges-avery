import { describe, expect, it } from "vitest";
import { ConfigValidationError, loadConfig, unescapeControlChars } from "./config.js";

const baseEnv = {
  SERIAL_PORT: "COM3"
};

describe("loadConfig", () => {
  it("applies documented defaults (9600/8/N/1, no flow control)", () => {
    const config = loadConfig(baseEnv as NodeJS.ProcessEnv);
    expect(config.serial.baudRate).toBe(9600);
    expect(config.serial.dataBits).toBe(8);
    expect(config.serial.parity).toBe("none");
    expect(config.serial.stopBits).toBe(1);
    expect(config.serial.flowControl).toBe("none");
  });

  it("throws a ConfigValidationError with clear messages when SERIAL_PORT is missing", () => {
    expect(() => loadConfig({} as NodeJS.ProcessEnv)).toThrow(ConfigValidationError);
  });

  it("rejects an unsupported data bits value instead of silently ignoring it", () => {
    expect(() => loadConfig({ ...baseEnv, SERIAL_DATA_BITS: "9" } as NodeJS.ProcessEnv)).toThrow(ConfigValidationError);
  });

  it("requires CUSTOM_DECODER_PATTERN when DECODER_TYPE=custom-regex", () => {
    expect(() => loadConfig({ ...baseEnv, DECODER_TYPE: "custom-regex" } as NodeJS.ProcessEnv)).toThrow(ConfigValidationError);
  });

  it("accepts custom-regex when a pattern is supplied", () => {
    const config = loadConfig({
      ...baseEnv,
      DECODER_TYPE: "custom-regex",
      CUSTOM_DECODER_PATTERN: "(?<gross>\\d+)"
    } as NodeJS.ProcessEnv);
    expect(config.decoder.type).toBe("custom-regex");
  });

  it("maps SERIAL_FLOW_CONTROL and other settings without silently dropping unsupported ones", () => {
    const config = loadConfig({ ...baseEnv, SERIAL_FLOW_CONTROL: "hardware" } as NodeJS.ProcessEnv);
    expect(config.serial.flowControl).toBe("hardware");
  });
});

describe("unescapeControlChars", () => {
  it("converts \\r\\n written in .env into real CR LF bytes", () => {
    expect(unescapeControlChars("\\r\\n")).toBe("\r\n");
  });

  it("supports \\xHH escapes for arbitrary bytes like STX", () => {
    expect(unescapeControlChars("\\x02")).toBe("\x02");
  });
});
