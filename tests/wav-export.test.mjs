import assert from "node:assert/strict";
import test from "node:test";

import {
  ToneChainAudioEngine,
  createRecordingWavFilename,
  encodePcm16Wav,
} from "../app/lib/tonechain-audio.ts";

function makeAudioBuffer(channels, sampleRate = 48_000) {
  const channelData = channels.map((samples) => Float32Array.from(samples));
  return {
    duration: channelData[0].length / sampleRate,
    length: channelData[0].length,
    numberOfChannels: channelData.length,
    sampleRate,
    getChannelData(channelIndex) {
      return channelData[channelIndex];
    },
  };
}

function readTag(view, offset) {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

test("PCM16 WAV 헤더와 스테레오 프레임 순서가 표준 형식과 일치한다", async () => {
  const blob = encodePcm16Wav(
    makeAudioBuffer([
      [-1, -0.5, 0],
      [1, 0.5, 0],
    ]),
  );
  const view = new DataView(await blob.arrayBuffer());

  assert.equal(blob.type, "audio/wav");
  assert.equal(blob.size, 44 + 3 * 2 * 2);
  assert.equal(readTag(view, 0), "RIFF");
  assert.equal(view.getUint32(4, true), blob.size - 8);
  assert.equal(readTag(view, 8), "WAVE");
  assert.equal(readTag(view, 12), "fmt ");
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 48_000);
  assert.equal(view.getUint32(28, true), 48_000 * 2 * 2);
  assert.equal(view.getUint16(32, true), 4);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(readTag(view, 36), "data");
  assert.equal(view.getUint32(40, true), 12);

  const samples = [];
  for (let offset = 44; offset < blob.size; offset += 2) {
    samples.push(view.getInt16(offset, true));
  }
  assert.deepEqual(samples, [
    -32_768,
    32_767,
    -16_384,
    16_384,
    0,
    0,
  ]);
});

test("범위 초과 피크는 전 채널을 같은 비율로 낮추고 비정상 값은 무음 처리한다", async () => {
  const blob = encodePcm16Wav(
    makeAudioBuffer([
      [2, -2, Number.NaN],
      [1, Number.POSITIVE_INFINITY, 0],
    ]),
  );
  const view = new DataView(await blob.arrayBuffer());
  const samples = [];

  for (let offset = 44; offset < blob.size; offset += 2) {
    samples.push(view.getInt16(offset, true));
  }

  assert.deepEqual(samples, [32_767, 16_384, -32_768, 0, 0, 0]);
});

test("지원 범위를 벗어난 채널과 손상된 채널 데이터는 거부한다", () => {
  assert.throws(
    () =>
      encodePcm16Wav(
        makeAudioBuffer([
          [0],
          [0],
          [0],
        ]),
      ),
    /채널 정보/,
  );

  assert.throws(
    () =>
      encodePcm16Wav({
        length: 2,
        numberOfChannels: 1,
        sampleRate: 48_000,
        getChannelData: () => Float32Array.from([0]),
      }),
    /손상/,
  );
});

test("파일명은 개인정보 없이 Windows-safe 로컬 시각을 사용한다", () => {
  const filename = createRecordingWavFilename(
    new Date(2026, 6, 30, 15, 30, 45, 123),
  );

  assert.equal(filename, "tonechain-dry-20260730-153045-123.wav");
  assert.doesNotMatch(filename, /[<>:"\/\\|?*]/);
  assert.throws(
    () => createRecordingWavFilename(new Date(Number.NaN)),
    /시간/,
  );
});

test("엔진은 현재 Dry 버퍼만 내보내고 재생·비교 상태를 바꾸지 않는다", async () => {
  const engine = new ToneChainAudioEngine();
  assert.throws(() => engine.exportRecordingWav(), /먼저 기타 소리/);

  engine.buffer = makeAudioBuffer([[0.25, -0.25]]);
  engine.playing = true;
  engine.pausedOffset = 1.25;
  engine.compareMode = "fx";

  const blob = engine.exportRecordingWav();

  assert.equal(blob.type, "audio/wav");
  assert.equal(engine.playing, true);
  assert.equal(engine.pausedOffset, 1.25);
  assert.equal(engine.compareMode, "fx");

  await engine.dispose();
  assert.throws(() => engine.exportRecordingWav(), /먼저 기타 소리/);
});
