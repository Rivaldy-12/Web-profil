create sequence if not exists public.ppdb_2027_registration_seq;

create table if not exists public.ppdb_registrations (
  id uuid primary key default gen_random_uuid(),
  registration_number text not null unique default (
    'PPDB-2027-' || lpad(nextval('public.ppdb_2027_registration_seq')::text, 5, '0')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'Dalam Proses'
    check (status in ('Dalam Proses', 'Diterima', 'Ditolak')),
  reviewer_name text not null default '',
  admin_notes text not null default '',
  applicant jsonb not null,
  parents jsonb not null,
  additional jsonb not null,
  documents jsonb not null,
  declaration boolean not null check (declaration),
  privacy_consent boolean not null check (privacy_consent)
);

alter table public.ppdb_registrations
  add column if not exists reviewer_name text not null default '';

create index if not exists ppdb_registrations_created_at_idx
  on public.ppdb_registrations (created_at desc);
create index if not exists ppdb_registrations_status_idx
  on public.ppdb_registrations (status);

alter table public.ppdb_registrations enable row level security;
revoke all on public.ppdb_registrations from anon, authenticated;
grant all on public.ppdb_registrations to service_role;
grant usage, select on sequence public.ppdb_2027_registration_seq to service_role;

create table if not exists public.ppdb_rate_limits (
  ip_hash text primary key,
  window_started_at timestamptz not null,
  attempts integer not null,
  last_seen_at timestamptz not null
);

alter table public.ppdb_rate_limits enable row level security;
revoke all on public.ppdb_rate_limits from anon, authenticated;
grant all on public.ppdb_rate_limits to service_role;

create or replace function public.consume_ppdb_rate_limit(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_count integer;
begin
  delete from public.ppdb_rate_limits
  where last_seen_at < now() - interval '24 hours';

  insert into public.ppdb_rate_limits (ip_hash, window_started_at, attempts, last_seen_at)
  values (p_ip_hash, now(), 1, now())
  on conflict (ip_hash) do update
  set window_started_at = case
        when public.ppdb_rate_limits.window_started_at < now() - interval '15 minutes' then now()
        else public.ppdb_rate_limits.window_started_at
      end,
      attempts = case
        when public.ppdb_rate_limits.window_started_at < now() - interval '15 minutes' then 1
        else public.ppdb_rate_limits.attempts + 1
      end,
      last_seen_at = now()
  returning attempts into request_count;

  return request_count <= 5;
end;
$$;

revoke all on function public.consume_ppdb_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_ppdb_rate_limit(text) to service_role;

create or replace function public.set_ppdb_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists ppdb_registrations_updated_at on public.ppdb_registrations;
create trigger ppdb_registrations_updated_at
before update on public.ppdb_registrations
for each row execute function public.set_ppdb_updated_at();
