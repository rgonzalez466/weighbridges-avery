import { useEffect, useState } from "react";
import { useSocket } from "./hooks/useSocket";
import { ModeBanner } from "./components/ModeBanner";
import { ConnectionPanel } from "./components/ConnectionPanel";
import { LiveWeightPanel } from "./components/LiveWeightPanel";
import { StatsPanel } from "./components/StatsPanel";
import { RawConsole } from "./components/RawConsole";
import { DecodedPanel } from "./components/DecodedPanel";
import { CapturePanel } from "./components/CapturePanel";
import { ReplayPanel } from "./components/ReplayPanel";
import { SimulatorPanel } from "./components/SimulatorPanel";
import type { CaptureFileInfo } from "./types";

export default function App() {
  const [paused, setPaused] = useState(false);
  const socket = useSocket(paused);
  const [captureFiles, setCaptureFiles] = useState<CaptureFileInfo[]>([]);

  useEffect(() => {
    document.title = "ZM305 Weighbridge Capture";
  }, []);

  const mode = socket.status?.mode ?? "idle";

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-title">
          ZM305 Weighbridge Capture
          <span className="sub">Avery Weigh-Tronix ZM305-SD1 diagnostic tool</span>
        </div>
        <div className={socket.connected ? "badge badge-connected" : "badge badge-error"}>
          {socket.connected ? "UI LINK OK" : "UI LINK LOST"}
        </div>
      </header>

      <div style={{ padding: "0.75rem 1rem 0" }}>
        <ModeBanner mode={mode} />
      </div>

      <div className="layout">
        <aside className="sidebar">
          <ConnectionPanel serial={socket.serialStatus} mode={mode} />
          <SimulatorPanel running={socket.simulatorRunning} mode={mode} />
          <StatsPanel status={socket.status} />
        </aside>

        <main className="main">
          <LiveWeightPanel weight={socket.lastWeight} decoder={socket.status?.decoder ?? "--"} />
          <DecodedPanel message={socket.lastMessage} />
          <RawConsole events={socket.rawEvents} paused={paused} onPauseToggle={() => setPaused((p) => !p)} onClear={socket.clearRaw} />
          <CapturePanel capture={socket.captureStatus} onListChange={setCaptureFiles} />
          <ReplayPanel replay={socket.replayStatus} files={captureFiles} mode={mode} />
        </main>
      </div>

      <footer className="footer-note">
        The default ZM305 decoder patterns are derived from the indicator's demand-print format and are unverified
        against real continuous serial output — confirm against a genuine capture before relying on decoded values.
      </footer>
    </div>
  );
}
