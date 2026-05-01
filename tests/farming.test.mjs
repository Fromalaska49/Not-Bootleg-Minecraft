import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { getCraftingResult3x3 } from "../src/world/crafting.js";
import { createItemStack } from "../src/world/inventory.js";
import { getBlockDrops, getBlockStateDrops } from "../src/world/mining.js";
import { ItemId } from "../src/world/items.js";
import { World } from "../src/world/world.js";

assert.deepEqual(
  getBlockDrops(BlockId.TALL_GRASS, null, { random: () => 0 }),
  [{ itemId: ItemId.WHEAT_SEEDS, count: 1 }],
);
assert.deepEqual(
  getBlockStateDrops({ id: BlockId.TALL_GRASS, metadata: 0 }, null, { random: () => 0 }),
  [{ itemId: ItemId.WHEAT_SEEDS, count: 1 }],
);
assert.deepEqual(
  getBlockStateDrops({ id: BlockId.TALL_GRASS, metadata: 0 }, null, { random: () => 0.99 }),
  [],
);
assert.deepEqual(
  getBlockStateDrops({ id: BlockId.FERN, metadata: 0 }, null, { random: () => 0 }),
  [{ itemId: ItemId.WHEAT_SEEDS, count: 1 }],
);

const world = new World(4801, { cropGrowthRandom: () => 0 });
world.ensureChunk(0, 0);
world.setBlock(1, 20, 1, BlockId.DIRT);
world.setBlock(2, 20, 1, BlockId.WATER);

assert.equal(world.tillBlock(1, 20, 1), true);
assert.deepEqual(world.getBlockState(1, 20, 1), {
  id: BlockId.FARMLAND,
  metadata: 7,
});
assert.equal(world.plantWheat(1, 21, 1), true);
assert.deepEqual(world.getBlockState(1, 21, 1), {
  id: BlockId.WHEAT_CROP,
  metadata: 0,
});
assert.equal(world.canPlaceBlockAt(3, 21, 1, BlockId.WHEAT_CROP), false);
assert.equal(world.canPlaceBlockAt(1, 21, 2, BlockId.WHEAT_CROP), false);

for (let tick = 0; tick < 220; tick += 1) {
  world.update(FIXED_TIMESTEP_SECONDS, { scheduledBlockTickBudget: 8 });
}
assert.equal(world.getBlockState(1, 21, 1).metadata, 7);

assert.deepEqual(getBlockStateDrops(world.getBlockState(1, 21, 1), null, {
  random: sequenceRandom([0, 0.99, 0]),
}), [
  { itemId: ItemId.WHEAT, count: 1 },
  { itemId: ItemId.WHEAT_SEEDS, count: 2 },
]);
assert.deepEqual(
  getBlockStateDrops({ id: BlockId.WHEAT_CROP, metadata: 7 }, null, {
    random: sequenceRandom([0.99, 0.99, 0.99]),
  }),
  [{ itemId: ItemId.WHEAT, count: 1 }],
);
assert.deepEqual(
  getBlockStateDrops({ id: BlockId.WHEAT_CROP, metadata: 0 }, null, {
    random: sequenceRandom([0.99, 0.99, 0.99]),
  }),
  [],
);
const harvestedBread = getCraftingResult3x3([
  createItemStack(ItemId.WHEAT, 1),
  createItemStack(ItemId.WHEAT, 1),
  createItemStack(ItemId.WHEAT, 1),
  null,
  null,
  null,
  null,
  null,
  null,
]);
assert.deepEqual(harvestedBread, createItemStack(ItemId.BREAD, 1));

const blockedGrowthWorld = new World(4805, { cropGrowthRandom: () => 0.99 });
blockedGrowthWorld.ensureChunk(0, 0);
blockedGrowthWorld.setBlock(1, 20, 1, BlockId.FARMLAND, 7);
blockedGrowthWorld.setBlock(1, 21, 1, BlockId.WHEAT_CROP, 0);
blockedGrowthWorld.tickWheatCropBlock(1, 21, 1);
assert.equal(blockedGrowthWorld.getBlockMetadata(1, 21, 1), 0);

const growthRateWorld = new World(4807);
growthRateWorld.ensureChunk(0, 0);
growthRateWorld.setBlock(1, 20, 1, BlockId.FARMLAND, 7);
growthRateWorld.setBlock(1, 21, 1, BlockId.WHEAT_CROP, 0);
assert.equal(growthRateWorld.getWheatGrowthRate(1, 21, 1), 4);
assert.equal(growthRateWorld.getWheatGrowthChance(1, 21, 1), 1 / 7);
growthRateWorld.setBlock(2, 21, 2, BlockId.WHEAT_CROP, 0);
assert.equal(growthRateWorld.getWheatGrowthRate(1, 21, 1), 2);

const bucketHydrationWorld = new World(4806);
bucketHydrationWorld.ensureChunk(0, 0);
bucketHydrationWorld.setBlock(1, 20, 1, BlockId.DIRT);
assert.equal(bucketHydrationWorld.tillBlock(1, 20, 1), true);
assert.equal(bucketHydrationWorld.getBlockMetadata(1, 20, 1), 0);
assert.equal(bucketHydrationWorld.placeFluidSource(5, 20, 1, BlockId.WATER), true);
bucketHydrationWorld.update(FIXED_TIMESTEP_SECONDS, { scheduledBlockTickBudget: 128 });
assert.equal(bucketHydrationWorld.getBlockMetadata(1, 20, 1), 7);
assert.equal(bucketHydrationWorld.collectFluidSource(5, 20, 1), BlockId.WATER);
bucketHydrationWorld.update(FIXED_TIMESTEP_SECONDS, { scheduledBlockTickBudget: 128 });
assert.equal(bucketHydrationWorld.getBlockMetadata(1, 20, 1), 0);

const dryWorld = new World(4802);
dryWorld.ensureChunk(0, 0);
dryWorld.setBlock(1, 20, 1, BlockId.DIRT);
dryWorld.setBlock(1, 21, 1, BlockId.AIR);
assert.equal(dryWorld.tillBlock(1, 20, 1), true);
assert.equal(dryWorld.getBlockState(1, 20, 1).metadata, 0);
for (let tick = 0; tick < 45; tick += 1) {
  dryWorld.update(FIXED_TIMESTEP_SECONDS, { scheduledBlockTickBudget: 8 });
}
assert.equal(dryWorld.getBlock(1, 20, 1), BlockId.DIRT);

const blockedWorld = new World(4803);
blockedWorld.ensureChunk(0, 0);
blockedWorld.setBlock(1, 20, 1, BlockId.DIRT);
blockedWorld.setBlock(1, 21, 1, BlockId.STONE);
assert.equal(blockedWorld.tillBlock(1, 20, 1), false);

const unsupportedWorld = new World(4804);
unsupportedWorld.ensureChunk(0, 0);
unsupportedWorld.setBlock(1, 20, 1, BlockId.FARMLAND);
unsupportedWorld.setBlock(1, 21, 1, BlockId.WHEAT_CROP, 7);
unsupportedWorld.setBlock(1, 20, 1, BlockId.DIRT);
unsupportedWorld.update(FIXED_TIMESTEP_SECONDS, { scheduledBlockTickBudget: 8 });
assert.equal(unsupportedWorld.getBlock(1, 21, 1), BlockId.AIR);
assert.equal(unsupportedWorld.getEntityStats().total, 2);

console.log("farming tests ok");

function sequenceRandom(values) {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}
