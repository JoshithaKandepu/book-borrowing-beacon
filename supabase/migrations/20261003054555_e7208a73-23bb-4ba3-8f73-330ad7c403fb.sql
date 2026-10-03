CREATE OR REPLACE FUNCTION public.place_hold(_book uuid, _member uuid DEFAULT NULL::uuid)
 RETURNS holds
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m uuid := coalesce(_member, auth.uid()); total int; cap int; active_holds int;
  used int; lim int; s public.library_settings; p public.profiles; r public.holds;
begin
  if m <> auth.uid() and not public.is_librarian() then raise exception 'Not allowed'; end if;
  perform public.expire_holds();
  select * into s from public.library_settings where id = 1;
  select * into p from public.profiles where id = m;
  if p.id is null or not p.active then raise exception 'Cannot place hold: member account is inactive'; end if;
  if p.member_type = 'student' then raise exception 'Cannot place hold: students cannot place holds — ask at the library desk'; end if;
  if exists (select 1 from public.holds where book_id = _book and member_id = m and status in ('waiting','ready')) then
    raise exception 'Cannot place hold: you already have a hold on this book'; end if;
  if exists (select 1 from public.loans where book_id = _book and member_id = m and returned_at is null) then
    raise exception 'Cannot place hold: you already have this book issued'; end if;
  select count(*) into total from public.book_copies where book_id = _book and status not in ('lost','withdrawn');
  cap := greatest(floor(total * s.hold_percent / 100.0)::int, case when total > 0 then 1 else 0 end);
  select count(*) into active_holds from public.holds where book_id = _book and status in ('waiting','ready');
  if active_holds >= cap then
    raise exception 'Cannot place hold: hold limit reached for this title (% of % copies, max %%%)', cap, total, s.hold_percent; end if;
  lim := public.member_limit(m);
  select (select count(*) from public.loans where member_id = m and returned_at is null)
       + (select count(*) from public.holds where member_id = m and status in ('waiting','ready')) into used;
  if used >= lim then
    raise exception 'Cannot place hold: % has % active books/holds (limit %)', p.member_type, used, lim; end if;
  insert into public.holds (book_id, member_id) values (_book, m) returning * into r;
  perform public.allocate_holds(_book);
  select * into r from public.holds where id = r.id;
  return r;
end $function$