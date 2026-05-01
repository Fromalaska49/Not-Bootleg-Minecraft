export const TEXTURE_SIZE = 16;
export const MISSING_TEXTURE_ID = "missing";

const GENERATED_TEXTURE_FILE = "src/assets/textureManifest.js";
const ORIGINAL_SOURCE = `Original 16x16-style procedural texture generated at runtime from ${GENERATED_TEXTURE_FILE}`;
const ORIGINAL_AUTHOR = "Not Bootleg Minecraft";
const ORIGINAL_LICENSE = "CC0-1.0";

export const TEXTURE_IDS = Object.freeze({
  MISSING: MISSING_TEXTURE_ID,
  GRASS_TOP: "grass_top",
  GRASS_SIDE: "grass_side",
  DIRT: "dirt",
  STONE: "stone",
  WOOD_SIDE: "wood_side",
  WOOD_TOP: "wood_top",
  OAK_LOG_SIDE: "oak_log_side",
  OAK_LOG_TOP: "oak_log_top",
  SPRUCE_LOG_SIDE: "spruce_log_side",
  SPRUCE_LOG_TOP: "spruce_log_top",
  BIRCH_LOG_SIDE: "birch_log_side",
  BIRCH_LOG_TOP: "birch_log_top",
  JUNGLE_LOG_SIDE: "jungle_log_side",
  JUNGLE_LOG_TOP: "jungle_log_top",
  ACACIA_LOG_SIDE: "acacia_log_side",
  ACACIA_LOG_TOP: "acacia_log_top",
  DARK_OAK_LOG_SIDE: "dark_oak_log_side",
  DARK_OAK_LOG_TOP: "dark_oak_log_top",
  LEAVES: "leaves",
  SAND: "sand",
  WATER: "water",
  BEDROCK: "bedrock",
  COBBLE: "cobble",
  MOSSY_COBBLE: "mossy_cobble",
  PLANKS: "planks",
  GLASS: "glass",
  CLAY: "clay",
  LAVA: "lava",
  TORCH: "torch",
  REDSTONE_TORCH: "redstone_torch",
  PLANT: "plant",
  OAK_SAPLING: "oak_sapling",
  SUGAR_CANE: "sugar_cane",
  POPPY: "poppy",
  DANDELION: "dandelion",
  TALL_GRASS: "tall_grass",
  FERN: "fern",
  DEAD_BUSH: "dead_bush",
  BROWN_MUSHROOM: "brown_mushroom",
  RED_MUSHROOM: "red_mushroom",
  LILY_PAD: "lily_pad",
  CACTUS: "cactus",
  PUMPKIN: "pumpkin",
  MELON: "melon",
  COAL_ORE: "coal_ore",
  IRON_ORE: "iron_ore",
  GOLD_ORE: "gold_ore",
  REDSTONE_ORE: "redstone_ore",
  LAPIS_ORE: "lapis_ore",
  DIAMOND_ORE: "diamond_ore",
  EMERALD_ORE: "emerald_ore",
  SNOW: "snow",
  SPAWNER: "spawner",
  ITEM_RAW_BEEF: "item_raw_beef",
  ITEM_COOKED_BEEF: "item_cooked_beef",
  ITEM_RAW_PORKCHOP: "item_raw_porkchop",
  ITEM_COOKED_PORKCHOP: "item_cooked_porkchop",
  ITEM_RAW_CHICKEN: "item_raw_chicken",
  ITEM_COOKED_CHICKEN: "item_cooked_chicken",
  ITEM_LEATHER: "item_leather",
  ITEM_FEATHER: "item_feather",
  ITEM_BONE: "item_bone",
  ITEM_GUNPOWDER: "item_gunpowder",
  ITEM_STRING: "item_string",
  ITEM_ROTTEN_FLESH: "item_rotten_flesh",
  ITEM_ENDER_PEARL: "item_ender_pearl",
  ITEM_SLIMEBALL: "item_slimeball",
  ITEM_SPIDER_EYE: "item_spider_eye",
  ITEM_ARROW: "item_arrow",
  ITEM_EGG: "item_egg",
  ITEM_SUGAR: "item_sugar",
  ITEM_GLASS_BOTTLE: "item_glass_bottle",
  ITEM_GENERIC: "item_generic",
});

function generatedTexture(id, pattern) {
  return Object.freeze({
    id,
    filePath: GENERATED_TEXTURE_FILE,
    generated: true,
    author: ORIGINAL_AUTHOR,
    source: ORIGINAL_SOURCE,
    license: ORIGINAL_LICENSE,
    width: TEXTURE_SIZE,
    height: TEXTURE_SIZE,
    pattern: Object.freeze(pattern),
  });
}

function itemIconTexture(id, shape, primary, secondary, accent = "#ffffff") {
  return generatedTexture(id, {
    type: "item_icon",
    shape,
    primary,
    secondary,
    accent,
  });
}

export function itemIconTextureId(key) {
  return `item_icon_${key}`;
}

function darkenHexColor(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!match) return "#222222";
  const value = Number.parseInt(match[1], 16);
  const r = Math.max(0, Math.round(((value >> 16) & 0xff) * 0.55));
  const g = Math.max(0, Math.round(((value >> 8) & 0xff) * 0.55));
  const b = Math.max(0, Math.round((value & 0xff) * 0.55));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

const WOOD_ITEM_COLOR = "#9a6a3c";
const STONE_ITEM_COLOR = "#7a7a7a";
const IRON_ITEM_COLOR = "#d8d8d8";
const DIAMOND_ITEM_COLOR = "#55d6d6";
const GOLD_ITEM_COLOR = "#f0c34a";
const LEATHER_ITEM_COLOR = "#8b5a2b";
const STRING_ITEM_COLOR = "#d8d8d8";
const REDSTONE_ITEM_COLOR = "#b4282f";
const LAPIS_ITEM_COLOR = "#2c4fb3";
const EMERALD_ITEM_COLOR = "#31b35e";

function toolTextureSpecs(tierKey, color, secondary = WOOD_ITEM_COLOR) {
  return [
    [`${tierKey}_pickaxe`, "pickaxe", color, secondary, "#f7f3c0"],
    [`${tierKey}_axe`, "axe", color, secondary, "#f7f3c0"],
    [`${tierKey}_shovel`, "shovel", color, secondary, "#f7f3c0"],
    [`${tierKey}_hoe`, "hoe", color, secondary, "#f7f3c0"],
    [`${tierKey}_sword`, "sword", color, secondary, "#f7f3c0"],
  ];
}

function armorTextureSpecs(materialKey, color) {
  const secondary = darkenHexColor(color);
  return [
    [`${materialKey}_helmet`, "helmet", color, secondary, "#ffffff"],
    [`${materialKey}_chestplate`, "chestplate", color, secondary, "#ffffff"],
    [`${materialKey}_leggings`, "leggings", color, secondary, "#ffffff"],
    [`${materialKey}_boots`, "boots", color, secondary, "#ffffff"],
  ];
}

