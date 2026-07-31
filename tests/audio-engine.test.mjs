import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import {
  EFFECT_CATEGORY_DEFINITIONS,
  EFFECT_PLUGINS,
  InputRecorder,
  PEDAL_DEFINITIONS,
  PEDAL_TYPES,
  REVERB_FEEDBACK_MAX,
  ToneChainAudioEngine,
  createDefaultPedal,
  createPedalModule,
  getEffectPlugin,
  getReverbAudioParameters,
} from "../app/lib/tonechain-audio.ts";

class FakeAudioParam {
  constructor(value = 1) {
    this.value = value;
    this.targets = [];
    this.linearRamps = [];
  }

  cancelScheduledValues() {}

  setTargetAtTime(value) {
    this.targets.push(value);
  }

  setValueAtTime(value) {
    this.value = value;
  }

  linearRampToValueAtTime(value, endTime) {
    this.linearRamps.push({ value, endTime });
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
    this.createdAnalysers = [];
    this.createdDelays = [];
    this.createdGains = [];
    this.createdWaveShapers = [];
    this.closed = false;
    FakeAudioContext.instances.push(this);
  }

  createGain() {
    const gain = new FakeGain();
    this.createdGains.push(gain);
    return gain;
  }

  createAnalyser() {
    const analyser = new FakeAnalyser(FakeAudioContext.analyserSamples);
    this.createdAnalysers.push(analyser);
    return analyser;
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

function canReachNode(start, target, visited = new Set()) {
  if (start === target) return true;
  if (visited.has(start)) return false;
  visited.add(start);
  return start.connections.some((next) =>
    canReachNode(next, target, visited),
  );
}

function feedbackCycleGains(context) {
  return context.createdGains.filter((gain) =>
    gain.connections.some((next) => canReachNode(next, gain)),
  );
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

  assert.equal(engine.getIsPresetComparisonActive(), false);
  await engine.play();
  await engine.play();
  await engine.play();
  assert.equal(context.sourceStarts, 1);

  engine.pause();
  await engine.play();
  assert.equal(context.sourceStarts, 2);
  await engine.dispose();
});

test("Dry 출력은 0 dB Master에서 unity이고 출력에 직접 연결된다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  await engine.loadRecording(new Blob(["take"]));
  const context = FakeAudioContext.instances.at(-1);

  assert.equal(engine.masterGain.gain.value, 1);
  assert.deepEqual(engine.masterGain.connections, [context.destination]);
  assert.equal(context.createdWaveShapers.length, 0);

  engine.setMasterDb(-6);
  assert.ok(
    Math.abs(engine.masterGain.gain.targets.at(-1) - 10 ** (-6 / 20)) < 1e-6,
  );

  engine.setMasterDb(6);
  assert.equal(engine.masterGain.gain.targets.at(-1), 1);

  engine.setMasterDb(Number.NaN);
  assert.equal(engine.masterGain.gain.targets.at(-1), 1);

  await engine.dispose();
});

test("프리셋 비교는 하나의 재생 소스를 A/B 두 체인에 동시에 연결한다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  engine.setPedals([
    createDefaultPedal("overdrive"),
    createDefaultPedal("amp"),
  ]);
  await engine.loadRecording(new Blob(["take"]));
  await engine.play();

  const context = FakeAudioContext.instances.at(-1);
  const source = engine.source;
  const sourceStarts = context.sourceStarts;
  const before = [
    createDefaultPedal("overdrive"),
    createDefaultPedal("amp"),
    createDefaultPedal("delay"),
  ];
  const after = [
    createDefaultPedal("distortion"),
    createDefaultPedal("cabinet"),
    createDefaultPedal("reverb"),
  ];

  engine.startPresetComparison(before, after, "a");

  assert.equal(engine.getIsPresetComparisonActive(), true);
  assert.equal(context.sourceStarts, sourceStarts);
  assert.equal(engine.source, source);
  assert.deepEqual(engine.presetComparison.a.chain.types, [
    "overdrive",
    "amp",
    "delay",
  ]);
  assert.deepEqual(engine.presetComparison.b.chain.types, [
    "distortion",
    "cabinet",
    "reverb",
  ]);
  assert.equal(engine.presetComparison.a.selectGain.gain.value, 1);
  assert.equal(engine.presetComparison.b.selectGain.gain.value, 0);
  assert.ok(source.connections.includes(engine.dryInput));
  assert.ok(source.connections.includes(engine.fxInput));
  assert.ok(
    canReachNode(engine.fxInput, engine.presetComparison.a.chain.input),
  );
  assert.ok(
    canReachNode(engine.fxInput, engine.presetComparison.b.chain.input),
  );

  await engine.dispose();
});

