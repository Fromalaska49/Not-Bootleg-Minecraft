import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { BiomeId } from "../src/world/biomes.js";
import {
  EntityType,
  PassiveMobType,
  getEntityDrops,
  getPassiveMobTypesForBiomeSpawns,
  renderEntity,
} from "../src/world/entities.js";
import { ItemId } from "../src/world/items.js";
import { ChunkLifecycleState } from "../src/world/chunk.js";
import { isChunkTerrainDrawable } from "../src/world/terrainDrawable.js";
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

assert.deepEqual(
  getPassiveMobTypesForBiomeSpawns(["wolf", "cow", "pig", "cow", "horse"]),
  [PassiveMobType.COW, PassiveMobType.PIG, PassiveMobType.HORSE],
);

const world = new World(5101);
const cow = world.spawnPassiveMob(PassiveMobType.COW, {
  position: [0, 20, 0],
});
assert.equal(cow.type, EntityType.PASSIVE_MOB);
assert.equal(cow.data.mobType, PassiveMobType.COW);
assert.equal(cow.data.health, 10);
const renderState = renderEntity(cow, { world });
assert.equal(renderState.type, EntityType.PASSIVE_MOB);
assert.equal(renderState.mobType, PassiveMobType.COW);
assert.equal(renderState.color.length, 4);
assert.ok(Number.isFinite(renderState.yaw));
assert.ok(Number.isFinite(renderState.walkPhase));
assert.equal(renderState.walkAmount, 0);
assert.ok(renderState.modelParts.length >= 12);
assert.ok(renderState.modelParts.some((part) => part.name === "left_eye"));
assert.deepEqual(getEntityDrops(cow), []);

for (const mobType of Object.values(PassiveMobType)) {
  const mob = world.spawnPassiveMob(mobType, {
    position: [Object.values(PassiveMobType).indexOf(mobType) + 1, 20, 0],
  });
  const mobRenderState = renderEntity(mob, { world });
  assert.equal(mobRenderState.type, EntityType.PASSIVE_MOB);
  assert.equal(mobRenderState.mobType, mobType);
  assert.ok(mobRenderState.modelParts.length >= 7);
  assert.ok(mobRenderState.modelParts.every((part) => part.maxY > part.minY));
  assert.ok(Number.isFinite(mobRenderState.yaw));
}

const expectedPassiveDrops = new Map([
  [PassiveMobType.COW, [
    { itemId: ItemId.RAW_BEEF, count: 1 },
    { itemId: ItemId.LEATHER, count: 1 },
  ]],
  [PassiveMobType.PIG, [{ itemId: ItemId.RAW_PORKCHOP, count: 1 }]],
  [PassiveMobType.SHEEP, [{ itemId: ItemId.WHITE_WOOL, count: 1 }]],
  [PassiveMobType.CHICKEN, [
    { itemId: ItemId.RAW_CHICKEN, count: 1 },
    { itemId: ItemId.FEATHER, count: 1 },
  ]],
  [PassiveMobType.HORSE, [{ itemId: ItemId.LEATHER, count: 1 }]],
]);

const dropWorld = new World(5115);
for (const [mobType, expectedDrops] of expectedPassiveDrops) {
  const mob = dropWorld.spawnPassiveMob(mobType, { position: [0, 20, 0] });
  dropWorld.damageLivingEntity(mob, 100);
  assert.deepEqual(getEntityDrops(mob), expectedDrops);
}

const eggWorld = new World(5116);
const layingChicken = eggWorld.spawnPassiveMob(PassiveMobType.CHICKEN, {
  position: [0.5, 20, 0.5],
  eggLayTicks: 1,
});
eggWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
const eggStacks = [];
eggWorld.forEachEntity((entity) => {
  if (entity.type === EntityType.ITEM) eggStacks.push(entity.data.stack);
});
assert.equal(layingChicken.alive, true);
assert.equal(eggStacks.length, 1);
assert.equal(eggStacks[0].itemId, ItemId.EGG);
assert.equal(eggStacks[0].count, 1);
assert.ok(layingChicken.data.eggLayTicks >= 6000);
assert.ok(layingChicken.data.eggLayTicks < 12000);

