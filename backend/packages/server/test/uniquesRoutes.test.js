const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const Koa = require("koa");

const nftPaths = [
  "/accounts/alice/nft/instances",
  "/accounts/alice/nft/transfers",
  "/extrinsics/123-4/unique-transfers",
  "/uniques/classes",
];

test("a chain without uniques returns 404 on every NFT route", async (t) => {
  process.env.CHAIN = "polkadot";
  const app = new Koa();
  require("../src/routes")(app);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of nftPaths) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404, path);
  }

  const router = app.middleware[0].router;
  for (const path of [
    "/accounts/alice/transfers",
    "/extrinsics/123-4/transfers",
  ]) {
    assert.ok(router.match(path, "GET").route, path);
  }
});

test("the optional uniques router provides account and extrinsic NFT routes", () => {
  const router = require("../src/features/uniques/routes");
  for (const path of nftPaths) {
    assert.ok(router.match(path, "GET").route, path);
  }
});
