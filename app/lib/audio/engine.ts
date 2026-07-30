import type { PedalModule } from "./effect-contract.ts";
import {
  averagePower,
  clamp,
  createAudioContext,
  createCeilingCurve,
  dbToGain,
  disconnectSafely,
  rampLinear,
  smoothParameter,
} from "./audio-utils.ts";
import { createPedalModule, normalizePedalState } from "./registry.ts";
import type {
  CompareMode,
  PedalState,
  PedalType,
  PresetCompareSide,
} from "./types.ts";
import { encodePcm16Wav } from "./wav-export.ts";

interface ChainGraph {
  input: GainNode;
  output: GainNode;
  modules: PedalModule[];
  types: PedalType[];
  dispose: () => void;
}

interface PresetComparisonBranch {
  chain: ChainGraph;
  analyser: AnalyserNode;
  matchGain: GainNode;
  selectGain: GainNode;
  meterSamples: Float32Array;
  dryRollingPower: number;
  fxRollingPower: number;
}

interface PresetComparisonGraph {
  a: PresetComparisonBranch;
  b: PresetComparisonBranch;
  beforePedals: PedalState[];
  afterPedals: PedalState[];
  side: PresetCompareSide;
}

const COMPARE_FADE_SECONDS = 0.04;
const REBUILD_FADE_SECONDS = 0.025;
const PARAMETER_SMOOTH_SECONDS = 0.015;

export class ToneChainAudioEngine {
  private context: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private dryInput: GainNode | null = null;
  private fxInput: GainNode | null = null;
  private dryAnalyser: AnalyserNode | null = null;
  private fxAnalyser: AnalyserNode | null = null;
  private dryCompareGain: GainNode | null = null;
  private fxCompareGain: GainNode | null = null;
  private fxMatchGain: GainNode | null = null;
  private mixBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private ceilingLimiter: WaveShaperNode | null = null;
  private currentChain: ChainGraph | null = null;
  private presetComparison: PresetComparisonGraph | null = null;
  private presetComparisonNeedsReset = false;
  private retiringChains = new Set<ChainGraph>();
  private retirementTimers = new Set<ReturnType<typeof setTimeout>>();
  private autoMatchTimer: ReturnType<typeof setInterval> | null = null;
  private dryMeterSamples = new Float32Array(1024);
  private fxMeterSamples = new Float32Array(1024);
  private dryRollingPower = 0;
  private fxRollingPower = 0;
  private pedals: PedalState[] = [];
  private compareMode: CompareMode = "dry";
  private masterDb = -18;
  private autoMatch = true;
  private playing = false;
  private loop = true;
  private startedAt = 0;
  private startedOffset = 0;
  private pausedOffset = 0;
  private loadVersion = 0;

  async loadRecording(blob: Blob): Promise<number> {
    if (blob.size === 0) {
      throw new Error("녹음된 소리가 없습니다.");
    }

    const context = this.ensureContext();
    const version = ++this.loadVersion;
    const encodedAudio = await blob.arrayBuffer();
    const decoded = await context.decodeAudioData(encodedAudio);

    if (version !== this.loadVersion || context !== this.context) {
      throw new DOMException("새 녹음으로 바뀌었습니다.", "AbortError");
    }

    if (!Number.isFinite(decoded.duration) || decoded.duration <= 0) {
      throw new Error("녹음 파일을 읽을 수 없습니다.");
    }

    this.stop();
    this.buffer = decoded;
    this.pausedOffset = 0;
    this.resetAutoMatch(true);
    return decoded.duration;
  }

  async play(): Promise<void> {
    if (!this.buffer) {
      throw new Error("먼저 기타 소리를 녹음해주세요.");
    }

    if (this.playing) {
      return;
    }

    const context = this.ensureContext();
    if (context.state === "suspended") {
      await context.resume();
    }

    if (this.pausedOffset >= this.buffer.duration) {
      this.pausedOffset = 0;
    }

    if (this.presetComparisonNeedsReset) {
      this.rebuildPresetComparisonProcessing();
    }

    this.startSource(this.pausedOffset);
  }

