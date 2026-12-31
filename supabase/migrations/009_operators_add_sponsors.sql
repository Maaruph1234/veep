-- Operators add their own sponsors (name and position). Nobody has to assign sponsors to them. Run after 008. Safe to re-run.
create or replace function create_sponsor(p_name text, p_category int) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nm text := regexp_replace(btrim(coalesce(p_name,'')), '\s+', ' ', 'g'); sid uuid; r text;
begin
  select p.role into r from profiles p where p.id = uid and p.status = 'active' and p.role in ('admin','operator');
  if r is null then raise exception 'Not allowed'; end if;
  if length(nm) < 2 or length(nm) > 120 then raise exception 'Enter the sponsor name'; end if;
  if not exists (select 1 from sponsor_categories where id = p_category) then raise exception 'Choose the sponsor type'; end if;
  -- the same person under the same position is one sponsor, not two
  select id into sid from sponsors
    where category_id = p_category and lower(regexp_replace(btrim(sponsor_name), '\s+', ' ', 'g')) = lower(nm) limit 1;
  if sid is null then
    insert into sponsors (sponsor_name, category_id, onboarded_at) values (nm, p_category, now()) returning id into sid;
  end if;
  if r = 'operator' and not exists (select 1 from operator_sponsors where sponsor_id = sid and operator_id = uid) then
    insert into operator_sponsors (sponsor_id, operator_id) values (sid, uid);   -- the 3-person limit is enforced by the trigger
  end if;
  insert into audit_logs (actor_id, actor_role, action, target_type, target_id, details)
    values (uid, r, 'create_sponsor', 'sponsor', sid::text, jsonb_build_object('sponsor_id', sid));
  return sid;
end $$;
revoke execute on function create_sponsor(text, int) from public, anon;
grant execute on function create_sponsor(text, int) to authenticated;
