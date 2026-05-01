import {
  canStacksMerge,
  createItemStack,
  mergeItemStacks,
  normalizeItemStack,
  serializeItemStack,
  splitItemStack,
} from "./inventory.js";
import { ItemId } from "./items.js";

export const PotionEffectId = Object.freeze({
  SPEED: "speed",
});

export const PotionMetadata = Object.freeze({
  WATER: 0,
  AWKWARD: 16,
  SWIFTNESS: 8194,
});

export const BREWING_STAND_BOTTLE_SLOT_COUNT = 3;
export const BREWING_STAND_BREW_TIME_TOTAL = 400;

const BREWING_RECIPES = Object.freeze([
  Object.freeze({
    inputMetadata: PotionMetadata.WATER,
    ingredientItemId: ItemId.NETHER_WART,
    outputMetadata: PotionMetadata.AWKWARD,
  }),
  Object.freeze({
    inputMetadata: PotionMetadata.AWKWARD,
    ingredientItemId: ItemId.SUGAR,
    outputMetadata: PotionMetadata.SWIFTNESS,
  }),
]);

export function createPotionStack(metadata = PotionMetadata.WATER, count = 1) {
  return createItemStack(ItemId.POTION, count, { metadata });
}

export function getPotionEffect(stackOrItemId, metadata = 0) {
  const stack = typeof stackOrItemId === "number"
    ? { itemId: stackOrItemId, metadata }
    : normalizeItemStack(stackOrItemId);
  if (stack?.itemId !== ItemId.POTION) return null;

  if ((stack.metadata ?? 0) === PotionMetadata.SWIFTNESS) {
    return {
      id: PotionEffectId.SPEED,
      durationTicks: 3600,
      amplifier: 0,
    };
  }
  return null;
}

export function getPotionName(metadata = 0) {
  switch (metadata) {
    case PotionMetadata.WATER:
      return "Water Bottle";
    case PotionMetadata.AWKWARD:
      return "Awkward Potion";
    case PotionMetadata.SWIFTNESS:
      return "Potion of Swiftness";
    default:
      return "Potion";
  }
}

export function createBrewingStandData(data = {}) {
  const sourceBottles = Array.isArray(data?.bottles) ? data.bottles : [];
  const bottles = new Array(BREWING_STAND_BOTTLE_SLOT_COUNT).fill(null);
  for (let index = 0; index < BREWING_STAND_BOTTLE_SLOT_COUNT; index += 1) {
    bottles[index] = normalizeBrewingBottle(sourceBottles[index]);
  }

  return {
    bottles,
    ingredient: normalizeBrewingIngredient(data.ingredient),
    brewTime: normalizeProgress(data.brewTime),
    brewTimeTotal: normalizeProgress(data.brewTimeTotal) || BREWING_STAND_BREW_TIME_TOTAL,
  };
}

export function saveBrewingStandData(data = {}) {
  const normalized = createBrewingStandData(data);
  return {
    bottles: normalized.bottles.map((stack) => serializeItemStack(stack)),
    ingredient: serializeItemStack(normalized.ingredient),
    brewTime: normalized.brewTime,
    brewTimeTotal: normalized.brewTimeTotal,
  };
}

export function tickBrewingStandData(data) {
  const stand = createBrewingStandData(data);
  let changed = false;

  if (canBrew(stand)) {
    stand.brewTime += 1;
    changed = true;
    if (stand.brewTime >= stand.brewTimeTotal) {
      brewOneBatch(stand);
      stand.brewTime = 0;
    }
  } else if (stand.brewTime !== 0) {
    stand.brewTime = 0;
    changed = true;
  }

  Object.assign(data, stand);
  return changed;
}

export function getBrewingRecipe(bottleStack, ingredientStack) {
  const bottle = normalizeBrewingBottle(bottleStack);
  const ingredient = normalizeBrewingIngredient(ingredientStack);
  if (!bottle || !ingredient) return null;

  const recipe = BREWING_RECIPES.find((entry) => (
    entry.inputMetadata === bottle.metadata &&
    entry.ingredientItemId === ingredient.itemId
  ));
  if (!recipe) return null;

  return {
    ingredientItemId: recipe.ingredientItemId,
    inputMetadata: recipe.inputMetadata,
    output: createPotionStack(recipe.outputMetadata),
  };
}

export function isBrewingIngredient(stack) {
  const normalized = normalizeItemStack(stack);
  if (!normalized) return false;
  return BREWING_RECIPES.some((recipe) => recipe.ingredientItemId === normalized.itemId);
}

export function canBrew(data) {
  const stand = createBrewingStandData(data);
  return stand.bottles.some((bottle) => Boolean(getBrewingRecipe(bottle, stand.ingredient)));
}

function brewOneBatch(data) {
  let brewed = false;
  for (let index = 0; index < data.bottles.length; index += 1) {
    const recipe = getBrewingRecipe(data.bottles[index], data.ingredient);
    if (!recipe) continue;

    const output = recipe.output;
    if (data.bottles[index] && !canStacksMerge(data.bottles[index], output)) {
      data.bottles[index] = output;
      brewed = true;
    } else if (!data.bottles[index]) {
      data.bottles[index] = output;
      brewed = true;
    } else {
      const merged = mergeItemStacks(data.bottles[index], output);
      if (merged.remainder) continue;
      data.bottles[index] = merged.target;
      brewed = true;
    }
  }

  if (brewed) data.ingredient = splitItemStack(data.ingredient, 1).source;
  return brewed;
}

function normalizeBrewingBottle(stack) {
  const normalized = normalizeItemStack(stack);
  if (!normalized || normalized.itemId !== ItemId.POTION) return null;
  return { ...normalized, count: 1 };
}

function normalizeBrewingIngredient(stack) {
  const normalized = normalizeItemStack(stack);
  if (!normalized || !isBrewingIngredient(normalized)) return null;
  return normalized;
}

function normalizeProgress(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}
