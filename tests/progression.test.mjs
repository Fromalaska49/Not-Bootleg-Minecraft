import assert from "node:assert/strict";
import { BlockId } from "../src/world/blocks.js";
import { EntityType, PassiveMobType } from "../src/world/entities.js";
import { createItemStack } from "../src/world/inventory.js";
import { ItemId } from "../src/world/items.js";
import {
  AchievementId,
  StatisticId,
  createProgressionState,
  progressionSummary,
  recordAcquiredItem,
  recordCraftedItem,
  recordInventoryOpened,
  recordKilledMob,
  recordMinedBlock,
  serializeProgressionState,
} from "../src/world/progression.js";
import { World } from "../src/world/world.js";
import { Player } from "../src/systems/player.js";

const progression = createProgressionState();
let unlocked = recordInventoryOpened(progression, { now: 10 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.TAKING_INVENTORY]);
assert.equal(progression.achievements[AchievementId.TAKING_INVENTORY].unlockedAt, 10);

unlocked = recordMinedBlock(progression, BlockId.OAK_LOG, 1, { now: 11 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.GETTING_WOOD]);
assert.equal(progression.statistics[StatisticId.BLOCKS_MINED], 1);
assert.equal(progression.minedBlocks[BlockId.OAK_LOG], 1);

unlocked = recordCraftedItem(progression, BlockId.CRAFTING_TABLE, 1, { now: 12 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.BENCHMARKING]);
unlocked = recordCraftedItem(progression, ItemId.WOODEN_PICKAXE, 1, { now: 13 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.TIME_TO_MINE]);
unlocked = recordCraftedItem(progression, BlockId.FURNACE, 1, { now: 14 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.HOT_TOPIC]);
unlocked = recordCraftedItem(progression, ItemId.STONE_PICKAXE, 1, { now: 15 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.GETTING_AN_UPGRADE]);
unlocked = recordCraftedItem(progression, ItemId.WOODEN_SWORD, 1, { now: 16 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.TIME_TO_STRIKE]);
unlocked = recordCraftedItem(progression, ItemId.WOODEN_HOE, 1, { now: 17 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.TIME_TO_FARM]);
unlocked = recordCraftedItem(progression, ItemId.BREAD, 1, { now: 18 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.BAKE_BREAD]);
assert.equal(progression.statistics[StatisticId.ITEMS_CRAFTED], 7);
assert.equal(progression.statistics[StatisticId.ITEMS_ACQUIRED], 7);

unlocked = recordKilledMob(progression, {
  entityType: EntityType.PASSIVE_MOB,
  mobType: PassiveMobType.COW,
}, { now: 19 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.COW_TIPPER]);
unlocked = recordKilledMob(progression, {
  entityType: EntityType.HOSTILE_MOB,
  mobType: "zombie",
}, { now: 20 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.MONSTER_HUNTER]);
assert.equal(progression.statistics[StatisticId.MOBS_KILLED], 2);
unlocked = recordAcquiredItem(progression, ItemId.IRON_INGOT, 1, { now: 21 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.ACQUIRE_HARDWARE]);
unlocked = recordAcquiredItem(progression, ItemId.DIAMOND, 1, { now: 22 });
assert.deepEqual(unlocked.map((entry) => entry.id), [AchievementId.DIAMONDS]);
assert.equal(progression.statistics[StatisticId.ITEMS_ACQUIRED], 9);

const savedProgression = serializeProgressionState(progression);
const restoredProgression = createProgressionState(savedProgression);
assert.equal(restoredProgression.achievements[AchievementId.HOT_TOPIC].unlockedAt, 14);
const restoredSummary = progressionSummary(restoredProgression);
assert.equal(restoredSummary.achievementsUnlocked, 13);
assert.equal(restoredSummary.achievementGraph.length, 4);
const miningBranch = restoredSummary.achievementGraph.find((branch) => branch.id === "mining");
assert.ok(miningBranch);
assert.deepEqual(miningBranch.nodes.map((node) => node.id), [
  AchievementId.TIME_TO_MINE,
  AchievementId.GETTING_AN_UPGRADE,
  AchievementId.HOT_TOPIC,
  AchievementId.ACQUIRE_HARDWARE,
  AchievementId.DIAMONDS,
]);
assert.deepEqual(miningBranch.nodes.map((node) => node.unlocked), [true, true, true, true, true]);

const player = new Player([0.5, 4, 0.5]);
assert.deepEqual(player.recordInventoryOpen().map((entry) => entry.id), [AchievementId.TAKING_INVENTORY]);
assert.equal(player.consumeAchievementUnlocks().length, 1);
assert.equal(player.consumeAchievementUnlocks().length, 0);
assert.equal(player.recordInventoryOpen().length, 0);
assert.equal(player.consumeAchievementUnlocks().length, 0);
player.recordMinedBlock(BlockId.OAK_LOG);
player.recordCraftedItem(BlockId.CRAFTING_TABLE);
assert.equal(player.getProgressionSummary().statistics[StatisticId.BLOCKS_MINED], 1);
assert.equal(player.getProgressionSummary().statistics[StatisticId.ITEMS_ACQUIRED], 1);
const savedPlayer = player.serialize();
const restoredPlayer = new Player([0, 0, 0]);
restoredPlayer.import(savedPlayer);
assert.equal(restoredPlayer.getProgressionSummary().achievementsUnlocked, 3);

const deathPlayer = new Player([0, 0, 0]);
deathPlayer.die("test");
assert.equal(deathPlayer.getProgressionSummary().statistics[StatisticId.DEATHS], 1);
deathPlayer.die("test");
assert.equal(deathPlayer.getProgressionSummary().statistics[StatisticId.DEATHS], 1);

const world = new World(6601);
const cow = world.spawnPassiveMob(PassiveMobType.COW, {
  position: [0.5, 4, 0.5],
});
assert.equal(world.damageLivingEntity(cow, 50, { attackerId: "player" }), true);
world.tickEntities(1 / 20);
const deathEvents = world.consumeEntityDeathEvents();
assert.equal(deathEvents.length, 1);
assert.equal(deathEvents[0].ownerId, "player");
assert.equal(deathEvents[0].entityType, EntityType.PASSIVE_MOB);
assert.equal(deathEvents[0].mobType, PassiveMobType.COW);
assert.deepEqual(world.consumeEntityDeathEvents(), []);

const pickupPlayer = new Player([0.5, 4, 0.5]);
world.spawnItemEntity(createItemStack(ItemId.IRON_INGOT, 2), {
  position: [0.5, 4, 0.5],
  pickupDelayTicks: 0,
});
world.tickEntities(1 / 20, {
  activeCenter: pickupPlayer.position,
  player: pickupPlayer,
});
assert.equal(pickupPlayer.getProgressionSummary().statistics[StatisticId.ITEMS_ACQUIRED], 2);
assert.equal(pickupPlayer.getProgressionSummary().acquiredItems[ItemId.IRON_INGOT], 2);

console.log("progression tests ok");
