-- O1DR 公開機能の表と関数。Supabase の SQL エディタか migration で1回流す（流しなおしても壊れない）
-- 表は直接さわれないようにして、下の関数だけを入口にする。
-- 変更・削除には、公開したときにブラウザが作る鍵（p_key）が要る。サーバーにはハッシュだけを置く

create table if not exists public.o1dr_routines (
  id text primary key,
  key_hash text not null,
  ip_hash text not null,
  status text not null default 'draft' check (status in ('draft','live','hidden','deleted')),
  visibility text not null default 'link' check (visibility in ('public','link')),
  data jsonb,
  upload_until timestamptz,          -- この時刻までだけ写真を送れる
  created_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists o1dr_routines_list on public.o1dr_routines (published_at desc) where status = 'live' and visibility = 'public';
create index if not exists o1dr_routines_ip on public.o1dr_routines (ip_hash, created_at);
create table if not exists public.o1dr_reports (
  routine_id text not null references public.o1dr_routines(id) on delete cascade,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  primary key (routine_id, ip_hash)
);
-- IP をハッシュにするときの塩。IP そのものは残さない
create table if not exists public.o1dr_salt (one boolean primary key default true check (one), salt text not null);
insert into public.o1dr_salt (salt) values (gen_random_uuid()::text || gen_random_uuid()::text) on conflict do nothing;

alter table public.o1dr_routines enable row level security;
alter table public.o1dr_reports enable row level security;
alter table public.o1dr_salt enable row level security;
revoke all on public.o1dr_routines, public.o1dr_reports, public.o1dr_salt from public, anon, authenticated;

create or replace function public.o1dr_hash(p text) returns text
language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

create or replace function public.o1dr_ip() returns text
language plpgsql stable security definer set search_path = '' as $$
declare h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
begin
  return public.o1dr_hash((select salt from public.o1dr_salt) ||
    coalesce(h->>'cf-connecting-ip', split_part(h->>'x-forwarded-for', ',', 1), 'none'));
end $$;

-- 公開・更新のはじまり。写真を送れる時間を10分だけ開ける
create or replace function public.o1dr_begin(p_key text, p_id text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_id text; v_ip text := public.o1dr_ip();
begin
  if p_key is null or length(p_key) not between 20 and 80 then raise exception 'o1dr:bad'; end if;
  -- ほかのサイトと同じ置き場を使うので、全体の枚数にも上限をつける
  if (select count(*) from storage.objects where bucket_id = 'o1dr') >= 2500 then raise exception 'o1dr:full'; end if;
  if p_id is not null then
    update public.o1dr_routines set upload_until = now() + interval '10 minutes'
      where id = p_id and key_hash = public.o1dr_hash(p_key) and status in ('draft','live') returning id into v_id;
    if v_id is null then raise exception 'o1dr:key'; end if;
    return v_id;
  end if;
  perform pg_advisory_xact_lock(hashtext('o1dr' || v_ip));
  if (select count(*) from public.o1dr_routines where ip_hash = v_ip and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'o1dr:rate';
  end if;
  v_id := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.o1dr_routines (id, key_hash, ip_hash, upload_until)
    values (v_id, public.o1dr_hash(p_key), v_ip, now() + interval '10 minutes');
  return v_id;
end $$;

-- 内容を確定して公開する。決まった形の項目だけを取り出して保存する
create or replace function public.o1dr_publish(p_id text, p_key text, p_data jsonb, p_visibility text) returns void
language plpgsql security definer set search_path = '' as $$
declare s jsonb; v_steps jsonb := '[]'; v_id text;
begin
  if p_data is null or p_visibility is null or p_visibility not in ('public','link') or length(p_data::text) > 40000
    or jsonb_typeof(p_data->'steps') is distinct from 'array' or jsonb_array_length(p_data->'steps') not between 1 and 24
    or length(coalesce(p_data->>'title','')) > 30 or length(coalesce(p_data->>'author','')) > 20
    or coalesce(p_data->>'date','') !~ '^(\d{4}-\d\d-\d\d)?$'
    or coalesce(p_data->>'style','') !~ '^[a-z]{1,12}$' or coalesce(p_data->>'size','') !~ '^[a-z]{1,12}$'
    or coalesce(p_data->>'music','') !~ '^[a-z]{1,12}$' or coalesce(p_data->>'dayStart','') !~ '^[0-6]$'
  then raise exception 'o1dr:bad'; end if;
  for s in select * from jsonb_array_elements(p_data->'steps') loop
    if coalesce(s->>'min','') !~ '^\d{1,4}$' or (s->>'min')::int > 1439
      or length(coalesce(s->>'title','')) > 30 or length(coalesce(s->>'memo','')) > 140
      or coalesce(s->>'sec','') !~ '^\d{1,2}$' or (s->>'sec')::int > 15
      or coalesce(s->>'focus','') !~ '^\d{1,3}$' or (s->>'focus')::int > 100
      or (s->>'photo' is not null and s->>'photo' !~ '^[0-9a-f]{12}\.jpg$')
    then raise exception 'o1dr:bad'; end if;
    v_steps := v_steps || jsonb_build_object('min', (s->>'min')::int, 'title', coalesce(s->>'title',''), 'memo', coalesce(s->>'memo',''),
      'sec', (s->>'sec')::int, 'focus', (s->>'focus')::int, 'photo', s->>'photo');
  end loop;
  update public.o1dr_routines set status = 'live', visibility = p_visibility, upload_until = null,
    published_at = coalesce(published_at, now()),
    data = jsonb_build_object('title', coalesce(p_data->>'title',''), 'author', coalesce(p_data->>'author',''), 'date', coalesce(p_data->>'date',''),
      'dayStart', (p_data->>'dayStart')::int, 'style', p_data->>'style', 'size', p_data->>'size', 'music', p_data->>'music', 'steps', v_steps)
    where id = p_id and key_hash = public.o1dr_hash(p_key) and status in ('draft','live') returning id into v_id;
  if v_id is null then raise exception 'o1dr:key'; end if;
end $$;

create or replace function public.o1dr_get(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$ select data from public.o1dr_routines where id = p_id and status = 'live' $$;

create or replace function public.o1dr_list(p_before timestamptz default null)
returns table (id text, title text, author text, mins int[], cover text, at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.data->>'title', r.data->>'author',
    array(select (e.v->>'min')::int from jsonb_array_elements(r.data->'steps') with ordinality e(v, n) order by e.n),
    (select e.v->>'photo' from jsonb_array_elements(r.data->'steps') with ordinality e(v, n) where e.v->>'photo' is not null order by e.n limit 1),
    r.published_at
  from public.o1dr_routines r
  where r.status = 'live' and r.visibility = 'public' and (p_before is null or r.published_at < p_before)
  order by r.published_at desc limit 24 $$;

create or replace function public.o1dr_delete(p_id text, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  update public.o1dr_routines set status = 'deleted', data = null, upload_until = null
    where id = p_id and key_hash = public.o1dr_hash(p_key) returning id into v_id;
  if v_id is null then raise exception 'o1dr:key'; end if;
end $$;

-- 3人から通報されたら自動でかくす。もどすときは status を 'live' にする
create or replace function public.o1dr_report(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.o1dr_routines where id = p_id and status = 'live') then return; end if;
  insert into public.o1dr_reports (routine_id, ip_hash) values (p_id, public.o1dr_ip()) on conflict do nothing;
  if (select count(*) from public.o1dr_reports where routine_id = p_id) >= 3 then
    update public.o1dr_routines set status = 'hidden' where id = p_id;
  end if;
end $$;

-- ---- 写真の置き場（1枚 600KB まで・JPEG のみ） ----
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('o1dr', 'o1dr', true, 614400, array['image/jpeg'])
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 送れるのは、受付時間中のルーティンのフォルダに50枚まで
create or replace function public.o1dr_can_upload(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name ~ '^[0-9a-f]{12}/[0-9a-f]{12}\.jpg$'
    and exists (select 1 from public.o1dr_routines where id = split_part(p_name, '/', 1) and upload_until > now() and status in ('draft','live'))
    and (select count(*) from storage.objects where bucket_id = 'o1dr' and name like split_part(p_name, '/', 1) || '/%') < 50 $$;
-- 消せるのは、もう使われていない写真だけ
create or replace function public.o1dr_is_unused(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.o1dr_routines r where r.id = split_part(p_name, '/', 1) and (r.status = 'deleted'
    or (r.status = 'live' and r.upload_until is null and not exists (
      select 1 from jsonb_array_elements(r.data->'steps') e where e->>'photo' = split_part(p_name, '/', 2))))) $$;

drop policy if exists o1dr_photo_insert on storage.objects;
create policy o1dr_photo_insert on storage.objects for insert to anon with check (bucket_id = 'o1dr' and public.o1dr_can_upload(name));
drop policy if exists o1dr_photo_select on storage.objects;
create policy o1dr_photo_select on storage.objects for select to anon using (bucket_id = 'o1dr' and public.o1dr_is_unused(name));
drop policy if exists o1dr_photo_delete on storage.objects;
create policy o1dr_photo_delete on storage.objects for delete to anon using (bucket_id = 'o1dr' and public.o1dr_is_unused(name));

revoke all on function public.o1dr_hash(text), public.o1dr_ip(), public.o1dr_begin(text, text), public.o1dr_publish(text, text, jsonb, text),
  public.o1dr_get(text), public.o1dr_list(timestamptz), public.o1dr_delete(text, text), public.o1dr_report(text),
  public.o1dr_can_upload(text), public.o1dr_is_unused(text) from public, anon, authenticated;
grant execute on function public.o1dr_begin(text, text), public.o1dr_publish(text, text, jsonb, text), public.o1dr_get(text),
  public.o1dr_list(timestamptz), public.o1dr_delete(text, text), public.o1dr_report(text),
  public.o1dr_can_upload(text), public.o1dr_is_unused(text) to anon;
