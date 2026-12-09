import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '반 배정 도우미',
  description: '진급 시 같은 학년 선생님들이 반 배정 초안을 함께 만드는 사이트',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" className="font-md">
      <body className="antialiased">{children}</body>
    </html>
  );
}
