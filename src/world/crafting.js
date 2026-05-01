import { BlockId } from "./blocks.js";
import {
  cloneItemStack,
  createItemStack,
  normalizeItemStack,
} from "./inventory.js";
import { ItemId } from "./items.js";

export const PLAYER_CRAFTING_GRID_WIDTH = 2;
export const PLAYER_CRAFTING_GRID_HEIGHT = 2;
export const PLAYER_CRAFTING_GRID_SIZE = PLAYER_CRAFTING_GRID_WIDTH * PLAYER_CRAFTING_GRID_HEIGHT;
export const TABLE_CRAFTING_GRID_WIDTH = 3;
export const TABLE_CRAFTING_GRID_HEIGHT = 3;
export const TABLE_CRAFTING_GRID_SIZE = TABLE_CRAFTING_GRID_WIDTH * TABLE_CRAFTING_GRID_HEIGHT;

const ANY_LOG = Object.freeze([
  ItemId.OAK_LOG,
  ItemId.ACACIA_LOG,
  ItemId.DARK_OAK_LOG,
  ItemId.BIRCH_LOG,
  ItemId.SPRUCE_LOG,
  ItemId.JUNGLE_LOG,
]);

const ANY_PLANKS = Object.freeze([
  ItemId.OAK_PLANKS,
  ItemId.ACACIA_PLANKS,
  ItemId.DARK_OAK_PLANKS,
  ItemId.BIRCH_PLANKS,
  ItemId.SPRUCE_PLANKS,
  ItemId.JUNGLE_PLANKS,
]);

const ANY_COAL = Object.freeze([
  ItemId.COAL,
  ItemId.CHARCOAL,
]);

const DYE_COLORS = Object.freeze([
  {
    key: "white",
    dye: ItemId.WHITE_DYE,
    armorColor: 0xf9fffe,
    wool: BlockId.WHITE_WOOL,
    stainedGlass: BlockId.WHITE_STAINED_GLASS,
    hardenedClay: BlockId.WHITE_HARDENED_CLAY,
  },
  {
    key: "orange",
    dye: ItemId.ORANGE_DYE,
    armorColor: 0xf9801d,
    wool: BlockId.ORANGE_WOOL,
    stainedGlass: BlockId.ORANGE_STAINED_GLASS,
    hardenedClay: BlockId.ORANGE_HARDENED_CLAY,
  },
  {
    key: "magenta",
    dye: ItemId.MAGENTA_DYE,
    armorColor: 0xc74ebd,
    wool: BlockId.MAGENTA_WOOL,
    stainedGlass: BlockId.MAGENTA_STAINED_GLASS,
    hardenedClay: BlockId.MAGENTA_HARDENED_CLAY,
  },
  {
    key: "light_blue",
    dye: ItemId.LIGHT_BLUE_DYE,
    armorColor: 0x3ab3da,
    wool: BlockId.LIGHT_BLUE_WOOL,
    stainedGlass: BlockId.LIGHT_BLUE_STAINED_GLASS,
    hardenedClay: BlockId.LIGHT_BLUE_HARDENED_CLAY,
  },
  {
    key: "yellow",
    dye: ItemId.YELLOW_DYE,
    armorColor: 0xfed83d,
    wool: BlockId.YELLOW_WOOL,
    stainedGlass: BlockId.YELLOW_STAINED_GLASS,
    hardenedClay: BlockId.YELLOW_HARDENED_CLAY,
  },
  {
    key: "lime",
    dye: ItemId.LIME_DYE,
    armorColor: 0x80c71f,
    wool: BlockId.LIME_WOOL,
    stainedGlass: BlockId.LIME_STAINED_GLASS,
    hardenedClay: BlockId.LIME_HARDENED_CLAY,
  },
  {
    key: "pink",
    dye: ItemId.PINK_DYE,
    armorColor: 0xf38baa,
    wool: BlockId.PINK_WOOL,
    stainedGlass: BlockId.PINK_STAINED_GLASS,
    hardenedClay: BlockId.PINK_HARDENED_CLAY,
  },
  {
    key: "gray",
    dye: ItemId.GRAY_DYE,
    armorColor: 0x474f52,
    wool: BlockId.GRAY_WOOL,
    stainedGlass: BlockId.GRAY_STAINED_GLASS,
    hardenedClay: BlockId.GRAY_HARDENED_CLAY,
  },
  {
    key: "light_gray",
    dye: ItemId.LIGHT_GRAY_DYE,
    armorColor: 0x9d9d97,
    wool: BlockId.LIGHT_GRAY_WOOL,
    stainedGlass: BlockId.LIGHT_GRAY_STAINED_GLASS,
    hardenedClay: BlockId.LIGHT_GRAY_HARDENED_CLAY,
  },
  {
    key: "cyan",
    dye: ItemId.CYAN_DYE,
    armorColor: 0x169c9c,
    wool: BlockId.CYAN_WOOL,
    stainedGlass: BlockId.CYAN_STAINED_GLASS,
    hardenedClay: BlockId.CYAN_HARDENED_CLAY,
  },
  {
    key: "purple",
    dye: ItemId.PURPLE_DYE,
    armorColor: 0x8932b8,
    wool: BlockId.PURPLE_WOOL,
    stainedGlass: BlockId.PURPLE_STAINED_GLASS,
    hardenedClay: BlockId.PURPLE_HARDENED_CLAY,
  },
  {
    key: "blue",
    dye: ItemId.BLUE_DYE,
    armorColor: 0x3c44aa,
    wool: BlockId.BLUE_WOOL,
    stainedGlass: BlockId.BLUE_STAINED_GLASS,
    hardenedClay: BlockId.BLUE_HARDENED_CLAY,
  },
  {
    key: "brown",
    dye: ItemId.BROWN_DYE,
    armorColor: 0x835432,
    wool: BlockId.BROWN_WOOL,
    stainedGlass: BlockId.BROWN_STAINED_GLASS,
    hardenedClay: BlockId.BROWN_HARDENED_CLAY,
  },
  {
    key: "green",
    dye: ItemId.GREEN_DYE,
    armorColor: 0x5e7c16,
    wool: BlockId.GREEN_WOOL,
    stainedGlass: BlockId.GREEN_STAINED_GLASS,
    hardenedClay: BlockId.GREEN_HARDENED_CLAY,
  },
  {
    key: "red",
    dye: ItemId.RED_DYE,
    armorColor: 0xb02e26,
    wool: BlockId.RED_WOOL,
    stainedGlass: BlockId.RED_STAINED_GLASS,
    hardenedClay: BlockId.RED_HARDENED_CLAY,
  },
  {
    key: "black",
    dye: ItemId.BLACK_DYE,
    armorColor: 0x1d1d21,
    wool: BlockId.BLACK_WOOL,
    stainedGlass: BlockId.BLACK_STAINED_GLASS,
    hardenedClay: BlockId.BLACK_HARDENED_CLAY,
  },
]);

