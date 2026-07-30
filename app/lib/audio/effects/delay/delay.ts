import { defineEffect, type PedalModule } from "../../effect-contract.ts";
import {
  clamp,
  getParam,
  makePedalModule,
  normalizedParam,
  setBypass,
  smoothParameter,
} from "../../audio-utils.ts";
import type { PedalDefinition, PedalState } from "../../types.ts";

export const delayDefinition: PedalDefinition = {
  type: "delay",
  category: "delay",
  name: "Delay",
  color: "#4389b9",
  description: "방금 친 소리를 조금 늦게 되돌려 메아리처럼 들려줘요.",
  listenFor: "연주 뒤에 같은 음이 작아지며 되풀이되는지 들어보세요.",
  knobs: [
    {
      key: "time",
      name: "타임",
      min: 40,
      max: 1000,
      step: 10,
      fineStep: 1,
      unit: "ms",
      defaultValue: 320,
      description: "원래 소리와 메아리 사이의 시간을 정해요.",
    },
    {
      key: "feedback",
      name: "피드백",
      min: 0,
      max: 70,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 32,
      description:
        "메아리가 몇 번쯤 이어질지 정해요. 안전을 위해 70%까지만 올라가요.",
    },
    {
      key: "mix",
      name: "믹스",
      min: 0,
      max: 60,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 25,
      description: "원래 소리와 메아리를 얼마나 섞을지 정해요.",
    },
  ],
};

export const DELAY_FEEDBACK_MAX = 0.7;

export interface DelayAudioParameters {
  timeSeconds: number;
  feedback: number;
  directGain: number;
  delayedGain: number;
}

export function getDelayAudioParameters(
  pedal: PedalState,
): DelayAudioParameters {
  const mix = normalizedParam(pedal, delayDefinition, "mix");

  return {
    timeSeconds: clamp(
      getParam(pedal, delayDefinition, "time") / 1000,
      0.04,
      1,
    ),
    feedback: clamp(
      getParam(pedal, delayDefinition, "feedback") / 100,
      0,
      DELAY_FEEDBACK_MAX,
    ),
    directGain: Math.sqrt(1 - mix),
    delayedGain: Math.sqrt(mix) * 0.8,
  };
}

export function createDelayModule(
  context: AudioContext,
  state: PedalState,
): PedalModule {
  const input = context.createGain();
  const output = context.createGain();
  const bypassGain = context.createGain();
  const effectGain = context.createGain();
  const effectInput = context.createGain();
  const effectOutput = context.createGain();
  const directMix = context.createGain();
  const delayedMix = context.createGain();
  const delay = context.createDelay(2);
  const feedback = context.createGain();
  const initialValues = getDelayAudioParameters(state);

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  delay.delayTime.value = initialValues.timeSeconds;
  feedback.gain.value = initialValues.feedback;
  directMix.gain.value = initialValues.directGain;
  delayedMix.gain.value = initialValues.delayedGain;
  input.connect(bypassGain);
  bypassGain.connect(output);
  input.connect(effectInput);
  effectInput.connect(directMix);
  directMix.connect(effectOutput);
  effectInput.connect(delay);
  delay.connect(delayedMix);
  delayedMix.connect(effectOutput);
  delay.connect(feedback);
  feedback.connect(delay);
  effectOutput.connect(effectGain);
  effectGain.connect(output);

  const nodes: AudioNode[] = [
    input,
    output,
    bypassGain,
    effectGain,
    effectInput,
    effectOutput,
    directMix,
    delayedMix,
    delay,
    feedback,
  ];
  const update = (pedal: PedalState, now: number): void => {
    const values = getDelayAudioParameters(pedal);

    smoothParameter(delay.delayTime, values.timeSeconds, now);
    smoothParameter(feedback.gain, values.feedback, now);
    smoothParameter(directMix.gain, values.directGain, now);
    smoothParameter(delayedMix.gain, values.delayedGain, now);
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makePedalModule(input, output, nodes, update);
}

export const delayPlugin = defineEffect({
  definition: delayDefinition,
  createModule: createDelayModule,
});