# ZM305 Weighbridge Capture

A diagnostic/development tool for connecting to an **Avery Weigh-Tronix ZM305-SD1** weight
indicator over RS232, displaying raw and decoded weight data in a browser UI, recording serial
traffic to disk, and replaying captured traffic without the physical scale.

It is also intended as a foundation for later integration into a production weighbridge
application: the serial, framing, decoding, capture and replay layers are all separated and
independently testable.

> **Read this first:** the actual ZM305 continuous-output serial protocol used by *your*
> indicator has **not** been confirmed against real hardware. See
> [Important: unverified protocol](#important-unverified-protocol) below.

---

## Contents

1. [Project purpose](#project-purpose)
2. [Architecture](#architecture)
3. [Requirements](#requirements)
4. [Installation](#installation)
5. [Windows setup](#windows-setup)
6. [USB-to-RS232 adapter setup](#usb-to-rs232-adapter-setup)
7. [Identifying the Windows COM port](#identifying-the-windows-com-port)
8. [.env configuration](#env-configuration)
9. [Starting the application](#starting-the-application)
10. [Connecting to the ZM305](#connecting-to-the-zm305)
11. [Viewing raw serial data](#viewing-raw-serial-data)
12. [Viewing decoded data](#viewing-decoded-data)
13. [Capturing traffic](#capturing-traffic)
14. [Replaying captures](#replaying-captures)
15. [Simulator mode](#simulator-mode)
16. [Adding a new decoder](#adding-a-new-decoder)
17. [Troubleshooting serial communication](#troubleshooting-serial-communication)
18. [Diagnosing specific symptoms](#diagnosing-specific-symptoms)
19. [Production considerations](#production-considerations)
20. [Important: unverified protocol](#important-unverified-protocol)

---

## Project purpose

The ZM305-SD1 talks to a PC over RS232. Before any production integration can trust the data it
gets from the indicator, someone has to:

- Confirm the port actually opens with usable settings.
- Capture what the indicator really sends (byte-for-byte).
- Work out the message framing (where one message ends and the next begins).
- Work out which fields (gross/tare/net/unit/stability) are present and how they're encoded.
- Prove decoding is right against real traffic, repeatedly, without needing the scale plugged in
  every time.

This app does all of that: connect, watch raw bytes, decode with a configurable parser, record,
and replay - all through one browser UI.

## Architecture

```
Serial port (COM3 / /dev/ttyUSB0)
        │  raw bytes
        ▼
SerialConnectionManager   (open/close/reconnect, connection stats)
        │  Buffer chunks (arbitrary size, arbitrary boundaries)
        ▼
MessagePipeline
        │
        ├─ SerialBuffer        (accumulates bytes, splits on a configurable terminator)
        ├─ WeightDecoder        (raw | zm305 | custom-regex - pluggable)
        └─ WeightData / DecodedMessage events
        ▼
AppState  (arbitrates LIVE / REPLAY / SIMULATOR, tracks stats)
        │
        ├─ CaptureRecorder     (incremental JSONL writer)
        ├─ ReplayEngine        (reads JSONL, feeds the SAME MessagePipeline)
        └─ Simulator           (generates synthetic frames, feeds the SAME MessagePipeline)
        ▼
Express REST API + WebSocket  ──────────────►  React browser UI
```

Key design points:

- **The serial layer never touches decoding.** `SerialConnectionManager` only knows how to open a
  port, emit raw bytes, and track connection state.
- **Live, replay and simulator data all go through the same `MessagePipeline`.** There is exactly
  one framing implementation and one decoding call site. Replayed data is decoded by literally the
  same code that decodes live data - see `src/server/replay/ReplayEngine.ts` and
  `src/server/pipeline/MessagePipeline.ts`.
- **Raw data is never discarded**, even if a frame can't be decoded. Undecodable frames are still
  emitted as `message` events with `status: "undecoded"` and are still written to the capture file
  if a capture is active.
- **The decoder is pluggable.** `DECODER_TYPE` in `.env` selects `raw` (never decodes, just shows
  traffic), `zm305` (configurable field-pattern decoder), or `custom-regex` (single named-group
  regex, for other scale models).

Directory layout:

```
src/server/
  index.ts              application entry point (Express + WebSocket + shutdown handling)
  config.ts              .env loading & validation (zod)
  AppState.ts             composition root; arbitrates live/replay/simulator
  serial/
    SerialConnectionManager.ts   open/close/reconnect/stats
    SerialBuffer.ts               byte buffering + terminator-based framing
  decoders/
    WeightDecoder.ts    decoder interface
    RawDecoder.ts        never decodes (safe default while protocol is unknown)
    Zm305Decoder.ts       configurable field-pattern decoder for the ZM305
    CustomRegexDecoder.ts single named-group-regex decoder for other models
  pipeline/
    MessagePipeline.ts    the one shared bytes -> frames -> decoded-weight pipeline
  capture/
    CaptureRecorder.ts    incremental JSONL writer
    CaptureReader.ts       streaming JSONL reader (used by replay)
  replay/
    ReplayEngine.ts        timed/accelerated replay through MessagePipeline
    filenameSafety.ts     capture filename allow-list (path traversal defense)
  simulator/
    Simulator.ts           synthetic traffic generator for dev without hardware
  api/
    routes.ts               REST endpoints
    websocket.ts            event broadcast to the browser
  models/                  shared TypeScript types
  logging/                 structured logger

frontend/src/              React + Vite UI
captures/                   .jsonl capture files (git-ignored)
```

## Requirements

- Node.js 18.17+ (tested with Node 24)
- npm 10+ (npm workspaces are used for the frontend package)
- Windows 10/11 for connecting to a real COM port on the intended deployment machine (Linux also
  works, using a `/dev/ttyUSB0`-style device path - nothing in the architecture is Windows-specific)
- A USB-to-RS232 adapter and null-modem/straight RS232 cable to the ZM305, per your indicator's
  wiring

## Installation

```bash
git clone <this repo>
cd Avery-Weigh-Tronix_weighbridge-capture-app
npm install          # installs backend deps + the frontend workspace
cp .env.example .env # then edit .env - see "env configuration" below
```

`npm install` also fetches the `serialport` native bindings. Prebuilt binaries are shipped for
Windows x64/x86, Linux and macOS, so no build toolchain should be required in the common case.

## Windows setup

1. Plug the USB-to-RS232 adapter into a USB port.
2. Windows will normally install a driver automatically. If it doesn't, install the driver for
   your adapter's chipset (common ones: Prolific PL2303, FTDI FT232, CH340).
3. Confirm the port appears in Device Manager under **Ports (COM & LPT)**.
4. Set `SERIAL_PORT` in `.env` to that COM port (e.g. `COM3`).

## USB-to-RS232 adapter setup

Wire the adapter to the ZM305's RS232 port per the indicator's rear-panel labeling (TX/RX/GND).
If you see only garbage characters once connected, the most common causes are a wrong baud rate
or TX/RX wired reversed (try a null-modem adapter/cable if a straight-through cable produces
nothing).

## Identifying the Windows COM port

- **Device Manager** → *Ports (COM & LPT)* → look for your adapter (e.g. "Prolific USB-to-Serial
  Comm Port (COM3)").
- Or query it from this app once dependencies are installed:

  ```bash
  npx tsx -e "import('serialport').then(({SerialPort}) => SerialPort.list().then(p => console.log(p)))"
  ```

  or, with the server running, `GET /api/serial/ports` returns the same list (manufacturer,
  serial number, PnP ID) so you can match the right adapter if more than one COM port exists.
- Unplugging/replugging the adapter and watching which COM port appears/disappears in Device
  Manager is the most reliable method when multiple adapters are present.

## .env configuration

Copy `.env.example` to `.env`. **`.env` is the single source of truth** - the browser UI displays
these values but never overrides them (no config-write API is implemented, intentionally).

| Variable | Purpose |
|---|---|
| `PORT`, `HOST` | Where the Express/WebSocket server listens |
| `LOG_LEVEL` | `error` \| `warn` \| `info` \| `debug` - raw byte logging only happens at `debug` |
| `SERIAL_PORT` | `COM3` on Windows, `/dev/ttyUSB0` on Linux, etc. |
| `SERIAL_BAUD_RATE` | Default `9600`. Must match the ZM305's SETUP → port configuration. |
| `SERIAL_DATA_BITS` | `5`\|`6`\|`7`\|`8` |
| `SERIAL_PARITY` | `none`\|`even`\|`odd`\|`mark`\|`space` |
| `SERIAL_STOP_BITS` | `1`\|`1.5`\|`2` |
| `SERIAL_FLOW_CONTROL` | `none`\|`hardware` (RTS/CTS)\|`software` (XON/XOFF) |
| `SERIAL_AUTO_CONNECT` | Open the port automatically on startup |
| `SERIAL_RECONNECT` / `SERIAL_RECONNECT_DELAY_MS` | Auto-reopen after an unexpected disconnect |
| `SERIAL_BUFFER_TIMEOUT_MS` | How long unterminated bytes are held before being flushed as an "incomplete" frame (diagnostic visibility, never silently dropped) |
| `FRAME_TERMINATOR` | Message delimiter, e.g. `\r\n`. Supports `\r` `\n` `\t` `\xHH` escapes. |
| `FRAME_STRIP_TERMINATOR` | Remove the terminator from the frame passed to the decoder |
| `DECODER_TYPE` | `raw` \| `zm305` \| `custom-regex` |
| `ZM305_*_PATTERN`, `ZM305_DEFAULT_UNIT` | Field regexes for the `zm305` decoder - see below |
| `CUSTOM_DECODER_PATTERN` | Named-group regex for `custom-regex` (groups: `gross`,`tare`,`net`,`unit`,`stable`) |
| `CAPTURE_DIRECTORY` | Where `.jsonl` captures are written (default `./captures`) |
| `SIMULATOR_ENABLED`, `SIMULATOR_INTERVAL_MS` | Synthetic traffic generator for development |

Invalid or missing required values (like a blank `SERIAL_PORT`) cause the app to print a clear,
itemized validation error and exit at startup rather than run in a half-configured state.

## Starting the application

Development (backend with hot reload on port 3000, Vite dev server with API/WS proxy on 5173):

```bash
npm run dev
# open http://localhost:5173
```

Production build + run (single server on `PORT`, serving the built UI):

```bash
npm run build
npm start
# open http://localhost:3000
```

## Connecting to the ZM305

1. Set `SERIAL_PORT` (and baud/parity/etc if you know them from the indicator's SETUP menu) in
   `.env`.
2. Start the app.
3. In the **Connection** panel, click **Connect**.
4. Watch the **Raw serial console** - if the ZM305 is transmitting, bytes should appear within a
   few seconds of connecting (many indicators stream continuously; some only send on demand/print
   - check the ZM305's SETUP → port configuration for its output mode).

If nothing arrives, see [Diagnosing "no data"](#no-data-received) below.

## Viewing raw serial data

The **Raw serial console** panel shows every received chunk as `timestamp | hex | ascii`,
regardless of whether it could be decoded. Use the ASCII/HEX/Both selector to change the view.
**Pause** freezes the on-screen scroll only - capture-to-disk and the underlying statistics keep
running in the background, so pausing the UI never loses data.

## Viewing decoded data

The **Live Weight** panel shows GROSS/TARE/NET/STATUS in large industrial-style tiles, each
showing `--` (never a fabricated number) when that field hasn't been seen. The **Decoded message**
panel shows the full normalized object for the most recent frame, including whether it decoded
successfully and, if not, why.

## Capturing traffic

Click **Start capture** in the Capture panel. Traffic is written incrementally to
`./captures/zm305_<timestamp>.jsonl` (never buffered fully in memory, so long sessions are safe).
Each line is a JSON object; `dataBase64` is the byte-exact record, hex/ascii are for convenience.
Click **Stop capture** to finalize the file with a `capture-end` record. Download or re-list
previous captures from the same panel.

Both **live** and **simulator** traffic can be captured (the simulator exists specifically so you
can exercise capture+replay without hardware - captures record which mode produced them via a
`sourceMode` field in their `capture-start` metadata line, so a simulator capture is never
mistaken for real hardware data). Replaying a capture is never itself re-captured.

## Replaying captures

Open the **Replay** panel, pick a capture file, choose a playback speed (0.25x-10x) or check
**Replay without timing** to feed messages back-to-back as fast as practical. Replay feeds
captured bytes into the exact same `MessagePipeline` used for live data - decoding logic is never
duplicated. The physical serial port is never opened during replay. The mode banner at the top of
the UI switches to **REPLAY MODE** so it's never mistaken for a live reading.

## Simulator mode

Set `SIMULATOR_ENABLED=true` (or use the Simulator panel in the UI) to generate synthetic
ZM305-shaped frames (`Gross ... kg` / `Tare ... kg` / `Net ... kg`, with an occasional missing
field and occasional "unstable" ticks) at `SIMULATOR_INTERVAL_MS` and feed them into the same
pipeline as live data. This is clearly labeled **SIMULATOR MODE** in the UI and is test data only
- it is not a claim about real ZM305 behavior.

## Adding a new decoder

1. Implement `WeightDecoder` (`src/server/decoders/WeightDecoder.ts`):
   ```ts
   interface WeightDecoder {
     readonly name: string;
     decode(frame: Buffer): DecodedWeight | null;
   }
   ```
2. Register it in `src/server/decoders/index.ts`'s `createDecoder()` switch, and add the new
   `DECODER_TYPE` value to the `envSchema` enum in `src/server/config.ts`.
3. Add any decoder-specific `.env` settings following the `ZM305_*` pattern.
4. Add unit tests alongside the other decoders (`src/server/decoders/*.test.ts`), using clearly
   labeled synthetic fixtures unless you have a confirmed real capture.

No changes to the serial, framing, capture, or replay layers are required - they only depend on
the `WeightDecoder` interface.

## Troubleshooting serial communication

- Confirm the port name (`GET /api/serial/ports` or Device Manager) matches `SERIAL_PORT` exactly.
- Confirm nothing else (a terminal program, another instance of this app, etc.) has the port open.
- Confirm the ZM305's own SETUP menu (Chapter 4 of the manual) has the matching baud/parity/data
  bits/stop bits configured on the port you're wired to (Port 1 / Port 2).
- Confirm you're wired to the port the indicator is actually configured to transmit on - the
  ZM305 has multiple ports (Serial, Ethernet, USB, Wireless 802.11g per the manual's Chapter 5).

## Diagnosing specific symptoms

#### No data received
- Check `SERIAL_PORT`/wiring/adapter driver.
- Check the ZM305 is actually configured to *stream* continuously rather than only print on
  demand - the manual documents on-demand *print* formats (Chapter 5.1) but continuous output
  depends on the indicator's own port setup.
- Check TX/RX aren't swapped (try a null-modem cable/adapter).

#### Garbage characters
- Wrong baud rate is the most common cause - try the ZM305's SETUP menu value, or try the common
  rates (9600, 4800, 19200) via `.env`.
- Wrong parity/stop bits/data bits.

#### Incorrect baud rate
- The Raw Console will show consistent, repeating garbage (not random noise) when only the baud
  rate is wrong. Try each candidate rate from the ZM305's port setup.

#### COM port occupied
- The API/UI will show `state: "ERROR"` with a `lastError` mentioning "in use or permission
  denied". Close any other program using the port (PuTTY, another instance of this app, etc.).

#### Intermittent communication
- Check `SERIAL_RECONNECT`/`SERIAL_RECONNECT_DELAY_MS` are set sensibly; the connection panel
  shows `RECONNECTING` while it retries. A flaky USB adapter/cable is the most common physical
  cause.

#### Incomplete frames
- If `FRAME_TERMINATOR` doesn't match what the indicator actually sends, `SerialBuffer` will
  eventually flush an "incomplete" frame after `SERIAL_BUFFER_TIMEOUT_MS` rather than hang onto it
  forever - watch the Raw Console and Decoded panel's "undecoded" reason to diagnose the real
  terminator/framing from a live capture.

## Production considerations

- This app has no authentication; it is meant for a trusted operator network. Add
  auth/reverse-proxy protection before exposing it beyond a local/trusted segment.
- `SERIAL_AUTO_CONNECT=true` + `SERIAL_RECONNECT=true` are the settings intended for an unattended
  deployment.
- Captures accumulate on disk indefinitely under `CAPTURE_DIRECTORY` - add your own retention/
  rotation policy for long-running deployments.
- The decoder patterns are configuration, not code - once you've confirmed the real ZM305 output
  format from a capture, update `.env` (or add a dedicated decoder per
  [Adding a new decoder](#adding-a-new-decoder)) rather than hardcoding assumptions.

## Important: unverified protocol

The ZM305 Standard Indicator manual (`manual/zm305.pdf`, Chapter 5 "Communications") documents
that the indicator can communicate over Serial, Ethernet, USB and Wireless 802.11g, and shows
**on-demand print/ticket formats** (Chapter 5.1), e.g.:

```
Gross   3000 lb
Tare    1000 lb
Net     2000 lb
```

It does **not** document the byte-level layout of the indicator's *continuous* RS232 output mode
(framing, delimiters, field widths, status/motion flags, etc.). The default `zm305` decoder
patterns shipped in `.env.example` are a best-effort starting point derived from that print
format - they are:

- **Configurable behavior**: fully overridable via `ZM305_*_PATTERN` env vars, no code changes
  needed.
- **Unverified assumptions**: not confirmed against a real capture from this specific indicator.
- **Synthetic test behavior**: the unit tests and the built-in simulator use clearly-labeled
  synthetic fixtures modeled on the print format above, not confirmed real traffic.

Before relying on decoded values in production: connect to the real ZM305, use **Start capture**
to record its actual continuous output, inspect the raw hex/ascii in the Raw Console, and adjust
`ZM305_*_PATTERN` (or write a dedicated decoder) to match what the hardware actually sends. Raw
traffic is always preserved and displayed regardless of whether decoding succeeds, specifically so
this verification step is possible without guesswork.