test("프리셋 side 전환은 source와 체인을 유지하고 40ms 상보 gain만 바꾼다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  await engine.loadRecording(new Blob(["take"]));
  engine.startPresetComparison(
    [createDefaultPedal("overdrive"), createDefaultPedal("amp")],
    [createDefaultPedal("distortion"), createDefaultPedal("cabinet")],
    "a",
  );
  await engine.play();

  const context = FakeAudioContext.instances.at(-1);
  const sourceStarts = context.sourceStarts;
  const comparison = engine.presetComparison;
  const source = engine.source;

  engine.setPresetCompareSide("b");

  assert.equal(context.sourceStarts, sourceStarts);
  assert.equal(engine.source, source);
  assert.equal(engine.presetComparison, comparison);
  assert.equal(comparison.a.selectGain.gain.value, 0);
  assert.equal(comparison.b.selectGain.gain.value, 1);
  assert.deepEqual(comparison.a.selectGain.gain.linearRamps.at(-1), {
    value: 0,
    endTime: context.currentTime + 0.04,
  });
  assert.deepEqual(comparison.b.selectGain.gain.linearRamps.at(-1), {
    value: 1,
    endTime: context.currentTime + 0.04,
  });

  engine.setPresetCompareSide("a");
  assert.equal(context.sourceStarts, sourceStarts);
  assert.equal(comparison.a.selectGain.gain.value, 1);
  assert.equal(comparison.b.selectGain.gain.value, 0);
  await engine.dispose();
});

test("프리셋 A/B rolling 음량은 같은 Dry를 기준으로 독립 보정된다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  await engine.loadRecording(new Blob(["take"]));
  engine.startPresetComparison(
    [createDefaultPedal("overdrive")],
    [createDefaultPedal("distortion")],
    "a",
  );
  await engine.play();

  engine.dryAnalyser.samples = Array(1024).fill(0.1);
  engine.presetComparison.a.analyser.samples = Array(1024).fill(1);
  engine.presetComparison.b.analyser.samples = Array(1024).fill(0.01);
  engine.presetComparison.a.matchGain.gain.targets = [];
  engine.presetComparison.b.matchGain.gain.targets = [];
  engine.updateAutoMatch();

  const aTarget =
    engine.presetComparison.a.matchGain.gain.targets.at(-1);
  const bTarget =
    engine.presetComparison.b.matchGain.gain.targets.at(-1);
  assert.ok(Math.abs(aTarget - 0.1) < 0.001);
  assert.ok(Math.abs(bTarget - 10 ** (6 / 20)) < 0.001);
  assert.notEqual(aTarget, bTarget);
  await engine.dispose();
});

test("프리셋 비교 seek는 양쪽 처리 상태를 함께 새로 만들고 source는 한 번만 재시작한다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  await engine.loadRecording(new Blob(["take"]));
  engine.startPresetComparison(
    [createDefaultPedal("delay")],
    [createDefaultPedal("reverb")],
    "b",
  );
  await engine.play();

  const context = FakeAudioContext.instances.at(-1);
  const previous = engine.presetComparison;
  const sourceStarts = context.sourceStarts;
  engine.seek(3);

  assert.equal(context.sourceStarts, sourceStarts + 1);
  assert.notEqual(engine.presetComparison, previous);
  assert.equal(previous.a.selectGain.connections.length, 0);
  assert.equal(previous.b.selectGain.connections.length, 0);
  assert.equal(engine.presetComparison.a.selectGain.gain.value, 0);
  assert.equal(engine.presetComparison.b.selectGain.gain.value, 1);
  assert.ok(
    canReachNode(
      engine.fxInput,
      engine.presetComparison.a.chain.input,
    ),
  );
  assert.ok(
    canReachNode(
      engine.fxInput,
      engine.presetComparison.b.chain.input,
    ),
  );
  await engine.dispose();
});