const ANY_WOOL = Object.freeze(DYE_COLORS.map((color) => color.wool));

const DYE_INGREDIENTS = Object.freeze(Object.fromEntries(
  DYE_COLORS.map((color) => [
    color.key,
    Object.freeze(color.key === "blue"
      ? [color.dye, ItemId.LAPIS_LAZULI]
      : [color.dye]),
  ]),
));

const DYE_ARMOR_COLORS = new Map([
  ...DYE_COLORS.map((color) => [color.dye, color.armorColor]),
  [ItemId.LAPIS_LAZULI, DYE_COLORS.find((color) => color.key === "blue").armorColor],
]);

const LOG_TO_PLANKS = Object.freeze({
  [ItemId.OAK_LOG]: ItemId.OAK_PLANKS,
  [ItemId.ACACIA_LOG]: ItemId.ACACIA_PLANKS,
  [ItemId.DARK_OAK_LOG]: ItemId.DARK_OAK_PLANKS,
  [ItemId.BIRCH_LOG]: ItemId.BIRCH_PLANKS,
  [ItemId.SPRUCE_LOG]: ItemId.SPRUCE_PLANKS,
  [ItemId.JUNGLE_LOG]: ItemId.JUNGLE_PLANKS,
});

const TOOL_MATERIAL_TIERS = Object.freeze([
  {
    key: "wooden",
    ingredient: ANY_PLANKS,
    pickaxe: ItemId.WOODEN_PICKAXE,
    axe: ItemId.WOODEN_AXE,
    shovel: ItemId.WOODEN_SHOVEL,
    hoe: ItemId.WOODEN_HOE,
    sword: ItemId.WOODEN_SWORD,
  },
  {
    key: "stone",
    ingredient: ItemId.COBBLESTONE,
    pickaxe: ItemId.STONE_PICKAXE,
    axe: ItemId.STONE_AXE,
    shovel: ItemId.STONE_SHOVEL,
    hoe: ItemId.STONE_HOE,
    sword: ItemId.STONE_SWORD,
  },
  {
    key: "iron",
    ingredient: ItemId.IRON_INGOT,
    pickaxe: ItemId.IRON_PICKAXE,
    axe: ItemId.IRON_AXE,
    shovel: ItemId.IRON_SHOVEL,
    hoe: ItemId.IRON_HOE,
    sword: ItemId.IRON_SWORD,
  },
  {
    key: "diamond",
    ingredient: ItemId.DIAMOND,
    pickaxe: ItemId.DIAMOND_PICKAXE,
    axe: ItemId.DIAMOND_AXE,
    shovel: ItemId.DIAMOND_SHOVEL,
    hoe: ItemId.DIAMOND_HOE,
    sword: ItemId.DIAMOND_SWORD,
  },
  {
    key: "golden",
    ingredient: ItemId.GOLD_INGOT,
    pickaxe: ItemId.GOLDEN_PICKAXE,
    axe: ItemId.GOLDEN_AXE,
    shovel: ItemId.GOLDEN_SHOVEL,
    hoe: ItemId.GOLDEN_HOE,
    sword: ItemId.GOLDEN_SWORD,
  },
]);

const ARMOR_MATERIAL_TIERS = Object.freeze([
  {
    key: "leather",
    ingredient: ItemId.LEATHER,
    helmet: ItemId.LEATHER_HELMET,
    chestplate: ItemId.LEATHER_CHESTPLATE,
    leggings: ItemId.LEATHER_LEGGINGS,
    boots: ItemId.LEATHER_BOOTS,
  },
  {
    key: "iron",
    ingredient: ItemId.IRON_INGOT,
    helmet: ItemId.IRON_HELMET,
    chestplate: ItemId.IRON_CHESTPLATE,
    leggings: ItemId.IRON_LEGGINGS,
    boots: ItemId.IRON_BOOTS,
  },
  {
    key: "diamond",
    ingredient: ItemId.DIAMOND,
    helmet: ItemId.DIAMOND_HELMET,
    chestplate: ItemId.DIAMOND_CHESTPLATE,
    leggings: ItemId.DIAMOND_LEGGINGS,
    boots: ItemId.DIAMOND_BOOTS,
  },
  {
    key: "golden",
    ingredient: ItemId.GOLD_INGOT,
    helmet: ItemId.GOLDEN_HELMET,
    chestplate: ItemId.GOLDEN_CHESTPLATE,
    leggings: ItemId.GOLDEN_LEGGINGS,
    boots: ItemId.GOLDEN_BOOTS,
  },
]);

