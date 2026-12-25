import { act, renderHook, waitFor } from "@testing-library/react";
import { reportClientError } from "../../../../services/reportClientError";
import useMemberCounts from "./useMemberCounts";

jest.mock("../../../../services/reportClientError", () => ({
  reportClientError: jest.fn(),
}));

const summary = { motions: {}, techCommMotions: {} };

function createApi() {
  return {
    isConnected: true,
    derive: {
      elections: { info: jest.fn().mockResolvedValue({ members: [1, 2] }) },
      technicalCommittee: { members: jest.fn().mockResolvedValue([1]) },
    },
  };
}

test("a failed member subscription recovers with the replacement API", async () => {
  const first = createApi();
  first.derive.elections.info.mockRejectedValue(
    new Error(
      'WebSocket is not connected\nFailed WS Request: {"method":"state_subscribeStorage"}',
    ),
  );
  const { result, rerender } = renderHook(
    (api) => useMemberCounts(api, summary),
    {
      initialProps: first,
    },
  );
  await waitFor(() => expect(result.current.committee).toBe(1));
  expect(result.current.council).toBeUndefined();
  rerender(createApi());
  await waitFor(() => expect(result.current.council).toBe(2));
  expect(reportClientError).not.toHaveBeenCalled();
});

test("an old response cannot overwrite the active node's member count", async () => {
  let resolveOld;
  const first = createApi();
  first.derive.technicalCommittee.members.mockReturnValue(
    new Promise((resolve) => {
      resolveOld = resolve;
    }),
  );
  const { result, rerender } = renderHook(
    (api) => useMemberCounts(api, summary),
    {
      initialProps: first,
    },
  );
  rerender(createApi());
  await waitFor(() => expect(result.current.committee).toBe(1));
  await act(async () => resolveOld([1, 2, 3]));
  expect(result.current.committee).toBe(1);
});

test("skips disconnected nodes and hidden sections, preserving real zero counts", async () => {
  const api = createApi();
  api.derive.elections.info.mockResolvedValue({ members: [] });
  const { result, rerender } = renderHook(
    (node) => useMemberCounts(node, { motions: {} }),
    {
      initialProps: { ...api, isConnected: false },
    },
  );
  expect(api.derive.elections.info).not.toHaveBeenCalled();
  rerender(api);
  await waitFor(() => expect(result.current.council).toBe(0));
  expect(api.derive.technicalCommittee.members).not.toHaveBeenCalled();
});

test("unexpected errors on an active node are reported", async () => {
  const api = createApi();
  const error = new Error("unexpected member data");
  api.derive.technicalCommittee.members.mockRejectedValue(error);
  const { result } = renderHook(() => useMemberCounts(api, summary));
  await waitFor(() => expect(result.current.council).toBe(2));
  expect(reportClientError).toHaveBeenCalledWith(error);
});
