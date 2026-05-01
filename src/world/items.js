import {
  BLOCKS,
  BlockId,
  getBlock,
  isKnownBlockId,
} from "./blocks.js";
import {
  TEXTURE_IDS,
  itemIconTextureId,
} from "../assets/textureManifest.js";

export const ItemUseAction = Object.freeze({
  NONE: "none",
  PLACE_BLOCK: "placeBlock",
  EAT: "eat",
  TOOL: "tool",
  WEAPON: "weapon",
  ARMOR: "armor",
  BOW: "bow",
  FISHING_ROD: "fishingRod",
  DRINK: "drink",
  BUCKET: "bucket",
});

export const ItemId = Object.freeze({
  ...BlockId,
  GRASS_ITEM: BlockId.GRASS_BLOCK,
  COBBLESTONE_ITEM: BlockId.COBBLESTONE,
  OAK_LOG_ITEM: BlockId.OAK_LOG,
  OAK_LEAVES_ITEM: BlockId.OAK_LEAVES,
  OAK_PLANKS_ITEM: BlockId.OAK_PLANKS,
  STICK: 256,
  COAL: 257,
  CHARCOAL: 258,
  IRON_INGOT: 259,
  GOLD_INGOT: 260,
  DIAMOND: 261,
  REDSTONE_DUST: 262,
  LAPIS_LAZULI: 263,
  WHEAT: 264,
  WHEAT_SEEDS: 265,
  APPLE: 266,
  BREAD: 267,
  RAW_BEEF: 268,
  COOKED_BEEF: 269,
  RAW_PORKCHOP: 270,
  COOKED_PORKCHOP: 271,
  WHITE_DYE: 272,
  ORANGE_DYE: 273,
  MAGENTA_DYE: 274,
  LIGHT_BLUE_DYE: 275,
  YELLOW_DYE: 276,
  LIME_DYE: 277,
  PINK_DYE: 278,
  GRAY_DYE: 279,
  LIGHT_GRAY_DYE: 280,
  CYAN_DYE: 281,
  PURPLE_DYE: 282,
  BLUE_DYE: 283,
  BROWN_DYE: 284,
  GREEN_DYE: 285,
  RED_DYE: 286,
  BLACK_DYE: 287,
  EMERALD: 288,
  LEATHER: 289,
  FEATHER: 290,
  RAW_CHICKEN: 291,
  COOKED_CHICKEN: 292,
  WOODEN_PICKAXE: 300,
  STONE_PICKAXE: 301,
  IRON_PICKAXE: 302,
  DIAMOND_PICKAXE: 303,
  GOLDEN_PICKAXE: 304,
  WOODEN_AXE: 305,
  STONE_AXE: 306,
  IRON_AXE: 307,
  DIAMOND_AXE: 308,
  GOLDEN_AXE: 309,
  WOODEN_SHOVEL: 310,
  STONE_SHOVEL: 311,
  IRON_SHOVEL: 312,
  DIAMOND_SHOVEL: 313,
  GOLDEN_SHOVEL: 314,
  WOODEN_HOE: 315,
  STONE_HOE: 316,
  IRON_HOE: 317,
  DIAMOND_HOE: 318,
  GOLDEN_HOE: 319,
  WOODEN_SWORD: 320,
  STONE_SWORD: 321,
  IRON_SWORD: 322,
  DIAMOND_SWORD: 323,
  GOLDEN_SWORD: 324,
  LEATHER_HELMET: 340,
  LEATHER_CHESTPLATE: 341,
  LEATHER_LEGGINGS: 342,
  LEATHER_BOOTS: 343,
  IRON_HELMET: 344,
  IRON_CHESTPLATE: 345,
  IRON_LEGGINGS: 346,
  IRON_BOOTS: 347,
  DIAMOND_HELMET: 348,
  DIAMOND_CHESTPLATE: 349,
  DIAMOND_LEGGINGS: 350,
  DIAMOND_BOOTS: 351,
  GOLDEN_HELMET: 352,
  GOLDEN_CHESTPLATE: 353,
  GOLDEN_LEGGINGS: 354,
  GOLDEN_BOOTS: 355,
  BOW: 360,
  ARROW: 361,
  FISHING_ROD: 362,
  BONE: 363,
  GUNPOWDER: 364,
  STRING: 365,
  BUCKET: 366,
  SADDLE: 367,
  NAME_TAG: 368,
  MUSIC_DISC_13: 369,
  MUSIC_DISC_CAT: 370,
  GOLDEN_APPLE: 371,
  IRON_HORSE_ARMOR: 372,
  GOLDEN_HORSE_ARMOR: 373,
  DIAMOND_HORSE_ARMOR: 374,
  ENCHANTED_BOOK: 375,
  FLINT: 376,
  FLINT_AND_STEEL: 377,
  SHEARS: 378,
  COMPASS: 379,
  MINECART: 380,
  GOLD_NUGGET: 381,
  CLOCK: 382,
  PAPER: 383,
  BOOK: 384,
  SUGAR: 385,
  BLAZE_ROD: 386,
  NETHER_WART: 387,
  GLASS_BOTTLE: 388,
  POTION: 389,
  RAW_FISH: 390,
  RAW_SALMON: 391,
  CLOWNFISH: 392,
  PUFFERFISH: 393,
  COOKED_FISH: 394,
  COOKED_SALMON: 395,
  MELON_SLICE: 396,
  CARROT: 397,
  POTATO: 398,
  BAKED_POTATO: 399,
  PUMPKIN_PIE: 400,
  COOKIE: 401,
  ROTTEN_FLESH: 402,
  ENDER_PEARL: 403,
  SLIMEBALL: 404,
  SPIDER_EYE: 405,
  WATER_BUCKET: 406,
  LAVA_BUCKET: 407,
  EGG: 408,
});

