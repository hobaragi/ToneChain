import assert from "node:assert/strict";
import test from "node:test";

import { cabinetDefinition } from "../app/lib/audio/effects/cabinet/cabinet.ts";
import {
  commitParameterDraft,
  formatParameterDraft,
  stepParameterValue,
} from "../app/lib/parameter-input.ts";

test("0.1 단위의 유효한 소수 입력을 그대로 보존한다", () => {
  assert.deepEqual(commitParameterDraft("8.9", 8, 0, 100, 0.1), {
    ok: true,
    value: 8.9,
  });
  assert.equal(formatParameterDraft(8.9, 0.1), "8.9");
});

test("빈 문자열과 유한하지 않은 숫자는 현재 값을 유지하며 거부한다", () => {
  for (const draft of ["", "   ", "NaN", "Infinity", "-Infinity", "1e309"]) {
    assert.deepEqual(commitParameterDraft(draft, 42.5, 0, 100, 0.1), {
      ok: false,
      value: 42.5,
    });
  }
});

test("범위를 벗어난 유효한 숫자는 최솟값과 최댓값으로 제한한다", () => {
  assert.deepEqual(commitParameterDraft("-12", 50, 0, 100, 0.1), {
    ok: true,
    value: 0,
  });
  assert.deepEqual(commitParameterDraft("125", 50, 0, 100, 0.1), {
    ok: true,
    value: 100,
  });
});

test("스텝 스냅은 0이 아니라 주어진 최솟값을 기준으로 한다", () => {
  assert.deepEqual(commitParameterDraft("0.34", 2.2, 0.3, 8, 0.1), {
    ok: true,
    value: 0.3,
  });
  assert.deepEqual(commitParameterDraft("0.35", 2.2, 0.3, 8, 0.1), {
    ok: true,
    value: 0.4,
  });
});

test("부동소수 오차를 입력 스텝의 정밀도로 정리한다", () => {
  assert.deepEqual(
    commitParameterDraft("0.30000000000000004", 0, 0, 1, 0.1),
    {
      ok: true,
      value: 0.3,
    },
  );
  assert.equal(formatParameterDraft(2, 0.1), "2.0");
});

test("Cabinet highCut은 coarse step을 유지하고 10Hz 단위로 정밀 입력한다", () => {
  const highCut = cabinetDefinition.knobs.find(
    (knob) => knob.key === "highCut",
  );

  assert.ok(highCut);
  assert.equal(highCut.step, 100);
  assert.equal(highCut.fineStep, 10);
  assert.deepEqual(
    commitParameterDraft(
      "6546",
      highCut.defaultValue,
      highCut.min,
      highCut.max,
      highCut.fineStep,
    ),
    {
      ok: true,
      value: 6550,
    },
  );
});

test("카드의 coarse 노브는 정밀 입력의 소수 오프셋을 대칭으로 보존한다", () => {
  assert.equal(stepParameterValue(9.9, 0, 100, 1, 8.9), 9.9);
  assert.equal(stepParameterValue(7.9, 0, 100, 1, 8.9), 7.9);
  assert.equal(stepParameterValue(100.9, 0, 100, 1, 99.9), 100);
  assert.equal(stepParameterValue(-0.1, 0, 100, 1, 0.9), 0);
});
