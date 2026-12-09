import { NextRequest } from 'next/server';
import { ok, fail, parseJson, dbError } from '@/lib/api';
import { requireAdmin, startSession } from '@/lib/session';
import { EnterSchema } from '@/lib/validation';
import { getSupabase } from '@/lib/supabase-server';

/** 관리자가 학년 보드에 들어가기(boardId) 또는 학년 관리 화면으로 나오기(null) */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, EnterSchema);
  if (!parsed.ok) return parsed.response;
  const { boardId } = parsed.data;

  let enterId: string | null = null;
  if (boardId) {
    const { data, error } = await getSupabase().from('boards').select('id').eq('id', boardId).maybeSingle();
    if (error) return dbError(error);
    if (!data) return fail('학년을 찾을 수 없습니다.', 404);
    enterId = data.id; // DB 가 돌려준 표준 형식(소문자) id 로 세션을 만든다
  }
  await startSession('admin', enterId);
  return ok({ boardId: enterId });
}
