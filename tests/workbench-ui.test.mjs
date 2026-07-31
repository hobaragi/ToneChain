import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [uiSource, cssSource, fullscreenCssSource, boutiqueCssSource] =
  await Promise.all([
    readFile(
      new URL("../app/components/ToneChainApp.tsx", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/fullscreen.css", import.meta.url), "utf8"),
    readFile(new URL("../app/boutique-bench.css", import.meta.url), "utf8"),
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

  assert.match(knobSource, /stepParameterValue\(/);
  assert.match(knobSource, /anchor = min/);
  assert.match(knobSource, /drag\.startValue/);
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

test("보드는 승인된 실제 키를 골라 장식이 아닌 RotaryKnob으로 렌더한다", () => {
  const boardKnobSelection = sectionBetween(
    uiSource,
    "const boardKnobs =",
    "const isSelected",
  );
  assert.match(boardKnobSelection, /definition\.knobs\.filter\(/);
  assert.match(
    boardKnobSelection,
    /product\.boardKnobKeys\.includes\(knob\.key\)/,
  );

  const cardKnobs = sectionBetween(
    uiSource,
    'className="pedal-card-knobs"',
    'className="footswitch"',
  );

  assert.match(cardKnobs, /boardKnobs\.map\(/);
  assert.match(cardKnobs, /<RotaryKnob/);
  assert.match(cardKnobs, /key=\{knob\.key\}/);
  assert.match(cardKnobs, /min=\{knob\.min\}/);
  assert.match(cardKnobs, /max=\{knob\.max\}/);
  assert.match(cardKnobs, /step=\{knob\.step\}/);
  assert.match(cardKnobs, /onChange=\{\(nextValue\)/);
  assert.doesNotMatch(cardKnobs, /aria-hidden/);
});

test("상품 영문 파라미터 라벨은 네 UI 경로에서 프레젠테이션 조회를 사용한다", () => {
  const presetDiff = sectionBetween(
    uiSource,
    "function describePresetChange",
    "function snapshotSummary",
  );
  assert.match(
    presetDiff,
    /const label = getProductParameterLabel\(change\.type, change\.parameterKey\)/,
  );
  assert.doesNotMatch(presetDiff, /knob\?\.name/);

  const boardKnobs = sectionBetween(
    uiSource,
    'className="pedal-card-knobs"',
    'className="footswitch"',
  );
  assert.match(
    boardKnobs,
    /label=\{getProductParameterLabel\(\s*pedal\.type,\s*knob\.key,\s*\)\}/,
  );
  assert.doesNotMatch(boardKnobs, /label=\{knob\.name\}/);

  const portraitKnobs = sectionBetween(
    uiSource,
    'className="product-portrait-knobs"',
    'className={`product-portrait-status',
  );
  assert.match(
    portraitKnobs,
    /\{getProductParameterLabel\(\s*selectedPedal\.type,\s*knob\.key,\s*\)\}/,
  );
  assert.doesNotMatch(portraitKnobs, /\{knob\.name\}/);

  const precisionControls = sectionBetween(
    uiSource,
    'className="parameter-control-grid"',
    'className="product-bay-commerce"',
  );
  assert.match(
    precisionControls,
    /label=\{getProductParameterLabel\(\s*selectedPedal\.type,\s*knob\.key,\s*\)\}/,
  );
  assert.doesNotMatch(precisionControls, /label=\{knob\.name\}/);
});
test("ACTIVE/BYPASSED, LED와 풋스위치는 같은 enabled 상태를 따른다", () => {
  const boardMarkup = sectionBetween(
    uiSource,
    'className="pedal-slot-grid"',
    'id="pedal-inspector-drawer"',
  );

  assert.match(
    boardMarkup,
    /\{pedal\.enabled \? "ACTIVE" : "BYPASSED"\}/,
  );
  assert.match(
    boardMarkup,
    /className=\{`pedal-status-light\$\{[\s\S]*?pedal\.enabled \? " is-on" : ""[\s\S]*?\}`\}/,
  );

  const footswitch = sectionBetween(
    boardMarkup,
    'className="footswitch"',
    "</button>",
  );
  assert.match(footswitch, /aria-pressed=\{pedal\.enabled\}/);
});

test("Product Bay는 전체 파라미터와 안전한 판매 CTA를 제공한다", () => {
  const productBay = sectionBetween(
    uiSource,
    'className="parameter-tray-layout product-bay-layout"',
    'className="inspector-empty parameter-tray-empty"',
  );

  assert.match(productBay, /selectedDefinition\.knobs\.map\(/);
  assert.match(productBay, /<PrecisionParameterControl/);
  assert.match(productBay, /disabled=\{!selectedProduct\.purchaseUrl\}/);
  assert.match(productBay, /판매처로 이동/);
  assert.match(productBay, /브라우저 데모/);
  assert.doesNotMatch(uiSource, /공식 판매자 제공/);
});

test("워크벤치의 기술 제어 라벨은 대문자 영어로 렌더된다", () => {
  assert.match(
    uiSource,
    /<label htmlFor="audio-input-device">INPUT DEVICE<\/label>/,
  );
  assert.match(
    uiSource,
    /<label htmlFor="input-level-meter">INPUT LEVEL<\/label>/,
  );
  assert.match(
    uiSource,
    /<label htmlFor="master-volume">MASTER VOLUME<\/label>/,
  );
  assert.match(
    uiSource,
    /<span className="control-label">A\/B COMPARE<\/span>/,
  );
  assert.match(
    uiSource,
    /<span aria-hidden="true">↻<\/span>\s*8-SECOND LOOP/,
  );
  assert.match(uiSource, /<summary>COMPARE SETTINGS<\/summary>/);
  assert.match(uiSource, /<strong>AUTO LEVEL MATCH<\/strong>/);

  assert.doesNotMatch(
    uiSource,
    /<label htmlFor="audio-input-device">입력 장치<\/label>/,
  );
  assert.doesNotMatch(
    uiSource,
    /<label htmlFor="input-level-meter">입력 크기<\/label>/,
  );
  assert.doesNotMatch(
    uiSource,
    /<label htmlFor="master-volume">마스터 볼륨<\/label>/,
  );
});

test("부티크 타이포그래피는 display, body, technical 계층을 분리한다", () => {
  assert.match(
    boutiqueCssSource,
    /--bench-font-display:[\s\S]*?Bahnschrift[\s\S]*?sans-serif;/,
  );
  assert.match(
    boutiqueCssSource,
    /--bench-font-body:[\s\S]*?Segoe UI Variable Text[\s\S]*?Malgun Gothic/,
  );
  assert.match(
    boutiqueCssSource,
    /--bench-font-technical:[\s\S]*?Cascadia Mono[\s\S]*?Consolas/,
  );
  assert.match(
    boutiqueCssSource,
    /\.brand-lockup h1[\s\S]*?font-family: var\(--bench-font-display\)/,
  );
  assert.match(
    boutiqueCssSource,
    /font-variant-numeric: tabular-nums lining-nums/,
  );
  assert.doesNotMatch(boutiqueCssSource, /@import|\.woff2?\b/);
});
test("화면 카피는 B2B 평가 목적과 8초 Dry 계약을 유지한다", () => {
  assert.doesNotMatch(uiSource, /BUILD YOUR GUITAR TONE/);
  assert.doesNotMatch(uiSource, /기타 톤을 배우기 위한 도구/);
  assert.match(uiSource, /B2B 체험 도구/);
  assert.match(uiSource, /const RECORDING_MS = 8_000/);

  const recordingHandler = sectionBetween(
    uiSource,
    "const startRecording",
    "const handleExportRecording",
  );
  assert.match(
    recordingHandler,
    /\.record\(\s*RECORDING_MS,\s*\(progress, remainingMs\)/,
  );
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
    /id="pedal-inspector-drawer"[\s\S]*?aria-hidden=\{activeDrawer !== "inspector"\}[\s\S]*?inert=\{\s*activeDrawer !== "inspector" \|\|[\s\S]*?isPresetCompareReady \|\|[\s\S]*?isPresetTransitioning\s*\}/,
  );
});

test("library placement and pedal selection drive the expected drawers", () => {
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

  const trayHandler = sectionBetween(
    uiSource,
    "const openParameterTray",
    "const updatePedalParameter",
  );
  assert.match(trayHandler, /setActiveDrawer\("inspector"\)/);
  assert.match(trayHandler, /\.parameter-number-input/);
  assert.match(trayHandler, /firstNumberInput\?\.focus\(\)/);
  assert.match(trayHandler, /firstNumberInput\?\.select\(\)/);

  const pedalNameButton = sectionBetween(
    uiSource,
    'className="pedal-card-main"',
    'className="pedal-card-knobs"',
  );
  assert.match(pedalNameButton, /openParameterTray\(/);
  assert.match(pedalNameButton, /aria-expanded=/);
  assert.match(pedalNameButton, /aria-controls="pedal-inspector-drawer"/);
  assert.match(pedalNameButton, /정밀 조절/);
});

test("bottom precision tray validates decimal keyboard input and lock state", () => {
  const precisionControl = sectionBetween(
    uiSource,
    "function PrecisionParameterControl",
    "function getFriendlyAudioError",
  );
  assert.match(precisionControl, /useState\(\(\) =>\s*formatParameterDraft/);
  assert.match(precisionControl, /type="range"/);
  assert.match(precisionControl, /type="number"/);
  assert.match(precisionControl, /inputMode="decimal"/);
  assert.match(precisionControl, /aria-invalid=\{hasError\}/);
  assert.match(precisionControl, /event\.key === "Enter"/);
  assert.match(precisionControl, /event\.key === "Escape"/);
  assert.match(precisionControl, /event\.key === "ArrowUp"/);
  assert.match(precisionControl, /event\.key === "ArrowDown"/);
  assert.match(precisionControl, /commitParameterDraft\(/);

  const updateSource = sectionBetween(
    uiSource,
    "const updatePedalParameter",
    "const resetRecommendedChain",
  );
  const lockGuardIndex = updateSource.search(
    /if \(isPresetCompareReady \|\| isPresetTransitioning\)/,
  );
  const stateMutationIndex = updateSource.indexOf("setPedals(");
  assert.ok(lockGuardIndex >= 0);
  assert.ok(stateMutationIndex > lockGuardIndex);
  assert.match(updateSource, /presetTransitionBusyRef\.current/);
  assert.match(updateSource, /knobDefinition\.fineStep \?\? knobDefinition\.step/);
  assert.match(updateSource, /commitParameterDraft\(/);

  const trayMarkup = sectionBetween(
    uiSource,
    'id="pedal-inspector-drawer"',
    '<footer className="app-footer">',
  );
  assert.match(trayMarkup, /parameter-tray overlay-drawer/);
  assert.match(trayMarkup, /role="region"/);
  assert.match(trayMarkup, /<PrecisionParameterControl/);
  assert.match(trayMarkup, /step=\{knob\.fineStep \?\? knob\.step\}/);
  assert.match(
    trayMarkup,
    /disabled=\{\s*isPresetCompareReady \|\|\s*isPresetTransitioning\s*\}/,
  );
  assert.match(trayMarkup, /aria-label="정밀 조절 닫기"/);
});

test("compact desktop layout fixes the header, dock, pedals, and bottom tray", () => {
  const compactMarker = "/* Compact fixed workbench layout */";
  const compactIndex = fullscreenCssSource.indexOf(compactMarker);
  assert.ok(compactIndex >= 0);
  const compactCss = fullscreenCssSource.slice(compactIndex);

  assert.match(compactCss, /--topbar-height:\s*64px/);
  assert.match(compactCss, /--pedal-width:\s*136px/);
  assert.match(compactCss, /--pedal-height:\s*238px/);
  assert.match(
    compactCss,
    /\.app-header\s*\{[\s\S]*?position:\s*fixed/,
  );
  assert.match(
    compactCss,
    /grid-template-columns:\s*repeat\(6,\s*var\(--pedal-width\)\)/,
  );
  assert.match(compactCss, /width:\s*min\(360px,/);

  const fixedSlotCss = sectionBetween(
    compactCss,
    ".pedal-slot {",
    ".empty-slot-button,",
  );
  assert.match(fixedSlotCss, /width:\s*var\(--pedal-width\)/);
  assert.match(fixedSlotCss, /height:\s*var\(--pedal-height\)/);
  assert.match(fixedSlotCss, /min-height:\s*0/);
  assert.doesNotMatch(fixedSlotCss, /\bvh\b|\bvw\b|min-height:\s*300px/);

  const trayCss = sectionBetween(
    compactCss,
    ".pedal-inspector.overlay-drawer {",
    ".pedal-inspector.overlay-drawer.is-open",
  );
  assert.match(trayCss, /bottom:\s*12px/);
  assert.match(trayCss, /height:\s*var\(--parameter-tray-height\)/);
  assert.match(trayCss, /translateY\(calc\(100% \+ 28px\)\)/);
  assert.match(compactCss, /\.parameter-number-input:focus-visible/);
  assert.match(compactCss, /\.parameter-number-input:disabled/);
  assert.match(
    compactCss,
    /max-height:\s*max\(\s*120px,\s*calc\(50dvh - var\(--audio-dock-top\) - 80px\)\s*\)/,
  );

  const viewportHeight = 720;
  const topbarHeight = 64;
  const dockTop = topbarHeight + 12;
  const dockMaxHeight = viewportHeight / 2 - dockTop - 80;
  const pedalGridTop = topbarHeight + 84;
  const pedalGridBottom = viewportHeight - 46;
  const pedalTop =
    pedalGridTop + (pedalGridBottom - pedalGridTop - 238) / 2;
  assert.ok(
    dockTop + dockMaxHeight <= pedalTop - 12,
    "compact audio dock must clear the fixed pedal row at 1100×720",
  );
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
