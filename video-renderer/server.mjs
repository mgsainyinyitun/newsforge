import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3900);
const MEDIA_ROOT = "/media";
let serveUrlPromise = null;
let queue = Promise.resolve();

function getBundle() {
  if (!serveUrlPromise) {
    serveUrlPromise = bundle({ entryPoint: path.resolve(__dirname, "src/index.ts") });
  }
  return serveUrlPromise;
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

async function renderJob(job) {
  const outputPath = String(job.outputPath || "");
  const normalized = path.resolve(outputPath);
  if (!normalized.startsWith(path.resolve(MEDIA_ROOT) + path.sep)) {
    throw new Error("outputPath must be inside /media");
  }
  const inputProps = job.inputProps || {};
  const compositionId = String(
    job.compositionId || (inputProps.format === "SHORT" ? "NewsShort" : "NewsExplainer"),
  );
  const browserExecutable =
    process.env.REMOTION_BROWSER_EXECUTABLE || undefined;

  fs.mkdirSync(path.dirname(normalized), { recursive: true });
  const serveUrl = await getBundle();
  const composition = await selectComposition({
    serveUrl,
    id: compositionId,
    inputProps,
    browserExecutable,
  });
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    outputLocation: normalized,
    inputProps,
    browserExecutable,
    concurrency: 1,
    scale: Number(job.scale || 1),
    chromiumOptions: { gl: "angle" },
  });
  return {
    ok: true,
    outputPath: normalized,
    compositionId,
    durationInFrames: composition.durationInFrames,
    fps: composition.fps,
    width: composition.width,
    height: composition.height,
  };
}

function enqueueRender(job) {
  const run = queue.then(() => renderJob(job), () => renderJob(job));
  queue = run.catch(() => undefined);
  return run;
}

const server = http.createServer(async (request, response) => {
  const send = (status, payload) => {
    const body = JSON.stringify(payload);
    response.writeHead(status, {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(body),
    });
    response.end(body);
  };

  if (request.method === "GET" && request.url === "/health") {
    return send(200, { status: "ok", service: "newsforge-video-renderer" });
  }
  if (request.method !== "POST" || request.url !== "/render") {
    return send(404, { detail: "Not found" });
  }
  try {
    const job = await readJson(request);
    const result = await enqueueRender(job);
    return send(200, result);
  } catch (error) {
    return send(500, {
      detail: error instanceof Error ? error.message : String(error),
    });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Grey Box Media video renderer listening on :${PORT}`);
});
