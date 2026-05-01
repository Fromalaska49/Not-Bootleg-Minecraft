import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { ItemId, getPlaceBlockId } from "../src/world/items.js";
import { World } from "../src/world/world.js";

function preparePlacement(world, x, y, z) {
  world.ensureChunk(0, 0);
  world.setBlock(x, y - 1, z, BlockId.STONE);
  world.setBlock(x, y, z, BlockId.AIR);
  world.setBlock(x, y + 1, z, BlockId.AIR);
}

assert.equal(getPlaceBlockId(ItemId.OAK_DOOR), BlockId.OAK_DOOR);
assert.equal(getPlaceBlockId(ItemId.STONE_BUTTON), BlockId.STONE_BUTTON);
assert.equal(getPlaceBlockId(ItemId.LEVER), BlockId.LEVER);
assert.equal(getPlaceBlockId(ItemId.STONE_PRESSURE_PLATE), BlockId.STONE_PRESSURE_PLATE);

const doorWorld = new World(5501);
preparePlacement(doorWorld, 1, 20, 1);
doorWorld.setBlock(2, 20, 1, BlockId.STONE);
assert.equal(doorWorld.canPlaceBlockAt(1, 20, 1, BlockId.OAK_DOOR), true);
assert.equal(doorWorld.placeBlock(1, 20, 1, BlockId.OAK_DOOR), true);
assert.equal(doorWorld.getBlock(1, 21, 1), BlockId.OAK_DOOR);
assert.equal(doorWorld.getBlockMetadata(1, 20, 1), 0);
assert.equal(doorWorld.getBlockMetadata(1, 21, 1) & 2, 2);
assert.equal(doorWorld.isCollidable(1, 20, 1), true);
assert.equal(doorWorld.isCollidable(1, 21, 1), true);
assert.equal(doorWorld.interactBlock(1, 21, 1), true);
assert.equal(doorWorld.getBlockMetadata(1, 20, 1) & 1, 1);
assert.equal(doorWorld.getBlockMetadata(1, 21, 1) & 1, 1);
assert.equal(doorWorld.isCollidable(1, 20, 1), false);
assert.equal(doorWorld.isCollidable(1, 21, 1), false);
assert.ok(doorWorld.getScheduledBlockTickStats().queue > 0);
assert.equal(doorWorld.setBlock(1, 20, 1, BlockId.AIR), true);
assert.equal(doorWorld.getBlock(1, 21, 1), BlockId.AIR);

const leverWorld = new World(5502);
preparePlacement(leverWorld, 1, 20, 1);
assert.equal(leverWorld.canPlaceBlockAt(1, 20, 1, BlockId.LEVER), true);
assert.equal(leverWorld.setBlock(1, 20, 1, BlockId.LEVER), true);
assert.equal(leverWorld.interactBlock(1, 20, 1), true);
assert.equal(leverWorld.getBlockMetadata(1, 20, 1) & 1, 1);
assert.equal(leverWorld.interactBlock(1, 20, 1), true);
assert.equal(leverWorld.getBlockMetadata(1, 20, 1) & 1, 0);

const wallLeverWorld = new World(5505);
wallLeverWorld.ensureChunk(0, 0);
wallLeverWorld.setBlock(2, 20, 1, BlockId.STONE);
wallLeverWorld.setBlock(1, 20, 1, BlockId.AIR);
wallLeverWorld.setBlock(1, 19, 1, BlockId.AIR);
assert.equal(wallLeverWorld.canPlaceBlockAt(1, 20, 1, BlockId.LEVER), true);
assert.equal(wallLeverWorld.canPlaceBlockAt(1, 20, 1, BlockId.STONE_BUTTON), true);
assert.equal(wallLeverWorld.canPlaceBlockAt(1, 20, 1, BlockId.STONE_PRESSURE_PLATE), false);

const buttonWorld = new World(5503);
preparePlacement(buttonWorld, 1, 20, 1);
assert.equal(buttonWorld.placeBlock(1, 20, 1, BlockId.STONE_BUTTON), true);
assert.equal(buttonWorld.interactBlock(1, 20, 1), true);
assert.equal(buttonWorld.getBlockMetadata(1, 20, 1) & 1, 1);
for (let tick = 0; tick < 22; tick += 1) {
  buttonWorld.update(FIXED_TIMESTEP_SECONDS, {
    passiveMobSpawnBudget: 0,
    hostileMobSpawnBudget: 0,
  });
}
assert.equal(buttonWorld.getBlockMetadata(1, 20, 1) & 1, 0);

const plateWorld = new World(5504);
preparePlacement(plateWorld, 1, 20, 1);
assert.equal(plateWorld.setBlock(1, 20, 1, BlockId.STONE_PRESSURE_PLATE), true);
plateWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [1.5, 20, 1.5],
  player: {
    position: [1.5, 20, 1.5],
    radius: 0.3,
  },
  passiveMobSpawnBudget: 0,
  hostileMobSpawnBudget: 0,
});
assert.equal(plateWorld.getBlockMetadata(1, 20, 1) & 1, 1);
for (let tick = 0; tick < 12; tick += 1) {
  plateWorld.update(FIXED_TIMESTEP_SECONDS, {
    activeCenter: [5, 20, 5],
    player: {
      position: [5, 20, 5],
      radius: 0.3,
    },
    passiveMobSpawnBudget: 0,
    hostileMobSpawnBudget: 0,
  });
}
assert.equal(plateWorld.getBlockMetadata(1, 20, 1) & 1, 0);

console.log("interactable block tests ok");
