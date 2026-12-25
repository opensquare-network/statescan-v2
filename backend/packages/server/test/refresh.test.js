const { test } = require("node:test");
const assert = require("node:assert/strict");
const timers = require("node:timers/promises");
const alerts = require("../src/alerts");
const { createRefreshJob, startPolling } = require("../src/jobs/refresh");

function shutdown() {
  return Object.assign(new Error("interrupted at shutdown"), { code: 11600 });
}

function mockAlerts(t) {
  t.mock.method(console, "error", () => {});
  return t.mock.method(alerts, "reportBackendError", async () => {}).mock;
}

test("a MongoDB restart triggers one delayed read without overlapping ticks", async (t) => {
  const reports = mockAlerts(t);
  const delay = t.mock.method(timers, "setTimeout", async () => {}).mock;
  let calls = 0;
  const run = createRefreshJob("blocks", async () => {
    if (++calls === 1) {
      throw shutdown();
    }
  });
  await Promise.all([run(), run()]);
  assert.equal(calls, 2);
  assert.equal(delay.callCount(), 1);
  assert.deepEqual(delay.calls[0].arguments, [2000]);
  assert.equal(reports.callCount(), 0);
});

test("a failed retry reports the job and allows the next tick to run", async (t) => {
  const reports = mockAlerts(t);
  t.mock.method(timers, "setTimeout", async () => {});
  let calls = 0;
  const error = shutdown();
  const run = createRefreshJob("transfers", async () => {
    if (++calls <= 2) {
      throw error;
    }
  });
  await run();
  assert.equal(calls, 2);
  assert.deepEqual(reports.calls[0].arguments, [error, "transfers"]);
  await run();
  assert.equal(calls, 3);
  assert.equal(reports.callCount(), 1);
});

test("polling reports other errors immediately and keeps scheduling", async (t) => {
  const reports = mockAlerts(t);
  const schedule = t.mock.method(global, "setTimeout", () => {}).mock;
  const error = new Error("invalid metadata");
  let calls = 0;
  await startPolling("specs", async () => {
    if (++calls === 2) {
      throw error;
    }
  });
  assert.equal(calls, 1);
  const [tick, interval] = schedule.calls[0].arguments;
  assert.equal(interval, 6000);
  await tick();
  assert.equal(calls, 2);
  assert.deepEqual(reports.calls[0].arguments, [error, "specs"]);
  assert.equal(schedule.callCount(), 2);
  await schedule.calls[1].arguments[0]();
  assert.equal(calls, 3);
});

test("startup rejects if no initial snapshot can be loaded", async (t) => {
  t.mock.method(timers, "setTimeout", async () => {});
  const schedule = t.mock.method(global, "setTimeout", () => {}).mock;
  const error = shutdown();
  await assert.rejects(
    startPolling("overview", async () => {
      throw error;
    }),
    error,
  );
  assert.equal(schedule.callCount(), 0);
});