  pause(): void {
    if (!this.playing) {
      return;
    }

    this.pausedOffset = this.getPosition();
    this.haltSource();
    this.playing = false;
    this.resetPresetComparisonAfterTransportChange();
  }

  stop(): void {
    this.haltSource();
    this.playing = false;
    this.pausedOffset = 0;
    this.resetPresetComparisonAfterTransportChange();
  }

  seek(seconds: number): void {
    const duration = this.getDuration();
    if (duration <= 0) {
      this.pausedOffset = 0;
      return;
    }

    const nextPosition = clamp(seconds, 0, duration);
    const wasPlaying = this.playing;
    this.haltSource();
    this.playing = false;
    this.pausedOffset = nextPosition;
    this.resetPresetComparisonAfterTransportChange();

    if (wasPlaying) {
      if (this.pausedOffset >= duration) {
        this.pausedOffset = 0;
      }
      this.startSource(this.pausedOffset);
    }
  }

  setLoop(loop: boolean): void {
    if (this.loop === loop) {
      return;
    }

    const position = this.getPosition();
    const wasPlaying = this.playing;
    this.haltSource();
    this.playing = false;
    this.loop = loop;
    this.pausedOffset = position;
    this.resetPresetComparisonAfterTransportChange();

    if (wasPlaying && this.buffer) {
      this.startSource(position >= this.buffer.duration ? 0 : position);
    }
  }

  setPedals(pedals: PedalState[]): void {
    const nextPedals = this.normalizePedals(pedals);
    this.pedals = nextPedals;

    if (this.presetComparison) {
      return;
    }

    const context = this.context;
    const current = this.currentChain;
    if (!context || !current || !this.fxInput || !this.fxAnalyser) {
      return;
    }

    if (
      current.types.length === nextPedals.length &&
      current.types.every((type, index) => type === nextPedals[index].type)
    ) {
      nextPedals.forEach((pedal, index) => {
        current.modules[index].update(pedal, context.currentTime);
      });
      this.resetAutoMatch(false);
      return;
    }

    this.rebuildChain(nextPedals);
    this.resetAutoMatch(false);
  }

  startPresetComparison(
    before: PedalState[],
    after: PedalState[],
    side: PresetCompareSide = "a",
  ): void {
    this.assertPresetCompareSide(side);

    const beforePedals = this.normalizePedals(before);
    const afterPedals = this.normalizePedals(after);
    const context = this.ensureContext();
    const nextComparison = this.createPresetComparisonGraph(
      beforePedals,
      afterPedals,
      side,
    );

    this.clearRetiringChains();
    this.disposePresetComparisonGraph(this.presetComparison);
    this.presetComparison = null;
    this.disconnectCurrentChain();

    try {
      this.connectPresetComparisonGraph(nextComparison);
      this.presetComparison = nextComparison;
      this.presetComparisonNeedsReset = false;
      this.setSharedMatchGainImmediately(1, context.currentTime);
      this.dryRollingPower = 0;
      this.fxRollingPower = 0;
    } catch (error) {
      this.disposePresetComparisonGraph(nextComparison);
      const restored = this.buildChain(this.pedals, 1);
      this.fxInput?.connect(restored.input);
      restored.output.connect(this.fxAnalyser!);
      this.currentChain = restored;
      throw error;
    }
  }

  setPresetCompareSide(side: PresetCompareSide): void {
    this.assertPresetCompareSide(side);

    const comparison = this.presetComparison;
    const context = this.context;
    if (!comparison || !context || comparison.side === side) {
      return;
    }

    rampLinear(
      comparison.a.selectGain.gain,
      side === "a" ? 1 : 0,
      context.currentTime,
      COMPARE_FADE_SECONDS,
    );
    rampLinear(
      comparison.b.selectGain.gain,
      side === "b" ? 1 : 0,
      context.currentTime,
      COMPARE_FADE_SECONDS,
    );
    comparison.side = side;
  }

