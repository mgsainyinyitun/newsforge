import React from "react";
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

import { DirectorScene } from "./director";
import { IllustrationStage } from "./illustrations";
import type { StoryboardScene, VideoProps } from "./types";

const SANS =
  'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const SERIF = 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif';

function clampInterpolate(
  frame: number,
  input: [number, number],
  output: [number, number],
) {
  return interpolate(frame, input, output, { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

function splitSentences(text: string): string[] {
  return (text || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function Background({ vertical }: { vertical: boolean }) {
  return (
    <AbsoluteFill style={{ backgroundColor: "#f4f1ea", overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 18% 15%, rgba(96,96,96,0.42), transparent 42%), radial-gradient(circle at 88% 75%, rgba(111,111,111,0.26), transparent 46%), linear-gradient(160deg, rgba(6,6,6,0.7), rgba(6,6,6,0.94))",
        }}
      />
      <AbsoluteFill
        style={{
          opacity: 0.25,
          backgroundImage:
            "linear-gradient(to right, rgba(161,161,161,0.15) 1px, transparent 1px), linear-gradient(to bottom, rgba(161,161,161,0.15) 1px, transparent 1px)",
          backgroundSize: vertical ? "72px 72px" : "96px 96px",
        }}
      />
    </AbsoluteFill>
  );
}

function CaptionOverlay({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const seconds = frame / fps;
  const cue = (scene.captions || []).find(
    (item) => seconds >= item.start && seconds < item.end,
  );
  if (!cue) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: vertical ? 42 : 120,
        right: vertical ? 42 : 120,
        bottom: vertical ? 170 : 90,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          maxWidth: vertical ? 960 : 1300,
          borderRadius: 18,
          backgroundColor: "rgba(6,6,6,0.82)",
          border: "1px solid rgba(161,161,161,0.22)",
          padding: vertical ? "20px 28px" : "18px 30px",
          color: "#fafafa",
          fontFamily: SANS,
          fontSize: vertical ? Math.max(34, height * 0.031) : Math.max(30, height * 0.04),
          fontWeight: 600,
          lineHeight: 1.35,
          textAlign: "center",
          textShadow: "0 2px 10px rgba(0,0,0,0.5)",
        }}
      >
        {cue.text}
      </div>
    </div>
  );
}

function SceneShell({
  scene,
  vertical,
  children,
}: {
  scene: StoryboardScene;
  vertical: boolean;
  children: React.ReactNode;
}) {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const hasDirectorPlan = Boolean(scene.edit?.shots?.length);
  const transition = hasDirectorPlan ? "none" : scene.transition || "fade";
  const enter = spring({
    frame,
    fps,
    config: { damping: 22, stiffness: 115, mass: 0.75 },
  });
  const opacity = transition === "fade" ? clampInterpolate(frame, [0, 14], [0, 1]) : 1;
  let transform = "none";
  if (transition === "slide") {
    transform = `translateX(${(1 - enter) * (vertical ? 110 : 160)}px)`;
  } else if (transition === "zoom") {
    transform = `scale(${0.9 + enter * 0.1})`;
  }
  const paddingX = 0;
  const paddingTop = 0;
  const paddingBottom = 0;
  const duration = Math.max(1, durationInFrames - 1);
  const progress = Math.min(1, Math.max(0, frame / duration));
  const camera = hasDirectorPlan
    ? "static"
    : scene.camera_move || (vertical ? "push_in" : "push_in");
  let cameraTransform = "none";
  if (camera === "push_in") {
    cameraTransform = `scale(${1 + progress * 0.065})`;
  } else if (camera === "pull_out") {
    cameraTransform = `scale(${1.065 - progress * 0.065})`;
  } else if (camera === "pan_left") {
    cameraTransform = `translateX(${interpolate(progress, [0, 1], [2.4, -2.4])}%) scale(1.055)`;
  } else if (camera === "pan_right") {
    cameraTransform = `translateX(${interpolate(progress, [0, 1], [-2.4, 2.4])}%) scale(1.055)`;
  } else {
    cameraTransform = `scale(1.012) translateY(${Math.sin(frame / 48) * 0.6}px)`;
  }
  return (
    <AbsoluteFill
      style={{
        opacity,
        transform,
        fontFamily: SANS,
        color: "#fafafa",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: `${paddingTop}px ${paddingX}px ${paddingBottom}px`,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          transform: cameraTransform,
          transformOrigin: "center center",
          willChange: "transform",
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
}

function Kicker({ text }: { text: string }) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 12,
        fontFamily: SANS,
        fontSize: 24,
        fontWeight: 700,
        letterSpacing: "0.2em",
        textTransform: "uppercase",
        color: "#bebebe",
      }}
    >
      <span
        style={{
          width: 12,
          height: 12,
          borderRadius: 99,
          backgroundColor: "#9c9c9c",
          boxShadow: "0 0 24px rgba(156,156,156,0.9)",
        }}
      />
      {text}
    </div>
  );
}

function HeadlineScene({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const text = scene.on_screen_text || splitSentences(scene.narration)[0] || scene.narration;
  const rise = spring({ frame, fps, config: { damping: 18, stiffness: 110 } });
  const lineWidth = clampInterpolate(frame, [8, 38], [0, 1]);
  return (
    <div style={{ maxWidth: vertical ? 900 : 1480 }}>
      <Kicker text="Grey Box Report" />
      <div
        style={{
          marginTop: vertical ? 42 : 34,
          fontFamily: SERIF,
          fontWeight: 800,
          fontSize: vertical ? 86 : 94,
          lineHeight: 1.08,
          letterSpacing: "-0.02em",
          color: "#ffffff",
          transform: `translateY(${(1 - rise) * 54}px)`,
          textWrap: "balance",
        }}
      >
        {text}
      </div>
      <div
        style={{
          marginTop: 38,
          height: 8,
          width: `${lineWidth * (vertical ? 60 : 46)}%`,
          minWidth: 180,
          maxWidth: vertical ? 520 : 680,
          borderRadius: 99,
          background: "linear-gradient(90deg, #7b7b7b, #9c9c9c, rgba(156,156,156,0.15))",
        }}
      />
      <div
        style={{
          marginTop: 32,
          fontFamily: SANS,
          fontSize: vertical ? 34 : 30,
          lineHeight: 1.45,
          color: "#d4d4d4",
          maxWidth: vertical ? 850 : 1200,
          opacity: clampInterpolate(frame, [16, 42], [0, 1]),
        }}
      >
        {splitSentences(scene.narration)[1] ||
          scene.visual_instructions ||
          "Verified reporting, explained clearly."}
      </div>
    </div>
  );
}

function IllustrationScene({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const { width, height } = useVideoConfig();
  return (
    <div style={{ width: "100%", height: "100%", display: "flex" }}>
      <IllustrationStage
        scene={scene}
        vertical={vertical}
        width={width}
        height={height}
      />
    </div>
  );
}

function TextScene({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const lines = splitSentences(scene.narration).slice(0, 3);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div>
      <Kicker text="Key Points" />
      <div
        style={{
          marginTop: 34,
          fontFamily: SERIF,
          fontSize: vertical ? 66 : 76,
          fontWeight: 800,
          lineHeight: 1.13,
          textWrap: "balance",
        }}
      >
        {scene.on_screen_text || lines[0] || scene.narration}
      </div>
      <div style={{ marginTop: 42, display: "flex", flexDirection: "column", gap: 24 }}>
        {lines.map((line, index) => {
          const reveal = spring({
            frame: frame - 10 - index * 8,
            fps,
            config: { damping: 18, stiffness: 110 },
          });
          return (
            <div
              key={`${index}-${line.slice(0, 20)}`}
              style={{
                display: "flex",
                gap: 18,
                alignItems: "flex-start",
                opacity: reveal,
                transform: `translateX(${(1 - reveal) * 36}px)`,
              }}
            >
              <span
                style={{
                  marginTop: 14,
                  width: 12,
                  height: 12,
                  borderRadius: 99,
                  backgroundColor: "#9c9c9c",
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: vertical ? 34 : 31,
                  lineHeight: 1.45,
                  color: "#e3e3e3",
                }}
              >
                {line}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function QuoteScene({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const appear = spring({ frame, fps, config: { damping: 18, stiffness: 90 } });
  const quote = scene.on_screen_text || splitSentences(scene.narration)[0] || scene.narration;
  return (
    <div
      style={{
        borderRadius: 32,
        borderLeft: "10px solid #7b7b7b",
        background: "rgba(23,23,23,0.72)",
        padding: vertical ? 54 : 64,
        transform: `scale(${0.96 + appear * 0.04})`,
      }}
    >
      <div
        style={{
          fontFamily: SERIF,
          fontSize: vertical ? 180 : 200,
          lineHeight: 0.6,
          color: "#9c9c9c",
          height: vertical ? 88 : 100,
        }}
      >
        “
      </div>
      <div
        style={{
          fontFamily: SERIF,
          fontSize: vertical ? 62 : 70,
          fontWeight: 700,
          lineHeight: 1.2,
          color: "#ffffff",
          textWrap: "balance",
        }}
      >
        {quote}
      </div>
      <div
        style={{
          marginTop: 32,
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: "0.16em",
          textTransform: "uppercase",
          color: "#bebebe",
        }}
      >
        Grey Box Report
      </div>
    </div>
  );
}

function TimelineScene({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const items = splitSentences(scene.narration).slice(0, 3);
  return (
    <div>
      <Kicker text="Timeline" />
      <div
        style={{
          marginTop: 32,
          fontFamily: SERIF,
          fontSize: vertical ? 60 : 68,
          fontWeight: 800,
          lineHeight: 1.14,
        }}
      >
        {scene.on_screen_text || "How it unfolded"}
      </div>
      <div
        style={{
          marginTop: 50,
          display: "flex",
          flexDirection: vertical ? "column" : "row",
          gap: vertical ? 32 : 28,
          alignItems: "stretch",
        }}
      >
        {items.map((item, index) => {
          const reveal = spring({
            frame: frame - index * 12,
            fps,
            config: { damping: 16, stiffness: 105 },
          });
          return (
            <div
              key={`${index}-${item.slice(0, 16)}`}
              style={{
                flex: 1,
                borderRadius: 24,
                border: "1px solid rgba(161,161,161,0.26)",
                backgroundColor: "rgba(23,23,23,0.7)",
                padding: vertical ? 30 : 26,
                opacity: reveal,
                transform: `translateY(${(1 - reveal) * 32}px)`,
              }}
            >
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 46,
                  height: 46,
                  borderRadius: 999,
                  backgroundColor: "#606060",
                  fontSize: 24,
                  fontWeight: 800,
                }}
              >
                {index + 1}
              </div>
              <div
                style={{
                  marginTop: 18,
                  fontSize: vertical ? 32 : 27,
                  lineHeight: 1.4,
                  color: "#e3e3e3",
                }}
              >
                {item}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChartScene({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const bars = [0.42, 0.68, 0.54, 0.86, 0.7, 0.94, 0.62];
  return (
    <div>
      <Kicker text="Data Context" />
      <div
        style={{
          marginTop: 30,
          fontFamily: SERIF,
          fontSize: vertical ? 60 : 68,
          fontWeight: 800,
          lineHeight: 1.12,
          textWrap: "balance",
        }}
      >
        {scene.on_screen_text || splitSentences(scene.narration)[0] || scene.narration}
      </div>
      <div
        style={{
          marginTop: 56,
          display: "flex",
          alignItems: "flex-end",
          gap: vertical ? 20 : 30,
          height: vertical ? 360 : 300,
          padding: "24px 28px",
          borderRadius: 28,
          border: "1px solid rgba(161,161,161,0.24)",
          backgroundColor: "rgba(23,23,23,0.65)",
        }}
      >
        {bars.map((bar, index) => {
          const reveal = spring({
            frame: frame - index * 4,
            fps,
            config: { damping: 16, stiffness: 90 },
          });
          return (
            <div
              key={index}
              style={{
                flex: 1,
                height: `${bar * 100 * reveal}%`,
                minHeight: 10,
                borderRadius: "12px 12px 4px 4px",
                background:
                  index === bars.length - 2
                    ? "linear-gradient(180deg, #bebebe, #7b7b7b)"
                    : "linear-gradient(180deg, rgba(156,156,156,0.55), rgba(96,96,96,0.3))",
              }}
            />
          );
        })}
      </div>
      <div
        style={{
          marginTop: 26,
          fontSize: 24,
          color: "#a1a1a1",
        }}
      >
        Illustrative motion graphic — see article for sourced figures.
      </div>
    </div>
  );
}

function MapScene({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pulse = spring({ frame, fps, config: { damping: 14, stiffness: 85 } });
  return (
    <div
      style={{
        display: "flex",
        flexDirection: vertical ? "column" : "row",
        gap: 52,
        alignItems: "center",
      }}
    >
      <div
        style={{
          position: "relative",
          width: vertical ? 620 : 560,
          height: vertical ? 620 : 560,
          borderRadius: 999,
          border: "1px solid rgba(161,161,161,0.22)",
          background: "radial-gradient(circle, rgba(96,96,96,0.28), rgba(23,23,23,0.3) 55%, transparent 72%)",
          flexShrink: 0,
        }}
      >
        {[0.86, 0.65, 0.45, 0.25].map((scale, index) => (
          <div
            key={index}
            style={{
              position: "absolute",
              inset: `${(1 - scale) * 50}%`,
              borderRadius: 999,
              border: "1px solid rgba(156,156,156,0.34)",
              transform: `scale(${0.82 + pulse * 0.18})`,
            }}
          />
        ))}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: 34,
            height: 34,
            marginLeft: -17,
            marginTop: -17,
            borderRadius: 999,
            backgroundColor: "#bebebe",
            boxShadow: "0 0 0 18px rgba(156,156,156,0.2), 0 0 50px rgba(156,156,156,0.9)",
          }}
        />
      </div>
      <div style={{ flex: 1 }}>
        <Kicker text="Location & Context" />
        <div
          style={{
            marginTop: 26,
            fontFamily: SERIF,
            fontSize: vertical ? 62 : 70,
            fontWeight: 800,
            lineHeight: 1.13,
            textWrap: "balance",
          }}
        >
          {scene.on_screen_text || splitSentences(scene.narration)[0] || scene.narration}
        </div>
        <div
          style={{
            marginTop: 24,
            fontSize: vertical ? 34 : 30,
            lineHeight: 1.45,
            color: "#d4d4d4",
          }}
        >
          {scene.visual_instructions || "Geographic context"}
        </div>
      </div>
    </div>
  );
}

function ClosingScene({
  scene,
  title,
  vertical,
}: {
  scene: StoryboardScene;
  title: string;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const appear = spring({ frame, fps, config: { damping: 18, stiffness: 95 } });
  return (
    <div
      style={{
        textAlign: "center",
        transform: `scale(${0.96 + appear * 0.04})`,
        opacity: appear,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 18,
          padding: "16px 28px",
          borderRadius: 18,
          backgroundColor: "#4e4e4e",
          fontSize: 30,
          fontWeight: 800,
          letterSpacing: "0.14em",
        }}
      >
        GREY BOX
      </div>
      <div
        style={{
          marginTop: 42,
          fontFamily: SERIF,
          fontSize: vertical ? 80 : 90,
          fontWeight: 800,
          lineHeight: 1.1,
          textWrap: "balance",
        }}
      >
        {scene.on_screen_text || "Read the full report"}
      </div>
      <div
        style={{
          marginTop: 28,
          fontSize: vertical ? 36 : 32,
          lineHeight: 1.45,
          color: "#d4d4d4",
        }}
      >
        {title}
      </div>
      <div
        style={{
          marginTop: 34,
          fontSize: 26,
          color: "#bebebe",
          letterSpacing: "0.08em",
        }}
      >
        Independent news, researched and explained.
      </div>
    </div>
  );
}

function SceneRenderer({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  if (scene.edit?.shots?.length) {
    return <DirectorScene scene={scene} vertical={vertical} />;
  }
  return <IllustrationScene scene={scene} vertical={vertical} />;
}

export const NewsVideo: React.FC<VideoProps> = (props) => {
  const { height, width } = useVideoConfig();
  const vertical = height >= width;
  let cursor = 0;
  const timedScenes = (props.scenes || []).map((scene) => {
    const frames = Math.max(1, Math.round((scene.duration_seconds || 3) * props.fps));
    const item = { scene, from: cursor, frames };
    cursor += frames;
    return item;
  });
  return (
    <AbsoluteFill style={{ backgroundColor: "#0b0b0b", color: "#fafafa", fontFamily: SANS }}>
      <Background vertical={vertical} />
      {timedScenes.map(({ scene, from, frames }) => (
        <Sequence key={`${scene.scene_number}-${from}`} from={from} durationInFrames={frames}>
          <SceneShell scene={scene} vertical={vertical}>
            <SceneRenderer scene={scene} vertical={vertical} />
          </SceneShell>
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
