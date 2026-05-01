import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { ItemId, getPlaceBlockId } from "../src/world/items.js";
import { World } from "../src/world/world.js";

function step(world, ticks = 1) {
  for (let index = 0; index < ticks; index += 1) {
    world.update(FIXED_TIMESTEP_SECONDS, {
      scheduledBlockTickBudget: 64,
      passiveMobSpawnBudget: 0,
      hostileMobSpawnBudget: 0,
    });
  }
}

function prepareFloor(world, minX, maxX, y, z) {
  world.ensureChunk(0, 0);
  for (let x = minX; x <= maxX; x += 1) {
    world.setBlock(x, y - 1, z, BlockId.STONE);
    world.setBlock(x, y, z, BlockId.AIR);
    world.setBlock(x, y + 1, z, BlockId.AIR);
  }
}

assert.equal(getPlaceBlockId(ItemId.REDSTONE_DUST), BlockId.REDSTONE_WIRE);

const lampWorld = new World(5601);
prepareFloor(lampWorld, 1, 5, 20, 1);
assert.equal(lampWorld.placeBlock(1, 20, 1, BlockId.LEVER), true);
assert.equal(lampWorld.placeBlock(2, 20, 1, BlockId.REDSTONE_WIRE), true);
assert.equal(lampWorld.placeBlock(3, 20, 1, BlockId.REDSTONE_WIRE), true);
assert.equal(lampWorld.placeBlock(4, 20, 1, BlockId.REDSTONE_LAMP), true);
step(lampWorld, 4);
assert.equal(lampWorld.getBlock(4, 20, 1), BlockId.REDSTONE_LAMP);

assert.equal(lampWorld.interactBlock(1, 20, 1), true);
step(lampWorld, 20);
assert.equal(lampWorld.getBlockMetadata(2, 20, 1), 15);
assert.equal(lampWorld.getBlockMetadata(3, 20, 1), 14);
assert.equal(lampWorld.getBlock(4, 20, 1), BlockId.LIT_REDSTONE_LAMP);

assert.equal(lampWorld.interactBlock(1, 20, 1), true);
step(lampWorld, 20);
assert.equal(lampWorld.getBlockMetadata(2, 20, 1), 0);
assert.equal(lampWorld.getBlockMetadata(3, 20, 1), 0);
assert.equal(lampWorld.getBlock(4, 20, 1), BlockId.REDSTONE_LAMP);

const doorWorld = new World(5602);
prepareFloor(doorWorld, 1, 5, 20, 1);
assert.equal(doorWorld.placeBlock(1, 20, 1, BlockId.LEVER), true);
assert.equal(doorWorld.placeBlock(2, 20, 1, BlockId.REDSTONE_WIRE), true);
assert.equal(doorWorld.placeBlock(3, 20, 1, BlockId.REDSTONE_WIRE), true);
assert.equal(doorWorld.placeBlock(4, 20, 1, BlockId.OAK_DOOR), true);
assert.equal(doorWorld.isCollidable(4, 20, 1), true);
assert.equal(doorWorld.interactBlock(1, 20, 1), true);
step(doorWorld, 20);
assert.equal(doorWorld.getBlockMetadata(4, 20, 1) & 1, 1);
assert.equal(doorWorld.getBlockMetadata(4, 21, 1) & 1, 1);
assert.equal(doorWorld.isCollidable(4, 20, 1), false);

assert.equal(doorWorld.interactBlock(1, 20, 1), true);
step(doorWorld, 20);
assert.equal(doorWorld.getBlockMetadata(4, 20, 1) & 1, 0);
assert.equal(doorWorld.getBlockMetadata(4, 21, 1) & 1, 0);
assert.equal(doorWorld.isCollidable(4, 20, 1), true);

const torchWorld = new World(5603);
prepareFloor(torchWorld, 1, 3, 20, 1);
assert.equal(torchWorld.placeBlock(1, 20, 1, BlockId.REDSTONE_TORCH), true);
assert.equal(torchWorld.placeBlock(2, 20, 1, BlockId.REDSTONE_WIRE), true);
step(torchWorld, 3);
assert.equal(torchWorld.getBlockMetadata(2, 20, 1), 15);

const supportWorld = new World(5604);
prepareFloor(supportWorld, 1, 3, 20, 1);
assert.equal(supportWorld.placeBlock(1, 20, 1, BlockId.REDSTONE_WIRE), true);
assert.equal(supportWorld.placeBlock(2, 20, 1, BlockId.REDSTONE_TORCH), true);
assert.equal(supportWorld.setBlock(1, 19, 1, BlockId.AIR), true);
assert.equal(supportWorld.setBlock(2, 19, 1, BlockId.AIR), true);
step(supportWorld, 3);
assert.equal(supportWorld.getBlock(1, 20, 1), BlockId.AIR);
assert.equal(supportWorld.getBlock(2, 20, 1), BlockId.AIR);

const wallTorchWorld = new World(5605);
wallTorchWorld.ensureChunk(0, 0);
wallTorchWorld.setBlock(1, 20, 1, BlockId.AIR);
wallTorchWorld.setBlock(1, 19, 1, BlockId.AIR);
wallTorchWorld.setBlock(2, 20, 1, BlockId.STONE);
assert.equal(wallTorchWorld.placeBlock(1, 20, 1, BlockId.REDSTONE_TORCH, undefined, { normal: [-1, 0, 0] }), true);
step(wallTorchWorld, 3);
assert.equal(wallTorchWorld.getBlock(1, 20, 1), BlockId.REDSTONE_TORCH);
assert.equal(wallTorchWorld.setBlock(2, 20, 1, BlockId.AIR), true);
step(wallTorchWorld, 3);
assert.equal(wallTorchWorld.getBlock(1, 20, 1), BlockId.AIR);

console.log("redstone tests ok");
