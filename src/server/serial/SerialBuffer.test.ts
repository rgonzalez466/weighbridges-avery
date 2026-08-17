import { describe, expect, it, vi } from "vitest";
import { SerialBuffer } from "./SerialBuffer.js";

function collectFrames(buffer: SerialBuffer): { text: string; incomplete: boolean }[] {
  const frames: { text: string; incomplete: boolean }[] = [];
  buffer.on("frame", (frame: Buffer, incomplete: boolean) => {
    frames.push({ text: frame.toString("ascii"), incomplete });
  });
  return frames;
}

describe("SerialBuffer", () => {
  it("assembles one frame from bytes split across multiple chunks", () => {
    const buffer = new SerialBuffer({ terminator: "\r\n", stripTerminator: true, timeoutMs: 0 });
    const frames = collectFrames(buffer);

    buffer.push(Buffer.from("Gross 52340"));
    expect(frames).toHaveLength(0);
    buffer.push(Buffer.from(" kg\r\n"));

    expect(frames).toEqual([{ text: "Gross 52340 kg", incomplete: false }]);
  });

  it("splits multiple messages delivered in a single chunk", () => {
    const buffer = new SerialBuffer({ terminator: "\r\n", stripTerminator: true, timeoutMs: 0 });
    const frames = collectFrames(buffer);

    buffer.push(Buffer.from("Gross 52340 kg\r\nTare 12340 kg\r\nNet 40000 kg\r\n"));

    expect(frames.map((f) => f.text)).toEqual(["Gross 52340 kg", "Tare 12340 kg", "Net 40000 kg"]);
    expect(frames.every((f) => !f.incomplete)).toBe(true);
  });

  it("handles byte-at-a-time delivery", () => {
    const buffer = new SerialBuffer({ terminator: "\r\n", stripTerminator: true, timeoutMs: 0 });
    const frames = collectFrames(buffer);

    const text = "Net 40000 kg\r\n";
    for (const byte of Buffer.from(text)) {
      buffer.push(Buffer.from([byte]));
    }

    expect(frames).toEqual([{ text: "Net 40000 kg", incomplete: false }]);
  });

  it("retains the terminator when stripTerminator is false", () => {
    const buffer = new SerialBuffer({ terminator: "\r\n", stripTerminator: false, timeoutMs: 0 });
    const frames = collectFrames(buffer);

    buffer.push(Buffer.from("Net 40000 kg\r\n"));

    expect(frames[0].text).toBe("Net 40000 kg\r\n");
  });

  it("flushes an unterminated buffer as incomplete after the idle timeout", () => {
    vi.useFakeTimers();
    const buffer = new SerialBuffer({ terminator: "\r\n", stripTerminator: true, timeoutMs: 100 });
    const frames = collectFrames(buffer);

    buffer.push(Buffer.from("Gross 52340 kg")); // no terminator ever arrives
    expect(frames).toHaveLength(0);

    vi.advanceTimersByTime(150);

    expect(frames).toEqual([{ text: "Gross 52340 kg", incomplete: true }]);
    vi.useRealTimers();
  });

  it("reset() discards any partially buffered bytes", () => {
    const buffer = new SerialBuffer({ terminator: "\r\n", stripTerminator: true, timeoutMs: 0 });
    const frames = collectFrames(buffer);

    buffer.push(Buffer.from("partial data no terminator"));
    buffer.reset();
    buffer.push(Buffer.from("Net 1 kg\r\n"));

    expect(frames).toEqual([{ text: "Net 1 kg", incomplete: false }]);
  });
});
