import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { fail } from './api';

// PIN 입장 세션: "만료시각.서명" 형태의 httpOnly 쿠키. 서명 키는 SESSION_SECRET(서버 환경변수).
export const SESSION_COOKIE = 'board_session';
const MAX_AGE_SEC = 60 * 60 * 12; // 12시간

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET 환경변수가 없거나 너무 짧습니다.');
  return s;
}

function sign(payload: string): string {
  // PIN 도 서명 재료에 넣어, PIN 을 바꾸면 기존 쿠키가 모두 무효가 되게 한다
  return createHmac('sha256', secret()).update(`${payload}:${process.env.ACCESS_PIN ?? ''}`).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  // 길이가 달라도 비교 시간이 비슷하도록 같은 길이로 맞춰 비교
  const len = Math.max(ba.length, bb.length, 1);
  const pa = Buffer.alloc(len); ba.copy(pa);
  const pb = Buffer.alloc(len); bb.copy(pb);
  return timingSafeEqual(pa, pb) && ba.length === bb.length;
}

export function checkPin(pin: string): boolean {
  const expected = process.env.ACCESS_PIN;
  if (!expected) throw new Error('ACCESS_PIN 환경변수가 없습니다.');
  return safeEqual(pin, expected);
}

export async function startSession() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC;
  const token = `${exp}.${sign(String(exp))}`;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE_SEC,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function hasValidSession(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!exp || !sig || exp < Date.now() / 1000) return false;
  return safeEqual(sig, sign(expStr));
}

/** 모든 API 첫 줄에서 호출. 세션이 없으면 401 응답을 돌려주고, 있으면 null. */
export async function requireSession() {
  return (await hasValidSession()) ? null : fail('입장 PIN을 먼저 입력해 주세요.', 401);
}
