-- İptal edilen talep de ana ekranda kalır; talep sahibi ✓ ile okundu deyip kaldırır.
create or replace function cancel_request(p_kind text, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare t text := case p_kind when 'malzeme' then 'material_requests' else 'leave_requests' end; n int;
begin
  execute format($f$update %I set status = 'iptal'
    where id = $1 and requester_id = $2
      and (status = 'postabasi_bekliyor' or (status = 'yonetici_bekliyor' and foreman_id = requester_id))$f$, t)
    using p_id, (me()).id;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Bu talep artık iptal edilemez'; end if;
end $$;

create or replace function dismiss_request(p_kind text, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare t text := case p_kind when 'malzeme' then 'material_requests' else 'leave_requests' end; n int; who int := (me()).id;
begin
  execute format($f$update %I set
      seen_at = case when requester_id = $2 then now() else seen_at end,
      foreman_seen_at = case when foreman_id = $2 and requester_id <> $2 then now() else foreman_seen_at end
    where id = $1 and status in ('onaylandi','reddedildi','iptal') and (requester_id = $2 or foreman_id = $2)$f$, t)
    using p_id, who;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Talep bulunamadı'; end if;
end $$;
