'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BoardState, SnapshotMeta } from '@/lib/types';
import { snapshotApi } from '@/lib/client-api';
import { Modal } from './ui';

export default function BackupModal({ onClose, onRestored, toast }: {
  onClose: () => void;
  onRestored: (b: BoardState) => void;
  toast: (msg: string, error?: boolean) => void;
}) {
  const [list, setList] = useState<SnapshotMeta[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setList((await snapshotApi.list()).snapshots);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '불러오기 실패');
    }
  }, []);
  useEffect(() => {
    snapshotApi.list().then(r => setList(r.snapshots)).catch(e => setLoadError(e instanceof Error ? e.message : '불러오기 실패'));
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast(e instanceof Error ? e.message : '실패했습니다.', true); }
    setBusy(false);
  };

  return (
    <Modal open onClose={onClose} title="💾 스냅샷 백업 / 복원" subtitle="자동 배정·덮어쓰기·복원 직전에는 현재 상태가 자동 백업됩니다. (최대 30개 보관)">
      <form className="p-4 border-b border-slate-200 bg-white flex gap-2"
        onSubmit={e => { e.preventDefault(); run(async () => {
          const n = name.trim() || '수동 백업';
          await snapshotApi.create(n);
          setName('');
          toast(`'${n}' 스냅샷이 저장되었습니다.`);
          await load();
        }); }}>
        <input value={name} maxLength={50} onChange={e => setName(e.target.value)} placeholder="백업 이름 (예: 1차 협의안)"
          className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold text-slate-800 focus:border-slate-600 focus:outline-none" />
        <button disabled={busy} className="rounded-xl bg-amber-600 hover:bg-amber-500 px-4 py-2 text-sm font-bold text-white shadow disabled:opacity-60">현재 상태 저장</button>
      </form>
      <div className="p-4 space-y-2.5 bg-[#F1F5F9] min-h-[200px]">
        {loadError && <div className="py-8 text-center text-sm font-bold text-rose-600">불러오기 실패: {loadError}</div>}
        {!loadError && list === null && <div className="py-8 text-center text-sm font-bold text-slate-500">백업 목록을 불러오는 중...</div>}
        {list?.length === 0 && <div className="py-10 text-center text-sm font-bold text-slate-400">저장된 백업 스냅샷이 없습니다.</div>}
        {list?.map(s => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-slate-200 p-3.5">
            <div>
              <div className="flex items-center gap-2">
                <span className={`rounded px-2 py-0.5 text-[11px] font-extrabold ${s.isAuto ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-800'}`}>{s.isAuto ? '자동' : '수동'}</span>
                <span className="text-sm font-extrabold text-slate-800">{s.name}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500 font-medium">
                {new Date(s.createdAt).toLocaleString('ko-KR')} · {s.classCount}개 반 · {s.studentCount}명
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button disabled={busy} onClick={() => {
                if (!confirm('선택한 백업 시점으로 복원할까요?\n(복원 직전 현재 상태는 자동 백업됩니다.)')) return;
                run(async () => { onRestored(await snapshotApi.restore(s.id)); toast('백업 스냅샷으로 복원되었습니다.'); onClose(); });
              }} className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60">↩️ 복원</button>
              <button disabled={busy} aria-label="백업 삭제" onClick={() => {
                if (!confirm('이 백업을 삭제할까요?')) return;
                run(async () => { await snapshotApi.remove(s.id); await load(); });
              }} className="rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-60">🗑️</button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
