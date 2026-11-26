-- Postabaşı (ve yönetici) kendi talebini açınca postabaşı onayı atlanır, talep doğrudan yönetici onayına düşer.
create or replace function request_initial_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare r smallint;
begin
  select role into r from personnel where id = new.requester_id;
  if r in (1,2) then
    new.status := 'yonetici_bekliyor';
    new.foreman_id := new.requester_id;
    new.foreman_at := now();
  else
    new.status := 'postabasi_bekliyor';
  end if;
  return new;
end $$;

drop trigger if exists material_requests_initial_status on material_requests;
create trigger material_requests_initial_status before insert on material_requests
  for each row execute function request_initial_status();
drop trigger if exists leave_requests_initial_status on leave_requests;
create trigger leave_requests_initial_status before insert on leave_requests
  for each row execute function request_initial_status();

-- Ekleme kuralı: durum artık tetikleyici tarafından belirlenir
do $$ declare t text; begin
  foreach t in array array['material_requests','leave_requests'] loop
    execute format('drop policy if exists %1$s_insert on %1$I', t);
    execute format($f$create policy %1$s_insert on %1$I for insert to authenticated
      with check (requester_id = (me()).id and status in ('postabasi_bekliyor','yonetici_bekliyor'))$f$, t);
  end loop;
end $$;
