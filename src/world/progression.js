import { BlockId } from "./blocks.js";
import { EntityType } from "./entities.js";
import { ItemId } from "./items.js";

export const StatisticId = Object.freeze({
  BLOCKS_MINED: "blocksMined",
  ITEMS_CRAFTED: "itemsCrafted",
  ITEMS_ACQUIRED: "itemsAcquired",
  MOBS_KILLED: "mobsKilled",
  DISTANCE_TRAVELED: "distanceTraveled",
  DEATHS: "deaths",
  JUMPS: "jumps",
  PLAY_TIME_TICKS: "playTimeTicks",
});

export const AchievementId = Object.freeze({
  TAKING_INVENTORY: "taking_inventory",
  GETTING_WOOD: "getting_wood",
  BENCHMARKING: "benchmarking",
  TIME_TO_MINE: "time_to_mine",
  GETTING_AN_UPGRADE: "getting_an_upgrade",
  HOT_TOPIC: "hot_topic",
  TIME_TO_STRIKE: "time_to_strike",
  MONSTER_HUNTER: "monster_hunter",
  COW_TIPPER: "cow_tipper",
  TIME_TO_FARM: "time_to_farm",
  BAKE_BREAD: "bake_bread",
  ACQUIRE_HARDWARE: "acquire_hardware",
  DIAMONDS: "diamonds",
});

const LOG_BLOCK_IDS = new Set([
  BlockId.OAK_LOG,
  BlockId.ACACIA_LOG,
  BlockId.DARK_OAK_LOG,
  BlockId.BIRCH_LOG,
  BlockId.SPRUCE_LOG,
  BlockId.JUNGLE_LOG,
]);

const ACHIEVEMENT_DEFINITIONS = Object.freeze([
  achievement(AchievementId.TAKING_INVENTORY, "Taking Inventory", null, (state) => (
    state.flags.inventoryOpened
  )),
  achievement(AchievementId.GETTING_WOOD, "Getting Wood", AchievementId.TAKING_INVENTORY, (state) => (
    countMatchingKeys(state.minedBlocks, (id) => LOG_BLOCK_IDS.has(id)) > 0
  )),
  achievement(AchievementId.BENCHMARKING, "Benchmarking", AchievementId.GETTING_WOOD, (state) => (
    getCount(state.craftedItems, BlockId.CRAFTING_TABLE) > 0
  )),
  achievement(AchievementId.TIME_TO_MINE, "Time to Mine!", AchievementId.BENCHMARKING, (state) => (
    getCount(state.craftedItems, ItemId.WOODEN_PICKAXE) > 0
  )),
  achievement(AchievementId.GETTING_AN_UPGRADE, "Getting an Upgrade", AchievementId.TIME_TO_MINE, (state) => (
    getCount(state.craftedItems, ItemId.STONE_PICKAXE) > 0
  )),
  achievement(AchievementId.HOT_TOPIC, "Hot Topic", AchievementId.TIME_TO_MINE, (state) => (
    getCount(state.craftedItems, BlockId.FURNACE) > 0
  )),
  achievement(AchievementId.ACQUIRE_HARDWARE, "Acquire Hardware", AchievementId.HOT_TOPIC, (state) => (
    getCount(state.acquiredItems, ItemId.IRON_INGOT) > 0
  )),
  achievement(AchievementId.DIAMONDS, "DIAMONDS!", AchievementId.ACQUIRE_HARDWARE, (state) => (
    getCount(state.acquiredItems, ItemId.DIAMOND) > 0
  )),
  achievement(AchievementId.TIME_TO_STRIKE, "Time to Strike!", AchievementId.BENCHMARKING, (state) => (
    getCount(state.craftedItems, ItemId.WOODEN_SWORD) > 0
  )),
  achievement(AchievementId.MONSTER_HUNTER, "Monster Hunter", AchievementId.TIME_TO_STRIKE, (state) => (
    countMatchingKeys(state.killedMobs, (key) => String(key).startsWith(`${EntityType.HOSTILE_MOB}:`)) > 0
  )),
  achievement(AchievementId.COW_TIPPER, "Cow Tipper", AchievementId.TIME_TO_STRIKE, (state) => (
    getCount(state.killedMobs, `${EntityType.PASSIVE_MOB}:cow`) > 0
  )),
  achievement(AchievementId.TIME_TO_FARM, "Time to Farm!", AchievementId.BENCHMARKING, (state) => (
    getCount(state.craftedItems, ItemId.WOODEN_HOE) > 0
  )),
  achievement(AchievementId.BAKE_BREAD, "Bake Bread", AchievementId.TIME_TO_FARM, (state) => (
    getCount(state.craftedItems, ItemId.BREAD) > 0
  )),
]);

