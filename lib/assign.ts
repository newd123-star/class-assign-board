// 반배정 순수 로직
// 출처: 다른 수업에서 다른 선생님이 공유해 주신 Google Apps Script 반배정 보드(Index.html)의
// 충돌 분석·자동 배정·명단 파싱 함수를 TypeScript로 옮기고, 학생 키를 이름 → id로 바꿈
import type { Student } from './types';

export const TEMP_CLASS_NAMES = ['가', '나', '다', '라', '마', '바', '사', '아'];

export const CLASS_PALETTE = [
  { bar: '#3B82F6', bg: '#EFF6FF', border: '#BFDBFE', badgeBg: '#DBEAFE', badgeText: '#1D4ED8' },
  { bar: '#10B981', bg: '#ECFDF5', border: '#A7F3D0', badgeBg: '#D1FAE5', badgeText: '#047857' },
  { bar: '#F59E0B', bg: '#FFFBEB', border: '#FDE68A', badgeBg: '#FEF3C7', badgeText: '#B45309' },
  { bar: '#F43F5E', bg: '#FFF1F2', border: '#FECDD3', badgeBg: '#FFE4E6', badgeText: '#BE123C' },
  { bar: '#8B5CF6', bg: '#F5F3FF', border: '#DDD6FE', badgeBg: '#EDE9FE', badgeText: '#6D28D9' },
  { bar: '#06B6D4', bg: '#ECFEFF', border: '#A5F3FC', badgeBg: '#CFFAFE', badgeText: '#0E7490' },
  { bar: '#EC4899', bg: '#FDF2F8', border: '#FBCFE8', badgeBg: '#FCE7F3', badgeText: '#BE185D' },
  { bar: '#84CC16', bg: '#F7FEE7', border: '#D9F99D', badgeBg: '#ECFCCB', badgeText: '#4D7C0F' },
  { bar: '#F97316', bg: '#FFF7ED', border: '#FED7AA', badgeBg: '#FFEDD5', badgeText: '#C2410C' },
  { bar: '#64748B', bg: '#F8FAFC', border: '#CBD5E1', badgeBg: '#E2E8F0', badgeText: '#334155' },
];
export type ClassColor = (typeof CLASS_PALETTE)[number];

export function tempClassLabel(n: number | null): string {
  if (!n || n < 1) return '미배정';
  return (TEMP_CLASS_NAMES[n - 1] || String(n)) + '반';
}

export function naturalClassCompare(a?: string, b?: string): number {
  const sa = String(a || '').trim();
  const sb = String(b || '').trim();
  const na = sa.match(/\d+/g);
  const nb = sb.match(/\d+/g);
  if (na && nb) {
    const len = Math.min(na.length, nb.length);
    for (let i = 0; i < len; i++) {
      const diff = Number(na[i]) - Number(nb[i]);
      if (diff !== 0) return diff;
    }
  }
  return sa.localeCompare(sb, 'ko');
}

export const curClassOf = (s: Student) => s.curClass || '미지정';

export function uniqueCurClasses(students: Student[]): string[] {
  return Array.from(new Set(students.map(curClassOf))).sort(naturalClassCompare);
}

export function makeColorFn(students: Student[]) {
  const classes = uniqueCurClasses(students);
  return (cur: string): ClassColor => CLASS_PALETTE[Math.max(0, classes.indexOf(cur || '미지정')) % CLASS_PALETTE.length];
}

export function byCurClassThenName(a: Student, b: Student) {
  const c = naturalClassCompare(a.curClass, b.curClass);
  return c !== 0 ? c : a.name.localeCompare(b.name, 'ko');
}

// ==================== 충돌 분석 ====================
export interface Analysis {
  biSeparates: Map<string, Set<string>>;
  groupMembers: Map<string, Student[]>;
  conflictMap: Map<string, string[]>;
  totalConflicts: number;
}

