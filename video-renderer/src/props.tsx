import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

import type { PropType } from "./types";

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
    config: { damping: 14, stiffness: 110, mass: 0.7 },
  });
  const pulse = 0.5 + 0.5 * Math.abs(Math.sin((frame + index * 9) / 8));
  const float = Math.sin((frame + index * 15) / 18) * 5;
  const tilt = Math.sin((frame + index * 13) / 24) * 1.8;
  const spin = (frame + index * 17) * 1.3;
  const swing = Math.sin((frame + index * 11) / 8);
  const scale = 0.78 + appear * 0.22;
  const common = {
    width: size,
    height: size,
    transform: `translateY(${(1 - appear) * 26 + float}px) rotate(${tilt}deg) scale(${scale})`,
    opacity: appear,
    filter: "drop-shadow(0 18px 26px rgba(3,3,5,0.5))",
    flexShrink: 0,
  } as React.CSSProperties;

  const bars = [0.36, 0.58, 0.44, 0.78, 0.64];
  const moneyBills = [0, 1, 2];
  const clouds = (x: number, y: number, s = 1) => (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 16 Q0 8 8 8 Q11 0 20 0 Q29 0 32 8 Q42 8 42 16Z"
      fill="#8a8881"
      opacity="0.7"
    />
  );

  const body = (() => {
    switch (kind) {
      case "laptop":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="22" y="16" width="76" height="52" rx="7" fill="#28282e" stroke="#547a9e" strokeWidth="3" />
            <rect x="30" y="24" width="60" height="36" rx="3" fill="#141418" />
            {[0, 1, 2, 3].map((i) => (
              <rect key={i} x="36" y={30 + i * 7} width={18 + ((i * 13) % 32)} height="3.5" rx="1.7" fill={i === 0 ? "#f4f1ea" : "#64646c"} opacity={i === 0 ? 0.6 + 0.4 * pulse : 1} />
            ))}
            <rect x="10" y="68" width="100" height="13" rx="5" fill="#3f3f46" />
            <rect x="44" y="73" width="32" height="3" rx="1.5" fill="#a1a1aa" />
          </svg>
        );
      case "desktop":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="10" y="14" width="70" height="50" rx="6" fill="#17171b" stroke="#bebec4" strokeWidth="3" />
            <rect x="18" y="22" width="36" height="4" rx="2" fill="#547a9e" />
            <rect x="18" y="31" width="26" height="4" rx="2" fill="#3c4c5a" />
            <rect x="18" y="40" width="42" height="4" rx="2" fill="#3c4c5a" />
            <rect x="36" y="64" width="18" height="12" fill="#3c4c5a" />
            <rect x="24" y="76" width="42" height="6" rx="3" fill="#7d7a72" />
            <rect x="88" y="10" width="22" height="74" rx="5" fill="#28282e" stroke="#3c4c5a" strokeWidth="2" />
            <circle cx="99" cy="22" r="3" fill="#f4f1ea" opacity={pulse} />
            <circle cx="99" cy="33" r="3" fill="#8a8881" opacity={1 - pulse * 0.5} />
            <rect x="93" y="44" width="12" height="3" rx="1.5" fill="#7d7a72" />
          </svg>
        );
      case "server":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            {[0, 1, 2].map((row) => (
              <g key={row}>
                <rect x="20" y={8 + row * 28} width="80" height="22" rx="5" fill="#28282e" stroke="#3c4c5a" strokeWidth="2" />
                <circle cx="32" cy={19 + row * 28} r="3.5" fill="#f4f1ea" opacity={row === 0 ? pulse : 0.45 + 0.55 * Math.abs(Math.sin((frame + row * 7) / 6))} />
                <circle cx="43" cy={19 + row * 28} r="3.5" fill="#a1a1aa" opacity={1 - pulse * 0.5} />
                <rect x="54" y={16 + row * 28} width="36" height="5" rx="2.5" fill="#3c4c5a" />
                <rect x="54" y={23 + row * 28} width={12 + ((frame + row * 10) % 24)} height="2" rx="1" fill="#34495e" opacity="0.5" />
              </g>
            ))}
          </svg>
        );
      case "phone":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="34" y="5" width="52" height="90" rx="13" fill="#17171b" stroke="#34495e" strokeWidth="3" />
            <rect x="40" y="15" width="40" height="66" rx="6" fill="#28282e" />
            <rect x="46" y="24" width="24" height="5" rx="2.5" fill="#dccdb8" opacity={0.55 + 0.45 * pulse} />
            <rect x="46" y="35" width="28" height="4" rx="2" fill="#7d7a72" />
            <rect x="46" y="45" width="18" height="4" rx="2" fill="#7d7a72" />
            <circle cx="96" cy="20" r="7" fill="#f4f1ea" opacity={0.4 + 0.5 * pulse} />
            <circle cx="60" cy="88" r="4" fill="#3c4c5a" />
          </svg>
        );
      case "ballot_box":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="20" y="34" width="80" height="52" rx="7" fill="#34495e" />
            <rect x="20" y="34" width="80" height="13" rx="7" fill="#4f5d69" />
            <rect x="44" y="30" width="32" height="5" rx="2.5" fill="#17171b" />
            <g transform={`translate(0 ${interpolate(appear, [0, 1], [18, 0])})`}>
              <rect x="51" y="10" width="18" height="24" rx="2" fill="#f4f1ea" />
              <path d="M55 19 L59 23 L66 14" fill="none" stroke="#55555d" strokeWidth="3" strokeLinecap="round" />
            </g>
            <rect x="32" y="55" width="56" height="4" rx="2" fill="#dccdb8" opacity="0.6" />
          </svg>
        );
      case "chart":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="16" y="12" width="88" height="76" rx="8" fill="#17171b" stroke="#3c4c5a" strokeWidth="2" />
            {bars.map((value, i) => (
              <rect key={i} x={28 + i * 14} y={78 - value * 54 * appear} width="9" height={value * 54 * appear} rx="3" fill={i === 3 ? "#d98b54" : i % 2 === 0 ? "#547a9e" : "#789b83"} opacity={i === 3 ? 0.55 + 0.45 * pulse : 1} />
            ))}
            <line x1="24" y1="78" x2="96" y2="78" stroke="#7d7a72" strokeWidth="2" />
            <path d="M28 58 L42 48 L56 52 L70 34 L84 42 L96 26" fill="none" stroke="#f4f1ea" strokeWidth="2" opacity={0.35 + 0.35 * pulse} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );
      case "document":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M30 10 H78 L92 24 V90 H30 Z" fill="#f4f1ea" />
            <path d="M78 10 V24 H92" fill="#a1a1aa" />
            {[0, 1, 2, 3, 4].map((i) => (
              <rect key={i} x="40" y={32 + i * 10} width={i === 4 ? 26 : 42} height="4" rx="2" fill={i === 0 ? "#52525b" : "#8a8881"} opacity={i === 0 ? 0.8 : 0.6} />
            ))}
          </svg>
        );
      case "microphone":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="49" y="14" width="22" height="42" rx="11" fill="#547a9e" />
            {[0, 1, 2].map((i) => (
              <line key={i} x1="53" y1={24 + i * 8} x2="67" y2={24 + i * 8} stroke="#4f5d69" strokeWidth="1.5" />
            ))}
            <path d="M38 46 Q38 68 60 68 Q82 68 82 46" fill="none" stroke="#8a8881" strokeWidth="5" strokeLinecap="round" />
            <line x1="60" y1="68" x2="60" y2="88" stroke="#8a8881" strokeWidth="5" />
            <line x1="42" y1="88" x2="78" y2="88" stroke="#8a8881" strokeWidth="5" strokeLinecap="round" />
            {[0, 1].map((i) => (
              <circle key={i} cx="88" cy="34" r={7 + i * 6} fill="none" stroke="#dccdb8" strokeWidth="2" opacity={(0.2 + 0.5 * pulse) / (i + 1)} />
            ))}
          </svg>
        );
      case "camera":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="16" y="30" width="70" height="44" rx="8" fill="#3f3f47" />
            <rect x="30" y="20" width="26" height="14" rx="4" fill="#53535b" />
            <circle cx="86" cy="52" r="18" fill="#17171b" stroke="#34495e" strokeWidth="3" />
            <circle cx="86" cy="52" r="10" fill="#34495e" opacity={pulse} />
            <circle cx="86" cy="52" r="4" fill="#dccdb8" />
            <circle cx="30" cy="42" r="4" fill="#f4f1ea" opacity={0.4 + 0.5 * pulse} />
          </svg>
        );
      case "globe":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <circle cx="60" cy="50" r="38" fill="#3a3a42" stroke="#34495e" strokeWidth="3" />
            <g transform={`translate(60 50) rotate(${spin * 0.15}) translate(-60 -50)`} opacity="0.9">
              <ellipse cx="60" cy="50" rx="16" ry="38" fill="none" stroke="#34495e" strokeWidth="2" opacity="0.75" />
              <line x1="22" y1="50" x2="98" y2="50" stroke="#34495e" strokeWidth="2" opacity="0.7" />
              <path d="M34 28 Q60 40 86 28" fill="none" stroke="#34495e" strokeWidth="2" opacity="0.65" />
              <path d="M34 72 Q60 60 86 72" fill="none" stroke="#34495e" strokeWidth="2" opacity="0.65" />
            </g>
            <circle cx="74" cy="38" r="5" fill="#f4f1ea" opacity={0.35 + 0.6 * pulse} />
            <path d="M52 42 Q60 36 68 42 Q64 50 56 52Z" fill="#8c8c94" opacity="0.8" />
          </svg>
        );
      case "shield":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M60 10 L94 22 V50 Q94 76 60 90 Q26 76 26 50 V22 Z" fill="#4f5d69" stroke="#f4f1ea" strokeWidth="3" />
            <path d="M60 18 L86 27 V50 Q86 70 60 82 Q34 70 34 50 V27 Z" fill="none" stroke="#8a8881" strokeWidth="1.5" opacity={0.4 + 0.4 * pulse} />
            <path d="M45 50 L56 61 L77 38" fill="none" stroke="#f4f1ea" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );
      case "chip":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="30" y="20" width="60" height="60" rx="8" fill="#35353c" stroke="#34495e" strokeWidth="3" />
            <rect x="44" y="34" width="32" height="32" rx="4" fill="#55555d" opacity={0.5 + 0.5 * pulse} />
            <rect x="52" y="42" width="16" height="16" rx="2" fill="#f4f1ea" opacity={0.25 + 0.5 * pulse} />
            {[0, 1, 2, 3].map((i) => (
              <g key={i} stroke="#34495e" strokeWidth="3">
                <line x1={40 + i * 12} y1="20" x2={40 + i * 12} y2="10" />
                <line x1={40 + i * 12} y1="80" x2={40 + i * 12} y2="90" />
                <line x1="30" y1={30 + i * 12} x2="20" y2={30 + i * 12} />
                <line x1="90" y1={30 + i * 12} x2="100" y2={30 + i * 12} />
              </g>
            ))}
          </svg>
        );
      case "cloud":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`translate(${Math.sin((frame + index * 11) / 25) * 4} 0)`}>
              <path d="M28 58 Q18 58 18 47 Q18 36 30 35 Q34 21 50 21 Q66 21 70 33 Q86 31 90 45 Q102 47 102 58 Z" fill="#8a8881" />
              <path d="M36 42 Q44 34 54 36" fill="none" stroke="#34495e" strokeWidth="2" opacity="0.4" />
            </g>
            <rect x="34" y="63" width="52" height="5" rx="2.5" fill="#53535b" opacity={0.5 + 0.4 * pulse} />
          </svg>
        );
      case "storm":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`translate(${Math.sin((frame + index * 11) / 22) * 3} 0)`}>
              <path d="M28 52 Q18 52 18 41 Q18 30 30 29 Q34 15 50 15 Q66 15 70 27 Q86 25 90 39 Q102 41 102 52 Z" fill="#4f5d69" />
              <path d="M62 50 L48 74 H60 L52 94 L76 66 H64 L72 50 Z" fill="#f4f1ea" opacity={0.35 + 0.65 * pulse} />
              {[32, 46, 84, 94].map((x, i) => (
                <line key={i} x1={x} y1={56 + i * 4} x2={x - 6} y2={78 + i * 4} stroke="#34495e" strokeWidth="3" strokeLinecap="round" opacity={0.55} />
              ))}
            </g>
          </svg>
        );
      case "money":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            {moneyBills.map((i) => (
              <g key={i} transform={`rotate(${(i - 1) * 5 + Math.sin((frame + index * 7) / 14) * 2} 60 52)`}>
                <rect x="18" y="34 - i * 3" width="84" height="36" rx="6" fill={i === 0 ? "#789b83" : i === 1 ? "#547a9e" : "#34495e"} stroke="#f4f1ea" strokeWidth="2" />
              </g>
            ))}
            <circle cx="60" cy="50" r="11" fill="#f4f1ea" opacity={0.85 + 0.15 * pulse} />
            <text x="60" y="55" textAnchor="middle" fontSize="14" fontWeight="800" fill="#43434b">$</text>
            <circle cx="98" cy="74" r="10" fill="#34495e" stroke="#f4f1ea" strokeWidth="2" />
            <text x="98" y="78" textAnchor="middle" fontSize="12" fontWeight="800" fill="#43434b">$</text>
          </svg>
        );
      case "court":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M18 36 L60 12 L102 36 Z" fill="#62626b" />
            <rect x="24" y="36" width="72" height="6" fill="#547a9e" />
            {[30, 48, 68, 86].map((x) => (
              <rect key={x} x={x} y="44" width="8" height="36" fill="#a39e94" />
            ))}
            <rect x="20" y="82" width="80" height="8" fill="#34495e" />
            <rect x="28" y="60" width="64" height="3" fill="#34495e" opacity={0.25 + 0.25 * pulse} />
          </svg>
        );
      case "building":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="20" y="28" width="34" height="60" rx="3" fill="#3f3f47" />
            <rect x="58" y="14" width="42" height="74" rx="3" fill="#28282e" />
            {Array.from({ length: 5 }).map((_, r) =>
              [0, 1, 2].map((c) => (
                <rect key={`${r}-${c}`} x={66 + c * 10} y={22 + r * 12} width="6" height="6" fill={(r + c) % 3 === 0 ? "#f4f1ea" : "#8a8881"} opacity={0.35 + 0.55 * Math.abs(Math.sin((frame + (r + c) * 9) / 18))} />
              )),
            )}
            {Array.from({ length: 4 }).map((_, r) =>
              [0, 1].map((c) => (
                <rect key={`b-${r}-${c}`} x={26 + c * 12} y={36 + r * 12} width="6" height="6" fill="#8a8881" />
              )),
            )}
          </svg>
        );
      case "magnifying_glass":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <circle cx="50" cy="43" r="27" fill="rgba(196,196,204,0.18)" stroke="#34495e" strokeWidth="6" />
            <circle cx="50" cy="43" r="19" fill="none" stroke="#f4f1ea" strokeWidth="1.5" opacity={0.25 + 0.35 * pulse} />
            <line x1="70" y1="63" x2="98" y2="90" stroke="#8a8881" strokeWidth="9" strokeLinecap="round" />
            <rect x="38" y="38" width="22" height="4" rx="2" fill="#f4f1ea" />
            <rect x="38" y="47" width="14" height="4" rx="2" fill="#34495e" />
          </svg>
        );
      case "gavel":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`rotate(${swing * 18} 38 26)`}>
              <rect x="30" y="22" width="58" height="10" rx="3" fill="#34495e" transform="translate(0 0)" />
              <rect x="56" y="30" width="12" height="44" rx="4" fill="#a39e94" />
              <rect x="30" y="22" width="58" height="10" rx="3" fill="#f4f1ea" opacity="0.25" />
            </g>
            <rect x="34" y="78" width="54" height="10" rx="4" fill="#4f5d69" />
            <path d={`M88 ${36 + Math.abs(swing) * 4} L100 ${30 - Math.abs(swing) * 4}`} stroke="#f4f1ea" strokeWidth="2" opacity={0.2 + 0.5 * pulse} />
          </svg>
        );
      case "scales":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="57" y="18" width="6" height="64" rx="3" fill="#547a9e" />
            <rect x="34" y="82" width="52" height="7" rx="3" fill="#4f5d69" />
            <g transform={`rotate(${swing * 6} 60 26)`}>
              <rect x="20" y="23" width="80" height="5" rx="2.5" fill="#dccdb8" />
              <line x1="28" y1="28" x2="22" y2="52" stroke="#a1a1aa" strokeWidth="2" />
              <line x1="28" y1="28" x2="34" y2="52" stroke="#a1a1aa" strokeWidth="2" />
              <path d="M14 52 H42 Q38 66 28 66 Q18 66 14 52Z" fill="#a39e94" />
              <line x1="92" y1="28" x2="86" y2="52" stroke="#a1a1aa" strokeWidth="2" />
              <line x1="92" y1="28" x2="98" y2="52" stroke="#a1a1aa" strokeWidth="2" />
              <path d="M78 52 H106 Q102 66 92 66 Q82 66 78 52Z" fill="#a39e94" />
            </g>
            <circle cx="60" cy="20" r="5" fill="#f4f1ea" />
          </svg>
        );
      case "newspaper":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`rotate(${tilt} 60 50)`}>
              <path d="M18 20 H86 L88 80 H20 Z" fill="#f4f1ea" />
              <path d="M86 30 H102 V80 H88" fill="#34495e" />
              <rect x="25" y="26" width="42" height="9" rx="1.5" fill="#303038" />
              <rect x="25" y="41" width="24" height="18" rx="2" fill="#8a8881" />
              {[0, 1, 2].map((i) => (
                <rect key={i} x="54" y={42 + i * 6} width="26" height="3" rx="1.5" fill="#4f5d69" opacity={0.8} />
              ))}
              {[0, 1, 2].map((i) => (
                <rect key={`b${i}`} x="25" y={65 + i * 5} width={i === 2 ? 38 : 55} height="3" rx="1.5" fill="#8a8881" opacity={0.75} />
              ))}
            </g>
          </svg>
        );
      case "briefcase":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M44 26 V18 Q44 12 52 12 H68 Q76 12 76 18 V26" fill="none" stroke="#34495e" strokeWidth="5" />
            <rect x="16" y="28" width="88" height="54" rx="8" fill="#55555d" stroke="#34495e" strokeWidth="2" />
            <rect x="16" y="44" width="88" height="4" fill="#303038" />
            <rect x="52" y="44" width="16" height="12" rx="3" fill="#f4f1ea" />
            <rect x="28" y="34" width="18" height="4" rx="2" fill="#547a9e" opacity={0.5 + 0.4 * pulse} />
            <rect x="74" y="34" width="18" height="4" rx="2" fill="#547a9e" opacity={0.5 + 0.4 * pulse} />
          </svg>
        );
      case "lock":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M40 46 V32 Q40 14 60 14 Q80 14 80 32 V46" fill="none" stroke="#dccdb8" strokeWidth="7" strokeLinecap="round" />
            <rect x="28" y="44" width="64" height="46" rx="10" fill="#34495e" stroke="#dccdb8" strokeWidth="3" />
            <circle cx="60" cy="64" r="7" fill="#17171b" />
            <rect x="57" y="68" width="6" height="12" rx="3" fill="#17171b" />
            <rect x="36" y="51" width="12" height="4" rx="2" fill="#8a8881" opacity={0.4 + 0.5 * pulse} />
          </svg>
        );
      case "wifi":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <circle cx="60" cy="76" r="6" fill="#f4f1ea" opacity={0.65 + 0.35 * pulse} />
            {[0, 1, 2].map((i) => (
              <path
                key={i}
                d={`M${38 - i * 10} ${66 - i * 12} Q60 ${44 - i * 14} ${82 + i * 10} ${66 - i * 12}`}
                fill="none"
                stroke="#dccdb8"
                strokeWidth="6"
                strokeLinecap="round"
                opacity={0.18 + 0.6 * Math.abs(Math.sin((frame + index * 9) / 10 - i * 0.9))}
              />
            ))}
            <rect x="44" y="82" width="32" height="5" rx="2.5" fill="#4f5d69" />
          </svg>
        );
      case "heart":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`scale(${1 + 0.06 * Math.sin((frame + index * 7) / 6)} 1)`} style={{ transformOrigin: "60px 50px" }}>
              <path d="M60 84 Q24 62 24 40 Q24 22 42 22 Q54 22 60 34 Q66 22 78 22 Q96 22 96 40 Q96 62 60 84Z" fill="#c87570" stroke="#f4f1ea" strokeWidth="3" />
              <path d="M40 38 Q44 30 52 30" fill="none" stroke="#f4f1ea" strokeWidth="3" strokeLinecap="round" opacity="0.55" />
              <path d="M30 28 H42 L48 18 L56 40 L64 24 L70 30 H90" fill="none" stroke="#f4f1ea" strokeWidth="2" opacity={0.4 + 0.5 * pulse} />
            </g>
          </svg>
        );
      case "flask":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M50 16 H70 M54 16 V42 L32 80 Q28 90 40 90 H80 Q92 90 88 80 L66 42 V16" fill="none" stroke="#dccdb8" strokeWidth="3.5" strokeLinejoin="round" />
            <path d="M41 64 L34 80 Q32 85 40 85 H80 Q88 85 86 80 L79 64Z" fill="#8a8881" opacity="0.7" />
            {[0, 1, 2].map((i) => (
              <circle key={i} cx={50 + i * 10} cy={76 - ((frame + i * 13) % 26)} r={2.5 + (i % 2)} fill="#f4f1ea" opacity={0.5 + 0.4 * pulse} />
            ))}
            <rect x="80" y="40" width="20" height="42" rx="3" fill="#3a3a42" stroke="#a39e94" strokeWidth="2" />
            <rect x="84" y="48" width="12" height="3" rx="1.5" fill="#dccdb8" />
            <rect x="84" y="54" width="8" height="3" rx="1.5" fill="#8a8881" />
          </svg>
        );
      case "microscope":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="28" y="80" width="64" height="8" rx="4" fill="#34495e" />
            <path d="M50 80 V58 Q50 46 62 40 L72 34 V20" fill="none" stroke="#34495e" strokeWidth="7" strokeLinecap="round" />
            <rect x="58" y="12" width="16" height="36" rx="5" fill="#4f5d69" stroke="#f4f1ea" strokeWidth="2" />
            <rect x="62" y="20" width="8" height="12" rx="2" fill="#f4f1ea" opacity={0.35 + 0.5 * pulse} />
            <rect x="78" y="52" width="16" height="5" rx="2.5" fill="#8a8881" />
            <circle cx="86" cy="50" r="6" fill="#a39e94" stroke="#f4f1ea" strokeWidth="2" />
            <path d="M42 60 H74" stroke="#8a8881" strokeWidth="4" strokeLinecap="round" />
          </svg>
        );
      case "plane":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`translate(${Math.sin((frame + index * 9) / 30) * 8} ${Math.cos((frame + index * 9) / 24) * 3})`}>
              <path d="M18 62 Q40 30 86 24 Q104 22 102 34 Q98 50 62 62 Q38 70 18 62Z" fill="#34495e" />
              <path d="M54 38 L40 16 H52 L72 38Z" fill="#f4f1ea" />
              <path d="M48 58 L42 80 H54 L64 58Z" fill="#a39e94" />
              <path d="M18 62 L6 68 L22 70Z" fill="#8a8881" />
              <path d="M96 30 L106 26" stroke="#f4f1ea" strokeWidth="3" strokeLinecap="round" opacity={0.5 + 0.4 * pulse} />
            </g>
          </svg>
        );
      case "factory":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M18 82 V48 L38 58 V46 L58 58 V44 H88 V82Z" fill="#55555d" />
            <rect x="88" y="24" width="14" height="58" fill="#8a8881" />
            <rect x="80" y="24" width="30" height="6" fill="#8a8881" />
            {[0, 1, 2].map((i) => (
              <g key={i} transform={`translate(${86 + Math.sin((frame + i * 25) / 20) * 5} ${16 - ((frame + i * 16) % 26)})`} opacity={0.65 - i * 0.16}>
                {clouds(0, 0, 0.55)}
              </g>
            ))}
            {[26, 42, 58, 74].map((x) => (
              <rect key={x} x={x} y="62" width="8" height="8" fill="#f4f1ea" opacity={0.4 + 0.4 * pulse} />
            ))}
          </svg>
        );
      case "solar_panel":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <circle cx="92" cy="22" r="12" fill="#f4f1ea" opacity={0.45 + 0.35 * pulse} />
            <g transform="translate(60 60) skewX(-14)">
              <rect x="-42" y="-26" width="84" height="48" rx="4" fill="#3f3f47" stroke="#34495e" strokeWidth="3" />
              {[0, 1, 2].map((i) => (
                <line key={i} x1="-42" y1={-10 + i * 12} x2="42" y2={-10 + i * 12} stroke="#8a8881" strokeWidth="2" />
              ))}
              {[0, 1, 2, 3].map((i) => (
                <line key={`v${i}`} x1={-30 + i * 20} y1="-26" x2={-30 + i * 20} y2="22" stroke="#8a8881" strokeWidth="2" />
              ))}
            </g>
            <rect x="56" y="70" width="8" height="18" fill="#a39e94" />
            <rect x="40" y="86" width="40" height="6" rx="3" fill="#4f5d69" />
          </svg>
        );
      case "social_post":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="18" y="16" width="72" height="66" rx="9" fill="#f4f1ea" />
            <circle cx="32" cy="30" r="8" fill="#8a8881" />
            <rect x="44" y="25" width="34" height="4" rx="2" fill="#52525b" />
            <rect x="44" y="32" width="22" height="3" rx="1.5" fill="#8a8881" />
            <rect x="26" y="46" width="56" height="3" rx="1.5" fill="#8a8881" />
            <rect x="26" y="53" width="46" height="3" rx="1.5" fill="#8a8881" />
            <rect x="26" y="60" width="30" height="3" rx="1.5" fill="#a1a1aa" />
            <g transform={`translate(${90 + 3 * Math.sin(frame / 7)} ${20 + 2 * Math.sin(frame / 9)})`}>
              <circle cx="0" cy="0" r="11" fill="#f4f1ea" stroke="#8a8881" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fontSize="11" fontWeight="800" fill="#52525b">♥</text>
            </g>
          </svg>
        );
      case "megaphone":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`rotate(${swing * 4} 40 50)`}>
              <path d="M26 42 L66 26 V74 L26 58Z" fill="#d98b54" stroke="#f4f1ea" strokeWidth="2" />
              <rect x="16" y="42" width="14" height="16" rx="4" fill="#8a8881" />
              <rect x="32" y="58" width="8" height="24" rx="4" fill="#4f5d69" />
            </g>
            {[0, 1, 2].map((i) => (
              <path
                key={i}
                d={`M${72 + i * 9} ${34 - i * 4} Q${88 + i * 9} 50 ${72 + i * 9} ${66 + i * 4}`}
                fill="none"
                stroke="#f4f1ea"
                strokeWidth="3"
                strokeLinecap="round"
                opacity={0.18 + 0.6 * Math.abs(Math.sin((frame + index * 7) / 8 - i * 0.8))}
              />
            ))}
          </svg>
        );
      case "trophy":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <path d="M38 20 H82 V44 Q82 64 60 68 Q38 64 38 44Z" fill="#34495e" stroke="#f4f1ea" strokeWidth="2.5" />
            <path d="M38 26 Q22 26 22 42 Q22 54 38 54" fill="none" stroke="#34495e" strokeWidth="5" />
            <path d="M82 26 Q98 26 98 42 Q98 54 82 54" fill="none" stroke="#34495e" strokeWidth="5" />
            <rect x="56" y="68" width="8" height="14" fill="#8a8881" />
            <rect x="42" y="82" width="36" height="8" rx="3" fill="#4f5d69" />
            <path d="M60 30 L64 40 L75 41 L67 48 L69 59 L60 53 L51 59 L53 48 L45 41 L56 40Z" fill="#f4f1ea" opacity={0.55 + 0.45 * pulse} />
          </svg>
        );
      case "warning":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`scale(${1 + 0.04 * Math.sin(frame / 6)} 1)`} style={{ transformOrigin: "60px 52px" }}>
              <path d="M60 12 L102 84 Q104 90 96 90 H24 Q16 90 18 84Z" fill="#c87570" stroke="#f4f1ea" strokeWidth="3" strokeLinejoin="round" />
              <rect x="56" y="36" width="8" height="26" rx="4" fill="#f4f1ea" opacity={0.7 + 0.3 * pulse} />
              <circle cx="60" cy="72" r="5" fill="#f4f1ea" opacity={0.7 + 0.3 * pulse} />
            </g>
          </svg>
        );
      case "robot_arm":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <rect x="22" y="78" width="76" height="10" rx="4" fill="#3f3f47" />
            <rect x="50" y="66" width="22" height="14" rx="4" fill="#4f5d69" />
            <g transform={`rotate(${swing * 10} 61 66)`}>
              <rect x="54" y="30" width="14" height="40" rx="6" fill="#34495e" />
              <circle cx="61" cy="32" r="9" fill="#a39e94" stroke="#f4f1ea" strokeWidth="2" />
              <g transform={`rotate(${swing * -18} 61 30)`}>
                <rect x="56" y="10" width="10" height="24" rx="5" fill="#dccdb8" />
                <path d="M52 12 L44 4 M70 12 L78 4" stroke="#f4f1ea" strokeWidth="4" strokeLinecap="round" />
              </g>
            </g>
            <circle cx="30" cy="40" r="4" fill="#f4f1ea" opacity={0.3 + 0.5 * pulse} />
            <circle cx="90" cy="54" r="4" fill="#f4f1ea" opacity={0.3 + 0.5 * pulse} />
          </svg>
        );
      case "money_bag":
        return (
          <svg viewBox="0 0 120 100" width="100%" height="100%">
            <g transform={`translate(0 ${Math.sin(frame / 11) * 2})`}>
              <path d="M48 26 Q42 16 50 12 H70 Q78 16 72 26 Q92 40 90 68 Q88 88 60 88 Q32 88 30 68 Q28 40 48 26Z" fill="#a39e94" stroke="#f4f1ea" strokeWidth="2.5" />
              <path d="M46 24 Q60 32 74 24" fill="none" stroke="#303038" strokeWidth="4" />
              <text x="60" y="64" textAnchor="middle" fontSize="28" fontWeight="800" fill="#f4f1ea">$</text>
              {[0, 1].map((i) => (
                <g key={i} transform={`translate(${i === 0 ? 96 : 10} ${74 + i * 4 + Math.sin(frame / 9 + i) * 2})`}>
                  <circle cx="0" cy="0" r="8" fill="#34495e" stroke="#f4f1ea" strokeWidth="2" />
                  <text x="0" y="3.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#34495e">$</text>
                </g>
              ))}
            </g>
          </svg>
        );
      default:
        return null;
    }
  })();

  if (!body) return null;
  return <div style={common}>{body}</div>;
}
