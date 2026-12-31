import React from "react";
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

import { CharacterView } from "./characters";
import { FxLayer, SettingBackdrop } from "./effects";
import { PropView } from "./props";
import type {
  CharacterAction,
  CharacterPlan,
  PropPlan,
  ShotPlan,
  StoryboardScene,
} from "./types";

function activeAction(plan: CharacterPlan, seconds: number): CharacterAction {
  const actions = [...(plan.actions || [])].sort(
    (a, b) => a.start_seconds - b.start_seconds,
  );
  if (!actions.length) return "talking";
  let current = actions[0].action;
  for (const beat of actions) {
    const end = beat.end_seconds ?? Number.POSITIVE_INFINITY;
    if (seconds >= beat.start_seconds && seconds < end) return beat.action;
    if (seconds >= beat.start_seconds) current = beat.action;
  }
  return current;
}

function PlanCharacter({
  plan,
  index,
  vertical,
}: {
  plan: CharacterPlan;
  index: number;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const seconds = frame / fps;
  const entranceFrames = Math.max(
    1,
    Math.min(Math.round(fps * 3), Math.round(plan.entrance_seconds * fps)),
  );
  const enter = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 105, mass: 0.75 },
    durationInFrames: entranceFrames,
  });
  const baseHeight = Math.min(
    height * (vertical ? 0.36 : 0.5),
    width * (vertical ? 0.48 : 0.42),
  );
  let offsetX = 0;
  let offsetY = (1 - enter) * 34;
  let scale = 0.78 + enter * 0.22;
  let opacity = Math.min(1, enter * 1.15);
  if (plan.entrance === "slide_left") {
    offsetX = -(1 - enter) * width * 0.55;
  } else if (plan.entrance === "slide_right") {
    offsetX = (1 - enter) * width * 0.55;
  } else if (plan.entrance === "pop") {
    scale = 0.55 + enter * 0.45;
    offsetY = 0;
  } else if (plan.entrance === "fade") {
    offsetX = 0;
    offsetY = 0;
    scale = 1;
    opacity = Math.min(1, enter * 1.2);
  } else if (plan.entrance === "none") {
    offsetX = 0;
    offsetY = 0;
    scale = 1;
    opacity = 1;
  }
  const action = activeAction(plan, seconds);
  return (
    <div
      style={{
        position: "absolute",
        left: `${plan.x_percent}%`,
        bottom: `${plan.bottom_percent}%`,
        zIndex: 20 + index,
        opacity,
        transform: `translateX(-50%) translate(${offsetX}px, ${offsetY}px) scale(${plan.scale * scale})`,
        transformOrigin: "bottom center",
      }}
    >
      <CharacterView
        kind={plan.role}
        index={index}
        mood={plan.emotion}
        action={action}
        look={plan.look}
        talkingEnabled={plan.talking}
        gaze={plan.gaze}
        height={baseHeight}
      />
    </div>
  );
}

