import { ApiPromise, WsProvider } from "@polkadot/api";
import getMetadata from "./metadata";
import allOptions from "@osn/provider-options";
import Chains from "../utils/consts/chains";

const apiMap = new Map();

function waitForRuntimeSubscription(provider) {
  // ApiPromise can become ready before its internal runtime subscription is
  // acknowledged. Route that failure into node selection instead of RxJS's
  // unhandled error handler. Other subscriptions keep their normal behavior.
  const subscribe = provider.subscribe.bind(provider);
  return new Promise((resolve, reject) => {
    provider.subscribe = async (type, method, ...args) => {
      if (method !== "state_subscribeRuntimeVersion") {
        return subscribe(type, method, ...args);
      }
      try {
        const id = await subscribe(type, method, ...args);
        resolve();
        return id;
      } catch (error) {
        reject(error);
        // The RPC core treats null as an absent subscription at teardown.
        return null;
      } finally {
        provider.subscribe = subscribe;
      }
    };
  });
}

async function initialize(chain, provider) {
  const { id, metadata } = await getMetadata(provider);
  const runtimeReady = waitForRuntimeSubscription(provider);
  const [api] = await Promise.all([
    ApiPromise.create({
      ...allOptions[chain],
      provider,
      throwOnConnect: true,
      metadata: { [id]: metadata },
    }),
    runtimeReady,
  ]);
  return api;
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