const eggSaveWorld = new World(5117);
const savedChicken = eggSaveWorld.spawnPassiveMob(PassiveMobType.CHICKEN, {
  position: [1, 20, 1],
  eggLayTicks: 4321,
});
const savedPassiveEntities = eggSaveWorld.serialize().entities;
assert.equal(
  savedPassiveEntities.find((entity) => entity.id === savedChicken.id).data.eggLayTicks,
  4321,
);
const restoredEggWorld = new World(5118);
restoredEggWorld.import(eggSaveWorld.serialize());
assert.equal(restoredEggWorld.getEntity(savedChicken.id).data.eggLayTicks, 4321);

const chickenShearWorld = new World(5123);
const chicken = chickenShearWorld.spawnPassiveMob(PassiveMobType.CHICKEN, {
  position: [0.5, 20, 0.5],
});
const featheredChickenRender = renderEntity(chicken, { world: chickenShearWorld });
assert.equal(featheredChickenRender.sheared, false);
assert.equal(featheredChickenRender.modelParts.some((part) => part.name === "left_wing"), true);
const chickenShearResult = chickenShearWorld.shearChicken(chicken);
assert.equal(chickenShearResult.sheared, true);
assert.equal(chickenShearResult.mobType, PassiveMobType.CHICKEN);
assert.equal(chicken.data.sheared, true);
assert.ok(chicken.data.featherRegrowTicks >= 600);
assert.ok(chicken.data.featherRegrowTicks < 1200);
assert.ok(chickenShearResult.drops[0].count >= 1);
assert.ok(chickenShearResult.drops[0].count <= 2);
assert.equal(chickenShearResult.drops[0].itemId, ItemId.FEATHER);
const shearedChickenRender = renderEntity(chicken, { world: chickenShearWorld });
assert.equal(shearedChickenRender.sheared, true);
assert.equal(shearedChickenRender.modelParts.some((part) => part.name === "left_wing"), false);
let shearedFeatherDropCount = 0;
chickenShearWorld.forEachEntity((entity) => {
  if (entity.type === EntityType.ITEM && entity.data.stack?.itemId === ItemId.FEATHER) {
    shearedFeatherDropCount += entity.data.stack.count;
  }
});
assert.equal(shearedFeatherDropCount, chickenShearResult.drops[0].count);
assert.equal(chickenShearWorld.shearChicken(chicken).sheared, false);
chickenShearWorld.damageLivingEntity(chicken, 100);
assert.deepEqual(getEntityDrops(chicken), [{ itemId: ItemId.RAW_CHICKEN, count: 1 }]);

const featherRegrowWorld = new World(5124);
const regrowChicken = featherRegrowWorld.spawnPassiveMob(PassiveMobType.CHICKEN, {
  position: [1, 20, 1],
  sheared: true,
  featherRegrowTicks: 1,
});
featherRegrowWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
assert.equal(regrowChicken.data.sheared, false);
assert.equal(regrowChicken.data.featherRegrowTicks, null);
assert.equal(
  renderEntity(regrowChicken, { world: featherRegrowWorld }).modelParts.some((part) => part.name === "left_wing"),
  true,
);

const shearedChickenSaveWorld = new World(5125);
const savedShearedChicken = shearedChickenSaveWorld.spawnPassiveMob(PassiveMobType.CHICKEN, {
  position: [2, 20, 2],
  sheared: true,
  featherRegrowTicks: 222,
});
const savedShearedChickenRecord = shearedChickenSaveWorld.serialize().entities
  .find((entity) => entity.id === savedShearedChicken.id);
assert.equal(savedShearedChickenRecord.data.sheared, true);
assert.equal(savedShearedChickenRecord.data.featherRegrowTicks, 222);
const restoredShearedChickenWorld = new World(5126);
restoredShearedChickenWorld.import(shearedChickenSaveWorld.serialize());
assert.equal(restoredShearedChickenWorld.getEntity(savedShearedChicken.id).data.sheared, true);
assert.equal(restoredShearedChickenWorld.getEntity(savedShearedChicken.id).data.featherRegrowTicks, 222);

