# 반 배정 도우미

진급할 때 학년별 담임 선생님들이 **다음 학년도 반 배정 초안을 함께 만드는** 웹앱입니다.

- **배포 주소**: https://class-assign-board.vercel.app (학년 PIN 또는 관리자 PIN 필요)
- **GitHub**: https://github.com/newd123-star/class-assign-board
- **해결하려는 문제**: 반 배정은 엑셀 파일을 돌려 가며 고칩니다. 그래서 "누구와 누구는 떼어 놓기", "이 둘은 같은 반", "성비·지도난이도 균형"을 한눈에 보기 어렵고, 동시에 고치면 서로 덮어씁니다.
- **사용자**: 학년 담임 교사(학년 PIN으로 입장)와 관리자(관리자 PIN으로 학년 관리)

## 핵심 기능
1. **반 고정**: 특정 학생을 특정 반에 고정합니다(📌). 자동 배정을 돌려도 고정 학생과 그 합반 친구는 그 반에 남습니다.
2. **자동 초안 배정**: 성비, 지도난이도 합계, 분리 조건(같은 반 금지), 합반 조건(같은 반 희망)을 고려해 반을 나눕니다. 실행 직전 상태는 자동으로 백업됩니다.
3. **실시간 협업 보드**: 드래그 또는 다중 선택으로 학생을 옮기면 DB에 저장됩니다. 다른 선생님 화면에도 3초 안에 반영됩니다. 동시에 고쳐 충돌하면 409로 알려 주고 최신 상태를 불러옵니다.
4. **학년별 보드**: 관리자가 학년(예: 3학년, 5학년)을 만들고 학년마다 PIN을 정합니다. 선생님은 자기 학년 PIN으로 들어와 그 학년 보드만 봅니다. 다른 학년 학생은 조회·수정할 수 없습니다(서버에서 차단).
5. 그 밖에 충돌 경고(분리 위반, 합반 분리), 엑셀 명단 붙여넣기, CSV 내보내기, 스냅샷 백업/복원, 되돌리기, 글자 크기 조절

## 참고한 원본과 이번 프로젝트의 차이
이 앱은 **다른 수업에서 다른 선생님이 공유해 주신 "동학년 반배정 협업 보드"** 자료 중 **`Index.html` 한 파일**(Google Apps Script용 화면 코드)을 레퍼런스로 삼아, 이번 기말 프로젝트에서 웹앱으로 새로 만든 것입니다. **원본은 제가 만든 것이 아닙니다.** AI(Claude Code)에게도 이 `Index.html`만 참고 자료로 주었습니다. 함께 공유받은 서버 코드(`Code.gs`)는 제작에 쓰지 않았고, 제작 가이드는 내용만 확인했습니다. 이 자료는 해당 수업에서 수강생이 직접 실습하고 활용하도록 공유된 것이라, 출처를 밝히고 참고하는 것은 괜찮다고 판단했습니다. 과정은 [docs/AI_LOG.md](docs/AI_LOG.md)에 있습니다.

| 공유받은 원본에서 가져온 것 | 이번 프로젝트에서 새로 만든 것 |
|---|---|
| 화면 배치와 디자인(미배정·임시배정 탭, 학생 카드, 색상) | **백엔드**: Next.js API 라우트 10개(핸들러 19개), zod 입력 검증, 일관된 오류 처리 |
| 충돌 분석·자동 배정·명단 붙여넣기 로직(원본 함수를 TypeScript로 옮기고 학생 키를 이름 → id로 바꿈, `lib/assign.ts`) | **DB**: Supabase 테이블 4개 설계, RLS 접근 제한, 트랜잭션 함수(`save_board`), 동시 수정 충돌 감지(버전) |
| | **인증**: 화면 코드에 있던 PIN을 서버 검증 + 서명된 세션 쿠키로 바꿈, 학년별 보드·학년 PIN, 관리자 화면 |
| | **기능**: 반 고정(📌), 학생 키를 이름에서 id로 바꿔 동명이인 문제 해결 |
| | **운영**: GitHub·Vercel 배포, 환경변수로 키 관리, 보안 리뷰 반영, API·브라우저 자동 테스트 |

원본은 Google 스프레드시트에 저장하는 구조라 이번 과제의 요건(백엔드 API·DB·배포)에 맞게 전부 다시 구현했습니다. 원본 파일은 원작자의 자료이므로 이 저장소에 포함하지 않았습니다.

