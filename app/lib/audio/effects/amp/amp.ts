import { defineEffect, type PedalModule } from "../../effect-contract.ts";
import {
  centeredEqDb,
  createSoftClipCurve,
  dbToGain,
  makePedalModule,
  normalizedParam,
  setBypass,
  smoothParameter,
} from "../../audio-utils.ts";
import type { PedalDefinition, PedalState } from "../../types.ts";

export const ampDefinition: PedalDefinition = {
  type: "amp",
  category: "amp",
  name: "Amp",
  color: "#c29a5b",
  description:
    "기타 앰프의 앞부분처럼 소리를 키우고, 저음·중음·고음의 균형을 잡아요.",
  listenFor:
    "기타가 앞으로 나오고 가운데 음이 선명해지는지, 게인을 올릴수록 더 거칠어지는지 들어보세요.",
  knobs: [
    {
      key: "gain",
      name: "게인",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 40,
      description: "앰프가 소리를 얼마나 세게 밀어붙일지 정해요.",
    },
    {
      key: "bass",
      name: "베이스",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 50,
      description: "낮고 묵직한 부분을 줄이거나 늘려요.",
    },
    {
      key: "mid",
      name: "미드",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 55,
      description: "기타가 앞으로 들리는 가운데 부분을 조절해요.",
    },
    {
      key: "treble",
      name: "트레블",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 50,
      description: "밝고 날카로운 부분을 줄이거나 늘려요.",
    },
    {
      key: "volume",
      name: "볼륨",
      min: 0,
      max: 100,
      step: 1,
      fineStep: 0.1,
      unit: "%",
      defaultValue: 45,
      description: "앰프를 지난 뒤의 소리 크기예요.",
    },
  ],
};

export function createAmpModule(
  context: AudioContext,
  state: PedalState,
): PedalModule {
  const input = context.createGain();
  const output = context.createGain();
  const bypassGain = context.createGain();
  const effectGain = context.createGain();
  const preamp = context.createGain();
  const shaper = context.createWaveShaper();
  const bass = context.createBiquadFilter();
  const mid = context.createBiquadFilter();
  const treble = context.createBiquadFilter();
  const volume = context.createGain();
  const initialGain = normalizedParam(state, ampDefinition, "gain");

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  preamp.gain.value = 1 + initialGain * initialGain * 22;
  bass.gain.value = centeredEqDb(state, ampDefinition, "bass");
  mid.gain.value = centeredEqDb(state, ampDefinition, "mid");
  treble.gain.value = centeredEqDb(state, ampDefinition, "treble");
  volume.gain.value = dbToGain(
    -16 + normalizedParam(state, ampDefinition, "volume") * 16,
  );
  shaper.curve = createSoftClipCurve(2.2);
  shaper.oversample = "2x";
  bass.type = "lowshelf";
  bass.frequency.value = 120;
  mid.type = "peaking";
  mid.frequency.value = 850;
  mid.Q.value = 0.8;
  treble.type = "highshelf";
  treble.frequency.value = 3500;

  input.connect(bypassGain);
  bypassGain.connect(output);
  input.connect(preamp);
  preamp.connect(shaper);
  shaper.connect(bass);
  bass.connect(mid);
  mid.connect(treble);
  treble.connect(volume);
  volume.connect(effectGain);
  effectGain.connect(output);

  const nodes: AudioNode[] = [
    input,
    output,
    bypassGain,
    effectGain,
    preamp,
    shaper,
    bass,
    mid,
    treble,
    volume,
  ];
  const update = (pedal: PedalState, now: number): void => {
    const gain = normalizedParam(pedal, ampDefinition, "gain");

    smoothParameter(preamp.gain, 1 + gain * gain * 22, now);
    smoothParameter(bass.gain, centeredEqDb(pedal, ampDefinition, "bass"), now);
    smoothParameter(mid.gain, centeredEqDb(pedal, ampDefinition, "mid"), now);
    smoothParameter(
      treble.gain,
      centeredEqDb(pedal, ampDefinition, "treble"),
      now,
    );
    smoothParameter(
      volume.gain,
      dbToGain(-16 + normalizedParam(pedal, ampDefinition, "volume") * 16),
      now,
    );
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makePedalModule(input, output, nodes, update);
}

export const ampPlugin = defineEffect({
  definition: ampDefinition,
  createModule: createAmpModule,
});