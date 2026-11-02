-- Each copy gets its own specific barcode (defaults to its accession number).
ALTER TABLE public.book_copies ADD COLUMN IF NOT EXISTS barcode text;

-- Backfill existing copies: barcode starts out equal to the accession number.
UPDATE public.book_copies SET barcode = accession WHERE barcode IS NULL;

COMMENT ON COLUMN public.book_copies.barcode IS 'Per-copy barcode label; defaults to the accession number and may be re-set to the physical label code.';

-- Barcodes must be unique across all copies when set.
CREATE UNIQUE INDEX IF NOT EXISTS book_copies_barcode_key ON public.book_copies (barcode) WHERE barcode IS NOT NULL;