const sheepWorld = new World(5119);
const sheep = sheepWorld.spawnPassiveMob(PassiveMobType.SHEEP, {
  position: [0.5, 20, 0.5],
});
const unshearedSheepRender = renderEntity(sheep, { world: sheepWorld });
assert.equal(unshearedSheepRender.sheared, false);
assert.equal(unshearedSheepRender.modelParts.some((part) => part.name === "wool_fluff"), true);
const shearResult = sheepWorld.shearSheep(sheep);
assert.equal(shearResult.sheared, true);
assert.equal(sheep.data.sheared, true);
assert.ok(sheep.data.woolRegrowTicks >= 600);
assert.ok(sheep.data.woolRegrowTicks < 1200);
assert.ok(shearResult.drops[0].count >= 1);
assert.ok(shearResult.drops[0].count <= 3);
const shearedSheepRender = renderEntity(sheep, { world: sheepWorld });
assert.equal(shearedSheepRender.sheared, true);
assert.equal(shearedSheepRender.modelParts.some((part) => part.name === "wool_fluff"), false);
let shearedWoolDropCount = 0;
sheepWorld.forEachEntity((entity) => {
  if (entity.type === EntityType.ITEM && entity.data.stack?.itemId === ItemId.WHITE_WOOL) {
    shearedWoolDropCount += entity.data.stack.count;
  }
});
assert.equal(shearedWoolDropCount, shearResult.drops[0].count);
assert.equal(sheepWorld.shearSheep(sheep).sheared, false);
sheepWorld.damageLivingEntity(sheep, 100);
assert.deepEqual(getEntityDrops(sheep), []);

const regrowWorld = new World(5120);
const regrowSheep = regrowWorld.spawnPassiveMob(PassiveMobType.SHEEP, {
  position: [1, 20, 1],
  sheared: true,
  woolRegrowTicks: 1,
});
regrowWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
assert.equal(regrowSheep.data.sheared, false);
assert.equal(regrowSheep.data.woolRegrowTicks, null);
assert.equal(
  renderEntity(regrowSheep, { world: regrowWorld }).modelParts.some((part) => part.name === "wool_fluff"),
  true,
);

const shearedSaveWorld = new World(5121);
const savedSheep = shearedSaveWorld.spawnPassiveMob(PassiveMobType.SHEEP, {
  position: [2, 20, 2],
  sheared: true,
  woolRegrowTicks: 321,
});
const savedSheepRecord = shearedSaveWorld.serialize().entities.find((entity) => entity.id === savedSheep.id);
assert.equal(savedSheepRecord.data.sheared, true);
assert.equal(savedSheepRecord.data.woolRegrowTicks, 321);
const restoredSheepWorld = new World(5122);
restoredSheepWorld.import(shearedSaveWorld.serialize());
assert.equal(restoredSheepWorld.getEntity(savedSheep.id).data.sheared, true);
assert.equal(restoredSheepWorld.getEntity(savedSheep.id).data.woolRegrowTicks, 321);

world.damageLivingEntity(cow, 20);
assert.equal(cow.alive, false);
assert.deepEqual(getEntityDrops(cow), [
  { itemId: ItemId.RAW_BEEF, count: 1 },
  { itemId: ItemId.LEATHER, count: 1 },
]);
world.tickEntities(FIXED_TIMESTEP_SECONDS);
assert.equal(world.getEntity(cow.id), null);
const droppedStacks = [];
world.forEachEntity((entity) => {
  if (entity.type === EntityType.ITEM) droppedStacks.push(entity.data.stack);
});
assert.equal(droppedStacks.some((stack) => stack.itemId === ItemId.RAW_BEEF), true);
assert.equal(droppedStacks.some((stack) => stack.itemId === ItemId.LEATHER), true);
assert.equal(cow.data.dropsEmitted, true);
assert.deepEqual(getEntityDrops(cow), []);
assert.equal(world.dropEntityDeathItems(cow), false);

