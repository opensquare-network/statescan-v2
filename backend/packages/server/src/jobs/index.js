const { updateOverview } = require("./overview");
const { queryAndSetSpecs } = require("./runtime");
const { startCronJobs } = require("./cron");
const { startPolling } = require("./refresh");

async function startJobs() {
  await startPolling("Refresh overview", updateOverview);
  await startPolling("Refresh runtime specs", queryAndSetSpecs);
  startCronJobs();
}

module.exports = {
  startJobs,
};
