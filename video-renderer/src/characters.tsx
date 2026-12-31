import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

import type { CharacterAction, CharacterGaze, CharacterLook, CharacterType, MoodType } from "./types";

type CharacterStyle = {
  skin: string;
  skinLight: string;
  skinShadow: string;
  top: string;
  topShade: string;
  bottom: string;
  accent: string;
  hair: string;
  hairStyle: "short" | "bob" | "bun" | "curly" | "bald" | "long" | "side";
  outfit: "blazer" | "hoodie" | "suit" | "coat" | "robe" | "vest" | "sweater" | "casual";
  glasses?: boolean;
  facialHair?: boolean;
  label: string;
};

const ACCENT_COLORS: Record<string, string> = {
  blue: "#547a9e",
  orange: "#d98b54",
  green: "#789b83",
  red: "#c87570",
  beige: "#dccdb8",
  navy: "#34495e",
};

const CHARACTER_STYLES: Record<CharacterType, CharacterStyle> = {
  presenter: {
    skin: "#d6ad92",
    skinLight: "#efd0b8",
    skinShadow: "#a87a5e",
    top: "#34495e",
    topShade: "#22313f",
    bottom: "#2b3540",
    accent: "#f4f1ea",
    hair: "#2f2a26",
    hairStyle: "short",
    outfit: "blazer",
    label: "Presenter",
  },
  reporter: {
    skin: "#c99776",
    skinLight: "#e4baa0",
    skinShadow: "#96684e",
    top: "#547a9e",
    topShade: "#36536b",
    bottom: "#2c3946",
    accent: "#f4f1ea",
    hair: "#3a2a20",
    hairStyle: "bob",
    outfit: "blazer",
    label: "Reporter",
  },
  engineer: {
    skin: "#b07f5e",
    skinLight: "#d2a17e",
    skinShadow: "#7d563e",
    top: "#d98b54",
    topShade: "#9a5e36",
    bottom: "#30343b",
    accent: "#f4f1ea",
    hair: "#241f1c",
    hairStyle: "side",
    outfit: "hoodie",
    glasses: true,
    label: "Engineer",
  },
  voter: {
    skin: "#8d6046",
    skinLight: "#b48568",
    skinShadow: "#61402f",
    top: "#b8b7b1",
    topShade: "#85847f",
    bottom: "#5f5e5a",
    accent: "#dccdb8",
    hair: "#1f1b18",
    hairStyle: "bun",
    outfit: "sweater",
    label: "Voter",
  },
  official: {
    skin: "#e0b99d",
    skinLight: "#f2d5c0",
    skinShadow: "#b48769",
    top: "#30343b",
    topShade: "#1e2228",
    bottom: "#22272d",
    accent: "#f4f1ea",
    hair: "#5a5149",
    hairStyle: "short",
    outfit: "suit",
    label: "Official",
  },
  scientist: {
    skin: "#c08e6c",
    skinLight: "#deb497",
    skinShadow: "#8d624a",
    top: "#f4f1ea",
    topShade: "#c9beac",
    bottom: "#3a434c",
    accent: "#547a9e",
    hair: "#33251c",
    hairStyle: "curly",
    outfit: "coat",
    glasses: true,
    label: "Scientist",
  },
  analyst: {
    skin: "#d2a382",
    skinLight: "#edc6aa",
    skinShadow: "#9f7054",
    top: "#789b83",
    topShade: "#4f6d58",
    bottom: "#30343b",
    accent: "#f4f1ea",
    hair: "#2c241f",
    hairStyle: "side",
    outfit: "vest",
    glasses: true,
    label: "Analyst",
  },
  robot: {
    skin: "#ded9cf",
    skinLight: "#f4f1ea",
    skinShadow: "#a9a397",
    top: "#547a9e",
    topShade: "#36536b",
    bottom: "#34495e",
    accent: "#d98b54",
    hair: "#547a9e",
    hairStyle: "bald",
    outfit: "casual",
    label: "AI",
  },
  developer: {
    skin: "#9c6b4d",
    skinLight: "#c08f6d",
    skinShadow: "#6e4832",
    top: "#547a9e",
    topShade: "#34495e",
    bottom: "#2b323a",
    accent: "#d98b54",
    hair: "#201a17",
    hairStyle: "curly",
    outfit: "hoodie",
    glasses: true,
    label: "Developer",
  },
  executive: {
    skin: "#d4ad93",
    skinLight: "#efd1ba",
    skinShadow: "#a47a5e",
    top: "#34495e",
    topShade: "#1f2c39",
    bottom: "#1f2a35",
    accent: "#d98b54",
    hair: "#3a332c",
    hairStyle: "side",
    outfit: "suit",
    facialHair: true,
    label: "Executive",
  },
  trader: {
    skin: "#b9815f",
    skinLight: "#d9a886",
    skinShadow: "#865a40",
    top: "#d98b54",
    topShade: "#9a5e36",
    bottom: "#30343b",
    accent: "#f4f1ea",
    hair: "#241c17",
    hairStyle: "short",
    outfit: "vest",
    label: "Trader",
  },
  doctor: {
    skin: "#c99573",
    skinLight: "#e5b99e",
    skinShadow: "#94654a",
    top: "#f4f1ea",
    topShade: "#c9beac",
    bottom: "#34495e",
    accent: "#789b83",
    hair: "#2f2620",
    hairStyle: "bob",
    outfit: "coat",
    label: "Doctor",
  },
  judge: {
    skin: "#c7a58c",
    skinLight: "#e4c6ac",
    skinShadow: "#94725b",
    top: "#30343b",
    topShade: "#1a1d21",
    bottom: "#1f2226",
    accent: "#f4f1ea",
    hair: "#cfc8bd",
    hairStyle: "short",
    outfit: "robe",
    label: "Judge",
  },
  activist: {
    skin: "#936447",
    skinLight: "#b9886a",
    skinShadow: "#654430",
    top: "#789b83",
    topShade: "#506e59",
    bottom: "#34495e",
    accent: "#d98b54",
    hair: "#241a15",
    hairStyle: "long",
    outfit: "casual",
    label: "Activist",
  },
  citizen: {
    skin: "#ad7c5c",
    skinLight: "#d0a281",
    skinShadow: "#7b543e",
    top: "#b8b7b1",
    topShade: "#8a8881",
    bottom: "#4a4a48",
    accent: "#547a9e",
    hair: "#36271e",
    hairStyle: "short",
    outfit: "sweater",
    label: "Citizen",
  },
};

