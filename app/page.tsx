'use client';

import { useCallback, useEffect, useState } from 'react';
import LockScreen from '@/components/LockScreen';
import Board from '@/components/Board';
import AdminPanel from '@/components/AdminPanel';
import { adminApi, authApi, type AuthStatus } from '@/lib/client-api';

// 화면 흐름: PIN 입력 → (관리자) 학년 목록 → 학년 보드 / (학년 PIN) 바로 그 학년 보드
export default function Home() {
  const [auth, setAuth] = useState<AuthStatus | null>(null);

  const refresh = useCallback(async () => {
    try { setAuth(await authApi.status()); } catch { setAuth({ authenticated: false }); }
  }, []);

  useEffect(() => {
    authApi.status().then(setAuth).catch(() => setAuth({ authenticated: false }));
  }, []);

  if (auth === null) {
    return <div className="flex min-h-screen items-center justify-center text-slate-500 font-bold">불러오는 중...</div>;
  }
  if (!auth.authenticated) return <LockScreen onUnlock={refresh} />;

  const logout = () => setAuth({ authenticated: false });
  if (auth.role === 'admin' && !auth.boardId) return <AdminPanel onEntered={refresh} onLogout={logout} />;

  return (
    <Board
      key={auth.boardId ?? 'none'}
      boardName={auth.boardName ?? ''}
      isAdmin={auth.role === 'admin'}
      onLeave={async () => { await adminApi.enter(null).catch(() => {}); await refresh(); }}
      onLogout={logout}
    />
  );
}
