import { describe, expect, it } from "vitest";
import { loginIdFromSyntheticEmail, rollToEmail } from "@/lib/members.functions";

describe("member sign-in IDs", () => {
  it("maps a synthetic account email back to its exact login ID", () => {
    expect(loginIdFromSyntheticEmail("12345@roll.shelfmark.local")).toBe("12345");
    expect(loginIdFromSyntheticEmail("001@roll.shelfmark.local")).toBe("001");
  });

  it("does not treat regular email accounts as roll-number logins", () => {
    expect(loginIdFromSyntheticEmail("librarian@example.com")).toBeNull();
  });

  it("keeps ID-to-email mapping case-insensitive and trims whitespace", () => {
    expect(rollToEmail("  Ab-12  ")).toBe("ab-12@roll.shelfmark.local");
  });
});