type Pose = {
  leftHand: [number, number];
  rightHand: [number, number];
  leftElbow: [number, number];
  rightElbow: [number, number];
  lean: number;
  headTilt: number;
  bounce: number;
};

const POSES: Record<CharacterAction, Pose> = {
  talking: {
    leftHand: [56, 238],
    leftElbow: [44, 194],
    rightHand: [198, 152],
    rightElbow: [196, 202],
    lean: 0,
    headTilt: -2,
    bounce: 0,
  },
  presenting: {
    leftHand: [38, 182],
    leftElbow: [48, 208],
    rightHand: [204, 182],
    rightElbow: [194, 208],
    lean: 0,
    headTilt: 0,
    bounce: 0,
  },
  pointing: {
    leftHand: [56, 240],
    leftElbow: [44, 196],
    rightHand: [226, 150],
    rightElbow: [192, 184],
    lean: 1.5,
    headTilt: -3,
    bounce: 0,
  },
  thinking: {
    leftHand: [112, 100],
    leftElbow: [38, 188],
    rightHand: [184, 236],
    rightElbow: [196, 194],
    lean: -1,
    headTilt: 5,
    bounce: 0,
  },
  typing: {
    leftHand: [104, 208],
    leftElbow: [46, 208],
    rightHand: [138, 208],
    rightElbow: [196, 208],
    lean: 4,
    headTilt: -2,
    bounce: 0,
  },
  reporting: {
    leftHand: [94, 188],
    leftElbow: [46, 198],
    rightHand: [180, 154],
    rightElbow: [194, 198],
    lean: 0,
    headTilt: -1,
    bounce: 0,
  },
  explaining: {
    leftHand: [70, 186],
    leftElbow: [46, 202],
    rightHand: [174, 178],
    rightElbow: [196, 198],
    lean: 0,
    headTilt: 0,
    bounce: 0,
  },
  shocked: {
    leftHand: [30, 150],
    leftElbow: [40, 190],
    rightHand: [210, 150],
    rightElbow: [200, 190],
    lean: -3,
    headTilt: 0,
    bounce: 0,
  },
  listening: {
    leftHand: [58, 242],
    leftElbow: [44, 196],
    rightHand: [184, 240],
    rightElbow: [196, 196],
    lean: 0,
    headTilt: 3,
    bounce: 0,
  },
  celebrating: {
    leftHand: [58, 196],
    leftElbow: [44, 198],
    rightHand: [216, 104],
    rightElbow: [204, 172],
    lean: 0,
    headTilt: -3,
    bounce: 8,
  },
};

