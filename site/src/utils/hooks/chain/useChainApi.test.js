import { EventEmitter } from "events";
import { configureStore } from "@reduxjs/toolkit";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { ApiPromise, WsProvider } from "@polkadot/api";
import node from "../../../store/reducers/nodeSlice";
import newApi from "../../../services/chainApi";
import getMetadata from "../../../services/metadata";
import { reportClientError } from "../../../services/reportClientError";
import useConnectApis from "./apis/useConnectApis";
import useUpdateNodesDelay from "../useUpdateNodesDelay";
import { useChainApi } from "./useChainApi";

jest.mock("@polkadot/api", () => ({
  ApiPromise: { create: jest.fn() },
  WsProvider: jest.fn(),
}));
jest.mock("@osn/provider-options", () => ({}));
jest.mock("../../../services/metadata", () => jest.fn());
jest.mock("../../../services/reportClientError", () => ({
  reportClientError: jest.fn(),
}));
jest.mock("../../env", () => ({ getEnvChain: () => "polkadot" }));
jest.mock("../../consts/chains", () => ({ polkadot: {} }));
jest.mock("../../chain", () => {
  const nodes = ["a", "b", "c", "d"].map((url) => ({ url }));
  return { getChainNodes: () => nodes };
});

const apis = [];
const disconnected = new Error(
  "disconnected from wss://rpc: 1006:: Abnormal Closure",
);

beforeEach(() => {
  WsProvider.mockImplementation((endpoint) => ({
    endpoint,
    subscribe: jest.fn().mockResolvedValue("runtime-id"),
    disconnect: jest.fn().mockResolvedValue(),
  }));
  getMetadata.mockResolvedValue({ id: "id", metadata: "metadata" });
  ApiPromise.create.mockImplementation(async ({ provider }) => {
    provider.subscribe("state_runtimeVersion", "state_subscribeRuntimeVersion");
    const api = Object.assign(new EventEmitter(), { url: provider.endpoint });
    apis.push(api);
    return api;
  });
});

test("a failed runtime subscription rejects the node even if the API is ready", async () => {
  const error = new Error("No response received from RPC endpoint in 60s");
  const disconnect = jest.fn().mockResolvedValue();
  WsProvider.mockImplementationOnce(() => ({
    subscribe: jest.fn().mockRejectedValue(error),
    disconnect,
  }));
  const { result } = mount();
  await waitFor(() => expect(result.current?.url).toBe("b"));
  expect(disconnect).toHaveBeenCalled();
  expect(reportClientError).not.toHaveBeenCalled();
});

afterEach(() => {
  cleanup();
  apis.splice(0).forEach((api) => api.emit("disconnected"));
  jest.useRealTimers();
});

function mount() {
  const store = configureStore({ reducer: { node } });
  const { result } = renderHook(
    () => {
      useConnectApis();
      useUpdateNodesDelay();
      return useChainApi();
    },
    {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
    },
  );
  return { result, store };
}

test("a rejected warm-up does not prevent selection or a later retry", async () => {
  getMetadata.mockRejectedValueOnce(disconnected);
  const { result } = mount();
  await waitFor(() => expect(result.current?.url).toBe("b"));
  expect(WsProvider.mock.results[0].value.disconnect).toHaveBeenCalled();
  await expect(newApi("polkadot", "a")).resolves.toMatchObject({ url: "a" });
  expect(reportClientError).not.toHaveBeenCalled();
});

test("disconnecting the selected API switches to another live node", async () => {
  const { result, store } = mount();
  await waitFor(() => expect(result.current?.url).toBe("a"));
  const previous = result.current;
  act(() => {
    previous.emit("disconnected");
  });
  await waitFor(() => expect(result.current?.url).toBe("b"));
  expect(store.getState().node.currentNode).toBe("b");
  expect(previous.listenerCount("disconnected")).toBe(0);
  expect(reportClientError).not.toHaveBeenCalled();
});

test("failed API initialization falls back beyond the first three nodes", async () => {
  for (let i = 0; i < 3; i++) {
    ApiPromise.create.mockRejectedValueOnce(disconnected);
  }
  const { result } = mount();
  await waitFor(() => expect(result.current?.url).toBe("d"));
  expect(reportClientError).not.toHaveBeenCalled();
});

test("an outage is reported, failed delay probes are handled and selection retries", async () => {
  jest.useFakeTimers();
  getMetadata.mockRejectedValue(disconnected);
  const { store, result } = mount();
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  expect(store.getState().node.nodes[0].delay).toBe("error");
  expect(reportClientError).toHaveBeenCalledWith(
    new Error("All RPC endpoints failed for polkadot"),
  );
  getMetadata.mockResolvedValue({ id: "id", metadata: "metadata" });
  await act(async () => {
    jest.advanceTimersByTime(15000);
  });
  expect(result.current).toBeDefined();
});

test("a stalled connection expires and does not poison the cache", async () => {
  jest.useFakeTimers();
  getMetadata.mockReturnValueOnce(new Promise(() => {}));
  const pending = newApi("polkadot", "a");
  jest.advanceTimersByTime(10000);
  await expect(pending).rejects.toThrow("timed out");
  expect(WsProvider.mock.results[0].value.disconnect).toHaveBeenCalled();
  await expect(newApi("polkadot", "a")).resolves.toMatchObject({ url: "a" });
});
