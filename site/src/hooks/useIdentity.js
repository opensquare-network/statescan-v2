import { useEffect, useState } from "react";
import useChainSettings from "../utils/hooks/chain/useChainSettings";
import { createFetchIdentity } from "@osn/common";
import { gql } from "@apollo/client";
import { IDENTITY_ID_TYPE, IDENTITY_JUDGEMENT } from "../utils/constants";
import { useIdentityLazyQuery } from "./apollo";
import { isEvmAddress } from "../utils/reviveAddress";

export const fetchIdentity = createFetchIdentity(
  process.env.REACT_APP_PUBLIC_IDENTITY_SERVER_HOST,
);

const identityCacheMap = new Map();

export function useIdentity(address = "") {
  const { modules, identity: identityChain } = useChainSettings();
  const hasIdentity = modules?.identity;
  const [fetcher] = useIdentityLazyQuery(GET_IDENTITY);
  const [loaded, setLoaded] = useState();
  const identity =
    loaded?.address === address ? loaded.value : identityCacheMap.get(address);

  useEffect(() => {
    if (!address || identity || isEvmAddress(address)) {
      return;
    }

    let cancelled = false;
    async function loadIdentity() {
      let result;
      try {
        result = hasIdentity
          ? await fetcher({ variables: { account: address } })
          : await fetchIdentity(identityChain, address);
      } catch {
        // Identity is optional. Keep showing the address if the request fails.
        return;
      }

      // Apollo can resolve with an error and no data.
      const record = hasIdentity ? result?.data?.identity : result;
      if (cancelled || !record) {
        return;
      }
      const value = hasIdentity ? normalizeIdentity(record) : record;
      identityCacheMap.set(address, value);
      setLoaded({ address, value });
    }

    loadIdentity();
    return () => {
      cancelled = true;
    };
  }, [identity, address, hasIdentity, identityChain, fetcher]);

  return identity;
}

const GET_IDENTITY = gql`
  query GetIdentity($account: String!) {
    identity(account: $account) {
      account
      display
      fullDisplay
      judgements {
        judgement
      }
      parentInfo {
        display
        judgements {
          judgement
        }
      }
      isSub
    }
  }
`;

// osn/common fetchIdentity result
function normalizeIdentity(identity) {
  const info = normalizeIdentityInfo(identity);

  return {
    address: identity?.account,
    info,
  };
}

function normalizeIdentityInfo(identity) {
  if (!identity?.display && !identity?.parentInfo?.display) {
    return {
      status: IDENTITY_ID_TYPE.NO_ID,
    };
  }

  const judgements = identity?.isSub
    ? identity?.parentInfo?.judgements
    : identity?.judgements;

  const isAuthorized = judgements?.some?.(
    (j) =>
      j.judgement === IDENTITY_JUDGEMENT.Reasonable ||
      j.judgement === IDENTITY_JUDGEMENT.KnownGood,
  );
  const isBad = judgements?.some?.(
    (j) =>
      j.judgement === IDENTITY_JUDGEMENT.Erroneous ||
      j.judgement === IDENTITY_JUDGEMENT.LowQuality,
  );

  let status;
  if (identity?.isSub) {
    if (isAuthorized) {
      status = IDENTITY_ID_TYPE.VERIFIED_LINKED;
    } else if (isBad) {
      status = IDENTITY_ID_TYPE.ERRONEOUS_LINKED;
    } else {
      status = IDENTITY_ID_TYPE.NOT_VERIFIED_LINKED;
    }
  } else {
    if (isAuthorized) {
      status = IDENTITY_ID_TYPE.VERIFIED;
    } else if (isBad) {
      status = IDENTITY_ID_TYPE.ERRONEOUS;
    } else {
      status = IDENTITY_ID_TYPE.NOT_VERIFIED;
    }
  }

  return {
    display: identity?.fullDisplay,
    status,
  };
}
