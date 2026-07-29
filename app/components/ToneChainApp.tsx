"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
} from "react";
import {
  type PedalState,
  type PedalType,
  EFFECT_CATEGORY_DEFINITIONS,
  PEDAL_DEFINITIONS,
  PEDAL_TYPES,
  createDefaultPedal,
  InputRecorder,
  ToneChainAudioEngine,
} from "../lib/tonechain-audio";

type InputStatus = "idle" | "opening" | "ready" | "switching";
type CaptureStatus = "idle" | "countdown" | "recording" | "complete";
type CompareMode = "dry" | "fx";
type DragPayload = {
  source: "library" | "board";
  type: PedalType;
};

type PedalColorStyle = CSSProperties & {
  "--pedal-color": string;
};

const RECORDING_MS = 8_000;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function formatTime(seconds: number) {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const wholeMinutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds - wholeMinutes * 60;

  return `${wholeMinutes}:${remainingSeconds.toFixed(1).padStart(4, "0")}`;
}

function formatKnobValue(value: number, unit: string) {
  const shownValue = Number.isInteger(value) ? value : Number(value.toFixed(2));

  if (unit === "%") {
    return `${shownValue}%`;
  }

  return unit ? `${shownValue} ${unit}` : String(shownValue);
}

function getFriendlyAudioError(error: unknown, action: "connect" | "record") {
  const errorName = error instanceof DOMException ? error.name : "";

  if (errorName === "NotAllowedError" || errorName === "PermissionDeniedError") {
    return "오디오 입력이 차단됐어요. 주소창 옆 자물쇠에서 마이크 사용을 허용해 주세요.";
  }

  if (errorName === "NotFoundError" || errorName === "DevicesNotFoundError") {
    return "입력 장치를 찾지 못했어요. 오디오 인터페이스의 전원과 USB 선을 확인해 주세요.";
  }

  if (errorName === "NotReadableError" || errorName === "TrackStartError") {
    return "다른 프로그램이 오디오 인터페이스를 사용 중일 수 있어요. 그 프로그램을 닫고 다시 해보세요.";
  }

  if (errorName === "OverconstrainedError") {
    return "선택한 입력 장치를 지금 사용할 수 없어요. 다른 장치를 골라 주세요.";
  }

  if (errorName === "SecurityError") {
    return "안전한 주소(HTTPS)나 localhost에서만 녹음할 수 있어요.";
  }

  return action === "record"
    ? "녹음 중 문제가 생겼어요. 인터페이스를 다시 연결하고 한 번 더 해보세요."
    : "오디오 인터페이스를 열지 못했어요. 연결 상태를 확인하고 다시 해보세요.";
}

function getLevelFeedback(levelDb: number) {
  if (!Number.isFinite(levelDb) || levelDb <= -58) {
    return {
      tone: "silent",
      label: "신호가 없어요",
      detail: "기타 볼륨, 케이블, INST/Hi-Z 입력을 확인해 주세요.",
    };
  }

  if (levelDb < -30) {
    return {
      tone: "quiet",
      label: "너무 작아요",
      detail: "인터페이스의 입력 게인을 조금 올려 주세요.",
    };
  }

  if (levelDb < -18) {
    return {
      tone: "low",
      label: "조금 작아요",
      detail: "조금 더 세게 연주하거나 입력 게인을 살짝 올려도 좋아요.",
    };
  }

  if (levelDb <= -6) {
    return {
      tone: "good",
      label: "좋은 크기예요",
      detail: "이 정도를 유지하며 연주해 주세요.",
    };
  }

  if (levelDb < -3) {
    return {
      tone: "hot",
      label: "조금 커요",
      detail: "센 줄을 칠 때 빨간 불이 켜지는지 확인해 주세요.",
    };
  }

  return {
    tone: "clip",
    label: "너무 커요",
    detail: "소리가 찌그러질 수 있어요. 입력 게인을 낮춰 주세요.",
  };
}

function getDeviceName(device: MediaDeviceInfo, index: number) {
  if (device.label) {
    return device.label;
  }

  return `오디오 입력 ${index + 1}`;
}

