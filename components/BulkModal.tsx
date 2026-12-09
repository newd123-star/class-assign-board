'use client';

import { useMemo, useState } from 'react';
import type { Student } from '@/lib/types';
import { BULK_EXAMPLE, parseBulkText } from '@/lib/assign';
import { Modal } from './ui';

export default function BulkModal({ students, classCount, onClose, onApply }: {
  students: Student[];
  classCount: number;
  onClose: () => void;
  onApply: (parsed: Student[], mode: 'replace' | 'append') => void;
}) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'replace' | 'append'>('replace');
  const result = useMemo(
    () => parseBulkText(text, classCount, () => crypto.randomUUID(), mode === 'append' ? students : []),
    [text, classCount, mode, students],
  );

  return (
    <Modal open onClose={onClose} title="📋 명단 일괄 입력 (엑셀·구글시트 복붙)"
      subtitle="엑셀에서 표를 복사해 그대로 붙여넣으세요. 배정반 열은 '가반/나반' 또는 '1/2' 모두 인식됩니다."
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl bg-slate-200 hover:bg-slate-300 px-5 py-2 text-sm font-bold text-slate-700">취소</button>
          <button disabled={result.students.length === 0} onClick={() => onApply(result.students, mode)}
            className="rounded-xl bg-[#263241] hover:bg-slate-700 px-6 py-2 text-sm font-bold text-white shadow disabled:opacity-50">명단 반영하기</button>
        </div>
      }>
      <div className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-100 border border-slate-200 rounded-xl p-3">
          <span className="font-bold text-slate-700">열 순서: ①현재반 ②이름* ③성별 ④학습수준 ⑤지도난이도 ⑥합반그룹 ⑦분리대상(이름, 쉼표 구분) ⑧비고 ⑨배정반</span>
          <button onClick={() => setText(BULK_EXAMPLE)} className="text-indigo-700 font-extrabold hover:underline">예시 데이터 채우기</button>
        </div>
        <textarea rows={11} value={text} onChange={e => setText(e.target.value)} placeholder="엑셀에서 복사한 데이터를 여기에 붙여넣기(Ctrl+V) 하세요..."
          className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-mono text-slate-800 focus:border-slate-600 focus:outline-none" />
        {result.errors.length > 0 && (
          <ul className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-800 space-y-0.5">
            {result.errors.slice(0, 5).map(e => <li key={e}>{e}</li>)}
            {result.errors.length > 5 && <li>외 {result.errors.length - 5}건</li>}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-sm font-extrabold text-slate-700">인식된 학생: {result.students.length}명</span>
          <div className="flex flex-wrap items-center gap-4 text-sm font-bold text-slate-700">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} /> 기존 명단 덮어쓰기 (자동 백업됨)
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" checked={mode === 'append'} onChange={() => setMode('append')} /> 기존 명단에 추가
            </label>
          </div>
        </div>
      </div>
    </Modal>
  );
}
