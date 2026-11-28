-- Seed: server secret placeholder (replaced at apply time), admin profile, shops from the GMV tool, default checklists.
insert into public.hub_server_secret (id, secret) values (1, '__SECRET__')
on conflict (id) do update set secret = excluded.secret;

insert into public.hub_profiles (user_id, email, name, agency_role)
select id, email, 'Zaid', 'admin' from auth.users where lower(email) = 'zaid@elevatecarts.com'
on conflict (user_id) do update set agency_role = 'admin';

insert into public.hub_workspaces (name, advertiser_id, store_id)
select v.name, v.adv, v.store from (values
  ('Glo Melanin', '7132561094119358466', '7495445657495177756'),
  ('NutraChurn', '7611240561787125777', '7494362420075660654'),
  ('NUKA Love', '7431606198895656977', '7495975239778470127')
) as v(name, adv, store)
where not exists (select 1 from public.hub_workspaces w where w.advertiser_id = v.adv);

-- Izhan already manages these three in the GMV tool: invite him as team on each.
insert into public.hub_invites (email, workspace_id, role)
select 'izhanabbasi@elevatecarts.com', w.id, 'team' from public.hub_workspaces w
where w.advertiser_id in ('7132561094119358466','7611240561787125777','7431606198895656977')
  and not exists (select 1 from public.hub_invites i where i.email = 'izhanabbasi@elevatecarts.com' and i.workspace_id = w.id);

insert into public.hub_sops (workspace_id, title, cadence, role_name, items)
select null, v.title, v.cadence, v.role, v.items::jsonb from (values
  ('GMV Max daily check', 'daily', 'Ads', '["Open the shop Overview and clear every high-priority brief item","Review Pause candidates and exclude videos with spend and no orders","Boost 1 to 3 Scale candidates if ROAS is above target","Check month pacing against the GMV goal and ad budget","Log any change made directly in TikTok with Log a change"]'),
  ('Creator outreach daily', 'daily', 'Creator outreach', '["Follow up with creators shipped a sample 7+ days ago with no post","Move creators to Posted or Active when their videos go live","Check retainer videos due today and nudge late creators","Add new prospects to the pipeline","Mark shipped samples and add tracking"]'),
  ('Weekly client review', 'weekly', 'Account manager', '["Build last week''s report and read the summary","Review decisions marked Hurt and decide whether to reverse them","Confirm retainer payments due this week","Set or adjust next month''s targets if needed","Email the report to the client"]')
) as v(title, cadence, role, items)
where not exists (select 1 from public.hub_sops s where s.workspace_id is null and s.title = v.title);
