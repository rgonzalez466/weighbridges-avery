import { Router, type Request, type Response, type NextFunction } from "express";
import path from "node:path";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { SerialPort } from "serialport";
import { z } from "zod";
import type { AppState } from "../AppState.js";
import { sanitizeCaptureFilename } from "../replay/filenameSafety.js";
import { REPLAY_SPEEDS } from "../replay/ReplayEngine.js";
import { createLogger } from "../logging/logger.js";

const log = createLogger("api");

class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

function asyncHandler(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
}

export function createApiRouter(app: AppState): Router {
  const router = Router();

  router.get("/status", (_req, res) => {
    res.json(app.getStatus());
  });

  router.get("/serial", (_req, res) => {
    res.json(app.serial.getStatus());
  });

  router.get(
    "/serial/ports",
    asyncHandler(async (_req, res) => {
      const ports = await SerialPort.list();
      res.json(
        ports.map((p) => ({
          path: p.path,
          manufacturer: p.manufacturer ?? null,
          serialNumber: p.serialNumber ?? null,
          pnpId: p.pnpId ?? null
        }))
      );
    })
  );

  router.post(
    "/serial/connect",
    asyncHandler(async (_req, res) => {
      try {
        await app.connectSerial();
      } catch (err) {
        throw new HttpError(409, (err as Error).message);
      }
      res.json(app.serial.getStatus());
    })
  );

  router.post(
    "/serial/disconnect",
    asyncHandler(async (_req, res) => {
      await app.disconnectSerial();
      res.json(app.serial.getStatus());
    })
  );

  router.get(
    "/captures",
    asyncHandler(async (_req, res) => {
      const captures = await app.capture.listCaptures();
      res.json(captures);
    })
  );

  router.get(
    "/captures/:filename",
    asyncHandler(async (req, res) => {
      let safeName: string;
      try {
        safeName = sanitizeCaptureFilename(req.params.filename);
      } catch (err) {
        throw new HttpError(400, (err as Error).message);
      }
      const filePath = path.join(app.config.captureDirectory, safeName);
      let fileStat;
      try {
        fileStat = await stat(filePath);
      } catch {
        throw new HttpError(404, "Capture file not found");
      }
      res.setHeader("Content-Type", "application/x-ndjson");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
      res.setHeader("Content-Length", String(fileStat.size));
      createReadStream(filePath).pipe(res);
    })
  );

  router.post(
    "/captures/start",
    asyncHandler(async (_req, res) => {
      try {
        const status = await app.capture.start(app.config.serial, app.pipeline.decoderName, app.getMode());
        res.json(status);
      } catch (err) {
        throw new HttpError(409, (err as Error).message);
      }
    })
  );

  router.post(
    "/captures/stop",
    asyncHandler(async (_req, res) => {
      const status = await app.capture.stop();
      res.json(status);
    })
  );

  const replayStartSchema = z.object({
    filename: z.string().min(1),
    speed: z
      .number()
      .refine((v) => (REPLAY_SPEEDS as readonly number[]).includes(v), "speed must be one of the supported playback speeds")
      .optional(),
    withoutTiming: z.boolean().optional()
  });

  router.post(
    "/replay/start",
    asyncHandler(async (req, res) => {
      const parsed = replayStartSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues.map((i) => i.message).join("; "));
      }
      try {
        await app.startReplay(parsed.data);
      } catch (err) {
        throw new HttpError(409, (err as Error).message);
      }
      res.json(app.replay.getStatus());
    })
  );

  router.post(
    "/replay/stop",
    asyncHandler(async (_req, res) => {
      await app.stopReplay();
      res.json(app.replay.getStatus());
    })
  );

  router.post("/replay/pause", (_req, res) => {
    res.json(app.replay.pause());
  });

  router.post("/replay/resume", (_req, res) => {
    res.json(app.replay.resume());
  });

  const speedSchema = z.object({
    speed: z.number().refine((v) => (REPLAY_SPEEDS as readonly number[]).includes(v), "unsupported speed")
  });

  router.post("/replay/speed", (req, res) => {
    const parsed = speedSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues.map((i) => i.message).join("; "));
    }
    res.json(app.replay.setSpeed(parsed.data.speed));
  });

  router.post(
    "/simulator/start",
    asyncHandler(async (_req, res) => {
      try {
        app.startSimulator();
      } catch (err) {
        throw new HttpError(409, (err as Error).message);
      }
      res.json({ running: true });
    })
  );

  router.post(
    "/simulator/stop",
    asyncHandler(async (_req, res) => {
      app.stopSimulator();
      res.json({ running: false });
    })
  );

  router.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const httpErr = err instanceof HttpError ? err : new HttpError(500, "Internal server error");
    if (httpErr.status >= 500) {
      log.error("Unhandled API error", { path: req.path, error: (err as Error)?.message ?? String(err) });
    }
    res.status(httpErr.status).json({ error: httpErr.message });
  });

  return router;
}