export function analyzeConflicts(students: Student[]): Analysis {
  const byId = new Map(students.map(s => [s.id, s]));
  const biSeparates = new Map<string, Set<string>>();
  const groupMembers = new Map<string, Student[]>();
  students.forEach(s => {
    biSeparates.set(s.id, new Set());
    if (s.togetherGroup) groupMembers.set(s.togetherGroup, [...(groupMembers.get(s.togetherGroup) ?? []), s]);
  });
  students.forEach(s => {
    s.separates.forEach(t => {
      if (biSeparates.has(t) && t !== s.id) {
        biSeparates.get(s.id)!.add(t);
        biSeparates.get(t)!.add(s.id);
      }
    });
  });

  const conflictMap = new Map<string, string[]>();
  students.forEach(s => {
    if (s.assignedClass === null) return;
    const reasons: string[] = [];
    biSeparates.get(s.id)!.forEach(oid => {
      const o = byId.get(oid);
      if (o && o.assignedClass === s.assignedClass) reasons.push('분리충돌:' + o.name);
    });
    if (s.togetherGroup) {
      const split = (groupMembers.get(s.togetherGroup) ?? []).filter(p => p.id !== s.id && p.assignedClass !== s.assignedClass);
      if (split.length) reasons.push('합반분리:' + split.map(p => p.name).join(','));
    }
    if (reasons.length) conflictMap.set(s.id, reasons);
  });
  return { biSeparates, groupMembers, conflictMap, totalConflicts: conflictMap.size };
}

// ==================== 이동 ====================
/** 합반 함께 이동이 켜져 있으면 같은 그룹 학생까지 포함한 id 목록 */
export function expandWithTogether(students: Student[], ids: string[], enabled: boolean): string[] {
  const result = new Set(ids);
  if (enabled) {
    const groups = new Set(students.filter(s => result.has(s.id) && s.togetherGroup).map(s => s.togetherGroup));
    students.forEach(s => { if (s.togetherGroup && groups.has(s.togetherGroup)) result.add(s.id); });
  }
  return Array.from(result);
}

export function moveStudents(students: Student[], ids: string[], target: number | null): Student[] {
  const set = new Set(ids);
  // 미배정으로 돌리면 반 고정도 풀린다
  return students.map(s => (set.has(s.id) ? { ...s, assignedClass: target, pinned: target === null ? false : s.pinned } : s));
}

/** 구성원이 1명뿐인 합반 그룹은 해제 */
export function normalizeTogetherGroups(students: Student[]): Student[] {
  const counts = new Map<string, number>();
  students.forEach(s => { if (s.togetherGroup) counts.set(s.togetherGroup, (counts.get(s.togetherGroup) ?? 0) + 1); });
  return students.map(s => (s.togetherGroup && (counts.get(s.togetherGroup) ?? 0) < 2 ? { ...s, togetherGroup: '' } : s));
}

// ==================== 학생 저장(상세 모달) ====================
export interface StudentForm {
  name: string; curClass: string; gender: Student['gender']; level: Student['level'];
  care: number; note: string; assignedClass: number | null; pinned: boolean;
}

export function applyStudentEdit(
  students: Student[],
  editingId: string | null,
  form: StudentForm,
  togetherIds: Set<string>,
  separateIds: Set<string>,
  moveTogether: boolean,
  newId: () => string,
): { students: Student[]; id: string } {
  let list = students.map(s => ({ ...s, separates: [...s.separates] }));
  let target: Student;
  if (!editingId) {
    target = { id: newId(), ...form, togetherGroup: '', separates: [] };
    list.push(target);
  } else {
    target = list.find(s => s.id === editingId)!;
    Object.assign(target, form);
  }
  if (target.assignedClass === null) target.pinned = false;

  // 양방향 분리 동기화
  target.separates = Array.from(separateIds);
  list.forEach(o => {
    if (o.id === target.id) return;
    const set = new Set(o.separates);
    if (separateIds.has(o.id)) set.add(target.id); else set.delete(target.id);
    o.separates = Array.from(set);
  });

  // 합반 그룹 정리
  const prev = target.togetherGroup;
  if (togetherIds.size === 0) {
    target.togetherGroup = '';
  } else {
    let code = prev;
    if (!code) {
      const used = new Set(list.map(x => x.togetherGroup).filter(Boolean));
      let i = 1;
      while (used.has('G' + i)) i++;
      code = 'G' + i;
    }
    target.togetherGroup = code;
    list.forEach(o => {
      if (o.id === target.id) return;
      if (togetherIds.has(o.id)) {
        o.togetherGroup = code;
        if (moveTogether && form.assignedClass !== null && !o.pinned) o.assignedClass = form.assignedClass;
      } else if (prev && o.togetherGroup === prev) {
        o.togetherGroup = '';
      }
    });
  }
  list = normalizeTogetherGroups(list);
  return { students: list, id: target.id };
}