const spawnWorld = new World(5102);
markChunkTerrainLit(spawnWorld, 0, 0);
spawnWorld.getBiomeIdAt = () => BiomeId.PLAINS;
spawnWorld.heightAt = () => 20;
spawnWorld.canSpawnPassiveMobAt = () => true;
assert.equal(spawnWorld.spawnPassiveMobsForChunk(0, 0, 3), 3);
assert.equal(spawnWorld.countPassiveMobsInChunk(0, 0), 3);
assert.equal(spawnWorld.spawnPassiveMobsForChunk(0, 0, 3), 0);
assert.equal(spawnWorld.countPassiveMobsInChunk(0, 0), 3);
let passiveCount = 0;
spawnWorld.forEachEntity((entity) => {
  if (entity.type === EntityType.PASSIVE_MOB) passiveCount += 1;
});
assert.equal(passiveCount, 3);

const desertWorld = new World(5103);
markChunkTerrainLit(desertWorld, 0, 0);
desertWorld.getBiomeIdAt = () => BiomeId.DESERT;
desertWorld.heightAt = () => 20;
desertWorld.canSpawnPassiveMobAt = () => true;
assert.equal(desertWorld.spawnPassiveMobsForChunk(0, 0, 3), 0);

const updateWorld = new World(5104);
markChunkTerrainRenderable(updateWorld, 0, 0);
updateWorld.getBiomeIdAt = () => BiomeId.SAVANNA;
updateWorld.heightAt = () => 20;
updateWorld.canSpawnPassiveMobAt = () => true;
assert.equal(updateWorld.spawnedPassiveMobChunks.size, 0);
updateWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [0, 20, 0],
  passiveMobSpawnBudget: 1,
});
assert.equal(updateWorld.spawnedPassiveMobChunks.has("0,0"), true);
const spawnedOnce = updateWorld.getEntityStats().total;
updateWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [0, 20, 0],
  passiveMobSpawnBudget: 1,
});
assert.equal(updateWorld.getEntityStats().total, spawnedOnce);

const peacefulVisualWorld = new World(5109);
markChunkTerrainRenderable(peacefulVisualWorld, 0, 0);
peacefulVisualWorld.getBiomeIdAt = () => BiomeId.PLAINS;
peacefulVisualWorld.heightAt = () => 20;
peacefulVisualWorld.canSpawnPassiveMobAt = () => true;
peacefulVisualWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [0, 20, 0],
  gameMode: "survival",
  difficulty: "peaceful",
  passiveMobSpawnBudget: 1,
});
let peacefulRenderedMobs = 0;
peacefulVisualWorld.forEachRenderableEntity((mobRenderState) => {
  if (mobRenderState.type !== EntityType.PASSIVE_MOB) return;
  peacefulRenderedMobs += 1;
  assert.ok(mobRenderState.modelParts.length >= 7);
});
assert.ok(peacefulRenderedMobs > 0);

const terrainGatedRenderWorld = new World(5110);
const terrainGatedCow = terrainGatedRenderWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [0, 20, 0],
});
let terrainGatedRendered = 0;
const noTerrainRenderOptions = {};
terrainGatedRenderWorld.forEachRenderableEntity(() => {
  terrainGatedRendered += 1;
}, noTerrainRenderOptions);
assert.equal(terrainGatedRendered, 0);
assert.equal(noTerrainRenderOptions.entitiesSkippedTerrainNotDrawable, 1);
const terrainGatedChunk = terrainGatedRenderWorld.ensureChunk(0, 0);
terrainGatedChunk.setLifecycleState(ChunkLifecycleState.LIT);
terrainGatedChunk.renderState = { sections: [] };
const emptyRenderStateOptions = {};
terrainGatedRenderWorld.forEachRenderableEntity(() => {
  terrainGatedRendered += 1;
}, emptyRenderStateOptions);
assert.equal(terrainGatedRendered, 0);
assert.equal(emptyRenderStateOptions.entitiesSkippedTerrainNotDrawable, 1);
terrainGatedChunk.renderState.sections[1] = {
  opaque: { count: 6 },
  transparent: { count: 0 },
};
const countOnlyRenderStateOptions = {};
terrainGatedRenderWorld.forEachRenderableEntity(() => {
  terrainGatedRendered += 1;
}, countOnlyRenderStateOptions);
assert.equal(terrainGatedRendered, 0);
assert.equal(countOnlyRenderStateOptions.entitiesSkippedTerrainNotDrawable, 1);
terrainGatedChunk.ensureSection(1).setLocal(1, 0, 1, BlockId.GRASS_BLOCK);
terrainGatedChunk.renderState.sections[1].opaque.buffer = {};
const drawableTerrainOptions = {};
terrainGatedRenderWorld.forEachRenderableEntity((mobRenderState, entity) => {
  assert.equal(entity.id, terrainGatedCow.id);
  assert.equal(mobRenderState.type, EntityType.PASSIVE_MOB);
  terrainGatedRendered += 1;
}, drawableTerrainOptions);
assert.equal(terrainGatedRendered, 1);
assert.equal(drawableTerrainOptions.entitiesSkippedTerrainNotDrawable, 0);
assert.equal(drawableTerrainOptions.entitiesRendered, 1);

