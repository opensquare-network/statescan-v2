import { getEnvChain } from "../../../env";
import useCandidateNodes from "./useCandidateNodes";
import { useEffect } from "react";
import newApi from "../../../../services/chainApi";

export default function useConnectApis() {
  const chain = getEnvChain();
  const candidateNodes = useCandidateNodes();

  useEffect(() => {
    // A failed warm-up is expected. Only report failures when selection fails.
    Promise.allSettled(
      candidateNodes.map((endpoint) => newApi(chain, endpoint)),
    );
  }, [chain, candidateNodes]);
}
