export const PRESET_TRANSITION_MUTE_DB = -60;
export const PRESET_TRANSITION_WAIT_MS = 80;

export type PresetTransitionEngine = {
  setMasterDb: (db: number) => void;
};

export type PresetGraphTransitionOptions = {
  restoreMasterDb: number;
  setMasterDb: (db: number) => void;
  operation: () => void | Promise<void>;
  wait?: (milliseconds: number) => Promise<void>;
};

const waitForTransition = (milliseconds: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });

export function runPresetGraphTransition(
  options: PresetGraphTransitionOptions,
): Promise<void>;
export function runPresetGraphTransition(
  engine: PresetTransitionEngine,
  restoreMasterDb: number,
  operation: () => void | Promise<void>,
): Promise<void>;
export async function runPresetGraphTransition(
  optionsOrEngine: PresetGraphTransitionOptions | PresetTransitionEngine,
  positionalRestoreMasterDb?: number,
  positionalOperation?: () => void | Promise<void>,
): Promise<void> {
  const options: PresetGraphTransitionOptions =
    typeof positionalRestoreMasterDb === "number" &&
    positionalOperation !== undefined
      ? {
          restoreMasterDb: positionalRestoreMasterDb,
          setMasterDb: (db) => optionsOrEngine.setMasterDb(db),
          operation: positionalOperation,
        }
      : (optionsOrEngine as PresetGraphTransitionOptions);
  const wait = options.wait ?? waitForTransition;
  const pageTarget =
    typeof window === "undefined" ? null : window;
  let cancelled = false;
  const cancelPendingTransition = () => {
    cancelled = true;
  };

  pageTarget?.addEventListener(
    "pagehide",
    cancelPendingTransition,
    { once: true },
  );
  options.setMasterDb(PRESET_TRANSITION_MUTE_DB);

  try {
    await wait(PRESET_TRANSITION_WAIT_MS);
    if (cancelled) {
      const cancellationError = new Error(
        "Preset graph transition was cancelled.",
      );
      cancellationError.name = "AbortError";
      throw cancellationError;
    }
    await options.operation();
  } finally {
    pageTarget?.removeEventListener(
      "pagehide",
      cancelPendingTransition,
    );
    options.setMasterDb(options.restoreMasterDb);
  }
}
