import type { PedalType } from "./audio/types.ts";

export type ProductVisualMode = "tonechain-original";

export interface ProductSpecification {
  readonly key: string;
  readonly value: string;
}

export interface ProductPresentation {
  readonly productId: string;
  readonly processorId: PedalType;
  readonly displayName: string;
  readonly shortName: string;
  readonly sellerDisplayName: string;
  readonly verifiedSeller: boolean;
  readonly visualMode: ProductVisualMode;
  readonly templateId: string;
  readonly categoryLabel: string;
  readonly demoVersion: string;
  readonly demoDisclosure: string;
  readonly purchaseUrl: string | null;
  readonly boardKnobKeys: readonly string[];
  readonly specs: readonly ProductSpecification[];
}

const DEMO_DISCLOSURE =
  "브라우저 평가용 모델이며 특정 실물 상품과 동일함을 의미하지 않습니다.";

function defineProductPresentation(
  presentation: ProductPresentation,
): ProductPresentation {
  return Object.freeze({
    ...presentation,
    boardKnobKeys: Object.freeze([...presentation.boardKnobKeys]),
    specs: Object.freeze(
      presentation.specs.map((spec) => Object.freeze({ ...spec })),
    ),
  });
}

export const PRODUCT_PRESENTATIONS = Object.freeze({
  overdrive: defineProductPresentation({
    productId: "tonechain-lab-ember-od",
    processorId: "overdrive",
    displayName: "EMBER OD",
    shortName: "EMBER",
    sellerDisplayName: "ToneChain Lab",
    verifiedSeller: false,
    visualMode: "tonechain-original",
    templateId: "ember-od",
    categoryLabel: "DRIVE",
    demoVersion: "0.1",
    demoDisclosure: DEMO_DISCLOSURE,
    purchaseUrl: null,
    boardKnobKeys: ["drive", "tone", "level"],
    specs: [
      { key: "PROCESSOR", value: "Web Audio WaveShaper" },
      { key: "CLIPPING", value: "소프트 클리핑" },
      { key: "OVERSAMPLING", value: "2×" },
      { key: "TONE", value: "로우패스 필터" },
    ],
  }),
  distortion: defineProductPresentation({
    productId: "tonechain-lab-faultline",
    processorId: "distortion",
    displayName: "FAULTLINE",
    shortName: "FAULTLINE",
    sellerDisplayName: "ToneChain Lab",
    verifiedSeller: false,
    visualMode: "tonechain-original",
    templateId: "faultline",
    categoryLabel: "DRIVE",
    demoVersion: "0.1",
    demoDisclosure: DEMO_DISCLOSURE,
    purchaseUrl: null,
    boardKnobKeys: ["gain", "tone", "level"],
    specs: [
      { key: "PROCESSOR", value: "Web Audio WaveShaper" },
      { key: "CLIPPING", value: "소프트 클리핑" },
      { key: "OVERSAMPLING", value: "4×" },
      { key: "TONE", value: "로우패스 필터" },
    ],
  }),
  amp: defineProductPresentation({
    productId: "tonechain-lab-atlas-amp",
    processorId: "amp",
    displayName: "ATLAS AMP",
    shortName: "ATLAS",
    sellerDisplayName: "ToneChain Lab",
    verifiedSeller: false,
    visualMode: "tonechain-original",
    templateId: "atlas-amp",
    categoryLabel: "AMP",
    demoVersion: "0.1",
    demoDisclosure: DEMO_DISCLOSURE,
    purchaseUrl: null,
    boardKnobKeys: ["gain", "mid", "volume"],
    specs: [
      { key: "PROCESSOR", value: "WaveShaper + Biquad EQ" },
      { key: "GAIN STAGE", value: "소프트 클리핑" },
      { key: "OVERSAMPLING", value: "2×" },
      { key: "TONE STACK", value: "저역 · 중역 · 고역 3밴드" },
    ],
  }),
  cabinet: defineProductPresentation({
    productId: "tonechain-lab-weave-cab",
    processorId: "cabinet",
    displayName: "WEAVE CAB",
    shortName: "WEAVE",
    sellerDisplayName: "ToneChain Lab",
    verifiedSeller: false,
    visualMode: "tonechain-original",
    templateId: "weave-cab",
    categoryLabel: "CABINET",
    demoVersion: "0.1",
    demoDisclosure: DEMO_DISCLOSURE,
    purchaseUrl: null,
    boardKnobKeys: ["character", "lowCut", "highCut"],
    specs: [
      { key: "PROCESSOR", value: "Web Audio Biquad 필터" },
      { key: "MODEL", value: "필터 기반 · IR 미사용" },
      { key: "LOW CUT", value: "40–180 Hz" },
      { key: "HIGH CUT", value: "2.5–12 kHz" },
    ],
  }),
  delay: defineProductPresentation({
    productId: "tonechain-lab-repeat-404",
    processorId: "delay",
    displayName: "REPEAT 404",
    shortName: "REPEAT",
    sellerDisplayName: "ToneChain Lab",
    verifiedSeller: false,
    visualMode: "tonechain-original",
    templateId: "repeat-404",
    categoryLabel: "DELAY",
    demoVersion: "0.1",
    demoDisclosure: DEMO_DISCLOSURE,
    purchaseUrl: null,
    boardKnobKeys: ["time", "feedback", "mix"],
    specs: [
      { key: "PROCESSOR", value: "Web Audio DelayNode" },
      { key: "DELAY TIME", value: "40–1000 ms" },
      { key: "FEEDBACK", value: "최대 70%" },
      { key: "MIX", value: "0–60%" },
    ],
  }),
  reverb: defineProductPresentation({
    productId: "tonechain-lab-chamber-r",
    processorId: "reverb",
    displayName: "CHAMBER R",
    shortName: "CHAMBER",
    sellerDisplayName: "ToneChain Lab",
    verifiedSeller: false,
    visualMode: "tonechain-original",
    templateId: "chamber-r",
    categoryLabel: "REVERB",
    demoVersion: "0.1",
    demoDisclosure: DEMO_DISCLOSURE,
    purchaseUrl: null,
    boardKnobKeys: ["size", "decay", "mix"],
    specs: [
      { key: "PROCESSOR", value: "4개 병렬 피드백 딜레이" },
      { key: "PRE-DELAY", value: "6–24 ms" },
      { key: "DECAY", value: "0.3–8 s" },
      { key: "FEEDBACK", value: "최대 85%" },
    ],
  }),
}) satisfies Readonly<Record<PedalType, ProductPresentation>>;

export function getProductPresentation(
  type: PedalType,
): ProductPresentation {
  return PRODUCT_PRESENTATIONS[type];
}
