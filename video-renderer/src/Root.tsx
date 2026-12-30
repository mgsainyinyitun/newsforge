import React from "react";
import { Composition, type CalculateMetadataFunction } from "remotion";

import { NewsVideo } from "./Video";
import type { VideoProps } from "./types";

const sampleShort: VideoProps = {
  video_id: "sample-short",
  title: "NewsForge sample short",
  format: "SHORT",
  width: 1080,
  height: 1920,
  fps: 30,
  scenes: [
    {
      scene_number: 1,
      duration_seconds: 4,
      visual_type: "headline",
      narration: "A major story is developing today.",
      on_screen_text: "A major story is developing today",
      visual_instructions: "Animated headline",
      transition: "fade",
      captions: [
        { start: 0, end: 4, text: "A major story is developing today." },
      ],
    },
  ],
  cover_image: null,
};

const sampleLong: VideoProps = {
  ...sampleShort,
  video_id: "sample-long",
  title: "NewsForge sample explainer",
  format: "LONG",
  width: 1920,
  height: 1080,
  scenes: [
    {
      ...sampleShort.scenes[0],
      duration_seconds: 6,
      captions: [{ start: 0, end: 6, text: "A major story is developing today." }],
    },
  ],
};

const calculateMetadata: CalculateMetadataFunction<VideoProps> = ({ props }) => {
  const fps = Math.max(1, props.fps || 30);
  const totalSeconds = props.scenes.reduce(
    (sum, scene) => sum + Math.max(scene.duration_seconds || 0, 0.5),
    0,
  );
  return {
    durationInFrames: Math.max(1, Math.round(totalSeconds * fps)),
    fps,
    width: props.width,
    height: props.height,
  };
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="NewsShort"
        component={NewsVideo}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={sampleShort}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="NewsExplainer"
        component={NewsVideo}
        durationInFrames={240}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={sampleLong}
        calculateMetadata={calculateMetadata}
      />
    </>
  );
};
