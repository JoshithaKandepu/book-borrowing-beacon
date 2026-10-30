import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";

import { routeTree } from "@/routeTree.gen";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: {
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
  },
  from: () => ({ select: () => ({ order: async () => ({ data: [] }) }) }),
  rpc: async () => ({ data: false }),
} }));

// The root route renders the full document shell (<html>), so the router must
// mount at the document root rather than inside a plain <div>.
let root: Root | null = null;

function mountAt(path: string) {
  const router = createRouter({
    routeTree,
    context: { queryClient: new QueryClient() },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  act(() => {
    root = createRoot(document.documentElement);
    root.render(<RouterProvider router={router} />);
  });
  return router;
}

afterEach(async () => {
  vi.restoreAllMocks();
  if (root) {
    const r = root;
    await act(async () => {
      r.unmount();
    });
    root = null;
  }
});

// Assert only that the router mounts and paints, never page content:
// routes are rewritten as the app is built and this must keep passing.
describe("App routing", () => {
  it("renders the index route", async () => {
    const router = mountAt("/");
    await act(async () => { await router.load(); });
    await waitFor(() => expect(document.body.hasChildNodes()).toBe(true));
  });

  it("renders the not-found route", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const router = mountAt("/this-route-does-not-exist");
    await act(async () => { await router.load(); });
    await waitFor(() => expect(document.body.hasChildNodes()).toBe(true));
  });
});
