import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

import type {
  CharacterType,
  IllustrationKey,
  MoodType,
  PropType,
  SettingType,
  StoryboardScene,
} from "./types";

export const ILLUSTRATION_DEFAULTS: Record<
  IllustrationKey,
  { characters: CharacterType[]; props: PropType[]; setting: SettingType }
> = {
  human_presenter: { characters: ["presenter"], props: ["microphone", "chart"], setting: "studio" },
  human_at_computer: { characters: ["presenter", "engineer"], props: ["laptop", "server", "chip"], setting: "office" },
  data_center: { characters: ["engineer"], props: ["server", "server", "cloud"], setting: "data_center" },
  ai_chip: { characters: ["engineer"], props: ["chip", "server", "chart"], setting: "laboratory" },
  election_desk: { characters: ["presenter", "voter"], props: ["ballot_box", "document", "microphone"], setting: "election" },
  storm_map: { characters: ["reporter"], props: ["cloud", "storm", "globe"], setting: "weather" },
  courtroom: { characters: ["reporter"], props: ["court", "document", "magnifying_glass"], setting: "court" },
  market_floor: { characters: ["analyst"], props: ["money", "chart", "building"], setting: "market" },
  laboratory: { characters: ["scientist"], props: ["chart", "document", "magnifying_glass"], setting: "laboratory" },
  city_skyline: { characters: ["reporter"], props: ["building", "globe", "camera"], setting: "city" },
  mobile_phone: { characters: ["presenter"], props: ["phone", "shield", "document"], setting: "studio" },
  generic: { characters: ["presenter"], props: ["document", "chart"], setting: "generic" },
};

const CHARACTER_PALETTE: Record<
  CharacterType,
  { skin: string; top: string; bottom: string; accent: string; label: string }
> = {
  presenter: { skin: "#f2c29f", top: "#2563eb", bottom: "#1e293b", accent: "#93c5fd", label: "Presenter" },
  reporter: { skin: "#d9a37c", top: "#0ea5e9", bottom: "#1e293b", accent: "#bae6fd", label: "Reporter" },
  engineer: { skin: "#e8b48f", top: "#6d28d9", bottom: "#1e1b4b", accent: "#c4b5fd", label: "Engineer" },
  voter: { skin: "#c68b64", top: "#059669", bottom: "#064e3b", accent: "#a7f3d0", label: "Voter" },
  official: { skin: "#edc09f", top: "#b45309", bottom: "#451a03", accent: "#fde68a", label: "Official" },
  scientist: { skin: "#e6b590", top: "#0f766e", bottom: "#134e4a", accent: "#99f6e4", label: "Scientist" },
  analyst: { skin: "#e8b995", top: "#4338ca", bottom: "#1e1b4b", accent: "#c7d2fe", label: "Analyst" },
  robot: { skin: "#cbd5e1", top: "#475569", bottom: "#1e293b", accent: "#67e8f9", label: "AI" },
};

function resolveSceneIllustration(scene: StoryboardScene) {
  const fallback =
    ILLUSTRATION_DEFAULTS[scene.illustration_key || "generic"] ||
    ILLUSTRATION_DEFAULTS.generic;
  return {
    characters: scene.characters?.length ? scene.characters : fallback.characters,
    props: scene.props?.length ? scene.props : fallback.props,
    setting: scene.setting && scene.setting !== "generic" ? scene.setting : fallback.setting,
    mood: scene.mood || "neutral",
  };
}

