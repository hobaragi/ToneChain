import { defineEffect, type PedalModule } from "../../effect-contract.ts";
import {
  createSoftClipCurve,
  dbToGain,
  makePedalModule,
  normalizedParam,
  setBypass,
  smoothParameter,
} from "../../audio-utils.ts";
import type { PedalDefinition, PedalState } from "../../types.ts";

export const overdriveDefinition: PedalDefinition = {
  type: "overdrive",
  category: "drive",
  name: "Overdrive",
  color: "#dc6847",
  description:
    "소리를 살짝 눌러 따뜻하고 거친 결을 더해요. 약하게 치면 비교적 깨끗하고, 세게 치면 더 거칠어져요.",
  listenFor:
    "코드 첫 소리가 단단해지고, 음이 이어질 때 따뜻한 거친 결이 생기는지 들어보세요.",
  knobs: [
    {
      key: "drive",
      name: "드라이브",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 45,
      description: "올릴수록 더 거칠고 눌린 소리가 나요.",
    },
    {
      key: "tone",
      name: "톤",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 55,
      description: "낮추면 어둡고, 올리면 밝아져요.",
    },
    {
      key: "level",
      name: "레벨",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 50,
      description: "오버드라이브를 지난 뒤의 소리 크기예요.",
    },
  ],
};

export function createOverdriveModule(
  context: AudioContext,
  state: PedalState,
): PedalModule {
  const input = context.createGain();
  const output = context.createGain();
  const bypassGain = context.createGain();
  const effectGain = context.createGain();
  const driveGain = context.createGain();
  const shaper = context.createWaveShaper();
  const tone = context.createBiquadFilter();
  const level = context.createGain();
  const initialDrive = normalizedParam(state, overdriveDefinition, "drive");
  const initialTone = normalizedParam(state, overdriveDefinition, "tone");
  const initialLevel = normalizedParam(state, overdriveDefinition, "level");

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  driveGain.gain.value = 1 + initialDrive * initialDrive * 30;
  tone.frequency.value = 1500 * 6 ** initialTone;
  level.gain.value = dbToGain(-12 + initialLevel * 12);
  shaper.curve = createSoftClipCurve(2.5);
  shaper.oversample = "2x";
  tone.type = "lowpass";
  tone.Q.value = 0.7;

  input.connect(bypassGain);
  bypassGain.connect(output);
  input.connect(driveGain);
  driveGain.connect(shaper);
  shaper.connect(tone);
  tone.connect(level);
  level.connect(effectGain);
  effectGain.connect(output);

  const nodes: AudioNode[] = [
    input,
    output,
    bypassGain,
    effectGain,
    driveGain,
    shaper,
    tone,
    level,
  ];
  const update = (pedal: PedalState, now: number): void => {
    const drive = normalizedParam(pedal, overdriveDefinition, "drive");
    const toneValue = normalizedParam(pedal, overdriveDefinition, "tone");
    const levelValue = normalizedParam(pedal, overdriveDefinition, "level");

    smoothParameter(driveGain.gain, 1 + drive * drive * 30, now);
    smoothParameter(tone.frequency, 1500 * 6 ** toneValue, now);
    smoothParameter(level.gain, dbToGain(-12 + levelValue * 12), now);
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makePedalModule(input, output, nodes, update);
}

export const overdrivePlugin = defineEffect({
  definition: overdriveDefinition,
  createModule: createOverdriveModule,
});