// ==================== 자동 초안 배정 ====================
/** 반 고정(pinned) 학생은 지금 반에 그대로 두고, 나머지를 성비·난이도·분리 조건을 보며 채운다.
 *  고정 학생이 속한 합반 그룹은 그룹 전체가 고정 학생의 반으로 간다. */
export function autoAssign(students: Student[], k: number): Student[] {
  const { biSeparates } = analyzeConflicts(students);
  const visited = new Set<string>();
  const units: Student[][] = [];
  students.forEach(s => {
    if (visited.has(s.id)) return;
    const unit = s.togetherGroup ? students.filter(x => x.togetherGroup === s.togetherGroup) : [s];
    unit.forEach(x => visited.add(x.id));
    units.push(unit);
  });

  const score = (u: Student[]) => u.reduce((a, s) => a + s.care * 5 + (biSeparates.get(s.id)?.size ?? 0) * 3, 0) + u.length * 4;
  units.sort((a, b) => score(b) - score(a));

  const buckets = Array.from({ length: k }, (_, i) => ({ cls: i + 1, members: [] as Student[] }));
  const result = new Map<string, number>();
  const fixedClassOf = (u: Student[]) => u.find(s => s.pinned && s.assignedClass !== null && s.assignedClass <= k)?.assignedClass ?? null;

  // 1단계: 고정 학생(과 그 합반 그룹)을 먼저 자기 반에 넣는다
  const free: Student[][] = [];
  units.forEach(unit => {
    const fixed = fixedClassOf(unit);
    if (fixed === null) { free.push(unit); return; }
    const b = buckets[fixed - 1];
    unit.forEach(s => { result.set(s.id, b.cls); b.members.push(s); });
  });

  // 2단계: 나머지를 벌점이 가장 낮은 반에 배치
  free.forEach(unit => {
    let best = buckets[0];
    let bestPenalty = Infinity;
    buckets.forEach(b => {
      let penalty = b.members.length * 10;
      const boys = b.members.filter(x => x.gender === '남').length;
      const girls = b.members.length - boys;
      const care = b.members.reduce((a, x) => a + x.care, 0);
      unit.forEach(s => {
        penalty += (s.gender === '남' ? boys : girls) * 4;
        penalty += care * s.care * 6;
        const seps = biSeparates.get(s.id) ?? new Set();
        b.members.forEach(m => { if (seps.has(m.id)) penalty += 10000; });
      });
      if (penalty < bestPenalty) { bestPenalty = penalty; best = b; }
    });
    unit.forEach(s => { result.set(s.id, best.cls); best.members.push(s); });
  });
  return students.map(s => ({ ...s, assignedClass: result.get(s.id) ?? null, pinned: s.pinned && result.get(s.id) === s.assignedClass }));
}

