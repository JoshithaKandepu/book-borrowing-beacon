
create type public.app_role as enum ('librarian','admin');
create type public.member_type as enum ('student','staff');
create type public.copy_status as enum ('available','issued','on_hold','lost','damaged','withdrawn');
create type public.hold_status as enum ('waiting','ready','collected','expired','cancelled');

create sequence public.member_code_seq start 1001;

create table public.profiles (
  id uuid primary key,
  full_name text not null default '',
  email text,
  member_code text not null unique default ('M' || nextval('public.member_code_seq')),
  member_type public.member_type not null default 'student',
  class_name text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create or replace function public.is_librarian()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(auth.uid(), 'librarian') or public.has_role(auth.uid(), 'admin')
$$;

create policy "own roles or librarian" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_librarian());
create policy "librarian manage roles" on public.user_roles for all to authenticated
  using (public.is_librarian()) with check (public.is_librarian());

create policy "own profile or librarian read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_librarian());
create policy "own name update" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_librarian()) with check (id = auth.uid() or public.is_librarian());
create policy "librarian insert" on public.profiles for insert to authenticated with check (public.is_librarian());
create policy "librarian delete" on public.profiles for delete to authenticated using (public.is_librarian());

-- prevent non-librarians changing their type/code/active
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_librarian() then
    new.member_type := old.member_type;
    new.member_code := old.member_code;
    new.active := old.active;
    new.class_name := old.class_name;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile_update();

create table public.library_settings (
  id int primary key default 1 check (id = 1),
  student_limit int not null default 2,
  student_days int not null default 30,
  staff_limit int not null default 5,
  staff_days int not null default 50,
  scarce_days int not null default 15,
  fine_per_day numeric not null default 5,
  hold_percent int not null default 30,
  hold_pickup_days int not null default 3,
  updated_at timestamptz not null default now()
);
insert into public.library_settings (id) values (1);
grant select, update on public.library_settings to authenticated;
grant all on public.library_settings to service_role;
alter table public.library_settings enable row level security;
create policy "read settings" on public.library_settings for select to authenticated using (true);
create policy "librarian update settings" on public.library_settings for update to authenticated
  using (public.is_librarian()) with check (public.is_librarian());

create table public.books (
  id uuid primary key default gen_random_uuid(),
  barcode text not null unique,
  title text not null,
  author text not null default '',
  published_year int,
  subject text,
  class_level text,
  category text,
  price numeric not null default 0,
  location text not null default '',
  threshold int not null default 2,
  source text not null default 'purchased',
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.books to authenticated;
grant all on public.books to service_role;
alter table public.books enable row level security;
create policy "read books" on public.books for select to authenticated using (true);
create policy "librarian write books" on public.books for all to authenticated
  using (public.is_librarian()) with check (public.is_librarian());

create table public.book_copies (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  accession text not null unique,
  status public.copy_status not null default 'available',
  created_at timestamptz not null default now()
);
create index on public.book_copies(book_id);
grant select, insert, update, delete on public.book_copies to authenticated;
grant all on public.book_copies to service_role;
alter table public.book_copies enable row level security;
create policy "read copies" on public.book_copies for select to authenticated using (true);
create policy "librarian write copies" on public.book_copies for all to authenticated
  using (public.is_librarian()) with check (public.is_librarian());

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  copy_id uuid not null references public.book_copies(id),
  book_id uuid not null references public.books(id),
  member_id uuid not null references public.profiles(id) on delete cascade,
  issued_at timestamptz not null default now(),
  due_at timestamptz not null,
  returned_at timestamptz,
  issued_by uuid,
  fine_amount numeric not null default 0,
  fine_status text not null default 'none', -- none | unpaid | paid | waived
  override_note text
);
create index on public.loans(member_id);
create index on public.loans(book_id);
grant select, update on public.loans to authenticated;
grant all on public.loans to service_role;
alter table public.loans enable row level security;
create policy "own loans or librarian" on public.loans for select to authenticated
  using (member_id = auth.uid() or public.is_librarian());
