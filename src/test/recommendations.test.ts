import { describe, expect, it } from "vitest";
import { canRequestRecommendations, groundRecommendations, type CatalogueCandidate } from "@/lib/recommendations";

const book: CatalogueCandidate = { id: "book-1", title: "Science", author: "Library author", subject: "Science", category: "Textbook", class_level: "Class 5", barcode: "B001", location: "S01", available: 2, total: 3 };

describe("Student catalogue recommendations", () => {
  it("only enables active students, not staff or librarians", () => {
    expect(canRequestRecommendations({ member_type: "student", active: true }, false)).toBe(true);
    expect(canRequestRecommendations({ member_type: "staff", active: true }, false)).toBe(false);
    expect(canRequestRecommendations({ member_type: "student", active: true }, true)).toBe(false);
    expect(canRequestRecommendations({ member_type: "student", active: false }, false)).toBe(false);
    expect(canRequestRecommendations(null, false)).toBe(false);
  });
  it("only returns matching books from the library catalogue", () => {
    expect(groundRecommendations({ recommendations: [{ book_id: "invented-book", reason: "Space" }, { book_id: "book-1", reason: "Matches science." }] }, [book])).toEqual([{ ...book, reason: "Matches science." }]);
  });
  it("deduplicates recommendations and keeps catalogue title and stock", () => {
    const result = groundRecommendations({ recommendations: [{ book_id: "book-1", reason: "Science", title: "Invented title", available: 100 }, { book_id: "book-1", reason: "Again" }] }, [book]);
    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe("Science");
    expect(result[0]?.available).toBe(2);
  });
});