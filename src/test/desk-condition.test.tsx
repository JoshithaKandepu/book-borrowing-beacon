import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc,
  from: () => ({ select: () => ({ is: () => ({ order: async () => ({ data: [] }) }), order: () => ({ limit: async () => ({ data: [] }) }) }) }),
} }));
vi.mock("@/components/AppShell", () => ({ LibrarianShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/library", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/library")>(), useSettings: () => ({ data: { fine_per_day: 5 } }) }));
import { Route } from "@/routes/_authenticated/desk";

afterEach(() => { cleanup(); rpc.mockReset(); });

function renderDesk() {
  const Desk = Route.options.component;
  if (!Desk) throw new Error("Desk component missing");
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Desk /></QueryClientProvider>);
}

describe("Lost and damaged desk reports", () => {
  it.each(["lost", "damaged"] as const)("records %s only after confirmation, using the entered accession", async (condition) => {
    rpc.mockResolvedValue({ data: { title: "Science", accession: "SCI-001", condition, fine: 0 }, error: null });
    renderDesk();
    fireEvent.change(screen.getByLabelText("Copy accession (scan book)"), { target: { value: " SCI-001 " } });
    fireEvent.click(screen.getByRole("button", { name: condition === "lost" ? "Lost" : "Damaged", exact: true }));
    expect(rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: `Mark ${condition}`, exact: true }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("report_copy_condition", { _copy_code: "SCI-001", _condition: condition }));
    await waitFor(() => expect(screen.getByLabelText("Copy accession (scan book)")).toHaveValue(""));
  });

  it("does not record a condition when the librarian cancels", () => {
    renderDesk();
    fireEvent.change(screen.getByLabelText("Copy accession (scan book)"), { target: { value: "SCI-001" } });
    fireEvent.click(screen.getByRole("button", { name: "Lost", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel", exact: true }));
    expect(rpc).not.toHaveBeenCalled();
  });
});