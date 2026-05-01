import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { EntityType, PassiveMobType } from "../src/world/entities.js";
import { World } from "../src/world/world.js";

function prepareFlatWorld(world, xMin, xMax, zMin, zMax, groundY = 20) {
  world.ensureChunk(0, 0);
  for (let z = zMin; z <= zMax; z += 1) {
    for (let x = xMin; x <= xMax; x += 1) {
      world.setBlock(x, groundY, z, BlockId.GRASS_BLOCK);
      world.setBlock(x, groundY + 1, z, BlockId.AIR);
      world.setBlock(x, groundY + 2, z, BlockId.AIR);
    }
  }
}

const directWorld = new World(5201);
prepareFlatWorld(directWorld, 0, 4, 0, 1);
const directMob = directWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [0.5, 21, 0.5],
  navigationTarget: [3.5, 21, 0.5],
});
directWorld.beginNavigationTick(1);
assert.equal(directWorld.steerEntityToward(directMob, directMob.data.navigationTarget), true);
assert.equal(directWorld.getNavigationStats().direct, 1);
assert.equal(directWorld.getNavigationStats().jobs, 0);
assert.ok(directMob.velocity[0] > 0);

const pathWorld = new World(5202);
prepareFlatWorld(pathWorld, 0, 4, -1, 2);
pathWorld.setBlock(1, 21, 0, BlockId.STONE);
pathWorld.setBlock(1, 22, 0, BlockId.STONE);
const pathMob = pathWorld.spawnPassiveMob(PassiveMobType.PIG, {
  position: [0.5, 21, 0.5],
  navigationTarget: [3.5, 21, 0.5],
});
pathWorld.beginNavigationTick(1);
assert.equal(pathWorld.steerEntityToward(pathMob, pathMob.data.navigationTarget), true);
assert.equal(pathWorld.getNavigationStats().jobs, 1);
assert.ok(pathMob.data.path.length > 0);
assert.equal(pathMob.data.pathTargetKey, "3,21,0");
for (let index = 0; index < 220; index += 1) {
  pathWorld.update(FIXED_TIMESTEP_SECONDS, {
    activeCenter: pathMob.position,
    pathfindingBudget: 1,
    passiveMobSpawnBudget: 0,
  });
}
assert.ok(pathMob.position[0] > 2.5);
assert.ok(Math.abs(pathMob.position[2] - 0.5) < 1.6);
assert.notEqual(Math.floor(pathMob.position[0]), 1);

pathMob.velocity = [0, 0, 0];
pathMob.position = [0.5, 21, 0.5];
pathWorld.setBlock(0, 21, 1, BlockId.AIR);
pathWorld.setBlock(0, 22, 1, BlockId.AIR);
pathWorld.setBlock(2, 21, 1, BlockId.AIR);
pathWorld.setBlock(2, 22, 1, BlockId.AIR);
pathWorld.beginNavigationTick(1);
assert.equal(pathWorld.steerEntityToward(pathMob, pathMob.data.navigationTarget), true);
assert.ok(pathMob.data.path.length > 0);
const blockedWaypoint = pathMob.data.path[pathMob.data.pathIndex];
pathWorld.setBlock(
  Math.floor(blockedWaypoint[0]),
  Math.floor(blockedWaypoint[1]),
  Math.floor(blockedWaypoint[2]),
  BlockId.STONE,
);
pathWorld.beginNavigationTick(0);
assert.equal(pathWorld.steerEntityToward(pathMob, pathMob.data.navigationTarget), false);
assert.equal(pathWorld.getNavigationStats().cacheHits, 1);
assert.equal(pathWorld.getNavigationStats().failed, 1);
assert.equal(pathWorld.getNavigationStats().jobs, 0);
assert.equal(pathMob.data.path.length, 0);
assert.equal(pathWorld.getNavigationStats().cachedPaths, 0);

const skippedWorld = new World(5203);
prepareFlatWorld(skippedWorld, 0, 4, -1, 2);
skippedWorld.setBlock(1, 21, 0, BlockId.STONE);
const skippedMob = skippedWorld.spawnPassiveMob(PassiveMobType.SHEEP, {
  position: [0.5, 21, 0.5],
  navigationTarget: [3.5, 21, 0.5],
});
skippedWorld.beginNavigationTick(0);
assert.equal(skippedWorld.steerEntityToward(skippedMob, skippedMob.data.navigationTarget), false);
assert.equal(skippedWorld.getNavigationStats().skipped, 1);
assert.equal(skippedWorld.getNavigationStats().skippedBudget, 1);

const expiredCacheWorld = new World(5208);
prepareFlatWorld(expiredCacheWorld, 0, 4, -1, 2);
expiredCacheWorld.setBlock(1, 21, 0, BlockId.STONE);
expiredCacheWorld.setBlock(1, 22, 0, BlockId.STONE);
const expiredCacheMob = expiredCacheWorld.spawnPassiveMob(PassiveMobType.PIG, {
  position: [0.5, 21, 0.5],
  navigationTarget: [3.5, 21, 0.5],
});
expiredCacheWorld.setTrackedEntityPath(expiredCacheMob, [[2.5, 21, 1.5], [3.5, 21, 0.5]], "3,21,0");
expiredCacheMob.data.pathExpiresTick = expiredCacheWorld.simulationTick - 1;
expiredCacheWorld.beginNavigationTick(0);
assert.equal(expiredCacheWorld.getNavigationStats().pathCacheChecks, 1);
assert.equal(expiredCacheWorld.getNavigationStats().pathCacheCleaned, 1);
assert.equal(expiredCacheWorld.getNavigationStats().cachedPaths, 0);
assert.equal(expiredCacheWorld.steerEntityToward(expiredCacheMob, expiredCacheMob.data.navigationTarget), false);
assert.equal(expiredCacheMob.data.path.length, 0);
assert.equal(expiredCacheWorld.getNavigationStats().cachedPaths, 0);
assert.equal(expiredCacheWorld.getNavigationStats().skippedBudget, 1);

