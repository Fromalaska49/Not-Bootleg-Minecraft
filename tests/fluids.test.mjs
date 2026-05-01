import assert from "node:assert/strict";
import { Action } from "../src/input/actions.js";
import { Player } from "../src/systems/player.js";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { World } from "../src/world/world.js";

class EmptyWorld {
  isCollidable() {
    return false;
  }

  getSpawnPosition() {
    return [0, 4, 0];
  }
}

class FluidOnlyWorld extends EmptyWorld {
  constructor(contact) {
    super();
    this.contact = contact;
  }

  getFluidContactForAabb() {
    return this.contact;
  }
}

const waterWorld = new World(3401);
waterWorld.ensureChunk(0, 0);
clearColumn(waterWorld, 1, 78, 1, 82);
assert.equal(waterWorld.setBlock(1, 80, 1, BlockId.WATER), true);
assert.equal(waterWorld.getBlockMetadata(1, 80, 1), 0);
stepWorld(waterWorld, 5);
assert.equal(waterWorld.getBlock(1, 79, 1), BlockId.WATER);
assert.equal(waterWorld.getBlockMetadata(1, 79, 1), 1);

assert.equal(waterWorld.setBlock(1, 80, 1, BlockId.AIR), true);
stepWorld(waterWorld, 12);
assert.equal(waterWorld.getBlock(1, 79, 1), BlockId.AIR);

const lavaWorld = new World(3402);
lavaWorld.ensureChunk(0, 0);
clearColumn(lavaWorld, 2, 78, 2, 82);
assert.equal(lavaWorld.setBlock(2, 80, 2, BlockId.LAVA), true);
stepWorld(lavaWorld, 5);
assert.equal(lavaWorld.getBlock(2, 79, 2), BlockId.AIR);
stepWorld(lavaWorld, 25);
assert.equal(lavaWorld.getBlock(2, 79, 2), BlockId.LAVA);
assert.equal(lavaWorld.getBlockMetadata(2, 79, 2), 1);

const interactionWorld = new World(3403);
interactionWorld.ensureChunk(0, 0);
clearColumn(interactionWorld, 4, 78, 4, 82);
assert.equal(interactionWorld.setBlock(4, 80, 4, BlockId.LAVA), true);
assert.equal(interactionWorld.setBlock(4, 81, 4, BlockId.WATER), true);
stepWorld(interactionWorld, 5);
assert.equal(interactionWorld.getBlock(4, 80, 4), BlockId.OBSIDIAN);
assert.equal(interactionWorld.getBlock(4, 81, 4), BlockId.WATER);

const flowingMixWorld = new World(3405);
flowingMixWorld.ensureChunk(0, 0);
clearColumn(flowingMixWorld, 6, 78, 6, 82);
clearColumn(flowingMixWorld, 7, 78, 6, 82);
assert.equal(flowingMixWorld.setBlock(6, 80, 6, BlockId.LAVA), true);
stepWorld(flowingMixWorld, 30);
assert.equal(flowingMixWorld.getBlock(6, 79, 6), BlockId.LAVA);
assert.equal(flowingMixWorld.getBlockMetadata(6, 79, 6), 1);
assert.equal(flowingMixWorld.setBlock(7, 79, 6, BlockId.WATER), true);
stepWorld(flowingMixWorld, 5);
assert.equal(flowingMixWorld.getBlock(6, 79, 6), BlockId.COBBLESTONE);
assert.equal(flowingMixWorld.getBlock(7, 79, 6), BlockId.WATER);

const replaceableWorld = new World(3407);
replaceableWorld.ensureChunk(0, 0);
clearColumn(replaceableWorld, 10, 79, 10, 82);
clearColumn(replaceableWorld, 11, 79, 10, 82);
replaceableWorld.setBlock(10, 79, 10, BlockId.STONE);
replaceableWorld.setBlock(11, 79, 10, BlockId.STONE);
assert.equal(replaceableWorld.setBlock(10, 80, 10, BlockId.WATER), true);
assert.equal(replaceableWorld.setBlock(11, 80, 10, BlockId.TORCH), true);
stepWorld(replaceableWorld, 5);
assert.equal(replaceableWorld.getBlock(11, 80, 10), BlockId.WATER);
assert.equal(replaceableWorld.getBlockMetadata(11, 80, 10), 1);

