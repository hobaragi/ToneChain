import assert from "node:assert/strict";
import test from "node:test";

import {
  InputRecorder,
  ToneChainAudioEngine,
  createDefaultPedal,
} from "../app/lib/tonechain-audio.ts";

class FakeAudioParam {
  constructor(value = 1) {
    this.value = value;
    this.targets = [];
  }

  cancelScheduledValues() {}

  setTargetAtTime(value) {
    this.targets.push(value);
  }

  setValueAtTime(value) {
    this.value = value;
  }

  linearRampToValueAtTime(value) {
    this.value = value;
  }
}

class FakeNode {
  constructor() {
    this.connections = [];
  }

  connect(node) {
    this.connections.push(node);
    return node;
  }

  disconnect(node) {
    this.connections = node
      ? this.connections.filter((candidate) => candidate !== node)
      : [];
  }
}

class FakeGain extends FakeNode {
  constructor() {
    super();
    this.gain = new FakeAudioParam(1);
  }
}

class FakeAnalyser extends FakeNode {
  constructor(samples = [0]) {
    super();
    this.fftSize = 1024;
    this.smoothingTimeConstant = 0;
    this.samples = samples;
  }

  getFloatTimeDomainData(target) {
    target.fill(0);
    this.samples.forEach((sample, index) => {
      if (index < target.length) target[index] = sample;
    });
  }
}

class FakeFilter extends FakeNode {
  constructor() {
    super();
    this.type = "lowpass";
    this.frequency = new FakeAudioParam(350);
    this.Q = new FakeAudioParam(1);
    this.gain = new FakeAudioParam(0);
  }
}

class FakeBufferSource extends FakeNode {
  constructor(context) {
    super();
    this.context = context;
    this.buffer = null;
    this.loop = false;
    this.loopStart = 0;
    this.loopEnd = 0;
    this.onended = null;
  }

  start() {
    this.context.sourceStarts += 1;
  }

  stop() {
    this.context.sourceStops += 1;
  }
}

class FakeAudioContext {
  static instances = [];
  static analyserSamples = [0];

  constructor() {
    this.state = "running";
    this.currentTime = 1;
    this.destination = new FakeNode();
    this.sourceStarts = 0;
    this.sourceStops = 0;
    this.createdDelays = [];
    this.createdWaveShapers = [];
    this.closed = false;
    FakeAudioContext.instances.push(this);
  }

  createGain() {
    return new FakeGain();
  }

  createAnalyser() {
    return new FakeAnalyser(FakeAudioContext.analyserSamples);
  }

  createDynamicsCompressor() {
    const node = new FakeNode();
    node.threshold = new FakeAudioParam();
    node.knee = new FakeAudioParam();
    node.ratio = new FakeAudioParam();
    node.attack = new FakeAudioParam();
    node.release = new FakeAudioParam();
    return node;
  }

  createWaveShaper() {
    const node = new FakeNode();
    node.curve = null;
    node.oversample = "none";
    this.createdWaveShapers.push(node);
    return node;
  }

  createBiquadFilter() {
    return new FakeFilter();
  }

  createDelay() {
    const node = new FakeNode();
    node.delayTime = new FakeAudioParam(0);
    this.createdDelays.push(node);
    return node;
  }

  createBufferSource() {
    return new FakeBufferSource(this);
  }

  createMediaStreamSource() {
    return new FakeNode();
  }

  async decodeAudioData() {
    return { duration: 8 };
  }

  async resume() {
    this.state = "running";
  }

  async close() {
    this.closed = true;
    this.state = "closed";
  }
}

class FakeMediaRecorder {
  static isTypeSupported() {
    return true;
  }

  constructor() {
    this.state = "inactive";
    this.mimeType = "audio/webm;codecs=opus";
    this.ondataavailable = null;
    this.onerror = null;
    this.onstop = null;
  }

  start() {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"]) });
    this.onstop?.();
  }
}

const originalAudioContext = globalThis.AudioContext;
const originalMediaRecorder = globalThis.MediaRecorder;
const originalMediaDevices = globalThis.navigator?.mediaDevices;

function installAudioMocks(samples = [0]) {
  FakeAudioContext.instances = [];
  FakeAudioContext.analyserSamples = samples;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.MediaRecorder = FakeMediaRecorder;
}

function installMediaDevices(stream) {
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    configurable: true,
    value: {
      async getUserMedia() {
        return stream;
      },
      async enumerateDevices() {
        return [{ kind: "audioinput", deviceId: "usb", label: "USB" }];
      },
    },
  });
}

