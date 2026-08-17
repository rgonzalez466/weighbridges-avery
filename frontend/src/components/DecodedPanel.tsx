import type { DecodedMessage } from "../types";

export function DecodedPanel({ message }: { message: DecodedMessage | null }) {
  return (
    <div className="panel">
      <p className="panel-title">
        Decoded message
        {message && (
          <span className={message.status === "decoded" ? "badge badge-connected" : "badge badge-neutral"}>
            {message.status.toUpperCase()}
          </span>
        )}
      </p>
      {!message && <p className="empty-hint">No frames received yet.</p>}
      {message && (
        <>
          <div className="field-row">
            <span className="label">Timestamp</span>
            <span className="value">{new Date(message.timestamp).toLocaleTimeString()}</span>
          </div>
          <div className="field-row">
            <span className="label">Sequence</span>
            <span className="value">{message.sequence}</span>
          </div>
          <div className="field-row">
            <span className="label">Source</span>
            <span className="value">{message.source}</span>
          </div>
          {message.status === "decoded" && message.weight ? (
            <>
              <div className="field-row">
                <span className="label">Gross</span>
                <span className="value">{message.weight.gross ?? "--"}</span>
              </div>
              <div className="field-row">
                <span className="label">Tare</span>
                <span className="value">{message.weight.tare ?? "--"}</span>
              </div>
              <div className="field-row">
                <span className="label">Net</span>
                <span className="value">{message.weight.net ?? "--"}</span>
              </div>
              <div className="field-row">
                <span className="label">Unit</span>
                <span className="value">{message.weight.unit ?? "--"}</span>
              </div>
              <div className="field-row">
                <span className="label">Stable</span>
                <span className="value">{message.weight.stable === null ? "--" : message.weight.stable ? "YES" : "NO"}</span>
              </div>
            </>
          ) : (
            <div className="field-row">
              <span className="label">Reason</span>
              <span className="value">{message.reason ?? "Unrecognized frame"}</span>
            </div>
          )}
          <div className="field-row">
            <span className="label">Raw</span>
            <span className="value">{JSON.stringify(message.raw)}</span>
          </div>
        </>
      )}
    </div>
  );
}
