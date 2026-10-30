import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const BOOK = {
  id: "b1",
  barcode: "SCI",
  title: "Science Today",
  author: "A. Author",
  published_year: 2020,
  subject: "Science",
  class_level: "Class 4",
  category: "Textbook",
  price: 199,
  location: "S04-R02",
  threshold: 2,
  source: "purchased",
  created_at: "2026-01-01T00:00:00Z",
};

const toast = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() =>
  vi.fn((table: string) => ({
    select: () => ({
      eq: (col: string) => ({
        maybeSingle: async () => {
          if (table === "books") {
            if (col === "barcode") return { data: BOOK, error: null };
            if (col === "id") return { data: BOOK, error: null };
          }
          if (table === "book_copies" && col === "accession") return { data: { book_id: "b1" }, error: null };
          return { data: null, error: null };
        },
        order: async () => ({ data: [], error: null }),
      }),
      order: async () => ({ data: [], error: null }),
    }),
  })),
);

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from, rpc } }));
vi.mock("@/components/AppShell", () => ({ LibrarianShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => toast(...a) } }));

import { Route } from "@/routes/_authenticated/catalogue";

afterEach(() => { cleanup(); from.mockClear(); rpc.mockClear(); toast.mockReset(); });

function renderCatalogue() {
  const Catalogue = Route.options.component;
  if (!Catalogue) throw new Error("Catalogue component missing");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Catalogue />
    </QueryClientProvider>,
  );
}

describe("Catalogue barcode scanning", () => {
  it("opens the book details when a book barcode is scanned", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "SCI" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByText("Science Today")).toBeInTheDocument());
    expect(screen.getByText("SCI")).toBeInTheDocument();
    expect(screen.getByText("S04-R02")).toBeInTheDocument();
  });

  it("finds the book when a copy accession number is scanned", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    const bookByBarcode = from.mock.calls.length;
    void bookByBarcode;
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "SCI-001" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByText("Science Today")).toBeInTheDocument());
  });

  it("shows an error when no book matches the scanned code", async () => {
    from.mockImplementation((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
          order: async () => ({ data: [], error: null }),
        }),
        order: async () => ({ data: [], error: null }),
      }),
    }));
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "NOPE" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No book found for “NOPE”'));
  });
});
