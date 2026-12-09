import { NextResponse, type NextRequest } from 'next/server';

// 1차 차단: 세션 쿠키가 아예 없는 API 요청은 바로 401.
// (서명 검증 등 실제 인증은 각 route handler의 requireBoard()/requireAdmin()이 한다 — Next 16 문서 권고)
export function proxy(request: NextRequest) {
  if (!request.cookies.has('board_session')) {
    return NextResponse.json({ error: '입장 PIN을 먼저 입력해 주세요.' }, { status: 401 });
  }
  return NextResponse.next();
}

export const config = {
  // /api/auth 는 로그인 자체라 제외
  matcher: ['/api/((?!auth$|auth/).*)'],
};
