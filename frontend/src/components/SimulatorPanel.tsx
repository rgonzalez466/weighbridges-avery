import { useState } from "react";
import type { ActiveMode } from "../types";
import { api } from "../services/api";

export function SimulatorPanel({ running, mode }: { running: boolean | null; mode: ActiveMode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canStart = mode !== "live" && mode !== "replay";

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.startSimulator();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    setBusy(true);
    try {
      await api.stopSimulator();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <p className="panel-title">
        Simulator
        {running && <span className="badge badge-connected">RUNNING</span>}
      </p>
      <p className="empty-hint">Generates synthetic ZM305-like frames for development without hardware.</p>
      <div className="btn-row">
        {running ? (
          <button className="danger" disabled={busy} onClick={stop}>
            Stop simulator
          </button>
        ) : (
          <button disabled={busy || !canStart} onClick={start}>
            Start simulator
          </button>
        )}
      </div>
      {error && (
        <p className="empty-hint" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
