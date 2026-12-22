import { useMemo } from "react";
import { getChainNodes } from "../../../chain";
import { shallowEqual, useSelector } from "react-redux";
import {
  currentNodeSelector,
  needUpdateNodesSelector,
} from "../../../../store/reducers/nodeSlice";

export default function useCandidateNodes() {
  const currentEndpoint = useSelector(currentNodeSelector);
  const nodes = getChainNodes();
  const needUpdateNodes = useSelector(needUpdateNodesSelector, shallowEqual);

  return useMemo(() => {
    const first3Nodes = nodes.slice(0, 3).map((item) => item.url);
    const candidates = new Set(first3Nodes);
    if (currentEndpoint) {
      candidates.add(currentEndpoint);
    }

    for (const needUpdateNode of needUpdateNodes) {
      candidates.add(needUpdateNode);
    }

    return [...candidates];
  }, [currentEndpoint, nodes, needUpdateNodes]);
}
