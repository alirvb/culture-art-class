-- Culture and Art Class ("نگارخانه و کارگاه هنر") — Safe Idempotent Upgrade v2
-- Run this file in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Preserves 100% of existing assignments, submissions, and settings data.

-- 1. Enable pgcrypto for secure SHA-256 hashing & CSPRNG tokens
create extension if not exists pgcrypto;

-- 2. Non-destructive schema extensions on assignments & submissions
alter table public.assignments
  add column if not exists reference_image_url text default '',
  add column if not exists teacher_tips text default '',
  add column if not exists color_palette text[] not null default '{}'::text[];

alter table public.submissions
  add column if not exists art_badges text[] not null default '{}'::text[],
  add column if not exists frame_style text not null default 'بدون قاب';

-- Allow teacher-managed custom class names beyond ('الف', 'ب', 'ج') while keeping existing data valid
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.submissions'::regclass
    and contype = 'c'
    and conname <> 'submissions_class_name_nonempty'
    and pg_get_constraintdef(oid) ilike '%class_name%';
  if c_name is not null then
    execute format('alter table public.submissions drop constraint %I', c_name);
  end if;
exception when undefined_table then
  null;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.submissions'::regclass
      and conname = 'submissions_class_name_nonempty'
  ) then
    alter table public.submissions
      add constraint submissions_class_name_nonempty check (char_length(trim(class_name)) > 0);
  end if;
end $$;

-- 3. Class rosters table for teacher-managed classes and student lists
create table if not exists public.class_rosters (
  id uuid primary key default gen_random_uuid(),
  grade int not null check (grade in (7, 8, 9)),
  class_name text not null check (char_length(trim(class_name)) > 0),
  students text[] not null default '{}'::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (grade, class_name)
);

-- Seed default classes ('الف', 'ب', 'ج') for grades 7, 8, 9
insert into public.class_rosters (grade, class_name, students)
values
  (7, 'الف', '{}'::text[]),
  (7, 'ب', '{}'::text[]),
  (7, 'ج', '{}'::text[]),
  (8, 'الف', '{}'::text[]),
  (8, 'ب', '{}'::text[]),
  (8, 'ج', '{}'::text[]),
  (9, 'الف', '{}'::text[]),
  (9, 'ب', '{}'::text[]),
  (9, 'ج', '{}'::text[])
on conflict (grade, class_name) do nothing;

alter table public.class_rosters enable row level security;
drop policy if exists "public read rosters" on public.class_rosters;
create policy "public read rosters" on public.class_rosters for select using (true);
drop policy if exists "public write rosters" on public.class_rosters;
create policy "public write rosters" on public.class_rosters for all using (true);

-- 4. Storage update & delete policies for clean artwork replacement and permanent deletion
drop policy if exists "public update artwork" on storage.objects;
create policy "public update artwork" on storage.objects
  for update using (bucket_id = 'artwork') with check (bucket_id = 'artwork');

drop policy if exists "public delete artwork" on storage.objects;
create policy "public delete artwork" on storage.objects
  for delete using (bucket_id = 'artwork');

