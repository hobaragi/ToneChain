const WAV_HEADER_BYTES = 44;
const PCM_BYTES_PER_SAMPLE = 2;
const UINT16_MAX = 0xffff;
const UINT32_MAX = 0xffffffff;

export type PcmAudioBuffer = Pick<
  AudioBuffer,
  "getChannelData" | "length" | "numberOfChannels" | "sampleRate"
>;

export function encodePcm16Wav(audioBuffer: PcmAudioBuffer): Blob {
  const channelCount = audioBuffer.numberOfChannels;
  const frameCount = audioBuffer.length;
  const sampleRate = audioBuffer.sampleRate;

  if (
    !Number.isInteger(channelCount) ||
    channelCount < 1 ||
    channelCount > 2
  ) {
    throw new Error("WAV로 저장할 오디오 채널 정보가 올바르지 않습니다.");
  }

  if (!Number.isInteger(frameCount) || frameCount < 1) {
    throw new Error("WAV로 저장할 오디오 샘플이 없습니다.");
  }

  if (
    !Number.isInteger(sampleRate) ||
    sampleRate < 1 ||
    sampleRate > UINT32_MAX
  ) {
    throw new Error("WAV로 저장할 샘플레이트가 올바르지 않습니다.");
  }

  const blockAlign = channelCount * PCM_BYTES_PER_SAMPLE;
  const byteRate = sampleRate * blockAlign;
  const dataBytes = frameCount * blockAlign;

  if (
    blockAlign > UINT16_MAX ||
    byteRate > UINT32_MAX ||
    !Number.isSafeInteger(dataBytes) ||
    dataBytes > UINT32_MAX - 36
  ) {
    throw new Error("녹음이 표준 WAV 파일 한 개로 저장하기에는 너무 큽니다.");
  }

  const channels = Array.from({ length: channelCount }, (_, channelIndex) => {
    const samples = audioBuffer.getChannelData(channelIndex);
    if (samples.length < frameCount) {
      throw new Error("WAV로 저장할 오디오 채널이 손상되었습니다.");
    }
    return samples;
  });

  let peak = 0;
  for (const samples of channels) {
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
      const sample = samples[frameIndex];
      if (Number.isFinite(sample)) {
        peak = Math.max(peak, Math.abs(sample));
      }
    }
  }
  const exportGain = peak > 1 ? 1 / peak : 1;

  const wav = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(wav);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  let byteOffset = WAV_HEADER_BYTES;
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    for (const samples of channels) {
      const sourceSample = samples[frameIndex];
      const finiteSample = Number.isFinite(sourceSample) ? sourceSample : 0;
      const sample = Math.min(1, Math.max(-1, finiteSample * exportGain));
      const pcmSample = Math.round(
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
      );
      view.setInt16(byteOffset, pcmSample, true);
      byteOffset += PCM_BYTES_PER_SAMPLE;
    }
  }

  return new Blob([wav], { type: "audio/wav" });
}

export function createRecordingWavFilename(now = new Date()): string {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("녹음 파일 이름에 사용할 시간이 올바르지 않습니다.");
  }

  const date = [
    now.getFullYear(),
    padNumber(now.getMonth() + 1, 2),
    padNumber(now.getDate(), 2),
  ].join("");
  const time = [
    [
      padNumber(now.getHours(), 2),
      padNumber(now.getMinutes(), 2),
      padNumber(now.getSeconds(), 2),
    ].join(""),
    padNumber(now.getMilliseconds(), 3),
  ].join("-");

  return `tonechain-dry-${date}-${time}.wav`;
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}

function padNumber(value: number, length: number): string {
  return String(value).padStart(length, "0");
}
