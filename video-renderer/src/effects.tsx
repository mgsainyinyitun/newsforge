import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";

import type { FxType, SettingType } from "./types";

const C = {
  cream: "#f4f1ea",
  warmGrey: "#b8b7b1",
  beige: "#dccdb8",
  blue: "#547a9e",
  navy: "#34495e",
  charcoal: "#30343b",
  orange: "#d98b54",
  green: "#789b83",
  red: "#c87570",
};

const BACKDROPS: Record<SettingType, string> = {
  studio: `radial-gradient(circle at 50% 22%, #fbf7ef 0%, ${C.cream} 46%, ${C.beige} 100%)`,
  office: `linear-gradient(150deg, #f6f2ea, ${C.beige})`,
  data_center: "linear-gradient(160deg, #e7eef3, #b9c8d3)",
  election: `linear-gradient(150deg, ${C.cream}, #d8c7ae)`,
  weather: "linear-gradient(160deg, #dfe8ee, #b4c1ca)",
  city: "linear-gradient(180deg, #ece6db, #c9bfae)",
  laboratory: "linear-gradient(155deg, #f3f5f0, #c7d5cc)",
  court: "linear-gradient(155deg, #eadbc8, #c4a889)",
  market: "linear-gradient(155deg, #edf0e8, #c5d1c5)",
  newsroom: "linear-gradient(150deg, #edf2f6, #c6d2dc)",
  hospital: "linear-gradient(155deg, #f6f2ea, #d3ddd5)",
  factory: "linear-gradient(160deg, #f0e4d5, #cbb8a0)",
  cyber: "linear-gradient(160deg, #e0e9f0, #afc0ce)",
  protest: "linear-gradient(155deg, #f4e9da, #d2c0aa)",
  generic: `linear-gradient(160deg, ${C.cream}, #d9d1c3)`,
};

function SoftShapes() {
  const frame = useCurrentFrame();
  return (
    <>
      <div style={{ position: "absolute", left: "-8%", top: "-12%", width: "48%", height: "48%", borderRadius: "50%", background: "rgba(84,122,158,0.14)", filter: "blur(2px)", transform: `translate(${Math.sin(frame / 90) * 10}px, ${Math.cos(frame / 110) * 8}px)` }} />
      <div style={{ position: "absolute", right: "-10%", bottom: "-14%", width: "52%", height: "48%", borderRadius: "50%", background: "rgba(217,139,84,0.12)", filter: "blur(2px)", transform: `translate(${Math.sin(frame / 100 + 1) * 8}px, ${Math.cos(frame / 80 + 1) * 8}px)` }} />
    </>
  );
}

function Bokeh({ count = 10 }: { count?: number }) {
  const frame = useCurrentFrame();
  return (
    <>
      {Array.from({ length: count }).map((_, i) => {
        const x = (i * 29 + 7) % 100;
        const y = (i * 41 + 11) % 100;
        const size = 5 + (i % 4) * 3;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: `${x + Math.sin((frame + i * 23) / 28) * 1.8}%`,
              top: `${y + Math.cos((frame + i * 17) / 34) * 1.4}%`,
              width: size,
              height: size,
              borderRadius: "50%",
              background: i % 3 === 0 ? "rgba(84,122,158,0.26)" : "rgba(48,52,59,0.16)",
            }}
          />
        );
      })}
    </>
  );
}