export function CharacterView({
  kind,
  index = 0,
  mood = "neutral",
  height = 300,
}: {
  kind: CharacterType;
  index?: number;
  mood?: MoodType;
  height?: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palette = CHARACTER_PALETTE[kind] || CHARACTER_PALETTE.presenter;
  const bob = Math.sin((frame + index * 23) / 22) * 5;
  const blinkPhase = (frame + index * 19) % 86;
  const eyeScale = blinkPhase < 4 ? 0.15 : 1;
  const mouthOpen = Math.floor((frame + index * 7) / 5) % 2 === 0 ? 0.55 : 1;
  const wave = Math.sin((frame + index * 12) / 16) * 10;
  const accent =
    mood === "alarming"
      ? "#f87171"
      : mood === "hopeful"
        ? "#34d399"
        : mood === "analytical"
          ? "#a5b4fc"
          : palette.accent;
  const isRobot = kind === "robot";
  return (
    <div
      style={{
        width: height * 0.78,
        transform: `translateY(${bob}px)`,
        textAlign: "center",
        flexShrink: 0,
      }}
    >
      <svg viewBox="0 0 180 230" width="100%" height={height} style={{ overflow: "visible" }}>
        <ellipse cx="90" cy="219" rx="58" ry="9" fill="rgba(0,0,0,0.35)" />
        <g transform={`rotate(${wave} 38 128)`}>
          <path d="M42 116 Q20 142 20 177" fill="none" stroke={palette.top} strokeWidth="17" strokeLinecap="round" />
          <circle cx="20" cy="181" r="9" fill={palette.skin} />
        </g>
        <g transform={`rotate(${-wave * 0.5} 140 128)`}>
          <path d="M138 116 Q158 142 158 172" fill="none" stroke={palette.top} strokeWidth="17" strokeLinecap="round" />
          <circle cx="158" cy="177" r="9" fill={palette.skin} />
        </g>
        <rect x="45" y="106" width="90" height="104" rx="28" fill={palette.top} />
        <rect x="55" y="188" width="70" height="30" rx="12" fill={palette.bottom} />
        <rect x="72" y="100" width="36" height="18" rx="8" fill={palette.skin} />
        <circle cx="90" cy="68" r="37" fill={palette.skin} />
        {isRobot ? (
          <>
            <rect x="53" y="30" width="74" height="75" rx="20" fill="#94a3b8" />
            <rect x="64" y="52" width="52" height="30" rx="9" fill="#0f172a" />
            <circle cx="78" cy="67" r="7" fill={accent} />
            <circle cx="102" cy="67" r="7" fill={accent} />
            <line x1="90" y1="30" x2="90" y2="15" stroke={accent} strokeWidth="6" strokeLinecap="round" />
            <circle cx="90" cy="12" r="7" fill={accent} />
            <rect x="80" y="88" width="20" height="5" rx="2" fill={accent} />
          </>
        ) : (
          <>
            <path
              d={
                kind === "voter"
                  ? "M52 62 Q56 26 92 26 Q128 28 130 64 Q118 46 92 46 Q64 46 52 62Z"
                  : "M52 66 Q54 25 92 25 Q128 27 130 66 Q114 42 78 48 Q62 50 52 66Z"
              }
              fill={"#1f2937"}
            />
            <ellipse cx="77" cy="68" rx="6" ry={7 * eyeScale} fill="#0f172a" />
            <ellipse cx="104" cy="68" rx="6" ry={7 * eyeScale} fill="#0f172a" />
            <path d="M72 58 Q77 55 82 58" stroke="#1f2937" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M99 58 Q104 55 109 58" stroke="#1f2937" strokeWidth="3" fill="none" strokeLinecap="round" />
            <ellipse
              cx="90"
              cy="86"
              rx="10"
              ry={2 + mouthOpen * 4.5}
              fill="#7c2d12"
              opacity="0.85"
            />
          </>
        )}
        <rect x="62" y="114" width="56" height="8" rx="4" fill={accent} opacity="0.9" />
        <rect x="76" y="128" width="28" height="44" rx="7" fill={palette.bottom} opacity="0.85" />
      </svg>
      <div
        style={{
          marginTop: 8,
          fontSize: 20,
          fontWeight: 700,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: "rgba(219,234,254,0.8)",
        }}
      >
        {palette.label}
      </div>
    </div>
  );
}

export function PropView({
  kind,
  index = 0,
  size = 150,
}: {
  kind: PropType;
  index?: number;
  size?: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const appear = spring({
    frame: frame - index * 4,
    fps,
    config: { damping: 16, stiffness: 100 },
  });
  const pulse = 0.55 + 0.45 * Math.abs(Math.sin((frame + index * 9) / 9));
  const float = Math.sin((frame + index * 15) / 20) * 4;
  const common = {
    width: size,
    height: size,
    transform: `translateY(${float}px) scale(${0.82 + appear * 0.18})`,
    opacity: appear,
    filter: `drop-shadow(0 16px 24px rgba(2,6,23,0.45))`,
  } as React.CSSProperties;

  const body = (() => {
    switch (kind) {
      case "laptop":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="22" y="16" width="76" height="52" rx="7" fill="#1e293b" stroke="#60a5fa" strokeWidth="3" />
            <rect x="30" y="24" width="60" height="36" rx="3" fill="#0f172a" />
            {[0, 1, 2].map((i) => (
              <rect key={i} x="36" y={30 + i * 8} width={22 + ((i * 13) % 24)} height="4" rx="2" fill={i === 0 ? "#93c5fd" : "#475569"} />
            ))}
            <rect x="10" y="68" width="100" height="13" rx="5" fill="#334155" />
            <rect x="44" y="73" width="32" height="3" rx="1.5" fill="#94a3b8" />
          </svg>
        );
      case "desktop":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="10" y="14" width="70" height="50" rx="6" fill="#0f172a" stroke="#93c5fd" strokeWidth="3" />
            <rect x="18" y="22" width="36" height="4" rx="2" fill="#60a5fa" />
            <rect x="18" y="31" width="26" height="4" rx="2" fill="#475569" />
            <rect x="18" y="40" width="42" height="4" rx="2" fill="#475569" />
            <rect x="36" y="64" width="18" height="12" fill="#475569" />
            <rect x="24" y="76" width="42" height="6" rx="3" fill="#64748b" />
            <rect x="88" y="10" width="22" height="74" rx="5" fill="#1e293b" stroke="#475569" strokeWidth="2" />
            <circle cx="99" cy="22" r="3" fill="#34d399" opacity={pulse} />
            <circle cx="99" cy="33" r="3" fill="#60a5fa" opacity={pulse} />
            <rect x="93" y="44" width="12" height="3" rx="1.5" fill="#64748b" />
          </svg>
        );
      case "server":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            {[0, 1, 2].map((row) => (
              <g key={row}>
                <rect x="20" y={8 + row * 28} width="80" height="22" rx="5" fill="#1e293b" stroke="#475569" strokeWidth="2" />
                <circle cx="32" cy={19 + row * 28} r="3.5" fill={row === 0 ? "#34d399" : "#60a5fa"} opacity={pulse} />
                <circle cx="43" cy={19 + row * 28} r="3.5" fill="#fbbf24" opacity={1 - pulse * 0.5} />
                <rect x="54" y={16 + row * 28} width="36" height="5" rx="2.5" fill="#475569" />
              </g>
            ))}
          </svg>
        );
      case "phone":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="34" y="5" width="52" height="90" rx="12" fill="#0f172a" stroke="#93c5fd" strokeWidth="3" />
            <rect x="40" y="15" width="40" height="66" rx="5" fill="#1e293b" />
            <rect x="46" y="24" width="24" height="5" rx="2.5" fill="#60a5fa" />
            <rect x="46" y="35" width="28" height="4" rx="2" fill="#64748b" />
            <rect x="46" y="45" width="18" height="4" rx="2" fill="#64748b" />
            <circle cx="60" cy="88" r="4" fill="#475569" />
          </svg>
        );
      case "ballot_box":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="20" y="34" width="80" height="52" rx="7" fill="#1d4ed8" />
            <rect x="20" y="34" width="80" height="13" rx="7" fill="#2563eb" />
            <rect x="44" y="30" width="32" height="5" rx="2.5" fill="#0f172a" />
            <g transform={`translate(0 ${interpolate(appear, [0, 1], [16, 0])})`}>
              <rect x="51" y="10" width="18" height="24" rx="2" fill="#f8fafc" />
              <path d="M55 19 L59 23 L66 14" fill="none" stroke="#16a34a" strokeWidth="3" strokeLinecap="round" />
            </g>
            <rect x="32" y="55" width="56" height="4" rx="2" fill="#93c5fd" opacity="0.6" />
          </svg>
        );
      case "chart":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="16" y="12" width="88" height="76" rx="8" fill="#0f172a" stroke="#475569" strokeWidth="2" />
            {[0.36, 0.58, 0.44, 0.78, 0.64].map((value, i) => (
              <rect
                key={i}
                x={28 + i * 14}
                y={78 - value * 56 * appear}
                width="9"
                height={value * 56 * appear}
                rx="3"
                fill={i === 3 ? "#93c5fd" : "#3b82f6"}
              />
            ))}
            <line x1="24" y1="78" x2="96" y2="78" stroke="#64748b" strokeWidth="2" />
          </svg>
        );
      case "document":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M30 10 H78 L92 24 V90 H30 Z" fill="#e2e8f0" />
            <path d="M78 10 V24 H92" fill="#94a3b8" />
            {[0, 1, 2, 3, 4].map((i) => (
              <rect key={i} x="40" y={32 + i * 10} width={i === 4 ? 26 : 42} height="4" rx="2" fill="#64748b" />
            ))}
          </svg>
        );
      case "microphone":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="49" y="14" width="22" height="42" rx="11" fill="#94a3b8" />
            <path d="M38 46 Q38 68 60 68 Q82 68 82 46" fill="none" stroke="#60a5fa" strokeWidth="5" strokeLinecap="round" />
            <line x1="60" y1="68" x2="60" y2="88" stroke="#60a5fa" strokeWidth="5" />
            <line x1="42" y1="88" x2="78" y2="88" stroke="#60a5fa" strokeWidth="5" strokeLinecap="round" />
          </svg>
        );
      case "camera":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="16" y="30" width="70" height="44" rx="8" fill="#334155" />
            <rect x="30" y="20" width="26" height="14" rx="4" fill="#475569" />
            <circle cx="86" cy="52" r="18" fill="#0f172a" stroke="#60a5fa" strokeWidth="3" />
            <circle cx="86" cy="52" r="10" fill="#1d4ed8" opacity={pulse} />
            <circle cx="30" cy="42" r="4" fill="#f87171" />
          </svg>
        );
      case "globe":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <circle cx="60" cy="50" r="38" fill="#1d4ed8" stroke="#93c5fd" strokeWidth="3" />
            <ellipse cx="60" cy="50" rx="16" ry="38" fill="none" stroke="#93c5fd" strokeWidth="2" opacity="0.8" />
            <line x1="22" y1="50" x2="98" y2="50" stroke="#93c5fd" strokeWidth="2" opacity="0.8" />
            <path d="M34 28 Q60 40 86 28" fill="none" stroke="#93c5fd" strokeWidth="2" opacity="0.7" />
            <path d="M34 72 Q60 60 86 72" fill="none" stroke="#93c5fd" strokeWidth="2" opacity="0.7" />
            <circle cx="74" cy="38" r="5" fill="#fbbf24" opacity={pulse} />
          </svg>
        );
      case "shield":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M60 10 L94 22 V50 Q94 76 60 90 Q26 76 26 50 V22 Z" fill="#0f766e" stroke="#5eead4" strokeWidth="3" />
            <path d="M45 50 L56 61 L77 38" fill="none" stroke="#ccfbf1" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );
      case "chip":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="30" y="20" width="60" height="60" rx="8" fill="#312e81" stroke="#a5b4fc" strokeWidth="3" />
            <rect x="44" y="34" width="32" height="32" rx="4" fill="#4f46e5" opacity={pulse} />
            {[0, 1, 2, 3].map((i) => (
              <g key={i}>
                <line x1={40 + i * 12} y1="20" x2={40 + i * 12} y2="10" stroke="#a5b4fc" strokeWidth="3" />
                <line x1={40 + i * 12} y1="80" x2={40 + i * 12} y2="90" stroke="#a5b4fc" strokeWidth="3" />
                <line x1="30" y1={30 + i * 12} x2="20" y2={30 + i * 12} stroke="#a5b4fc" strokeWidth="3" />
                <line x1="90" y1={30 + i * 12} x2="100" y2={30 + i * 12} stroke="#a5b4fc" strokeWidth="3" />
              </g>
            ))}
          </svg>
        );
      case "cloud":
      case "storm":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M28 55 Q18 55 18 44 Q18 33 30 32 Q34 18 50 18 Q66 18 70 30 Q86 28 90 42 Q102 44 102 55 Z" fill="#64748b" />
            {kind === "storm" ? (
              <>
                <path d="M62 52 L48 76 H60 L52 96 L76 68 H64 L72 52 Z" fill="#fbbf24" opacity={pulse} />
                {[36, 50, 78, 88].map((x, i) => (
                  <line key={i} x1={x} y1={58 + i * 4} x2={x - 5} y2={78 + i * 4} stroke="#93c5fd" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
                ))}
              </>
            ) : (
              <rect x="34" y="60" width="52" height="5" rx="2.5" fill="#475569" />
            )}
          </svg>
        );
      case "money":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="18" y="30" width="84" height="40" rx="6" fill="#15803d" stroke="#86efac" strokeWidth="3" />
            <circle cx="60" cy="50" r="11" fill="#bbf7d0" />
            <text x="60" y="55" textAnchor="middle" fontSize="14" fontWeight="800" fill="#14532d">$</text>
            <circle cx="94" cy="72" r="12" fill="#fbbf24" stroke="#fde68a" strokeWidth="3" />
          </svg>
        );
      case "court":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M18 36 L60 12 L102 36 Z" fill="#b45309" />
            <rect x="24" y="36" width="72" height="6" fill="#f59e0b" />
            {[30, 50, 70, 86].map((x) => (
              <rect key={x} x={x} y="44" width="8" height="36" fill="#d97706" />
            ))}
            <rect x="20" y="82" width="80" height="8" fill="#92400e" />
          </svg>
        );
      case "building":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="20" y="28" width="34" height="60" rx="3" fill="#334155" />
            <rect x="58" y="14" width="42" height="74" rx="3" fill="#1e293b" />
            {Array.from({ length: 5 }).map((_, r) =>
              [0, 1, 2].map((c) => (
                <rect key={`${r}-${c}`} x={66 + c * 10} y={22 + r * 12} width="6" height="6" fill={(r + c) % 3 === 0 ? "#fbbf24" : "#60a5fa"} opacity={0.75} />
              )),
            )}
            {Array.from({ length: 4 }).map((_, r) =>
              [0, 1].map((c) => (
                <rect key={`b-${r}-${c}`} x={26 + c * 12} y={36 + r * 12} width="6" height="6" fill="#64748b" />
              )),
            )}
          </svg>
        );
      case "magnifying_glass":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <circle cx="50" cy="43" r="27" fill="rgba(96,165,250,0.18)" stroke="#93c5fd" strokeWidth="6" />
            <line x1="70" y1="63" x2="98" y2="90" stroke="#60a5fa" strokeWidth="9" strokeLinecap="round" />
            <rect x="38" y="38" width="22" height="4" rx="2" fill="#bfdbfe" />
            <rect x="38" y="47" width="14" height="4" rx="2" fill="#bfdbfe" />
          </svg>
        );
      default:
        return null;
    }
  })();

  if (!body) return null;
  return <div style={common}>{body}</div>;
}

