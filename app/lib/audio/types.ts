export type PedalType =
  | "overdrive"
  | "distortion"
  | "amp"
  | "cabinet"
  | "delay"
  | "reverb";

export type EffectCategory = "drive" | "amp" | "cabinet" | "delay" | "reverb";

export type CompareMode = "dry" | "fx";

export type PresetCompareSide = "a" | "b";

export interface PedalState {
  type: PedalType;
  enabled: boolean;
  params: Record<string, number>;
}

export interface PedalKnobDefinition {
  key: string;
  name: string;
  min: number;
  max: number;
  step: number;
  fineStep?: number;
  unit: string;
  defaultValue: number;
  description: string;
}

export type KnobDefinition = PedalKnobDefinition;

export interface PedalDefinition {
  type: PedalType;
  category: EffectCategory;
  name: string;
  color: string;
  description: string;
  listenFor: string;
  knobs: readonly PedalKnobDefinition[];
}

export type Definition = PedalDefinition;

export interface EffectCategoryDefinition {
  id: EffectCategory;
  name: string;
  description: string;
}
