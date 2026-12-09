'use client';

import { useMemo, useState } from 'react';
import type { Student } from '@/lib/types';
import { byCurClassThenName, tempClassLabel, type StudentForm } from '@/lib/assign';
import { Modal, inputCls } from './ui';

export interface StudentModalResult {
  form: StudentForm;
  together: Set<string>;
  separate: Set<string>;
}

/** 학생 추가/상세 편집 모달. 왼쪽 합반, 오른쪽 분리 대상 선택. */
export default function StudentModal({ student, students, classCount, biSeparates, onClose, onSave, onDelete }: {
  student: Student | null; // null 이면 새 학생
  students: Student[];
  classCount: number;
  biSeparates: Map<string, Set<string>>;
  onClose: () => void;
  onSave: (r: StudentModalResult) => Promise<boolean>;
  onDelete: (s: Student) => void;
}) {
  const [form, setForm] = useState<StudentForm>(() => student
    ? { name: student.name, curClass: student.curClass, gender: student.gender, level: student.level, care: student.care, note: student.note, assignedClass: student.assignedClass, pinned: student.pinned }
    : { name: '', curClass: '1반', gender: '남', level: '중', care: 0, note: '', assignedClass: null, pinned: false });
  const [together, setTogether] = useState<Set<string>>(() => new Set(
    student?.togetherGroup ? students.filter(o => o.id !== student.id && o.togetherGroup === student.togetherGroup).map(o => o.id) : [],
  ));
  const [separate, setSeparate] = useState<Set<string>>(() => new Set(student ? biSeparates.get(student.id) ?? [] : []));
  const [tq, setTq] = useState('');
  const [sq, setSq] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const others = useMemo(() => students.filter(o => o.id !== student?.id).sort(byCurClassThenName), [students, student]);
  const nameOf = (id: string) => students.find(s => s.id === id)?.name ?? '';

  const toggle = (kind: 'together' | 'separate', id: string) => {
    const [set, setSet, other, setOther] = kind === 'together'
      ? [together, setTogether, separate, setSeparate] as const
      : [separate, setSeparate, together, setTogether] as const;
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else {
      next.add(id);
      const o = new Set(other); o.delete(id); setOther(o); // 합반과 분리는 동시에 선택 불가
    }
    setSet(next);
  };

  async function save() {
    const name = form.name.trim();
    if (!name) { setError('학생 이름을 입력해 주세요.'); return; }
    if (name.length > 30) { setError('이름은 30자 이하로 입력해 주세요.'); return; }
    if (students.some(o => o.id !== student?.id && o.name === name)) {
      setError('이미 같은 이름의 학생이 있습니다. (예: 김민준(1) 처럼 구분해 주세요)'); return;
    }
    if (form.note.length > 200) { setError('비고는 200자 이하로 입력해 주세요.'); return; }
    setError('');
    setSaving(true);
    const okSaved = await onSave({ form: { ...form, name, curClass: form.curClass.trim() || '1반', note: form.note.trim() }, together, separate });
    setSaving(false);
    if (okSaved) onClose();
  }

  const set = <K extends keyof StudentForm>(k: K, v: StudentForm[K]) => setForm(f => ({ ...f, [k]: v }));
  const label = 'block text-xs font-bold text-slate-600 mb-1';

  const relationPanel = (kind: 'together' | 'separate') => {
    const isT = kind === 'together';
    const sel = isT ? together : separate;
    const q = (isT ? tq : sq).trim().toLowerCase();
    return (
      <div className={`rounded-xl border p-4 space-y-2.5 ${isT ? 'border-emerald-300 bg-emerald-50/50' : 'border-rose-300 bg-rose-50/50'}`}>
        <div className="flex items-center justify-between">
          <span className={`text-sm font-extrabold ${isT ? 'text-emerald-900' : 'text-rose-900'}`}>
            {isT ? '🟢 합반 대상 (같은 반 희망)' : '🔴 분리 대상 (양방향 자동 적용)'}
          </span>
          <span className="rounded-full bg-white border px-2.5 py-0.5 text-xs font-bold">{sel.size}명 선택</span>
        </div>
        <div className="flex flex-wrap gap-1.5 min-h-[28px]">
          {sel.size === 0 && <span className="text-xs text-slate-400">선택된 학생이 없습니다.</span>}
          {Array.from(sel).map(id => (
            <span key={id} className={`inline-flex items-center gap-1 rounded-full text-white px-2.5 py-0.5 text-xs font-bold ${isT ? 'bg-emerald-600' : 'bg-rose-600'}`}>
              {nameOf(id)} <button type="button" aria-label={`${nameOf(id)} 해제`} onClick={() => toggle(kind, id)}>✕</button>
            </span>
          ))}
        </div>
        <input value={isT ? tq : sq} onChange={e => (isT ? setTq : setSq)(e.target.value)} placeholder="학생 이름 또는 기존반 검색..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:outline-none" />
        <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-1">
          {others.filter(o => !q || `${o.name} ${o.curClass}`.toLowerCase().includes(q)).map(o => {
            const checked = sel.has(o.id);
            return (
              <label key={o.id} className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${checked ? (isT ? 'bg-emerald-100 border-emerald-400' : 'bg-rose-100 border-rose-400') : 'bg-white border-slate-200 text-slate-700'}`}>
                <span className="flex items-center gap-1.5 truncate">
                  <input type="checkbox" checked={checked} onChange={() => toggle(kind, o.id)} className={isT ? 'accent-emerald-600' : 'accent-rose-600'} />
                  {o.name}
                </span>
                <span className="text-[11px] text-slate-500">{o.curClass}</span>
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <Modal open onClose={onClose} wide title={student ? `학생 상세정보 — ${student.name}` : '새 학생 추가'}
      footer={
        <div className="flex items-center justify-between gap-2">
          {student
            ? <button onClick={() => onDelete(student)} className="rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 px-4 py-2 text-sm font-bold text-rose-700">🗑️ 학생 삭제</button>
            : <span />}
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="rounded-xl bg-slate-200 hover:bg-slate-300 px-5 py-2 text-sm font-bold text-slate-700">취소</button>
            <button onClick={save} disabled={saving} className="rounded-xl bg-[#263241] hover:bg-slate-700 px-6 py-2 text-sm font-bold text-white shadow disabled:opacity-60">
              {saving ? '저장 중...' : '저장하기'}
            </button>
          </div>
        </div>
      }>
      <div className="p-5 space-y-5">
        {error && <p role="alert" className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700">{error}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div><label className={label}>이름 *</label><input autoFocus maxLength={30} value={form.name} onChange={e => set('name', e.target.value)} className={inputCls} /></div>
          <div><label className={label}>현재반 (예: 1반)</label><input maxLength={20} value={form.curClass} onChange={e => set('curClass', e.target.value)} className={inputCls} /></div>
          <div>
            <label className={label}>임시 배정반</label>
            <select value={form.assignedClass ?? ''} onChange={e => {
              const v = e.target.value ? Number(e.target.value) : null;
              setForm(f => ({ ...f, assignedClass: v, pinned: v === null ? false : f.pinned }));
            }} className={inputCls}>
              <option value="">미배정</option>
              {Array.from({ length: classCount }, (_, i) => <option key={i} value={i + 1}>{tempClassLabel(i + 1)}</option>)}
            </select>
            <label className={`mt-1.5 flex items-center gap-1.5 text-xs font-bold ${form.assignedClass === null ? 'text-slate-400' : 'text-slate-700 cursor-pointer'}`}>
              <input type="checkbox" disabled={form.assignedClass === null} checked={form.pinned} onChange={e => set('pinned', e.target.checked)} className="accent-slate-800" />
              📌 이 반에 고정 (자동 배정해도 옮기지 않음)
            </label>
          </div>
          <div>
            <label className={label}>성별</label>
            <select value={form.gender} onChange={e => set('gender', e.target.value as StudentForm['gender'])} className={inputCls}>
              <option value="남">남</option><option value="여">여</option>
            </select>
          </div>
          <div>
            <label className={label}>학습수준</label>
            <select value={form.level} onChange={e => set('level', e.target.value as StudentForm['level'])} className={inputCls}>
              <option value="상">상</option><option value="중">중</option><option value="하">하</option>
            </select>
          </div>
          <div>
            <label className={label}>지도난이도</label>
            <select value={form.care} onChange={e => set('care', Number(e.target.value))} className={inputCls}>
              <option value={0}>0 - 일반</option><option value={1}>1 - 관심 필요</option><option value={2}>2 - 집중 지도</option>
            </select>
          </div>
        </div>
        <div>
          <label className={label}>비고 (특이사항)</label>
          <input maxLength={200} value={form.note} onChange={e => set('note', e.target.value)} placeholder="예: 쌍둥이, 학부모 요청 등 (실명·연락처는 적지 마세요)"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-700 focus:outline-none" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {relationPanel('together')}
          {relationPanel('separate')}
        </div>
      </div>
    </Modal>
  );
}
