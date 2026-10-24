import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { BookOpen, Clock, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Shelfmark — School & College Library System" },
      { name: "description", content: "Issue, return, holds and fines with strict borrowing rules for students and staff." },
      { property: "og:title", content: "Shelfmark — School & College Library System" },
      { property: "og:description", content: "Issue, return, holds and fines with strict borrowing rules for students and staff." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      const { data: lib } = await supabase.rpc("is_librarian");
      navigate({ to: lib ? "/desk" : "/my", replace: true });
    });
  }, [navigate]);

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2 font-semibold">
            <BookOpen className="size-5 text-primary" /> Shelfmark
          </div>
          <Button asChild size="sm"><Link to="/auth">Sign in</Link></Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-20">
        <p className="kbd-code text-primary">LIBRARY / CIRCULATION</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-semibold leading-tight tracking-tight">
          The school library, with rules that hold.
        </h1>
        <p className="mt-4 max-w-xl text-muted-foreground">
          Students borrow up to 2 books, staff up to 5. Place holds in advance, collect within 3 days. Fines are calculated automatically.
        </p>
        <div className="mt-8 flex gap-3">
          <Button asChild><Link to="/auth">Sign in to your library</Link></Button>
        </div>
        <div className="mt-16 grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-3">
          {[
            { i: BookOpen, t: "Search & locate", d: "Find any book by title or barcode and see its shelf." },
            { i: Clock, t: "Holds, first come first serve", d: "Up to 30% of copies can be held for pickup." },
            { i: ShieldCheck, t: "Strict limits", d: "Hard blocks with clear reasons at the desk." },
          ].map(({ i: I, t, d }) => (
            <div key={t} className="bg-card p-5">
              <I className="size-5 text-primary" />
              <div className="mt-3 font-medium">{t}</div>
              <div className="mt-1 text-sm text-muted-foreground">{d}</div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
