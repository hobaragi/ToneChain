import { defineEffect, type PedalModule } from "../../effect-contract.ts";
import {
  clamp,
  dbToGain,
  getParam,
  makePedalModule,
  normalizedParam,
  setBypass,
  smoothParameter,
} from "../../audio-utils.ts";
import type { PedalDefinition, PedalState } from "../../types.ts";

export const cabinetDefinition: PedalDefinition = {
  type: "cabinet",
  category: "cabinet",
  name: "Cabinet",
  color: "#75695d",
  description:
    "기타 스피커 상자처럼 너무 낮고 날카로운 부분을 잘라, 귀에 편한 소리로 다듬어요.",
  listenFor:
    "쨍한 끝이 부드러워지고 저음이 덜 붕붕거리며, 완성된 기타 소리처럼 되는지 들어보세요.",
  knobs: [
    {
      key: "character",
      name: "스피커 색깔",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 50,
      description: "낮추면 부드럽고, 올리면 중음이 또렷해져요.",
    },
    {
      key: "lowCut",
      name: "저음 자르기",
      min: 40,
      max: 180,
      step: 5,
      fineStep: 1,
      unit: "Hz",
      defaultValue: 80,
      description: "이 값보다 낮은 붕붕거림을 줄여요.",
    },
    {
      key: "highCut",
      name: "고음 자르기",
      min: 2500,
      max: 12000,
      step: 100,
      fineStep: 10,
      unit: "Hz",
      defaultValue: 6500,
      description: "이 값보다 높은 쨍한 끝을 부드럽게 줄여요.",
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
      description: "캐비닛을 지난 뒤의 소리 크기예요.",
    },
  ],
};

export interface CabinetAudioParameters {
  lowCutHz: number;
  highCutHz: number;
  characterDb: number;
  levelGain: number;
}

export function getCabinetAudioParameters(
  pedal: PedalState,
): CabinetAudioParameters {
  return {
    lowCutHz: clamp(getParam(pedal, cabinetDefinition, "lowCut"), 40, 180),
    highCutHz: clamp(
      getParam(pedal, cabinetDefinition, "highCut"),
      2500,
      12000,
    ),
    characterDb:
      -3 + normalizedParam(pedal, cabinetDefinition, "character") * 10,
    levelGain: dbToGain(
      -12 + normalizedParam(pedal, cabinetDefinition, "level") * 12,
    ),
  };
}

export function createCabinetModule(
  context: AudioContext,
  state: PedalState,
): PedalModule {
  const input = context.createGain();
  const output = context.createGain();
  const bypassGain = context.createGain();
  const effectGain = context.createGain();
  const highPass = context.createBiquadFilter();
  const character = context.createBiquadFilter();
  const lowPass = context.createBiquadFilter();
  const level = context.createGain();
  const initialValues = getCabinetAudioParameters(state);

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  highPass.type = "highpass";
  highPass.frequency.value = initialValues.lowCutHz;
  highPass.Q.value = 0.7;
  character.type = "peaking";
  character.frequency.value = 850;
  character.Q.value = 0.85;
  character.gain.value = initialValues.characterDb;
  lowPass.type = "lowpass";
  lowPass.frequency.value = initialValues.highCutHz;
  lowPass.Q.value = 0.7;
  level.gain.value = initialValues.levelGain;

  input.connect(bypassGain);
  bypassGain.connect(output);
  input.connect(highPass);
  highPass.connect(character);
  character.connect(lowPass);
  lowPass.connect(level);
  level.connect(effectGain);
  effectGain.connect(output);

  const nodes: AudioNode[] = [
    input,
    output,
    bypassGain,
    effectGain,
    highPass,
    character,
    lowPass,
    level,
  ];
  const update = (pedal: PedalState, now: number): void => {
    const values = getCabinetAudioParameters(pedal);

    smoothParameter(highPass.frequency, values.lowCutHz, now);
    smoothParameter(character.gain, values.characterDb, now);
    smoothParameter(lowPass.frequency, values.highCutHz, now);
    smoothParameter(level.gain, values.levelGain, now);
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makePedalModule(input, output, nodes, update);
}

export const cabinetPlugin = defineEffect({
  definition: cabinetDefinition,
  createModule: createCabinetModule,
});