function SettingBackdrop({ setting }: { setting: SettingType }) {
  const frame = useCurrentFrame();
  const drift = (frame % 300) / 300;
  const base: Record<string, string> = {
    studio: "radial-gradient(circle at 50% 25%, rgba(37,99,235,0.55), rgba(15,23,42,0.95) 72%)",
    office: "linear-gradient(150deg, rgba(30,64,175,0.45), rgba(15,23,42,0.95))",
    data_center: "linear-gradient(160deg, rgba(49,46,129,0.55), rgba(2,6,23,0.98))",
    election: "linear-gradient(150deg, rgba(180,83,9,0.4), rgba(15,23,42,0.96))",
    weather: "linear-gradient(160deg, rgba(12,74,110,0.65), rgba(2,6,23,0.98))",
    city: "linear-gradient(180deg, rgba(30,58,138,0.45), rgba(2,6,23,0.98))",
    laboratory: "linear-gradient(155deg, rgba(13,148,136,0.42), rgba(15,23,42,0.96))",
    court: "linear-gradient(155deg, rgba(120,53,15,0.45), rgba(15,23,42,0.96))",
    market: "linear-gradient(155deg, rgba(21,128,61,0.42), rgba(15,23,42,0.96))",
    generic: "linear-gradient(160deg, rgba(37,99,235,0.32), rgba(15,23,42,0.96))",
  };
  return (
    <AbsoluteFill style={{ background: base[setting] || base.generic, overflow: "hidden" }}>
      {setting === "office" ? (
        <div style={{ position: "absolute", inset: "8% 8% 35% 8%", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 18 }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} style={{ borderRadius: 10, background: "rgba(147,197,253,0.12)", border: "1px solid rgba(147,197,253,0.25)" }} />
          ))}
        </div>
      ) : null}
      {setting === "data_center" ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", justifyContent: "space-around", alignItems: "flex-end", padding: "0 5%", opacity: 0.4 }}>
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} style={{ width: "8%", height: `${40 + (i % 3) * 12}%`, borderRadius: "10px 10px 0 0", background: "rgba(99,102,241,0.35)", borderTop: "3px solid rgba(165,180,252,0.7)" }} />
          ))}
        </div>
      ) : null}
      {setting === "election" ? (
        <div style={{ position: "absolute", inset: 0, opacity: 0.25, backgroundImage: "repeating-linear-gradient(135deg, rgba(251,191,36,0.4) 0 18px, transparent 18px 36px)" }} />
      ) : null}
      {setting === "weather" ? (
        <div style={{ position: "absolute", inset: 0, opacity: 0.3 }}>
          {Array.from({ length: 14 }).map((_, i) => (
            <div key={i} style={{ position: "absolute", left: `${(i * 7 + drift * 20) % 100}%`, top: `${(i * 13) % 90}%`, width: 3, height: 36, background: "rgba(147,197,253,0.45)", transform: "rotate(18deg)" }} />
          ))}
        </div>
      ) : null}
      {setting === "city" ? (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "32%", display: "flex", alignItems: "flex-end", gap: 10, padding: "0 4%", opacity: 0.5 }}>
          {[120, 180, 90, 230, 150, 200, 110, 260, 140, 190].map((h, i) => (
            <div key={i} style={{ flex: 1, height: h, background: "rgba(30,58,138,0.7)", borderTop: "2px solid rgba(147,197,253,0.4)" }} />
          ))}
        </div>
      ) : null}
      {setting === "court" ? (
        <div style={{ position: "absolute", inset: 0, opacity: 0.25, backgroundImage: "repeating-linear-gradient(90deg, rgba(251,191,36,0.4) 0 2px, transparent 2px 18%)" }} />
      ) : null}
      {setting === "market" ? (
        <div style={{ position: "absolute", inset: 0, opacity: 0.22, backgroundImage: "repeating-linear-gradient(0deg, rgba(134,239,172,0.5) 0 1px, transparent 1px 24px)" }} />
      ) : null}
      <div
        style={{
          position: "absolute",
          left: "5%",
          right: "5%",
          bottom: "7%",
          height: 12,
          borderRadius: 99,
          background: "linear-gradient(90deg, rgba(96,165,250,0.0), rgba(96,165,250,0.55), rgba(96,165,250,0.0))",
          opacity: 0.8,
        }}
      />
    </AbsoluteFill>
  );
}

