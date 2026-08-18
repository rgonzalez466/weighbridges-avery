import { describe, expect, it } from "vitest";
import { SerialConnectionManager } from "./SerialConnectionManager.js";
import type { AppConfig } from "../config.js";

function testConfig(overrides: Partial<AppConfig["serial"]> = {}): AppConfig {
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
      reconnectDelayMs: 1000,
      ...overrides
    },
    frame: { strategy: "terminator", terminator: "\r\n", stripTerminator: true },
    decoder: { type: "raw", zm305: { grossPattern: "", tarePattern: "", netPattern: "", motionPattern: "", defaultUnit: "" }, customPattern: "" },
    captureDirectory: "./captures",
    captureTimerSeconds: 5,
    simulator: { enabled: false, intervalMs: 1000 }
  };
}

describe("SerialConnectionManager", () => {
  it("starts in DISCONNECTED state and exposes the configured parameters", () => {
    const manager = new SerialConnectionManager(testConfig());
    const status = manager.getStatus();
    expect(status.state).toBe("DISCONNECTED");
    expect(status.port).toBe("ZM305-TEST-PORT-DOES-NOT-EXIST");
    expect(status.baudRate).toBe(9600);
  });

  it("transitions to ERROR (not a thrown exception) when the port cannot be found/opened", async () => {
    const manager = new SerialConnectionManager(testConfig());
    await manager.connect();
    await new Promise((r) => setTimeout(r, 300));
    const status = manager.getStatus();
    expect(status.state).toBe("ERROR");
    expect(status.lastError).toBeTruthy();
  });

  it("ignores a duplicate connect() call while already connecting", async () => {
    const manager = new SerialConnectionManager(testConfig());
    const first = manager.connect();
    const second = manager.connect();
    await Promise.all([first, second]);
    // No throw, and state settles to a terminal, non-duplicated state.
    expect(["ERROR", "RECONNECTING"]).toContain(manager.getStatus().state);
  });

  it("disconnect() on a never-connected manager is a safe no-op", async () => {
    const manager = new SerialConnectionManager(testConfig());
    await manager.disconnect();
    expect(manager.getStatus().state).toBe("DISCONNECTED");
  });
});
