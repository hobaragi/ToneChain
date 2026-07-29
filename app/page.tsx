import type { Metadata } from "next";
import { ToneChainApp } from "./components/ToneChainApp";

export const metadata: Metadata = {
  title: "6슬롯 프로 톤 비교 페달보드",
  description:
    "한 번 녹음한 동일한 8초 Dry 연주를 6슬롯 페달보드에서 재생해 이펙터·앰프·캐비닛 IR을 같은 위치와 보정된 레벨로 비교하는 전문 톤 평가 도구입니다.",
};

export default function Home() {
  return <ToneChainApp />;
}