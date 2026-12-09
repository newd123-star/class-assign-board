import { NextRequest } from 'next/server';
import { ok, fail, dbError } from '@/lib/api';
import { requireBoard } from '@/lib/session';
import { UuidSchema, RestoreSchema } from '@/lib/validation';
import { getSupabase, loadBoard, saveBoard } from '@/lib/supabase-server';

/** 백업으로 복원. 복원 직전 현재 상태를 자동 백업한다. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) return fail('잘못된 백업 id입니다.', 400);

  const sb = getSupabase();
  const snap = await sb.from('snapshots').select('class_count, data').eq('board_id', boardId).eq('id', id).maybeSingle();
  if (snap.error) return dbError(snap.error);
  if (!snap.data) return fail('백업을 찾을 수 없습니다.', 404);

  const parsed = RestoreSchema.safeParse({ ...(snap.data.data as object), classCount: snap.data.class_count });
  if (!parsed.success) return fail('백업 데이터가 손상되어 복원할 수 없습니다.', 422);

  // 복원 직전 자동 백업
  const cur = await loadBoard(boardId);
  if (cur.error || !cur.data) return dbError(cur.error ?? {});
  const backup = await sb.from('snapshots').insert({
    board_id: boardId, name: '복원 직전 자동백업', is_auto: true,
    class_count: cur.data.classCount, data: { students: cur.data.students },
  });
  if (backup.error) return dbError(backup.error);

  const { data, error } = await saveBoard(boardId, parsed.data.classCount, parsed.data.students, null);
  if (error) return dbError(error);

  const restored = await loadBoard(boardId);
  if (restored.error || !restored.data) return dbError(restored.error ?? {});
  return ok({ ...restored.data, version: Number(data) });
}
