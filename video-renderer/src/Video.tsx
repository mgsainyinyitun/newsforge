import React from "react";
import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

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

function Background({ cover, vertical }: { cover?: string | null; vertical: boolean }) {
  return (
    <AbsoluteFill style={{ backgroundColor: "#070b18", overflow: "hidden" }}>
      {cover ? (
        <Img
          src={cover}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.22,
            filter: "saturate(0.85) blur(1px)",
          }}
        />
      ) : null}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 18% 15%, rgba(37,99,235,0.42), transparent 42%), radial-gradient(circle at 88% 75%, rgba(99,102,241,0.26), transparent 46%), linear-gradient(160deg, rgba(2,6,23,0.7), rgba(2,6,23,0.94))",
        }}
      />
      <AbsoluteFill
        style={{
          opacity: 0.25,
          backgroundImage:
            "linear-gradient(to right, rgba(148,163,184,0.15) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.15) 1px, transparent 1px)",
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
          backgroundColor: "rgba(2,6,23,0.82)",
          border: "1px solid rgba(148,163,184,0.22)",
          padding: vertical ? "20px 28px" : "18px 30px",
          color: "#f8fafc",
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
  const { fps, width, height } = useVideoConfig();
  const transition = scene.transition || "fade";
  const opacity = transition === "fade" ? clampInterpolate(frame, [0, 12], [0, 1]) : 1;
  let transform = "none";
  if (transition === "slide") {
    const offset = interpolate(frame, [0, 18], [vertical ? 90 : 140, 0], {
      extrapolateRight: "clamp",
    });
    transform = `translateX(${offset}px)`;
  } else if (transition === "zoom") {
    const scale = interpolate(frame, [0, 22], [0.93, 1], { extrapolateRight: "clamp" });
    transform = `scale(${scale})`;
  }
  const paddingX = vertical ? 76 : 120;
  const paddingTop = vertical ? 150 : 120;
  const paddingBottom = vertical ? 560 : 120;
  return (
    <AbsoluteFill
      style={{
        padding: `${paddingTop}px ${paddingX}px ${paddingBottom}px`,
        justifyContent: "center",
        opacity,
        transform,
        fontFamily: SANS,
        color: "#f8fafc",
        overflow: "hidden",
      }}
    >
      {children}
      <CaptionOverlay scene={scene} vertical={vertical} />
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
        color: "#93c5fd",
      }}
    >
      <span
        style={{
          width: 12,
          height: 12,
          borderRadius: 99,
          backgroundColor: "#60a5fa",
          boxShadow: "0 0 24px rgba(96,165,250,0.9)",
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
      <Kicker text="NewsForge Report" />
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
          background: "linear-gradient(90deg, #3b82f6, #60a5fa, rgba(96,165,250,0.15))",
        }}
      />
      <div
        style={{
          marginTop: 32,
          fontFamily: SANS,
          fontSize: vertical ? 34 : 30,
          lineHeight: 1.45,
          color: "#cbd5e1",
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
  cover,
}: {
  scene: StoryboardScene;
  vertical: boolean;
  cover?: string | null;
}) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const appear = spring({ frame, fps, config: { damping: 16, stiffness: 90 } });
  const text = scene.on_screen_text || splitSentences(scene.narration)[0] || scene.narration;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: vertical ? "column" : "row",
        gap: vertical ? 26 : 48,
        alignItems: "stretch",
        height: "100%",
        justifyContent: "center",
      }}
    >
      <div style={{ display: "flex", flex: vertical ? "1 1 auto" : "1.1 1 0", minHeight: 0 }}>
        <IllustrationStage
          scene={scene}
          vertical={vertical}
          cover={cover}
          width={width}
          height={height}
        />
      </div>
      <div
        style={{
          flex: vertical ? "0 0 auto" : "0.9 1 0",
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <Kicker text="Visual Story" />
        <div
          style={{
            marginTop: vertical ? 18 : 28,
            fontFamily: SERIF,
            fontSize: vertical ? 48 : 66,
            fontWeight: 800,
            lineHeight: 1.12,
            textWrap: "balance",
            transform: `translateY(${(1 - appear) * 26}px)`,
          }}
        >
          {text}
        </div>
        {!vertical ? (
          <div
            style={{
              marginTop: 24,
              fontSize: 29,
              lineHeight: 1.5,
              color: "#cbd5e1",
              opacity: clampInterpolate(frame, [14, 40], [0, 1]),
            }}
          >
            {scene.visual_instructions || "Illustrative animated graphic"}
          </div>
        ) : null}
      </div>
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
                  backgroundColor: "#60a5fa",
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: vertical ? 34 : 31,
                  lineHeight: 1.45,
                  color: "#dbe4f0",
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
        borderLeft: "10px solid #3b82f6",
        background: "rgba(15,23,42,0.72)",
        padding: vertical ? 54 : 64,
        transform: `scale(${0.96 + appear * 0.04})`,
      }}
    >
      <div
        style={{
          fontFamily: SERIF,
          fontSize: vertical ? 180 : 200,
          lineHeight: 0.6,
          color: "#60a5fa",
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
          color: "#93c5fd",
        }}
      >
        NewsForge Report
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
                border: "1px solid rgba(148,163,184,0.26)",
                backgroundColor: "rgba(15,23,42,0.7)",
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
                  backgroundColor: "#2563eb",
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
                  color: "#dbe4f0",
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
          border: "1px solid rgba(148,163,184,0.24)",
          backgroundColor: "rgba(15,23,42,0.65)",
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
                    ? "linear-gradient(180deg, #93c5fd, #3b82f6)"
                    : "linear-gradient(180deg, rgba(96,165,250,0.55), rgba(37,99,235,0.3))",
              }}
            />
          );
        })}
      </div>
      <div
        style={{
          marginTop: 26,
          fontSize: 24,
          color: "#94a3b8",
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
          border: "1px solid rgba(148,163,184,0.22)",
          background: "radial-gradient(circle, rgba(37,99,235,0.28), rgba(15,23,42,0.3) 55%, transparent 72%)",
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
              border: "1px solid rgba(96,165,250,0.34)",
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
            backgroundColor: "#93c5fd",
            boxShadow: "0 0 0 18px rgba(96,165,250,0.2), 0 0 50px rgba(96,165,250,0.9)",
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
            color: "#cbd5e1",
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
          backgroundColor: "#1d4ed8",
          fontSize: 30,
          fontWeight: 800,
          letterSpacing: "0.14em",
        }}
      >
        NEWSFORGE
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
          color: "#cbd5e1",
        }}
      >
        {title}
      </div>
      <div
        style={{
          marginTop: 34,
          fontSize: 26,
          color: "#93c5fd",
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
  title,
  cover,
  vertical,
}: {
  scene: StoryboardScene;
  title: string;
  cover?: string | null;
  vertical: boolean;
}) {
  switch (scene.visual_type) {
    case "headline":
      return <HeadlineScene scene={scene} vertical={vertical} />;
    case "illustration":
      return <IllustrationScene scene={scene} vertical={vertical} cover={cover} />;
    case "timeline":
      return <TimelineScene scene={scene} vertical={vertical} />;
    case "chart":
      return <ChartScene scene={scene} vertical={vertical} />;
    case "map":
      return <MapScene scene={scene} vertical={vertical} />;
    case "quote":
      return <QuoteScene scene={scene} vertical={vertical} />;
    case "closing":
      return <ClosingScene scene={scene} title={title} vertical={vertical} />;
    case "text":
    default:
      return <TextScene scene={scene} vertical={vertical} />;
  }
}

