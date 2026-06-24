import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '틈새알바 — 시니어',
  description: '지방 시니어 일자리 — 음성으로 쉽게 일자리를 찾고 출근하세요.',
  manifest: '/manifest.webmanifest',
  applicationName: '틈새알바',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: '틈새알바',
  },
};

// 시니어 접근성: 사용자가 글씨를 더 키울 수 있도록 확대 허용.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: '#0A7D2C',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
