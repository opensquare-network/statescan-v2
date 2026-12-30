const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const Koa = require("koa");
const { reportBackendError, reportClientError } = require("../src/alerts");
const { handleThrow } = require("../src/middlewares/handleThrow");
const clientErrors = require("../src/features/clientErrors/routes");

const messages = [];
const bot = http.createServer(async (req, res) => {
  let body = "";
  for await (const part of req) {
    body += part;
  }
  messages.push({ path: req.url, ...JSON.parse(body) });
  res.end(JSON.stringify({ code: 0 }));
  bot.emit("message", messages.at(-1));
});
let api;
let base;

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

before(async () => {
  const url = await listen(bot);
  process.env.CHAIN = "statemint";
  process.env.FEISHU_WEBHOOK_URL = `${url}/shared-bot`;

  const app = new Koa();
  app.use(handleThrow);
  app.use(clientErrors.routes());
  app.use((ctx) => ctx.throw(Number(ctx.path.slice(1)), "Database failed"));
  api = http.createServer(app.callback());
  base = await listen(api);
});

after(() => {
  api.close();
  bot.close();
});

function nextMessage() {
  return once(bot, "message", { signal: AbortSignal.timeout(3000) }).then(
    ([message]) => message,
  );
}

function post(data) {
  return fetch(`${base}/client-errors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

test("client errors reach the shared bot with server-defined fields", async () => {
  const message = nextMessage();
  const report = {
    message: "Render failed",
    path: "/blocks?secret=abc",
    stack: "https://site.example/main.js?secret=abc",
    componentStack: "at Block",
    source: "backend",
    chain: "forged",
    content: { text: "forged" },
  };
  assert.equal((await post(report)).status, 200);
  const result = await message;
  assert.equal(result.path, "/shared-bot");
  assert.equal(result.msg_type, "text");
  assert.match(result.content.text, /\[frontend\]\[statemint\]/);
  assert.match(result.content.text, /Render failed/);
  assert.match(result.content.text, /at Block/);
  assert.doesNotMatch(result.content.text, /forged|secret|backend/);
  await post(report);
  assert.equal((await post({ msg_type: "text" })).status, 400);
  assert.equal(
    (await post({ ...report, message: "x".repeat(26000) })).status,
    413,
  );
  assert.equal(messages.length, 1);
});

test("extension reports from older clients do not suppress a site error with the same message", async () => {
  const count = messages.length;
  const message = "Cannot read properties of undefined (reading 'sendMessage')";
  const report = { path: "/accounts/test", message };
  const extension =
    "chrome-extension://dmkamcknogkgcdfhhbddcghachkejeap/injectedScript.bundle.js:2:84027";
  const site = "https://polkadot.statescan.io/static/js/main.js:2:17";
  for (const stack of [
    `Error: ${message}\n    at n (${extension})`,
    `Error: ${message}\n    at ${extension}\n    at ${site}`,
    "run@moz-extension://example/content.js:2:17",
    "@safari-web-extension://example/content.js:2:17",
  ]) {
    const response = await post({ ...report, stack });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true });
  }
  const alert = nextMessage();
  await post({
    ...report,
    stack: `Error: ${message}\n    at n (${site})\n    at ${extension}`,
  });
  const result = await alert;
  assert.ok(result.content.text.includes(site));
  assert.equal(messages.length, count + 1);
});

test("REST 5xx alerts preserve the response and skip client errors", async () => {
  const message = nextMessage();
  assert.equal((await fetch(`${base}/400`)).status, 400);
  const response = await fetch(`${base}/503?secret=abc`);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).message, "Database failed");
  const result = await message;
  assert.equal(result.path, "/shared-bot");
  assert.match(result.content.text, /\[backend\]\[statemint\]/);
  assert.match(result.content.text, /503 GET \/503/);
  assert.doesNotMatch(result.content.text, /secret/);
});

test("uncaught exceptions and rejections report once and exit", async () => {
  for (const [event, action] of [
    ["uncaughtException", "throw new Error('uncaught')"],
    ["unhandledRejection", "Promise.reject(new Error('rejected'))"],
  ]) {
    const count = messages.length;
    const child = spawn(
      process.execPath,
      ["-e", `require('../src/alerts').installErrorAlerts(); ${action}`],
      { cwd: __dirname, timeout: 5000 },
    );
    const [code] = await once(child, "exit");
    assert.equal(code, 1);
    assert.equal(messages.length, count + 1);
    assert.equal(messages.at(-1).path, "/shared-bot");
    assert.match(messages.at(-1).content.text, new RegExp(`server / ${event}`));
  }
});

test("client flood cannot suppress backend alerts, secrets are redacted", async () => {
  for (let i = 0; i < 15; i++) {
    await reportClientError({ path: "/", message: `failure ${i}` });
  }
  const frontend = messages.filter((item) =>
    item.content.text.startsWith("[Statescan][frontend]"),
  );
  assert.equal(frontend.length, 10);
  await reportBackendError(
    new Error("mongodb://user:private@host/db token=private"),
    "database",
  );
  assert.equal(messages.at(-1).path, "/shared-bot");
  assert.match(messages.at(-1).content.text, /\[backend\]\[statemint\]/);
  assert.doesNotMatch(messages.at(-1).content.text, /private/);
});

test("a disabled or failing webhook never interrupts the caller", async (t) => {
  const original = process.env.FEISHU_WEBHOOK_URL;
  const originalWarn = console.warn;
  const warnings = [];
  t.after(() => {
    process.env.FEISHU_WEBHOOK_URL = original;
    console.warn = originalWarn;
  });
  console.warn = (text) => warnings.push(text);
  delete process.env.FEISHU_WEBHOOK_URL;
  const count = messages.length;
  await reportClientError({ path: "/", message: "disabled" });
  await reportBackendError(new Error("disabled"), "test");
  assert.equal(messages.length, count);
  assert.equal(warnings.length, 0);
  process.env.FEISHU_WEBHOOK_URL = "invalid-webhook-secret";
  await reportBackendError(new Error("failure"), "test");
  assert.equal(warnings.length, 1);
  assert.doesNotMatch(warnings[0], /secret/);
});
