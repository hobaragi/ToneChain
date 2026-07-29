import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

const title = "ToneChain";
const description =
  "한눈에 보이는 페달보드에서 6가지 기타 장비를 연결하고 같은 연주로 Dry와 FX를 비교해보세요.";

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
      template: `%s | ${title}`,
    },
    description,
    applicationName: title,
    authors: [{ name: title }],
    category: "music",
    openGraph: {
      type: "website",
      locale: "ko_KR",
      title,
      description,
      url: baseUrl,
      siteName: title,
      images: [{ url: socialImage, width: 1536, height: 1024, alt: "ToneChain 기타 페달보드" }],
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