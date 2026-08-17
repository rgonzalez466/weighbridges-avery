import { useState } from "react";
import type { ActiveMode, SerialStatus } from "../types";
import { api } from "../services/api";

function badgeClass(state: string): string {
  if (state === "CONNECTED") return "badge badge-connected";
  if (state === "ERROR") return "badge badge-error";
  if (state === "CONNECTING" || state === "RECONNECTING") return "badge badge-warn";
  return "badge badge-neutral";
}

export function ConnectionPanel({ serial, mode }: { serial: SerialStatus | null; mode: ActiveMode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canConnect = mode !== "replay" && mode !== "simulator";

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.connectSerial();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.disconnectSerial();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <p className="panel-title">
        Connection
        {serial && <span className={badgeClass(serial.state)}>{serial.state}</span>}
      </p>
      {serial ? (
        <>
          <div className="field-row">
            <span className="label">Port</span>
            <span className="value">{serial.port}</span>
          </div>
          <div className="field-row">
            <span className="label">Baud rate</span>
            <span className="value">{serial.baudRate}</span>
          </div>
          <div className="field-row">
            <span className="label">Data bits</span>
            <span className="value">{serial.dataBits}</span>
          </div>
          <div className="field-row">
            <span className="label">Parity</span>
            <span className="value">{serial.parity}</span>
          </div>
          <div className="field-row">
            <span className="label">Stop bits</span>
            <span className="value">{serial.stopBits}</span>
          </div>
          <div className="field-row">
            <span className="label">Flow control</span>
            <span className="value">{serial.flowControl}</span>
          </div>
          <div className="field-row">
            <span className="label">Connected since</span>
            <span className="value">{serial.connectedAt ? new Date(serial.connectedAt).toLocaleTimeString() : "--"}</span>
          </div>
          <div className="field-row">
            <span className="label">Bytes received</span>
            <span className="value">{serial.bytesReceived.toLocaleString()}</span>
          </div>
          <div className="field-row">
            <span className="label">Last data</span>
            <span className="value">{serial.lastDataAt ? new Date(serial.lastDataAt).toLocaleTimeString() : "--"}</span>
          </div>
          <div className="field-row">
            <span className="label">Last error</span>
            <span className="value">{serial.lastError ?? "--"}</span>
          </div>
        </>
      ) : (
        <p className="empty-hint">Waiting for server status...</p>
      )}

      <div className="btn-row">
        {serial?.state === "CONNECTED" || serial?.state === "CONNECTING" || serial?.state === "RECONNECTING" ? (
          <button className="danger" disabled={busy} onClick={disconnect}>
            Disconnect
          </button>
        ) : (
          <button className="primary" disabled={busy || !canConnect} onClick={connect} title={!canConnect ? "Stop replay/simulator first" : undefined}>
            Connect
          </button>
        )}
      </div>
      {error && (
        <p className="empty-hint" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
      <p className="empty-hint" style={{ marginTop: "0.5rem" }}>
        Settings are read from the server .env file and cannot be changed from this UI.
      </p>
    </div>
  );
}