const ITEM_ICON_TEXTURE_SPECS = Object.freeze([
  ["stick", "stick", WOOD_ITEM_COLOR, "#5f391f", "#ffffff"],
  ["coal", "lump", "#2c2c2c", "#111111", "#777777"],
  ["charcoal", "lump", "#3d352f", "#1e1a16", "#777777"],
  ["iron_ingot", "ingot", IRON_ITEM_COLOR, "#8f9699", "#ffffff"],
  ["gold_ingot", "ingot", GOLD_ITEM_COLOR, "#a87918", "#fff2a0"],
  ["gold_nugget", "nugget", GOLD_ITEM_COLOR, "#a87918", "#fff2a0"],
  ["diamond", "gem", DIAMOND_ITEM_COLOR, "#2b9b9b", "#d8ffff"],
  ["emerald", "gem", EMERALD_ITEM_COLOR, "#16723b", "#9bffc0"],
  ["lapis_lazuli", "dye", LAPIS_ITEM_COLOR, "#172c73", "#8aa4ff"],
  ["redstone_dust", "dust", REDSTONE_ITEM_COLOR, "#65131a", "#ff6c70"],
  ["sugar", "dust", "#f7f7ef", "#cfcfc6", "#ffffff"],
  ["blaze_rod", "stick", "#d99625", "#8f5412", "#ffe188"],
  ["nether_wart", "lump", "#7d1d29", "#3f0c14", "#bb4151"],
  ["wheat", "wheat", "#d2b34c", "#8d6d20", "#f5dd7c"],
  ["wheat_seeds", "seeds", "#8aa84f", "#526a2c", "#d7e995"],
  ["apple", "apple", "#b73535", "#5f9138", "#ff8880"],
  ["golden_apple", "apple", GOLD_ITEM_COLOR, "#e5e533", "#fff2a0"],
  ["bread", "bread", "#c78b3f", "#8a5527", "#f0c27a"],
  ["melon_slice", "melon", "#d86161", "#2f8f3a", "#ffaaa0"],
  ["carrot", "carrot", "#e1782e", "#3f8f34", "#f7b16a"],
  ["potato", "lump", "#b89a54", "#6f5a2c", "#e0c37a"],
  ["baked_potato", "lump", "#c28a48", "#6a3f20", "#e8b068"],
  ["pumpkin_pie", "pie", "#d2863d", "#7d4a1f", "#ffd08a"],
  ["cookie", "cookie", "#9b6a3c", "#4d2f1f", "#d0a060"],
  ["egg", "egg", "#f7f1d7", "#c5b990", "#ffffff"],
  ["rotten_flesh", "rotten_flesh", "#7b4a36", "#3d5f25", "#a46a4c"],
  ["ender_pearl", "pearl", "#2aa38f", "#0f4f52", "#80e7d9"],
  ["slimeball", "slimeball", "#78c86f", "#3f8f34", "#c8ffc0"],
  ["spider_eye", "spider_eye", "#7a1f32", "#2a1022", "#d7c2bf"],
  ["raw_beef", "meat", "#b54b45", "#6f2826", "#f0aaa2"],
  ["cooked_beef", "meat", "#7a3f2a", "#3b2119", "#b06a45"],
  ["raw_porkchop", "meat", "#d47b74", "#8b3e44", "#f2b0a6"],
  ["cooked_porkchop", "meat", "#b36a42", "#6f3924", "#d49a61"],
  ["raw_chicken", "meat", "#d8b7a3", "#936d60", "#f0d8c8"],
  ["cooked_chicken", "meat", "#d59b62", "#93602d", "#f0c184"],
  ["leather", "hide", LEATHER_ITEM_COLOR, "#4c2d19", "#b47a42"],
  ["feather", "feather", "#e8e5d7", "#a8a088", "#ffffff"],
  ["bone", "bone", "#e6e0c8", "#9d977f", "#ffffff"],
  ["gunpowder", "dust", "#4d4d4d", "#242424", "#777777"],
  ["string", "string", STRING_ITEM_COLOR, "#8d8d8d", "#ffffff"],
  ["flint", "flint", "#454545", "#202020", "#858585"],
  ["flint_and_steel", "flint_steel", "#9a9a9a", "#353535", "#ffffff"],
  ["shears", "shears", "#c6c6c6", "#777777", "#ffffff"],
  ["compass", "compass", REDSTONE_ITEM_COLOR, IRON_ITEM_COLOR, "#ffffff"],
  ["clock", "clock", GOLD_ITEM_COLOR, "#5a4217", "#fff2a0"],
  ["minecart", "cart", "#777777", "#303030", "#c0c0c0"],
  ["bucket", "bucket", "#b8bec4", "#5f666d", "#ffffff"],
  ["water_bucket", "bucket", "#3f7dbf", "#5f666d", "#9ed7ff"],
  ["lava_bucket", "bucket", "#e45b21", "#5f666d", "#ffd36a"],
  ["paper", "paper", "#f3f0dc", "#b9b28f", "#ffffff"],
  ["book", "book", "#7a4b2e", "#d8c28a", "#ffffff"],
  ["glass_bottle", "bottle", "#bce8f2", "#5f8fa0", "#ffffff"],
  ["potion", "bottle", "#3f7dbf", "#244f8a", "#ffffff"],
  ["raw_fish", "fish", "#6d9db4", "#385f72", "#b5e0f0"],
  ["raw_salmon", "fish", "#d77b5f", "#8a3c32", "#ffc0a8"],
  ["clownfish", "fish", "#f0a13a", "#9a5418", "#fff2d0"],
  ["pufferfish", "fish", "#b6a452", "#75642a", "#eee18a"],
  ["cooked_fish", "fish", "#c49a68", "#7a5a33", "#e7c694"],
  ["cooked_salmon", "fish", "#d9906a", "#8a4a2f", "#ffc49a"],
  ["bow", "bow", WOOD_ITEM_COLOR, STRING_ITEM_COLOR, "#f7f3c0"],
  ["arrow", "arrow", "#c9c9b8", "#454545", "#ffffff"],
  ["fishing_rod", "rod", WOOD_ITEM_COLOR, STRING_ITEM_COLOR, "#ffffff"],
  ["saddle", "saddle", "#8b4f2d", "#3b2118", "#c0834a"],
  ["name_tag", "tag", "#d7c895", "#7a704e", "#ffffff"],
  ["music_disc_13", "disc", "#222222", "#d7d2a0", "#ffffff"],
  ["music_disc_cat", "disc", "#222222", "#3b9b55", "#ffffff"],
  ["iron_horse_armor", "horse_armor", IRON_ITEM_COLOR, "#777777", "#ffffff"],
  ["golden_horse_armor", "horse_armor", GOLD_ITEM_COLOR, "#8b6418", "#fff2a0"],
  ["diamond_horse_armor", "horse_armor", DIAMOND_ITEM_COLOR, "#2b9b9b", "#d8ffff"],
  ["enchanted_book", "book", "#8d5a3b", "#b970ff", "#ffffff"],
  ["white_dye", "dye", "#ecebe1", "#b8b8ac", "#ffffff"],
  ["orange_dye", "dye", "#d87f33", "#864515", "#ffc080"],
  ["magenta_dye", "dye", "#b24cd8", "#70238f", "#e5a0ff"],
  ["light_blue_dye", "dye", "#6699d8", "#335f93", "#b8d8ff"],
  ["yellow_dye", "dye", "#e5e533", "#969615", "#ffff9a"],
  ["lime_dye", "dye", "#7fcc19", "#4f8510", "#c8ff70"],
  ["pink_dye", "dye", "#f27fa5", "#a04466", "#ffc2d8"],
  ["gray_dye", "dye", "#4c4c4c", "#242424", "#888888"],
  ["light_gray_dye", "dye", "#999999", "#5c5c5c", "#d0d0d0"],
  ["cyan_dye", "dye", "#4c7f99", "#244b5c", "#99d8ef"],
  ["purple_dye", "dye", "#7f3fb2", "#4c226f", "#c090f0"],
  ["blue_dye", "dye", "#334cb2", "#17266b", "#8394ff"],
  ["brown_dye", "dye", "#664c33", "#332517", "#a07a52"],
  ["green_dye", "dye", "#667f33", "#35461a", "#a8c85f"],
  ["red_dye", "dye", "#993333", "#5f1a1a", "#e08080"],
  ["black_dye", "dye", "#191919", "#050505", "#5f5f5f"],
  ...toolTextureSpecs("wooden", WOOD_ITEM_COLOR),
  ...toolTextureSpecs("stone", STONE_ITEM_COLOR),
  ...toolTextureSpecs("iron", IRON_ITEM_COLOR),
  ...toolTextureSpecs("diamond", DIAMOND_ITEM_COLOR),
  ...toolTextureSpecs("golden", GOLD_ITEM_COLOR),
  ...armorTextureSpecs("leather", LEATHER_ITEM_COLOR),
  ...armorTextureSpecs("iron", IRON_ITEM_COLOR),
  ...armorTextureSpecs("diamond", DIAMOND_ITEM_COLOR),
  ...armorTextureSpecs("golden", GOLD_ITEM_COLOR),
]);

