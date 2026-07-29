import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import "./fullscreen.css";

const siteName = "ToneChain";
const title = "ToneChain — 6슬롯 프로 톤 비교 페달보드";
const description =
  "한 번 녹음한 동일한 8초 Dry 연주를 6슬롯 페달보드에서 재생해 이펙터·앰프·캐비닛 IR을 같은 위치와 보정된 레벨로 비교하는 전문 톤 평가 도구입니다.";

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
      images: [{ url: socialImage, width: 1536, height: 1024, alt: "ToneChain 6슬롯 페달보드에서 동일한 8초 Dry 연주로 톤을 비교하는 화면" }],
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