import type { Metadata } from "next";
import { ToneChainApp } from "./components/ToneChainApp";

export const metadata: Metadata = {
  title: "ToneChain — 기타 톤을 직접 연결하고 비교해보세요",
  description:
    "기타 원음을 8초 녹음하고 Overdrive, Amp+Cab, Delay를 연결해 소리 변화를 들어보는 PC용 학습 도구입니다.",
};

export default function Home() {
  return <ToneChainApp />;
}