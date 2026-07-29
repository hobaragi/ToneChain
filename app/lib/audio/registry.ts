import type { PedalModule, EffectPlugin } from "./effect-contract.ts";
import { clamp } from "./audio-utils.ts";
import { ampPlugin } from "./effects/amp/amp.ts";
import { cabinetPlugin } from "./effects/cabinet/cabinet.ts";
import { distortionPlugin } from "./effects/drive/distortion.ts";
import { overdrivePlugin } from "./effects/drive/overdrive.ts";
import { delayPlugin } from "./effects/delay/delay.ts";
import { reverbPlugin } from "./effects/reverb/reverb.ts";
import type {
  EffectCategoryDefinition,
  PedalDefinition,
  PedalState,
  PedalType,
} from "./types.ts";

export const EFFECT_PLUGINS: readonly EffectPlugin[] = [
  overdrivePlugin,
  distortionPlugin,
  ampPlugin,
  cabinetPlugin,
  delayPlugin,
  reverbPlugin,
];

export const PEDAL_TYPES: readonly PedalType[] = EFFECT_PLUGINS.map(
  (plugin) => plugin.definition.type,
);

const uniqueTypes = new Set(PEDAL_TYPES);
if (uniqueTypes.size !== EFFECT_PLUGINS.length) {
  throw new Error("오디오 효과 registry에 같은 장비가 두 번 등록됐습니다.");
}

export const PEDAL_DEFINITIONS = Object.fromEntries(
  EFFECT_PLUGINS.map((plugin) => [plugin.definition.type, plugin.definition]),
) as Readonly<Record<PedalType, PedalDefinition>>;

const PLUGINS_BY_TYPE = Object.fromEntries(
  EFFECT_PLUGINS.map((plugin) => [plugin.definition.type, plugin]),
) as Readonly<Record<PedalType, EffectPlugin>>;

export const EFFECT_CATEGORY_DEFINITIONS: readonly EffectCategoryDefinition[] = [
  {
    id: "drive",
    name: "DRIVE",
    description: "소리를 밀고 찌그러뜨려요",
  },
  {
    id: "amp",
    name: "AMP",
    description: "기본 힘과 EQ",
  },
  {
    id: "cabinet",
    name: "CABINET",
    description: "스피커처럼 끝을 다듬어요",
  },
  {
    id: "delay",
    name: "DELAY",
    description: "반복되는 메아리",
  },
  {
    id: "reverb",
    name: "REVERB",
    description: "공간 울림",
  },
];

export function getEffectPlugin(type: PedalType): EffectPlugin {
  return PLUGINS_BY_TYPE[type];
}

export function createDefaultPedal(type: PedalType): PedalState {
  const params: Record<string, number> = {};

  for (const knob of PEDAL_DEFINITIONS[type].knobs) {
    params[knob.key] = knob.defaultValue;
  }

  return {
    type,
    enabled: true,
    params,
  };
}

export function normalizePedalState(pedal: PedalState): PedalState {
  const definition = PEDAL_DEFINITIONS[pedal.type];
  const params: Record<string, number> = {};

  for (const knob of definition.knobs) {
    const value = pedal.params[knob.key];
    params[knob.key] = clamp(
      Number.isFinite(value) ? value : knob.defaultValue,
      knob.min,
      knob.max,
    );
  }

  return {
    type: pedal.type,
    enabled: Boolean(pedal.enabled),
    params,
  };
}

export function createPedalModule(
  context: AudioContext,
  state: PedalState,
): PedalModule {
  return getEffectPlugin(state.type).createModule(context, state);
}