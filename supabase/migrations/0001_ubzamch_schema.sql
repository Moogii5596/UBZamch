-- UBZamch: isolated tables (all objects prefixed ubzamch_). Touches nothing else.

-- ---------- ubzamch_reports: live driver pins ----------
create table public.ubzamch_reports (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('hot', 'crowded', 'traffic', 'pitstop')),
  title text not null check (char_length(title) between 1 and 80),
  note text check (note is null or char_length(note) <= 280),
  lat double precision not null check (lat between 47.4 and 48.3),
  lng double precision not null check (lng between 106.2 and 107.7),
  confirmations int not null default 1 check (confirmations >= 1),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 hours'
);

create index ubzamch_reports_expires_at_idx on public.ubzamch_reports (expires_at);

-- Pit stops (24h food / restroom) stay useful longer than demand or traffic pins.
create function public.ubzamch_reports_set_expiry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category = 'pitstop' and new.expires_at < now() + interval '3 hours' then
    new.expires_at := now() + interval '24 hours';
  end if;
  return new;
end;
$$;

create trigger ubzamch_reports_set_expiry
  before insert on public.ubzamch_reports
  for each row execute function public.ubzamch_reports_set_expiry();

alter table public.ubzamch_reports enable row level security;

-- Anonymous clients may only supply the content columns; id, confirmations,
-- created_at and expires_at always come from defaults / the trigger.
revoke all on public.ubzamch_reports from anon, authenticated;
grant select on public.ubzamch_reports to anon, authenticated;
grant insert (category, title, note, lat, lng) on public.ubzamch_reports to anon, authenticated;

create policy "ubzamch_reports: read active"
  on public.ubzamch_reports for select
  to anon, authenticated
  using (expires_at > now());

create policy "ubzamch_reports: anyone can report"
  on public.ubzamch_reports for insert
  to anon, authenticated
  with check (confirmations = 1 and expires_at <= now() + interval '25 hours');

-- 👍 confirm: +1 only, no open UPDATE access.
create function public.ubzamch_confirm_report(report_id uuid)
returns int
language sql
security definer
set search_path = ''
as $$
  update public.ubzamch_reports
     set confirmations = confirmations + 1
   where id = report_id
     and expires_at > now()
  returning confirmations;
$$;

revoke all on function public.ubzamch_confirm_report(uuid) from public;
grant execute on function public.ubzamch_confirm_report(uuid) to anon, authenticated;
revoke all on function public.ubzamch_reports_set_expiry() from public, anon, authenticated;

-- ---------- ubzamch_events: prepared for a live event feed ----------
create table public.ubzamch_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  venue text not null,
  lat double precision not null,
  lng double precision not null,
  crowd_estimate int,
  ends_at timestamptz not null,
  source text,
  is_demo boolean not null default true,
  created_at timestamptz not null default now()
);

create index ubzamch_events_ends_at_idx on public.ubzamch_events (ends_at);

alter table public.ubzamch_events enable row level security;
revoke all on public.ubzamch_events from anon, authenticated;
grant select on public.ubzamch_events to anon, authenticated;

create policy "ubzamch_events: public read"
  on public.ubzamch_events for select
  to anon, authenticated
  using (true);

-- ---------- ubzamch_arrivals: prepared for live flights / trains ----------
create table public.ubzamch_arrivals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('flight', 'train')),
  code text not null,
  origin text not null,
  scheduled_at timestamptz not null,
  status text,
  tip text,
  is_demo boolean not null default true,
  updated_at timestamptz not null default now()
);

create index ubzamch_arrivals_scheduled_at_idx on public.ubzamch_arrivals (scheduled_at);

alter table public.ubzamch_arrivals enable row level security;
revoke all on public.ubzamch_arrivals from anon, authenticated;
grant select on public.ubzamch_arrivals to anon, authenticated;

create policy "ubzamch_arrivals: public read"
  on public.ubzamch_arrivals for select
  to anon, authenticated
  using (true);

-- ---------- Realtime ----------
alter publication supabase_realtime add table public.ubzamch_reports;
