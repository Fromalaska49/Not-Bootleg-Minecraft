import assert from "node:assert/strict";
import { CHUNK_SIZE } from "../src/core/config.js";
import {
  ChunkActivityClass,
  ChunkLoadingScope,
  writeChunkActivityHint,
} from "../src/core/chunkPreload.js";
import { BlockId } from "../src/world/blocks.js";
import { ChunkLifecycleState, SectionDirtyFlag } from "../src/world/chunk.js";
import {
  EntityType,
  HostileMobType,
  PassiveMobType,
  damageLivingEntity,
  isLivingEntity,
  renderEntity,
} from "../src/world/entities.js";
import { ItemId } from "../src/world/items.js";
import { World } from "../src/world/world.js";

const ZERO_DROPPED_ITEM_GC_STATS = {
  droppedItemGc: {
    total: 0,
    checked: 0,
    eligible: 0,
    removed: 0,
    skippedByBudget: 0,
    oldestAgeTicks: 0,
    oldestAgeSeconds: 0,
    queue: 0,
    budget: 32,
  },
  droppedItemGcTotal: 0,
  droppedItemGcChecked: 0,
  droppedItemGcEligible: 0,
  droppedItemGcRemoved: 0,
  droppedItemGcSkippedByBudget: 0,
  droppedItemGcOldestAgeTicks: 0,
  droppedItemGcOldestAgeSeconds: 0,
  chunkUnloadRemoved: 0,
  chunkUnloadHardRemoved: 0,
  chunkUnloadRetainedRemoved: 0,
};

const world = new World(42);
const near = world.createEntity(EntityType.TEST, {
  position: [0, 4, 0],
  velocity: [CHUNK_SIZE, 1, 0],
});
const far = world.createEntity(EntityType.TEST, {
  position: [CHUNK_SIZE * 4, 4, 0],
  velocity: [1, 0, 0],
});

assert.equal(near.id, "test:1");
assert.equal(far.id, "test:2");
assert.equal(near.type, EntityType.TEST);
assert.equal(isLivingEntity(near), true);
assert.deepEqual(near.aabb, {
  min: [-0.25, 0, -0.25],
  max: [0.25, 0.5, 0.25],
});
assert.equal(near.chunkKey, "0,0");
assert.equal(far.chunkKey, "4,0");
assert.deepEqual(world.getEntityStats(), {
  total: 2,
  active: 0,
  inactive: 2,
  chunkCells: 2,
  ticked: 0,
  removed: 0,
  ...ZERO_DROPPED_ITEM_GC_STATS,
  rendered: 0,
  skippedTerrainNotDrawable: 0,
  skippedPreloadChunk: 0,
  skippedRetainedChunk: 0,
});

const stats = world.tickEntities(1, {
  activeCenter: [0, 4, 0],
  entitySimulationDistance: 0,
});
assert.deepEqual(near.position, [CHUNK_SIZE, 5, 0]);
assert.equal(near.data.ticks, 1);
assert.equal(near.data.hurtTime, 0);
assert.equal(near.chunkKey, "1,0");
assert.deepEqual(far.position, [CHUNK_SIZE * 4, 4, 0]);
assert.equal(far.data.ticks, 0);
assert.equal(far.chunkKey, "4,0");
assert.deepEqual(stats, {
  total: 2,
  active: 1,
  inactive: 1,
  chunkCells: 2,
  ticked: 1,
  removed: 0,
  ...ZERO_DROPPED_ITEM_GC_STATS,
});
assert.deepEqual(world.collectActiveEntityIds([0, 4, 0], 0), []);
assert.deepEqual(world.collectActiveEntityIds([CHUNK_SIZE, 5, 0], 0), [near.id]);

const nearRender = renderEntity(near, { world });
assert.equal(nearRender.type, EntityType.TEST);
assert.deepEqual(nearRender.aabb, near.aabb);
assert.deepEqual(nearRender.position, near.position);
assert.equal(nearRender.color.length, 4);

