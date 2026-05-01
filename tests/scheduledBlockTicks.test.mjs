import assert from "node:assert/strict";
import { CHUNK_SIZE, FIXED_TIMESTEP_SECONDS, MAX_SCHEDULED_BLOCK_TICKS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { World } from "../src/world/world.js";

const world = new World(333);
const chunk = world.ensureChunk(0, 0);
chunk.setLocal(1, 1, 1, BlockId.DIRT);

const handled = [];
assert.equal(world.registerScheduledBlockTickHandler(BlockId.DIRT, (context) => {
  handled.push([context.x, context.y, context.z, context.simulationTick]);
}), true);

assert.equal(world.scheduleBlockTick(1, 1, 1, 2), true);
assert.equal(world.scheduleBlockTick(1, 1, 1, 2), false);
assert.equal(world.getScheduledBlockTickStats().queue, 1);

world.update(FIXED_TIMESTEP_SECONDS);
assert.deepEqual(handled, []);
assert.equal(world.getScheduledBlockTickStats().queue, 1);

world.update(FIXED_TIMESTEP_SECONDS);
assert.deepEqual(handled, [[1, 1, 1, 2]]);
assert.equal(world.getScheduledBlockTickStats().queue, 0);
assert.equal(world.getScheduledBlockTickStats().processed, 1);

for (let index = 0; index < 3; index += 1) {
  chunk.setLocal(2 + index, 1, 1, BlockId.DIRT);
  assert.equal(world.scheduleBlockTick(2 + index, 1, 1, 1), true);
}
world.update(FIXED_TIMESTEP_SECONDS, { scheduledBlockTickBudget: 2 });
assert.equal(handled.length, 3);
assert.equal(world.getScheduledBlockTickStats().queue, 1);
assert.equal(world.getScheduledBlockTickStats().due, 1);
assert.equal(world.getScheduledBlockTickStats().processed, 2);

world.update(FIXED_TIMESTEP_SECONDS, { scheduledBlockTickBudget: 2 });
assert.equal(handled.length, 4);
assert.equal(world.getScheduledBlockTickStats().queue, 0);

chunk.setLocal(8, 1, 1, BlockId.DIRT);
assert.equal(world.scheduleBlockTick(8, 1, 1, 1), true);
chunk.setLocal(8, 1, 1, BlockId.STONE);
world.update(FIXED_TIMESTEP_SECONDS);
assert.equal(world.getScheduledBlockTickStats().processed, 0);
assert.equal(world.getScheduledBlockTickStats().skipped, 1);

const replacementWorld = new World(334);
const replacementChunk = replacementWorld.ensureChunk(0, 0);
const replacementHandled = [];
replacementChunk.setLocal(1, 1, 1, BlockId.DIRT);
assert.equal(replacementWorld.registerScheduledBlockTickHandler(BlockId.DIRT, () => {
  replacementHandled.push("dirt");
}), true);
assert.equal(replacementWorld.registerScheduledBlockTickHandler(BlockId.STONE, () => {
  replacementHandled.push("stone");
}), true);
assert.equal(replacementWorld.scheduleBlockTick(1, 1, 1, 2), true);
replacementChunk.setLocal(1, 1, 1, BlockId.STONE);
assert.equal(replacementWorld.scheduleBlockTick(1, 1, 1, 2), true);
replacementWorld.update(FIXED_TIMESTEP_SECONDS);
replacementWorld.update(FIXED_TIMESTEP_SECONDS);
assert.deepEqual(replacementHandled, ["stone"]);
assert.equal(replacementWorld.getScheduledBlockTickStats().processed, 1);
assert.equal(replacementWorld.getScheduledBlockTickStats().skipped, 1);

chunk.setLocal(9, 1, 1, BlockId.DIRT);
assert.equal(world.scheduleBlockTick(9, 1, 1, 4, { priority: -1 }), true);
const saved = world.serialize();
assert.equal(saved.simulationTick, world.simulationTick);
assert.equal(saved.scheduledBlockTickVersion, 1);
assert.equal(saved.scheduledBlockTicks.length, 1);
assert.deepEqual(saved.scheduledBlockTicks[0], {
  x: 9,
  y: 1,
  z: 1,
  blockId: BlockId.DIRT,
  dueTick: world.simulationTick + 4,
  priority: -1,
});

const restored = new World(1);
restored.import(saved);
assert.equal(restored.simulationTick, world.simulationTick);
assert.equal(restored.getScheduledBlockTickStats().queue, 1);
assert.equal(restored.getScheduledBlockTickStats().max, MAX_SCHEDULED_BLOCK_TICKS);

for (let index = 0; index < MAX_SCHEDULED_BLOCK_TICKS; index += 1) {
  assert.equal(restored.scheduleBlockTick(index, 1, 0, 10), index < MAX_SCHEDULED_BLOCK_TICKS - 1);
}
assert.equal(restored.getScheduledBlockTickStats().queue, MAX_SCHEDULED_BLOCK_TICKS);
assert.equal(restored.scheduleBlockTick(99999, 1, 0, 10), false);

const staleBudgetWorld = new World(444);
const staleBudgetChunk = staleBudgetWorld.ensureChunk(0, 0);
for (let index = 0; index < 3; index += 1) {
  staleBudgetChunk.setLocal(index, 1, 0, BlockId.DIRT);
  assert.equal(staleBudgetWorld.scheduleBlockTick(index, 1, 0, 1), true);
  staleBudgetChunk.setLocal(index, 1, 0, BlockId.STONE);
}
staleBudgetWorld.update(FIXED_TIMESTEP_SECONDS, { scheduledBlockTickBudget: 1 });
assert.equal(staleBudgetWorld.getScheduledBlockTickStats().processed, 0);
assert.equal(staleBudgetWorld.getScheduledBlockTickStats().skipped, 1);
assert.equal(staleBudgetWorld.getScheduledBlockTickStats().queue, 2);
assert.equal(staleBudgetWorld.getScheduledBlockTickStats().due, 2);

const simulationDistanceWorld = new World(555);
const nearChunk = simulationDistanceWorld.ensureChunk(0, 0);
const farChunk = simulationDistanceWorld.ensureChunk(3, 0);
nearChunk.setLocal(1, 1, 1, BlockId.DIRT);
farChunk.setLocal(1, 1, 1, BlockId.DIRT);
const simulationHandled = [];
assert.equal(simulationDistanceWorld.registerScheduledBlockTickHandler(BlockId.DIRT, (context) => {
  simulationHandled.push([context.x, context.z]);
}), true);
assert.equal(simulationDistanceWorld.scheduleBlockTick(1, 1, 1, 1), true);
assert.equal(simulationDistanceWorld.scheduleBlockTick(CHUNK_SIZE * 3 + 1, 1, 1, 1), true);
simulationDistanceWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [1, 1, 1],
  entitySimulationDistance: 0,
  scheduledBlockTickBudget: 8,
});
assert.deepEqual(simulationHandled, [[1, 1]]);
assert.equal(simulationDistanceWorld.getScheduledBlockTickStats().queue, 1);
assert.equal(simulationDistanceWorld.getScheduledBlockTickStats().due, 1);
assert.equal(simulationDistanceWorld.getScheduledBlockTickStats().activeDue, 0);
assert.equal(simulationDistanceWorld.getScheduledBlockTickStats().inactiveDue, 1);
simulationDistanceWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [CHUNK_SIZE * 3 + 1, 1, 1],
  entitySimulationDistance: 0,
  scheduledBlockTickBudget: 8,
});
assert.deepEqual(simulationHandled, [[1, 1], [CHUNK_SIZE * 3 + 1, 1]]);
assert.equal(simulationDistanceWorld.getScheduledBlockTickStats().queue, 0);

console.log("scheduled block tick tests ok");
