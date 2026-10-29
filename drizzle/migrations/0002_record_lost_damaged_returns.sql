ALTER TABLE public.loans ADD COLUMN return_condition text;
ALTER TABLE public.loans ADD CONSTRAINT loans_return_condition_check CHECK (return_condition IN ('lost', 'damaged'));
COMMENT ON COLUMN public.loans.return_condition IS 'Lost or damaged condition recorded when closing a loan; null for normal returns.';
CREATE OR REPLACE FUNCTION public.report_copy_condition(_copy_code text, _condition text)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result json; c public.book_copies;
BEGIN
  IF NOT public.is_librarian() THEN RAISE EXCEPTION 'Only librarians can record lost or damaged books'; END IF;
  IF _condition IS NULL OR _condition NOT IN ('lost', 'damaged') THEN RAISE EXCEPTION 'Choose lost or damaged'; END IF;
  SELECT * INTO c FROM public.book_copies WHERE upper(accession) = upper(trim(_copy_code)) FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Copy % not found', _copy_code; END IF;
  result := public.return_book(_copy_code);
  UPDATE public.loans SET return_condition = _condition WHERE id = (
    SELECT id FROM public.loans WHERE copy_id = c.id ORDER BY returned_at DESC NULLS LAST LIMIT 1
  );
  UPDATE public.book_copies SET status = _condition::public.copy_status WHERE id = c.id;
  RETURN (result::jsonb || jsonb_build_object('condition', _condition))::json;
END;
$$;
REVOKE ALL ON FUNCTION public.report_copy_condition(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_copy_condition(text, text) TO authenticated, service_role;