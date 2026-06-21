import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '틈새알바 기관 관제 대시보드',
  description: '틈새알바 v3 — 기관 관제 대시보드 (M0 골격)',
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