test("프리셋 비교 종료는 A/B graph를 정리하고 일반 체인을 복원한다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  await engine.loadRecording(new Blob(["take"]));
  const normalPedals = [
    createDefaultPedal("amp"),
    createDefaultPedal("cabinet"),
  ];
  engine.startPresetComparison(
    [createDefaultPedal("overdrive"), createDefaultPedal("delay")],
    [createDefaultPedal("distortion"), createDefaultPedal("reverb")],
    "a",
  );
  await engine.play();

  const context = FakeAudioContext.instances.at(-1);
  const sourceStarts = context.sourceStarts;
  const comparison = engine.presetComparison;
  engine.stopPresetComparison(normalPedals);

  assert.equal(engine.getIsPresetComparisonActive(), false);
  assert.equal(context.sourceStarts, sourceStarts);
  assert.deepEqual(engine.currentChain.types, ["amp", "cabinet"]);
  assert.equal(comparison.a.selectGain.connections.length, 0);
  assert.equal(comparison.b.selectGain.connections.length, 0);
  assert.equal(
    engine.fxInput.connections.includes(comparison.a.chain.input),
    false,
  );
  assert.equal(
    engine.fxInput.connections.includes(comparison.b.chain.input),
    false,
  );
  assert.ok(engine.fxInput.connections.includes(engine.currentChain.input));

  engine.setPedals([
    createDefaultPedal("cabinet"),
    createDefaultPedal("amp"),
  ]);
  assert.deepEqual(engine.currentChain.types, ["cabinet", "amp"]);
  await engine.dispose();
});

test("dispose는 활성 프리셋 비교 graph와 context를 함께 정리한다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  await engine.loadRecording(new Blob(["take"]));
  engine.startPresetComparison(
    [createDefaultPedal("delay")],
    [createDefaultPedal("reverb")],
    "a",
  );
  const context = FakeAudioContext.instances.at(-1);
  const comparison = engine.presetComparison;

  await engine.dispose();

  assert.equal(engine.getIsPresetComparisonActive(), false);
  assert.equal(comparison.a.selectGain.connections.length, 0);
  assert.equal(comparison.b.selectGain.connections.length, 0);
  assert.equal(context.closed, true);
});

test("6개 권장 체인을 20회 재배치해도 실제 오디오 순서가 같다", async () => {
  installAudioMocks();
  const recommendedOrder = [
    "overdrive",
    "distortion",
    "amp",
    "cabinet",
    "delay",
    "reverb",
  ];
  assert.deepEqual(Object.keys(PEDAL_DEFINITIONS), recommendedOrder);

  const engine = new ToneChainAudioEngine();
  let uiOrder = recommendedOrder.map(createDefaultPedal);
  engine.setPedals(uiOrder);
  await engine.loadRecording(new Blob(["take"]));

  for (let index = 0; index < 20; index += 1) {
    const next = [...uiOrder];
    const from = index % next.length;
    const to = (index * 3 + 2) % next.length;
    const [moving] = next.splice(from, 1);
    next.splice(to, 0, moving);
    uiOrder = next;
    engine.setPedals(uiOrder);
    assert.deepEqual(
      engine.currentChain.types,
      uiOrder.map((pedal) => pedal.type),
    );
  }

  await engine.dispose();
});

test("같은 장비는 오디오 체인에 최대 한 개만 들어간다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  const overdrive = createDefaultPedal("overdrive");
  const reverb = createDefaultPedal("reverb");
  engine.setPedals([overdrive, overdrive, reverb, reverb]);
  await engine.loadRecording(new Blob(["take"]));

  assert.deepEqual(engine.currentChain.types, ["overdrive", "reverb"]);
  await engine.dispose();
});

