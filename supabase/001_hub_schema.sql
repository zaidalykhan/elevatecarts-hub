-- ElevateCarts Hub: core schema. All tables prefixed hub_ so they sit beside existing tools.

-- ---------- People & access ----------
create table if not exists public.hub_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text,
  agency_role text not null default 'client' check (agency_role in ('admin','team','client')),
  created_at timestamptz not null default now()
);

create table if not exists public.hub_workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  advertiser_id text,
  store_id text,
  status text not null default 'active' check (status in ('active','paused','archived')),
  currency text not null default 'USD',
  owner_user_id uuid references auth.users(id),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.hub_members (
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('team','client')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.hub_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  workspace_id uuid references public.hub_workspaces(id) on delete cascade,
  role text not null check (role in ('team','client')),
  invited_by uuid references auth.users(id),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists hub_invites_email_idx on public.hub_invites (lower(email));

-- ---------- Access helpers ----------
create or replace function public.hub_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from hub_profiles where user_id = auth.uid() and agency_role = 'admin');
$$;

create or replace function public.hub_can_view(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select hub_is_admin() or exists (select 1 from hub_members where workspace_id = ws and user_id = auth.uid());
$$;

create or replace function public.hub_can_edit(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select hub_is_admin() or exists (select 1 from hub_members where workspace_id = ws and user_id = auth.uid() and role = 'team');
$$;

create or replace function public.hub_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from hub_profiles where user_id = auth.uid() and agency_role in ('admin','team'));
$$;

-- Called by the app right after sign-in: creates the profile and turns pending invites into memberships.
create or replace function public.hub_claim_invites() returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  r record;
  has_team boolean;
  cur_role text;
begin
  if uid is null then return null; end if;
  insert into hub_profiles (user_id, email, name, agency_role)
  values (uid, em, split_part(em, '@', 1), 'client')
  on conflict (user_id) do nothing;

  for r in select * from hub_invites where lower(email) = em and accepted_at is null loop
    if r.workspace_id is not null then
      insert into hub_members (workspace_id, user_id, role) values (r.workspace_id, uid, r.role)
      on conflict (workspace_id, user_id) do update set role = excluded.role;
    end if;
    update hub_invites set accepted_at = now() where id = r.id;
  end loop;

  select agency_role into cur_role from hub_profiles where user_id = uid;
  if cur_role <> 'admin' then
    select exists (select 1 from hub_invites where lower(email) = em and role = 'team') into has_team;
    if has_team then update hub_profiles set agency_role = 'team' where user_id = uid; cur_role := 'team'; end if;
  end if;
  return cur_role;
end $$;

-- ---------- Server-only access (Vercel functions + cron) ----------
create table if not exists public.hub_server_secret (id int primary key default 1, secret text not null);
alter table public.hub_server_secret enable row level security; -- no policies: unreadable through the API

create or replace function public.hub_check_secret(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from hub_server_secret where id = 1 and secret = p);
$$;
revoke execute on function public.hub_check_secret(text) from anon, authenticated, public;

create or replace function public.hub_server_token(p_secret text, ws uuid)
returns table (advertiser_id text, store_id text, access_token text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  return query
    select w.advertiser_id, w.store_id, t.access_token
    from hub_workspaces w join tiktok_tokens t on t.advertiser_id = w.advertiser_id
    where w.id = ws limit 1;
end $$;

-- ---------- Targets & GMV Max decisions ----------
create table if not exists public.hub_targets (
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  month date not null, -- first day of month
  gmv_goal numeric,
  ad_budget numeric,
  roas_target numeric,
  cpo_target numeric,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, month)
);

create table if not exists public.hub_decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  action text not null, -- remove_creative, add_creative, creative_boost, max_delivery, update_budget, update_roi, pause_campaign, enable_campaign, note
  entity_type text,     -- creative, product, campaign, account
  entity_id text,
  entity_name text,
  campaign_id text,
  item_group_id text,
  reason text,
  params jsonb,
  api_ok boolean,
  api_error text,
  before jsonb,   -- {spend, revenue, orders, roas, cpo, days}
  check_3d jsonb,
  check_7d jsonb,
  verdict text,   -- worked, neutral, hurt, pending
  client_visible boolean not null default true,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists hub_decisions_ws_idx on public.hub_decisions (workspace_id, created_at desc);

-- ---------- Creators, retainers, samples ----------
create table if not exists public.hub_creators (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  handle text not null,
  name text,
  followers integer,
  stage text not null default 'prospect' check (stage in ('prospect','contacted','sample_sent','posted','active','retainer','paused','dropped')),
  owner_name text,
  email text,
  phone text,
  tags text[] not null default '{}',
  commission_rate numeric,
  gmv numeric not null default 0,
  videos integer not null default 0,
  last_contact date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, handle)
);

