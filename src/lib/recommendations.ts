import { z } from "zod";

export const readingRequestSchema = z.object({
  interests: z.string().trim().min(3, "Describe what you would like to read.").max(1000, "Keep your reading interests under 1,000 characters."),
});

export type CatalogueCandidate = {
  id: string;
  title: string;
  author: string | null;
  subject: string | null;
  category: string | null;
  class_level: string | null;
  location: string;
  barcode: string;
  available: number;
  total: number;
};

export const recommendationOutputSchema = z.object({
  recommendations: z.array(z.object({ book_id: z.string(), reason: z.string().min(1).max(600) })).max(5),
});

export function canRequestRecommendations(profile: { member_type: string; active: boolean } | null, isLibrarian: boolean) {
  return profile?.member_type === "student" && profile.active && !isLibrarian;
}

// Never trust a model to supply book details or availability.
export function groundRecommendations(output: unknown, catalogue: CatalogueCandidate[]) {
  const parsed = recommendationOutputSchema.parse(output);
  const byId = new Map(catalogue.map((book) => [book.id, book]));
  const seen = new Set<string>();
  return parsed.recommendations.flatMap((item) => {
    const book = byId.get(item.book_id);
    if (!book || seen.has(book.id)) return [];
    seen.add(book.id);
    return [{ ...book, reason: item.reason }];
  });
}

export type RecommendedBook = ReturnType<typeof groundRecommendations>[number];