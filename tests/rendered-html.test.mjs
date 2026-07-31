import assert from "node:assert/strict";
import { access, readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";

import {
  EFFECT_CATEGORY_DEFINITIONS,
  EFFECT_PLUGINS,
  UPLOAD_EXECUTION_IMPLEMENTED,
  validateUploadEffectManifest,
} from "../app/lib/tonechain-audio.ts";

const root = new URL("../", import.meta.url);

async function listTypeScriptFiles(directoryUrl) {
  const entries = await readdir(directoryUrl, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const childUrl = new URL(
        `${entry.name}${entry.isDirectory() ? "/" : ""}`,
        directoryUrl,
      );
      return entry.isDirectory() ? listTypeScriptFiles(childUrl) : [childUrl];
    }),
  );

  return files.flat().filter((fileUrl) => fileUrl.pathname.endsWith(".ts"));
}

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("https://tonechain.test/", {
      headers: {
        accept: "text/html",
        host: "tonechain.test",
        "x-forwarded-host": "tonechain.test",
        "x-forwarded-proto": "https",
      },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the Korean ToneChain workbench", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html lang="ko">/i);
  assert.match(html, /<title>[^<]*ToneChain/);
  assert.match(html, /class="recording-panel audio-dock"/);
  assert.match(html, /class="transport-panel audio-dock"/);
  assert.match(html, /앱 내 원음: 브라우저 메모리 · 새로고침 시 삭제/);
  assert.match(html, /녹음한 8초 Dry 원음을 WAV 파일로 저장/);
  assert.match(html, /ToneChain은 녹음 파일을 서버로 전송하지 않습니다/);
  assert.match(
    html,
    /<button\b(?=[^>]*class="library-drawer-toggle")(?=[^>]*aria-expanded="false")(?=[^>]*aria-controls="pedal-library-drawer")[^>]*>/,
  );
  assert.match(
    html,
    /<aside\b(?=[^>]*id="pedal-library-drawer")(?=[^>]*aria-hidden="true")(?=[^>]*\binert="")[^>]*>/,
  );
  assert.match(
    html,
    /<aside\b(?=[^>]*id="pedal-inspector-drawer")(?=[^>]*aria-hidden="true")(?=[^>]*\binert="")[^>]*>/,
  );
  assert.match(html, /기타 입력 · 8초 녹음/);
  assert.match(html, /내 페달보드/);
  assert.match(html, /추천 6개 채우기/);
  for (const gearName of [
    "Overdrive",
    "Distortion",
    "Amp",
    "Cabinet",
    "Delay",
    "Reverb",
  ]) {
    assert.match(html, new RegExp(gearName));
  }
  assert.match(html, /서버 저장 없음/);
  assert.match(html, /PC MVP/);
  assert.match(html, /ToneChain은 지금 PC용/);
  assert.doesNotMatch(html, /Your site is taking shape|Building your site/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/);
  assert.doesNotMatch(html, /<input[^>]+type=["']file["']/i);

  const libraryButtonClasses = [
    ...html.matchAll(
      /<button\b[^>]*\bclass="([^"]*\blibrary-pedal\b[^"]*)"/gi,
    ),
  ].map((match) => match[1]);
  assert.equal(libraryButtonClasses.length, 6);

  const allowedLibraryClasses = new Set([
    "library-pedal",
    "is-installed",
    "is-pending",
    "is-dragging",
  ]);
  for (const className of libraryButtonClasses) {
    assert.doesNotMatch(className, /}/);
    const classTokens = className.trim().split(/\s+/);
    assert.equal(classTokens[0], "library-pedal");
    assert.ok(
      classTokens.every((token) => allowedLibraryClasses.has(token)),
      `unexpected library pedal class: ${className}`,
    );
  }
});

test("keeps the MVP recording and level-integrity constraints explicit", async () => {
  const [ui, engine, recorder, delay, packageJson] = await Promise.all([
    readFile(new URL("../app/components/ToneChainApp.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/lib/audio/engine.ts", import.meta.url), "utf8"),
    readFile(
      new URL("../app/lib/audio/input-recorder.ts", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../app/lib/audio/effects/delay/delay.ts", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);

  assert.match(ui, /const RECORDING_MS = 8_000/);
  assert.match(ui, /EFFECT_CATEGORY_DEFINITIONS\.map\(/);
  assert.match(ui, /PEDAL_TYPES\.filter\(/);
  assert.doesNotMatch(ui, /type\s*=\s*["']file["']/i);
  assert.doesNotMatch(ui, /WORKFLOW_STEPS|activeStep/);
  assert.match(ui, /pagehide/);
  assert.match(ui, /const \[masterDb, setMasterDb\] = useState\(0\)/);
  assert.match(engine, /const COMPARE_FADE_SECONDS = 0\.04/);
  assert.match(engine, /private masterDb = 0/);
  assert.match(engine, /masterGain\.connect\(context\.destination\)/);
  assert.match(
    ui,
    /id="master-volume"[\s\S]*?min=\{-60\}[\s\S]*?max=\{0\}/,
  );
  assert.doesNotMatch(ui, /청력 안전 모드|limiter-note/);
  assert.doesNotMatch(
    engine,
    /createDynamicsCompressor|createCeilingCurve|ceilingLimiter/,
  );
  assert.ok(
    ui.indexOf('<div className="master-control">') <
      ui.indexOf('<details className="dock-settings">'),
  );
  assert.match(recorder, /echoCancellation: false/);
  assert.match(recorder, /noiseSuppression: false/);
  assert.match(recorder, /autoGainControl: false/);
  assert.match(delay, /export const DELAY_FEEDBACK_MAX = 0\.7/);
  assert.match(
    delay,
    /feedback:\s*clamp\([\s\S]*?0,\s*DELAY_FEEDBACK_MAX,\s*\)/,
  );
  assert.doesNotMatch(packageJson, /react-loading-skeleton|drizzle/);
});

test("keeps the modular effect contract and upload boundary explicit", async () => {
  const [effectContract, uploadManifest, effectFiles] = await Promise.all([
    readFile(
      new URL("../app/lib/audio/effect-contract.ts", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../app/lib/audio/upload-manifest.ts", import.meta.url),
      "utf8",
    ),
    listTypeScriptFiles(new URL("../app/lib/audio/effects/", import.meta.url)),
  ]);

  assert.match(effectContract, /export interface EffectPlugin/);
  assert.equal(EFFECT_PLUGINS.length, 6);
  assert.deepEqual(
    effectFiles
      .map((fileUrl) => decodeURIComponent(fileUrl.pathname).split("/").at(-1))
      .sort(),
    [
      "amp.ts",
      "cabinet.ts",
      "delay.ts",
      "distortion.ts",
      "overdrive.ts",
      "reverb.ts",
    ],
  );
  assert.deepEqual(
    EFFECT_CATEGORY_DEFINITIONS.map((category) => category.id),
    ["drive", "amp", "cabinet", "delay", "reverb"],
  );

  assert.equal(UPLOAD_EXECUTION_IMPLEMENTED, false);
  assert.match(
    uploadManifest,
    /const forbiddenKeys = \["code", "script", "url", "module", "import"\]/,
  );

  const allowedProcessorIds = new Set(["tonechain.safe-drive"]);
  const safeManifest = {
    id: "safe-drive",
    version: "1.0.0",
    name: "Safe Drive",
    category: "drive",
    description: "A safe test effect.",
    listenFor: "A little more grit.",
    processor: {
      format: "wasm",
      id: "tonechain.safe-drive",
    },
    parameters: [],
  };

  assert.equal(
    validateUploadEffectManifest(safeManifest, { allowedProcessorIds }).ok,
    true,
  );

  for (const key of ["code", "script", "url", "module", "import"]) {
    const result = validateUploadEffectManifest(
      { ...safeManifest, [key]: "blocked" },
      { allowedProcessorIds },
    );
    assert.equal(result.ok, false, `${key} must be rejected`);
  }

  assert.equal(
    validateUploadEffectManifest(
      {
        ...safeManifest,
        processor: { format: "javascript", id: "tonechain.safe-drive" },
      },
      { allowedProcessorIds },
    ).ok,
    false,
  );
  assert.equal(
    validateUploadEffectManifest(
      {
        ...safeManifest,
        processor: { format: "wasm", id: "tonechain.unknown" },
      },
      { allowedProcessorIds },
    ).ok,
    false,
  );
});

test("ships only the requested lightweight site surface", async () => {
  const og = await stat(new URL("../public/og.png", import.meta.url));
  assert.ok(og.size > 100_000, "social preview image should be a real raster asset");

  await assert.rejects(access(new URL("app/_sites-preview", root)));
  await assert.rejects(access(new URL("db", root)));
  await assert.rejects(access(new URL("drizzle", root)));
  await assert.rejects(access(new URL("examples", root)));
});
