export type PedalType =
  | "overdrive"
  | "distortion"
  | "amp"
  | "cabinet"
  | "delay"
  | "reverb";

export type CompareMode = "dry" | "fx";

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
  unit: string;
  defaultValue: number;
  description: string;
}

export interface PedalDefinition {
  type: PedalType;
  name: string;
  color: string;
  description: string;
  listenFor: string;
  knobs: readonly PedalKnobDefinition[];
}

export const PEDAL_DEFINITIONS: Readonly<Record<PedalType, PedalDefinition>> = {
  overdrive: {
    type: "overdrive",
    name: "오버드라이브",
    color: "#dc6847",
    description:
      "소리를 살짝 눌러 따뜻하고 거친 결을 더해요. 약하게 치면 비교적 깨끗하고, 세게 치면 더 거칠어져요.",
    listenFor:
      "코드 첫 소리가 단단해지고, 음이 이어질 때 따뜻한 거친 결이 생기는지 들어보세요.",
    knobs: [
      {
        key: "drive",
        name: "드라이브",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        defaultValue: 45,
        description: "올릴수록 더 거칠고 눌린 소리가 나요.",
      },
      {
        key: "tone",
        name: "톤",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        defaultValue: 55,
        description: "낮추면 어둡고, 올리면 밝아져요.",
      },
      {
        key: "level",
        name: "레벨",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        defaultValue: 50,
        description: "오버드라이브를 지난 뒤의 소리 크기예요.",
      },
    ],
  },
  distortion: {
    type: "distortion",
    name: "디스토션",
    color: "#c84f58",
    description:
      "원음을 더 세게 눌러 두껍고 강한 왜곡을 만들어요. 작은 연주도 고르게 힘 있게 들려요.",
    listenFor:
      "한 음과 파워 코드가 더 꽉 차고, 연주 세기 차이가 줄어드는지 들어보세요.",
    knobs: [
      {
        key: "gain",
        name: "게인",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        defaultValue: 50,
        description: "올릴수록 더 두껍고 강하게 찌그러져요.",
      },
      {
        key: "tone",
        name: "톤",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        defaultValue: 50,
        description: "낮추면 묵직하고, 올리면 선명해져요.",
      },
      {
        key: "level",
        name: "레벨",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        defaultValue: 45,
        description: "디스토션을 지난 뒤의 소리 크기예요.",
      },
    ],
  },
  amp: {
    type: "amp",
    name: "앰프",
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
        unit: "%",
        defaultValue: 45,
        description: "앰프를 지난 뒤의 소리 크기예요.",
      },
    ],
  },
  cabinet: {
    type: "cabinet",
    name: "캐비닛",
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
        unit: "%",
        defaultValue: 50,
        description: "캐비닛을 지난 뒤의 소리 크기예요.",
      },
    ],
  },
  delay: {
    type: "delay",
    name: "딜레이",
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
        unit: "%",
        defaultValue: 32,
        description: "메아리가 몇 번쯤 이어질지 정해요. 안전을 위해 70%까지만 올라가요.",
      },
      {
        key: "mix",
        name: "믹스",
        min: 0,
        max: 60,
        step: 1,
        unit: "%",
        defaultValue: 25,
        description: "원래 소리와 메아리를 얼마나 섞을지 정해요.",
      },
    ],
  },
  reverb: {
    type: "reverb",
    name: "리버브",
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
        unit: "%",
        defaultValue: 20,
        description: "원래 소리와 공간 울림을 얼마나 섞을지 정해요.",
      },
    ],
  },
};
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

export type RecordingProgressCallback = (progress: number, remainingMs: number) => void;

const METER_FLOOR_DB = -100;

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

export class InputRecorder {
  private stream: MediaStream | null = null;
  private meterContext: AudioContext | null = null;
  private meterSource: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private meterSamples = new Float32Array(2048);
  private activeRecorder: MediaRecorder | null = null;
  private abortRecording: (() => void) | null = null;

  async open(deviceId?: string): Promise<void> {
    if (this.activeRecorder) {
      throw new Error("녹음 중에는 입력 장치를 바꿀 수 없습니다.");
    }
    this.releaseInput();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("이 브라우저에서는 오디오 입력을 사용할 수 없습니다.");
    }

