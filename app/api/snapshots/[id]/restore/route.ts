import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail, dbError } from '@/lib/api';
import { requireSession } from '@/lib/session';
import { UuidSchema, StudentSchema, MAX_STUDENTS } from '@/lib/validation';
import { getSupabase, BOARD_ID, loadBoard, saveBoard } from '@/lib/supabase-server';

const SnapshotData = z.object({ students: z.array(StudentSchema).max(MAX_STUDENTS) });

/** 백업으로 복원. 복원 직전 현재 상태를 자동 백업한다. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const unauth = await requireSession();
  if (unauth) return unauth;
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) return fail('잘못된 백업 id입니다.', 400);

  const sb = getSupabase();
  const snap = await sb.from('snapshots').select('class_count, data').eq('board_id', BOARD_ID).eq('id', id).maybeSingle();
  if (snap.error) return dbError(snap.error);
  if (!snap.data) return fail('백업을 찾을 수 없습니다.', 404);

  const parsed = SnapshotData.safeParse(snap.data.data);
  if (!parsed.success) return fail('백업 데이터가 손상되어 복원할 수 없습니다.', 422);

  // 복원 직전 자동 백업
  const cur = await loadBoard();
  if (cur.error || !cur.data) return dbError(cur.error ?? {});
  const backup = await sb.from('snapshots').insert({
    board_id: BOARD_ID, name: '복원 직전 자동백업', is_auto: true,
    class_count: cur.data.classCount, data: { students: cur.data.students },
  });
  if (backup.error) return dbError(backup.error);

  const { data, error } = await saveBoard(snap.data.class_count, parsed.data.students, null);
  if (error) return dbError(error);

  const restored = await loadBoard();
  if (restored.error || !restored.data) return dbError(restored.error ?? {});
  return ok({ ...restored.data, version: Number(data) });
}
