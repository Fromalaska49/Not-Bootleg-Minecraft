import { BlockMaterial, getBlock } from "./blocks.js";
import {
  ITEMS,
  ItemUseAction,
  getPlaceBlockId,
  isPlaceableItem,
} from "./items.js";
import {
  HOTBAR_SLOT_COUNT,
  createFullItemStack,
} from "./inventory.js";

export const CreativeCategory = Object.freeze({
  BUILDING: "building",
  DECORATION: "decoration",
  NATURAL: "natural",
  FLUIDS: "fluids",
  MATERIALS: "materials",
  TOOLS: "tools",
  FOOD: "food",
  COMBAT: "combat",
});

const CATEGORY_LABELS = Object.freeze({
  [CreativeCategory.BUILDING]: "Building",
  [CreativeCategory.DECORATION]: "Decoration",
  [CreativeCategory.NATURAL]: "Natural",
  [CreativeCategory.FLUIDS]: "Fluids",
  [CreativeCategory.MATERIALS]: "Materials",
  [CreativeCategory.TOOLS]: "Tools",
  [CreativeCategory.FOOD]: "Food",
  [CreativeCategory.COMBAT]: "Combat",
});

const CATEGORY_ORDER = Object.freeze([
  CreativeCategory.BUILDING,
  CreativeCategory.DECORATION,
  CreativeCategory.NATURAL,
  CreativeCategory.FLUIDS,
  CreativeCategory.MATERIALS,
  CreativeCategory.TOOLS,
  CreativeCategory.FOOD,
  CreativeCategory.COMBAT,
]);

export function getCreativeInventoryCategories() {
  const categories = new Map(CATEGORY_ORDER.map((key) => [key, {
    key,
    label: CATEGORY_LABELS[key],
    itemIds: [],
  }]));

  for (const item of ITEMS.filter(Boolean)) {
    if (item.maxStack <= 0) continue;
    const categoryKey = creativeCategoryForItem(item);
    if (!categoryKey) continue;
    categories.get(categoryKey)?.itemIds.push(item.id);
  }

  return [...categories.values()].filter((category) => category.itemIds.length > 0);
}

export function getCreativeStack(itemId) {
  return createFullItemStack(itemId);
}

export function getPickBlockItemId(blockId) {
  if (blockId == null || blockId <= 0) return null;
  return getPlaceBlockId(blockId) === blockId ? blockId : null;
}

export function pickBlockIntoHotbar(inventory, blockId, selectedSlot, { creative = false } = {}) {
  const itemId = getPickBlockItemId(blockId);
  if (itemId == null) return null;

  const existingSlot = findHotbarItem(inventory, itemId);
  if (existingSlot != null) {
    return {
      selectedSlot: existingSlot,
      inserted: false,
      itemId,
    };
  }

  if (!creative) return null;

  const targetSlot = normalizeHotbarSelection(selectedSlot);
  const stack = getCreativeStack(itemId);
  if (!stack || !inventory.setHotbarStack(targetSlot, stack)) return null;

  return {
    selectedSlot: targetSlot,
    inserted: true,
    itemId,
  };
}

function creativeCategoryForItem(item) {
  if (isPlaceableItem(item.id)) return creativeCategoryForBlock(getBlock(item.placeBlockId));

  switch (item.useAction) {
    case ItemUseAction.TOOL:
      return CreativeCategory.TOOLS;
    case ItemUseAction.BUCKET:
      return CreativeCategory.FLUIDS;
    case ItemUseAction.WEAPON:
    case ItemUseAction.BOW:
    case ItemUseAction.ARMOR:
      return CreativeCategory.COMBAT;
    case ItemUseAction.EAT:
      return CreativeCategory.FOOD;
    default:
      return CreativeCategory.MATERIALS;
  }
}

function creativeCategoryForBlock(block) {
  switch (block.material) {
    case BlockMaterial.FLUID:
      return CreativeCategory.FLUIDS;
    case BlockMaterial.PLANT:
    case BlockMaterial.LEAVES:
    case BlockMaterial.WOOD:
    case BlockMaterial.DIRT:
    case BlockMaterial.SAND:
    case BlockMaterial.SNOW:
    case BlockMaterial.ICE:
      return CreativeCategory.NATURAL;
    case BlockMaterial.GLASS:
    case BlockMaterial.CLOTH:
    case BlockMaterial.CLAY:
      return CreativeCategory.DECORATION;
    default:
      return CreativeCategory.BUILDING;
  }
}

function findHotbarItem(inventory, itemId) {
  for (let index = 0; index < HOTBAR_SLOT_COUNT; index += 1) {
    const stack = inventory.getHotbarStack(index);
    if (stack?.itemId === itemId) return index;
  }
  return null;
}

function normalizeHotbarSelection(value) {
  if (!Number.isInteger(value)) return 0;
  return Math.max(0, Math.min(HOTBAR_SLOT_COUNT - 1, value));
}