export const TEXTURE_MANIFEST = Object.freeze([
  generatedTexture(TEXTURE_IDS.MISSING, {
    type: "checker",
    colors: ["#ff00ff", "#101010"],
  }),
  generatedTexture(TEXTURE_IDS.GRASS_TOP, {
    type: "speckled",
    base: "#6cae4f",
    dark: "#4f9138",
    light: "#83bf60",
  }),
  generatedTexture(TEXTURE_IDS.GRASS_SIDE, {
    type: "grass_side",
    dirt: "#8a5b35",
    dirtDark: "#6f4629",
    dirtLight: "#a06d42",
    grass: "#6cae4f",
    grassDark: "#4f9138",
    grassLight: "#83bf60",
  }),
  generatedTexture(TEXTURE_IDS.DIRT, {
    type: "speckled",
    base: "#8a5b35",
    dark: "#6f4629",
    light: "#a06d42",
  }),
  generatedTexture(TEXTURE_IDS.STONE, {
    type: "speckled",
    base: "#858585",
    dark: "#676767",
    light: "#999999",
  }),
  generatedTexture(TEXTURE_IDS.WOOD_SIDE, {
    type: "wood_side",
    base: "#8b5a2b",
    dark: "#5f391f",
    light: "#a06f38",
  }),
  generatedTexture(TEXTURE_IDS.WOOD_TOP, {
    type: "wood_top",
    base: "#a7753c",
    dark: "#6e4323",
    light: "#c08e4d",
  }),
  generatedTexture(TEXTURE_IDS.OAK_LOG_SIDE, {
    type: "log_side",
    variant: "oak",
    base: "#8b5a2b",
    dark: "#5f391f",
    light: "#a06f38",
  }),
  generatedTexture(TEXTURE_IDS.OAK_LOG_TOP, {
    type: "log_top",
    variant: "oak",
    base: "#a7753c",
    dark: "#6e4323",
    light: "#c08e4d",
    bark: "#5f391f",
  }),
  generatedTexture(TEXTURE_IDS.SPRUCE_LOG_SIDE, {
    type: "log_side",
    variant: "spruce",
    base: "#4b2f1b",
    dark: "#2f1d12",
    light: "#6a4529",
  }),
  generatedTexture(TEXTURE_IDS.SPRUCE_LOG_TOP, {
    type: "log_top",
    variant: "spruce",
    base: "#7a5732",
    dark: "#3d2616",
    light: "#9a6d3f",
    bark: "#2f1d12",
  }),
  generatedTexture(TEXTURE_IDS.BIRCH_LOG_SIDE, {
    type: "log_side",
    variant: "birch",
    base: "#d9d2b7",
    dark: "#25221c",
    light: "#eee6c9",
    accent: "#b8ad86",
  }),
  generatedTexture(TEXTURE_IDS.BIRCH_LOG_TOP, {
    type: "log_top",
    variant: "birch",
    base: "#d6c79d",
    dark: "#8a744b",
    light: "#eadfba",
    bark: "#d9d2b7",
  }),
  generatedTexture(TEXTURE_IDS.JUNGLE_LOG_SIDE, {
    type: "log_side",
    variant: "jungle",
    base: "#7b5534",
    dark: "#4a3020",
    light: "#9b704b",
  }),
  generatedTexture(TEXTURE_IDS.JUNGLE_LOG_TOP, {
    type: "log_top",
    variant: "jungle",
    base: "#a87955",
    dark: "#5a3824",
    light: "#c19068",
    bark: "#4a3020",
  }),
  generatedTexture(TEXTURE_IDS.ACACIA_LOG_SIDE, {
    type: "log_side",
    variant: "acacia",
    base: "#706a5f",
    dark: "#3f3a34",
    light: "#958d7f",
    accent: "#b75a2f",
  }),
  generatedTexture(TEXTURE_IDS.ACACIA_LOG_TOP, {
    type: "log_top",
    variant: "acacia",
    base: "#b75a2f",
    dark: "#6f301c",
    light: "#d87944",
    bark: "#3f3a34",
  }),
  generatedTexture(TEXTURE_IDS.DARK_OAK_LOG_SIDE, {
    type: "log_side",
    variant: "dark_oak",
    base: "#3a2417",
    dark: "#21140d",
    light: "#553621",
  }),
  generatedTexture(TEXTURE_IDS.DARK_OAK_LOG_TOP, {
    type: "log_top",
    variant: "dark_oak",
    base: "#6b4428",
    dark: "#2c1a10",
    light: "#8a5c37",
    bark: "#21140d",
  }),
  generatedTexture(TEXTURE_IDS.LEAVES, {
    type: "speckled",
    base: "#3f7f3e",
    dark: "#2f642f",
    light: "#4c9349",
  }),
  generatedTexture(TEXTURE_IDS.SAND, {
    type: "speckled",
    base: "#d1bf77",
    dark: "#b39e5f",
    light: "#e2d08d",
  }),
  generatedTexture(TEXTURE_IDS.WATER, {
    type: "liquid",
    base: "#3f7dbf",
    dark: "#2e659f",
    light: "#70a7d4",
    alpha: 0.72,
  }),
  generatedTexture(TEXTURE_IDS.BEDROCK, {
    type: "speckled",
    base: "#353535",
    dark: "#1f1f1f",
    light: "#555555",
  }),
  generatedTexture(TEXTURE_IDS.COBBLE, {
    type: "speckled",
    base: "#6f6f6f",
    dark: "#4e4e4e",
    light: "#858585",
  }),
  generatedTexture(TEXTURE_IDS.MOSSY_COBBLE, {
    type: "speckled",
    base: "#5f6f58",
    dark: "#3f4f3a",
    light: "#7f8b73",
  }),
  generatedTexture(TEXTURE_IDS.PLANKS, {
    type: "planks",
    base: "#b5844a",
    dark: "#8a6335",
    light: "#c99655",
  }),
  generatedTexture(TEXTURE_IDS.GLASS, {
    type: "glass",
    base: "#c9f5ff",
    dark: "#7db9d2",
    light: "#ffffff",
    alpha: 0.45,
  }),
  generatedTexture(TEXTURE_IDS.CLAY, {
    type: "speckled",
    base: "#9c6b52",
    dark: "#80513c",
    light: "#b27c60",
  }),
  generatedTexture(TEXTURE_IDS.LAVA, {
    type: "liquid",
    base: "#e45b21",
    dark: "#9b2418",
    light: "#ffd36a",
    alpha: 0.9,
  }),
  generatedTexture(TEXTURE_IDS.TORCH, {
    type: "torch_sprite",
    stick: "#6a3f1d",
    stickDark: "#3f2412",
    flame: "#f2c15d",
    flameHot: "#fff1a0",
    flameDark: "#d66a22",
  }),
  generatedTexture(TEXTURE_IDS.REDSTONE_TORCH, {
    type: "torch_sprite",
    stick: "#6a3f1d",
    stickDark: "#3f2412",
    flame: "#d43a3a",
    flameHot: "#ffb0b0",
    flameDark: "#7a1720",
  }),
  generatedTexture(TEXTURE_IDS.PLANT, {
    type: "speckled",
    base: "#5d9a3d",
    dark: "#2f642f",
    light: "#79b556",
  }),
  generatedTexture(TEXTURE_IDS.OAK_SAPLING, {
    type: "plant_sprite",
    variant: "sapling",
    stem: "#6b3f20",
    leaf: "#4f9a35",
    leafDark: "#2f6f2b",
    leafLight: "#72b852",
  }),
  generatedTexture(TEXTURE_IDS.SUGAR_CANE, {
    type: "plant_sprite",
    variant: "reed",
    stem: "#74b85d",
    leaf: "#a6e070",
    leafDark: "#3f7f35",
    leafLight: "#d0f090",
  }),
  generatedTexture(TEXTURE_IDS.POPPY, {
    type: "plant_sprite",
    variant: "flower",
    flower: "#c83232",
    flowerDark: "#7f1d1d",
    stem: "#3f8c3f",
    leaf: "#2f6f2f",
  }),
  generatedTexture(TEXTURE_IDS.DANDELION, {
    type: "plant_sprite",
    variant: "flower",
    flower: "#e8d33a",
    flowerDark: "#a88418",
    stem: "#3f8c3f",
    leaf: "#2f6f2f",
  }),
  generatedTexture(TEXTURE_IDS.TALL_GRASS, {
    type: "plant_sprite",
    variant: "grass",
    leaf: "#5f9c3b",
    leafDark: "#2f642f",
    leafLight: "#79b556",
  }),
  generatedTexture(TEXTURE_IDS.FERN, {
    type: "plant_sprite",
    variant: "fern",
    leaf: "#4b8c40",
    leafDark: "#2e5f34",
    leafLight: "#72aa55",
  }),
  generatedTexture(TEXTURE_IDS.DEAD_BUSH, {
    type: "plant_sprite",
    variant: "dead_bush",
    stem: "#8c6a3e",
    leafDark: "#4d361d",
    leafLight: "#b08a55",
  }),
  generatedTexture(TEXTURE_IDS.BROWN_MUSHROOM, {
    type: "plant_sprite",
    variant: "mushroom",
    cap: "#8b5c37",
    capDark: "#56381f",
    spot: "#b79065",
    stem: "#d8c0a0",
  }),
  generatedTexture(TEXTURE_IDS.RED_MUSHROOM, {
    type: "plant_sprite",
    variant: "mushroom",
    cap: "#b12c2c",
    capDark: "#751818",
    spot: "#f0e0d0",
    stem: "#d8c0a0",
  }),
  generatedTexture(TEXTURE_IDS.LILY_PAD, {
    type: "plant_sprite",
    variant: "lily_pad",
    leaf: "#2f7a3b",
    leafDark: "#163f20",
    leafLight: "#4c9a50",
  }),
  generatedTexture(TEXTURE_IDS.CACTUS, {
    type: "plant_sprite",
    variant: "cactus",
    leaf: "#2f8f3a",
    leafDark: "#1d5f27",
    leafLight: "#66b85a",
  }),
  generatedTexture(TEXTURE_IDS.PUMPKIN, {
    type: "plant_sprite",
    variant: "pumpkin",
    base: "#d98224",
    dark: "#8c4519",
    light: "#f0a040",
    stem: "#4f7f2a",
  }),
  generatedTexture(TEXTURE_IDS.MELON, {
    type: "plant_sprite",
    variant: "melon",
    base: "#8bbf3f",
    dark: "#3f762f",
    light: "#b9db58",
  }),
  generatedTexture(TEXTURE_IDS.COAL_ORE, {
    type: "ore",
    ore: "#2a2a2a",
    oreLight: "#444444",
  }),
  generatedTexture(TEXTURE_IDS.IRON_ORE, {
    type: "ore",
    ore: "#b77c62",
    oreLight: "#d6a188",
  }),
  generatedTexture(TEXTURE_IDS.GOLD_ORE, {
    type: "ore",
    ore: "#c7a12a",
    oreLight: "#f0d56b",
  }),
  generatedTexture(TEXTURE_IDS.REDSTONE_ORE, {
    type: "ore",
    ore: "#a71f2b",
    oreLight: "#e3484d",
  }),
  generatedTexture(TEXTURE_IDS.LAPIS_ORE, {
    type: "ore",
    ore: "#2349a8",
    oreLight: "#416bd6",
  }),
  generatedTexture(TEXTURE_IDS.DIAMOND_ORE, {
    type: "ore",
    ore: "#43beb9",
    oreLight: "#8cf4ec",
  }),
  generatedTexture(TEXTURE_IDS.EMERALD_ORE, {
    type: "ore",
    ore: "#249c51",
    oreLight: "#59dc83",
  }),
  generatedTexture(TEXTURE_IDS.SNOW, {
    type: "speckled",
    base: "#f4fbff",
    dark: "#d7e4ee",
    light: "#ffffff",
  }),
  generatedTexture(TEXTURE_IDS.SPAWNER, {
    type: "speckled",
    base: "#30363a",
    dark: "#151719",
    light: "#69737a",
  }),
  itemIconTexture(TEXTURE_IDS.ITEM_RAW_BEEF, "meat", "#b54b45", "#6f2826", "#f0aaa2"),
  itemIconTexture(TEXTURE_IDS.ITEM_COOKED_BEEF, "meat", "#7a3f2a", "#3b2119", "#b06a45"),
  itemIconTexture(TEXTURE_IDS.ITEM_RAW_PORKCHOP, "meat", "#d47b74", "#8b3e44", "#f2b0a6"),
  itemIconTexture(TEXTURE_IDS.ITEM_COOKED_PORKCHOP, "meat", "#b36a42", "#6f3924", "#d49a61"),
  itemIconTexture(TEXTURE_IDS.ITEM_RAW_CHICKEN, "meat", "#d8b7a3", "#936d60", "#f0d8c8"),
  itemIconTexture(TEXTURE_IDS.ITEM_COOKED_CHICKEN, "meat", "#d59b62", "#93602d", "#f0c184"),
  itemIconTexture(TEXTURE_IDS.ITEM_LEATHER, "hide", "#8b5a2b", "#4c2d19", "#b47a42"),
  itemIconTexture(TEXTURE_IDS.ITEM_FEATHER, "feather", "#e8e5d7", "#a8a088", "#ffffff"),
  itemIconTexture(TEXTURE_IDS.ITEM_BONE, "bone", "#e6e0c8", "#9d977f", "#ffffff"),
  itemIconTexture(TEXTURE_IDS.ITEM_GUNPOWDER, "dust", "#4d4d4d", "#242424", "#777777"),
  itemIconTexture(TEXTURE_IDS.ITEM_STRING, "string", "#d8d8d8", "#8d8d8d", "#ffffff"),
  itemIconTexture(TEXTURE_IDS.ITEM_ROTTEN_FLESH, "rotten_flesh", "#7b4a36", "#3d5f25", "#a46a4c"),
  itemIconTexture(TEXTURE_IDS.ITEM_ENDER_PEARL, "pearl", "#2aa38f", "#0f4f52", "#80e7d9"),
  itemIconTexture(TEXTURE_IDS.ITEM_SLIMEBALL, "slimeball", "#78c86f", "#3f8f34", "#c8ffc0"),
  itemIconTexture(TEXTURE_IDS.ITEM_SPIDER_EYE, "spider_eye", "#7a1f32", "#2a1022", "#d7c2bf"),
  itemIconTexture(TEXTURE_IDS.ITEM_ARROW, "arrow", "#c9c9b8", "#454545", "#ffffff"),
  itemIconTexture(TEXTURE_IDS.ITEM_EGG, "egg", "#f7f1d7", "#c5b990", "#ffffff"),
  itemIconTexture(TEXTURE_IDS.ITEM_SUGAR, "dust", "#f7f7ef", "#cfcfc6", "#ffffff"),
  itemIconTexture(TEXTURE_IDS.ITEM_GLASS_BOTTLE, "bottle", "#bce8f2", "#5f8fa0", "#ffffff"),
  ...ITEM_ICON_TEXTURE_SPECS.map(([key, shape, primary, secondary, accent]) => (
    itemIconTexture(itemIconTextureId(key), shape, primary, secondary, accent)
  )),
  generatedTexture(TEXTURE_IDS.ITEM_GENERIC, {
    type: "item_generic",
    base: "#c8c8b8",
    dark: "#7f7f70",
    light: "#f1f1df",
  }),
]);

