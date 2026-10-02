import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { BarChart3, BookOpen, BookMarked, IndianRupee, LayoutDashboard, LogOut, Settings, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/library";
import { Button } from "@/components/ui/button";

const nav = [
  { to: "/desk", label: "Desk", icon: LayoutDashboard },
  { to: "/catalogue", label: "Catalogue", icon: BookOpen },
  { to: "/members", label: "Members", icon: Users },
  { to: "/holds", label: "Holds", icon: BookMarked },
  { to: "/fines", label: "Fines", icon: IndianRupee },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/settings", label: "Rules", icon: Settings },
] as const;

function useSignOut() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };
}

export function LibrarianShell({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const me = useMe();
  const signOut = useSignOut();
  if (me.isLoading) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (!me.data?.isLibrarian)
    return (
      <div className="p-8">
        <p className="text-sm">Librarian access only.</p>
        <Link to="/my" className="text-sm text-primary underline">Go to My Books</Link>
      </div>
    );
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-52 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="flex items-center gap-2 px-4 py-4 font-semibold">
          <BookOpen className="size-4" /> Shelfmark
        </div>
        <nav className="flex-1 space-y-0.5 px-2">
          {nav.map(({ to, label, icon: I }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-2.5 rounded px-2.5 py-1.5 text-sm text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"
              activeProps={{ className: "bg-sidebar-accent text-sidebar-foreground" }}
            >
              <I className="size-4" /> {label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-sidebar-accent p-3 text-xs">
          <div className="truncate">{me.data.profile?.full_name}</div>
          <div className="kbd-code text-sidebar-muted">Librarian</div>
          <button onClick={signOut} className="mt-2 flex items-center gap-1.5 text-sidebar-muted hover:text-sidebar-foreground">
            <LogOut className="size-3.5" /> Sign out
          </button>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-background/95 px-6 py-3 backdrop-blur">
          <h1 className="text-base font-semibold">{title}</h1>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
        <div className="flex gap-1 overflow-x-auto border-b px-4 py-2 md:hidden">
          {nav.map(({ to, label }) => (
            <Link key={to} to={to} className="rounded px-2 py-1 text-xs" activeProps={{ className: "bg-accent text-accent-foreground" }}>
              {label}
            </Link>
          ))}
        </div>
        <main className="p-6">{children}</main>
      </div>
    </div>
  );
}

export function MemberShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const signOut = useSignOut();
  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2 font-semibold">
            <BookOpen className="size-5 text-primary" /> Shelfmark
          </div>
          <div className="flex items-center gap-3 text-sm">
            {me.data?.isLibrarian && <Link to="/desk" className="text-primary">Librarian desk</Link>}
            <Button variant="ghost" size="sm" onClick={signOut}><LogOut /> Sign out</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
    </div>
  );
}
