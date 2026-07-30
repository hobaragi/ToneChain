import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const uiSource = await readFile(
  new URL("../app/components/ToneChainApp.tsx", import.meta.url),
  "utf8",
);

function sectionBetween(source, startMarker, endMarker) {
  const startIndex = source.indexOf(startMarker);
  assert.notEqual(startIndex, -1, `${startMarker} section should exist`);

  const endIndex = source.indexOf(endMarker, startIndex + startMarker.length);
  assert.notEqual(endIndex, -1, `${endMarker} section should exist`);

  return source.slice(startIndex, endIndex);
}

test("Dry WAV 저장은 사용자 클릭 안에서 로컬 Blob 다운로드만 시작한다", () => {
  const handler = sectionBetween(
    uiSource,
    "const handleExportRecording",
    "const handleRerecord",
  );

  assert.match(handler, /engine\.exportRecordingWav\(\)/);
  assert.match(handler, /createRecordingWavFilename\(\)/);
  assert.match(handler, /URL\.createObjectURL\(wavBlob\)/);
  assert.match(handler, /document\.createElement\("a"\)/);
  assert.match(handler, /downloadLink\.download = filename/);
  assert.match(handler, /document\.body\.append\(downloadLink\)/);
  assert.match(handler, /downloadLink\.click\(\)/);
  assert.match(handler, /downloadLink\?\.remove\(\)/);
  assert.match(handler, /window\.setTimeout\(/);
  assert.match(handler, /URL\.revokeObjectURL\(scheduledObjectUrl\)/);
  assert.match(handler, /다운로드를 시작했어요/);
  assert.doesNotMatch(handler, /\bfetch\s*\(|sendBeacon|FormData/);
});

test("Blob URL은 지연 해제와 페이지 종료 정리에서 정확히 추적된다", () => {
  assert.match(
    uiSource,
    /downloadObjectUrlsRef = useRef\(new Set<string>\(\)\)/,
  );
  assert.match(
    uiSource,
    /downloadObjectUrlsRef\.current\.add\(objectUrl\)/,
  );

  const cleanup = sectionBetween(
    uiSource,
    "const cleanUpAudio",
    'window.addEventListener("pagehide"',
  );
  assert.match(cleanup, /for \(const objectUrl of downloadObjectUrlsRef\.current\)/);
  assert.match(cleanup, /URL\.revokeObjectURL\(objectUrl\)/);
  assert.match(cleanup, /downloadObjectUrlsRef\.current\.clear\(\)/);
});

test("저장 버튼은 비교와 재녹음 사이에 있고 형식·개인정보 안내를 제공한다", () => {
  const transportHeader = sectionBetween(
    uiSource,
    'className="transport-topline"',
    'className="transport-main"',
  );
  const compareIndex = transportHeader.indexOf("체인 프리셋 비교");
  const exportIndex = transportHeader.indexOf("Dry WAV 저장");
  const rerecordIndex = transportHeader.indexOf("↻ 재녹음");

  assert.ok(compareIndex >= 0);
  assert.ok(exportIndex > compareIndex);
  assert.ok(rerecordIndex > exportIndex);
  assert.match(transportHeader, /onClick=\{handleExportRecording\}/);
  assert.match(transportHeader, /disabled=\{!hasRecording\}/);
  assert.match(
    transportHeader,
    /aria-label="녹음한 8초 Dry 원음을 WAV 파일로 저장"/,
  );
  assert.match(
    transportHeader,
    /aria-describedby="recording-export-help"/,
  );
  assert.match(transportHeader, /role="status"/);
  assert.match(transportHeader, /aria-live="polite"/);
  assert.match(transportHeader, /서버로 전송하지 않습니다/);
  assert.match(
    uiSource,
    /앱 내 원음: 브라우저 메모리 · 새로고침 시 삭제/,
  );
});
