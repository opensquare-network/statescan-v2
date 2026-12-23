/**
 * @jest-environment node
 */
import { hasRevive } from "./chain";
import {
  convertArgsForJsonView,
  convertArgsForTableView,
} from "./dataTransformer";

jest.mock("./chain", () => ({ hasRevive: jest.fn() }));
jest.mock("@polkadot/util-crypto", () => ({
  isAddress: (value) =>
    value === "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY",
}));
jest.mock("../components/address", () => () => null);
jest.mock("../components/extrinsic/contractLabel", () => () => null);
jest.mock("../components/extrinsic/reviveCallData", () => ({}));
jest.mock("../components/dataDisplay/longText", () => () => null);
jest.mock("../components/dataDisplay/decodableBytesDisplay", () => () => null);
jest.mock("./hex", () => jest.fn());

const address20 = "0x99d7801dac56be96eac136f16fe8bf44751b60c3";
const address32 = `0x${"12".repeat(32)}`;
const id = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY";

function renderArg(type, value) {
  const args = [{ name: "dest", type, value }];
  return convertArgsForTableView(args).object_data[0][1];
}

test("Polkadot 18695725-2 displays Address20 without an account link", () => {
  const args = [
    { name: "dest", type: "AccountIdLookupOf", value: { address20 } },
    { name: "keepAlive", type: "bool", value: false },
  ];
  const table = convertArgsForTableView(args, "balances", "transferAll");
  expect(table.object_data).toEqual([
    ["dest", address20],
    ["keepAlive", false],
  ]);
  expect(convertArgsForJsonView(args, "balances", "transferAll")).toEqual({
    dest: { address20 },
    keepAlive: false,
  });
});

test("revive chains can link to the unwrapped EVM address", () => {
  hasRevive.mockReturnValueOnce(true);
  expect(renderArg("MultiAddress", { address20 }).props.address).toBe(
    address20,
  );
});

test("nested vector arguments link accounts and preserve non-account variants", () => {
  const raw = { raw: "0x0102" };
  const index = { index: 0 };
  const value = [id, { id }, { address32 }, { address20 }, raw, index, null];
  const { args } = renderArg("RuntimeCall", {
    args: [{ name: "targets", type: "Vec<LookupSource>", value }],
  });
  const items = args.object_data[0][1];
  expect(items.slice(0, 3).map((item) => item.props.address)).toEqual([
    id,
    id,
    address32,
  ]);
  expect(items.slice(3)).toEqual([address20, raw, index, null]);
});

test.each([
  null,
  { index: 7 },
  { raw: "0x1234" },
  { id: {} },
  "invalid",
  "0x123456",
])("does not decode unsupported address input %p", (value) =>
  expect(renderArg("MultiAddress", value)).toEqual(value),
);