test.after(() => {
  globalThis.AudioContext = originalAudioContext;
  globalThis.MediaRecorder = originalMediaRecorder;
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    configurable: true,
    value: originalMediaDevices,
  });
});

test("Play 반복 호출은 BufferSource를 겹쳐 만들지 않는다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  await engine.loadRecording(new Blob(["take"]));
  const context = FakeAudioContext.instances.at(-1);

  await engine.play();
  await engine.play();
  await engine.play();
  assert.equal(context.sourceStarts, 1);

  engine.pause();
  await engine.play();
  assert.equal(context.sourceStarts, 2);
  await engine.dispose();
});

test("20회 재배치 뒤 화면 목록과 실제 오디오 체인 순서가 같다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  let uiOrder = ["overdrive", "ampCab", "delay"].map(createDefaultPedal);
  engine.setPedals(uiOrder);
  await engine.loadRecording(new Blob(["take"]));

  for (let index = 0; index < 20; index += 1) {
    const from = index % 2;
    const to = from + 1;
    const next = [...uiOrder];
    [next[from], next[to]] = [next[to], next[from]];
    uiOrder = next;
    engine.setPedals(uiOrder);
    assert.deepEqual(
      engine.currentChain.types,
      uiOrder.map((pedal) => pedal.type),
    );
  }

  await engine.dispose();
});

test("Delay 피드백은 생성 순간부터 70% 이하이고 최종 출력은 -1 dBFS 이하이다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  const delay = createDefaultPedal("delay");
  delay.params.feedback = 999;
  engine.setPedals([delay]);
  await engine.loadRecording(new Blob(["take"]));
  const context = FakeAudioContext.instances.at(-1);
  const delayNode = context.createdDelays[0];
  const feedbackNode = delayNode.connections.find((node) =>
    node.connections.includes(delayNode),
  );

  assert.ok(feedbackNode, "feedback node should be connected to the delay");
  assert.ok(feedbackNode.gain.value <= 0.7);

  const ceiling = 10 ** (-1 / 20);
  const limiterCurve = context.createdWaveShapers[0].curve;
  assert.ok(Math.max(...limiterCurve) <= ceiling + 1e-6);
  assert.ok(Math.min(...limiterCurve) >= -ceiling - 1e-6);
  await engine.dispose();
});

test("노브 변경은 기존 자동 음량 보정을 0 dB로 풀지 않는다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  const delay = createDefaultPedal("delay");
  engine.setPedals([delay]);
  await engine.loadRecording(new Blob(["take"]));

  engine.fxMatchGain.gain.value = 0.25;
  engine.fxMatchGain.gain.targets = [];
  delay.params.mix = 60;
  engine.setPedals([delay]);

  assert.equal(engine.fxMatchGain.gain.value, 0.25);
  assert.doesNotMatch(engine.fxMatchGain.gain.targets.join(","), /(^|,)1(,|$)/);
  await engine.dispose();
});

test("자동 음량 맞춤은 20 dB 큰 FX를 약 1 dB 안으로 낮춘다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  await engine.loadRecording(new Blob(["take"]));
  await engine.play();

  engine.dryAnalyser.samples = Array(1024).fill(0.1);
  engine.fxAnalyser.samples = Array(1024).fill(1);
  engine.fxMatchGain.gain.targets = [];
  engine.updateAutoMatch();

  const targetGain = engine.fxMatchGain.gain.targets.at(-1);
  const remainingDifferenceDb = 20 * Math.log10(targetGain * 10);
  assert.ok(Math.abs(remainingDifferenceDb) <= 1);
  await engine.dispose();
});

test("짧은 클리핑 피크를 RMS와 따로 잡고 녹음 뒤 입력을 닫는다", async () => {
  installAudioMocks([0.99, ...Array(2047).fill(0)]);
  const track = {
    readyState: "live",
    stopped: false,
    stop() {
      this.stopped = true;
      this.readyState = "ended";
    },
  };
  const stream = {
    getTracks: () => [track],
    getAudioTracks: () => [track],
  };
  installMediaDevices(stream);

  const recorder = new InputRecorder();
  await recorder.open("usb");
  assert.ok(recorder.getLevelDb() < -20);
  assert.ok(recorder.getPeakLevelDb() > -1);

  const blob = await recorder.record(1);
  assert.ok(blob.size > 0);
  assert.equal(track.stopped, true);
  assert.equal(FakeAudioContext.instances.at(-1).closed, true);
});