// ==================== 명단 일괄 입력 ====================
/** 엑셀에서 복사한 탭 구분 텍스트를 학생 목록으로. 분리대상은 이름으로 적으므로 마지막에 id로 바꾼다. */
export function parseBulkText(raw: string, classCount: number, newId: () => string, existing: Student[] = []) {
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const parsed: Student[] = [];
  const sepNames = new Map<string, string[]>();
  const errors: string[] = [];
  lines.forEach((line, idx) => {
    const cols = line.split('\t').map(c => c.trim());
    if (idx === 0 && (cols[0] === '현재반' || cols[1] === '이름')) return;
    const name = (cols[1] || '').slice(0, 30);
    if (!name) { errors.push(`${idx + 1}번째 줄: 이름이 없어 건너뜀`); return; }
    if (parsed.some(p => p.name === name)) { errors.push(`${idx + 1}번째 줄: 중복 이름 '${name}' 건너뜀`); return; }
    let assignedClass: number | null = null;
    if (cols[8]) {
      const korIdx = TEMP_CLASS_NAMES.indexOf(cols[8].replace(/반$/, '').trim());
      if (korIdx !== -1 && korIdx + 1 <= classCount) assignedClass = korIdx + 1;
      else {
        const n = parseInt(cols[8].replace(/[^0-9]/g, ''), 10);
        if (!isNaN(n) && n >= 1 && n <= classCount) assignedClass = n;
      }
    }
    const s: Student = {
      id: newId(),
      curClass: (cols[0] || '1반').slice(0, 20),
      name,
      gender: cols[2] === '여' ? '여' : '남',
      level: (['상', '중', '하'].includes(cols[3]) ? cols[3] : '중') as Student['level'],
      care: [0, 1, 2].includes(Number(cols[4])) && cols[4] !== '' ? Number(cols[4]) : 0,
      togetherGroup: (cols[5] || '').slice(0, 10),
      separates: [],
      note: (cols[7] || '').slice(0, 200),
      assignedClass,
      pinned: false,
    };
    sepNames.set(s.id, (cols[6] || '').split(',').map(x => x.trim()).filter(Boolean));
    parsed.push(s);
  });

  const nameToId = new Map([...existing, ...parsed].map(s => [s.name, s.id]));
  parsed.forEach(s => {
    s.separates = (sepNames.get(s.id) ?? []).map(n => nameToId.get(n)).filter((x): x is string => !!x && x !== s.id);
  });
  return { students: parsed, errors };
}

// ==================== CSV ====================
export function toCsv(students: Student[]): string {
  const byId = new Map(students.map(s => [s.id, s.name]));
  const { biSeparates } = analyzeConflicts(students);
  const sorted = [...students].sort((a, b) => {
    const ca = a.assignedClass ?? 999;
    const cb = b.assignedClass ?? 999;
    return ca !== cb ? ca - cb : byCurClassThenName(a, b);
  });
  const rows: (string | number)[][] = [['배정반', '현재반', '이름', '성별', '학습수준', '지도난이도', '합반그룹', '분리대상', '비고', '반고정']];
  sorted.forEach(s => rows.push([
    tempClassLabel(s.assignedClass), s.curClass, s.name, s.gender, s.level, s.care, s.togetherGroup,
    Array.from(biSeparates.get(s.id) ?? []).map(id => byId.get(id) ?? '').join(', '), s.note, s.pinned ? '고정' : '',
  ]));
  // 엑셀 수식 주입 방지: = + - @ 로 시작하는 값 앞에 ' 를 붙인다
  const cell = (v: string | number) => {
    let t = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return `"${t.replace(/"/g, '""')}"`;
  };
  return '﻿' + rows.map(r => r.map(cell).join(',')).join('\n');
}

export const BULK_EXAMPLE = [
  '현재반\t이름\t성별\t학습수준\t지도난이도\t합반그룹\t분리대상\t비고\t배정반',
  '1반\t학생01\t남\t상\t0\tG1\t\t모범생\t가반',
  '1반\t학생02\t여\t중\t1\tG1\t학생03\t심리적 의지(합반)\t가반',
  '2반\t학생03\t남\t하\t2\t\t학생02\t집중 지도 필요\t나반',
  '2반\t학생04\t여\t상\t0\t\t\t발표 우수\t',
  '3반\t학생05\t남\t중\t1\t\t\t\t',
  '3반\t학생06\t여\t중\t0\t\t\t\t',
].join('\n');