## 기술 구성
| 구분 | 사용 기술 |
|---|---|
| 프런트엔드 | Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS 4 |
| 백엔드 | Next.js Route Handlers(`app/api/**`), zod 입력 검증, HMAC 서명 세션 쿠키, `proxy.ts` 1차 차단 |
| DB | Supabase Postgres (`supabase/schema.sql`), RLS 활성화 + 정책 없음 → 서버(service role)만 접근 |
| 배포 | Vercel |

### 화면
- **잠금 화면**: 학년 PIN 또는 관리자 PIN 입력(서버가 검증하고, 화면 코드에는 PIN이 없음)
- **학년 관리(관리자)**: 학년 만들기, 이름·PIN 바꾸기, 삭제, 학년 보드 열기
- **미배정 탭**: 기존 반별로 접고 펼칠 수 있는 목록. 학생 선택과 조건 정리를 여기서 합니다.
- **임시배정 탭**: 가~아반 보드. 반마다 인원, 성비, 지도합계, 기존반 분포가 보이고 드래그로 이동합니다.
- **학생 상세 모달**: 기본 정보, 반 고정, 왼쪽 합반·오른쪽 분리 대상 선택
- 명단 일괄 입력 모달, 백업/복원 모달

### API
| 메서드·경로 | 하는 일 |
|---|---|
| `GET·POST·DELETE /api/auth` | 로그인 상태 / PIN 확인 후 세션 발급(관리자·학년) / 로그아웃 |
| `GET·POST /api/admin/boards`, `PATCH·DELETE /api/admin/boards/[id]` | (관리자) 학년 목록·만들기·이름/PIN 변경·삭제 |
| `POST /api/admin/enter` | (관리자) 학년 보드에 들어가기 / 학년 목록으로 나오기 |
| `GET /api/board?since=버전` | 보드 전체 조회(바뀐 게 없으면 `unchanged`) |
| `PUT /api/board` | 보드 전체 저장(트랜잭션, 버전 충돌 시 409) |
| `GET·POST /api/students`, `GET·PATCH·DELETE /api/students/[id]` | 학생 조회·추가·수정·삭제 |
| `GET·POST /api/snapshots`, `DELETE /api/snapshots/[id]`, `POST /api/snapshots/[id]/restore` | 백업 목록·생성·삭제·복원 |

### DB 테이블
- `boards`(id, name(중복 불가), pin_hash(학년 PIN의 scrypt 해시), class_count, version, updated_at): 학년 하나 = 보드 하나
- `students`(id, board_id→boards, name, cur_class, assigned_class, gender, level, care, note, together_group, pinned)
- `separations`(board_id, a_id→students, b_id→students): 분리 관계를 a<b로 한 번만 저장해 양방향으로 씁니다.
- `snapshots`(id, board_id→boards, name, is_auto, class_count, data jsonb, created_at)

## 실행 방법
1. Supabase 프로젝트를 만들고, SQL Editor에서 `supabase/schema.sql` 전체를 실행합니다.
2. `.env.example`을 `.env.local`로 복사하고 값을 채웁니다.
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`: Supabase > Project Settings > API
   - `ACCESS_PIN`: **관리자 PIN**(숫자 4~12자리, 6자리 이상 권장). 관리자로 들어와 학년을 만들고 학년별 PIN을 정합니다.
   - `SESSION_SECRET`: 32자 이상 임의 문자열(예: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
3. 실행합니다.
   ```bash
   npm install
   npm run dev   # http://localhost:3000
   ```
4. Vercel에 배포할 때는 GitHub 저장소를 Import하고, 위 4개 값을 **Environment Variables**에 넣습니다.

## 보안
- 키와 PIN은 서버 환경변수로만 읽습니다(`NEXT_PUBLIC_` 없음). `.env*`는 git에서 제외합니다.
- 모든 API는 서명된 httpOnly·SameSite=Strict 쿠키(역할·학년 포함)를 확인합니다. 관리자 PIN을 바꾸면 기존 세션은 모두 무효가 됩니다.
- 학년 PIN은 scrypt 해시로만 저장하고, 학생·백업 쿼리는 모두 세션의 학년(board_id)으로 제한합니다.
- 모든 테이블은 RLS를 켜고 anon/authenticated 권한을 회수했습니다.
- PIN을 10분에 10번 틀리면 잠깁니다. 이 제한은 서버리스 인스턴스 메모리에 저장되어 완벽하지 않습니다. 공유 저장소(KV)를 쓰는 것이 다음 과제입니다.
- 테스트 데이터는 가명(학생01…)만 사용합니다.

## AI 활용
CLAUDE.md, 스킬, 서브에이전트, 훅을 사용했습니다. 자세한 내용은 [docs/AI_LOG.md](docs/AI_LOG.md)에 있습니다.
