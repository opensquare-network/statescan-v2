import { ApiPromise, WsProvider } from "@polkadot/api";
import getMetadata from "./metadata";
import allOptions from "@osn/provider-options";
import Chains from "../utils/consts/chains";

const apiMap = new Map();

async function initialize(chain, provider) {
  const { id, metadata } = await getMetadata(provider);
  return ApiPromise.create({
    ...allOptions[chain],
    provider,
    throwOnConnect: true,
    metadata: { [id]: metadata },
  });
}

async function connect(chain, endpoint) {
  const provider = new WsProvider(endpoint, 1000);
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("RPC connection timed out")),
      10000,
    );
  });

  try {
    const api = await Promise.race([initialize(chain, provider), timeout]);
    // isReady stays resolved after a disconnect. Never reuse a dead connection.
    api.once("disconnected", () => {
      apiMap.delete(endpoint);
      provider.disconnect().catch(() => {});
    });
    return api;
  } catch (error) {
    await provider.disconnect().catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export default async function newApi(chain, endpoint) {
  if (!Object.keys(Chains).includes(chain)) {
    throw new Error(`Invalid chain: ${chain} to construct api`);
  }

  if (!apiMap.has(endpoint)) {
    const pending = connect(chain, endpoint).catch((error) => {
      apiMap.delete(endpoint);
      throw error;
    });
    apiMap.set(endpoint, pending);
  }

  return await apiMap.get(endpoint);
}

export const estimateBlocksTime = async (api, blocks) => {
  const nsPerBlock = api.consts.babe.expectedBlockTime.toNumber();
  return nsPerBlock * blocks;
};
