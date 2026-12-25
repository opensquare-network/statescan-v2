const timers = require("node:timers/promises");
const alerts = require("../alerts");

// These jobs only read MongoDB and replace an in-memory cache on success.
async function refreshWithRetry(refresh) {
  try {
    await refresh();
  } catch (error) {
    if (error?.code !== 11600 && error?.codeName !== "InterruptedAtShutdown") {
      throw error;
    }
    await timers.setTimeout(2000);
    await refresh();
  }
}

// Cron and timer callbacks don't await rejected promises. Keep the previous
// snapshot available and let the next scheduled run recover.
function createRefreshJob(name, refresh) {
  let running = false;
  return async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await refreshWithRetry(refresh);
    } catch (error) {
      console.error(name, error);
      void alerts.reportBackendError(error, name);
    } finally {
      running = false;
    }
  };
}

async function startPolling(name, refresh) {
  // Startup must still fail if we cannot populate the initial snapshot.
  await refreshWithRetry(refresh);
  const run = createRefreshJob(name, refresh);
  async function tick() {
    await run();
    setTimeout(tick, 6000);
  }
  setTimeout(tick, 6000);
}

module.exports = { createRefreshJob, startPolling };
