"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  type PedalType,
  type PresetCompareSide,
  EFFECT_CATEGORY_DEFINITIONS,
  PEDAL_DEFINITIONS,
  PEDAL_TYPES,
  createRecordingWavFilename,
  createDefaultPedal,
  InputRecorder,
  ToneChainAudioEngine,
} from "../lib/tonechain-audio";
import {
  PEDALBOARD_SLOT_COUNT,
  getPedalAtSlot,
  moveOrSwapPedal,
  pedalsInSignalOrder,
  placePedalInSlot,
  removePedalFromLayout,
  type SlottedPedal,
} from "../lib/pedalboard-layout";
import {
  arePresetPedalsEqual,
  clonePresetPedals,
  diffPresetPedals,
  type PresetComparisonChange,
} from "../lib/preset-comparison";
import {
  commitParameterDraft,
  formatParameterDraft,
  stepParameterValue,
} from "../lib/parameter-input";
import { runPresetGraphTransition } from "../lib/preset-transition";
import {
  getProductParameterLabel,
  getProductPresentation,
} from "../lib/product-presentation";
import comparisonStyles from "../preset-comparison.module.css";

type InputStatus = "idle" | "opening" | "ready" | "switching";
type CaptureStatus = "idle" | "countdown" | "recording" | "complete";
type CompareMode = "dry" | "fx";
type ActiveDrawer = "library" | "inspector" | "presetCompare" | null;
type DragPayload = {
  source: "library" | "board";
  type: PedalType;
};

type PresetComparisonEntry = {
  pedals: SlottedPedal[];
  compareMode: CompareMode;
  autoMatch: boolean;
};

type PedalColorStyle = CSSProperties & {
  "--pedal-color": string;
};

type RotaryStyle = CSSProperties & {
  "--knob-rotation": string;
};

type RotaryKnobProps = {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  description: string;
  onChange: (value: number) => void;
  compact?: boolean;
};

type PrecisionParameterControlProps = Omit<
  RotaryKnobProps,
  "compact"
> & {
  disabled: boolean;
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

function getProductDisplayName(type: PedalType) {
  return getProductPresentation(type).displayName;
}

function getKnobRotation(value: number, min: number, max: number) {
  const valueRange = Math.max(max - min, Number.EPSILON);
  const progress = clamp((value - min) / valueRange, 0, 1);
  return -135 + progress * 270;
}

function describePresetChange(change: PresetComparisonChange) {
  const definition = PEDAL_DEFINITIONS[change.type];
  const productName = getProductDisplayName(change.type);
  const slot = (slotIndex: number) => `${slotIndex + 1}번 슬롯`;

  switch (change.kind) {
    case "added":
      return `${productName} 추가 · ${slot(change.slotIndex)}`;
    case "removed":
      return `${productName} 제거 · ${slot(change.slotIndex)}`;
    case "moved":
      return `${productName} 이동 · ${slot(change.fromSlotIndex)} → ${slot(change.toSlotIndex)}`;
    case "bypass":
      return `${productName} · ${change.beforeEnabled ? "켜짐" : "바이패스"} → ${change.afterEnabled ? "켜짐" : "바이패스"}`;
    case "parameter": {
      const knob = definition.knobs.find(
        (candidate) => candidate.key === change.parameterKey,
      );
      const label = getProductParameterLabel(change.type, change.parameterKey);
      const unit = knob?.unit ?? "";
      const before =
        change.beforeValue === undefined
          ? "없음"
          : formatKnobValue(change.beforeValue, unit);
      const after =
        change.afterValue === undefined
          ? "없음"
          : formatKnobValue(change.afterValue, unit);
      return `${productName} ${label} · ${before} → ${after}`;
    }
  }
}

function snapshotSummary(snapshot: readonly SlottedPedal[] | null) {
  if (!snapshot) {
    return "아직 저장하지 않음";
  }

  const enabledCount = snapshot.filter((pedal) => pedal.enabled).length;
  return `${snapshot.length}개 장비 · ${enabledCount}개 활성`;
}

function roundKnobValue(
  value: number,
  min: number,
  max: number,
  step: number,
  anchor = min,
) {
  return stepParameterValue(value, min, max, step, anchor);
}

function RotaryKnob({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  description,
  onChange,
  compact = false,
}: RotaryKnobProps) {
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startValue: number;
  } | null>(null);
  const valueRange = Math.max(max - min, step);
  const progress = clamp((value - min) / valueRange, 0, 1);
  const rotation = -135 + progress * 270;
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startValue: value,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const travel = (drag.startY - event.clientY) / 150;
    onChange(
      roundKnobValue(
        drag.startValue + travel * valueRange,
        min,
        max,
        step,
        drag.startValue,
      ),
    );
  };

  const finishPointerDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) {
      return;
    }

    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let nextValue: number | null = null;

    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      nextValue = value + step;
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      nextValue = value - step;
    } else if (event.key === "Home") {
      nextValue = min;
    } else if (event.key === "End") {
      nextValue = max;
    }

    if (nextValue === null) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const anchor =
      event.key === "Home" ? min : event.key === "End" ? max : value;
    onChange(roundKnobValue(nextValue, min, max, step, anchor));
  };

  return (
    <div className={`rotary-control${compact ? " is-compact" : ""}`}>
      <span id={labelId} className="rotary-label">
        {label}
      </span>
      <div
        id={id}
        className="rotary-knob"
        role="slider"
        tabIndex={0}
        draggable={false}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={formatKnobValue(value, unit)}
        title={`${label}: ${description}`}
        style={{ "--knob-rotation": `${rotation}deg` } as RotaryStyle}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerDrag}
        onPointerCancel={finishPointerDrag}
        onLostPointerCapture={() => {
          dragRef.current = null;
        }}
        onKeyDown={handleKeyDown}
        onClick={(event) => event.stopPropagation()}
        onDragStart={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <span className="rotary-knob-indicator" aria-hidden="true" />
      </div>
      <output className="rotary-value" htmlFor={id}>
        {formatKnobValue(value, unit)}
      </output>
      <span id={descriptionId} className="sr-only">
        {description}
      </span>
    </div>
  );
}