export const NewsVideo: React.FC<VideoProps> = (props) => {
  const frame = useCurrentFrame();
  const { durationInFrames, height, width } = useVideoConfig();
  const vertical = height >= width;
  const progress = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames - 1)));
  let cursor = 0;
  const timedScenes = (props.scenes || []).map((scene) => {
    const frames = Math.max(1, Math.round((scene.duration_seconds || 3) * props.fps));
    const item = { scene, from: cursor, frames };
    cursor += frames;
    return item;
  });
  return (
    <AbsoluteFill style={{ backgroundColor: "#070b18", color: "#f8fafc", fontFamily: SANS }}>
      <Background cover={props.cover_image} vertical={vertical} />
      <div
        style={{
          position: "absolute",
          top: vertical ? 64 : 50,
          left: vertical ? 64 : 96,
          right: vertical ? 64 : 96,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          zIndex: 20,
          fontSize: vertical ? 24 : 22,
          fontWeight: 800,
          letterSpacing: "0.16em",
          color: "rgba(226,232,240,0.86)",
        }}
      >
        <span>{props.brand || "NEWSFORGE"}</span>
        <span style={{ color: "#93c5fd" }}>
          {props.format === "SHORT" ? "SHORT" : "EXPLAINER"}
        </span>
      </div>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          height: 8,
          width: `${progress * 100}%`,
          background: "linear-gradient(90deg, #2563eb, #60a5fa)",
          zIndex: 30,
        }}
      />
      {timedScenes.map(({ scene, from, frames }) => (
        <Sequence key={`${scene.scene_number}-${from}`} from={from} durationInFrames={frames}>
          <SceneShell scene={scene} vertical={vertical}>
            <SceneRenderer
              scene={scene}
              title={props.title}
              cover={props.cover_image}
              vertical={vertical}
            />
          </SceneShell>
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