const TEXTURES_BY_ID = new Map(TEXTURE_MANIFEST.map((entry, index) => [entry.id, { entry, index }]));
const MISSING_TEXTURE = TEXTURES_BY_ID.get(MISSING_TEXTURE_ID).entry;

export function getTextureEntry(id) {
  return TEXTURES_BY_ID.get(id)?.entry || MISSING_TEXTURE;
}

export function getTextureIndex(id) {
  return TEXTURES_BY_ID.get(id)?.index ?? TEXTURES_BY_ID.get(MISSING_TEXTURE_ID).index;
}

export function isKnownTextureId(id) {
  return TEXTURES_BY_ID.has(id);
}

export function paintTextureEntry(ctx, entry, x, y, size = TEXTURE_SIZE) {
  const pattern = entry?.pattern || MISSING_TEXTURE.pattern;
  ctx.save();

  if (pattern.type === "checker") {
    paintChecker(ctx, x, y, size, pattern.colors);
  } else if (pattern.type === "glass") {
    paintGlass(ctx, x, y, size, entry.id, pattern);
  } else if (pattern.type === "liquid") {
    paintLiquid(ctx, x, y, size, entry.id, pattern);
  } else if (pattern.type === "wood_side") {
    paintLogSide(ctx, x, y, size, entry.id, { ...pattern, variant: "oak" });
  } else if (pattern.type === "wood_top") {
    paintLogTop(ctx, x, y, size, entry.id, { ...pattern, variant: "oak" });
  } else if (pattern.type === "log_side") {
    paintLogSide(ctx, x, y, size, entry.id, pattern);
  } else if (pattern.type === "log_top") {
    paintLogTop(ctx, x, y, size, entry.id, pattern);
  } else if (pattern.type === "grass_side") {
    paintGrassSide(ctx, x, y, size, entry.id, pattern);
  } else if (pattern.type === "planks") {
    paintSpeckled(ctx, x, y, size, entry.id, pattern);
    paintPlankLines(ctx, x, y, size);
  } else if (pattern.type === "ore") {
    paintOre(ctx, x, y, size, entry.id, pattern);
  } else if (pattern.type === "plant_sprite") {
    paintPlantSprite(ctx, x, y, size, entry.id, pattern);
  } else if (pattern.type === "torch_sprite") {
    paintTorchSprite(ctx, x, y, size, pattern);
  } else if (pattern.type === "item_icon") {
    paintItemIcon(ctx, x, y, size, pattern);
  } else if (pattern.type === "item_generic") {
    paintItemGeneric(ctx, x, y, size, entry.id, pattern);
  } else {
    paintSpeckled(ctx, x, y, size, entry.id || MISSING_TEXTURE_ID, pattern);
  }

  ctx.restore();
}

function paintChecker(ctx, x, y, size, colors) {
  const cell = Math.max(1, Math.floor(size / 4));
  for (let py = 0; py < size; py += cell) {
    for (let px = 0; px < size; px += cell) {
      ctx.fillStyle = colors[((px / cell) + (py / cell)) % 2];
      ctx.fillRect(x + px, y + py, cell, cell);
    }
  }
}

function paintSpeckled(ctx, x, y, size, id, pattern) {
  ctx.globalAlpha = pattern.alpha ?? 1;
  ctx.fillStyle = pattern.base || "#ff00ff";
  ctx.fillRect(x, y, size, size);

  const seed = hashString(id);
  paintNoise(ctx, x, y, size, seed, pattern.dark || "#000000", 20);

  if (pattern.light) {
    paintNoise(ctx, x, y, size, seed ^ 0x9e3779b9, pattern.light, 7, 1);
  }

  if (pattern.cap) {
    ctx.fillStyle = pattern.cap;
    ctx.fillRect(x, y, size, scale(size, 5));
  }

  ctx.globalAlpha = 1;
}

function paintGrassSide(ctx, x, y, size, id, pattern) {
  paintSpeckled(ctx, x, y, size, `${id}:dirt`, {
    base: pattern.dirt || "#8a5b35",
    dark: pattern.dirtDark || "#6f4629",
    light: pattern.dirtLight || "#a06d42",
  });

  const capHeight = scale(size, 6);
  const fringeTop = y + capHeight;
  const fringeHeight = Math.max(1, scale(size, 2));
  ctx.fillStyle = pattern.grass || "#6cae4f";
  ctx.fillRect(x, y, size, capHeight);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, size, capHeight);
  ctx.clip();
  const grassSeed = hashString(`${id}:grass`);
  paintNoise(ctx, x, y, size, grassSeed, pattern.grassDark || "#4f9138", 10, 1);
  paintNoise(ctx, x, y, size, grassSeed ^ 0x9e3779b9, pattern.grassLight || "#83bf60", 5, 1);
  ctx.restore();

  ctx.fillStyle = pattern.grassDark || "#4f9138";
  ctx.fillRect(x, fringeTop, size, 1);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, fringeTop, size, fringeHeight);
  ctx.clip();
  paintNoise(ctx, x, fringeTop, size, hashString(`${id}:grass-fringe`), pattern.grass || "#6cae4f", 8, 1);
  ctx.restore();
}

