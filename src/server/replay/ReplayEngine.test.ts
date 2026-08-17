import { describe, expect, it, afterEach } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ReplayEngine, type ReplayStatus } from "./ReplayEngine.js";
import { MessagePipeline } from "../pipeline/MessagePipeline.js";
import { RawDecoder } from "../decoders/RawDecoder.js";
import type { WeightData } from "../models/WeightData.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "zm305-replay-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

function rxLine(text: string, timestamp: string) {
  const buf = Buffer.from(text, "ascii");
  return JSON.stringify({
    type: "rx",
    timestamp,
    direction: "RX",
    dataHex: "",
    dataBase64: buf.toString("base64"),
    ascii: text,
    length: buf.length
  });
}

async function writeCapture(dir: string, filename: string, lines: string[]): Promise<string> {
  const filePath = path.join(dir, filename);
  await writeFile(filePath, lines.join("\n") + "\n", "utf-8");
  return filePath;
}

function makePipeline() {
  return new MessagePipeline({ terminator: "\r\n", stripTerminator: true, bufferTimeoutMs: 0, decoder: new RawDecoder() });
}

function waitForStatus(engine: ReplayEngine, predicate: (s: ReplayStatus) => boolean, timeoutMs = 5000): Promise<ReplayStatus> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed out waiting for replay status")), timeoutMs);
    const onStatus = (status: ReplayStatus) => {
      if (predicate(status)) {
        clearTimeout(timer);
        engine.off("status", onStatus);
        resolve(status);
      }
    };
    engine.on("status", onStatus);
  });
}

