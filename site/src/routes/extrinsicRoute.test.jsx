import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import api from "../services/api";
import ExtrinsicRoute from "./extrinsicRoute";

jest.mock("../services/api", () => ({ fetch: jest.fn() }));
jest.mock(
  "../components/layout",
  () =>
    ({ children }) =>
      children,
);
jest.mock("../components/loadings/loading", () => () => "Loading");
jest.mock("../pages/notFound", () => () => "Page not found");
jest.mock(
  "../pages/extrinsic/extrinsic",
  () =>
    ({ id }) =>
      `API ${id}`,
);
jest.mock(
  "../pages/extrinsic/onChainExtrinsic",
  () =>
    ({ extrinsicIndexer }) =>
      JSON.stringify(extrinsicIndexer),
);

const hash = `0x${"ab".repeat(32)}`;
const indexer = { blockHeight: 13305040, extrinsicIndex: 0 };

function renderRoute(id, onChain = true) {
  render(
    <MemoryRouter initialEntries={[`/extrinsics/${id}`]}>
      <Routes>
        <Route
          path="/extrinsics/:id"
          element={<ExtrinsicRoute isUseOnChainBlockData={onChain} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

test.each([
  "%s",
  "%25s",
  "{TXID}",
  "%7BTXID%7D",
  "123",
  "-1",
  "123-",
  "123--1",
  "123-4-5",
  "123-4abc",
  "123.5-4",
  "2147483648-1",
  "1-9007199254740993",
  "0x1234",
  `${hash}0`,
  `${hash.slice(0, -1)}z`,
])("rejects %s before loading an extrinsic", (id) => {
  renderRoute(id);
  expect(screen.getByText("Page not found")).toBeInTheDocument();
  expect(api.fetch).not.toHaveBeenCalled();
});

test("passes numeric indexes directly to the chain, including index zero", () => {
  renderRoute("13305040-0");
  expect(screen.getByText(JSON.stringify(indexer))).toBeInTheDocument();
  expect(api.fetch).not.toHaveBeenCalled();
});

test("resolves a full hash to an indexer", async () => {
  api.fetch.mockResolvedValueOnce({ result: { indexer } });
  renderRoute(hash.toUpperCase());
  expect(await screen.findByText(JSON.stringify(indexer))).toBeInTheDocument();
  expect(api.fetch).toHaveBeenCalledWith(`/extrinsics/${hash}`);
});

test("shows not found for an unknown hash", async () => {
  api.fetch.mockRejectedValueOnce({ error: { status: 404 } });
  renderRoute(hash);
  expect(await screen.findByText("Page not found")).toBeInTheDocument();
});

test("allows retry after a failed hash request", async () => {
  api.fetch
    .mockResolvedValueOnce({ error: { status: 500 } })
    .mockResolvedValueOnce({ result: { indexer } });
  renderRoute(hash);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByText(JSON.stringify(indexer))).toBeInTheDocument();
});

test.each([
  ["{TXID}", "Page not found"],
  ["13305040-0", "API 13305040-0"],
  [hash, `API ${hash}`],
])("validates %s on API-backed chains", (id, expected) => {
  renderRoute(id, false);
  expect(screen.getByText(expected)).toBeInTheDocument();
  expect(api.fetch).not.toHaveBeenCalled();
});
