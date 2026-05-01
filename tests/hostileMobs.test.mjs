import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { BiomeId } from "../src/world/biomes.js";
import {
  EntityType,
  HostileMobType,
  PassiveMobType,
  renderEntity,
} from "../src/world/entities.js";
import { ChunkLifecycleState } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

function markChunkTerrainLit(world, cx, cz) {
  const chunk = world.ensureChunk(cx, cz);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  return chunk;
}

function markChunkTerrainRenderable(world, cx, cz, sectionY = 1) {
  const chunk = markChunkTerrainLit(world, cx, cz);
  const section = chunk.ensureSection(sectionY);
  section.setLocal(1, 0, 1, BlockId.GRASS_BLOCK);
  chunk.renderState = {
    sections: [],
    opaque: { count: 6 },
    transparent: { count: 0 },
  };
  chunk.renderState.sections[sectionY] = {
    opaque: { buffer: {}, count: 6 },
    transparent: { count: 0 },
  };
  return chunk;
}

function prepareFlatWorld(world, xMin, xMax, zMin, zMax, groundY = 20) {
  world.ensureChunk(0, 0);
  for (let z = zMin; z <= zMax; z += 1) {
    for (let x = xMin; x <= xMax; x += 1) {
      world.setBlock(x, groundY, z, BlockId.GRASS_BLOCK);
      world.setBlock(x, groundY + 1, z, BlockId.AIR);
      world.setBlock(x, groundY + 2, z, BlockId.AIR);
      world.setBlock(x, groundY + 3, z, BlockId.AIR);
    }
  }
  markChunkTerrainRenderable(world, 0, 0);
}

function createTestPlayer(position) {
  return {
    position: [...position],
    velocity: [0, 0, 0],
    eyeHeight: 1.62,
    radius: 0.3,
    height: 1.8,
    dead: false,
    damageEvents: [],
    damage(event) {
      this.damageEvents.push(event);
      return true;
    },
  };
}

function pointPlayerAt(player, target) {
  const eyeY = player.position[1] + player.eyeHeight;
  const dx = target[0] - player.position[0];
  const dy = target[1] - eyeY;
  const dz = target[2] - player.position[2];
  const distance = Math.hypot(dx, dy, dz);
  player.yaw = Math.atan2(dx, dz);
  player.pitch = Math.asin(dy / Math.max(0.001, distance));
}

const zombieWorld = new World(5301);
prepareFlatWorld(zombieWorld, 0, 3, 0, 2);
const zombie = zombieWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [0.5, 21, 0.5],
});
assert.equal(zombie.type, EntityType.HOSTILE_MOB);
assert.equal(zombie.data.mobType, HostileMobType.ZOMBIE);
const zombieRender = renderEntity(zombie, { world: zombieWorld });
assert.equal(zombieRender.mobType, HostileMobType.ZOMBIE);
assert.ok(zombieRender.modelParts.length >= 12);
assert.ok(zombieRender.modelParts.some((part) => part.name === "left_eye"));
assert.ok(zombieRender.modelParts.some((part) => Number.isFinite(part.walkPhase)));
assert.ok(Number.isFinite(zombieRender.yaw));
assert.ok(Number.isFinite(zombieRender.walkPhase));

const spider = zombieWorld.spawnHostileMob(HostileMobType.SPIDER, {
  position: [3.5, 21, 0.5],
});
assert.equal(spider.data.mobType, HostileMobType.SPIDER);
const spiderRender = renderEntity(spider, { world: zombieWorld });
assert.equal(spiderRender.mobType, HostileMobType.SPIDER);
assert.ok(spiderRender.modelParts.length >= 20);
assert.ok(spiderRender.modelParts.some((part) => part.name === "left_fang"));
assert.ok(spiderRender.modelParts.some((part) => Number.isFinite(part.walkPhase)));

const archetypeWorld = new World(5313);
prepareFlatWorld(archetypeWorld, 0, 2, 0, 2);
for (const mobType of [
  HostileMobType.CREEPER,
  HostileMobType.ENDERMAN,
  HostileMobType.SLIME,
  HostileMobType.WITCH,
]) {
  const mob = archetypeWorld.spawnHostileMob(mobType, {
    position: [0.5, 21, 1.5],
  });
  const render = renderEntity(mob, { world: archetypeWorld });
  assert.equal(render.mobType, mobType);
  assert.ok(render.modelParts.length > 0);
  assert.ok(Number.isFinite(render.yaw));
  assert.ok(Number.isFinite(render.walkPhase));
}

