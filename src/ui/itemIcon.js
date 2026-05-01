import { BlockId, getBlock } from "../world/blocks.js";
import { normalizeItemStack } from "../world/inventory.js";
import { ItemId, getItem, getItemSwatch } from "../world/items.js";

const IRON_COLOR = "#d8d8d8";
const GOLD_COLOR = "#f0c34a";
const DIAMOND_COLOR = "#55d6d6";
const STONE_COLOR = "#7a7a7a";
const WOOD_COLOR = "#9a6a3c";
const LEATHER_COLOR = "#8b5a2b";
const STRING_COLOR = "#d8d8d8";
const REDSTONE_COLOR = "#b4282f";
const LAPIS_COLOR = "#2c4fb3";
const EMERALD_COLOR = "#31b35e";
const COAL_COLOR = "#2c2c2c";

const TOOL_ICON_SPECS = new Map([
  [ItemId.WOODEN_PICKAXE, ["pickaxe", WOOD_COLOR]],
  [ItemId.STONE_PICKAXE, ["pickaxe", STONE_COLOR]],
  [ItemId.IRON_PICKAXE, ["pickaxe", IRON_COLOR]],
  [ItemId.DIAMOND_PICKAXE, ["pickaxe", DIAMOND_COLOR]],
  [ItemId.GOLDEN_PICKAXE, ["pickaxe", GOLD_COLOR]],
  [ItemId.WOODEN_AXE, ["axe", WOOD_COLOR]],
  [ItemId.STONE_AXE, ["axe", STONE_COLOR]],
  [ItemId.IRON_AXE, ["axe", IRON_COLOR]],
  [ItemId.DIAMOND_AXE, ["axe", DIAMOND_COLOR]],
  [ItemId.GOLDEN_AXE, ["axe", GOLD_COLOR]],
  [ItemId.WOODEN_SHOVEL, ["shovel", WOOD_COLOR]],
  [ItemId.STONE_SHOVEL, ["shovel", STONE_COLOR]],
  [ItemId.IRON_SHOVEL, ["shovel", IRON_COLOR]],
  [ItemId.DIAMOND_SHOVEL, ["shovel", DIAMOND_COLOR]],
  [ItemId.GOLDEN_SHOVEL, ["shovel", GOLD_COLOR]],
  [ItemId.WOODEN_HOE, ["hoe", WOOD_COLOR]],
  [ItemId.STONE_HOE, ["hoe", STONE_COLOR]],
  [ItemId.IRON_HOE, ["hoe", IRON_COLOR]],
  [ItemId.DIAMOND_HOE, ["hoe", DIAMOND_COLOR]],
  [ItemId.GOLDEN_HOE, ["hoe", GOLD_COLOR]],
  [ItemId.WOODEN_SWORD, ["sword", WOOD_COLOR]],
  [ItemId.STONE_SWORD, ["sword", STONE_COLOR]],
  [ItemId.IRON_SWORD, ["sword", IRON_COLOR]],
  [ItemId.DIAMOND_SWORD, ["sword", DIAMOND_COLOR]],
  [ItemId.GOLDEN_SWORD, ["sword", GOLD_COLOR]],
]);

const ARMOR_ICON_SPECS = new Map([
  [ItemId.LEATHER_HELMET, ["helmet", LEATHER_COLOR]],
  [ItemId.LEATHER_CHESTPLATE, ["chestplate", LEATHER_COLOR]],
  [ItemId.LEATHER_LEGGINGS, ["leggings", LEATHER_COLOR]],
  [ItemId.LEATHER_BOOTS, ["boots", LEATHER_COLOR]],
  [ItemId.IRON_HELMET, ["helmet", IRON_COLOR]],
  [ItemId.IRON_CHESTPLATE, ["chestplate", IRON_COLOR]],
  [ItemId.IRON_LEGGINGS, ["leggings", IRON_COLOR]],
  [ItemId.IRON_BOOTS, ["boots", IRON_COLOR]],
  [ItemId.DIAMOND_HELMET, ["helmet", DIAMOND_COLOR]],
  [ItemId.DIAMOND_CHESTPLATE, ["chestplate", DIAMOND_COLOR]],
  [ItemId.DIAMOND_LEGGINGS, ["leggings", DIAMOND_COLOR]],
  [ItemId.DIAMOND_BOOTS, ["boots", DIAMOND_COLOR]],
  [ItemId.GOLDEN_HELMET, ["helmet", GOLD_COLOR]],
  [ItemId.GOLDEN_CHESTPLATE, ["chestplate", GOLD_COLOR]],
  [ItemId.GOLDEN_LEGGINGS, ["leggings", GOLD_COLOR]],
  [ItemId.GOLDEN_BOOTS, ["boots", GOLD_COLOR]],
]);

