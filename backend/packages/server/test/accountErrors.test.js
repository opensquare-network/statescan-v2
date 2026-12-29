const { test } = require("node:test");
const assert = require("node:assert/strict");
const { encodeAddress } = require("@polkadot/util-crypto");
const { getAddressQuery } = require("../src/common/getAddressQuery");
const {
  getAchainableProfile,
} = require("../src/features/accounts/controllers/achainable");

test("legacy account queries reject malformed addresses and match both formats", () => {
  process.env.CHAIN = "nexus";
  for (const address of ["abc", "0xabcdef", "", ["abc"]]) {
    assert.throws(() => getAddressQuery("address", address), {
      statusCode: 400,
    });
  }
  const key = new Uint8Array(32).fill(1);
  const current = encodeAddress(key, 0);
  const legacy = encodeAddress(key, 42);
  for (const address of [current, legacy]) {
    assert.deepEqual(getAddressQuery("owner", address), {
      owner: { $in: [current, legacy] },
    });
  }
  const evm = `0x${"AB".repeat(20)}`;
  assert.deepEqual(getAddressQuery("from", evm), { from: evm.toLowerCase() });
});

test("disabled profiles return 404 and incomplete settings still raise 500", async () => {
  const ctx = { params: { address: encodeAddress(new Uint8Array(32)) } };
  delete process.env.ACHAINABLE_PROFILE_URL;
  delete process.env.ACHAINABLE_AUTHORIZATION_KEY;
  await assert.rejects(getAchainableProfile(ctx), { statusCode: 404 });
  process.env.ACHAINABLE_PROFILE_URL = "https://example.invalid";
  await assert.rejects(getAchainableProfile(ctx), { statusCode: 500 });
  delete process.env.ACHAINABLE_PROFILE_URL;
  process.env.ACHAINABLE_AUTHORIZATION_KEY = "test";
  await assert.rejects(getAchainableProfile(ctx), { statusCode: 500 });
});
