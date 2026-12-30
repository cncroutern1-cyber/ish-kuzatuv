-- Supabase -> SQL Editor -> New query: butun matnni qo'yib "Run" bosing.
-- Yangi qoida (supabase-ruxsatlar.sql o'rniga):
--   * Har bir ishchi istalgan ishni bo'limdan bo'limga o'tkaza oladi (stage, pos, done ustunlari).
--   * Ishni tahrirlash (nom, mijoz, narx, avans, material ...) va o'chirish — faqat admin.
--   * Ishchi yangi ish qo'sha oladi (o'z nomi bilan).
-- me_username() va me_is_admin() funksiyalari supabase-ruxsatlar.sql da yaratilgan; bu yerda ham qayta yaratiladi.

alter table public.jobs add column if not exists created_by text;

create or replace function public.me_username() returns text
language sql stable security definer set search_path = public as $$
  select username from public.profiles where email = (auth.jwt() ->> 'email') limit 1
$$;

create or replace function public.me_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where email = (auth.jwt() ->> 'email') limit 1), false)
$$;

-- Ishchi o'zgartirgan qatorda stage / pos / done dan boshqa narsa o'zgargan bo'lsa, rad etiladi.
create or replace function public.jobs_worker_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.me_is_admin() then
    if (to_jsonb(new) - array['stage','pos','done']) is distinct from (to_jsonb(old) - array['stage','pos','done']) then
      raise exception 'Faqat admin ishni tahrirlay oladi. Ishchi faqat bo''limni o''zgartira oladi.';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists jobs_worker_guard on public.jobs;
create trigger jobs_worker_guard before update on public.jobs
  for each row execute function public.jobs_worker_guard();

drop policy if exists "jobs_auth_all" on public.jobs;
drop policy if exists "jobs_select" on public.jobs;
drop policy if exists "jobs_insert" on public.jobs;
drop policy if exists "jobs_update" on public.jobs;
drop policy if exists "jobs_delete" on public.jobs;

create policy "jobs_select" on public.jobs for select to authenticated using (true);
create policy "jobs_insert" on public.jobs for insert to authenticated
  with check (public.me_is_admin() or created_by = public.me_username());
create policy "jobs_update" on public.jobs for update to authenticated
  using (true) with check (true);
create policy "jobs_delete" on public.jobs for delete to authenticated
  using (public.me_is_admin());
