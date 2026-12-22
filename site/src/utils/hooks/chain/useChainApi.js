import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  currentNodeSelector,
  removeCurrentNode,
  setCurrentNode,
} from "../../../store/reducers/nodeSlice";
import { getEnvChain } from "../../env";
import { getChainNodes } from "../../chain";
import useCandidateNodes from "./apis/useCandidateNodes";
import getApi from "./apis/getApi";
import newApi from "../../../services/chainApi";
import { reportClientError } from "../../../services/reportClientError";

export function useChainApi() {
  const chain = getEnvChain();
  const currentEndpoint = useSelector(currentNodeSelector);
  const [api, setApi] = useState();
  const chainNodes = getChainNodes();
  const dispatch = useDispatch();
  const candidateNodes = useCandidateNodes();

  useEffect(() => {
    if (!chainNodes.length) {
      return;
    }
    let cancelled = false;
    let retry;
    let connected;

    function onDisconnect() {
      if (!cancelled) {
        setApi(undefined);
        dispatch(removeCurrentNode());
      }
    }

    async function select() {
      let selected;
      try {
        selected = currentEndpoint
          ? { url: currentEndpoint, api: await newApi(chain, currentEndpoint) }
          : await getApi(chain, candidateNodes, chainNodes);
      } catch {
        if (cancelled) {
          return;
        }
        if (currentEndpoint) {
          onDisconnect();
        } else {
          reportClientError(new Error(`All RPC endpoints failed for ${chain}`));
          retry = setTimeout(select, 15000);
        }
        return;
      }
      if (cancelled) {
        return;
      }
      connected = selected.api;
      connected.on("disconnected", onDisconnect);
      setApi(connected);
      if (!currentEndpoint) {
        dispatch(
          setCurrentNode({ url: selected.url, saveLocalStorage: false }),
        );
      }
    }

    select();
    return () => {
      cancelled = true;
      clearTimeout(retry);
      connected?.off("disconnected", onDisconnect);
    };
  }, [currentEndpoint, chain, dispatch, chainNodes, candidateNodes]);

  return api;
}
