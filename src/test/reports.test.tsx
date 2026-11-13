import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const rows = [
  { book_id: "b1", books: { title: "Science Today" }, fine_amount: 25, returned_at: "2026-11-01" },
  { book_id: "b1", books: { title: "Science Today" }, fine_amount: 0, returned_at: "2026-11-02" },
  { book_id: "b2", books: { title: "World History" }, fine_amount: 0, returned_at: "2026-11-03" },
  { book_id: "b3", books: { title: "Not yet returned" }, fine_amount: 0, returned_at: null },
];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => Promise.resolve({ data: table === "loans" ? rows : [], error: null }),
    }),
  },
}));
vi.mock("@/components/AppShell", () => ({ LibrarianShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/BookSearch", () => ({ useBooks: () => ({ data: [] }) }));

import { Route } from "@/routes/_authenticated/reports";

afterEach(() => cleanup());

describe("Reports fine breakdown", () => {
  it("counts returned copies with and without fines and lists each title separately", async () => {
    const Reports = Route.options.component;
    if (!Reports) throw new Error("Reports component missing");
    render(<QueryClientProvider client={new QueryClient()}><Reports /></QueryClientProvider>);

    await waitFor(() => expect(screen.getByText("Books with fine (1)")).toBeInTheDocument());
    const fineSection = screen.getByText("Books with fine (1)").closest("section");
    const noFineSection = screen.getByText("Books without fine (2)").closest("section");
    if (!fineSection || !noFineSection) throw new Error("Fine report sections missing");
    expect(screen.getAllByText("Science Today")).toHaveLength(3);
    expect(screen.getAllByText("World History")).toHaveLength(2);
    expect(within(fineSection).queryByText("Not yet returned")).not.toBeInTheDocument();
    expect(within(noFineSection).queryByText("Not yet returned")).not.toBeInTheDocument();
  });
});