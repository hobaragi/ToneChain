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

export const reverbDefinition: PedalDefinition = {
  type: "reverb",
  category: "reverb",
  name: "Reverb",
  color: "#7356ad",
  description: "방 안에서 연주하는 것처럼 소리 뒤에 공간의 울림을 붙여요.",
  listenFor:
    "음을 멈춘 뒤에도 울림이 부드럽게 남아 소리가 더 넓어지는지 들어보세요.",
  knobs: [
    {
      key: "size",
      name: "공간 크기",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 45,
      description: "올릴수록 더 넓은 방처럼 들려요.",
    },
    {
      key: "decay",
      name: "울림 시간",
      min: 0.3,
      max: 8,
      step: 0.1,
      fineStep: 0.1,
      unit: "s",
      defaultValue: 2.2,
      description: "음을 멈춘 뒤 울림이 얼마나 오래 남을지 정해요.",
    },
    {
      key: "mix",
      name: "믹스",
      min: 0,
      max: 60,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 20,
      description: "원래 소리와 공간 울림을 얼마나 섞을지 정해요.",
    },
  ],
};

export const REVERB_FEEDBACK_MAX = 0.85;

export interface ReverbAudioParameters {
  preDelaySeconds: number;
  delayTimes: number[];
  feedbackGains: number[];
  dampingHz: number;
  directGain: number;
  wetGain: number;
}

const REVERB_BASE_DELAY_SECONDS = [0.071, 0.089, 0.113, 0.137] as const;

export function getReverbAudioParameters(
  pedal: PedalState,
): ReverbAudioParameters {
  const size = normalizedParam(pedal, reverbDefinition, "size");
  const decaySeconds = clamp(
    getParam(pedal, reverbDefinition, "decay"),
    0.3,
    8,
  );
  const mix = normalizedParam(pedal, reverbDefinition, "mix");
  const sizeScale = 0.65 + size * 0.7;
  const delayTimes = REVERB_BASE_DELAY_SECONDS.map((baseTime) =>
    clamp(baseTime * sizeScale, 0.035, 0.2),
  );
  const feedbackGains = delayTimes.map((delayTime) =>
    clamp(
      10 ** ((-3 * delayTime) / decaySeconds),
      0.08,
      REVERB_FEEDBACK_MAX,
    ),
  );

  return {
    preDelaySeconds: 0.006 + size * 0.018,
    delayTimes,
    feedbackGains,
    dampingHz: 5200 - size * 1800,
    directGain: Math.sqrt(1 - mix),
    wetGain: Math.sqrt(mix) * 0.55,
  };
}

export function createReverbModule(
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
  const wetMix = context.createGain();
  const wetBus = context.createGain();
  const preDelay = context.createDelay(0.25);
  const initialValues = getReverbAudioParameters(state);
  const delayLines = initialValues.delayTimes.map(() =>
    context.createDelay(0.25),
  );
  const dampingFilters = initialValues.delayTimes.map(() =>
    context.createBiquadFilter(),
  );
  const feedbackGains = initialValues.delayTimes.map(() =>
    context.createGain(),
  );
  const tapGains = initialValues.delayTimes.map(() => context.createGain());

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  directMix.gain.value = initialValues.directGain;
  wetMix.gain.value = initialValues.wetGain;
  preDelay.delayTime.value = initialValues.preDelaySeconds;
  delayLines.forEach((delayLine, index) => {
    delayLine.delayTime.value = initialValues.delayTimes[index];
    dampingFilters[index].type = "lowpass";
    dampingFilters[index].frequency.value = initialValues.dampingHz;
    dampingFilters[index].Q.value = 0.7;
    feedbackGains[index].gain.value = initialValues.feedbackGains[index];
    tapGains[index].gain.value = 0.3;
  });

  input.connect(bypassGain);
  bypassGain.connect(output);
  input.connect(effectInput);
  effectInput.connect(directMix);
  directMix.connect(effectOutput);
  effectInput.connect(preDelay);
  delayLines.forEach((delayLine, index) => {
    preDelay.connect(delayLine);
    delayLine.connect(dampingFilters[index]);
    dampingFilters[index].connect(tapGains[index]);
    tapGains[index].connect(wetBus);
    dampingFilters[index].connect(feedbackGains[index]);
    feedbackGains[index].connect(delayLine);
  });
  wetBus.connect(wetMix);
  wetMix.connect(effectOutput);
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
    wetMix,
    wetBus,
    preDelay,
    ...delayLines,
    ...dampingFilters,
    ...feedbackGains,
    ...tapGains,
  ];
  const update = (pedal: PedalState, now: number): void => {
    const values = getReverbAudioParameters(pedal);

    smoothParameter(preDelay.delayTime, values.preDelaySeconds, now);
    delayLines.forEach((delayLine, index) => {
      smoothParameter(delayLine.delayTime, values.delayTimes[index], now);
      smoothParameter(dampingFilters[index].frequency, values.dampingHz, now);
      smoothParameter(feedbackGains[index].gain, values.feedbackGains[index], now);
    });
    smoothParameter(directMix.gain, values.directGain, now);
    smoothParameter(wetMix.gain, values.wetGain, now);
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makePedalModule(input, output, nodes, update);
}

export const reverbPlugin = defineEffect({
  definition: reverbDefinition,
  createModule: createReverbModule,
});