function mouthPath(
  action: CharacterAction,
  mood: MoodType,
  talk: number,
): { d: string; fill: string } {
  const open = Math.max(0, talk);
  if (action === "shocked") {
    return {
      d: "M106 102 Q120 94 134 102 Q132 118 120 120 Q108 118 106 102Z",
      fill: "#2a2a2f",
    };
  }
  if (action === "celebrating") {
    return {
      d: `M104 101 Q120 ${106 + open * 4} 136 101 Q132 ${116 + open * 5} 120 ${117 + open * 5} Q108 ${116 + open * 5} 104 101Z`,
      fill: "#2b2b30",
    };
  }
  if (mood === "alarming" || mood === "serious") {
    return {
      d: `M108 104 Q120 ${105 + open * 2} 132 104 Q128 ${110 + open * 4} 120 ${111 + open * 4} Q112 ${110 + open * 4} 108 104Z`,
      fill: "#2a2a2f",
    };
  }
  if (mood === "hopeful") {
    return {
      d: `M106 102 Q120 ${106 + open * 3} 134 102 Q130 ${116 + open * 4} 120 ${117 + open * 4} Q110 ${116 + open * 4} 106 102Z`,
      fill: "#2a2a2f",
    };
  }
  return {
    d: `M108 103 Q120 ${105 + open * 3} 132 103 Q128 ${111 + open * 4} 120 ${112 + open * 4} Q112 ${111 + open * 4} 108 103Z`,
    fill: "#29292e",
  };
}

function Hair({ style, color }: { style: CharacterStyle["hairStyle"]; color: string }) {
  if (style === "bald") return null;
  if (style === "bun") {
    return (
      <>
        <path d="M78 74 Q74 34 112 26 Q152 24 162 64 Q164 80 156 92 Q144 54 118 50 Q94 48 78 74Z" fill={color} />
        <circle cx="134" cy="24" r="20" fill={color} />
      </>
    );
  }
  if (style === "bob") {
    return (
      <>
        <path d="M74 88 Q70 36 120 24 Q170 28 168 88 Q160 100 152 92 Q150 58 120 52 Q92 52 88 92 Q82 102 74 88Z" fill={color} />
        <path d="M76 72 Q66 104 76 128 Q86 118 86 88Z" fill={color} />
        <path d="M164 72 Q174 104 164 128 Q154 118 154 88Z" fill={color} />
      </>
    );
  }
  if (style === "long") {
    return (
      <>
        <path d="M76 80 Q70 32 120 24 Q170 28 166 82 Q162 118 170 156 Q154 148 146 116 Q146 62 120 52 Q94 52 86 94 Q82 132 66 152 Q74 112 76 80Z" fill={color} />
      </>
    );
  }
  if (style === "curly") {
    return (
      <>
        {[
          [90, 44, 20],
          [110, 30, 22],
          [134, 30, 22],
          [154, 46, 20],
          [166, 68, 16],
          [74, 68, 16],
        ].map(([cx, cy, r], index) => (
          <circle key={index} cx={cx} cy={cy} r={r} fill={color} />
        ))}
      </>
    );
  }
  if (style === "side") {
    return (
      <>
        <path d="M78 82 Q70 40 116 26 Q154 24 164 60 Q148 44 120 48 Q100 54 98 82 Q90 94 78 82Z" fill={color} />
      </>
    );
  }
  return (
    <>
      <path d="M78 78 Q76 34 118 26 Q162 28 164 76 Q150 48 122 48 Q98 48 88 72 Q84 80 78 78Z" fill={color} />
    </>
  );
}

