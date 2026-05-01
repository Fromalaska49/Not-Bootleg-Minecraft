import assert from "node:assert/strict";
import { CHUNK_SIZE } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { BlockEntityType } from "../src/world/blockEntities.js";
import {
  FURNACE_COOK_TIME_TOTAL,
  canSmelt,
  getFurnaceRecipe,
  tickFurnaceData,
} from "../src/world/furnace.js";
import { createItemStack } from "../src/world/inventory.js";
import { ItemId } from "../src/world/items.js";
import { World } from "../src/world/world.js";

function findSectionRecord(records, cx, cz, sy) {
  return records.find((record) => record.cx === cx && record.cz === cz && record.sy === sy);
}

function findBlockEntityEntry(record, key) {
  return record?.blockEntities.find(([entryKey]) => entryKey === key) || null;
}

const world = new World(77);
assert.equal(world.setBlock(1, 20, 1, BlockId.CHEST), true);

const entity = world.getBlockEntityAt(1, 20, 1);
assert.ok(entity);
assert.equal(entity.type, BlockEntityType.CHEST);
assert.equal(entity.blockId, BlockId.CHEST);
assert.equal(entity.data.slots.length, 27);
assert.deepEqual(entity.data.slots.filter(Boolean), []);

assert.equal(world.interactBlockEntity(1, 20, 1), false);
entity.data.slots[0] = createItemStack(ItemId.DIRT, 12);
world.syncBlockEntityToSaveData(1, 20, 1, entity);

const savedRecords = world.serializeDirtyChunkSectionRecords({ worldId: "test" });
const savedRecord = findSectionRecord(savedRecords, 0, 0, 1);
const savedEntry = findBlockEntityEntry(savedRecord, "1,20,1");
assert.ok(savedEntry);
assert.deepEqual(savedEntry[1], {
  type: BlockEntityType.CHEST,
  blockId: BlockId.CHEST,
  metadata: 0,
  data: {
    slots: [
      createItemStack(ItemId.DIRT, 12),
      ...new Array(26).fill(null),
    ],
  },
});

const restored = new World(77);
restored.import({ seed: 77, chunkSections: savedRecords });
restored.ensureChunk(0, 0);
assert.equal(restored.getBlockEntityAt(1, 20, 1).type, BlockEntityType.CHEST);
assert.equal(restored.getBlockEntityAt(1, 20, 1).data.slots[0].itemId, ItemId.DIRT);
assert.equal(restored.getBlockEntityAt(1, 20, 1).data.slots[0].count, 12);

assert.equal(restored.setBlock(1, 20, 1, BlockId.AIR), true);
assert.equal(restored.getBlockEntityAt(1, 20, 1), null);
assert.equal(restored.blockEntityData.has("1,20,1"), false);
const loadedRemoveRecord = findSectionRecord(
  restored.serializeDirtyChunkSectionRecords({ worldId: "test" }),
  0,
  0,
  1,
);
assert.ok(loadedRemoveRecord);
assert.equal(findBlockEntityEntry(loadedRemoveRecord, "1,20,1"), null);

const unloaded = new World(77);
unloaded.import({ seed: 77, chunkSections: savedRecords });
assert.equal(unloaded.getBlockEntityAt(1, 20, 1), null);
assert.equal(unloaded.blockEntityData.has("1,20,1"), true);

const removedPayload = unloaded.removeBlockEntityAt(1, 20, 1);
assert.ok(removedPayload);
assert.equal(unloaded.blockEntityData.has("1,20,1"), false);

const unloadedRemoveRecords = unloaded.serializeDirtyChunkSectionRecords({ worldId: "test" });
const unloadedRemoveRecord = findSectionRecord(unloadedRemoveRecords, 0, 0, 1);
assert.ok(unloadedRemoveRecord);
assert.equal(findBlockEntityEntry(unloadedRemoveRecord, "1,20,1"), null);

const simulationDistanceWorld = new World(78);
assert.equal(simulationDistanceWorld.setBlock(1, 20, 1, BlockId.FURNACE), true);
assert.equal(simulationDistanceWorld.setBlock(CHUNK_SIZE * 3 + 1, 20, 1, BlockId.FURNACE), true);
simulationDistanceWorld.getBlockEntityAt(1, 20, 1).data.input = createItemStack(ItemId.IRON_ORE, 1);
simulationDistanceWorld.getBlockEntityAt(1, 20, 1).data.fuel = createItemStack(ItemId.COAL, 1);
simulationDistanceWorld.getBlockEntityAt(CHUNK_SIZE * 3 + 1, 20, 1).data.input = createItemStack(ItemId.IRON_ORE, 1);
simulationDistanceWorld.getBlockEntityAt(CHUNK_SIZE * 3 + 1, 20, 1).data.fuel = createItemStack(ItemId.COAL, 1);
simulationDistanceWorld.update(0.05, {
  activeCenter: [1, 20, 1],
  entitySimulationDistance: 0,
});
assert.ok(simulationDistanceWorld.getBlockEntityAt(1, 20, 1).data.cookTime > 0);
assert.equal(simulationDistanceWorld.getBlockEntityAt(CHUNK_SIZE * 3 + 1, 20, 1).data.cookTime, 0);
assert.equal(simulationDistanceWorld.getBlockEntityStats().activeChunks, 1);
assert.equal(simulationDistanceWorld.getBlockEntityStats().inactiveChunks, 1);
assert.equal(simulationDistanceWorld.getBlockEntityStats().ticked, 1);
simulationDistanceWorld.tickBlockEntities(0.05);
assert.ok(simulationDistanceWorld.getBlockEntityAt(CHUNK_SIZE * 3 + 1, 20, 1).data.cookTime > 0);
assert.equal(simulationDistanceWorld.getBlockEntityStats().activeChunks, 2);