  stopPresetComparison(normalPedals: PedalState[]): void {
    const nextPedals = this.normalizePedals(normalPedals);
    this.pedals = nextPedals;

    if (!this.presetComparison) {
      this.setPedals(nextPedals);
      return;
    }

    const context = this.context;
    const fxInput = this.fxInput;
    const fxAnalyser = this.fxAnalyser;
    if (!context || !fxInput || !fxAnalyser) {
      this.disposePresetComparisonGraph(this.presetComparison);
      this.presetComparison = null;
      this.presetComparisonNeedsReset = false;
      return;
    }

    const nextChain = this.buildChain(nextPedals, 1);
    this.disposePresetComparisonGraph(this.presetComparison);
    this.presetComparison = null;
    this.presetComparisonNeedsReset = false;
    fxInput.connect(nextChain.input);
    nextChain.output.connect(fxAnalyser);
    this.currentChain = nextChain;
    this.setSharedMatchGainImmediately(1, context.currentTime);
    this.resetAutoMatch(false);
  }

  getIsPresetComparisonActive(): boolean {
    return this.presetComparison !== null;
  }

  setCompare(mode: CompareMode): void {
    this.compareMode = mode;
    const context = this.context;
    if (!context || !this.dryCompareGain || !this.fxCompareGain) {
      return;
    }

    rampLinear(
      this.dryCompareGain.gain,
      mode === "dry" ? 1 : 0,
      context.currentTime,
      COMPARE_FADE_SECONDS,
    );
    rampLinear(
      this.fxCompareGain.gain,
      mode === "fx" ? 1 : 0,
      context.currentTime,
      COMPARE_FADE_SECONDS,
    );
  }

  setMasterDb(db: number): void {
    this.masterDb = clamp(Number.isFinite(db) ? db : -18, -60, 0);
    if (this.context && this.masterGain) {
      smoothParameter(
        this.masterGain.gain,
        dbToGain(this.masterDb),
        this.context.currentTime,
        PARAMETER_SMOOTH_SECONDS,
      );
    }
  }

  setAutoMatch(enabled: boolean): void {
    this.autoMatch = enabled;
    this.resetAutoMatch(!enabled);
  }

  getPosition(): number {
    const duration = this.getDuration();
    if (!this.playing || !this.context || duration <= 0) {
      return clamp(this.pausedOffset, 0, duration);
    }

    const elapsed = Math.max(0, this.context.currentTime - this.startedAt);
    const rawPosition = this.startedOffset + elapsed;
    if (this.loop) {
      return rawPosition % duration;
    }

    return Math.min(rawPosition, duration);
  }

  getDuration(): number {
    return this.buffer?.duration ?? 0;
  }

  exportRecordingWav(): Blob {
    if (!this.buffer) {
      throw new Error("먼저 기타 소리를 녹음해주세요.");
    }

    return encodePcm16Wav(this.buffer);
  }

  getIsPlaying(): boolean {
    return this.playing;
  }

  async dispose(): Promise<void> {
    this.loadVersion += 1;
    this.haltSource();
    this.playing = false;
    this.pausedOffset = 0;

    if (this.autoMatchTimer !== null) {
      clearInterval(this.autoMatchTimer);
      this.autoMatchTimer = null;
    }

    this.clearRetiringChains();
    this.currentChain?.dispose();
    this.currentChain = null;
    this.disposePresetComparisonGraph(this.presetComparison);
    this.presetComparison = null;
    this.presetComparisonNeedsReset = false;

    disconnectSafely(this.dryInput);
    disconnectSafely(this.fxInput);
    disconnectSafely(this.dryAnalyser);
    disconnectSafely(this.fxAnalyser);
    disconnectSafely(this.dryCompareGain);
    disconnectSafely(this.fxCompareGain);
    disconnectSafely(this.fxMatchGain);
    disconnectSafely(this.mixBus);
    disconnectSafely(this.masterGain);
    disconnectSafely(this.compressor);
    disconnectSafely(this.ceilingLimiter);

    this.dryInput = null;
    this.fxInput = null;
    this.dryAnalyser = null;
    this.fxAnalyser = null;
    this.dryCompareGain = null;
    this.fxCompareGain = null;
    this.fxMatchGain = null;
    this.mixBus = null;
    this.masterGain = null;
    this.compressor = null;
    this.ceilingLimiter = null;
    this.buffer = null;

    const context = this.context;
    this.context = null;
    if (context && context.state !== "closed") {
      await context.close().catch(() => undefined);
    }
  }

