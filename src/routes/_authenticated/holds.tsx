import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LibrarianShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { errMsg, fmtDate } from "@/lib/library";

export const Route = createFileRoute("/_authenticated/holds")({
  head: () => ({
    meta: [
      { title: "Holds Queue — Shelfmark" },
      { name: "description", content: "First-come-first-serve hold queue across all titles." },
      { property: "og:title", content: "Holds Queue — Shelfmark" },
      { property: "og:description", content: "First-come-first-serve hold queue across all titles." },
    ],
  }),
  component: Holds,
});

function Holds() {
  const qc = useQueryClient();
  const [cancel, setCancel] = useState<{ id: string; label: string } | null>(null);
  const data = useQuery({
    queryKey: ["holds-all"],
    queryFn: async () => {
      await supabase.rpc("expire_holds");
      const { data, error } = await supabase
        .from("holds")
        .select("*, books(title, location), profiles(full_name, member_code), book_copies(accession)")
        .in("status", ["waiting", "ready"])
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const pos = new Map<string, number>();
  const counter: Record<string, number> = {};
  data.data?.forEach((h) => {
    if (h.status === "waiting") { counter[h.book_id] = (counter[h.book_id] ?? 0) + 1; pos.set(h.id, counter[h.book_id]!); }
  });

  return (
    <LibrarianShell title="Holds queue">
      <div className="panel overflow-x-auto">
        <table className="data-table">
          <thead><tr><th>Placed</th><th>Member</th><th>Book</th><th>Status</th><th>Copy</th><th>Collect by</th><th /></tr></thead>
          <tbody>
            {data.data?.length === 0 && <tr><td colSpan={7} className="text-muted-foreground">No active holds.</td></tr>}
            {data.data?.map((h) => (
              <tr key={h.id}>
                <td className="kbd-code">{new Date(h.created_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</td>
                <td>{h.profiles?.full_name} <span className="kbd-code text-muted-foreground">{h.profiles?.member_code}</span></td>
                <td>{h.books?.title}</td>
                <td className="text-xs uppercase">
                  {h.status === "ready" ? <span className="font-semibold text-success">Ready</span> : `Waiting #${pos.get(h.id)}`}
                </td>
                <td className="kbd-code">{h.book_copies?.accession ?? "—"}</td>
                <td className="kbd-code">{fmtDate(h.expires_at)}</td>
                <td className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => setCancel({ id: h.id, label: `${h.profiles?.full_name} — ${h.books?.title}` })}>Cancel</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={!!cancel}
        onOpenChange={(o) => !o && setCancel(null)}
        title="Cancel this hold?"
        description={cancel?.label}
        confirmLabel="Cancel hold"
        onConfirm={async () => {
          const { error } = await supabase.rpc("cancel_hold", { _hold: cancel!.id });
          if (error) { toast.error(errMsg(error)); return; }
          toast.success("Hold cancelled");
          qc.invalidateQueries();
        }}
      />
    </LibrarianShell>
  );
}
