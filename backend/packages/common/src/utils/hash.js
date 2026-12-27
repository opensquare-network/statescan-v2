const { keccakAsHex } = require("@polkadot/util-crypto");

function getFixedBlockIndexer(indexer, block, chain) {
  if (!["gargantua", "nexus"].includes(chain)) {
    return indexer;
  }

  const headerU8a = block.header.toU8a();
  const blockHash = keccakAsHex(headerU8a, 256);
  return {
    ...indexer,
    blockHash,
  };
}

function getExtrinsicHash(extrinsic, chain) {
  // GeneralExtrinsic already includes the length and preamble. The outer
  // GenericExtrinsic in polkadot.js 16.5.6 encodes both a second time.
  const encoded = extrinsic.isGeneral?.() ? extrinsic.inner : extrinsic;
  if (!["gargantua", "nexus"].includes(chain)) {
    return encoded.hash.toHex();
  }

  return keccakAsHex(encoded.toU8a(), 256);
}

module.exports = {
  getFixedBlockIndexer,
  getExtrinsicHash,
};