const fluidPlacementWorld = new World(3408);
fluidPlacementWorld.ensureChunk(0, 0);
clearColumn(fluidPlacementWorld, 12, 79, 10, 82);
fluidPlacementWorld.setBlock(12, 79, 10, BlockId.STONE);
fluidPlacementWorld.setBlock(12, 80, 10, BlockId.TALL_GRASS);
assert.equal(fluidPlacementWorld.canPlaceBlockAt(12, 80, 10, BlockId.WATER), true);
assert.equal(fluidPlacementWorld.placeBlock(12, 80, 10, BlockId.WATER), true);
assert.equal(fluidPlacementWorld.getBlockMetadata(12, 80, 10), 0);

const bucketWorld = new World(3409);
bucketWorld.ensureChunk(0, 0);
bucketWorld.setBlock(1, 20, 1, BlockId.WATER, 0);
bucketWorld.setBlock(2, 20, 1, BlockId.WATER, 1);
assert.equal(bucketWorld.isFluidSourceBlock(1, 20, 1, BlockId.WATER), true);
assert.equal(bucketWorld.isFluidSourceBlock(2, 20, 1, BlockId.WATER), false);
assert.equal(bucketWorld.collectFluidSource(2, 20, 1), null);
assert.equal(bucketWorld.collectFluidSource(1, 20, 1), BlockId.WATER);
assert.equal(bucketWorld.getBlock(1, 20, 1), BlockId.AIR);
bucketWorld.setBlock(3, 20, 1, BlockId.AIR);
assert.equal(bucketWorld.placeFluidSource(3, 20, 1, BlockId.WATER), true);
assert.equal(bucketWorld.getBlock(3, 20, 1), BlockId.WATER);
assert.equal(bucketWorld.getBlockMetadata(3, 20, 1), 0);

const contactWorld = new World(3404);
contactWorld.ensureChunk(0, 0);
contactWorld.setBlock(0, 4, 0, BlockId.WATER);
const waterContact = contactWorld.getFluidContactForAabb(0.1, 4, 0.1, 0.9, 5, 0.9);
assert.equal(waterContact.inWater, true);
assert.equal(waterContact.inLava, false);
assert.ok(waterContact.fluidDrag < 1);

contactWorld.setBlock(0, 4, 0, BlockId.LAVA);
const lavaContact = contactWorld.getFluidContactForAabb(0.1, 4, 0.1, 0.9, 5, 0.9);
assert.equal(lavaContact.inLava, true);
assert.equal(lavaContact.lavaContact, true);

const boundaryContactWorld = new World(3406);
boundaryContactWorld.ensureChunk(0, 0);
boundaryContactWorld.setBlock(1, 4, 0, BlockId.WATER);
const boundaryContact = boundaryContactWorld.getFluidContactForAabb(0.1, 4, 0.1, 1, 5, 0.9);
assert.equal(boundaryContact.inWater, false);
assert.equal(boundaryContact.fluidDrag, 1);

const dryPlayer = updatePlayerInWorld(new EmptyWorld());
const waterPlayer = updatePlayerInWorld(new FluidOnlyWorld({ inWater: true, inLava: false, fluidDrag: 0.55, lavaContact: false }));
assert.ok(Math.abs(waterPlayer.velocity[2]) < Math.abs(dryPlayer.velocity[2]));

const lavaPlayer = updatePlayerInWorld(new FluidOnlyWorld({ inWater: false, inLava: true, fluidDrag: 0.35, lavaContact: true }));
assert.equal(lavaPlayer.inLava, true);
assert.equal(lavaPlayer.lavaContactTicks, 1);

console.log("fluid tests ok");

function stepWorld(world, ticks) {
  for (let index = 0; index < ticks; index += 1) {
    world.update(FIXED_TIMESTEP_SECONDS);
  }
}

function clearColumn(world, x, minY, z, maxY) {
  for (let y = minY; y <= maxY; y += 1) {
    world.setBlock(x, y, z, BlockId.AIR);
  }
}

function updatePlayerInWorld(world) {
  const player = new Player([0.5, 4, 0.5]);
  player.yaw = 0;
  player.grounded = true;
  player.update(FIXED_TIMESTEP_SECONDS, {
    isActionDown(action) {
      return action === Action.FORWARD;
    },
    consumeActionPress() {
      return false;
    },
    consumePointerDelta() {
      return [0, 0];
    },
  }, world);
  return player;
}
