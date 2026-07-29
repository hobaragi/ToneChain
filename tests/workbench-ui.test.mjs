import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [uiSource, cssSource] = await Promise.all([
  readFile(
    new URL("../app/components/ToneChainApp.tsx", import.meta.url),
    "utf8",
  ),
  readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
]);

function sectionBetween(source, startMarker, endMarker) {
  const startIndex = source.indexOf(startMarker);
  assert.notEqual(startIndex, -1, `${startMarker} section should exist`);

  const endIndex = source.indexOf(endMarker, startIndex + startMarker.length);
  assert.notEqual(endIndex, -1, `${endMarker} section should exist`);

  return source.slice(startIndex, endIndex);
}

test("예전 카드 이동·삭제 조작과 켜짐·꺼짐 글자를 제거한다", () => {
  assert.equal(uiSource.includes("movePedalBy"), false);

  const combinedSource = `${uiSource}\n${cssSource}`;
  for (const legacyClass of [
    "pedal-controls",
    "remove-pedal-button",
    "pedal-drag-handle",
  ]) {
    assert.equal(
      combinedSource.includes(legacyClass),
      false,
      `${legacyClass} should be removed`,
    );
  }

  const boardMarkup = sectionBetween(
    uiSource,
    'className="pedal-slot-grid"',
    'className="pedal-inspector"',
  );
  assert.doesNotMatch(boardMarkup, /켜짐|꺼짐/);
});

test("보관함 버튼 className에는 허용한 상태 클래스만 이어 붙인다", () => {
  const libraryButtonClass = sectionBetween(
    uiSource,
    'className={`library-pedal${',
    "style={",
  );

  assert.doesNotMatch(libraryButtonClass, /\}\}\$\{/);
  assert.equal((libraryButtonClass.match(/\}\$\{/g) ?? []).length, 2);
  assert.match(
    libraryButtonClass,
    /isInstalled \? " is-installed" : ""/,
  );
  assert.match(
    libraryButtonClass,
    /pendingPedalType === type \? " is-pending" : ""/,
  );
  assert.match(
    libraryButtonClass,
    /draggingType === type \? " is-dragging" : ""/,
  );
});
test("화면의 6칸 슬롯이 빈 자리 배치와 드롭 이동·교환에 연결된다", () => {
  const slotDropHandler = sectionBetween(
    uiSource,
    "const handleSlotDrop",
    "const handleTrashDrop",
  );
  assert.match(slotDropHandler, /payload\.source === "library"/);
  assert.match(slotDropHandler, /placePedal\(payload\.type, targetSlotIndex\)/);
  assert.match(slotDropHandler, /moveOrSwapPedal\(/);

  const boardMarkup = sectionBetween(
    uiSource,
    'className="pedal-slot-grid"',
    'className="pedal-inspector"',
  );
  assert.match(
    boardMarkup,
    /Array\.from\(\s*\{\s*length:\s*PEDALBOARD_SLOT_COUNT\s*\}/,
  );
  assert.match(boardMarkup, /data-slot-index=\{slotIndex\}/);
  assert.match(boardMarkup, /handleSlotDrop\(event, slotIndex\)/);
  assert.match(boardMarkup, /moveOrSwapPedal\(/);
  assert.match(uiSource, /setPedals\(pedalsInSignalOrder\(pedals\)\)/);
});

test("보드 아래 휴지통은 보드 카드만 드롭 삭제한다", () => {
  const trashDropHandler = sectionBetween(
    uiSource,
    "const handleTrashDrop",
    "const levelFeedback",
  );
  assert.match(trashDropHandler, /payload\?\.source === "board"/);
  assert.match(trashDropHandler, /removePedal\(payload\.type\)/);
  assert.doesNotMatch(trashDropHandler, /source === "library"/);

  const boardMarkup = sectionBetween(
    uiSource,
    'className="pedal-slot-grid"',
    'className="pedal-inspector"',
  );
  assert.match(boardMarkup, /draggingSource === "board"/);
  assert.match(boardMarkup, /trash-drop-zone/);
  assert.match(boardMarkup, /onDrop=\{handleTrashDrop\}/);
  assert.ok(
    boardMarkup.indexOf("trash-drop-zone") > boardMarkup.indexOf("</ol>"),
    "trash drop zone should render below the slot board",
  );
});

test("RotaryKnob은 step 범위를 지키며 포인터와 키보드로 조작된다", () => {
  const knobSource = sectionBetween(
    uiSource,
    "function roundKnobValue",
    "function getFriendlyAudioError",
  );

  assert.match(knobSource, /safeStep = step > 0 \? step : 1/);
  assert.match(knobSource, /Math\.round\(/);
  assert.match(
    knobSource,
    /clamp\(min \+ stepCount \* safeStep, min, max\)/,
  );
  assert.ok(
    (knobSource.match(/roundKnobValue\(/g) ?? []).length >= 3,
    "pointer and keyboard changes should both use step clamping",
  );

  assert.match(knobSource, /setPointerCapture\(event\.pointerId\)/);
  assert.match(knobSource, /hasPointerCapture\(event\.pointerId\)/);
  assert.match(knobSource, /releasePointerCapture\(event\.pointerId\)/);
  for (const key of [
    "Home",
    "End",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
  ]) {
    assert.match(knobSource, new RegExp(`event\\.key === "${key}"`));
  }
  assert.match(knobSource, /role="slider"/);
  assert.match(knobSource, /tabIndex=\{0\}/);
});

test("카드의 모든 노브는 장식이 아닌 실제 RotaryKnob으로 렌더된다", () => {
  const cardKnobs = sectionBetween(
    uiSource,
    'className="pedal-card-knobs"',
    'className="footswitch"',
  );

  assert.match(cardKnobs, /definition\.knobs\.map\(/);
  assert.match(cardKnobs, /<RotaryKnob/);
  assert.match(cardKnobs, /min=\{knob\.min\}/);
  assert.match(cardKnobs, /max=\{knob\.max\}/);
  assert.match(cardKnobs, /step=\{knob\.step\}/);
  assert.match(cardKnobs, /onChange=\{\(nextValue\)/);
  assert.doesNotMatch(cardKnobs, /aria-hidden/);
});