const SIMPLE_ITEM_ICON_SPECS = new Map([
  [ItemId.STICK, ["stick", WOOD_COLOR, "#5f391f"]],
  [ItemId.COAL, ["lump", COAL_COLOR, "#111111"]],
  [ItemId.CHARCOAL, ["lump", "#3d352f", "#1e1a16"]],
  [ItemId.IRON_INGOT, ["ingot", IRON_COLOR, "#8f9699"]],
  [ItemId.GOLD_INGOT, ["ingot", GOLD_COLOR, "#a87918"]],
  [ItemId.GOLD_NUGGET, ["nugget", GOLD_COLOR, "#a87918"]],
  [ItemId.DIAMOND, ["gem", DIAMOND_COLOR, "#2b9b9b"]],
  [ItemId.EMERALD, ["gem", EMERALD_COLOR, "#16723b"]],
  [ItemId.LAPIS_LAZULI, ["dye", LAPIS_COLOR, "#172c73"]],
  [ItemId.REDSTONE_DUST, ["dust", REDSTONE_COLOR, "#65131a"]],
  [ItemId.SUGAR, ["dust", "#f7f7ef", "#cfcfc6"]],
  [ItemId.BLAZE_ROD, ["stick", "#d99625", "#8f5412"]],
  [ItemId.NETHER_WART, ["lump", "#7d1d29", "#3f0c14"]],
  [ItemId.WHEAT, ["wheat", "#d2b34c", "#8d6d20"]],
  [ItemId.WHEAT_SEEDS, ["seeds", "#8aa84f", "#526a2c"]],
  [ItemId.APPLE, ["apple", "#b73535", "#5f9138"]],
  [ItemId.GOLDEN_APPLE, ["apple", GOLD_COLOR, "#e5e533"]],
  [ItemId.BREAD, ["bread", "#c78b3f", "#8a5527"]],
  [ItemId.MELON_SLICE, ["melon", "#d86161", "#2f8f3a"]],
  [ItemId.CARROT, ["carrot", "#e1782e", "#3f8f34"]],
  [ItemId.POTATO, ["lump", "#b89a54", "#6f5a2c"]],
  [ItemId.BAKED_POTATO, ["lump", "#c28a48", "#6a3f20"]],
  [ItemId.PUMPKIN_PIE, ["pie", "#d2863d", "#7d4a1f"]],
  [ItemId.COOKIE, ["cookie", "#9b6a3c", "#4d2f1f"]],
  [ItemId.EGG, ["lump", "#f7f1d7", "#c5b990"]],
  [ItemId.ROTTEN_FLESH, ["rotten_flesh", "#7b4a36", "#3d5f25"]],
  [ItemId.ENDER_PEARL, ["pearl", "#2aa38f", "#0f4f52"]],
  [ItemId.SLIMEBALL, ["slimeball", "#78c86f", "#3f8f34"]],
  [ItemId.SPIDER_EYE, ["spider_eye", "#7a1f32", "#2a1022"]],
  [ItemId.RAW_BEEF, ["meat", "#b54b45", "#6f2826"]],
  [ItemId.COOKED_BEEF, ["meat", "#7a3f2a", "#3b2119"]],
  [ItemId.RAW_PORKCHOP, ["meat", "#d47b74", "#8b3e44"]],
  [ItemId.COOKED_PORKCHOP, ["meat", "#b36a42", "#6f3924"]],
  [ItemId.RAW_CHICKEN, ["meat", "#d8b7a3", "#936d60"]],
  [ItemId.COOKED_CHICKEN, ["meat", "#d59b62", "#93602d"]],
  [ItemId.LEATHER, ["hide", LEATHER_COLOR, "#4c2d19"]],
  [ItemId.FEATHER, ["feather", "#e8e5d7", "#a8a088"]],
  [ItemId.BONE, ["bone", "#e6e0c8", "#9d977f"]],
  [ItemId.GUNPOWDER, ["dust", "#4d4d4d", "#242424"]],
  [ItemId.STRING, ["string", STRING_COLOR, "#8d8d8d"]],
  [ItemId.FLINT, ["flint", "#454545", "#202020"]],
  [ItemId.FLINT_AND_STEEL, ["flint_steel", "#9a9a9a", "#353535"]],
  [ItemId.SHEARS, ["shears", "#c6c6c6", "#777777"]],
  [ItemId.COMPASS, ["compass", "#b4282f", IRON_COLOR]],
  [ItemId.CLOCK, ["clock", GOLD_COLOR, "#5a4217"]],
  [ItemId.MINECART, ["cart", "#777777", "#303030"]],
  [ItemId.BUCKET, ["bucket", "#b8bec4", "#5f666d"]],
  [ItemId.WATER_BUCKET, ["bucket", "#3f7dbf", "#5f666d"]],
  [ItemId.LAVA_BUCKET, ["bucket", "#e45b21", "#5f666d"]],
  [ItemId.PAPER, ["paper", "#f3f0dc", "#b9b28f"]],
  [ItemId.BOOK, ["book", "#7a4b2e", "#d8c28a"]],
  [ItemId.GLASS_BOTTLE, ["bottle", "#bce8f2", "#5f8fa0"]],
  [ItemId.RAW_FISH, ["fish", "#6d9db4", "#385f72"]],
  [ItemId.RAW_SALMON, ["fish", "#d77b5f", "#8a3c32"]],
  [ItemId.CLOWNFISH, ["fish", "#f0a13a", "#9a5418"]],
  [ItemId.PUFFERFISH, ["fish", "#b6a452", "#75642a"]],
  [ItemId.COOKED_FISH, ["fish", "#c49a68", "#7a5a33"]],
  [ItemId.COOKED_SALMON, ["fish", "#d9906a", "#8a4a2f"]],
  [ItemId.BOW, ["bow", WOOD_COLOR, STRING_COLOR]],
  [ItemId.ARROW, ["arrow", "#c9c9b8", "#454545"]],
  [ItemId.FISHING_ROD, ["rod", WOOD_COLOR, STRING_COLOR]],
  [ItemId.SADDLE, ["saddle", "#8b4f2d", "#3b2118"]],
  [ItemId.NAME_TAG, ["tag", "#d7c895", "#7a704e"]],
  [ItemId.MUSIC_DISC_13, ["disc", "#222222", "#d7d2a0"]],
  [ItemId.MUSIC_DISC_CAT, ["disc", "#222222", "#3b9b55"]],
  [ItemId.IRON_HORSE_ARMOR, ["horse_armor", IRON_COLOR, "#777777"]],
  [ItemId.GOLDEN_HORSE_ARMOR, ["horse_armor", GOLD_COLOR, "#8b6418"]],
  [ItemId.DIAMOND_HORSE_ARMOR, ["horse_armor", DIAMOND_COLOR, "#2b9b9b"]],
  [ItemId.ENCHANTED_BOOK, ["book", "#8d5a3b", "#b970ff"]],
]);

