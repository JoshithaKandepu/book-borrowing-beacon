import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const LOAN = {
  id: "l1",
  issued_at: "2026-10-20T00:00:00Z",
  due_at: "2026-11-19T00:00:00Z",
  book_copies: { accession: "SCI-001" },
  books: { title: "Science Today", location: "S04-R02" },
  profiles: { full_name: "Ridhima", member_code: "M1002", member_type: "student" },
};

const from = vi.hoisted(() =>
  vi.fn((table: string) => {
    const filters: { col: string; val: string }[] = [];
    const resolveSingle = async () => {
      const f = (c: string) => filters.find((x) => x.col === c)?.val;
      if (table === "book_copies") {
        const orExpr = f("or");
        if (orExpr !== undefined) {
          const acc = /accession\.eq\.([A-Z0-9-]+)/.exec(orExpr)?.[1];
          const bc = /barcode\.eq\.([A-Z0-9-]+)/.exec(orExpr)?.[1];
          if (acc === "SCI-001" || bc === "CP-1") return { data: { id: "c1", accession: "SCI-001" }, error: null };
          if (acc === "OLD-001") return { data: { id: "c2", accession: acc }, error: null };
          return { data: null, error: null };
        }
        const acc = f("accession");
        if (acc === "SCI-001") return { data: { id: "c1", accession: acc }, error: null };
        if (acc === "OLD-001") return { data: { id: "c2", accession: acc }, error: null };
        const barcode = f("barcode");
        if (barcode === "CP-1") return { data: { id: "c1", accession: "SCI-001" }, error: null };
        return { data: null, error: null };
      }
      if (table === "books") return { data: f("barcode") === "SCI" ? { id: "b1" } : null, error: null };
      if (table === "loans") return { data: f("copy_id") === "c1" ? LOAN : null, error: null };
      return { data: null, error: null };
    };
    const resolveOrder = async () => {
      if (table === "loans" && filters.some((x) => x.col === "book_id")) return { data: [LOAN], error: null };
      return { data: [], error: null };
    };
    const obj: {
      select: () => unknown;
      eq: (col: string, val: string) => unknown;
      is: () => unknown;
      ilike: () => unknown;
      or: (expr: string) => unknown;
      order: (col: string, opts?: unknown) => unknown;
      limit: () => Promise<{ data: unknown[]; error: null }>;
      maybeSingle: () => Promise<{ data: unknown; error: unknown }>;
    } = {
      select: () => obj,
      eq: (col, val) => { filters.push({ col, val }); return obj; },
      is: () => obj,
      ilike: () => obj,
      or: (expr: string) => { filters.push({ col: "or", val: expr }); return obj; },
      order: (_col: string, opts?: unknown) => (opts ? obj : Promise.resolve(resolveOrder())),
      limit: async () => ({ data: [], error: null }),
      maybeSingle: () => Promise.resolve(resolveSingle()),
    };
    return obj;
  }),
);

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from, rpc: vi.fn() } }));
vi.mock("@/components/BookSearch", () => ({ useBooks: () => ({ data: [{ id: "b1", barcode: "SCI", title: "Science Today", author: "A. Author", avail: { available: 2, total: 3 } }], isLoading: false }) }));
vi.mock("@/components/AppShell", () => ({ LibrarianShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/library", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/library")>(), useSettings: () => ({ data: { fine_per_day: 5 } }) }));
import { Route } from "@/routes/_authenticated/desk";

afterEach(() => { cleanup(); from.mockClear(); });

function renderDesk() {
  const Desk = Route.options.component;
  if (!Desk) throw new Error("Desk component missing");
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Desk /></QueryClientProvider>);
}

async function scan(code: string) {
  const input = await screen.findByLabelText("Scan barcode");
  fireEvent.change(input, { target: { value: code } });
  fireEvent.submit(input.closest("form")!);
}

async function scanForIssue(code: string) {
  const input = await screen.findByLabelText("Scan issue barcode");
  fireEvent.change(input, { target: { value: code } });
  const form = input.closest("form");
  if (!form) throw new Error("Issue barcode form missing");
  fireEvent.submit(form);
}

describe("Desk issue scanning", () => {
  it("selects a book by name and fills its book barcode for issuing", async () => {
    renderDesk();
    fireEvent.change(screen.getByLabelText("Find by book name"), { target: { value: "Science" } });
    fireEvent.click(screen.getByRole("button", { name: /Science Today/ }));
    await waitFor(() => expect(screen.getByLabelText("Copy accession or book barcode")).toHaveValue("SCI"));
    expect(screen.getByLabelText("Find by book name")).toHaveValue("");
  });

  it("maps an individual copy barcode to its accession", async () => {
    renderDesk();
    await scanForIssue("CP-1");
    await waitFor(() => expect(screen.getByLabelText("Copy accession or book barcode")).toHaveValue("SCI-001"));
  });

  it("keeps a book barcode for issue_book to select an available copy", async () => {
    renderDesk();
    await scanForIssue("SCI");
    await waitFor(() => expect(screen.getByLabelText("Copy accession or book barcode")).toHaveValue("SCI"));
  });
});

describe("Desk return scanning", () => {
  it("prefills the return and shows loan details when a copy accession is scanned", async () => {
    renderDesk();
    await scan("SCI-001");
    await waitFor(() => expect(screen.getByText(/Science Today/)).toBeInTheDocument());
    expect(screen.getByText(/Issued to Ridhima/)).toBeInTheDocument();
    expect(screen.getByLabelText("Copy accession")).toHaveValue("SCI-001");
  });

  it("resolves a book barcode to the single issued copy", async () => {
    renderDesk();
    await scan("SCI");
    await waitFor(() => expect(screen.getByText(/Science Today/)).toBeInTheDocument());
    expect(screen.getByLabelText("Copy accession")).toHaveValue("SCI-001");
  });

  it("resolves a per-copy barcode to the issued copy", async () => {
    renderDesk();
    await scan("CP-1");
    await waitFor(() => expect(screen.getByText(/Science Today/)).toBeInTheDocument());
    expect(screen.getByLabelText("Copy accession")).toHaveValue("SCI-001");
  });

  it("shows a banner when nothing matches the scanned code", async () => {
    renderDesk();
    await scan("NOPE");
    await waitFor(() => expect(screen.getByText("No book found for “NOPE”")).toBeInTheDocument());
    expect(screen.getByLabelText("Copy accession")).toHaveValue("");
  });

  it("shows a banner when the copy is not currently issued", async () => {
    renderDesk();
    await scan("OLD-001");
    await waitFor(() => expect(screen.getByText("Copy OLD-001 is not currently issued")).toBeInTheDocument());
  });
});
