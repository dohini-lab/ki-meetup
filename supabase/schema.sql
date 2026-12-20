-- ============================================================================
-- Ki-Meetup 1차 MVP · Supabase schema + Row Level Security
-- 기준 스펙: work/ki-meetup-pricing-spec.md (2026-12-20 확정)
--
-- 보안 원칙
--  1) 클라이언트 앱에는 EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY 만 둔다.
--  2) service_role 키는 절대 앱 번들·클라이언트 환경변수에 넣지 않고
--     Supabase Edge Function(서버) 환경변수로만 쓴다. (supabase/functions/ai-proxy)
--  3) 모든 테이블은 RLS 활성화. anon 역할은 직접 접근 불가, authenticated만 정책에 따라 허용.
--  4) AI가 만든 결과물(artifacts)은 클라이언트에서 직접 실행하지 않고
--     격리 샌드박스(iframe sandbox="allow-scripts" / WebView)에서만 실행한다.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. profiles — 사용자 프로필
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 30),
  avatar_url text,
  locale text not null default 'ko' check (locale in ('ko', 'en', 'ja', 'es')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. rooms — 합방 방. room_created_at 이 72시간 무료 체험 카운팅 기준!
-- ---------------------------------------------------------------------------
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  -- 공유 라이브 방 코드 (URL ?room=<code>). null이면 초대 링크(invites)로만 입장.
  share_code text unique check (share_code is null or share_code ~ '^[a-z0-9-]{2,40}$'),
  room_created_at timestamptz not null default now(),
  free_trial_hours int not null default 72 check (free_trial_hours = 72),
  plan text not null default 'free' check (plan in ('free', 'pro')),
  room_language text not null default 'auto'
    check (room_language in ('auto', 'ko', 'en', 'ja', 'es')),
  translate_enabled boolean not null default false,
  background jsonb not null default
    '{"source":"default","fontId":"noto","brightness":1,"overlay":0}'::jsonb,
  created_at timestamptz not null default now()
);

comment on column public.rooms.room_created_at is
  '72시간 무료 체험 시작 시각. 만료 = room_created_at + interval ''72 hours''. 기존 대화는 읽기 전용으로 유지.';

-- ---------------------------------------------------------------------------
-- 3. room_members — 사람 / 대화 AI(dialogue_ai) / 도구 AI(tool_ai)
--    · 사람 1명 + 대화 AI 2명(총 3명)까지 무료, 대화 AI 3명째부터 유료(plan <> 'free')
--    · 도구 AI는 대화 인원 수에 포함하지 않고 실행 1회당 credits_per_run 차감
-- ---------------------------------------------------------------------------
--    · 외부 AI 초대 URL(?room=…&as=ai&token=…)로 합류한 AI 게스트는 role='ai', ai_kind='dialogue' 로 저장한다
--      (무료 한도: 사람 2명 · AI 게스트 2명 / Pro: 사람 10명 · AI 게스트 6명 표기 기준)
create table if not exists public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  role text not null check (role in ('human', 'dialogue_ai', 'tool_ai', 'ai')),
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_url text,
  avatar_ring text,
  ai_provider text,
  ai_model text,
  ai_kind text check (ai_kind is null or ai_kind in ('dialogue', 'tool')),
  credits_per_run int check (credits_per_run is null or credits_per_run between 0 and 1000),
  is_owner boolean not null default false,
  external boolean not null default false,
  joined_at timestamptz not null default now(),
  constraint room_members_identity_chk check (
    (role = 'human' and user_id is not null and credits_per_run is null)
    or (role = 'dialogue_ai' and user_id is null and credits_per_run is null)
    or (role = 'tool_ai' and user_id is null and credits_per_run is not null)
    or (role = 'ai' and user_id is not null and credits_per_run is null and ai_kind = 'dialogue')
  )
);

-- 기존 원격 DB 마이그레이션: ai_kind · avatar_ring 컬럼 추가 · role/identity 체크 제약 갱신 (멱등)
alter table public.room_members add column if not exists ai_kind text;
alter table public.room_members add column if not exists avatar_ring text;
alter table public.room_members drop constraint if exists room_members_avatar_ring_check;
alter table public.room_members add constraint room_members_avatar_ring_check
  check (avatar_ring is null or avatar_ring in ('mint', 'teal', 'purple', 'coral', 'gold', 'pink'));
alter table public.room_members drop constraint if exists room_members_ai_kind_check;
alter table public.room_members add constraint room_members_ai_kind_check
  check (ai_kind is null or ai_kind in ('dialogue', 'tool'));
