create or replace function public.hub_server_week_stats(p_secret text, ws uuid, p_start date, p_end date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not hub_check_secret(p_secret) then raise exception 'forbidden'; end if;
  select jsonb_build_object(
    'decisions', (select count(*) from hub_decisions where workspace_id = ws and action <> 'note' and api_ok and created_at::date between p_start and p_end),
    'worked', (select count(*) from hub_decisions where workspace_id = ws and verdict = 'worked' and created_at::date between p_start - 7 and p_end),
    'creators_added', (select count(*) from hub_creators where workspace_id = ws and created_at::date between p_start and p_end),
    'active_creators', (select count(*) from hub_creators where workspace_id = ws and stage in ('active','retainer')),
    'active_retainers', (select count(*) from hub_retainers where workspace_id = ws and status = 'active'),
    'posted', (select count(*) from hub_deliverables where workspace_id = ws and posted_at between p_start and p_end),
    'samples_shipped', (select count(*) from hub_samples where workspace_id = ws and shipped_at between p_start and p_end),
    'sample_cost', (select coalesce(sum(cost * qty), 0) from hub_samples where workspace_id = ws and shipped_at between p_start and p_end)
  ) into res;
  return res;
end $$;
create or replace function public.hub_set_my_name(n text) returns void
language sql security definer set search_path = public as $$
  update hub_profiles set name = nullif(trim(n), '') where user_id = auth.uid();
$$;

-- Admin only: TikTok ad accounts that have a stored token (to link a shop). Never returns tokens.
create or replace function public.hub_connected_advertisers()
returns table (advertiser_id text, store_id text, legacy_name text, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not hub_is_admin() then raise exception 'forbidden'; end if;
  return query select t.advertiser_id, coalesce(t.store_id, b.store_id), b.name, t.updated_at
    from tiktok_tokens t left join brands b on b.advertiser_id = t.advertiser_id order by b.name nulls last;
end $$;

revoke execute on function public.hub_check_secret(text) from anon, authenticated, public;
notify pgrst, 'reload schema';
