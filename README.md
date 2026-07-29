# ToneChain

ToneChain은 첫 화면의 페달보드에서 기타 장비를 바로 연결하고, 같은 기타 원음으로 소리가 어떻게 바뀌는지 들어보는 PC 웹사이트입니다.

첫 버전은 **Windows의 최신 Chrome과 Edge**에서 사용합니다.

## 기타 연결하기

```text
기타 → 오디오 인터페이스의 INST/Hi-Z 입력 → USB 케이블 → PC
```

1. 오디오 인터페이스의 입력을 `INST` 또는 `Hi-Z`로 맞춥니다.
2. 이어폰이나 스피커를 연결하고 처음 음량은 작게 둡니다.
3. 사이트에서 오디오 인터페이스 사용을 허용합니다.
4. 입력 크기를 확인한 뒤 녹음을 시작합니다.
5. 3초 카운트다운이 끝나면 기타를 8초 동안 연주합니다.

`Direct Monitor`를 켜면 사이트를 거치지 않은 기타 원음이 바로 들립니다. 녹음할 때 잠깐 켜도 되지만, `Dry / FX` 소리를 비교할 때는 꺼야 차이를 정확히 들을 수 있습니다.

## 실행하기

Node.js 22.13 이상이 필요합니다.

```bash
npm install
npm run dev
```

화면에 나온 localhost 주소를 Chrome이나 Edge에서 엽니다.

검사와 완성본 만들기는 다음 명령을 사용합니다.

```bash
npm test
npm run build
```

## 첫 버전에서 할 수 있는 것

- USB 오디오 인터페이스 선택과 입력 크기 확인
- 3초 카운트다운 뒤 기타 원음 8초 녹음
- 녹음한 8초 소리의 반복 재생
- 처음부터 보이는 페달보드와 6개 장비
- `Overdrive`, `Distortion`, `Amp`, `Cabinet`, `Delay`, `Reverb` 추가·삭제·순서 변경
- 페달별 켜기·끄기와 노브 조절
- 같은 재생 위치에서 `Dry / FX` 비교
- 갑자기 큰 소리가 나지 않도록 낮은 기본 음량과 출력 보호

## 안전과 개인정보

- 처음에는 오디오 인터페이스와 PC의 출력 음량을 작게 맞추세요.
- 입력이 너무 크면 소리가 찌그러질 수 있으니 화면의 경고를 확인하세요.
- 녹음은 브라우저 메모리에만 있습니다. 서버로 올리지 않습니다.
- 새로고침하거나 창을 닫으면 녹음은 사라집니다.
- 녹음이 끝나면 사이트가 오디오 입력 장치 사용을 멈춥니다.

## 이번 버전에서 지원하지 않는 것

- 휴대폰과 태블릿
- 연주하면서 이펙터 소리를 바로 듣는 실시간 모니터링
- 녹음 저장, 다운로드, 업로드
- 사용자 이펙터 파일 업로드와 실행
- 회원가입, 데이터베이스, 프리셋 공유
- 실제 제품과 똑같은 정밀 앰프 복제

## 이펙터 카테고리

| 코드 | 화면 이름 | 쉬운 설명 |
|---|---|---|
| `drive` | 드라이브 | 소리를 밀고 찌그러뜨려요 |
| `amp` | 앰프 | 기본 힘과 EQ |
| `cabinet` | 캐비닛 | 스피커처럼 끝을 다듬어요 |
| `delay` | 딜레이 | 반복되는 메아리 |
| `reverb` | 리버브 | 공간 울림 |

## 코드 구조

```text
app/
├─ components/ToneChainApp.tsx
└─ lib/
   ├─ tonechain-audio.ts
   └─ audio/
      ├─ types.ts
      ├─ effect-contract.ts
      ├─ audio-utils.ts
      ├─ input-recorder.ts
      ├─ engine.ts
      ├─ registry.ts
      ├─ upload-manifest.ts
      └─ effects/
         ├─ drive/overdrive.ts
         ├─ drive/distortion.ts
         ├─ amp/amp.ts
         ├─ cabinet/cabinet.ts
         ├─ delay/delay.ts
         └─ reverb/reverb.ts
```

- `ToneChainApp.tsx`: 화면과 사용자 조작
- `engine.ts`: 녹음 버퍼 재생과 이펙터 체인 연결
- `effect-contract.ts`: 모든 이펙터가 지켜야 하는 공통 모양
- `registry.ts`: 사이트에서 사용할 기본 이펙터 목록
- `tonechain-audio.ts`: 기존 코드가 새 구조를 계속 사용할 수 있게 이어주는 입구

## 새 기본 이펙터 추가하기

1. 알맞은 카테고리를 고르고, `EffectPlugin` 계약에 맞춘 설명과 처리기 파일을 `effects/` 아래에 만든다.
2. `registry.ts`의 `EFFECT_PLUGINS`에 새 이펙터를 한 번 등록한다.
3. 노브 범위, 기본값, 피드백과 출력 안전 테스트를 추가하고 `npm test`, `npm run lint`, `npm run build`를 통과시킨다.

구조만 정리할 때는 기존 6개 장비의 소리, 기본값과 추천 순서가 바뀌면 안 됩니다.

## 사용자 이펙터 업로드

실제 사용자 업로드 기능은 아직 없습니다. `upload-manifest.ts`는 미래 형식을 검사하기 위한 경계만 만들며, 업로드한 코드를 실행하지 않습니다.

나중에 추가하더라도 임의 JavaScript가 아니라, 검증된 JSON manifest와 허용된 processor 형식만 받습니다. 알 수 없는 형식, 범위를 벗어난 노브, 위험한 피드백, 너무 큰 파일이나 과도한 CPU·메모리 사용은 거부해야 합니다.
