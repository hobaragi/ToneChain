import assert from "node:assert/strict";
import test from "node:test";

import {
  arePresetPedalsEqual,
  clonePresetPedals,
  diffPresetPedals,
} from "../app/lib/preset-comparison.ts";

function pedal(type, slotIndex, enabled = true, params = {}) {
  return {
    type,
    slotIndex,
    enabled,
    params,
  };
}

test("preset snapshots deeply clone every pedal parameter map", () => {
  const source = [
    pedal("overdrive", 0, true, { drive: 35, tone: 50 }),
    pedal("delay", 4, false, { time: 320, feedback: 25, mix: 20 }),
  ];
  const snapshot = clonePresetPedals(source);

  source[0].slotIndex = 3;
  source[0].enabled = false;
  source[0].params.drive = 99;

  assert.deepEqual(snapshot, [
    pedal("overdrive", 0, true, { drive: 35, tone: 50 }),
    pedal("delay", 4, false, { time: 320, feedback: 25, mix: 20 }),
  ]);
  assert.notEqual(snapshot[0], source[0]);
  assert.notEqual(snapshot[0].params, source[0].params);
});

test("diff reports exact payloads in signal-chain order", () => {
  const before = [
    pedal("overdrive", 0, true, { drive: 35, tone: 50, level: 50 }),
    pedal("amp", 2, true, { gain: 40, bass: 50 }),
    pedal("delay", 4, false, { time: 320, feedback: 25, mix: 20 }),
  ];
  const after = [
    pedal("overdrive", 1, false, { drive: 60, tone: 65, level: 50 }),
    pedal("delay", 4, true, { time: 420, feedback: 35, mix: 20 }),
    pedal("reverb", 5, true, { size: 55, decay: 45, mix: 18 }),
  ];

  assert.deepEqual(diffPresetPedals(before, after), {
    changedSlots: [0, 1, 2, 4, 5],
    changes: [
      {
        kind: "moved",
        type: "overdrive",
        fromSlotIndex: 0,
        toSlotIndex: 1,
      },
      {
        kind: "bypass",
        type: "overdrive",
        slotIndex: 1,
        beforeEnabled: true,
        afterEnabled: false,
      },
      {
        kind: "parameter",
        type: "overdrive",
        slotIndex: 1,
        parameterKey: "drive",
        beforeValue: 35,
        afterValue: 60,
      },
      {
        kind: "parameter",
        type: "overdrive",
        slotIndex: 1,
        parameterKey: "tone",
        beforeValue: 50,
        afterValue: 65,
      },
      {
        kind: "removed",
        type: "amp",
        slotIndex: 2,
      },
      {
        kind: "bypass",
        type: "delay",
        slotIndex: 4,
        beforeEnabled: false,
        afterEnabled: true,
      },
      {
        kind: "parameter",
        type: "delay",
        slotIndex: 4,
        parameterKey: "feedback",
        beforeValue: 25,
        afterValue: 35,
      },
      {
        kind: "parameter",
        type: "delay",
        slotIndex: 4,
        parameterKey: "time",
        beforeValue: 320,
        afterValue: 420,
      },
      {
        kind: "added",
        type: "reverb",
        slotIndex: 5,
      },
    ],
  });
});

test("equality ignores input ordering but detects missing and newly added knobs", () => {
  const left = [
    pedal("delay", 4, true, { time: 320, mix: 20 }),
    pedal("amp", 2, true, { gain: 40 }),
  ];
  const reorderedClone = [
    pedal("amp", 2, true, { gain: 40 }),
    pedal("delay", 4, true, { mix: 20, time: 320 }),
  ];
  const withNewKnob = [
    pedal("amp", 2, true, { gain: 40 }),
    pedal("delay", 4, true, { mix: 20, time: 320, feedback: 25 }),
  ];

  assert.equal(arePresetPedalsEqual(left, reorderedClone), true);
  assert.equal(arePresetPedalsEqual(left, withNewKnob), false);
  assert.deepEqual(diffPresetPedals(left, reorderedClone), {
    changes: [],
    changedSlots: [],
  });
});

test("malformed snapshots reject duplicate pedal types instead of hiding changes", () => {
  const duplicateDelay = [
    pedal("delay", 3, true, { time: 240 }),
    pedal("delay", 4, true, { time: 420 }),
  ];

  assert.throws(
    () => diffPresetPedals(duplicateDelay, []),
    /Before preset contains duplicate delay pedals/,
  );
  assert.throws(
    () => diffPresetPedals([], duplicateDelay),
    /After preset contains duplicate delay pedals/,
  );
});
test("decimal parameter differences remain exact in A/B snapshots", () => {
  const before = [pedal("overdrive", 0, true, { drive: 8 })];
  const after = [pedal("overdrive", 0, true, { drive: 8.9 })];
  const diff = diffPresetPedals(before, after);

  assert.equal(arePresetPedalsEqual(before, after), false);
  assert.deepEqual(diff.changedSlots, [0]);
  assert.deepEqual(diff.changes, [
    {
      kind: "parameter",
      type: "overdrive",
      slotIndex: 0,
      parameterKey: "drive",
      beforeValue: 8,
      afterValue: 8.9,
    },
  ]);
});