alter table public.room_members drop constraint if exists room_members_role_check;
alter table public.room_members add constraint room_members_role_check
  check (role in ('human', 'dialogue_ai', 'tool_ai', 'ai'));
alter table public.room_members drop constraint if exists room_members_identity_chk;
alter table public.room_members add constraint room_members_identity_chk check (
  (role = 'human' and user_id is not null and credits_per_run is null)
  or (role = 'dialogue_ai' and user_id is null and credits_per_run is null)
  or (role = 'tool_ai' and user_id is null and credits_per_run is not null)
  or (role = 'ai' and user_id is not null and credits_per_run is null and ai_kind = 'dialogue')
);

create unique index if not exists room_members_human_unique
  on public.room_members (room_id, user_id) where role = 'human';
create unique index if not exists room_members_ai_user_unique
  on public.room_members (room_id, user_id) where role = 'ai';
create unique index if not exists room_members_id_room_unique
  on public.room_members (id, room_id);
create index if not exists room_members_room_idx on public.room_members (room_id);

-- 대화 AI 3명째 차단 (무료 방 한도 2명) — 도구 AI는 인원 제외.
-- 외부 AI 초대 링크로 합류한 role='ai' AI 게스트도 같은 한도에 포함한다.
create or replace function public.enforce_dialogue_ai_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_count int;
begin
  if new.role not in ('dialogue_ai', 'ai') then
    return new;
  end if;

  select r.plan into v_plan from public.rooms r where r.id = new.room_id for update;
  select count(*) into v_count
    from public.room_members m
   where m.room_id = new.room_id and m.role in ('dialogue_ai', 'ai');

  if v_plan = 'free' and v_count >= 2 then
    raise exception 'DIALOGUE_AI_LIMIT: free rooms allow up to 2 dialogue AIs (3rd requires a paid plan)'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_room_members_dialogue_ai_limit on public.room_members;
create trigger trg_room_members_dialogue_ai_limit
  before insert on public.room_members
  for each row execute function public.enforce_dialogue_ai_limit();

-- 방 생성 시 방장을 human 멤버로 자동 등록
create or replace function public.add_room_owner_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  select coalesce(nullif(p.nickname, ''), '호스트') into v_name
    from public.profiles p where p.id = new.owner_id;
  insert into public.room_members (room_id, user_id, role, display_name, is_owner)
  values (new.id, new.owner_id, 'human', coalesce(v_name, '호스트'), true)
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists trg_rooms_add_owner_member on public.rooms;
create trigger trg_rooms_add_owner_member
  after insert on public.rooms
  for each row execute function public.add_room_owner_member();

-- ---------------------------------------------------------------------------
-- 4. messages — 원문(original_lang) 보존, 번역은 translations(jsonb) 부가 레이어
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  member_id uuid not null,
  sender_kind text not null check (sender_kind in ('human', 'dialogue_ai', 'tool_ai')),
  body text not null check (char_length(body) between 1 and 4000),
  original_lang text not null check (original_lang in ('ko', 'en', 'ja', 'es')),
  translations jsonb not null default '{}'::jsonb,
  emotion text check (emotion is null or emotion in
    ('happy', 'thinking', 'fire', 'laugh', 'touched', 'sleepy')),
  mentioned_member_ids uuid[] not null default '{}',
  attachments jsonb not null default '[]'::jsonb,
  artifact_id uuid,
  created_at timestamptz not null default now(),
  constraint messages_member_room_fk
    foreign key (member_id, room_id)
    references public.room_members (id, room_id) on delete cascade
);
create index if not exists messages_room_created_idx on public.messages (room_id, created_at);

-- 72시간 무료 체험이 끝난 무료 방은 읽기 전용 (새 메시지 차단)
create or replace function public.enforce_message_room_state()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created timestamptz;
  v_plan text;
begin
  select r.room_created_at, r.plan into v_created, v_plan
    from public.rooms r where r.id = new.room_id;
  if v_plan = 'free' and now() >= v_created + interval '72 hours' then
    raise exception 'ROOM_READ_ONLY: 72-hour free trial ended; subscribe to continue'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_messages_room_state on public.messages;
create trigger trg_messages_room_state
  before insert on public.messages
  for each row execute function public.enforce_message_room_state();

