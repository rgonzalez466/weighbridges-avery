# CLAUDE.md

Guidance for Claude Code (or any AI agent) working in this repository.

## What this is

A Node.js/TypeScript/React tool for connecting to an Avery Weigh-Tronix ZM305-SD1 weight
indicator over RS232: it displays raw + decoded weight data live, records serial traffic to disk,
and replays captures without the physical scale. Full detail is in `README.md` - read it before
making architectural changes.

## The one rule that matters most

**The ZM305's real continuous serial output format is unconfirmed.** The manual in
`manual/zm305.pdf` only documents on-demand print formats (Chapter 5.1), not the continuous
streaming protocol. Never hardcode assumptions about message framing or field layout into the
serial/pipeline/capture/replay layers - all protocol-specific behavior belongs in the decoder
layer (`src/server/decoders/`) and is configured via `.env`, not code. If you're tempted to "fix"
decoding by special-casing something in `SerialConnectionManager`, `SerialBuffer`, or
`MessagePipeline`, stop - that logic belongs in a `WeightDecoder` implementation instead.

Corollary: raw data must never be discarded or mutated, even when it fails to decode. If you add
a code path that drops bytes on decode failure, that's a bug.

## Architecture (see README.md "Architecture" for the diagram)

```
SerialConnectionManager -> MessagePipeline(SerialBuffer -> WeightDecoder) -> AppState -> API/WS -> React UI
```

- `AppState` (`src/server/AppState.ts`) is the composition root. It owns the single
  `MessagePipeline` instance and arbitrates which source - live serial, replay, or simulator - is
  allowed to feed it. Only one is ever active at a time.
- **Replay and simulator both feed the exact same `MessagePipeline` instance as live data.** There
  is intentionally no separate decoding path for replay/simulator. If you add a new data source,
  wire it through `pipeline.ingest(chunk, source, direction)` rather than inventing a parallel
  pipeline.
- `SerialBuffer` does both byte-buffering and terminator-based framing (the spec's "SerialBuffer"
  and "FrameParser" concerns are combined into one small class here deliberately, per the project
  brief's "don't over-engineer" instruction - see the comment at the top of that file).

## Conventions

- Backend is ESM (`"type": "module"` + `moduleResolution: "NodeNext"`) - relative imports need
  explicit `.js` extensions even though the source files are `.ts` (e.g.
  `import { loadConfig } from "./config.js"`).
- `tsconfig.json` includes test files (for `npm run typecheck`); `tsconfig.build.json` excludes
  them (for `npm run build`). Keep both in sync if you change compiler options.
- Tests use Vitest, colocated as `*.test.ts` next to the module under test.
- The frontend (`frontend/`) is a separate npm workspace with its own `package.json`/`tsconfig`,
  hoisted into the root `node_modules` by npm workspaces - don't `npm install` inside `frontend/`
  directly.
- Decoder test fixtures must be clearly commented as synthetic unless they come from a real,
  confirmed ZM305 capture (none currently exist in this repo).

## Commands

```bash
npm run dev          # backend (tsx watch, :3000) + frontend (vite, :5173) concurrently
npm run build         # tsc build of backend + vite build of frontend
npm start              # run the production build (dist/server/index.js), serves built UI too
npm test                # vitest run (backend only; frontend has no test suite yet)
npm run typecheck    # tsc --noEmit for both backend and frontend
npm run lint            # eslint over src/ and frontend/src/
```

## Environment / native deps

`serialport` ships prebuilt native bindings for win32-x64 among other platforms - `npm install`
should not require a build toolchain in the common case. This repo's npm is configured with an
`allowScripts` allow-list (see `package.json`) for `@serialport/bindings-cpp` and `esbuild`; if
`npm install` reports "packages have install scripts not yet covered by allowScripts" after adding
a new native dependency, run `npm approve-scripts <pkg>` deliberately rather than blindly
approving everything.

## Known environment quirks (this workspace)

- Background processes started with `command &` in a Bash tool call are not reliably tracked by
  `$!`/PID across separate tool invocations in this sandboxed Git Bash environment - use
  `tasklist //FI "IMAGENAME eq node.exe"` / `taskkill //PID <pid> //F` (Windows tools) to find and
  stop stray `node.exe` processes left over from manual smoke testing, rather than trusting a
  remembered PID.
- A real Prolific USB-to-RS232 adapter is present on **COM3** on the development machine this was
  built on (confirmed via `GET /api/serial/ports`), matching the `.env.example` default. The cable
  is connected to the PC but was not yet wired to the physical ZM305 indicator when this project
  was built - `SerialConnectionManager` was verified to open COM3 successfully and receive zero
  bytes (expected with nothing transmitting), not to receive/decode real weight data.
