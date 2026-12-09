import { NextRequest } from 'next/server';
import { ok, fail, parseJson } from '@/lib/api';
import { PinSchema } from '@/lib/validation';
import { checkPin, startSession, endSession, hasValidSession } from '@/lib/session';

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

/** 현재 로그인 상태 확인 */
export async function GET() {
  return ok({ authenticated: await hasValidSession() });
}

/** PIN 확인 후 세션 쿠키 발급 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (isLocked(ip)) return fail('PIN을 여러 번 틀려 잠시 잠겼습니다. 10분 뒤 다시 시도해 주세요.', 429);

  const parsed = await parseJson(req, PinSchema);
  if (!parsed.ok) return parsed.response;
  try {
    if (!checkPin(parsed.data.pin)) {
      recordFail(ip);
      return fail('암호가 올바르지 않습니다.', 401);
    }
    fails.delete(ip);
    await startSession();
    return ok({ authenticated: true });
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
