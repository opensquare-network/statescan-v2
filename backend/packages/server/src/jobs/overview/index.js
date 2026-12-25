const {
  block: { getBlockDb, getExtrinsicCollection },
  asset: { getAssetCol },
  account: { getAddressCollection },
  uniques: { getClassCol, getInstanceCol },
} = require("@statescan/mongo");
const { isAssetsChain, isUniquesChain, isPolimec } = require("../../env");
const { getTransferColByChain } = require("../../common/transfer/col");

let cachedOverview = {};

async function updateHeightsAndIssuance(overview) {
  const col = await getBlockDb().getStatusCol();
  const latest = await col.findOne({ name: "latestHeight" });
  const finalized = await col.findOne({ name: "finalizedHeight" });
  const issuance = await col.findOne({ name: "totalIssuance" });
  if (latest) {
    overview.latestHeight = latest.value;
  }
  if (finalized) {
    overview.finalizedHeight = finalized.value;
  }
  if (issuance) {
    overview.totalIssuance = issuance.value;
  }
}

async function updateSignedExtrinsics(overview) {
  const col = await getExtrinsicCollection();
  overview.signedExtrinsics = await col.count({ isSigned: true });
}

async function updateTransfers(overview) {
  const col = await getTransferColByChain();
  overview.transfers = await col.estimatedDocumentCount();
}

async function updateAccounts(overview) {
  const col = await getAddressCollection();
  overview.accounts = await col.estimatedDocumentCount();
}

async function updateAssets(overview) {
  const col = await getAssetCol();
  overview.assets = await col.countDocuments({ destroyed: false });
}

async function updateNftClasses(overview) {
  const col = await getClassCol();
  const total = await col.countDocuments({ isDestroyed: false });
  const valid = await col.countDocuments({
    isDestroyed: false,
    definitionValid: true,
  });
  overview.nftClasses = { valid, total };
}

async function updateNftInstances(overview) {
  const col = await getInstanceCol();
  const total = await col.countDocuments({ isDestroyed: false });
  const valid = await col.countDocuments({
    isDestroyed: false,
    isClassDestroyed: false,
    $or: [
      { definitionValid: true },
      { definitionValid: null, classDefinitionValid: true },
    ],
  });
  overview.nftInstances = { valid, total };
}

async function updateOverview() {
  const overview = { ...cachedOverview };
  await updateHeightsAndIssuance(overview);
  await updateSignedExtrinsics(overview);
  await updateTransfers(overview);
  await updateAccounts(overview);

  if (isAssetsChain() || isPolimec()) {
    await updateAssets(overview);
  }

  if (isUniquesChain()) {
    await updateNftClasses(overview);
    await updateNftInstances(overview);
  }

  cachedOverview = overview;
}

function getOverview() {
  return cachedOverview;
}

module.exports = {
  updateOverview,
  getOverview,
};
