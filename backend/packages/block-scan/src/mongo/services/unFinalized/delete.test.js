const mockBlock = { deleteMany: jest.fn() };
const mockEvent = { deleteMany: jest.fn() };
const mockExtrinsic = { deleteMany: jest.fn() };
const mockCall = { deleteMany: jest.fn() };

jest.mock("@statescan/mongo", () => ({
  block: {
    getUnFinalizedBlockCollection: () => mockBlock,
    getUnFinalizedEventCollection: () => mockEvent,
    getUnFinalizedExtrinsicCollection: () => mockExtrinsic,
    getUnFinalizedCallCollection: () => mockCall,
  },
}));

const { deleteUnFinalizedLte } = require("./delete");

test("prunes temporary data only through the scanned height", async () => {
  await deleteUnFinalizedLte(100);
  expect(mockBlock.deleteMany).toHaveBeenCalledWith({ height: { $lte: 100 } });
  for (const col of [mockEvent, mockExtrinsic, mockCall]) {
    expect(col.deleteMany).toHaveBeenCalledTimes(1);
    expect(col.deleteMany).toHaveBeenCalledWith({
      "indexer.blockHeight": { $lte: 100 },
    });
  }
});