    const audio: MediaTrackConstraints = {
      channelCount: { ideal: 1 },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };

    if (deviceId) {
      audio.deviceId = { exact: deviceId };
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio,
      video: false,
    });

    let context: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;

    try {
      context = createAudioContext("interactive");
      source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();

      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      if (context.state === "suspended") {
        await context.resume();
      }

      this.stream = stream;
      this.meterContext = context;
      this.meterSource = source;
      this.analyser = analyser;
      this.meterSamples = new Float32Array(analyser.fftSize);
    } catch (error) {
      disconnectSafely(source);
      for (const track of stream.getTracks()) {
        track.stop();
      }
      if (context && context.state !== "closed") {
        void context.close().catch(() => undefined);
      }
      throw error;
    }
  }

  async switchDevice(deviceId: string): Promise<void> {
    await this.open(deviceId);
  }

  async listDevices(): Promise<MediaDeviceInfo[]> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
      throw new Error("이 브라우저에서는 입력 장치 목록을 볼 수 없습니다.");
    }

    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((device) => device.kind === "audioinput");
  }

  getLevelDb(): number {
    if (!this.analyser) {
      return METER_FLOOR_DB;
    }

    this.analyser.getFloatTimeDomainData(this.meterSamples);
    let power = 0;

    for (const sample of this.meterSamples) {
      power += sample * sample;
    }

    const rms = Math.sqrt(power / this.meterSamples.length);
    if (rms <= 0.00001) {
      return METER_FLOOR_DB;
    }

    return clamp(20 * Math.log10(rms), METER_FLOOR_DB, 0);
  }

  getPeakLevelDb(): number {
    if (!this.analyser) {
      return METER_FLOOR_DB;
    }

    this.analyser.getFloatTimeDomainData(this.meterSamples);
    return calculateSamplePeakDb(this.meterSamples);
  }

  record(
    durationMs = 8000,
    onProgress?: RecordingProgressCallback,
  ): Promise<Blob> {
    if (!this.stream || this.stream.getAudioTracks().every((track) => track.readyState !== "live")) {
      return Promise.reject(new Error("먼저 오디오 입력 장치를 연결해주세요."));
    }

    if (this.activeRecorder) {
      return Promise.reject(new Error("이미 녹음하고 있습니다."));
    }

    if (typeof MediaRecorder === "undefined") {
      this.releaseInput();
      return Promise.reject(new Error("이 브라우저에서는 녹음을 사용할 수 없습니다."));
    }

    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      this.releaseInput();
      return Promise.reject(new Error("녹음 시간은 0보다 커야 합니다."));
    }

    const mimeType = preferredRecordingMimeType();
    let recorder: MediaRecorder;

    try {
      recorder = mimeType
        ? new MediaRecorder(this.stream, { mimeType, audioBitsPerSecond: 192000 })
        : new MediaRecorder(this.stream);
    } catch (error) {
      this.releaseInput();
      return Promise.reject(toError(error, "녹음기를 시작할 수 없습니다."));
    }

    return new Promise<Blob>((resolve, reject) => {
      const chunks: BlobPart[] = [];
      const startedAt = performance.now();
      let settled = false;
      let abortError: Error | null = null;
      let progressTimer: ReturnType<typeof setInterval> | null = null;
      let stopTimer: ReturnType<typeof setTimeout> | null = null;

      const clearTimers = (): void => {
        if (progressTimer !== null) {
          clearInterval(progressTimer);
          progressTimer = null;
        }
        if (stopTimer !== null) {
          clearTimeout(stopTimer);
          stopTimer = null;
        }
      };

      const detachRecorder = (): void => {
        recorder.ondataavailable = null;
        recorder.onerror = null;
        recorder.onstop = null;
        if (this.activeRecorder === recorder) {
          this.activeRecorder = null;
          this.abortRecording = null;
        }
      };

      const finish = (result: Blob | Error): void => {
        if (settled) {
          return;
        }

        settled = true;
        clearTimers();
        detachRecorder();
        this.releaseInput();

        if (result instanceof Error) {
          reject(result);
        } else {
          resolve(result);
        }
      };

      recorder.ondataavailable = (event: BlobEvent): void => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      recorder.onerror = (event: Event): void => {
        const possibleError = (event as Event & { error?: DOMException }).error;
        finish(possibleError ?? new Error("녹음 중 문제가 생겼습니다."));
      };

      recorder.onstop = (): void => {
        if (abortError) {
          finish(abortError);
          return;
        }

        const blob = new Blob(chunks, {
          type: recorder.mimeType || mimeType || "audio/webm",
        });

        if (blob.size === 0) {
          finish(new Error("녹음된 소리가 없습니다. 다시 녹음해주세요."));
          return;
        }

        try {
          onProgress?.(1, 0);
        } catch {
          // 화면 콜백의 오류가 녹음 파일을 버리게 두지 않습니다.
        }
        finish(blob);
      };

      this.activeRecorder = recorder;
      this.abortRecording = (): void => {
        if (settled) {
          return;
        }

        abortError = new DOMException("녹음이 취소되었습니다.", "AbortError");
        if (recorder.state !== "inactive") {
          try {
            recorder.stop();
          } catch {
            finish(abortError);
          }
        } else {
          finish(abortError);
        }
      };

      try {
        recorder.start(250);
        onProgress?.(0, durationMs);

        progressTimer = setInterval(() => {
          const elapsed = performance.now() - startedAt;
          const progress = clamp(elapsed / durationMs, 0, 1);
          try {
            onProgress?.(progress, Math.max(0, durationMs - elapsed));
          } catch {
            // 화면 콜백의 오류와 실제 녹음은 서로 영향을 주지 않습니다.
          }
        }, 50);

        stopTimer = setTimeout(() => {
          if (recorder.state !== "inactive") {
            recorder.stop();
          }
        }, durationMs);
      } catch (error) {
        finish(toError(error, "녹음을 시작할 수 없습니다."));
      }
    });
  }

  close(): void {
    if (this.abortRecording) {
      this.abortRecording();
      return;
    }

    this.releaseInput();
  }

  private releaseInput(): void {
    try {
      this.meterSource?.disconnect();
    } catch {
      // 이미 끊긴 노드는 그대로 둡니다.
    }

    this.meterSource = null;
    this.analyser = null;

    for (const track of this.stream?.getTracks() ?? []) {
      track.stop();
    }
    this.stream = null;

    const context = this.meterContext;
    this.meterContext = null;
    if (context && context.state !== "closed") {
      void context.close().catch(() => undefined);
    }
  }
}

