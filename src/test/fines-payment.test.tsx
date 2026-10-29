import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ update: vi.fn(), filters: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({
  select: () => {
    let unpaid = false;
    const query = {
      eq: () => { unpaid = true; return query; },
      not: (...args: unknown[]) => { mocks.filters(...args); return query; },
      is: () => query, lt: () => query, in: () => query,
      order: () => Object.assign(Promise.resolve({ data: unpaid ? [{ id: "returned-loan", fine_amount: 55, returned_at: "2026-10-29", profiles: { full_name: "Student", member_code: "S1" }, books: { title: "Science" } }] : [] }), { limit: async () => ({ data: [] }) }),
    };
    return query;
  },
  update: (value: unknown) => {
    mocks.update(value);
    const query = { eq: (...args: unknown[]) => { mocks.filters(...args); return query; }, not: (...args: unknown[]) => { mocks.filters(...args); return query; }, select: () => query, maybeSingle: async () => ({ data: { id: "returned-loan" }, error: null }) };
    return query;
  },
}) } }));
vi.mock("@/components/AppShell", () => ({ LibrarianShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/library", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/library")>(), useSettings: () => ({ data: { fine_per_day: 5 } }) }));
import { Route } from "@/routes/_authenticated/fines";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Late-fee payments", () => {
  it("requires confirmation and restricts payment to an unpaid returned loan", async () => {
    const Fines = Route.options.component;
    if (!Fines) throw new Error("Fines component missing");
    render(<QueryClientProvider client={new QueryClient()}><Fines /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Late fees paid" }));
    expect(mocks.update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm payment" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ fine_status: "paid" }));
    expect(mocks.filters).toHaveBeenCalledWith("id", "returned-loan");
    expect(mocks.filters).toHaveBeenCalledWith("fine_status", "unpaid");
    expect(mocks.filters).toHaveBeenCalledWith("returned_at", "is", null);
  });
});