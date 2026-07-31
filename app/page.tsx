import type { Metadata } from "next";
import { ToneChainApp } from "./components/ToneChainApp";

export const metadata: Metadata = {
  title: "내 연주로 평가하는 톤 상품 쇼룸",
  description:
    "판매자 데모 이펙터·앰프·캐비닛 IR을 동일한 8초 Dry 연주와 보정된 레벨로 비교하고 상품 정보를 확인하는 B2B 웹 평가 플랫폼입니다.",
};

export default function Home() {
  return <ToneChainApp />;
}