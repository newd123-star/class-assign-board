import { NextRequest } from 'next/server';
import { ok, parseJson, dbError } from '@/lib/api';
import { requireBoard } from '@/lib/session';
import { SnapshotCreateSchema } from '@/lib/validation';
import { getSupabase, loadBoard } from '@/lib/supabase-server';
import type { SnapshotMeta } from '@/lib/types';

const KEEP = 30; // 최대 보관 개수

type SnapRow = { id: string; name: string; is_auto: boolean; class_count: number; created_at: string; data: { students: unknown[] } };

/** 백업 목록 (최신순, 본문 데이터 제외) */
export async function GET() {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;

  const { data, error } = await getSupabase()
    .from('snapshots')
    .select('id, name, is_auto, class_count, created_at, data')
    .eq('board_id', boardId)
    .order('created_at', { ascending: false })
    .limit(KEEP);
  if (error) return dbError(error);
  const list: SnapshotMeta[] = (data as SnapRow[]).map(r => ({
    id: r.id,
    name: r.name,
    isAuto: r.is_auto,
    classCount: r.class_count,
    studentCount: Array.isArray(r.data?.students) ? r.data.students.length : 0,
    createdAt: r.created_at,
  }));
  return ok({ snapshots: list });
}

/** 현재 DB 상태를 그대로 백업 (클라이언트가 보낸 데이터가 아니라 서버가 읽은 값을 저장) */
export async function POST(req: NextRequest) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;

  const parsed = await parseJson(req, SnapshotCreateSchema);
  if (!parsed.ok) return parsed.response;

  const board = await loadBoard(boardId);
  if (board.error || !board.data) return dbError(board.error ?? {});

  const sb = getSupabase();
  const { data, error } = await sb
    .from('snapshots')
    .insert({
      board_id: boardId,
      name: parsed.data.name,
      is_auto: parsed.data.isAuto,
      class_count: board.data.classCount,
      data: { students: board.data.students },
    })
    .select('id')
    .single();
  if (error) return dbError(error);

  // 오래된 백업 정리
  const old = await sb.from('snapshots').select('id').eq('board_id', boardId).order('created_at', { ascending: false }).range(KEEP, KEEP + 100);
  if (!old.error && old.data.length) await sb.from('snapshots').delete().eq('board_id', boardId).in('id', old.data.map(r => r.id));

  return ok({ id: data.id }, 201);
}