const BLOCK_ITEM_ICON_SPECS = new Map([
  [BlockId.TORCH, ["torch", "#f2c15d", "#6a3f1d"]],
  [BlockId.REDSTONE_TORCH, ["torch", REDSTONE_COLOR, "#6a3f1d"]],
  [BlockId.OAK_DOOR, ["door", WOOD_COLOR, "#5f391f"]],
  [BlockId.IRON_DOOR, ["door", IRON_COLOR, "#7f868a"]],
  [BlockId.RAIL, ["rail", IRON_COLOR, WOOD_COLOR]],
  [BlockId.DETECTOR_RAIL, ["rail", IRON_COLOR, REDSTONE_COLOR]],
  [BlockId.ACTIVATOR_RAIL, ["rail", IRON_COLOR, "#8a3d20"]],
  [BlockId.POWERED_RAIL, ["rail", GOLD_COLOR, REDSTONE_COLOR]],
  [BlockId.STONE_BUTTON, ["button", STONE_COLOR, "#3f3f3f"]],
  [BlockId.STONE_PRESSURE_PLATE, ["plate", STONE_COLOR, "#4d4d4d"]],
  [BlockId.HEAVY_WEIGHTED_PRESSURE_PLATE, ["plate", IRON_COLOR, "#7f868a"]],
  [BlockId.LIGHT_WEIGHTED_PRESSURE_PLATE, ["plate", GOLD_COLOR, "#a87918"]],
  [BlockId.LEVER, ["lever", WOOD_COLOR, STONE_COLOR]],
  [BlockId.IRON_BARS, ["bars", IRON_COLOR, "#777777"]],
  [BlockId.CAULDRON, ["cauldron", "#777777", "#303030"]],
  [BlockId.HOPPER, ["hopper", "#777777", "#303030"]],
  [BlockId.ANVIL, ["anvil", "#5f5f5f", "#222222"]],
  [BlockId.TRIPWIRE_HOOK, ["hook", IRON_COLOR, WOOD_COLOR]],
  [BlockId.CHEST, ["chest", "#9a6a3c", "#4a2c18"]],
  [BlockId.FURNACE, ["furnace", STONE_COLOR, "#2c2c2c"]],
  [BlockId.CRAFTING_TABLE, ["workbench", "#b5844a", "#5f391f"]],
  [BlockId.ENCHANTING_TABLE, ["enchanting_table", "#1b1426", "#6e3fa0"]],
  [BlockId.BREWING_STAND, ["brewing_stand", "#b6a16c", "#5f4d2a"]],
  [BlockId.CACTUS, ["cactus", "#3f8d3f", "#1f5f2a"]],
  [BlockId.SUGAR_CANE, ["reed", "#8fcf69", "#2f7a3b"]],
  [BlockId.OAK_SAPLING, ["sapling", "#5f9c3b", "#5f391f"]],
  [BlockId.POPPY, ["flower", "#c33232", "#3f7f3e"]],
  [BlockId.DANDELION, ["flower", "#e4d432", "#3f7f3e"]],
  [BlockId.TALL_GRASS, ["plant", "#5f9c3b", "#2f642f"]],
  [BlockId.FERN, ["plant", "#4b8c40", "#2f642f"]],
  [BlockId.DEAD_BUSH, ["plant", "#8c6a3e", "#4d361d"]],
  [BlockId.BROWN_MUSHROOM, ["mushroom", "#8b5c37", "#d8c0a0"]],
  [BlockId.RED_MUSHROOM, ["mushroom", "#b12c2c", "#f0e0d0"]],
  [BlockId.LILY_PAD, ["lily", "#2f7a3b", "#163f20"]],
  [BlockId.WATER, ["liquid", "#3f7dbf", "#70a7d4"]],
  [BlockId.LAVA, ["liquid", "#e45b21", "#ffd36a"]],
  [BlockId.SNOW, ["plate", "#f3f7fa", "#a8c0c8"]],
]);

