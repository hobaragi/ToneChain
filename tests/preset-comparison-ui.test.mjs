import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [uiSource, presetCssSource, presetTransitionSource] = await Promise.all([
  readFile(
    new URL("../app/components/ToneChainApp.tsx", import.meta.url),
    "utf8",
  ),
  readFile(
    new URL("../app/preset-comparison.module.css", import.meta.url),
    "utf8",
  ),
  readFile(
    new URL("../app/lib/preset-transition.ts", import.meta.url),
    "utf8",
  ),
]);

function sectionBetween(source, startMarker, endMarker) {
  const startIndex = source.indexOf(startMarker);
  assert.notEqual(startIndex, -1, `${startMarker} section should exist`);

  const endIndex = source.indexOf(endMarker, startIndex + startMarker.length);
  assert.notEqual(endIndex, -1, `${endMarker} section should exist`);

  return source.slice(startIndex, endIndex);
}

test("preset comparison is an opt-in recorded-transport action", () => {
  assert.match(
    uiSource,
    /const \[isPresetCompareMode, setIsPresetCompareMode\] = useState\(false\)/,
  );
  assert.match(
    uiSource,
    /type ActiveDrawer = "library" \| "inspector" \| "presetCompare" \| null/,
  );
  assert.match(uiSource, /aria-controls="preset-compare-drawer"/);
  assert.match(uiSource, /aria-pressed=\{isPresetCompareMode\}/);
  assert.match(
    uiSource,
    /aria-expanded=\{activeDrawer === "presetCompare"\}/,
  );

  const transportIndex = uiSource.indexOf('className="transport-topline"');
  const triggerIndex = uiSource.indexOf("체인 프리셋 비교", transportIndex);
  const rerecordIndex = uiSource.indexOf("↻ 재녹음", transportIndex);
  assert.ok(transportIndex >= 0);
  assert.ok(triggerIndex > transportIndex);
  assert.ok(triggerIndex < rerecordIndex);
});

test("ordinary Dry/FX controls cannot override active preset mode", () => {
  const chooseSource = sectionBetween(
    uiSource,
    "const chooseCompareMode",
    "const choosePresetCompareSide",
  );
  const guardIndex = chooseSource.indexOf("if (isPresetCompareMode)");
  const stateChangeIndex = chooseSource.indexOf("setCompareMode(mode)");
  assert.ok(guardIndex >= 0, "chooseCompareMode should guard preset mode");
  assert.ok(
    stateChangeIndex > guardIndex,
    "the preset-mode guard should run before changing Dry/FX state",
  );
  assert.match(
    chooseSource,
    /if \(isPresetCompareMode\) \{\s*return;\s*\}/,
  );

  const ordinaryCompareSource = sectionBetween(
    uiSource,
    'aria-label="원음과 이펙터 소리 비교"',
    '<details className="dock-settings">',
  );
  assert.match(ordinaryCompareSource, /chooseCompareMode\("dry"\)/);
  assert.match(ordinaryCompareSource, /chooseCompareMode\("fx"\)/);
  assert.equal(
    (
      ordinaryCompareSource.match(
        /disabled=\{isPresetCompareMode\}/g,
      ) ?? []
    ).length,
    2,
    "both ordinary compare buttons should be disabled during preset mode",
  );
});

