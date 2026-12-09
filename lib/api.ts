import 'server-only';
import { NextResponse } from 'next/server';
import type { z } from 'zod';

// API 응답 공통 형식: 성공은 데이터 그대로, 실패는 { error }
export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** 요청 body를 JSON으로 읽고 zod로 검증. 실패하면 400 응답을 담아 돌려준다. */
export async function parseJson<S extends z.ZodTypeAny>(
  req: Request,
  schema: S,
): Promise<{ ok: true; data: z.infer<S> } | { ok: false; response: NextResponse }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, response: fail('요청 형식이 올바르지 않습니다(JSON 아님).', 400) };
  }
  const r = schema.safeParse(body);
  if (!r.success) {
    const first = r.error.issues[0];
    return { ok: false, response: fail(first?.message || '입력값이 올바르지 않습니다.', 400) };
  }
  return { ok: true, data: r.data };
}

/** Supabase 오류를 사용자용 메시지로 바꾼다. 원문은 서버 로그에만 남긴다. */
export function dbError(error: { code?: string; message?: string }) {
  console.error('[db]', error.code, error.message);
  if (error.code === 'PGRST116') return fail('학년 보드를 찾을 수 없습니다. 다시 입장해 주세요.', 404);
  if (error.code === 'P0002' || error.message?.includes('board_not_found')) return fail('학년 보드를 찾을 수 없습니다. 다시 입장해 주세요.', 404);
  if (error.code === '23505' && error.message?.includes('_pkey')) return fail('저장할 수 없는 학생 정보가 있습니다. 새로고침 후 다시 시도해 주세요.', 409);
  if (error.code === '23505') return fail('같은 이름이 이미 있습니다.', 409);
  if (error.message?.includes('version_conflict'))
    return fail('다른 선생님이 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 시도해 주세요.', 409);
  if (error.code === '23514' || error.code === '22P02') return fail('입력값이 허용 범위를 벗어났습니다.', 400);
  return fail('데이터베이스 처리 중 오류가 발생했습니다.', 500);
}
