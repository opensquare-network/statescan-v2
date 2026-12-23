import { act, renderHook, waitFor } from "@testing-library/react";
import useChainSettings from "../utils/hooks/chain/useChainSettings";
import { useIdentityLazyQuery } from "./apollo";
import { fetchIdentity, useIdentity } from "./useIdentity";

jest.mock("../utils/hooks/chain/useChainSettings", () => jest.fn());
jest.mock("../utils/chain", () => ({ getFilteredMenus: (menus) => menus }));
jest.mock("@osn/common", () => ({ createFetchIdentity: () => jest.fn() }));
jest.mock("viem", () => ({ getAddress: jest.fn() }));
jest.mock("./apollo", () => ({ useIdentityLazyQuery: jest.fn() }));

const query = jest.fn();

function response(account) {
  return {
    data: {
      identity: { account, display: "Alice", fullDisplay: "Alice" },
    },
  };
}

beforeEach(() => {
  useChainSettings.mockReturnValue({ modules: { identity: true } });
  useIdentityLazyQuery.mockReturnValue([query]);
});

test.each([
  ["missing response", undefined],
  ["GraphQL error", { error: new Error("unavailable"), data: undefined }],
  ["null data", { data: null }],
  ["unregistered account", { data: { identity: null } }],
])(
  "%s leaves the address visible and allows a later lookup",
  async (address, result) => {
    const pending = Promise.resolve(result);
    query.mockReturnValueOnce(pending).mockResolvedValueOnce(response(address));
    const { result: first, unmount } = renderHook(() => useIdentity(address));
    await pending;
    expect(first.current).toBeUndefined();
    unmount();

    const { result: second } = renderHook(() => useIdentity(address));
    await waitFor(() => expect(second.current?.info.display).toBe("Alice"));
    expect(query).toHaveBeenCalledTimes(2);
  },
);

test("both lookup services handle a rejected request", async () => {
  query.mockRejectedValueOnce(new Error("offline"));
  const { result: gql } = renderHook(() => useIdentity("gql-address"));
  await waitFor(() => expect(query).toHaveBeenCalledTimes(1));
  expect(gql.current).toBeUndefined();

  useChainSettings.mockReturnValue({ identity: "polkadot" });
  fetchIdentity.mockRejectedValueOnce(new Error("offline"));
  const { result: rest } = renderHook(() => useIdentity("rest-address"));
  await waitFor(() =>
    expect(fetchIdentity).toHaveBeenCalledWith("polkadot", "rest-address"),
  );
  expect(rest.current).toBeUndefined();
});

test("a late result cannot replace another address's identity", async () => {
  let resolve;
  query.mockReturnValueOnce(new Promise((done) => (resolve = done)));
  query.mockResolvedValueOnce(response("second"));
  const { result, rerender } = renderHook((address) => useIdentity(address), {
    initialProps: "first",
  });
  rerender("second");
  await act(async () => resolve(response("first")));
  expect(result.current.address).toBe("second");
  expect(query).toHaveBeenLastCalledWith({ variables: { account: "second" } });

  rerender("0x1111111111111111111111111111111111111111");
  expect(result.current).toBeUndefined();
  rerender("");
  expect(result.current).toBeUndefined();
  rerender("second");
  expect(result.current.info.display).toBe("Alice");
  expect(query).toHaveBeenCalledTimes(2);
});
