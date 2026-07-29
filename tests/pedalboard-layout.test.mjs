import assert from "node:assert/strict";
import test from "node:test";

import { createDefaultPedal } from "../app/lib/tonechain-audio.ts";
import {
  PEDALBOARD_SLOT_COUNT,
  getPedalAtSlot,
  moveOrSwapPedal,
  pedalsInSignalOrder,
  placePedalInSlot,
  removePedalFromLayout,
} from "../app/lib/pedalboard-layout.ts";

function slotOf(layout, type) {
  return layout.find((pedal) => pedal.type === type)?.slotIndex;
}

test("6개 고정 슬롯의 빈 자리에 장비를 자유롭게 놓는다", () => {
  assert.equal(PEDALBOARD_SLOT_COUNT, 6);

  const overdrive = createDefaultPedal("overdrive");
  const layout = placePedalInSlot([], overdrive, 4);

  assert.equal(layout.length, 1);
  assert.equal(getPedalAtSlot(layout, 4)?.type, "overdrive");
  assert.equal(getPedalAtSlot(layout, 0), undefined);
});

test("이미 찬 슬롯과 이미 배치한 같은 장비는 다시 추가하지 않는다", () => {
  const overdrive = createDefaultPedal("overdrive");
  const delay = createDefaultPedal("delay");
  const layout = placePedalInSlot([], overdrive, 2);

  assert.deepEqual(placePedalInSlot(layout, delay, 2), layout);
  assert.deepEqual(placePedalInSlot(layout, overdrive, 5), layout);
  assert.deepEqual(placePedalInSlot(layout, delay, -1), layout);
  assert.deepEqual(
    placePedalInSlot(layout, delay, PEDALBOARD_SLOT_COUNT),
    layout,
  );
});

test("보드 장비는 빈 슬롯으로 이동하고 찬 슬롯에서는 서로 자리를 바꾼다", () => {
  let layout = placePedalInSlot([], createDefaultPedal("overdrive"), 1);
  layout = placePedalInSlot(layout, createDefaultPedal("delay"), 4);

  layout = moveOrSwapPedal(layout, "overdrive", 3);
  assert.equal(slotOf(layout, "overdrive"), 3);
  assert.equal(slotOf(layout, "delay"), 4);

  layout = moveOrSwapPedal(layout, "overdrive", 4);
  assert.equal(slotOf(layout, "overdrive"), 4);
  assert.equal(slotOf(layout, "delay"), 3);
});

test("삭제와 오디오 체인 순서는 슬롯 상태를 정확히 따른다", () => {
  let layout = placePedalInSlot([], createDefaultPedal("reverb"), 5);
  layout = placePedalInSlot(layout, createDefaultPedal("amp"), 0);
  layout = placePedalInSlot(layout, createDefaultPedal("delay"), 3);

  assert.deepEqual(
    pedalsInSignalOrder(layout).map((pedal) => pedal.type),
    ["amp", "delay", "reverb"],
  );

  const removed = removePedalFromLayout(layout, "delay");
  assert.equal(slotOf(removed, "delay"), undefined);
  assert.deepEqual(
    pedalsInSignalOrder(removed).map((pedal) => pedal.type),
    ["amp", "reverb"],
  );
});
