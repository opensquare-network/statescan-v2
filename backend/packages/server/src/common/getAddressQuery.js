const { encodeAddress, isEthereumAddress } = require("@polkadot/util-crypto");
const {
  utils: { isValidAddress },
} = require("@statescan/common");
const { HttpError } = require("../utils/httpError");
const {
  getSs58FormatOrThrow,
  hasLegacySs58Format,
  getLegacySs58FormatOrThrow,
} = require("../utils/consts/chains");
const { currentChain } = require("../env");

function getMultiAddressQuery(fieldName, address, chain) {
  if (typeof address !== "string" || !isValidAddress(address)) {
    throw new HttpError(400, "Invalid account address");
  }

  const ss58Format = getSs58FormatOrThrow(chain);
  const chainAddress = encodeAddress(address, ss58Format);

  const legacySs58Format = getLegacySs58FormatOrThrow(chain);
  const legacyChainAddress = encodeAddress(address, legacySs58Format);

  return {
    [fieldName]: {
      $in: [chainAddress, legacyChainAddress],
    },
  };
}

function getAddressQuery(fieldName, address) {
  if (isEthereumAddress(address)) {
    return {
      [fieldName]: address.toLowerCase(),
    };
  }

  const chain = currentChain();
  if (hasLegacySs58Format(chain)) {
    return getMultiAddressQuery(fieldName, address, chain);
  }

  return {
    [fieldName]: address,
  };
}

module.exports = {
  getAddressQuery,
};
