import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => request }));
vi.mock("@/lib/recommendations.functions", () => ({ recommendBooks: vi.fn() }));
import { ReadingRecommendations } from "@/components/ReadingRecommendations";

afterEach(() => { cleanup(); request.mockReset(); });

describe("Reading recommendation workflow", () => {
  it("submits the student's reading interests and shows the returned catalogue match", async () => {
    request.mockResolvedValue({ error: null, books: [{ id: "science", title: "Science for Class 8", author: "NCERT", subject: "Science", class_level: "Class 8", category: "Textbook", barcode: "SCI8", location: "S08-R03", available: 20, total: 20, reason: "Matches your interest in science." }] });
    render(<ReadingRecommendations />);
    fireEvent.change(screen.getByLabelText("What would you like to read?"), { target: { value: "I want to learn about science" } });
    fireEvent.click(screen.getByRole("button", { name: "Recommend books" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith({ data: { interests: "I want to learn about science" } }));
    expect(await screen.findByText("Science for Class 8")).toBeInTheDocument();
  });
  it("keeps the student's input after a failed request and allows another deliberate attempt", async () => {
    request.mockRejectedValue(new Error("Network unavailable"));
    render(<ReadingRecommendations />);
    const input = screen.getByLabelText("What would you like to read?");
    fireEvent.change(input, { target: { value: "Adventure stories" } });
    fireEvent.click(screen.getByRole("button", { name: "Recommend books" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Recommend books" })).toBeEnabled());
    expect(input).toHaveValue("Adventure stories");
    expect(request).toHaveBeenCalledTimes(1);
  });
});