const DEFAULT_ITEM = Object.freeze({
  key: "unknown",
  name: "Unknown Item",
  maxStack: 64,
  durability: 0,
  useAction: ItemUseAction.NONE,
  placeBlockId: null,
  toolClass: null,
  harvestLevel: 0,
  toolSpeed: 1,
  attackDamage: 1,
  foodValues: null,
  armorValues: null,
  burnTime: 0,
  textureId: TEXTURE_IDS.ITEM_GENERIC,
  swatch: "#ff00ff",
});

function defineItem(definition) {
  return Object.freeze({
    ...DEFAULT_ITEM,
    ...definition,
    displayName: definition.name,
  });
}

function blockItem(block) {
  return defineItem({
    id: block.id,
    key: block.key,
    name: block.name,
    maxStack: block.id === BlockId.AIR ? 0 : 64,
    useAction: block.id === BlockId.AIR ? ItemUseAction.NONE : ItemUseAction.PLACE_BLOCK,
    placeBlockId: block.id === BlockId.AIR ? null : block.id,
    textureId: textureForBlockItem(block),
    swatch: block.swatch,
  });
}

function textureForBlockItem(block) {
  return usableTextureSlot(block.textureSlots.all)
    ?? usableTextureSlot(block.textureSlots.side)
    ?? usableTextureSlot(block.textureSlots.top)
    ?? usableTextureSlot(block.textureSlots.bottom)
    ?? TEXTURE_IDS.MISSING;
}

function usableTextureSlot(textureId) {
  return textureId && textureId !== TEXTURE_IDS.MISSING ? textureId : null;
}

function simpleItem(id, key, name, swatch, overrides = {}) {
  return defineItem({
    id,
    key,
    name,
    swatch,
    textureId: itemIconTextureId(key),
    ...overrides,
  });
}

function food(id, key, name, swatch, hunger, saturation, foodExtras = {}) {
  const {
    textureId,
    ...foodValues
  } = foodExtras;
  return simpleItem(id, key, name, swatch, {
    useAction: ItemUseAction.EAT,
    ...(textureId ? { textureId } : {}),
    foodValues: { hunger, saturation, ...foodValues },
  });
}