const combatWorld = new World(48);
const dummy = combatWorld.spawnTestLivingEntity({
  position: [2, 4, 0],
  health: 6,
});
assert.equal(combatWorld.damageLivingEntity(dummy, 1, { attackerPosition: [0, 4, 0] }), true);
assert.equal(dummy.data.health, 5);
assert.ok(dummy.data.hurtTime > 0);
assert.ok(dummy.velocity[0] > 0);
assert.notDeepEqual(renderEntity(dummy, { world: combatWorld }).color, nearRender.color);
assert.equal(damageLivingEntity(dummy, 1), false);
dummy.data.hurtTime = 0;
assert.equal(damageLivingEntity(dummy, 5), true);
assert.equal(dummy.alive, false);
assert.equal(dummy.data.health, 0);
assert.equal(dummy.data.deathTicks, 1);

const rayWorld = new World(49);
const rayTarget = rayWorld.createEntity(EntityType.TEST, {
  position: [0, 4, 3],
});
const rayMiss = rayWorld.createEntity(EntityType.TEST, {
  position: [2, 4, 3],
});
const rayHit = rayWorld.raycastLivingEntity([0, 4.25, 0], [0, 0, 1], 4);
assert.equal(rayHit.entity, rayTarget);
assert.ok(rayHit.distance > 2);
assert.equal(rayWorld.raycastLivingEntity([0, 4.25, 0], [0, 0, 1], 2), null);
assert.equal(rayWorld.raycastLivingEntity([0, 4.25, 0], [0, 0, 1], 4, {
  maxBlockDistance: 0,
}), null);
assert.equal(rayMiss.alive, true);

const meleeWorld = new World(52);
const handTarget = meleeWorld.spawnTestLivingEntity({
  position: [0, 4, 2.5],
  health: 20,
});
const handAttack = meleeWorld.meleeAttackLivingEntity(
  [0, 4.25, 0],
  [0, 0, 1],
  null,
  {
    reach: 4,
    attackerId: "player",
    attackerPosition: [0, 4, 0],
  },
);
assert.equal(handAttack.entity, handTarget);
assert.equal(handAttack.damage, 1);
assert.equal(handAttack.damaged, true);
assert.equal(handTarget.data.health, 19);
assert.ok(handTarget.velocity[2] > 0);
assert.equal(handTarget.data.lastDamageOwnerId, "player");

const swordTarget = meleeWorld.spawnTestLivingEntity({
  position: [1, 4, 2.5],
  health: 20,
});
const swordAttack = meleeWorld.meleeAttackLivingEntity(
  [1, 4.25, 0],
  [0, 0, 1],
  ItemId.IRON_SWORD,
  {
    reach: 4,
    attackerId: "player",
    attackerPosition: [1, 4, 0],
  },
);
assert.equal(swordAttack.entity, swordTarget);
assert.equal(swordAttack.damage, 6);
assert.equal(swordAttack.damaged, true);
assert.equal(swordTarget.data.health, 14);
const hurtTimeAttack = meleeWorld.meleeAttackLivingEntity(
  [1, 4.25, 0],
  [0, 0, 1],
  ItemId.IRON_SWORD,
  { reach: 4 },
);
assert.equal(hurtTimeAttack.entity, swordTarget);
assert.equal(hurtTimeAttack.damaged, false);
assert.equal(meleeWorld.meleeAttackLivingEntity(
  [1, 4.25, 0],
  [0, 0, 1],
  ItemId.IRON_SWORD,
  {
    reach: 4,
    maxBlockDistance: 0,
  },
).entity, null);

const mobRenderWorld = new World(50);
const zombie = mobRenderWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [0, 4, 0],
});
const zombieRender = renderEntity(zombie, { world: mobRenderWorld });
assert.equal(zombieRender.mobType, HostileMobType.ZOMBIE);
assert.deepEqual(zombieRender.aabb, zombie.aabb);
assert.ok(zombieRender.modelParts.length >= 6);
assert.equal(zombieRender.modelTint, null);
assert.ok(zombieRender.modelParts.every((part) => part.maxY > part.minY));

const skeleton = mobRenderWorld.spawnHostileMob(HostileMobType.SKELETON, {
  position: [2, 4, 0],
});
assert.ok(renderEntity(skeleton, { world: mobRenderWorld }).modelParts.length > zombieRender.modelParts.length);

const spider = mobRenderWorld.spawnHostileMob(HostileMobType.SPIDER, {
  position: [4, 4, 0],
});
assert.ok(renderEntity(spider, { world: mobRenderWorld }).modelParts.length >= 10);

const cow = mobRenderWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [6, 4, 0],
});
const cowRender = renderEntity(cow, { world: mobRenderWorld });
assert.equal(cowRender.mobType, PassiveMobType.COW);
assert.ok(cowRender.modelParts.length >= 8);

