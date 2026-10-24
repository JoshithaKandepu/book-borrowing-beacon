import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { BookOpen, GraduationCap, Library, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { rollToEmail } from "@/lib/members.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BlockBanner } from "@/components/BlockBanner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Shelfmark Library" },
      { name: "description", content: "Sign in to view your books, holds and fines." },
      { property: "og:title", content: "Sign in — Shelfmark Library" },
      { property: "og:description", content: "Sign in to view your books, holds and fines." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

const schema = z.object({
  email: z.string().trim().min(1, "Enter your ID or email").max(255),
  password: z.string().min(8, "At least 8 characters").max(72),
  name: z.string().trim().max(100).optional(),
});

type Who = "student" | "staff" | "librarian";

/** Sign-in accepts an email or a roll/staff number (mapped to a synthetic email). */
function toLoginEmail(id: string) {
  return id.includes("@") ? id : rollToEmail(id);
}

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [who, setWho] = useState<Who | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const idLabel =
    who === "librarian" ? "Email" : who === "staff" ? "Staff ID number or email" : "Roll number or email";
  const idPlaceholder =
    who === "librarian" ? "e.g. librarian@school.edu" : who === "staff" ? "e.g. STF-014" : "e.g. 21CS001";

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
        if (!who) throw new Error("Choose whether you are a student or staff first");
        const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(parsed.data.email), password: parsed.data.password });
        if (error) throw error;
        await checkWho(parsed.data.email);
        await goHome();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
      setBusy(false);
    }
  }

  /** Confirm the signed-in account matches the kind chosen on this screen. */
  async function checkWho(loginId: string) {
    if (!who) return;
    const { data: lib } = await supabase.rpc("is_librarian");
    if (who === "librarian") {
      if (!lib) {
        await supabase.auth.signOut();
        throw new Error("This account is not a librarian — go back and choose Student or Staff / Teacher.");
      }
      return;
    }
    // Email-based accounts (staff/librarians who registered by email) are exempt.
    if (loginId.includes("@")) return;
    if (lib) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data: prof } = await supabase.from("profiles").select("member_type").eq("id", user.id).single();
    const actual = prof?.member_type ?? "student";
    if (actual !== who) {
      await supabase.auth.signOut();
      throw new Error(
        actual === "staff"
          ? "This ID belongs to a staff account — go back and choose Staff / Teacher."
          : "This ID belongs to a student account — go back and choose Student."
      );
    }
  }

  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (r.error) { toast.error("Google sign-in failed"); return; }
    if (r.redirected) return;
    await goHome();
  }

  function backToWho() {
    setWho(null);
    setEmail("");
    setError(null);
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
            {mode === "in"
              ? who === null
                ? "Who is signing in?"
                : who === "student"
                  ? "Student sign-in."
                  : who === "staff"
                    ? "Staff / teacher sign-in."
                    : "Librarian sign-in."
              : "New accounts start as student members."}
          </p>
          {sent ? (
            <div className="mt-5">
              <BlockBanner kind="ok" title="Check your email">Confirm your address, then sign in.</BlockBanner>
            </div>
          ) : mode === "in" && who === null ? (
            <div className="mt-5 grid gap-3">
              <button
                type="button"
                onClick={() => { setWho("student"); setError(null); }}
                className="flex items-center gap-3 rounded-md border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 hover:bg-accent/50"
              >
                <GraduationCap className="size-6 shrink-0 text-primary" />
                <span>
                  <span className="block font-medium">Student</span>
                  <span className="block text-sm text-muted-foreground">Sign in with your roll number</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => { setWho("staff"); setError(null); }}
                className="flex items-center gap-3 rounded-md border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 hover:bg-accent/50"
              >
                <Users className="size-6 shrink-0 text-primary" />
                <span>
                  <span className="block font-medium">Staff / Teacher</span>
                  <span className="block text-sm text-muted-foreground">Sign in with your staff ID</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => { setWho("librarian"); setError(null); }}
                className="flex items-center gap-3 rounded-md border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 hover:bg-accent/50"
              >
                <Library className="size-6 shrink-0 text-primary" />
                <span>
                  <span className="block font-medium">Librarian</span>
                  <span className="block text-sm text-muted-foreground">Sign in with your email</span>
                </span>
              </button>
              {error && <BlockBanner title={error} />}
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
                <Label htmlFor="email">{mode === "in" ? idLabel : "Email"}</Label>
                <Input
                  id="email"
                  type={mode === "in" && who !== "librarian" ? "text" : "email"}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={mode === "in" ? idPlaceholder : undefined}
                  className={cn(mode === "in" && who === "staff" && "uppercase")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
              </Button>
              {mode === "in" ? (
                <Button type="button" variant="outline" className="w-full" onClick={backToWho} disabled={busy}>
                  Not you? Back
                </Button>
              ) : (
                <Button type="button" variant="outline" className="w-full" onClick={google}>
                  Continue with Google
                </Button>
              )}
            </form>
          )}
          <button
            className="mt-4 text-sm text-primary hover:underline"
            onClick={() => { setMode(mode === "in" ? "up" : "in"); setWho(null); setError(null); setSent(false); }}
          >
            {mode === "in" ? "No account? Create one" : "Have an account? Sign in"}
          </button>
        </div>
      </div>
    </div>
  );
}
