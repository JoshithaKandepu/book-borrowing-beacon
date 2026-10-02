
create or replace function public.book_availability()
returns table(book_id uuid, total int, available int, issued int, on_hold int, active_holds int)
language sql stable security definer set search_path = public as $$
  select b.id,
    count(c.id) filter (where c.status not in ('lost','withdrawn'))::int,
    count(c.id) filter (where c.status = 'available')::int,
    count(c.id) filter (where c.status = 'issued')::int,
    count(c.id) filter (where c.status = 'on_hold')::int,
    (select count(*) from public.holds h where h.book_id = b.id and h.status in ('waiting','ready'))::int
  from public.books b left join public.book_copies c on c.book_id = b.id
  where auth.uid() is not null
  group by b.id
$$;
revoke execute on function public.book_availability() from public, anon;
grant execute on function public.book_availability() to authenticated;