test("Delay와 Reverb 피드백은 생성 순간부터 상한 안에 있다", async () => {
  installAudioMocks();
  const engine = new ToneChainAudioEngine();
  const delay = createDefaultPedal("delay");
  delay.params.feedback = 999;
  const reverb = createDefaultPedal("reverb");
  reverb.params.decay = 999;
  reverb.params.size = 100;
  reverb.params.mix = 999;

  const reverbValues = getReverbAudioParameters(reverb);
  assert.ok(
    reverbValues.feedbackGains.every(
      (feedback) => feedback <= REVERB_FEEDBACK_MAX && feedback < 1,
    ),
  );

  engine.setPedals([delay, reverb]);
  await engine.loadRecording(new Blob(["take"]));
  const context = FakeAudioContext.instances.at(-1);
  const delayNode = context.createdDelays[0];
  const delayFeedbackNode = delayNode.connections.find((node) =>
    node.connections.includes(delayNode),
  );

  assert.ok(delayFeedbackNode, "delay feedback node should be connected");
  assert.ok(delayFeedbackNode.gain.value <= 0.7);

  const cyclicGains = feedbackCycleGains(context);
  assert.equal(cyclicGains.length, 5);
  assert.ok(
    cyclicGains.every(
      (feedback) => feedback.gain.value <= REVERB_FEEDBACK_MAX,
    ),
  );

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
  assert.doesNotMatch(
    engine.fxMatchGain.gain.targets.join(","),
    /(^|,)1(,|$)/,
  );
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

test("registry categories and built-in plugins stay one-to-one", () => {
  assert.deepEqual(
    EFFECT_CATEGORY_DEFINITIONS.map((category) => category.id),
    ["drive", "amp", "cabinet", "delay", "reverb"],
  );
  assert.deepEqual(
    EFFECT_CATEGORY_DEFINITIONS.map((category) => category.name),
    ["DRIVE", "AMP", "CABINET", "DELAY", "REVERB"],
  );
  assert.deepEqual(PEDAL_TYPES, [
    "overdrive",
    "distortion",
    "amp",
    "cabinet",
    "delay",
    "reverb",
  ]);
  assert.equal(new Set(PEDAL_TYPES).size, PEDAL_TYPES.length);
  assert.equal(EFFECT_PLUGINS.length, PEDAL_TYPES.length);
  assert.deepEqual(
    EFFECT_PLUGINS.map((plugin) => plugin.definition.type),
    PEDAL_TYPES,
  );
  assert.deepEqual(
    EFFECT_PLUGINS.map((plugin) => plugin.definition.name),
    ["Overdrive", "Distortion", "Amp", "Cabinet", "Delay", "Reverb"],
  );

  const knownCategories = new Set(
    EFFECT_CATEGORY_DEFINITIONS.map((category) => category.id),
  );
  for (const [index, type] of PEDAL_TYPES.entries()) {
    const plugin = EFFECT_PLUGINS[index];
    assert.equal(plugin, getEffectPlugin(type));
    assert.equal(plugin.definition, PEDAL_DEFINITIONS[type]);
    assert.ok(knownCategories.has(plugin.definition.category));
    assert.equal(typeof plugin.createModule, "function");
  }
});

test("every registered effect factory creates one disposable module", () => {
  installAudioMocks();

  for (const type of PEDAL_TYPES) {
    const context = new FakeAudioContext();
    const effectModule = createPedalModule(
      context,
      createDefaultPedal(type),
    );
    assert.ok(effectModule.input, `${type} input`);
    assert.ok(effectModule.output, `${type} output`);
    assert.equal(typeof effectModule.update, "function");
    assert.equal(typeof effectModule.dispose, "function");
    effectModule.dispose();
  }
});

test("effect files are separated and the public facade contains no DSP", () => {
  const effectFiles = [
    "../app/lib/audio/effects/drive/overdrive.ts",
    "../app/lib/audio/effects/drive/distortion.ts",
    "../app/lib/audio/effects/amp/amp.ts",
    "../app/lib/audio/effects/cabinet/cabinet.ts",
    "../app/lib/audio/effects/delay/delay.ts",
    "../app/lib/audio/effects/reverb/reverb.ts",
  ];

  for (const file of effectFiles) {
    assert.ok(
      existsSync(new URL(file, import.meta.url)),
      `${file} should exist`,
    );
  }

  const facadeSource = readFileSync(
    new URL("../app/lib/tonechain-audio.ts", import.meta.url),
    "utf8",
  );
  assert.match(facadeSource, /from "\.\/audio\//);
  assert.doesNotMatch(
    facadeSource,
    /\b(createGain|createDelay|createWaveShaper|createBiquadFilter)\s*\(/,
  );
  assert.doesNotMatch(facadeSource, /class ToneChainAudioEngine/);
});