function PlanProp({
  plan,
  index,
  vertical,
}: {
  plan: PropPlan;
  index: number;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const enterFrame = Math.max(0, plan.enter_seconds * fps);
  const exitFrame =
    plan.exit_seconds !== null && plan.exit_seconds !== undefined
      ? plan.exit_seconds * fps
      : null;
  if (frame < enterFrame) return null;
  if (exitFrame !== null && frame > exitFrame + 12) return null;
  const enter = spring({
    frame: frame - enterFrame,
    fps,
    config: { damping: 14, stiffness: 110, mass: 0.7 },
  });
  const speed = plan.speed || 1;
  let x = 0;
  let y = 0;
  let rotate = 0;
  let scale = plan.scale;
  let opacity = 1;
  if (plan.motion === "pop") {
    scale *= 0.55 + enter * 0.45;
    opacity = Math.min(1, enter * 1.2);
  } else if (plan.motion === "slide_left") {
    x = -(1 - enter) * width * 0.55;
  } else if (plan.motion === "slide_right") {
    x = (1 - enter) * width * 0.55;
  } else if (plan.motion === "drop") {
    y = -(1 - enter) * height * 0.3;
  } else if (plan.motion === "grow") {
    scale *= Math.max(0.05, enter);
  } else if (plan.motion === "float") {
    y = Math.sin((frame * speed + index * 17) / 18) * 9;
  } else if (plan.motion === "pulse") {
    scale *= 1 + Math.sin((frame * speed + index * 11) / 12) * 0.055;
  } else if (plan.motion === "spin") {
    rotate = (frame * speed * 1.3) % 360;
  } else if (plan.motion === "shake") {
    x = Math.sin((frame * speed + index * 9) / 2.6) * 7;
  } else if (plan.motion === "drift") {
    x = Math.sin((frame * speed + index * 21) / 34) * 20;
    y = Math.cos((frame * speed + index * 13) / 28) * 10;
  }
  if (exitFrame !== null) {
    opacity *= Math.max(0, Math.min(1, (exitFrame + 12 - frame) / 12));
  }
  const baseSize = Math.min(
    vertical ? width * 0.22 : height * 0.26,
    235,
  );
  return (
    <div
      style={{
        position: "absolute",
        left: `${plan.x_percent}%`,
        top: `${plan.y_percent}%`,
        zIndex: plan.y_percent > 58 ? 32 : 8 + index,
        opacity,
        transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rotate}deg) scale(${scale})`,
        transformOrigin: "center center",
      }}
    >
      <PropView kind={plan.prop} index={0} size={baseSize} />
    </div>
  );
}

function DirectorShot({
  shot,
  shotFrames,
  vertical,
}: {
  shot: ShotPlan;
  shotFrames: number;
  vertical: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const progress = Math.min(1, frame / Math.max(1, shotFrames - 1));
  const transitionFrames = Math.max(1, Math.min(shotFrames - 1, Math.round(fps * 0.32)));
  const enter =
    shot.transition_in === "cut"
      ? 1
      : interpolate(frame, [0, transitionFrames], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
  let transitionTransform = "none";
  let transitionOpacity = 1;
  if (shot.transition_in === "fade") {
    transitionOpacity = enter;
  } else if (shot.transition_in === "slide") {
    transitionTransform = `translateX(${(1 - enter) * (vertical ? width * 0.25 : width * 0.18)}px)`;
    transitionOpacity = Math.min(1, enter * 1.4);
  } else if (shot.transition_in === "zoom") {
    transitionTransform = `scale(${0.94 + enter * 0.06})`;
    transitionOpacity = Math.min(1, enter * 1.25);
  }

  let cameraTransform = "none";
  if (shot.camera_move === "push_in") {
    cameraTransform = `scale(${1 + progress * 0.085})`;
  } else if (shot.camera_move === "pull_out") {
    cameraTransform = `scale(${1.085 - progress * 0.085})`;
  } else if (shot.camera_move === "pan_left") {
    cameraTransform = `translateX(${interpolate(progress, [0, 1], [3.2, -3.2])}%) scale(1.07)`;
  } else if (shot.camera_move === "pan_right") {
    cameraTransform = `translateX(${interpolate(progress, [0, 1], [-3.2, 3.2])}%) scale(1.07)`;
  } else {
    cameraTransform = `scale(1.012) translateY(${Math.sin(frame / 48) * 1.2}px)`;
  }

  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        opacity: transitionOpacity,
        transform: transitionTransform,
      }}
    >
      <AbsoluteFill
        style={{
          transform: cameraTransform,
          transformOrigin: "center center",
          overflow: "hidden",
          willChange: "transform",
        }}
      >
        <SettingBackdrop setting={shot.setting} />
        <FxLayer fx={shot.fx} />
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at 50% 45%, transparent 48%, rgba(20,24,30,0.22) 100%)",
          }}
        />
        {shot.props.map((prop, index) => (
          <PlanProp
            key={`${prop.prop}-${index}`}
            plan={prop}
            index={index}
            vertical={vertical}
          />
        ))}
        {shot.characters.map((character, index) => (
          <PlanCharacter
            key={`${character.role}-${index}`}
            plan={character}
            index={index}
            vertical={vertical}
          />
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

export function DirectorScene({
  scene,
  vertical,
}: {
  scene: StoryboardScene;
  vertical: boolean;
}) {
  const { fps, durationInFrames } = useVideoConfig();
  const plan = scene.edit;
  if (!plan?.shots?.length) return null;
  const shots = [...plan.shots].sort((a, b) => a.start_seconds - b.start_seconds);
  const rawDurations = shots.map((shot) => Math.max(0.4, shot.end_seconds - shot.start_seconds));
  const totalRaw = rawDurations.reduce((sum, item) => sum + item, 0) || shots.length;
  const sceneSeconds = Math.max(
    1,
    scene.duration_seconds || totalRaw,
  );
  const scale = sceneSeconds / totalRaw;
  let cursor = 0;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {shots.map((shot, index) => {
        const isLast = index === shots.length - 1;
        if (cursor >= durationInFrames) return null;
        const frames = isLast
          ? Math.max(1, durationInFrames - cursor)
          : Math.max(1, Math.round(rawDurations[index] * scale * fps));
        const visible = Math.max(1, Math.min(frames, durationInFrames - cursor));
        const from = cursor;
        cursor += visible;
        return (
          <Sequence
            key={`${shot.shot_number}-${index}`}
            from={from}
            durationInFrames={visible}
          >
            <DirectorShot
              shot={shot}
              shotFrames={visible}
              vertical={vertical}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
