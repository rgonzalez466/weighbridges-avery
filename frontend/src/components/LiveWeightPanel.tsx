import type { WeightUpdate } from "../types";

function fmt(value: number | null): string {
  return value === null || value === undefined ? "--" : value.toLocaleString();
}

export function LiveWeightPanel({ weight, decoder }: { weight: WeightUpdate | null; decoder: string }) {
  const stableClass = weight?.stable === true ? "status-stable" : weight?.stable === false ? "status-unstable" : "status-unknown";
  const stableText = weight?.stable === true ? "STABLE" : weight?.stable === false ? "UNSTABLE" : "--";

  const captureClass =
    weight?.captureState === "captured" ? "status-stable" : weight?.captureState === "capturing" ? "status-unstable" : "status-unknown";
  const captureText =
    weight?.captureState === "captured" ? "WEIGHT CAPTURED" : weight?.captureState === "capturing" ? "CAPTURING WEIGHT..." : "--";

  return (
    <div className="panel">
      <p className="panel-title">Live Weight</p>
      <div className="weight-panel">
        <div className="weight-tile">
          <div className="weight-label">Gross</div>
          <div className="weight-value">
            {fmt(weight?.gross ?? null)}
            {weight?.gross != null && <span className="weight-unit">{weight.unit ?? ""}</span>}
          </div>
        </div>
        <div className="weight-tile">
          <div className="weight-label">Tare</div>
          <div className="weight-value">
            {fmt(weight?.tare ?? null)}
            {weight?.tare != null && <span className="weight-unit">{weight.unit ?? ""}</span>}
          </div>
        </div>
        <div className="weight-tile">
          <div className="weight-label">Net</div>
          <div className="weight-value">
            {fmt(weight?.net ?? null)}
            {weight?.net != null && <span className="weight-unit">{weight.unit ?? ""}</span>}
          </div>
        </div>
      </div>
      <div className="weight-panel" style={{ marginTop: "0.75rem" }}>
        <div className={`weight-tile status-tile ${stableClass}`}>
          <div className="weight-label">Status</div>
          <div className="weight-value">{stableText}</div>
        </div>
        <div className={`weight-tile status-tile ${captureClass}`}>
          <div className="weight-label">Capture</div>
          <div className="weight-value">{captureText}</div>
        </div>
      </div>
      <div className="meta-row">
        <span>Last update: {weight ? new Date(weight.timestamp).toLocaleTimeString() : "--"}</span>
        <span>Decoder: {decoder}{weight && weight.decoder !== decoder ? ` (msg: ${weight.decoder})` : ""}</span>
      </div>
    </div>
  );
}
