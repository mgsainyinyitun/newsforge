import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  return process.argv[index + 1] || fallback;
}

const inputPath = arg("--input");
const outputPath = arg("--output");
if (!inputPath || !outputPath) {
  console.error("Usage: node render.mjs --input job.json --output out.mp4");
  process.exit(1);
}

const job = JSON.parse(fs.readFileSync(inputPath, "utf8"));
const inputProps = job.inputProps || job;
const compositionId =
  job.compositionId ||
  arg("--composition", inputProps.format === "SHORT" ? "NewsShort" : "NewsExplainer");
const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || undefined;

fs.mkdirSync(path.dirname(outputPath), { recursive: true });

const serveUrl = await bundle({
  entryPoint: path.resolve(__dirname, "src/index.ts"),
});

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
  outputLocation: outputPath,
  inputProps,
  browserExecutable,
  concurrency: 1,
  chromiumOptions: {
    gl: "angle",
  },
});

console.log(
  JSON.stringify({
    output: outputPath,
    compositionId,
    durationInFrames: composition.durationInFrames,
    fps: composition.fps,
    width: composition.width,
    height: composition.height,
  }),
);
