import 'server-only';
import { getSupabase } from './supabase-server';
import { isAdminPin, verifyPin } from './session';
import { fail } from './api';

/**
 * 새 학년 PIN이 관리자 PIN이나 다른 학년 PIN과 겹치지 않는지 확인.
 * 겹치면 로그인할 때 어느 학년인지 구분할 수 없기 때문.
 * 문제가 있으면 오류 응답, 없으면 null.
 */
export async function checkPinAvailable(pin: string, exceptBoardId?: string) {
  if (isAdminPin(pin)) return fail('관리자 PIN과 같은 PIN은 쓸 수 없습니다.', 409);
  const { data, error } = await getSupabase().from('boards').select('id, pin_hash').not('pin_hash', 'is', null);
  if (error) { console.error('[db]', error.message); return fail('데이터베이스 처리 중 오류가 발생했습니다.', 500); }
  const others = (data ?? []).filter(b => b.id !== exceptBoardId);
  const same = await Promise.all(others.map(b => verifyPin(pin, b.pin_hash)));
  if (same.some(Boolean))
    return fail('다른 학년이 이미 쓰고 있는 PIN입니다. 다른 PIN을 정해 주세요.', 409);
  return null;
}
