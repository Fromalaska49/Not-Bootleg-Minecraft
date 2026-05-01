import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import {
  EntityType,
  renderEntity,
} from "../src/world/entities.js";
import {
  FishingLootClass,
  getFishingRodLuckLevel,
  getFishingRodLureLevel,
  rollFishingLoot,
  selectFishingLootClass,
} from "../src/world/fishing.js";
import {
  EnchantmentId,
  enchantItemStack,
} from "../src/world/enchantments.js";
import { createItemStack } from "../src/world/inventory.js";
import { ItemId, getFoodValues, isKnownItemId } from "../src/world/items.js";
import { World } from "../src/world/world.js";

assert.equal(isKnownItemId(ItemId.FISHING_ROD), true);
assert.equal(isKnownItemId(ItemId.RAW_FISH), true);
assert.equal(isKnownItemId(ItemId.RAW_SALMON), true);
assert.equal(isKnownItemId(ItemId.CLOWNFISH), true);
assert.equal(isKnownItemId(ItemId.PUFFERFISH), true);
assert.equal(getFoodValues(ItemId.CLOWNFISH).hunger, 1);
assert.equal(getFoodValues(ItemId.PUFFERFISH).effects.some((effect) => effect.id === "poison"), true);

assert.equal(selectFishingLootClass(0.02), FishingLootClass.TREASURE);
assert.equal(selectFishingLootClass(0.08), FishingLootClass.JUNK);
assert.equal(selectFishingLootClass(0.5), FishingLootClass.FISH);
assert.equal(selectFishingLootClass(0.08, 3), FishingLootClass.TREASURE);

const fishLoot = rollFishingLoot({ seed: 63, x: 4, z: 7, ageTicks: 20, roll: 0.5 });
assert.equal(fishLoot.class, FishingLootClass.FISH);
assert.ok([
  ItemId.RAW_FISH,
  ItemId.RAW_SALMON,
  ItemId.CLOWNFISH,
  ItemId.PUFFERFISH,
].includes(fishLoot.stack.itemId));

const lureRod = enchantItemStack(createItemStack(ItemId.FISHING_ROD, 1), {
  seed: 0,
  levelCost: 2,
});
assert.equal(getFishingRodLureLevel(lureRod), 2);
assert.equal(getFishingRodLuckLevel(lureRod), 0);

const luckRod = enchantItemStack(createItemStack(ItemId.FISHING_ROD, 1), {
  seed: 1,
  levelCost: 3,
});
assert.equal(getFishingRodLuckLevel(luckRod), 3);
assert.equal(luckRod.enchantments[0].id, EnchantmentId.LUCK_OF_THE_SEA);

const world = new World(6301);
world.ensureChunk(0, 0);
world.setBlock(0, 1, 0, BlockId.WATER);
const bobber = world.spawnFishingBobber({
  position: [0.5, 1.2, 0.5],
  velocity: [0, 0, 0],
  ownerId: "player",
  waitTicks: 1,
  lure: 0,
  luck: 0,
});
assert.equal(bobber.type, EntityType.FISHING_BOBBER);
assert.equal(world.getFishingBobberForOwner("player"), bobber);

const replacementBobber = world.spawnFishingBobber({
  position: [0.5, 1.2, 0.5],
  velocity: [0, 0, 0],
  ownerId: "player",
  waitTicks: 1,
  lure: 0,
  luck: 0,
});
assert.notEqual(replacementBobber.id, bobber.id);
assert.equal(world.getEntity(bobber.id), null);
assert.equal(world.getFishingBobberForOwner("player"), replacementBobber);

const removedReplacement = world.removeFishingBobberForOwner("player");
assert.equal(removedReplacement, replacementBobber);
assert.equal(world.removeFishingBobberForOwner("player"), null);

const duplicateBobberWorld = new World(6304);
const duplicateBobberA = duplicateBobberWorld.createEntity(EntityType.FISHING_BOBBER, {
  position: [0.5, 1.2, 0.5],
  ownerId: "player",
});
const duplicateBobberB = duplicateBobberWorld.createEntity(EntityType.FISHING_BOBBER, {
  position: [1.5, 1.2, 0.5],
  ownerId: "player",
});
assert.equal(duplicateBobberWorld.removeFishingBobberForOwner("player"), duplicateBobberA);
assert.equal(duplicateBobberWorld.getEntity(duplicateBobberA.id), null);
assert.equal(duplicateBobberWorld.getEntity(duplicateBobberB.id), null);
assert.equal(duplicateBobberWorld.getFishingBobberForOwner("player"), null);

const bobberAfterCleanup = world.spawnFishingBobber({
  position: [0.5, 1.2, 0.5],
  velocity: [0, 0, 0],
  ownerId: "player",
  waitTicks: 1,
  lure: 0,
  luck: 0,
});

world.tickEntities(FIXED_TIMESTEP_SECONDS);
assert.equal(bobberAfterCleanup.data.inWater, true);
assert.equal(bobberAfterCleanup.data.catchReady, true);
const renderState = renderEntity(bobberAfterCleanup, { world });
assert.equal(renderState.type, EntityType.FISHING_BOBBER);
assert.deepEqual(renderState.aabb, bobberAfterCleanup.aabb);

const reelResult = world.reelFishingBobber("player", {
  playerPosition: [0.5, 3, 3.5],
});
assert.equal(reelResult.caught, true);
assert.ok(reelResult.stack);
assert.ok(reelResult.itemEntity);
assert.equal(world.getFishingBobberForOwner("player"), null);
assert.equal(world.getEntity(bobberAfterCleanup.id), null);
assert.equal(reelResult.itemEntity.type, EntityType.ITEM);

const dryWorld = new World(6302);
dryWorld.ensureChunk(0, 0);
dryWorld.spawnFishingBobber({
  position: [0.5, 5, 0.5],
  velocity: [0, 0, 0],
  ownerId: "player",
});
dryWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
const dryResult = dryWorld.reelFishingBobber("player", {
  playerPosition: [0.5, 4, 0.5],
});
assert.equal(dryResult.caught, false);
assert.equal(dryResult.stack, null);

const saveWorld = new World(6303);
saveWorld.ensureChunk(0, 0);
const savedBobber = saveWorld.spawnFishingBobber({
  position: [1.5, 1.2, 1.5],
  velocity: [0.2, 0.1, 0.3],
  ownerId: "player",
  waitTicks: 5,
  lure: 1,
  luck: 2,
});
savedBobber.data.catchReady = true;
savedBobber.data.catchTicks = 12;
const saved = saveWorld.serialize();
const restored = new World(6304);
restored.import(saved);
const restoredBobber = restored.getFishingBobberForOwner("player");
assert.equal(restoredBobber.type, EntityType.FISHING_BOBBER);
assert.equal(restoredBobber.data.catchReady, true);
assert.equal(restoredBobber.data.catchTicks, 12);
assert.equal(restoredBobber.data.lure, 1);
assert.equal(restoredBobber.data.luck, 2);

console.log("fishing tests ok");
