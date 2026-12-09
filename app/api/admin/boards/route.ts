import { NextRequest } from 'next/server';
import { ok, fail, parseJson, dbError } from '@/lib/api';
import { requireAdmin, hashPin } from '@/lib/session';
import { BoardCreateSchema } from '@/lib/validation';
import { getSupabase } from '@/lib/supabase-server';
import { checkPinAvailable } from '@/lib/boards-admin';
import type { BoardSummary } from '@/lib/types';

const MAX_BOARDS = 30;

type Row = { id: string; name: string; pin_hash: string | null; class_count: number; updated_at: string; students: { count: number }[] };

/** 학년 목록 (관리자) — PIN 해시는 돌려주지 않고, 설정 여부만 알려 준다 */
export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { data, error } = await getSupabase()
    .from('boards')
    .select('id, name, pin_hash, class_count, updated_at, students(count)')
    .order('name');
  if (error) return dbError(error);
  const boards: BoardSummary[] = (data as Row[]).map(b => ({
    id: b.id,
    name: b.name,
    hasPin: !!b.pin_hash,
    classCount: b.class_count,
    studentCount: b.students?.[0]?.count ?? 0,
    updatedAt: b.updated_at,
  }));
  return ok({ boards, currentBoardId: auth.boardId });
}

/** 학년 만들기 (관리자) */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, BoardCreateSchema);
  if (!parsed.ok) return parsed.response;
  const { name, pin } = parsed.data;

  const sb = getSupabase();
  const count = await sb.from('boards').select('id', { count: 'exact', head: true });
  if (count.error) return dbError(count.error);
  if ((count.count ?? 0) >= MAX_BOARDS) return fail(`학년은 최대 ${MAX_BOARDS}개까지 만들 수 있습니다.`, 409);

  const pinProblem = await checkPinAvailable(pin);
  if (pinProblem) return pinProblem;

  const { data, error } = await sb.from('boards').insert({ name, pin_hash: await hashPin(pin), class_count: 4 }).select('id, name').single();
  if (error) return dbError(error);
  return ok({ board: data }, 201);
}
