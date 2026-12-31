import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";

import { CharacterView } from "./characters";
import { FxLayer, SettingBackdrop } from "./effects";
import { PropView } from "./props";
import type {
  CharacterAction,
  CharacterType,
  FxType,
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
  human_presenter: { characters: ["presenter"], props: ["microphone", "chart", "document"], setting: "studio" },
  human_at_computer: { characters: ["presenter", "engineer"], props: ["laptop", "server", "chip", "lock"], setting: "office" },
  data_center: { characters: ["engineer"], props: ["server", "server", "cloud", "wifi"], setting: "data_center" },
  ai_chip: { characters: ["engineer", "scientist"], props: ["chip", "server", "chart", "robot_arm"], setting: "laboratory" },
  election_desk: { characters: ["presenter", "voter"], props: ["ballot_box", "document", "microphone", "megaphone"], setting: "election" },
  storm_map: { characters: ["reporter"], props: ["cloud", "storm", "globe", "warning"], setting: "weather" },
  courtroom: { characters: ["reporter", "judge"], props: ["gavel", "scales", "document", "microphone"], setting: "court" },
  market_floor: { characters: ["analyst", "trader"], props: ["money", "chart", "building", "social_post"], setting: "market" },
  laboratory: { characters: ["scientist", "doctor"], props: ["chart", "flask", "microscope", "heart"], setting: "laboratory" },
  city_skyline: { characters: ["reporter"], props: ["building", "globe", "camera", "newspaper"], setting: "city" },
  mobile_phone: { characters: ["presenter"], props: ["phone", "shield", "document", "lock"], setting: "studio" },
  press_conference: { characters: ["presenter", "official", "reporter"], props: ["microphone", "camera", "newspaper", "megaphone"], setting: "newsroom" },
  cyber_attack: { characters: ["analyst", "official"], props: ["server", "shield", "lock", "warning"], setting: "cyber" },
  healthcare: { characters: ["doctor", "scientist"], props: ["heart", "flask", "microscope", "document"], setting: "hospital" },
  climate_summit: { characters: ["presenter", "activist"], props: ["globe", "solar_panel", "factory", "newspaper"], setting: "protest" },
  market_crash: { characters: ["trader", "analyst"], props: ["chart", "money_bag", "warning", "building"], setting: "market" },
  generic: { characters: ["presenter"], props: ["document", "chart"], setting: "generic" },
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

function defaultActions(mood: MoodType): CharacterAction[] {
  if (mood === "alarming") return ["shocked", "pointing", "reporting"];
  if (mood === "hopeful") return ["presenting", "celebrating", "listening"];
  if (mood === "serious") return ["explaining", "pointing", "listening"];
  if (mood === "analytical") return ["explaining", "thinking", "pointing"];
  return ["talking", "presenting", "listening"];
}

function effectiveActions(scene: StoryboardScene, count: number): CharacterAction[] {
  const provided = scene.character_actions?.length
    ? scene.character_actions
    : defaultActions(scene.mood || "neutral");
  return Array.from({ length: count }, (_, index) => provided[index] || provided[provided.length - 1] || "talking");
}

function effectiveFx(scene: StoryboardScene, setting: SettingType, mood: MoodType): FxType[] {
  if (Array.isArray(scene.fx)) {
    return scene.fx.filter((item): item is FxType => item !== "none");
  }
  if (setting === "data_center" || setting === "cyber") return ["data_stream"];
  if (setting === "weather" || mood === "alarming") return ["speed_lines"];
  if (setting === "laboratory" || setting === "hospital") return ["light_rays"];
  if (mood === "hopeful") return ["particles", "light_rays"];
  if (setting === "market" || setting === "court") return ["pulse_rings"];
  if (setting === "studio" || setting === "newsroom" || setting === "protest") return ["particles"];
  return [];
}

const PROP_SPOTS_VERTICAL = [
  { left: "4%", top: "8%" },
  { right: "4%", top: "10%" },
  { left: "2%", top: "42%" },
  { right: "2%", top: "46%" },
  { left: "36%", top: "3%" },
  { right: "26%", top: "64%" },
];

const PROP_SPOTS_HORIZONTAL = [
  { left: "4%", top: "10%" },
  { right: "4%", top: "12%" },
  { left: "4%", top: "58%" },
  { right: "4%", top: "56%" },
  { left: "38%", top: "4%" },
  { right: "28%", top: "66%" },
];

export function IllustrationStage({
  scene,
  vertical,
  width,
  height,
}: {
  scene: StoryboardScene;
  vertical: boolean;
  width: number;
  height: number;
}) {
  const resolved = resolveSceneIllustration(scene);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const appear = spring({ frame, fps, config: { damping: 16, stiffness: 100 } });
  const characters = resolved.characters.slice(0, 3);
  const props = resolved.props.slice(0, 6);
  const actions = effectiveActions(scene, characters.length);
  const fx = effectiveFx(scene, resolved.setting, resolved.mood);
  const usableWidth = vertical ? width * 0.88 : width * 0.68;
  const characterHeight = Math.min(
    height * (vertical ? 0.42 : 0.52),
    usableWidth / Math.max(1, characters.length) / 0.8,
  );
  const propSize = vertical
    ? Math.min(190, width * 0.2)
    : Math.min(215, height * 0.25);
  const spots = vertical ? PROP_SPOTS_VERTICAL : PROP_SPOTS_HORIZONTAL;

  return (
    <div
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius: 0,
        border: "none",
        width: "100%",
        height: "100%",
        flex: 1,
        minHeight: "100%",
        opacity: appear,
        transform: `scale(${0.97 + appear * 0.03})`,
      }}
    >
      <SettingBackdrop setting={resolved.setting} />
      <FxLayer fx={fx} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(5,5,7,0.02) 0%, rgba(5,5,7,0.12) 58%, rgba(5,5,7,0.7) 100%)",
        }}
      />
      {props.map((prop, index) => {
        const spot = spots[index % spots.length];
        return (
          <div
            key={`${prop}-${index}`}
            style={{
              position: "absolute",
              ...spot,
              zIndex: 4 + index,
            }}
          >
            <PropView kind={prop} index={index} size={propSize * (index === 4 ? 0.78 : 1)} />
          </div>
        );
      })}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: vertical ? "9%" : "7%",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          gap: vertical ? 4 : 12,
          padding: vertical ? "0 14px" : "0 40px",
          zIndex: 12,
        }}
      >
        {characters.map((character, index) => (
          <CharacterView
            key={`${character}-${index}`}
            kind={character}
            index={index}
            mood={resolved.mood}
            action={actions[index]}
            height={characterHeight}
          />
        ))}
      </div>
    </div>
  );
}