export function SettingBackdrop({ setting }: { setting: SettingType }) {
  const frame = useCurrentFrame();
  const drift = (frame % 360) / 360;
  const sweep = (frame % 240) / 240;
  const base = BACKDROPS[setting] || BACKDROPS.generic;
  const ink = "rgba(48,52,59,";
  const blue = "rgba(84,122,158,";
  const orange = "rgba(217,139,84,";
  const green = "rgba(120,155,131,";
  const red = "rgba(200,117,112,";

  return (
    <AbsoluteFill style={{ background: base, overflow: "hidden" }}>
      <SoftShapes />

      {(setting === "office" || setting === "newsroom" || setting === "laboratory" || setting === "hospital") ? (
        <div style={{ position: "absolute", inset: "6% 6% 34% 6%", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              style={{
                borderRadius: 10,
                background: i % 3 === 0 ? "rgba(255,255,255,0.46)" : "rgba(255,255,255,0.24)",
                border: `1px solid ${ink}0.16)`,
                boxShadow: i % 4 === 0 ? `inset 0 0 26px ${blue}0.22)` : undefined,
              }}
            />
          ))}
        </div>
      ) : null}

      {setting === "data_center" || setting === "cyber" ? (
        <>
          <div style={{ position: "absolute", inset: 0, display: "flex", justifyContent: "space-around", alignItems: "flex-end", padding: "0 4%", opacity: 0.58 }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} style={{ width: "8%", height: `${42 + (i % 3) * 14}%`, borderRadius: "10px 10px 0 0", background: "rgba(52,73,94,0.3)", borderTop: `3px solid ${blue}0.8)` }}>
                {Array.from({ length: 5 }).map((__, j) => (
                  <div key={j} style={{ margin: "12% auto 0", width: "48%", height: 7, borderRadius: 3, background: j === 0 ? C.orange : C.cream, opacity: 0.3 + 0.65 * Math.abs(Math.sin((frame + i * 13 + j * 7) / 11)) }} />
                ))}
              </div>
            ))}
          </div>
          <div style={{ position: "absolute", inset: 0, opacity: 0.24, backgroundImage: `linear-gradient(${ink}0.32) 1px, transparent 1px), linear-gradient(90deg, ${ink}0.32) 1px, transparent 1px)`, backgroundSize: "48px 48px" }} />
          {setting === "cyber" ? (
            <div style={{ position: "absolute", left: 0, right: 0, top: `${(frame * 2.2) % 110}%`, height: 3, background: `linear-gradient(90deg, transparent, ${blue}0.8), transparent)`, opacity: 0.55 }} />
          ) : null}
        </>
      ) : null}

      {setting === "election" ? (
        <>
          <div style={{ position: "absolute", inset: 0, opacity: 0.16, backgroundImage: `repeating-linear-gradient(135deg, ${blue}0.45) 0 18px, transparent 18px 36px)` }} />
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} style={{ position: "absolute", left: `${8 + i * 19}%`, top: `${12 + (i % 2) * 8}%`, width: 78, height: 20, background: i % 2 === 0 ? blue : orange, opacity: 0.4, transform: "skewY(-4deg)" }} />
          ))}
        </>
      ) : null}

      {setting === "weather" ? (
        <>
          <div style={{ position: "absolute", inset: 0, opacity: 0.32 }}>
            {Array.from({ length: 24 }).map((_, i) => (
              <div key={i} style={{ position: "absolute", left: `${(i * 7 + drift * 20) % 100}%`, top: `${((i * 13) % 90) + (frame * 1.5) % 20}%`, width: 2.5, height: 42, background: blue + "0.55)", transform: "rotate(18deg)" }} />
            ))}
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: "8%", height: "25%", opacity: 0.36 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} style={{ position: "absolute", left: `${(i * 24 + drift * 30) % 100 - 10}%`, top: `${(i % 2) * 28}%`, width: 180, height: 54, borderRadius: 60, background: "rgba(255,255,255,0.55)", filter: "blur(8px)" }} />
            ))}
          </div>
        </>
      ) : null}

      {setting === "city" || setting === "protest" ? (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "34%", display: "flex", alignItems: "flex-end", gap: 8, padding: "0 3%", opacity: 0.78 }}>
          {[120, 180, 90, 230, 150, 200, 110, 260, 140, 190, 100, 220].map((h, i) => (
            <div key={i} style={{ flex: 1, height: h, background: i % 3 === 0 ? "rgba(52,73,94,0.62)" : i % 3 === 1 ? "rgba(84,122,158,0.48)" : "rgba(184,183,177,0.72)", borderTop: `2px solid ${ink}0.28)`, position: "relative" }}>
              {Array.from({ length: 4 }).map((_, w) => (
                <div key={w} style={{ position: "absolute", left: "24%", right: "24%", top: 12 + w * 18, height: 7, background: i % 4 === 0 ? C.orange : C.cream, opacity: 0.3 + 0.6 * Math.abs(Math.sin((frame + i * 17 + w * 19) / 24)) }} />
              ))}
            </div>
          ))}
        </div>
      ) : null}

      {setting === "protest" ? (
        <>
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} style={{ position: "absolute", left: `${4 + i * 14}%`, bottom: `${20 + (i % 3) * 9}%`, width: 70, height: 52, borderRadius: 5, background: i % 3 === 0 ? orange : i % 3 === 1 ? blue : green, opacity: 0.5, border: `2px solid ${ink}0.22)`, transform: `rotate(${i % 2 === 0 ? -7 : 6}deg) translateY(${Math.sin((frame + i * 17) / 20) * 4}px)` }} />
          ))}
        </>
      ) : null}

      {setting === "court" ? (
        <>
          <div style={{ position: "absolute", inset: 0, opacity: 0.2, backgroundImage: `repeating-linear-gradient(90deg, ${ink}0.28) 0 3px, transparent 3px 15%)` }} />
          <div style={{ position: "absolute", left: "8%", right: "8%", top: "12%", height: "26%", display: "flex", justifyContent: "space-between", opacity: 0.6 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} style={{ width: "10%", height: "100%", background: "linear-gradient(180deg, rgba(160,125,88,0.55), rgba(97,72,48,0.32))", borderRadius: "8px 8px 0 0" }} />
            ))}
          </div>
        </>
      ) : null}

      {setting === "market" ? (
        <>
          <div style={{ position: "absolute", inset: 0, opacity: 0.18, backgroundImage: `repeating-linear-gradient(0deg, ${ink}0.3) 0 1px, transparent 1px 28px)` }} />
          <div style={{ position: "absolute", left: "5%", right: "5%", top: "14%", height: "36%", overflow: "hidden", opacity: 0.75 }}>
            <svg viewBox="0 0 600 140" width="100%" height="100%" preserveAspectRatio="none">
              <polyline points="0,108 70,88 140,96 210,58 280,72 350,38 420,50 490,22 600,34" fill="none" stroke={C.green} strokeWidth="4" />
              <polyline points="0,118 90,104 170,110 250,76 330,92 410,62 500,78 600,58" fill="none" stroke="rgba(84,122,158,0.6)" strokeWidth="2.5" strokeDasharray="8 8" strokeDashoffset={-frame * 0.8} />
            </svg>
          </div>
        </>
      ) : null}

      {setting === "factory" ? (
        <>
          <div style={{ position: "absolute", left: "5%", right: "5%", bottom: "24%", height: "12%", display: "flex", gap: 10, alignItems: "flex-end", opacity: 0.55 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} style={{ flex: 1, height: `${50 + (i % 3) * 18}%`, background: i % 2 === 0 ? "rgba(160,125,88,0.55)" : "rgba(84,122,158,0.45)", borderTop: `2px solid ${ink}0.25)` }} />
            ))}
          </div>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} style={{ position: "absolute", left: `${18 + i * 12}%`, bottom: `${40 + ((frame + i * 20) % 44)}%`, width: 30, height: 30, borderRadius: "50%", background: "rgba(255,255,255,0.5)", filter: "blur(4px)" }} />
          ))}
        </>
      ) : null}

      {setting === "hospital" ? (
        <>
          <div style={{ position: "absolute", inset: 0, opacity: 0.12, backgroundImage: `linear-gradient(${ink}0.28) 1px, transparent 1px), linear-gradient(90deg, ${ink}0.28) 1px, transparent 1px)`, backgroundSize: "84px 84px" }} />
          <div style={{ position: "absolute", right: "8%", top: "12%", width: 74, height: 74, borderRadius: 16, background: "rgba(255,255,255,0.55)", border: `2px solid ${green}0.5)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 34, height: 10, background: C.green, borderRadius: 3, position: "absolute" }} />
            <div style={{ width: 10, height: 34, background: C.green, borderRadius: 3, position: "absolute" }} />
          </div>
        </>
      ) : null}

      {setting === "studio" ? (
        <>
          <div style={{ position: "absolute", left: `${18 + sweep * 28}%`, top: "-10%", width: "16%", height: "120%", background: "linear-gradient(180deg, rgba(255,255,255,0.55), transparent 80%)", transform: "rotate(18deg)", filter: "blur(2px)" }} />
          <Bokeh count={14} />
        </>
      ) : null}

      {(setting === "generic" || setting === "newsroom") ? <Bokeh count={8} /> : null}

      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 12, background: `linear-gradient(90deg, transparent, ${ink}0.3), transparent)` }} />
    </AbsoluteFill>
  );
}

const FX_KEYS = (fx: FxType[]) => fx.filter((item) => item && item !== "none");

export function FxLayer({ fx }: { fx: FxType[] }) {
  const frame = useCurrentFrame();
  const active = FX_KEYS(fx);
  if (!active.length) return null;
  return (
    <AbsoluteFill style={{ overflow: "hidden", pointerEvents: "none" }}>
      {active.includes("light_rays") ? (
        <>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: `${10 + i * 28 + Math.sin((frame + i * 40) / 45) * 4}%`,
                top: "-20%",
                width: "12%",
                height: "140%",
                transform: `rotate(${-22 + i * 8 + Math.sin((frame + i * 30) / 60) * 3}deg)`,
                background: "linear-gradient(180deg, rgba(255,255,255,0.65), rgba(255,255,255,0.08) 80%)",
                filter: "blur(3px)",
                opacity: 0.7,
              }}
            />
          ))}
        </>
      ) : null}

      {active.includes("particles") ? (
        <>
          {Array.from({ length: 28 }).map((_, i) => {
            const x = (i * 37 + 5) % 100;
            const y = 100 - ((i * 53 + frame * (0.16 + (i % 4) * 0.05)) % 110);
            const size = 3 + (i % 5) * 1.6;
            const color = i % 3 === 0 ? "rgba(84,122,158,0.6)" : i % 3 === 1 ? "rgba(217,139,84,0.55)" : "rgba(48,52,59,0.4)";
            return (
              <div key={i} style={{ position: "absolute", left: `${x + Math.sin((frame + i * 29) / 40) * 2}%`, top: `${y}%`, width: size, height: size, borderRadius: "50%", background: color, opacity: 0.25 + 0.55 * Math.abs(Math.sin((frame + i * 17) / 26)) }} />
            );
          })}
        </>
      ) : null}

      {active.includes("data_stream") ? (
        <>
          {Array.from({ length: 14 }).map((_, i) => {
            const x = (i * 8 + 4) % 96;
            const speed = 1.2 + (i % 4) * 0.55;
            const y = ((frame * speed + i * 47) % 130) - 20;
            return (
              <div key={i} style={{ position: "absolute", left: `${x}%`, top: `${y}%`, display: "flex", flexDirection: "column", gap: 5, opacity: 0.26 + (i % 3) * 0.12 }}>
                {Array.from({ length: 7 }).map((__, j) => (
                  <div key={j} style={{ width: 9 + ((i + j) % 3) * 7, height: 4, borderRadius: 2, background: j === 0 ? "rgba(52,73,94,0.85)" : "rgba(84,122,158,0.55)" }} />
                ))}
              </div>
            );
          })}
        </>
      ) : null}

      {active.includes("pulse_rings") ? (
        <>
          {[0, 1, 2].map((i) => {
            const t = ((frame + i * 38) % 114) / 114;
            return (
              <div key={i} style={{ position: "absolute", left: "50%", top: "52%", width: 180 + t * 760, height: 180 + t * 760, marginLeft: -(90 + t * 380), marginTop: -(90 + t * 380), borderRadius: "50%", border: "2px solid rgba(84,122,158,0.42)", opacity: (1 - t) * 0.7 }} />
            );
          })}
        </>
      ) : null}

      {active.includes("speed_lines") ? (
        <>
          {Array.from({ length: 16 }).map((_, i) => (
            <div key={i} style={{ position: "absolute", left: `${(i * 23 + frame * 3) % 120 - 10}%`, top: `${(i * 17) % 96}%`, width: 70 + (i % 4) * 50, height: 2.5, background: "linear-gradient(90deg, transparent, rgba(48,52,59,0.5), transparent)", transform: "rotate(-12deg)", opacity: 0.25 + (i % 3) * 0.12 }} />
          ))}
        </>
      ) : null}

      {active.includes("glitch") ? (
        <>
          {Math.sin(frame / 5) > 0.2 ? (
            <>
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} style={{ position: "absolute", left: `${(i * 19 + frame * 11) % 20}%`, top: `${(i * 13 + (frame % 7) * 9) % 95}%`, width: `${30 + ((i * 17 + frame) % 55)}%`, height: 3 + (i % 3) * 2, background: i % 2 === 0 ? "rgba(84,122,158,0.42)" : "rgba(200,117,112,0.38)", transform: `translateX(${Math.sin((frame + i * 13) / 4) * 16}px)` }} />
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </AbsoluteFill>
  );
}
