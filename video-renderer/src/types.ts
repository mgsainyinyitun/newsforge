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
  | "press_conference"
  | "cyber_attack"
  | "healthcare"
  | "climate_summit"
  | "market_crash"
  | "generic";

export type CharacterType =
  | "presenter"
  | "reporter"
  | "engineer"
  | "voter"
  | "official"
  | "scientist"
  | "analyst"
  | "robot"
  | "developer"
  | "executive"
  | "trader"
  | "doctor"
  | "judge"
  | "activist"
  | "citizen";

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
  | "magnifying_glass"
  | "gavel"
  | "scales"
  | "newspaper"
  | "briefcase"
  | "lock"
  | "wifi"
  | "heart"
  | "flask"
  | "microscope"
  | "plane"
  | "factory"
  | "solar_panel"
  | "social_post"
  | "megaphone"
  | "trophy"
  | "warning"
  | "robot_arm"
  | "money_bag";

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
  | "newsroom"
  | "hospital"
  | "factory"
  | "cyber"
  | "protest"
  | "generic";

export type MoodType = "neutral" | "serious" | "alarming" | "hopeful" | "analytical";

export type CharacterAction =
  | "talking"
  | "presenting"
  | "pointing"
  | "thinking"
  | "typing"
  | "reporting"
  | "explaining"
  | "shocked"
  | "listening"
  | "celebrating";

export type CameraMove = "push_in" | "pull_out" | "pan_left" | "pan_right" | "static";

export type FxType =
  | "particles"
  | "data_stream"
  | "light_rays"
  | "pulse_rings"
  | "speed_lines"
  | "glitch"
  | "none";

export type CharacterGaze = "camera" | "left" | "right" | "up" | "down";

export type CharacterLook = {
  outfit?: string | null;
  hair_style?: string | null;
  glasses?: boolean | null;
  facial_hair?: boolean | null;
  accent?: string | null;
};

export type TimedCharacterAction = {
  action: CharacterAction;
  start_seconds: number;
  end_seconds?: number | null;
  intensity?: number;
};

export type CharacterPlan = {
  role: CharacterType;
  look?: CharacterLook | null;
  x_percent: number;
  bottom_percent: number;
  scale: number;
  entrance: "slide_left" | "slide_right" | "pop" | "fade" | "none";
  entrance_seconds: number;
  emotion: MoodType;
  talking: boolean;
  gaze: CharacterGaze;
  actions: TimedCharacterAction[];
};

export type PropPlan = {
  prop: PropType;
  x_percent: number;
  y_percent: number;
  scale: number;
  enter_seconds: number;
  exit_seconds?: number | null;
  motion: string;
  speed: number;
};

export type ShotPlan = {
  shot_number: number;
  start_seconds: number;
  end_seconds: number;
  setting: SettingType;
  camera_move: CameraMove;
  fx: FxType[];
  characters: CharacterPlan[];
  props: PropPlan[];
  transition_in: "cut" | "fade" | "slide" | "zoom";
  action_summary: string;
};

export type SceneEditPlan = {
  scene_number: number;
  scene_theme: string;
  shots: ShotPlan[];
};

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
  character_actions?: CharacterAction[];
  camera_move?: CameraMove;
  fx?: FxType[];
  narration: string;
  on_screen_text?: string | null;
  visual_instructions?: string;
  transition?: "fade" | "slide" | "zoom" | "none";
  captions?: Caption[];
  edit?: SceneEditPlan | null;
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
