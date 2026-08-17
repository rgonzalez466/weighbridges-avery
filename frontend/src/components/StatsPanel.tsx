import type { AppStatus } from "../types";

export function StatsPanel({ status }: { status: AppStatus | null }) {
  if (!status) {
    return (
      <div className="panel">
        <p className="panel-title">Communication statistics</p>
        <p className="empty-hint">Waiting for server status...</p>
      </div>
    );
  }
  const { stats } = status;
  return (
    <div className="panel">
      <p className="panel-title">Communication statistics</p>
      <div className="field-row">
        <span className="label">Mode</span>
        <span className="value">{status.mode.toUpperCase()}</span>
      </div>
      <div className="field-row">
        <span className="label">Serial state</span>
        <span className="value">{status.serial.state}</span>
      </div>
      <div className="field-row">
        <span className="label">Bytes received</span>
        <span className="value">{stats.bytesReceived.toLocaleString()}</span>
      </div>
      <div className="field-row">
        <span className="label">Frames received</span>
        <span className="value">{stats.framesReceived.toLocaleString()}</span>
      </div>
      <div className="field-row">
        <span className="label">Decoded messages</span>
        <span className="value">{stats.decodedMessages.toLocaleString()}</span>
      </div>
      <div className="field-row">
        <span className="label">Undecoded messages</span>
        <span className="value">{stats.undecodedMessages.toLocaleString()}</span>
      </div>
      <div className="field-row">
        <span className="label">Last RX</span>
        <span className="value">{stats.lastRxAt ? new Date(stats.lastRxAt).toLocaleTimeString() : "--"}</span>
      </div>
      <div className="field-row">
        <span className="label">Capture</span>
        <span className="value">{status.capture.active ? `RECORDING (${status.capture.recordsCaptured})` : "idle"}</span>
      </div>
      <div className="field-row">
        <span className="label">Replay</span>
        <span className="value">{status.replay.state}</span>
      </div>
    </div>
  );
}