function tool(id, key, name, toolClass, harvestLevel, durability, swatch, toolSpeed, attackDamage = 1) {
  return simpleItem(id, key, name, swatch, {
    maxStack: 1,
    durability,
    useAction: toolClass === "sword" ? ItemUseAction.WEAPON : ItemUseAction.TOOL,
    toolClass,
    harvestLevel,
    toolSpeed,
    attackDamage,
  });
}

function armor(id, key, name, slot, defense, durability, swatch) {
  return simpleItem(id, key, name, swatch, {
    maxStack: 1,
    durability,
    useAction: ItemUseAction.ARMOR,
    armorValues: { slot, defense },
  });
}

const LEATHER_ARMOR_ITEM_IDS = new Set([
  ItemId.LEATHER_HELMET,
  ItemId.LEATHER_CHESTPLATE,
  ItemId.LEATHER_LEGGINGS,
  ItemId.LEATHER_BOOTS,
]);

const ITEM_DEFINITIONS = [
  ...BLOCKS.filter(Boolean).map((block) => blockItem(block)),
  simpleItem(ItemId.STICK, "stick", "Stick", "#9a6a3c", { burnTime: 100 }),
  simpleItem(ItemId.COAL, "coal", "Coal", "#2c2c2c", { burnTime: 1600 }),
  simpleItem(ItemId.CHARCOAL, "charcoal", "Charcoal", "#3d352f", { burnTime: 1600 }),
  simpleItem(ItemId.IRON_INGOT, "iron_ingot", "Iron Ingot", "#d8d8d8"),
  simpleItem(ItemId.GOLD_INGOT, "gold_ingot", "Gold Ingot", "#f0c34a"),
  simpleItem(ItemId.DIAMOND, "diamond", "Diamond", "#55d6d6"),
  simpleItem(ItemId.REDSTONE_DUST, "redstone_dust", "Redstone Dust", "#b4282f", {
    useAction: ItemUseAction.PLACE_BLOCK,
    placeBlockId: BlockId.REDSTONE_WIRE,
  }),
  simpleItem(ItemId.LAPIS_LAZULI, "lapis_lazuli", "Lapis Lazuli", "#2c4fb3"),
  simpleItem(ItemId.EMERALD, "emerald", "Emerald", "#31b35e"),
  simpleItem(ItemId.LEATHER, "leather", "Leather", "#8b5a2b", {
    textureId: TEXTURE_IDS.ITEM_LEATHER,
  }),
  simpleItem(ItemId.FEATHER, "feather", "Feather", "#e8e5d7", {
    textureId: TEXTURE_IDS.ITEM_FEATHER,
  }),
  simpleItem(ItemId.BONE, "bone", "Bone", "#e6e0c8", {
    textureId: TEXTURE_IDS.ITEM_BONE,
  }),
  simpleItem(ItemId.GUNPOWDER, "gunpowder", "Gunpowder", "#4d4d4d", {
    textureId: TEXTURE_IDS.ITEM_GUNPOWDER,
  }),
  simpleItem(ItemId.STRING, "string", "String", "#d8d8d8", {
    textureId: TEXTURE_IDS.ITEM_STRING,
  }),
  simpleItem(ItemId.FLINT, "flint", "Flint", "#454545"),
  simpleItem(ItemId.FLINT_AND_STEEL, "flint_and_steel", "Flint and Steel", "#9a9a9a", {
    maxStack: 1,
    durability: 64,
    useAction: ItemUseAction.TOOL,
  }),
  simpleItem(ItemId.SHEARS, "shears", "Shears", "#c6c6c6", {
    maxStack: 1,
    durability: 238,
    useAction: ItemUseAction.TOOL,
    toolClass: "shears",
    toolSpeed: 5,
  }),
  simpleItem(ItemId.COMPASS, "compass", "Compass", "#b4282f"),
  simpleItem(ItemId.MINECART, "minecart", "Minecart", "#777777", { maxStack: 1 }),
  simpleItem(ItemId.GOLD_NUGGET, "gold_nugget", "Gold Nugget", "#f0c34a"),
  simpleItem(ItemId.CLOCK, "clock", "Clock", "#d6b23c"),
  simpleItem(ItemId.PAPER, "paper", "Paper", "#f3f0dc"),
  simpleItem(ItemId.BOOK, "book", "Book", "#7a4b2e"),
  simpleItem(ItemId.SUGAR, "sugar", "Sugar", "#f7f7ef", {
    textureId: TEXTURE_IDS.ITEM_SUGAR,
  }),
  simpleItem(ItemId.BLAZE_ROD, "blaze_rod", "Blaze Rod", "#d99625"),
  simpleItem(ItemId.NETHER_WART, "nether_wart", "Nether Wart", "#7d1d29"),
  simpleItem(ItemId.GLASS_BOTTLE, "glass_bottle", "Glass Bottle", "#bce8f2", {
    textureId: TEXTURE_IDS.ITEM_GLASS_BOTTLE,
  }),
  simpleItem(ItemId.POTION, "potion", "Potion", "#3f7dbf", {
    maxStack: 1,
    useAction: ItemUseAction.DRINK,
  }),
  food(ItemId.RAW_FISH, "raw_fish", "Raw Fish", "#6d9db4", 2, 0.4),
  food(ItemId.RAW_SALMON, "raw_salmon", "Raw Salmon", "#d77b5f", 2, 0.4),
  food(ItemId.CLOWNFISH, "clownfish", "Clownfish", "#f0a13a", 1, 0.2),
  food(ItemId.PUFFERFISH, "pufferfish", "Pufferfish", "#b6a452", 1, 0.2, {
    effects: [
      { id: "hunger", durationTicks: 300, amplifier: 2 },
      { id: "poison", durationTicks: 1200, amplifier: 3 },
      { id: "nausea", durationTicks: 300, amplifier: 1 },
    ],
  }),
  food(ItemId.COOKED_FISH, "cooked_fish", "Cooked Fish", "#c49a68", 5, 6),
  food(ItemId.COOKED_SALMON, "cooked_salmon", "Cooked Salmon", "#d9906a", 6, 9.6),
  simpleItem(ItemId.BUCKET, "bucket", "Bucket", "#b8bec4", {
    maxStack: 16,
    useAction: ItemUseAction.BUCKET,
  }),
  simpleItem(ItemId.WATER_BUCKET, "water_bucket", "Water Bucket", "#3f7dbf", {
    maxStack: 1,
    useAction: ItemUseAction.BUCKET,
  }),
  simpleItem(ItemId.LAVA_BUCKET, "lava_bucket", "Lava Bucket", "#e45b21", {
    maxStack: 1,
    useAction: ItemUseAction.BUCKET,
  }),
  simpleItem(ItemId.SADDLE, "saddle", "Saddle", "#8b4f2d", { maxStack: 1 }),
  simpleItem(ItemId.NAME_TAG, "name_tag", "Name Tag", "#d7c895"),
  simpleItem(ItemId.MUSIC_DISC_13, "music_disc_13", "Music Disc 13", "#2f3b2f", { maxStack: 1 }),
  simpleItem(ItemId.MUSIC_DISC_CAT, "music_disc_cat", "Music Disc Cat", "#3b6b3b", { maxStack: 1 }),
  simpleItem(ItemId.IRON_HORSE_ARMOR, "iron_horse_armor", "Iron Horse Armor", "#c6c6c6", { maxStack: 1 }),
  simpleItem(ItemId.GOLDEN_HORSE_ARMOR, "golden_horse_armor", "Golden Horse Armor", "#f0c34a", { maxStack: 1 }),
  simpleItem(ItemId.DIAMOND_HORSE_ARMOR, "diamond_horse_armor", "Diamond Horse Armor", "#55d6d6", { maxStack: 1 }),
  simpleItem(ItemId.ENCHANTED_BOOK, "enchanted_book", "Enchanted Book", "#8d5a3b", { maxStack: 1 }),
  simpleItem(ItemId.WHEAT, "wheat", "Wheat", "#d2b34c"),
  simpleItem(ItemId.WHEAT_SEEDS, "wheat_seeds", "Wheat Seeds", "#8aa84f"),
  food(ItemId.APPLE, "apple", "Apple", "#b73535", 4, 2.4),
  food(ItemId.GOLDEN_APPLE, "golden_apple", "Golden Apple", "#f0c34a", 4, 9.6),
  food(ItemId.BREAD, "bread", "Bread", "#c78b3f", 5, 6),
  food(ItemId.MELON_SLICE, "melon_slice", "Melon Slice", "#d86161", 2, 1.2),
  food(ItemId.CARROT, "carrot", "Carrot", "#e1782e", 3, 3.6),
  food(ItemId.POTATO, "potato", "Potato", "#b89a54", 1, 0.6),
  food(ItemId.BAKED_POTATO, "baked_potato", "Baked Potato", "#c28a48", 5, 6),
  food(ItemId.PUMPKIN_PIE, "pumpkin_pie", "Pumpkin Pie", "#d2863d", 8, 4.8),
  food(ItemId.COOKIE, "cookie", "Cookie", "#9b6a3c", 2, 0.4),
  simpleItem(ItemId.EGG, "egg", "Egg", "#f7f1d7", {
    maxStack: 16,
    textureId: TEXTURE_IDS.ITEM_EGG,
  }),
  food(ItemId.ROTTEN_FLESH, "rotten_flesh", "Rotten Flesh", "#7b4a36", 4, 0.8, {
    textureId: TEXTURE_IDS.ITEM_ROTTEN_FLESH,
    effects: [{ id: "hunger", durationTicks: 600, amplifier: 0 }],
  }),
  simpleItem(ItemId.ENDER_PEARL, "ender_pearl", "Ender Pearl", "#2aa38f", {
    maxStack: 16,
    textureId: TEXTURE_IDS.ITEM_ENDER_PEARL,
  }),
  simpleItem(ItemId.SLIMEBALL, "slimeball", "Slimeball", "#78c86f", {
    textureId: TEXTURE_IDS.ITEM_SLIMEBALL,
  }),
  food(ItemId.SPIDER_EYE, "spider_eye", "Spider Eye", "#7a1f32", 2, 3.2, {
    textureId: TEXTURE_IDS.ITEM_SPIDER_EYE,
    effects: [{ id: "poison", durationTicks: 100, amplifier: 0 }],
  }),
  food(ItemId.RAW_BEEF, "raw_beef", "Raw Beef", "#b54b45", 3, 1.8, {
    textureId: TEXTURE_IDS.ITEM_RAW_BEEF,
  }),
  food(ItemId.COOKED_BEEF, "cooked_beef", "Cooked Beef", "#7a3f2a", 8, 12.8, {
    textureId: TEXTURE_IDS.ITEM_COOKED_BEEF,
  }),
  food(ItemId.RAW_PORKCHOP, "raw_porkchop", "Raw Porkchop", "#d47b74", 3, 1.8, {
    textureId: TEXTURE_IDS.ITEM_RAW_PORKCHOP,
  }),
  food(ItemId.COOKED_PORKCHOP, "cooked_porkchop", "Cooked Porkchop", "#b36a42", 8, 12.8, {
    textureId: TEXTURE_IDS.ITEM_COOKED_PORKCHOP,
  }),
  food(ItemId.RAW_CHICKEN, "raw_chicken", "Raw Chicken", "#d8b7a3", 2, 1.2, {
    textureId: TEXTURE_IDS.ITEM_RAW_CHICKEN,
  }),
  food(ItemId.COOKED_CHICKEN, "cooked_chicken", "Cooked Chicken", "#d59b62", 6, 7.2, {
    textureId: TEXTURE_IDS.ITEM_COOKED_CHICKEN,
  }),
  simpleItem(ItemId.WHITE_DYE, "white_dye", "White Dye", "#ecebe1"),
  simpleItem(ItemId.ORANGE_DYE, "orange_dye", "Orange Dye", "#d87f33"),
  simpleItem(ItemId.MAGENTA_DYE, "magenta_dye", "Magenta Dye", "#b24cd8"),
  simpleItem(ItemId.LIGHT_BLUE_DYE, "light_blue_dye", "Light Blue Dye", "#6699d8"),
  simpleItem(ItemId.YELLOW_DYE, "yellow_dye", "Yellow Dye", "#e5e533"),
  simpleItem(ItemId.LIME_DYE, "lime_dye", "Lime Dye", "#7fcc19"),
  simpleItem(ItemId.PINK_DYE, "pink_dye", "Pink Dye", "#f27fa5"),
  simpleItem(ItemId.GRAY_DYE, "gray_dye", "Gray Dye", "#4c4c4c"),
  simpleItem(ItemId.LIGHT_GRAY_DYE, "light_gray_dye", "Light Gray Dye", "#999999"),
  simpleItem(ItemId.CYAN_DYE, "cyan_dye", "Cyan Dye", "#4c7f99"),
  simpleItem(ItemId.PURPLE_DYE, "purple_dye", "Purple Dye", "#7f3fb2"),
  simpleItem(ItemId.BLUE_DYE, "blue_dye", "Blue Dye", "#334cb2"),
  simpleItem(ItemId.BROWN_DYE, "brown_dye", "Brown Dye", "#664c33"),
  simpleItem(ItemId.GREEN_DYE, "green_dye", "Green Dye", "#667f33"),
  simpleItem(ItemId.RED_DYE, "red_dye", "Red Dye", "#993333"),
  simpleItem(ItemId.BLACK_DYE, "black_dye", "Black Dye", "#191919"),
  tool(ItemId.WOODEN_PICKAXE, "wooden_pickaxe", "Wooden Pickaxe", "pickaxe", 0, 59, "#9a6a3c", 2, 2),
  tool(ItemId.STONE_PICKAXE, "stone_pickaxe", "Stone Pickaxe", "pickaxe", 1, 131, "#7a7a7a", 4, 3),
  tool(ItemId.IRON_PICKAXE, "iron_pickaxe", "Iron Pickaxe", "pickaxe", 2, 250, "#c6c6c6", 6, 4),
  tool(ItemId.DIAMOND_PICKAXE, "diamond_pickaxe", "Diamond Pickaxe", "pickaxe", 3, 1561, "#55d6d6", 8, 5),
  tool(ItemId.GOLDEN_PICKAXE, "golden_pickaxe", "Golden Pickaxe", "pickaxe", 0, 32, "#f0c34a", 12, 2),
  tool(ItemId.WOODEN_AXE, "wooden_axe", "Wooden Axe", "axe", 0, 59, "#9a6a3c", 2, 3),
  tool(ItemId.STONE_AXE, "stone_axe", "Stone Axe", "axe", 1, 131, "#7a7a7a", 4, 4),
  tool(ItemId.IRON_AXE, "iron_axe", "Iron Axe", "axe", 2, 250, "#c6c6c6", 6, 5),
  tool(ItemId.DIAMOND_AXE, "diamond_axe", "Diamond Axe", "axe", 3, 1561, "#55d6d6", 8, 6),
  tool(ItemId.GOLDEN_AXE, "golden_axe", "Golden Axe", "axe", 0, 32, "#f0c34a", 12, 3),
  tool(ItemId.WOODEN_SHOVEL, "wooden_shovel", "Wooden Shovel", "shovel", 0, 59, "#9a6a3c", 2, 1),
  tool(ItemId.STONE_SHOVEL, "stone_shovel", "Stone Shovel", "shovel", 1, 131, "#7a7a7a", 4, 2),
  tool(ItemId.IRON_SHOVEL, "iron_shovel", "Iron Shovel", "shovel", 2, 250, "#c6c6c6", 6, 3),
  tool(ItemId.DIAMOND_SHOVEL, "diamond_shovel", "Diamond Shovel", "shovel", 3, 1561, "#55d6d6", 8, 4),
  tool(ItemId.GOLDEN_SHOVEL, "golden_shovel", "Golden Shovel", "shovel", 0, 32, "#f0c34a", 12, 1),
  tool(ItemId.WOODEN_HOE, "wooden_hoe", "Wooden Hoe", "hoe", 0, 59, "#9a6a3c", 2),
  tool(ItemId.STONE_HOE, "stone_hoe", "Stone Hoe", "hoe", 1, 131, "#7a7a7a", 4),
  tool(ItemId.IRON_HOE, "iron_hoe", "Iron Hoe", "hoe", 2, 250, "#c6c6c6", 6),
  tool(ItemId.DIAMOND_HOE, "diamond_hoe", "Diamond Hoe", "hoe", 3, 1561, "#55d6d6", 8),
  tool(ItemId.GOLDEN_HOE, "golden_hoe", "Golden Hoe", "hoe", 0, 32, "#f0c34a", 12),
  tool(ItemId.WOODEN_SWORD, "wooden_sword", "Wooden Sword", "sword", 0, 59, "#9a6a3c", 2, 4),
  tool(ItemId.STONE_SWORD, "stone_sword", "Stone Sword", "sword", 1, 131, "#7a7a7a", 4, 5),
  tool(ItemId.IRON_SWORD, "iron_sword", "Iron Sword", "sword", 2, 250, "#c6c6c6", 6, 6),
  tool(ItemId.DIAMOND_SWORD, "diamond_sword", "Diamond Sword", "sword", 3, 1561, "#55d6d6", 8, 7),
  tool(ItemId.GOLDEN_SWORD, "golden_sword", "Golden Sword", "sword", 0, 32, "#f0c34a", 12, 4),
  armor(ItemId.LEATHER_HELMET, "leather_helmet", "Leather Helmet", "head", 1, 55, "#8b5a2b"),
  armor(ItemId.LEATHER_CHESTPLATE, "leather_chestplate", "Leather Chestplate", "chest", 3, 80, "#8b5a2b"),
  armor(ItemId.LEATHER_LEGGINGS, "leather_leggings", "Leather Leggings", "legs", 2, 75, "#8b5a2b"),
  armor(ItemId.LEATHER_BOOTS, "leather_boots", "Leather Boots", "feet", 1, 65, "#8b5a2b"),
  armor(ItemId.IRON_HELMET, "iron_helmet", "Iron Helmet", "head", 2, 165, "#c6c6c6"),
  armor(ItemId.IRON_CHESTPLATE, "iron_chestplate", "Iron Chestplate", "chest", 6, 240, "#c6c6c6"),
  armor(ItemId.IRON_LEGGINGS, "iron_leggings", "Iron Leggings", "legs", 5, 225, "#c6c6c6"),
  armor(ItemId.IRON_BOOTS, "iron_boots", "Iron Boots", "feet", 2, 195, "#c6c6c6"),
  armor(ItemId.DIAMOND_HELMET, "diamond_helmet", "Diamond Helmet", "head", 3, 363, "#55d6d6"),
  armor(ItemId.DIAMOND_CHESTPLATE, "diamond_chestplate", "Diamond Chestplate", "chest", 8, 528, "#55d6d6"),
  armor(ItemId.DIAMOND_LEGGINGS, "diamond_leggings", "Diamond Leggings", "legs", 6, 495, "#55d6d6"),
  armor(ItemId.DIAMOND_BOOTS, "diamond_boots", "Diamond Boots", "feet", 3, 429, "#55d6d6"),
  armor(ItemId.GOLDEN_HELMET, "golden_helmet", "Golden Helmet", "head", 2, 77, "#f0c34a"),
  armor(ItemId.GOLDEN_CHESTPLATE, "golden_chestplate", "Golden Chestplate", "chest", 5, 112, "#f0c34a"),
  armor(ItemId.GOLDEN_LEGGINGS, "golden_leggings", "Golden Leggings", "legs", 3, 105, "#f0c34a"),
  armor(ItemId.GOLDEN_BOOTS, "golden_boots", "Golden Boots", "feet", 1, 91, "#f0c34a"),
  simpleItem(ItemId.BOW, "bow", "Bow", "#8a5b35", { maxStack: 1, durability: 384, useAction: ItemUseAction.BOW }),
  simpleItem(ItemId.ARROW, "arrow", "Arrow", "#d8d8d8", {
    textureId: TEXTURE_IDS.ITEM_ARROW,
  }),
  simpleItem(ItemId.FISHING_ROD, "fishing_rod", "Fishing Rod", "#9a6a3c", {
    maxStack: 1,
    durability: 64,
    useAction: ItemUseAction.FISHING_ROD,
  }),
];