const inactiveExpiredCacheWorld = new World(5210);
prepareFlatWorld(inactiveExpiredCacheWorld, 0, 4, -1, 2);
const inactiveExpiredCacheMob = inactiveExpiredCacheWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [0.5, 21, 0.5],
  navigationTarget: [3.5, 21, 0.5],
});
inactiveExpiredCacheWorld.setTrackedEntityPath(
  inactiveExpiredCacheMob,
  [[2.5, 21, 1.5], [3.5, 21, 0.5]],
  "3,21,0",
);
inactiveExpiredCacheMob.data.pathExpiresTick = inactiveExpiredCacheWorld.simulationTick - 1;
assert.equal(inactiveExpiredCacheWorld.countCachedEntityPaths(), 1);
inactiveExpiredCacheWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [2000, 21, 2000],
  entitySimulationDistance: 0,
  pathfindingBudget: 0,
  passiveMobSpawnBudget: 0,
  hostileMobSpawnBudget: 0,
});
assert.equal(inactiveExpiredCacheWorld.countCachedEntityPaths(), 0);
assert.equal(inactiveExpiredCacheWorld.getNavigationStats().pathCacheChecks, 1);
assert.equal(inactiveExpiredCacheWorld.getNavigationStats().pathCacheCleaned, 1);
assert.equal(inactiveExpiredCacheMob.data.path.length, 0);

const failedCooldownWorld = new World(5206);
prepareFlatWorld(failedCooldownWorld, 0, 4, -1, 2);
failedCooldownWorld.setBlock(3, 21, 0, BlockId.STONE);
failedCooldownWorld.setBlock(3, 22, 0, BlockId.STONE);
const failedCooldownMob = failedCooldownWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [0.5, 21, 0.5],
  navigationTarget: [3.5, 21, 0.5],
});
failedCooldownWorld.beginNavigationTick(1);
assert.equal(failedCooldownWorld.steerEntityToward(failedCooldownMob, failedCooldownMob.data.navigationTarget), false);
assert.equal(failedCooldownWorld.getNavigationStats().jobs, 1);
assert.equal(failedCooldownWorld.getNavigationStats().failed, 1);
failedCooldownWorld.beginNavigationTick(1);
assert.equal(failedCooldownWorld.steerEntityToward(failedCooldownMob, failedCooldownMob.data.navigationTarget), false);
assert.equal(failedCooldownWorld.getNavigationStats().jobs, 0);
assert.equal(failedCooldownWorld.getNavigationStats().skipped, 1);
assert.equal(failedCooldownWorld.getNavigationStats().skippedFailedCooldown, 1);

const tooFarWorld = new World(5207);
prepareFlatWorld(tooFarWorld, 0, 20, -1, 2);
tooFarWorld.setBlock(1, 21, 0, BlockId.STONE);
tooFarWorld.setBlock(1, 22, 0, BlockId.STONE);
const tooFarMob = tooFarWorld.spawnPassiveMob(PassiveMobType.SHEEP, {
  position: [0.5, 21, 0.5],
  navigationTarget: [20.5, 21, 0.5],
});
tooFarWorld.beginNavigationTick(1);
assert.equal(tooFarWorld.steerEntityToward(tooFarMob, tooFarMob.data.navigationTarget), false);
assert.equal(tooFarWorld.getNavigationStats().jobs, 0);
assert.equal(tooFarWorld.getNavigationStats().skippedTooFar, 1);

const tickWorld = new World(5204);
prepareFlatWorld(tickWorld, 0, 4, -1, 2);
tickWorld.setBlock(1, 21, 0, BlockId.STONE);
const tickMob = tickWorld.spawnPassiveMob(PassiveMobType.CHICKEN, {
  position: [0.5, 21, 0.5],
  navigationTarget: [3.5, 21, 0.5],
});
tickWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [0.5, 21, 0.5],
  pathfindingBudget: 1,
  passiveMobSpawnBudget: 0,
});
assert.equal(tickMob.type, EntityType.PASSIVE_MOB);
assert.ok(tickWorld.getNavigationStats().jobs >= 1);
assert.ok(tickMob.data.path.length > 0);

const saved = tickWorld.serialize();
const savedMob = saved.entities.find((entity) => entity.id === tickMob.id);
assert.ok(savedMob.data.path.length > 0);
const restored = new World(5205);
restored.import(saved);
assert.ok(restored.getEntity(tickMob.id).data.path.length > 0);
restored.beginNavigationTick(1);
assert.equal(restored.getNavigationStats().cachedPaths, 1);

const expiredSaved = JSON.parse(JSON.stringify(saved));
expiredSaved.simulationTick = (savedMob.data.pathExpiresTick ?? 0) + 1;
const restoredExpired = new World(5209);
restoredExpired.import(expiredSaved);
assert.equal(restoredExpired.getEntity(tickMob.id).data.path.length, 0);
restoredExpired.beginNavigationTick(1);
assert.equal(restoredExpired.getNavigationStats().cachedPaths, 0);

console.log("pathfinding tests ok");
