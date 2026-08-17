import express from "express";
import cors from "cors";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { ConfigValidationError, loadConfig } from "./config.js";
import { setLogLevel, createLogger } from "./logging/logger.js";
import { AppState } from "./AppState.js";
import { createApiRouter } from "./api/routes.js";
import { attachWebSocketServer } from "./api/websocket.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  setLogLevel(config.logLevel);
  const log = createLogger("bootstrap");

  const app = new AppState(config);

  const expressApp = express();
  expressApp.use(cors());
  expressApp.use(express.json({ limit: "1mb" }));
  expressApp.use("/api", createApiRouter(app));

  // Serve the built frontend in production. Never serves the project root,
  // so .env and server source are never reachable over HTTP.
  const frontendDist = path.join(__dirname, "..", "..", "frontend", "dist");
  if (existsSync(frontendDist)) {
    expressApp.use(express.static(frontendDist));
    expressApp.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(frontendDist, "index.html"));
    });
  }

  const server = http.createServer(expressApp);
  attachWebSocketServer(server, app);

  server.listen(config.port, config.host, () => {
    log.info("Server listening", { host: config.host, port: config.port, mode: config.nodeEnv });
    log.info("Decoder configured", { type: config.decoder.type });
  });

  if (config.simulator.enabled) {
    log.info("Simulator enabled at startup - generating SYNTHETIC data, not live scale data");
    app.startSimulator();
  } else if (config.serial.autoConnect) {
    log.info("Auto-connecting to serial port", { port: config.serial.port });
    app.connectSerial().catch((err) => log.error("Auto-connect failed", { error: (err as Error).message }));
  }

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info("Shutting down", { signal });
    server.close();
    await app.shutdown();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Fatal error during startup:", err);
  process.exit(1);
});
