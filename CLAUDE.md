@AGENTS.md

# 동학년 반배정 협업 보드 — 프로젝트 규칙

초등학교 같은 학년 담임들이 다음 학년도 반 배정 초안을 함께 만드는 웹앱.
원본은 다른 수업에서 다른 선생님이 공유해 주신 Google Apps Script용 반배정 보드이며, 그중 `../reference/Index.html`만 참고한다(같은 폴더의 `Code.js`와 제작 가이드는 쓰지 않음, 저장소에 넣지 않음). 이를 참고해 Next.js + Supabase로 새로 만든다. 문서에 원본을 언급할 때는 공유받은 자료라고 밝힌다.

## 기술 스택
- Next.js 16 (App Router, TypeScript) — **middleware가 아니라 `proxy.ts`**, route handler의 `params`는 `Promise`라 `await` 필요
- Tailwind CSS v4 (`app/globals.css`의 `@import "tailwindcss"`)
- Supabase Postgres (`@supabase/supabase-js`), 스키마는 `supabase/schema.sql`
- 입력 검증 zod, 배포 Vercel

## 폴더 규칙
- `app/api/**/route.ts` : 백엔드. 화면 코드에서 Supabase를 직접 부르지 않는다. 모든 DB 접근은 API를 거친다.
- `lib/` : 서버·클라이언트 공용 순수 로직(`assign.ts`: 충돌 분석·자동 배정·명단 파싱), 서버 전용(`supabase-server.ts`, `session.ts`, `api.ts`)
- `components/` : 화면 컴포넌트 (`"use client"`)
- 새 API 라우트는 `.claude/skills/api-route` 스킬의 패턴을 따른다.

## 보안 규칙 (반드시)
- `SUPABASE_SERVICE_ROLE_KEY`, `ACCESS_PIN`, `SESSION_SECRET`은 서버 환경변수로만 읽는다. `NEXT_PUBLIC_` 접두사 금지.
- 키·비밀번호를 코드, 주석, README, 커밋에 쓰지 않는다. `.env.local`은 git에 올리지 않는다(`.env.example`만 커밋).
- 모든 테이블은 RLS를 켜고 anon 정책을 만들지 않는다 → 브라우저에서 DB 직접 접근 불가, 서버(service role)만 접근.
- 모든 API는 `requireBoard()`(학년 보드 API) 또는 `requireAdmin()`(학년 관리 API)으로 세션 쿠키를 확인한다(`proxy.ts`는 1차 차단일 뿐).
- 학년(보드)별 격리: 세션 쿠키에 들어 있는 `boardId`로만 조회·수정하고, 모든 쿼리에 `.eq('board_id', boardId)`를 붙인다. 관리자 PIN=`ACCESS_PIN`, 학년 PIN=`boards.pin_hash`(scrypt 해시, 원래 PIN은 저장 안 함).
- 학생 테스트 데이터는 가명만 사용한다(실명·전화번호 금지).

## 코드 스타일
- 화면 문구와 주석은 한국어, 식별자는 영어.
- API 오류 응답 형식은 항상 `{ "error": "사람이 읽을 수 있는 한국어 메시지" }` + 알맞은 상태코드(400/401/404/409/500).
- 클라이언트 상태의 학생 키는 이름이 아니라 `id`(uuid)를 쓴다(원본은 이름을 키로 써서 동명이인 문제가 있었음).

## 커밋 규칙
- 메시지는 `종류: 한국어 요약` (예: `feat: 학생 CRUD API 추가`, `fix: 합반 그룹 정리 오류 수정`). 종류는 feat/fix/docs/chore/refactor.
- 커밋 전 `npm run build`가 통과해야 한다.

## 확인 방법
- `npm run dev` → http://localhost:3000, PIN 입력 → 학생 추가/수정/삭제 → 자동 배정 → 새로고침해도 유지되는지
- 쿠키 없이 `curl /api/students` → 401
