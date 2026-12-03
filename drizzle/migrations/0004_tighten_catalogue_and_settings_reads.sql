DROP POLICY IF EXISTS "read books" ON public.books;
CREATE POLICY "read books" ON public.books
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_librarian())
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
        AND p.active = true
    )
  );

DROP POLICY IF EXISTS "read copies" ON public.book_copies;
CREATE POLICY "read copies" ON public.book_copies
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_librarian())
    OR EXISTS (
      SELECT 1
      FROM public.loans AS l
      WHERE l.copy_id = book_copies.id
        AND l.member_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "read settings" ON public.library_settings;
CREATE POLICY "read settings" ON public.library_settings
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_librarian())
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
        AND p.active = true
    )
  );