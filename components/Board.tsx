'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardState, Student } from '@/lib/types';
import {
  analyzeConflicts, applyStudentEdit, autoAssign, byCurClassThenName, curClassOf, expandWithTogether,
  makeColorFn, moveStudents, naturalClassCompare, normalizeTogetherGroups, tempClassLabel, toCsv, uniqueCurClasses,
} from '@/lib/assign';
import { ApiError, authApi, boardApi, snapshotApi, studentApi } from '@/lib/client-api';
import StudentCard from './StudentCard';
import StudentModal, { type StudentModalResult } from './StudentModal';
import BulkModal from './BulkModal';
import BackupModal from './BackupModal';
import { useToast } from './ui';

type Snapshot = { students: Student[]; classCount: number };
type Sync = { text: string; dot: string };
const FONT_KEY = 'board_font_size';

export default function Board({ boardName, isAdmin, onLeave, onLogout }: {
  boardName: string;
  isAdmin: boolean;
  onLeave: () => void;   // 관리자: 학년 목록으로 돌아가기
  onLogout: () => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [classCount, setClassCount] = useState(4);
  const [loaded, setLoaded] = useState(false);
  const [sync, setSync] = useState<Sync>({ text: '불러오는 중', dot: 'bg-amber-400' });
  const [tab, setTab] = useState<'unassigned' | 'assigned'>('unassigned');
  const [search, setSearch] = useState('');
  const [filterConflict, setFilterConflict] = useState(false);
  const [filterCare, setFilterCare] = useState(false);
  const [filterCur, setFilterCur] = useState<string | null>(null);
  const [moveTogether, setMoveTogether] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [editing, setEditing] = useState<Student | 'new' | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [dragGroup, setDragGroup] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<number | 'tab' | null>(null);
  const [font, setFont] = useState(() => (typeof window !== 'undefined' && localStorage.getItem(FONT_KEY)) || 'font-md');
  // show 는 useCallback 으로 고정된 함수라 의존성에 넣어도 무한 루프가 생기지 않는다.
  // (객체 전체를 의존성에 넣었다가 매 렌더마다 /api/board 를 다시 부르던 버그가 있었음)
  const { show: showToast, node: toastNode } = useToast();

  const versionRef = useRef<number | null>(null);
  const busyRef = useRef(false);           // 저장 중엔 폴링 결과를 무시

  // ==================== 서버 동기화 ====================
  const applyBoard = useCallback((b: BoardState) => {
    versionRef.current = b.version;
    setStudents(b.students);
    setClassCount(b.classCount);
    setLoaded(true);
  }, []);

  const handleError = useCallback((e: unknown, fallback: string) => {
    if (e instanceof ApiError && e.status === 401) { showToast('세션이 만료되었습니다. PIN을 다시 입력해 주세요.', true); onLogout(); return; }
    showToast(e instanceof Error ? e.message : fallback, true);
    setSync({ text: '저장 실패', dot: 'bg-rose-400' });
  }, [onLogout, showToast]);

  const reload = useCallback(async () => {
    try {
      const r = await boardApi.get();
      if ('students' in r) applyBoard(r);
      setSync({ text: '동기화 완료', dot: 'bg-emerald-400' });
    } catch (e) {
      handleError(e, '불러오기에 실패했습니다.');
    }
  }, [applyBoard, handleError]);

  useEffect(() => {
    boardApi.get()
      .then(r => { if ('students' in r) applyBoard(r); setSync({ text: '동기화 완료', dot: 'bg-emerald-400' }); })
      .catch(e => handleError(e, '불러오기에 실패했습니다.'));
  }, [applyBoard, handleError]);

  // 3초마다 다른 선생님의 변경 확인 (탭이 보일 때만)
  useEffect(() => {
    const t = setInterval(async () => {
      if (busyRef.current || document.hidden || versionRef.current == null) return;
      try {
        const r = await boardApi.get(versionRef.current);
        if (busyRef.current) return;
        if ('students' in r) { applyBoard(r); setSync({ text: '다른 선생님 변경 반영', dot: 'bg-sky-400' }); }
        else setSync({ text: '실시간 연결됨', dot: 'bg-emerald-400' });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) onLogout();
        else setSync({ text: '연결 오류', dot: 'bg-rose-400' });
      }
    }, 3000);
    return () => clearInterval(t);
  }, [applyBoard, onLogout]);

  const pushUndo = () => setUndoStack(st => [...st.slice(-19), { students, classCount }]);

  /** 보드 전체 저장(PUT). 낙관적으로 화면을 먼저 바꾸고, 실패하면 서버 상태로 되돌린다. */
  const commit = async (next: Student[], nextCount: number, msg?: string, undo = true) => {
    if (undo) pushUndo();
    setStudents(next);
    setClassCount(nextCount);
    busyRef.current = true;
    setSync({ text: '저장 중...', dot: 'bg-amber-400' });
    try {
      if (versionRef.current == null) throw new Error('아직 보드를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
      const r = await boardApi.put(nextCount, next, versionRef.current);
      versionRef.current = r.version;
      setSync({ text: '저장 완료', dot: 'bg-emerald-400' });
      if (msg) showToast(msg);
    } catch (e) {
      handleError(e, '저장에 실패했습니다.');
      await reload();
    } finally {
      busyRef.current = false;
    }
  };

  /** 학생 1명 단위 API(POST/PATCH/DELETE) 실행 후 최신 상태 다시 불러오기 */
  const single = async (fn: () => Promise<unknown>, msg: string) => {
    pushUndo();
    busyRef.current = true;
    setSync({ text: '저장 중...', dot: 'bg-amber-400' });
    try {
      await fn();
      showToast(msg);
      return true;
    } catch (e) {
      handleError(e, '저장에 실패했습니다.');
      return false;
    } finally {
      busyRef.current = false;
      await reload();
    }
  };

  // ==================== 글자 크기 ====================
  useEffect(() => {
    document.documentElement.classList.remove('font-md', 'font-lg', 'font-xl');
    document.documentElement.classList.add(font);
    localStorage.setItem(FONT_KEY, font);
  }, [font]);

  // ==================== 파생 데이터 ====================
  const analysis = useMemo(() => analyzeConflicts(students), [students]);
  const colorOf = useMemo(() => makeColorFn(students), [students]);
  const curClasses = useMemo(() => uniqueCurClasses(students), [students]);
  const anyFilter = Boolean(search || filterConflict || filterCare || filterCur);
  const matches = (s: Student) => {
    if (filterCur && curClassOf(s) !== filterCur) return false;
    if (filterConflict && !analysis.conflictMap.has(s.id)) return false;
    if (filterCare && s.care < 2) return false;
    if (search) {
      const hay = `${s.name} ${s.curClass} ${s.note} ${s.togetherGroup}`.toLowerCase();
      if (!hay.includes(search.toLowerCase())) return false;
    }
    return true;
  };
  const unassignedCount = students.filter(s => s.assignedClass === null).length;
  const boys = students.filter(s => s.gender === '남').length;

  // ==================== 동작 ====================
  const moveTo = (ids: string[], target: number | null) => {
    const finalIds = expandWithTogether(students, ids, moveTogether);
    if (!finalIds.length) return;
    setSelected(new Set());
    const names = finalIds.map(id => students.find(s => s.id === id)?.name).join(', ');
    const label = tempClassLabel(target);
    commit(moveStudents(students, finalIds, target), classCount,
      finalIds.length > ids.length ? `🔗 합반 친구 포함 ${finalIds.length}명(${names})을 ${label}으로 함께 이동했습니다.` : `${finalIds.length}명을 ${label}으로 이동했습니다.`);
  };

  const onDragStart = (s: Student) => (e: React.DragEvent) => {
    const base = selected.has(s.id) ? Array.from(selected) : [s.id];
    if (moveTogether && s.togetherGroup) setDragGroup(s.togetherGroup);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-student-ids', JSON.stringify(base));
  };
  const onDragEnd = () => { setDragGroup(null); setDropTarget(null); };
  // 드롭 대상은 data-target 속성으로 구분: 'none' = 미배정 탭, 숫자 = 임시배정 반
  const targetOf = (e: React.DragEvent): number | 'tab' => {
    const t = (e.currentTarget as HTMLElement).dataset.target;
    return t === 'none' ? 'tab' : Number(t);
  };
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setDropTarget(targetOf(e)); };
  const handleDragLeave = (e: React.DragEvent) => { const k = targetOf(e); setDropTarget(t => (t === k ? null : t)); };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDropTarget(null);
    const k = targetOf(e);
    let ids: unknown = [];
    try { ids = JSON.parse(e.dataTransfer.getData('application/x-student-ids') || '[]'); } catch { /* 다른 곳에서 끌어온 것 */ }
    if (Array.isArray(ids) && ids.length) moveTo(ids.filter((x): x is string => typeof x === 'string'), k === 'tab' ? null : k);
  };
  const dropHandlers = { onDragOver: handleDragOver, onDragLeave: handleDragLeave, onDrop: handleDrop };

  const saveStudent = async ({ form, together, separate }: StudentModalResult): Promise<boolean> => {
    const orig = editing === 'new' ? null : editing;
    const origTogether = new Set(orig?.togetherGroup ? students.filter(o => o.id !== orig.id && o.togetherGroup === orig.togetherGroup).map(o => o.id) : []);
    const origSep = orig ? analysis.biSeparates.get(orig.id) ?? new Set<string>() : new Set<string>();
    const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every(x => b.has(x));
    const relationsSame = sameSet(together, origTogether) && sameSet(separate, origSep);
    const moveAffectsGroup = !!orig?.togetherGroup && moveTogether && form.assignedClass !== orig.assignedClass && form.assignedClass !== null;

    // 관계 변경이 없으면 학생 1명 API, 있으면 보드 전체 저장(양방향 관계를 한 트랜잭션으로)
    if (!orig && together.size === 0 && separate.size === 0) {
      return single(() => studentApi.create({ ...form, pinned: form.pinned && form.assignedClass !== null, togetherGroup: '' }), `${form.name} 학생을 추가했습니다.`);
    }
    if (orig && relationsSame && !moveAffectsGroup) {
      return single(() => studentApi.update(orig.id, form), `${form.name} 학생 정보를 저장했습니다.`);
    }
    const { students: next } = applyStudentEdit(students, orig?.id ?? null, form, together, separate, moveTogether, () => crypto.randomUUID());
    await commit(next, classCount, `${form.name} 학생 정보를 저장했습니다.`);
    return true;
  };

  const deleteStudent = async (s: Student) => {
    if (!confirm(`${s.name} 학생을 명단에서 삭제할까요?`)) return;
    setEditing(null);
    setSelected(sel => { const n = new Set(sel); n.delete(s.id); return n; });
    await single(() => studentApi.remove(s.id), `${s.name} 학생을 삭제했습니다.`);
  };

  const runAutoAssign = async () => {
    if (!students.length) { showToast('배정할 학생이 없습니다.', true); return; }
    const pinnedCount = students.filter(s => s.pinned).length;
    if (!confirm(`성비·학습수준·지도난이도·분리·합반 조건에 맞춰 자동 초안 배정할까요?${pinnedCount ? `\n📌 반 고정 학생 ${pinnedCount}명은 지금 반에 그대로 둡니다.` : ''}\n(실행 직전 현재 상태가 자동으로 백업됩니다.)`)) return;
    try { await snapshotApi.create('자동배정 직전 자동백업', true); }
    catch (e) { handleError(e, '자동 백업에 실패해 자동 배정을 중단했습니다.'); return; }
    await commit(autoAssign(students, classCount), classCount, '✨ 자동 초안 배정이 완료되었습니다.');
    setTab('assigned');
  };

  const applyBulk = async (parsed: Student[], mode: 'replace' | 'append') => {
    if (mode === 'replace' && students.length) {
      try { await snapshotApi.create('명단 덮어쓰기 직전 자동백업', true); }
      catch (e) { handleError(e, '자동 백업에 실패해 덮어쓰기를 중단했습니다.'); return; }
    }
    let next: Student[];
    if (mode === 'replace') next = parsed;
    else {
      const names = new Set(students.map(s => s.name));
      next = [...students, ...parsed.filter(p => !names.has(p.name))];
    }
    setBulkOpen(false);
    await commit(normalizeTogetherGroups(next), classCount, `총 ${parsed.length}명의 명단을 반영했습니다.`);
  };

  const changeClassCount = (n: number) => {
    const next = students.map(s => (s.assignedClass !== null && s.assignedClass > n ? { ...s, assignedClass: null, pinned: false } : s));
    commit(next, n, `임시배정 반 수를 ${n}개 반으로 변경했습니다.`);
  };

  const undo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setUndoStack(st => st.slice(0, -1));
    commit(prev.students, prev.classCount, '직전 작업으로 되돌렸습니다.', false);
  };

  const exportCsv = () => {
    const blob = new Blob([toCsv(students)], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `동학년_반배정_결과_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const toggleSelect = (id: string, on: boolean) => setSelected(sel => { const n = new Set(sel); if (on) n.add(id); else n.delete(id); return n; });

  const card = (s: Student) => (
    <StudentCard key={s.id} s={s} color={colorOf(curClassOf(s))} selected={selected.has(s.id)}
      conflicts={analysis.conflictMap.get(s.id) ?? []} sepCount={analysis.biSeparates.get(s.id)?.size ?? 0}
      highlight={!!dragGroup && s.togetherGroup === dragGroup}
      onOpen={() => setEditing(s)} onToggleSelect={on => toggleSelect(s.id, on)}
      onDragStart={onDragStart(s)} onDragEnd={onDragEnd} />
  );

  // ==================== 화면 ====================
  const btn = 'rounded-lg px-3 py-1.5 text-sm font-bold text-white shadow-sm transition disabled:opacity-40';
  const subBtn = 'rounded-lg border px-3 py-1.5 text-sm font-bold transition';

  const unassigned = students.filter(s => s.assignedClass === null && matches(s));
  const unassignedClasses = Array.from(new Set(unassigned.map(curClassOf))).sort(naturalClassCompare);

  return (
    <div className="min-h-screen flex flex-col pb-24">
      {toastNode}

      {/* 상단 헤더 */}
      <header className="md:sticky top-0 z-30 bg-[#263241] text-slate-100 shadow-md">
        <div className="mx-auto max-w-[1680px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-extrabold tracking-tight">🏫 반 배정 도우미</h1>
            {boardName && <span className="rounded-lg bg-white/10 border border-slate-500 px-2.5 py-1 text-sm font-extrabold text-white">{boardName}</span>}
            {isAdmin && <button onClick={onLeave} className="rounded-lg bg-amber-500/90 hover:bg-amber-400 px-2.5 py-1 text-xs font-extrabold text-slate-900">🏛 학년 목록</button>}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-700/90 px-2.5 py-1 text-xs font-medium text-slate-200 border border-slate-600">
              <span className={`h-2 w-2 rounded-full ${sync.dot}`} />{sync.text}
            </span>
          </div>

          <nav className="flex items-center gap-2 bg-slate-800/80 p-1 rounded-xl border border-slate-600/70" aria-label="보기 전환">
            <button onClick={() => setTab('unassigned')} data-target="none" {...dropHandlers}
              className={`px-4 py-2 rounded-lg text-sm transition flex items-center gap-2 ${tab === 'unassigned' ? 'bg-white text-slate-900 font-extrabold shadow' : 'font-bold text-slate-300 hover:text-white'} ${dropTarget === 'tab' ? 'tab-drop-over' : ''}`}>
              📥 미배정 <span className="rounded-full bg-slate-700 text-white px-2 py-0.5 text-xs">{unassignedCount}</span>
            </button>
            <button onClick={() => setTab('assigned')}
              className={`px-4 py-2 rounded-lg text-sm transition flex items-center gap-2 ${tab === 'assigned' ? 'bg-white text-slate-900 font-extrabold shadow' : 'font-bold text-slate-300 hover:text-white'}`}>
              🏫 임시배정 <span className="rounded-full bg-slate-700 text-white px-2 py-0.5 text-xs">{students.length - unassignedCount}</span>
            </button>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg bg-slate-800 border border-slate-600 p-0.5 text-xs">
              <span className="px-2 text-slate-300 font-medium">글자</span>
              {[['font-md', '보통'], ['font-lg', '크게'], ['font-xl', '아주크게']].map(([cls, label]) => (
                <button key={cls} onClick={() => setFont(cls)} className={`px-2 py-1 rounded font-bold ${font === cls ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'}`}>{label}</button>
              ))}
            </div>
            <select aria-label="임시배정 반 수" disabled={!loaded} value={classCount} onChange={e => changeClassCount(Number(e.target.value))}
              className="rounded-lg bg-slate-700 border border-slate-500 px-2.5 py-1.5 text-sm font-bold text-white focus:outline-none">
              {[2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}개 반 (가~{tempClassLabel(n).replace('반', '')})</option>)}
            </select>
            <button onClick={runAutoAssign} disabled={!loaded} className={`${btn} bg-indigo-600 hover:bg-indigo-500`}>✨ 자동 초안</button>
            <button onClick={() => setBackupOpen(true)} disabled={!loaded} className={`${btn} bg-amber-600 hover:bg-amber-500`}>💾 백업/복원</button>
            <button onClick={undo} disabled={!undoStack.length} className={`${btn} bg-slate-600 hover:bg-slate-500`}>↩️ 취소</button>
            <button onClick={() => setBulkOpen(true)} disabled={!loaded} className={`${btn} bg-emerald-600 hover:bg-emerald-500`}>📋 명단 일괄 입력</button>
            <button onClick={() => setEditing('new')} disabled={!loaded} className={`${btn} bg-sky-600 hover:bg-sky-500`}>+ 학생 추가</button>
            <button onClick={exportCsv} disabled={!loaded} className={`${btn} bg-slate-700 hover:bg-slate-600 border border-slate-500`}>📥 엑셀(CSV)</button>
            <button onClick={async () => { await authApi.logout().catch(() => {}); onLogout(); }} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:text-white">잠그기</button>
          </div>
        </div>
      </header>

      {/* 서브 툴바 */}
      <div className="bg-[#E5E9F0] border-b border-slate-300">
        <div className="mx-auto max-w-[1680px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input value={search} onChange={e => setSearch(e.target.value.trim())} placeholder="🔍 이름, 기존반, 비고 검색..." aria-label="검색"
              className="w-60 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-slate-600 focus:outline-none" />
            <button onClick={() => setFilterConflict(v => !v)} className={`${subBtn} ${filterConflict ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'}`}>⚠️ 충돌만 보기</button>
            <button onClick={() => setFilterCare(v => !v)} className={`${subBtn} ${filterCare ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'}`}>⭐ 집중지도만</button>
            <button onClick={() => setMoveTogether(v => !v)} className={`${subBtn} ${moveTogether ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300'}`}>🔗 합반 함께 이동: {moveTogether ? 'ON' : 'OFF'}</button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-700">
            <span className="rounded-lg bg-white border border-slate-300 px-2.5 py-1">전체 {students.length}명</span>
            <span className="rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-blue-700">남 {boys}</span>
            <span className="rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-rose-700">여 {students.length - boys}</span>
            <span className={`rounded-lg px-2.5 py-1 border ${analysis.totalConflicts ? 'bg-rose-100 border-rose-300 text-rose-800' : 'bg-emerald-100 border-emerald-300 text-emerald-800'}`}>
              {analysis.totalConflicts ? `⚠️ 충돌 ${analysis.totalConflicts}건` : '✅ 충돌 없음'}
            </span>
          </div>
        </div>
        <div className="mx-auto max-w-[1680px] px-4 pb-2.5 flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold text-slate-600">🎨 기존반 (클릭하여 필터):</span>
          <button onClick={() => setFilterCur(null)} className={`rounded-full px-3 py-1 text-xs font-extrabold border ${!filterCur ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300'}`}>전체 보기</button>
          {curClasses.map(cls => {
            const c = colorOf(cls);
            const active = filterCur === cls;
            return (
              <button key={cls} onClick={() => setFilterCur(active ? null : cls)} style={{ background: active ? c.bar : c.badgeBg, color: active ? '#fff' : c.badgeText, borderColor: c.bar }}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold border">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: active ? '#fff' : c.bar }} />{cls}
              </button>
            );
          })}
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1680px] flex-1 p-4">
        {!loaded && <div className="py-20 text-center font-bold text-slate-500">보드를 불러오는 중...</div>}

        {loaded && students.length === 0 && (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white/70 p-10 text-center space-y-3">
            <p className="text-lg font-extrabold text-slate-700">아직 학생이 없습니다.</p>
            <p className="text-sm text-slate-500">엑셀 명단을 붙여넣거나 학생을 한 명씩 추가해 시작하세요.</p>
            <div className="flex justify-center gap-2">
              <button onClick={() => setBulkOpen(true)} className={`${btn} bg-emerald-600 hover:bg-emerald-500`}>📋 명단 일괄 입력</button>
              <button onClick={() => setEditing('new')} className={`${btn} bg-sky-600 hover:bg-sky-500`}>+ 학생 추가</button>
            </div>
          </div>
        )}

        {/* 탭 1: 미배정 (기존 반별 아코디언) */}
        {loaded && students.length > 0 && tab === 'unassigned' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#EDF0F4] border border-slate-300 px-4 py-2.5">
              <p className="text-sm text-slate-700"><b className="text-slate-900">📥 미배정 작업 공간</b> — 반(▶)을 펼쳐 학생을 클릭해 합반·분리 조건을 정하거나, 체크해서 임시배정 반으로 옮기세요.</p>
              <div className="flex items-center gap-2">
                <button onClick={() => setExpanded(new Set(curClasses))} className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100">▼ 모두 펼치기</button>
                <button onClick={() => setExpanded(new Set())} className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100">▶ 모두 접기</button>
              </div>
            </div>
            {unassignedClasses.length === 0 && (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white/70 p-10 text-center text-slate-500 font-bold">미배정 학생이 없거나 검색 조건에 맞는 학생이 없습니다.</div>
            )}
            {unassignedClasses.map(cls => {
              const list = unassigned.filter(s => curClassOf(s) === cls).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
              const c = colorOf(cls);
              const open = anyFilter || expanded.has(cls);
              const allSel = list.every(s => selected.has(s.id));
              return (
                <div key={cls} className="rounded-2xl border bg-[#F8FAFC] shadow-sm overflow-hidden" style={{ borderColor: c.border }}>
                  <div role="button" tabIndex={0} aria-expanded={open}
                    onClick={() => setExpanded(ex => { const n = new Set(ex); if (n.has(cls)) n.delete(cls); else n.add(cls); return n; })}
                    onKeyDown={e => { if (e.key === 'Enter') (e.currentTarget as HTMLElement).click(); }}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 cursor-pointer select-none" style={{ background: c.bg, borderLeft: `6px solid ${c.bar}` }}>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-sm font-black" style={{ color: c.badgeText }}>{open ? '▼' : '▶'}</span>
                      <span className="text-base font-extrabold text-slate-900">{cls}</span>
                      <span className="rounded-full px-2.5 py-0.5 text-xs font-extrabold" style={{ background: c.badgeBg, color: c.badgeText }}>{list.length}명</span>
                      <span className="text-xs font-bold text-slate-600">남 {list.filter(s => s.gender === '남').length} · 여 {list.filter(s => s.gender === '여').length}</span>
                    </div>
                    <button onClick={e => { e.stopPropagation(); setSelected(sel => { const n = new Set(sel); list.forEach(s => (allSel ? n.delete(s.id) : n.add(s.id))); return n; }); }}
                      className="rounded-lg bg-white hover:bg-slate-100 border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-700">☑ 이 반 전체 {allSel ? '해제' : '선택'}</button>
                  </div>
                  {open && <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 bg-[#F4F6F9]">{list.map(card)}</div>}
                </div>
              );
            })}
          </section>
        )}

        {/* 탭 2: 임시배정 보드 */}
        {loaded && students.length > 0 && tab === 'assigned' && (
          <section className={`grid gap-4 grid-cols-1 md:grid-cols-2 ${classCount >= 4 ? 'xl:grid-cols-4' : classCount === 3 ? 'xl:grid-cols-3' : ''}`}>
            {Array.from({ length: classCount }, (_, i) => i + 1).map(n => {
              const all = students.filter(s => s.assignedClass === n);
              const list = all.filter(matches).sort(byCurClassThenName);
              const dist = new Map<string, number>();
              all.forEach(s => dist.set(curClassOf(s), (dist.get(curClassOf(s)) ?? 0) + 1));
              return (
                <div key={n} data-target={n} {...dropHandlers} className={`drop-zone flex flex-col rounded-2xl border-2 border-slate-300 bg-[#EDF0F4] shadow-sm min-h-[420px] transition ${dropTarget === n ? 'drag-over' : ''}`}>
                  <div className="rounded-t-xl bg-[#2F3E4E] text-white px-4 py-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-lg font-extrabold">{tempClassLabel(n)}</span>
                      <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-sm font-extrabold">{all.length}명</span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-200 font-semibold">
                      <span>남 {all.filter(s => s.gender === '남').length} / 여 {all.filter(s => s.gender === '여').length}</span>
                      <span>지도합계 {all.reduce((a, s) => a + s.care, 0)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {dist.size === 0 && <span className="text-[11px] text-slate-400">배정된 학생 없음</span>}
                      {Array.from(dist.keys()).sort(naturalClassCompare).map(k => {
                        const c = colorOf(k);
                        return <span key={k} className="rounded px-1.5 py-0.5 text-[11px] font-extrabold" style={{ background: c.badgeBg, color: c.badgeText }}>●{k} {dist.get(k)}</span>;
                      })}
                    </div>
                  </div>
                  <div className="flex-1 p-3 space-y-2">
                    {list.length ? list.map(card) : (
                      <div className="h-full min-h-[200px] flex items-center justify-center text-sm font-bold text-slate-400 border-2 border-dashed border-slate-300 rounded-xl">여기로 학생을 드래그하세요</div>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </main>

      {/* 다중 선택 이동 바 (드래그가 어려운 모바일에서도 이동 가능) */}
      {selected.size > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-[#1E293B] text-white px-5 py-3 shadow-2xl border border-slate-600 max-w-[95vw]">
          <span className="text-sm font-extrabold text-amber-300 mr-2">👥 {selected.size}명 선택됨 → 이동:</span>
          <button onClick={() => moveTo(Array.from(selected), null)} className="rounded-lg bg-slate-600 hover:bg-slate-500 px-3 py-1.5 text-xs font-bold">📥 미배정</button>
          {Array.from({ length: classCount }, (_, i) => (
            <button key={i} onClick={() => moveTo(Array.from(selected), i + 1)} className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-bold">{tempClassLabel(i + 1)}</button>
          ))}
          <button onClick={() => setSelected(new Set())} className="ml-2 rounded-lg bg-slate-700 hover:bg-slate-600 px-3 py-1.5 text-xs font-bold text-slate-200">선택 해제</button>
        </div>
      )}

      {editing && (
        <StudentModal key={editing === 'new' ? 'new' : editing.id} student={editing === 'new' ? null : editing} students={students}
          classCount={classCount} biSeparates={analysis.biSeparates}
          onClose={() => setEditing(null)} onSave={saveStudent} onDelete={deleteStudent} />
      )}
      {bulkOpen && <BulkModal students={students} classCount={classCount} onClose={() => setBulkOpen(false)} onApply={applyBulk} />}
      {backupOpen && <BackupModal onClose={() => setBackupOpen(false)} toast={showToast} onRestored={b => { setUndoStack([]); applyBoard(b); }} />}
    </div>
  );
}
