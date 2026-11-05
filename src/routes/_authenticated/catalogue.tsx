import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Plus, ScanLine, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LibrarianShell } from "@/components/AppShell";
import { BookSearch, type Avail, type BookRow } from "@/components/BookSearch";
import { BlockBanner } from "@/components/BlockBanner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { errMsg, type Copy } from "@/lib/library";

export const Route = createFileRoute("/_authenticated/catalogue")({
  head: () => ({
    meta: [
      { title: "Catalogue — Shelfmark" },
      { name: "description", content: "Manage books, copies, locations and thresholds." },
      { property: "og:title", content: "Catalogue — Shelfmark" },
      { property: "og:description", content: "Manage books, copies, locations and thresholds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Catalogue,
});

const bookSchema = z.object({
  barcode: z.string().trim().min(1, "Barcode required").max(40),
  title: z.string().trim().min(1, "Title required").max(200),
  author: z.string().trim().max(120),
  published_year: z.coerce.number().int().min(1000).max(2100).nullable(),
  subject: z.string().trim().max(80),
  class_level: z.string().trim().max(40),
  category: z.string().trim().max(60),
  price: z.coerce.number().positive("Price is required"),
  location: z.string().trim().min(1, "Location required").max(40),
  threshold: z.coerce.number().int().min(0).max(1000),
  source: z.enum(["purchased", "donated"]),
  copies: z.coerce.number().int().min(1).max(500),
});

const editSchema = z.object({
  barcode: z.string().trim().min(1, "Barcode required").max(40),
  title: z.string().trim().min(1, "Title required").max(200),
  author: z.string().trim().max(120),
  published_year: z.coerce.number().int().min(1000).max(2100).nullable(),
  subject: z.string().trim().max(80),
  class_level: z.string().trim().max(40),
  category: z.string().trim().max(60),
  price: z.coerce.number().positive("Price is required"),
  location: z.string().trim().min(1, "Location required").max(40),
  threshold: z.coerce.number().int().min(0).max(1000),
  source: z.enum(["purchased", "donated"]),
});

const empty = { barcode: "", title: "", author: "", published_year: "", subject: "", class_level: "", category: "", price: "", location: "", threshold: "2", source: "purchased", copies: "1" };

function Catalogue() {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Record<string, string>>(empty);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<BookRow | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [scan, setScan] = useState("");
  const scanRef = useRef<HTMLInputElement>(null);

  const scanLookup = useMutation({
    mutationFn: async (raw: string) => {
      const code = raw.trim();
      if (!code) throw new Error("Scan or type a barcode first");
      const [{ data: book, error: e1 }, { data: copyRow, error: e2 }] = await Promise.all([
        supabase.from("books").select("*").eq("barcode", code).maybeSingle(),
        supabase.from("book_copies").select("book_id").or(`accession.eq.${code},barcode.eq.${code}`).maybeSingle(),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      let target = book as Record<string, unknown> | null;
      if (!target && copyRow) {
        const { data: byId, error: e3 } = await supabase.from("books").select("*").eq("id", copyRow.book_id).maybeSingle();
        if (e3) throw e3;
        target = byId;
      }
      if (!target) throw new Error(`No book found for “${code}”`);
      const { data: av, error: e4 } = await supabase.rpc("book_availability");
      if (e4) throw e4;
      const a = (av as Avail[] | null)?.find((x) => x.book_id === target!["id"]);
      return { ...target, avail: a ?? { book_id: target["id"], total: 0, available: 0, issued: 0, on_hold: 0, active_holds: 0 } } as unknown as BookRow;
    },
    onSuccess: (b) => { setSelected(b); setScan(""); scanRef.current?.focus(); },
    onError: (e) => { toast.error(errMsg(e)); scanRef.current?.focus(); },
  });

  const add = useMutation({
    mutationFn: async () => {
      const p = bookSchema.safeParse({ ...form, published_year: form["published_year"] || null });
      if (!p.success) throw new Error(p.error.issues[0]?.message);
      const { copies, ...book } = p.data;
      const { data, error } = await supabase.from("books").insert(book).select().single();
      if (error) throw error;
      const rows = Array.from({ length: copies }, (_, i) => {
        const code = `${data.barcode}-${String(i + 1).padStart(3, "0")}`;
        return { book_id: data.id, accession: code, barcode: code };
      });
      const { error: e2 } = await supabase.from("book_copies").insert(rows);
      if (e2) throw e2;
    },
    onSuccess: () => { toast.success("Book added"); setAdding(false); setForm(empty); setErr(null); qc.invalidateQueries({ queryKey: ["books"] }); },
    onError: (e) => setErr(errMsg(e)),
  });

  const field = (k: string, label: string, type = "text") => (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input type={type} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="h-8" />
    </div>
  );

  return (
    <LibrarianShell
      title="Catalogue"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setBulkOpen(true)}><Upload /> Upload in bulk</Button>
          <Button size="sm" onClick={() => setAdding(true)}><Plus /> Add book</Button>
        </div>
      }
    >
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => { e.preventDefault(); scanLookup.mutate(scan); }}
      >
        <div className="w-full max-w-sm space-y-1">
          <Label className="text-xs" htmlFor="scan-barcode">Scan barcode</Label>
          <Input
            id="scan-barcode"
            ref={scanRef}
            value={scan}
            onChange={(e) => setScan(e.target.value)}
            placeholder="Scan a book barcode, then Enter"
            autoComplete="off"
            className="h-8"
          />
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => scanLookup.mutate(scan)} disabled={scanLookup.isPending}>
          <ScanLine /> {scanLookup.isPending ? "Looking up…" : "Find book"}
        </Button>
      </form>

      <BookSearch
        dense
        action={(b) => <Button size="sm" variant="ghost" onClick={() => setSelected(b)}>Manage</Button>}
      />

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Add book</DialogTitle></DialogHeader>
          {err && <BlockBanner title={err} />}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {field("barcode", "Barcode / unique ID *")}
            <div className="col-span-2">{field("title", "Title *")}</div>
            {field("author", "Author")}
            {field("published_year", "Published year", "number")}
            {field("subject", "Subject")}
            {field("class_level", "Class (e.g. Class 4)")}
            {field("category", "Category (Fiction…)")}
            {field("price", "Price (₹) *", "number")}
            {field("location", "Location (S04-R02) *")}
            {field("threshold", "Scarce threshold", "number")}
            {field("copies", "Number of copies *", "number")}
            <div className="space-y-1">
              <Label className="text-xs">Source</Label>
              <select className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm" value={form["source"]} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                <option value="purchased">Purchased</option>
                <option value="donated">Donated</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
            <Button onClick={() => add.mutate()} disabled={add.isPending}>Save book</Button>
          </div>
        </DialogContent>
      </Dialog>

      <BookSheet book={selected} onClose={() => setSelected(null)} />
      <BulkUpload open={bulkOpen} onOpenChange={setBulkOpen} />
    </LibrarianShell>
  );
}

function BookSheet({ book, onClose }: { book: BookRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [addN, setAddN] = useState("1");
  const [confirm, setConfirm] = useState<{ title: string; label: string; run: () => Promise<void> } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saveErr, setSaveErr] = useState<string | null>(null);

  useEffect(() => {
    if (!book) return;
    setForm({
      barcode: book.barcode ?? "",
      title: book.title ?? "",
      author: book.author ?? "",
      published_year: book.published_year != null ? String(book.published_year) : "",
      subject: book.subject ?? "",
      class_level: book.class_level ?? "",
      category: book.category ?? "",
      price: book.price != null ? String(book.price) : "",
      location: book.location ?? "",
      threshold: String(book.threshold ?? 2),
      source: book.source ?? "purchased",
    });
    setSaveErr(null);
  }, [book]);

  const saveDetails = useMutation({
    mutationFn: async () => {
      if (!book) throw new Error("No book selected");
      const p = editSchema.safeParse({ ...form, published_year: form["published_year"] || null });
      if (!p.success) throw new Error(p.error.issues[0]?.message);
      const oldBarcode = book.barcode ?? "";
      const { error } = await supabase.from("books").update(p.data).eq("id", book.id);
      if (error) throw error;
      // Keep per-copy barcodes in sync: copies still using the auto pattern from the old
      // barcode (or their accession) follow the new one; custom barcodes are left alone.
      if (p.data.barcode && oldBarcode && p.data.barcode !== oldBarcode) {
        const { data: cps, error: ce } = await supabase.from("book_copies").select("id, accession, barcode").eq("book_id", book.id);
        if (ce) throw ce;
        const stale = (cps ?? []).filter((c) => !c.barcode || c.barcode === c.accession || c.barcode.startsWith(`${oldBarcode}-`));
        await Promise.all(
          stale.map((c) => {
            const suffix = c.accession.split("-").pop() ?? "";
            const nb = `${p.data.barcode}-${suffix}`;
            if (nb === c.barcode) return Promise.resolve();
            return supabase.from("book_copies").update({ barcode: nb }).eq("id", c.id).then((r: { error: unknown }) => { if (r.error) throw r.error; });
          }),
        );
        if (stale.length) toast.success(`${stale.length} copy barcode${stale.length > 1 ? "s" : ""} updated to match the new barcode`);
      }
    },
    onSuccess: () => { toast.success("Book details saved"); setSaveErr(null); refresh(); },
    onError: (e) => setSaveErr(errMsg(e)),
  });

  const editField = (k: string, label: string, type = "text") => (
    <div className="space-y-1">
      <Label className="text-xs" htmlFor={`edit-${k}`}>{label}</Label>
      <Input id={`edit-${k}`} type={type} className="h-8" value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
    </div>
  );

  const copies = useQuery({
    enabled: !!book,
    queryKey: ["copies", book?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("book_copies").select("*").eq("book_id", book!.id).order("accession");
      if (error) throw error;
      return data as Copy[];
    },
  });

  const refresh = () => qc.invalidateQueries();

  async function addCopies() {
    const n = Math.min(Math.max(parseInt(addN) || 0, 1), 500);
    const existing = copies.data ?? [];
    const max = existing.reduce((m, c) => Math.max(m, parseInt(c.accession.split("-").pop() ?? "0") || 0), 0);
    const rows = Array.from({ length: n }, (_, i) => {
      const code = `${book!.barcode}-${String(max + i + 1).padStart(3, "0")}`;
      return { book_id: book!.id, accession: code, barcode: code };
    });
    const { error } = await supabase.from("book_copies").insert(rows);
    if (error) { toast.error(errMsg(error)); return; }
    toast.success(`${n} copies added`);
    refresh();
  }

  async function setStatus(c: Copy, status: "lost" | "damaged" | "withdrawn" | "available") {
    const { error } = await supabase.from("book_copies").update({ status }).eq("id", c.id);
    if (error) throw error;
    toast.success(`${c.accession} marked ${status}`);
    refresh();
  }

  const saveBarcode = useMutation({
    mutationFn: async (v: { c: Copy; barcode: string }) => {
      const { error } = await supabase.from("book_copies").update({ barcode: v.barcode }).eq("id", v.c.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => { toast.success(`Barcode for ${v.c.accession} set to ${v.barcode}`); refresh(); },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <Sheet open={!!book} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {book && (
          <>
            <SheetHeader>
              <SheetTitle>{book.title}</SheetTitle>
            </SheetHeader>
            {saveErr && <div className="mx-4 mt-2"><BlockBanner title={saveErr} /></div>}
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 px-4 text-sm">
              {editField("barcode", "Barcode / unique ID *")}
              <div className="col-span-2">{editField("title", "Title *")}</div>
              {editField("author", "Author")}
              {editField("published_year", "Published year", "number")}
              {editField("subject", "Subject")}
              {editField("class_level", "Class (e.g. Class 4)")}
              {editField("category", "Category (Fiction…)")}
              {editField("price", "Price (₹) *", "number")}
              {editField("location", "Location (S04-R02) *")}
              {editField("threshold", "Scarce threshold", "number")}
              <div className="space-y-1">
                <Label className="text-xs">Source</Label>
                <select className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm" value={form["source"] ?? "purchased"} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                  <option value="purchased">Purchased</option>
                  <option value="donated">Donated</option>
                </select>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 px-4">
              <Button size="sm" onClick={() => saveDetails.mutate()} disabled={saveDetails.isPending}>
                {saveDetails.isPending ? "Saving…" : "Save details"}
              </Button>
              <span className="text-xs text-muted-foreground">Saved edits apply everywhere in the library.</span>
            </div>
            <div className="mt-4 flex items-end gap-2 px-4">
              <div className="space-y-1">
                <Label className="text-xs">Add copies</Label>
                <Input type="number" className="h-8 w-24" value={addN} onChange={(e) => setAddN(e.target.value)} />
              </div>
              <Button size="sm" onClick={addCopies}>Add</Button>
              <Button
                size="sm"
                variant="destructive"
                className="ml-auto"
                onClick={() =>
                  setConfirm({
                    title: `Delete “${book.title}” and all its copies?`,
                    label: "Delete book",
                    run: async () => {
                      const { error } = await supabase.from("books").delete().eq("id", book.id);
                      if (error) throw new Error("Cannot delete: this book has loan history. Withdraw its copies instead.");
                      toast.success("Book deleted");
                      onClose();
                      refresh();
                    },
                  })
                }
              >
                Delete book
              </Button>
            </div>
            <div className="mt-4 px-4 pb-6">
              <table className="data-table rounded border">
                <thead><tr><th>Accession</th><th>Barcode</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {copies.data?.map((c) => (
                    <tr key={`${c.id}-${c.barcode ?? ""}`}>
                      <td className="kbd-code">{c.accession}</td>
                      <td>
                        <Input
                          aria-label={`Barcode for ${c.accession}`}
                          className="kbd-code h-7 w-28 px-1 text-xs"
                          defaultValue={c.barcode ?? c.accession}
                          onBlur={(e) => {
                            const v = e.target.value.trim();
                            if (v && v !== (c.barcode ?? c.accession)) saveBarcode.mutate({ c, barcode: v });
                          }}
                        />
                      </td>
                      <td className="text-xs uppercase">{c.status.replace("_", " ")}</td>
                      <td className="text-right">
                        {c.status === "available" ? (
                          <select
                            className="h-7 rounded border bg-background px-1 text-xs"
                            value=""
                            onChange={(e) => {
                              const st = e.target.value as "lost" | "damaged" | "withdrawn";
                              if (st) setConfirm({ title: `Mark ${c.accession} as ${st}?`, label: `Mark ${st}`, run: () => setStatus(c, st) });
                            }}
                          >
                            <option value="">Mark as…</option>
                            <option value="damaged">Damaged</option>
                            <option value="lost">Lost</option>
                            <option value="withdrawn">Withdrawn</option>
                          </select>
                        ) : ["lost", "damaged", "withdrawn"].includes(c.status) ? (
                          <Button size="sm" variant="ghost" onClick={() => setConfirm({ title: `Restore ${c.accession} to available?`, label: "Restore", run: () => setStatus(c, "available") })}>
                            Restore
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <ConfirmDialog
          open={!!confirm}
          onOpenChange={(o) => !o && setConfirm(null)}
          title={confirm?.title ?? ""}
          confirmLabel={confirm?.label ?? "Confirm"}
          onConfirm={() => { confirm?.run().catch((e) => toast.error(errMsg(e))); }}
        />
      </SheetContent>
    </Sheet>
  );
}

const CSV_COLUMNS = ["barcode", "title", "author", "published_year", "subject", "class_level", "category", "price", "location", "threshold", "source", "copies"] as const;

/** Minimal CSV parser: handles quoted fields and commas inside quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function BulkUpload({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [results, setResults] = useState<{ ok: number; errors: string[] } | null>(null);

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a CSV file first");
      const rows = parseCsv(await file.text());
      if (rows.length === 0) throw new Error("The file is empty");
      const header = rows[0]!.map((h) => h.trim().toLowerCase());
      const dataRows = header.includes("barcode") && header.includes("title") ? rows.slice(1) : rows;
      let ok = 0;
      const errors: string[] = [];
      for (let i = 0; i < dataRows.length; i++) {
        const r = dataRows[i]!;
        const rec: Record<string, string> = {};
        CSV_COLUMNS.forEach((col, j) => { rec[col] = (r[j] ?? "").trim(); });
        const p = bookSchema.safeParse({ ...rec, published_year: rec["published_year"] || null, threshold: rec["threshold"] || "2", source: rec["source"] || "purchased", copies: rec["copies"] || "1" });
        if (!p.success) { errors.push(`Row ${i + 1}: ${p.error.issues[0]?.message}`); continue; }
        const { copies, ...book } = p.data;
        const { data, error } = await supabase.from("books").insert(book).select().single();
        if (error) { errors.push(`Row ${i + 1} (${rec["barcode"]}): ${errMsg(error)}`); continue; }
        const copyRows = Array.from({ length: copies }, (_, k) => {
          const code = `${data.barcode}-${String(k + 1).padStart(3, "0")}`;
          return { book_id: data.id, accession: code, barcode: code };
        });
        const { error: e2 } = await supabase.from("book_copies").insert(copyRows);
        if (e2) { errors.push(`Row ${i + 1} (${rec["barcode"]}): copies failed — ${errMsg(e2)}`); continue; }
        ok++;
      }
      return { ok, errors };
    },
    onSuccess: (res) => {
      setResults(res);
      if (res.ok > 0) { toast.success(`${res.ok} book${okPlural(res.ok)} uploaded`); qc.invalidateQueries({ queryKey: ["books"] }); }
      if (res.errors.length > 0) toast.error(`${res.errors.length} row${okPlural(res.errors.length)} failed`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const okPlural = (n: number) => (n === 1 ? "" : "s");

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setFile(null); setResults(null); } }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Upload books in bulk (CSV)</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">
          One book per row, columns in this order (a header row is optional):
        </p>
        <p className="kbd-code rounded border bg-muted/50 p-2 text-xs">barcode, title, author, published_year, subject, class_level, category, price, location, threshold, source, copies</p>
        <p className="text-xs text-muted-foreground">
          Required: barcode, title, price, location. Defaults: threshold 2, source purchased, copies 1. Source must be “purchased” or “donated”.
        </p>
        <Input type="file" accept=".csv,text/csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResults(null); }} />
        {results && (
          <div className="space-y-2">
            <BlockBanner kind={results.errors.length === 0 ? "ok" : "warn"} title={`${results.ok} uploaded, ${results.errors.length} failed`} />
            {results.errors.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded border p-2 text-xs text-destructive">
                {results.errors.map((e, i) => <div key={i}>{e}</div>)}
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={() => upload.mutate()} disabled={!file || upload.isPending}>
            {upload.isPending ? "Uploading…" : "Upload"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