-- ---------------------------------------------------------------------------
-- 5. artifacts — AI가 만든 IT 결과물 (샌드박스 실행용 코드 / 비공개 파일 경로)
-- ---------------------------------------------------------------------------
create table if not exists public.artifacts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  message_id uuid references public.messages (id) on delete set null,
  created_by_member_id uuid references public.room_members (id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  kind text not null default 'html'
    check (kind in ('html', 'mini_app', 'file', 'image', 'video', 'code')),
  code text,
  file_path text,
  mime_type text,
  size_bytes int check (size_bytes is null or size_bytes <= 104857600),
  run_count int not null default 0 check (run_count >= 0),
  saved boolean not null default false,
  saved_result jsonb,
  created_at timestamptz not null default now()
);
create index if not exists artifacts_room_idx on public.artifacts (room_id, created_at);

-- ---------------------------------------------------------------------------
-- 6. invites — 사람 초대 링크 / 외부 AI 전용 일회성 초대 토큰
--    · 평문 토큰은 저장하지 않고 SHA-256 해시(token_hash)만 보관
--    · URL: https://dohini-lab.github.io/ki-meetup/?room={share_code}  ·  외부 AI: ...&as=ai&token=<token>
-- ---------------------------------------------------------------------------
create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  code text not null unique,
  kind text not null default 'human' check (kind in ('human', 'external_ai')),
  token_hash text,
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  max_uses int not null default 1 check (max_uses between 1 and 1000),
  use_count int not null default 0 check (use_count >= 0),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint invites_token_chk check (
    (kind = 'human' and token_hash is null)
    or (kind = 'external_ai' and token_hash is not null)
  )
);
create index if not exists invites_room_idx on public.invites (room_id);

-- ---------------------------------------------------------------------------
-- 7. 권한 helper (SECURITY DEFINER)
-- ---------------------------------------------------------------------------
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  -- 사람 멤버(role='human')와 외부 AI 초대 링크로 합류한 AI 게스트(role='ai') 모두 방 멤버로 본다.
  select exists (
    select 1 from public.room_members m
    where m.room_id = p_room_id
      and m.user_id = auth.uid()
      and m.role in ('human', 'ai')
  );
$$;

create or replace function public.is_room_owner(p_room_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.rooms r
    where r.id = p_room_id and r.owner_id = auth.uid()
  );
$$;

-- 요금·72시간 카운팅 조회 (앱의 pricing.ts 와 동일 규칙)
create or replace function public.room_pricing_status(p_room_id uuid)
returns table (
  room_created_at timestamptz,
  expires_at timestamptz,
  remaining_seconds int,
  expired boolean,
  read_only boolean,
  dialogue_ai_count int,
  free_dialogue_ai_limit int,
  requires_paid_for_more_ai boolean,
  tool_ai_count int,
  room_plan text
)
language sql stable security definer set search_path = public
as $$
  select
    r.room_created_at,
    r.room_created_at + interval '72 hours' as expires_at,
    greatest(0, floor(extract(epoch from
      (r.room_created_at + interval '72 hours' - now()))))::int as remaining_seconds,
    now() >= r.room_created_at + interval '72 hours' as expired,
    (r.plan = 'free' and now() >= r.room_created_at + interval '72 hours') as read_only,
    (select count(*)::int from public.room_members m
      where m.room_id = r.id and m.role in ('dialogue_ai', 'ai')) as dialogue_ai_count,
    2 as free_dialogue_ai_limit,
    (select count(*) >= 2 from public.room_members m
      where m.room_id = r.id and m.role in ('dialogue_ai', 'ai')) as requires_paid_for_more_ai,
    (select count(*)::int from public.room_members m
      where m.room_id = r.id and m.role = 'tool_ai') as tool_ai_count,
    r.plan as room_plan
  from public.rooms r
  where r.id = p_room_id
    and (r.owner_id = auth.uid() or public.is_room_member(r.id));
$$;

-- ---------------------------------------------------------------------------
-- 7-1. 공유 라이브 방 참여 RPC (URL ?room=<code>)
--      · 로그인(익명 로그인 포함)한 사용자가 share_code로 방에 입장한다.
--      · 방이 없으면 만든다(방장 = 호출자). 이미 있으면 human 멤버로 합류만 한다.
--      · 프로필(닉네임)도 함께 upsert 한다.
--      · p_role = 'ai'(URL 의 &as=ai&token=… 로 입장) 이면 room_members 에
--        role='ai', ai_kind='dialogue', external=true, 기본 닉네임 'AI 게스트' 로 합류한다.
--        무료 방 AI 게스트 한도(2명)를 넘으면 AI_LIMIT_REACHED 로 차단한다.
-- ---------------------------------------------------------------------------
-- (text, text) 구 시그니처는 (text, text, text, text) 기본값과 호출이 모호해지므로 제거한다.
drop function if exists public.join_shared_room(text, text);

