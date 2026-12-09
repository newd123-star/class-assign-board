import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '동학년 반배정 협업 보드',
  description: '같은 학년 담임 선생님들이 반 배정 초안을 함께 만드는 보드',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" className="font-md">
      <body className="antialiased">{children}</body>
    </html>
  );
}