export function IllustrationStage({
  scene,
  vertical,
  cover,
  width,
  height,
}: {
  scene: StoryboardScene;
  vertical: boolean;
  cover?: string | null;
  width: number;
  height: number;
}) {
  const resolved = resolveSceneIllustration(scene);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const appear = spring({ frame, fps, config: { damping: 16, stiffness: 100 } });
  const characterHeight = vertical ? Math.min(300, height * 0.2) : Math.min(310, height * 0.34);
  const propSize = vertical ? Math.min(165, width * 0.17) : Math.min(170, height * 0.2);
  return (
    <div
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius: 34,
        border: "1px solid rgba(148,163,184,0.3)",
        flex: 1,
        minHeight: vertical ? height * 0.44 : height * 0.56,
        boxShadow: "0 35px 90px rgba(2,6,23,0.55)",
      }}
    >
      <SettingBackdrop setting={resolved.setting} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: vertical ? "column" : "row",
          alignItems: "center",
          justifyContent: "center",
          gap: vertical ? 8 : 20,
          padding: vertical ? "20px 22px" : "22px 34px",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap: vertical ? 10 : 18 }}>
          {resolved.characters.slice(0, 2).map((character, index) => (
            <CharacterView
              key={`${character}-${index}`}
              kind={character}
              index={index}
              mood={resolved.mood}
              height={characterHeight}
            />
          ))}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: resolved.props.length > 2 ? "repeat(2, auto)" : "auto",
            gap: vertical ? 8 : 16,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {resolved.props.slice(0, 4).map((prop, index) => (
            <PropView key={`${prop}-${index}`} kind={prop} index={index} size={propSize} />
          ))}
        </div>
      </div>
      {cover ? (
        <div
          style={{
            position: "absolute",
            right: 20,
            top: 20,
            width: vertical ? 160 : 170,
            height: vertical ? 96 : 106,
            borderRadius: 16,
            overflow: "hidden",
            border: "2px solid rgba(226,232,240,0.35)",
            boxShadow: "0 12px 30px rgba(2,6,23,0.55)",
            opacity: appear,
            transform: `scale(${0.9 + appear * 0.1})`,
          }}
        >
          <img src={cover} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: 22,
          bottom: 18,
          display: "flex",
          gap: 8,
        }}
      >
        {[resolved.setting, resolved.mood].map((label) => (
          <span
            key={label}
            style={{
              borderRadius: 999,
              padding: "7px 14px",
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "#dbeafe",
              backgroundColor: "rgba(2,6,23,0.64)",
              border: "1px solid rgba(148,163,184,0.3)",
            }}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
