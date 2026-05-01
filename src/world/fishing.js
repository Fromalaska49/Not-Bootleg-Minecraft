import { hash2 } from "./noise.js";
import { EnchantmentId, getEnchantmentLevel } from "./enchantments.js";
import { createItemStack, normalizeItemStack } from "./inventory.js";
import { ItemId } from "./items.js";

export const FishingLootClass = Object.freeze({
  FISH: "fish",
  JUNK: "junk",
  TREASURE: "treasure",
});

export const FISHING_CATCH_WINDOW_TICKS = 80;
export const FISHING_MIN_WAIT_TICKS = 100;
export const FISHING_MAX_WAIT_TICKS = 600;
const FISHING_LURE_WAIT_REDUCTION_TICKS = 80;

const FISHING_FISH_LOOT = Object.freeze([
  Object.freeze({ itemId: ItemId.RAW_FISH, weight: 60 }),
  Object.freeze({ itemId: ItemId.RAW_SALMON, weight: 25 }),
  Object.freeze({ itemId: ItemId.CLOWNFISH, weight: 2 }),
  Object.freeze({ itemId: ItemId.PUFFERFISH, weight: 13 }),
]);

const FISHING_JUNK_LOOT = Object.freeze([
  Object.freeze({ itemId: ItemId.STICK, weight: 10 }),
  Object.freeze({ itemId: ItemId.STRING, weight: 10 }),
  Object.freeze({ itemId: ItemId.BONE, weight: 10 }),
  Object.freeze({ itemId: ItemId.LEATHER, weight: 10 }),
]);

const FISHING_TREASURE_LOOT = Object.freeze([
  Object.freeze({ itemId: ItemId.SADDLE, weight: 6 }),
  Object.freeze({ itemId: ItemId.NAME_TAG, weight: 6 }),
  Object.freeze({ itemId: ItemId.ENCHANTED_BOOK, weight: 3, enchantments: [{ id: EnchantmentId.UNBREAKING, level: 1 }] }),
  Object.freeze({ itemId: ItemId.BOW, weight: 3 }),
  Object.freeze({ itemId: ItemId.FISHING_ROD, weight: 3 }),
]);

export function getFishingRodLureLevel(stack) {
  return getEnchantmentLevel(normalizeItemStack(stack), EnchantmentId.LURE);
}

export function getFishingRodLuckLevel(stack) {
  return getEnchantmentLevel(normalizeItemStack(stack), EnchantmentId.LUCK_OF_THE_SEA);
}

export function nextFishingWaitTicks({
  seed = 0,
  x = 0,
  z = 0,
  ageTicks = 0,
  lure = 0,
} = {}) {
  const lureLevel = Math.max(0, Math.floor(Number(lure) || 0));
  const minWait = Math.max(20, FISHING_MIN_WAIT_TICKS - lureLevel * FISHING_LURE_WAIT_REDUCTION_TICKS);
  const maxWait = Math.max(minWait, FISHING_MAX_WAIT_TICKS - lureLevel * FISHING_LURE_WAIT_REDUCTION_TICKS);
  const roll = hash2(
    Math.floor(x * 16) + Math.floor(ageTicks),
    Math.floor(z * 16) - Math.floor(ageTicks),
    seed + 9101 + lureLevel * 101,
  );
  return minWait + Math.floor(roll * (maxWait - minWait + 1));
}

export function rollFishingLoot({
  seed = 0,
  x = 0,
  z = 0,
  ageTicks = 0,
  luck = 0,
  roll = null,
} = {}) {
  const luckLevel = Math.max(0, Math.floor(Number(luck) || 0));
  const classRoll = Number.isFinite(roll)
    ? Math.max(0, Math.min(0.999999, roll))
    : hash2(
      Math.floor(x * 17) + Math.floor(ageTicks),
      Math.floor(z * 17) - Math.floor(ageTicks),
      seed + 9201 + luckLevel * 137,
    );
  const lootClass = selectFishingLootClass(classRoll, luckLevel);
  const table = fishingLootTable(lootClass);
  const itemRoll = hash2(
    Math.floor(x * 31) + Math.floor(ageTicks),
    Math.floor(z * 31) + table.length,
    seed + 9301 + luckLevel * 151,
  );
  const entry = selectWeightedEntry(table, itemRoll);
  const stack = createItemStack(entry.itemId, 1, {
    damage: entry.damage ?? 0,
    enchantments: entry.enchantments ?? [],
  });
  return {
    class: lootClass,
    stack,
  };
}

export function selectFishingLootClass(roll, luck = 0) {
  const luckLevel = Math.max(0, Math.floor(Number(luck) || 0));
  const treasureChance = Math.min(0.12, 0.05 + luckLevel * 0.015);
  const junkChance = Math.max(0.02, 0.10 - luckLevel * 0.025);
  const value = Math.max(0, Math.min(0.999999, Number(roll) || 0));
  if (value < treasureChance) return FishingLootClass.TREASURE;
  if (value < treasureChance + junkChance) return FishingLootClass.JUNK;
  return FishingLootClass.FISH;
}

function fishingLootTable(lootClass) {
  switch (lootClass) {
    case FishingLootClass.TREASURE:
      return FISHING_TREASURE_LOOT;
    case FishingLootClass.JUNK:
      return FISHING_JUNK_LOOT;
    case FishingLootClass.FISH:
    default:
      return FISHING_FISH_LOOT;
  }
}

function selectWeightedEntry(table, roll) {
  const total = table.reduce((sum, entry) => sum + Math.max(0, entry.weight ?? 0), 0);
  let target = Math.max(0, Math.min(0.999999, roll)) * total;
  for (const entry of table) {
    target -= Math.max(0, entry.weight ?? 0);
    if (target <= 0) return entry;
  }
  return table[table.length - 1];
}