const chicken = mobRenderWorld.spawnPassiveMob(PassiveMobType.CHICKEN, {
  position: [8, 4, 0],
});
assert.ok(renderEntity(chicken, { world: mobRenderWorld }).modelParts.length >= 7);

const entityLightWorld = new World(51);
entityLightWorld.getSkyLight = () => 15;
entityLightWorld.getBlockLight = () => 0;
const litCow = entityLightWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [0, 4, 0],
});
entityLightWorld.setTimeTicks(6000);
const dayLitCowRender = renderEntity(litCow, { world: entityLightWorld });
entityLightWorld.setTimeTicks(18000);
const nightLitCowRender = renderEntity(litCow, { world: entityLightWorld });
assert.equal(dayLitCowRender.skyLight, 15);
assert.equal(nightLitCowRender.skyLight, 15);
assert.ok(dayLitCowRender.lightBrightness > nightLitCowRender.lightBrightness);
assert.ok(nightLitCowRender.lightBrightness < 0.1);

entityLightWorld.getSkyLight = () => 0;
entityLightWorld.getBlockLight = () => 0;
const coveredCowRender = renderEntity(litCow, { world: entityLightWorld });
assert.equal(coveredCowRender.skyLight, 0);
assert.equal(coveredCowRender.blockLight, 0);
assert.ok(Math.abs(coveredCowRender.lightBrightness - entityLightWorld.getAmbientBrightness()) < 0.000001);

entityLightWorld.getBlockLight = () => 14;
const torchLitCowRender = renderEntity(litCow, { world: entityLightWorld });
assert.equal(torchLitCowRender.blockLight, 14);
assert.ok(torchLitCowRender.lightBrightness > coveredCowRender.lightBrightness);
assert.ok(torchLitCowRender.lightBrightness > 0.9);

zombie.data.hurtTime = 3;
const hurtZombieRender = renderEntity(zombie, { world: mobRenderWorld });
assert.deepEqual(hurtZombieRender.modelTint, [1, 0.15, 0.1, 0.95]);
assert.deepEqual(hurtZombieRender.color, hurtZombieRender.modelTint);

near.alive = false;
const removalStats = world.tickEntities(1, {
  activeCenter: [CHUNK_SIZE, 5, 0],
  entitySimulationDistance: 0,
});
assert.equal(world.getEntity(near.id), null);
assert.deepEqual(removalStats, {
  total: 1,
  active: 0,
  inactive: 1,
  chunkCells: 1,
  ticked: 0,
  removed: 1,
  ...ZERO_DROPPED_ITEM_GC_STATS,
});

const saved = world.serialize();
assert.equal(saved.entityVersion, 1);
assert.equal(saved.entityIdCounter, 2);
assert.deepEqual(saved.entities, [
  {
    id: far.id,
    type: EntityType.TEST,
    position: [CHUNK_SIZE * 4, 4, 0],
    velocity: [1, 0, 0],
    aabb: {
      min: [-0.25, 0, -0.25],
      max: [0.25, 0.5, 0.25],
    },
    alive: true,
    data: {
      ticks: 0,
      maxHealth: 20,
      health: 20,
      hurtTime: 0,
      deathTicks: 0,
    },
  },
]);

const restored = new World(7);
restored.import(saved);
const restoredFar = restored.getEntity(far.id);
assert.ok(restoredFar);
assert.deepEqual(restoredFar.position, [CHUNK_SIZE * 4, 4, 0]);
assert.deepEqual(restoredFar.velocity, [1, 0, 0]);
assert.deepEqual(restoredFar.data, {
  ticks: 0,
  maxHealth: 20,
  health: 20,
  hurtTime: 0,
  deathTicks: 0,
});
assert.equal(restoredFar.chunkKey, "4,0");
assert.deepEqual(restored.getEntityStats(), {
  total: 1,
  active: 0,
  inactive: 1,
  chunkCells: 1,
  ticked: 0,
  removed: 0,
  ...ZERO_DROPPED_ITEM_GC_STATS,
  rendered: 0,
  skippedTerrainNotDrawable: 0,
  skippedPreloadChunk: 0,
  skippedRetainedChunk: 0,
});
assert.equal(restored.createEntity(EntityType.TEST).id, "test:3");

