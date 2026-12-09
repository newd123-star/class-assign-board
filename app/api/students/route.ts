import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { ok, parseJson, dbError, fail } from '@/lib/api';
import { requireSession } from '@/lib/session';
import { StudentCreateSchema } from '@/lib/validation';
import { getSupabase, BOARD_ID, toRow, fromRow, bumpVersion, type StudentRow } from '@/lib/supabase-server';

/** 학생 목록 조회 (?q= 이름/현재반/비고 검색) */
export async function GET(req: NextRequest) {
  const unauth = await requireSession();
  if (unauth) return unauth;

  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 30);
  let query = getSupabase().from('students').select('*').eq('board_id', BOARD_ID).order('created_at');
  if (q) {
    const safe = q.replace(/[%,()*\\]/g, ''); // PostgREST 필터 문법 문자 제거
    query = query.or(`name.ilike.%${safe}%,cur_class.ilike.%${safe}%,note.ilike.%${safe}%`);
  }
  const { data, error } = await query;
  if (error) return dbError(error);
  return ok({ students: (data as StudentRow[]).map(r => fromRow(r)) });
}

/** 학생 1명 추가 */
export async function POST(req: NextRequest) {
  const unauth = await requireSession();
  if (unauth) return unauth;

  const parsed = await parseJson(req, StudentCreateSchema);
  if (!parsed.ok) return parsed.response;

  const sb = getSupabase();
  const board = await sb.from('boards').select('class_count').eq('id', BOARD_ID).single();
  if (board.error) return dbError(board.error);
  const s = parsed.data;
  if (s.assignedClass !== null && s.assignedClass > board.data.class_count)
    return fail('배정반이 현재 반 수보다 큽니다.', 400);

  const row = { ...toRow({ ...s, id: s.id ?? randomUUID() }), board_id: BOARD_ID };
  const { data, error } = await sb.from('students').insert(row).select().single();
  if (error) return dbError(error);
  const version = await bumpVersion();
  return ok({ student: fromRow(data as StudentRow), version }, 201);
}