const meleePlayer = createTestPlayer([1.25, 21, 0.5]);
zombieWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  player: meleePlayer,
  gameMode: "survival",
  difficulty: "normal",
  hostileMobsEnabled: true,
});
assert.equal(meleePlayer.damageEvents.length, 1);
assert.equal(meleePlayer.damageEvents[0].source, "mob");
assert.ok(meleePlayer.damageEvents[0].amount > 0);
assert.ok(meleePlayer.velocity[0] > 0);

const creeperWorld = new World(5316);
prepareFlatWorld(creeperWorld, 0, 4, 0, 4);
creeperWorld.setBlock(1, 21, 0, BlockId.STONE);
const explodingCreeper = creeperWorld.spawnHostileMob(HostileMobType.CREEPER, {
  position: [0.5, 21, 0.5],
});
const creeperPlayer = createTestPlayer([2.4, 21, 0.5]);
for (let tick = 0; tick < 30; tick += 1) {
  creeperWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
    player: creeperPlayer,
    gameMode: "survival",
    difficulty: "normal",
    hostileMobsEnabled: true,
  });
}
assert.equal(creeperWorld.getEntity(explodingCreeper.id), null);
assert.equal(explodingCreeper.data.exploded, true);
assert.equal(explodingCreeper.data.dropsEmitted, true);
assert.equal(creeperPlayer.damageEvents.length, 1);
assert.equal(creeperPlayer.damageEvents[0].source, "creeper");
assert.ok(creeperPlayer.damageEvents[0].amount > 0);
assert.equal(creeperWorld.getBlock(1, 21, 0), BlockId.AIR);
assert.equal(creeperWorld.lastExplosionStats.source, "creeper");
assert.equal(creeperWorld.lastExplosionStats.radius, 3);
assert.ok(creeperWorld.lastExplosionStats.blocksDestroyed > 0);

const fuseCancelWorld = new World(5317);
prepareFlatWorld(fuseCancelWorld, 0, 12, 0, 2);
const fuseCancelCreeper = fuseCancelWorld.spawnHostileMob(HostileMobType.CREEPER, {
  position: [0.5, 21, 0.5],
});
const fuseCancelPlayer = createTestPlayer([2.4, 21, 0.5]);
for (let tick = 0; tick < 8; tick += 1) {
  fuseCancelWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
    player: fuseCancelPlayer,
    gameMode: "survival",
    difficulty: "normal",
    hostileMobsEnabled: true,
  });
}
assert.ok(fuseCancelCreeper.data.creeperFuseTicks > 0);
fuseCancelPlayer.position = [12.5, 21, 0.5];
for (let tick = 0; tick < 10; tick += 1) {
  fuseCancelWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
    player: fuseCancelPlayer,
    gameMode: "survival",
    difficulty: "normal",
    hostileMobsEnabled: true,
  });
}
assert.equal(fuseCancelCreeper.data.creeperFuseTicks, 0);
assert.equal(fuseCancelCreeper.alive, true);
assert.equal(fuseCancelPlayer.damageEvents.length, 0);

const neutralEndermanWorld = new World(5318);
prepareFlatWorld(neutralEndermanWorld, 0, 2, 0, 2);
const neutralEnderman = neutralEndermanWorld.spawnHostileMob(HostileMobType.ENDERMAN, {
  position: [0.5, 21, 0.5],
});
const neutralEndermanPlayer = createTestPlayer([1.4, 21, 0.5]);
neutralEndermanPlayer.yaw = 0;
neutralEndermanPlayer.pitch = 0;
neutralEndermanWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  player: neutralEndermanPlayer,
  gameMode: "survival",
  difficulty: "normal",
  hostileMobsEnabled: true,
});
assert.equal(neutralEnderman.data.endermanAngry, false);
assert.equal(neutralEndermanPlayer.damageEvents.length, 0);

