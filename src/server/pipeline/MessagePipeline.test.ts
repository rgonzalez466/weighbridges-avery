import { describe, expect, it } from "vitest";
import { MessagePipeline } from "./MessagePipeline.js";
import { Zm305Decoder } from "../decoders/Zm305Decoder.js";
import type { DecodedMessage } from "../models/WeightData.js";

function makePipeline() {
  return new MessagePipeline({
    terminator: "\r\n",
    stripTerminator: true,
    bufferTimeoutMs: 0,
    decoder: new Zm305Decoder({
      grossPattern: "Gross\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
      tarePattern: "Tare\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
      netPattern: "Net\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
      motionPattern: "\\?",
      defaultUnit: "kg"
    })
  });
}

describe("MessagePipeline", () => {
  it("emits raw, frame, message and weight events for a decodable frame", () => {
    const pipeline = makePipeline();
    const events: string[] = [];
    pipeline.on("raw", () => events.push("raw"));
    pipeline.on("frame", () => events.push("frame"));
    pipeline.on("message", () => events.push("message"));
    pipeline.on("weight", () => events.push("weight"));

    pipeline.ingest(Buffer.from("Gross 100 kg\r\n"), "live");

    expect(events).toEqual(["raw", "frame", "message", "weight"]);
  });

  it("never discards an undecodable frame - it is still reported as an undecoded message", () => {
    const pipeline = makePipeline();
    const messages: DecodedMessage[] = [];
    pipeline.on("message", (m: DecodedMessage) => messages.push(m));

    pipeline.ingest(Buffer.from("SETUP MENU\r\n"), "live");

    expect(messages).toHaveLength(1);
    expect(messages[0].status).toBe("undecoded");
    expect(messages[0].raw).toBe("SETUP MENU");
    expect(messages[0].weight).toBeNull();
  });

  it("assigns increasing sequence numbers across frames", () => {
    const pipeline = makePipeline();
    const sequences: number[] = [];
    pipeline.on("message", (m: DecodedMessage) => sequences.push(m.sequence));

    pipeline.ingest(Buffer.from("Gross 1 kg\r\nTare 2 kg\r\nNet 3 kg\r\n"), "live");

    expect(sequences).toEqual([1, 2, 3]);
  });

  it("tags emitted messages with the ingest source (live/replay/simulator)", () => {
    const pipeline = makePipeline();
    const sources: string[] = [];
    pipeline.on("message", (m: DecodedMessage) => sources.push(m.source));

    pipeline.ingest(Buffer.from("Gross 1 kg\r\n"), "replay");
    pipeline.ingest(Buffer.from("Gross 2 kg\r\n"), "simulator");

    expect(sources).toEqual(["replay", "simulator"]);
  });

  it("does not crash when the decoder throws on a bad frame", () => {
    const pipeline = new MessagePipeline({
      terminator: "\r\n",
      stripTerminator: true,
      bufferTimeoutMs: 0,
      decoder: {
        name: "throwing",
        decode: () => {
          throw new Error("boom");
        }
      }
    });
    const messages: DecodedMessage[] = [];
    pipeline.on("message", (m: DecodedMessage) => messages.push(m));

    expect(() => pipeline.ingest(Buffer.from("anything\r\n"), "live")).not.toThrow();
    expect(messages[0].status).toBe("undecoded");
  });
});