function paintLiquid(ctx, x, y, size, id, pattern) {
  paintSpeckled(ctx, x, y, size, id, pattern);
  ctx.globalAlpha = pattern.alpha ?? 1;
  ctx.strokeStyle = pattern.light;
  ctx.lineWidth = Math.max(1, scale(size, 1));
  ctx.beginPath();
  ctx.moveTo(x + scale(size, 2), y + scale(size, 5.5));
  ctx.lineTo(x + scale(size, 7), y + scale(size, 3.5));
  ctx.lineTo(x + scale(size, 13), y + scale(size, 5.5));
  ctx.moveTo(x + scale(size, 1), y + scale(size, 11.5));
  ctx.lineTo(x + scale(size, 8), y + scale(size, 9.5));
  ctx.lineTo(x + scale(size, 15), y + scale(size, 11.5));
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function paintGlass(ctx, x, y, size, id, pattern) {
  paintSpeckled(ctx, x, y, size, id, pattern);
  ctx.globalAlpha = pattern.alpha ?? 1;
  ctx.strokeStyle = pattern.dark;
  ctx.lineWidth = Math.max(1, scale(size, 1));
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
  ctx.strokeStyle = pattern.light;
  ctx.beginPath();
  ctx.moveTo(x + scale(size, 3), y + scale(size, 12));
  ctx.lineTo(x + scale(size, 12), y + scale(size, 3));
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function paintLogSide(ctx, x, y, size, id, pattern) {
  paintSpeckled(ctx, x, y, size, id, pattern);

  switch (pattern.variant) {
    case "birch":
      paintBirchBarkMarks(ctx, x, y, size, pattern);
      break;
    case "acacia":
      paintVerticalBarkLines(ctx, x, y, size, pattern, {
        stripeColor: "rgba(42, 38, 32, 0.36)",
        accentColor: pattern.accent ?? "#b75a2f",
        accentAlpha: 0.55,
      });
      break;
    default:
      paintVerticalBarkLines(ctx, x, y, size, pattern);
      break;
  }
}

function paintVerticalBarkLines(ctx, x, y, size, pattern, options = {}) {
  const stripeColor = options.stripeColor ?? "rgba(42, 24, 12, 0.35)";
  const accentColor = options.accentColor ?? pattern.light;
  const accentAlpha = options.accentAlpha ?? 0.25;
  const stripeWidth = scale(size, 1.5);
  ctx.fillStyle = stripeColor;
  ctx.fillRect(x + scale(size, 3), y, stripeWidth, size);
  ctx.fillRect(x + scale(size, 9), y, stripeWidth, size);
  ctx.fillRect(x + scale(size, 13), y + scale(size, 2), Math.max(1, scale(size, 1)), scale(size, 12));

  ctx.globalAlpha = accentAlpha;
  ctx.fillStyle = accentColor;
  ctx.fillRect(x + scale(size, 6), y, Math.max(1, scale(size, 1)), size);
  ctx.fillRect(x + scale(size, 11), y + scale(size, 4), Math.max(1, scale(size, 1)), scale(size, 9));
  ctx.globalAlpha = 1;
}

function paintBirchBarkMarks(ctx, x, y, size, pattern) {
  ctx.fillStyle = pattern.accent ?? "#b8ad86";
  ctx.fillRect(x + scale(size, 1), y + scale(size, 1), scale(size, 2), size - scale(size, 2));
  ctx.fillRect(x + scale(size, 12), y, scale(size, 2), size);

  ctx.fillStyle = pattern.dark ?? "#25221c";
  const marks = [
    [2, 3, 5, 1],
    [9, 4, 4, 1],
    [4, 7, 6, 1],
    [11, 9, 3, 1],
    [1, 12, 6, 1],
  ];
  for (const [mx, my, mw, mh] of marks) {
    ctx.fillRect(x + scale(size, mx), y + scale(size, my), scale(size, mw), Math.max(1, scale(size, mh)));
  }
}

function paintLogTop(ctx, x, y, size, id, pattern) {
  const border = scale(size, 2);
  ctx.fillStyle = pattern.bark ?? pattern.dark ?? "#6e4323";
  ctx.fillRect(x, y, size, size);
  paintSpeckled(ctx, x + border, y + border, size - border * 2, id, pattern);
  paintWoodRings(ctx, x + border, y + border, size - border * 2, pattern);
}

function paintWoodRings(ctx, x, y, size, pattern) {
  ctx.strokeStyle = pattern.dark;
  ctx.lineWidth = Math.max(1, scale(size, 1));
  ctx.beginPath();
  ctx.ellipse(x + scale(size, 8), y + scale(size, 8), scale(size, 5), scale(size, 4), 0, 0, Math.PI * 2);
  ctx.ellipse(x + scale(size, 8), y + scale(size, 8), scale(size, 2), scale(size, 1.5), 0, 0, Math.PI * 2);
  ctx.stroke();
}

function paintPlankLines(ctx, x, y, size) {
  ctx.strokeStyle = "rgba(50, 30, 15, 0.42)";
  ctx.lineWidth = Math.max(1, scale(size, 1));
  ctx.beginPath();
  ctx.moveTo(x, y + scale(size, 5.5));
  ctx.lineTo(x + size, y + scale(size, 5.5));
  ctx.moveTo(x, y + scale(size, 10.5));
  ctx.lineTo(x + size, y + scale(size, 10.5));
  ctx.moveTo(x + scale(size, 8.5), y);
  ctx.lineTo(x + scale(size, 8.5), y + scale(size, 5.5));
  ctx.moveTo(x + scale(size, 4.5), y + scale(size, 5.5));
  ctx.lineTo(x + scale(size, 4.5), y + scale(size, 10.5));
  ctx.moveTo(x + scale(size, 12.5), y + scale(size, 10.5));
  ctx.lineTo(x + scale(size, 12.5), y + size);
  ctx.stroke();
}

function paintItemGeneric(ctx, x, y, size, id, pattern) {
  paintSpeckled(ctx, x, y, size, id, {
    ...pattern,
    alpha: 0.2,
  });
  ctx.globalAlpha = 1;
  ctx.fillStyle = pattern.dark;
  ctx.fillRect(x + scale(size, 5), y + scale(size, 3), scale(size, 6), scale(size, 11));
  ctx.fillRect(x + scale(size, 3), y + scale(size, 5), scale(size, 10), scale(size, 6));
  ctx.fillStyle = pattern.light;
  ctx.fillRect(x + scale(size, 6), y + scale(size, 4), scale(size, 3), scale(size, 3));
}

function paintItemIcon(ctx, x, y, size, pattern) {
  ctx.clearRect?.(x, y, size, size);
  ctx.globalAlpha = pattern.alpha ?? 1;

  switch (pattern.shape) {
    case "meat":
      paintItemMeat(ctx, x, y, size, pattern);
      break;
    case "hide":
      paintItemHide(ctx, x, y, size, pattern);
      break;
    case "feather":
      paintItemFeather(ctx, x, y, size, pattern);
      break;
    case "bone":
      paintItemBone(ctx, x, y, size, pattern);
      break;
    case "stick":
    case "rod":
      paintItemStick(ctx, x, y, size, pattern);
      break;
    case "ingot":
      paintItemIngot(ctx, x, y, size, pattern);
      break;
    case "gem":
    case "flint":
    case "nugget":
    case "lump":
      paintItemGem(ctx, x, y, size, pattern);
      break;
    case "dust":
    case "dye":
    case "seeds":
      paintItemDust(ctx, x, y, size, pattern);
      break;
    case "wheat":
      paintItemWheat(ctx, x, y, size, pattern);
      break;
    case "apple":
      paintItemApple(ctx, x, y, size, pattern);
      break;
    case "bread":
      paintItemBread(ctx, x, y, size, pattern);
      break;
    case "melon":
      paintItemMelon(ctx, x, y, size, pattern);
      break;
    case "carrot":
      paintItemCarrot(ctx, x, y, size, pattern);
      break;
    case "pie":
      paintItemPie(ctx, x, y, size, pattern);
      break;
    case "cookie":
      paintItemCookie(ctx, x, y, size, pattern);
      break;
    case "string":
      paintItemString(ctx, x, y, size, pattern);
      break;
    case "rotten_flesh":
      paintItemRottenFlesh(ctx, x, y, size, pattern);
      break;
    case "pearl":
    case "slimeball":
    case "egg":
      paintItemOval(ctx, x, y, size, pattern);
      break;
    case "spider_eye":
      paintItemSpiderEye(ctx, x, y, size, pattern);
      break;
    case "arrow":
      paintItemArrow(ctx, x, y, size, pattern);
      break;
    case "bottle":
      paintItemBottle(ctx, x, y, size, pattern);
      break;
    case "flint_steel":
    case "shears":
      paintItemShears(ctx, x, y, size, pattern);
      break;
    case "compass":
    case "clock":
    case "disc":
      paintItemDisc(ctx, x, y, size, pattern);
      break;
    case "cart":
    case "bucket":
      paintItemBucket(ctx, x, y, size, pattern);
      break;
    case "paper":
    case "tag":
      paintItemPaper(ctx, x, y, size, pattern);
      break;
    case "book":
      paintItemBook(ctx, x, y, size, pattern);
      break;
    case "fish":
      paintItemFish(ctx, x, y, size, pattern);
      break;
    case "bow":
      paintItemBow(ctx, x, y, size, pattern);
      break;
    case "saddle":
    case "horse_armor":
      paintItemSaddle(ctx, x, y, size, pattern);
      break;
    case "pickaxe":
    case "axe":
    case "shovel":
    case "hoe":
    case "sword":
      paintItemTool(ctx, x, y, size, pattern);
      break;
    case "helmet":
    case "chestplate":
    case "leggings":
    case "boots":
      paintItemArmor(ctx, x, y, size, pattern);
      break;
    default:
      paintItemGeneric(ctx, x, y, size, "item_icon", {
        base: pattern.primary,
        dark: pattern.secondary,
        light: pattern.accent,
      });
      break;
  }

  ctx.globalAlpha = 1;
}

function paintItemMeat(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 5, 3, 6, 2);
  rect(ctx, x, y, size, pattern.primary, 3, 5, 10, 7);
  rect(ctx, x, y, size, pattern.primary, 5, 12, 6, 1);
  rect(ctx, x, y, size, pattern.secondary, 4, 8, 3, 3);
  rect(ctx, x, y, size, pattern.secondary, 10, 6, 2, 2);
  rect(ctx, x, y, size, pattern.accent, 6, 4, 3, 1);
  rect(ctx, x, y, size, pattern.accent, 5, 5, 1, 1);
}

function paintItemHide(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 5, 2, 6, 2);
  rect(ctx, x, y, size, pattern.primary, 3, 4, 10, 8);
  rect(ctx, x, y, size, pattern.primary, 5, 12, 6, 2);
  rect(ctx, x, y, size, pattern.primary, 2, 6, 2, 4);
  rect(ctx, x, y, size, pattern.primary, 12, 6, 2, 4);
  rect(ctx, x, y, size, pattern.secondary, 4, 5, 1, 6);
  rect(ctx, x, y, size, pattern.secondary, 11, 5, 1, 6);
  rect(ctx, x, y, size, pattern.secondary, 6, 12, 4, 1);
  rect(ctx, x, y, size, pattern.accent, 6, 4, 4, 1);
}