const generatedUnmeshedRenderWorld = new World(5113);
const generatedUnmeshedChunk = generatedUnmeshedRenderWorld.ensureChunk(0, 0);
generatedUnmeshedChunk.setLifecycleState(ChunkLifecycleState.GENERATED);
const generatedUnmeshedCow = generatedUnmeshedRenderWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [0, 20, 0],
});
let generatedUnmeshedRendered = 0;
const generatedUnmeshedOptions = {};
generatedUnmeshedRenderWorld.forEachRenderableEntity(() => {
  generatedUnmeshedRendered += 1;
}, generatedUnmeshedOptions);
assert.equal(generatedUnmeshedRendered, 0);
assert.equal(generatedUnmeshedOptions.entitiesSkippedTerrainNotDrawable, 1);
const generatedUnmeshedSimulationStats = generatedUnmeshedRenderWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [0, 20, 0],
  entitySimulationDistance: 0,
});
assert.equal(generatedUnmeshedSimulationStats.ticked, 1);
assert.equal(generatedUnmeshedCow.data.ticks, 1);
markChunkTerrainRenderable(generatedUnmeshedRenderWorld, 0, 0);
const generatedMeshedOptions = {};
generatedUnmeshedRenderWorld.forEachRenderableEntity((mobRenderState, entity) => {
  assert.equal(entity.id, generatedUnmeshedCow.id);
  assert.equal(mobRenderState.type, EntityType.PASSIVE_MOB);
  generatedUnmeshedRendered += 1;
}, generatedMeshedOptions);
assert.equal(generatedUnmeshedRendered, 1);
assert.equal(generatedMeshedOptions.entitiesSkippedTerrainNotDrawable, 0);

const interactableUndrawableWorld = new World(5114);
const interactableUndrawableChunk = interactableUndrawableWorld.ensureChunk(0, 0);
interactableUndrawableChunk.setLifecycleState(ChunkLifecycleState.LIT);
interactableUndrawableChunk.setLocal(2, 20, 2, BlockId.CRAFTING_TABLE);
assert.equal(interactableUndrawableWorld.getBlock(2, 20, 2), BlockId.CRAFTING_TABLE);
assert.equal(
  interactableUndrawableWorld.setBlock(2, 20, 2, BlockId.STONE, undefined, {
    allowChunkGeneration: false,
  }),
  true,
);
assert.equal(interactableUndrawableWorld.getBlock(2, 20, 2), BlockId.STONE);
assert.equal(isChunkTerrainDrawable(interactableUndrawableChunk), false);
const interactableUndrawableCow = interactableUndrawableWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [2.5, 21, 2.5],
});
const interactableUndrawableOptions = {};
let interactableUndrawableRendered = 0;
interactableUndrawableWorld.forEachRenderableEntity((_mobRenderState, entity) => {
  assert.equal(entity.id, interactableUndrawableCow.id);
  interactableUndrawableRendered += 1;
}, interactableUndrawableOptions);
assert.equal(interactableUndrawableRendered, 0);
assert.equal(interactableUndrawableOptions.entitiesSkippedTerrainNotDrawable, 1);
assert.equal(isChunkTerrainDrawable(interactableUndrawableChunk), false);

const unlitPassiveSpawnWorld = new World(5111);
unlitPassiveSpawnWorld.ensureChunk(0, 0);
unlitPassiveSpawnWorld.getBiomeIdAt = () => BiomeId.PLAINS;
unlitPassiveSpawnWorld.heightAt = () => 20;
unlitPassiveSpawnWorld.canSpawnPassiveMobAt = () => true;
assert.equal(unlitPassiveSpawnWorld.spawnPassiveMobsForChunk(0, 0, 1), 0);
markChunkTerrainLit(unlitPassiveSpawnWorld, 0, 0);
assert.equal(unlitPassiveSpawnWorld.spawnPassiveMobsForChunk(0, 0, 1), 1);

