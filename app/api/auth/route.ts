import { NextRequest } from 'next/server';
import { ok, fail, parseJson } from '@/lib/api';
import { PinSchema } from '@/lib/validation';
import { checkPin, startSession, endSession, hasValidSession } from '@/lib/session';

// 간단한 무차별 대입 방지: 같은 IP에서 1분에 10회까지만 시도 (서버리스 인스턴스 단위)
const attempts = new Map<string, { count: number; reset: number }>();
function tooMany(ip: string) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || a.reset < now) { attempts.set(ip, { count: 1, reset: now + 60_000 }); return false; }
  a.count += 1;
  return a.count > 10;
}

/** 현재 로그인 상태 확인 */
export async function GET() {
  return ok({ authenticated: await hasValidSession() });
}

/** PIN 확인 후 세션 쿠키 발급 */
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (tooMany(ip)) return fail('시도 횟수가 너무 많습니다. 1분 뒤 다시 시도해 주세요.', 429);

  const parsed = await parseJson(req, PinSchema);
  if (!parsed.ok) return parsed.response;
  try {
    if (!checkPin(parsed.data.pin)) return fail('암호가 올바르지 않습니다.', 401);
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
