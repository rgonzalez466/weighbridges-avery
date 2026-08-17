import type { AppStatus, CaptureFileInfo, CaptureStatus, ReplayStatus, SerialStatus } from "../types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init
  });
  if (!res.ok) {
    let message = `Request failed: ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore body parse failure */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getStatus: () => request<AppStatus>("/status"),
  getSerialStatus: () => request<SerialStatus>("/serial"),
  listPorts: () => request<Array<{ path: string; manufacturer: string | null }>>("/serial/ports"),
  connectSerial: () => request<SerialStatus>("/serial/connect", { method: "POST" }),
  disconnectSerial: () => request<SerialStatus>("/serial/disconnect", { method: "POST" }),

  listCaptures: () => request<CaptureFileInfo[]>("/captures"),
  startCapture: () => request<CaptureStatus>("/captures/start", { method: "POST" }),
  stopCapture: () => request<CaptureStatus>("/captures/stop", { method: "POST" }),
  captureDownloadUrl: (filename: string) => `/api/captures/${encodeURIComponent(filename)}`,

  startReplay: (filename: string, speed: number, withoutTiming: boolean) =>
    request<ReplayStatus>("/replay/start", {
      method: "POST",
      body: JSON.stringify({ filename, speed, withoutTiming })
    }),
  stopReplay: () => request<ReplayStatus>("/replay/stop", { method: "POST" }),
  pauseReplay: () => request<ReplayStatus>("/replay/pause", { method: "POST" }),
  resumeReplay: () => request<ReplayStatus>("/replay/resume", { method: "POST" }),
  setReplaySpeed: (speed: number) => request<ReplayStatus>("/replay/speed", { method: "POST", body: JSON.stringify({ speed }) }),

  startSimulator: () => request<{ running: boolean }>("/simulator/start", { method: "POST" }),
  stopSimulator: () => request<{ running: boolean }>("/simulator/stop", { method: "POST" })
};
