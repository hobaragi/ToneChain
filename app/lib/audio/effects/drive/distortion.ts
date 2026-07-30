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

export const distortionDefinition: PedalDefinition = {
  type: "distortion",
  category: "drive",
  name: "Distortion",
  color: "#c84f58",
  description:
    "원음을 더 세게 눌러 두껍고 강한 왜곡을 만들어요. 작은 연주도 고르게 힘 있게 들려요.",
  listenFor:
    "한 음과 파워 코드가 더 꽉 차고, 연주 세기 차이가 줄어드는지 들어보세요.",
  knobs: [
    {
      key: "gain",
      name: "게인",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 50,
      description: "올릴수록 더 두껍고 강하게 찌그러져요.",
    },
    {
      key: "tone",
      name: "톤",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 50,
      description: "낮추면 묵직하고, 올리면 선명해져요.",
    },
    {
      key: "level",
      name: "레벨",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 45,
      description: "디스토션을 지난 뒤의 소리 크기예요.",
    },
  ],
};

export function createDistortionModule(
  context: AudioContext,
  state: PedalState,
): PedalModule {
  const input = context.createGain();
  const output = context.createGain();
  const bypassGain = context.createGain();
  const effectGain = context.createGain();
  const distortionGain = context.createGain();
  const shaper = context.createWaveShaper();
  const tone = context.createBiquadFilter();
  const level = context.createGain();
  const initialGain = normalizedParam(state, distortionDefinition, "gain");
  const initialTone = normalizedParam(state, distortionDefinition, "tone");
  const initialLevel = normalizedParam(state, distortionDefinition, "level");

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  distortionGain.gain.value = 1 + initialGain * initialGain * 55;
  tone.frequency.value = 1300 * 7 ** initialTone;
  level.gain.value = dbToGain(-16 + initialLevel * 16);
  shaper.curve = createSoftClipCurve(7);
  shaper.oversample = "4x";
  tone.type = "lowpass";
  tone.Q.value = 0.75;

  input.connect(bypassGain);
  bypassGain.connect(output);
  input.connect(distortionGain);
  distortionGain.connect(shaper);
  shaper.connect(tone);
  tone.connect(level);
  level.connect(effectGain);
  effectGain.connect(output);

  const nodes: AudioNode[] = [
    input,
    output,
    bypassGain,
    effectGain,
    distortionGain,
    shaper,
    tone,
    level,
  ];
  const update = (pedal: PedalState, now: number): void => {
    const gain = normalizedParam(pedal, distortionDefinition, "gain");
    const toneValue = normalizedParam(pedal, distortionDefinition, "tone");
    const levelValue = normalizedParam(pedal, distortionDefinition, "level");

    smoothParameter(distortionGain.gain, 1 + gain * gain * 55, now);
    smoothParameter(tone.frequency, 1300 * 7 ** toneValue, now);
    smoothParameter(level.gain, dbToGain(-16 + levelValue * 16), now);
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makePedalModule(input, output, nodes, update);
}

export const distortionPlugin = defineEffect({
  definition: distortionDefinition,
  createModule: createDistortionModule,
});