  private ensureContext(): AudioContext {
    if (this.context) {
      return this.context;
    }

    const context = createAudioContext("playback");
    const dryInput = context.createGain();
    const fxInput = context.createGain();
    const dryAnalyser = context.createAnalyser();
    const fxAnalyser = context.createAnalyser();
    const dryCompareGain = context.createGain();
    const fxCompareGain = context.createGain();
    const fxMatchGain = context.createGain();
    const mixBus = context.createGain();
    const masterGain = context.createGain();
    const compressor = context.createDynamicsCompressor();
    const ceilingLimiter = context.createWaveShaper();

    dryAnalyser.fftSize = 1024;
    dryAnalyser.smoothingTimeConstant = 0.6;
    fxAnalyser.fftSize = 1024;
    fxAnalyser.smoothingTimeConstant = 0.6;

    dryCompareGain.gain.value = this.compareMode === "dry" ? 1 : 0;
    fxCompareGain.gain.value = this.compareMode === "fx" ? 1 : 0;
    fxMatchGain.gain.value = 1;
    masterGain.gain.value = dbToGain(this.masterDb);

    compressor.threshold.value = -10;
    compressor.knee.value = 4;
    compressor.ratio.value = 14;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.18;

    ceilingLimiter.curve = createCeilingCurve(dbToGain(-1));
    ceilingLimiter.oversample = "none";

    dryInput.connect(dryAnalyser);
    dryAnalyser.connect(dryCompareGain);
    dryCompareGain.connect(mixBus);
    fxMatchGain.connect(fxCompareGain);
    fxCompareGain.connect(mixBus);
    mixBus.connect(masterGain);
    masterGain.connect(compressor);
    compressor.connect(ceilingLimiter);
    ceilingLimiter.connect(context.destination);

    this.context = context;
    this.dryInput = dryInput;
    this.fxInput = fxInput;
    this.dryAnalyser = dryAnalyser;
    this.fxAnalyser = fxAnalyser;
    this.dryCompareGain = dryCompareGain;
    this.fxCompareGain = fxCompareGain;
    this.fxMatchGain = fxMatchGain;
    this.mixBus = mixBus;
    this.masterGain = masterGain;
    this.compressor = compressor;
    this.ceilingLimiter = ceilingLimiter;
    this.dryMeterSamples = new Float32Array(dryAnalyser.fftSize);
    this.fxMeterSamples = new Float32Array(fxAnalyser.fftSize);

    const chain = this.buildChain(this.pedals, 1);
    fxInput.connect(chain.input);
    chain.output.connect(fxAnalyser);
    fxAnalyser.connect(fxMatchGain);
    this.currentChain = chain;

    this.autoMatchTimer = setInterval(() => {
      this.updateAutoMatch();
    }, 120);

    return context;
  }

  private startSource(offset: number): void {
    const context = this.context;
    const buffer = this.buffer;
    const dryInput = this.dryInput;
    const fxInput = this.fxInput;
    if (!context || !buffer || !dryInput || !fxInput || this.source) {
      return;
    }

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = this.loop;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    source.connect(dryInput);
    source.connect(fxInput);

    const safeOffset = clamp(offset, 0, Math.max(0, buffer.duration - 0.0001));
    this.source = source;
    this.startedOffset = safeOffset;
    this.startedAt = context.currentTime;
    this.pausedOffset = safeOffset;
    this.playing = true;

    source.onended = (): void => {
      if (this.source !== source) {
        return;
      }

      disconnectSafely(source);
      this.source = null;
      this.playing = false;
      this.pausedOffset = this.loop ? 0 : buffer.duration;
      if (this.presetComparison) {
        this.presetComparisonNeedsReset = true;
      }
    };

    source.start(0, safeOffset);
  }

