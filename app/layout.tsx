import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import "./fullscreen.css";
import "./boutique-bench.css";

const siteName = "ToneChain";
const title = "ToneChain — 내 연주로 평가하는 톤 상품 쇼룸";
const description =
  "판매자 데모 이펙터·앰프·캐비닛 IR을 동일한 8초 Dry 연주와 보정된 레벨로 비교하고 상품 정보를 확인하는 B2B 웹 평가 플랫폼입니다.";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "localhost:3000";
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  const baseUrl = `${protocol}://${host}`;
  const socialImage = `${baseUrl}/og.png`;

  return {
    title: {
      default: title,
      template: `%s | ${siteName}`,
    },
    description,
    applicationName: siteName,
    authors: [{ name: siteName }],
    category: "music",
    openGraph: {
      type: "website",
      locale: "ko_KR",
      title,
      description,
      url: baseUrl,
      siteName,
      images: [{ url: socialImage, width: 1536, height: 1024, alt: "ToneChain Boutique Evaluation Bench에서 여섯 톤 상품을 동일한 8초 Dry 연주로 비교하는 화면" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [socialImage],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}