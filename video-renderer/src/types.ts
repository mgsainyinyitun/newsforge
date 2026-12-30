export type Caption = {
  start: number;
  end: number;
  text: string;
};

export type IllustrationKey =
  | "human_presenter"
  | "human_at_computer"
  | "data_center"
  | "ai_chip"
  | "election_desk"
  | "storm_map"
  | "courtroom"
  | "market_floor"
  | "laboratory"
  | "city_skyline"
  | "mobile_phone"
  | "generic";

export type CharacterType =
  | "presenter"
  | "reporter"
  | "engineer"
  | "voter"
  | "official"
  | "scientist"
  | "analyst"
  | "robot";

export type PropType =
  | "laptop"
  | "desktop"
  | "server"
  | "phone"
  | "ballot_box"
  | "chart"
  | "document"
  | "microphone"
  | "camera"
  | "globe"
  | "shield"
  | "chip"
  | "cloud"
  | "storm"
  | "money"
  | "court"
  | "building"
  | "magnifying_glass";

export type SettingType =
  | "studio"
  | "office"
  | "data_center"
  | "election"
  | "weather"
  | "city"
  | "laboratory"
  | "court"
  | "market"
  | "generic";

export type MoodType = "neutral" | "serious" | "alarming" | "hopeful" | "analytical";

export type StoryboardScene = {
  scene_number: number;
  duration_seconds: number;
  start_seconds?: number;
  visual_type:
    | "headline"
    | "illustration"
    | "timeline"
    | "chart"
    | "map"
    | "quote"
    | "text"
    | "closing";
  illustration_key?: IllustrationKey;
  characters?: CharacterType[];
  props?: PropType[];
  setting?: SettingType;
  mood?: MoodType;
  narration: string;
  on_screen_text?: string | null;
  visual_instructions?: string;
  transition?: "fade" | "slide" | "zoom" | "none";
  captions?: Caption[];
};

export type VideoProps = {
  video_id: string;
  title: string;
  format: "SHORT" | "LONG";
  width: number;
  height: number;
  fps: number;
  scenes: StoryboardScene[];
  cover_image?: string | null;
  total_duration_seconds?: number;
  brand?: string;
};
