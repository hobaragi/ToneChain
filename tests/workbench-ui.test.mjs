import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [uiSource, cssSource, fullscreenCssSource] = await Promise.all([
  readFile(
    new URL("../app/components/ToneChainApp.tsx", import.meta.url),
    "utf8",
  ),
  readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  readFile(new URL("../app/fullscreen.css", import.meta.url), "utf8"),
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
    'id="pedal-inspector-drawer"',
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
    'id="pedal-inspector-drawer"',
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
    'id="pedal-inspector-drawer"',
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

test("full-screen drawers preserve focus and exclusive open state", () => {
  assert.match(
    uiSource,
    /type ActiveDrawer = "library" \| "inspector" \| "presetCompare" \| null/,
  );
  assert.match(
    uiSource,
    /const \[activeDrawer, setActiveDrawer\] = useState<ActiveDrawer>/,
  );
  assert.match(
    uiSource,
    /libraryToggleRef = useRef<HTMLButtonElement \| null>/,
  );
  assert.match(
    uiSource,
    /inspectorTriggerRef = useRef<HTMLButtonElement \| null>/,
  );
  assert.match(
    uiSource,
    /presetCompareTriggerRef = useRef<HTMLButtonElement \| null>/,
  );
  assert.match(uiSource, /event\.key !== "Escape"/);
  assert.match(
    uiSource,
    /window\.addEventListener\("keydown", handleDrawerEscape\)/,
  );
  assert.match(
    uiSource,
    /window\.removeEventListener\("keydown", handleDrawerEscape\)/,
  );
  assert.match(uiSource, /libraryToggleRef\.current\?\.focus\(\)/);
  assert.match(uiSource, /inspectorTriggerRef\.current\?\.focus\(\)/);
  assert.match(uiSource, /presetCompareTriggerRef\.current\?\.focus\(\)/);
  assert.match(
    uiSource,
    /if \(closingDrawer === "library"\)[\s\S]*?else if \(closingDrawer === "inspector"\)[\s\S]*?presetCompareTriggerRef\.current\?\.focus\(\)/,
  );

  const libraryToggle = sectionBetween(
    uiSource,
    "ref={libraryToggleRef}",
    'id="pedal-library-drawer"',
  );
  assert.match(libraryToggle, /aria-expanded=\{activeDrawer === "library"\}/);
  assert.match(libraryToggle, /aria-controls="pedal-library-drawer"/);

  assert.match(
    uiSource,
    /id="pedal-library-drawer"[\s\S]*?aria-hidden=\{activeDrawer !== "library"\}[\s\S]*?inert=\{activeDrawer !== "library"\}/,
  );
  assert.match(
    uiSource,
    /id="preset-compare-drawer"[\s\S]*?aria-hidden=\{activeDrawer !== "presetCompare"\}[\s\S]*?inert=\{activeDrawer !== "presetCompare"\}/,
  );
  assert.match(
    uiSource,
    /id="pedal-inspector-drawer"[\s\S]*?aria-hidden=\{activeDrawer !== "inspector"\}[\s\S]*?inert=\{activeDrawer !== "inspector"\}/,
  );
});

test("library placement and pedal-name inspection drive the expected drawers", () => {
  const selectionHandler = sectionBetween(
    uiSource,
    "const selectPedalForPlacement",
    "const placePedal",
  );
  assert.match(selectionHandler, /setActiveDrawer\(null\)/);
  assert.match(selectionHandler, /requestAnimationFrame/);
  assert.match(
    selectionHandler,
    /querySelector<HTMLButtonElement>\("\.empty-slot-button"\)/,
  );

  const placeHandler = sectionBetween(
    uiSource,
    "const placePedal",
    "const handleEmptySlotClick",
  );
  assert.match(placeHandler, /setActiveDrawer\(null\)/);

  const pedalNameButton = sectionBetween(
    uiSource,
    'className="pedal-card-main"',
    'className="pedal-card-knobs"',
  );
  assert.match(pedalNameButton, /setActiveDrawer\("inspector"\)/);
  assert.match(pedalNameButton, /aria-expanded=/);
  assert.match(pedalNameButton, /aria-controls="pedal-inspector-drawer"/);
});

test("audio dock state classes and viewport board remain explicit", () => {
  assert.match(
    uiSource,
    /className=\{`recording-panel audio-dock\$\{[\s\S]*?hasRecording \? " is-complete" : ""/,
  );
  assert.match(
    uiSource,
    /className=\{`transport-panel audio-dock\$\{[\s\S]*?hasRecording \? " is-active" : ""/,
  );
  assert.match(uiSource, /<details className="dock-settings">/);
  assert.match(fullscreenCssSource, /width:\s*100vw/);
  assert.match(fullscreenCssSource, /height:\s*100dvh/);
  assert.match(fullscreenCssSource, /overflow:\s*hidden/);
  assert.match(fullscreenCssSource, /@media \(max-width:\s*1099px\)/);
  assert.match(
    fullscreenCssSource,
    /\.tonechain-app\s*\{[\s\S]*?height:\s*100dvh;[\s\S]*?min-height:\s*0;/,
  );
  assert.doesNotMatch(fullscreenCssSource, /min-height:\s*600px/);
  for (const selector of [
    "tonechain-app",
    "recording-panel",
    "transport-panel",
    "workspace",
    "pedal-workspace",
    "pedal-library",
    "pedalboard-panel",
    "pedal-inspector",
  ]) {
    assert.doesNotMatch(
      cssSource,
      new RegExp(`^\\.${selector}\\s*\\{`, "m"),
      `${selector} desktop layout should live in fullscreen.css only`,
    );
  }
});
