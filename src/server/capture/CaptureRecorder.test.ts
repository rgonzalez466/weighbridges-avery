import { describe, expect, it, afterEach } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CaptureRecorder } from "./CaptureRecorder.js";
import { bufferToRawEvent } from "../models/SerialEvent.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "zm305-capture-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

const serialConfig = {
  port: "COM3",
  baudRate: 9600,
  dataBits: 8 as const,
  parity: "none" as const,
  stopBits: 1 as const,
  flowControl: "none" as const,
  protocol: "rs232",
  encoding: "ascii",
  bufferTimeoutMs: 100,
  autoConnect: false,
  reconnect: true,
  reconnectDelayMs: 3000
};

describe("CaptureRecorder", () => {
  it("creates a file with capture-start metadata, rx records, and capture-end", async () => {
    const dir = await makeTempDir();
    const recorder = new CaptureRecorder(dir);

    const status = await recorder.start(serialConfig, "zm305");
    expect(status.active).toBe(true);
    expect(status.filename).toMatch(/^zm305_.*\.jsonl$/);

    const rawEvent = bufferToRawEvent(Buffer.from("Gross 100 kg\r\n"), "RX", "live");
    recorder.write(rawEvent);

    const finalStatus = await recorder.stop();
    expect(finalStatus.active).toBe(false);
    expect(finalStatus.recordsCaptured).toBe(1);

    const contents = await readFile(path.join(dir, status.filename!), "utf-8");
    const lines = contents.trim().split("\n").map((l) => JSON.parse(l));

    expect(lines).toHaveLength(3);
    expect(lines[0].type).toBe("capture-start");
    expect(lines[0].serial.port).toBe("COM3");
    expect(lines[0].decoder).toBe("zm305");
    expect(lines[1].type).toBe("rx");
    expect(lines[2].type).toBe("capture-end");
  });

  it("preserves exact bytes via base64, including non-ASCII/binary bytes", async () => {
    const dir = await makeTempDir();
    const recorder = new CaptureRecorder(dir);
    const status = await recorder.start(serialConfig, "raw");

    const binary = Buffer.from([0x02, 0x47, 0x72, 0x6f, 0x73, 0x73, 0xff, 0x00, 0x0d, 0x0a]);
    recorder.write(bufferToRawEvent(binary, "RX", "live"));
    await recorder.stop();

    const contents = await readFile(path.join(dir, status.filename!), "utf-8");
    const rxLine = contents.trim().split("\n").map((l) => JSON.parse(l))[1];

    expect(Buffer.from(rxLine.dataBase64, "base64")).toEqual(binary);
    expect(rxLine.length).toBe(binary.length);
  });

  it("does not overwrite an existing capture file (unique timestamped names)", async () => {
    const dir = await makeTempDir();
    const recorder = new CaptureRecorder(dir);
    const first = await recorder.start(serialConfig, "zm305");
    await recorder.stop();

    const second = new CaptureRecorder(dir);
    const secondStatus = await second.start(serialConfig, "zm305");
    await second.stop();

    expect(secondStatus.filename).not.toBe(first.filename);
  });

  it("rejects starting a second capture while one is active", async () => {
    const dir = await makeTempDir();
    const recorder = new CaptureRecorder(dir);
    await recorder.start(serialConfig, "zm305");

    await expect(recorder.start(serialConfig, "zm305")).rejects.toThrow();
    await recorder.stop();
  });

  it("lists previously captured files", async () => {
    const dir = await makeTempDir();
    const recorder = new CaptureRecorder(dir);
    await recorder.start(serialConfig, "zm305");
    await recorder.stop();

    const captures = await recorder.listCaptures();
    expect(captures).toHaveLength(1);
    expect(captures[0].filename).toMatch(/\.jsonl$/);
  });
});
