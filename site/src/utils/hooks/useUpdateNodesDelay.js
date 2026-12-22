import { useEffect } from "react";
import { useDispatch } from "react-redux";

import newApi from "../../services/chainApi";
import { setNodesDelay } from "../../store/reducers/nodeSlice";
import { getEnvChain } from "../env";
import useCandidateNodes from "./chain/apis/useCandidateNodes";

const TIMEOUT = 10000;
let count = 0;

const fetchApiTime = async (api) => {
  const startTime = Date.now();
  try {
    await api.rpc.system.chain();
  } catch (e) {
    return "error";
  }

  const endTime = Date.now();
  return endTime - startTime;
};

const timeout = async (ms) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
  return "timeout";
};

const testNet = async (api) => {
  return await Promise.race([fetchApiTime(api), timeout(TIMEOUT)]);
};

async function getNodeDelay(chain, url) {
  try {
    const api = await newApi(chain, url);
    return await testNet(api);
  } catch (e) {
    return "error";
  }
}

async function updateUrlDelay(chain, url, dispatch) {
  const delay = await getNodeDelay(chain, url);
  dispatch(setNodesDelay({ url, delay }));
}

function useUpdateNodesDelay() {
  const chain = getEnvChain();
  const dispatch = useDispatch();
  const candidateNodes = useCandidateNodes();

  useEffect(() => {
    const intervalId = setInterval(async () => {
      if (count++ === 0) {
        // update delay for all endpoints at the first time
        await Promise.all(
          candidateNodes.map((url) => updateUrlDelay(chain, url, dispatch)),
        );
      } else if (candidateNodes && candidateNodes.length > 0) {
        const url = candidateNodes[count % candidateNodes.length];
        await updateUrlDelay(chain, url, dispatch);
      }
    }, 5000);

    return () => clearInterval(intervalId);
  }, [dispatch, chain, candidateNodes]);
}

export default useUpdateNodesDelay;