function paintItemFeather(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 7, 2, 1, 12);
  rect(ctx, x, y, size, pattern.primary, 8, 2, 3, 2);
  rect(ctx, x, y, size, pattern.primary, 6, 4, 5, 2);
  rect(ctx, x, y, size, pattern.primary, 5, 6, 5, 2);
  rect(ctx, x, y, size, pattern.primary, 4, 8, 5, 2);
  rect(ctx, x, y, size, pattern.primary, 4, 10, 3, 2);
  rect(ctx, x, y, size, pattern.accent, 8, 3, 2, 1);
  rect(ctx, x, y, size, pattern.secondary, 8, 11, 1, 2);
}

function paintItemBone(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 5, 6, 6, 4);
  rect(ctx, x, y, size, pattern.primary, 3, 4, 3, 3);
  rect(ctx, x, y, size, pattern.primary, 3, 9, 3, 3);
  rect(ctx, x, y, size, pattern.primary, 10, 4, 3, 3);
  rect(ctx, x, y, size, pattern.primary, 10, 9, 3, 3);
  rect(ctx, x, y, size, pattern.secondary, 6, 9, 4, 1);
  rect(ctx, x, y, size, pattern.accent, 5, 5, 2, 1);
}

function paintItemDust(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 4, 10, 8, 2);
  rect(ctx, x, y, size, pattern.primary, 5, 8, 6, 2);
  rect(ctx, x, y, size, pattern.primary, 3, 12, 3, 1);
  rect(ctx, x, y, size, pattern.primary, 10, 12, 3, 1);
  rect(ctx, x, y, size, pattern.accent, 7, 7, 2, 1);
  rect(ctx, x, y, size, pattern.accent, 5, 11, 1, 1);
}

function paintItemString(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 4, 4, 8, 1);
  rect(ctx, x, y, size, pattern.primary, 3, 5, 1, 5);
  rect(ctx, x, y, size, pattern.primary, 12, 5, 1, 5);
  rect(ctx, x, y, size, pattern.primary, 4, 10, 8, 1);
  rect(ctx, x, y, size, pattern.secondary, 6, 6, 4, 1);
  rect(ctx, x, y, size, pattern.secondary, 6, 8, 4, 1);
}

function paintItemRottenFlesh(ctx, x, y, size, pattern) {
  paintItemMeat(ctx, x, y, size, pattern);
  rect(ctx, x, y, size, pattern.secondary, 5, 7, 2, 2);
  rect(ctx, x, y, size, pattern.secondary, 9, 10, 2, 1);
  rect(ctx, x, y, size, "#5f7f35", 10, 5, 2, 2);
}

function paintItemOval(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 6, 2, 4, 1);
  rect(ctx, x, y, size, pattern.primary, 4, 3, 8, 2);
  rect(ctx, x, y, size, pattern.primary, 3, 5, 10, 6);
  rect(ctx, x, y, size, pattern.primary, 4, 11, 8, 2);
  rect(ctx, x, y, size, pattern.primary, 6, 13, 4, 1);
  rect(ctx, x, y, size, pattern.secondary, 4, 9, 2, 2);
  rect(ctx, x, y, size, pattern.secondary, 10, 7, 1, 3);
  rect(ctx, x, y, size, pattern.accent, 6, 4, 3, 2);
}

function paintItemSpiderEye(ctx, x, y, size, pattern) {
  paintItemOval(ctx, x, y, size, pattern);
  rect(ctx, x, y, size, pattern.accent, 5, 6, 6, 4);
  rect(ctx, x, y, size, "#101010", 7, 7, 2, 2);
}

function paintItemArrow(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 3, 12, 9, 1);
  rect(ctx, x, y, size, pattern.secondary, 4, 11, 7, 1);
  rect(ctx, x, y, size, pattern.primary, 10, 8, 1, 4);
  rect(ctx, x, y, size, pattern.primary, 11, 7, 1, 3);
  rect(ctx, x, y, size, pattern.primary, 12, 6, 1, 3);
  rect(ctx, x, y, size, pattern.accent, 12, 5, 2, 2);
  rect(ctx, x, y, size, pattern.secondary, 2, 11, 2, 1);
  rect(ctx, x, y, size, pattern.secondary, 2, 13, 2, 1);
}

function paintItemBottle(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 7, 2, 2, 3);
  rect(ctx, x, y, size, pattern.primary, 5, 5, 6, 8);
  rect(ctx, x, y, size, pattern.secondary, 5, 5, 1, 8);
  rect(ctx, x, y, size, pattern.secondary, 10, 5, 1, 8);
  rect(ctx, x, y, size, pattern.secondary, 6, 12, 4, 1);
  rect(ctx, x, y, size, pattern.accent, 7, 6, 2, 2);
}

function paintItemStick(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 5, 12, 2, 2);
  rect(ctx, x, y, size, pattern.primary, 6, 10, 2, 3);
  rect(ctx, x, y, size, pattern.primary, 7, 7, 2, 3);
  rect(ctx, x, y, size, pattern.primary, 8, 4, 2, 3);
  rect(ctx, x, y, size, pattern.accent, 9, 4, 1, 2);
}

function paintItemIngot(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 4, 8, 9, 4);
  rect(ctx, x, y, size, pattern.primary, 3, 6, 9, 4);
  rect(ctx, x, y, size, pattern.accent, 5, 7, 4, 1);
}

function paintItemGem(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 6, 2, 4, 2);
  rect(ctx, x, y, size, pattern.primary, 4, 4, 8, 3);
  rect(ctx, x, y, size, pattern.primary, 5, 7, 6, 3);
  rect(ctx, x, y, size, pattern.primary, 6, 10, 4, 2);
  rect(ctx, x, y, size, pattern.secondary, 5, 8, 2, 2);
  rect(ctx, x, y, size, pattern.accent, 7, 4, 3, 1);
}

function paintItemWheat(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 7, 3, 1, 11);
  rect(ctx, x, y, size, pattern.primary, 5, 3, 2, 2);
  rect(ctx, x, y, size, pattern.primary, 8, 5, 2, 2);
  rect(ctx, x, y, size, pattern.primary, 5, 7, 2, 2);
  rect(ctx, x, y, size, pattern.primary, 8, 9, 2, 2);
  rect(ctx, x, y, size, pattern.primary, 5, 11, 2, 2);
  rect(ctx, x, y, size, pattern.accent, 5, 3, 1, 1);
}

function paintItemApple(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 8, 2, 2, 2);
  rect(ctx, x, y, size, pattern.primary, 5, 4, 6, 1);
  rect(ctx, x, y, size, pattern.primary, 4, 5, 8, 6);
  rect(ctx, x, y, size, pattern.primary, 5, 11, 6, 2);
  rect(ctx, x, y, size, pattern.accent, 5, 5, 2, 2);
}