export const ITEMS = [];
export const ITEMS_BY_KEY = new Map();

for (const item of ITEM_DEFINITIONS) {
  ITEMS[item.id] = item;
  ITEMS_BY_KEY.set(item.key, item);
}

export const UNKNOWN_ITEM = Object.freeze({
  ...DEFAULT_ITEM,
  id: -1,
  key: "unknown",
  name: "Unknown Item",
  displayName: "Unknown Item",
  textureId: TEXTURE_IDS.MISSING,
});

const MAX_ITEM_ID = Math.max(...ITEM_DEFINITIONS.map((item) => item.id));

export const ITEM_MAX_STACK = new Uint16Array(MAX_ITEM_ID + 1);
export const ITEM_DURABILITY = new Uint16Array(MAX_ITEM_ID + 1);
export const ITEM_PLACE_BLOCK = new Int16Array(MAX_ITEM_ID + 1).fill(-1);
export const ITEM_HARVEST_LEVEL = new Int8Array(MAX_ITEM_ID + 1);
export const ITEM_BURN_TIME = new Uint16Array(MAX_ITEM_ID + 1);

for (const item of ITEM_DEFINITIONS) {
  ITEM_MAX_STACK[item.id] = item.maxStack;
  ITEM_DURABILITY[item.id] = item.durability;
  ITEM_PLACE_BLOCK[item.id] = item.placeBlockId ?? -1;
  ITEM_HARVEST_LEVEL[item.id] = item.harvestLevel;
  ITEM_BURN_TIME[item.id] = item.burnTime;
}

