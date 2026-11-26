-- Mail eşleştirmeli giriş
-- Personel (rol 2-3): mail adresini yazar, listede varsa adı ve departmanı görünür, "Giriş" ile girer.
--   Uygulama önce anonim bir Supabase oturumu açar, sonra claim_personnel ile bu oturumu personele bağlar.
--   Bir personel aynı anda tek cihazda açık kalır: başka cihazdan girerse eski cihazın oturumu düşer.
-- Yönetici (rol 1): ek olarak mailine gelen 6 haneli kodu girer (herkes yöneticinin mailini bilebilir).
-- Supabase panelinde: Authentication > Sign In / Providers > "Allow anonymous sign-ins" açık olmalı.

-- Giriş öncesi kontrol: mail listede var mı? (oturum gerektirmez)
create or replace function check_email(p_email text)
returns table (full_name text, department text, needs_code boolean)
language sql stable security definer set search_path = public as $$
  select full_name, department, role = 1
    from personnel
   where lower(email) = lower(trim(p_email)) and is_active
$$;
grant execute on function check_email(text) to anon, authenticated;

-- Anonim oturumu personele bağlar (yönetici bu yolla bağlanamaz)
create or replace function claim_personnel(p_email text) returns personnel
language plpgsql security definer set search_path = public as $$
declare r personnel;
begin
  if auth.uid() is null then raise exception 'Oturum yok'; end if;
  select * into r from personnel where lower(email) = lower(trim(p_email)) and is_active;
  if r.id is null then raise exception 'Bu mail adresi kayıtlı değil'; end if;
  if r.role = 1 then raise exception 'Yönetici girişi kod ile yapılır'; end if;
  update personnel set auth_user_id = null where auth_user_id = auth.uid();
  update personnel set auth_user_id = auth.uid() where id = r.id returning * into r;
  return r;
end $$;
grant execute on function claim_personnel(text) to authenticated;
