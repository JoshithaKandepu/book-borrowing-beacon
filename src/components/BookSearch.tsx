import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { holdCap, type Book } from "@/lib/library";
import { Input } from "@/components/ui/input";

export type Avail = { book_id: string; total: number; available: number; issued: number; on_hold: number; active_holds: number };
export type BookRow = Book & { avail: Avail };

export function useBooks() {
  return useQuery({
    queryKey: ["books"],
    queryFn: async () => {
      const [{ data: books, error }, { data: av, error: e2 }] = await Promise.all([
        supabase.from("books").select("*").order("title"),
        supabase.rpc("book_availability"),
      ]);
      if (error) throw error;
      if (e2) throw e2;
      const map = new Map((av as Avail[]).map((a) => [a.book_id, a]));
      return (books ?? []).map((b) => ({
        ...b,
        avail: map.get(b.id) ?? { book_id: b.id, total: 0, available: 0, issued: 0, on_hold: 0, active_holds: 0 },
      })) as BookRow[];
    },
  });
}

export function BookSearch({
  holdPercent,
  dense = false,
  action,
  initialLimit,
}: {
  holdPercent: number;
  dense?: boolean;
  action?: (b: BookRow) => ReactNode;
  initialLimit?: number;
}) {
  const [q, setQ] = useState("");
  const books = useBooks();
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = (books.data ?? []).filter(
      (b) =>
        !t ||
        [b.title, b.author, b.barcode, b.subject, b.category, b.class_level].some((v) => v?.toLowerCase().includes(t)),
    );
    return initialLimit && !t ? list.slice(0, initialLimit) : list;
  }, [books.data, q, initialLimit]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by title, author, barcode or subject"
          className="pl-9"
        />
      </div>
      <div className="panel overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Title</th>
              {dense && <th>Barcode</th>}
              <th>Location</th>
              <th className="text-right">Available</th>
              <th className="text-right">Hold slots</th>
              {action && <th />}
            </tr>
          </thead>
          <tbody>
            {books.isLoading && (
              <tr><td colSpan={6} className="text-muted-foreground">Loading…</td></tr>
            )}
            {!books.isLoading && rows.length === 0 && (
              <tr><td colSpan={6} className="text-muted-foreground">No books match “{q}”.</td></tr>
            )}
            {rows.map((b) => {
              const cap = holdCap(b.avail.total, holdPercent);
              const scarce = b.avail.total <= b.threshold;
              return (
                <tr key={b.id}>
                  <td>
                    <div className="font-medium">{b.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {b.author}
                      {b.subject ? ` · ${b.subject}` : ""}
                      {b.class_level ? ` · ${b.class_level}` : ""}
                      {scarce && <span className="ml-2 rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase text-warning">Scarce</span>}
                    </div>
                  </td>
                  {dense && <td className="kbd-code">{b.barcode}</td>}
                  <td className="kbd-code">{b.location || "—"}</td>
                  <td className="text-right kbd-code">
                    <span className={b.avail.available === 0 ? "text-destructive" : "text-success"}>{b.avail.available}</span>
                    <span className="text-muted-foreground"> / {b.avail.total}</span>
                  </td>
                  <td className="text-right kbd-code">
                    <span className={b.avail.active_holds >= cap ? "text-destructive" : ""}>{b.avail.active_holds}</span>
                    <span className="text-muted-foreground"> / {cap}</span>
                  </td>
                  {action && <td className="text-right">{action(b)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
