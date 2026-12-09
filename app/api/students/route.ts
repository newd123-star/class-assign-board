import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { ok, parseJson, dbError, fail } from '@/lib/api';
import { requireBoard } from '@/lib/session';
import { StudentCreateSchema, pinRule, MAX_STUDENTS } from '@/lib/validation';
import { getSupabase, toRow, fromRow, bumpVersion, type StudentRow } from '@/lib/supabase-server';

/** 학생 목록 조회 (?q= 이름/현재반/비고 검색) */
export async function GET(req: NextRequest) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;

  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 30);
  let query = getSupabase().from('students').select('*').eq('board_id', boardId).order('created_at');
  if (q) {
    // 허용 목록: 글자·숫자·공백·하이픈만 남긴다(PostgREST 필터 문법 문자와 ilike 와일드카드 제거)
    const safe = q.replace(/[^\p{L}\p{N}\s-]/gu, '').trim();
    if (safe) query = query.or(`name.ilike.%${safe}%,cur_class.ilike.%${safe}%,note.ilike.%${safe}%`);
  }
  const { data, error } = await query;
  if (error) return dbError(error);
  return ok({ students: (data as StudentRow[]).map(r => fromRow(r)) });
}

/** 학생 1명 추가 */
export async function POST(req: NextRequest) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;

  const parsed = await parseJson(req, StudentCreateSchema);
  if (!parsed.ok) return parsed.response;

  const sb = getSupabase();
  const count = await sb.from('students').select('id', { count: 'exact', head: true }).eq('board_id', boardId);
  if (count.error) return dbError(count.error);
  if ((count.count ?? 0) >= MAX_STUDENTS) return fail(`학생은 최대 ${MAX_STUDENTS}명까지 등록할 수 있습니다.`, 409);
  const board = await sb.from('boards').select('class_count').eq('id', boardId).single();
  if (board.error) return dbError(board.error);
  const s = parsed.data;
  if (s.assignedClass !== null && s.assignedClass > board.data.class_count)
    return fail('배정반이 현재 반 수보다 큽니다.', 400);
  if (!pinRule(s)) return fail('반 고정은 배정반을 먼저 정한 뒤 설정할 수 있습니다.', 400);

  const row = { ...toRow({ ...s, id: s.id ?? randomUUID() }), board_id: boardId };
  const { data, error } = await sb.from('students').insert(row).select().single();
  if (error) return dbError(error);
  const version = await bumpVersion(boardId);
  return ok({ student: fromRow(data as StudentRow), version }, 201);
}