interface PedalModule {
  input: GainNode;
  output: GainNode;
  update: (state: PedalState, now: number) => void;
  dispose: () => void;
}

interface ChainGraph {
  input: GainNode;
  output: GainNode;
  modules: PedalModule[];
  types: PedalType[];
  dispose: () => void;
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

    this.startSource(this.pausedOffset);
  }

  pause(): void {
    if (!this.playing) {
      return;
    }

    this.pausedOffset = this.getPosition();
    this.haltSource();
    this.playing = false;
  }

  stop(): void {
    this.haltSource();
    this.playing = false;
    this.pausedOffset = 0;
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

    if (wasPlaying && this.buffer) {
      this.startSource(position >= this.buffer.duration ? 0 : position);
    }
  }

  setPedals(pedals: PedalState[]): void {
    const seenTypes = new Set<PedalType>();
    const nextPedals: PedalState[] = [];
    for (const pedal of pedals) {
      if (!seenTypes.has(pedal.type)) {
        seenTypes.add(pedal.type);
        nextPedals.push(sanitizePedal(pedal));
      }
    }
    this.pedals = nextPedals;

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

  getIsPlaying(): boolean {
    return this.playing;
  }

  async dispose(): Promise<void> {
    this.loadVersion += 1;
    this.stop();

    if (this.autoMatchTimer !== null) {
      clearInterval(this.autoMatchTimer);
      this.autoMatchTimer = null;
    }

    for (const timer of this.retirementTimers) {
      clearTimeout(timer);
    }
    this.retirementTimers.clear();

    this.currentChain?.dispose();
    this.currentChain = null;
    for (const chain of this.retiringChains) {
      chain.dispose();
    }
    this.retiringChains.clear();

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

  private resetAutoMatch(resetGain: boolean): void {
    this.dryRollingPower = 0;
    this.fxRollingPower = 0;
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
    const fxAnalyser = this.fxAnalyser;
    const fxMatchGain = this.fxMatchGain;
    if (!this.autoMatch || !this.playing || !context || !dryAnalyser || !fxAnalyser || !fxMatchGain) {
      return;
    }

    dryAnalyser.getFloatTimeDomainData(this.dryMeterSamples);
    fxAnalyser.getFloatTimeDomainData(this.fxMeterSamples);
    const dryPower = averagePower(this.dryMeterSamples);
    const fxPower = averagePower(this.fxMeterSamples);

    // 소리가 거의 없는 구간은 음량 판단에서 빼서 갑작스러운 보정을 막습니다.
    const silencePower = dbToGain(-55) ** 2;
    if (dryPower < silencePower || fxPower < silencePower) {
      return;
    }

    const weight = 0.08;
    this.dryRollingPower =
      this.dryRollingPower === 0
        ? dryPower
        : this.dryRollingPower * (1 - weight) + dryPower * weight;
    this.fxRollingPower =
      this.fxRollingPower === 0 ? fxPower : this.fxRollingPower * (1 - weight) + fxPower * weight;

    // 재생 중 측정한 RMS의 완만한 추정치입니다. 정밀 음량 표준 측정은 아닙니다.
    const differenceDb = clamp(
      10 * Math.log10(this.dryRollingPower / this.fxRollingPower),
      -30,
      6,
    );
    smoothParameter(fxMatchGain.gain, dbToGain(differenceDb), context.currentTime, 0.22);
  }
}

function createPedalModule(context: AudioContext, state: PedalState): PedalModule {
  switch (state.type) {
    case "overdrive":
      return createOverdriveModule(context, state);
    case "distortion":
      return createDistortionModule(context, state);
    case "amp":
      return createAmpModule(context, state);
    case "cabinet":
      return createCabinetModule(context, state);
    case "delay":
      return createDelayModule(context, state);
    case "reverb":
      return createReverbModule(context, state);
  }
}

function createOverdriveModule(context: AudioContext, state: PedalState): PedalModule {
  const input = context.createGain();
  const output = context.createGain();
  const bypassGain = context.createGain();
  const effectGain = context.createGain();
  const driveGain = context.createGain();
  const shaper = context.createWaveShaper();
  const tone = context.createBiquadFilter();
  const level = context.createGain();
  const initialDrive = normalizedParam(state, "drive");
  const initialTone = normalizedParam(state, "tone");
  const initialLevel = normalizedParam(state, "level");

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  driveGain.gain.value = 1 + initialDrive * initialDrive * 30;
  tone.frequency.value = 1500 * 6 ** initialTone;
  level.gain.value = dbToGain(-12 + initialLevel * 12);
  shaper.curve = createSoftClipCurve(2.5);
  shaper.oversample = "2x";
  tone.type = "lowpass";
  tone.Q.value = 0.7;

  input.connect(bypassGain);
  bypassGain.connect(output);
  input.connect(driveGain);
  driveGain.connect(shaper);
  shaper.connect(tone);
  tone.connect(level);
  level.connect(effectGain);
  effectGain.connect(output);

  const nodes: AudioNode[] = [input, output, bypassGain, effectGain, driveGain, shaper, tone, level];
  const update = (pedal: PedalState, now: number): void => {
    const drive = normalizedParam(pedal, "drive");
    const toneValue = normalizedParam(pedal, "tone");
    const levelValue = normalizedParam(pedal, "level");

    smoothParameter(driveGain.gain, 1 + drive * drive * 30, now);
    smoothParameter(tone.frequency, 1500 * 6 ** toneValue, now);
    smoothParameter(level.gain, dbToGain(-12 + levelValue * 12), now);
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makeModule(input, output, nodes, update);
}

function createDistortionModule(context: AudioContext, state: PedalState): PedalModule {
  const input = context.createGain();
  const output = context.createGain();
  const bypassGain = context.createGain();
  const effectGain = context.createGain();
  const distortionGain = context.createGain();
  const shaper = context.createWaveShaper();
  const tone = context.createBiquadFilter();
  const level = context.createGain();
  const initialGain = normalizedParam(state, "gain");
  const initialTone = normalizedParam(state, "tone");
  const initialLevel = normalizedParam(state, "level");

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  distortionGain.gain.value = 1 + initialGain * initialGain * 55;
  tone.frequency.value = 1300 * 7 ** initialTone;
  level.gain.value = dbToGain(-16 + initialLevel * 16);
  shaper.curve = createSoftClipCurve(7);
  shaper.oversample = "4x";
  tone.type = "lowpass";
  tone.Q.value = 0.75;

  input.connect(bypassGain);
  bypassGain.connect(output);
  input.connect(distortionGain);
  distortionGain.connect(shaper);
  shaper.connect(tone);
  tone.connect(level);
  level.connect(effectGain);
  effectGain.connect(output);

  const nodes: AudioNode[] = [
    input,
    output,
    bypassGain,
    effectGain,
    distortionGain,
    shaper,
    tone,
    level,
  ];
  const update = (pedal: PedalState, now: number): void => {
    const gain = normalizedParam(pedal, "gain");
    const toneValue = normalizedParam(pedal, "tone");
    const levelValue = normalizedParam(pedal, "level");

    smoothParameter(distortionGain.gain, 1 + gain * gain * 55, now);
    smoothParameter(tone.frequency, 1300 * 7 ** toneValue, now);
    smoothParameter(level.gain, dbToGain(-16 + levelValue * 16), now);
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makeModule(input, output, nodes, update);
}

function createAmpModule(context: AudioContext, state: PedalState): PedalModule {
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
  const initialGain = normalizedParam(state, "gain");

  bypassGain.gain.value = state.enabled ? 0 : 1;
  effectGain.gain.value = state.enabled ? 1 : 0;
  preamp.gain.value = 1 + initialGain * initialGain * 22;
  bass.gain.value = centeredEqDb(state, "bass");
  mid.gain.value = centeredEqDb(state, "mid");
  treble.gain.value = centeredEqDb(state, "treble");
  volume.gain.value = dbToGain(-16 + normalizedParam(state, "volume") * 16);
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
    const gain = normalizedParam(pedal, "gain");

    smoothParameter(preamp.gain, 1 + gain * gain * 22, now);
    smoothParameter(bass.gain, centeredEqDb(pedal, "bass"), now);
    smoothParameter(mid.gain, centeredEqDb(pedal, "mid"), now);
    smoothParameter(treble.gain, centeredEqDb(pedal, "treble"), now);
    smoothParameter(
      volume.gain,
      dbToGain(-16 + normalizedParam(pedal, "volume") * 16),
      now,
    );
    setBypass(bypassGain, effectGain, pedal.enabled, now);
  };

  update(state, context.currentTime);
  return makeModule(input, output, nodes, update);
}

interface CabinetAudioParameters {
  lowCutHz: number;
  highCutHz: number;
  characterDb: number;
  levelGain: number;
}

function getCabinetAudioParameters(pedal: PedalState): CabinetAudioParameters {
  return {
    lowCutHz: clamp(getParam(pedal, "lowCut"), 40, 180),
    highCutHz: clamp(getParam(pedal, "highCut"), 2500, 12000),
    characterDb: -3 + normalizedParam(pedal, "character") * 10,
    levelGain: dbToGain(-12 + normalizedParam(pedal, "level") * 12),
  };
}

function createCabinetModule(context: AudioContext, state: PedalState): PedalModule {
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
  return makeModule(input, output, nodes, update);
}

function createDelayModule(context: AudioContext, state: PedalState): PedalModule {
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
  return makeModule(input, output, nodes, update);
}

export interface DelayAudioParameters {
  timeSeconds: number;
  feedback: number;
  directGain: number;
  delayedGain: number;
}

export function getDelayAudioParameters(
  pedal: PedalState,
): DelayAudioParameters {
  const mix = normalizedParam(pedal, "mix");

  return {
    timeSeconds: clamp(getParam(pedal, "time") / 1000, 0.04, 1),
    feedback: clamp(getParam(pedal, "feedback") / 100, 0, 0.7),
    directGain: Math.sqrt(1 - mix),
    delayedGain: Math.sqrt(mix) * 0.8,
  };
}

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
  const size = normalizedParam(pedal, "size");
  const decaySeconds = clamp(getParam(pedal, "decay"), 0.3, 8);
  const mix = normalizedParam(pedal, "mix");
  const sizeScale = 0.65 + size * 0.7;
  const delayTimes = REVERB_BASE_DELAY_SECONDS.map((baseTime) =>
    clamp(baseTime * sizeScale, 0.035, 0.2),
  );
  const feedbackGains = delayTimes.map((delayTime) =>
    clamp(10 ** ((-3 * delayTime) / decaySeconds), 0.08, REVERB_FEEDBACK_MAX),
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

function createReverbModule(context: AudioContext, state: PedalState): PedalModule {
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
  const delayLines = initialValues.delayTimes.map(() => context.createDelay(0.25));
  const dampingFilters = initialValues.delayTimes.map(() => context.createBiquadFilter());
  const feedbackGains = initialValues.delayTimes.map(() => context.createGain());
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
  return makeModule(input, output, nodes, update);
}
function makeModule(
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

function setBypass(
  bypassGain: GainNode,
  effectGain: GainNode,
  enabled: boolean,
  now: number,
): void {
  rampLinear(bypassGain.gain, enabled ? 0 : 1, now, PARAMETER_SMOOTH_SECONDS);
  rampLinear(effectGain.gain, enabled ? 1 : 0, now, PARAMETER_SMOOTH_SECONDS);
}

function sanitizePedal(pedal: PedalState): PedalState {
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

function getParam(pedal: PedalState, key: string): number {
  const definition = PEDAL_DEFINITIONS[pedal.type].knobs.find((knob) => knob.key === key);
  const fallback = definition?.defaultValue ?? 0;
  const value = pedal.params[key];
  return Number.isFinite(value) ? value : fallback;
}

function normalizedParam(pedal: PedalState, key: string): number {
  const definition = PEDAL_DEFINITIONS[pedal.type].knobs.find((knob) => knob.key === key);
  if (!definition || definition.max === definition.min) {
    return 0;
  }

  return clamp(
    (getParam(pedal, key) - definition.min) / (definition.max - definition.min),
    0,
    1,
  );
}

function centeredEqDb(pedal: PedalState, key: string): number {
  return (normalizedParam(pedal, key) * 2 - 1) * 8;
}

function createAudioContext(latencyHint: AudioContextLatencyCategory): AudioContext {
  if (typeof AudioContext === "undefined") {
    throw new Error("이 브라우저에서는 오디오 재생을 사용할 수 없습니다.");
  }
  return new AudioContext({ latencyHint });
}

function preferredRecordingMimeType(): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ];

  return candidates.find((mimeType) => MediaRecorder.isTypeSupported(mimeType)) ?? "";
}

function createSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const size = 4096;
  const curve = new Float32Array(size);
  const normalizer = Math.tanh(amount);

  for (let index = 0; index < size; index += 1) {
    const input = (index / (size - 1)) * 2 - 1;
    curve[index] = Math.tanh(input * amount) / normalizer;
  }

  return curve;
}

function createCeilingCurve(ceiling: number): Float32Array<ArrayBuffer> {
  const size = 8192;
  const curve = new Float32Array(size);

  for (let index = 0; index < size; index += 1) {
    const input = (index / (size - 1)) * 2 - 1;
    curve[index] = clamp(input, -ceiling, ceiling);
  }

  return curve;
}

function averagePower(samples: Float32Array): number {
  let power = 0;
  for (const sample of samples) {
    power += sample * sample;
  }
  return power / samples.length;
}

function smoothParameter(
  parameter: AudioParam,
  value: number,
  now: number,
  timeConstant = PARAMETER_SMOOTH_SECONDS,
): void {
  const safeValue = Number.isFinite(value) ? value : 0;
  parameter.cancelScheduledValues(now);
  parameter.setTargetAtTime(safeValue, now, Math.max(0.001, timeConstant));
}

function rampLinear(
  parameter: AudioParam,
  value: number,
  now: number,
  duration: number,
): void {
  parameter.cancelScheduledValues(now);
  parameter.setValueAtTime(parameter.value, now);
  parameter.linearRampToValueAtTime(value, now + duration);
}

function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function disconnectSafely(node: AudioNode | null): void {
  try {
    node?.disconnect();
  } catch {
    // 이미 끊긴 노드는 그대로 둡니다.
  }
}

function toError(error: unknown, fallbackMessage: string): Error {
  return error instanceof Error ? error : new Error(fallbackMessage);
}
