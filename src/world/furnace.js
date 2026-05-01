import {
  canStacksMerge,
  createItemStack,
  mergeItemStacks,
  normalizeItemStack,
  splitItemStack,
} from "./inventory.js";
import { ItemId, getItem } from "./items.js";

export const FURNACE_COOK_TIME_TOTAL = 200;

const FURNACE_RECIPES = Object.freeze({
  [ItemId.IRON_ORE]: ItemId.IRON_INGOT,
  [ItemId.GOLD_ORE]: ItemId.GOLD_INGOT,
  [ItemId.SAND]: ItemId.GLASS,
  [ItemId.OAK_LOG]: ItemId.CHARCOAL,
  [ItemId.ACACIA_LOG]: ItemId.CHARCOAL,
  [ItemId.DARK_OAK_LOG]: ItemId.CHARCOAL,
  [ItemId.BIRCH_LOG]: ItemId.CHARCOAL,
  [ItemId.SPRUCE_LOG]: ItemId.CHARCOAL,
  [ItemId.JUNGLE_LOG]: ItemId.CHARCOAL,
  [ItemId.RAW_BEEF]: ItemId.COOKED_BEEF,
  [ItemId.RAW_PORKCHOP]: ItemId.COOKED_PORKCHOP,
  [ItemId.RAW_CHICKEN]: ItemId.COOKED_CHICKEN,
  [ItemId.RAW_FISH]: ItemId.COOKED_FISH,
  [ItemId.RAW_SALMON]: ItemId.COOKED_SALMON,
  [ItemId.POTATO]: ItemId.BAKED_POTATO,
});

export function createFurnaceData(data = {}) {
  return {
    input: normalizeItemStack(data.input),
    fuel: normalizeItemStack(data.fuel),
    output: normalizeItemStack(data.output),
    burnTime: normalizeProgress(data.burnTime),
    burnTimeTotal: normalizeProgress(data.burnTimeTotal),
    cookTime: normalizeProgress(data.cookTime),
    cookTimeTotal: normalizeProgress(data.cookTimeTotal) || FURNACE_COOK_TIME_TOTAL,
  };
}

export function saveFurnaceData(data = {}) {
  const normalized = createFurnaceData(data);
  return {
    input: normalized.input,
    fuel: normalized.fuel,
    output: normalized.output,
    burnTime: normalized.burnTime,
    burnTimeTotal: normalized.burnTimeTotal,
    cookTime: normalized.cookTime,
    cookTimeTotal: normalized.cookTimeTotal,
  };
}

export function tickFurnaceData(data) {
  const furnace = createFurnaceData(data);
  let changed = false;

  if (furnace.burnTime > 0) {
    furnace.burnTime -= 1;
    changed = true;
  }

  if (canSmelt(furnace)) {
    if (furnace.burnTime <= 0) {
      const burnTime = getFuelBurnTime(furnace.fuel);
      if (burnTime > 0) {
        furnace.burnTime = burnTime;
        furnace.burnTimeTotal = burnTime;
        furnace.fuel = splitItemStack(furnace.fuel, 1).source;
        changed = true;
      }
    }

    if (furnace.burnTime > 0) {
      furnace.cookTime += 1;
      changed = true;
      if (furnace.cookTime >= furnace.cookTimeTotal) {
        smeltOne(furnace);
        furnace.cookTime = 0;
      }
    } else if (furnace.cookTime !== 0) {
      furnace.cookTime = 0;
      changed = true;
    }
  } else if (furnace.cookTime !== 0) {
    furnace.cookTime = 0;
    changed = true;
  }

  Object.assign(data, furnace);
  return changed;
}

export function getFurnaceRecipe(inputStack) {
  const input = normalizeItemStack(inputStack);
  if (!input) return null;
  const outputItemId = FURNACE_RECIPES[input.itemId];
  if (!outputItemId) return null;

  return {
    inputItemId: input.itemId,
    output: createItemStack(outputItemId, 1),
  };
}

export function getFuelBurnTime(stack) {
  const fuel = normalizeItemStack(stack);
  if (!fuel) return 0;
  return Math.max(0, getItem(fuel.itemId).burnTime ?? 0);
}

export function isFurnaceFuel(stack) {
  return getFuelBurnTime(stack) > 0;
}

export function canSmelt(data) {
  const recipe = getFurnaceRecipe(data.input);
  if (!recipe) return false;
  if (!data.output) return true;
  if (!canStacksMerge(data.output, recipe.output)) return false;
  return mergeItemStacks(data.output, recipe.output).remainder == null;
}

function smeltOne(data) {
  const recipe = getFurnaceRecipe(data.input);
  if (!recipe || !canSmelt(data)) return false;

  data.output = data.output
    ? mergeItemStacks(data.output, recipe.output).target
    : recipe.output;
  data.input = splitItemStack(data.input, 1).source;
  return true;
}

function normalizeProgress(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}