function paintItemBread(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 4, 5, 8, 2);
  rect(ctx, x, y, size, pattern.primary, 3, 7, 10, 5);
  rect(ctx, x, y, size, pattern.secondary, 5, 8, 2, 1);
  rect(ctx, x, y, size, pattern.secondary, 8, 8, 2, 1);
  rect(ctx, x, y, size, pattern.accent, 5, 6, 4, 1);
}

function paintItemMelon(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 4, 4, 8, 3);
  rect(ctx, x, y, size, pattern.primary, 3, 7, 10, 5);
  rect(ctx, x, y, size, "#1f5f2a", 3, 7, 10, 1);
  rect(ctx, x, y, size, pattern.accent, 6, 8, 2, 1);
  rect(ctx, x, y, size, pattern.accent, 10, 9, 1, 1);
}

function paintItemCarrot(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 6, 2, 2, 3);
  rect(ctx, x, y, size, pattern.secondary, 9, 2, 2, 3);
  rect(ctx, x, y, size, pattern.primary, 5, 5, 6, 3);
  rect(ctx, x, y, size, pattern.primary, 6, 8, 4, 3);
  rect(ctx, x, y, size, pattern.primary, 7, 11, 2, 2);
  rect(ctx, x, y, size, pattern.accent, 6, 6, 2, 1);
}

function paintItemPie(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 4, 5, 8, 2);
  rect(ctx, x, y, size, pattern.primary, 3, 7, 10, 5);
  rect(ctx, x, y, size, pattern.secondary, 4, 11, 8, 1);
  rect(ctx, x, y, size, pattern.accent, 5, 7, 2, 2);
  rect(ctx, x, y, size, pattern.accent, 9, 8, 2, 1);
}

function paintItemCookie(ctx, x, y, size, pattern) {
  paintItemOval(ctx, x, y, size, pattern);
  rect(ctx, x, y, size, pattern.secondary, 5, 6, 1, 1);
  rect(ctx, x, y, size, pattern.secondary, 9, 7, 1, 1);
  rect(ctx, x, y, size, pattern.secondary, 7, 10, 1, 1);
}

function paintItemShears(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 5, 4, 2, 7);
  rect(ctx, x, y, size, pattern.primary, 9, 4, 2, 7);
  rect(ctx, x, y, size, pattern.secondary, 4, 11, 3, 3);
  rect(ctx, x, y, size, pattern.secondary, 9, 11, 3, 3);
  rect(ctx, x, y, size, pattern.accent, 6, 4, 1, 3);
  rect(ctx, x, y, size, pattern.accent, 10, 4, 1, 3);
}

function paintItemDisc(ctx, x, y, size, pattern) {
  paintItemOval(ctx, x, y, size, pattern);
  rect(ctx, x, y, size, pattern.secondary, 6, 6, 4, 4);
  rect(ctx, x, y, size, pattern.accent, 7, 7, 2, 2);
}

function paintItemBucket(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 4, 4, 8, 2);
  rect(ctx, x, y, size, pattern.primary, 5, 6, 6, 7);
  rect(ctx, x, y, size, pattern.secondary, 5, 12, 6, 1);
  rect(ctx, x, y, size, pattern.accent, 6, 6, 3, 1);
}

function paintItemPaper(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 4, 3, 8, 10);
  rect(ctx, x, y, size, pattern.secondary, 10, 3, 2, 2);
  rect(ctx, x, y, size, pattern.secondary, 5, 7, 5, 1);
  rect(ctx, x, y, size, pattern.accent, 5, 4, 3, 1);
}

function paintItemBook(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 4, 3, 8, 10);
  rect(ctx, x, y, size, pattern.primary, 3, 4, 8, 10);
  rect(ctx, x, y, size, pattern.secondary, 5, 5, 1, 8);
  rect(ctx, x, y, size, pattern.accent, 6, 5, 4, 1);
}

function paintItemFish(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 5, 5, 6, 5);
  rect(ctx, x, y, size, pattern.primary, 3, 6, 3, 3);
  rect(ctx, x, y, size, pattern.secondary, 11, 6, 2, 3);
  rect(ctx, x, y, size, pattern.accent, 6, 6, 2, 1);
}

function paintItemBow(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 4, 3, 2, 2);
  rect(ctx, x, y, size, pattern.primary, 5, 5, 2, 3);
  rect(ctx, x, y, size, pattern.primary, 5, 8, 2, 3);
  rect(ctx, x, y, size, pattern.primary, 4, 11, 2, 2);
  rect(ctx, x, y, size, pattern.secondary, 10, 4, 1, 8);
  rect(ctx, x, y, size, pattern.accent, 6, 3, 1, 1);
}

function paintItemSaddle(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 4, 5, 8, 4);
  rect(ctx, x, y, size, pattern.primary, 5, 9, 6, 3);
  rect(ctx, x, y, size, pattern.secondary, 4, 8, 8, 1);
  rect(ctx, x, y, size, pattern.accent, 6, 6, 3, 1);
}

function paintItemTool(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.secondary, 7, 7, 2, 7);
  rect(ctx, x, y, size, pattern.primary, 4, 3, 8, 2);
  rect(ctx, x, y, size, pattern.primary, 5, 5, 6, 2);
  rect(ctx, x, y, size, pattern.accent, 5, 3, 3, 1);
}

function paintItemArmor(ctx, x, y, size, pattern) {
  rect(ctx, x, y, size, pattern.primary, 5, 3, 6, 2);
  rect(ctx, x, y, size, pattern.primary, 4, 5, 8, 6);
  rect(ctx, x, y, size, pattern.primary, 5, 11, 6, 2);
  rect(ctx, x, y, size, pattern.secondary, 4, 6, 2, 4);
  rect(ctx, x, y, size, pattern.secondary, 10, 6, 2, 4);
  rect(ctx, x, y, size, pattern.accent, 6, 4, 3, 1);
}

function paintPlantSprite(ctx, x, y, size, id, pattern) {
  ctx.clearRect?.(x, y, size, size);
  ctx.globalAlpha = pattern.alpha ?? 1;

  switch (pattern.variant) {
    case "sapling":
      paintSaplingSprite(ctx, x, y, size, pattern);
      break;
    case "reed":
      paintReedSprite(ctx, x, y, size, pattern);
      break;
    case "flower":
      paintFlowerSprite(ctx, x, y, size, pattern);
      break;
    case "grass":
      paintTallGrassSprite(ctx, x, y, size, pattern);
      break;
    case "fern":
      paintFernSprite(ctx, x, y, size, pattern);
      break;
    case "dead_bush":
      paintDeadBushSprite(ctx, x, y, size, pattern);
      break;
    case "mushroom":
      paintMushroomSprite(ctx, x, y, size, pattern);
      break;
    case "lily_pad":
      paintLilyPadSprite(ctx, x, y, size, pattern);
      break;
    case "cactus":
      paintCactusSprite(ctx, x, y, size, pattern);
      break;
    case "pumpkin":
      paintPumpkinSprite(ctx, x, y, size, pattern);
      break;
    case "melon":
      paintMelonSprite(ctx, x, y, size, pattern);
      break;
    default:
      paintTallGrassSprite(ctx, x, y, size, pattern);
      break;
  }

  ctx.globalAlpha = 1;
}

function paintTorchSprite(ctx, x, y, size, pattern) {
  ctx.clearRect?.(x, y, size, size);
  rect(ctx, x, y, size, pattern.flameDark ?? "#d66a22", 5, 1, 6, 5);
  rect(ctx, x, y, size, pattern.flame ?? "#f2c15d", 6, 0, 4, 6);
  rect(ctx, x, y, size, pattern.flame ?? "#f2c15d", 4, 2, 8, 2);
  rect(ctx, x, y, size, pattern.flameHot ?? "#fff1a0", 7, 1, 2, 3);
  rect(ctx, x, y, size, pattern.stickDark ?? "#3f2412", 6, 6, 4, 10);
  rect(ctx, x, y, size, pattern.stick ?? "#6a3f1d", 7, 6, 2, 10);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(x + px(size, 7), y + px(size, 7), Math.max(1, px(size, 1)), px(size, 7));
}

function px(size, value) {
  return Math.round((size / TEXTURE_SIZE) * value);
}

function rect(ctx, x, y, size, color, rectX, rectY, rectW = 1, rectH = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x + px(size, rectX), y + px(size, rectY), px(size, rectW), px(size, rectH));
}

function paintSaplingSprite(ctx, x, y, size, pattern) {
  const stem = pattern.stem ?? "#6b3f20";
  const leaf = pattern.leaf ?? "#4f9a35";
  const dark = pattern.leafDark ?? "#2f6f2b";
  const light = pattern.leafLight ?? "#72b852";
  rect(ctx, x, y, size, stem, 7, 7, 2, 9);
  rect(ctx, x, y, size, dark, 4, 8, 3, 3);
  rect(ctx, x, y, size, leaf, 6, 5, 5, 4);
  rect(ctx, x, y, size, leaf, 9, 9, 4, 3);
  rect(ctx, x, y, size, leaf, 3, 11, 5, 3);
  rect(ctx, x, y, size, light, 7, 5, 2, 1);
  rect(ctx, x, y, size, dark, 10, 10, 2, 1);
}

