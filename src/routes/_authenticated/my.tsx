import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { MemberShell } from "@/components/AppShell";
import { BookSearch } from "@/components/BookSearch";
import { ReadingRecommendations } from "@/components/ReadingRecommendations";
import { canRequestRecommendations } from "@/lib/recommendations";
import { BlockBanner } from "@/components/BlockBanner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { daysUntil, fmtDate, loanFine, rupees, useMe, useSettings } from "@/lib/library";

export const Route = createFileRoute("/_authenticated/my")({
  head: () => ({
    meta: [
      { title: "My Books — Shelfmark Library" },
      { name: "description", content: "Your issued books, due dates, fines and personalised catalogue reading recommendations." },
      { property: "og:title", content: "My Books — Shelfmark Library" },
      { property: "og:description", content: "Your issued books, due dates, fines and personalised catalogue reading recommendations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MyBooks,
});

function MyBooks() {
  const me = useMe();
  const settings = useSettings();
  const uid = me.data?.user.id;

  const data = useQuery({
    enabled: !!uid,
    queryKey: ["my", uid],
    queryFn: async () => {
      if (!uid) return [];
      const { data: loans, error } = await supabase
        .from("loans")
        .select("*, books(title, author, location), book_copies(accession)")
        .eq("member_id", uid)
        .order("issued_at", { ascending: false });
      if (error) throw error;
      return loans;
    },
  });

  const s = settings.data;
  const profile = me.data?.profile;
  const fine = Number(s?.fine_per_day ?? 5);
  const active = data.data?.filter((l) => !l.returned_at) ?? [];
  const history = data.data?.filter((l) => l.returned_at) ?? [];
  const limit = profile?.member_type === "staff" ? s?.staff_limit ?? 5 : s?.student_limit ?? 2;
  const used = active.length;
  const owed = (data.data ?? []).reduce(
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
          </div>
        </div>
        <div className="space-y-3 p-4">
          {used >= limit && (
            <BlockBanner title={`Limit reached: you have ${used} of ${limit} books`}>
              Return a book before borrowing another.
            </BlockBanner>
          )}
          {owed > 0 && <BlockBanner kind="warn" title={`Fines due: ${rupees(owed)}`}>Pay at the library desk.</BlockBanner>}
          {active.length === 0 && (
            <p className="text-sm text-muted-foreground">No books issued. Ask the librarian to issue one.</p>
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
        </div>
      </section>

      {canRequestRecommendations(profile ?? null, !!me.data?.isLibrarian) && <ReadingRecommendations />}

      <section className="mt-6">
        <h2 className="mb-2 font-semibold">Search the library</h2>
        <BookSearch initialLimit={8} />
        <p className="mt-2 text-xs text-muted-foreground">To borrow a book, ask at the library desk.</p>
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
                {(data.data ?? []).filter((l) => loanFine(l, fine) > 0).map((l) => (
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
    </MemberShell>
  );
}
