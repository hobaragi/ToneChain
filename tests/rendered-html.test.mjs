import assert from "node:assert/strict";
import { access, readFile, stat } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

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
  assert.match(html, /<title>ToneChain/);
  assert.match(html, /기타 입력 · 8초 녹음/);
  assert.match(html, /내 페달보드/);
  assert.match(html, /추천 6개 채우기/);
  for (const gearName of [
    "오버드라이브",
    "디스토션",
    "앰프",
    "캐비닛",
    "딜레이",
    "리버브",
  ]) {
    assert.match(html, new RegExp(gearName));
  }
  assert.match(html, /서버 저장 없음/);
  assert.match(html, /PC MVP/);
  assert.match(html, /ToneChain은 지금 PC용/);
  assert.doesNotMatch(html, /Your site is taking shape|Building your site/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/);
});

test("keeps the MVP recording and safety limits explicit", async () => {
  const [ui, audio, packageJson] = await Promise.all([
    readFile(new URL("../app/components/ToneChainApp.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/lib/tonechain-audio.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);

  assert.match(ui, /const RECORDING_MS = 8_000/);
  assert.match(
    ui,
    /"overdrive",\s*"distortion",\s*"amp",\s*"cabinet",\s*"delay",\s*"reverb"/s,
  );
  assert.doesNotMatch(ui, /WORKFLOW_STEPS|activeStep/);
  assert.match(ui, /pagehide/);
  assert.match(ui, /-18/);
  assert.match(audio, /const COMPARE_FADE_SECONDS = 0\.04/);
  assert.match(audio, /echoCancellation: false/);
  assert.match(audio, /noiseSuppression: false/);
  assert.match(audio, /autoGainControl: false/);
  assert.match(audio, /clamp\(getParam\(pedal, "feedback"\) \/ 100, 0, 0\.7\)/);
  assert.match(audio, /createCeilingCurve\(dbToGain\(-1\)\)/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton|drizzle/);
});

test("ships only the requested lightweight site surface", async () => {
  const og = await stat(new URL("../public/og.png", import.meta.url));
  assert.ok(og.size > 100_000, "social preview image should be a real raster asset");

  await assert.rejects(access(new URL("app/_sites-preview", root)));
  await assert.rejects(access(new URL("db", root)));
  await assert.rejects(access(new URL("drizzle", root)));
  await assert.rejects(access(new URL("examples", root)));
});