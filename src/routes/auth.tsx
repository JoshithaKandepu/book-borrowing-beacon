import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { BookOpen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { rollToEmail } from "@/lib/members.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BlockBanner } from "@/components/BlockBanner";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Shelfmark Library" },
      { name: "description", content: "Sign in to view your books, holds and fines." },
      { property: "og:title", content: "Sign in — Shelfmark Library" },
      { property: "og:description", content: "Sign in to view your books, holds and fines." },
    ],
  }),
  component: AuthPage,
});

const schema = z.object({
  email: z.string().trim().min(1, "Enter your email or roll number").max(255),
  password: z.string().min(8, "At least 8 characters").max(72),
  name: z.string().trim().max(100).optional(),
});

/** Sign-in accepts an email or a roll number (mapped to a synthetic email). */
function toLoginEmail(id: string) {
  return id.includes("@") ? id : rollToEmail(id);
}

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function goHome() {
    const { data: lib } = await supabase.rpc("is_librarian");
    navigate({ to: lib ? "/desk" : "/my", replace: true });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = schema.safeParse({ email, password, name: mode === "up" ? name : undefined });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Invalid input"); return; }
    setBusy(true);
    try {
      if (mode === "up") {
        if (!name.trim()) throw new Error("Enter your full name");
        if (!parsed.data.email.includes("@")) throw new Error("Enter a valid email");
        const { error } = await supabase.auth.signUp({
          email: parsed.data.email,
          password: parsed.data.password,
          options: { emailRedirectTo: window.location.origin, data: { full_name: name.trim() } },
        });
        if (error) throw error;
        setSent(true);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(parsed.data.email), password: parsed.data.password });
        if (error) throw error;
        await goHome();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (r.error) { toast.error("Google sign-in failed"); return; }
    if (r.redirected) return;
    await goHome();
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2 font-semibold">
          <BookOpen className="size-5 text-primary" /> Shelfmark
        </div>
        <div className="panel p-6">
          <h1 className="text-lg font-semibold">{mode === "in" ? "Sign in" : "Create account"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "in" ? "Students, staff and librarians." : "New accounts start as student members."}
          </p>
          {sent ? (
            <div className="mt-5">
              <BlockBanner kind="ok" title="Check your email">Confirm your address, then sign in.</BlockBanner>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-5 space-y-3">
              {error && <BlockBanner title={error} />}
              {mode === "up" && (
                <div className="space-y-1.5">
                  <Label htmlFor="name">Full name</Label>
                  <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">{mode === "in" ? "Email or roll number" : "Email"}</Label>
                <Input id="email" type={mode === "in" ? "text" : "email"} value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
              </Button>
              <Button type="button" variant="outline" className="w-full" onClick={google}>
                Continue with Google
              </Button>
            </form>
          )}
          <button
            className="mt-4 text-sm text-primary hover:underline"
            onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(null); setSent(false); }}
          >
            {mode === "in" ? "No account? Create one" : "Have an account? Sign in"}
          </button>
        </div>
      </div>
    </div>
  );
}
