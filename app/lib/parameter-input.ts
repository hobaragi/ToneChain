export type ParameterDraftCommit = {
  ok: boolean;
  value: number;
};

const MAX_DECIMAL_PRECISION = 12;

function decimalPlaces(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  const [coefficient, exponentText] = Math.abs(value)
    .toString()
    .toLowerCase()
    .split("e");
  const fractionLength = coefficient.split(".")[1]?.length ?? 0;
  const exponent = exponentText ? Number(exponentText) : 0;

  return Math.min(
    MAX_DECIMAL_PRECISION,
    Math.max(0, fractionLength - exponent),
  );
}

function parameterPrecision(min: number, max: number, step: number): number {
  return Math.max(
    decimalPlaces(min),
    decimalPlaces(max),
    decimalPlaces(step),
  );
}

export function formatParameterDraft(value: number, step: number): string {
  if (!Number.isFinite(value)) {
    return "";
  }

  if (!Number.isFinite(step) || step <= 0) {
    return String(value);
  }

  return value.toFixed(decimalPlaces(step));
}

export function commitParameterDraft(
  draft: string,
  current: number,
  min: number,
  max: number,
  step: number,
): ParameterDraftCommit {
  const trimmedDraft = draft.trim();
  if (
    trimmedDraft.length === 0 ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    max < min ||
    !Number.isFinite(step) ||
    step <= 0
  ) {
    return { ok: false, value: current };
  }

  const parsedValue = Number(trimmedDraft);
  if (!Number.isFinite(parsedValue)) {
    return { ok: false, value: current };
  }

  const clampedValue = Math.min(Math.max(parsedValue, min), max);
  const stepPosition = (clampedValue - min) / step;
  const roundingEpsilon =
    Number.EPSILON * Math.max(1, Math.abs(stepPosition)) * 8;
  const stepCount = Math.round(stepPosition + roundingEpsilon);
  const snappedValue = Math.min(
    Math.max(min + stepCount * step, min),
    max,
  );
  const precision = parameterPrecision(min, max, step);

  return {
    ok: true,
    value: Number(snappedValue.toFixed(precision)),
  };
}