const angryEndermanWorld = new World(5319);
prepareFlatWorld(angryEndermanWorld, -10, 10, -10, 16);
const angryEnderman = angryEndermanWorld.spawnHostileMob(HostileMobType.ENDERMAN, {
  position: [0.5, 21, 12.5],
});
const angryEndermanPlayer = createTestPlayer([0.5, 21, 0.5]);
pointPlayerAt(angryEndermanPlayer, [
  angryEnderman.position[0],
  angryEnderman.position[1] + 2.55,
  angryEnderman.position[2],
]);
const angryEndermanDistanceBefore = Math.hypot(
  angryEnderman.position[0] - angryEndermanPlayer.position[0],
  angryEnderman.position[2] - angryEndermanPlayer.position[2],
);
angryEndermanWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  player: angryEndermanPlayer,
  gameMode: "survival",
  difficulty: "normal",
  hostileMobsEnabled: true,
});
const angryEndermanDistanceAfter = Math.hypot(
  angryEnderman.position[0] - angryEndermanPlayer.position[0],
  angryEnderman.position[2] - angryEndermanPlayer.position[2],
);
assert.equal(angryEnderman.data.endermanAngry, true);
assert.ok(angryEnderman.data.endermanAngryTicks > 0);
assert.equal(renderEntity(angryEnderman, { world: angryEndermanWorld }).angry, true);
assert.ok(angryEnderman.data.endermanLastTeleportTick > 0);
assert.ok(angryEndermanDistanceAfter < angryEndermanDistanceBefore);

const wetEndermanWorld = new World(5320);
prepareFlatWorld(wetEndermanWorld, -16, 16, -16, 16);
wetEndermanWorld.setBlock(0, 21, 0, BlockId.WATER);
const wetEnderman = wetEndermanWorld.spawnHostileMob(HostileMobType.ENDERMAN, {
  position: [0.5, 21, 0.5],
});
const wetEndermanStart = [...wetEnderman.position];
wetEndermanWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  player: null,
  gameMode: "survival",
  difficulty: "normal",
  hostileMobsEnabled: true,
});
assert.equal(wetEnderman.data.health, 39);
assert.ok(wetEnderman.data.endermanLastTeleportTick > 0);
assert.notDeepEqual(wetEnderman.position, wetEndermanStart);
assert.notEqual(wetEndermanWorld.getBlock(
  Math.floor(wetEnderman.position[0]),
  Math.floor(wetEnderman.position[1]),
  Math.floor(wetEnderman.position[2]),
), BlockId.WATER);

const sunlightBurnWorld = new World(5321);
prepareFlatWorld(sunlightBurnWorld, 0, 4, 0, 2);
sunlightBurnWorld.timeOfDay = 0.25;
sunlightBurnWorld.getSkyLight = () => 15;
sunlightBurnWorld.isOpenToSky = () => true;
const burningZombie = sunlightBurnWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [0.5, 21, 0.5],
});
const burningSkeleton = sunlightBurnWorld.spawnHostileMob(HostileMobType.SKELETON, {
  position: [1.5, 21, 0.5],
});
const daylightSpider = sunlightBurnWorld.spawnHostileMob(HostileMobType.SPIDER, {
  position: [2.5, 21, 0.5],
});
for (let tick = 0; tick < 401; tick += 1) {
  sunlightBurnWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
    gameMode: "survival",
    difficulty: "normal",
    hostileMobsEnabled: true,
  });
}
assert.equal(sunlightBurnWorld.getEntity(burningZombie.id), null);
assert.equal(sunlightBurnWorld.getEntity(burningSkeleton.id), null);
assert.equal(sunlightBurnWorld.getEntity(daylightSpider.id), daylightSpider);
assert.equal(daylightSpider.data.health, 16);

const shadedUndeadWorld = new World(5322);
prepareFlatWorld(shadedUndeadWorld, 0, 1, 0, 1);
shadedUndeadWorld.timeOfDay = 0.25;
shadedUndeadWorld.getSkyLight = () => 15;
shadedUndeadWorld.isOpenToSky = () => false;
shadedUndeadWorld.setBlock(0, 23, 0, BlockId.STONE);
const shadedZombie = shadedUndeadWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [0.5, 21, 0.5],
});
for (let tick = 0; tick < 40; tick += 1) {
  shadedUndeadWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
    gameMode: "survival",
    difficulty: "normal",
    hostileMobsEnabled: true,
  });
}
assert.equal(shadedZombie.data.health, 20);
assert.equal(shadedZombie.data.burningFromSunlight, false);