const DYE_ITEM_IDS = new Set([
  ItemId.WHITE_DYE,
  ItemId.ORANGE_DYE,
  ItemId.MAGENTA_DYE,
  ItemId.LIGHT_BLUE_DYE,
  ItemId.YELLOW_DYE,
  ItemId.LIME_DYE,
  ItemId.PINK_DYE,
  ItemId.GRAY_DYE,
  ItemId.LIGHT_GRAY_DYE,
  ItemId.CYAN_DYE,
  ItemId.PURPLE_DYE,
  ItemId.BLUE_DYE,
  ItemId.BROWN_DYE,
  ItemId.GREEN_DYE,
  ItemId.RED_DYE,
  ItemId.BLACK_DYE,
]);

export function createItemIconElement(stack, className = "item-icon") {
  const normalized = normalizeItemStack(stack);
  const icon = document.createElement("span");
  icon.className = className;
  if (!normalized) return icon;

  const spec = getItemIconSpec(normalized);
  icon.className = `${className} item-icon-${spec.shape}${normalized.enchantments?.length ? " item-icon-enchanted" : ""}`;
  icon.dataset.iconShape = spec.shape;
  icon.setAttribute("aria-hidden", "true");
  setIconStyle(icon, "--item-icon-primary", spec.primary);
  setIconStyle(icon, "--item-icon-secondary", spec.secondary);
  setIconStyle(icon, "--item-icon-accent", spec.accent);
  setIconStyle(icon, "--item-icon-shadow", spec.shadow);
  return icon;
}

