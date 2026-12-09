'use client';

import type { Student } from '@/lib/types';
import type { ClassColor } from '@/lib/assign';

export default function StudentCard({ s, color, selected, conflicts, sepCount, highlight, onOpen, onToggleSelect, onDragStart, onDragEnd }: {
  s: Student;
  color: ClassColor;
  selected: boolean;
  conflicts: string[];
  sepCount: number;
  highlight: boolean;
  onOpen: () => void;
  onToggleSelect: (checked: boolean) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}) {
  const levelColor = s.level === '상' ? 'bg-indigo-100 text-indigo-800' : s.level === '하' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-700';
  return (
    <div
      className={`student-card relative rounded-xl border p-2.5 cursor-grab active:cursor-grabbing ${conflicts.length ? 'ring-2 ring-rose-500' : ''} ${highlight ? 'together-highlight' : ''}`}
      draggable
      onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter') onOpen(); }}
      tabIndex={0}
      onDragStart={e => { e.currentTarget.classList.add('dragging'); onDragStart(e); }}
      onDragEnd={e => { e.currentTarget.classList.remove('dragging'); onDragEnd(); }}
      style={{ borderLeft: `5px solid ${color.bar}`, backgroundColor: selected ? '#DBEAFE' : color.bg, borderColor: conflicts.length ? '#F43F5E' : color.border }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <input
            type="checkbox" aria-label={`${s.name} 선택`} checked={selected}
            onClick={e => e.stopPropagation()} onChange={e => onToggleSelect(e.target.checked)}
            className="h-4 w-4 rounded accent-slate-800 cursor-pointer shrink-0"
          />
          <span className="text-base font-extrabold text-slate-900 truncate">{s.name}</span>
          <span className={`rounded px-1.5 py-0.5 text-xs font-extrabold ${s.gender === '남' ? 'bg-blue-100 text-blue-800' : 'bg-rose-100 text-rose-800'}`}>{s.gender}</span>
          <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${levelColor}`}>{s.level}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="rounded px-1.5 py-0.5 text-[11px] font-extrabold" style={{ background: color.badgeBg, color: color.badgeText }}>{s.curClass || '미지정'}</span>
          {s.togetherGroup && <span className="rounded bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 text-[11px] font-extrabold text-emerald-800">🔗{s.togetherGroup}</span>}
          {sepCount > 0 && <span className="rounded bg-rose-100 border border-rose-300 px-1.5 py-0.5 text-[11px] font-extrabold text-rose-800">분리{sepCount}</span>}
          {s.pinned && <span title="반 고정: 자동 배정 때 이 반에 그대로 둡니다" className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-extrabold text-white">📌고정</span>}
          {s.care === 2 && <span title="집중 지도" className="text-xs">⭐</span>}
        </div>
      </div>
      {conflicts.length > 0 && <div className="mt-1.5 rounded bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">⚠️ {conflicts.join(' / ')}</div>}
    </div>
  );
}
