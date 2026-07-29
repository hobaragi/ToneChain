import type { EffectCategory } from "./types.ts";

const EFFECT_CATEGORIES = new Set<EffectCategory>([
  "drive",
  "amp",
  "cabinet",
  "delay",
  "reverb",
]);

export const UPLOAD_EXECUTION_IMPLEMENTED = false as const;

export type UploadProcessorFormat = "declarative-graph" | "wasm";

export interface UploadEffectParameterManifest {
  key: string;
  name: string;
  min: number;
  max: number;
  defaultValue: number;
  step: number;
  unit?: string;
}

export interface UploadEffectManifest {
  id: string;
  version: string;
  name: string;
  category: EffectCategory;
  description: string;
  listenFor: string;
  processor: {
    format: UploadProcessorFormat;
    id: string;
  };
  parameters: readonly UploadEffectParameterManifest[];
}

export interface UploadManifestValidationOptions {
  allowedProcessorIds: ReadonlySet<string>;
}

export type UploadManifestValidationResult =
  | { ok: true; manifest: UploadEffectManifest }
  | { ok: false; errors: readonly string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyText(value: unknown, maximumLength: number): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximumLength
  );
}

function isSafeIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i.test(value) &&
    value.length <= 80
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validateParameter(
  value: unknown,
  index: number,
  usedKeys: Set<string>,
  errors: string[],
): UploadEffectParameterManifest | null {
  if (!isRecord(value)) {
    errors.push(`${index + 1}번째 노브 정보가 올바르지 않아요.`);
    return null;
  }

  const key = value.key;
  const name = value.name;
  const min = value.min;
  const max = value.max;
  const defaultValue = value.defaultValue;
  const step = value.step;
  const unit = value.unit;

  if (!isSafeIdentifier(key)) {
    errors.push(`${index + 1}번째 노브의 key가 올바르지 않아요.`);
  } else if (usedKeys.has(key)) {
    errors.push(`노브 key "${key}"가 두 번 들어 있어요.`);
  } else {
    usedKeys.add(key);
  }

  if (!isNonEmptyText(name, 50)) {
    errors.push(`${index + 1}번째 노브 이름이 올바르지 않아요.`);
  }

  if (
    !isFiniteNumber(min) ||
    !isFiniteNumber(max) ||
    !isFiniteNumber(defaultValue) ||
    !isFiniteNumber(step)
  ) {
    errors.push(`${index + 1}번째 노브의 숫자 범위를 확인해 주세요.`);
    return null;
  }

  if (min >= max || defaultValue < min || defaultValue > max || step <= 0) {
    errors.push(`${index + 1}번째 노브의 최소·최대·기본값을 확인해 주세요.`);
  }

  if (max - min > 1_000_000 || step > max - min) {
    errors.push(`${index + 1}번째 노브의 범위가 너무 커요.`);
  }

  if (unit !== undefined && !isNonEmptyText(unit, 20)) {
    errors.push(`${index + 1}번째 노브 단위가 올바르지 않아요.`);
  }

  if (
    !isSafeIdentifier(key) ||
    !isNonEmptyText(name, 50) ||
    (unit !== undefined && !isNonEmptyText(unit, 20))
  ) {
    return null;
  }

  return {
    key,
    name,
    min,
    max,
    defaultValue,
    step,
    ...(typeof unit === "string" ? { unit } : {}),
  };
}

/**
 * 업로드 이펙터를 실행하지 않고, 미래에 쓸 JSON 설명서만 검사한다.
 * 실행기는 반드시 앱에 미리 등록된 id만 허용한다.
 */
export function validateUploadEffectManifest(
  value: unknown,
  options: UploadManifestValidationOptions,
): UploadManifestValidationResult {
  const errors: string[] = [];

  if (!isRecord(value)) {
    return { ok: false, errors: ["이펙터 설명서가 JSON 객체가 아니에요."] };
  }

  const forbiddenKeys = ["code", "script", "url", "module", "import"];
  for (const key of forbiddenKeys) {
    if (key in value) {
      errors.push(`"${key}" 항목은 안전을 위해 사용할 수 없어요.`);
    }
  }

  const id = value.id;
  const version = value.version;
  const name = value.name;
  const category = value.category;
  const description = value.description;
  const listenFor = value.listenFor;
  const processor = value.processor;
  const parameters = value.parameters;

  if (!isSafeIdentifier(id)) {
    errors.push("이펙터 id가 올바르지 않아요.");
  }
  if (!isNonEmptyText(version, 30)) {
    errors.push("버전이 올바르지 않아요.");
  }
  if (!isNonEmptyText(name, 80)) {
    errors.push("이펙터 이름이 올바르지 않아요.");
  }
  if (
    typeof category !== "string" ||
    !EFFECT_CATEGORIES.has(category as EffectCategory)
  ) {
    errors.push("지원하지 않는 이펙터 종류예요.");
  }
  if (!isNonEmptyText(description, 300)) {
    errors.push("소리 설명이 올바르지 않아요.");
  }
  if (!isNonEmptyText(listenFor, 300)) {
    errors.push("들어볼 부분 설명이 올바르지 않아요.");
  }

  let safeProcessor: UploadEffectManifest["processor"] | null = null;
  if (!isRecord(processor)) {
    errors.push("소리 처리기 정보가 없어요.");
  } else {
    const format = processor.format;
    const processorId = processor.id;
    if (format !== "declarative-graph" && format !== "wasm") {
      errors.push("지원하지 않는 소리 처리기 형식이에요.");
    }
    if (
      !isSafeIdentifier(processorId) ||
      !options.allowedProcessorIds.has(processorId)
    ) {
      errors.push("앱에 등록되지 않은 소리 처리기는 사용할 수 없어요.");
    }
    if (
      (format === "declarative-graph" || format === "wasm") &&
      isSafeIdentifier(processorId) &&
      options.allowedProcessorIds.has(processorId)
    ) {
      safeProcessor = { format, id: processorId };
    }
  }

  const safeParameters: UploadEffectParameterManifest[] = [];
  if (!Array.isArray(parameters) || parameters.length > 32) {
    errors.push("노브는 0개부터 32개까지만 넣을 수 있어요.");
  } else {
    const usedKeys = new Set<string>();
    parameters.forEach((parameter, index) => {
      const safeParameter = validateParameter(
        parameter,
        index,
        usedKeys,
        errors,
      );
      if (safeParameter) {
        safeParameters.push(safeParameter);
      }
    });
  }

  if (
    errors.length > 0 ||
    !isSafeIdentifier(id) ||
    !isNonEmptyText(version, 30) ||
    !isNonEmptyText(name, 80) ||
    typeof category !== "string" ||
    !EFFECT_CATEGORIES.has(category as EffectCategory) ||
    !isNonEmptyText(description, 300) ||
    !isNonEmptyText(listenFor, 300) ||
    !safeProcessor ||
    !Array.isArray(parameters)
  ) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    manifest: {
      id,
      version,
      name,
      category: category as EffectCategory,
      description,
      listenFor,
      processor: safeProcessor,
      parameters: safeParameters,
    },
  };
}