function PrecisionParameterControl({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  description,
  onChange,
  disabled,
}: PrecisionParameterControlProps) {
  const editingRef = useRef(false);
  const cancelBlurCommitRef = useRef(false);
  const [draft, setDraft] = useState(() =>
    formatParameterDraft(value, step),
  );
  const [hasError, setHasError] = useState(false);
  const rangeId = `${id}-range`;
  const numberId = `${id}-number`;
  const descriptionId = `${id}-description`;
  const errorId = `${id}-error`;

  useEffect(() => {
    if (editingRef.current) {
      return;
    }

    setDraft(formatParameterDraft(value, step));
    setHasError(false);
  }, [step, value]);

  const commitDraft = () => {
    const result = commitParameterDraft(
      draft,
      value,
      min,
      max,
      step,
    );

    if (!result.ok) {
      setDraft(formatParameterDraft(value, step));
      setHasError(true);
      return;
    }

    setDraft(formatParameterDraft(result.value, step));
    setHasError(false);
    onChange(result.value);
  };

  const nudgeDraft = (direction: -1 | 1) => {
    const current = commitParameterDraft(
      draft,
      value,
      min,
      max,
      step,
    );
    const next = commitParameterDraft(
      String(current.value + direction * step),
      value,
      min,
      max,
      step,
    );

    setDraft(formatParameterDraft(next.value, step));
    setHasError(false);
    onChange(next.value);
  };

  return (
    <div className="parameter-control">
      <div className="parameter-control-heading">
        <label htmlFor={numberId}>{label}</label>
        <output htmlFor={`${rangeId} ${numberId}`}>
          {formatKnobValue(value, unit)}
        </output>
      </div>
      <div className="parameter-control-row">
        <input
          id={rangeId}
          className="parameter-range"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={`${label} 슬라이더`}
          aria-describedby={descriptionId}
          onChange={(event) => {
            const result = commitParameterDraft(
              event.target.value,
              value,
              min,
              max,
              step,
            );
            if (!result.ok) {
              return;
            }

            setDraft(formatParameterDraft(result.value, step));
            setHasError(false);
            onChange(result.value);
          }}
        />
        <div className="parameter-number-wrap">
          <input
            id={numberId}
            className="parameter-number-input"
            type="number"
            inputMode="decimal"
            min={min}
            max={max}
            step={step}
            value={draft}
            disabled={disabled}
            aria-invalid={hasError}
            aria-describedby={`${descriptionId}${
              hasError ? ` ${errorId}` : ""
            }`}
            onFocus={(event) => {
              editingRef.current = true;
              cancelBlurCommitRef.current = false;
              event.currentTarget.select();
            }}
            onChange={(event) => {
              setDraft(event.target.value);
              setHasError(false);
            }}
            onBlur={() => {
              editingRef.current = false;
              if (cancelBlurCommitRef.current) {
                cancelBlurCommitRef.current = false;
                return;
              }
              commitDraft();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitDraft();
                event.currentTarget.select();
                return;
              }

              if (event.key === "Escape") {
                cancelBlurCommitRef.current = true;
                setDraft(formatParameterDraft(value, step));
                setHasError(false);
                return;
              }

              if (event.key === "ArrowUp") {
                event.preventDefault();
                nudgeDraft(1);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                nudgeDraft(-1);
              }
            }}
          />
          <span className="parameter-unit" aria-hidden="true">
            {unit || "값"}
          </span>
        </div>
      </div>
      <span id={descriptionId} className="sr-only">
        {description}
      </span>
      {hasError ? (
        <p id={errorId} className="parameter-error" role="alert">
          {min}에서 {max} 사이의 숫자를 입력하세요.
        </p>
      ) : null}
    </div>
  );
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
  const pedalsRef = useRef<SlottedPedal[]>([]);
  const recordingRunRef = useRef(0);
  const recordingPeakRef = useRef(Number.NEGATIVE_INFINITY);
  const downloadObjectUrlsRef = useRef(new Set<string>());
  const playbackBusyRef = useRef(false);
  const dragPayloadRef = useRef<DragPayload | null>(null);
  const libraryToggleRef = useRef<HTMLButtonElement | null>(null);
  const inspectorTriggerRef = useRef<HTMLButtonElement | null>(null);
  const presetCompareTriggerRef = useRef<HTMLButtonElement | null>(null);
  const presetCompareEntryRef = useRef<PresetComparisonEntry | null>(null);
  const presetTransitionBusyRef = useRef(false);
  const pedalboardRef = useRef<HTMLOListElement | null>(null);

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
  const [recordingExportStatus, setRecordingExportStatus] =
    useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pedals, setPedals] = useState<SlottedPedal[]>([]);
  const [selectedPedalType, setSelectedPedalType] =
    useState<PedalType | null>(null);
  const [compareMode, setCompareMode] = useState<CompareMode>("dry");
  const [autoMatch, setAutoMatch] = useState(true);
  const [masterDb, setMasterDb] = useState(0);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPlaybackStarting, setIsPlaybackStarting] = useState(false);
  const [playbackPosition, setPlaybackPosition] = useState(0);

  const [pendingPedalType, setPendingPedalType] =
    useState<PedalType | null>(null);
  const [draggingType, setDraggingType] = useState<PedalType | null>(null);
  const [draggingSource, setDraggingSource] =
    useState<DragPayload["source"] | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [trashDropActive, setTrashDropActive] = useState(false);
  const [boardMessage, setBoardMessage] = useState(
    "페달보드는 비어 있어요.",
  );

  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);
  const [isPresetCompareMode, setIsPresetCompareMode] = useState(false);
  const [presetCompareReady, setPresetCompareReady] = useState(false);
  const [presetBefore, setPresetBefore] =
    useState<SlottedPedal[] | null>(null);
  const [presetAfter, setPresetAfter] =
    useState<SlottedPedal[] | null>(null);
  const [presetCompareSide, setPresetCompareSideState] =
    useState<PresetCompareSide>("a");
  const [presetCompareStatus, setPresetCompareStatus] = useState(
    "현재 체인을 A로 저장해 비교를 시작하세요.",
  );
  const [isPresetTransitioning, setIsPresetTransitioning] = useState(false);

  const isPresetCompareReady =
    isPresetCompareMode &&
    presetCompareReady &&
    presetBefore !== null &&
    presetAfter !== null;
  const presetDiff =
    presetBefore && presetAfter
      ? diffPresetPedals(presetBefore, presetAfter)
      : null;
  const isCurrentBoardDifferentFromBefore =
    presetBefore !== null && !arePresetPedalsEqual(presetBefore, pedals);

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

  const runSafePresetTransition = async (
    pendingStatus: string,
    failureStatus: string,
    operation: (engine: ToneChainAudioEngine) => void | Promise<void>,
  ) => {
    if (presetTransitionBusyRef.current) {
      return false;
    }

    presetTransitionBusyRef.current = true;
    setIsPresetTransitioning(true);
    setPresetCompareStatus(pendingStatus);

    try {
      const engine = ensureEngine();
      await runPresetGraphTransition(engine, masterDb, () =>
        operation(engine),
      );
      return true;
    } catch {
      setPresetCompareStatus(failureStatus);
      return false;
    } finally {
      presetTransitionBusyRef.current = false;
      setIsPresetTransitioning(false);
    }
  };

  useEffect(() => {
    const cleanUpAudio = () => {
      recordingRunRef.current += 1;
      recorderRef.current?.close();
      recorderRef.current = null;

      for (const objectUrl of downloadObjectUrlsRef.current) {
        URL.revokeObjectURL(objectUrl);
      }
      downloadObjectUrlsRef.current.clear();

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
    if (!activeDrawer) {
      return;
    }

    const handleDrawerEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      const closingDrawer = activeDrawer;
      setActiveDrawer(null);
      window.requestAnimationFrame(() => {
        if (closingDrawer === "library") {
          libraryToggleRef.current?.focus();
        } else if (closingDrawer === "inspector") {
          inspectorTriggerRef.current?.focus();
        } else {
          presetCompareTriggerRef.current?.focus();
        }
      });
    };

    window.addEventListener("keydown", handleDrawerEscape);
    return () => window.removeEventListener("keydown", handleDrawerEscape);
  }, [activeDrawer]);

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
    engineRef.current?.setPedals(pedalsInSignalOrder(pedals));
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
    setRecordingExportStatus(null);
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
      engine.setPedals(pedalsInSignalOrder(pedalsRef.current));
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

  const handleExportRecording = () => {
    const engine = engineRef.current;
    if (!hasRecording || !engine) {
      setErrorMessage("먼저 기타 소리를 녹음해 주세요.");
      return;
    }

    setErrorMessage(null);
    setRecordingExportStatus(null);

    let objectUrl: string | null = null;
    let downloadLink: HTMLAnchorElement | null = null;

    try {
      const filename = createRecordingWavFilename();
      const wavBlob = engine.exportRecordingWav();
      objectUrl = URL.createObjectURL(wavBlob);
      downloadObjectUrlsRef.current.add(objectUrl);

      downloadLink = document.createElement("a");
      downloadLink.href = objectUrl;
      downloadLink.download = filename;
      downloadLink.hidden = true;
      document.body.append(downloadLink);
      downloadLink.click();

      setRecordingExportStatus(
        `${filename} 다운로드를 시작했어요. 브라우저의 다운로드 목록에서 확인하세요.`,
      );
    } catch {
      if (objectUrl && downloadObjectUrlsRef.current.delete(objectUrl)) {
        URL.revokeObjectURL(objectUrl);
      }
      setErrorMessage(
        "녹음 파일 다운로드를 시작하지 못했어요. 브라우저 다운로드 권한을 확인하고 다시 시도해 주세요.",
      );
    } finally {
      downloadLink?.remove();

      if (objectUrl) {
        const scheduledObjectUrl = objectUrl;
        window.setTimeout(() => {
          if (
            downloadObjectUrlsRef.current.delete(scheduledObjectUrl)
          ) {
            URL.revokeObjectURL(scheduledObjectUrl);
          }
        }, 1_000);
      }
    }
  };

  const handleRerecord = async () => {
    if (
      inputStatus === "opening" ||
      isPresetCompareMode ||
      isPresetTransitioning
    ) {
      return;
    }

    engineRef.current?.stop();
    setIsPlaying(false);
    setPlaybackPosition(0);
    setErrorMessage(null);
    setTakeFeedback(null);
    setRecordingExportStatus(null);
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
    if (
      !engine ||
      !hasRecording ||
      inputStatus !== "idle" ||
      isPresetTransitioning
    ) {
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
    if (isPresetTransitioning) {
      return;
    }

    engineRef.current?.stop();
    setIsPlaying(false);
    setPlaybackPosition(0);
  };

  const handleSeek = (seconds: number) => {
    if (isPresetTransitioning) {
      return;
    }

    const safePosition = clamp(seconds, 0, recordingDuration);
    engineRef.current?.seek(safePosition);
    setPlaybackPosition(safePosition);
    setIsPlaying(engineRef.current?.getIsPlaying() ?? false);
  };

  const chooseCompareMode = (mode: CompareMode) => {
    if (isPresetCompareMode) {
      return;
    }

    setCompareMode(mode);
  };

  const choosePresetCompareSide = (side: PresetCompareSide) => {
    if (
      isPresetTransitioning ||
      !isPresetCompareReady ||
      !presetBefore ||
      !presetAfter
    ) {
      return;
    }

    engineRef.current?.setPresetCompareSide(side);
    setPresetCompareSideState(side);
    setPedals(
      clonePresetPedals(side === "a" ? presetBefore : presetAfter),
    );
    setSelectedPedalType(null);
    setPresetCompareStatus(
      side === "a" ? "A · Before를 듣고 있어요." : "B · After를 듣고 있어요.",
    );
  };

  const enterPresetComparison = async () => {
    if (!hasRecording || presetTransitionBusyRef.current) {
      return;
    }

    if (isPresetCompareMode) {
      setActiveDrawer((currentDrawer) =>
        currentDrawer === "presetCompare" ? null : "presetCompare",
      );
      return;
    }

    presetCompareEntryRef.current = {
      pedals: clonePresetPedals(pedals),
      compareMode,
      autoMatch,
    };
    setIsPresetCompareMode(true);
    setPresetCompareReady(false);
    setActiveDrawer("presetCompare");
    setPendingPedalType(null);
    setSelectedPedalType(null);
    setCompareMode("fx");
    setAutoMatch(true);

    const engine = engineRef.current;
    engine?.setCompare("fx");
    engine?.setAutoMatch(true);

    if (
      presetBefore &&
      presetAfter &&
      !arePresetPedalsEqual(presetBefore, presetAfter)
    ) {
      const transitioned = await runSafePresetTransition(
        "저장된 A/B 체인을 안전하게 준비하고 있어요…",
        "저장된 비교를 열지 못했어요. A와 B를 다시 저장해 주세요.",
        (transitionEngine) => {
          transitionEngine.startPresetComparison(
            pedalsInSignalOrder(presetBefore),
            pedalsInSignalOrder(presetAfter),
            presetCompareSide,
          );
        },
      );

      if (!transitioned) {
        return;
      }

      setPedals(
        clonePresetPedals(
          presetCompareSide === "a" ? presetBefore : presetAfter,
        ),
      );
      setPresetCompareReady(true);
      setPresetCompareStatus("저장해 둔 A/B 체인 비교를 다시 열었어요.");
      return;
    }

    setPresetCompareStatus(
      presetBefore
        ? "A가 저장되어 있어요. 보드를 바꾼 뒤 B로 저장하세요."
        : "현재 체인을 A로 저장해 비교를 시작하세요.",
    );
  };

  const capturePresetBefore = () => {
    if (presetTransitionBusyRef.current) {
      return;
    }

    const nextBefore = clonePresetPedals(pedals);
    setPresetBefore(nextBefore);
    setPresetAfter(null);
    setPresetCompareReady(false);
    setPresetCompareSideState("a");
    setPresetCompareStatus(
      "A · Before를 저장했어요. 보드를 원하는 대로 바꾼 뒤 B를 저장하세요.",
    );
  };

  const capturePresetAfter = async () => {
    if (presetTransitionBusyRef.current) {
      return;
    }

    if (!presetBefore) {
      setPresetCompareStatus("먼저 현재 체인을 A로 저장하세요.");
      return;
    }

    const nextAfter = clonePresetPedals(pedals);
    if (arePresetPedalsEqual(presetBefore, nextAfter)) {
      setPresetCompareStatus(
        "A와 B가 같아요. 장비, 순서, 바이패스 또는 노브를 바꿔 주세요.",
      );
      return;
    }

    const transitioned = await runSafePresetTransition(
      "출력을 낮추고 A/B 체인을 안전하게 준비하고 있어요…",
      "A/B 비교를 준비하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
      (engine) => {
        engine.setCompare("fx");
        engine.setAutoMatch(true);
        engine.startPresetComparison(
          pedalsInSignalOrder(presetBefore),
          pedalsInSignalOrder(nextAfter),
          "a",
        );
      },
    );

    if (!transitioned) {
      return;
    }

    setPresetAfter(nextAfter);
    setPresetCompareSideState("a");
    setPresetCompareReady(true);
    setPedals(clonePresetPedals(presetBefore));
    setSelectedPedalType(null);
    setPresetCompareStatus(
      "비교 준비가 끝났어요. 같은 재생 위치에서 A와 B를 전환해 보세요.",
    );
  };

  const editPresetAfter = async () => {
    if (presetTransitionBusyRef.current || !presetAfter) {
      return;
    }

    const editableAfter = clonePresetPedals(presetAfter);
    const transitioned = await runSafePresetTransition(
      "출력을 낮추고 B 편집 모드로 안전하게 전환하고 있어요…",
      "B 편집 모드로 전환하지 못했어요. 다시 시도해 주세요.",
      (engine) => {
        engine.stopPresetComparison(
          pedalsInSignalOrder(editableAfter),
        );
      },
    );

    if (!transitioned) {
      return;
    }

    setPedals(editableAfter);
    setPresetAfter(null);
    setPresetCompareReady(false);
    setPresetCompareSideState("b");
    setSelectedPedalType(null);
    setPresetCompareStatus(
      "B를 다시 편집할 수 있어요. 수정한 뒤 B로 다시 저장하세요.",
    );
  };

  const exitPresetComparison = async () => {
    if (presetTransitionBusyRef.current) {
      return;
    }

    const entry = presetCompareEntryRef.current;
    if (!entry) {
      setIsPresetCompareMode(false);
      setPresetCompareReady(false);
      setActiveDrawer(null);
      return;
    }

    const transitioned = await runSafePresetTransition(
      "출력을 낮추고 원래 워크벤치로 안전하게 돌아가고 있어요…",
      "비교 모드를 종료하지 못했어요. 다시 시도해 주세요.",
      (engine) => {
        engine.stopPresetComparison(
          pedalsInSignalOrder(entry.pedals),
        );
      },
    );

    if (!transitioned) {
      return;
    }

    setPedals(clonePresetPedals(entry.pedals));
    setCompareMode(entry.compareMode);
    setAutoMatch(entry.autoMatch);
    setSelectedPedalType(null);
    setPendingPedalType(null);
    setPresetCompareReady(false);
    setIsPresetCompareMode(false);
    setActiveDrawer(null);
    presetCompareEntryRef.current = null;
    window.requestAnimationFrame(() =>
      presetCompareTriggerRef.current?.focus(),
    );
  };

  const selectPedalForPlacement = (type: PedalType) => {
    if (pedals.some((pedal) => pedal.type === type)) {
      setSelectedPedalType(type);
      setPendingPedalType(null);
      setBoardMessage(
        `${getProductDisplayName(type)}은 이미 보드에 있어요.`,
      );
      return;
    }

    if (pendingPedalType === type) {
      setPendingPedalType(null);
      setBoardMessage("장비 선택을 취소했어요.");
      return;
    }

    setPendingPedalType(type);
    setActiveDrawer(null);
    window.requestAnimationFrame(() => {
      pedalboardRef.current
        ?.querySelector<HTMLButtonElement>(".empty-slot-button")
        ?.focus();
    });
    setBoardMessage(
      `${getProductDisplayName(type)} 선택됨. 원하는 빈 슬롯을 고르세요.`,
    );
  };

  const placePedal = (type: PedalType, slotIndex: number) => {
    if (pedals.some((pedal) => pedal.type === type)) {
      setSelectedPedalType(type);
      setPendingPedalType(null);
      setBoardMessage(
        `${getProductDisplayName(type)}은 이미 보드에 있어요.`,
      );
      return;
    }

    if (getPedalAtSlot(pedals, slotIndex)) {
      setBoardMessage(`${slotIndex + 1}번 슬롯은 이미 차 있어요.`);
      return;
    }

    setPedals((currentPedals) =>
      placePedalInSlot(
        currentPedals,
        createDefaultPedal(type),
        slotIndex,
      ),
    );
    setSelectedPedalType(type);
    setPendingPedalType(null);
    setActiveDrawer(null);
    setCompareMode("fx");
    setBoardMessage(
      `${getProductDisplayName(type)}을 ${slotIndex + 1}번 슬롯에 놓았어요.`,
    );
  };

  const handleEmptySlotClick = (slotIndex: number) => {
    if (!pendingPedalType) {
      setBoardMessage("보관함에서 장비를 먼저 고른 뒤 빈 슬롯을 눌러 주세요.");
      return;
    }

    placePedal(pendingPedalType, slotIndex);
  };

  const removePedal = (type: PedalType) => {
    const remainingPedals = pedals
      .filter((pedal) => pedal.type !== type)
      .sort((left, right) => left.slotIndex - right.slotIndex);
    setPedals((currentPedals) =>
      removePedalFromLayout(currentPedals, type),
    );
    if (selectedPedalType === type) {
      setSelectedPedalType(remainingPedals[0]?.type ?? null);
      if (activeDrawer === "inspector") {
        setActiveDrawer(null);
      }
    }
    setBoardMessage(`${getProductDisplayName(type)}을 보드에서 뺐어요.`);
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
      `${getProductDisplayName(type)}을 ${
        currentPedal.enabled ? "바이패스했어요." : "켰어요."
      }`,
    );
  };

  const openParameterTray = (
    type: PedalType,
    trigger: HTMLButtonElement,
  ) => {
    if (isPresetCompareReady || isPresetTransitioning) {
      return;
    }

    inspectorTriggerRef.current = trigger;
    setSelectedPedalType(type);
    setActiveDrawer("inspector");
    window.requestAnimationFrame(() => {
      const firstNumberInput = document.querySelector<HTMLInputElement>(
        "#pedal-inspector-drawer .parameter-number-input",
      );
      firstNumberInput?.focus();
      firstNumberInput?.select();
    });
  };

  const updatePedalParameter = (
    type: PedalType,
    parameterKey: string,
    value: number,
  ) => {
    if (isPresetCompareReady || isPresetTransitioning) {
      return;
    }
    if (presetTransitionBusyRef.current) {
      return;
    }

    const knobDefinition = PEDAL_DEFINITIONS[type].knobs.find(
      (knob) => knob.key === parameterKey,
    );
    if (!knobDefinition) {
      return;
    }

    const fineStep = knobDefinition.fineStep ?? knobDefinition.step;
    setPedals((currentPedals) => {
      let changed = false;
      const nextPedals = currentPedals.map((pedal) => {
        if (pedal.type !== type) {
          return pedal;
        }

        const currentValue =
          pedal.params[parameterKey] ?? knobDefinition.defaultValue;
        const normalized = commitParameterDraft(
          String(value),
          currentValue,
          knobDefinition.min,
          knobDefinition.max,
          fineStep,
        );
        if (!normalized.ok || Object.is(normalized.value, currentValue)) {
          return pedal;
        }

        changed = true;
        return {
          ...pedal,
          params: {
            ...pedal.params,
            [parameterKey]: normalized.value,
          },
        };
      });

      return changed ? nextPedals : currentPedals;
    });
  };

  const resetRecommendedChain = () => {
    setPedals(
      PEDAL_TYPES.map((type, slotIndex) => ({
        ...createDefaultPedal(type),
        enabled: false,
        slotIndex,
      })),
    );
    setSelectedPedalType("overdrive");
    setPendingPedalType(null);
    setActiveDrawer(null);
    setCompareMode("fx");
    setBoardMessage(
      "추천 6개 체인을 채웠어요. 전체를 끈 상태에서 하나씩 켜며 비교해 보세요.",
    );
  };

  const clearChain = () => {
    setPedals([]);
    setSelectedPedalType(null);
    setPendingPedalType(null);
    setCompareMode("dry");
    setBoardMessage("페달보드를 모두 비웠어요.");
  };

  const beginDrag = (
    event: DragEvent<HTMLElement>,
    payload: DragPayload,
  ) => {
    dragPayloadRef.current = payload;
    setDraggingType(payload.type);
    setDraggingSource(payload.source);
    setTrashDropActive(false);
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
    setDraggingSource(null);
    setDragOverSlot(null);
    setTrashDropActive(false);
  };

  const handleSlotDrop = (
    event: DragEvent<HTMLElement>,
    targetSlotIndex: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const payload = readDragPayload(event);
    if (!payload) {
      finishDrag();
      return;
    }

    const targetPedal = getPedalAtSlot(pedals, targetSlotIndex);

    if (payload.source === "library") {
      if (targetPedal) {
        setBoardMessage(`${targetSlotIndex + 1}번 슬롯은 이미 차 있어요.`);
      } else {
        placePedal(payload.type, targetSlotIndex);
      }
    } else {
      const movingPedal = pedals.find(
        (pedal) => pedal.type === payload.type,
      );
      if (movingPedal && movingPedal.slotIndex !== targetSlotIndex) {
        setPedals((currentPedals) =>
          moveOrSwapPedal(
            currentPedals,
            payload.type,
            targetSlotIndex,
          ),
        );
        setSelectedPedalType(payload.type);
        setPendingPedalType(null);
        setBoardMessage(
          targetPedal
            ? `${getProductDisplayName(payload.type)}과 ${getProductDisplayName(targetPedal.type)}의 자리를 바꿨어요.`
            : `${getProductDisplayName(payload.type)}을 ${targetSlotIndex + 1}번 슬롯으로 옮겼어요.`,
        );
      }
    }

    finishDrag();
  };

  const handleTrashDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const payload = readDragPayload(event);
    if (payload?.source === "board") {
      removePedal(payload.type);
    }
    finishDrag();
  };
  const levelFeedback = getLevelFeedback(inputLevelDb);
  const orderedPedals = [...pedals].sort(
    (left, right) => left.slotIndex - right.slotIndex,
  );
  const selectedPedal =
    pedals.find((pedal) => pedal.type === selectedPedalType) ??
    orderedPedals[0] ??
    null;
  const activeSelectedPedalType = selectedPedal?.type ?? null;
  const selectedDefinition = selectedPedal
    ? PEDAL_DEFINITIONS[selectedPedal.type]
    : null;
  const selectedProduct = selectedPedal
    ? getProductPresentation(selectedPedal.type)
    : null;
  return (
    <main className={`tonechain-app ${comparisonStyles.scope}`}>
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
              <p className="eyebrow">BOUTIQUE EVALUATION BENCH</p>
              <h1>ToneChain</h1>
              <p className="brand-description">
                같은 8초 Dry와 보정된 레벨로 톤 상품의 차이를 평가하세요.
              </p>
            </div>
          </div>

          <div className="session-status" aria-label="현재 버전 안내">
            <span className="status-chip">PC MVP</span>
            <span className="status-chip">서버 저장 없음</span>
            <span className="status-chip is-memory-only">
              앱 내 원음: 브라우저 메모리 · 새로고침 시 삭제
            </span>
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
          className={`recording-panel audio-dock${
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
                <label htmlFor="audio-input-device">INPUT DEVICE</label>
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
                  <label htmlFor="input-level-meter">INPUT LEVEL</label>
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
            </div>
          ) : null}
        </section>

        <div className="workspace">
            <section
              className={`transport-panel audio-dock${
                hasRecording ? " is-active" : ""
              }`}
              aria-labelledby="transport-title"
            >
              <div className="transport-topline">
                <div>
                  <p className="section-kicker">PLAY &amp; FAIR COMPARE</p>
                  <h2 id="transport-title">
                    {isPresetCompareReady
                      ? "재생 · 체인 프리셋 A/B"
                      : "재생 · Dry / FX"}
                  </h2>
                </div>
                <div className="transport-topline-actions">
                  <button
                    ref={presetCompareTriggerRef}
                    type="button"
                    className={`secondary-button preset-compare-trigger${
                      isPresetCompareMode ? " is-active" : ""
                    }`}
                    onClick={() => void enterPresetComparison()}
                    disabled={!hasRecording || isPresetTransitioning}
                    aria-pressed={isPresetCompareMode}
                    aria-expanded={activeDrawer === "presetCompare"}
                    aria-controls="preset-compare-drawer"
                  >
                    체인 프리셋 비교
                  </button>
                  <button
                    type="button"
                    className="secondary-button recording-export-button"
                    onClick={handleExportRecording}
                    disabled={!hasRecording}
                    aria-label="녹음한 8초 Dry 원음을 WAV 파일로 저장"
                    aria-describedby="recording-export-help"
                  >
                    <span aria-hidden="true">↓</span> Dry WAV 저장
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void handleRerecord()}
                    disabled={
                      !hasRecording ||
                      inputStatus === "opening" ||
                      isPresetCompareMode ||
                      isPresetTransitioning
                    }
                  >
                    ↻ 재녹음
                  </button>
                </div>
              </div>

              <p id="recording-export-help" className="recording-export-help">
                저장하면 Dry 원음 WAV가 브라우저 다운로드 위치에 남습니다.
                ToneChain은 녹음 파일을 서버로 전송하지 않습니다.
              </p>
              {recordingExportStatus ? (
                <p
                  className="recording-export-status"
                  role="status"
                  aria-live="polite"
                >
                  {recordingExportStatus}
                </p>
              ) : null}

              <div className="transport-main">
                <div className="transport-controls" aria-label="재생 조작">
                  <button
                    type="button"
                    className="transport-button"
                    onClick={handleRestart}
                    disabled={
                      !hasRecording ||
                      inputStatus !== "idle" ||
                      isPresetTransitioning
                    }
                    aria-label="처음으로 돌아가기"
                  >
                    |◀
                  </button>
                  <button
                    type="button"
                    className="transport-button is-primary"
                    onClick={() => void handlePlayPause()}
                    disabled={
                      !hasRecording ||
                      isPlaybackStarting ||
                      inputStatus !== "idle" ||
                      isPresetTransitioning
                    }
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
                    disabled={!hasRecording || isPresetTransitioning}
                    onChange={(event) =>
                      handleSeek(Number(event.target.value))
                    }
                    aria-label="재생 위치"
                  />
                  <label className="loop-toggle">
                    <input
                      type="checkbox"
                      checked={loopEnabled}
                      disabled={!hasRecording || isPresetTransitioning}
                      onChange={(event) =>
                        setLoopEnabled(event.target.checked)
                      }
                    />
                    <span aria-hidden="true">↻</span> 8-SECOND LOOP
                  </label>
                </div>

                <div className="comparison-control">
                  <span className="control-label">A/B COMPARE</span>
                  {isPresetCompareReady ? (
                    <div
                      className="comparison-toggle"
                      role="group"
                      aria-label="Before와 After 체인 프리셋 비교"
                    >
                      <button
                        type="button"
                        className={
                          presetCompareSide === "a" ? "is-selected" : ""
                        }
                        onClick={() => choosePresetCompareSide("a")}
                        disabled={isPresetTransitioning}
                        aria-pressed={presetCompareSide === "a"}
                      >
                        <strong>A</strong>
                        <span>Before</span>
                      </button>
                      <button
                        type="button"
                        className={
                          presetCompareSide === "b" ? "is-selected" : ""
                        }
                        onClick={() => choosePresetCompareSide("b")}
                        disabled={isPresetTransitioning}
                        aria-pressed={presetCompareSide === "b"}
                      >
                        <strong>B</strong>
                        <span>After</span>
                      </button>
                    </div>
                  ) : (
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
                        disabled={isPresetCompareMode}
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
                        disabled={isPresetCompareMode}
                        aria-pressed={compareMode === "fx"}
                      >
                        <strong>FX</strong>
                        <span>페달 적용</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="master-control">
                  <div className="master-heading">
                    <label htmlFor="master-volume">MASTER VOLUME</label>
                    <output htmlFor="master-volume">{masterDb} dB</output>
                  </div>
                  <input
                    id="master-volume"
                    type="range"
                    min={-60}
                    max={0}
                    step={1}
                    value={masterDb}
                    disabled={isPresetTransitioning}
                    aria-describedby="master-volume-help"
                    onChange={(event) =>
                      setMasterDb(Number(event.target.value))
                    }
                  />
                  <p id="master-volume-help">
                    기본 0 dB · 녹음된 Dry 레벨을 그대로 출력하고 Dry와 FX에
                    동일하게 적용합니다.
                  </p>
                </div>

                <details className="dock-settings">
                  <summary>COMPARE SETTINGS</summary>
                  <div className="dock-settings-body">
                    <div className="compare-settings-row">
                      <label className="auto-match-toggle">
                        <input
                          type="checkbox"
                          checked={autoMatch}
                          disabled={isPresetCompareMode}
                          onChange={(event) =>
                            setAutoMatch(event.target.checked)
                          }
                        />
                        <span>
                          <strong>AUTO LEVEL MATCH</strong>
                          <small>
                            {isPresetCompareMode
                              ? "체인 프리셋 비교 중에는 항상 켜져 있어요."
                              : "FX가 더 크다는 이유만으로 좋아 보이지 않게 맞춰요."}
                          </small>
                        </span>
                      </label>
                    </div>
                  </div>
                </details>
              </div>
            </section>

            <section
              className="pedal-workspace"
              aria-labelledby="pedalboard-title"
            >
              <button
                ref={libraryToggleRef}
                type="button"
                className={`library-drawer-toggle${
                  activeDrawer === "library" ? " is-open" : ""
                }`}
                onClick={() =>
                  setActiveDrawer((currentDrawer) =>
                    currentDrawer === "library" ? null : "library",
                  )
                }
                disabled={isPresetCompareReady || isPresetTransitioning}
                aria-expanded={activeDrawer === "library"}
                aria-controls="pedal-library-drawer"
              >
                <span aria-hidden="true">
                  {activeDrawer === "library" ? "‹" : "+"}
                </span>
                <strong>톤 상품 보관함</strong>
                <small>{pedals.length} / 6</small>
              </button>
              <aside
                id="pedal-library-drawer"
                className={`pedal-library overlay-drawer${
                  activeDrawer === "library" ? " is-open" : ""
                }`}
                aria-labelledby="pedal-library-title"
                aria-hidden={activeDrawer !== "library"}
                inert={activeDrawer !== "library"}
              >
                <button
                  type="button"
                  className="drawer-close-button"
                  onClick={() => {
                    setActiveDrawer(null);
                    window.requestAnimationFrame(() =>
                      libraryToggleRef.current?.focus(),
                    );
                  }}
                  aria-label="페달 보관함 닫기"
                >
                  ×
                </button>
                <div className="panel-heading is-compact">
                  <div>
                    <p className="section-kicker">PRODUCT LIBRARY</p>
                    <h2 id="pedal-library-title">톤 상품 보관함</h2>
                  </div>
                </div>
                <p className="panel-help">
                  검수된 데모 상품을 빈 슬롯에 놓아 동일한 Dry로 평가하세요.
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
                            const product = getProductPresentation(type);
                            const isInstalled = pedals.some(
                              (pedal) => pedal.type === type,
                            );

                            return (
                              <button
                                key={type}
                                type="button"
                                data-pedal-type={type}
                                data-product-template={product.templateId}
                                className={`library-pedal${
                                  isInstalled ? " is-installed" : ""
                                }${
                                  pendingPedalType === type ? " is-pending" : ""
                                }${
                                  draggingType === type ? " is-dragging" : ""
                                }`}
                                style={
                                  {
                                    "--pedal-color": definition.color,
                                  } as PedalColorStyle
                                }
                                onClick={() => selectPedalForPlacement(type)}
                                aria-pressed={pendingPedalType === type}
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
                                  <strong className="library-product-name">
                                    {product.displayName}
                                  </strong>
                                  <span className="library-product-meta">
                                    {product.sellerDisplayName} · {definition.name}
                                  </span>
                                  <small>
                                    {isInstalled
                                      ? "보드에 있음"
                                      : pendingPedalType === type
                                        ? "빈 슬롯 선택"
                                        : "클릭해 배치"}
                                  </small>
                                </span>
                                <span
                                  className="library-pedal-action"
                                  aria-hidden="true"
                                >
                                  {isInstalled
                                    ? "✓"
                                    : pendingPedalType === type
                                      ? "●"
                                      : "+"}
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
                  보관함에는 검수된 ToneChain 데모 상품만 표시됩니다.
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
                className={`pedalboard-panel${
                  isPresetCompareReady ? " is-locked" : ""
                }`}
                aria-labelledby="pedalboard-title"
                aria-disabled={
                  isPresetCompareReady || isPresetTransitioning
                }
                inert={isPresetCompareReady || isPresetTransitioning}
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
                  ref={pedalboardRef}
                  className="pedal-slot-grid"
                  aria-label="왼쪽에서 오른쪽으로 이어지는 6칸 이펙터 보드"
                >
                  {Array.from(
                    { length: PEDALBOARD_SLOT_COUNT },
                    (_, slotIndex) => {
                      const pedal = getPedalAtSlot(pedals, slotIndex);
                      const definition = pedal
                        ? PEDAL_DEFINITIONS[pedal.type]
                        : null;
                      const product = pedal
                        ? getProductPresentation(pedal.type)
                        : null;
                      const boardKnobs =
                        definition && product
                          ? definition.knobs.filter((knob) =>
                              product.boardKnobKeys.includes(knob.key),
                            )
                          : [];
                      const isSelected = pedal
                        ? activeSelectedPedalType === pedal.type
                        : false;

                      return (
                        <li
                          key={slotIndex}
                          className={`pedal-slot${
                            pedal ? " has-pedal" : ""
                          }${
                            !pedal && pendingPedalType
                              ? " is-placement-ready"
                              : ""
                          }${
                            dragOverSlot === slotIndex
                              ? " is-drop-target"
                              : ""
                          }`}
                          data-slot-index={slotIndex}
                          onDragOver={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            event.dataTransfer.dropEffect =
                              dragPayloadRef.current?.source === "library"
                                ? pedal
                                  ? "none"
                                  : "copy"
                                : "move";
                            setDragOverSlot(slotIndex);
                          }}
                          onDragLeave={(event) => {
                            if (
                              !event.currentTarget.contains(
                                event.relatedTarget as Node,
                              )
                            ) {
                              setDragOverSlot((currentSlot) =>
                                currentSlot === slotIndex ? null : currentSlot,
                              );
                            }
                          }}
                          onDrop={(event) =>
                            handleSlotDrop(event, slotIndex)
                          }
                        >
                          <span className="slot-number" aria-hidden="true">
                            {String(slotIndex + 1).padStart(2, "0")}
                          </span>

                          {pedal && definition && product ? (
                            <article
                              className={`pedal-card${
                                isSelected ? " is-selected" : ""
                              }${
                                pedal.enabled ? "" : " is-bypassed"
                              }${
                                draggingType === pedal.type
                                  ? " is-dragging"
                                  : ""
                              }`}
                              style={
                                {
                                  "--pedal-color": definition.color,
                                } as PedalColorStyle
                              }
                              data-pedal-type={pedal.type}
                              data-product-template={product.templateId}
                              data-slot-index={slotIndex}
                              tabIndex={0}
                              draggable
                              aria-label={`${product.displayName}, ${definition.name}, ${slotIndex + 1}번 슬롯. Enter로 정밀 조절을 열고, 방향키로 옮기며 Delete 키로 뺄 수 있어요.`}
                              onFocus={() =>
                                setSelectedPedalType(pedal.type)
                              }
                              onClick={(event) => {
                                const clickTarget = event.target;
                                if (
                                  !(clickTarget instanceof Element) ||
                                  clickTarget.closest(
                                    "button, .rotary-knob, input",
                                  )
                                ) {
                                  return;
                                }

                                const trigger =
                                  event.currentTarget.querySelector<HTMLButtonElement>(
                                    ".pedal-card-main",
                                  );
                                if (trigger) {
                                  openParameterTray(pedal.type, trigger);
                                }
                              }}
                              onKeyDown={(event) => {
                                if (event.target !== event.currentTarget) {
                                  return;
                                }

                                if (
                                  event.key === "Enter" ||
                                  event.key === " "
                                ) {
                                  event.preventDefault();
                                  const trigger =
                                    event.currentTarget.querySelector<HTMLButtonElement>(
                                      ".pedal-card-main",
                                    );
                                  if (trigger) {
                                    openParameterTray(pedal.type, trigger);
                                  }
                                  return;
                                }

                                if (
                                  event.key === "Delete" ||
                                  event.key === "Backspace"
                                ) {
                                  event.preventDefault();
                                  removePedal(pedal.type);
                                  return;
                                }

                                const direction =
                                  event.key === "ArrowLeft"
                                    ? -1
                                    : event.key === "ArrowRight"
                                      ? 1
                                      : 0;
                                const targetSlotIndex =
                                  slotIndex + direction;
                                if (
                                  direction === 0 ||
                                  targetSlotIndex < 0 ||
                                  targetSlotIndex >=
                                    PEDALBOARD_SLOT_COUNT
                                ) {
                                  return;
                                }

                                event.preventDefault();
                                const targetPedal = getPedalAtSlot(
                                  pedals,
                                  targetSlotIndex,
                                );
                                setPedals((currentPedals) =>
                                  moveOrSwapPedal(
                                    currentPedals,
                                    pedal.type,
                                    targetSlotIndex,
                                  ),
                                );
                                setBoardMessage(
                                  targetPedal
                                    ? `${product.displayName}과 ${getProductDisplayName(targetPedal.type)}의 자리를 바꿨어요.`
                                    : `${product.displayName}을 ${targetSlotIndex + 1}번 슬롯으로 옮겼어요.`,
                                );
                              }}
                              onDragStart={(event) => {
                                const dragTarget = event.target;
                                if (
                                  dragTarget instanceof Element &&
                                  dragTarget.closest(
                                    ".rotary-knob, .footswitch, .pedal-card-main",
                                  )
                                ) {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  return;
                                }

                                beginDrag(event, {
                                  source: "board",
                                  type: pedal.type,
                                });
                              }}
                              onDragEnd={finishDrag}
                            >
                              <div className="pedal-card-header">
                                <span
                                  className={`pedal-status-light${
                                    pedal.enabled ? " is-on" : ""
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="pedal-state-copy">
                                  {pedal.enabled ? "ACTIVE" : "BYPASSED"}
                                </span>
                                <button
                                  type="button"
                                  className="pedal-card-main"
                                  onClick={(event) =>
                                    openParameterTray(
                                      pedal.type,
                                      event.currentTarget,
                                    )
                                  }
                                  aria-label={`${product.displayName} 정밀 조절 열기`}
                                  aria-pressed={isSelected}
                                  aria-expanded={
                                    activeDrawer === "inspector" && isSelected
                                  }
                                  aria-controls="pedal-inspector-drawer"
                                >
                                  <span className="pedal-product-kicker">
                                    {product.sellerDisplayName}
                                  </span>
                                  <span className="pedal-name pedal-product-name">
                                    {product.displayName}
                                  </span>
                                  <span className="pedal-detail-hint product-tech-name">
                                    {definition.name} · 정밀 조절
                                  </span>
                                </button>
                              </div>

                              <span
                                className="pedal-face-motif"
                                aria-hidden="true"
                              />

                              <div className="pedal-card-knobs">
                                {boardKnobs.map((knob) => {
                                  const value =
                                    pedal.params[knob.key] ??
                                    knob.defaultValue;

                                  return (
                                    <RotaryKnob
                                      key={knob.key}
                                      id={`${pedal.type}-${knob.key}-card`}
                                      label={getProductParameterLabel(
                                        pedal.type,
                                        knob.key,
                                      )}
                                      value={value}
                                      min={knob.min}
                                      max={knob.max}
                                      step={knob.step}
                                      unit={knob.unit}
                                      description={knob.description}
                                      compact
                                      onChange={(nextValue) =>
                                        updatePedalParameter(
                                          pedal.type,
                                          knob.key,
                                          nextValue,
                                        )
                                      }
                                    />
                                  );
                                })}
                              </div>

                              <button
                                type="button"
                                className="footswitch"
                                draggable={false}
                                onPointerDown={(event) =>
                                  event.stopPropagation()
                                }
                                onDragStart={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                }}
                                onClick={() => togglePedal(pedal.type)}
                                aria-pressed={pedal.enabled}
                                aria-label={`${product.displayName} ${
                                  pedal.enabled ? "바이패스" : "켜기"
                                }`}
                              >
                                <span
                                  className="footswitch-metal"
                                  aria-hidden="true"
                                />
                              </button>
                              {isSelected ? (
                                <span
                                  className="pedal-selected-badge"
                                  aria-hidden="true"
                                >
                                  SELECTED
                                </span>
                              ) : null}
                            </article>
                          ) : (
                            <button
                              type="button"
                              className="empty-slot-button"
                              onClick={() =>
                                handleEmptySlotClick(slotIndex)
                              }
                              aria-label={
                                pendingPedalType
                                  ? `${slotIndex + 1}번 빈 슬롯에 ${getProductDisplayName(pendingPedalType)} 배치`
                                  : `${slotIndex + 1}번 빈 슬롯`
                              }
                            >
                              <span
                                className="empty-slot-plus"
                                aria-hidden="true"
                              >
                                +
                              </span>
                              <span className="sr-only">
                                {pendingPedalType
                                  ? "선택한 장비 놓기"
                                  : "보관함에서 장비를 먼저 고르세요"}
                              </span>
                            </button>
                          )}
                        </li>
                      );
                    },
                  )}
                </ol>

                {draggingSource === "board" ? (
                  <button
                    type="button"
                    className={`trash-drop-zone${
                      trashDropActive ? " is-active" : ""
                    }`}
                    aria-label="드래그한 보드 페달 삭제"
                    onClick={() =>
                      setBoardMessage(
                        "삭제할 페달 카드를 이 휴지통으로 끌어 놓으세요.",
                      )
                    }
                    onDragEnter={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setTrashDropActive(true);
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = "move";
                      setTrashDropActive(true);
                    }}
                    onDragLeave={(event) => {
                      if (
                        !event.currentTarget.contains(
                          event.relatedTarget as Node,
                        )
                      ) {
                        setTrashDropActive(false);
                      }
                    }}
                    onDrop={handleTrashDrop}
                  >
                    <span className="trash-can-icon" aria-hidden="true">
                      <i />
                    </span>
                    <span className="sr-only">
                      드래그한 보드 페달 삭제
                    </span>
                  </button>
                ) : null}

                {isPresetCompareReady || isPresetTransitioning ? (
                  <div className="preset-board-lock" aria-hidden="true">
                    <strong>
                      {isPresetTransitioning
                        ? "안전 전환 중"
                        : presetCompareSide === "a"
                          ? "A · Before"
                          : "B · After"}
                    </strong>
                    <span>
                      {isPresetTransitioning
                        ? "출력을 낮추고 체인을 바꾸고 있어요."
                        : "비교 중에는 보드 편집이 잠겨요."}
                    </span>
                  </div>
                ) : null}

                <p className="sr-only" aria-live="polite">
                  {boardMessage}
                </p>
              </div>

              <aside
                id="preset-compare-drawer"
                className={`preset-compare overlay-drawer${
                  activeDrawer === "presetCompare" ? " is-open" : ""
                }`}
                aria-labelledby="preset-compare-title"
                aria-hidden={activeDrawer !== "presetCompare"}
                inert={activeDrawer !== "presetCompare"}
              >
                <button
                  type="button"
                  className="drawer-close-button"
                  onClick={() => {
                    setActiveDrawer(null);
                    window.requestAnimationFrame(() =>
                      presetCompareTriggerRef.current?.focus(),
                    );
                  }}
                  aria-label="체인 프리셋 비교 패널 닫기"
                >
                  ×
                </button>

                <div className="preset-compare-heading">
                  <p className="section-kicker">FULL CHAIN PRESET A/B</p>
                  <h2 id="preset-compare-title">체인 프리셋 비교</h2>
                </div>
                <p className="preset-compare-intro">
                  현재 6슬롯 체인을 A로 저장하고, 보드를 바꿔 B로 저장하세요.
                  같은 8초 원음과 같은 재생 위치에서 두 체인을 비교합니다.
                </p>

                <div className="preset-snapshot-grid">
                  <section
                    className={`preset-snapshot-card${
                      presetCompareSide === "a" &&
                      isPresetCompareReady
                        ? " is-selected"
                        : ""
                    }`}
                    aria-label="A Before 프리셋"
                  >
                    <span>A · BEFORE</span>
                    <strong>{snapshotSummary(presetBefore)}</strong>
                    {!isPresetCompareReady ? (
                      <button
                        type="button"
                        onClick={capturePresetBefore}
                        disabled={isPresetTransitioning}
                      >
                        {presetBefore
                          ? "현재 체인을 A로 다시 저장"
                          : "현재 체인을 A로 저장"}
                      </button>
                    ) : null}
                  </section>

                  <section
                    className={`preset-snapshot-card${
                      presetCompareSide === "b" &&
                      isPresetCompareReady
                        ? " is-selected"
                        : ""
                    }`}
                    aria-label="B After 프리셋"
                  >
                    <span>B · AFTER</span>
                    <strong>{snapshotSummary(presetAfter)}</strong>
                    {!isPresetCompareReady ? (
                      <button
                        type="button"
                        onClick={() => void capturePresetAfter()}
                        disabled={
                          isPresetTransitioning ||
                          !presetBefore ||
                          !isCurrentBoardDifferentFromBefore
                        }
                      >
                        현재 체인을 B로 저장
                      </button>
                    ) : null}
                  </section>
                </div>

                <p
                  className="preset-compare-status"
                  role="status"
                  aria-live="polite"
                >
                  {presetCompareStatus}
                </p>

                {presetDiff && presetDiff.changes.length > 0 ? (
                  <div className="preset-diff-summary">
                    <strong>
                      {presetDiff.changes.length}개 변화 ·{" "}
                      {presetDiff.changedSlots.length}개 슬롯
                    </strong>
                    <ul className="preset-diff-list">
                      {presetDiff.changes.map((change, index) => (
                        <li key={`${change.kind}-${change.type}-${index}`}>
                          {describePresetChange(change)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="preset-compare-actions">
                  {isPresetCompareReady ? (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => void editPresetAfter()}
                      disabled={isPresetTransitioning}
                    >
                      B 다시 편집
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void exitPresetComparison()}
                    disabled={isPresetTransitioning}
                  >
                    비교 모드 나가기
                  </button>
                </div>
              </aside>

              <aside
                id="pedal-inspector-drawer"
                className={`pedal-inspector parameter-tray overlay-drawer${
                  activeDrawer === "inspector" ? " is-open" : ""
                }`}
                role="region"
                aria-labelledby="pedal-inspector-title"
                aria-hidden={activeDrawer !== "inspector"}
                inert={
                  activeDrawer !== "inspector" ||
                  isPresetCompareReady ||
                  isPresetTransitioning
                }
              >
                <button
                  type="button"
                  className="drawer-close-button"
                  onClick={() => {
                    setActiveDrawer(null);
                    window.requestAnimationFrame(() =>
                      inspectorTriggerRef.current?.focus(),
                    );
                  }}
                  aria-label="정밀 조절 닫기"
                >
                  ×
                </button>
                {selectedPedal && selectedDefinition && selectedProduct ? (
                  <div
                    className="parameter-tray-layout product-bay-layout"
                    data-pedal-type={selectedPedal.type}
                    data-product-template={selectedProduct.templateId}
                    style={
                      {
                        "--pedal-color": selectedDefinition.color,
                      } as PedalColorStyle
                    }
                  >
                    <section
                      className="product-portrait"
                      aria-label={`${selectedProduct.displayName} 제품 포트레이트`}
                    >
                      <div
                        className="product-portrait-face"
                        data-pedal-type={selectedPedal.type}
                      >
                        <span className="product-portrait-kicker">
                          {selectedProduct.sellerDisplayName} · {selectedProduct.categoryLabel}
                        </span>
                        <strong className="product-portrait-name">
                          {selectedProduct.displayName}
                        </strong>
                        <span
                          className="pedal-face-motif"
                          aria-hidden="true"
                        />
                        <div
                          className="product-portrait-knobs"
                          aria-hidden="true"
                        >
                          {selectedProduct.boardKnobKeys.map((knobKey) => {
                            const knob = selectedDefinition.knobs.find(
                              (candidate) => candidate.key === knobKey,
                            );
                            if (!knob) {
                              return null;
                            }
                            const value =
                              selectedPedal.params[knob.key] ??
                              knob.defaultValue;

                            return (
                              <span
                                key={knob.key}
                                className="product-portrait-knob"
                              >
                                <span
                                  className="product-portrait-knob-dial"
                                  style={
                                    {
                                      "--knob-rotation": `${getKnobRotation(
                                        value,
                                        knob.min,
                                        knob.max,
                                      )}deg`,
                                    } as RotaryStyle
                                  }
                                >
                                  <span className="product-portrait-knob-indicator" />
                                </span>
                                <span className="product-portrait-knob-label">
                                  {getProductParameterLabel(
                                    selectedPedal.type,
                                    knob.key,
                                  )}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                        <span
                          className={`product-portrait-status${
                            selectedPedal.enabled
                              ? " is-active"
                              : " is-bypassed"
                          }`}
                        >
                          {selectedPedal.enabled ? "ACTIVE" : "BYPASSED"}
                        </span>
                      </div>
                    </section>

                    <section className="product-bay-controls">
                      <div className="product-bay-heading">
                        <p className="section-kicker">
                          PRODUCT BAY · PRECISE CONTROL
                        </p>
                        <h2 id="pedal-inspector-title">
                          {selectedProduct.displayName} 정밀 조절
                        </h2>
                        <p className="product-tech-name">
                          {selectedDefinition.name} · Demo {selectedProduct.demoVersion}
                        </p>
                      </div>
                      <p className="parameter-tray-copy">
                        {selectedDefinition.description}
                      </p>
                      <p className="parameter-tray-hint">
                        <strong>
                          <span aria-hidden="true">◎</span> 들어볼 포인트
                        </strong>
                        <span>{selectedDefinition.listenFor}</span>
                      </p>
                      <div
                        className="parameter-control-grid"
                        role="group"
                        aria-label={`${selectedProduct.displayName} 전체 파라미터 정밀 조절`}
                      >
                        {selectedDefinition.knobs.map((knob) => {
                          const value =
                            selectedPedal.params[knob.key] ??
                            knob.defaultValue;

                          return (
                            <PrecisionParameterControl
                              key={`${selectedPedal.type}:${knob.key}`}
                              id={`${selectedPedal.type}-${knob.key}-precision`}
                              label={getProductParameterLabel(
                                selectedPedal.type,
                                knob.key,
                              )}
                              value={value}
                              min={knob.min}
                              max={knob.max}
                              step={knob.fineStep ?? knob.step}
                              unit={knob.unit}
                              description={knob.description}
                              disabled={
                                isPresetCompareReady ||
                                isPresetTransitioning
                              }
                              onChange={(nextValue) =>
                                updatePedalParameter(
                                  selectedPedal.type,
                                  knob.key,
                                  nextValue,
                                )
                              }
                            />
                          );
                        })}
                      </div>
                    </section>

                    <aside className="product-bay-commerce">
                      <div className="product-trust-list" aria-label="상품 상태">
                        <span className="product-trust-chip">
                          ToneChain Original Skin
                        </span>
                        <span className="product-trust-chip">
                          브라우저 데모
                        </span>
                        <span className="product-trust-chip is-muted">
                          판매자 미연결
                        </span>
                      </div>
                      <dl className="product-spec-list">
                        {selectedProduct.specs.map((spec) => (
                          <div className="product-spec-row" key={spec.key}>
                            <dt>{spec.key}</dt>
                            <dd>{spec.value}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="product-bay-disclosure">
                        {selectedProduct.demoDisclosure}
                      </p>
                      <div className="product-bay-actions">
                        <button
                          type="button"
                          className="product-ab-button"
                          onClick={() => togglePedal(selectedPedal.type)}
                          aria-pressed={selectedPedal.enabled}
                        >
                          개별 A/B · {selectedPedal.enabled ? "효과 듣는 중" : "바이패스 듣는 중"}
                        </button>
                        <button
                          type="button"
                          className={`purchase-button${
                            selectedProduct.purchaseUrl
                              ? ""
                              : " is-unavailable"
                          }`}
                          disabled={!selectedProduct.purchaseUrl}
                          aria-describedby="product-purchase-note"
                          onClick={() => {
                            if (selectedProduct.purchaseUrl) {
                              window.open(
                                selectedProduct.purchaseUrl,
                                "_blank",
                                "noopener,noreferrer",
                              );
                            }
                          }}
                        >
                          판매처로 이동
                        </button>
                      </div>
                      <p id="product-purchase-note">
                        판매 URL 미등록 · 판매자 승인 후 활성화됩니다.
                      </p>
                    </aside>
                  </div>
                ) : (
                  <div className="inspector-empty parameter-tray-empty">
                    <span aria-hidden="true">?</span>
                    <p className="section-kicker">PEDAL GUIDE</p>
                    <h2 id="pedal-inspector-title">
                      페달을 선택해 정밀 조절하세요
                    </h2>
                  </div>
                )}
              </aside>
            </section>
        </div>

        <footer className="app-footer">
          <p>
            ToneChain은 판매자 데모 상품을 같은 연주와 보정된 레벨로 평가하는
            B2B 체험 도구입니다. 브라우저 데모는 실제 제품과 동일함을 보장하지 않습니다.
          </p>
          <span>Chrome · Edge · Windows</span>
        </footer>
      </div>
    </main>
  );
}
