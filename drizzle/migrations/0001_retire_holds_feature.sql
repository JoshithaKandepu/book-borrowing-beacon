DROP FUNCTION IF EXISTS public.place_hold CASCADE;
DROP FUNCTION IF EXISTS public.cancel_hold CASCADE;
DROP FUNCTION IF EXISTS public.expire_holds CASCADE;
UPDATE public.book_copies SET status = 'available' WHERE status = 'on_hold';
REVOKE ALL ON public.holds FROM anon, authenticated;
COMMENT ON TABLE public.holds IS 'DEPRECATED: holds feature removed; table retained, no longer used';
COMMENT ON COLUMN public.library_settings.hold_percent IS 'DEPRECATED: holds feature removed';
COMMENT ON COLUMN public.library_settings.hold_pickup_days IS 'DEPRECATED: holds feature removed';