const ACHIEVEMENTS_BY_ID = new Map(ACHIEVEMENT_DEFINITIONS.map((entry) => [entry.id, entry]));

const ACHIEVEMENT_GRAPH_BRANCHES = Object.freeze([
  achievementBranch("core", "Core", [
    AchievementId.TAKING_INVENTORY,
    AchievementId.GETTING_WOOD,
    AchievementId.BENCHMARKING,
  ]),
  achievementBranch("mining", "Mining", [
    AchievementId.TIME_TO_MINE,
    AchievementId.GETTING_AN_UPGRADE,
    AchievementId.HOT_TOPIC,
    AchievementId.ACQUIRE_HARDWARE,
    AchievementId.DIAMONDS,
  ]),
  achievementBranch("combat", "Combat", [
    AchievementId.TIME_TO_STRIKE,
    AchievementId.MONSTER_HUNTER,
    AchievementId.COW_TIPPER,
  ]),
  achievementBranch("farming", "Farming", [
    AchievementId.TIME_TO_FARM,
    AchievementId.BAKE_BREAD,
  ]),
]);

export function createProgressionState(data = {}) {
  return {
    version: 2,
    statistics: normalizeStatistics(data.statistics),
    minedBlocks: normalizeCountMap(data.minedBlocks),
    craftedItems: normalizeCountMap(data.craftedItems),
    acquiredItems: normalizeCountMap(data.acquiredItems),
    killedMobs: normalizeCountMap(data.killedMobs),
    flags: normalizeFlags(data.flags),
    achievements: normalizeAchievements(data.achievements),
  };
}

export function serializeProgressionState(state = {}) {
  const normalized = createProgressionState(state);
  return {
    version: normalized.version,
    statistics: { ...normalized.statistics },
    minedBlocks: { ...normalized.minedBlocks },
    craftedItems: { ...normalized.craftedItems },
    acquiredItems: { ...normalized.acquiredItems },
    killedMobs: { ...normalized.killedMobs },
    flags: { ...normalized.flags },
    achievements: Object.fromEntries(Object.entries(normalized.achievements).map(([id, entry]) => [
      id,
      { unlockedAt: entry.unlockedAt },
    ])),
  };
}

export function getAchievementDefinitions() {
  return ACHIEVEMENT_DEFINITIONS.map((entry) => ({ ...entry }));
}

export function getAchievementDefinition(id) {
  const definition = ACHIEVEMENTS_BY_ID.get(id);
  return definition ? { ...definition } : null;
}

export function recordInventoryOpened(state, options = {}) {
  const progression = ensureProgressionState(state);
  progression.flags.inventoryOpened = true;
  return unlockAvailableAchievements(progression, options);
}

export function recordMinedBlock(state, blockId, amount = 1, options = {}) {
  const progression = ensureProgressionState(state);
  incrementStatistic(progression, StatisticId.BLOCKS_MINED, amount);
  incrementCountMap(progression.minedBlocks, blockId, amount);
  return unlockAvailableAchievements(progression, options);
}

export function recordCraftedItem(state, itemId, amount = 1, options = {}) {
  const progression = ensureProgressionState(state);
  const normalizedAmount = normalizeNonNegativeNumber(amount);
  incrementStatistic(progression, StatisticId.ITEMS_CRAFTED, normalizedAmount);
  incrementCountMap(progression.craftedItems, itemId, normalizedAmount);
  incrementStatistic(progression, StatisticId.ITEMS_ACQUIRED, normalizedAmount);
  incrementCountMap(progression.acquiredItems, itemId, normalizedAmount);
  return unlockAvailableAchievements(progression, options);
}

