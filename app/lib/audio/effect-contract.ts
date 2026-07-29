import type {
  PedalDefinition,
  PedalState,
  PedalType,
} from "./types.ts";

export interface PedalModule {
  input: GainNode;
  output: GainNode;
  update: (state: PedalState, now: number) => void;
  dispose: () => void;
}

export interface EffectPlugin<TType extends PedalType = PedalType> {
  definition: PedalDefinition & { type: TType };
  createModule: (context: AudioContext, state: PedalState) => PedalModule;
}

/**
 * Built-in effects use this typed contract. It is not an upload or arbitrary-code
 * execution API; plugins are imported and reviewed with the application source.
 */
export function defineEffect<TType extends PedalType>(
  plugin: EffectPlugin<TType>,
): EffectPlugin<TType> {
  return plugin;
}