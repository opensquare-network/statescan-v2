async function getAccountData(api, address) {
  // NOTE: api.derive.staking.account() must not be used here. It fetches and
  // decodes the whole session.queuedKeys storage on every call (~75ms CPU),
  // while the only field it feeds ("bonded") is not exposed in the GraphQL
  // AccountData type at all. It saturated the event loop under load.
  const promises = [
    api.query.system.account(address),
    api.derive.balances?.all(address).catch(() => null),
  ];
  if (["interlay", "kintsugi"].includes(process.env.CHAIN)) {
    promises.push(api.query.tokens.accounts(address, { token: "INTR" }));
  }

  const [account, balanceAll, intrTokens] = await Promise.all(promises);

  if (!account) {
    return null;
  }

  const accountInfo = api.registry.createType(
    "AccountInfo",
    account.toHex(),
    true,
  );

  return {
    systemAccount: account,
    account: accountInfo,
    balanceAll,
    // Kept for compatibility; the resolver previously only read
    // stakingInfo.stakingLedger for the non-exposed "bonded" field.
    stakingInfo: null,
    intrTokens,
  };
}

module.exports = {
  getAccountData,
};