describe("ReplayEngine", () => {
  it("replays records in order through the shared pipeline", async () => {
    const dir = await makeTempDir();
    const t0 = Date.now();
    await writeCapture(dir, "a.jsonl", [
      JSON.stringify({ type: "capture-start", version: 1, startedAt: new Date(t0).toISOString() }),
      rxLine("Gross 1 kg\r\n", new Date(t0).toISOString()),
      rxLine("Gross 2 kg\r\n", new Date(t0 + 5).toISOString()),
      rxLine("Gross 3 kg\r\n", new Date(t0 + 10).toISOString()),
      JSON.stringify({ type: "capture-end", endedAt: new Date(t0 + 10).toISOString() })
    ]);

    const pipeline = makePipeline();
    const received: string[] = [];
    pipeline.on("frame", (f: { ascii: string }) => received.push(f.ascii));

    const engine = new ReplayEngine(pipeline, dir);
    await engine.start({ filename: "a.jsonl", speed: 1, withoutTiming: true });
    await waitForStatus(engine, (s) => s.state === "idle");

    expect(received).toEqual(["Gross 1 kg", "Gross 2 kg", "Gross 3 kg"]);
  });

  it("tags replayed messages with source 'replay' and preserves ordering into WeightData", async () => {
    const dir = await makeTempDir();
    const t0 = Date.now();
    await writeCapture(dir, "b.jsonl", [rxLine("Gross 1 kg\r\n", new Date(t0).toISOString())]);

    const pipeline = new MessagePipeline({
      terminator: "\r\n",
      stripTerminator: true,
      bufferTimeoutMs: 0,
      decoder: {
        name: "test",
        decode: (frame) => ({ gross: Number(frame.toString().split(" ")[1]), tare: null, net: null, unit: "kg", stable: true })
      }
    });
    const weights: WeightData[] = [];
    pipeline.on("weight", (w: WeightData) => weights.push(w));

    const engine = new ReplayEngine(pipeline, dir);
    await engine.start({ filename: "b.jsonl", withoutTiming: true });
    await waitForStatus(engine, (s) => s.state === "idle");

    expect(weights).toHaveLength(1);
    expect(weights[0].source).toBe("replay");
    expect(weights[0].gross).toBe(1);
  });

  it("honors original timing between records by default", async () => {
    const dir = await makeTempDir();
    const t0 = Date.now();
    await writeCapture(dir, "timing.jsonl", [
      rxLine("Gross 1 kg\r\n", new Date(t0).toISOString()),
      rxLine("Gross 2 kg\r\n", new Date(t0 + 120).toISOString())
    ]);

    const pipeline = makePipeline();
    const engine = new ReplayEngine(pipeline, dir);

    const start = Date.now();
    await engine.start({ filename: "timing.jsonl", speed: 1, withoutTiming: false });
    await waitForStatus(engine, (s) => s.state === "idle");
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(100);
  }, 10000);

  it("replay without timing feeds records as fast as practical", async () => {
    const dir = await makeTempDir();
    const t0 = Date.now();
    await writeCapture(dir, "fast.jsonl", [
      rxLine("Gross 1 kg\r\n", new Date(t0).toISOString()),
      rxLine("Gross 2 kg\r\n", new Date(t0 + 2000).toISOString())
    ]);

    const pipeline = makePipeline();
    const engine = new ReplayEngine(pipeline, dir);

    const start = Date.now();
    await engine.start({ filename: "fast.jsonl", withoutTiming: true });
    await waitForStatus(engine, (s) => s.state === "idle");
    const elapsed = Date.now() - start;

    expect(elapsed).toBeLessThan(500);
  }, 10000);

  it("accelerated playback speed shortens the wait proportionally", async () => {
    const dir = await makeTempDir();
    const t0 = Date.now();
    await writeCapture(dir, "speedy.jsonl", [
      rxLine("Gross 1 kg\r\n", new Date(t0).toISOString()),
      rxLine("Gross 2 kg\r\n", new Date(t0 + 500).toISOString())
    ]);

    const pipeline = makePipeline();
    const engine = new ReplayEngine(pipeline, dir);

    const start = Date.now();
    await engine.start({ filename: "speedy.jsonl", speed: 10, withoutTiming: false });
    await waitForStatus(engine, (s) => s.state === "idle");
    const elapsed = Date.now() - start;

    expect(elapsed).toBeLessThan(300);
  }, 10000);

  it("pauses between records and resumes on demand", async () => {
    const dir = await makeTempDir();
    const t0 = Date.now();
    await writeCapture(dir, "pause.jsonl", [
      rxLine("Gross 1 kg\r\n", new Date(t0).toISOString()),
      rxLine("Gross 2 kg\r\n", new Date(t0 + 300).toISOString())
    ]);

    const pipeline = makePipeline();
    const received: string[] = [];
    pipeline.on("frame", (f: { ascii: string }) => received.push(f.ascii));

    const engine = new ReplayEngine(pipeline, dir);
    await engine.start({ filename: "pause.jsonl", speed: 1, withoutTiming: false });
    engine.pause();
    expect(engine.getStatus().state).toBe("paused");

    await new Promise((r) => setTimeout(r, 150));
    // Paused before the gap-wait for record 2 even starts; record 1 has no
    // preceding delay so it may or may not have been ingested yet, but
    // record 2 must not have been.
    expect(received).not.toContain("Gross 2 kg");

    engine.resume();
    await waitForStatus(engine, (s) => s.state === "idle");

    expect(received).toEqual(["Gross 1 kg", "Gross 2 kg"]);
  }, 10000);

  it("stop() halts playback and resets state to idle", async () => {
    const dir = await makeTempDir();
    const t0 = Date.now();
    await writeCapture(dir, "stop.jsonl", [
      rxLine("Gross 1 kg\r\n", new Date(t0).toISOString()),
      rxLine("Gross 2 kg\r\n", new Date(t0 + 5000).toISOString())
    ]);

    const pipeline = makePipeline();
    const received: string[] = [];
    pipeline.on("frame", (f: { ascii: string }) => received.push(f.ascii));

    const engine = new ReplayEngine(pipeline, dir);
    await engine.start({ filename: "stop.jsonl", speed: 1, withoutTiming: false });
    await new Promise((r) => setTimeout(r, 50));

    const status = await engine.stop();
    expect(status.state).toBe("idle");
    expect(received).toEqual(["Gross 1 kg"]);
  }, 10000);

  it("skips malformed capture records without crashing the replay", async () => {
    const dir = await makeTempDir();
    const t0 = Date.now();
    await writeCapture(dir, "corrupt.jsonl", [
      rxLine("Gross 1 kg\r\n", new Date(t0).toISOString()),
      "{ this is not valid json",
      JSON.stringify({ type: "rx", timestamp: new Date(t0 + 1).toISOString() }), // missing dataBase64
      rxLine("Gross 2 kg\r\n", new Date(t0 + 2).toISOString())
    ]);

    const pipeline = makePipeline();
    const received: string[] = [];
    pipeline.on("frame", (f: { ascii: string }) => received.push(f.ascii));

    const engine = new ReplayEngine(pipeline, dir);
    await engine.start({ filename: "corrupt.jsonl", withoutTiming: true });
    await waitForStatus(engine, (s) => s.state === "idle");

    expect(received).toEqual(["Gross 1 kg", "Gross 2 kg"]);
  });

  it("rejects starting a replay for a missing file", async () => {
    const dir = await makeTempDir();
    const pipeline = makePipeline();
    const engine = new ReplayEngine(pipeline, dir);

    await expect(engine.start({ filename: "does-not-exist.jsonl" })).rejects.toThrow();
  });

  it("rejects unsafe filenames (path traversal)", async () => {
    const dir = await makeTempDir();
    const pipeline = makePipeline();
    const engine = new ReplayEngine(pipeline, dir);

    await expect(engine.start({ filename: "../secret.jsonl" })).rejects.toThrow();
  });
});
