import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppState } from "./AppState.js";
import type { AppConfig } from "./config.js";
import type { WeightUpdate } from "./models/WeightData.js";

function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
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
        grossPattern: "(-?\\d+(?:\\.\\d+)?)\\s*(kg)\\b",
        tarePattern: "Tare\\s+(-?\\d+(?:\\.\\d+)?)",
        netPattern: "Net\\s+(-?\\d+(?:\\.\\d+)?)",
        motionPattern: "Motion|\\?",
        defaultUnit: "kg"
      },
      customPattern: ""
    },
    captureDirectory: "./captures",
    captureTimerSeconds: 5,
    simulator: { enabled: false, intervalMs: 1000 },
    ...overrides
  };
}

/** Feeds one frame straight into the shared pipeline, as replay/simulator sources do. */
function send(app: AppState, text: string): void {
  app.pipeline.ingest(Buffer.from(`${text}\r\n`), "simulator");
}

function nextWeightUpdate(app: AppState): Promise<WeightUpdate> {
  return new Promise((resolve) => app.once("weight:update", resolve));
}

describe("AppState capture-state tracking (CAPTURE_TIMER)", () => {
  let app: AppState;

  beforeEach(() => {
    vi.useFakeTimers();
    app = new AppState(testConfig());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is 'capturing' with zero held time on the very first reading", async () => {
    const p = nextWeightUpdate(app);
    send(app, "80kg");
    const weight = await p;
    expect(weight.captureState).toBe("capturing");
    expect(weight.stableForMs).toBe(0);
  });

  it("stays 'capturing' while the value keeps changing", async () => {
    send(app, "10kg");
    const p = nextWeightUpdate(app);
    vi.advanceTimersByTime(1000);
    send(app, "42kg");
    const weight = await p;
    expect(weight.captureState).toBe("capturing");
    expect(weight.stableForMs).toBe(0);
  });

  it("stays 'capturing' right up to CAPTURE_TIMER seconds of the same value", async () => {
    send(app, "80kg");
    const p = nextWeightUpdate(app);
    vi.advanceTimersByTime(4999);
    send(app, "80kg");
    const weight = await p;
    expect(weight.captureState).toBe("capturing");
    expect(weight.stableForMs).toBe(4999);
  });

  it("becomes 'captured' once the value has held for CAPTURE_TIMER seconds", async () => {
    send(app, "80kg");
    const p = nextWeightUpdate(app);
    vi.advanceTimersByTime(5000);
    send(app, "80kg");
    const weight = await p;
    expect(weight.captureState).toBe("captured");
    expect(weight.stableForMs).toBe(5000);
  });

  it("drops back to 'capturing' as soon as the held value changes", async () => {
    send(app, "80kg");
    vi.advanceTimersByTime(6000);
    send(app, "80kg"); // now captured

    const p = nextWeightUpdate(app);
    send(app, "81kg");
    const weight = await p;
    expect(weight.captureState).toBe("capturing");
    expect(weight.stableForMs).toBe(0);
  });

  it("resets the held-time clock while the decoder flags motion, even if the value repeats", async () => {
    send(app, "80kg");
    vi.advanceTimersByTime(6000);
    send(app, "80kg"); // captured

    const p = nextWeightUpdate(app);
    send(app, "80kg Motion");
    const weight = await p;
    expect(weight.stable).toBe(false);
    expect(weight.captureState).toBe("capturing");
    expect(weight.stableForMs).toBe(0);
  });

  it("resets capture tracking on reconnect so a stale 'captured' state doesn't leak into a new session", async () => {
    send(app, "80kg");
    vi.advanceTimersByTime(6000);
    const p1 = nextWeightUpdate(app);
    send(app, "80kg");
    expect((await p1).captureState).toBe("captured");

    await app.connectSerial().catch(() => {
      // Expected: the configured test port does not exist. connectSerial()
      // still runs its reset logic before the port-open attempt fails.
    });

    const p2 = nextWeightUpdate(app);
    send(app, "80kg");
    const weight = await p2;
    expect(weight.captureState).toBe("capturing");
    expect(weight.stableForMs).toBe(0);
  });
});
