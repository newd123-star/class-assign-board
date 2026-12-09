'use client';

import { useState } from 'react';
import { authApi } from '@/lib/client-api';

export default function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4,12}$/.test(pin)) { setError('PIN은 4~12자리 숫자입니다.'); return; }
    setBusy(true);
    setError('');
    try {
      await authApi.login(pin);
      onUnlock();
    } catch (err) {
      setError(err instanceof Error ? err.message : '로그인에 실패했습니다.');
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-[#1E293B] p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl bg-[#F8FAFC] p-8 shadow-2xl border border-slate-300 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#263241] text-2xl shadow">🔒</div>
        <h1 className="text-2xl font-extrabold text-slate-800">동학년 반배정 협업 보드</h1>
        <p className="mt-2 text-sm text-slate-600">학생 개인정보 보호를 위해 학년 공통 PIN을 입력하세요.</p>
        <label htmlFor="pin" className="sr-only">PIN</label>
        <input
          id="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={12} autoFocus
          value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••"
          className="mt-6 w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-center text-2xl tracking-[0.5em] font-bold text-slate-800 focus:border-slate-700 focus:outline-none"
        />
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-rose-600">{error}</p>}
        <button disabled={busy} className="mt-5 w-full rounded-xl bg-[#263241] py-3.5 text-base font-bold text-white shadow hover:bg-slate-700 disabled:opacity-60 transition">
          {busy ? '확인 중...' : '잠금 해제하고 입장하기'}
        </button>
        <p className="mt-4 text-xs text-slate-500">PIN은 학년 부장 선생님께 문의하세요. (서버에서 확인하며 화면 코드에는 들어 있지 않습니다)</p>
      </form>
    </div>
  );
}
