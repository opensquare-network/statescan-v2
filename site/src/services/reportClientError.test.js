import api from "./api";
import { reportClientError } from "./reportClientError";

jest.mock("./api", () => ({ post: jest.fn() }));

const originalEnv = process.env.NODE_ENV;
afterEach(() => {
  process.env.NODE_ENV = originalEnv;
  jest.restoreAllMocks();
});

test("production errors include the hash route, omit the query and deduplicate", async () => {
  process.env.NODE_ENV = "production";
  window.history.replaceState({}, "", "/#/blocks/123?secret=abc");
  const error = new Error("Render failed");
  await reportClientError(error, "at Block");
  await reportClientError(error);
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith("client-errors", {
    path: "/blocks/123",
    message: "Render failed",
    stack: error.stack.slice(0, 1500),
    componentStack: "at Block",
  });
});

test("development, cancellations and crawlers are skipped", async () => {
  await reportClientError(new Error("development"));
  process.env.NODE_ENV = "production";
  await reportClientError({ name: "AbortError", message: "cancelled" });
  jest.spyOn(navigator, "userAgent", "get").mockReturnValue("Googlebot/2.1");
  await reportClientError(new Error("crawler"));
  jest.spyOn(navigator, "userAgent", "get").mockReturnValue("Lightpanda/1.0");
  await reportClientError(new Error("WebSocket is not connected"));
  expect(api.post).not.toHaveBeenCalled();
});

test("unhandled websocket errors are still reported", async () => {
  process.env.NODE_ENV = "production";
  const message =
    "disconnected from wss://rpc.example: 1006:: Abnormal Closure";
  await reportClientError(new Error(message));
  expect(api.post).toHaveBeenCalledWith(
    "client-errors",
    expect.objectContaining({ message }),
  );
});

test("only errors originating in browser extensions are skipped", async () => {
  process.env.NODE_ENV = "production";
  const extension = "chrome-extension://example/provider.js:81:16";
  const site = "https://polkadot.statescan.io/static/js/main.js:1:25";
  await reportClientError({
    message: "instance.destroyTonkeeper is not a function",
    stack: `TypeError: failed\n    at new TonProvider (${extension})\n    at ${site}`,
  });
  await reportClientError({
    message: "addon",
    stack: "run@moz-extension://id/a.js:1:2",
  });
  await reportClientError({
    message: "site error",
    stack: `Error: failure\n    at ${site}\n    at ${extension}`,
  });
  await reportClientError({
    message: "No response received from RPC endpoint in 60s",
    stack: `@${site}`,
  });
  expect(api.post.mock.calls.map(([, data]) => data.message)).toEqual([
    "site error",
    "No response received from RPC endpoint in 60s",
  ]);
});

test("a rejected report does not produce another unhandled rejection", async () => {
  process.env.NODE_ENV = "production";
  api.post.mockRejectedValueOnce(new Error("offline"));
  await expect(reportClientError("failed")).resolves.toBeUndefined();
  expect(api.post).toHaveBeenCalledTimes(1);
});

test("browser handlers report uncaught exceptions and rejections", () => {
  process.env.NODE_ENV = "production";
  const listeners = jest.spyOn(window, "addEventListener");
  jest.isolateModules(() => {
    const isolatedApi = require("./api");
    require("./reportClientError");
    const handlers = Object.fromEntries(listeners.mock.calls);
    handlers.error({
      filename: "chrome-extension://id/provider.js",
      message: "injected",
    });
    handlers.error({ error: new Error("uncaught") });
    handlers.unhandledrejection({ reason: new Error("rejection") });
    expect(isolatedApi.post.mock.calls.map(([, data]) => data.message)).toEqual(
      ["uncaught", "rejection"],
    );
    window.removeEventListener("error", handlers.error);
    window.removeEventListener(
      "unhandledrejection",
      handlers.unhandledrejection,
    );
  });
});
