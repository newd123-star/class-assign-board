import { NextRequest } from 'next/server';
import { ok, fail, dbError } from '@/lib/api';
import { requireBoard } from '@/lib/session';
import { UuidSchema } from '@/lib/validation';
import { getSupabase } from '@/lib/supabase-server';

/** 백업 삭제 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) return fail('잘못된 백업 id입니다.', 400);

  const { data, error } = await getSupabase().from('snapshots').delete().eq('board_id', boardId).eq('id', id).select('id').maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail('백업을 찾을 수 없습니다.', 404);
  return ok({ deleted: id });
}