const wetUndeadWorld = new World(5323);
prepareFlatWorld(wetUndeadWorld, 0, 1, 0, 1);
wetUndeadWorld.timeOfDay = 0.25;
wetUndeadWorld.getSkyLight = () => 15;
wetUndeadWorld.isOpenToSky = () => true;
wetUndeadWorld.setBlock(0, 21, 0, BlockId.WATER);
const wetZombie = wetUndeadWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [0.5, 21, 0.5],
});
for (let tick = 0; tick < 40; tick += 1) {
  wetUndeadWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
    gameMode: "survival",
    difficulty: "normal",
    hostileMobsEnabled: true,
  });
}
assert.equal(wetZombie.data.health, 20);
assert.equal(wetZombie.data.burningFromSunlight, false);

const skeletonWorld = new World(5302);
prepareFlatWorld(skeletonWorld, 0, 1, 0, 7);
const skeleton = skeletonWorld.spawnHostileMob(HostileMobType.SKELETON, {
  position: [0.5, 21, 0.5],
});
const skeletonRender = renderEntity(skeleton, { world: skeletonWorld });
assert.equal(skeletonRender.mobType, HostileMobType.SKELETON);
assert.ok(skeletonRender.modelParts.length > zombieRender.modelParts.length);
assert.ok(skeletonRender.modelParts.some((part) => part.name === "bow_string"));
assert.ok(skeletonRender.modelParts.some((part) => part.name === "left_eye"));
const rangedPlayer = createTestPlayer([0.5, 21, 6.5]);
skeletonWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  player: rangedPlayer,
  gameMode: "survival",
  difficulty: "normal",
  hostileMobsEnabled: true,
});
assert.equal(rangedPlayer.damageEvents.length, 0);
const skeletonRenderAfterTarget = renderEntity(skeleton, { world: skeletonWorld });
assert.ok(Math.abs(skeletonRenderAfterTarget.yaw - Math.PI) < 0.001);
let arrowCount = 0;
let skeletonArrow = null;
skeletonWorld.forEachEntity((entity) => {
  if (entity.type === EntityType.ARROW) {
    arrowCount += 1;
    skeletonArrow = entity;
  }
});
assert.equal(arrowCount, 1);
assert.equal(skeletonArrow.data.pickupAllowed, false);
for (let index = 0; index < 20 && rangedPlayer.damageEvents.length === 0; index += 1) {
  skeletonWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
    player: rangedPlayer,
    gameMode: "survival",
    difficulty: "normal",
    hostileMobsEnabled: true,
  });
}
assert.equal(rangedPlayer.damageEvents.length, 1);
assert.equal(rangedPlayer.damageEvents[0].source, "projectile");

const witchWorld = new World(5311);
prepareFlatWorld(witchWorld, 0, 1, 0, 7);
const witch = witchWorld.spawnHostileMob(HostileMobType.WITCH, {
  position: [0.5, 21, 0.5],
});
const witchPlayer = createTestPlayer([0.5, 21, 6.5]);
witchWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  player: witchPlayer,
  gameMode: "survival",
  difficulty: "normal",
  hostileMobsEnabled: true,
});
let witchProjectiles = 0;
witchWorld.forEachEntity((entity) => {
  if (entity.type === EntityType.ARROW && entity.data.ownerId === witch.id) witchProjectiles += 1;
});
assert.equal(witchProjectiles, 1);

const spawnWorld = new World(5303);
prepareFlatWorld(spawnWorld, 0, 15, 0, 15);
spawnWorld.getBiomeIdAt = () => BiomeId.PLAINS;
spawnWorld.heightAt = () => 20;
spawnWorld.getSkyLight = () => 15;
spawnWorld.timeOfDay = 0.75;
assert.equal(spawnWorld.canSpawnHostileMobAt(12, 20, 12, [0.5, 21, 0.5]), true);
const occupyingZombie = spawnWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [12.5, 21, 12.5],
});
assert.equal(spawnWorld.canSpawnHostileMobAt(12, 20, 12, [0.5, 21, 0.5]), false);
occupyingZombie.alive = false;
assert.equal(spawnWorld.canSpawnHostileMobAt(12, 20, 12, [0.5, 21, 0.5]), true);
spawnWorld.removeEntity(occupyingZombie.id);
spawnWorld.timeOfDay = 0.25;
assert.equal(spawnWorld.canSpawnHostileMobAt(12, 20, 12, [0.5, 21, 0.5]), false);
spawnWorld.timeOfDay = 0.75;
assert.ok(spawnWorld.spawnHostileMobsAround([0.5, 21, 0.5], {
  budget: 4,
  gameMode: "survival",
  difficulty: "normal",
}) > 0);
assert.ok(spawnWorld.getHostileMobStats().total > 0);
assert.ok(spawnWorld.getHostileMobStats().attempts >= spawnWorld.getHostileMobStats().checked);
assert.ok(Object.values(spawnWorld.getHostileMobStats().spawnedByType).some((count) => count > 0));

