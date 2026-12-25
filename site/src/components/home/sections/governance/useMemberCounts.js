import { useEffect, useState } from "react";
import { reportClientError } from "../../../../services/reportClientError";

const disconnected =
  /^(WebSocket is not connected\b|disconnected from wss?:\/\/)/i;

export default function useMemberCounts(api, summary) {
  const [council, setCouncil] = useState();
  const [committee, setCommittee] = useState();
  const showCouncil = Boolean(summary.motions);
  const showCommittee = Boolean(summary.techCommMotions);

  useEffect(() => {
    if (!api?.isConnected) {
      return;
    }

    let cancelled = false;
    async function load(readCount, setCount) {
      try {
        const count = await readCount();
        if (!cancelled && api.isConnected) {
          setCount(count);
        }
      } catch (error) {
        // useChainApi supplies a replacement API after a disconnect.
        if (
          !cancelled &&
          api.isConnected &&
          !disconnected.test(error?.message)
        ) {
          reportClientError(error);
        }
      }
    }

    if (showCouncil && api.derive.elections?.info) {
      load(
        async () => (await api.derive.elections.info()).members.length,
        setCouncil,
      );
    }
    if (showCommittee && api.derive.technicalCommittee?.members) {
      load(
        async () => (await api.derive.technicalCommittee.members()).length,
        setCommittee,
      );
    }

    return () => {
      cancelled = true;
    };
  }, [api, showCouncil, showCommittee]);

  return { council, committee };
}
