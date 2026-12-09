'use client';

import { useEffect, useState } from 'react';
import LockScreen from '@/components/LockScreen';
import Board from '@/components/Board';
import { authApi } from '@/lib/client-api';

export default function Home() {
  const [auth, setAuth] = useState<boolean | null>(null);

  useEffect(() => {
    authApi.status().then(r => setAuth(r.authenticated)).catch(() => setAuth(false));
  }, []);

  if (auth === null) {
    return <div className="flex min-h-screen items-center justify-center text-slate-500 font-bold">불러오는 중...</div>;
  }
  if (!auth) return <LockScreen onUnlock={() => setAuth(true)} />;
  return <Board onLogout={() => setAuth(false)} />;
}