const duplicateSpotSpawnWorld = new World(4);
markChunkTerrainRenderable(duplicateSpotSpawnWorld, 0, 0);
for (let z = 0; z < 16; z += 1) {
  for (let x = 0; x < 16; x += 1) {
    duplicateSpotSpawnWorld.setBlock(x, 20, z, BlockId.AIR);
    duplicateSpotSpawnWorld.setBlock(x, 21, z, BlockId.AIR);
    duplicateSpotSpawnWorld.setBlock(x, 22, z, BlockId.AIR);
  }
}
duplicateSpotSpawnWorld.setBlock(2, 20, 0, BlockId.GRASS_BLOCK);
duplicateSpotSpawnWorld.getBiomeIdAt = () => BiomeId.PLAINS;
duplicateSpotSpawnWorld.getSkyLight = () => 0;
duplicateSpotSpawnWorld.selectHostileSpawnY = () => 20;
const duplicateSpotResult = duplicateSpotSpawnWorld.spawnHostileMobsForChunk(0, 0, {
  budget: 4,
  activeCenter: [-20, 21, -20],
});
assert.equal(duplicateSpotResult.spawned, 1);
let duplicateSpotMobs = 0;
duplicateSpotSpawnWorld.forEachEntity((entity) => {
  if (
    entity.type === EntityType.HOSTILE_MOB &&
    entity.alive !== false &&
    Math.floor(entity.position[0]) === 2 &&
    Math.floor(entity.position[1]) === 21 &&
    Math.floor(entity.position[2]) === 0
  ) {
    duplicateSpotMobs += 1;
  }
});
assert.equal(duplicateSpotMobs, 1);

const noPackSpawnWorld = new World(5314);
prepareFlatWorld(noPackSpawnWorld, 0, 15, 0, 15);
noPackSpawnWorld.getBiomeIdAt = () => BiomeId.PLAINS;
noPackSpawnWorld.getSkyLight = () => 0;
noPackSpawnWorld.heightAt = () => 20;
const noPackSpawnResult = noPackSpawnWorld.spawnHostileMobsForChunk(0, 0, {
  budget: 4,
  activeCenter: [-20, 21, -20],
});
assert.equal(noPackSpawnResult.spawned, 1, "one chunk spawn pass should not create a hostile pack");
assert.equal(noPackSpawnWorld.getHostileMobStats().total, 1);

const spawnSeparationWorld = new World(5311);
prepareFlatWorld(spawnSeparationWorld, 0, 15, 0, 15);
spawnSeparationWorld.getBiomeIdAt = () => BiomeId.PLAINS;
spawnSeparationWorld.getSkyLight = () => 0;
spawnSeparationWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [8.5, 21, 8.5],
});
assert.equal(
  spawnSeparationWorld.canSpawnHostileMobAt(11, 20, 8, [-20, 21, -20], HostileMobType.ZOMBIE),
  false,
  "hostile spawning rejects nearby same-height pack placement",
);
assert.equal(
  spawnSeparationWorld.canSpawnHostileMobAt(15, 20, 15, [-20, 21, -20], HostileMobType.ZOMBIE),
  true,
  "hostile spawning still allows a separated placement",
);

