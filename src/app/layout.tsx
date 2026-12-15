import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "維港幻彩煙花大師 3D · Harbour Fireworks 3D",
  description:
    "三線節奏煙花遊戲：跟着 95／120／138 BPM 的節拍，在維港夜空放出洋紫荊、菊花與柳葉煙花。A three-lane rhythm firework arcade over Victoria Harbour with a fully synthesised soundtrack, built with Next.js, Three.js and the Web Audio API.",
  applicationName: "Harbour Fireworks 3D",
  authors: [{ name: "Jacky", url: "https://github.com/jackyson123" }],
  keywords: [
    "維港",
    "煙花",
    "fireworks",
    "hong kong",
    "victoria harbour",
    "rhythm game",
    "節奏遊戲",
    "3D game",
    "Three.js",
    "Next.js",
    "Web Audio",
  ],
  openGraph: {
    title: "維港幻彩煙花大師 3D · Harbour Fireworks 3D",
    description: "三條發射線、五瓣洋紫荊，跟住節拍放亮整個維港。",
    type: "website",
    locale: "zh_HK",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "維港幻彩煙花大師 3D",
    description: "三線節奏煙花，跟住節拍放亮維港。",
    images: ["/og.png"],
  },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#03070f",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-HK">
      <body>{children}</body>
    </html>
  );
}
