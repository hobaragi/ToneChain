import type { Metadata } from "next";
import { ToneChainApp } from "./components/ToneChainApp";

export const metadata: Metadata = {
  title: "ToneChain — 기타 톤을 직접 연결하고 비교해보세요",
  description:
    "페달보드에서 Overdrive, Distortion, Amp, Cabinet, Delay, Reverb를 바로 연결하고 같은 기타 연주로 비교하는 PC용 학습 도구입니다.",
};

export default function Home() {
  return <ToneChainApp />;
}