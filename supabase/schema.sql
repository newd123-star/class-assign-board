-- 동학년 반배정 협업 보드 스키마
-- Supabase 대시보드 > SQL Editor 에 전체를 붙여넣고 실행하세요. (여러 번 실행해도 안전)

create extension if not exists pgcrypto;

-- 1) 보드: 한 학년의 반배정 작업판 (반 수, 동시 편집 감지용 버전)
create table if not exists public.boards (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 50),
  class_count int  not null default 4 check (class_count between 2 and 8),
  version     bigint not null default 1,
  updated_at  timestamptz not null default now()
);

-- 1-1) 학년별 PIN (scrypt 해시만 저장, 원래 PIN은 저장하지 않음) / 학년 이름 중복 금지
alter table public.boards add column if not exists pin_hash text;
create unique index if not exists boards_name_key on public.boards(name);

-- 2) 학생: 보드에 속함. assigned_class 가 null 이면 미배정
create table if not exists public.students (
  id             uuid primary key default gen_random_uuid(),
  board_id       uuid not null references public.boards(id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 30),
  cur_class      text not null default '1반' check (char_length(cur_class) between 1 and 20),
  assigned_class int  check (assigned_class between 1 and 8),
  gender         text not null default '남' check (gender in ('남','여')),
  level          text not null default '중' check (level in ('상','중','하')),
  care           int  not null default 0 check (care between 0 and 2),
  note           text not null default '' check (char_length(note) <= 200),
  together_group text not null default '' check (char_length(together_group) <= 10),
  pinned         boolean not null default false, -- 반 고정: 자동 배정 때 현재 배정반 유지
  created_at     timestamptz not null default now(),
  unique (board_id, name)
);
-- 이전 버전 스키마를 이미 실행한 경우를 위해
alter table public.students add column if not exists pinned boolean not null default false;
create index if not exists students_board_idx on public.students(board_id);

-- 3) 분리 관계: 같은 반이 되면 안 되는 두 학생 (a < b 로 한 번만 저장 → 양방향)
create table if not exists public.separations (
  board_id uuid not null references public.boards(id) on delete cascade,
  a_id     uuid not null references public.students(id) on delete cascade,
  b_id     uuid not null references public.students(id) on delete cascade,
  primary key (a_id, b_id),
  check (a_id < b_id)
);

-- 4) 스냅샷: 백업/복원용 보드 전체 사본
create table if not exists public.snapshots (
  id          uuid primary key default gen_random_uuid(),
  board_id    uuid not null references public.boards(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 50),
  is_auto     boolean not null default false,
  class_count int  not null,
  data        jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists snapshots_board_idx on public.snapshots(board_id, created_at desc);

-- 접근 제한: RLS를 켜고 정책을 만들지 않는다.
-- → anon/authenticated 키로는 아무것도 읽거나 쓸 수 없고, 서버의 service_role 만 접근한다.
alter table public.boards      enable row level security;
alter table public.students    enable row level security;
alter table public.separations enable row level security;
alter table public.snapshots   enable row level security;
-- 심층 방어: Supabase 기본 GRANT 도 회수
revoke all on public.boards, public.students, public.separations, public.snapshots from anon, authenticated;
-- 서버(service_role)에는 명시적으로 권한을 준다.
-- (최근 Supabase 프로젝트는 SQL로 만든 테이블에 자동 GRANT를 하지 않아, 이것이 없으면 서버도 permission denied)
grant usage on schema public to service_role;
grant select, insert, update, delete on public.boards, public.students, public.separations, public.snapshots to service_role;

-- 보드 전체 저장(트랜잭션): 학생·분리관계를 통째로 교체하고 버전을 올린다.
-- p_expected_version 이 현재 버전과 다르면(다른 선생님이 먼저 저장) 예외 → API가 409로 응답
create or replace function public.save_board(
  p_board_id uuid,
  p_class_count int,
  p_students jsonb,          -- [{id,name,cur_class,assigned_class,gender,level,care,note,together_group,pinned}]
  p_separations jsonb,       -- [{a_id,b_id}]
  p_expected_version bigint  -- null 이면 버전 확인 생략(복원 등)
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_version bigint;
begin
  select version into v_version from boards where id = p_board_id for update;
  if not found then
    raise exception 'board_not_found' using errcode = 'P0002';
  end if;
  if p_expected_version is not null and v_version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;

  delete from students where board_id = p_board_id;  -- separations 는 cascade 로 함께 삭제

  insert into students (id, board_id, name, cur_class, assigned_class, gender, level, care, note, together_group, pinned)
  select (s->>'id')::uuid, p_board_id, s->>'name', s->>'cur_class',
         nullif(s->>'assigned_class','')::int, s->>'gender', s->>'level',
         (s->>'care')::int, coalesce(s->>'note',''), coalesce(s->>'together_group',''),
         coalesce((s->>'pinned')::boolean, false) and nullif(s->>'assigned_class','') is not null
  from jsonb_array_elements(p_students) s;

  insert into separations (board_id, a_id, b_id)
  select p_board_id, least((x->>'a_id')::uuid, (x->>'b_id')::uuid), greatest((x->>'a_id')::uuid, (x->>'b_id')::uuid)
  from jsonb_array_elements(p_separations) x
  where (x->>'a_id') <> (x->>'b_id')
  on conflict do nothing;

  update boards set class_count = p_class_count, version = version + 1, updated_at = now()
  where id = p_board_id
  returning version into v_version;
  return v_version;
end;
$$;

-- 함수 실행 권한도 서버(service_role)에게만
revoke all on function public.save_board(uuid, int, jsonb, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.save_board(uuid, int, jsonb, jsonb, bigint) to service_role;

-- 기본 보드 1개 (고정 id: 앱의 BOARD_ID 와 같아야 함)
insert into public.boards (id, name, class_count)
values ('00000000-0000-0000-0000-000000000001', '우리 학년 반배정', 4)
on conflict do nothing;

-- 학생 1명 추가/수정/삭제 뒤 보드 버전만 올리는 함수 (다른 선생님 화면이 변경을 감지하도록)
create or replace function public.bump_board_version(p_board_id uuid)
returns bigint
language sql
security invoker
set search_path = public
as $$
  update boards set version = version + 1, updated_at = now()
  where id = p_board_id
  returning version;
$$;
revoke all on function public.bump_board_version(uuid) from public, anon, authenticated;
grant execute on function public.bump_board_version(uuid) to service_role;