-- 5. Server-side teacher credentials & brute-force protection tables
create table if not exists public.teacher_credentials (
  id int primary key default 1,
  password_hash text,
  recovery_code_hash text,
  last_login_at timestamptz,
  session_token_hash text,
  session_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.teacher_credentials (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.teacher_auth_attempts (
  id int primary key default 1,
  failed_count int not null default 0,
  locked_until timestamptz,
  last_failed_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.teacher_auth_attempts (id, failed_count)
values (1, 0)
on conflict (id) do nothing;

-- Migrate any existing password hash out of public.settings into protected teacher_credentials
do $$
declare
  v_existing_hash text;
begin
  select teacher_password_hash into v_existing_hash
  from public.settings
  where id = 1;

  if v_existing_hash is not null and length(trim(v_existing_hash)) > 0 then
    update public.teacher_credentials
    set password_hash = coalesce(password_hash, v_existing_hash),
        updated_at = now()
    where id = 1;

    update public.settings
    set teacher_password_hash = null,
        updated_at = now()
    where id = 1;
  end if;
end $$;

-- 6. Tighten RLS and privileges so hashes & auth attempts cannot be read/modified from browser console
alter table public.teacher_credentials enable row level security;
revoke all on public.teacher_credentials from anon, authenticated;
drop policy if exists "deny all teacher_credentials" on public.teacher_credentials;

alter table public.teacher_auth_attempts enable row level security;
revoke all on public.teacher_auth_attempts from anon, authenticated;
drop policy if exists "deny all teacher_auth_attempts" on public.teacher_auth_attempts;

-- Tighten public.settings: allow anon to read ONLY non-sensitive columns (never teacher_password_hash),
-- and block anonymous direct writes (site_texts updates go through save_site_texts RPC).
drop policy if exists "public write" on public.settings;
drop policy if exists "public read" on public.settings;
create policy "public read" on public.settings for select using (true);

revoke all on public.settings from anon, authenticated;
grant select (id, site_texts, updated_at) on public.settings to anon, authenticated;

-- 7. Internal helper to generate an unambiguous 8-character recovery code
create or replace function public._generate_recovery_code()
returns text
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := gen_random_bytes(8);
  v_code text := '';
  i int;
begin
  for i in 0..7 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end;
$$;

revoke all on function public._generate_recovery_code() from public, anon, authenticated;

-- 8. Public RPC: Get non-sensitive teacher auth status (no hashes exposed)
create or replace function public.get_teacher_auth_status()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_cred public.teacher_credentials%rowtype;
  v_att public.teacher_auth_attempts%rowtype;
  v_locked_until timestamptz;
  v_remaining int;
begin
  select * into v_cred from public.teacher_credentials where id = 1;
  select * into v_att from public.teacher_auth_attempts where id = 1;

  if v_att.locked_until is not null and v_att.locked_until > now() then
    v_locked_until := v_att.locked_until;
    v_remaining := 0;
  elsif v_att.locked_until is not null and v_att.locked_until <= now() then
    v_locked_until := null;
    v_remaining := 4;
  else
    v_locked_until := null;
    v_remaining := greatest(0, 4 - coalesce(v_att.failed_count, 0));
  end if;

  return jsonb_build_object(
    'has_password', v_cred.password_hash is not null and length(v_cred.password_hash) > 0,
    'has_recovery_code', v_cred.recovery_code_hash is not null and length(v_cred.recovery_code_hash) > 0,
    'locked_until', v_locked_until,
    'attempts_remaining', v_remaining,
    'last_login_at', v_cred.last_login_at
  );
end;
$$;

-- 9. Public RPC: First-time password setup (only succeeds when no password is set yet)
create or replace function public.setup_teacher_password(new_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_cred public.teacher_credentials%rowtype;
  v_hash text;
  v_recovery text;
  v_recovery_hash text;
  v_session_token text;
  v_session_hash text;
  v_now timestamptz := now();
begin
  if length(trim(coalesce(new_password, ''))) < 4 then
    return jsonb_build_object('success', false, 'error', 'password_too_short');
  end if;

  select * into v_cred from public.teacher_credentials where id = 1 for update;
  if v_cred.password_hash is not null and length(v_cred.password_hash) > 0 then
    return jsonb_build_object('success', false, 'error', 'already_configured');
  end if;

  v_hash := encode(digest(convert_to(new_password, 'UTF8'), 'sha256'), 'hex');
  v_recovery := public._generate_recovery_code();
  v_recovery_hash := encode(digest(convert_to(v_recovery, 'UTF8'), 'sha256'), 'hex');
  v_session_token := encode(gen_random_bytes(32), 'hex');
  v_session_hash := encode(digest(convert_to(v_session_token, 'UTF8'), 'sha256'), 'hex');

  update public.teacher_credentials
  set password_hash = v_hash,
      recovery_code_hash = v_recovery_hash,
      last_login_at = v_now,
      session_token_hash = v_session_hash,
      session_expires_at = v_now + interval '12 hours',
      updated_at = v_now
  where id = 1;

  update public.teacher_auth_attempts
  set failed_count = 0,
      locked_until = null,
      updated_at = v_now
  where id = 1;

  return jsonb_build_object(
    'success', true,
    'recovery_code', v_recovery,
    'last_login_at', v_now,
    'previous_login_at', null,
    'session_token', v_session_token
  );
end;
$$;

-- 10. Public RPC: Verify teacher login with persistent 4-attempt / 10-minute brute-force lockout
create or replace function public.verify_teacher_login(input_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_cred public.teacher_credentials%rowtype;
  v_att public.teacher_auth_attempts%rowtype;
  v_input_hash text;
  v_failed int;
  v_locked_until timestamptz;
  v_remaining int;
  v_now timestamptz := now();
  v_prev_login timestamptz;
  v_session_token text;
  v_session_hash text;
begin
  select * into v_att from public.teacher_auth_attempts where id = 1 for update;
  select * into v_cred from public.teacher_credentials where id = 1 for update;

  if v_att.locked_until is not null and v_att.locked_until > v_now then
    return jsonb_build_object(
      'success', false,
      'locked_until', v_att.locked_until,
      'attempts_remaining', 0,
      'last_login_at', v_cred.last_login_at
    );
  end if;

  v_failed := coalesce(v_att.failed_count, 0);
  if v_att.locked_until is not null and v_att.locked_until <= v_now then
    v_failed := 0;
    update public.teacher_auth_attempts
    set failed_count = 0, locked_until = null, updated_at = v_now
    where id = 1;
  end if;

  if v_cred.password_hash is null or length(v_cred.password_hash) = 0 then
    return jsonb_build_object(
      'success', false,
      'locked_until', null,
      'attempts_remaining', 4,
      'last_login_at', null,
      'error', 'not_configured'
    );
  end if;

  v_input_hash := encode(digest(convert_to(coalesce(input_password, ''), 'UTF8'), 'sha256'), 'hex');

  if v_input_hash = v_cred.password_hash then
    v_prev_login := v_cred.last_login_at;
    v_session_token := encode(gen_random_bytes(32), 'hex');
    v_session_hash := encode(digest(convert_to(v_session_token, 'UTF8'), 'sha256'), 'hex');

    update public.teacher_auth_attempts
    set failed_count = 0,
        locked_until = null,
        updated_at = v_now
    where id = 1;

    update public.teacher_credentials
    set last_login_at = v_now,
        session_token_hash = v_session_hash,
        session_expires_at = v_now + interval '12 hours',
        updated_at = v_now
    where id = 1;

    return jsonb_build_object(
      'success', true,
      'locked_until', null,
      'attempts_remaining', 4,
      'last_login_at', v_now,
      'previous_login_at', v_prev_login,
      'session_token', v_session_token,
      'has_recovery_code', v_cred.recovery_code_hash is not null
    );
  end if;

  v_failed := v_failed + 1;
  if v_failed >= 4 then
    v_locked_until := v_now + interval '10 minutes';
    v_remaining := 0;
  else
    v_locked_until := null;
    v_remaining := 4 - v_failed;
  end if;

  update public.teacher_auth_attempts
  set failed_count = v_failed,
      locked_until = v_locked_until,
      last_failed_at = v_now,
      updated_at = v_now
  where id = 1;

  return jsonb_build_object(
    'success', false,
    'locked_until', v_locked_until,
    'attempts_remaining', v_remaining,
    'last_login_at', v_cred.last_login_at
  );
end;
$$;

-- 11. Public RPC: Change teacher password (verifies current password + respects lockout)
create or replace function public.change_teacher_password(current_password text, new_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_cred public.teacher_credentials%rowtype;
  v_att public.teacher_auth_attempts%rowtype;
  v_cur_hash text;
  v_new_hash text;
  v_failed int;
  v_locked_until timestamptz;
  v_remaining int;
  v_now timestamptz := now();
begin
  if length(trim(coalesce(new_password, ''))) < 4 then
    return jsonb_build_object('success', false, 'error', 'password_too_short');
  end if;

  select * into v_att from public.teacher_auth_attempts where id = 1 for update;
  select * into v_cred from public.teacher_credentials where id = 1 for update;

  if v_att.locked_until is not null and v_att.locked_until > v_now then
    return jsonb_build_object(
      'success', false,
      'error', 'locked',
      'locked_until', v_att.locked_until,
      'attempts_remaining', 0
    );
  end if;

  v_failed := coalesce(v_att.failed_count, 0);
  if v_att.locked_until is not null and v_att.locked_until <= v_now then
    v_failed := 0;
  end if;

  v_cur_hash := encode(digest(convert_to(coalesce(current_password, ''), 'UTF8'), 'sha256'), 'hex');
  if v_cred.password_hash is null or v_cur_hash <> v_cred.password_hash then
    v_failed := v_failed + 1;
    if v_failed >= 4 then
      v_locked_until := v_now + interval '10 minutes';
      v_remaining := 0;
    else
      v_locked_until := null;
      v_remaining := 4 - v_failed;
    end if;

    update public.teacher_auth_attempts
    set failed_count = v_failed,
        locked_until = v_locked_until,
        last_failed_at = v_now,
        updated_at = v_now
    where id = 1;

    return jsonb_build_object(
      'success', false,
      'error', 'invalid_current_password',
      'locked_until', v_locked_until,
      'attempts_remaining', v_remaining
    );
  end if;

  v_new_hash := encode(digest(convert_to(new_password, 'UTF8'), 'sha256'), 'hex');

  update public.teacher_credentials
  set password_hash = v_new_hash,
      updated_at = v_now
  where id = 1;

  update public.teacher_auth_attempts
  set failed_count = 0,
      locked_until = null,
      updated_at = v_now
  where id = 1;

  return jsonb_build_object('success', true);
end;
$$;

-- 12. Public RPC: Generate or rotate 8-character emergency recovery code
create or replace function public.generate_teacher_recovery_code(current_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_cred public.teacher_credentials%rowtype;
  v_att public.teacher_auth_attempts%rowtype;
  v_cur_hash text;
  v_recovery text;
  v_recovery_hash text;
  v_failed int;
  v_locked_until timestamptz;
  v_remaining int;
  v_now timestamptz := now();
begin
  select * into v_att from public.teacher_auth_attempts where id = 1 for update;
  select * into v_cred from public.teacher_credentials where id = 1 for update;

  if v_att.locked_until is not null and v_att.locked_until > v_now then
    return jsonb_build_object(
      'success', false,
      'error', 'locked',
      'locked_until', v_att.locked_until,
      'attempts_remaining', 0
    );
  end if;

  v_failed := coalesce(v_att.failed_count, 0);
  if v_att.locked_until is not null and v_att.locked_until <= v_now then
    v_failed := 0;
  end if;

  v_cur_hash := encode(digest(convert_to(coalesce(current_password, ''), 'UTF8'), 'sha256'), 'hex');
  if v_cred.password_hash is null or v_cur_hash <> v_cred.password_hash then
    v_failed := v_failed + 1;
    if v_failed >= 4 then
      v_locked_until := v_now + interval '10 minutes';
      v_remaining := 0;
    else
      v_locked_until := null;
      v_remaining := 4 - v_failed;
    end if;

    update public.teacher_auth_attempts
    set failed_count = v_failed,
        locked_until = v_locked_until,
        last_failed_at = v_now,
        updated_at = v_now
    where id = 1;

    return jsonb_build_object(
      'success', false,
      'error', 'invalid_password',
      'locked_until', v_locked_until,
      'attempts_remaining', v_remaining
    );
  end if;

  v_recovery := public._generate_recovery_code();
  v_recovery_hash := encode(digest(convert_to(v_recovery, 'UTF8'), 'sha256'), 'hex');

  update public.teacher_credentials
  set recovery_code_hash = v_recovery_hash,
      updated_at = v_now
  where id = 1;

  update public.teacher_auth_attempts
  set failed_count = 0,
      locked_until = null,
      updated_at = v_now
  where id = 1;

  return jsonb_build_object('success', true, 'recovery_code', v_recovery);
end;
$$;

-- 13. Public RPC: Recover teacher password via 8-char recovery code and rotate the recovery code
create or replace function public.recover_teacher_password(recovery_code text, new_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_cred public.teacher_credentials%rowtype;
  v_att public.teacher_auth_attempts%rowtype;
  v_clean_code text;
  v_code_hash text;
  v_new_pw_hash text;
  v_next_recovery text;
  v_next_recovery_hash text;
  v_session_token text;
  v_session_hash text;
  v_failed int;
  v_locked_until timestamptz;
  v_remaining int;
  v_now timestamptz := now();
begin
  if length(trim(coalesce(new_password, ''))) < 4 then
    return jsonb_build_object('success', false, 'error', 'password_too_short');
  end if;

  select * into v_att from public.teacher_auth_attempts where id = 1 for update;
  select * into v_cred from public.teacher_credentials where id = 1 for update;

  if v_att.locked_until is not null and v_att.locked_until > v_now then
    return jsonb_build_object(
      'success', false,
      'error', 'locked',
      'locked_until', v_att.locked_until,
      'attempts_remaining', 0
    );
  end if;

  if v_cred.recovery_code_hash is null or length(v_cred.recovery_code_hash) = 0 then
    return jsonb_build_object('success', false, 'error', 'no_recovery_code');
  end if;

  v_failed := coalesce(v_att.failed_count, 0);
  if v_att.locked_until is not null and v_att.locked_until <= v_now then
    v_failed := 0;
  end if;

  v_clean_code := upper(regexp_replace(coalesce(recovery_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_code_hash := encode(digest(convert_to(v_clean_code, 'UTF8'), 'sha256'), 'hex');

  if v_code_hash <> v_cred.recovery_code_hash then
    v_failed := v_failed + 1;
    if v_failed >= 4 then
      v_locked_until := v_now + interval '10 minutes';
      v_remaining := 0;
    else
      v_locked_until := null;
      v_remaining := 4 - v_failed;
    end if;

    update public.teacher_auth_attempts
    set failed_count = v_failed,
        locked_until = v_locked_until,
        last_failed_at = v_now,
        updated_at = v_now
    where id = 1;

    return jsonb_build_object(
      'success', false,
      'error', 'invalid_recovery_code',
      'locked_until', v_locked_until,
      'attempts_remaining', v_remaining
    );
  end if;

  v_new_pw_hash := encode(digest(convert_to(new_password, 'UTF8'), 'sha256'), 'hex');
  v_next_recovery := public._generate_recovery_code();
  v_next_recovery_hash := encode(digest(convert_to(v_next_recovery, 'UTF8'), 'sha256'), 'hex');
  v_session_token := encode(gen_random_bytes(32), 'hex');
  v_session_hash := encode(digest(convert_to(v_session_token, 'UTF8'), 'sha256'), 'hex');

  update public.teacher_credentials
  set password_hash = v_new_pw_hash,
      recovery_code_hash = v_next_recovery_hash,
      last_login_at = v_now,
      session_token_hash = v_session_hash,
      session_expires_at = v_now + interval '12 hours',
      updated_at = v_now
  where id = 1;

  update public.teacher_auth_attempts
  set failed_count = 0,
      locked_until = null,
      updated_at = v_now
  where id = 1;

  return jsonb_build_object(
    'success', true,
    'recovery_code', v_next_recovery,
    'last_login_at', v_now,
    'session_token', v_session_token
  );
end;
$$;

-- 14. Public RPC: Save site texts (requires active teacher session token)
create or replace function public.save_site_texts(session_token text, new_texts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_cred public.teacher_credentials%rowtype;
  v_token_hash text;
  v_now timestamptz := now();
begin
  select * into v_cred from public.teacher_credentials where id = 1;
  v_token_hash := encode(digest(convert_to(coalesce(session_token, ''), 'UTF8'), 'sha256'), 'hex');

  if v_cred.session_token_hash is null
     or v_cred.session_expires_at is null
     or v_cred.session_expires_at <= v_now
     or v_token_hash <> v_cred.session_token_hash then
    return jsonb_build_object('success', false, 'error', 'unauthorized');
  end if;

  insert into public.settings (id, site_texts, updated_at)
  values (1, coalesce(new_texts, '{}'::jsonb), v_now)
  on conflict (id) do update
    set site_texts = coalesce(new_texts, '{}'::jsonb),
        updated_at = v_now;

  return jsonb_build_object('success', true);
end;
$$;

-- 15. Public RPC: Revoke teacher session on immediate lock / logout
create or replace function public.revoke_teacher_session(session_token text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_token_hash text;
begin
  v_token_hash := encode(digest(convert_to(coalesce(session_token, ''), 'UTF8'), 'sha256'), 'hex');
  update public.teacher_credentials
  set session_token_hash = null,
      session_expires_at = null
  where id = 1 and session_token_hash = v_token_hash;
end;
$$;

-- 16. Public RPC: Student re-upload artwork before grading (only when status is ungraded)
create or replace function public.replace_submission_artwork(
  p_tracking_code text,
  p_file_url text,
  p_file_name text,
  p_file_mime text,
  p_frame_style text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_sub public.submissions%rowtype;
  v_code text := upper(trim(coalesce(p_tracking_code, '')));
begin
  select * into v_sub
  from public.submissions
  where tracking_code = v_code and archived = false
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;

  if v_sub.status <> 'بررسی نشده' then
    return jsonb_build_object('success', false, 'error', 'already_reviewed');
  end if;

  update public.submissions
  set file_url = p_file_url,
      file_name = p_file_name,
      file_mime = p_file_mime,
      frame_style = coalesce(nullif(trim(p_frame_style), ''), frame_style)
  where id = v_sub.id
  returning * into v_sub;

  return jsonb_build_object('success', true, 'submission', to_jsonb(v_sub));
end;
$$;

-- Grant execute permissions on public RPCs to anon and authenticated roles
grant execute on function public.get_teacher_auth_status() to anon, authenticated;
grant execute on function public.setup_teacher_password(text) to anon, authenticated;
grant execute on function public.verify_teacher_login(text) to anon, authenticated;
grant execute on function public.change_teacher_password(text, text) to anon, authenticated;
grant execute on function public.generate_teacher_recovery_code(text) to anon, authenticated;
grant execute on function public.recover_teacher_password(text, text) to anon, authenticated;
grant execute on function public.save_site_texts(text, jsonb) to anon, authenticated;
grant execute on function public.revoke_teacher_session(text) to anon, authenticated;
grant execute on function public.replace_submission_artwork(text, text, text, text, text) to anon, authenticated;
