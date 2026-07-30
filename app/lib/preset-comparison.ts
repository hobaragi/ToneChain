import type { PedalType } from "./tonechain-audio.ts";
import type { SlottedPedal } from "./pedalboard-layout.ts";

export type PresetComparisonChange =
  | {
      kind: "added";
      type: PedalType;
      slotIndex: number;
    }
  | {
      kind: "removed";
      type: PedalType;
      slotIndex: number;
    }
  | {
      kind: "moved";
      type: PedalType;
      fromSlotIndex: number;
      toSlotIndex: number;
    }
  | {
      kind: "bypass";
      type: PedalType;
      slotIndex: number;
      beforeEnabled: boolean;
      afterEnabled: boolean;
    }
  | {
      kind: "parameter";
      type: PedalType;
      slotIndex: number;
      parameterKey: string;
      beforeValue: number | undefined;
      afterValue: number | undefined;
    };

export interface PresetComparisonDiff {
  changes: PresetComparisonChange[];
  changedSlots: number[];
}

function indexPedalsByType(
  pedals: readonly SlottedPedal[],
  snapshotName: string,
): Map<PedalType, SlottedPedal> {
  const indexedPedals = new Map<PedalType, SlottedPedal>();

  for (const pedal of pedals) {
    if (indexedPedals.has(pedal.type)) {
      throw new Error(
        `${snapshotName} preset contains duplicate ${pedal.type} pedals.`,
      );
    }
    indexedPedals.set(pedal.type, pedal);
  }

  return indexedPedals;
}

export function clonePresetPedals(
  pedals: readonly SlottedPedal[],
): SlottedPedal[] {
  return pedals.map((pedal) => ({
    ...pedal,
    params: { ...pedal.params },
  }));
}

export function diffPresetPedals(
  beforePedals: readonly SlottedPedal[],
  afterPedals: readonly SlottedPedal[],
): PresetComparisonDiff {
  const beforeByType = indexPedalsByType(beforePedals, "Before");
  const afterByType = indexPedalsByType(afterPedals, "After");
  const comparedTypes = [
    ...new Set([...beforeByType.keys(), ...afterByType.keys()]),
  ].sort((left, right) => {
    const leftSlot = Math.min(
      beforeByType.get(left)?.slotIndex ?? Number.POSITIVE_INFINITY,
      afterByType.get(left)?.slotIndex ?? Number.POSITIVE_INFINITY,
    );
    const rightSlot = Math.min(
      beforeByType.get(right)?.slotIndex ?? Number.POSITIVE_INFINITY,
      afterByType.get(right)?.slotIndex ?? Number.POSITIVE_INFINITY,
    );

    return leftSlot - rightSlot || left.localeCompare(right);
  });
  const changes: PresetComparisonChange[] = [];
  const changedSlots = new Set<number>();

  for (const type of comparedTypes) {
    const before = beforeByType.get(type);
    const after = afterByType.get(type);

    if (!before && after) {
      changes.push({
        kind: "added",
        type,
        slotIndex: after.slotIndex,
      });
      changedSlots.add(after.slotIndex);
      continue;
    }

    if (before && !after) {
      changes.push({
        kind: "removed",
        type,
        slotIndex: before.slotIndex,
      });
      changedSlots.add(before.slotIndex);
      continue;
    }

    if (!before || !after) {
      continue;
    }

    if (before.slotIndex !== after.slotIndex) {
      changes.push({
        kind: "moved",
        type,
        fromSlotIndex: before.slotIndex,
        toSlotIndex: after.slotIndex,
      });
      changedSlots.add(before.slotIndex);
      changedSlots.add(after.slotIndex);
    }

    if (before.enabled !== after.enabled) {
      changes.push({
        kind: "bypass",
        type,
        slotIndex: after.slotIndex,
        beforeEnabled: before.enabled,
        afterEnabled: after.enabled,
      });
      changedSlots.add(before.slotIndex);
      changedSlots.add(after.slotIndex);
    }

    const parameterKeys = [
      ...new Set([...Object.keys(before.params), ...Object.keys(after.params)]),
    ].sort((left, right) => left.localeCompare(right));

    for (const parameterKey of parameterKeys) {
      const beforeValue = before.params[parameterKey];
      const afterValue = after.params[parameterKey];
      if (Object.is(beforeValue, afterValue)) {
        continue;
      }

      changes.push({
        kind: "parameter",
        type,
        slotIndex: after.slotIndex,
        parameterKey,
        beforeValue,
        afterValue,
      });
      changedSlots.add(before.slotIndex);
      changedSlots.add(after.slotIndex);
    }
  }

  return {
    changes,
    changedSlots: [...changedSlots].sort((left, right) => left - right),
  };
}

export function arePresetPedalsEqual(
  left: readonly SlottedPedal[],
  right: readonly SlottedPedal[],
): boolean {
  return diffPresetPedals(left, right).changes.length === 0;
}
