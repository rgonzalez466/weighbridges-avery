import type { Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import type { AppState } from "../AppState.js";
import type { WeightUpdate } from "../models/WeightData.js";
import { createLogger } from "../logging/logger.js";

const log = createLogger("websocket");

const EVENT_NAMES = [
  "serial:status",
  "serial:raw",
  "serial:frame",
  "message",
  "weight:update",
  "capture:status",
  "replay:status",
  "simulator:status",
  "system:error"
] as const;

type EventName = (typeof EVENT_NAMES)[number];

function broadcast(wss: WebSocketServer, type: EventName, payload: unknown): void {
  const frame = JSON.stringify({ type, payload });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(frame);
    }
  }
}

/**
 * Bridges AppState events to connected browsers. Only individual, current
 * events are pushed (status changes, one raw chunk, one decoded message at
 * a time) - the full raw/capture history is never replayed to a newly
 * connected client, keeping updates small and event-driven.
 */
export function attachWebSocketServer(server: HttpServer, app: AppState): WebSocketServer {
  const wss = new WebSocketServer({ server, path: "/ws" });
  let lastWeight: WeightUpdate | null = null;

  app.on("serial:status", (status) => broadcast(wss, "serial:status", status));
  app.on("serial:raw", (event) => broadcast(wss, "serial:raw", event));
  app.on("serial:frame", (event) => broadcast(wss, "serial:frame", event));
  app.on("message", (event) => broadcast(wss, "message", event));
  app.on("weight:update", (weight: WeightUpdate) => {
    lastWeight = weight;
    broadcast(wss, "weight:update", weight);
  });
  app.on("capture:status", (status) => broadcast(wss, "capture:status", status));
  app.on("replay:status", (status) => broadcast(wss, "replay:status", status));
  app.on("simulator:status", (status) => broadcast(wss, "simulator:status", status));

  wss.on("connection", (socket) => {
    log.debug("WebSocket client connected");
    socket.send(JSON.stringify({ type: "system:snapshot", payload: { status: app.getStatus(), lastWeight } }));

    socket.on("error", (err) => log.warn("WebSocket client error", { error: err.message }));
  });

  wss.on("error", (err) => log.error("WebSocket server error", { error: err.message }));

  return wss;
}