export function getItemIconSpec(stackOrItemId, metadata = 0) {
  const stack = typeof stackOrItemId === "number"
    ? { itemId: stackOrItemId, metadata }
    : normalizeItemStack(stackOrItemId);
  const itemId = stack?.itemId;
  const item = getItem(itemId);
  const itemSwatch = getItemSwatch(itemId, stack?.metadata ?? 0);

  if (DYE_ITEM_IDS.has(itemId)) {
    return iconSpec("dye", itemSwatch, darkenHex(itemSwatch), "#ffffff");
  }

  const tool = TOOL_ICON_SPECS.get(itemId);
  if (tool) return iconSpec(tool[0], tool[1], WOOD_COLOR, "#f7f3c0");

  if (itemId === ItemId.POTION) {
    return iconSpec("bottle", itemSwatch, darkenHex(itemSwatch), "#ffffff");
  }

  const armor = ARMOR_ICON_SPECS.get(itemId);
  if (armor) {
    const color = getItemSwatch(itemId, stack?.metadata ?? 0);
    return iconSpec(armor[0], color, darkenHex(color), "#ffffff");
  }

  const simple = SIMPLE_ITEM_ICON_SPECS.get(itemId);
  if (simple) return iconSpec(simple[0], simple[1], simple[2], "#ffffff");

  if (item.placeBlockId != null) {
    const blockIcon = BLOCK_ITEM_ICON_SPECS.get(item.placeBlockId);
    if (blockIcon) return iconSpec(blockIcon[0], blockIcon[1], blockIcon[2], "#ffffff");

    const block = getBlock(item.placeBlockId);
    return iconSpec("block", block.swatch, darkenHex(block.swatch), lightenHex(block.swatch));
  }

  return iconSpec("item", itemSwatch, darkenHex(itemSwatch), lightenHex(itemSwatch));
}

function iconSpec(shape, primary, secondary = "#222222", accent = "#ffffff") {
  return {
    shape,
    primary,
    secondary,
    accent,
    shadow: darkenHex(secondary),
    fallback: primary,
  };
}

function setIconStyle(element, property, value) {
  if (!value) return;
  if (property.startsWith("--")) {
    if (typeof element.style?.setProperty === "function") {
      element.style.setProperty(property, value);
    } else if (element.style) {
      element.style[property] = value;
    }
    return;
  }
  if (element.style) element.style[property] = value;
}

function darkenHex(hex, amount = 0.35) {
  return adjustHex(hex, -amount);
}

function lightenHex(hex, amount = 0.32) {
  return adjustHex(hex, amount);
}

function adjustHex(hex, amount) {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const next = rgb.map((channel) => {
    const target = amount >= 0 ? 255 : 0;
    return Math.max(0, Math.min(255, Math.round(channel + (target - channel) * Math.abs(amount))));
  });
  return `#${next.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function parseHex(hex) {
  if (typeof hex !== "string") return null;
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  return [
    (value >> 16) & 0xff,
    (value >> 8) & 0xff,
    value & 0xff,
  ];
}
