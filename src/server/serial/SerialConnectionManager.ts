import { EventEmitter } from "node:events";
import { SerialPort } from "serialport";
import type { AppConfig } from "../config.js";
import { createLogger } from "../logging/logger.js";

const log = createLogger("serial");

export type ConnectionState = "DISCONNECTED" | "CONNECTING" | "CONNECTED" | "ERROR" | "RECONNECTING";

export interface SerialStatus {
  port: string;
  baudRate: number;
  dataBits: number;
  parity: string;
  stopBits: number;
  flowControl: string;
  state: ConnectionState;
  connectedAt: string | null;
  disconnectedAt: string | null;
  bytesReceived: number;
  lastDataAt: string | null;
  lastError: string | null;
}

function toSerialPortOptions(config: AppConfig["serial"]) {
  const flow =
    config.flowControl === "hardware"
      ? { rtscts: true }
      : config.flowControl === "software"
        ? { xon: true, xoff: true, xany: false }
        : { rtscts: false, xon: false, xoff: false, xany: false };

  return {
    path: config.port,
    baudRate: config.baudRate,
    dataBits: config.dataBits,
    parity: config.parity as "none" | "even" | "odd" | "mark" | "space",
    stopBits: config.stopBits,
    autoOpen: false,
    ...flow
  };
}

/**
 * Owns the physical serial connection: opening, closing, automatic
 * reconnection, and connection statistics. Emits raw `data` buffers and
 * `status` snapshots but knows nothing about framing or decoding - that is
 * the MessagePipeline's job, keeping hardware and protocol concerns
 * separate per the project architecture.
 */
export class SerialConnectionManager extends EventEmitter {
  private port: SerialPort | null = null;
  private state: ConnectionState = "DISCONNECTED";
  private connectedAt: string | null = null;
  private disconnectedAt: string | null = null;
  private bytesReceived = 0;
  private lastDataAt: string | null = null;
  private lastError: string | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private manualClose = false;

  constructor(private config: AppConfig) {
    super();
  }

  getStatus(): SerialStatus {
    const s = this.config.serial;
    return {
      port: s.port,
      baudRate: s.baudRate,
      dataBits: s.dataBits,
      parity: s.parity,
      stopBits: s.stopBits,
      flowControl: s.flowControl,
      state: this.state,
      connectedAt: this.connectedAt,
      disconnectedAt: this.disconnectedAt,
      bytesReceived: this.bytesReceived,
      lastDataAt: this.lastDataAt,
      lastError: this.lastError
    };
  }

  isConnected(): boolean {
    return this.state === "CONNECTED";
  }

  async connect(): Promise<void> {
    if (this.state === "CONNECTED" || this.state === "CONNECTING") {
      log.warn("Connect requested while already connected/connecting; ignoring duplicate request", {
        state: this.state
      });
      return;
    }

    this.manualClose = false;
    this.clearReconnectTimer();
    this.setState("CONNECTING");

    const options = toSerialPortOptions(this.config.serial);
    let port: SerialPort;
    try {
      port = new SerialPort(options);
    } catch (err) {
      this.lastError = classifyError(err as Error);
      log.error("Failed to construct serial port", { error: this.lastError, port: this.config.serial.port });
      this.setState("ERROR");
      this.scheduleReconnect();
      return;
    }
    this.port = port;

    port.on("data", (chunk: Buffer) => {
      this.bytesReceived += chunk.length;
      this.lastDataAt = new Date().toISOString();
      this.emit("data", chunk);
      this.emitStatus();
    });

    port.on("error", (err: Error) => {
      this.lastError = classifyError(err);
      log.error("Serial port error", { error: this.lastError, port: this.config.serial.port });
      this.setState("ERROR");
      this.scheduleReconnect();
    });

    port.on("close", () => {
      this.disconnectedAt = new Date().toISOString();
      if (!this.manualClose) {
        log.warn("Serial port closed unexpectedly", { port: this.config.serial.port });
        this.setState("ERROR");
        this.scheduleReconnect();
      } else {
        this.setState("DISCONNECTED");
      }
    });

    await new Promise<void>((resolve) => {
      port.open((err) => {
        if (err) {
          this.lastError = classifyError(err);
          log.error("Failed to open serial port", { error: this.lastError, port: this.config.serial.port });
          this.setState("ERROR");
          this.scheduleReconnect();
          resolve();
          return;
        }
        this.connectedAt = new Date().toISOString();
        this.disconnectedAt = null;
        this.lastError = null;
        this.setState("CONNECTED");
        log.info("Serial port opened", { port: this.config.serial.port, baudRate: this.config.serial.baudRate });
        resolve();
      });
    });
  }

  async disconnect(): Promise<void> {
    this.manualClose = true;
    this.clearReconnectTimer();
    if (!this.port || !this.port.isOpen) {
      this.setState("DISCONNECTED");
      return;
    }
    await new Promise<void>((resolve) => {
      this.port!.close(() => resolve());
    });
    this.setState("DISCONNECTED");
  }

  async shutdown(): Promise<void> {
    this.config = { ...this.config, serial: { ...this.config.serial, reconnect: false } };
    await this.disconnect();
  }

  private scheduleReconnect(): void {
    if (this.manualClose || !this.config.serial.reconnect) return;
    this.clearReconnectTimer();
    this.setState("RECONNECTING");
    const delay = this.config.serial.reconnectDelayMs;
    log.info("Scheduling serial reconnect", { delayMs: delay });
    this.reconnectTimer = setTimeout(() => {
      this.connect().catch((err) => log.error("Reconnect attempt failed", { error: (err as Error).message }));
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setState(state: ConnectionState): void {
    this.state = state;
    this.emitStatus();
  }

  private emitStatus(): void {
    this.emit("status", this.getStatus());
  }
}

function classifyError(err: Error): string {
  const msg = err.message || String(err);
  if (/no such file|cannot find|not found|enoent/i.test(msg)) {
    return `Port not found: ${msg}`;
  }
  if (/access denied|permission denied|resource busy|already open|eexist/i.test(msg)) {
    return `Port unavailable (in use or permission denied): ${msg}`;
  }
  return msg;
}