create table if not exists public.hub_retainers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  creator_id uuid references public.hub_creators(id) on delete set null,
  title text not null,
  fee numeric not null default 0,         -- per period
  period text not null default 'monthly' check (period in ('monthly','one_off','per_video')),
  videos_per_period integer not null default 0,
  start_date date,
  end_date date,
  status text not null default 'draft' check (status in ('draft','pending_approval','active','completed','cancelled')),
  payment_terms text,
  attributed_gmv numeric not null default 0,
  notes text,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.hub_deliverables (
  id uuid primary key default gen_random_uuid(),
  retainer_id uuid not null references public.hub_retainers(id) on delete cascade,
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  due_date date,
  video_url text,
  posted_at date,
  status text not null default 'due' check (status in ('due','posted','late','missed')),
  gmv numeric not null default 0,
  views integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.hub_payments (
  id uuid primary key default gen_random_uuid(),
  retainer_id uuid not null references public.hub_retainers(id) on delete cascade,
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  amount numeric not null,
  due_date date,
  paid_at date,
  method text,
  status text not null default 'due' check (status in ('due','paid','overdue','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.hub_samples (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  creator_id uuid references public.hub_creators(id) on delete set null,
  product text not null,
  qty integer not null default 1,
  cost numeric not null default 0,
  status text not null default 'requested' check (status in ('requested','approved','shipped','delivered','posted','ghosted','rejected')),
  requested_at date not null default current_date,
  shipped_at date,
  tracking text,
  video_url text,
  gmv numeric not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

-- ---------- Tasks, SOPs, checklists ----------
create table if not exists public.hub_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.hub_workspaces(id) on delete cascade, -- null = agency-wide
  title text not null,
  description text,
  assignee_name text,
  due_date date,
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  status text not null default 'todo' check (status in ('todo','doing','done')),
  client_visible boolean not null default false,
  created_by uuid references auth.users(id),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.hub_sops (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.hub_workspaces(id) on delete cascade, -- null = applies to all shops
  title text not null,
  cadence text not null default 'daily' check (cadence in ('daily','weekly','as_needed')),
  role_name text,
  items jsonb not null default '[]', -- ["Check ROAS vs target", ...]
  body text,
  created_at timestamptz not null default now()
);

create table if not exists public.hub_checklist_runs (
  sop_id uuid not null references public.hub_sops(id) on delete cascade,
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  run_date date not null,
  done jsonb not null default '{}', -- {"0": "Zaid", "2": "Jasir"}
  updated_at timestamptz not null default now(),
  primary key (sop_id, workspace_id, run_date)
);

-- ---------- Client approvals & reports ----------
create table if not exists public.hub_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  kind text not null default 'other', -- retainer, budget, sample_batch, other
  ref_id uuid,
  title text not null,
  details text,
  amount numeric,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid references auth.users(id),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);

create table if not exists public.hub_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.hub_workspaces(id) on delete cascade,
  week_start date not null,
  data jsonb not null,
  summary text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, week_start)
);

-- ---------- Row level security ----------
alter table public.hub_profiles enable row level security;
alter table public.hub_workspaces enable row level security;
alter table public.hub_members enable row level security;
alter table public.hub_invites enable row level security;
alter table public.hub_targets enable row level security;
alter table public.hub_decisions enable row level security;
alter table public.hub_creators enable row level security;
alter table public.hub_retainers enable row level security;
alter table public.hub_deliverables enable row level security;
alter table public.hub_payments enable row level security;
alter table public.hub_samples enable row level security;
alter table public.hub_tasks enable row level security;
alter table public.hub_sops enable row level security;
alter table public.hub_checklist_runs enable row level security;
alter table public.hub_approvals enable row level security;
alter table public.hub_reports enable row level security;

-- profiles: see yourself; staff see everyone; admin manages
create policy hub_profiles_sel on public.hub_profiles for select using (user_id = auth.uid() or hub_is_staff());
create policy hub_profiles_admin on public.hub_profiles for all using (hub_is_admin()) with check (hub_is_admin());

create policy hub_ws_sel on public.hub_workspaces for select using (hub_can_view(id));
create policy hub_ws_admin on public.hub_workspaces for all using (hub_is_admin()) with check (hub_is_admin());
create policy hub_ws_team_upd on public.hub_workspaces for update using (hub_can_edit(id)) with check (hub_can_edit(id));

create policy hub_members_sel on public.hub_members for select using (user_id = auth.uid() or hub_can_edit(workspace_id));
create policy hub_members_admin on public.hub_members for all using (hub_is_admin()) with check (hub_is_admin());

create policy hub_invites_sel on public.hub_invites for select using (hub_is_admin() or (workspace_id is not null and hub_can_edit(workspace_id)));
create policy hub_invites_ins on public.hub_invites for insert with check (hub_is_admin() or (workspace_id is not null and hub_can_edit(workspace_id) and role = 'client'));
create policy hub_invites_del on public.hub_invites for delete using (hub_is_admin());

-- generic: view = can_view, write = can_edit
do $$
declare t text;
begin
  foreach t in array array['hub_targets','hub_creators','hub_retainers','hub_deliverables','hub_payments','hub_samples','hub_checklist_runs','hub_reports'] loop
    execute format('create policy %1$s_sel on public.%1$s for select using (hub_can_view(workspace_id))', t);
    execute format('create policy %1$s_ins on public.%1$s for insert with check (hub_can_edit(workspace_id))', t);
    execute format('create policy %1$s_upd on public.%1$s for update using (hub_can_edit(workspace_id)) with check (hub_can_edit(workspace_id))', t);
    execute format('create policy %1$s_del on public.%1$s for delete using (hub_can_edit(workspace_id))', t);
  end loop;
end $$;

-- decisions: clients only see the ones marked client-visible
create policy hub_decisions_sel on public.hub_decisions for select using (hub_can_edit(workspace_id) or (client_visible and hub_can_view(workspace_id)));
create policy hub_decisions_ins on public.hub_decisions for insert with check (hub_can_edit(workspace_id));
create policy hub_decisions_upd on public.hub_decisions for update using (hub_can_edit(workspace_id)) with check (hub_can_edit(workspace_id));
create policy hub_decisions_del on public.hub_decisions for delete using (hub_is_admin());

-- tasks: agency-wide tasks (null workspace) are staff-only; clients see client-visible tasks
create policy hub_tasks_sel on public.hub_tasks for select using (
  (workspace_id is null and hub_is_staff()) or
  (workspace_id is not null and (hub_can_edit(workspace_id) or (client_visible and hub_can_view(workspace_id)))));
create policy hub_tasks_ins on public.hub_tasks for insert with check ((workspace_id is null and hub_is_staff()) or (workspace_id is not null and hub_can_edit(workspace_id)));
create policy hub_tasks_upd on public.hub_tasks for update using ((workspace_id is null and hub_is_staff()) or (workspace_id is not null and hub_can_edit(workspace_id)));
create policy hub_tasks_del on public.hub_tasks for delete using ((workspace_id is null and hub_is_staff()) or (workspace_id is not null and hub_can_edit(workspace_id)));

-- SOPs: global SOPs readable by staff, edited by admin
create policy hub_sops_sel on public.hub_sops for select using ((workspace_id is null and hub_is_staff()) or (workspace_id is not null and hub_can_edit(workspace_id)));
create policy hub_sops_write on public.hub_sops for all using (hub_is_admin() or (workspace_id is not null and hub_can_edit(workspace_id))) with check (hub_is_admin() or (workspace_id is not null and hub_can_edit(workspace_id)));

-- approvals: staff create; anyone with view (client) can decide
create policy hub_approvals_sel on public.hub_approvals for select using (hub_can_view(workspace_id));
create policy hub_approvals_ins on public.hub_approvals for insert with check (hub_can_edit(workspace_id));
create policy hub_approvals_upd on public.hub_approvals for update using (hub_can_view(workspace_id)) with check (hub_can_view(workspace_id));
create policy hub_approvals_del on public.hub_approvals for delete using (hub_can_edit(workspace_id));

-- When a client approves a retainer approval, activate the retainer.
create or replace function public.hub_on_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not hub_can_edit(new.workspace_id) then
    -- clients may only decide: keep every other field as it was
    new.title := old.title; new.details := old.details; new.amount := old.amount;
    new.kind := old.kind; new.ref_id := old.ref_id; new.workspace_id := old.workspace_id;
    new.requested_by := old.requested_by;
  end if;
  if new.status <> old.status then
    new.decided_by := auth.uid();
    new.decided_at := now();
    if new.kind = 'retainer' and new.ref_id is not null then
      update hub_retainers set
        status = case when new.status = 'approved' then 'active' else 'cancelled' end,
        approved_by = case when new.status = 'approved' then auth.uid() else null end,
        approved_at = case when new.status = 'approved' then now() else null end
      where id = new.ref_id and status = 'pending_approval';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hub_approval_trg on public.hub_approvals;
create trigger hub_approval_trg before update on public.hub_approvals for each row execute function public.hub_on_approval();

create or replace function public.hub_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists hub_creators_touch on public.hub_creators;
create trigger hub_creators_touch before update on public.hub_creators for each row execute function public.hub_touch();

-- ---------- Server functions for cron jobs ----------
create or replace function public.hub_server_workspaces(p_secret text)
returns setof public.hub_workspaces language plpgsql stable security definer set search_path = public as $$
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  return query select w.* from hub_workspaces w where w.status = 'active'
    and exists (select 1 from tiktok_tokens t where t.advertiser_id = w.advertiser_id);
end $$;

create or replace function public.hub_server_pending_checks(p_secret text)
returns setof public.hub_decisions language plpgsql stable security definer set search_path = public as $$
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  return query select d.* from hub_decisions d
    where d.api_ok is true and d.action <> 'note' and d.created_at > now() - interval '30 days'
      and ((d.check_3d is null and d.created_at < now() - interval '3 days')
        or (d.check_7d is null and d.created_at < now() - interval '7 days'))
    order by d.created_at limit 200;
end $$;

create or replace function public.hub_server_save_check(p_secret text, p_id uuid, p_which text, p_data jsonb, p_verdict text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  if p_which = '3d' then update hub_decisions set check_3d = p_data, verdict = coalesce(p_verdict, verdict) where id = p_id;
  else update hub_decisions set check_7d = p_data, verdict = coalesce(p_verdict, verdict) where id = p_id; end if;
end $$;

create or replace function public.hub_server_save_report(p_secret text, ws uuid, p_week date, p_data jsonb, p_summary text)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  insert into hub_reports (workspace_id, week_start, data, summary) values (ws, p_week, p_data, p_summary)
  on conflict (workspace_id, week_start) do update set data = excluded.data, summary = excluded.summary
  returning id into rid;
  return rid;
end $$;

create or replace function public.hub_server_mark_sent(p_secret text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  update hub_reports set sent_at = now() where id = p_id;
end $$;

create or replace function public.hub_server_client_emails(p_secret text, ws uuid)
returns setof text language plpgsql stable security definer set search_path = public as $$
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  return query select p.email from hub_members m join hub_profiles p on p.user_id = m.user_id
    where m.workspace_id = ws and m.role = 'client';
end $$;

create or replace function public.hub_server_targets(p_secret text, ws uuid, p_month date)
returns setof public.hub_targets language plpgsql stable security definer set search_path = public as $$
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  return query select * from hub_targets where workspace_id = ws and month = p_month;
end $$;

revoke execute on function public.hub_check_secret(text) from anon, authenticated, public;
notify pgrst, 'reload schema';
