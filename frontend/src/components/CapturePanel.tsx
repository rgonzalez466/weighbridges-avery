import { useEffect, useState } from "react";
import type { CaptureFileInfo, CaptureStatus } from "../types";
import { api } from "../services/api";

function formatDuration(startedAt: string | null): string {
  if (!startedAt) return "--";
  const ms = Date.now() - new Date(startedAt).getTime();
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

export function CapturePanel({ capture, onListChange }: { capture: CaptureStatus | null; onListChange?: (files: CaptureFileInfo[]) => void }) {
  const [files, setFiles] = useState<CaptureFileInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);

  const refresh = async () => {
    const list = await api.listCaptures();
    setFiles(list);
    onListChange?.(list);
  };

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    if (!capture?.active) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [capture?.active]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.startCapture();
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.stopCapture();
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <p className="panel-title">
        Capture
        {capture?.active && <span className="badge badge-connected">RECORDING</span>}
      </p>
      <div className="field-row">
        <span className="label">Filename</span>
        <span className="value">{capture?.filename ?? "--"}</span>
      </div>
      <div className="field-row">
        <span className="label">Started</span>
        <span className="value">{capture?.startedAt ? new Date(capture.startedAt).toLocaleTimeString() : "--"}</span>
      </div>
      <div className="field-row">
        <span className="label">Duration</span>
        <span className="value">{capture?.active ? formatDuration(capture.startedAt) : "--"}</span>
      </div>
      <div className="field-row">
        <span className="label">Bytes captured</span>
        <span className="value">{capture?.bytesCaptured?.toLocaleString() ?? "0"}</span>
      </div>
      <div className="field-row">
        <span className="label">Records captured</span>
        <span className="value">{capture?.recordsCaptured?.toLocaleString() ?? "0"}</span>
      </div>
      <div className="btn-row">
        {capture?.active ? (
          <button className="danger" disabled={busy} onClick={stop}>
            Stop capture
          </button>
        ) : (
          <button className="primary" disabled={busy} onClick={start}>
            Start capture
          </button>
        )}
        <button disabled={busy} onClick={refresh}>
          Refresh list
        </button>
      </div>
      {error && (
        <p className="empty-hint" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}

      <p className="panel-title" style={{ marginTop: "1rem" }}>
        Previous captures
      </p>
      {files.length === 0 && <p className="empty-hint">No captures yet.</p>}
      {files.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>File</th>
              <th>Size</th>
              <th>Modified</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.filename}>
                <td>{f.filename}</td>
                <td>{(f.sizeBytes / 1024).toFixed(1)} KB</td>
                <td>{new Date(f.modifiedAt).toLocaleString()}</td>
                <td>
                  <a href={api.captureDownloadUrl(f.filename)} target="_blank" rel="noreferrer">
                    Download
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
