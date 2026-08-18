import { useEffect, useRef, useState } from "react";
import type {
  AppStatus,
  CaptureStatus,
  DecodedMessage,
  ReplayStatus,
  SerialFrameEvent,
  SerialRawEvent,
  SerialStatus,
  WeightUpdate,
  WsMessage
} from "../types";

export interface SocketState {
  connected: boolean;
  status: AppStatus | null;
  lastWeight: WeightUpdate | null;
  serialStatus: SerialStatus | null;
  captureStatus: CaptureStatus | null;
  replayStatus: ReplayStatus | null;
  simulatorRunning: boolean | null;
  rawEvents: SerialRawEvent[];
  frameEvents: SerialFrameEvent[];
  lastMessage: DecodedMessage | null;
}

const MAX_RAW_EVENTS = 500;

function wsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws`;
}

/**
 * Single WebSocket connection for the whole app. Raw console events are
 * appended to a capped ring buffer client-side (never the whole capture
 * history) so pausing the console UI doesn't affect what's captured to
 * disk on the server - only what's rendered.
 */
export function useSocket(paused: boolean) {
  const [state, setState] = useState<SocketState>({
    connected: false,
    status: null,
    lastWeight: null,
    serialStatus: null,
    captureStatus: null,
    replayStatus: null,
    simulatorRunning: null,
    rawEvents: [],
    frameEvents: [],
    lastMessage: null
  });
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const bufferRef = useRef<SerialRawEvent[]>([]);

  useEffect(() => {
    let socket: WebSocket;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout>;

    const connect = () => {
      if (cancelled) return;
      socket = new WebSocket(wsUrl());

      socket.onopen = () => setState((s) => ({ ...s, connected: true }));
      socket.onclose = () => {
        setState((s) => ({ ...s, connected: false }));
        reconnectTimer = setTimeout(connect, 2000);
      };
      socket.onerror = () => socket.close();

      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data) as WsMessage;
        switch (msg.type) {
          case "system:snapshot":
            setState((s) => ({
              ...s,
              status: msg.payload.status,
              lastWeight: msg.payload.lastWeight,
              serialStatus: msg.payload.status.serial,
              captureStatus: msg.payload.status.capture,
              replayStatus: msg.payload.status.replay,
              simulatorRunning: msg.payload.status.simulator.running
            }));
            break;
          case "serial:status":
            setState((s) => ({ ...s, serialStatus: msg.payload }));
            break;
          case "serial:raw":
            if (!pausedRef.current) {
              bufferRef.current = [...bufferRef.current, msg.payload].slice(-MAX_RAW_EVENTS);
              setState((s) => ({ ...s, rawEvents: bufferRef.current }));
            }
            break;
          case "serial:frame":
            setState((s) => ({ ...s, frameEvents: [...s.frameEvents, msg.payload].slice(-MAX_RAW_EVENTS) }));
            break;
          case "message":
            setState((s) => ({ ...s, lastMessage: msg.payload }));
            break;
          case "weight:update":
            setState((s) => ({ ...s, lastWeight: msg.payload }));
            break;
          case "capture:status":
            setState((s) => ({ ...s, captureStatus: msg.payload }));
            break;
          case "replay:status":
            setState((s) => ({ ...s, replayStatus: msg.payload }));
            break;
          case "simulator:status":
            setState((s) => ({ ...s, simulatorRunning: msg.payload.running }));
            break;
        }
      };
    };

    connect();
    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);

  const clearRaw = () => {
    bufferRef.current = [];
    setState((s) => ({ ...s, rawEvents: [] }));
  };

  return { ...state, clearRaw };
}
