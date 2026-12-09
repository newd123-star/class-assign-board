import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Student, BoardState } from './types';

// 서버 전용 Supabase 클라이언트(service role). 브라우저 번들에 절대 포함되지 않는다('server-only').
// 처음 만들어지는 기본 학년 보드 (schema.sql 의 기본 행과 같음)
export const DEFAULT_BOARD_ID = '00000000-0000-0000-0000-000000000001';

let client: SupabaseClient | null = null;
export function getSupabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 환경변수가 없습니다.');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

// DB 행 <-> 앱 객체 변환
export interface StudentRow {
  id: string;
  board_id?: string;
  name: string;
  cur_class: string;
  assigned_class: number | null;
  gender: '남' | '여';
  level: '상' | '중' | '하';
  care: number;
  note: string;
  together_group: string;
  pinned: boolean;
}

export function toRow(s: Omit<Student, 'separates'>): StudentRow {
  return {
    id: s.id,
    name: s.name,
    cur_class: s.curClass,
    assigned_class: s.assignedClass,
    gender: s.gender,
    level: s.level,
    care: s.care,
    note: s.note,
    together_group: s.togetherGroup,
    pinned: s.pinned && s.assignedClass !== null,
  };
}

export function fromRow(r: StudentRow, separates: string[] = []): Student {
  return {
    id: r.id,
    name: r.name,
    curClass: r.cur_class,
    assignedClass: r.assigned_class,
    gender: r.gender,
    level: r.level,
    care: r.care,
    note: r.note,
    togetherGroup: r.together_group,
    pinned: !!r.pinned,
    separates,
  };
}

/** 분리 관계 목록(양방향 1행)을 학생별 배열로 펼친다. */
export function separationPairs(students: Student[]) {
  const ids = new Set(students.map(s => s.id));
  const seen = new Set<string>();
  const pairs: { a_id: string; b_id: string }[] = [];
  for (const s of students) {
    for (const o of s.separates) {
      if (!ids.has(o) || o === s.id) continue;
      const [a, b] = s.id < o ? [s.id, o] : [o, s.id];
      const k = a + b;
      if (!seen.has(k)) { seen.add(k); pairs.push({ a_id: a, b_id: b }); }
    }
  }
  return pairs;
}

export async function loadBoard(boardId: string): Promise<{ data?: BoardState; error?: { code?: string; message?: string } }> {
  const sb = getSupabase();
  const [board, students, seps] = await Promise.all([
    sb.from('boards').select('name, class_count, version').eq('id', boardId).single(),
    sb.from('students').select('*').eq('board_id', boardId).order('created_at'),
    sb.from('separations').select('a_id, b_id').eq('board_id', boardId),
  ]);
  const error = board.error || students.error || seps.error;
  if (error) return { error };

  const map = new Map<string, string[]>();
  for (const p of seps.data ?? []) {
    map.set(p.a_id, [...(map.get(p.a_id) ?? []), p.b_id]);
    map.set(p.b_id, [...(map.get(p.b_id) ?? []), p.a_id]);
  }
  return {
    data: {
      boardName: board.data.name,
      version: Number(board.data.version),
      classCount: board.data.class_count,
      students: (students.data as StudentRow[]).map(r => fromRow(r, map.get(r.id) ?? [])),
    },
  };
}

export async function saveBoard(boardId: string, classCount: number, students: Student[], expectedVersion: number | null) {
  return getSupabase().rpc('save_board', {
    p_board_id: boardId,
    p_class_count: classCount,
    p_students: students.map(toRow),
    p_separations: separationPairs(students),
    p_expected_version: expectedVersion,
  });
}

export async function bumpVersion(boardId: string): Promise<number | null> {
  const { data, error } = await getSupabase().rpc('bump_board_version', { p_board_id: boardId });
  if (error) { console.error('[db] bump', error.message); return null; }
  return Number(data);
}
