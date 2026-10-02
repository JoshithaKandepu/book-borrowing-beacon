
revoke execute on all functions in schema public from public, anon;
revoke execute on function public.handle_new_user(), public.guard_profile_update(), public.allocate_holds(uuid), public.member_limit(uuid) from authenticated;
grant execute on function public.place_hold(uuid, uuid), public.cancel_hold(uuid), public.issue_book(text,text,boolean,text),
  public.return_book(text), public.expire_holds(), public.is_librarian(), public.has_role(uuid, public.app_role) to authenticated;
