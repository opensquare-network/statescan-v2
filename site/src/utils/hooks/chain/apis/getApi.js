import newApi from "../../../../services/chainApi";

function firstAvailable(chain, endpoints) {
  return Promise.any(
    endpoints.map(async (url) => ({ url, api: await newApi(chain, url) })),
  );
}

export default async function getApi(chain, candidates, nodes) {
  try {
    return await firstAvailable(chain, candidates);
  } catch (error) {
    const backups = nodes
      .map(({ url }) => url)
      .filter((url) => !candidates.includes(url));
    if (!backups.length) {
      throw error;
    }
    return firstAvailable(chain, backups);
  }
}
