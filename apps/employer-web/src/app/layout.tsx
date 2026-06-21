import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '틈새알바 — 구인자',
  description: '지방 사업장 단기 인력을 빠르게 구인하세요.',
  manifest: '/manifest.webmanifest',
  applicationName: '틈새구인',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: '틈새구인',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a7d2c',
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
