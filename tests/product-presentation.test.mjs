import assert from "node:assert/strict";
import test from "node:test";

import {
  PRODUCT_PRESENTATIONS,
  getProductParameterLabel,
  getProductPresentation,
} from "../app/lib/product-presentation.ts";
import {
  PEDAL_DEFINITIONS,
  PEDAL_TYPES,
} from "../app/lib/tonechain-audio.ts";

const EXPECTED_NAMES = {
  overdrive: "EMBER OD",
  distortion: "FAULTLINE",
  amp: "ATLAS AMP",
  cabinet: "WEAVE CAB",
  delay: "REPEAT 404",
  reverb: "CHAMBER R",
};

const EXPECTED_BOARD_KNOB_KEYS = {
  overdrive: ["drive", "tone", "level"],
  distortion: ["gain", "tone", "level"],
  amp: ["gain", "mid", "volume"],
  cabinet: ["character", "lowCut", "highCut"],
  delay: ["time", "feedback", "mix"],
  reverb: ["size", "decay", "mix"],
};

const EXPECTED_PARAMETER_LABELS = {
  overdrive: {
    drive: "DRIVE",
    tone: "TONE",
    level: "LEVEL",
  },
  distortion: {
    gain: "GAIN",
    tone: "TONE",
    level: "LEVEL",
  },
  amp: {
    gain: "GAIN",
    bass: "BASS",
    mid: "MID",
    treble: "TREBLE",
    volume: "VOLUME",
  },
  cabinet: {
    character: "CHARACTER",
    lowCut: "LOW CUT",
    highCut: "HIGH CUT",
    level: "LEVEL",
  },
  delay: {
    time: "TIME",
    feedback: "FEEDBACK",
    mix: "MIX",
  },
  reverb: {
    size: "SIZE",
    decay: "DECAY",
    mix: "MIX",
  },
};

test("6종 장비의 상품 프레젠테이션이 빠짐없이 등록된다", () => {
  assert.deepEqual(Object.keys(PRODUCT_PRESENTATIONS), PEDAL_TYPES);
  assert.equal(Object.keys(PRODUCT_PRESENTATIONS).length, 6);
  assert.deepEqual(
    Object.fromEntries(
      PEDAL_TYPES.map((type) => [
        type,
        getProductPresentation(type).displayName,
      ]),
    ),
    EXPECTED_NAMES,
  );

  for (const type of PEDAL_TYPES) {
    const presentation = getProductPresentation(type);

    assert.ok(presentation.productId);
    assert.ok(presentation.shortName);
    assert.ok(presentation.templateId);
    assert.ok(presentation.categoryLabel);
    assert.equal(presentation.sellerDisplayName, "ToneChain Lab");
    assert.equal(presentation.visualMode, "tonechain-original");
    assert.equal(presentation.demoVersion, "0.1");
    assert.equal(
      presentation.demoDisclosure,
      "브라우저 평가용 모델이며 특정 실물 상품과 동일함을 의미하지 않습니다.",
    );
    assert.ok(presentation.specs.length > 0);
  }

  assert.equal(
    new Set(
      PEDAL_TYPES.map((type) => getProductPresentation(type).productId),
    ).size,
    PEDAL_TYPES.length,
  );
});

test("상품 processorId는 조회에 사용한 실제 PedalType과 일치한다", () => {
  for (const type of PEDAL_TYPES) {
    assert.equal(getProductPresentation(type).processorId, type);
  }
});

test("6종 보드 노브는 승인된 실제 DSP 키 배열을 정확히 사용한다", () => {
  for (const type of PEDAL_TYPES) {
    const presentation = getProductPresentation(type);
    const actualKnobKeys = new Set(
      PEDAL_DEFINITIONS[type].knobs.map((knob) => knob.key),
    );

    assert.deepEqual(
      presentation.boardKnobKeys,
      EXPECTED_BOARD_KNOB_KEYS[type],
    );
    assert.equal(
      new Set(presentation.boardKnobKeys).size,
      presentation.boardKnobKeys.length,
    );

    for (const knobKey of presentation.boardKnobKeys) {
      assert.ok(
        actualKnobKeys.has(knobKey),
        `${type}의 ${knobKey} 노브가 실제 DSP 정의에 없습니다.`,
      );
    }
  }
});

test("모든 실제 노브 키는 상품 프레젠테이션의 정확한 영문 라벨과 연결된다", () => {
  for (const type of PEDAL_TYPES) {
    const presentation = getProductPresentation(type);
    const actualKnobKeys = PEDAL_DEFINITIONS[type].knobs.map(
      (knob) => knob.key,
    );
    const expectedLabels = EXPECTED_PARAMETER_LABELS[type];

    assert.deepEqual(presentation.parameterLabels, expectedLabels);
    assert.deepEqual(
      Object.keys(presentation.parameterLabels).sort(),
      [...actualKnobKeys].sort(),
      `${type}의 실제 노브 키마다 표시 라벨이 정확히 하나씩 있어야 합니다.`,
    );

    for (const knobKey of actualKnobKeys) {
      const label = getProductParameterLabel(type, knobKey);

      assert.equal(label, expectedLabels[knobKey]);
      assert.doesNotMatch(
        label,
        /[가-힣]/,
        `${type}.${knobKey} 라벨에는 한글이 없어야 합니다.`,
      );
      assert.match(
        label,
        /^[A-Z]+(?: [A-Z]+)*$/,
        `${type}.${knobKey} 라벨은 대문자 영문 장비 표기를 사용해야 합니다.`,
      );
    }
  }
});
test("승인되지 않은 콘셉트 상품은 검증 배지와 구매 URL을 제공하지 않는다", () => {
  for (const type of PEDAL_TYPES) {
    const presentation = getProductPresentation(type);

    assert.equal(presentation.verifiedSeller, false);
    assert.equal(presentation.purchaseUrl, null);
  }
});
