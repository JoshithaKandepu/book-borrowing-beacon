import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LibrarianShell } from "@/components/AppShell";
import { useBooks } from "@/components/BookSearch";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Shelfmark" },
      { name: "description", content: "Library counts, popular titles, scarce stock and returned-book fine breakdown." },
      { property: "og:title", content: "Reports — Shelfmark" },
      { property: "og:description", content: "Library counts, popular titles, scarce stock and returned-book fine breakdown." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Reports,
});

function Reports() {
  const books = useBooks();
  const data = useQuery({
    queryKey: ["reports"],
    queryFn: async () => {
      const [copies, loans] = await Promise.all([
        supabase.from("book_copies").select("status, books(source)"),
        supabase.from("loans").select("book_id, books(title), issued_at, fine_amount, returned_at"),
      ]);
      return { copies: copies.data ?? [], loans: loans.data ?? [] };
    },
  });
  const c = data.data?.copies ?? [];
  const count = (f: (x: (typeof c)[number]) => boolean) => c.filter(f).length;
  const stats = [
    { k: "Total books (copies)", v: count((x) => x.status !== "withdrawn") },
    { k: "Titles", v: books.data?.length ?? 0 },
    { k: "Issued", v: count((x) => x.status === "issued") },
    { k: "Available", v: count((x) => x.status === "available") },
    { k: "Purchased", v: count((x) => x.books?.source === "purchased") },
    { k: "Donated", v: count((x) => x.books?.source === "donated") },
    { k: "Lost / damaged", v: count((x) => x.status === "lost" || x.status === "damaged") },
  ];
  const popular = Object.values(
    (data.data?.loans ?? []).reduce<Record<string, { title: string; n: number }>>((acc, l) => {
      acc[l.book_id] = { title: l.books?.title ?? "", n: (acc[l.book_id]?.n ?? 0) + 1 };
      return acc;
    }, {}),
  ).sort((a, b) => b.n - a.n).slice(0, 10);
  const returnedLoans = (data.data?.loans ?? []).filter((loan) => loan.returned_at !== null);
  const groupByFine = (hasFine: boolean) => Object.values(
    returnedLoans.reduce<Record<string, { title: string; n: number }>>((acc, loan) => {
      const fine = Number(loan.fine_amount ?? 0) > 0;
      if (fine !== hasFine) return acc;
      const title = loan.books?.title ?? "Unknown title";
      acc[loan.book_id] = { title, n: (acc[loan.book_id]?.n ?? 0) + 1 };
      return acc;
    }, {}),
  ).sort((a, b) => a.title.localeCompare(b.title));
  const withFine = groupByFine(true);
  const withoutFine = groupByFine(false);
  const returnedWithFineCount = returnedLoans.filter((loan) => Number(loan.fine_amount ?? 0) > 0).length;
  const returnedWithoutFineCount = returnedLoans.length - returnedWithFineCount;
  const scarce = (books.data ?? []).filter((b) => b.avail.total <= b.threshold);

  return (
    <LibrarianShell title="Reports">
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.k} className="bg-card px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{s.k}</div>
            <div className="kbd-code mt-1 text-2xl font-semibold">{s.v}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel">
          <div className="panel-title">Most borrowed</div>
          <table className="data-table">
            <thead><tr><th>Title</th><th className="text-right">Loans</th></tr></thead>
            <tbody>
              {popular.length === 0 && <tr><td colSpan={2} className="text-muted-foreground">No loans yet.</td></tr>}
              {popular.map((p) => <tr key={p.title}><td>{p.title}</td><td className="kbd-code text-right">{p.n}</td></tr>)}
            </tbody>
          </table>
        </section>
        <section className="panel">
          <div className="panel-title">Scarce titles (shortened loan period)</div>
          <table className="data-table">
            <thead><tr><th>Title</th><th className="text-right">Copies</th><th className="text-right">Threshold</th></tr></thead>
            <tbody>
              {scarce.map((b) => <tr key={b.id}><td>{b.title}</td><td className="kbd-code text-right">{b.avail.total}</td><td className="kbd-code text-right">{b.threshold}</td></tr>)}
            </tbody>
          </table>
        </section>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="panel">
          <div className="panel-title">Books with fine ({returnedWithFineCount})</div>
          <table className="data-table">
            <thead><tr><th>Title</th><th className="text-right">Returned copies</th></tr></thead>
            <tbody>
              {withFine.length === 0 && <tr><td colSpan={2} className="text-muted-foreground">No returned books with fines.</td></tr>}
              {withFine.map((book) => <tr key={book.title}><td>{book.title}</td><td className="kbd-code text-right">{book.n}</td></tr>)}
            </tbody>
          </table>
        </section>
        <section className="panel">
          <div className="panel-title">Books without fine ({returnedWithoutFineCount})</div>
          <table className="data-table">
            <thead><tr><th>Title</th><th className="text-right">Returned copies</th></tr></thead>
            <tbody>
              {withoutFine.length === 0 && <tr><td colSpan={2} className="text-muted-foreground">No returned books without fines.</td></tr>}
              {withoutFine.map((book) => <tr key={book.title}><td>{book.title}</td><td className="kbd-code text-right">{book.n}</td></tr>)}
            </tbody>
          </table>
        </section>
      </div>
    </LibrarianShell>
  );
}
