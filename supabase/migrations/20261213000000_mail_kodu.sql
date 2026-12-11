-- İlk girişte mail kodu
--
-- Giriş ve kayıt artık yalnızca mail adresi doğrulanmış oturumla yapılır: kişi mailini yazar, Supabase o adrese
-- tek kullanımlık bir kod gönderir (signInWithOtp), kod girilince (verifyOtp) oturum açılır ve personele bağlanır.
-- Böylece başkasının mailini bilen biri onun yerine giremez. Oturum telefonda saklandığından kod yalnızca ilk girişte
-- (ya da çıkış yapıp tekrar girerken) istenir.
-- Supabase panelinde: Authentication > Emails > "Magic link" şablonu {{ .Token }} içermeli; çok kişi için özel SMTP.

-- Oturumu personele bağlar: yalnızca oturumun doğrulanmış maili bu personelin mailiyse.
-- Aynı anda tek telefon: başka telefondan girilirse eski telefonun bağlantısı düşer.
create or replace function claim_personnel(p_email text) returns personnel
language plpgsql security definer set search_path = public as $$
declare r personnel;
begin
  if auth.uid() is null then raise exception 'Oturum yok'; end if;
  if lower(coalesce(auth.jwt() ->> 'email', '')) <> lower(trim(p_email)) then
    raise exception 'Mail adresi doğrulanmadı. Mailinize gelen kodu girin';
  end if;
  select * into r from personnel where lower(email) = lower(trim(p_email)) and is_active;
  if r.id is null then raise exception 'Bu mail adresi kayıtlı değil'; end if;
  update personnel set auth_user_id = null where auth_user_id = auth.uid() and id <> r.id;
  update personnel set auth_user_id = auth.uid() where id = r.id returning * into r;
  return r;
end $$;
grant execute on function claim_personnel(text) to authenticated;

-- Kayıt başvurusu da doğrulanmış mail ister
create or replace function submit_registration(
  p_email text, p_full_name text, p_phone text, p_birth_year int, p_department text, p_note text default null)
returns registration_requests
language plpgsql security definer set search_path = public as $$
declare
  r registration_requests;
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if auth.uid() is null then raise exception 'Oturum yok'; end if;
  if v_email !~ '^\S+@\S+\.\S+$' then raise exception 'Mail adresi geçersiz'; end if;
  if lower(coalesce(auth.jwt() ->> 'email', '')) <> v_email then
    raise exception 'Mail adresi doğrulanmadı. Giriş ekranından mailinize gelen kodu girin';
  end if;
  if coalesce(trim(p_full_name), '') = '' then raise exception 'Ad soyad yazın'; end if;
  if coalesce(trim(p_phone), '') = '' then raise exception 'Telefon yazın'; end if;
  if p_birth_year is not null and (p_birth_year < 1940 or p_birth_year > extract(year from now())::int - 15) then
    raise exception 'Doğum yılı geçersiz';
  end if;
  if exists (select 1 from personnel where lower(email) = v_email and is_active) then
    raise exception 'Bu mail adresi zaten kayıtlı, giriş ekranından girin';
  end if;
  if exists (select 1 from personnel where auth_user_id = auth.uid()) then
    raise exception 'Bu telefon zaten bir personele bağlı';
  end if;
  -- Aynı mail ile başka telefondan bekleyen eski başvuru varsa yerini yenisi alır
  delete from registration_requests where status = 'bekliyor' and (auth_user_id = auth.uid() or lower(email) = v_email);
  insert into registration_requests (auth_user_id, email, full_name, phone, birth_year, department, note)
  values (auth.uid(), v_email, trim(p_full_name), trim(p_phone), p_birth_year,
          nullif(trim(coalesce(p_department, '')), ''), nullif(trim(coalesce(p_note, '')), ''))
  returning * into r;
  perform notify_admins('Yeni kayıt başvurusu',
    r.full_name || coalesce(' · ' || r.department, '') || ' uygulamaya kayıt oldu. Onaylamak için dokunun.',
    '/kayitlar');
  return r;
end $$;
grant execute on function submit_registration(text, text, text, int, text, text) to authenticated;
