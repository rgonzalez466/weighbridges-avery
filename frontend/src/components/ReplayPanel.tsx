import { useEffect, useState } from "react";
import type { ActiveMode, CaptureFileInfo, ReplayStatus } from "../types";
import { api } from "../services/api";

const SPEEDS = [0.25, 0.5, 1, 2, 5, 10];

export function ReplayPanel({
  replay,
  files,
  mode
}: {
  replay: ReplayStatus | null;
  files: CaptureFileInfo[];
  mode: ActiveMode;
}) {
  const [selected, setSelected] = useState<string>("");
  const [speed, setSpeed] = useState(1);
  const [withoutTiming, setWithoutTiming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selected && files.length > 0) setSelected(files[0].filename);
  }, [files, selected]);

  const canStart = mode !== "live" && !!selected;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.startReplay(selected, speed, withoutTiming);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      await api.stopReplay();
    } finally {
      setBusy(false);
    }
  };

  const pause = () => api.pauseReplay();
  const resume = () => api.resumeReplay();
  const changeSpeed = async (v: number) => {
    setSpeed(v);
    if (replay && replay.state !== "idle") await api.setReplaySpeed(v);
  };

  const active = replay && replay.state !== "idle";
  const progressPct = replay && replay.total > 0 ? Math.min(100, (replay.position / replay.total) * 100) : 0;

  return (
    <div className="panel">
      <p className="panel-title">
        Replay
        {replay && replay.state !== "idle" && <span className="badge badge-warn">{replay.state.toUpperCase()}</span>}
      </p>

      <div className="toolbar">
        <select value={selected} onChange={(e) => setSelected(e.target.value)} disabled={!!active}>
          {files.length === 0 && <option value="">No captures available</option>}
          {files.map((f) => (
            <option key={f.filename} value={f.filename}>
              {f.filename}
            </option>
          ))}
        </select>
        <select value={speed} onChange={(e) => changeSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
        <label style={{ fontSize: "0.8rem", display: "flex", alignItems: "center", gap: "0.3rem" }}>
          <input
            type="checkbox"
            checked={withoutTiming}
            disabled={!!active}
            onChange={(e) => setWithoutTiming(e.target.checked)}
          />
          Replay without timing
        </label>
      </div>

      {replay && replay.total > 0 && (
        <div className="field-row">
          <span className="label">Progress</span>
          <span className="value">
            {replay.position} / {replay.total} ({progressPct.toFixed(0)}%)
          </span>
        </div>
      )}

      <div className="btn-row">
        {!active ? (
          <button className="primary" disabled={busy || !canStart} onClick={start}>
            Start replay
          </button>
        ) : (
          <>
            {replay?.state === "playing" ? (
              <button disabled={busy} onClick={pause}>
                Pause
              </button>
            ) : (
              <button disabled={busy} onClick={resume}>
                Resume
              </button>
            )}
            <button className="danger" disabled={busy} onClick={stop}>
              Stop
            </button>
          </>
        )}
      </div>
      {mode === "live" && <p className="empty-hint">Disconnect the live serial port to enable replay.</p>}
      {error && (
        <p className="empty-hint" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
