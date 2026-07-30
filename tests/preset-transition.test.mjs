import assert from "node:assert/strict";
import test from "node:test";

import {
  PRESET_TRANSITION_MUTE_DB,
  PRESET_TRANSITION_WAIT_MS,
  runPresetGraphTransition,
} from "../app/lib/preset-transition.ts";

test("preset graph transition mutes, waits 80ms, operates, then restores", async () => {
  const events = [];
  let releaseWait;
  const wait = (milliseconds) => {
    events.push(["wait", milliseconds]);
    return new Promise((resolve) => {
      releaseWait = () => {
        events.push(["wait-resolved"]);
        resolve();
      };
    });
  };

  const transition = runPresetGraphTransition({
    restoreMasterDb: -18,
    setMasterDb: (db) => events.push(["master", db]),
    wait,
    operation: () => {
      events.push(["operation"]);
    },
  });

  assert.equal(PRESET_TRANSITION_MUTE_DB, -60);
  assert.equal(PRESET_TRANSITION_WAIT_MS, 80);
  assert.deepEqual(events, [
    ["master", -60],
    ["wait", 80],
  ]);
  assert.equal(
    events.some(([event]) => event === "operation"),
    false,
    "the graph operation must stay deferred until the mute wait resolves",
  );

  releaseWait();
  await transition;

  assert.deepEqual(events, [
    ["master", -60],
    ["wait", 80],
    ["wait-resolved"],
    ["operation"],
    ["master", -18],
  ]);
});

test("preset graph transition awaits an asynchronous graph operation", async () => {
  const events = [];
  let finishOperation;

  const transition = runPresetGraphTransition({
    restoreMasterDb: -12,
    setMasterDb: (db) => events.push(["master", db]),
    wait: async (milliseconds) => {
      events.push(["wait", milliseconds]);
    },
    operation: () => {
      events.push(["operation-start"]);
      return new Promise((resolve) => {
        finishOperation = () => {
          events.push(["operation-end"]);
          resolve();
        };
      });
    },
  });

  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(events, [
    ["master", -60],
    ["wait", 80],
    ["operation-start"],
  ]);

  finishOperation();
  await transition;
  assert.deepEqual(events, [
    ["master", -60],
    ["wait", 80],
    ["operation-start"],
    ["operation-end"],
    ["master", -12],
  ]);
});

test("preset graph transition restores master and rethrows operation errors", async () => {
  const failure = new Error("graph rebuild failed");
  const events = [];

  await assert.rejects(
    runPresetGraphTransition({
      restoreMasterDb: -9,
      setMasterDb: (db) => events.push(["master", db]),
      wait: async (milliseconds) => {
        events.push(["wait", milliseconds]);
      },
      operation: () => {
        events.push(["operation"]);
        throw failure;
      },
    }),
    (error) => error === failure,
  );

  assert.deepEqual(events, [
    ["master", -60],
    ["wait", 80],
    ["operation"],
    ["master", -9],
  ]);
});

test("preset graph transition also restores master when the mute wait rejects", async () => {
  const failure = new Error("timer interrupted");
  const events = [];

  await assert.rejects(
    runPresetGraphTransition({
      restoreMasterDb: -6,
      setMasterDb: (db) => events.push(["master", db]),
      wait: async (milliseconds) => {
        events.push(["wait", milliseconds]);
        throw failure;
      },
      operation: () => {
        events.push(["operation"]);
      },
    }),
    (error) => error === failure,
  );

  assert.deepEqual(events, [
    ["master", -60],
    ["wait", 80],
    ["master", -6],
  ]);
});

test("pagehide cancels a pending graph operation and still restores master", async () => {
  const previousWindow = globalThis.window;
  const events = [];
  const listeners = new Map();
  let releaseWait;

  globalThis.window = {
    addEventListener(type, listener, options) {
      events.push(["listener-add", type, options]);
      listeners.set(type, listener);
    },
    removeEventListener(type, listener) {
      events.push(["listener-remove", type]);
      if (listeners.get(type) === listener) {
        listeners.delete(type);
      }
    },
  };

  try {
    const transition = runPresetGraphTransition({
      restoreMasterDb: -15,
      setMasterDb: (db) => events.push(["master", db]),
      wait: (milliseconds) => {
        events.push(["wait", milliseconds]);
        return new Promise((resolve) => {
          releaseWait = resolve;
        });
      },
      operation: () => {
        events.push(["operation"]);
      },
    });

    assert.equal(typeof listeners.get("pagehide"), "function");
    listeners.get("pagehide")();
    releaseWait();

    await assert.rejects(
      transition,
      (error) =>
        error instanceof Error &&
        error.name === "AbortError" &&
        /cancelled/i.test(error.message),
    );

    assert.deepEqual(events, [
      ["listener-add", "pagehide", { once: true }],
      ["master", -60],
      ["wait", 80],
      ["listener-remove", "pagehide"],
      ["master", -15],
    ]);
    assert.equal(listeners.has("pagehide"), false);
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
  }
});