  private haltSource(): void {
    const source = this.source;
    this.source = null;
    if (!source) {
      return;
    }

    source.onended = null;
    try {
      source.stop();
    } catch {
      // 이미 끝난 소스는 멈출 필요가 없습니다.
    }
    disconnectSafely(source);
  }

  private rebuildChain(pedals: PedalState[]): void {
    const context = this.context;
    const fxInput = this.fxInput;
    const fxAnalyser = this.fxAnalyser;
    if (!context || !fxInput || !fxAnalyser) {
      return;
    }

    const now = context.currentTime;
    const next = this.buildChain(pedals, 0);
    fxInput.connect(next.input);
    next.output.connect(fxAnalyser);
    rampLinear(next.output.gain, 1, now, REBUILD_FADE_SECONDS);

    const previous = this.currentChain;
    this.currentChain = next;
    if (!previous) {
      return;
    }

    rampLinear(previous.output.gain, 0, now, REBUILD_FADE_SECONDS);
    this.retiringChains.add(previous);

    const timer = setTimeout(() => {
      try {
        fxInput.disconnect(previous.input);
      } catch {
        // 이미 정리된 연결은 그대로 둡니다.
      }
      previous.dispose();
      this.retiringChains.delete(previous);
      this.retirementTimers.delete(timer);
    }, Math.ceil(REBUILD_FADE_SECONDS * 1000) + 20);
    this.retirementTimers.add(timer);
  }

  private buildChain(pedals: PedalState[], initialGain: number): ChainGraph {
    const context = this.context;
    if (!context) {
      throw new Error("오디오 엔진이 준비되지 않았습니다.");
    }

    const input = context.createGain();
    const output = context.createGain();
    output.gain.value = initialGain;
    const modules = pedals.map((pedal) => createPedalModule(context, pedal));

    let previous: AudioNode = input;
    for (const effectModule of modules) {
      previous.connect(effectModule.input);
      previous = effectModule.output;
    }
    previous.connect(output);

    return {
      input,
      output,
      modules,
      types: pedals.map((pedal) => pedal.type),
      dispose: (): void => {
        disconnectSafely(input);
        for (const effectModule of modules) {
          effectModule.dispose();
        }
        disconnectSafely(output);
      },
    };
  }

  private normalizePedals(pedals: readonly PedalState[]): PedalState[] {
    const seenTypes = new Set<PedalType>();
    const normalized: PedalState[] = [];

    for (const pedal of pedals) {
      if (!seenTypes.has(pedal.type)) {
        seenTypes.add(pedal.type);
        normalized.push(normalizePedalState(pedal));
      }
    }

    return normalized;
  }

  private assertPresetCompareSide(
    side: PresetCompareSide,
  ): asserts side is PresetCompareSide {
    if (side !== "a" && side !== "b") {
      throw new Error("프리셋 비교 대상은 a 또는 b여야 합니다.");
    }
  }

  private createPresetComparisonGraph(
    beforePedals: PedalState[],
    afterPedals: PedalState[],
    side: PresetCompareSide,
  ): PresetComparisonGraph {
    const a = this.createPresetComparisonBranch(
      beforePedals,
      side === "a",
    );

    try {
      const b = this.createPresetComparisonBranch(
        afterPedals,
        side === "b",
      );

      return {
        a,
        b,
        beforePedals: beforePedals.map((pedal) => ({
          ...pedal,
          params: { ...pedal.params },
        })),
        afterPedals: afterPedals.map((pedal) => ({
          ...pedal,
          params: { ...pedal.params },
        })),
        side,
      };
    } catch (error) {
      this.disposePresetComparisonBranch(a);
      throw error;
    }
  }