export function ToneChainApp() {
  const recorderRef = useRef<InputRecorder | null>(null);
  const engineRef = useRef<ToneChainAudioEngine | null>(null);
  const pedalsRef = useRef<PedalState[]>([]);
  const recordingRunRef = useRef(0);
  const recordingPeakRef = useRef(Number.NEGATIVE_INFINITY);
  const playbackBusyRef = useRef(false);
  const dragPayloadRef = useRef<DragPayload | null>(null);

  const [inputStatus, setInputStatus] = useState<InputStatus>("idle");
  const [captureStatus, setCaptureStatus] =
    useState<CaptureStatus>("idle");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [inputLevelDb, setInputLevelDb] = useState(
    Number.NEGATIVE_INFINITY,
  );
  const [countdown, setCountdown] = useState(3);
  const [recordingProgress, setRecordingProgress] = useState(0);
  const [recordingRemainingMs, setRecordingRemainingMs] =
    useState(RECORDING_MS);
  const [hasRecording, setHasRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(8);
  const [takeFeedback, setTakeFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pedals, setPedals] = useState<PedalState[]>([]);
  const [selectedPedalType, setSelectedPedalType] =
    useState<PedalType | null>(null);
  const [compareMode, setCompareMode] = useState<CompareMode>("dry");
  const [autoMatch, setAutoMatch] = useState(true);
  const [masterDb, setMasterDb] = useState(-18);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPlaybackStarting, setIsPlaybackStarting] = useState(false);
  const [playbackPosition, setPlaybackPosition] = useState(0);

  const [draggingType, setDraggingType] = useState<PedalType | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [boardMessage, setBoardMessage] = useState(
    "페달보드는 비어 있어요.",
  );

  const ensureRecorder = useCallback(() => {
    if (!recorderRef.current) {
      recorderRef.current = new InputRecorder();
    }

    return recorderRef.current;
  }, []);

  const ensureEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new ToneChainAudioEngine();
    }

    return engineRef.current;
  }, []);

  useEffect(() => {
    const cleanUpAudio = () => {
      recordingRunRef.current += 1;
      recorderRef.current?.close();
      recorderRef.current = null;

      const engine = engineRef.current;
      engineRef.current = null;
      if (engine) {
        void engine.dispose();
      }
    };

    window.addEventListener("pagehide", cleanUpAudio);

    return () => {
      window.removeEventListener("pagehide", cleanUpAudio);
      cleanUpAudio();
    };
  }, []);

  useEffect(() => {
    if (inputStatus !== "ready" || hasRecording) {
      return;
    }

    const meterTimer = window.setInterval(() => {
      const recorder = recorderRef.current;
      const nextLevel = recorder?.getLevelDb();
      if (typeof nextLevel !== "number") {
        return;
      }

      setInputLevelDb(nextLevel);
      if (captureStatus === "recording") {
        const nextPeak = recorder?.getPeakLevelDb();
        recordingPeakRef.current = Math.max(
          recordingPeakRef.current,
          typeof nextPeak === "number" ? nextPeak : nextLevel,
        );
      }
    }, 60);

    return () => window.clearInterval(meterTimer);
  }, [captureStatus, hasRecording, inputStatus]);

  useEffect(() => {
    pedalsRef.current = pedals;
    engineRef.current?.setPedals(pedals);
  }, [pedals]);

  useEffect(() => {
    engineRef.current?.setCompare(compareMode);
  }, [compareMode]);

  useEffect(() => {
    engineRef.current?.setAutoMatch(autoMatch);
  }, [autoMatch]);

  useEffect(() => {
    engineRef.current?.setMasterDb(masterDb);
  }, [masterDb]);

  useEffect(() => {
    engineRef.current?.setLoop(loopEnabled);
  }, [loopEnabled]);


  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    let animationFrame = 0;

    const updatePosition = () => {
      const engine = engineRef.current;
      if (!engine) {
        setIsPlaying(false);
        return;
      }

      setPlaybackPosition(engine.getPosition());

      if (engine.getIsPlaying()) {
        animationFrame = window.requestAnimationFrame(updatePosition);
      } else {
        setIsPlaying(false);
      }
    };

    animationFrame = window.requestAnimationFrame(updatePosition);

    return () => window.cancelAnimationFrame(animationFrame);
  }, [isPlaying]);

  const refreshDevices = useCallback(
    async (recorder: InputRecorder, preferredDeviceId = "") => {
      const nextDevices = (await recorder.listDevices()).filter(
        (device) => device.kind === "audioinput",
      );

      if (nextDevices.length === 0) {
        recorder.close();
        throw new DOMException(
          "No audio input device",
          "DevicesNotFoundError",
        );
      }

      const preferredDevice =
        nextDevices.find(
          (device) => device.deviceId === preferredDeviceId,
        ) ?? nextDevices[0];

      setDevices(nextDevices);
      setSelectedDeviceId(preferredDevice.deviceId);
    },
    [],
  );

  const handleConnect = async () => {
    if (inputStatus === "opening") {
      return;
    }

    setErrorMessage(null);
    setTakeFeedback(null);
    setInputStatus("opening");

    try {
      const recorder = ensureRecorder();
      await recorder.open();
      await refreshDevices(recorder);
      setInputStatus("ready");
      setCaptureStatus("idle");
    } catch (error) {
      recorderRef.current?.close();
      setInputStatus("idle");
      setErrorMessage(getFriendlyAudioError(error, "connect"));
    }
  };

  const handleDeviceChange = async (deviceId: string) => {
    if (!deviceId || inputStatus !== "ready") {
      return;
    }

    const previousDeviceId = selectedDeviceId;
    setSelectedDeviceId(deviceId);
    setInputStatus("switching");
    setErrorMessage(null);

    try {
      await ensureRecorder().switchDevice(deviceId);
      setInputStatus("ready");
      setInputLevelDb(Number.NEGATIVE_INFINITY);
    } catch (error) {
      recorderRef.current?.close();
      setSelectedDeviceId(previousDeviceId);
      setInputStatus("idle");
      setInputLevelDb(Number.NEGATIVE_INFINITY);
      setErrorMessage(
        `${getFriendlyAudioError(error, "connect")} 다시 연결해 주세요.`,
      );
    }
  };

  const startRecording = async () => {
    if (inputStatus !== "ready" || captureStatus !== "idle") {
      return;
    }

    const runId = recordingRunRef.current + 1;
    recordingRunRef.current = runId;
    setErrorMessage(null);
    setTakeFeedback(null);
    setRecordingProgress(0);
    setRecordingRemainingMs(RECORDING_MS);
    recordingPeakRef.current = inputLevelDb;

    try {
      setCaptureStatus("countdown");
      for (let count = 3; count >= 1; count -= 1) {
        setCountdown(count);
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 1_000);
        });

        if (recordingRunRef.current !== runId) {
          return;
        }
      }

      setCaptureStatus("recording");
      const recordingBlob = await ensureRecorder().record(
        RECORDING_MS,
        (progress, remainingMs) => {
          if (recordingRunRef.current !== runId) {
            return;
          }

          setRecordingProgress(clamp(progress, 0, 1));
          setRecordingRemainingMs(Math.max(0, remainingMs));
        },
      );

      if (recordingRunRef.current !== runId) {
        return;
      }

      const engine = ensureEngine();
      const duration = await engine.loadRecording(recordingBlob);
      engine.setPedals(pedalsRef.current);
      engine.setCompare(compareMode);
      engine.setAutoMatch(autoMatch);
      engine.setMasterDb(masterDb);
      engine.setLoop(loopEnabled);

      setRecordingDuration(duration);
      setPlaybackPosition(0);
      setIsPlaying(false);
      setHasRecording(true);
      setCaptureStatus("complete");
      setInputStatus("idle");
      setRecordingProgress(1);
      setRecordingRemainingMs(0);

      if (recordingPeakRef.current >= -3) {
        setTakeFeedback(
          "입력이 조금 컸어요. 찌그러진 소리가 들리면 입력 게인을 낮추고 다시 녹음해 주세요.",
        );
      } else if (recordingPeakRef.current < -30) {
        setTakeFeedback(
          "입력이 조금 작았어요. 잡음이 많이 들리면 입력 게인을 올리고 다시 녹음해 주세요.",
        );
      } else {
        setTakeFeedback("좋은 크기로 녹음됐어요. 이제 Dry와 FX를 비교해 보세요.");
      }
    } catch (error) {
      if (recordingRunRef.current !== runId) {
        return;
      }

      recorderRef.current?.close();
      setInputStatus("idle");
      setCaptureStatus("idle");
      setErrorMessage(getFriendlyAudioError(error, "record"));
    }
  };

  const handleRerecord = async () => {
    if (inputStatus === "opening") {
      return;
    }

    engineRef.current?.stop();
    setIsPlaying(false);
    setPlaybackPosition(0);
    setErrorMessage(null);
    setTakeFeedback(null);
    setInputStatus("opening");

    try {
      const recorder = ensureRecorder();
      await recorder.open(selectedDeviceId || undefined);
      await refreshDevices(recorder, selectedDeviceId);
      setHasRecording(false);
      setCaptureStatus("idle");
      setInputStatus("ready");
      setInputLevelDb(Number.NEGATIVE_INFINITY);
    } catch (error) {
      recorderRef.current?.close();
      setInputStatus("idle");
      setErrorMessage(getFriendlyAudioError(error, "connect"));
    }
  };

  const handlePlayPause = async () => {
    const engine = engineRef.current;
    if (!engine || !hasRecording || inputStatus !== "idle") {
      return;
    }

    if (engine.getIsPlaying()) {
      engine.pause();
      setPlaybackPosition(engine.getPosition());
      setIsPlaying(false);
      return;
    }

    if (playbackBusyRef.current) {
      return;
    }

    playbackBusyRef.current = true;
    setIsPlaybackStarting(true);
    setErrorMessage(null);

    try {
      await engine.play();
      setIsPlaying(engine.getIsPlaying());
    } catch {
      setIsPlaying(false);
      setErrorMessage(
        "재생을 시작하지 못했어요. 잠시 뒤 재생 버튼을 다시 눌러 주세요.",
      );
    } finally {
      playbackBusyRef.current = false;
      setIsPlaybackStarting(false);
    }
  };

  const handleRestart = () => {
    engineRef.current?.stop();
    setIsPlaying(false);
    setPlaybackPosition(0);
  };

  const handleSeek = (seconds: number) => {
    const safePosition = clamp(seconds, 0, recordingDuration);
    engineRef.current?.seek(safePosition);
    setPlaybackPosition(safePosition);
    setIsPlaying(engineRef.current?.getIsPlaying() ?? false);
  };

  const chooseCompareMode = (mode: CompareMode) => {
    setCompareMode(mode);
  };

  const addPedal = (type: PedalType, targetIndex?: number) => {
    if (pedals.some((pedal) => pedal.type === type)) {
      setSelectedPedalType(type);
      setBoardMessage(
        `${PEDAL_DEFINITIONS[type].name}은 이미 보드에 있어요.`,
      );
      return;
    }

    setPedals((currentPedals) => {
      const nextPedals = [...currentPedals];
      const insertAt =
        typeof targetIndex === "number"
          ? clamp(targetIndex, 0, nextPedals.length)
          : nextPedals.length;
      nextPedals.splice(insertAt, 0, createDefaultPedal(type));
      return nextPedals;
    });
    setSelectedPedalType(type);
    setCompareMode("fx");
    setBoardMessage(
      `${PEDAL_DEFINITIONS[type].name}을 보드에 추가했어요.`,
    );
  };

  const removePedal = (type: PedalType) => {
    setPedals((currentPedals) =>
      currentPedals.filter((pedal) => pedal.type !== type),
    );
    setBoardMessage(`${PEDAL_DEFINITIONS[type].name}을 보드에서 뺐어요.`);
  };

  const togglePedal = (type: PedalType) => {
    const currentPedal = pedals.find((pedal) => pedal.type === type);
    if (!currentPedal) {
      return;
    }

    setPedals((currentPedals) =>
      currentPedals.map((pedal) =>
        pedal.type === type
          ? { ...pedal, enabled: !pedal.enabled }
          : pedal,
      ),
    );
    setBoardMessage(
      `${PEDAL_DEFINITIONS[type].name}을 ${
        currentPedal.enabled ? "바이패스했어요." : "켰어요."
      }`,
    );
  };

  const updatePedalParameter = (
    type: PedalType,
    parameterKey: string,
    value: number,
  ) => {
    setPedals((currentPedals) =>
      currentPedals.map((pedal) =>
        pedal.type === type
          ? {
              ...pedal,
              params: {
                ...pedal.params,
                [parameterKey]: value,
              },
            }
          : pedal,
      ),
    );
  };

  const movePedal = (type: PedalType, targetIndex: number) => {
    setPedals((currentPedals) => {
      const fromIndex = currentPedals.findIndex(
        (pedal) => pedal.type === type,
      );
      if (fromIndex < 0) {
        return currentPedals;
      }

      const nextPedals = [...currentPedals];
      const [movingPedal] = nextPedals.splice(fromIndex, 1);
      const adjustedTarget =
        fromIndex < targetIndex ? targetIndex - 1 : targetIndex;
      nextPedals.splice(
        clamp(adjustedTarget, 0, nextPedals.length),
        0,
        movingPedal,
      );
      return nextPedals;
    });
    setBoardMessage(
      `${PEDAL_DEFINITIONS[type].name}의 연결 순서를 바꿨어요.`,
    );
  };

  const movePedalBy = (type: PedalType, direction: -1 | 1) => {
    const currentIndex = pedals.findIndex((pedal) => pedal.type === type);
    const nextIndex = currentIndex + direction;
    if (
      currentIndex < 0 ||
      nextIndex < 0 ||
      nextIndex >= pedals.length
    ) {
      return;
    }

    setPedals((currentPedals) => {
      const nextPedals = [...currentPedals];
      [nextPedals[currentIndex], nextPedals[nextIndex]] = [
        nextPedals[nextIndex],
        nextPedals[currentIndex],
      ];
      return nextPedals;
    });
    setBoardMessage(
      `${PEDAL_DEFINITIONS[type].name}을 ${
        direction < 0 ? "왼쪽" : "오른쪽"
      }으로 옮겼어요.`,
    );
  };

  const resetRecommendedChain = () => {
    setPedals(
      PEDAL_TYPES.map((type) => ({
        ...createDefaultPedal(type),
        enabled: false,
      })),
    );
    setSelectedPedalType("overdrive");
    setCompareMode("fx");
    setBoardMessage(
      "추천 6개 체인을 채웠어요. 전체를 끈 상태에서 하나씩 켜며 비교해 보세요.",
    );
  };

  const clearChain = () => {
    setPedals([]);
    setSelectedPedalType(null);
    setCompareMode("dry");
    setBoardMessage("페달보드를 모두 비웠어요.");
  };

  const beginDrag = (
    event: DragEvent<HTMLElement>,
    payload: DragPayload,
  ) => {
    dragPayloadRef.current = payload;
    setDraggingType(payload.type);
    event.dataTransfer.effectAllowed =
      payload.source === "library" ? "copy" : "move";
    event.dataTransfer.setData(
      "text/plain",
      `${payload.source}:${payload.type}`,
    );
  };

  const readDragPayload = (
    event: DragEvent<HTMLElement>,
  ): DragPayload | null => {
    if (dragPayloadRef.current) {
      return dragPayloadRef.current;
    }

    const [source, type] = event.dataTransfer
      .getData("text/plain")
      .split(":");

    if (
      (source === "library" || source === "board") &&
      PEDAL_TYPES.includes(type as PedalType)
    ) {
      return { source, type: type as PedalType };
    }

    return null;
  };

  const finishDrag = () => {
    dragPayloadRef.current = null;
    setDraggingType(null);
    setDragOverIndex(null);
  };

  const handleDrop = (
    event: DragEvent<HTMLElement>,
    targetIndex: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const payload = readDragPayload(event);
    if (!payload) {
      finishDrag();
      return;
    }

    if (payload.source === "library") {
      addPedal(payload.type, targetIndex);
    } else {
      movePedal(payload.type, targetIndex);
    }

    finishDrag();
  };

  const levelFeedback = getLevelFeedback(inputLevelDb);
  const selectedPedal =
    pedals.find((pedal) => pedal.type === selectedPedalType) ??
    pedals[0] ??
    null;
  const activeSelectedPedalType = selectedPedal?.type ?? null;
  const selectedDefinition = selectedPedal
    ? PEDAL_DEFINITIONS[selectedPedal.type]
    : null;
  return (
    <main className="tonechain-app">
      <section
        className="small-screen-notice"
        aria-labelledby="small-screen-title"
      >
        <span className="small-screen-icon" aria-hidden="true">
          ▰
        </span>
        <p className="eyebrow">PC 전용 첫 버전</p>
        <h1 id="small-screen-title">더 넓은 화면에서 열어 주세요</h1>
        <p>
          ToneChain은 지금 PC용으로 만들고 있어요. Windows의 Chrome이나
          Edge에서 다시 열어 주세요.
        </p>
      </section>

      <div className="desktop-experience">
        <header className="app-header">
          <div className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              ◉
            </span>
            <div>
              <p className="eyebrow">BUILD YOUR GUITAR TONE</p>
              <h1>ToneChain</h1>
              <p className="brand-description">
                내 기타 원음 뒤에 페달을 하나씩 연결하고, 달라진 소리를
                바로 들어보세요.
              </p>
            </div>
          </div>

          <div className="session-status" aria-label="현재 버전 안내">
            <span className="status-chip">PC MVP</span>
            <span className="status-chip is-safe">● 청력 안전 모드</span>
            <span className="status-chip">서버 저장 없음</span>
          </div>
        </header>

        {errorMessage ? (
          <div className="error-banner" role="alert">
            <span aria-hidden="true">!</span>
            <p>{errorMessage}</p>
            <button
              type="button"
              className="icon-button"
              onClick={() => setErrorMessage(null)}
              aria-label="오류 안내 닫기"
            >
              ×
            </button>
          </div>
        ) : null}

        <section
          className={`recording-panel${
            hasRecording ? " is-complete" : ""
          }`}
          aria-labelledby="recording-title"
        >
          <div className="panel-heading">
            <div>
              <p className="section-kicker">INPUT &amp; 8-SECOND TAKE</p>
              <h2 id="recording-title">기타 입력 · 8초 녹음</h2>
            </div>
            {hasRecording ? (
              <span className="recording-ready-badge">✓ 8초 녹음 완료</span>
            ) : null}
          </div>

          {!hasRecording && inputStatus === "idle" ? (
            <div className="permission-callout">
              <div className="permission-copy">
                <div>
                  <h3>기타 입력을 연결하세요</h3>
                  <p>인터페이스의 INST/Hi-Z에 기타를 꽂으면 입력 크기를 바로 확인할 수 있어요.</p>
                </div>
              </div>
              <button
                type="button"
                className="primary-button"
                onClick={handleConnect}
              >
                입력 연결
              </button>
            </div>
          ) : null}

          {!hasRecording && inputStatus === "opening" ? (
            <div className="permission-callout is-loading" role="status">
              <span className="loading-dot" aria-hidden="true">
                ●
              </span>
              <div>
                <h3>입력 장치를 여는 중이에요</h3>
                <p>브라우저가 물어보면 마이크 사용을 허용해 주세요.</p>
              </div>
            </div>
          ) : null}

          {!hasRecording &&
          (inputStatus === "ready" || inputStatus === "switching") ? (
            <div className="input-workbench">
              <div className="device-controls">
                <label htmlFor="audio-input-device">입력 장치</label>
                <select
                  id="audio-input-device"
                  className="device-select"
                  value={selectedDeviceId}
                  onChange={(event) =>
                    void handleDeviceChange(event.target.value)
                  }
                  disabled={
                    inputStatus === "switching" ||
                    captureStatus !== "idle"
                  }
                >
                  {devices.map((device, index) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {getDeviceName(device, index)}
                    </option>
                  ))}
                </select>
                <p className="field-help">
                  {inputStatus === "switching"
                    ? "입력 장치를 바꾸는 중이에요…"
                    : "기타가 꽂힌 입력을 골라 주세요."}
                </p>
              </div>

              <div
                className={`level-meter-group is-${levelFeedback.tone}`}
              >
                <div className="level-heading">
                  <label htmlFor="input-level-meter">입력 크기</label>
                  <output
                    id="input-level-readout"
                    className="level-readout"
                    htmlFor="input-level-meter"
                  >
                    {Number.isFinite(inputLevelDb)
                      ? `${inputLevelDb.toFixed(1)} dB`
                      : "-- dB"}
                  </output>
                </div>
                <meter
                  id="input-level-meter"
                  className="level-meter"
                  min={-60}
                  max={0}
                  low={-30}
                  high={-6}
                  optimum={-12}
                  value={
                    Number.isFinite(inputLevelDb)
                      ? clamp(inputLevelDb, -60, 0)
                      : -60
                  }
                  aria-describedby="input-level-help"
                />
                <div className="meter-scale" aria-hidden="true">
                  <span>-60</span>
                  <span>-30</span>
                  <span>-18</span>
                  <span>-6</span>
                  <span>0 dB</span>
                </div>
                <p id="input-level-help" className="level-feedback">
                  <strong>{levelFeedback.label}.</strong>{" "}
                  {levelFeedback.detail}
                </p>
              </div>

              <div className="record-controls">
                {captureStatus === "idle" ? (
                  <>
                    <button
                      type="button"
                      className="record-button"
                      onClick={() => void startRecording()}
                      disabled={inputStatus !== "ready"}
                    >
                      <span aria-hidden="true">●</span>
                      8초 녹음 시작
                    </button>
                    <p>누르면 3초 뒤에 녹음해요. 짧은 리프를 준비하세요.</p>
                  </>
                ) : null}

                {captureStatus === "countdown" ? (
                  <div className="countdown-display" role="status">
                    <span className="countdown-number">{countdown}</span>
                    <div>
                      <strong>곧 녹음해요</strong>
                      <p>손을 기타에 올리고 준비하세요.</p>
                    </div>
                  </div>
                ) : null}

                {captureStatus === "recording" ? (
                  <div className="record-progress" role="status">
                    <div className="record-progress-heading">
                      <strong>
                        <span aria-hidden="true">●</span> 녹음 중
                      </strong>
                      <span>
                        {(recordingRemainingMs / 1_000).toFixed(1)}초 남음
                      </span>
                    </div>
                    <progress
                      max={1}
                      value={recordingProgress}
                      aria-label="8초 녹음 진행률"
                    />
                    <p>평소처럼 연주하세요. 끝나면 입력을 바로 닫아요.</p>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {hasRecording ? (
            <div className="recording-summary">
              <p className="take-feedback">{takeFeedback}</p>
              <p className="memory-note">
                <span aria-hidden="true">▣</span>
                녹음은 이 브라우저 탭의 메모리에만 있어요. 새로고침하면
                사라집니다.
              </p>
            </div>
          ) : null}
        </section>

        <div className="workspace">
            <section
              className="transport-panel"
              aria-labelledby="transport-title"
            >
              <div className="transport-topline">
                <div>
                  <p className="section-kicker">PLAY &amp; FAIR COMPARE</p>
                  <h2 id="transport-title">재생 · Dry / FX</h2>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void handleRerecord()}
                  disabled={!hasRecording || inputStatus === "opening"}
                >
                  ↻ 재녹음
                </button>
              </div>

              <div className="transport-main">
                <div className="transport-controls" aria-label="재생 조작">
                  <button
                    type="button"
                    className="transport-button"
                    onClick={handleRestart}
                    disabled={!hasRecording || inputStatus !== "idle"}
                    aria-label="처음으로 돌아가기"
                  >
                    |◀
                  </button>
                  <button
                    type="button"
                    className="transport-button is-primary"
                    onClick={() => void handlePlayPause()}
                    disabled={!hasRecording || isPlaybackStarting || inputStatus !== "idle"}
                    aria-label={
                      isPlaying ? "재생 일시정지" : "기타 원음 재생"
                    }
                  >
                    {isPlaybackStarting
                      ? "…"
                      : isPlaying
                        ? "Ⅱ"
                        : "▶"}
                  </button>
                </div>

                <div className="timeline">
                  <div className="timeline-heading">
                    <span>GUITAR TAKE 01</span>
                    <span className="timeline-time">
                      {formatTime(playbackPosition)} /{" "}
                      {formatTime(recordingDuration)}
                    </span>
                  </div>
                  <input
                    className="timeline-range"
                    type="range"
                    min={0}
                    max={recordingDuration}
                    step={0.01}
                    value={clamp(
                      playbackPosition,
                      0,
                      recordingDuration,
                    )}
                    disabled={!hasRecording}
                    onChange={(event) =>
                      handleSeek(Number(event.target.value))
                    }
                    aria-label="재생 위치"
                  />
                  <label className="loop-toggle">
                    <input
                      type="checkbox"
                      checked={loopEnabled}
                      disabled={!hasRecording}
                      onChange={(event) =>
                        setLoopEnabled(event.target.checked)
                      }
                    />
                    <span aria-hidden="true">↻</span> 8초 반복 재생
                  </label>
                </div>

                <div className="comparison-control">
                  <span className="control-label">A/B 비교</span>
                  <div
                    className="comparison-toggle"
                    role="group"
                    aria-label="원음과 이펙터 소리 비교"
                  >
                    <button
                      type="button"
                      className={
                        compareMode === "dry" ? "is-selected" : ""
                      }
                      onClick={() => chooseCompareMode("dry")}
                      aria-pressed={compareMode === "dry"}
                    >
                      <strong>DRY</strong>
                      <span>기타 원음</span>
                    </button>
                    <button
                      type="button"
                      className={
                        compareMode === "fx" ? "is-selected" : ""
                      }
                      onClick={() => chooseCompareMode("fx")}
                      aria-pressed={compareMode === "fx"}
                    >
                      <strong>FX</strong>
                      <span>페달 적용</span>
                    </button>
                  </div>
                </div>

                <div className="master-control">
                  <div className="master-heading">
                    <label htmlFor="master-volume">Master</label>
                    <output htmlFor="master-volume">{masterDb} dB</output>
                  </div>
                  <input
                    id="master-volume"
                    type="range"
                    min={-30}
                    max={0}
                    step={1}
                    value={masterDb}
                    onChange={(event) =>
                      setMasterDb(Number(event.target.value))
                    }
                  />
                  <p>귀가 놀라지 않게 -18 dB에서 시작해요.</p>
                </div>
              </div>

              <div className="compare-safety-row">
                <label className="auto-match-toggle">
                  <input
                    type="checkbox"
                    checked={autoMatch}
                    onChange={(event) =>
                      setAutoMatch(event.target.checked)
                    }
                  />
                  <span>
                    <strong>자동 음량 맞춤</strong>
                    <small>
                      FX가 더 크다는 이유만으로 좋아 보이지 않게 맞춰요.
                    </small>
                  </span>
                </label>
                <p className="limiter-note">
                  <span aria-hidden="true">✓</span> 갑자기 큰 소리는 안전
                  장치가 막아줘요.
                </p>
              </div>
            </section>

            <section
              className="pedal-workspace"
              aria-labelledby="pedalboard-title"
            >
              <aside
                className="pedal-library"
                aria-labelledby="pedal-library-title"
              >
                <div className="panel-heading is-compact">
                  <div>
                    <p className="section-kicker">PEDAL LIBRARY</p>
                    <h2 id="pedal-library-title">페달 보관함</h2>
                  </div>
                </div>
                <p className="panel-help">
                  장비를 클릭하거나 보드로 끌어 놓으세요. 같은 장비는 한 번만 쓸 수 있어요.
                </p>
                <div className="library-category-grid">
                  {EFFECT_CATEGORY_DEFINITIONS.map((category) => {
                    const categoryTypes = PEDAL_TYPES.filter(
                      (type) => PEDAL_DEFINITIONS[type].category === category.id,
                    );
                    const headingId = `library-category-${category.id}`;

                    return (
                      <section
                        key={category.id}
                        className={`library-category is-${category.id}`}
                        aria-labelledby={headingId}
                      >
                        <header className="library-category-heading">
                          <h3 id={headingId}>{category.name}</h3>
                          <p>{category.description}</p>
                        </header>
                        <div className="library-category-pedals">
                          {categoryTypes.map((type) => {
                            const definition = PEDAL_DEFINITIONS[type];
                            const isInstalled = pedals.some(
                              (pedal) => pedal.type === type,
                            );

                            return (
                              <button
                                key={type}
                                type="button"
                                className={`library-pedal${
                                  isInstalled ? " is-installed" : ""
                                }${
                                  draggingType === type ? " is-dragging" : ""
                                }`}
                                style={
                                  {
                                    "--pedal-color": definition.color,
                                  } as PedalColorStyle
                                }
                                onClick={() => addPedal(type)}
                                draggable={!isInstalled}
                                onDragStart={(event) =>
                                  beginDrag(event, {
                                    source: "library",
                                    type,
                                  })
                                }
                                onDragEnd={finishDrag}
                                disabled={isInstalled}
                              >
                                <span className="library-pedal-color" />
                                <span className="library-pedal-copy">
                                  <strong>{definition.name}</strong>
                                  <small>
                                    {isInstalled ? "보드에 있음" : "클릭해 추가"}
                                  </small>
                                </span>
                                <span
                                  className="library-pedal-action"
                                  aria-hidden="true"
                                >
                                  {isInstalled ? "✓" : "+"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>

                <p className="library-future-note">
                  <span aria-hidden="true">ⓘ</span>
                  사용자 이펙터 불러오기는 다음 버전에서 안전한 파일만 지원할 예정이에요.
                </p>
                <div className="library-actions">
                  <button
                    type="button"
                    className="recommended-reset-button"
                    onClick={resetRecommendedChain}
                  >
                    ★ 추천 6개 채우기
                  </button>
                  <button
                    type="button"
                    className="clear-chain-button"
                    onClick={clearChain}
                    disabled={pedals.length === 0}
                  >
                    전체 비우기
                  </button>
                </div>
              </aside>

              <div
                className="pedalboard-panel"
                aria-labelledby="pedalboard-title"
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect =
                    dragPayloadRef.current?.source === "library"
                      ? "copy"
                      : "move";
                  setDragOverIndex(pedals.length);
                }}
                onDrop={(event) => handleDrop(event, pedals.length)}
              >
                <div className="panel-heading is-compact">
                  <div>
                    <p className="section-kicker">SIGNAL FLOWS LEFT → RIGHT</p>
                    <h2 id="pedalboard-title">내 페달보드</h2>
                  </div>
                  <span className="pedal-count">{pedals.length} / 6</span>
                </div>

                <div className="signal-labels" aria-hidden="true">
                  <span>GUITAR IN</span>
                  <span>OUTPUT</span>
                </div>

                <ol
                  className={`pedal-chain-list${
                    dragOverIndex === pedals.length
                      ? " has-end-drop-target"
                      : ""
                  }`}
                  aria-label="현재 이펙터 연결 순서"
                >
                  {pedals.length === 0 ? (
                    <li className="empty-board">
                      <span className="empty-board-icon" aria-hidden="true">
                        +
                      </span>
                      <strong>아직 연결된 페달이 없어요</strong>
                      <p>
                        왼쪽 보관함에서 첫 페달을 클릭하거나 여기로 끌어
                        놓으세요.
                      </p>
                    </li>
                  ) : null}

                  {pedals.map((pedal, index) => {
                    const definition = PEDAL_DEFINITIONS[pedal.type];
                    const isSelected =
                      activeSelectedPedalType === pedal.type;

                    return (
                      <li
                        key={pedal.type}
                        className={`pedal-chain-item${
                          dragOverIndex === index
                            ? " is-drop-target"
                            : ""
                        }`}
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setDragOverIndex(index);
                        }}
                        onDrop={(event) => handleDrop(event, index)}
                      >
                        {index > 0 ? (
                          <span
                            className="signal-arrow"
                            aria-hidden="true"
                          >
                            →
                          </span>
                        ) : null}
                        <article
                          className={`pedal-card${
                            isSelected ? " is-selected" : ""
                          }${pedal.enabled ? "" : " is-bypassed"}${
                            draggingType === pedal.type
                              ? " is-dragging"
                              : ""
                          }`}
                          style={
                            {
                              "--pedal-color": definition.color,
                            } as PedalColorStyle
                          }
                          draggable
                          onDragStart={(event) =>
                            beginDrag(event, {
                              source: "board",
                              type: pedal.type,
                            })
                          }
                          onDragEnd={finishDrag}
                        >
                          <div className="pedal-drag-handle">
                            <span aria-hidden="true">⋮⋮</span> 드래그
                          </div>
                          <button
                            type="button"
                            className="pedal-card-main"
                            onClick={() =>
                              setSelectedPedalType(pedal.type)
                            }
                            aria-pressed={isSelected}
                          >
                            <span className="pedal-status-light" />
                            <span className="pedal-name">
                              {definition.name}
                            </span>
                            <span className="pedal-state">
                              {pedal.enabled ? "ON" : "BYPASS"}
                            </span>
                          </button>

                          <div
                            className="pedal-mini-knobs"
                            aria-hidden="true"
                          >
                            {definition.knobs.slice(0, 3).map((knob) => (
                              <span key={knob.key}>
                                <i />
                                <small>{knob.name}</small>
                              </span>
                            ))}
                          </div>

                          <button
                            type="button"
                            className="footswitch"
                            onClick={() => togglePedal(pedal.type)}
                            aria-pressed={pedal.enabled}
                            aria-label={`${definition.name} ${
                              pedal.enabled ? "바이패스" : "켜기"
                            }`}
                          >
                            <span aria-hidden="true">●</span>
                            {pedal.enabled ? "켜짐" : "꺼짐"}
                          </button>

                          <div
                            className="pedal-controls"
                            aria-label={`${definition.name} 순서와 삭제`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                movePedalBy(pedal.type, -1)
                              }
                              disabled={index === 0}
                              aria-label={`${definition.name} 왼쪽으로 이동`}
                            >
                              ←
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                movePedalBy(pedal.type, 1)
                              }
                              disabled={index === pedals.length - 1}
                              aria-label={`${definition.name} 오른쪽으로 이동`}
                            >
                              →
                            </button>
                            <button
                              type="button"
                              className="remove-pedal-button"
                              onClick={() => removePedal(pedal.type)}
                              aria-label={`${definition.name} 보드에서 삭제`}
                            >
                              ×
                            </button>
                          </div>
                        </article>
                      </li>
                    );
                  })}
                </ol>

                <p className="sr-only" aria-live="polite">
                  {boardMessage}
                </p>
              </div>

              <aside
                className="pedal-inspector"
                aria-labelledby="pedal-inspector-title"
              >
                {selectedPedal && selectedDefinition ? (
                  <>
                    <div
                      className="inspector-heading"
                      style={
                        {
                          "--pedal-color": selectedDefinition.color,
                        } as PedalColorStyle
                      }
                    >
                      <span className="inspector-color" />
                      <div>
                        <p className="section-kicker">SELECTED PEDAL</p>
                        <h2 id="pedal-inspector-title">
                          {selectedDefinition.name}
                        </h2>
                      </div>
                      <span
                        className={`inspector-state${
                          selectedPedal.enabled
                            ? " is-on"
                            : " is-bypassed"
                        }`}
                      >
                        {selectedPedal.enabled ? "ON" : "BYPASS"}
                      </span>
                    </div>

                    <div className="inspector-section">
                      <h3>어떻게 변해요?</h3>
                      <p>{selectedDefinition.description}</p>
                    </div>

                    <div className="inspector-section listen-section">
                      <h3>
                        <span aria-hidden="true">◎</span> 이 부분을
                        들어보세요
                      </h3>
                      <p>{selectedDefinition.listenFor}</p>
                    </div>

                    <div className="inspector-section">
                      <h3>노브 조절</h3>
                      <div className="knob-grid">
                        {selectedDefinition.knobs.map((knob) => {
                          const controlId = `${selectedPedal.type}-${knob.key}`;
                          const value =
                            selectedPedal.params[knob.key] ??
                            knob.defaultValue;

                          return (
                            <div className="knob-control" key={knob.key}>
                              <div className="knob-heading">
                                <label htmlFor={controlId}>
                                  {knob.name}
                                </label>
                                <output
                                  className="knob-value"
                                  htmlFor={controlId}
                                >
                                  {formatKnobValue(value, knob.unit)}
                                </output>
                              </div>
                              <input
                                id={controlId}
                                type="range"
                                min={knob.min}
                                max={knob.max}
                                step={knob.step}
                                value={value}
                                onChange={(event) =>
                                  updatePedalParameter(
                                    selectedPedal.type,
                                    knob.key,
                                    Number(event.target.value),
                                  )
                                }
                                aria-describedby={`${controlId}-help`}
                              />
                              <p
                                id={`${controlId}-help`}
                                className="knob-help"
                              >
                                {knob.description}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {selectedPedal.type === "amp" || selectedPedal.type === "cabinet" ? (
                      <p className="model-note">
                        Amp와 Cabinet은 특정 회사 제품을 복제한 것이 아니라,
                        소리 변화를 배우기 위한 간단한 모델이에요.
                      </p>
                    ) : null}
                  </>
                ) : (
                  <div className="inspector-empty">
                    <span aria-hidden="true">?</span>
                    <p className="section-kicker">PEDAL GUIDE</p>
                    <h2 id="pedal-inspector-title">
                      페달을 고르면 설명이 나와요
                    </h2>
                    <p>
                      보드에 페달을 추가한 뒤 클릭해 보세요. 어떤 소리가
                      바뀌는지 쉬운 말로 알려드릴게요.
                    </p>
                  </div>
                )}
              </aside>
            </section>
        </div>

        <footer className="app-footer">
          <p>
            ToneChain은 기타 톤을 배우기 위한 도구예요. 실제 제품과 완전히
            같은 소리를 약속하지 않아요.
          </p>
          <span>Chrome · Edge · Windows</span>
        </footer>
      </div>
    </main>
  );
}
