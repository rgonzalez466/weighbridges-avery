import "dotenv/config";
import { z } from "zod";

const boolString = z
  .string()
  .default("false")
  .transform((v) => v.trim().toLowerCase())
  .pipe(z.enum(["true", "false"]))
  .transform((v) => v === "true");

const intString = (fallback: number) =>
  z
    .string()
    .default(String(fallback))
    .transform((v) => Number(v))
    .pipe(z.number().int());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: intString(3000),
  HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z.enum(["error", "warn", "info", "debug"]).default("info"),

  SERIAL_PORT: z.string().min(1, "SERIAL_PORT must not be empty"),
  SERIAL_BAUD_RATE: intString(9600).pipe(z.number().int().positive()),
  SERIAL_DATA_BITS: z
    .string()
    .default("8")
    .transform((v) => Number(v))
    .pipe(z.union([z.literal(5), z.literal(6), z.literal(7), z.literal(8)])),
  SERIAL_PARITY: z.enum(["none", "even", "odd", "mark", "space"]).default("none"),
  SERIAL_STOP_BITS: z
    .string()
    .default("1")
    .transform((v) => Number(v))
    .pipe(z.union([z.literal(1), z.literal(1.5), z.literal(2)])),
  SERIAL_FLOW_CONTROL: z.enum(["none", "hardware", "software"]).default("none"),
  SERIAL_PROTOCOL: z.string().default("rs232"),
  SERIAL_ENCODING: z.string().default("ascii"),
  SERIAL_BUFFER_TIMEOUT_MS: intString(100).pipe(z.number().int().nonnegative()),
  SERIAL_AUTO_CONNECT: boolString,
  SERIAL_RECONNECT: boolString,
  SERIAL_RECONNECT_DELAY_MS: intString(3000).pipe(z.number().int().nonnegative()),

  FRAME_STRATEGY: z.enum(["terminator"]).default("terminator"),
  FRAME_TERMINATOR: z.string().default("\\r\\n"),
  FRAME_STRIP_TERMINATOR: z
    .string()
    .default("true")
    .transform((v) => v.trim().toLowerCase())
    .pipe(z.enum(["true", "false"]))
    .transform((v) => v === "true"),

  DECODER_TYPE: z.enum(["raw", "zm305", "custom-regex"]).default("zm305"),
  ZM305_GROSS_PATTERN: z.string().default("Gross\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?"),
  ZM305_TARE_PATTERN: z.string().default("Tare\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?"),
  ZM305_NET_PATTERN: z.string().default("Net\\s+(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z%]+)?"),
  ZM305_MOTION_PATTERN: z.string().default("Motion|MOTION|\\?"),
  ZM305_DEFAULT_UNIT: z.string().default("kg"),
  CUSTOM_DECODER_PATTERN: z.string().default(""),

  CAPTURE_DIRECTORY: z.string().default("./captures"),
  CAPTURE_TIMER: intString(5).pipe(z.number().int().positive()),

  SIMULATOR_ENABLED: boolString,
  SIMULATOR_INTERVAL_MS: intString(1000).pipe(z.number().int().positive())
});

export type SerialParity = z.infer<typeof envSchema>["SERIAL_PARITY"];
export type SerialFlowControl = z.infer<typeof envSchema>["SERIAL_FLOW_CONTROL"];

export interface AppConfig {
  nodeEnv: "development" | "production" | "test";
  port: number;
  host: string;
  logLevel: "error" | "warn" | "info" | "debug";

  serial: {
    port: string;
    baudRate: number;
    dataBits: 5 | 6 | 7 | 8;
    parity: SerialParity;
    stopBits: 1 | 1.5 | 2;
    flowControl: SerialFlowControl;
    protocol: string;
    encoding: string;
    bufferTimeoutMs: number;
    autoConnect: boolean;
    reconnect: boolean;
    reconnectDelayMs: number;
  };

  frame: {
    strategy: "terminator";
    terminator: string;
    stripTerminator: boolean;
  };

  decoder: {
    type: "raw" | "zm305" | "custom-regex";
    zm305: {
      grossPattern: string;
      tarePattern: string;
      netPattern: string;
      motionPattern: string;
      defaultUnit: string;
    };
    customPattern: string;
  };

  captureDirectory: string;
  captureTimerSeconds: number;

  simulator: {
    enabled: boolean;
    intervalMs: number;
  };
}

/** Unescapes JS-style \r \n \t \xHH sequences typed in an env value. */
export function unescapeControlChars(input: string): string {
  return input.replace(/\\r|\\n|\\t|\\x([0-9a-fA-F]{2})/g, (match, hex) => {
    switch (match) {
      case "\\r":
        return "\r";
      case "\\n":
        return "\n";
      case "\\t":
        return "\t";
      default:
        return String.fromCharCode(parseInt(hex, 16));
    }
  });
}

export class ConfigValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "ConfigValidationError";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new ConfigValidationError(issues);
  }
  const e = parsed.data;

  if (e.DECODER_TYPE === "custom-regex" && !e.CUSTOM_DECODER_PATTERN.trim()) {
    throw new ConfigValidationError([
      "CUSTOM_DECODER_PATTERN must be set when DECODER_TYPE=custom-regex"
    ]);
  }

  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    host: e.HOST,
    logLevel: e.LOG_LEVEL,
    serial: {
      port: e.SERIAL_PORT,
      baudRate: e.SERIAL_BAUD_RATE,
      dataBits: e.SERIAL_DATA_BITS,
      parity: e.SERIAL_PARITY,
      stopBits: e.SERIAL_STOP_BITS,
      flowControl: e.SERIAL_FLOW_CONTROL,
      protocol: e.SERIAL_PROTOCOL,
      encoding: e.SERIAL_ENCODING,
      bufferTimeoutMs: e.SERIAL_BUFFER_TIMEOUT_MS,
      autoConnect: e.SERIAL_AUTO_CONNECT,
      reconnect: e.SERIAL_RECONNECT,
      reconnectDelayMs: e.SERIAL_RECONNECT_DELAY_MS
    },
    frame: {
      strategy: e.FRAME_STRATEGY,
      terminator: unescapeControlChars(e.FRAME_TERMINATOR),
      stripTerminator: e.FRAME_STRIP_TERMINATOR
    },
    decoder: {
      type: e.DECODER_TYPE,
      zm305: {
        grossPattern: e.ZM305_GROSS_PATTERN,
        tarePattern: e.ZM305_TARE_PATTERN,
        netPattern: e.ZM305_NET_PATTERN,
        motionPattern: e.ZM305_MOTION_PATTERN,
        defaultUnit: e.ZM305_DEFAULT_UNIT
      },
      customPattern: e.CUSTOM_DECODER_PATTERN
    },
    captureDirectory: e.CAPTURE_DIRECTORY,
    captureTimerSeconds: e.CAPTURE_TIMER,
    simulator: {
      enabled: e.SIMULATOR_ENABLED,
      intervalMs: e.SIMULATOR_INTERVAL_MS
    }
  };
}
