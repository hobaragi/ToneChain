import type { PedalState, PedalType } from "./tonechain-audio.ts";

export const PEDALBOARD_SLOT_COUNT = 6;

export interface SlottedPedal extends PedalState {
  slotIndex: number;
}

export function isValidSlotIndex(slotIndex: number): boolean {
  return (
    Number.isInteger(slotIndex) &&
    slotIndex >= 0 &&
    slotIndex < PEDALBOARD_SLOT_COUNT
  );
}

export function getPedalAtSlot(
  layout: readonly SlottedPedal[],
  slotIndex: number,
): SlottedPedal | undefined {
  return layout.find((pedal) => pedal.slotIndex === slotIndex);
}

export function placePedalInSlot(
  layout: readonly SlottedPedal[],
  pedal: PedalState,
  slotIndex: number,
): SlottedPedal[] {
  if (
    !isValidSlotIndex(slotIndex) ||
    layout.some(
      (current) =>
        current.type === pedal.type || current.slotIndex === slotIndex,
    )
  ) {
    return [...layout];
  }

  return [
    ...layout,
    {
      ...pedal,
      params: { ...pedal.params },
      slotIndex,
    },
  ];
}

export function moveOrSwapPedal(
  layout: readonly SlottedPedal[],
  type: PedalType,
  targetSlotIndex: number,
): SlottedPedal[] {
  if (!isValidSlotIndex(targetSlotIndex)) {
    return [...layout];
  }

  const movingPedal = layout.find((pedal) => pedal.type === type);
  if (!movingPedal || movingPedal.slotIndex === targetSlotIndex) {
    return [...layout];
  }

  const targetPedal = getPedalAtSlot(layout, targetSlotIndex);
  const sourceSlotIndex = movingPedal.slotIndex;

  return layout.map((pedal) => {
    if (pedal.type === movingPedal.type) {
      return { ...pedal, slotIndex: targetSlotIndex };
    }

    if (targetPedal && pedal.type === targetPedal.type) {
      return { ...pedal, slotIndex: sourceSlotIndex };
    }

    return pedal;
  });
}

export function removePedalFromLayout(
  layout: readonly SlottedPedal[],
  type: PedalType,
): SlottedPedal[] {
  return layout.filter((pedal) => pedal.type !== type);
}

export function pedalsInSignalOrder(
  layout: readonly SlottedPedal[],
): PedalState[] {
  return [...layout]
    .sort((left, right) => left.slotIndex - right.slotIndex)
    .map((pedal) => ({
      type: pedal.type,
      enabled: pedal.enabled,
      params: { ...pedal.params },
    }));
}
