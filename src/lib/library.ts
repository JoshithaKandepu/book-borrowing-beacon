import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Book = Database["public"]["Tables"]["books"]["Row"];
export type Copy = Database["public"]["Tables"]["book_copies"]["Row"];
export type Loan = Database["public"]["Tables"]["loans"]["Row"];
export type Hold = Database["public"]["Tables"]["holds"]["Row"];
export type Settings = Database["public"]["Tables"]["library_settings"]["Row"];

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const [{ data: profile }, { data: lib }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle(),
        supabase.rpc("is_librarian"),
      ]);
      return { user: u.user, profile, isLibrarian: !!lib };
    },
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("library_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return data;
    },
  });
}

export function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function daysUntil(d: string) {
  const ms = new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0);
  return Math.round(ms / 86400000);
}

/** Fine accrued so far on an open loan, or the recorded fine on a closed one. */
export function loanFine(l: Loan, finePerDay: number) {
  if (l.returned_at) return Number(l.fine_amount);
  const late = -daysUntil(l.due_at);
  return late > 0 ? late * finePerDay : 0;
}

export function rupees(n: number) {
  return `₹${n.toLocaleString("en-IN")}`;
}

export function errMsg(e: unknown) {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: string }).message);
  return "Something went wrong";
}

export function holdCap(totalCopies: number, pct: number) {
  if (totalCopies <= 0) return 0;
  return Math.max(Math.floor((totalCopies * pct) / 100), 1);
}
