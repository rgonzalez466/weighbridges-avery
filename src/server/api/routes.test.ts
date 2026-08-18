import { describe, expect, it, afterEach, beforeEach } from "vitest";
import express from "express";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { AppState } from "../AppState.js";
import type { AppConfig } from "../config.js";
import { createApiRouter } from "./routes.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function json(res: Response): Promise<any> {
  return res.json();
}

let server: http.Server;
let baseUrl: string;
let app: AppState;
let tempDir: string;

function testConfig(captureDirectory: string): AppConfig {
  return {
    nodeEnv: "test",
    port: 0,
    host: "127.0.0.1",
    logLevel: "error",
    serial: {
      port: "ZM305-TEST-PORT-DOES-NOT-EXIST",
      baudRate: 9600,
      dataBits: 8,
      parity: "none",
      stopBits: 1,
      flowControl: "none",
      protocol: "rs232",
      encoding: "ascii",
      bufferTimeoutMs: 50,
      autoConnect: false,
      reconnect: false,
      reconnectDelayMs: 1000
    },
    frame: { strategy: "terminator", terminator: "\r\n", stripTerminator: true },
    decoder: {
      type: "zm305",
      zm305: {
        grossPattern: "Gross\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
        tarePattern: "Tare\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
        netPattern: "Net\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?",
        motionPattern: "\\?",
        defaultUnit: "kg"
      },
      customPattern: ""
    },
    captureDirectory,
    captureTimerSeconds: 5,
    simulator: { enabled: false, intervalMs: 1000 }
  };
}

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "zm305-api-test-"));
  app = new AppState(testConfig(tempDir));

  const expressApp = express();
  expressApp.use(express.json());
  expressApp.use("/api", createApiRouter(app));
  server = http.createServer(expressApp);

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}/api`;
});

afterEach(async () => {
  await app.shutdown().catch(() => {});
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(tempDir, { recursive: true, force: true });
});

describe("API routes", () => {
  it("GET /status returns overall app status", async () => {
    const res = await fetch(`${baseUrl}/status`);
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.mode).toBe("idle");
    expect(body.decoder).toBe("zm305");
    expect(body.serial.state).toBe("DISCONNECTED");
  });

  it("GET /serial returns the configured serial parameters", async () => {
    const res = await fetch(`${baseUrl}/serial`);
    const body = await json(res);
    expect(body.baudRate).toBe(9600);
    expect(body.parity).toBe("none");
  });

  it("POST /serial/connect surfaces a port-not-found error without crashing", async () => {
    const res = await fetch(`${baseUrl}/serial/connect`, { method: "POST" });
    expect(res.status).toBe(200);

    // Give the async open() a moment to fail and update status.
    await new Promise((r) => setTimeout(r, 300));
    const status = await json(await fetch(`${baseUrl}/serial`));
    expect(status.state).toBe("ERROR");
    expect(status.lastError).toMatch(/not found|unavailable/i);
  });

  it("GET /captures returns an empty list initially", async () => {
    const res = await fetch(`${baseUrl}/captures`);
    expect(await json(res)).toEqual([]);
  });

  it("POST /captures/start then /captures/stop creates a downloadable file", async () => {
    const startRes = await fetch(`${baseUrl}/captures/start`, { method: "POST" });
    expect(startRes.status).toBe(200);
    const started = await json(startRes);
    expect(started.active).toBe(true);

    const stopRes = await fetch(`${baseUrl}/captures/stop`, { method: "POST" });
    expect((await json(stopRes)).active).toBe(false);

    const list = await json(await fetch(`${baseUrl}/captures`));
    expect(list).toHaveLength(1);

    const download = await fetch(`${baseUrl}/captures/${list[0].filename}`);
    expect(download.status).toBe(200);
    const text = await download.text();
    expect(text).toContain("capture-start");
  });

  it("GET /captures/:filename rejects path traversal attempts", async () => {
    const res = await fetch(`${baseUrl}/captures/${encodeURIComponent("../../etc/passwd")}`);
    expect([400, 404]).toContain(res.status);
  });

  it("POST /replay/start returns 400 for a missing filename", async () => {
    const res = await fetch(`${baseUrl}/replay/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    expect(res.status).toBe(400);
  });

  it("POST /replay/start returns 409 for a nonexistent capture file", async () => {
    const res = await fetch(`${baseUrl}/replay/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: "nope.jsonl" })
    });
    expect(res.status).toBe(409);
  });

  it("POST /simulator/start then /simulator/stop toggles simulator state", async () => {
    const startRes = await fetch(`${baseUrl}/simulator/start`, { method: "POST" });
    expect((await json(startRes)).running).toBe(true);

    const statusRes = await fetch(`${baseUrl}/status`);
    expect((await json(statusRes)).mode).toBe("simulator");

    const stopRes = await fetch(`${baseUrl}/simulator/stop`, { method: "POST" });
    expect((await json(stopRes)).running).toBe(false);
  });
});