export function recordAcquiredItem(state, itemId, amount = 1, options = {}) {
  const progression = ensureProgressionState(state);
  const normalizedAmount = normalizeNonNegativeNumber(amount);
  incrementStatistic(progression, StatisticId.ITEMS_ACQUIRED, normalizedAmount);
  incrementCountMap(progression.acquiredItems, itemId, normalizedAmount);
  return unlockAvailableAchievements(progression, options);
}

export function recordKilledMob(state, {
  entityType = null,
  mobType = null,
  amount = 1,
} = {}, options = {}) {
  const progression = ensureProgressionState(state);
  const type = typeof entityType === "string" ? entityType : "mob";
  const mob = typeof mobType === "string" ? mobType : "unknown";
  incrementStatistic(progression, StatisticId.MOBS_KILLED, amount);
  incrementCountMap(progression.killedMobs, `${type}:${mob}`, amount);
  return unlockAvailableAchievements(progression, options);
}

export function recordDistanceTraveled(state, blocks, options = {}) {
  const progression = ensureProgressionState(state);
  incrementStatistic(progression, StatisticId.DISTANCE_TRAVELED, Math.max(0, Number(blocks) || 0));
  return unlockAvailableAchievements(progression, options);
}

export function recordDeath(state, amount = 1, options = {}) {
  const progression = ensureProgressionState(state);
  incrementStatistic(progression, StatisticId.DEATHS, amount);
  return unlockAvailableAchievements(progression, options);
}

export function recordJump(state, amount = 1, options = {}) {
  const progression = ensureProgressionState(state);
  incrementStatistic(progression, StatisticId.JUMPS, amount);
  return unlockAvailableAchievements(progression, options);
}

export function recordPlayTime(state, ticks, options = {}) {
  const progression = ensureProgressionState(state);
  incrementStatistic(progression, StatisticId.PLAY_TIME_TICKS, Math.max(0, Math.floor(Number(ticks) || 0)));
  return unlockAvailableAchievements(progression, options);
}

export function progressionSummary(state = {}) {
  const progression = createProgressionState(state);
  const unlocked = Object.keys(progression.achievements).length;
  return {
    statistics: { ...progression.statistics },
    minedBlocks: { ...progression.minedBlocks },
    craftedItems: { ...progression.craftedItems },
    acquiredItems: { ...progression.acquiredItems },
    killedMobs: { ...progression.killedMobs },
    achievementsUnlocked: unlocked,
    achievementsTotal: ACHIEVEMENT_DEFINITIONS.length,
    achievementGraph: buildAchievementGraph(progression),
    latestAchievement: latestAchievement(progression),
  };
}

function achievement(id, title, parentId, criteria) {
  return Object.freeze({
    id,
    title,
    parentId,
    criteria,
  });
}

function achievementBranch(id, title, achievementIds) {
  return Object.freeze({
    id,
    title,
    achievementIds: Object.freeze([...achievementIds]),
  });
}

function buildAchievementGraph(state) {
  return ACHIEVEMENT_GRAPH_BRANCHES.map((branch) => ({
    id: branch.id,
    title: branch.title,
    nodes: branch.achievementIds.map((id) => {
      const definition = ACHIEVEMENTS_BY_ID.get(id);
      const achievement = state.achievements[id] ?? null;
      return {
        id,
        title: definition?.title ?? id,
        parentId: definition?.parentId ?? null,
        unlocked: Boolean(achievement),
        unlockedAt: achievement?.unlockedAt ?? null,
      };
    }),
  }));
}

function normalizeStatistics(value = {}) {
  return {
    [StatisticId.BLOCKS_MINED]: normalizeNonNegativeNumber(value[StatisticId.BLOCKS_MINED]),
    [StatisticId.ITEMS_CRAFTED]: normalizeNonNegativeNumber(value[StatisticId.ITEMS_CRAFTED]),
    [StatisticId.ITEMS_ACQUIRED]: normalizeNonNegativeNumber(value[StatisticId.ITEMS_ACQUIRED]),
    [StatisticId.MOBS_KILLED]: normalizeNonNegativeNumber(value[StatisticId.MOBS_KILLED]),
    [StatisticId.DISTANCE_TRAVELED]: normalizeNonNegativeNumber(value[StatisticId.DISTANCE_TRAVELED]),
    [StatisticId.DEATHS]: normalizeNonNegativeNumber(value[StatisticId.DEATHS]),
    [StatisticId.JUMPS]: normalizeNonNegativeNumber(value[StatisticId.JUMPS]),
    [StatisticId.PLAY_TIME_TICKS]: normalizeNonNegativeNumber(value[StatisticId.PLAY_TIME_TICKS]),
  };
}

