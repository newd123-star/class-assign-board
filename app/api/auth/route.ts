import { NextRequest } from 'next/server';
import { ok, fail, parseJson, dbError } from '@/lib/api';
import { PinSchema } from '@/lib/validation';
import { isAdminPin, verifyPin, startSession, endSession, getSession } from '@/lib/session';
import { getSupabase } from '@/lib/supabase-server';

// 무차별 대입 방지: 같은 IP에서 10분에 PIN을 10번 틀리면 잠시 막는다.
// (서버리스 인스턴스별 메모리라 완벽하지 않음 — 한계는 README에 적어 둠)
const WINDOW_MS = 10 * 60_000;
const MAX_FAILS = 10;
const fails = new Map<string, { count: number; reset: number }>();
function clientIp(req: NextRequest) {
  return req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
}
function isLocked(ip: string) {
  const now = Date.now();
  for (const [k, v] of fails) if (v.reset < now) fails.delete(k); // 만료 항목 정리
  return (fails.get(ip)?.count ?? 0) >= MAX_FAILS;
}
function recordFail(ip: string) {
  const f = fails.get(ip);
  if (f) f.count += 1;
  else fails.set(ip, { count: 1, reset: Date.now() + WINDOW_MS });
}

/** 현재 로그인 상태: 역할(admin/teacher)과 들어가 있는 학년 */
export async function GET() {
  const s = await getSession();
  if (!s) return ok({ authenticated: false });
  let boardName: string | null = null;
  if (s.boardId) {
    const { data, error } = await getSupabase().from('boards').select('name').eq('id', s.boardId).maybeSingle();
    if (error) return dbError(error);
    if (!data) { await endSession(); return ok({ authenticated: false }); } // 학년이 삭제됨
    boardName = data.name;
  }
  return ok({ authenticated: true, role: s.role, boardId: s.boardId, boardName });
}

/** PIN 확인: 관리자 PIN이면 관리자 세션, 학년 PIN이면 그 학년 세션 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (isLocked(ip)) return fail('PIN을 여러 번 틀려 잠시 잠겼습니다. 10분 뒤 다시 시도해 주세요.', 429);

  const parsed = await parseJson(req, PinSchema);
  if (!parsed.ok) return parsed.response;
  const { pin } = parsed.data;
  try {
    if (isAdminPin(pin)) {
      fails.delete(ip);
      await startSession('admin', null);
      return ok({ authenticated: true, role: 'admin' });
    }
    // 학년 PIN: 학년마다 salt가 달라 하나씩 비교한다(학년 수가 적어 부담 없음)
    const { data, error } = await getSupabase().from('boards').select('id, pin_hash').not('pin_hash', 'is', null);
    if (error) return dbError(error);
    const checks = await Promise.all((data ?? []).map(async b => ((await verifyPin(pin, b.pin_hash)) ? b : null)));
    const matched = checks.filter((b): b is NonNullable<typeof b> => b !== null);
    if (matched.length === 0) {
      recordFail(ip);
      return fail('암호가 올바르지 않습니다.', 401);
    }
    if (matched.length > 1) {
      // 두 학년 PIN 이 같아져 버린 경우(동시 수정 등): 엉뚱한 학년으로 들어가지 않도록 거부
      console.error('[auth] 같은 PIN을 쓰는 학년이 2개 이상입니다.');
      return fail('이 PIN을 쓰는 학년이 여러 개입니다. 관리자에게 PIN 정리를 요청하세요.', 409);
    }
    fails.delete(ip);
    await startSession('teacher', matched[0].id, matched[0].pin_hash ?? '');
    return ok({ authenticated: true, role: 'teacher' });
  } catch (e) {
    console.error('[auth]', e);
    return fail('서버 설정 오류입니다. 관리자에게 문의하세요.', 500);
  }
}

/** 로그아웃 */
export async function DELETE() {
  await endSession();
  return ok({ authenticated: false });
}
