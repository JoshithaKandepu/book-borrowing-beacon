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

const COPY = { id: "c1", book_id: "b1", accession: "SCI-001", barcode: "SCI-001", status: "available", created_at: "2026-01-01T00:00:00Z" };
const copiesData = vi.hoisted(() => ({ list: null as Record<string, unknown>[] | null }));

const toast = vi.hoisted(() => vi.fn());
const m = vi.hoisted(() => ({ lastUpdate: null as Record<string, unknown> | null, lastEq: null as [string, string] | null }));

const from = vi.hoisted(() =>
  vi.fn((table: string) => {
    const st: { eq?: string; eqVal?: string; or?: string; update?: unknown } = {};
    const copiesList = () => ({ data: copiesData.list ?? [COPY], error: null });
    const resolveSingle = async () => {
      if (table === "books") {
        if (st.eq === "barcode") return { data: st.eqVal === "SCI" ? BOOK : null, error: null };
        if (st.eq === "id") return { data: BOOK, error: null };
      }
      if (table === "book_copies") {
        if (st.or !== undefined) {
          const acc = /accession\.eq\.([A-Z0-9-]+)/.exec(String(st.or))?.[1];
          const bc = /barcode\.eq\.([A-Z0-9-]+)/.exec(String(st.or))?.[1];
          return { data: acc === "SCI-001" || bc === "CP-9" ? { book_id: "b1" } : null, error: null };
        }
        if (st.eq === "accession") return { data: { book_id: "b1" }, error: null };
        if (st.update !== undefined) return { data: null, error: null };
      }
      return { data: null, error: null };
    };
    const obj: Record<string, unknown> = {
      select: () => obj,
      update: (p: unknown) => { st.update = p; m.lastUpdate = p as Record<string, unknown>; return obj; },
      eq: (col: string, val: string) => { st.eq = col; st.eqVal = val; if (st.update !== undefined) m.lastEq = [col, val]; return obj; },
      or: (expr: string) => { st.or = expr; return obj; },
      order: async () => (table === "book_copies" && st.eq === "book_id" ? copiesList() : { data: [], error: null }),
      maybeSingle: resolveSingle,
      then: (res?: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve(
          table === "book_copies" && st.update !== undefined
            ? { data: null, error: null }
            : table === "book_copies" && st.eq === "book_id"
              ? copiesList()
              : { data: null, error: null },
        ).then(res, rej),
    };
    return obj;
  }),
);

const rpc = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from, rpc } }));
vi.mock("@/components/AppShell", () => ({ LibrarianShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => toast(...a) } }));

import { Route } from "@/routes/_authenticated/catalogue";
import { toast as sonnerToast } from "sonner";

afterEach(() => { cleanup(); from.mockClear(); rpc.mockClear(); toast.mockReset(); m.lastUpdate = null; m.lastEq = null; copiesData.list = null; });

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
    await waitFor(() => expect(screen.getByText(/Science Today/)).toBeInTheDocument());
    expect(screen.getByLabelText("Barcode / unique ID *")).toHaveValue("SCI");
    expect(screen.getByLabelText("Location (S04-R02) *")).toHaveValue("S04-R02");
  });

  it("finds the book when a copy accession number is scanned", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "SCI-001" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByText(/Science Today/)).toBeInTheDocument());
  });

  it("finds the book when a per-copy barcode is scanned", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "CP-9" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByText(/Science Today/)).toBeInTheDocument());
  });

  it("shows an error when no book matches the scanned code", async () => {
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "NOPE" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No book found for \u201cNOPE\u201d'));
  });
});

describe("Per-copy barcodes", () => {
  it("saves an edited copy barcode", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "SCI" } });
    fireEvent.submit(input.closest("form")!);
    const barcodeField = await screen.findByLabelText("Barcode for SCI-001");
    fireEvent.change(barcodeField, { target: { value: "CP-7" } });
    fireEvent.blur(barcodeField);
    await waitFor(() => expect(m.lastUpdate).toEqual({ barcode: "CP-7" }));
    expect(m.lastEq).toEqual(["id", "c1"]);
  });
});

describe("Edit book details", () => {
  it("updates per-copy barcodes when the book barcode changes", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "SCI" } });
    fireEvent.submit(input.closest("form")!);
    const barcodeField = await screen.findByLabelText("Barcode / unique ID *");
    fireEvent.change(barcodeField, { target: { value: "SCI2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(sonnerToast.success).toHaveBeenCalledWith("1 copy barcode updated to match the new barcode"));
    expect(m.lastUpdate).toEqual({ barcode: "SCI2-001" });
    expect(m.lastEq).toEqual(["id", "c1"]);
  });

  it("leaves a custom copy barcode unchanged when the book barcode changes", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    copiesData.list = [{ ...COPY, barcode: "CP-7" }];
    vi.mocked(sonnerToast.success).mockClear();
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "SCI" } });
    fireEvent.submit(input.closest("form")!);
    const barcodeField = await screen.findByLabelText("Barcode / unique ID *");
    fireEvent.change(barcodeField, { target: { value: "SCI2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(sonnerToast.success).toHaveBeenCalledWith("Book details saved"));
    expect(sonnerToast.success).not.toHaveBeenCalledWith(expect.stringContaining("copy barcode"));
    expect(m.lastUpdate).toMatchObject({ barcode: "SCI2", title: "Science Today" });
    expect(m.lastEq).toEqual(["id", "b1"]);
  });

  it("saves edited book details with a Save button", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "SCI" } });
    fireEvent.submit(input.closest("form")!);
    const titleField = await screen.findByLabelText("Title *");
    fireEvent.change(titleField, { target: { value: "Science Today (2nd ed.)" } });
    fireEvent.change(screen.getByLabelText("Location (S04-R02) *"), { target: { value: "S05-R01" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() =>
      expect(m.lastUpdate).toEqual({
        barcode: "SCI",
        title: "Science Today (2nd ed.)",
        author: "A. Author",
        published_year: 2020,
        subject: "Science",
        class_level: "Class 4",
        category: "Textbook",
        price: 199,
        location: "S05-R01",
        threshold: 2,
        source: "purchased",
      }),
    );
    expect(m.lastEq).toEqual(["id", "b1"]);
    expect(sonnerToast.success).toHaveBeenCalledWith("Book details saved");
  });

  it("blocks saving when a required field is cleared", async () => {
    rpc.mockResolvedValue({ data: [{ book_id: "b1", total: 3, available: 2, issued: 1, on_hold: 0, active_holds: 0 }], error: null });
    renderCatalogue();
    const input = await screen.findByLabelText("Scan barcode");
    fireEvent.change(input, { target: { value: "SCI" } });
    fireEvent.submit(input.closest("form")!);
    const titleField = await screen.findByLabelText("Title *");
    fireEvent.change(titleField, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(screen.getByText("Title required")).toBeInTheDocument());
    expect(m.lastUpdate).toBeNull();
  });
});
