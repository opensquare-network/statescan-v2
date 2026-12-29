const {
  store: { addNativeTransfer },
} = require("@statescan/common");
const { resolveExtrinsic } = require("../../extrinsic/general");

async function handleTransfer(event, indexer, extrinsic) {
  const from = event.data[0].toString();
  const to = event.data[1].toString();
  const value = event.data[2].toJSON();

  const isSigned = extrinsic ? resolveExtrinsic(extrinsic).isSigned : false;

  addNativeTransfer(indexer.blockHash, {
    indexer,
    from,
    to,
    balance: value,
    isSigned,
  });
}

module.exports = {
  handleTransfer,
};
