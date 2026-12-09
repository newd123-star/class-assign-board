import { NextRequest } from 'next/server';
import { ok, fail, parseJson, dbError } from '@/lib/api';
import { requireAdmin, hashPin } from '@/lib/session';
import { BoardPatchSchema, BoardIdSchema } from '@/lib/validation';
import { getSupabase } from '@/lib/supabase-server';
import { checkPinAvailable } from '@/lib/boards-admin';

type Ctx = { params: Promise<{ id: string }> };

/** 학년 이름 또는 PIN 바꾸기 (관리자) */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!BoardIdSchema.safeParse(id).success) return fail('잘못된 학년 id입니다.', 400);

  const parsed = await parseJson(req, BoardPatchSchema);
  if (!parsed.ok) return parsed.response;
  const { name, pin } = parsed.data;

  const patch: { name?: string; pin_hash?: string } = {};
  if (name !== undefined) patch.name = name;
  if (pin !== undefined) {
    const pinProblem = await checkPinAvailable(pin, id);
    if (pinProblem) return pinProblem;
    patch.pin_hash = await hashPin(pin);
  }

  const { data, error } = await getSupabase().from('boards').update(patch).eq('id', id).select('id, name').maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail('학년을 찾을 수 없습니다.', 404);
  return ok({ board: data });
}

/** 학년 삭제 (관리자) — 그 학년의 학생·분리 관계·백업도 함께 지워진다(cascade) */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!BoardIdSchema.safeParse(id).success) return fail('잘못된 학년 id입니다.', 400);

  const { data, error } = await getSupabase().from('boards').delete().eq('id', id).select('id').maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail('학년을 찾을 수 없습니다.', 404);
  return ok({ deleted: id });
}
