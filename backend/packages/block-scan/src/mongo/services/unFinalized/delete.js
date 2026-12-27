const {
  block: {
    getUnFinalizedEventCollection,
    getUnFinalizedCallCollection,
    getUnFinalizedExtrinsicCollection,
    getUnFinalizedBlockCollection,
  },
} = require("@statescan/mongo");

async function deleteUnFinalizedLte(height) {
  const blockCol = await getUnFinalizedBlockCollection();
  await blockCol.deleteMany({ height: { $lte: height } });

  const finalized = { "indexer.blockHeight": { $lte: height } };
  const eventCol = await getUnFinalizedEventCollection();
  await eventCol.deleteMany(finalized);

  const extrinsicCol = await getUnFinalizedExtrinsicCollection();
  await extrinsicCol.deleteMany(finalized);

  const callCol = await getUnFinalizedCallCollection();
  await callCol.deleteMany(finalized);
}

module.exports = {
  deleteUnFinalizedLte,
};