  private createPresetComparisonBranch(
    pedals: PedalState[],
    selected: boolean,
  ): PresetComparisonBranch {
    const context = this.context;
    if (!context) {
      throw new Error("오디오 엔진이 준비되지 않았습니다.");
    }

    const chain = this.buildChain(pedals, 1);
    const analyser = context.createAnalyser();
    const matchGain = context.createGain();
    const selectGain = context.createGain();

    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.6;
    matchGain.gain.value = 1;
    selectGain.gain.value = selected ? 1 : 0;

    chain.output.connect(analyser);
    analyser.connect(matchGain);
    matchGain.connect(selectGain);

    return {
      chain,
      analyser,
      matchGain,
      selectGain,
      meterSamples: new Float32Array(analyser.fftSize),
      dryRollingPower: 0,
      fxRollingPower: 0,
    };
  }

  private connectPresetComparisonGraph(
    comparison: PresetComparisonGraph,
  ): void {
    const fxInput = this.fxInput;
    const fxAnalyser = this.fxAnalyser;
    if (!fxInput || !fxAnalyser) {
      throw new Error("오디오 엔진이 준비되지 않았습니다.");
    }

    fxInput.connect(comparison.a.chain.input);
    fxInput.connect(comparison.b.chain.input);
    comparison.a.selectGain.connect(fxAnalyser);
    comparison.b.selectGain.connect(fxAnalyser);
  }

  private disposePresetComparisonGraph(
    comparison: PresetComparisonGraph | null,
  ): void {
    if (!comparison) {
      return;
    }

    const fxInput = this.fxInput;
    if (fxInput) {
      try {
        fxInput.disconnect(comparison.a.chain.input);
      } catch {
        // 이미 분리된 비교 체인은 그대로 둡니다.
      }
      try {
        fxInput.disconnect(comparison.b.chain.input);
      } catch {
        // 이미 분리된 비교 체인은 그대로 둡니다.
      }
    }

    this.disposePresetComparisonBranch(comparison.a);
    this.disposePresetComparisonBranch(comparison.b);
  }

  private disposePresetComparisonBranch(
    branch: PresetComparisonBranch,
  ): void {
    branch.chain.dispose();
    disconnectSafely(branch.analyser);
    disconnectSafely(branch.matchGain);
    disconnectSafely(branch.selectGain);
  }

  private rebuildPresetComparisonProcessing(): void {
    const current = this.presetComparison;
    if (!current) {
      this.presetComparisonNeedsReset = false;
      return;
    }

    const next = this.createPresetComparisonGraph(
      current.beforePedals,
      current.afterPedals,
      current.side,
    );
    this.disposePresetComparisonGraph(current);
    this.connectPresetComparisonGraph(next);
    this.presetComparison = next;
    this.presetComparisonNeedsReset = false;

    if (this.context) {
      this.setSharedMatchGainImmediately(1, this.context.currentTime);
    }
  }

  private resetPresetComparisonAfterTransportChange(): void {
    if (!this.presetComparison) {
      return;
    }

    try {
      this.rebuildPresetComparisonProcessing();
    } catch {
      this.presetComparisonNeedsReset = true;
    }
  }

  private disconnectCurrentChain(): void {
    const current = this.currentChain;
    this.currentChain = null;
    if (!current) {
      return;
    }

    if (this.fxInput) {
      try {
        this.fxInput.disconnect(current.input);
      } catch {
        // 이미 분리된 일반 체인은 그대로 둡니다.
      }
    }
    current.dispose();
  }

  private clearRetiringChains(): void {
    for (const timer of this.retirementTimers) {
      clearTimeout(timer);
    }
    this.retirementTimers.clear();

    for (const chain of this.retiringChains) {
      if (this.fxInput) {
        try {
          this.fxInput.disconnect(chain.input);
        } catch {
          // 이미 분리된 은퇴 체인은 그대로 둡니다.
        }
      }
      chain.dispose();
    }
    this.retiringChains.clear();
  }

