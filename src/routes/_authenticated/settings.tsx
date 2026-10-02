import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LibrarianShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errMsg, useSettings, type Settings } from "@/lib/library";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Borrowing Rules — Shelfmark" },
      { name: "description", content: "Configure borrowing limits, loan periods, fines and holds." },
      { property: "og:title", content: "Borrowing Rules — Shelfmark" },
      { property: "og:description", content: "Configure borrowing limits, loan periods, fines and holds." },
    ],
  }),
  component: SettingsPage,
});

const fields: { k: keyof Settings; label: string; unit: string; group: string }[] = [
  { k: "student_limit", label: "Student max books", unit: "books", group: "Students" },
  { k: "student_days", label: "Student loan period", unit: "days", group: "Students" },
  { k: "staff_limit", label: "Teacher/staff max books", unit: "books", group: "Teachers & staff" },
  { k: "staff_days", label: "Teacher/staff loan period", unit: "days", group: "Teachers & staff" },
  { k: "scarce_days", label: "Scarce book loan period", unit: "days", group: "Books" },
  { k: "fine_per_day", label: "Fine per overdue day", unit: "₹", group: "Books" },
  { k: "hold_percent", label: "Max copies on hold", unit: "% of copies", group: "Holds" },
  { k: "hold_pickup_days", label: "Pickup window", unit: "days", group: "Holds" },
];

function SettingsPage() {
  const s = useSettings();
  const qc = useQueryClient();
  const [form, setForm] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (s.data) setForm(Object.fromEntries(fields.map((f) => [f.k, String(s.data[f.k])])));
  }, [s.data]);

  const changed = fields.filter((f) => s.data && String(s.data[f.k]) !== form[f.k]);

  async function save() {
    const patch: Record<string, number> = {};
    for (const f of fields) {
      const n = Number(form[f.k]);
      if (!Number.isFinite(n) || n < 0 || (f.k === "hold_percent" && n > 100)) { toast.error(`Invalid value for ${f.label}`); return; }
      patch[f.k] = n;
    }
    const { error } = await supabase.from("library_settings").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) { toast.error(errMsg(error)); return; }
    toast.success("Rules updated");
    qc.invalidateQueries({ queryKey: ["settings"] });
  }

  const groups = [...new Set(fields.map((f) => f.group))];
  return (
    <LibrarianShell title="Borrowing rules" actions={<Button size="sm" disabled={changed.length === 0} onClick={() => setConfirm(true)}>Save rules</Button>}>
      <div className="grid max-w-3xl gap-5 md:grid-cols-2">
        {groups.map((g) => (
          <section key={g} className="panel">
            <div className="panel-title">{g}</div>
            <div className="space-y-3 p-4">
              {fields.filter((f) => f.group === g).map((f) => (
                <div key={f.k} className="flex items-center justify-between gap-3">
                  <Label className="text-sm">{f.label}</Label>
                  <div className="flex items-center gap-2">
                    <Input type="number" min={0} className="kbd-code h-8 w-20 text-right" value={form[f.k] ?? ""} onChange={(e) => setForm({ ...form, [f.k]: e.target.value })} />
                    <span className="w-20 text-xs text-muted-foreground">{f.unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="mt-4 max-w-3xl text-xs text-muted-foreground">
        A book is scarce when its copies are at or below its threshold (set per book in the Catalogue). Holds count toward a member's book limit.
      </p>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        destructive={false}
        title="Change borrowing rules?"
        description={<ul className="list-disc pl-5">{changed.map((f) => <li key={f.k}>{f.label}: {String(s.data?.[f.k])} → {form[f.k]}</li>)}</ul>}
        confirmLabel="Apply rules"
        onConfirm={save}
      />
    </LibrarianShell>
  );
}