function normalizeCountMap(value = {}) {
  const out = {};
  for (const [key, count] of Object.entries(value || {})) {
    const normalized = normalizeNonNegativeNumber(count);
    if (normalized <= 0) continue;
    out[key] = normalized;
  }
  return out;
}

function normalizeFlags(value = {}) {
  return {
    inventoryOpened: Boolean(value.inventoryOpened),
  };
}

function normalizeAchievements(value = {}) {
  const out = {};
  for (const [id, entry] of Object.entries(value || {})) {
    if (!ACHIEVEMENTS_BY_ID.has(id)) continue;
    const unlockedAt = normalizeUnlockedAt(entry?.unlockedAt);
    out[id] = { unlockedAt };
  }
  return out;
}

function ensureProgressionState(state) {
  if (!state || typeof state !== "object") return createProgressionState();
  if (isProgressionStateReady(state)) return state;

  state.version = 2;
  state.statistics = normalizeStatistics(state.statistics);
  state.minedBlocks = normalizeCountMap(state.minedBlocks);
  state.craftedItems = normalizeCountMap(state.craftedItems);
  state.acquiredItems = normalizeCountMap(state.acquiredItems);
  state.killedMobs = normalizeCountMap(state.killedMobs);
  state.flags = normalizeFlags(state.flags);
  state.achievements = normalizeAchievements(state.achievements);
  return state;
}

function isProgressionStateReady(state) {
  return state.version === 2 &&
    state.statistics &&
    state.minedBlocks &&
    state.craftedItems &&
    state.acquiredItems &&
    state.killedMobs &&
    state.flags &&
    state.achievements;
}

function unlockAvailableAchievements(state, {
  now = Date.now(),
} = {}) {
  const unlocked = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const definition of ACHIEVEMENT_DEFINITIONS) {
      if (state.achievements[definition.id]) continue;
      if (definition.parentId && !state.achievements[definition.parentId]) continue;
      if (!definition.criteria(state)) continue;

      state.achievements[definition.id] = { unlockedAt: normalizeUnlockedAt(now) };
      unlocked.push({ id: definition.id, title: definition.title });
      changed = true;
    }
  }
  return unlocked;
}

function incrementStatistic(state, statisticId, amount) {
  const normalizedAmount = normalizeNonNegativeNumber(amount);
  if (normalizedAmount <= 0) return;
  state.statistics[statisticId] = normalizeNonNegativeNumber(state.statistics[statisticId]) + normalizedAmount;
}

function incrementCountMap(map, key, amount) {
  if (key == null) return;
  const normalizedAmount = normalizeNonNegativeNumber(amount);
  if (normalizedAmount <= 0) return;
  const normalizedKey = String(key);
  map[normalizedKey] = getCount(map, normalizedKey) + normalizedAmount;
}

function getCount(map, key) {
  return normalizeNonNegativeNumber(map?.[String(key)]);
}

function countMatchingKeys(map, predicate) {
  let count = 0;
  for (const [key, value] of Object.entries(map || {})) {
    const numberKey = Number(key);
    if (!predicate(Number.isFinite(numberKey) ? numberKey : key)) continue;
    count += normalizeNonNegativeNumber(value);
  }
  return count;
}

function latestAchievement(state) {
  let latest = null;
  for (const [id, entry] of Object.entries(state.achievements)) {
    const definition = ACHIEVEMENTS_BY_ID.get(id);
    if (!definition) continue;
    if (!latest || entry.unlockedAt > latest.unlockedAt) {
      latest = {
        id,
        title: definition.title,
        unlockedAt: entry.unlockedAt,
      };
    }
  }
  return latest;
}

function normalizeNonNegativeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function normalizeUnlockedAt(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : Date.now();
}
