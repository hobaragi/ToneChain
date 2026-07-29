import type { PedalModule } from "./effect-contract.ts";
import type { PedalDefinition, PedalState } from "./types.ts";

export const PARAMETER_SMOOTH_SECONDS = 0.015;
export const METER_FLOOR_DB = -100;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

export function calculateSamplePeakDb(
  samples: ArrayLike<number>,
  floorDb = METER_FLOOR_DB,
): number {
  let peak = 0;

  for (let index = 0; index < samples.length; index += 1) {
    peak = Math.max(peak, Math.abs(samples[index]));
  }

  if (peak <= 0.00001) {
    return floorDb;
  }

  return clamp(20 * Math.log10(peak), floorDb, 0);
}

export function averagePower(samples: Float32Array): number {
  let power = 0;
  for (const sample of samples) {
    power += sample * sample;
  }
  return power / samples.length;
}

export function smoothParameter(
  parameter: AudioParam,
  value: number,
  now: number,
  timeConstant = PARAMETER_SMOOTH_SECONDS,
): void {
  const safeValue = Number.isFinite(value) ? value : 0;
  parameter.cancelScheduledValues(now);
  parameter.setTargetAtTime(safeValue, now, Math.max(0.001, timeConstant));
}

export function rampLinear(
  parameter: AudioParam,
  value: number,
  now: number,
  duration: number,
): void {
  parameter.cancelScheduledValues(now);
  parameter.setValueAtTime(parameter.value, now);
  parameter.linearRampToValueAtTime(value, now + duration);
}

export function setBypass(
  bypassGain: GainNode,
  effectGain: GainNode,
  enabled: boolean,
  now: number,
): void {
  rampLinear(bypassGain.gain, enabled ? 0 : 1, now, PARAMETER_SMOOTH_SECONDS);
  rampLinear(effectGain.gain, enabled ? 1 : 0, now, PARAMETER_SMOOTH_SECONDS);
}

export function disconnectSafely(node: AudioNode | null): void {
  try {
    node?.disconnect();
  } catch {
    // Already-disconnected Web Audio nodes need no further cleanup.
  }
}

export function makePedalModule(
  input: GainNode,
  output: GainNode,
  nodes: AudioNode[],
  update: (state: PedalState, now: number) => void,
): PedalModule {
  return {
    input,
    output,
    update,
    dispose: (): void => {
      for (const node of nodes) {
        disconnectSafely(node);
      }
    },
  };
}

export function getParam(
  pedal: PedalState,
  definition: PedalDefinition,
  key: string,
): number {
  const knob = definition.knobs.find((candidate) => candidate.key === key);
  const fallback = knob?.defaultValue ?? 0;
  const value = pedal.params[key];
  return Number.isFinite(value) ? value : fallback;
}

export function normalizedParam(
  pedal: PedalState,
  definition: PedalDefinition,
  key: string,
): number {
  const knob = definition.knobs.find((candidate) => candidate.key === key);
  if (!knob || knob.max === knob.min) {
    return 0;
  }

  return clamp(
    (getParam(pedal, definition, key) - knob.min) / (knob.max - knob.min),
    0,
    1,
  );
}

export function centeredEqDb(
  pedal: PedalState,
  definition: PedalDefinition,
  key: string,
): number {
  return (normalizedParam(pedal, definition, key) * 2 - 1) * 8;
}

export function createAudioContext(
  latencyHint: AudioContextLatencyCategory,
): AudioContext {
  if (typeof AudioContext === "undefined") {
    throw new Error("이 브라우저에서는 오디오 재생을 사용할 수 없습니다.");
  }
  return new AudioContext({ latencyHint });
}

export function createSoftClipCurve(
  amount: number,
): Float32Array<ArrayBuffer> {
  const size = 4096;
  const curve = new Float32Array(size);
  const normalizer = Math.tanh(amount);

  for (let index = 0; index < size; index += 1) {
    const input = (index / (size - 1)) * 2 - 1;
    curve[index] = Math.tanh(input * amount) / normalizer;
  }

  return curve;
}

export function createCeilingCurve(
  ceiling: number,
): Float32Array<ArrayBuffer> {
  const size = 8192;
  const curve = new Float32Array(size);

  for (let index = 0; index < size; index += 1) {
    const input = (index / (size - 1)) * 2 - 1;
    curve[index] = clamp(input, -ceiling, ceiling);
  }

  return curve;
}

export function toError(error: unknown, fallbackMessage: string): Error {
  return error instanceof Error ? error : new Error(fallbackMessage);
}