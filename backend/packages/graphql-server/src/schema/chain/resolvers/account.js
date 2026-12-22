const { chainCall } = require("../../../chainApi");
const { getAccountData } = require("./getAccount");
const BigNumber = require("bignumber.js");

// Cache account data for a short period. The public GraphQL endpoint receives
// a lot of repeated queries for the same accounts; without this every request
// hits the chain nodes again.
const CACHE_TTL_MS = 5 * 1000;
const CACHE_MAX_ENTRIES = 5000;
// Protect the single Node event loop from runaway clients: reject new chain
// work instead of queueing an unbounded amount of it.
const MAX_CONCURRENT_QUERIES = 50;
// Global request-per-second cap for cache misses. The single Node event loop
// cannot sustain an unbounded amount of chain-derived work; over that rate we
// fail fast instead of letting every request time out. Cache hits are free.
const MAX_RPS =
  Math.max(1, parseInt(process.env.CHAIN_ACCOUNT_MAX_RPS, 10)) || 100;
const TOKENS_PER_MS = MAX_RPS / 1000;

const accountCache = new Map();
let inFlight = 0;
let tokens = MAX_RPS;
let tokensUpdatedAt = Date.now();

function takeRateLimitToken() {
  const now = Date.now();
  tokens = Math.min(MAX_RPS, tokens + (now - tokensUpdatedAt) * TOKENS_PER_MS);
  tokensUpdatedAt = now;
  if (tokens < 1) {
    return false;
  }
  tokens -= 1;
  return true;
}

function getCachedAccount(address) {
  const entry = accountCache.get(address);
  if (!entry) {
    return null;
  }
  if (Date.now() - entry.at >= CACHE_TTL_MS) {
    accountCache.delete(address);
    return null;
  }
  return entry.promise;
}

function cacheAccount(address, promise) {
  accountCache.set(address, { at: Date.now(), promise });
  if (accountCache.size > CACHE_MAX_ENTRIES) {
    const oldest = accountCache.keys().next().value;
    accountCache.delete(oldest);
  }
}

function calcTransferable(info) {
  const { free, frozen, reserved } = info;
  const frozenReserveDif = new BigNumber(frozen).minus(reserved);
  const noZeroConsidered = new BigNumber(free || 0)
    .minus(BigNumber.max(frozenReserveDif, 0))
    .toString();
  return BigNumber.max(noZeroConsidered, 0).toString();
}

function getBalanceDetail(systemAccount, intrTokens) {
  if (["interlay", "kintsugi"].includes(process.env.CHAIN)) {
    const free = intrTokens.free.toString();
    const reserved = intrTokens.reserved.toString();
    const frozen = intrTokens.frozen.toString();
    return {
      free,
      reserved,
      miscFrozen: frozen,
      feeFrozen: 0,
      total: (
        intrTokens.free.toBigInt() + intrTokens.reserved.toBigInt()
      ).toString(),
    };
  } else {
    const { data: { free, reserved, feeFrozen, miscFrozen } = {} } =
      systemAccount || {};
    return {
      free: free?.toBigInt().toString(),
      reserved: reserved?.toBigInt().toString(),
      feeFrozen: feeFrozen?.toBigInt().toString(),
      miscFrozen: miscFrozen?.toBigInt().toString(),
      total: (free?.toBigInt() + reserved?.toBigInt()).toString(),
    };
  }
}

function extractAccountInfo(accountData) {
  if (!accountData) {
    return null;
  }

  const balanceDetail = getBalanceDetail(
    accountData.account,
    accountData.intrTokens,
  );
  const { lockedBalance, lockedBreakdown, namedReserves } =
    accountData.balanceAll || {};
  const { stakingLedger } = accountData.stakingInfo || {};

  const allReserves = namedReserves?.reduce((t, r) => t.concat(...r), []);
  let transferrable = calcTransferable(accountData.systemAccount.data.toJSON());
  if (["interlay", "kintsugi"].includes(process.env.CHAIN)) {
    transferrable = accountData.intrTokens.free.toString();
  }

  return {
    data: {
      ...balanceDetail,
      transferrable,
      lockedBalance: lockedBalance?.toBigInt().toString(),
      lockedBreakdown: lockedBreakdown?.map((item) => ({
        reasons: item.reasons.toJSON(),
        amount: item.amount.toBigInt().toString(),
        id: item.id.toHuman(),
      })),
      reservedBreakdown: allReserves?.map((item) => ({
        amount: item.amount.toBigInt().toString(),
        id: item.id.toHuman(),
      })),
      bonded: stakingLedger?.active?.toBigInt().toString(),
    },
    detail: accountData.account?.toJSON(),
  };
}

async function account(_, _args) {
  const { address } = _args;

  const cached = getCachedAccount(address);
  if (cached) {
    return cached;
  }

  if (inFlight >= MAX_CONCURRENT_QUERIES || !takeRateLimitToken()) {
    throw new Error("Service busy, please retry later");
  }

  inFlight += 1;
  const promise = (async () => {
    try {
      const accountData = await chainCall((api) =>
        getAccountData(api, address),
      );
      return extractAccountInfo(accountData);
    } finally {
      inFlight -= 1;
    }
  })();

  cacheAccount(address, promise);

  try {
    return await promise;
  } catch (e) {
    accountCache.delete(address);
    throw e;
  }
}

module.exports = {
  chainAccount: account,
};
