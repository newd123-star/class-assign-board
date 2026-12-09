import { NextRequest } from 'next/server';
import { ok, fail, parseJson, dbError } from '@/lib/api';
import { requireBoard } from '@/lib/session';
import { BoardPutSchema } from '@/lib/validation';
import { loadBoard, saveBoard } from '@/lib/supabase-server';

/** 보드 조회. ?since=버전 을 주면 바뀐 게 없을 때 { unchanged: true } 만 돌려준다(3초 폴링용). */
export async function GET(req: NextRequest) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;

  const r = await loadBoard(boardId);
  if (r.error || !r.data) return dbError(r.error ?? {});
  const since = req.nextUrl.searchParams.get('since');
  if (since && Number(since) === r.data.version) return ok({ unchanged: true, version: r.data.version });
  return ok(r.data);
}

/** 보드 전체 저장(이동·자동배정·일괄입력·관계 편집). expectedVersion 이 다르면 409. */
export async function PUT(req: NextRequest) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;

  const parsed = await parseJson(req, BoardPutSchema);
  if (!parsed.ok) return parsed.response;
  const { classCount, students, expectedVersion } = parsed.data;

  // 존재하지 않는 학생을 분리 대상으로 가리키면 제거
  const ids = new Set(students.map(s => s.id));
  const clean = students.map(s => ({ ...s, separates: s.separates.filter(x => ids.has(x) && x !== s.id) }));

  const { data, error } = await saveBoard(boardId, classCount, clean, expectedVersion);
  if (error) return dbError(error);
  if (data == null) return fail('저장 결과를 확인할 수 없습니다.', 500);
  return ok({ version: Number(data) });
}