const blockedBiomeSpawnWorld = new World(5315);
prepareFlatWorld(blockedBiomeSpawnWorld, 0, 15, 0, 15);
blockedBiomeSpawnWorld.getBiomeIdAt = () => BiomeId.OCEAN;
blockedBiomeSpawnWorld.heightAt = () => 20;
blockedBiomeSpawnWorld.getSkyLight = () => 0;
const blockedBiomeResult = blockedBiomeSpawnWorld.spawnHostileMobsForChunk(0, 0, {
  budget: 1,
  activeCenter: [-20, 21, -20],
});
assert.equal(blockedBiomeResult.spawned, 0);
assert.ok(blockedBiomeResult.attempts > 0);
assert.equal(blockedBiomeResult.checked, 0);
assert.equal(blockedBiomeResult.skippedBiome, blockedBiomeResult.attempts);

const endermanClearanceWorld = new World(5312);
prepareFlatWorld(endermanClearanceWorld, 0, 2, 0, 2);
endermanClearanceWorld.getBiomeIdAt = () => BiomeId.PLAINS;
endermanClearanceWorld.getSkyLight = () => 0;
endermanClearanceWorld.setBlock(1, 23, 1, BlockId.AIR);
assert.equal(endermanClearanceWorld.canSpawnHostileMobAt(1, 20, 1, null, HostileMobType.ENDERMAN), true);
endermanClearanceWorld.setBlock(1, 23, 1, BlockId.STONE);
assert.equal(endermanClearanceWorld.canSpawnHostileMobAt(1, 20, 1, null, HostileMobType.ENDERMAN), false);
assert.equal(endermanClearanceWorld.canSpawnHostileMobAt(1, 20, 1, null, HostileMobType.ZOMBIE), true);

const indexedCountWorld = new World(5307);
indexedCountWorld.spawnPassiveMob(PassiveMobType.COW, { position: [0.5, 21, 0.5] });
const indexedZombie = indexedCountWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [1.5, 21, 0.5],
});
assert.equal(indexedCountWorld.countEntitiesByType(EntityType.HOSTILE_MOB), 1);
indexedZombie.alive = false;
assert.equal(indexedCountWorld.countEntitiesByType(EntityType.HOSTILE_MOB), 0);
indexedZombie.alive = true;
indexedCountWorld.removeEntity(indexedZombie.id);
assert.equal(indexedCountWorld.countEntitiesByType(EntityType.HOSTILE_MOB), 0);

const undergroundWorld = new World(5306);
markChunkTerrainLit(undergroundWorld, 0, 0);
undergroundWorld.heightAt = () => 30;
undergroundWorld.getBiomeIdAt = () => BiomeId.PLAINS;
undergroundWorld.getSkyLight = () => 0;
let sawUndergroundCandidate = false;
undergroundWorld.canSpawnHostileMobAt = (x, y) => {
  if (y < 30) sawUndergroundCandidate = true;
  return y < 30;
};
assert.ok(undergroundWorld.spawnHostileMobsForChunk(0, 0, {
  budget: 1,
  activeCenter: [-20, 21, -20],
}).spawned > 0);
assert.equal(sawUndergroundCandidate, true);

const unlitHostileSpawnWorld = new World(5309);
unlitHostileSpawnWorld.ensureChunk(0, 0);
unlitHostileSpawnWorld.canSpawnHostileMobAt = () => true;
assert.deepEqual(unlitHostileSpawnWorld.spawnHostileMobsForChunk(0, 0, {
  budget: 1,
  activeCenter: [-20, 21, -20],
}), {
  spawned: 0,
  checked: 0,
  attempts: 0,
  skippedBiome: 0,
  blockedByCrowding: 0,
  failedPlacement: 0,
  spawnedByType: {},
});
markChunkTerrainLit(unlitHostileSpawnWorld, 0, 0);
const litSpawnResult = unlitHostileSpawnWorld.spawnHostileMobsForChunk(0, 0, {
  budget: 1,
  activeCenter: [-20, 21, -20],
});
assert.equal(litSpawnResult.spawned, 1);
assert.equal(Object.values(litSpawnResult.spawnedByType).reduce((sum, count) => sum + count, 0), 1);

const visibleHostileSpawnWorld = new World(5310);
markChunkTerrainLit(visibleHostileSpawnWorld, 0, 0);
visibleHostileSpawnWorld.canSpawnHostileMobAt = () => true;
assert.equal(visibleHostileSpawnWorld.spawnHostileMobsForChunk(0, 0, {
  budget: 1,
  activeCenter: [0.5, 21, 0.5],
}).spawned, 0);
markChunkTerrainRenderable(visibleHostileSpawnWorld, 0, 0);
assert.equal(visibleHostileSpawnWorld.spawnHostileMobsForChunk(0, 0, {
  budget: 1,
  activeCenter: [0.5, 21, 0.5],
}).spawned, 1);

