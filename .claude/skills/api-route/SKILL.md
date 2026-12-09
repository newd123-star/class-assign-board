---
name: api-route
description: 반배정 앱에 새 API 라우트(app/api/**/route.ts)를 추가하거나 기존 라우트를 고칠 때 사용. 세션 확인 → zod 검증 → Supabase 호출 → 일관된 오류 응답 패턴을 적용한다.
---

# API 라우트 만들기 (반배정 앱 공통 패턴)

이 프로젝트의 API는 모두 같은 4단계를 따른다. 새 라우트를 만들 때 이 순서를 지키고, 끝나면 체크리스트를 확인한다.

## 1. 뼈대
```ts
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireBoard } from '@/lib/session';      // 관리자 전용이면 requireAdmin
import { getSupabase } from '@/lib/supabase-server';
import { ok, fail, parseJson, dbError } from '@/lib/api';

const Body = z.object({ /* 필드마다 길이·범위 제한 */ });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireBoard();            // ① 세션 확인 (401) + 학년 확인 (409)
  if (!auth.ok) return auth.response;
  const { boardId } = auth;                     // 이 세션이 들어가 있는 학년

  const { id } = await params;                  // Next 16: params는 Promise
  const parsed = await parseJson(req, Body);    // ② 입력 검증 (400)
  if (!parsed.ok) return parsed.response;

  const { data, error } = await getSupabase()   // ③ DB 호출 (서버 전용 service role)
    .from('students').insert({ ...parsed.data, board_id: boardId }).select().single();
  if (error) return dbError(error);             // ④ 원문을 숨긴 500/409 응답

  return ok(data, 201);
}
```

## 2. 규칙
- **학년 격리**: 학생·백업을 읽고 쓰는 모든 쿼리에 `.eq('board_id', boardId)`를 붙인다. id만으로 찾으면 다른 학년 데이터에 닿을 수 있다.
- 학년 만들기·PIN 변경처럼 관리자만 하는 일은 `requireAdmin()`(학년 PIN 세션이면 403).
- 동적 경로의 id는 `z.string().uuid()`로 검증하고, 실패하면 `fail('잘못된 id입니다.', 400)`.
- 없는 행을 수정/삭제하면 404(`fail('학생을 찾을 수 없습니다.', 404)`).
- 오류 메시지는 한국어, 형식은 `{ error }`. Supabase 원문 메시지는 `console.error`로만 남긴다.
- 여러 행을 한 번에 바꾸는 작업(보드 전체 저장, 복원)은 트랜잭션이 보장되는 Postgres 함수(`supabase/schema.sql`의 `save_board`)를 `rpc`로 호출한다.
- 화면 쪽은 `lib/client-api.ts`의 `api()` 헬퍼로 부르고, 실패 시 `error` 메시지를 토스트로 보여준다.

## 3. 체크리스트
- [ ] 모든 메서드 첫 줄에 `requireBoard()` 또는 `requireAdmin()`
- [ ] 모든 쿼리에 `board_id` 조건
- [ ] body/params zod 검증 (문자열 max, 배열 max)
- [ ] `dbError`로 오류 원문 숨김
- [ ] `lib/client-api.ts`에 호출 함수 추가
- [ ] `curl`로 쿠키 없이 401, 잘못된 body 400 확인
- [ ] 필요하면 `security-reviewer` 서브에이전트에게 리뷰 요청