export function CharacterView({
  kind,
  index = 0,
  mood = "neutral",
  action = "talking",
  height = 310,
  look,
  talkingEnabled = true,
  gaze = "camera",
}: {
  kind: CharacterType;
  index?: number;
  mood?: MoodType;
  action?: CharacterAction;
  height?: number;
  look?: CharacterLook | null;
  talkingEnabled?: boolean;
  gaze?: CharacterGaze;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const baseStyle = CHARACTER_STYLES[kind] || CHARACTER_STYLES.presenter;
  const style: CharacterStyle = {
    ...baseStyle,
    ...(look?.outfit ? { outfit: look.outfit as CharacterStyle["outfit"] } : {}),
    ...(look?.hair_style ? { hairStyle: look.hair_style as CharacterStyle["hairStyle"] } : {}),
    ...(look?.glasses !== null && look?.glasses !== undefined ? { glasses: look.glasses } : {}),
    ...(look?.facial_hair !== null && look?.facial_hair !== undefined
      ? { facialHair: look.facial_hair }
      : {}),
    ...(look?.accent && ACCENT_COLORS[look.accent]
      ? { accent: ACCENT_COLORS[look.accent] }
      : {}),
  };
  const pose = POSES[action] || POSES.talking;
  const appear = spring({ frame: frame - index * 5, fps, config: { damping: 17, stiffness: 95, mass: 0.8 } });
  const isRobot = kind === "robot";

  const bob = Math.sin((frame + index * 23) / 20) * 3.5 + pose.bounce * Math.abs(Math.sin((frame + index * 11) / 12));
  const breath = 1 + Math.sin((frame + index * 17) / 23) * 0.006;
  const blinkPhase = (frame + index * 19) % 94;
  const blink = blinkPhase < 4 ? interpolate(blinkPhase, [0, 2, 4], [1, 0.08, 1]) : 1;
  const talking = !talkingEnabled
    ? 0.08
    : action === "shocked"
      ? 0.7
      : 0.3 + 0.7 * Math.abs(Math.sin((frame + index * 9) / 4.6));
  const headTilt = pose.headTilt + Math.sin((frame + index * 13) / 18) * 2.2;
  const nod = action === "talking" || action === "explaining" ? Math.sin((frame + index * 11) / 9) * 2.2 : Math.sin((frame + index * 7) / 26) * 1.2;
  const gesture = Math.sin((frame + index * 15) / 9) * 4.5;
  const handJitter = action === "typing" ? Math.sin((frame + index * 9) / 2.6) * 3 : 0;
  const wave = action === "celebrating" ? Math.sin((frame + index * 7) / 7) * 7 : 0;
  const recoil = action === "shocked" ? (1 - appear) * 18 : 0;
  const lean = pose.lean + (action === "thinking" ? Math.sin(frame / 30) * 1.2 : 0);
  const gazeShift = gaze === "left" ? -3.2 : gaze === "right" ? 3.2 : gaze === "up" ? -1.8 : gaze === "down" ? 1.8 : 0;
  const eyeShift =
    (action === "thinking" ? -2.2 : action === "pointing" ? 2 : 0) +
    gazeShift +
    Math.sin((frame + index * 8) / 38) * 1.2;

  const leftHand: [number, number] = [
    pose.leftHand[0] + (action === "presenting" ? gesture * 0.25 : gesture * 0.15),
    pose.leftHand[1] + (action === "celebrating" ? -Math.abs(Math.sin(frame / 8)) * 12 : gesture * 0.35),
  ];
  const rightHand: [number, number] = [
    pose.rightHand[0] + (action === "presenting" ? -gesture * 0.25 : -gesture * 0.15) + handJitter,
    pose.rightHand[1] + (action === "celebrating" ? wave : gesture * 0.35) + handJitter,
  ];
  const leftElbow = pose.leftElbow;
  const rightElbow = pose.rightElbow;

  const mouth = mouthPath(
    action,
    mood,
    talking * (mood === "alarming" || action === "shocked" ? 1.2 : 1),
  );
  const browLift = action === "shocked" ? 6 : action === "thinking" ? 2 : mood === "alarming" ? 3 : 0;
  const browTilt = mood === "alarming" || action === "shocked" ? 7 : mood === "analytical" ? 2 : -1;
  const shoulderY = 128;

  const outfitFill = isRobot ? "#4e4e56" : style.top;
  const coatOpen = style.outfit === "coat" || style.outfit === "robe";
  const lapel = style.outfit === "blazer" || style.outfit === "suit" || style.outfit === "coat" || style.outfit === "robe";

  return (
    <div
      style={{
        width: height * 0.8,
        flexShrink: 0,
        transform: `translateY(${(1 - appear) * 36 + bob - recoil}px) scale(${0.92 + appear * 0.08})`,
        opacity: appear,
        transformOrigin: "bottom center",
        textAlign: "center",
      }}
    >
      <svg viewBox="0 0 240 340" width="100%" height={height} style={{ overflow: "visible" }} aria-hidden="true">
        <defs>
          <radialGradient id={`shadow-${id}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(0,0,0,0.56)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <linearGradient id={`top-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={style.top} />
            <stop offset="100%" stopColor={style.topShade} />
          </linearGradient>
          <linearGradient id={`skin-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={style.skinLight} />
            <stop offset="55%" stopColor={style.skin} />
            <stop offset="100%" stopColor={style.skinShadow} />
          </linearGradient>
          <linearGradient id={`hair-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={style.hair} />
            <stop offset="100%" stopColor="#111114" />
          </linearGradient>
        </defs>

        <ellipse cx="120" cy="327" rx="84" ry="13" fill={`url(#shadow-${id})`} />

        <g transform={`translate(${lean} 0) rotate(${headTilt * 0.25} 120 250) scale(${breath} ${breath})`} style={{ transformOrigin: "120px 320px" }}>
          {isRobot ? (
            <g>
              <rect x="72" y="240" width="42" height="76" rx="13" fill="#34495e" />
              <rect x="126" y="240" width="42" height="76" rx="13" fill="#34495e" />
              <rect x="66" y="304" width="54" height="16" rx="8" fill="#1b1b20" />
              <rect x="120" y="304" width="54" height="16" rx="8" fill="#1b1b20" />
            </g>
          ) : (
            <g>
              <path d="M85 234 Q80 280 88 326 L116 326 Q116 280 120 246 Q124 280 124 326 L152 326 Q160 280 155 234Z" fill={style.bottom} />
              <path d="M86 234 Q84 284 90 326" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
              <path d="M150 236 Q156 282 150 326" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="4" />
              <rect x="86" y="286" width="26" height="4" rx="2" fill="rgba(255,255,255,0.1)" />
              <rect x="128" y="286" width="26" height="4" rx="2" fill="rgba(255,255,255,0.1)" />
            </g>
          )}

          {isRobot ? (
            <g>
              <rect x="80" y="124" width="80" height="124" rx="24" fill={`url(#top-${id})`} />
              <rect x="94" y="142" width="52" height="36" rx="8" fill="#22272d" stroke={style.accent} strokeWidth="2" />
              <circle cx="108" cy="160" r="5" fill={style.accent} opacity={0.65 + 0.35 * Math.abs(Math.sin(frame / 8))} />
              <circle cx="132" cy="160" r="5" fill={style.accent} opacity={0.65 + 0.35 * Math.abs(Math.cos(frame / 8))} />
              <rect x="100" y="196" width="40" height="6" rx="3" fill="#34495e" />
              <circle cx="120" cy="218" r="8" fill="#34495e" stroke={style.accent} strokeWidth="2" />
              <rect x="96" y="222" width="48" height="6" rx="3" fill="#547a9e" />
            </g>
          ) : (
            <g>
              <path d="M80 132 Q120 112 160 132 L168 238 Q120 252 72 238Z" fill={`url(#top-${id})`} />
              {coatOpen ? (
                <path d="M100 130 Q120 150 140 130 L146 240 Q120 246 94 240Z" fill="#d9d9dd" opacity={style.outfit === "robe" ? 0.18 : 0.9} />
              ) : null}
              {lapel && style.outfit !== "robe" ? (
                <>
                  <path d="M102 130 L120 164 L106 202 L86 144Z" fill={style.topShade} opacity="0.9" />
                  <path d="M138 130 L120 164 L134 202 L154 144Z" fill={style.topShade} opacity="0.75" />
                  {style.outfit === "suit" ? (
                    <path d="M118 158 L112 226 L120 232 L128 226Z" fill={style.accent} opacity="0.85" />
                  ) : null}
                </>
              ) : null}
              {style.outfit === "hoodie" ? (
                <>
                  <path d="M88 134 Q120 118 152 134 Q140 156 120 156 Q100 156 88 134Z" fill={style.topShade} />
                  <path d="M108 154 Q109 190 105 214" stroke={style.accent} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
                  <path d="M132 154 Q131 190 135 214" stroke={style.accent} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
                  <path d="M94 224 Q120 238 146 224" fill="none" stroke={style.topShade} strokeWidth="4" />
                </>
              ) : null}
              {style.outfit === "vest" ? (
                <path d="M92 138 Q120 126 148 138 L154 232 Q120 242 86 232Z" fill="#36363d" opacity="0.78" />
              ) : null}
              {style.outfit === "robe" ? (
                <>
                  <path d="M102 132 Q120 150 138 132 L146 240 Q120 246 94 240Z" fill={style.accent} opacity="0.75" />
                  <rect x="86" y="168" width="68" height="10" rx="4" fill={style.topShade} />
                </>
              ) : null}
              {style.outfit === "sweater" ? (
                <>
                  <path d="M94 138 Q120 150 146 138" fill="none" stroke={style.topShade} strokeWidth="5" />
                  <rect x="96" y="172" width="48" height="4" rx="2" fill="rgba(255,255,255,0.1)" />
                  <rect x="96" y="184" width="48" height="4" rx="2" fill="rgba(255,255,255,0.1)" />
                </>
              ) : null}
              {style.outfit === "coat" ? (
                <>
                  <circle cx="156" cy="174" r="7" fill="#2b2b31" />
                  <path d="M156 181 Q150 204 140 224" fill="none" stroke="#303036" strokeWidth="3" />
                  <circle cx="140" cy="226" r="5" fill="#2b2b31" />
                  <rect x="92" y="184" width="24" height="4" rx="2" fill="#55555d" opacity="0.55" />
                </>
              ) : null}
              {kind === "reporter" || kind === "engineer" || kind === "developer" ? (
                <g>
                  <path d="M132 148 L140 206" stroke={style.accent} strokeWidth="4" opacity="0.65" />
                  <rect x="130" y="204" width="20" height="27" rx="4" fill="#f1f1f3" />
                  <rect x="134" y="211" width="12" height="3" rx="1.5" fill="#3b3b42" />
                  <rect x="134" y="218" width="8" height="2.5" rx="1.25" fill="#686870" />
                </g>
              ) : null}
              {kind === "activist" ? (
                <path d="M88 138 Q120 151 152 138 L146 158 Q120 168 94 158Z" fill={style.accent} opacity="0.72" />
              ) : null}
              {kind === "executive" || kind === "official" ? (
                <g>
                  <circle cx="126" cy="148" r="4" fill={style.accent} />
                  <rect x="120" y="146" width="12" height="3" rx="1.5" fill={style.topShade} />
                </g>
              ) : null}
            </g>
          )}

          {!isRobot ? (
            <g>
              <rect x="112" y="108" width="16" height="28" rx="7" fill={style.skinShadow} />
              <path d="M103 112 Q120 126 137 112 L137 126 Q120 136 103 126Z" fill={style.skin} />
            </g>
          ) : null}

          <g transform={`translate(0 ${nod}) rotate(${headTilt} 120 100)`} style={{ transformOrigin: "120px 110px" }}>
            {isRobot ? (
              <g>
                <rect x="80" y="48" width="80" height="76" rx="22" fill={`url(#skin-${id})`} />
                <rect x="90" y="66" width="60" height="34" rx="10" fill="#22272d" />
                <circle cx="108" cy="83" r="7" fill={style.accent} opacity={blink > 0.5 ? 1 : 0.25} />
                <circle cx="132" cy="83" r="7" fill={style.accent} opacity={blink > 0.5 ? 1 : 0.25} />
                <path d="M104 110 Q120 116 136 110" fill="none" stroke={style.accent} strokeWidth="4" strokeLinecap="round" />
                <line x1="120" y1="48" x2="120" y2="28" stroke={style.skinShadow} strokeWidth="6" strokeLinecap="round" />
                <circle cx="120" cy="26" r="7" fill={style.accent} opacity={0.65 + 0.35 * Math.abs(Math.sin(frame / 9))} />
                <rect x="74" y="76" width="8" height="20" rx="4" fill={style.skinShadow} />
                <rect x="158" y="76" width="8" height="20" rx="4" fill={style.skinShadow} />
              </g>
            ) : (
              <g>
                <ellipse cx="79" cy="90" rx="9" ry="14" fill={style.skinShadow} />
                <ellipse cx="161" cy="90" rx="9" ry="14" fill={style.skinShadow} />
                <path d="M80 78 Q80 36 120 31 Q160 36 160 78 Q158 112 136 132 Q126 141 120 141 Q114 141 104 132 Q82 112 80 78Z" fill={`url(#skin-${id})`} />
                <path d="M84 96 Q96 122 112 132 Q100 116 98 94Z" fill={style.skinShadow} opacity="0.35" />
                <path d="M156 96 Q146 120 132 132 Q142 114 144 94Z" fill={style.skinShadow} opacity="0.28" />
                <Hair style={style.hairStyle} color={`url(#hair-${id})`} />
                <path d="M104 82 Q109 78 115 82" fill="none" stroke={style.hair} strokeWidth={3.2 + browTilt * 0.15} strokeLinecap="round" transform={`rotate(${-browTilt} 109 82)`} />
                <path d="M125 82 Q131 78 136 82" fill="none" stroke={style.hair} strokeWidth={3.2 + browTilt * 0.15} strokeLinecap="round" transform={`rotate(${browTilt} 131 82)`} />
                <g transform={`translate(${eyeShift} 0)`}>
                  <ellipse cx="108" cy="92" rx="8.5" ry={7.6 * blink} fill="#f2f2f4" />
                  <ellipse cx="132" cy="92" rx="8.5" ry={7.6 * blink} fill="#f2f2f4" />
                  <circle cx="109" cy="92.5" r={3.4 * Math.min(1, blink + 0.15)} fill="#222227" />
                  <circle cx="133" cy="92.5" r={3.4 * Math.min(1, blink + 0.15)} fill="#222227" />
                  <circle cx="110.2" cy="91.2" r="1.2" fill="#ffffff" opacity="0.9" />
                  <circle cx="134.2" cy="91.2" r="1.2" fill="#ffffff" opacity="0.9" />
                </g>
                <path d="M108 100 Q105 105 108 110" fill="none" stroke={style.skinShadow} strokeWidth="2" strokeLinecap="round" opacity="0.8" />
                <path d="M120 100 Q117 108 121 112" fill="none" stroke={style.skinShadow} strokeWidth="2" strokeLinecap="round" opacity="0.6" />
                <path d={mouth.d} fill={mouth.fill} />
                {style.glasses ? (
                  <g fill="none" stroke="#1c1c20" strokeWidth="3.2">
                    <rect x="95" y="82" width="26" height="19" rx="7" fill="rgba(255,255,255,0.08)" />
                    <rect x="119" y="82" width="26" height="19" rx="7" fill="rgba(255,255,255,0.08)" />
                    <path d="M121 89 H119" />
                    <path d="M95 88 L82 86" />
                    <path d="M145 88 L158 86" />
                  </g>
                ) : null}
                {style.facialHair ? (
                  <>
                    <path d="M96 112 Q104 128 120 132 Q136 128 144 112 Q134 122 120 123 Q106 122 96 112Z" fill={style.hair} opacity="0.72" />
                    <path d="M108 108 Q120 112 132 108" fill="none" stroke={style.hair} strokeWidth="4" strokeLinecap="round" />
                  </>
                ) : null}
                {mood === "hopeful" && !style.facialHair ? (
                  <path d="M98 100 Q92 108 96 116" fill="none" stroke={style.skinShadow} strokeWidth="2" opacity="0.5" />
                ) : null}
              </g>
            )}
          </g>

          <g>
            <path
              d={`M82 ${shoulderY} Q${leftElbow[0]} ${leftElbow[1]} ${leftHand[0]} ${leftHand[1]}`}
              fill="none"
              stroke={`url(#top-${id})`}
              strokeWidth="25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx={leftHand[0]} cy={leftHand[1]} r="12.5" fill={`url(#skin-${id})`} />
            <path d={`M${leftHand[0] - 5} ${leftHand[1] + 4} L${leftHand[0] + 2} ${leftHand[1] + 11}`} stroke={style.skinShadow} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
            <path
              d={`M158 ${shoulderY} Q${rightElbow[0]} ${rightElbow[1]} ${rightHand[0]} ${rightHand[1]}`}
              fill="none"
              stroke={`url(#top-${id})`}
              strokeWidth="25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx={rightHand[0]} cy={rightHand[1]} r="12.5" fill={`url(#skin-${id})`} />
            <path d={`M${rightHand[0] + 5} ${rightHand[1] + 4} L${rightHand[0] - 2} ${rightHand[1] + 11}`} stroke={style.skinShadow} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
          </g>
          {!isRobot ? (
            <path d="M80 132 Q120 112 160 132" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="3" />
          ) : null}
        </g>
      </svg>
    </div>
  );
}
