require("dotenv").config();

const {
  chain: { subscribeFinalizedHeight, updateSpecs, checkSpecs },
  env: { isUseMetaDb },
} = require("@osn/scan-common");
const {
  multisig: { initMultisigScanDb },
} = require("@statescan/mongo");
const { scan } = require("./scan");

async function main() {
  await initMultisigScanDb();
  await subscribeFinalizedHeight();
  if (isUseMetaDb()) {
    await updateSpecs();
    checkSpecs();
  }

  await scan();
}

main()
  .then(() => console.log("Scan finished"))
  .catch((error) => {
    console.error(error);
    setTimeout(() => process.exit(1), 5000);
  });
