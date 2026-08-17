import type { ActiveMode } from "../types";

const LABELS: Record<ActiveMode, string> = {
  live: "LIVE — connected to physical serial port",
  replay: "REPLAY MODE — playing back a captured file, not live data",
  simulator: "SIMULATOR MODE — synthetic test data, not a real scale",
  idle: "IDLE — not connected"
};

export function ModeBanner({ mode }: { mode: ActiveMode }) {
  return <div className={`mode-banner mode-${mode}`}>{LABELS[mode]}</div>;
}