  private setSharedMatchGainImmediately(value: number, now: number): void {
    const gain = this.fxMatchGain?.gain;
    if (!gain) {
      return;
    }

    gain.cancelScheduledValues(now);
    gain.setValueAtTime(value, now);
  }

  private resetAutoMatch(resetGain: boolean): void {
    this.dryRollingPower = 0;
    this.fxRollingPower = 0;

    const comparison = this.presetComparison;
    if (comparison) {
      for (const branch of [comparison.a, comparison.b]) {
        branch.dryRollingPower = 0;
        branch.fxRollingPower = 0;
        if (resetGain && this.context) {
          smoothParameter(
            branch.matchGain.gain,
            1,
            this.context.currentTime,
            0.02,
          );
        }
      }
    }

    if (resetGain && this.context && this.fxMatchGain) {
      smoothParameter(
        this.fxMatchGain.gain,
        1,
        this.context.currentTime,
        0.02,
      );
    }
  }

  private updateAutoMatch(): void {
    const context = this.context;
    const dryAnalyser = this.dryAnalyser;
    if (!this.autoMatch || !this.playing || !context || !dryAnalyser) {
      return;
    }

    dryAnalyser.getFloatTimeDomainData(this.dryMeterSamples);
    const dryPower = averagePower(this.dryMeterSamples);
    const silencePower = dbToGain(-55) ** 2;

    const comparison = this.presetComparison;
    if (comparison) {
      this.updatePresetComparisonBranchMatch(
        comparison.a,
        dryPower,
        silencePower,
        context.currentTime,
      );
      this.updatePresetComparisonBranchMatch(
        comparison.b,
        dryPower,
        silencePower,
        context.currentTime,
      );
      return;
    }

    const fxAnalyser = this.fxAnalyser;
    const fxMatchGain = this.fxMatchGain;
    if (!fxAnalyser || !fxMatchGain) {
      return;
    }

    fxAnalyser.getFloatTimeDomainData(this.fxMeterSamples);
    const fxPower = averagePower(this.fxMeterSamples);

    // 소리가 거의 없는 구간은 음량 판단에서 빼서 갑작스러운 보정을 막습니다.
    if (dryPower < silencePower || fxPower < silencePower) {
      return;
    }

    const weight = 0.08;
    this.dryRollingPower =
      this.dryRollingPower === 0
        ? dryPower
        : this.dryRollingPower * (1 - weight) + dryPower * weight;
    this.fxRollingPower =
      this.fxRollingPower === 0
        ? fxPower
        : this.fxRollingPower * (1 - weight) + fxPower * weight;

    // 재생 중 측정한 RMS의 완만한 추정치입니다. 정밀 음량 표준 측정은 아닙니다.
    const differenceDb = clamp(
      10 * Math.log10(this.dryRollingPower / this.fxRollingPower),
      -30,
      6,
    );
    smoothParameter(
      fxMatchGain.gain,
      dbToGain(differenceDb),
      context.currentTime,
      0.22,
    );
  }

  private updatePresetComparisonBranchMatch(
    branch: PresetComparisonBranch,
    dryPower: number,
    silencePower: number,
    now: number,
  ): void {
    branch.analyser.getFloatTimeDomainData(branch.meterSamples);
    const fxPower = averagePower(branch.meterSamples);
    if (dryPower < silencePower || fxPower < silencePower) {
      return;
    }

    const weight = 0.08;
    branch.dryRollingPower =
      branch.dryRollingPower === 0
        ? dryPower
        : branch.dryRollingPower * (1 - weight) + dryPower * weight;
    branch.fxRollingPower =
      branch.fxRollingPower === 0
        ? fxPower
        : branch.fxRollingPower * (1 - weight) + fxPower * weight;

    const differenceDb = clamp(
      10 * Math.log10(
        branch.dryRollingPower / branch.fxRollingPower,
      ),
      -30,
      6,
    );
    smoothParameter(
      branch.matchGain.gain,
      dbToGain(differenceDb),
      now,
      0.22,
    );
  }
}