test("graph rebuilds use one muted, serialized transition boundary", () => {
  assert.match(
    uiSource,
    /import \{\s*runPresetGraphTransition\s*\} from "\.\.\/lib\/preset-transition"/,
  );
  assert.match(uiSource, /presetTransitionBusyRef = useRef\(false\)/);
  assert.match(
    uiSource,
    /const \[isPresetTransitioning, setIsPresetTransitioning\] = useState\(false\)/,
  );

  const safeTransitionSource = sectionBetween(
    uiSource,
    "const runSafePresetTransition",
    "const enterPresetComparison",
  );
  const busyGuardIndex = safeTransitionSource.indexOf(
    "if (presetTransitionBusyRef.current)",
  );
  const transitionIndex = safeTransitionSource.indexOf(
    "await runPresetGraphTransition(",
  );
  assert.ok(busyGuardIndex >= 0);
  assert.ok(transitionIndex > busyGuardIndex);
  assert.match(
    safeTransitionSource,
    /if \(presetTransitionBusyRef\.current\) \{\s*return false;\s*\}/,
  );
  assert.match(
    safeTransitionSource,
    /presetTransitionBusyRef\.current = true/,
  );
  assert.match(safeTransitionSource, /setIsPresetTransitioning\(true\)/);
  assert.match(
    safeTransitionSource,
    /runPresetGraphTransition\(\s*engine,\s*masterDb,\s*\(\) =>\s*operation\(engine\),?\s*\)/,
  );
  assert.match(
    safeTransitionSource,
    /finally \{[\s\S]*?presetTransitionBusyRef\.current = false[\s\S]*?setIsPresetTransitioning\(false\)/,
  );

  const transitionHandlers = [
    sectionBetween(
      uiSource,
      "const enterPresetComparison",
      "const capturePresetBefore",
    ),
    sectionBetween(
      uiSource,
      "const capturePresetAfter",
      "const editPresetAfter",
    ),
    sectionBetween(
      uiSource,
      "const editPresetAfter",
      "const exitPresetComparison",
    ),
    sectionBetween(
      uiSource,
      "const exitPresetComparison",
      "const selectPedalForPlacement",
    ),
  ];
  const graphOperations = [
    /\.startPresetComparison\(/,
    /\.startPresetComparison\(/,
    /\.stopPresetComparison\(/,
    /\.stopPresetComparison\(/,
  ];

  transitionHandlers.forEach((handlerSource, index) => {
    const helperIndex = handlerSource.indexOf(
      "const transitioned = await runSafePresetTransition(",
    );
    const graphIndex = handlerSource.search(graphOperations[index]);
    const failureGuardIndex = handlerSource.indexOf("if (!transitioned)");
    assert.ok(helperIndex >= 0, `transition handler ${index + 1} should use helper`);
    assert.ok(graphIndex > helperIndex);
    assert.ok(failureGuardIndex > graphIndex);
    assert.match(
      handlerSource,
      /if \(!transitioned\) \{\s*return;\s*\}/,
    );
  });

  assert.equal(
    (
      uiSource.match(
        /const transitioned = await runSafePresetTransition\(/g,
      ) ?? []
    ).length,
    4,
  );
  assert.match(
    uiSource,
    /disabled=\{[^}\n]*isPresetTransitioning[^}\n]*\}/,
  );
  assert.match(
    uiSource,
    /inert=\{[^}\n]*isPresetTransitioning[^}\n]*\}/,
  );
});

test("pagehide cancellation guards the graph operation after the mute wait", () => {
  assert.match(
    presetTransitionSource,
    /addEventListener\(\s*"pagehide",\s*cancelPendingTransition/,
  );
  assert.match(
    presetTransitionSource,
    /removeEventListener\(\s*"pagehide",\s*cancelPendingTransition/,
  );
  const waitIndex = presetTransitionSource.indexOf(
    "await wait(PRESET_TRANSITION_WAIT_MS)",
  );
  const cancellationIndex = presetTransitionSource.indexOf("if (cancelled)");
  const operationIndex = presetTransitionSource.indexOf(
    "await options.operation()",
  );
  assert.ok(waitIndex >= 0);
  assert.ok(cancellationIndex > waitIndex);
  assert.ok(operationIndex > cancellationIndex);
  assert.match(presetTransitionSource, /cancellationError\.name = "AbortError"/);
});

test("entry and A/B capture preserve the fair-comparison state contract", () => {
  const enterSource = sectionBetween(
    uiSource,
    "const enterPresetComparison",
    "const capturePresetBefore",
  );
  assert.match(enterSource, /pedals: clonePresetPedals\(pedals\)/);
  assert.match(enterSource, /compareMode,/);
  assert.match(enterSource, /autoMatch,/);
  assert.match(enterSource, /setIsPresetCompareMode\(true\)/);
  assert.match(enterSource, /setCompareMode\("fx"\)/);
  assert.match(enterSource, /setAutoMatch\(true\)/);
  assert.match(enterSource, /engine\?\.setCompare\("fx"\)/);
  assert.match(enterSource, /engine\?\.setAutoMatch\(true\)/);
  assert.match(
    enterSource,
    /currentDrawer === "presetCompare" \? null : "presetCompare"/,
    "clicking the active trigger should only close its drawer",
  );

  const beforeSource = sectionBetween(
    uiSource,
    "const capturePresetBefore",
    "const capturePresetAfter",
  );
  assert.match(beforeSource, /clonePresetPedals\(pedals\)/);
  assert.match(beforeSource, /setPresetBefore\(nextBefore\)/);
  assert.match(beforeSource, /setPresetAfter\(null\)/);
  assert.match(beforeSource, /setPresetCompareReady\(false\)/);

  const afterSource = sectionBetween(
    uiSource,
    "const capturePresetAfter",
    "const editPresetAfter",
  );
  const equalityGuardIndex = afterSource.indexOf(
    "arePresetPedalsEqual(presetBefore, nextAfter)",
  );
  const engineStartIndex = afterSource.indexOf("engine.startPresetComparison(");
  assert.ok(equalityGuardIndex >= 0);
  assert.ok(engineStartIndex > equalityGuardIndex);
  assert.match(
    afterSource,
    /engine\.startPresetComparison\(\s*pedalsInSignalOrder\(presetBefore\),\s*pedalsInSignalOrder\(nextAfter\),\s*"a",\s*\)/,
  );
  assert.match(afterSource, /setPresetAfter\(nextAfter\)/);
  assert.match(afterSource, /setPresetCompareReady\(true\)/);
  assert.match(afterSource, /setPedals\(clonePresetPedals\(presetBefore\)\)/);
  assert.match(afterSource, /A와 B가 같아요/);
});

test("side switching, B re-edit and explicit exit update audio and UI together", () => {
  const sideSource = sectionBetween(
    uiSource,
    "const choosePresetCompareSide",
    "const enterPresetComparison",
  );
  assert.match(sideSource, /engineRef\.current\?\.setPresetCompareSide\(side\)/);
  assert.match(sideSource, /setPresetCompareSideState\(side\)/);
  assert.match(
    sideSource,
    /clonePresetPedals\(side === "a" \? presetBefore : presetAfter\)/,
  );

  const editSource = sectionBetween(
    uiSource,
    "const editPresetAfter",
    "const exitPresetComparison",
  );
  assert.match(editSource, /const editableAfter = clonePresetPedals\(presetAfter\)/);
  assert.match(
    editSource,
    /\.stopPresetComparison\(\s*pedalsInSignalOrder\(editableAfter\),\s*\)/,
  );
  assert.match(editSource, /setPedals\(editableAfter\)/);
  assert.match(editSource, /setPresetAfter\(null\)/);
  assert.match(editSource, /setPresetCompareReady\(false\)/);
  assert.doesNotMatch(editSource, /setPresetBefore\(/);

  const exitSource = sectionBetween(
    uiSource,
    "const exitPresetComparison",
    "const selectPedalForPlacement",
  );
  assert.match(
    exitSource,
    /\.stopPresetComparison\(\s*pedalsInSignalOrder\(entry\.pedals\),\s*\)/,
  );
  assert.match(exitSource, /setPedals\(clonePresetPedals\(entry\.pedals\)\)/);
  assert.match(exitSource, /setCompareMode\(entry\.compareMode\)/);
  assert.match(exitSource, /setAutoMatch\(entry\.autoMatch\)/);
  assert.match(exitSource, /setIsPresetCompareMode\(false\)/);
  assert.match(exitSource, /presetCompareEntryRef\.current = null/);
  assert.doesNotMatch(exitSource, /setPresetBefore\(/);
  assert.doesNotMatch(exitSource, /setPresetAfter\(/);
});

test("ready comparison locks editing and replaces Dry/FX with A/B sides", () => {
  const rerecordSource = sectionBetween(
    uiSource,
    "const handleRerecord",
    "const handlePlayPause",
  );
  assert.match(
    rerecordSource,
    /inputStatus === "opening"[\s\S]*?isPresetCompareMode[\s\S]*?isPresetTransitioning/,
  );
  assert.match(
    uiSource,
    /disabled=\{\s*!hasRecording \|\|\s*inputStatus === "opening" \|\|\s*isPresetCompareMode \|\|\s*isPresetTransitioning\s*\}/,
  );

  const boardSource = sectionBetween(
    uiSource,
    "className={`pedalboard-panel${",
    'id="preset-compare-drawer"',
  );
  assert.match(
    boardSource,
    /isPresetCompareReady \? " is-locked" : ""/,
  );
  assert.match(
    boardSource,
    /aria-disabled=\{\s*isPresetCompareReady \|\| isPresetTransitioning\s*\}/,
  );
  assert.match(
    boardSource,
    /inert=\{isPresetCompareReady \|\| isPresetTransitioning\}/,
  );
  assert.match(boardSource, /className="preset-board-lock"/);

  assert.match(
    uiSource,
    /aria-label="Before와 After 체인 프리셋 비교"/,
  );
  assert.match(uiSource, /choosePresetCompareSide\("a"\)/);
  assert.match(uiSource, /choosePresetCompareSide\("b"\)/);
  assert.match(uiSource, /disabled=\{isPresetCompareMode\}/);
  assert.match(
    uiSource,
    /disabled=\{isPresetCompareReady \|\| isPresetTransitioning\}/,
  );
});

test("the non-modal drawer is inert when closed and returns keyboard focus", () => {
  assert.match(uiSource, /presetCompareTriggerRef = useRef<HTMLButtonElement \| null>/);
  assert.match(uiSource, /event\.key !== "Escape"/);
  assert.match(uiSource, /presetCompareTriggerRef\.current\?\.focus\(\)/);
  assert.match(
    uiSource,
    /id="preset-compare-drawer"[\s\S]*?aria-labelledby="preset-compare-title"[\s\S]*?aria-hidden=\{activeDrawer !== "presetCompare"\}[\s\S]*?inert=\{activeDrawer !== "presetCompare"\}/,
  );
  assert.match(uiSource, /aria-label="체인 프리셋 비교 패널 닫기"/);
  assert.match(
    uiSource,
    /className="preset-compare-status"[\s\S]*?role="status"[\s\S]*?aria-live="polite"/,
  );

  const closeButtonSource = sectionBetween(
    uiSource,
    'aria-labelledby="preset-compare-title"',
    '<div className="preset-compare-heading">',
  );
  assert.match(closeButtonSource, /setActiveDrawer\(null\)/);
  assert.match(
    closeButtonSource,
    /presetCompareTriggerRef\.current\?\.focus\(\)/,
  );
  assert.doesNotMatch(closeButtonSource, /exitPresetComparison/);
});

test("the CSS module matches the integrated class contract", () => {
  assert.match(
    uiSource,
    /import comparisonStyles from "\.\.\/preset-comparison\.module\.css"/,
  );
  assert.match(
    uiSource,
    /className=\{`tonechain-app \$\{comparisonStyles\.scope\}`\}/,
  );
  assert.match(presetCssSource, /^\.scope\s+:global\(/m);

  for (const selectorFragment of [
    "transport-topline-actions",
    "preset-compare-trigger",
    "preset-compare.overlay-drawer",
    "preset-snapshot-grid",
    "preset-snapshot-card.is-selected",
    "preset-compare-status",
    "preset-diff-list",
    "preset-compare-actions",
    "preset-board-lock",
    "pedalboard-panel.is-locked",
  ]) {
    assert.ok(
      presetCssSource.includes(selectorFragment),
      `${selectorFragment} should be styled in the scoped module`,
    );
  }

  assert.match(
    presetCssSource,
    /@media \(max-height: 720px\) and \(min-width: 1100px\)/,
  );
  assert.match(presetCssSource, /top:\s*280px/);
  assert.match(presetCssSource, /overflow-y:\s*auto/);
  assert.match(presetCssSource, /:focus-visible/);
  assert.match(presetCssSource, /@media \(forced-colors: active\)/);
});
