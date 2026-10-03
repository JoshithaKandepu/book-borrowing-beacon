-- Holds feature removed. Table and old functions are retired in place (kept for zero-downtime), all circulation logic no longer uses them.

COMMENT ON TABLE public.holds IS 'DEPRECATED: holds feature removed; table retained for history, no longer used by the app';
COMMENT ON COLUMN public.library_settings.hold_percent IS 'DEPRECATED: holds feature removed';
COMMENT ON COLUMN public.library_settings.hold_pickup_days IS 'DEPRECATED: holds feature removed';

CREATE OR REPLACE FUNCTION public.place_hold(_book uuid, _member uuid DEFAULT NULL::uuid)
RETURNS holds LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ begin raise exception 'Holds are no longer available'; end $$;

CREATE OR REPLACE FUNCTION public.cancel_hold(_hold uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ begin raise exception 'Holds are no longer available'; end $$;

CREATE OR REPLACE FUNCTION public.expire_holds()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ begin return; end $$;

CREATE OR REPLACE FUNCTION public.allocate_holds(_book uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ begin return; end $$;

CREATE OR REPLACE FUNCTION public.book_availability()
RETURNS TABLE(book_id uuid, total integer, available integer, issued integer, on_hold integer, active_holds integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  select b.id,
    count(c.id) filter (where c.status not in ('lost','withdrawn'))::int,
    count(c.id) filter (where c.status = 'available')::int,
    count(c.id) filter (where c.status = 'issued')::int,
    0, 0
  from public.books b left join public.book_copies c on c.book_id = b.id
  where auth.uid() is not null
  group by b.id
$$;

CREATE OR REPLACE FUNCTION public.issue_book(_member_code text, _copy_code text, _override boolean DEFAULT false, _note text DEFAULT NULL::text)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
declare p public.profiles; c public.book_copies; b public.books; s public.library_settings;
  lim int; used int; total int; days int; due timestamptz; overdue int; unpaid numeric; lid uuid; scarce boolean;
begin
  if not public.is_librarian() then raise exception 'Only librarians can issue books'; end if;
  select * into s from public.library_settings where id = 1;
  select * into p from public.profiles where upper(member_code) = upper(trim(_member_code));
  if p.id is null then raise exception 'Cannot issue: member % not found', _member_code; end if;
  if not p.active then raise exception 'Cannot issue: member account is inactive'; end if;
  select * into c from public.book_copies where upper(accession) = upper(trim(_copy_code)) for update;
  if c.id is null then
    select bc.* into c from public.book_copies bc join public.books bk on bk.id = bc.book_id
      where upper(bk.barcode) = upper(trim(_copy_code)) and bc.status = 'available'
      order by bc.accession limit 1 for update of bc;
  end if;
  if c.id is null then raise exception 'Cannot issue: no available copy found for %', _copy_code; end if;
  select * into b from public.books where id = c.book_id;
  if c.status <> 'available' then
    raise exception 'Cannot issue: copy % is %', c.accession, c.status; end if;
  if exists (select 1 from public.loans where member_id = p.id and book_id = b.id and returned_at is null) then
    raise exception 'Cannot issue: member already has a copy of this book'; end if;
  lim := public.member_limit(p.id);
  select count(*) into used from public.loans where member_id = p.id and returned_at is null;
  if used >= lim then
    raise exception 'Cannot issue: % has % active books (limit %)', p.member_type, used, lim; end if;
  select count(*) into overdue from public.loans where member_id = p.id and returned_at is null and due_at < now();
  select coalesce(sum(fine_amount),0) into unpaid from public.loans where member_id = p.id and fine_status = 'unpaid';
  if (overdue > 0 or unpaid > 0) and not _override then
    raise exception 'OVERRIDE: member has % overdue book(s) and Rs % unpaid fines', overdue, unpaid; end if;
  select count(*) into total from public.book_copies where book_id = b.id and status not in ('lost','withdrawn');
  scarce := total <= b.threshold;
  days := case when p.member_type = 'staff' then s.staff_days else s.student_days end;
  if scarce then days := least(days, s.scarce_days); end if;
  due := now() + make_interval(days => days);
  update public.book_copies set status = 'issued' where id = c.id;
  insert into public.loans (copy_id, book_id, member_id, due_at, issued_by, override_note)
    values (c.id, b.id, p.id, due, auth.uid(), case when _override then coalesce(_note,'override') end) returning id into lid;
  return json_build_object('loan_id', lid, 'title', b.title, 'accession', c.accession, 'member', p.full_name,
    'due_at', due, 'scarce', scarce, 'days', days);
end $$;

CREATE OR REPLACE FUNCTION public.return_book(_copy_code text)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
declare c public.book_copies; l public.loans; b public.books; s public.library_settings; late int; fine numeric;
begin
  if not public.is_librarian() then raise exception 'Only librarians can return books'; end if;
  select * into s from public.library_settings where id = 1;
  select * into c from public.book_copies where upper(accession) = upper(trim(_copy_code)) for update;
  if c.id is null then raise exception 'Copy % not found', _copy_code; end if;
  select * into l from public.loans where copy_id = c.id and returned_at is null;
  if l.id is null then raise exception 'Copy % is not currently issued', c.accession; end if;
  select * into b from public.books where id = c.book_id;
  late := greatest(0, (current_date - (l.due_at at time zone 'Asia/Kolkata')::date));
  fine := late * s.fine_per_day;
  update public.loans set returned_at = now(), fine_amount = fine,
    fine_status = case when fine > 0 then 'unpaid' else 'none' end where id = l.id;
  update public.book_copies set status = 'available' where id = c.id;
  return json_build_object('title', b.title, 'accession', c.accession, 'location', b.location,
    'late_days', late, 'fine', fine);
end $$;