function paintReedSprite(ctx, x, y, size, pattern) {
  const stem = pattern.stem ?? "#74b85d";
  const dark = pattern.leafDark ?? "#3f7f35";
  const light = pattern.leafLight ?? "#d0f090";
  rect(ctx, x, y, size, stem, 4, 1, 2, 15);
  rect(ctx, x, y, size, stem, 6, 0, 2, 16);
  rect(ctx, x, y, size, stem, 10, 2, 2, 14);
  rect(ctx, x, y, size, dark, 4, 6, 2, 10);
  rect(ctx, x, y, size, dark, 10, 7, 2, 9);
  rect(ctx, x, y, size, light, 7, 2, 1, 2);
  rect(ctx, x, y, size, light, 11, 6, 1, 2);
  rect(ctx, x, y, size, "#e9f5b5", 4, 5, 2, 1);
  rect(ctx, x, y, size, "#e9f5b5", 10, 10, 2, 1);
}

function paintFlowerSprite(ctx, x, y, size, pattern) {
  const stem = pattern.stem ?? "#3f8c3f";
  const leaf = pattern.leaf ?? "#2f6f2f";
  const flower = pattern.flower ?? "#c83232";
  const dark = pattern.flowerDark ?? "#7f1d1d";
  rect(ctx, x, y, size, stem, 7, 6, 2, 10);
  rect(ctx, x, y, size, leaf, 5, 10, 2, 2);
  rect(ctx, x, y, size, leaf, 9, 12, 3, 2);
  rect(ctx, x, y, size, flower, 5, 3, 6, 3);
  rect(ctx, x, y, size, flower, 7, 1, 3, 6);
  rect(ctx, x, y, size, dark, 7, 4, 3, 2);
  rect(ctx, x, y, size, "#473018", 8, 5, 1, 1);
}

function paintTallGrassSprite(ctx, x, y, size, pattern) {
  const leaf = pattern.leaf ?? "#5f9c3b";
  const dark = pattern.leafDark ?? "#2f642f";
  const light = pattern.leafLight ?? "#79b556";
  rect(ctx, x, y, size, dark, 2, 8, 2, 8);
  rect(ctx, x, y, size, leaf, 4, 5, 2, 11);
  rect(ctx, x, y, size, light, 7, 3, 2, 13);
  rect(ctx, x, y, size, leaf, 10, 6, 2, 10);
  rect(ctx, x, y, size, dark, 12, 9, 2, 7);
  rect(ctx, x, y, size, leaf, 6, 11, 5, 2);
}

function paintFernSprite(ctx, x, y, size, pattern) {
  const leaf = pattern.leaf ?? "#4b8c40";
  const dark = pattern.leafDark ?? "#2e5f34";
  const light = pattern.leafLight ?? "#72aa55";
  rect(ctx, x, y, size, leaf, 7, 3, 2, 13);
  rect(ctx, x, y, size, dark, 7, 7, 2, 9);
  for (let row = 5; row <= 13; row += 2) {
    const width = Math.max(1, 8 - Math.floor((row - 5) / 2));
    rect(ctx, x, y, size, leaf, 7 - width, row, width, 1);
    rect(ctx, x, y, size, leaf, 9, row + 1, width, 1);
  }
  rect(ctx, x, y, size, light, 7, 4, 2, 1);
}

function paintDeadBushSprite(ctx, x, y, size, pattern) {
  const stem = pattern.stem ?? "#8c6a3e";
  const dark = pattern.leafDark ?? "#4d361d";
  const light = pattern.leafLight ?? "#b08a55";
  rect(ctx, x, y, size, dark, 7, 7, 2, 9);
  rect(ctx, x, y, size, stem, 4, 9, 2, 7);
  rect(ctx, x, y, size, stem, 10, 8, 2, 8);
  rect(ctx, x, y, size, stem, 3, 6, 2, 2);
  rect(ctx, x, y, size, stem, 11, 5, 2, 3);
  rect(ctx, x, y, size, light, 5, 8, 2, 1);
  rect(ctx, x, y, size, dark, 9, 11, 4, 1);
}

function paintMushroomSprite(ctx, x, y, size, pattern) {
  const stem = pattern.stem ?? "#d8c0a0";
  const cap = pattern.cap ?? "#8b5c37";
  const dark = pattern.capDark ?? "#56381f";
  const spot = pattern.spot ?? "#b79065";
  rect(ctx, x, y, size, stem, 7, 7, 3, 8);
  rect(ctx, x, y, size, "#b08a6a", 6, 10, 1, 4);
  rect(ctx, x, y, size, dark, 4, 4, 9, 5);
  rect(ctx, x, y, size, cap, 5, 2, 7, 5);
  rect(ctx, x, y, size, cap, 3, 5, 11, 3);
  rect(ctx, x, y, size, spot, 6, 3, 2, 1);
  rect(ctx, x, y, size, spot, 10, 5, 2, 1);
}

function paintLilyPadSprite(ctx, x, y, size, pattern) {
  const leaf = pattern.leaf ?? "#2f7a3b";
  const dark = pattern.leafDark ?? "#163f20";
  const light = pattern.leafLight ?? "#4c9a50";
  rect(ctx, x, y, size, dark, 3, 4, 10, 9);
  rect(ctx, x, y, size, leaf, 2, 6, 12, 5);
  rect(ctx, x, y, size, leaf, 5, 3, 6, 11);
  rect(ctx, x, y, size, light, 5, 5, 4, 1);
  ctx.clearRect(x + px(size, 9), y + px(size, 3), px(size, 2), px(size, 4));
  ctx.clearRect(x + px(size, 10), y + px(size, 5), px(size, 2), px(size, 2));
}

function paintCactusSprite(ctx, x, y, size, pattern) {
  const leaf = pattern.leaf ?? "#2f8f3a";
  ctx.fillStyle = leaf;
  ctx.fillRect(x, y, size, size);
  rect(ctx, x, y, size, pattern.leafDark ?? "#1d5f27", 0, 0, 2, 16);
  rect(ctx, x, y, size, pattern.leafDark ?? "#1d5f27", 14, 0, 2, 16);
  rect(ctx, x, y, size, pattern.leafLight ?? "#66b85a", 6, 0, 2, 16);
  rect(ctx, x, y, size, "#e5f0c8", 3, 3, 1, 1);
  rect(ctx, x, y, size, "#e5f0c8", 12, 7, 1, 1);
  rect(ctx, x, y, size, "#e5f0c8", 4, 12, 1, 1);
}

function paintPumpkinSprite(ctx, x, y, size, pattern) {
  ctx.fillStyle = pattern.base ?? "#d98224";
  ctx.fillRect(x, y, size, size);
  rect(ctx, x, y, size, pattern.dark ?? "#8c4519", 3, 0, 2, 16);
  rect(ctx, x, y, size, pattern.dark ?? "#8c4519", 11, 0, 2, 16);
  rect(ctx, x, y, size, pattern.light ?? "#f0a040", 6, 0, 2, 16);
  rect(ctx, x, y, size, pattern.stem ?? "#4f7f2a", 7, 0, 2, 3);
}

function paintMelonSprite(ctx, x, y, size, pattern) {
  ctx.fillStyle = pattern.base ?? "#8bbf3f";
  ctx.fillRect(x, y, size, size);
  rect(ctx, x, y, size, pattern.dark ?? "#3f762f", 2, 0, 2, 16);
  rect(ctx, x, y, size, pattern.dark ?? "#3f762f", 7, 0, 2, 16);
  rect(ctx, x, y, size, pattern.dark ?? "#3f762f", 12, 0, 2, 16);
  rect(ctx, x, y, size, pattern.light ?? "#b9db58", 4, 0, 1, 16);
}

function paintOre(ctx, x, y, size, id, pattern) {
  paintSpeckled(ctx, x, y, size, id, {
    base: pattern.base || "#858585",
    dark: pattern.dark || "#676767",
    light: pattern.light || "#999999",
  });

  const seed = hashString(`${id}:ore`);
  const clusters = 6;
  for (let i = 0; i < clusters; i += 1) {
    const n = randomStep(seed + i * 0x9e3779b9);
    const oreSize = scale(size, 2 + (n & 1));
    const px = x + (n % Math.max(1, size - oreSize));
    const py = y + (randomStep(n ^ seed) % Math.max(1, size - oreSize));

    ctx.fillStyle = i % 3 === 0 ? pattern.oreLight : pattern.ore;
    ctx.fillRect(px, py, oreSize, oreSize);

    if (oreSize > 1) {
      ctx.fillStyle = pattern.oreLight;
      ctx.fillRect(px, py, Math.max(1, Math.floor(oreSize / 2)), 1);
    }
  }
}

function paintNoise(ctx, x, y, size, seed, color, count, blockSize = 2) {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i += 1) {
    const n = randomStep(seed + i * 0x45d9f3b);
    const px = x + (n % size);
    const py = y + (randomStep(n + seed) % size);
    const dotSize = Math.max(1, scale(size, blockSize));
    ctx.fillRect(px, py, dotSize, dotSize);
  }
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function randomStep(value) {
  let x = value >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

function scale(size, valueAt16px) {
  return Math.max(1, Math.round((size / TEXTURE_SIZE) * valueAt16px));
}
