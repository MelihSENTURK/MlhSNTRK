-- Personelin kendi iş geçmişi. Personel (rol 3) bitmiş adımları göremediği için proje/adım bilgisi bu fonksiyonla gelir.
create or replace function my_work_logs(p_from timestamptz default now() - interval '60 days')
returns table(id bigint, started_at timestamptz, finished_at timestamptz,
              project_code text, customer text, product text, step text, coat_name text, planned_minutes int)
language sql stable security definer set search_path = public as $$
  select w.id, w.started_at, w.finished_at, pr.code, c.name, pd.name, s.name, s.coat_name, s.planned_minutes
    from work_logs w
    join project_steps s on s.id = w.project_step_id
    join projects pr on pr.id = s.project_id
    left join customers c on c.id = pr.customer_id
    join products pd on pd.id = s.product_id
   where w.personnel_id = (me()).id and w.started_at >= p_from
   order by w.started_at desc
$$;

grant execute on function my_work_logs(timestamptz) to authenticated;
