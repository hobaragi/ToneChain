import {
  METER_FLOOR_DB,
  calculateSamplePeakDb,
  clamp,
  createAudioContext,
  disconnectSafely,
  toError,
} from "./audio-utils.ts";

export type RecordingProgressCallback = (
  progress: number,
  remainingMs: number,
) => void;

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
    if (
      !this.stream ||
      this.stream
        .getAudioTracks()
        .every((track) => track.readyState !== "live")
    ) {
      return Promise.reject(new Error("먼저 오디오 입력 장치를 연결해주세요."));
    }

    if (this.activeRecorder) {
      return Promise.reject(new Error("이미 녹음하고 있습니다."));
    }

    if (typeof MediaRecorder === "undefined") {
      this.releaseInput();
      return Promise.reject(
        new Error("이 브라우저에서는 녹음을 사용할 수 없습니다."),
      );
    }

    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      this.releaseInput();
      return Promise.reject(new Error("녹음 시간은 0보다 커야 합니다."));
    }

    const mimeType = preferredRecordingMimeType();
    let recorder: MediaRecorder;

    try {
      recorder = mimeType
        ? new MediaRecorder(this.stream, {
            mimeType,
            audioBitsPerSecond: 192000,
          })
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
          // A view callback must not discard a valid recording.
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
            // A view callback and the actual recording are independent.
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
    disconnectSafely(this.meterSource);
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

function preferredRecordingMimeType(): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ];

  return candidates.find((mimeType) =>
    MediaRecorder.isTypeSupported(mimeType),
  ) ?? "";
}