import { useParams } from "react-router-dom";
import { useAsyncRetry } from "react-use";
import Layout from "../components/layout";
import Loading from "../components/loadings/loading";
import { PanelButton } from "../components/styled/buttons";
import { FlexCenter } from "../components/styled/flex";
import Extrinsic from "../pages/extrinsic/extrinsic";
import OnChainExtrinsic from "../pages/extrinsic/onChainExtrinsic";
import NotFound from "../pages/notFound";
import api from "../services/api";
import { extrinsicApi } from "../services/urls";
import { isHash } from "../utils/viewFuncs/text";

// Both query variables are non-negative GraphQL Int values.
function isValidIndexer(indexer) {
  return [indexer?.blockHeight, indexer?.extrinsicIndex].every(
    (value) => Number.isInteger(value) && value >= 0 && value <= 2147483647,
  );
}

function parseExtrinsicId(id) {
  const match = /^(\d+)-(\d+)$/.exec(id);
  if (!match) {
    return null;
  }
  const indexer = {
    blockHeight: Number(match[1]),
    extrinsicIndex: Number(match[2]),
  };
  return isValidIndexer(indexer) ? indexer : null;
}

function ExtrinsicByHash({ hash }) {
  const { value, error, loading, retry } = useAsyncRetry(
    () => api.fetch(extrinsicApi(hash)),
    [hash],
  );
  if (loading) {
    return (
      <Layout>
        <Loading />
      </Layout>
    );
  }

  const status = error?.error?.status ?? value?.error?.status;
  if ([204, 400, 404].includes(status)) {
    return <NotFound />;
  }
  if (error && !status) {
    throw error;
  }

  const indexer = value?.result?.indexer;
  if (!isValidIndexer(indexer)) {
    return (
      <Layout>
        <FlexCenter gap={12}>
          Could not load extrinsic.
          <PanelButton onClick={retry}>Retry</PanelButton>
        </FlexCenter>
      </Layout>
    );
  }
  return <OnChainExtrinsic extrinsicIndexer={indexer} />;
}

export default function ExtrinsicRoute({ isUseOnChainBlockData }) {
  const { id = "" } = useParams();
  const normalizedId = id.toLowerCase();
  const indexer = parseExtrinsicId(normalizedId);
  if (!indexer && !isHash(normalizedId)) {
    return <NotFound />;
  }
  if (!isUseOnChainBlockData) {
    return <Extrinsic id={normalizedId} />;
  }
  return indexer ? (
    <OnChainExtrinsic key={normalizedId} extrinsicIndexer={indexer} />
  ) : (
    <ExtrinsicByHash key={normalizedId} hash={normalizedId} />
  );
}
