export type {
  CompareMode,
  Definition,
  EffectCategory,
  EffectCategoryDefinition,
  KnobDefinition,
  PedalDefinition,
  PedalKnobDefinition,
  PedalState,
  PedalType,
  PresetCompareSide,
} from "./audio/types.ts";

export type { EffectPlugin, PedalModule } from "./audio/effect-contract.ts";
export { defineEffect } from "./audio/effect-contract.ts";

export type { RecordingProgressCallback } from "./audio/input-recorder.ts";
export { InputRecorder } from "./audio/input-recorder.ts";

export { ToneChainAudioEngine } from "./audio/engine.ts";

export {
  EFFECT_CATEGORY_DEFINITIONS,
  EFFECT_PLUGINS,
  PEDAL_DEFINITIONS,
  PEDAL_TYPES,
  createDefaultPedal,
  createPedalModule,
  getEffectPlugin,
  normalizePedalState,
} from "./audio/registry.ts";

export { calculateSamplePeakDb } from "./audio/audio-utils.ts";

export type { PcmAudioBuffer } from "./audio/wav-export.ts";
export {
  createRecordingWavFilename,
  encodePcm16Wav,
} from "./audio/wav-export.ts";

export type { DelayAudioParameters } from "./audio/effects/delay/delay.ts";
export {
  DELAY_FEEDBACK_MAX,
  getDelayAudioParameters,
} from "./audio/effects/delay/delay.ts";

export type { ReverbAudioParameters } from "./audio/effects/reverb/reverb.ts";
export {
  REVERB_FEEDBACK_MAX,
  getReverbAudioParameters,
} from "./audio/effects/reverb/reverb.ts";

export type {
  UploadEffectManifest,
  UploadEffectParameterManifest,
  UploadManifestValidationOptions,
  UploadManifestValidationResult,
  UploadProcessorFormat,
} from "./audio/upload-manifest.ts";
export {
  UPLOAD_EXECUTION_IMPLEMENTED,
  validateUploadEffectManifest,
} from "./audio/upload-manifest.ts";