create policy "librarian update loans" on public.loans for update to authenticated
  using (public.is_librarian()) with check (public.is_librarian());

create table public.holds (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  copy_id uuid references public.book_copies(id),
  status public.hold_status not null default 'waiting',
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  expires_at timestamptz
);
create index on public.holds(book_id, status);
grant select on public.holds to authenticated;
grant all on public.holds to service_role;
alter table public.holds enable row level security;
create policy "own holds or librarian" on public.holds for select to authenticated
  using (member_id = auth.uid() or public.is_librarian());

-- signup: profile + first user becomes librarian
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1)), new.email);
  if not exists (select 1 from public.user_roles where role = 'librarian') then
    insert into public.user_roles (user_id, role) values (new.id, 'librarian');
    update public.profiles set member_type = 'staff' where id = new.id;
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- helpers
create or replace function public.member_limit(_member uuid)
returns int language sql stable security definer set search_path = public as $$
  select case p.member_type when 'staff' then s.staff_limit else s.student_limit end
  from public.profiles p, public.library_settings s where p.id = _member
$$;

-- allocate an available copy to the oldest waiting hold for a book
create or replace function public.allocate_holds(_book uuid)
returns void language plpgsql security definer set search_path = public as $$
declare h record; c uuid; s public.library_settings;
begin
  select * into s from public.library_settings where id = 1;
  for h in select * from public.holds where book_id = _book and status = 'waiting' order by created_at loop
    select id into c from public.book_copies where book_id = _book and status = 'available' order by accession limit 1 for update skip locked;
    exit when c is null;
    update public.book_copies set status = 'on_hold' where id = c;
    update public.holds set status = 'ready', copy_id = c, ready_at = now(),
      expires_at = now() + make_interval(days => s.hold_pickup_days) where id = h.id;
  end loop;
end $$;

create or replace function public.expire_holds()
returns void language plpgsql security definer set search_path = public as $$
declare h record;
begin
  for h in select * from public.holds where status = 'ready' and expires_at < now() for update loop
    update public.holds set status = 'expired' where id = h.id;
    update public.book_copies set status = 'available' where id = h.copy_id and status = 'on_hold';
    perform public.allocate_holds(h.book_id);
  end loop;
end $$;

-- place hold (self, or librarian on behalf)
create or replace function public.place_hold(_book uuid, _member uuid default null)
returns public.holds language plpgsql security definer set search_path = public as $$
declare m uuid := coalesce(_member, auth.uid()); total int; cap int; active_holds int;
  used int; lim int; s public.library_settings; p public.profiles; r public.holds;
begin
  if m <> auth.uid() and not public.is_librarian() then raise exception 'Not allowed'; end if;
  perform public.expire_holds();
  select * into s from public.library_settings where id = 1;
  select * into p from public.profiles where id = m;
  if p.id is null or not p.active then raise exception 'Cannot place hold: member account is inactive'; end if;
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
end $$;

create or replace function public.cancel_hold(_hold uuid)
returns void language plpgsql security definer set search_path = public as $$
declare h public.holds;
begin
  select * into h from public.holds where id = _hold for update;
  if h.id is null then raise exception 'Hold not found'; end if;
  if h.member_id <> auth.uid() and not public.is_librarian() then raise exception 'Not allowed'; end if;
  if h.status not in ('waiting','ready') then raise exception 'Hold is no longer active'; end if;
  update public.holds set status = 'cancelled' where id = _hold;
  if h.copy_id is not null then
    update public.book_copies set status = 'available' where id = h.copy_id and status = 'on_hold';
    perform public.allocate_holds(h.book_id);
  end if;
end $$;

