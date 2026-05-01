import { BlockId, BlockMaterial, getBlock } from "./blocks.js";
import { ItemId, getItem } from "./items.js";
import { getEfficiencySpeedBonus } from "./enchantments.js";
import { normalizeItemStack } from "./inventory.js";

const BLOCK_DROP_ITEMS = Object.freeze({
  self: null,
  dirt: ItemId.DIRT,
  cobblestone: ItemId.COBBLESTONE,
  gravel: ItemId.GRAVEL,
  clay: ItemId.CLAY,
  oak_leaves: ItemId.OAK_LEAVES,
  dead_bush: ItemId.DEAD_BUSH,
  wheat_seeds: ItemId.WHEAT_SEEDS,
  wheat_crop: ItemId.WHEAT,
  snowball: null,
  coal_ore: ItemId.COAL,
  iron_ore: ItemId.IRON_ORE,
  gold_ore: ItemId.GOLD_ORE,
  redstone_ore: ItemId.REDSTONE_DUST,
  lapis_ore: ItemId.LAPIS_LAZULI,
  diamond_ore: ItemId.DIAMOND,
  emerald_ore: ItemId.EMERALD,
  redstone_wire: ItemId.REDSTONE_DUST,
  redstone_lamp: ItemId.REDSTONE_LAMP,
});

export function getMiningProfile(blockId, itemOrStack = null) {
  const block = getBlock(blockId);
  const stack = normalizeMiningStack(itemOrStack);
  const itemId = stack?.itemId ?? (Number.isInteger(itemOrStack) ? itemOrStack : null);
  const item = itemId == null ? null : getItem(itemId);
  const breakable = block.selectable &&
    !block.fluid &&
    Number.isFinite(block.hardness) &&
    block.hardness >= 0;
  const effectiveTool = Boolean(block.toolType && item?.toolClass === block.toolType);
  const harvestLevel = Number.isInteger(item?.harvestLevel) ? item.harvestLevel : 0;
  const requiresTool = requiresEffectiveTool(block);
  const harvestable = breakable &&
    block.dropTableId !== "none" &&
    (!requiresTool || (effectiveTool && harvestLevel >= block.harvestLevel));

  return {
    block,
    item,
    breakable,
    harvestable,
    effectiveTool,
    hardness: block.hardness,
    speedMultiplier: miningSpeedMultiplier(block, item, effectiveTool, stack),
    dropTableId: harvestable ? block.dropTableId : "none",
  };
}

export function canBreakBlock(blockId, itemOrStack = null) {
  return getMiningProfile(blockId, itemOrStack).breakable;
}

export function getBlockBreakSeconds(blockId, itemOrStack = null) {
  const profile = getMiningProfile(blockId, itemOrStack);
  if (!profile.breakable) return Infinity;
  if (profile.hardness === 0) return 0;

  const divisor = profile.harvestable ? 1.5 : 5;
  return profile.hardness * divisor / Math.max(0.0001, profile.speedMultiplier);
}

export function getBlockDrops(blockId, itemOrStack = null, options = {}) {
  const profile = getMiningProfile(blockId, itemOrStack);
  if (!profile.harvestable) return [];

  if (profile.dropTableId === "wheat_seeds") {
    return shouldDropWheatSeeds(options)
      ? [{ itemId: ItemId.WHEAT_SEEDS, count: 1 }]
      : [];
  }

  if (profile.dropTableId === "self") {
    return [{
      itemId: blockId,
      count: 1,
    }];
  }

  if (!Object.hasOwn(BLOCK_DROP_ITEMS, profile.dropTableId)) return [];
  const mappedItemId = BLOCK_DROP_ITEMS[profile.dropTableId];
  if (mappedItemId == null) return [];
  return [{
    itemId: mappedItemId,
    count: 1,
  }];
}

export function getBlockStateDrops(blockState, itemOrStack = null, options = {}) {
  if (blockState?.id === undefined) return [];
  if (blockState.id !== BlockId.WHEAT_CROP) return getBlockDrops(blockState.id, itemOrStack, options);

  const age = Math.max(0, Math.min(7, Number(blockState.metadata) || 0));
  const drops = [];
  if (age >= 7) drops.push({ itemId: ItemId.WHEAT, count: 1 });

  const seedCount = wheatCropSeedDropCount(age, options);
  if (seedCount > 0) drops.push({ itemId: ItemId.WHEAT_SEEDS, count: seedCount });
  return drops;
}

function shouldDropWheatSeeds({ random = Math.random } = {}) {
  const roll = Number(random());
  return Number.isFinite(roll) && roll < 0.125;
}

function wheatCropSeedDropCount(age, { random = Math.random, fortune = 0 } = {}) {
  const attempts = Math.max(0, 3 + Math.floor(Number(fortune) || 0));
  const chance = (Math.max(0, Math.min(7, age)) + 1) / 15;
  let count = 0;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const roll = Number(random());
    if (Number.isFinite(roll) && roll < chance) count += 1;
  }
  return count;
}

function requiresEffectiveTool(block) {
  return block.toolType === "pickaxe" || block.material === BlockMaterial.METAL;
}

export function getBlockExperienceDrop(blockId, itemOrStack = null) {
  const profile = getMiningProfile(blockId, itemOrStack);
  if (!profile.harvestable) return 0;
  switch (blockId) {
    case BlockId.COAL_ORE:
    case BlockId.REDSTONE_ORE:
    case BlockId.LAPIS_ORE:
    case BlockId.DIAMOND_ORE:
    case BlockId.EMERALD_ORE:
      return 3;
    default:
      return 0;
  }
}

function miningSpeedMultiplier(block, item, effectiveTool, stack) {
  if (!block.selectable || block.fluid || !Number.isFinite(block.hardness)) return 0;
  if (block.hardness === 0) return Number.POSITIVE_INFINITY;
  if (!effectiveTool) return 1;

  return Math.max(1, (item.toolSpeed ?? 1) + getEfficiencySpeedBonus(stack, effectiveTool));
}

function normalizeMiningStack(itemOrStack) {
  if (typeof itemOrStack !== "object" || itemOrStack == null) return null;
  return normalizeItemStack(itemOrStack);
}