const furnaceWorld = new World(79);
assert.equal(furnaceWorld.setBlock(2, 20, 2, BlockId.FURNACE), true);
const furnace = furnaceWorld.getBlockEntityAt(2, 20, 2);
assert.equal(furnace.type, BlockEntityType.FURNACE);
furnace.data.input = createItemStack(ItemId.IRON_ORE, 1);
furnace.data.fuel = createItemStack(ItemId.COAL, 1);
furnaceWorld.syncBlockEntityToSaveData(2, 20, 2, furnace);
for (let tick = 0; tick < 200; tick += 1) {
  furnaceWorld.tickBlockEntities(0.05);
}
assert.equal(furnace.data.input, null);
assert.equal(furnace.data.fuel, null);
assert.equal(furnace.data.output.itemId, ItemId.IRON_INGOT);
assert.equal(furnace.data.output.count, 1);
assert.ok(furnace.data.burnTime > 0);

for (const [inputItemId, outputItemId] of [
  [ItemId.RAW_BEEF, ItemId.COOKED_BEEF],
  [ItemId.RAW_PORKCHOP, ItemId.COOKED_PORKCHOP],
  [ItemId.RAW_CHICKEN, ItemId.COOKED_CHICKEN],
  [ItemId.RAW_FISH, ItemId.COOKED_FISH],
  [ItemId.RAW_SALMON, ItemId.COOKED_SALMON],
  [ItemId.POTATO, ItemId.BAKED_POTATO],
]) {
  const recipe = getFurnaceRecipe(createItemStack(inputItemId, 1));
  assert.equal(recipe?.output.itemId, outputItemId);

  const data = {
    input: createItemStack(inputItemId, 1),
    fuel: createItemStack(ItemId.COAL, 1),
    output: null,
    burnTime: 0,
    burnTimeTotal: 0,
    cookTime: 0,
    cookTimeTotal: FURNACE_COOK_TIME_TOTAL,
  };
  assert.equal(canSmelt(data), true);
  for (let tick = 0; tick < FURNACE_COOK_TIME_TOTAL; tick += 1) {
    tickFurnaceData(data);
  }
  assert.equal(data.input, null);
  assert.equal(data.fuel, null);
  assert.equal(data.output.itemId, outputItemId);
  assert.equal(data.output.count, 1);
}

const stackedFoodFurnaceData = {
  input: createItemStack(ItemId.RAW_BEEF, 2),
  fuel: createItemStack(ItemId.COAL, 1),
  output: createItemStack(ItemId.COOKED_BEEF, 63),
  burnTime: 0,
  burnTimeTotal: 0,
  cookTime: 0,
  cookTimeTotal: FURNACE_COOK_TIME_TOTAL,
};
assert.equal(canSmelt(stackedFoodFurnaceData), true);
for (let tick = 0; tick < FURNACE_COOK_TIME_TOTAL; tick += 1) {
  tickFurnaceData(stackedFoodFurnaceData);
}
assert.equal(stackedFoodFurnaceData.input.count, 1);
assert.equal(stackedFoodFurnaceData.output.itemId, ItemId.COOKED_BEEF);
assert.equal(stackedFoodFurnaceData.output.count, 64);
assert.equal(canSmelt(stackedFoodFurnaceData), false);

const progressWorld = new World(80);
assert.equal(progressWorld.setBlock(3, 20, 3, BlockId.FURNACE), true);
const progressFurnace = progressWorld.getBlockEntityAt(3, 20, 3);
progressFurnace.data.input = createItemStack(ItemId.GOLD_ORE, 1);
progressFurnace.data.fuel = createItemStack(ItemId.COAL, 1);
for (let tick = 0; tick < 40; tick += 1) {
  progressWorld.tickBlockEntities(0.05);
}
assert.ok(progressFurnace.data.cookTime > 0);
const progressRecords = progressWorld.serializeDirtyChunkSectionRecords({ worldId: "test" });
const progressRestored = new World(80);
progressRestored.import({ seed: 80, chunkSections: progressRecords });
progressRestored.ensureChunk(0, 0);
const restoredFurnace = progressRestored.getBlockEntityAt(3, 20, 3);
assert.equal(restoredFurnace.type, BlockEntityType.FURNACE);
assert.equal(restoredFurnace.data.input.itemId, ItemId.GOLD_ORE);
assert.equal(restoredFurnace.data.fuel, null);
assert.equal(restoredFurnace.data.cookTime, progressFurnace.data.cookTime);
assert.equal(restoredFurnace.data.burnTime, progressFurnace.data.burnTime);

console.log("block entity tests ok");
