import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { MemberShell } from "@/components/AppShell";
import { BookSearch, type BookRow } from "@/components/BookSearch";
import { BlockBanner } from "@/components/BlockBanner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { daysUntil, errMsg, fmtDate, holdCap, loanFine, rupees, useMe, useSettings } from "@/lib/library";

export const Route = createFileRoute("/_authenticated/my")({
  head: () => ({
    meta: [
      { title: "My Books — Shelfmark Library" },
      { name: "description", content: "Your issued books, due dates, holds and fines." },
      { property: "og:title", content: "My Books — Shelfmark Library" },
      { property: "og:description", content: "Your issued books, due dates, holds and fines." },
    ],
  }),
  component: MyBooks,
});

function MyBooks() {
  const me = useMe();
  const settings = useSettings();
  const qc = useQueryClient();
  const uid = me.data?.user.id;
  const [holdBook, setHoldBook] = useState<BookRow | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [block, setBlock] = useState<string | null>(null);

  const data = useQuery({
    enabled: !!uid,
    queryKey: ["my", uid],
    queryFn: async () => {
      await supabase.rpc("expire_holds");
      const [loans, holds] = await Promise.all([
        supabase.from("loans").select("*, books(title, author, location), book_copies(accession)").eq("member_id", uid!).order("issued_at", { ascending: false }),
        supabase.from("holds").select("*, books(title, location)").eq("member_id", uid!).order("created_at", { ascending: false }),
      ]);
      if (loans.error) throw loans.error;
      if (holds.error) throw holds.error;
      return { loans: loans.data, holds: holds.data };
    },
  });

  const placeHold = useMutation({
    mutationFn: async (bookId: string) => {
      const { error } = await supabase.rpc("place_hold", { _book: bookId });
      if (error) throw error;
    },
    onSuccess: () => {
      setBlock(null);
      toast.success("Hold placed");
      qc.invalidateQueries();
    },
    onError: (e) => setBlock(errMsg(e)),
  });

  const cancelHold = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("cancel_hold", { _hold: id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Hold cancelled"); qc.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });

  const s = settings.data;
  const profile = me.data?.profile;
  const fine = Number(s?.fine_per_day ?? 5);
  const active = data.data?.loans.filter((l) => !l.returned_at) ?? [];
  const history = data.data?.loans.filter((l) => l.returned_at) ?? [];
  const activeHolds = data.data?.holds.filter((h) => h.status === "waiting" || h.status === "ready") ?? [];
  const limit = profile?.member_type === "staff" ? s?.staff_limit ?? 5 : s?.student_limit ?? 2;
  const used = active.length + activeHolds.length;
  const owed = (data.data?.loans ?? []).reduce(
    (sum, l) => sum + (l.returned_at ? (l.fine_status === "unpaid" ? Number(l.fine_amount) : 0) : loanFine(l, fine)),
    0,
  );

  return (
    <MemberShell>
      <div className="mb-5 flex items-end justify-between">
        <div>
          <div className="text-sm text-muted-foreground">Hello,</div>
          <h1 className="text-2xl font-semibold">{profile?.full_name}</h1>
        </div>
        <div className="text-right">
          <div className="kbd-code text-muted-foreground">MEMBER ID</div>
          <div className="kbd-code text-base font-semibold">{profile?.member_code}</div>
        </div>
      </div>

      {/* My Books card */}
      <section className="panel">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="font-semibold">My Books</h2>
          <div className="text-sm">
            <span className="kbd-code font-semibold">{used}</span>
            <span className="text-muted-foreground"> of {limit} used</span>
            {activeHolds.length > 0 && <span className="text-muted-foreground"> (incl. {activeHolds.length} hold)</span>}
          </div>
        </div>
        <div className="space-y-3 p-4">
          {used >= limit && (
            <BlockBanner title={`Limit reached: you have ${used} of ${limit} books/holds`}>
              Return a book or cancel a hold before borrowing another.
            </BlockBanner>
          )}
          {owed > 0 && <BlockBanner kind="warn" title={`Fines due: ${rupees(owed)}`}>Pay at the library desk.</BlockBanner>}
          {active.length === 0 && activeHolds.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {profile?.member_type === "staff"
                ? "No books issued. Search below and place a hold, or ask the librarian."
                : "No books issued. Ask the librarian to issue one."}
            </p>
          )}
          {active.map((l) => {
            const d = daysUntil(l.due_at);
            const f = loanFine(l, fine);
            return (
              <div key={l.id} className="flex items-center justify-between gap-4 rounded border p-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{l.books?.title}</div>
                  <div className="kbd-code text-muted-foreground">{l.book_copies?.accession} · issued {fmtDate(l.issued_at)}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-sm">Due {fmtDate(l.due_at)}</div>
                  <div className={`kbd-code ${d < 0 ? "text-destructive" : d <= 3 ? "text-warning" : "text-muted-foreground"}`}>
                    {d < 0 ? `${-d} days overdue · ${rupees(f)}` : d === 0 ? "due today" : `${d} days left`}
                  </div>
                </div>
              </div>
            );
          })}
          {activeHolds.map((h) => (
            <div key={h.id} className="flex items-center justify-between gap-4 rounded border border-dashed p-3">
              <div className="min-w-0">
                <div className="truncate font-medium">{h.books?.title}</div>
                <div className="text-xs text-muted-foreground">
                  {h.status === "ready" ? (
                    <span className="font-semibold text-success">Ready to collect at {h.books?.location} — by {fmtDate(h.expires_at)}</span>
                  ) : (
                    <>On hold · waiting for a copy (placed {fmtDate(h.created_at)})</>
                  )}
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setCancelId(h.id)}>Cancel</Button>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6">
        <h2 className="mb-2 font-semibold">Search the library</h2>
        {block && <div className="mb-3"><BlockBanner title={block} /></div>}
        <BookSearch
          holdPercent={s?.hold_percent ?? 30}
          initialLimit={8}
          action={(b) => {
            if (profile?.member_type !== "staff") return null;
            const full = b.avail.active_holds >= holdCap(b.avail.total, s?.hold_percent ?? 30);
            const mine = activeHolds.some((h) => h.book_id === b.id) || active.some((l) => l.book_id === b.id);
            return (
              <Button size="sm" variant="outline" disabled={mine || full || used >= limit} onClick={() => setHoldBook(b)}>
                {mine ? "Yours" : full ? "Holds full" : "Place hold"}
              </Button>
            );
          }}
        />
        <p className="mt-2 text-xs text-muted-foreground">
          {profile?.member_type === "staff"
            ? `Holds are first come, first served. Up to ${s?.hold_percent ?? 30}% of a title's copies can be held. Collect within ${s?.hold_pickup_days ?? 3} days once ready.`
            : "To borrow a book, ask at the library desk."}
        </p>
      </section>

      <Tabs defaultValue="history" className="mt-8">
        <TabsList>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="fines">Fines</TabsTrigger>
        </TabsList>
        <TabsContent value="history">
          <div className="panel overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Title</th><th>Issued</th><th>Returned</th><th className="text-right">Fine</th></tr></thead>
              <tbody>
                {history.length === 0 && <tr><td colSpan={4} className="text-muted-foreground">No past loans.</td></tr>}
                {history.map((l) => (
                  <tr key={l.id}>
                    <td>{l.books?.title}</td>
                    <td className="kbd-code">{fmtDate(l.issued_at)}</td>
                    <td className="kbd-code">{fmtDate(l.returned_at)}</td>
                    <td className="kbd-code text-right">{Number(l.fine_amount) ? rupees(Number(l.fine_amount)) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
        <TabsContent value="fines">
          <div className="panel overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Title</th><th>Status</th><th className="text-right">Amount</th></tr></thead>
              <tbody>
                {(data.data?.loans ?? []).filter((l) => loanFine(l, fine) > 0).map((l) => (
                  <tr key={l.id}>
                    <td>{l.books?.title}</td>
                    <td className="text-xs uppercase">{l.returned_at ? l.fine_status : "accruing"}</td>
                    <td className="kbd-code text-right">{rupees(loanFine(l, fine))}</td>
                  </tr>
                ))}
                {owed === 0 && <tr><td colSpan={3} className="text-muted-foreground">No fines due.</td></tr>}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={!!holdBook}
        onOpenChange={(o) => !o && setHoldBook(null)}
        destructive={false}
        title={`Place hold on “${holdBook?.title}”?`}
        description={`This uses 1 of your ${limit} slots. If a copy is available it will be kept for you for ${s?.hold_pickup_days ?? 3} days at ${holdBook?.location}.`}
        confirmLabel="Place hold"
        onConfirm={() => holdBook && placeHold.mutate(holdBook.id)}
      />
      <ConfirmDialog
        open={!!cancelId}
        onOpenChange={(o) => !o && setCancelId(null)}
        title="Cancel this hold?"
        description="You will lose your place in the queue."
        confirmLabel="Cancel hold"
        onConfirm={() => cancelId && cancelHold.mutate(cancelId)}
      />
    </MemberShell>
  );
}
