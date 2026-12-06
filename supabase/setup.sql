-- Run once in Supabase: SQL Editor → New query → paste → Run. Then set your team code (bottom).
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.app_secret (id int primary key check (id = 1), code_hash text not null);
create table if not exists public.docs (
  id text primary key,
  kind text not null check (kind in ('quote', 'company', 'template', 'client', 'product')),
  data jsonb not null,
  deleted boolean not null default false,
  rev bigint not null
);
create index if not exists docs_rev_idx on public.docs (rev);
create sequence if not exists public.docs_rev_seq;

-- No direct table access for the app: everything goes through sync_docs, which checks the team code.
alter table public.app_secret enable row level security;
alter table public.docs enable row level security;
revoke all on public.app_secret, public.docs from anon, authenticated;
revoke all on sequence public.docs_rev_seq from anon, authenticated;

create or replace function public.sync_docs(p_code text, p_since bigint, p_changes jsonb)
returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  c jsonb;
  cur public.docs%rowtype;
  new_rev bigint;
  accepted jsonb := '[]';
  conflicts text[] := '{}';
  result jsonb;
begin
  if not exists (select 1 from app_secret where code_hash = crypt(p_code, code_hash)) then
    perform pg_sleep(1);  -- slows down guessing
    raise exception 'Wrong team code' using errcode = '28000';
  end if;
  if jsonb_array_length(p_changes) > 50 then raise exception 'Too many changes at once'; end if;
  perform pg_advisory_xact_lock(727001);  -- one sync at a time, so revision numbers are never skipped

  for c in select * from jsonb_array_elements(p_changes) loop
    if length(c->>'id') > 200 or octet_length((c->'data')::text) > 1500000 then
      raise exception 'Record too large';
    end if;
    select * into cur from docs where id = c->>'id';
    if found and cur.data = c->'data' and cur.deleted = (c->>'deleted')::boolean then
      accepted := accepted || jsonb_build_object('id', cur.id, 'rev', cur.rev);  -- repeat of an earlier upload
    elsif not found or cur.rev = (c->>'rev')::bigint
          or cur.kind in ('client', 'product') then  -- suggestion lists: latest wins
      new_rev := nextval('docs_rev_seq');
      insert into docs (id, kind, data, deleted, rev)
      values (c->>'id', c->>'kind', c->'data', (c->>'deleted')::boolean, new_rev)
      on conflict (id) do update set data = excluded.data, deleted = excluded.deleted, rev = excluded.rev;
      accepted := accepted || jsonb_build_object('id', c->>'id', 'rev', new_rev);
    else
      conflicts := conflicts || (c->>'id');
    end if;
  end loop;

  select jsonb_build_object(
    'accepted', accepted,
    'conflicts', to_jsonb(conflicts),
    'docs', coalesce(jsonb_agg(to_jsonb(d) order by d.rev), '[]'::jsonb),
    'cursor', coalesce(max(d.rev), p_since)
  ) into result
  from docs d where d.rev > p_since or d.id = any (conflicts);
  return result;
end $$;

revoke all on function public.sync_docs(text, bigint, jsonb) from public;
grant execute on function public.sync_docs(text, bigint, jsonb) to anon;

-- SET YOUR TEAM CODE: replace the text below with a long private phrase (12+ characters), then run
-- just these two lines. Do not save your real code in this file.
-- insert into public.app_secret values (1, extensions.crypt('REPLACE-WITH-YOUR-TEAM-CODE', extensions.gen_salt('bf', 10)))
--   on conflict (id) do update set code_hash = excluded.code_hash;