const visiblePassiveSpawnWorld = new World(5112);
markChunkTerrainLit(visiblePassiveSpawnWorld, 0, 0);
visiblePassiveSpawnWorld.getBiomeIdAt = () => BiomeId.PLAINS;
visiblePassiveSpawnWorld.heightAt = () => 20;
visiblePassiveSpawnWorld.canSpawnPassiveMobAt = () => true;
assert.equal(visiblePassiveSpawnWorld.spawnPassiveMobsAround([0, 20, 0], 1), 0);
markChunkTerrainRenderable(visiblePassiveSpawnWorld, 0, 0);
assert.equal(visiblePassiveSpawnWorld.spawnPassiveMobsAround([0, 20, 0], 1), 1);

const prefilledPassiveSpawnWorld = new World(5116);
markChunkTerrainRenderable(prefilledPassiveSpawnWorld, 0, 0);
prefilledPassiveSpawnWorld.getBiomeIdAt = () => BiomeId.PLAINS;
prefilledPassiveSpawnWorld.heightAt = () => 20;
prefilledPassiveSpawnWorld.canSpawnPassiveMobAt = () => true;
for (let index = 0; index < 3; index += 1) {
  prefilledPassiveSpawnWorld.spawnPassiveMob(PassiveMobType.COW, {
    position: [index + 0.5, 21, 0.5],
  });
}
assert.equal(prefilledPassiveSpawnWorld.spawnedPassiveMobChunks.has("0,0"), false);
assert.equal(prefilledPassiveSpawnWorld.spawnPassiveMobsAround([0, 20, 0], 1), 0);
assert.equal(prefilledPassiveSpawnWorld.spawnedPassiveMobChunks.has("0,0"), true);
assert.equal(prefilledPassiveSpawnWorld.countPassiveMobsInChunk(0, 0), 3);

const simulationSpawnWorld = new World(5108);
simulationSpawnWorld.ensureChunk(0, 0);
simulationSpawnWorld.ensureChunk(1, 0);
simulationSpawnWorld.getBiomeIdAt = () => BiomeId.SAVANNA;
simulationSpawnWorld.heightAt = () => 20;
simulationSpawnWorld.canSpawnPassiveMobAt = () => true;
simulationSpawnWorld.spawnedPassiveMobChunks.add("0,0");
simulationSpawnWorld.update(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [0, 20, 0],
  entitySimulationDistance: 0,
  passiveMobSpawnBudget: 1,
});
assert.equal(simulationSpawnWorld.spawnedPassiveMobChunks.has("1,0"), false);

const blockedWorld = new World(5107);
markChunkTerrainRenderable(blockedWorld, 0, 0);
blockedWorld.getBiomeIdAt = () => BiomeId.PLAINS;
blockedWorld.heightAt = () => 20;
blockedWorld.canSpawnPassiveMobAt = () => false;
assert.equal(blockedWorld.spawnPassiveMobsAround([0, 20, 0], 1), 0);
assert.equal(blockedWorld.spawnedPassiveMobChunks.has("0,0"), false);

const saved = updateWorld.serialize();
assert.ok(saved.spawnedPassiveMobChunks.includes("0,0"));
const restored = new World(5105);
restored.import(saved);
assert.equal(restored.spawnedPassiveMobChunks.has("0,0"), true);

const groundWorld = new World(5106);
markChunkTerrainLit(groundWorld, 0, 0);
groundWorld.setBlock(1, 20, 1, BlockId.GRASS_BLOCK);
groundWorld.setBlock(1, 21, 1, BlockId.AIR);
groundWorld.setBlock(1, 22, 1, BlockId.AIR);
assert.equal(groundWorld.canSpawnPassiveMobAt(1, 20, 1), true);
groundWorld.setBlock(1, 21, 1, BlockId.STONE);
assert.equal(groundWorld.canSpawnPassiveMobAt(1, 20, 1), false);

console.log("passive mob tests ok");
