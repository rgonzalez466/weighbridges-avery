import { useEffect, useRef, useState } from "react";
import type { SerialRawEvent } from "../types";

type ViewMode = "ascii" | "hex" | "both";

export function RawConsole({
  events,
  paused,
  onPauseToggle,
  onClear
}: {
  events: SerialRawEvent[];
  paused: boolean;
  onPauseToggle: () => void;
  onClear: () => void;
}) {
  const [view, setView] = useState<ViewMode>("both");
  const [autoScroll, setAutoScroll] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [events, autoScroll]);

  return (
    <div className="panel">
      <p className="panel-title">Raw serial console</p>
      <div className="toolbar">
        <select value={view} onChange={(e) => setView(e.target.value as ViewMode)}>
          <option value="ascii">ASCII</option>
          <option value="hex">HEX</option>
          <option value="both">Both</option>
        </select>
        <button onClick={onClear}>Clear</button>
        <button onClick={onPauseToggle}>{paused ? "Resume" : "Pause"}</button>
        <button onClick={() => setAutoScroll((v) => !v)}>{autoScroll ? "Auto-scroll: On" : "Auto-scroll: Off"}</button>
        {paused && <span className="badge badge-warn">PAUSED (recording continues)</span>}
      </div>
      <div className="console" ref={scrollRef}>
        {events.length === 0 && <div className="empty-hint">No raw traffic yet.</div>}
        {events.map((e, i) => (
          <div className="console-line" key={i}>
            <span className={`ts ${e.direction === "TX" ? "tx" : ""}`}>{new Date(e.timestamp).toLocaleTimeString()}</span>
            <span>
              {view !== "ascii" && <span>{e.hex}</span>}
              {view === "both" && <span> | </span>}
              {view !== "hex" && <span>{e.ascii}</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