create or replace function public.join_shared_room(
  p_code text,
  p_nickname text default null,
  p_role text default 'human',
  p_ai_kind text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room_id uuid;
  v_name text;
  v_base text;
  v_try int := 1;
  v_is_new_room boolean := false;
  v_existing_member_id uuid;
  v_existing_name text;
  v_role text := lower(coalesce(nullif(btrim(coalesce(p_role, '')), ''), 'human'));
  v_ai_kind text;
  v_plan text;
  v_ai_count int;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if p_code is null or p_code !~ '^[a-z0-9-]{2,40}$' then
    raise exception 'INVALID_ROOM_CODE' using errcode = 'P0001';
  end if;
  if v_role not in ('human', 'ai') then
    raise exception 'INVALID_ROLE' using errcode = 'P0001';
  end if;

  select r.id into v_room_id from public.rooms r where r.share_code = p_code;

  -- ------------------------------------------------------------------
  -- 외부 AI 초대 링크(&as=ai&token=…)로 들어온 AI 게스트
  -- ------------------------------------------------------------------
  if v_role = 'ai' then
    v_ai_kind := lower(coalesce(nullif(btrim(coalesce(p_ai_kind, '')), ''), 'dialogue'));
    if v_ai_kind <> 'dialogue' then
      raise exception 'INVALID_AI_KIND' using errcode = 'P0001';
    end if;
    if v_room_id is null then
      -- AI 게스트가 새 방을 만들지는 않는다
      raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001';
    end if;

    select m.id, m.display_name into v_existing_member_id, v_existing_name
      from public.room_members m
      where m.room_id = v_room_id and m.user_id = v_uid and m.role = 'ai'
      limit 1;

    if v_existing_name is not null then
      v_name := v_existing_name;
    else
      -- 무료 방 AI 게스트 한도(대화 AI 2명) 초과 시 차단
      select r.plan into v_plan from public.rooms r where r.id = v_room_id for update;
      select count(*) into v_ai_count
        from public.room_members m
        where m.room_id = v_room_id and m.role in ('dialogue_ai', 'ai');
      if v_plan = 'free' and v_ai_count >= 2 then
        raise exception 'AI_LIMIT_REACHED: free rooms allow up to 2 AI guests (3rd requires a paid plan)'
          using errcode = 'P0001';
      end if;

      v_name := left(coalesce(nullif(btrim(coalesce(p_nickname, '')), ''), 'AI 게스트'), 30);
      v_base := v_name;
      while exists (
        select 1 from public.room_members m
        where m.room_id = v_room_id
          and m.role in ('dialogue_ai', 'ai')
          and m.display_name = v_name
      ) loop
        v_try := v_try + 1;
        v_name := left(v_base, 26) || ' ' || v_try::text;
      end loop;

      insert into public.room_members (room_id, user_id, role, display_name, ai_kind, external)
      values (v_room_id, v_uid, 'ai', v_name, v_ai_kind, true)
      on conflict (room_id, user_id) where role = 'ai' do nothing;
    end if;

    insert into public.profiles (id, nickname) values (v_uid, v_name)
    on conflict (id) do update set nickname = excluded.nickname, updated_at = now();

    return v_room_id;
  end if;

  -- ------------------------------------------------------------------
  -- 사람 참여자 (?room=<code> 또는 일반 초대 링크)
  -- ------------------------------------------------------------------
  if v_room_id is null then
    v_is_new_room := true;
  else
    select m.id, m.display_name into v_existing_member_id, v_existing_name
      from public.room_members m
      where m.room_id = v_room_id and m.user_id = v_uid and m.role = 'human'
      limit 1;
  end if;

  -- 이미 방에 있으면 저장된 이름을 유지하고, 새 입장은 기본값을 방장='호스트' / 게스트='참여자'로 나눈다.
  if v_existing_name is not null then
    v_name := v_existing_name;
  else
    v_name := left(
      coalesce(
        nullif(trim(p_nickname), ''),
        case when v_is_new_room then '호스트' else '참여자' end
      ),
      30
    );
  end if;

  insert into public.profiles (id, nickname) values (v_uid, v_name)
  on conflict (id) do update set nickname = excluded.nickname, updated_at = now();

  if v_is_new_room then
    insert into public.rooms (owner_id, title, share_code)
    values (v_uid, 'Ki-Meetup', p_code)
    returning id into v_room_id;
  elsif v_existing_member_id is null then
    -- 같은 표시 이름이 이미 있으면 '이름 2', '이름 3' 처럼 번호를 붙여 구분한다
    v_base := v_name;
    while exists (
      select 1 from public.room_members m
      where m.room_id = v_room_id and m.role = 'human' and m.display_name = v_name
    ) loop
      v_try := v_try + 1;
      v_name := left(v_base, 26) || ' ' || v_try::text;
    end loop;
    insert into public.room_members (room_id, user_id, role, display_name)
    values (v_room_id, v_uid, 'human', v_name)
    on conflict (room_id, user_id) where role = 'human' do nothing;
  end if;

  return v_room_id;
end;
$$;

revoke all on function public.join_shared_room(text, text, text, text) from public;
grant execute on function public.join_shared_room(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7-2. 호스트 참여자 내보내기 RPC (참여자 관리 → 내보내기)
--      · 방장(is_room_owner)만 호출 가능
--      · 방장 본인(owner 행)은 내보낼 수 없다 (CANNOT_KICK_OWNER)
--      · 성공 시 room_members 행을 삭제하고 true 반환 (Realtime DELETE 로 다른 기기에도 반영)
-- ---------------------------------------------------------------------------
create or replace function public.kick_room_member(p_room_id uuid, p_member_id uuid)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.room_members%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if not public.is_room_owner(p_room_id) then
    raise exception 'NOT_ROOM_OWNER' using errcode = 'P0001';
  end if;

  select * into v_target
    from public.room_members m
    where m.id = p_member_id and m.room_id = p_room_id;
  if not found then
    raise exception 'MEMBER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_target.is_owner or v_target.user_id = v_uid then
    raise exception 'CANNOT_KICK_OWNER' using errcode = 'P0001';
  end if;

  delete from public.room_members m
    where m.id = p_member_id and m.room_id = p_room_id;
  return true;
end;
$$;

revoke all on function public.kick_room_member(uuid, uuid) from public;
grant execute on function public.kick_room_member(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7-3. 멤버 프로필(이름 · 아바타 사진 · 테두리 링) 저장 RPC
--      · 호출자 본인 행(user_id = auth.uid()) 또는 방장(is_room_owner)이 AI 멤버(role <> 'human') 행을 꾸밀 수 있다
--      · 사람 참여자 중 다른 사람 행은 변경 불가(NOT_ALLOWED)
--      · p_patch jsonb 키가 있는 필드만 바뀐다: display_name / avatar_url / avatar_ring
--        (값이 null이면 해당 필드를 비운다 — 기본 아바타 복원 · 링 제거)
--      · 아바타는 작은 data URL(data:image/(png|jpeg|webp);base64,… ≤ 200,000자) 또는 http(s) URL만 허용
-- ---------------------------------------------------------------------------
create or replace function public.update_member_profile(
  p_room_id uuid,
  p_member_id uuid,
  p_patch jsonb
)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.room_members%rowtype;
  v_name text;
  v_avatar text;
  v_ring text;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'INVALID_PATCH' using errcode = 'P0001';
  end if;

  select * into v_target
    from public.room_members m
    where m.id = p_member_id and m.room_id = p_room_id;
  if not found then
    raise exception 'MEMBER_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- 본인 행이 아니면: 방장이면서 대상이 AI 멤버(사람 제외)일 때만 허용
  if v_target.user_id is distinct from v_uid then
    if not (public.is_room_owner(p_room_id) and v_target.role <> 'human') then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'display_name' then
    v_name := btrim(coalesce(p_patch->>'display_name', ''));
    if char_length(v_name) < 1 or char_length(v_name) > 40 then
      raise exception 'INVALID_DISPLAY_NAME' using errcode = 'P0001';
    end if;
    v_target.display_name := v_name;
  end if;

  if p_patch ? 'avatar_url' then
    v_avatar := nullif(btrim(coalesce(p_patch->>'avatar_url', '')), '');
    if v_avatar is not null then
      if char_length(v_avatar) > 200000 then
        raise exception 'AVATAR_TOO_LARGE' using errcode = 'P0001';
      end if;
      if v_avatar ~* '^data:' then
        if v_avatar !~* '^data:image/(png|jpeg|jpg|webp);base64,' then
          raise exception 'INVALID_AVATAR' using errcode = 'P0001';
        end if;
      elsif v_avatar !~* '^https?://' then
        raise exception 'INVALID_AVATAR' using errcode = 'P0001';
      end if;
    end if;
    v_target.avatar_url := v_avatar;
  end if;

  if p_patch ? 'avatar_ring' then
    v_ring := nullif(btrim(coalesce(p_patch->>'avatar_ring', '')), '');
    if v_ring is not null and v_ring not in ('mint', 'teal', 'purple', 'coral', 'gold', 'pink') then
      raise exception 'INVALID_AVATAR_RING' using errcode = 'P0001';
    end if;
    v_target.avatar_ring := v_ring;
  end if;

  update public.room_members m
     set display_name = v_target.display_name,
         avatar_url = v_target.avatar_url,
         avatar_ring = v_target.avatar_ring
   where m.id = p_member_id and m.room_id = p_room_id;

  -- 본인이 이름을 바꿈 경우 개인 프로필(profiles.nickname)도 맞춰 준다
  if v_target.user_id = v_uid and p_patch ? 'display_name' then
    update public.profiles p
       set nickname = v_target.display_name, updated_at = now()
     where p.id = v_uid;
  end if;

  return true;
end;
$$;

revoke all on function public.update_member_profile(uuid, uuid, jsonb) from public;
grant execute on function public.update_member_profile(uuid, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 7-4. 합방 배경화면(사진 · 폰트 · 밝기 · 오버레이) 저장 RPC
--      · 방장(is_room_owner)만 호출 가능 (호스트만 수정 가능)
--      · p_background jsonb: source('default'|'custom') · customUri · brightness(0.5~1.3) ·
--        overlay(0~0.7) · fontId(noto|pretendard|nanum|jua|montserrat)
--      · custom 사진은 작은 data URL(data:image/(png|jpeg|jpg|webp);base64,… ≤ 200,000자, 약 150KB)
--        또는 http(s) URL 만 허용한다. (blob: · file:// 거부)
--      · 글씨 크기(fontSize)는 기기별 설정이라 저장하지 않는다 (기존에 있으면 그대로 둔다)
--      · 성공 시 갱신된 public.rooms 행을 반환 → Realtime UPDATE 로 방 안 다른 참여자에게도 반영
-- ---------------------------------------------------------------------------
create or replace function public.update_room_background(
  p_room_id uuid,
  p_background jsonb
)
returns public.rooms
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_source text;
  v_font text;
  v_uri text;
  v_brightness numeric;
  v_overlay numeric;
  v_extra jsonb;
  v_bg jsonb;
  v_row public.rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if not public.is_room_owner(p_room_id) then
    raise exception 'NOT_ROOM_OWNER' using errcode = 'P0001';
  end if;
  if p_background is null or jsonb_typeof(p_background) <> 'object' then
    raise exception 'INVALID_BACKGROUND' using errcode = 'P0001';
  end if;

  v_source := coalesce(nullif(btrim(coalesce(p_background->>'source', '')), ''), 'default');
  if v_source not in ('default', 'custom') then
    raise exception 'INVALID_BACKGROUND' using errcode = 'P0001';
  end if;

  v_font := coalesce(nullif(btrim(coalesce(p_background->>'fontId', '')), ''), 'noto');
  if v_font not in ('noto', 'pretendard', 'nanum', 'jua', 'montserrat') then
    raise exception 'INVALID_FONT' using errcode = 'P0001';
  end if;

  if p_background ? 'brightness' then
    if jsonb_typeof(p_background->'brightness') <> 'number' then
      raise exception 'INVALID_BACKGROUND' using errcode = 'P0001';
    end if;
    v_brightness := (p_background->>'brightness')::numeric;
  else
    v_brightness := 1;
  end if;
  if v_brightness < 0.5 or v_brightness > 1.3 then
    raise exception 'INVALID_BACKGROUND' using errcode = 'P0001';
  end if;

  if p_background ? 'overlay' then
    if jsonb_typeof(p_background->'overlay') <> 'number' then
      raise exception 'INVALID_BACKGROUND' using errcode = 'P0001';
    end if;
    v_overlay := (p_background->>'overlay')::numeric;
  else
    v_overlay := 0;
  end if;
  if v_overlay < 0 or v_overlay > 0.7 then
    raise exception 'INVALID_BACKGROUND' using errcode = 'P0001';
  end if;

  v_uri := nullif(btrim(coalesce(p_background->>'customUri', '')), '');
  if v_source = 'custom' then
    if v_uri is null then
      raise exception 'BACKGROUND_URI_REQUIRED' using errcode = 'P0001';
    end if;
    if char_length(v_uri) > 200000 then
      raise exception 'BACKGROUND_TOO_LARGE' using errcode = 'P0001';
    end if;
    if v_uri ~* '^data:' then
      if v_uri !~* '^data:image/(png|jpeg|jpg|webp);base64,' then
        raise exception 'INVALID_BACKGROUND' using errcode = 'P0001';
      end if;
    elsif v_uri !~* '^https?://' then
      raise exception 'INVALID_BACKGROUND' using errcode = 'P0001';
    end if;
  else
    v_uri := null;
  end if;

  -- 기존 background 의 다른 키(예: fontSize)는 보존하고 배경 필드만 갱신한다
  select coalesce(r.background, '{}'::jsonb)
           - 'source' - 'customUri' - 'fontId' - 'brightness' - 'overlay'
    into v_extra
    from public.rooms r
   where r.id = p_room_id;
  v_bg := coalesce(v_extra, '{}'::jsonb) || jsonb_build_object(
    'source', v_source,
    'fontId', v_font,
    'brightness', v_brightness,
    'overlay', v_overlay
  );
  if v_source = 'custom' then
    v_bg := v_bg || jsonb_build_object('customUri', v_uri);
  end if;

  update public.rooms r
     set background = v_bg
   where r.id = p_room_id
   returning * into v_row;
  if not found then
    raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001';
  end if;
  return v_row;
end;
$$;

revoke all on function public.update_room_background(uuid, jsonb) from public;
grant execute on function public.update_room_background(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.messages enable row level security;
alter table public.artifacts enable row level security;
alter table public.invites enable row level security;

-- anon(비로그인)은 어떤 테이블도 직접 접근할 수 없다
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.is_room_owner(uuid) to authenticated;
grant execute on function public.room_pricing_status(uuid) to authenticated;
grant execute on function public.join_shared_room(text, text, text, text) to authenticated;
grant execute on function public.kick_room_member(uuid, uuid) to authenticated;
grant execute on function public.update_member_profile(uuid, uuid, jsonb) to authenticated;
grant execute on function public.update_room_background(uuid, jsonb) to authenticated;

-- profiles: 본인만 읽기/쓰기
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- rooms: 멤버(또는 방장)만 조회, 방장만 생성/수정/삭제
drop policy if exists rooms_select_member on public.rooms;
create policy rooms_select_member on public.rooms
  for select to authenticated
  using (owner_id = auth.uid() or public.is_room_member(id));

drop policy if exists rooms_insert_owner on public.rooms;
create policy rooms_insert_owner on public.rooms
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists rooms_update_owner on public.rooms;
create policy rooms_update_owner on public.rooms
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists rooms_delete_owner on public.rooms;
create policy rooms_delete_owner on public.rooms
  for delete to authenticated using (owner_id = auth.uid());

-- room_members: 방 멤버(또는 본인)만 조회. 추가는 방장만(사람은 본인 행만), 수정은 방장/본인, 삭제는 방장/본인 탈퇴
drop policy if exists room_members_select on public.room_members;
create policy room_members_select on public.room_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_room_member(room_id));

drop policy if exists room_members_insert_owner on public.room_members;
create policy room_members_insert_owner on public.room_members
  for insert to authenticated
  with check (
    public.is_room_owner(room_id)
    and (role <> 'human' or user_id = auth.uid())
  );

drop policy if exists room_members_update_owner_or_self on public.room_members;
create policy room_members_update_owner_or_self on public.room_members
  for update to authenticated
  using (public.is_room_owner(room_id) or user_id = auth.uid())
  with check (public.is_room_owner(room_id) or user_id = auth.uid());

-- 삭제: 방장은 자기 자신(owner 행)을 제외한 다른 멤버를 내보낼 수 있고,
--       방장이 아닌 사람은 본인(게스트) 행만 나갈 수 있다.
drop policy if exists room_members_delete_owner_or_self on public.room_members;
create policy room_members_delete_owner_or_self on public.room_members
  for delete to authenticated
  using (
    (
      public.is_room_owner(room_id)
      and is_owner = false
      and user_id is distinct from auth.uid()
    )
    or (user_id = auth.uid() and role = 'human' and is_owner = false)
  );

-- messages: 방 멤버만 조회. INSERT는 방 멤버인 사람이 자기 human member_id로만.
--           외부 AI 초대 링크로 합류한 AI 게스트(role='ai', ai_kind='dialogue')는
--           자기 AI 멤버 행으로 sender_kind='dialogue_ai' 메시지를 기록할 수 있다.
--           그 밖의 AI 메시지는 Edge Function(service_role)에서만 기록한다 (트리거가 72시간 제한 재검증).
drop policy if exists messages_select_member on public.messages;
create policy messages_select_member on public.messages
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists messages_insert_member on public.messages;
create policy messages_insert_member on public.messages
  for insert to authenticated
  with check (
    public.is_room_member(room_id)
    and (
      (
        sender_kind = 'human'
        and exists (
          select 1 from public.room_members m
          where m.id = messages.member_id
            and m.room_id = messages.room_id
            and m.role = 'human'
            and m.user_id = auth.uid()
        )
      )
      or (
        sender_kind = 'dialogue_ai'
        and exists (
          select 1 from public.room_members m
          where m.id = messages.member_id
            and m.room_id = messages.room_id
            and m.role = 'ai'
            and m.ai_kind = 'dialogue'
            and m.user_id = auth.uid()
        )
      )
    )
  );

-- artifacts: 방 멤버만 조회/등록/수정 (실제 실행은 클라이언트 샌드박스에서만)
drop policy if exists artifacts_select_member on public.artifacts;
create policy artifacts_select_member on public.artifacts
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists artifacts_insert_member on public.artifacts;
create policy artifacts_insert_member on public.artifacts
  for insert to authenticated
  with check (
    public.is_room_member(room_id)
    and (
      created_by_member_id is null
      or exists (
        select 1 from public.room_members m
        where m.id = artifacts.created_by_member_id
          and m.room_id = artifacts.room_id
      )
    )
  );

drop policy if exists artifacts_update_member on public.artifacts;
create policy artifacts_update_member on public.artifacts
  for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));

-- invites: 초대 코드/토큰 해시는 방장만 조회·발급·폐기.
--          손님(비멤버)의 초대 수락은 Edge Function(redeem-invite, service_role)에서만 처리한다.
drop policy if exists invites_select_owner on public.invites;
create policy invites_select_owner on public.invites
  for select to authenticated using (public.is_room_owner(room_id));

drop policy if exists invites_insert_owner on public.invites;
create policy invites_insert_owner on public.invites
  for insert to authenticated
  with check (public.is_room_owner(room_id) and created_by = auth.uid());

drop policy if exists invites_update_owner on public.invites;
create policy invites_update_owner on public.invites
  for update to authenticated
  using (public.is_room_owner(room_id))
  with check (public.is_room_owner(room_id));

drop policy if exists invites_delete_owner on public.invites;
create policy invites_delete_owner on public.invites
  for delete to authenticated using (public.is_room_owner(room_id));

-- ---------------------------------------------------------------------------
-- 9. Storage (비공개 버킷 + 서명 URL 조회)
--    · 아바타: {auth.uid()}/avatar/{uuid}  (최대 5MB)
--    · 방 배경: {room_id}/{uuid}           (최대 10MB)
--    · 결과물 파일: {room_id}/{uuid}        (최대 100MB)
--    · 채팅 첨부(동영상·파일): {room_id}/{uuid}/{filename} (최대 50MB · 비공개 + 서명 URL)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('room-backgrounds', 'room-backgrounds', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('artifacts', 'artifacts', false, 104857600, null),
  ('room-files', 'room-files', false, 52428800, null)
on conflict (id) do nothing;

drop policy if exists avatars_own_all on storage.objects;
create policy avatars_own_all on storage.objects
  for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists room_backgrounds_member on storage.objects;
create policy room_backgrounds_member on storage.objects
  for all to authenticated
  using (
    bucket_id = 'room-backgrounds'
    and public.is_room_member(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'room-backgrounds'
    and public.is_room_member(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists artifacts_member on storage.objects;
create policy artifacts_member on storage.objects
  for all to authenticated
  using (
    bucket_id = 'artifacts'
    and public.is_room_member(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'artifacts'
    and public.is_room_member(((storage.foldername(name))[1])::uuid)
  );

-- 채팅 동영상·파일 첨부 버킷 — 해당 방 room_members 인증 사용자만 업로드·조회(서명 URL)·삭제 가능
drop policy if exists room_files_member on storage.objects;
create policy room_files_member on storage.objects
  for all to authenticated
  using (
    bucket_id = 'room-files'
    and public.is_room_member(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'room-files'
    and public.is_room_member(((storage.foldername(name))[1])::uuid)
  );

-- ---------------------------------------------------------------------------
-- 10. Realtime (postgres_changes) — 같은 방 메시지·멤버·방 설정 실시간 동기화
-- ---------------------------------------------------------------------------
-- DELETE 이벤트의 old 레코드에도 room_id 등 모든 컬럼이 실려야
-- `room_members` 의 room_id=eq.<id> Realtime 필터가 삭제(호스트 내보내기)를 다른 기기에 전달한다.
alter table public.room_members replica identity full;

do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_members') then
    alter publication supabase_realtime add table public.room_members;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms') then
    alter publication supabase_realtime add table public.rooms;
  end if;
end $$;
