import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LibrarianShell } from "@/components/AppShell";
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
      { name: "description", content: "Issue and return books, see overdue items and holds." },
      { property: "og:title", content: "Circulation Desk — Shelfmark" },
      { property: "og:description", content: "Issue and return books, see overdue items and holds." },
    ],
  }),
  component: Desk,
});

type IssueResult = { title: string; accession: string; member: string; due_at: string; scarce: boolean; days: number };
type ReturnResult = { title: string; accession: string; location: string; late_days: number; fine: number; held_for: string | null };

function useMemberLookup(code: string) {
  return useQuery({
    enabled: code.trim().length >= 2,
    queryKey: ["member-lookup", code.trim().toUpperCase()],
    queryFn: async () => {
      const { data: p } = await supabase.from("profiles").select("*").ilike("member_code", code.trim()).maybeSingle();
      if (!p) return null;
      const [loans, holds] = await Promise.all([
        supabase.from("loans").select("*, books(title)").eq("member_id", p.id).or("returned_at.is.null,fine_status.eq.unpaid"),
        supabase.from("holds").select("*, books(title)").eq("member_id", p.id).in("status", ["waiting", "ready"]),
      ]);
      return { profile: p as Profile, loans: loans.data ?? [], holds: holds.data ?? [] };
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
  const [issueErr, setIssueErr] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssueResult | null>(null);
  const [override, setOverride] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const [retCode, setRetCode] = useState("");
  const [retErr, setRetErr] = useState<string | null>(null);
  const [returned, setReturned] = useState<ReturnResult | null>(null);

  const member = useMemberLookup(memberCode);
  const m = member.data;
  const activeLoans = m?.loans.filter((l) => !l.returned_at) ?? [];
  const limit = m?.profile.member_type === "staff" ? s?.staff_limit ?? 5 : s?.student_limit ?? 2;
  const used = activeLoans.length + (m?.holds.length ?? 0);
  const hasHolds = (m?.holds.length ?? 0) > 0;
  const atLimit = !!m && used >= limit && !hasHolds; // with holds, collecting a held book is still allowed

  const dash = useQuery({
    queryKey: ["desk"],
    queryFn: async () => {
      await supabase.rpc("expire_holds");
      const [open, ready, recent] = await Promise.all([
        supabase.from("loans").select("*, books(title), book_copies(accession), profiles(full_name, member_code, member_type)").is("returned_at", null).order("due_at"),
        supabase.from("holds").select("*, books(title, location), profiles(full_name, member_code), book_copies(accession)").eq("status", "ready").order("expires_at"),
        supabase.from("loans").select("*, books(title), profiles(full_name, member_code)").order("issued_at", { ascending: false }).limit(8),
      ]);
      return { open: open.data ?? [], ready: ready.data ?? [], recent: recent.data ?? [] };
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

  const ret = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("return_book", { _copy_code: retCode });
      if (error) throw error;
      return data as unknown as ReturnResult;
    },
    onSuccess: (r) => {
      setReturned(r);
      setRetErr(null);
      setRetCode("");
      qc.invalidateQueries();
    },
    onError: (e) => { setReturned(null); setRetErr(errMsg(e)); },
  });

  const overdue = dash.data?.open.filter((l) => daysUntil(l.due_at) < 0) ?? [];
  const dueToday = dash.data?.open.filter((l) => daysUntil(l.due_at) === 0) ?? [];

  return (
    <LibrarianShell title="Circulation desk">
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border lg:grid-cols-4">
        {[
          { k: "Issued now", v: dash.data?.open.length ?? 0 },
          { k: "Overdue", v: overdue.length, danger: overdue.length > 0 },
          { k: "Due today", v: dueToday.length },
          { k: "Holds ready", v: dash.data?.ready.length ?? 0 },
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
            className="space-y-4 p-4"
            onSubmit={(e) => { e.preventDefault(); setIssueErr(null); issue.mutate({ override: false }); }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Member ID (scan card)</Label>
                <Input className="kbd-code" value={memberCode} onChange={(e) => { setMemberCode(e.target.value); setIssueErr(null); setIssued(null); }} placeholder="M1001" autoFocus />
              </div>
              <div className="space-y-1.5">
                <Label>Copy accession or book barcode</Label>
                <Input className="kbd-code" value={copyCode} onChange={(e) => { setCopyCode(e.target.value); setIssueErr(null); }} placeholder="BK0001-001" />
              </div>
            </div>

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
                    {m.holds.map((h) => (
                      <tr key={h.id}>
                        <td>{h.books?.title}</td>
                        <td className="text-xs uppercase text-muted-foreground">hold · {h.status}</td>
                        <td className="kbd-code text-right">{h.status === "ready" ? `by ${fmtDate(h.expires_at)}` : ""}</td>
                      </tr>
                    ))}
                    {activeLoans.length + m.holds.length === 0 && (
                      <tr><td className="text-muted-foreground">No active books or holds.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {m && !m.profile.active && <BlockBanner title="Cannot issue: member account is inactive" />}
            {atLimit && (
              <BlockBanner title={`Cannot issue: ${m.profile.member_type} has ${used} active books${used > activeLoans.length ? "/holds" : ""}`}>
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
          <form className="space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); ret.mutate(); }}>
            <div className="space-y-1.5">
              <Label>Copy accession (scan book)</Label>
              <Input className="kbd-code" value={retCode} onChange={(e) => { setRetCode(e.target.value); setRetErr(null); }} placeholder="BK0001-001" />
            </div>
            {retErr && <BlockBanner title={retErr} />}
            {returned && (
              <>
                <BlockBanner kind={returned.held_for ? "warn" : "ok"} title={returned.held_for ? `Keep at desk — held for ${returned.held_for}` : `Place on shelf ${returned.location}`}>
                  “{returned.title}” ({returned.accession}) returned.
                </BlockBanner>
                {returned.fine > 0 && (
                  <BlockBanner title={`Fine due: ${rupees(returned.fine)}`}>{returned.late_days} days late × {rupees(fine)}/day. Collect on the Fines page.</BlockBanner>
                )}
              </>
            )}
            <div className="flex justify-end">
              <Button type="submit" variant="secondary" disabled={!retCode.trim() || ret.isPending}>Return book</Button>
            </div>
          </form>
        </section>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <section className="panel overflow-x-auto">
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
        <section className="panel overflow-x-auto">
          <div className="panel-title">Holds ready for collection ({dash.data?.ready.length ?? 0})</div>
          <table className="data-table">
            <thead><tr><th>Member</th><th>Book</th><th>Copy</th><th>Collect by</th></tr></thead>
            <tbody>
              {dash.data?.ready.length === 0 && <tr><td colSpan={4} className="text-muted-foreground">No holds waiting at the desk.</td></tr>}
              {dash.data?.ready.map((h) => (
                <tr key={h.id}>
                  <td>{h.profiles?.full_name} <span className="kbd-code text-muted-foreground">{h.profiles?.member_code}</span></td>
                  <td>{h.books?.title}</td>
                  <td className="kbd-code">{h.book_copies?.accession}</td>
                  <td className="kbd-code">{fmtDate(h.expires_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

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