const peacefulWorld = new World(5304);
prepareFlatWorld(peacefulWorld, 0, 15, 0, 15);
peacefulWorld.getBiomeIdAt = () => BiomeId.PLAINS;
peacefulWorld.heightAt = () => 20;
peacefulWorld.timeOfDay = 0.75;
peacefulWorld.spawnHostileMob(HostileMobType.ZOMBIE, {
  position: [10.5, 21, 10.5],
});
peacefulWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [0.5, 21, 0.5],
  gameMode: "survival",
  difficulty: "peaceful",
  passiveMobSpawnBudget: 0,
  hostileMobSpawnBudget: 4,
});
assert.equal(peacefulWorld.getHostileMobStats().total, 0);
assert.equal(peacefulWorld.spawnHostileMobsAround([0.5, 21, 0.5], {
  budget: 4,
  gameMode: "survival",
  difficulty: "peaceful",
}), 0);

const simulationSpawnWorld = new World(5307);
markChunkTerrainRenderable(simulationSpawnWorld, 0, 0);
simulationSpawnWorld.ensureChunk(1, 0);
const checkedHostileChunks = [];
simulationSpawnWorld.spawnHostileMobsForChunk = (cx, cz) => {
  checkedHostileChunks.push(`${cx},${cz}`);
  return { spawned: 0, checked: 1 };
};
simulationSpawnWorld.spawnHostileMobsAround([0.5, 21, 0.5], {
  budget: 4,
  gameMode: "survival",
  difficulty: "normal",
  simulationDistance: 0,
});
assert.deepEqual(checkedHostileChunks, ["0,0"]);

const splitSimulationDistanceWorld = new World(5308);
markChunkTerrainRenderable(splitSimulationDistanceWorld, 0, 0);
markChunkTerrainRenderable(splitSimulationDistanceWorld, 1, 0);
const splitCheckedHostileChunks = [];
splitSimulationDistanceWorld.spawnHostileMobsForChunk = (cx, cz) => {
  splitCheckedHostileChunks.push(`${cx},${cz}`);
  return { spawned: 0, checked: 1 };
};
splitSimulationDistanceWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [0.5, 21, 0.5],
  blockEntitySimulationDistance: 0,
  entitySimulationDistance: 1,
  gameMode: "survival",
  difficulty: "normal",
  passiveMobSpawnBudget: 0,
  hostileMobSpawnBudget: 4,
});
assert.ok(splitCheckedHostileChunks.includes("1,0"));

const saved = zombieWorld.serialize();
const savedZombie = saved.entities.find((entity) => entity.id === zombie.id);
assert.equal(savedZombie.data.mobType, HostileMobType.ZOMBIE);
zombie.data.walkDistance = 999999;
const savedWithLongWalk = zombieWorld.serialize();
const savedLongWalkZombie = savedWithLongWalk.entities.find((entity) => entity.id === zombie.id);
assert.ok(savedLongWalkZombie.data.walkDistance < 200);
zombie.data.walkDistance = Number.POSITIVE_INFINITY;
const savedWithInvalidWalk = zombieWorld.serialize();
const savedInvalidWalkZombie = savedWithInvalidWalk.entities.find((entity) => entity.id === zombie.id);
assert.equal(savedInvalidWalkZombie.data.walkDistance, 0);
const restored = new World(5305);
restored.import(saved);
assert.equal(restored.getEntity(zombie.id).type, EntityType.HOSTILE_MOB);
assert.equal(restored.getEntity(zombie.id).data.mobType, HostileMobType.ZOMBIE);
const savedArchetypes = archetypeWorld.serialize();
const savedEnderman = savedArchetypes.entities.find((entity) => entity.data?.mobType === HostileMobType.ENDERMAN);
const restoredArchetypes = new World(5314);
restoredArchetypes.import(savedArchetypes);
assert.equal(restoredArchetypes.getEntity(savedEnderman.id).data.mobType, HostileMobType.ENDERMAN);

console.log("hostile mob tests ok");
