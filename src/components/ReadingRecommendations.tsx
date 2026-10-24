import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BlockBanner } from "@/components/BlockBanner";
import { recommendBooks } from "@/lib/recommendations.functions";
import { readingRequestSchema, type RecommendedBook } from "@/lib/recommendations";

export function ReadingRecommendations() {
  const requestRecommendations = useServerFn(recommendBooks);
  const [interests, setInterests] = useState("");
  const [pending, setPending] = useState(false);
  const [books, setBooks] = useState<RecommendedBook[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const parsed = readingRequestSchema.safeParse({ interests });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Describe what you would like to read."); return; }
    setPending(true);
    setError(null);
    setBooks(null);
    try {
      const result = await requestRecommendations({ data: parsed.data });
      setError(result.error);
      if (!result.error) setBooks(result.books);
    } catch {
      setError("Could not get recommendations. Please check your connection and sign-in, then try again.");
    } finally { setPending(false); }
  }

  return (
    <section className="mt-6 border-y py-5" aria-labelledby="reading-heading">
      <h2 id="reading-heading" className="mb-3 flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" /> Find your next read</h2>
      <form onSubmit={submit} className="space-y-2">
        <Label htmlFor="reading-interests">What would you like to read?</Label>
        <Textarea id="reading-interests" value={interests} onChange={(event) => setInterests(event.target.value)} maxLength={1000} disabled={pending} placeholder="I’d like an adventure story, or a book about space and science…" className="min-h-24 resize-y" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{interests.length} / 1,000</span>
          <Button type="submit" size="sm" disabled={pending || interests.trim().length < 3}>
            {pending ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Sparkles className="size-4" />}
            {pending ? "Finding books…" : "Recommend books"}
          </Button>
        </div>
      </form>
      <div aria-live="polite" aria-busy={pending} className="mt-3">
        {error && <BlockBanner title={error} />}
        {books?.length === 0 && <p className="text-sm text-muted-foreground">No matching books found in this catalogue. Try a different topic or genre.</p>}
        {books && books.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Recommended for you</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {books.map((book) => (
                <article key={book.id} className="min-w-0 rounded border bg-card p-3">
                  <h4 className="flex items-start gap-2 font-semibold"><BookOpen className="mt-0.5 size-4 shrink-0 text-primary" /><span className="break-words">{book.title}</span></h4>
                  <p className="mt-1 text-xs text-muted-foreground">{[book.author, book.subject, book.class_level].filter(Boolean).join(" · ")}</p>
                  <p className="mt-2 break-words text-sm">{book.reason}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className={book.available > 0 ? "text-success" : "text-muted-foreground"}>{book.available > 0 ? `${book.available} available` : "Currently unavailable"}</span>
                    <span className="font-mono text-muted-foreground">{book.location || "—"} · {book.barcode}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}