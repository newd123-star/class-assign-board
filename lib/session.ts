import 'server-only';
import { createHmac, timingSafeEqual, scrypt as scryptCb, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { fail } from './api';
import { getSupabase } from './supabase-server';

const scrypt = promisify(scryptCb) as (pin: string, salt: string, len: number) => Promise<Buffer>;

// 세션 쿠키: "만료시각.역할.보드id.서명" (httpOnly). 서명 키는 SESSION_SECRET(서버 환경변수).
// - 역할 admin  : 관리자 PIN(ACCESS_PIN)으로 들어온 사람. 학년을 만들고, 아무 학년이나 열 수 있다.
// - 역할 teacher: 학년 PIN으로 들어온 사람. 자기 학년 보드만 쓸 수 있다.
// 보드id가 '-' 이면 아직 학년을 고르지 않은 상태(관리자만 가능).
export const SESSION_COOKIE = 'board_session';
const MAX_AGE_SEC = 60 * 60 * 12; // 12시간
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type Role = 'admin' | 'teacher';
export interface Session { role: Role; boardId: string | null }

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET 환경변수가 없거나 너무 짧습니다.');
  return s;
}

function sign(payload: string, boardPinHash = ''): string {
  // 관리자 PIN 도 서명 재료에 넣어, 관리자 PIN 을 바꾸면 기존 쿠키가 모두 무효가 되게 한다.
  // 교사 세션은 그 학년의 PIN 해시도 넣어, 학년 PIN 을 바꾸면 그 학년 교사 쿠키만 무효가 되게 한다.
  return createHmac('sha256', secret()).update(`${payload}:${process.env.ACCESS_PIN ?? ''}:${boardPinHash}`).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  // 길이가 달라도 비교 시간이 비슷하도록 같은 길이로 맞춰 비교
  const len = Math.max(ba.length, bb.length, 1);
  const pa = Buffer.alloc(len); ba.copy(pa);
  const pb = Buffer.alloc(len); bb.copy(pb);
  return timingSafeEqual(pa, pb) && ba.length === bb.length;
}

/** 관리자 PIN(환경변수 ACCESS_PIN)인지 */
export function isAdminPin(pin: string): boolean {
  const expected = process.env.ACCESS_PIN;
  if (!expected) throw new Error('ACCESS_PIN 환경변수가 없습니다.');
  return safeEqual(pin, expected);
}

// ===== 학년 PIN 해시 (scrypt, 학년마다 다른 salt) =====
// (비동기 scrypt: 계산하는 동안 서버가 다른 요청을 처리할 수 있게)
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${(await scrypt(pin, salt, 32)).toString('hex')}`;
}

export async function verifyPin(pin: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  const [algo, salt, hash] = stored.split('$');
  if (algo !== 'scrypt' || !salt || !hash) return false;
  return safeEqual((await scrypt(pin, salt, 32)).toString('hex'), hash);
}

/** 학년의 현재 PIN 해시 (없거나 학년이 지워졌으면 null) */
async function boardPinHash(boardId: string): Promise<string | null> {
  const { data, error } = await getSupabase().from('boards').select('pin_hash').eq('id', boardId).maybeSingle();
  if (error) { console.error('[db] session', error.message); return null; }
  return data?.pin_hash ?? null;
}

// ===== 쿠키 =====
/** 교사 세션이면 pinHash(그 학년의 현재 PIN 해시)를 함께 넘긴다 */
export async function startSession(role: Role, boardId: string | null, pinHash = '') {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC;
  const payload = `${exp}.${role}.${boardId ?? '-'}`;
  (await cookies()).set(SESSION_COOKIE, `${payload}.${sign(payload, role === 'teacher' ? pinHash : '')}`, {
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

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [expStr, role, board, sig] = parts;
  const exp = Number(expStr);
  if (!exp || exp < Date.now() / 1000) return null;
  if (role !== 'admin' && role !== 'teacher') return null;
  if (board !== '-' && !UUID_RE.test(board)) return null;
  if (role === 'teacher' && board === '-') return null;
  // 교사: 학년의 현재 PIN 해시로 서명을 확인 → PIN 이 바뀌었거나 학년이 지워졌으면 무효
  const pinHash = role === 'teacher' ? await boardPinHash(board) : '';
  if (pinHash === null) return null;
  if (!safeEqual(sig, sign(`${expStr}.${role}.${board}`, pinHash))) return null;
  return { role, boardId: board === '-' ? null : board };
}

type Guard<T> = ({ ok: true } & T) | { ok: false; response: NextResponse };

/** 학년 보드를 쓰는 모든 API 첫 줄에서 호출. 세션이 없으면 401, 학년을 안 골랐으면 409. */
export async function requireBoard(): Promise<Guard<{ boardId: string; role: Role }>> {
  const s = await getSession();
  if (!s) return { ok: false, response: fail('입장 PIN을 먼저 입력해 주세요.', 401) };
  if (!s.boardId) return { ok: false, response: fail('학년을 먼저 선택해 주세요.', 409) };
  return { ok: true, boardId: s.boardId, role: s.role };
}

/** 관리자 전용 API 첫 줄에서 호출. 세션이 없으면 401, 학년 PIN 세션이면 403. */
export async function requireAdmin(): Promise<Guard<{ boardId: string | null }>> {
  const s = await getSession();
  if (!s) return { ok: false, response: fail('입장 PIN을 먼저 입력해 주세요.', 401) };
  if (s.role !== 'admin') return { ok: false, response: fail('관리자만 사용할 수 있습니다.', 403) };
  return { ok: true, boardId: s.boardId };
}