const LEATHER_ARMOR_ITEMS = Object.freeze([
  ItemId.LEATHER_HELMET,
  ItemId.LEATHER_CHESTPLATE,
  ItemId.LEATHER_LEGGINGS,
  ItemId.LEATHER_BOOTS,
]);

const LEATHER_ARMOR_SET = new Set(LEATHER_ARMOR_ITEMS);

export const CRAFTING_RECIPES_2X2 = Object.freeze([
  shapelessRecipe({
    key: "planks_from_log",
    ingredients: [ANY_LOG],
    resultForMatch(match) {
      return createItemStack(LOG_TO_PLANKS[match.items[0].itemId] ?? ItemId.OAK_PLANKS, 4);
    },
  }),
  shapedRecipe({
    key: "sticks",
    pattern: [
      ["planks"],
      ["planks"],
    ],
    ingredients: {
      planks: ANY_PLANKS,
    },
    result: createItemStack(ItemId.STICK, 4),
  }),
  shapedRecipe({
    key: "crafting_table",
    pattern: [
      ["planks", "planks"],
      ["planks", "planks"],
    ],
    ingredients: {
      planks: ANY_PLANKS,
    },
    result: createItemStack(BlockId.CRAFTING_TABLE, 1),
  }),
  shapedRecipe({
    key: "torches",
    pattern: [
      ["coal"],
      ["stick"],
    ],
    ingredients: {
      coal: ANY_COAL,
      stick: ItemId.STICK,
    },
    result: createItemStack(BlockId.TORCH, 4),
  }),
  shapedRecipe({
    key: "stone_button",
    pattern: [
      ["stone"],
    ],
    ingredients: {
      stone: ItemId.STONE,
    },
    result: createItemStack(BlockId.STONE_BUTTON, 1),
  }),
  shapedRecipe({
    key: "lever",
    pattern: [
      ["stick"],
      ["cobblestone"],
    ],
    ingredients: {
      stick: ItemId.STICK,
      cobblestone: ItemId.COBBLESTONE,
    },
    result: createItemStack(BlockId.LEVER, 1),
  }),
  shapedRecipe({
    key: "stone_pressure_plate",
    pattern: [
      ["stone", "stone"],
    ],
    ingredients: {
      stone: ItemId.STONE,
    },
    result: createItemStack(BlockId.STONE_PRESSURE_PLATE, 1),
  }),
  shapedRecipe({
    key: "sandstone",
    pattern: [
      ["sand", "sand"],
      ["sand", "sand"],
    ],
    ingredients: {
      sand: BlockId.SAND,
    },
    result: createItemStack(BlockId.SANDSTONE, 1),
  }),
  shapedRecipe({
    key: "white_wool_from_string",
    pattern: [
      ["string", "string"],
      ["string", "string"],
    ],
    ingredients: {
      string: ItemId.STRING,
    },
    result: createItemStack(BlockId.WHITE_WOOL, 1),
  }),
  shapedRecipe({
    key: "redstone_torch",
    pattern: [
      ["redstone"],
      ["stick"],
    ],
    ingredients: {
      redstone: ItemId.REDSTONE_DUST,
      stick: ItemId.STICK,
    },
    result: createItemStack(BlockId.REDSTONE_TORCH, 1),
  }),
  shapelessRecipe({
    key: "iron_ingots_from_block",
    ingredients: [BlockId.IRON_BLOCK],
    result: createItemStack(ItemId.IRON_INGOT, 9),
  }),
  shapelessRecipe({
    key: "gold_ingots_from_block",
    ingredients: [BlockId.GOLD_BLOCK],
    result: createItemStack(ItemId.GOLD_INGOT, 9),
  }),
  shapelessRecipe({
    key: "diamonds_from_block",
    ingredients: [BlockId.DIAMOND_BLOCK],
    result: createItemStack(ItemId.DIAMOND, 9),
  }),
  shapelessRecipe({
    key: "gold_nuggets_from_ingot",
    ingredients: [ItemId.GOLD_INGOT],
    result: createItemStack(ItemId.GOLD_NUGGET, 9),
  }),
  shapelessRecipe({
    key: "flint_and_steel",
    ingredients: [ItemId.IRON_INGOT, ItemId.FLINT],
    result: createItemStack(ItemId.FLINT_AND_STEEL, 1),
  }),
  shapedRecipe({
    key: "shears_left",
    pattern: [
      [null, "iron"],
      ["iron", null],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(ItemId.SHEARS, 1),
  }),
  shapedRecipe({
    key: "shears_right",
    pattern: [
      ["iron", null],
      [null, "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(ItemId.SHEARS, 1),
  }),
  shapedRecipe({
    key: "heavy_weighted_pressure_plate",
    pattern: [
      ["iron", "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(BlockId.HEAVY_WEIGHTED_PRESSURE_PLATE, 1),
  }),
  shapedRecipe({
    key: "light_weighted_pressure_plate",
    pattern: [
      ["gold", "gold"],
    ],
    ingredients: {
      gold: ItemId.GOLD_INGOT,
    },
    result: createItemStack(BlockId.LIGHT_WEIGHTED_PRESSURE_PLATE, 1),
  }),
  shapelessRecipe({
    key: "book",
    ingredients: [ItemId.PAPER, ItemId.PAPER, ItemId.PAPER, ItemId.LEATHER],
    result: createItemStack(ItemId.BOOK, 1),
  }),
  shapelessRecipe({
    key: "sugar",
    ingredients: [BlockId.SUGAR_CANE],
    result: createItemStack(ItemId.SUGAR, 1),
  }),
  shapelessRecipe({
    key: "white_dye_from_bone",
    ingredients: [ItemId.BONE],
    result: createItemStack(ItemId.WHITE_DYE, 3),
  }),
  shapelessRecipe({
    key: "red_dye_from_poppy",
    ingredients: [BlockId.POPPY],
    result: createItemStack(ItemId.RED_DYE, 1),
  }),
  shapelessRecipe({
    key: "yellow_dye_from_dandelion",
    ingredients: [BlockId.DANDELION],
    result: createItemStack(ItemId.YELLOW_DYE, 1),
  }),
  shapelessRecipe({
    key: "blue_dye_from_lapis",
    ingredients: [ItemId.LAPIS_LAZULI],
    result: createItemStack(ItemId.BLUE_DYE, 1),
  }),
  shapelessRecipe({
    key: "pumpkin_pie",
    ingredients: [BlockId.PUMPKIN, ItemId.SUGAR, ItemId.EGG],
    result: createItemStack(ItemId.PUMPKIN_PIE, 1),
  }),
  ...dyeMixRecipes(),
  ...DYE_COLORS.map((color) => dyedWoolRecipe(color)),
  leatherArmorDyeRecipe(),
]);

export const CRAFTING_RECIPES_3X3 = Object.freeze([
  ...CRAFTING_RECIPES_2X2,
  ...TOOL_MATERIAL_TIERS.flatMap((tier) => toolRecipesForTier(tier)),
  ...ARMOR_MATERIAL_TIERS.flatMap((tier) => armorRecipesForTier(tier)),
  ...DYE_COLORS.flatMap((color) => stainedBlockRecipesForColor(color)),
  shapedRecipe({
    key: "iron_block",
    pattern: [
      ["iron", "iron", "iron"],
      ["iron", "iron", "iron"],
      ["iron", "iron", "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(BlockId.IRON_BLOCK, 1),
  }),
  shapedRecipe({
    key: "gold_block",
    pattern: [
      ["gold", "gold", "gold"],
      ["gold", "gold", "gold"],
      ["gold", "gold", "gold"],
    ],
    ingredients: {
      gold: ItemId.GOLD_INGOT,
    },
    result: createItemStack(BlockId.GOLD_BLOCK, 1),
  }),
  shapedRecipe({
    key: "gold_ingot_from_nuggets",
    pattern: [
      ["nugget", "nugget", "nugget"],
      ["nugget", "nugget", "nugget"],
      ["nugget", "nugget", "nugget"],
    ],
    ingredients: {
      nugget: ItemId.GOLD_NUGGET,
    },
    result: createItemStack(ItemId.GOLD_INGOT, 1),
  }),
  shapedRecipe({
    key: "diamond_block",
    pattern: [
      ["diamond", "diamond", "diamond"],
      ["diamond", "diamond", "diamond"],
      ["diamond", "diamond", "diamond"],
    ],
    ingredients: {
      diamond: ItemId.DIAMOND,
    },
    result: createItemStack(BlockId.DIAMOND_BLOCK, 1),
  }),
  shapedRecipe({
    key: "melon_block",
    pattern: [
      ["melon", "melon", "melon"],
      ["melon", "melon", "melon"],
      ["melon", "melon", "melon"],
    ],
    ingredients: {
      melon: ItemId.MELON_SLICE,
    },
    result: createItemStack(BlockId.MELON, 1),
  }),
  shapedRecipe({
    key: "iron_door",
    pattern: [
      ["iron", "iron"],
      ["iron", "iron"],
      ["iron", "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(BlockId.IRON_DOOR, 1),
  }),
  shapedRecipe({
    key: "iron_bars",
    pattern: [
      ["iron", "iron", "iron"],
      ["iron", "iron", "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(BlockId.IRON_BARS, 16),
  }),
  shapedRecipe({
    key: "rail",
    pattern: [
      ["iron", null, "iron"],
      ["iron", "stick", "iron"],
      ["iron", null, "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
      stick: ItemId.STICK,
    },
    result: createItemStack(BlockId.RAIL, 16),
  }),
  shapedRecipe({
    key: "detector_rail",
    pattern: [
      ["iron", null, "iron"],
      ["iron", "plate", "iron"],
      ["iron", "redstone", "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
      plate: BlockId.STONE_PRESSURE_PLATE,
      redstone: ItemId.REDSTONE_DUST,
    },
    result: createItemStack(BlockId.DETECTOR_RAIL, 6),
  }),
  shapedRecipe({
    key: "activator_rail",
    pattern: [
      ["iron", "stick", "iron"],
      ["iron", "torch", "iron"],
      ["iron", "stick", "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
      stick: ItemId.STICK,
      torch: BlockId.REDSTONE_TORCH,
    },
    result: createItemStack(BlockId.ACTIVATOR_RAIL, 6),
  }),
  shapedRecipe({
    key: "powered_rail",
    pattern: [
      ["gold", null, "gold"],
      ["gold", "stick", "gold"],
      ["gold", "redstone", "gold"],
    ],
    ingredients: {
      gold: ItemId.GOLD_INGOT,
      stick: ItemId.STICK,
      redstone: ItemId.REDSTONE_DUST,
    },
    result: createItemStack(BlockId.POWERED_RAIL, 6),
  }),
  shapedRecipe({
    key: "minecart",
    pattern: [
      ["iron", null, "iron"],
      ["iron", "iron", "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(ItemId.MINECART, 1),
  }),
  shapedRecipe({
    key: "cauldron",
    pattern: [
      ["iron", null, "iron"],
      ["iron", null, "iron"],
      ["iron", "iron", "iron"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(BlockId.CAULDRON, 1),
  }),
  shapedRecipe({
    key: "piston",
    pattern: [
      ["planks", "planks", "planks"],
      ["cobblestone", "iron", "cobblestone"],
      ["cobblestone", "redstone", "cobblestone"],
    ],
    ingredients: {
      planks: ANY_PLANKS,
      cobblestone: ItemId.COBBLESTONE,
      iron: ItemId.IRON_INGOT,
      redstone: ItemId.REDSTONE_DUST,
    },
    result: createItemStack(BlockId.PISTON, 1),
  }),
  shapedRecipe({
    key: "hopper",
    pattern: [
      ["iron", null, "iron"],
      ["iron", "chest", "iron"],
      [null, "iron", null],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
      chest: BlockId.CHEST,
    },
    result: createItemStack(BlockId.HOPPER, 1),
  }),
  shapedRecipe({
    key: "anvil",
    pattern: [
      ["ironBlock", "ironBlock", "ironBlock"],
      [null, "iron", null],
      ["iron", "iron", "iron"],
    ],
    ingredients: {
      ironBlock: BlockId.IRON_BLOCK,
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(BlockId.ANVIL, 1),
  }),
  shapedRecipe({
    key: "tripwire_hook",
    pattern: [
      ["iron"],
      ["stick"],
      ["planks"],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
      stick: ItemId.STICK,
      planks: ANY_PLANKS,
    },
    result: createItemStack(BlockId.TRIPWIRE_HOOK, 2),
  }),
  shapedRecipe({
    key: "clock",
    pattern: [
      [null, "gold", null],
      ["gold", "redstone", "gold"],
      [null, "gold", null],
    ],
    ingredients: {
      gold: ItemId.GOLD_INGOT,
      redstone: ItemId.REDSTONE_DUST,
    },
    result: createItemStack(ItemId.CLOCK, 1),
  }),
  shapedRecipe({
    key: "compass",
    pattern: [
      [null, "iron", null],
      ["iron", "redstone", "iron"],
      [null, "iron", null],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
      redstone: ItemId.REDSTONE_DUST,
    },
    result: createItemStack(ItemId.COMPASS, 1),
  }),
  shapedRecipe({
    key: "paper",
    pattern: [
      ["sugarCane", "sugarCane", "sugarCane"],
    ],
    ingredients: {
      sugarCane: BlockId.SUGAR_CANE,
    },
    result: createItemStack(ItemId.PAPER, 3),
  }),
  shapedRecipe({
    key: "jukebox",
    pattern: [
      ["planks", "planks", "planks"],
      ["planks", "diamond", "planks"],
      ["planks", "planks", "planks"],
    ],
    ingredients: {
      planks: ANY_PLANKS,
      diamond: ItemId.DIAMOND,
    },
    result: createItemStack(BlockId.JUKEBOX, 1),
  }),
  shapedRecipe({
    key: "enchanting_table",
    pattern: [
      [null, "book", null],
      ["diamond", "obsidian", "diamond"],
      ["obsidian", "obsidian", "obsidian"],
    ],
    ingredients: {
      book: ItemId.BOOK,
      diamond: ItemId.DIAMOND,
      obsidian: BlockId.OBSIDIAN,
    },
    result: createItemStack(BlockId.ENCHANTING_TABLE, 1),
  }),
  shapedRecipe({
    key: "brewing_stand",
    pattern: [
      [null, "blazeRod", null],
      ["cobblestone", "cobblestone", "cobblestone"],
    ],
    ingredients: {
      blazeRod: ItemId.BLAZE_ROD,
      cobblestone: ItemId.COBBLESTONE,
    },
    result: createItemStack(BlockId.BREWING_STAND, 1),
  }),
  shapedRecipe({
    key: "glass_bottle",
    pattern: [
      ["glass", null, "glass"],
      [null, "glass", null],
    ],
    ingredients: {
      glass: BlockId.GLASS,
    },
    result: createItemStack(ItemId.GLASS_BOTTLE, 3),
  }),
  shapedRecipe({
    key: "furnace",
    pattern: [
      ["cobblestone", "cobblestone", "cobblestone"],
      ["cobblestone", null, "cobblestone"],
      ["cobblestone", "cobblestone", "cobblestone"],
    ],
    ingredients: {
      cobblestone: ItemId.COBBLESTONE,
    },
    result: createItemStack(BlockId.FURNACE, 1),
  }),
  shapedRecipe({
    key: "chest",
    pattern: [
      ["planks", "planks", "planks"],
      ["planks", null, "planks"],
      ["planks", "planks", "planks"],
    ],
    ingredients: {
      planks: ANY_PLANKS,
    },
    result: createItemStack(BlockId.CHEST, 1),
  }),
  shapedRecipe({
    key: "oak_door",
    pattern: [
      ["planks", "planks"],
      ["planks", "planks"],
      ["planks", "planks"],
    ],
    ingredients: {
      planks: ANY_PLANKS,
    },
    result: createItemStack(BlockId.OAK_DOOR, 1),
  }),
  shapedRecipe({
    key: "bucket",
    pattern: [
      ["iron", null, "iron"],
      [null, "iron", null],
    ],
    ingredients: {
      iron: ItemId.IRON_INGOT,
    },
    result: createItemStack(ItemId.BUCKET, 1),
  }),
  shapedRecipe({
    key: "bow",
    pattern: [
      [null, "stick", "string"],
      ["stick", null, "string"],
      [null, "stick", "string"],
    ],
    ingredients: {
      stick: ItemId.STICK,
      string: ItemId.STRING,
    },
    result: createItemStack(ItemId.BOW, 1),
  }),
  shapedRecipe({
    key: "arrow",
    pattern: [
      ["flint"],
      ["stick"],
      ["feather"],
    ],
    ingredients: {
      flint: ItemId.FLINT,
      stick: ItemId.STICK,
      feather: ItemId.FEATHER,
    },
    result: createItemStack(ItemId.ARROW, 4),
  }),
  shapedRecipe({
    key: "fishing_rod",
    pattern: [
      [null, null, "stick"],
      [null, "stick", "string"],
      ["stick", null, "string"],
    ],
    ingredients: {
      stick: ItemId.STICK,
      string: ItemId.STRING,
    },
    result: createItemStack(ItemId.FISHING_ROD, 1),
  }),
  shapedRecipe({
    key: "golden_apple",
    pattern: [
      ["gold", "gold", "gold"],
      ["gold", "apple", "gold"],
      ["gold", "gold", "gold"],
    ],
    ingredients: {
      gold: ItemId.GOLD_INGOT,
      apple: ItemId.APPLE,
    },
    result: createItemStack(ItemId.GOLDEN_APPLE, 1),
  }),
  shapedRecipe({
    key: "cookie",
    pattern: [
      ["wheat", "cocoa", "wheat"],
    ],
    ingredients: {
      wheat: ItemId.WHEAT,
      cocoa: ItemId.BROWN_DYE,
    },
    result: createItemStack(ItemId.COOKIE, 8),
  }),
  shapedRecipe({
    key: "bread",
    pattern: [
      ["wheat", "wheat", "wheat"],
    ],
    ingredients: {
      wheat: ItemId.WHEAT,
    },
    result: createItemStack(ItemId.BREAD, 1),
  }),
]);

function dyeMixRecipes() {
  return [
    dyeMixRecipe("orange_dye", ["red", "yellow"], ItemId.ORANGE_DYE, 2),
    dyeMixRecipe("lime_dye", ["green", "white"], ItemId.LIME_DYE, 2),
    dyeMixRecipe("pink_dye", ["red", "white"], ItemId.PINK_DYE, 2),
    dyeMixRecipe("gray_dye", ["black", "white"], ItemId.GRAY_DYE, 2),
    dyeMixRecipe("light_gray_dye_from_gray", ["gray", "white"], ItemId.LIGHT_GRAY_DYE, 2),
    dyeMixRecipe("light_gray_dye_from_black_white", ["black", "white", "white"], ItemId.LIGHT_GRAY_DYE, 3),
    dyeMixRecipe("cyan_dye", ["blue", "green"], ItemId.CYAN_DYE, 2),
    dyeMixRecipe("light_blue_dye", ["blue", "white"], ItemId.LIGHT_BLUE_DYE, 2),
    dyeMixRecipe("purple_dye", ["blue", "red"], ItemId.PURPLE_DYE, 2),
    dyeMixRecipe("magenta_dye_from_purple_pink", ["purple", "pink"], ItemId.MAGENTA_DYE, 2),
    dyeMixRecipe("magenta_dye_from_red_blue_white", ["red", "red", "blue", "white"], ItemId.MAGENTA_DYE, 4),
    dyeMixRecipe("magenta_dye_from_pink_red_blue", ["pink", "red", "blue"], ItemId.MAGENTA_DYE, 3),
  ];
}

function dyeMixRecipe(key, colorKeys, resultItemId, resultCount) {
  return shapelessRecipe({
    key,
    ingredients: colorKeys.map((colorKey) => DYE_INGREDIENTS[colorKey]),
    result: createItemStack(resultItemId, resultCount),
  });
}

function dyedWoolRecipe(color) {
  return shapelessRecipe({
    key: `${color.key}_wool`,
    ingredients: [ANY_WOOL, DYE_INGREDIENTS[color.key]],
    result: createItemStack(color.wool, 1),
  });
}

function stainedBlockRecipesForColor(color) {
  const dyeIngredient = DYE_INGREDIENTS[color.key];
  return [
    shapedRecipe({
      key: `${color.key}_stained_glass`,
      pattern: [
        ["glass", "glass", "glass"],
        ["glass", "dye", "glass"],
        ["glass", "glass", "glass"],
      ],
      ingredients: {
        glass: BlockId.GLASS,
        dye: dyeIngredient,
      },
      result: createItemStack(color.stainedGlass, 8),
    }),
    shapedRecipe({
      key: `${color.key}_hardened_clay`,
      pattern: [
        ["clay", "clay", "clay"],
        ["clay", "dye", "clay"],
        ["clay", "clay", "clay"],
      ],
      ingredients: {
        clay: BlockId.HARDENED_CLAY,
        dye: dyeIngredient,
      },
      result: createItemStack(color.hardenedClay, 8),
    }),
  ];
}

function leatherArmorDyeRecipe() {
  return Object.freeze({
    key: "leather_armor_dyeing",
    type: "custom",
    match(grid) {
      const occupied = grid
        .map((stack, index) => ({ stack, index }))
        .filter((entry) => entry.stack);
      if (occupied.length < 2) return null;

      let armor = null;
      const dyeColors = [];
      const slots = [];

      for (const entry of occupied) {
        slots.push(entry.index);
        const itemId = entry.stack.itemId;
        if (LEATHER_ARMOR_SET.has(itemId)) {
          if (armor) return null;
          armor = entry.stack;
          continue;
        }

        const dyeColor = DYE_ARMOR_COLORS.get(itemId);
        if (dyeColor == null) return null;
        dyeColors.push(dyeColor);
      }

      if (!armor || dyeColors.length <= 0) return null;

      return {
        recipe: this,
        slots,
        items: occupied.map((entry) => entry.stack),
        result: createItemStack(armor.itemId, 1, {
          damage: armor.damage,
          metadata: mixLeatherArmorColor(armor.metadata, dyeColors),
        }),
      };
    },
  });
}

function mixLeatherArmorColor(existingMetadata, dyeColors) {
  let redTotal = 0;
  let greenTotal = 0;
  let blueTotal = 0;
  let maxTotal = 0;
  let colorCount = 0;

  if (existingMetadata > 0) {
    const color = existingMetadata & 0xffffff;
    const red = (color >> 16) & 0xff;
    const green = (color >> 8) & 0xff;
    const blue = color & 0xff;
    redTotal += red;
    greenTotal += green;
    blueTotal += blue;
    maxTotal += Math.max(red, green, blue);
    colorCount += 1;
  }

  for (const color of dyeColors) {
    const red = (color >> 16) & 0xff;
    const green = (color >> 8) & 0xff;
    const blue = color & 0xff;
    redTotal += red;
    greenTotal += green;
    blueTotal += blue;
    maxTotal += Math.max(red, green, blue);
    colorCount += 1;
  }

  if (colorCount <= 0) return 0;

  let red = redTotal / colorCount;
  let green = greenTotal / colorCount;
  let blue = blueTotal / colorCount;
  const averageMax = maxTotal / colorCount;
  const maxChannel = Math.max(red, green, blue);
  if (maxChannel > 0) {
    red = (red * averageMax) / maxChannel;
    green = (green * averageMax) / maxChannel;
    blue = (blue * averageMax) / maxChannel;
  }

  return ((Math.floor(red) & 0xff) << 16) |
    ((Math.floor(green) & 0xff) << 8) |
    (Math.floor(blue) & 0xff);
}

function toolRecipesForTier(tier) {
  const ingredients = {
    material: tier.ingredient,
    stick: ItemId.STICK,
  };
  return [
    shapedRecipe({
      key: `${tier.key}_pickaxe`,
      pattern: [
        ["material", "material", "material"],
        [null, "stick", null],
        [null, "stick", null],
      ],
      ingredients,
      result: createItemStack(tier.pickaxe, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_axe_left`,
      pattern: [
        ["material", "material"],
        ["material", "stick"],
        [null, "stick"],
      ],
      ingredients,
      result: createItemStack(tier.axe, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_axe_right`,
      pattern: [
        ["material", "material"],
        ["stick", "material"],
        ["stick", null],
      ],
      ingredients,
      result: createItemStack(tier.axe, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_shovel`,
      pattern: [
        ["material"],
        ["stick"],
        ["stick"],
      ],
      ingredients,
      result: createItemStack(tier.shovel, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_hoe_left`,
      pattern: [
        ["material", "material"],
        [null, "stick"],
        [null, "stick"],
      ],
      ingredients,
      result: createItemStack(tier.hoe, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_hoe_right`,
      pattern: [
        ["material", "material"],
        ["stick", null],
        ["stick", null],
      ],
      ingredients,
      result: createItemStack(tier.hoe, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_sword`,
      pattern: [
        ["material"],
        ["material"],
        ["stick"],
      ],
      ingredients,
      result: createItemStack(tier.sword, 1),
    }),
  ];
}

function armorRecipesForTier(tier) {
  const ingredients = {
    material: tier.ingredient,
  };
  return [
    shapedRecipe({
      key: `${tier.key}_helmet`,
      pattern: [
        ["material", "material", "material"],
        ["material", null, "material"],
      ],
      ingredients,
      result: createItemStack(tier.helmet, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_chestplate`,
      pattern: [
        ["material", null, "material"],
        ["material", "material", "material"],
        ["material", "material", "material"],
      ],
      ingredients,
      result: createItemStack(tier.chestplate, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_leggings`,
      pattern: [
        ["material", "material", "material"],
        ["material", null, "material"],
        ["material", null, "material"],
      ],
      ingredients,
      result: createItemStack(tier.leggings, 1),
    }),
    shapedRecipe({
      key: `${tier.key}_boots`,
      pattern: [
        ["material", null, "material"],
        ["material", null, "material"],
      ],
      ingredients,
      result: createItemStack(tier.boots, 1),
    }),
  ];
}

export function getCraftingMatch(
  slots,
  {
    width = PLAYER_CRAFTING_GRID_WIDTH,
    height = PLAYER_CRAFTING_GRID_HEIGHT,
    recipes = CRAFTING_RECIPES_2X2,
  } = {},
) {
  const grid = normalizeCraftingGrid(slots, width, height);
  for (const recipe of recipes) {
    const match = recipe.match(grid, { width, height });
    if (match) return match;
  }
  return null;
}

export function getCraftingResult(slots, options = {}) {
  return getCraftingMatch(slots, options)?.result ?? null;
}

export function getCraftingMatch2x2(slots, recipes = CRAFTING_RECIPES_2X2) {
  return getCraftingMatch(slots, {
    width: PLAYER_CRAFTING_GRID_WIDTH,
    height: PLAYER_CRAFTING_GRID_HEIGHT,
    recipes,
  });
}

export function getCraftingResult2x2(slots, recipes = CRAFTING_RECIPES_2X2) {
  return getCraftingMatch2x2(slots, recipes)?.result ?? null;
}

export function getCraftingMatch3x3(slots, recipes = CRAFTING_RECIPES_3X3) {
  return getCraftingMatch(slots, {
    width: TABLE_CRAFTING_GRID_WIDTH,
    height: TABLE_CRAFTING_GRID_HEIGHT,
    recipes,
  });
}

export function getCraftingResult3x3(slots, recipes = CRAFTING_RECIPES_3X3) {
  return getCraftingMatch3x3(slots, recipes)?.result ?? null;
}

export function consumeCraftingIngredients(slots, match) {
  if (!Array.isArray(slots) || !match?.slots?.length) return false;

  for (const index of match.slots) {
    const stack = normalizeItemStack(slots[index]);
    if (!stack) return false;
    slots[index] = stack.count > 1 ? { ...stack, count: stack.count - 1 } : null;
  }
  return true;
}

export function shapedRecipe({ key, pattern, ingredients, result }) {
  const normalizedPattern = normalizePattern(pattern);
  const recipeHeight = normalizedPattern.length;
  const recipeWidth = recipeHeight > 0
    ? Math.max(...normalizedPattern.map((row) => row.length))
    : 0;
  const ingredientPredicates = Object.fromEntries(
    Object.entries(ingredients ?? {}).map(([name, itemIds]) => [name, itemPredicate(itemIds)]),
  );

  return Object.freeze({
    key,
    type: "shaped",
    pattern: normalizedPattern,
    result: cloneItemStack(result),
    match(grid, { width = PLAYER_CRAFTING_GRID_WIDTH, height = PLAYER_CRAFTING_GRID_HEIGHT } = {}) {
      if (recipeWidth <= 0 || recipeHeight <= 0 || recipeWidth > width || recipeHeight > height) {
        return null;
      }

      for (let y = 0; y <= height - recipeHeight; y += 1) {
        for (let x = 0; x <= width - recipeWidth; x += 1) {
          const match = matchShapedAt(grid, normalizedPattern, ingredientPredicates, x, y, width, height);
          if (match) {
            return {
              recipe: this,
              slots: match,
              result: cloneItemStack(result),
            };
          }
        }
      }
      return null;
    },
  });
}

export function shapelessRecipe({ key, ingredients, result = null, resultForMatch = null }) {
  const ingredientPredicates = (ingredients ?? []).map((itemIds) => itemPredicate(itemIds));

  return Object.freeze({
    key,
    type: "shapeless",
    ingredients,
    match(grid) {
      if (ingredientPredicates.length <= 0) return null;

      const occupied = grid
        .map((stack, index) => ({ stack, index }))
        .filter((entry) => entry.stack);
      if (occupied.length !== ingredientPredicates.length) return null;

      const matched = matchShapelessIngredients(occupied, ingredientPredicates);
      if (!matched) return null;

      const match = {
        recipe: this,
        slots: matched.slots,
        items: matched.items,
      };
      return {
        ...match,
        result: resultForMatch ? normalizeItemStack(resultForMatch(match)) : cloneItemStack(result),
      };
    },
  });
}

function matchShapelessIngredients(
  occupied,
  ingredientPredicates,
  ingredientIndex = 0,
  usedSlots = new Set(),
  matchedSlots = [],
  matchedItems = [],
) {
  if (ingredientIndex >= ingredientPredicates.length) {
    return {
      slots: [...matchedSlots],
      items: [...matchedItems],
    };
  }

  const predicate = ingredientPredicates[ingredientIndex];
  for (const entry of occupied) {
    if (usedSlots.has(entry.index) || !predicate(entry.stack.itemId)) continue;

    usedSlots.add(entry.index);
    matchedSlots.push(entry.index);
    matchedItems.push(entry.stack);

    const match = matchShapelessIngredients(
      occupied,
      ingredientPredicates,
      ingredientIndex + 1,
      usedSlots,
      matchedSlots,
      matchedItems,
    );
    if (match) return match;

    matchedItems.pop();
    matchedSlots.pop();
    usedSlots.delete(entry.index);
  }

  return null;
}

function matchShapedAt(grid, pattern, ingredientPredicates, offsetX, offsetY, width, height) {
  const matchedSlots = [];
  for (let gy = 0; gy < height; gy += 1) {
    for (let gx = 0; gx < width; gx += 1) {
      const gridIndex = gy * width + gx;
      const stack = grid[gridIndex];
      const px = gx - offsetX;
      const py = gy - offsetY;
      const ingredientName = pattern[py]?.[px] ?? null;
      if (!ingredientName) {
        if (stack) return null;
        continue;
      }

      const predicate = ingredientPredicates[ingredientName];
      if (!stack || !predicate?.(stack.itemId)) return null;
      matchedSlots.push(gridIndex);
    }
  }
  return matchedSlots;
}

function normalizeCraftingGrid(slots, width, height) {
  const size = width * height;
  const grid = new Array(size).fill(null);
  for (let index = 0; index < Math.min(size, slots?.length ?? 0); index += 1) {
    grid[index] = normalizeItemStack(slots[index]);
  }
  return grid;
}

function normalizePattern(pattern) {
  if (!Array.isArray(pattern)) return [];

  const rows = pattern.map((row) => (
    Array.isArray(row) ? row.map((cell) => cell || null) : []
  ));
  let top = 0;
  let bottom = rows.length - 1;
  while (top <= bottom && !rowHasIngredient(rows[top])) top += 1;
  while (bottom >= top && !rowHasIngredient(rows[bottom])) bottom -= 1;
  if (top > bottom) return [];

  let left = Infinity;
  let right = -1;
  for (let y = top; y <= bottom; y += 1) {
    for (let x = 0; x < rows[y].length; x += 1) {
      if (!rows[y][x]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  if (!Number.isFinite(left)) return [];

  const normalized = [];
  for (let y = top; y <= bottom; y += 1) {
    const row = [];
    for (let x = left; x <= right; x += 1) {
      row.push(rows[y][x] ?? null);
    }
    normalized.push(row);
  }
  return normalized;
}

function rowHasIngredient(row) {
  return Array.isArray(row) && row.some(Boolean);
}

function itemPredicate(itemIds) {
  const accepted = new Set(Array.isArray(itemIds) ? itemIds : [itemIds]);
  return (itemId) => accepted.has(itemId);
}
