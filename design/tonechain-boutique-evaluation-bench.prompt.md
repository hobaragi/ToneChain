# ToneChain Boutique Evaluation Bench

## 결과물

- 화면 비율: 16:9 데스크톱
- 용도: ToneChain UI 구현 전 정적 디자인 기준
- 생성 방식: OpenAI 내장 ImageGen
- 권리 원칙: 실제 판매자 승인 전에는 특정 상표, 로고, 고유 제품 외형을 복제하지 않는다.

## 기본 생성 프롬프트

```text
Use case: ui-mockup
Asset type: high-fidelity desktop web application design mockup for a B2B guitar-effects product evaluation platform
Primary request: Create one polished, implementation-ready 1366×768 landscape desktop UI mockup for ToneChain. The visual direction is “Boutique Evaluation Bench”: a modern professional audio workstation with six original boutique hardware device portraits, not replicas of any real commercial pedal.
Scene/backdrop: flat front-facing desktop app screen; deep graphite and black anodized studio workbench; restrained warm light; subtle rubber, powder-coated metal, brushed nickel and woven grille textures; no physical room scene.
Style/medium: realistic shippable product UI, precise UI design, not concept art, not a marketing poster. Crisp 2.5D front-facing device faces integrated into a clean web interface.
Composition/framing: exact 16:9 desktop viewport. Fixed slim top header with the exact word “ToneChain” at upper left. Directly below it, a thin full-width audio transport rack with play control, 8-second waveform/timeline, DRY/FX comparison, A/B control and master output. Main center area is an unobstructed six-slot left-to-right signal chain on a graphite pedalboard. A compact Product Bay spans the bottom, while the entire six-device chain stays visible.
Subject: six equal-width device slots, all fully visible and evenly spaced, connected left to right with a clear signal path. Each device has a unique original silhouette and face design inside the same slot footprint:
1) exact name “EMBER OD”: burnt copper and ivory, satin powder coat, soft saturation-curve motif, three knobs.
2) exact name “FAULTLINE”: oxblood and charcoal, clipped-wave motif, hard-edged faceplate, three knobs.
3) exact name “ATLAS AMP”: black anodized mini amp head, thin gold control strip, five small knobs and vents.
4) exact name “WEAVE CAB”: charcoal woven speaker grille, subtle speaker and microphone-position diagram, compact EQ strip.
5) exact name “REPEAT 404”: cobalt panel, tape-path and interval markings, three knobs.
6) exact name “CHAMBER R”: deep violet panel, spatial diffusion contour lines, three knobs.
Each device must visibly include a real LED state, tactile rotary controls and a metal footswitch, but avoid decorative fake controls. The first device is selected with a thin warm focus ring and a small readable “SELECTED” badge. Bypass state must be shown with both text and LED, not opacity alone.
Product Bay: left section shows an enlarged front-facing portrait of the selected EMBER OD. Middle section has precise parameter controls and short product/specification rows. Right section contains two clear actions with exact text “개별 A/B” and “판매처로 이동”; the purchase action is the strongest warm amber CTA. Also include concise exact labels “공식 판매자 제공” and “브라우저 데모”.
Typography: clean modern grotesk UI typography with restrained technical monospace for times and values; product-face typography may vary but remains original and highly legible. Use warm off-white text on graphite, amber only for selection and purchase, product colors confined to device faces.
Text (verbatim): “ToneChain”, “EMBER OD”, “FAULTLINE”, “ATLAS AMP”, “WEAVE CAB”, “REPEAT 404”, “CHAMBER R”, “SELECTED”, “DRY”, “FX”, “A/B”, “8.0 SEC”, “개별 A/B”, “판매처로 이동”, “공식 판매자 제공”, “브라우저 데모”. Render these exactly and do not invent extra brand names.
Constraints: clear B2B product-evaluation hierarchy; six devices remain the visual focus; signal order is unmistakable; selected Product Bay never hides the board; practical spacing and accessible contrast; no third-party logos, trademarks, recognizable pedal trade dress or copied knob layout; no real brand names; no copyrighted product graphics; no watermark.
Avoid: rustic wood pedalboard, excessive grunge, neon cyberpunk, glossy sci-fi HUD, clutter, giant shadows, dramatic camera perspective, angled app screen, mobile UI, DAW piano roll, people, guitars, stage scene, fake browser chrome, illegible microtext, decorative knobs that imply nonexistent parameters.
```

## 정확성 보정 프롬프트

```text
Use case: precise-object-edit
Asset type: corrected high-fidelity desktop UI mockup
Input images: the most recent generated ToneChain UI mockup is the edit target and must remain visually identical except for the two corrections below.
Primary request: Correct only inaccurate specification text and ambiguous bypass-status text.
Correction 1 — pedal status: Keep the metal footswitch label “BYPASS” on every device. Remove every tiny “BYPASSED” status next to the LEDs. Show EMBER OD, ATLAS AMP, WEAVE CAB, REPEAT 404, and CHAMBER R as enabled with a lit LED and the exact tiny status “ACTIVE”. Show only FAULTLINE as bypassed with an unlit gray LED, a subtle diagonal bypass overlay, and the exact readable status “BYPASSED”. Do not dim or hide its product name.
Correction 2 — Product Bay specification table: Replace the entire invented hardware specification list (including ANALOG, TRUE BYPASS, impedances, power, dimensions, weight, and bypass mode) with this exact truthful browser-demo table, one label/value pair per row:
“CATEGORY” — “DRIVE”
“PROCESSOR” — “WEB AUDIO DSP”
“SOURCE” — “8-SEC DRY TAKE”
“LEVEL MATCH” — “ENABLED”
“CHAIN SLOT” — “01 / 06”
“DEMO VERSION” — “0.1”
“PRESENTATION” — “CONCEPT SKIN”
“LIMITATION” — “BROWSER EVALUATION”
Constraints: change only these two areas. Preserve the exact overall 16:9 layout, ToneChain header, transport rack, waveform, six device designs, names, knob counts and positions, colors, materials, selection ring, Product Bay layout, Korean trust labels, Korean buttons and all other text. Do not introduce any new specs, products, logos, brand names, controls, icons or decorative elements. No watermark.
```

## 구현 시 유지할 기준

- 현재의 8초 Dry 녹음, 6슬롯과 왼쪽에서 오른쪽으로 이어지는 신호 순서를 유지한다.
- 장비 스킨은 프레젠테이션 계층으로 분리하고 Web Audio DSP 정의와 결합하지 않는다.
- 노브, LED, 풋스위치, 텍스트와 포커스 상태는 이미지가 아닌 실제 DOM 컨트롤로 구현한다.
- 판매자명, 상품 버전, 데모 제한, 자산 권리와 판매 URL은 별도 상품 메타데이터로 관리한다.
- 승인되지 않은 판매자 로고나 실제 제품 외형은 사용하지 않는다.
