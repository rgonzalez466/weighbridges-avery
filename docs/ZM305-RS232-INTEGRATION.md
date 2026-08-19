# Avery Weigh-Tronix ZM305 — RS232 Integration Reference

Everything in this document is either (a) taken directly from the official ZM305 manual shipped
in this repo (`manual/zm305.pdf`, "ZM305 Standard Indicator User Instructions", AWT35-501249,
Issue AE), or (b) reverse-engineered from a **real, confirmed capture** of the indicator's live
RS232 output, taken during this project on **2026-08-18**. Every claim below is labeled
**CONFIRMED** (verified against real hardware) or **UNCONFIRMED / OPEN** (a gap, an assumption,
or something that needs more data to nail down). Do not upgrade an UNCONFIRMED item to fact
without testing it against a real unit — this exact mistake (assuming the continuous stream would
spell out the manual's Format #1 field labels verbatim, e.g. matching on the literal word
`Gross`) is what broke the first integration attempt in this project.

If you are integrating this indicator into a different application, read the whole document
before writing a decoder — the "Framing recommendation" and "Open items" sections in particular
will save you time.

---

## 1. Device identification

| Field | Value | Source |
|---|---|---|
| Manufacturer | Avery Weigh-Tronix (Illinois Tool Works) | manual cover page |
| Model | **ZM305 Standard Indicator** | manual cover page |
| Manual | AWT35-501249, Issue AE (2018) — "User Instructions" | manual cover page |
| Communication ports | Serial (RS232), Ethernet, USB, 802.11g wireless | manual §5 "Communications" |
| Option card installed | Unknown — check indicator's `About → Option → Type` menu (§4.6.4) | not read on this unit |

The manual repeatedly defers deeper communications/port configuration to a **separate,
password-protected Service menu** and to "your local Avery Weigh-Tronix representative" (see
manual §5, §7.7 "Remote Display application supervisor menu": *"Configuring the port is done
through a password protected menu. Contact your supervisor or your local Avery Weigh-Tronix
representative for more information."*). This indicator is configured to output the General
Weighing application's default field set, **Format #1** (manual §5.1: Gross / Tare / Net), over
**continuous output** — it streams readings on its own rather than being polled. **The manual
only illustrates Format #1 as a print/ticket sample (§5.1) — it does not document the byte-level
continuous/streaming RS232 frame layout this integration actually uses.** Everything about the
continuous stream in this document (§4 onward) comes from a real capture, not from the manual.

---

## 2. Physical connection

- Interface: RS232 (manual §5 lists Serial as one of four port types; RS232 is the only serial
  transport this project implements/tested).
- On the development machine this project was built on: a **Prolific USB-to-RS232 adapter**,
  enumerating as **COM3** on Windows (`GET /api/serial/ports` in this repo, or Device Manager →
  Ports (COM & LPT)). This is host-specific — a different machine will assign a different COM
  port / device path (e.g. `/dev/ttyUSB0` on Linux).
- **UNCONFIRMED / OPEN**: the indicator-side connector pinout (DB9/DB25, which pins carry
  TX/RX/GND, whether hardware handshake lines are wired) was not documented or verified in this
  project — the adapter cable was simply plugged in and it worked. If you're wiring a new cable,
  consult the ZM305 Installation/Service manual (not included in this repo) or the indicator's
  connector labeling.

---

## 3. Serial port parameters (CONFIRMED)

```
Baud rate:      9600
Data bits:      8
Parity:         none
Stop bits:      1
Flow control:   none
```

i.e. **9600 8N1, no flow control**. This is the manual's own recommended starting point and was
verified to actually work against real hardware — the indicator streams readable, correctly
framed data at this configuration. These are exactly the defaults in this repo's
`.env.example` (`SERIAL_BAUD_RATE=9600`, `SERIAL_DATA_BITS=8`, `SERIAL_PARITY=none`,
`SERIAL_STOP_BITS=1`, `SERIAL_FLOW_CONTROL=none`).

**UNCONFIRMED / OPEN**: whether other baud rates are configurable on this unit (typically yes,
via the password-protected port-config menu referenced in §1), and what the indicator's current
menu-configured baud rate actually reads as (SETUP menu → port config, per manual — not read on
this unit since 9600 8N1 already worked).

---

## 4. How data arrives: continuous output, Format #1

The ZM305 is configured for **continuous output**: it **pushes** a weight reading on its own,
roughly **every 500ms**, without being polled or sent any command. This was confirmed by simply
opening the port and observing continuous incoming bytes with nothing transmitted to the
indicator (TX was never used in this project — the connection is receive-only in this
integration).

The field set being output is the General Weighing application's default, **Format #1** (manual
§5.1: Gross / Tare / Net). The manual only shows Format #1 as a labeled print/ticket sample
(`Gross 3000 lb` / `Tare 1000 lb` / `Net 2000 lb`) — it does **not** show what that data looks
like encoded for continuous RS232 transmission. **Do not expect the literal label text from the
§5.1 sample to appear on the wire** — the real byte-level encoding (§5) is a compact, unlabeled
format, confirmed only by capturing real traffic.

