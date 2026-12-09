'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BoardSummary } from '@/lib/types';
import { ApiError, adminApi, authApi } from '@/lib/client-api';
import { useToast } from './ui';

const PIN_RE = /^\d{6,12}$/;
const inputCls = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-800 focus:border-slate-600 focus:outline-none';

/** 관리자 화면: 학년(보드) 만들기, 이름·PIN 바꾸기, 삭제, 들어가기 */
export default function AdminPanel({ onEntered, onLogout }: { onEntered: () => void; onLogout: () => void }) {
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; kind: 'name' | 'pin'; value: string } | null>(null);
  const { show: showToast, node: toastNode } = useToast();

  const load = useCallback(async () => {
    try {
      setBoards((await adminApi.list()).boards);
      setLoadError('');
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { onLogout(); return; }
      setLoadError(e instanceof Error ? e.message : '불러오기 실패');
    }
  }, [onLogout]);

  useEffect(() => {
    adminApi.list().then(r => setBoards(r.boards)).catch(e => setLoadError(e instanceof Error ? e.message : '불러오기 실패'));
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { showToast(e instanceof Error ? e.message : '실패했습니다.', true); }
    setBusy(false);
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { showToast('학년 이름을 입력해 주세요.', true); return; }
    if (!PIN_RE.test(pin)) { showToast('학년 PIN은 6~12자리 숫자로 정해 주세요.', true); return; }
    run(async () => {
      await adminApi.create(name.trim(), pin);
      showToast(`'${name.trim()}'을(를) 만들었습니다. 선생님들께 PIN을 알려 주세요.`);
      setName(''); setPin('');
      await load();
    });
  };

  const saveEdit = () => {
    if (!editing) return;
    const v = editing.value.trim();
    if (editing.kind === 'pin' && !PIN_RE.test(v)) { showToast('학년 PIN은 6~12자리 숫자로 정해 주세요.', true); return; }
    if (editing.kind === 'name' && !v) { showToast('학년 이름을 입력해 주세요.', true); return; }
    run(async () => {
      await adminApi.update(editing.id, editing.kind === 'pin' ? { pin: v } : { name: v });
      showToast(editing.kind === 'pin' ? 'PIN을 바꿨습니다.' : '이름을 바꿨습니다.');
      setEditing(null);
      await load();
    });
  };

  const remove = (b: BoardSummary) => {
    if (!confirm(`'${b.name}'을(를) 삭제할까요?\n학생 ${b.studentCount}명과 백업이 모두 함께 지워지며 되돌릴 수 없습니다.`)) return;
    run(async () => { await adminApi.remove(b.id); showToast(`'${b.name}'을(를) 삭제했습니다.`); await load(); });
  };

  const enter = (b: BoardSummary) => run(async () => { await adminApi.enter(b.id); onEntered(); });

  return (
    <div className="min-h-screen flex flex-col">
      {toastNode}
      <header className="bg-[#263241] text-slate-100 shadow-md">
        <div className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-extrabold tracking-tight">🏫 반 배정 도우미</h1>
            <span className="rounded-full bg-amber-500/90 px-2.5 py-1 text-xs font-extrabold text-slate-900">관리자</span>
          </div>
          <button onClick={async () => { await authApi.logout().catch(() => {}); onLogout(); }} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:text-white">잠그기</button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 p-4 space-y-4">
        <section className="rounded-2xl border border-slate-300 bg-[#EDF0F4] p-4">
          <h2 className="text-base font-extrabold text-slate-900">➕ 새 학년 만들기</h2>
          <p className="mt-1 text-xs text-slate-600">학년마다 따로 PIN을 정합니다. 그 학년 선생님들은 이 PIN으로 들어와 자기 학년 보드만 볼 수 있습니다.</p>
          <form onSubmit={create} className="mt-3 flex flex-wrap items-center gap-2">
            <input aria-label="학년 이름" value={name} maxLength={20} onChange={e => setName(e.target.value)} placeholder="학년 이름 (예: 3학년)" className={`${inputCls} w-48`} />
            <input aria-label="학년 PIN" value={pin} maxLength={12} inputMode="numeric" onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="학년 PIN (6~12자리 숫자)" className={`${inputCls} w-56`} />
            <button disabled={busy} className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-1.5 text-sm font-bold text-white shadow-sm disabled:opacity-50">학년 만들기</button>
          </form>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-base font-extrabold text-slate-900">🏫 학년 목록</h2>
          {loadError && <p className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm font-bold text-rose-700">불러오기 실패: {loadError}</p>}
          {!loadError && boards === null && <p className="py-8 text-center text-sm font-bold text-slate-500">불러오는 중...</p>}
          {boards?.length === 0 && <p className="rounded-2xl border-2 border-dashed border-slate-300 bg-white/70 p-8 text-center text-sm font-bold text-slate-500">아직 학년이 없습니다. 위에서 만들어 주세요.</p>}
          {boards?.map(b => (
            <div key={b.id} className="rounded-2xl border border-slate-300 bg-[#F8FAFC] p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-lg font-extrabold text-slate-900">{b.name}</span>
                  <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-extrabold text-slate-700">학생 {b.studentCount}명</span>
                  <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-extrabold text-slate-700">{b.classCount}개 반</span>
                  {b.hasPin
                    ? <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">PIN 설정됨</span>
                    : <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-xs font-extrabold text-amber-800">PIN 없음 · 관리자만 입장</span>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button disabled={busy} onClick={() => enter(b)} className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-sm font-bold text-white shadow-sm disabled:opacity-50">열기 →</button>
                  <button disabled={busy} onClick={() => setEditing({ id: b.id, kind: 'name', value: b.name })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100">이름 바꾸기</button>
                  <button disabled={busy} onClick={() => setEditing({ id: b.id, kind: 'pin', value: '' })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100">{b.hasPin ? 'PIN 바꾸기' : 'PIN 정하기'}</button>
                  <button disabled={busy} onClick={() => remove(b)} aria-label={`${b.name} 삭제`} className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100">🗑️</button>
                </div>
              </div>
              {editing?.id === b.id && (
                <form onSubmit={e => { e.preventDefault(); saveEdit(); }} className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
                  <input autoFocus aria-label={editing.kind === 'pin' ? '새 PIN' : '새 이름'}
                    value={editing.value} maxLength={editing.kind === 'pin' ? 12 : 20} inputMode={editing.kind === 'pin' ? 'numeric' : 'text'}
                    onChange={e => setEditing({ ...editing, value: editing.kind === 'pin' ? e.target.value.replace(/\D/g, '') : e.target.value })}
                    placeholder={editing.kind === 'pin' ? '새 PIN (6~12자리 숫자)' : '새 학년 이름'} className={`${inputCls} w-56`} />
                  <button disabled={busy} className="rounded-lg bg-[#263241] hover:bg-slate-700 px-4 py-1.5 text-sm font-bold text-white disabled:opacity-50">저장</button>
                  <button type="button" onClick={() => setEditing(null)} className="rounded-lg bg-slate-200 hover:bg-slate-300 px-3 py-1.5 text-sm font-bold text-slate-700">취소</button>
                  {editing.kind === 'pin' && <span className="text-xs text-slate-500">관리자 PIN이나 다른 학년 PIN과 같으면 안 됩니다.</span>}
                </form>
              )}
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
