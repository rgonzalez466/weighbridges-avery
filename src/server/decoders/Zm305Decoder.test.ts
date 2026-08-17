import { describe, expect, it } from "vitest";
import { Zm305Decoder } from "./Zm305Decoder.js";

/**
 * NOTE: These are SYNTHETIC test fixtures modeled loosely on the ZM305
 * manual's demand-print format (Chapter 5.1). They are not confirmed
 * samples of real continuous serial output from a ZM305 indicator.
 */
const defaultOptions = {
  grossPattern: "Gross\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
  tarePattern: "Tare\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
  netPattern: "Net\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
  motionPattern: "Motion|MOTION|\\?",
  defaultUnit: "kg"
};

describe("Zm305Decoder (synthetic fixtures)", () => {
  const decoder = new Zm305Decoder(defaultOptions);

  it("decodes a full gross/tare/net line set", () => {
    const frame = Buffer.from("Gross 52340 kg");
    expect(decoder.decode(frame)).toEqual({ gross: 52340, tare: null, net: null, unit: "kg", stable: true });
  });

  it("decodes a message missing tare/gross, per spec, without fabricating values", () => {
    const frame = Buffer.from("Net 40000 kg");
    expect(decoder.decode(frame)).toEqual({ gross: null, tare: null, net: 40000, unit: "kg", stable: true });
  });

  it("falls back to the configured default unit when none is present", () => {
    const frame = Buffer.from("Net 40000");
    expect(decoder.decode(frame)).toEqual({ gross: null, tare: null, net: 40000, unit: "kg", stable: true });
  });

  it("marks the reading unstable when the motion marker is present", () => {
    const frame = Buffer.from("Gross 52340 kg ?");
    const result = decoder.decode(frame);
    expect(result?.stable).toBe(false);
    expect(result?.gross).toBe(52340);
  });

  it("decodes negative weights", () => {
    const frame = Buffer.from("Net -120 kg");
    expect(decoder.decode(frame)?.net).toBe(-120);
  });

  it("decodes decimal weights", () => {
    const frame = Buffer.from("Gross 1234.5 kg");
    expect(decoder.decode(frame)?.gross).toBe(1234.5);
  });

  it("decodes a zero weight", () => {
    const frame = Buffer.from("Net 0 kg");
    expect(decoder.decode(frame)?.net).toBe(0);
  });

  it("returns null for a malformed weight (non-numeric)", () => {
    const frame = Buffer.from("Gross ABC kg");
    expect(decoder.decode(frame)).toBeNull();
  });

  it("returns null for a completely unknown message", () => {
    const frame = Buffer.from("SETUP MENU ACTIVE");
    expect(decoder.decode(frame)).toBeNull();
  });

  it("does not treat an unrelated unit token as invalid - unit is just passed through", () => {
    const frame = Buffer.from("Gross 100 lb");
    expect(decoder.decode(frame)).toEqual({ gross: 100, tare: null, net: null, unit: "lb", stable: true });
  });
});
