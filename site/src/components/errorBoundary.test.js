import { render, screen } from "@testing-library/react";
import ErrorBoundary from "./errorBoundary";
import { reportClientError } from "../services/reportClientError";

jest.mock("../services/reportClientError", () => ({
  reportClientError: jest.fn(),
}));

function BrokenBlock() {
  throw new Error("Cannot render block");
}

test("a render error reports the component stack and offers a reload", () => {
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(
      <ErrorBoundary>
        <BrokenBlock />
      </ErrorBoundary>,
    );
    expect(
      screen.getByRole("button", { name: "Reload page" }),
    ).toBeInTheDocument();
    expect(reportClientError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Cannot render block" }),
      expect.stringContaining("BrokenBlock"),
    );
  } finally {
    log.mockRestore();
  }
});