const activityRenderWorld = new World(73);
const hardChunk = markEntityTestChunkDrawable(activityRenderWorld, 0, 0);
const preloadChunk = markEntityTestChunkDrawable(activityRenderWorld, 1, 0);
const retainedChunk = markEntityTestChunkDrawable(activityRenderWorld, 2, 0);
writeChunkActivityHint(hardChunk, ChunkActivityClass.HARD, {
  loadingScope: ChunkLoadingScope.HARD,
  frame: 1,
  source: "entity-test",
});
writeChunkActivityHint(preloadChunk, ChunkActivityClass.PRELOAD, {
  loadingScope: ChunkLoadingScope.ADJACENT_PRELOAD,
  frame: 1,
  source: "entity-test",
});
writeChunkActivityHint(retainedChunk, ChunkActivityClass.RETAINED, {
  loadingScope: ChunkLoadingScope.RETAINED,
  frame: 1,
  source: "entity-test",
});
activityRenderWorld.createEntity(EntityType.TEST, { position: [1, 66, 1] });
activityRenderWorld.createEntity(EntityType.TEST, { position: [CHUNK_SIZE + 1, 66, 1] });
activityRenderWorld.createEntity(EntityType.TEST, { position: [CHUNK_SIZE * 2 + 1, 66, 1] });
const activityRenderOptions = {};
let activityRendered = 0;
activityRenderWorld.forEachRenderableEntity(() => {
  activityRendered += 1;
}, activityRenderOptions);
assert.equal(activityRendered, 1);
assert.equal(activityRenderOptions.entitiesRendered, 1);
assert.equal(activityRenderOptions.entitiesSkippedTerrainNotDrawable, 0);
assert.equal(activityRenderOptions.entitiesSkippedPreloadChunk, 1);
assert.equal(activityRenderOptions.entitiesSkippedRetainedChunk, 1);

const simulationScopeWorld = new World(74);
const simulationRetainedInsideChunk = simulationScopeWorld.ensureChunk(0, 0);
const simulationPreloadChunk = simulationScopeWorld.ensureChunk(1, 0);
const simulationRetainedChunk = simulationScopeWorld.ensureChunk(3, 0);
writeChunkActivityHint(simulationRetainedInsideChunk, ChunkActivityClass.RETAINED, {
  loadingScope: ChunkLoadingScope.RETAINED,
  frame: 1,
  source: "simulation-test",
});
writeChunkActivityHint(simulationPreloadChunk, ChunkActivityClass.PRELOAD, {
  loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
  frame: 1,
  source: "simulation-test",
});
writeChunkActivityHint(simulationRetainedChunk, ChunkActivityClass.RETAINED, {
  loadingScope: ChunkLoadingScope.RETAINED,
  frame: 1,
  source: "simulation-test",
});
const simulationPreloadEntity = simulationScopeWorld.createEntity(EntityType.TEST, {
  position: [CHUNK_SIZE + 1, 4, 1],
});
const simulationRetainedInsideEntity = simulationScopeWorld.createEntity(EntityType.TEST, {
  position: [1, 4, 1],
});
const simulationRetainedEntity = simulationScopeWorld.createEntity(EntityType.TEST, {
  position: [CHUNK_SIZE * 3 + 1, 4, 1],
});
const simulationStats = simulationScopeWorld.tickEntities(1, {
  activeCenter: [0, 4, 0],
  entitySimulationDistance: 1,
});
assert.equal(simulationStats.ticked, 1);
assert.equal(simulationPreloadEntity.data.ticks, 1, "preload entity ticks when inside simulation scope");
assert.equal(simulationRetainedInsideEntity.data.ticks, 0, "retained entity inside simulation scope does not tick");
assert.equal(simulationRetainedEntity.data.ticks, 0, "retained entity outside simulation scope does not tick");
assert.equal(simulationScopeWorld.getSimulationStats().skippedRetainedChunks, 2);
assert.equal(simulationScopeWorld.getSimulationStats().retainedTickedChunks, 0);

console.log("entity tests ok");

function markEntityTestChunkDrawable(world, cx, cz) {
  const chunk = world.ensureChunk(cx, cz);
  const sy = 4;
  chunk.setLocal(1, sy * 16, 1, BlockId.GRASS_BLOCK, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.renderState = { sections: [] };
  chunk.renderState.sections[sy] = {
    opaque: { count: 6, buffer: {} },
    transparent: { count: 0, buffer: {} },
  };
  return chunk;
}
