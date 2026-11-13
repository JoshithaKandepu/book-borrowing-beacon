import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { CircleHelp, ScanLine, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LibrarianShell } from "@/components/AppShell";
import { useBooks } from "@/components/BookSearch";
import { BlockBanner } from "@/components/BlockBanner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { daysUntil, errMsg, fmtDate, loanFine, rupees, useSettings, type Profile } from "@/lib/library";

export const Route = createFileRoute("/_authenticated/desk")({
  head: () => ({
    meta: [
      { title: "Circulation Desk — Shelfmark" },
      { name: "description", content: "Issue and return books, and see overdue items." },
      { property: "og:title", content: "Circulation Desk — Shelfmark" },
      { property: "og:description", content: "Issue and return books, and see overdue items." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Desk,
});

type IssueResult = { title: string; accession: string; member: string; due_at: string; scarce: boolean; days: number };
type ReturnResult = { title: string; accession: string; location: string; late_days: number; fine: number; condition?: "lost" | "damaged" };
type ScanResult = { accession: string; title: string; location: string; member: string; member_code: string; issued_at: string; due_at: string };

function useMemberLookup(code: string) {
  return useQuery({
    enabled: code.trim().length >= 2,
    queryKey: ["member-lookup", code.trim().toUpperCase()],
    queryFn: async () => {
      const { data: p } = await supabase.from("profiles").select("*").ilike("member_code", code.trim()).maybeSingle();
      if (!p) return null;
      const loans = await supabase
        .from("loans")
        .select("*, books(title)")
        .eq("member_id", p.id)
        .or("returned_at.is.null,fine_status.eq.unpaid");
      return { profile: p as Profile, loans: loans.data ?? [] };
    },
  });
}

function Desk() {
  const qc = useQueryClient();
  const settings = useSettings();
  const s = settings.data;
  const fine = Number(s?.fine_per_day ?? 5);

  const [memberCode, setMemberCode] = useState("");
  const [copyCode, setCopyCode] = useState("");
  const [bookName, setBookName] = useState("");
  const [issueScanCode, setIssueScanCode] = useState("");
  const [issueScanErr, setIssueScanErr] = useState<string | null>(null);
  const [issueErr, setIssueErr] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssueResult | null>(null);
  const [override, setOverride] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const [retCode, setRetCode] = useState("");
  const [retErr, setRetErr] = useState<string | null>(null);
  const [returned, setReturned] = useState<ReturnResult | null>(null);
  const [scanCode, setScanCode] = useState("");
  const [scanFound, setScanFound] = useState<ScanResult | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const issueScanRef = useRef<HTMLInputElement>(null);
  const [conditionConfirm, setConditionConfirm] = useState<{ code: string; condition: "lost" | "damaged" } | null>(null);

  const member = useMemberLookup(memberCode);
  const catalogue = useBooks();
  const bookMatches = (catalogue.data ?? []).filter((book) =>
    [book.title, book.author].some((value) => value?.toLowerCase().includes(bookName.trim().toLowerCase())),
  ).slice(0, 8);
  const m = member.data;
  const activeLoans = m?.loans.filter((l) => !l.returned_at) ?? [];
  const limit = m?.profile.member_type === "staff" ? s?.staff_limit ?? 5 : s?.student_limit ?? 2;
  const used = activeLoans.length;
  const atLimit = !!m && used >= limit;

  const dash = useQuery({
    queryKey: ["desk"],
    queryFn: async () => {
      const [open, recent] = await Promise.all([
        supabase.from("loans").select("*, books(title), book_copies(accession), profiles(full_name, member_code, member_type)").is("returned_at", null).order("due_at"),
        supabase.from("loans").select("*, books(title), profiles(full_name, member_code)").order("issued_at", { ascending: false }).limit(8),
      ]);
      return { open: open.data ?? [], recent: recent.data ?? [] };
    },
  });

  const issue = useMutation({
    mutationFn: async (opts: { override: boolean; note?: string }) => {
      const { data, error } = await supabase.rpc("issue_book", {
        _member_code: memberCode,
        _copy_code: copyCode,
        _override: opts.override,
        ...(opts.note ? { _note: opts.note } : {}),
      });
      if (error) throw error;
      return data as unknown as IssueResult;
    },
    onSuccess: (r) => {
      setIssued(r);
      setIssueErr(null);
      setCopyCode("");
      setOverride(null);
      setNote("");
      toast.success(`Issued ${r.title}`);
      qc.invalidateQueries();
    },
    onError: (e) => {
      const msg = errMsg(e);
      setIssued(null);
      if (msg.startsWith("OVERRIDE:")) setOverride(msg.replace("OVERRIDE:", "").trim());
      else setIssueErr(msg);
    },
  });

  const issueScan = useMutation({
    mutationFn: async (raw: string) => {
      const code = raw.trim();
      if (!code) throw new Error("Scan or type a barcode first");
      const { data: byAccession, error: accessionError } = await supabase
        .from("book_copies")
        .select("accession")
        .eq("accession", code)
        .maybeSingle();
      if (accessionError) throw accessionError;
      if (byAccession) return byAccession.accession as string;
      const { data: byBarcode, error: barcodeError } = await supabase
        .from("book_copies")
        .select("accession")
        .eq("barcode", code)
        .maybeSingle();
      if (barcodeError) throw barcodeError;
      // Keep book-level barcodes intact; issue_book can select an available copy for them.
      return (byBarcode?.accession as string | undefined) ?? code;
    },
    onSuccess: (code) => {
      setCopyCode(code);
      setIssueScanCode("");
      setIssueScanErr(null);
      setIssueErr(null);
      issueScanRef.current?.focus();
    },
    onError: (error) => setIssueScanErr(errMsg(error)),
  });

  const chooseBook = (barcode: string) => {
    setCopyCode(barcode);
    setBookName("");
    setIssueErr(null);
    setIssueScanErr(null);
  };

  const ret = useMutation({
    mutationFn: async (opts: { code: string; condition?: "lost" | "damaged" }) => {
      const { data, error } = opts.condition
        ? await supabase.rpc("report_copy_condition", { _copy_code: opts.code, _condition: opts.condition })
        : await supabase.rpc("return_book", { _copy_code: opts.code });
      if (error) throw error;
      return data as unknown as ReturnResult;
    },
    onSuccess: (r) => {
      setReturned(r);
      setRetErr(null);
      setRetCode("");
      setScanFound(null);
      qc.invalidateQueries();
    },
    onError: (e) => { setReturned(null); setRetErr(errMsg(e)); },
  });

  const scanLookup = useMutation({
    mutationFn: async (raw: string): Promise<ScanResult> => {
      const code = raw.trim();
      if (!code) throw new Error("Scan or type a barcode first");
      const loanSelect = "*, book_copies(accession), books(title, location), profiles(full_name, member_code, member_type)";
      let loanRow: Record<string, unknown> | null = null;
      const { data: copyRow, error: e1 } = await supabase.from("book_copies").select("id, accession").or(`accession.eq.${code},barcode.eq.${code}`).maybeSingle();
      if (e1) throw e1;
      if (copyRow) {
        const { data, error } = await supabase.from("loans").select(loanSelect).eq("copy_id", copyRow.id).is("returned_at", null).maybeSingle();
        if (error) throw error;
        if (!data) throw new Error(`Copy ${copyRow.accession} is not currently issued`);
        loanRow = data as Record<string, unknown>;
      } else {
        const { data: book, error: e2 } = await supabase.from("books").select("id").eq("barcode", code).maybeSingle();
        if (e2) throw e2;
        if (!book) throw new Error(`No book found for “${code}”`);
        const { data, error } = await supabase.from("loans").select(loanSelect).eq("book_id", book.id).is("returned_at", null).order("issued_at");
        if (error) throw error;
        const rows = (data ?? []) as Record<string, unknown>[];
        if (rows.length === 0) throw new Error("No copy of this book is out on loan — nothing to return");
        if (rows.length > 1) {
          const firstCopies = rows[0]!["book_copies"] as { accession: string } | null;
          throw new Error(`${rows.length} copies of this book are out. Scan the copy accession (e.g. ${firstCopies?.accession ?? ""})`);
        }
        loanRow = rows[0]!;
      }
      const l = loanRow as {
        book_copies: { accession: string } | null;
        books: { title: string; location: string } | null;
        profiles: { full_name: string; member_code: string; member_type: string } | null;
        issued_at: string; due_at: string;
      };
      return {
        accession: l.book_copies?.accession ?? "",
        title: l.books?.title ?? "",
        location: l.books?.location ?? "",
        member: l.profiles?.full_name ?? "",
        member_code: l.profiles?.member_code ?? "",
        issued_at: l.issued_at,
        due_at: l.due_at,
      };
    },
    onSuccess: (r) => {
      setScanFound(r);
      setRetCode(r.accession);
      setRetErr(null);
      setReturned(null);
      setScanCode("");
      scanRef.current?.focus();
    },
    onError: () => {
      setScanFound(null);
      scanRef.current?.focus();
    },
  });

  const overdue = dash.data?.open.filter((l) => daysUntil(l.due_at) < 0) ?? [];
  const dueToday = dash.data?.open.filter((l) => daysUntil(l.due_at) === 0) ?? [];

  return (
    <LibrarianShell title="Circulation desk">
      <div className="mb-5 grid grid-cols-3 gap-px overflow-hidden rounded-md border bg-border">
        {[
          { k: "Issued now", v: dash.data?.open.length ?? 0 },
          { k: "Overdue", v: overdue.length, danger: overdue.length > 0 },
          { k: "Due today", v: dueToday.length },
        ].map((x) => (
          <div key={x.k} className="bg-card px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{x.k}</div>
            <div className={`kbd-code mt-1 text-2xl font-semibold ${x.danger ? "text-destructive" : ""}`}>{x.v}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        {/* ISSUE */}
        <section className="panel">
          <div className="panel-title">Issue book</div>
          <form
            className="flex items-end gap-2 border-b p-4 pb-3"
            onSubmit={(e) => { e.preventDefault(); issueScan.mutate(issueScanCode); }}
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="issue-scan" className="text-xs">Scan issue barcode</Label>
              <Input
                id="issue-scan"
                ref={issueScanRef}
                className="kbd-code"
                value={issueScanCode}
                onChange={(e) => { setIssueScanCode(e.target.value); setIssueScanErr(null); }}
                placeholder="Scan a copy or book barcode, then Enter"
                autoComplete="off"
              />
            </div>
            <Button type="button" variant="outline" onClick={() => issueScan.mutate(issueScanCode)} disabled={issueScan.isPending}>
              <ScanLine /> {issueScan.isPending ? "Looking up…" : "Use barcode"}
            </Button>
          </form>
          <div className="space-y-2 border-b p-4">
            <div className="space-y-1.5">
              <Label htmlFor="issue-book-name" className="text-xs">Find by book name</Label>
              <Input
                id="issue-book-name"
                value={bookName}
                onChange={(e) => setBookName(e.target.value)}
                placeholder="Search title or author"
                autoComplete="off"
              />
            </div>
            {bookName.trim() && (
              <div className="max-h-56 overflow-y-auto rounded border" aria-label="Book search results">
                {catalogue.isLoading ? (
                  <p className="px-3 py-2 text-sm text-muted-foreground">Searching catalogue…</p>
                ) : bookMatches.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-muted-foreground">No books match “{bookName}”.</p>
                ) : bookMatches.map((book) => (
                  <Button
                    key={book.id}
                    type="button"
                    variant="ghost"
                    className="h-auto w-full justify-between rounded-none border-b px-3 py-2 text-left last:border-b-0"
                    onClick={() => chooseBook(book.barcode)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{book.title}</span>
                      {book.author && <span className="block truncate text-xs text-muted-foreground">{book.author}</span>}
                    </span>
                    <span className="kbd-code shrink-0 pl-3 text-xs text-muted-foreground">{book.avail.available} available</span>
                  </Button>
                ))}
              </div>
            )}
          </div>
          <form
            className="space-y-4 p-4"
            onSubmit={(e) => { e.preventDefault(); setIssueErr(null); issue.mutate({ override: false }); }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Member ID (scan card)</Label>
                <Input className="kbd-code" value={memberCode} onChange={(e) => { setMemberCode(e.target.value); setIssueErr(null); setIssued(null); }} placeholder="M1001" autoFocus />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="issue-copy-code">Copy accession or book barcode</Label>
                <Input id="issue-copy-code" className="kbd-code" value={copyCode} onChange={(e) => { setCopyCode(e.target.value); setIssueErr(null); }} placeholder="BK0001-001" />
              </div>
            </div>

            {issueScanErr && <BlockBanner title={issueScanErr} />}
            {memberCode.trim().length >= 2 && member.isFetched && !m && (
              <BlockBanner title={`Cannot issue: no member with ID ${memberCode.trim().toUpperCase()}`} />
            )}
            {m && (
              <div className="rounded border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted px-3 py-2 text-sm">
                  <div>
                    <span className="font-semibold">{m.profile.full_name}</span>{" "}
                    <span className="kbd-code text-muted-foreground">{m.profile.member_code}</span>{" "}
                    <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent-foreground">{m.profile.member_type}</span>
                    {m.profile.class_name && <span className="ml-1 text-xs text-muted-foreground">{m.profile.class_name}</span>}
                  </div>
                  <div className="kbd-code">
                    <span className={used >= limit ? "font-semibold text-destructive" : ""}>{used}</span> / {limit} slots
                  </div>
                </div>
                <table className="data-table">
                  <tbody>
                    {activeLoans.map((l) => {
                      const d = daysUntil(l.due_at);
                      return (
                        <tr key={l.id}>
                          <td>{l.books?.title}</td>
                          <td className="kbd-code">due {fmtDate(l.due_at)}</td>
                          <td className={`kbd-code text-right ${d < 0 ? "text-destructive" : ""}`}>
                            {d < 0 ? `${-d}d late · ${rupees(loanFine(l, fine))}` : `${d}d left`}
                          </td>
                        </tr>
                      );
                    })}
                    {activeLoans.length === 0 && (
                      <tr><td className="text-muted-foreground">No active books.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {m && !m.profile.active && <BlockBanner title="Cannot issue: member account is inactive" />}
            {atLimit && (
              <BlockBanner title={`Cannot issue: ${m.profile.member_type} has ${used} active books`}>
                Limit for {m.profile.member_type}s is {limit}. A book must be returned first.
              </BlockBanner>
            )}
            {issueErr && <BlockBanner title={issueErr} />}
            {issued && (
              <BlockBanner kind="ok" title={`Issued “${issued.title}” (${issued.accession}) to ${issued.member}`}>
                Due <b>{fmtDate(issued.due_at)}</b> · {issued.days}-day loan{issued.scarce ? " (scarce book — shortened period)" : ""}
              </BlockBanner>
            )}
            <div className="flex justify-end">
              <Button type="submit" disabled={!m || !copyCode.trim() || atLimit || !m.profile.active || issue.isPending}>
                {issue.isPending ? "Issuing…" : "Issue book"}
              </Button>
            </div>
          </form>
        </section>

        {/* RETURN */}
        <section className="panel">
          <div className="panel-title">Return book</div>
          <form
            className="flex items-end gap-2 border-b p-4 pb-3"
            onSubmit={(e) => { e.preventDefault(); scanLookup.mutate(scanCode); }}
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="return-scan" className="text-xs">Scan barcode</Label>
              <Input
                id="return-scan"
                ref={scanRef}
                className="kbd-code"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder="Scan a book barcode or copy accession, then Enter"
                autoComplete="off"
              />
            </div>
            <Button type="button" variant="outline" onClick={() => scanLookup.mutate(scanCode)} disabled={scanLookup.isPending}>
              <ScanLine /> {scanLookup.isPending ? "Looking up…" : "Find copy"}
            </Button>
          </form>
          <form className="space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); ret.mutate({ code: retCode.trim() }); }}>
            <div className="space-y-1.5">
              <Label htmlFor="return-copy">Copy accession</Label>
              <Input id="return-copy" className="kbd-code" value={retCode} onChange={(e) => { setRetCode(e.target.value); setRetErr(null); setReturned(null); setScanFound(null); }} placeholder="BK0001-001" />
            </div>
            {scanLookup.isError && <BlockBanner title={errMsg(scanLookup.error)} />}
            {scanFound && (
              <div className="rounded border bg-muted/40 p-3 text-sm">
                <div className="font-semibold">“{scanFound.title}” <span className="kbd-code">{scanFound.accession}</span></div>
                <div className="mt-0.5 text-muted-foreground">
                  Issued to {scanFound.member} <span className="kbd-code">{scanFound.member_code}</span> · due {fmtDate(scanFound.due_at)}
                </div>
                {daysUntil(scanFound.due_at) < 0 && (
                  <div className="kbd-code mt-0.5 text-destructive">
                    {-daysUntil(scanFound.due_at)}d late · fine {rupees(-daysUntil(scanFound.due_at) * fine)}
                  </div>
                )}
              </div>
            )}
            {retErr && <BlockBanner title={retErr} />}
            {returned && (
              <>
                <BlockBanner kind="ok" title={returned.condition ? `Marked ${returned.condition}` : `Place on shelf ${returned.location}`}>
                  “{returned.title}” ({returned.accession}) {returned.condition ? `recorded as ${returned.condition}. Loan closed; copy unavailable for borrowing.` : "returned."}
                </BlockBanner>
                {returned.fine > 0 && (
                  <BlockBanner title={`Fine due: ${rupees(returned.fine)}`}>{returned.late_days} days late × {rupees(fine)}/day. Collect on the Fines page.</BlockBanner>
                )}
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={!retCode.trim() || ret.isPending} onClick={() => setConditionConfirm({ code: retCode.trim(), condition: "lost" })}><CircleHelp /> Lost</Button>
              <Button type="button" variant="outline" disabled={!retCode.trim() || ret.isPending} onClick={() => setConditionConfirm({ code: retCode.trim(), condition: "damaged" })}><TriangleAlert /> Damaged</Button>
              <Button type="submit" variant="secondary" disabled={!retCode.trim() || ret.isPending}>{ret.isPending ? "Recording…" : "Return book"}</Button>
            </div>
          </form>
        </section>
      </div>

      <section className="panel mt-5 overflow-x-auto">
        <div className="panel-title">Overdue ({overdue.length})</div>
        <table className="data-table">
          <thead><tr><th>Member</th><th>Book</th><th>Due</th><th className="text-right">Fine</th></tr></thead>
          <tbody>
            {overdue.length === 0 && <tr><td colSpan={4} className="text-muted-foreground">Nothing overdue.</td></tr>}
            {overdue.map((l) => (
              <tr key={l.id}>
                <td>{l.profiles?.full_name} <span className="kbd-code text-muted-foreground">{l.profiles?.member_code}</span></td>
                <td>{l.books?.title} <span className="kbd-code text-muted-foreground">{l.book_copies?.accession}</span></td>
                <td className="kbd-code text-destructive">{-daysUntil(l.due_at)}d late</td>
                <td className="kbd-code text-right">{rupees(loanFine(l, fine))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <ConfirmDialog
        open={!!conditionConfirm}
        onOpenChange={(o) => !o && setConditionConfirm(null)}
        title={`Mark ${conditionConfirm?.code ?? "copy"} as ${conditionConfirm?.condition ?? "lost"}?`}
        description="This closes the current loan and removes the copy from available stock. Any overdue fine is kept; no additional lost or damage charge is added."
        confirmLabel={`Mark ${conditionConfirm?.condition ?? "lost"}`}
        onConfirm={() => {
          if (!conditionConfirm || ret.isPending) return;
          setRetErr(null);
          ret.mutate(conditionConfirm);
          setConditionConfirm(null);
        }}
      />

      <ConfirmDialog
        open={!!override}
        onOpenChange={(o) => !o && setOverride(null)}
        title="Override and issue anyway?"
        description={<BlockBanner kind="warn" title={override ?? ""}>Overrides are recorded against your name.</BlockBanner>}
        confirmLabel="Override & issue"
        onConfirm={() => issue.mutate({ override: true, note: note.trim() || "override" })}
      >
        <div className="space-y-1.5">
          <Label>Reason (optional)</Label>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </div>
      </ConfirmDialog>
    </LibrarianShell>
  );
}