---

## 5. Raw wire format (CONFIRMED — captured 2026-08-18)

### 5.1 What one cycle looks like

Below is one full cycle exactly as received, byte for byte, with an object weighing **80 kg** on
the scale (control characters bracketed for readability):

```
[STX]      80kg 99[CR][LF][EOT]
```

And with **nothing on the scale** (0 kg), captured moments later — same structure, weight field
now reads `00`:

```
[STX]      00kg 99[CR][LF][EOT]
```

This repeats continuously, roughly every 500ms, for as long as the port is open.

### 5.2 Exact byte layout

Hex dump of the 80 kg cycle, 17 bytes total:

```
02 20 20 20 20 20 20 38 30 6B 67 20 39 39 0D 0A 04
```

| Offset | Byte(s) hex | ASCII | Meaning | Confidence |
|---|---|---|---|---|
| 0 | `02` | `[STX]` | Start-of-message marker (ASCII STX, 0x02) | CONFIRMED — present at the start of every cycle |
| 1–6 | `20 20 20 20 20 20` | `      ` (6 spaces) | Left-padding for the weight value field | CONFIRMED for 2-digit values (`0`–`99`) — **UNCONFIRMED how the padding shrinks/shifts for 3+ digit or negative weights**, no such capture exists yet |
| 7–8 | `38 30` | `80` | Weight value, ASCII digits, no leading zeros, no decimal point observed | CONFIRMED for whole-number values 0 and 80 |
| 9–10 | `6B 67` | `kg` | Unit of measure, always lowercase in captures | CONFIRMED (only unit ever observed on this unit — `.env`'s `ZM305_DEFAULT_UNIT=kg` matches) |
| 11 | `20` | ` ` | Single space separator | CONFIRMED |
| 12–13 | `39 39` | `99` | 2-digit trailing field | **UNCONFIRMED PURPOSE** — see §7 below. Identical (`99`) in both the 0 kg and 80 kg captures, so it does **not** appear to be a per-reading checksum of the weight text, but this has only been tested at two data points |
| 14–15 | `0D 0A` | `[CR][LF]` | End-of-line terminator | CONFIRMED |
| 16 | `04` | `[EOT]` | Trailing control byte (ASCII EOT, 0x04), sent as its own byte *after* the CRLF | CONFIRMED — present after every cycle |

The whole 17-byte cycle takes ~17.7ms to transmit at 9600 8N1 (17 bytes × 10 bits/byte ÷ 9600
baud), but the indicator only sends one cycle roughly every 500ms — i.e. it is **not** transmitting
at the link's max rate, there's a deliberate pacing/idle gap between cycles.

### 5.3 Cross-reference with the manual's Format #1

The manual's §5.1 "General App. Default (Format #1)" is the field set configured on this
indicator:

```
Gross 3000 lb
Tare  1000 lb
Net   2000 lb
```

That sample confirms *which fields* the indicator is set up to output (Gross / Tare / Net), but
only as a labeled print/ticket illustration — it is not the wire-level encoding. The real
continuous stream carries just the one weight value (§5.2), not the labeled three-line text, and
adds its own framing (`STX`...`kg`...`99`...`CRLF EOT`) that the manual doesn't show anywhere.
Treat the manual's Format #1 sample as confirmation of the configured field set only — the actual
byte-level encoding is only known from the real capture in §5.2.

---

## 6. Recommended decoding approach

### 6.1 What this project's decoder does (working, in production use here)

This repo implements a configurable regex-based decoder (`src/server/decoders/Zm305Decoder.ts`),
with the pattern supplied via `.env` rather than hardcoded, per this project's architecture
convention of keeping all protocol-specific behavior out of the transport/framing layers. The
gross-weight pattern that matches the real stream is:

```
ZM305_GROSS_PATTERN=(-?\d+(?:\.\d+)?)\s*(kg|lb|oz|g|t)\b
```

This intentionally does **not** anchor to the start of the message or require the literal word
`Gross` (the manual's Format #1 label text, per §5.3, is never reproduced verbatim on the wire)
— it just looks for the first `<number><optional whitespace><unit>` substring anywhere in the
frame. That makes it robust to leading control-character noise (see §6.2) without needing to
special-case STX/EOT in the decoder.

Real, confirmed capture fixtures and their expected decode output are in
`src/server/decoders/Zm305Decoder.test.ts`, under the `"Zm305Decoder (real ZM305
continuous-output capture)"` describe block — use these as ground truth for any reimplementation.

### 6.2 Framing: a caveat for whoever integrates this next

This app frames the byte stream by splitting on the `CRLF` terminator (`FRAME_TERMINATOR=\r\n`),
with a 100ms idle-flush safety net (`SERIAL_BUFFER_TIMEOUT_MS=100`) so partial/stalled traffic is
never silently dropped. Because the trailing `EOT` byte (§5.2, offset 16) arrives *after* the
CRLF and the next `STX` doesn't arrive for another ~480ms, **the 100ms idle timer fires in the
gap and flushes the lone EOT byte as its own separate "incomplete" frame**, before the next
`STX`+text cycle starts fresh. In practice this means the pipeline sees **two frames per weight
update**: one clean `STX + text` frame (which decodes successfully) and one lone-`EOT` frame
(which correctly fails to decode — there's no weight data in it, and per this project's
"never fabricate a value" rule, that's a null decode, not a bug). This was directly observed:
`framesReceived` came out to exactly double `decodedMessages` in live testing.

**If you're building a fresh integration and don't need to match this app's architecture**, you
can avoid that split entirely by framing on the `EOT` byte (`0x04`) as the message terminator
instead of `CRLF` — since EOT is the true last byte of each cycle, that gives you one clean frame
per reading with no separate junk frame to filter out. This project didn't need to make that
change (the decoder already ignores non-decoding frames correctly either way), but a new
implementation may prefer the cleaner framing.

### 6.3 Minimal pseudocode for a new integration

```
on each complete cycle (frame on EOT, or CRLF + discard-if-frame-is-just-0x04):
    strip leading STX (0x02) if present
    match regex: (-?\d+(?:\.\d+)?)\s*(kg|lb|oz|g|t)\b
    if no match -> no weight in this frame, do not fabricate one
    value = first capture group as a number
    unit  = second capture group
    # tare/net: not present in this stream (see §7) — do not expect them
```

---

## 7. Open items / things a new integrator should verify before depending on them

These are gaps in current knowledge, not settled facts. Get a real capture before coding against
any of them:

1. **The trailing 2-digit field (`99`)** — purpose unconfirmed. Candidates not yet ruled out:
   a fixed status/config code, a device/port ID, a checksum computed only over fixed parts of the
   frame (unlikely, since it should then vary if the algorithm covered the weight digits, but it
   didn't across the two values tested), or something tied to indicator setup that happens to be
   constant in this configuration. **To resolve**: capture across several different weight values
   (especially values requiring more digits) and see if/when it changes.
2. **Weight field width for 3+ digit values.** Only `0` and `80` (1–2 digit) have been captured.
   The padding is 6 spaces + N digits for N ≤ 2; whether the field is a fixed total width (so
   padding shrinks as digits grow) or the message simply gets longer is unconfirmed.
3. **Negative weights and decimal weights.** Never observed in a real capture. The regex above
   optimistically supports both (`-?` and an optional decimal point), matching the pattern this
   project already uses elsewhere in its decoder config, but this is unverified against real
   continuous-stream output.
4. **Tare and Net are never transmitted in this continuous stream**, even though Format #1
   nominally includes all three fields (Gross / Tare / Net, manual §5.1). Only one weight value
   comes through per cycle. If your application needs Tare/Net live, you'll need to find and
   enable a different continuous-output configuration via the indicator's password-protected port
   config menu (manual §7.7 references this menu but doesn't document its contents).
5. **Motion/instability flagging.** No motion marker (e.g. `?`, `Motion`) has ever been observed
   in a real capture — the continuous stream may not signal in-motion status at all in this mode.
   This project's decoder has a configurable `ZM305_MOTION_PATTERN` for this, but it's never
   matched real traffic; treat any "stable" flag from this decoder as provisional until a genuine
   motion/settling capture is obtained.
6. **Capacity/resolution/decimal-place configuration** (e.g. max weight, graduation size) is
   configured on the indicator itself and was not read from this unit. Don't assume a display
   range from the two data points captured here.

---

## 8. How this data was captured (reproducible)

If you need more real capture data (e.g. to resolve §7), the fastest path with this repo running
is via its own HTTP API against a live-connected serial port:

```bash
curl -X POST http://localhost:3000/api/serial/connect
curl -X POST http://localhost:3000/api/captures/start
# ... let it run, change the weight on the scale ...
curl -X POST http://localhost:3000/api/captures/stop
```

This writes an `.jsonl` file under `captures/` with one JSON record per raw serial read,
including a hex dump, base64, and ASCII rendering of every chunk received, with timestamps — see
`src/server/capture/CaptureRecorder.ts`. That raw capture is the right level of evidence to
resolve any of the open items in §7 (never work from the on-screen console alone when the goal is
a byte-exact protocol spec).

---

## 9. Summary for a from-scratch integration checklist

- [ ] Open the serial port at **9600 8N1, no flow control** (§3).
- [ ] Expect **unsolicited pushes every ~500ms**, not request/response (§4).
- [ ] Each cycle is `STX + <padded weight><unit> <2-digit field> CRLF EOT` (§5.2).
- [ ] Extract weight with a `(-?\d+(?:\.\d+)?)\s*(kg|lb|oz|g|t)\b` style pattern; don't anchor to
      the start of the frame, and don't require the manual's `Gross`/`Tare`/`Net` labels — the
      continuous Format #1 stream never reproduces them verbatim (§6.1).
- [ ] Decide your own framing strategy; consider terminating on `EOT` (`0x04`) rather than `CRLF`
      to avoid a spurious empty frame per cycle (§6.2).
- [ ] Do not assume Tare/Net will ever arrive in this mode (§7, item 4).
- [ ] Do not fabricate a value when a frame doesn't match — every frame should be preserved raw
      and reported as undecoded rather than dropped or guessed at.
- [ ] Before trusting any of §7's open items in production, get your own real capture (§8) and
      update this document.