export function getItem(id) {
  return ITEMS[id] || UNKNOWN_ITEM;
}

export function getItemByKey(key) {
  return ITEMS_BY_KEY.get(key) || UNKNOWN_ITEM;
}

export function isKnownItemId(id) {
  return Boolean(ITEMS[id]);
}

export function getPlaceBlockId(itemId) {
  const blockId = ITEM_PLACE_BLOCK[itemId] ?? -1;
  return isKnownBlockId(blockId) ? blockId : null;
}

export function isPlaceableItem(itemId) {
  return getPlaceBlockId(itemId) != null;
}

export function getItemSwatch(itemId, metadata = 0) {
  const item = getItem(itemId);
  if (item.id === ItemId.POTION) {
    return potionSwatch(metadata);
  }
  if (LEATHER_ARMOR_ITEM_IDS.has(item.id) && metadata > 0) {
    return `#${(metadata & 0xffffff).toString(16).padStart(6, "0")}`;
  }
  if (item.placeBlockId != null) {
    return getBlock(item.placeBlockId).swatch;
  }
  return item.swatch;
}

export function getItemTextureId(itemId) {
  return getItem(itemId).textureId;
}

export function getFoodValues(itemId) {
  return getItem(itemId).foodValues;
}

export function getArmorValues(itemId) {
  return getItem(itemId).armorValues;
}

export function getAttackDamage(itemId) {
  const stack = typeof itemId === "object" && itemId ? itemId : null;
  const id = stack?.itemId ?? itemId;
  const baseDamage = Math.max(1, Number(getItem(id).attackDamage) || 1);
  return baseDamage + getStackSharpnessBonus(stack);
}

export function shouldDamageItemOnMelee(itemId) {
  const stack = typeof itemId === "object" && itemId ? itemId : null;
  const id = stack?.itemId ?? itemId;
  const item = getItem(id);
  return Boolean(item.toolClass && item.durability > 0);
}

function potionSwatch(metadata = 0) {
  switch (metadata) {
    case 16:
      return "#6b5fb7";
    case 8194:
      return "#8fd7ff";
    default:
      return "#3f7dbf";
  }
}

function getStackSharpnessBonus(stack) {
  if (!Array.isArray(stack?.enchantments)) return 0;
  const entry = stack.enchantments.find((enchantment) => enchantment?.id === "sharpness");
  const level = Math.max(0, Math.min(5, Math.floor(Number(entry?.level) || 0)));
  return level > 0 ? level * 1.25 : 0;
}
