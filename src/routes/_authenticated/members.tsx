import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Search, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LibrarianShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { errMsg, fmtDate, useMe, type Profile } from "@/lib/library";
import { addMember, syncMemberLoginIds } from "@/lib/members.functions";

export const Route = createFileRoute("/_authenticated/members")({
  head: () => ({
    meta: [
      { title: "Members — Shelfmark" },
      { name: "description", content: "Students and staff, borrowing status and history." },
      { property: "og:title", content: "Members — Shelfmark" },
      { property: "og:description", content: "Students and staff, borrowing status and history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Members,
});

function Members() {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Profile | null>(null);
  const [adding, setAdding] = useState(false);
  const qc = useQueryClient();
  const syncIds = useMutation({
    mutationFn: () => syncMemberLoginIds(),
    onSuccess: ({ updated, conflicts }) => {
      qc.invalidateQueries({ queryKey: ["members"] });
      if (conflicts > 0) {
        toast.error(`Updated ${updated} sign-in ID${updated === 1 ? "" : "s"}; ${conflicts} could not be changed because of duplicate IDs.`);
      } else if (updated > 0) {
        toast.success(`Updated ${updated} sign-in ID${updated === 1 ? "" : "s"}.`);
      } else {
        toast.info("All sign-in IDs already match.");
      }
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const data = useQuery({
    queryKey: ["members"],
    queryFn: async () => {
      const [p, l, r] = await Promise.all([
        supabase.from("profiles").select("*").order("member_code"),
        supabase.from("loans").select("member_id, due_at").is("returned_at", null),
        supabase.from("user_roles").select("user_id, role"),
      ]);
      if (p.error) throw p.error;
      return { profiles: p.data, loans: l.data ?? [], roles: r.data ?? [] };
    },
  });
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data.data?.profiles ?? []).filter((p) => !t || [p.full_name, p.member_code, p.email, p.class_name].some((v) => v?.toLowerCase().includes(t)));
  }, [data.data, q]);

  return (
    <LibrarianShell
      title="Members"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => syncIds.mutate()} disabled={syncIds.isPending}>
            <RefreshCw className={syncIds.isPending ? "animate-spin" : undefined} /> Sync sign-in IDs
          </Button>
          <Button size="sm" onClick={() => setAdding(true)}>
            <UserPlus /> Add member
          </Button>
        </div>
      }
    >
      <div className="relative mb-3 max-w-md">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ID, email, class" className="pl-9" />
      </div>
      <div className="panel overflow-x-auto">
        <table className="data-table">
          <thead><tr><th>ID</th><th>Name</th><th>Type</th><th>Class</th><th className="text-right">Books</th><th className="text-right">Overdue</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((p) => {
              const loans = data.data!.loans.filter((l) => l.member_id === p.id);
              const od = loans.filter((l) => new Date(l.due_at) < new Date()).length;
              const lib = data.data!.roles.some((r) => r.user_id === p.id);
              return (
                <tr key={p.id}>
                  <td className="kbd-code">{p.member_code}</td>
                  <td><div className="font-medium">{p.full_name}</div><div className="text-xs text-muted-foreground">{p.email}</div></td>
                  <td className="text-xs uppercase">{p.member_type}{lib && <span className="ml-1 rounded bg-accent px-1 text-accent-foreground">librarian</span>}</td>
                  <td>{p.class_name ?? "—"}</td>
                  <td className="kbd-code text-right">{loans.length}</td>
                  <td className={`kbd-code text-right ${od ? "text-destructive" : ""}`}>{od}</td>
                  <td className="text-xs">{p.active ? "Active" : <span className="text-destructive">Inactive</span>}</td>
                  <td className="text-right"><Button size="sm" variant="ghost" onClick={() => setSel(p)}>Open</Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <MemberSheet member={sel} isLib={!!sel && !!data.data?.roles.some((r) => r.user_id === sel.id)} onClose={() => setSel(null)} />
      <AddMemberDialog open={adding} onOpenChange={setAdding} />
    </LibrarianShell>
  );
}

function AddMemberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ fullName: "", roll: "", className: "", memberType: "student" as "student" | "staff", password: "" });

  const add = useMutation({
    mutationFn: () => addMember({ data: form }),
    onSuccess: (r) => {
      toast.success(`Added ${form.fullName} — ID ${r.memberCode}`);
      setForm({ fullName: "", roll: "", className: "", memberType: "student", password: "" });
      onOpenChange(false);
      qc.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Add member</DialogTitle></DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="am-name">Full name</Label>
            <Input id="am-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} maxLength={100} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {form.memberType === "staff" ? (
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="am-roll">Staff ID number</Label>
                <Input id="am-roll" value={form.roll} onChange={(e) => setForm({ ...form, roll: e.target.value })} maxLength={30} required />
                <p className="text-xs text-muted-foreground">Staff sign in with this ID number instead of a roll number.</p>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="am-roll">Roll number</Label>
                  <Input id="am-roll" value={form.roll} onChange={(e) => setForm({ ...form, roll: e.target.value })} maxLength={30} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="am-class">Class</Label>
                  <Input id="am-class" value={form.className} onChange={(e) => setForm({ ...form, className: e.target.value })} maxLength={40} />
                </div>
              </>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="am-type">Member type</Label>
            <select
              id="am-type"
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={form.memberType}
              onChange={(e) => {
                const t = e.target.value as "student" | "staff";
                setForm({ ...form, memberType: t, className: t === "staff" ? "" : form.className });
              }}
            >
              <option value="student">Student</option>
              <option value="staff">Teacher / Staff</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="am-pass">Password</Label>
            <Input id="am-pass" type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={8} maxLength={72} required />
            <p className="text-xs text-muted-foreground">Share this with the student. They sign in with their roll number and this password.</p>
          </div>
          <Button type="submit" className="w-full" disabled={add.isPending}>
            {add.isPending ? "Adding…" : "Add member"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MemberSheet({ member, isLib, onClose }: { member: Profile | null; isLib: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const [edit, setEdit] = useState<Partial<Profile>>({});
  const [confirm, setConfirm] = useState<null | "deactivate" | "role">(null);
  const m = member ? { ...member, ...edit } : null;

  const history = useQuery({
    enabled: !!member,
    queryKey: ["member-history", member?.id],
    queryFn: async () => {
      const { data } = await supabase.from("loans").select("*, books(title), book_copies(accession)").eq("member_id", member!.id).order("issued_at", { ascending: false });
      return data ?? [];
    },
  });

  const save = useMutation({
    mutationFn: async (patch: Partial<Profile>) => {
      const { error } = await supabase.from("profiles").update(patch).eq("id", member!.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Member updated"); setEdit({}); qc.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });

  async function toggleRole() {
    if (isLib) {
      if (member!.id === me.data?.user.id) { toast.error("You cannot remove your own librarian access"); return; }
      const { error } = await supabase.from("user_roles").delete().eq("user_id", member!.id).eq("role", "librarian");
      if (error) { toast.error(errMsg(error)); return; }
    } else {
      const { error } = await supabase.from("user_roles").insert({ user_id: member!.id, role: "librarian" });
      if (error) { toast.error(errMsg(error)); return; }
    }
    toast.success("Role updated");
    qc.invalidateQueries();
  }

  return (
    <Sheet open={!!member} onOpenChange={(o) => { if (!o) { setEdit({}); onClose(); } }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {m && (
          <>
            <SheetHeader><SheetTitle>{m.full_name} <span className="kbd-code text-muted-foreground">{m.member_code}</span></SheetTitle></SheetHeader>
            <div className="grid grid-cols-2 gap-3 px-4">
              <div className="space-y-1">
                <Label className="text-xs">Full name</Label>
                <Input className="h-8" value={m.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} maxLength={100} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Class / department</Label>
                <Input className="h-8" value={m.class_name ?? ""} onChange={(e) => setEdit({ ...edit, class_name: e.target.value })} maxLength={40} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Member type</Label>
                <select className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm" value={m.member_type} onChange={(e) => setEdit({ ...edit, member_type: e.target.value as Profile["member_type"] })}>
                  <option value="student">Student</option>
                  <option value="staff">Teacher / Staff</option>
                </select>
              </div>
              <div className="flex items-end gap-2 pb-1">
                <Switch checked={m.active} onCheckedChange={(v) => (v ? setEdit({ ...edit, active: true }) : setConfirm("deactivate"))} />
                <span className="text-sm">{m.active ? "Active" : "Inactive"}</span>
              </div>
            </div>
            <div className="flex justify-between gap-2 px-4">
              <Button size="sm" variant="outline" onClick={() => setConfirm("role")}>{isLib ? "Remove librarian access" : "Make librarian"}</Button>
              <Button size="sm" disabled={Object.keys(edit).length === 0} onClick={() => save.mutate(edit)}>Save changes</Button>
            </div>
            <div className="px-4 pb-6">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Borrowing history</div>
              <table className="data-table rounded border">
                <thead><tr><th>Book</th><th>Issued</th><th>Due</th><th>Returned</th></tr></thead>
                <tbody>
                  {history.data?.length === 0 && <tr><td colSpan={4} className="text-muted-foreground">No loans yet.</td></tr>}
                  {history.data?.map((l) => (
                    <tr key={l.id}>
                      <td>{l.books?.title} <span className="kbd-code text-muted-foreground">{l.book_copies?.accession}</span></td>
                      <td className="kbd-code">{fmtDate(l.issued_at)}</td>
                      <td className="kbd-code">{fmtDate(l.due_at)}</td>
                      <td className="kbd-code">{l.returned_at ? fmtDate(l.returned_at) : <span className="text-warning">out</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <ConfirmDialog
          open={confirm === "deactivate"}
          onOpenChange={(o) => !o && setConfirm(null)}
          title={`Deactivate ${member?.full_name}?`}
          description="They will not be able to borrow or place holds until reactivated."
          confirmLabel="Deactivate"
          onConfirm={() => save.mutate({ ...edit, active: false })}
        />
        <ConfirmDialog
          open={confirm === "role"}
          onOpenChange={(o) => !o && setConfirm(null)}
          title={isLib ? `Remove librarian access from ${member?.full_name}?` : `Give ${member?.full_name} librarian access?`}
          description={isLib ? "They will lose access to the desk and all management pages." : "They will be able to issue, return, edit the catalogue, fines and rules."}
          confirmLabel={isLib ? "Remove access" : "Grant access"}
          onConfirm={toggleRole}
        />
      </SheetContent>
    </Sheet>
  );
}
