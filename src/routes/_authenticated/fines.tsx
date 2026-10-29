import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CircleCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LibrarianShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { daysUntil, errMsg, fmtDate, loanFine, rupees, useSettings } from "@/lib/library";

export const Route = createFileRoute("/_authenticated/fines")({
  head: () => ({
    meta: [
      { title: "Fines — Shelfmark" },
      { name: "description", content: "Collect, waive and track overdue fines." },
      { property: "og:title", content: "Fines — Shelfmark" },
      { property: "og:description", content: "Collect, waive and track overdue fines." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Fines,
});

function Fines() {
  const qc = useQueryClient();
  const s = useSettings();
  const fine = Number(s.data?.fine_per_day ?? 5);
  const [act, setAct] = useState<{ id: string; kind: "paid" | "waived"; label: string } | null>(null);
  const data = useQuery({
    queryKey: ["fines"],
    queryFn: async () => {
      const sel = "*, books(title), profiles(full_name, member_code)";
      const [unpaid, accruing, settled] = await Promise.all([
        supabase.from("loans").select(sel).eq("fine_status", "unpaid").not("returned_at", "is", null).order("returned_at", { ascending: false }),
        supabase.from("loans").select(sel).is("returned_at", null).lt("due_at", new Date().toISOString()).order("due_at"),
        supabase.from("loans").select(sel).in("fine_status", ["paid", "waived"]).order("returned_at", { ascending: false }).limit(30),
      ]);
      return { unpaid: unpaid.data ?? [], accruing: accruing.data ?? [], settled: settled.data ?? [] };
    },
  });
  const totalUnpaid = (data.data?.unpaid ?? []).reduce((a, l) => a + Number(l.fine_amount), 0);
  const totalAccruing = (data.data?.accruing ?? []).reduce((a, l) => a + loanFine(l, fine), 0);

  return (
    <LibrarianShell title="Fines">
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border sm:max-w-md">
        <div className="bg-card px-4 py-3"><div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Unpaid</div><div className="kbd-code text-2xl font-semibold text-destructive">{rupees(totalUnpaid)}</div></div>
        <div className="bg-card px-4 py-3"><div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Accruing</div><div className="kbd-code text-2xl font-semibold">{rupees(totalAccruing)}</div></div>
      </div>

      <section className="panel mb-5 overflow-x-auto">
        <div className="panel-title">Unpaid (returned late)</div>
        <table className="data-table">
          <thead><tr><th>Member</th><th>Book</th><th>Returned</th><th className="text-right">Amount</th><th /></tr></thead>
          <tbody>
            {data.data?.unpaid.length === 0 && <tr><td colSpan={5} className="text-muted-foreground">No unpaid fines.</td></tr>}
            {data.data?.unpaid.map((l) => (
              <tr key={l.id}>
                <td>{l.profiles?.full_name} <span className="kbd-code text-muted-foreground">{l.profiles?.member_code}</span></td>
                <td>{l.books?.title}</td>
                <td className="kbd-code">{fmtDate(l.returned_at)}</td>
                <td className="kbd-code text-right font-semibold">{rupees(Number(l.fine_amount))}</td>
                <td className="space-x-1 text-right">
                  <Button size="sm" onClick={() => setAct({ id: l.id, kind: "paid", label: `${rupees(Number(l.fine_amount))} from ${l.profiles?.full_name}` })}><CircleCheck /> Late fees paid</Button>
                  <Button size="sm" variant="ghost" onClick={() => setAct({ id: l.id, kind: "waived", label: `${rupees(Number(l.fine_amount))} for ${l.profiles?.full_name}` })}>Waive</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel mb-5 overflow-x-auto">
        <div className="panel-title">Accruing on books still out</div>
        <table className="data-table">
          <thead><tr><th>Member</th><th>Book</th><th>Due</th><th className="text-right">Days late</th><th className="text-right">So far</th></tr></thead>
          <tbody>
            {data.data?.accruing.length === 0 && <tr><td colSpan={5} className="text-muted-foreground">No overdue books.</td></tr>}
            {data.data?.accruing.map((l) => (
              <tr key={l.id}>
                <td>{l.profiles?.full_name} <span className="kbd-code text-muted-foreground">{l.profiles?.member_code}</span></td>
                <td>{l.books?.title}</td>
                <td className="kbd-code">{fmtDate(l.due_at)}</td>
                <td className="kbd-code text-right text-destructive">{-daysUntil(l.due_at)}</td>
                <td className="kbd-code text-right">{rupees(loanFine(l, fine))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel overflow-x-auto">
        <div className="panel-title">Recently settled</div>
        <table className="data-table">
          <thead><tr><th>Member</th><th>Book</th><th>Status</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            {data.data?.settled.map((l) => (
              <tr key={l.id}>
                <td>{l.profiles?.full_name}</td>
                <td>{l.books?.title}</td>
                <td className="text-xs uppercase">{l.fine_status}</td>
                <td className="kbd-code text-right">{rupees(Number(l.fine_amount))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <ConfirmDialog
        open={!!act}
        onOpenChange={(o) => !o && setAct(null)}
        destructive={act?.kind === "waived"}
        title={act?.kind === "paid" ? "Record payment?" : "Waive this fine?"}
        description={act?.label}
        confirmLabel={act?.kind === "paid" ? "Confirm payment" : "Waive fine"}
        onConfirm={async () => {
          if (!act) return;
          const { data: updated, error } = await supabase.from("loans").update({ fine_status: act.kind }).eq("id", act.id).eq("fine_status", "unpaid").not("returned_at", "is", null).select("id").maybeSingle();
          if (error) { toast.error(errMsg(error)); return; }
          if (!updated) { toast.error("This fine is no longer unpaid or the book has not been returned."); qc.invalidateQueries(); return; }
          toast.success(act.kind === "paid" ? "Late fees marked paid" : "Fine waived");
          qc.invalidateQueries();
        }}
      />
    </LibrarianShell>
  );
}