-- issue (librarian). _override allows soft blocks (overdue / unpaid fines) only
create or replace function public.issue_book(_member_code text, _copy_code text, _override boolean default false, _note text default null)
returns json language plpgsql security definer set search_path = public as $$
declare p public.profiles; c public.book_copies; b public.books; s public.library_settings;
  h public.holds; lim int; used int; total int; days int; due timestamptz; overdue int; unpaid numeric; lid uuid; scarce boolean;
begin
  if not public.is_librarian() then raise exception 'Only librarians can issue books'; end if;
  perform public.expire_holds();
  select * into s from public.library_settings where id = 1;
  select * into p from public.profiles where upper(member_code) = upper(trim(_member_code));
  if p.id is null then raise exception 'Cannot issue: member % not found', _member_code; end if;
  if not p.active then raise exception 'Cannot issue: member account is inactive'; end if;
  select * into c from public.book_copies where upper(accession) = upper(trim(_copy_code)) for update;
  if c.id is null then
    -- allow book barcode: pick available copy or the member's ready hold copy
    select bc.* into c from public.book_copies bc join public.books bk on bk.id = bc.book_id
      left join public.holds hh on hh.copy_id = bc.id and hh.status = 'ready'
      where upper(bk.barcode) = upper(trim(_copy_code))
        and (bc.status = 'available' or (bc.status = 'on_hold' and hh.member_id = p.id))
      order by (hh.member_id = p.id) desc nulls last, bc.accession limit 1 for update of bc;
  end if;
  if c.id is null then raise exception 'Cannot issue: no available copy found for %', _copy_code; end if;
  select * into b from public.books where id = c.book_id;
  select * into h from public.holds where copy_id = c.id and status = 'ready';
  if c.status = 'on_hold' then
    if h.member_id is distinct from p.id then raise exception 'Cannot issue: this copy is held for another member'; end if;
  elsif c.status <> 'available' then
    raise exception 'Cannot issue: copy % is %', c.accession, c.status;
  end if;
  if exists (select 1 from public.loans where member_id = p.id and book_id = b.id and returned_at is null) then
    raise exception 'Cannot issue: member already has a copy of this book'; end if;
  lim := public.member_limit(p.id);
  select (select count(*) from public.loans where member_id = p.id and returned_at is null)
       + (select count(*) from public.holds where member_id = p.id and status in ('waiting','ready')
            and not (book_id = b.id)) into used;
  if used >= lim then
    raise exception 'Cannot issue: % has % active books/holds (limit %)', p.member_type, used, lim; end if;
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
  -- collect own hold on this book (ready or waiting)
  update public.holds set status = 'collected' where member_id = p.id and book_id = b.id and status in ('ready','waiting');
  insert into public.loans (copy_id, book_id, member_id, due_at, issued_by, override_note)
    values (c.id, b.id, p.id, due, auth.uid(), case when _override then coalesce(_note,'override') end) returning id into lid;
  return json_build_object('loan_id', lid, 'title', b.title, 'accession', c.accession, 'member', p.full_name,
    'due_at', due, 'scarce', scarce, 'days', days);
end $$;

create or replace function public.return_book(_copy_code text)
returns json language plpgsql security definer set search_path = public as $$
declare c public.book_copies; l public.loans; b public.books; s public.library_settings; late int; fine numeric; nxt public.holds;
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
  perform public.allocate_holds(c.book_id);
  select * into nxt from public.holds where copy_id = c.id and status = 'ready';
  return json_build_object('title', b.title, 'accession', c.accession, 'location', b.location,
    'late_days', late, 'fine', fine, 'held_for', (select full_name || ' (' || member_code || ')' from public.profiles where id = nxt.member_id));
end $$;

grant execute on function public.place_hold(uuid, uuid), public.cancel_hold(uuid), public.issue_book(text,text,boolean,text),
  public.return_book(text), public.expire_holds(), public.is_librarian(), public.has_role(uuid, public.app_role) to authenticated;
revoke execute on function public.allocate_holds(uuid) from public, anon, authenticated;
