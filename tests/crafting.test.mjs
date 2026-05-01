import assert from "node:assert/strict";
import {
  consumeCraftingIngredients,
  getCraftingMatch2x2,
  getCraftingResult3x3,
  getCraftingResult2x2,
  shapedRecipe,
  shapelessRecipe,
} from "../src/world/crafting.js";
import { createItemStack } from "../src/world/inventory.js";
import { ItemId, getItemSwatch } from "../src/world/items.js";

const oakPlanks = getCraftingResult2x2([
  createItemStack(ItemId.OAK_LOG, 1),
  null,
  null,
  null,
]);
assert.equal(oakPlanks.itemId, ItemId.OAK_PLANKS);
assert.equal(oakPlanks.count, 4);

const acaciaPlanks = getCraftingResult2x2([
  null,
  createItemStack(ItemId.ACACIA_LOG, 1),
  null,
  null,
]);
assert.equal(acaciaPlanks.itemId, ItemId.ACACIA_PLANKS);
assert.equal(acaciaPlanks.count, 4);

for (const [logItemId, plankItemId] of [
  [ItemId.DARK_OAK_LOG, ItemId.DARK_OAK_PLANKS],
  [ItemId.BIRCH_LOG, ItemId.BIRCH_PLANKS],
  [ItemId.SPRUCE_LOG, ItemId.SPRUCE_PLANKS],
  [ItemId.JUNGLE_LOG, ItemId.JUNGLE_PLANKS],
]) {
  const planks = getCraftingResult2x2([
    null,
    null,
    createItemStack(logItemId, 1),
    null,
  ]);
  assert.equal(planks.itemId, plankItemId);
  assert.equal(planks.count, 4);
}

const leftColumnSticks = getCraftingResult2x2([
  createItemStack(ItemId.OAK_PLANKS, 1),
  null,
  createItemStack(ItemId.OAK_PLANKS, 1),
  null,
]);
assert.equal(leftColumnSticks.itemId, ItemId.STICK);
assert.equal(leftColumnSticks.count, 4);

const rightColumnSticks = getCraftingResult2x2([
  null,
  createItemStack(ItemId.DARK_OAK_PLANKS, 1),
  null,
  createItemStack(ItemId.ACACIA_PLANKS, 1),
]);
assert.equal(rightColumnSticks.itemId, ItemId.STICK);
assert.equal(rightColumnSticks.count, 4);

const spruceSticks = getCraftingResult2x2([
  createItemStack(ItemId.SPRUCE_PLANKS, 1),
  null,
  createItemStack(ItemId.BIRCH_PLANKS, 1),
  null,
]);
assert.equal(spruceSticks.itemId, ItemId.STICK);
assert.equal(spruceSticks.count, 4);

const craftingTable = getCraftingResult2x2([
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.ACACIA_PLANKS, 1),
  createItemStack(ItemId.DARK_OAK_PLANKS, 1),
]);
assert.equal(craftingTable.itemId, ItemId.CRAFTING_TABLE);
assert.equal(craftingTable.count, 1);

const mixedCraftingTable = getCraftingResult2x2([
  createItemStack(ItemId.BIRCH_PLANKS, 1),
  createItemStack(ItemId.SPRUCE_PLANKS, 1),
  createItemStack(ItemId.JUNGLE_PLANKS, 1),
  createItemStack(ItemId.DARK_OAK_PLANKS, 1),
]);
assert.equal(mixedCraftingTable.itemId, ItemId.CRAFTING_TABLE);
assert.equal(mixedCraftingTable.count, 1);

expectCrafts2x2([
  ["coal"],
  ["stick"],
], {
  coal: ItemId.CHARCOAL,
  stick: ItemId.STICK,
}, ItemId.TORCH, 4);

expectCrafts2x2([
  ["stone"],
], {
  stone: ItemId.STONE,
}, ItemId.STONE_BUTTON);

expectCrafts2x2([
  ["stick"],
  ["cobblestone"],
], {
  stick: ItemId.STICK,
  cobblestone: ItemId.COBBLESTONE,
}, ItemId.LEVER);

expectCrafts2x2([
  ["stone", "stone"],
], {
  stone: ItemId.STONE,
}, ItemId.STONE_PRESSURE_PLATE);

expectCrafts2x2([
  ["sand", "sand"],
  ["sand", "sand"],
], {
  sand: ItemId.SAND,
}, ItemId.SANDSTONE);

expectCrafts2x2([
  ["string", "string"],
  ["string", "string"],
], {
  string: ItemId.STRING,
}, ItemId.WHITE_WOOL);

expectCrafts2x2([
  ["redstone"],
  ["stick"],
], {
  redstone: ItemId.REDSTONE_DUST,
  stick: ItemId.STICK,
}, ItemId.REDSTONE_TORCH);

expectCrafts2x2([
  ["ironBlock"],
], {
  ironBlock: ItemId.IRON_BLOCK,
}, ItemId.IRON_INGOT, 9);

expectCrafts2x2([
  ["goldBlock"],
], {
  goldBlock: ItemId.GOLD_BLOCK,
}, ItemId.GOLD_INGOT, 9);

expectCrafts2x2([
  ["diamondBlock"],
], {
  diamondBlock: ItemId.DIAMOND_BLOCK,
}, ItemId.DIAMOND, 9);

expectCrafts2x2([
  ["gold"],
], {
  gold: ItemId.GOLD_INGOT,
}, ItemId.GOLD_NUGGET, 9);

expectCrafts2x2([
  ["flint"],
  ["iron"],
], {
  flint: ItemId.FLINT,
  iron: ItemId.IRON_INGOT,
}, ItemId.FLINT_AND_STEEL);

expectCrafts2x2([
  [null, "iron"],
  ["iron", null],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.SHEARS);

expectCrafts2x2([
  ["iron", null],
  [null, "iron"],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.SHEARS);

expectCrafts2x2([
  ["iron", "iron"],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.HEAVY_WEIGHTED_PRESSURE_PLATE);

expectCrafts2x2([
  ["gold", "gold"],
], {
  gold: ItemId.GOLD_INGOT,
}, ItemId.LIGHT_WEIGHTED_PRESSURE_PLATE);

expectCrafts2x2([
  ["paper", "paper"],
  ["paper", "leather"],
], {
  paper: ItemId.PAPER,
  leather: ItemId.LEATHER,
}, ItemId.BOOK);

assertCraftsShapeless2x2([
  ItemId.BONE,
], ItemId.WHITE_DYE, 3);

assertCraftsShapeless2x2([
  ItemId.POPPY,
], ItemId.RED_DYE);

assertCraftsShapeless2x2([
  ItemId.DANDELION,
], ItemId.YELLOW_DYE);

assertCraftsShapeless2x2([
  ItemId.LAPIS_LAZULI,
], ItemId.BLUE_DYE);

assertCraftsShapeless2x2([
  ItemId.PUMPKIN,
  ItemId.SUGAR,
  ItemId.EGG,
], ItemId.PUMPKIN_PIE);

assertCraftsShapeless2x2([
  ItemId.RED_DYE,
  ItemId.YELLOW_DYE,
], ItemId.ORANGE_DYE, 2);

assertCraftsShapeless2x2([
  ItemId.LAPIS_LAZULI,
  ItemId.RED_DYE,
], ItemId.PURPLE_DYE, 2);

assertCraftsShapeless2x2([
  ItemId.RED_DYE,
  ItemId.RED_DYE,
  ItemId.LAPIS_LAZULI,
  ItemId.WHITE_DYE,
], ItemId.MAGENTA_DYE, 4);

assertCraftsShapeless2x2([
  ItemId.BLACK_WOOL,
  ItemId.RED_DYE,
], ItemId.RED_WOOL);

const redLeatherChestplate = getCraftingResult2x2([
  createItemStack(ItemId.LEATHER_CHESTPLATE, 1, { damage: 7 }),
  createItemStack(ItemId.RED_DYE, 1),
  null,
  null,
]);
assert.equal(redLeatherChestplate.itemId, ItemId.LEATHER_CHESTPLATE);
assert.equal(redLeatherChestplate.count, 1);
assert.equal(redLeatherChestplate.damage, 7);
assert.equal(redLeatherChestplate.metadata, 0xb02e26);
assert.equal(getItemSwatch(redLeatherChestplate.itemId, redLeatherChestplate.metadata), "#b02e26");

const orangeLeatherChestplate = getCraftingResult2x2([
  redLeatherChestplate,
  createItemStack(ItemId.YELLOW_DYE, 1),
  null,
  null,
]);
assert.equal(orangeLeatherChestplate.itemId, ItemId.LEATHER_CHESTPLATE);
assert.equal(orangeLeatherChestplate.damage, 7);
assert.equal(orangeLeatherChestplate.metadata, 0xd78331);

assert.equal(getCraftingResult2x2([
  createItemStack(ItemId.IRON_CHESTPLATE, 1),
  createItemStack(ItemId.RED_DYE, 1),
  null,
  null,
]), null);

assert.equal(getCraftingResult2x2([
  createItemStack(ItemId.LEATHER_CHESTPLATE, 1),
  null,
  null,
  null,
]), null);

assert.equal(getCraftingResult2x2([
  createItemStack(ItemId.OAK_PLANKS, 1),
  null,
  null,
  createItemStack(ItemId.OAK_PLANKS, 1),
]), null);

const grid = [
  createItemStack(ItemId.OAK_PLANKS, 3),
  null,
  createItemStack(ItemId.OAK_PLANKS, 2),
  null,
];
const match = getCraftingMatch2x2(grid);
assert.equal(match.result.itemId, ItemId.STICK);
assert.equal(consumeCraftingIngredients(grid, match), true);
assert.equal(grid[0].count, 2);
assert.equal(grid[2].count, 1);

const customShaped = shapedRecipe({
  key: "custom_shaped",
  pattern: [["a", "b"]],
  ingredients: {
    a: ItemId.DIRT,
    b: ItemId.STONE,
  },
  result: createItemStack(ItemId.COBBLESTONE, 1),
});
assert.equal(customShaped.match([
  null,
  null,
  createItemStack(ItemId.DIRT, 1),
  createItemStack(ItemId.STONE, 1),
]).result.itemId, ItemId.COBBLESTONE);

const paddedShaped = shapedRecipe({
  key: "padded_shaped",
  pattern: [
    [null, null, null],
    [null, "a", null],
    [null, null, null],
  ],
  ingredients: {
    a: ItemId.DIRT,
  },
  result: createItemStack(ItemId.GRAVEL, 1),
});
assert.equal(paddedShaped.match([
  null,
  createItemStack(ItemId.DIRT, 1),
  null,
  null,
]).result.itemId, ItemId.GRAVEL);

const spacedShaped = shapedRecipe({
  key: "spaced_shaped",
  pattern: [
    ["a"],
    [null],
    ["b"],
  ],
  ingredients: {
    a: ItemId.DIRT,
    b: ItemId.STONE,
  },
  result: createItemStack(ItemId.COBBLESTONE, 1),
});
assert.equal(spacedShaped.match([
  createItemStack(ItemId.DIRT, 1),
  null,
  createItemStack(ItemId.STONE, 1),
], { width: 1, height: 3 }).result.itemId, ItemId.COBBLESTONE);
assert.equal(spacedShaped.match([
  createItemStack(ItemId.DIRT, 1),
  createItemStack(ItemId.STONE, 1),
  null,
], { width: 1, height: 3 }), null);

const emptyShaped = shapedRecipe({
  key: "empty_shaped",
  pattern: [
    [null],
  ],
  ingredients: {},
  result: createItemStack(ItemId.DIRT, 1),
});
assert.equal(emptyShaped.match([null, null, null, null]), null);

const customShapeless = shapelessRecipe({
  key: "custom_shapeless",
  ingredients: [ItemId.DIRT, ItemId.STONE],
  result: createItemStack(ItemId.GRAVEL, 1),
});
assert.equal(customShapeless.match([
  null,
  createItemStack(ItemId.STONE, 1),
  createItemStack(ItemId.DIRT, 1),
  null,
]).result.itemId, ItemId.GRAVEL);

const overlappingShapeless = shapelessRecipe({
  key: "overlapping_shapeless",
  ingredients: [[ItemId.OAK_PLANKS, ItemId.STICK], ItemId.OAK_PLANKS],
  result: createItemStack(ItemId.TORCH, 1),
});
assert.equal(overlappingShapeless.match([
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.STICK, 1),
  null,
  null,
]).result.itemId, ItemId.TORCH);

const emptyShapeless = shapelessRecipe({
  key: "empty_shapeless",
  ingredients: [],
  result: createItemStack(ItemId.DIRT, 1),
});
assert.equal(emptyShapeless.match([null, null, null, null]), null);

const woodenPickaxe = getCraftingResult3x3([
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.ACACIA_PLANKS, 1),
  createItemStack(ItemId.DARK_OAK_PLANKS, 1),
  null,
  createItemStack(ItemId.STICK, 1),
  null,
  null,
  createItemStack(ItemId.STICK, 1),
  null,
]);
assert.equal(woodenPickaxe.itemId, ItemId.WOODEN_PICKAXE);
assert.equal(woodenPickaxe.count, 1);

const craftingTableInTableGrid = getCraftingResult3x3([
  null,
  null,
  null,
  null,
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.OAK_PLANKS, 1),
  null,
  createItemStack(ItemId.ACACIA_PLANKS, 1),
  createItemStack(ItemId.DARK_OAK_PLANKS, 1),
]);
assert.equal(craftingTableInTableGrid.itemId, ItemId.CRAFTING_TABLE);

const stonePickaxe = getCraftingResult3x3([
  createItemStack(ItemId.COBBLESTONE, 1),
  createItemStack(ItemId.COBBLESTONE, 1),
  createItemStack(ItemId.COBBLESTONE, 1),
  null,
  createItemStack(ItemId.STICK, 1),
  null,
  null,
  createItemStack(ItemId.STICK, 1),
  null,
]);
assert.equal(stonePickaxe.itemId, ItemId.STONE_PICKAXE);

for (const tier of [
  {
    material: ItemId.BIRCH_PLANKS,
    pickaxe: ItemId.WOODEN_PICKAXE,
    axe: ItemId.WOODEN_AXE,
    shovel: ItemId.WOODEN_SHOVEL,
    hoe: ItemId.WOODEN_HOE,
    sword: ItemId.WOODEN_SWORD,
  },
  {
    material: ItemId.COBBLESTONE,
    pickaxe: ItemId.STONE_PICKAXE,
    axe: ItemId.STONE_AXE,
    shovel: ItemId.STONE_SHOVEL,
    hoe: ItemId.STONE_HOE,
    sword: ItemId.STONE_SWORD,
  },
  {
    material: ItemId.IRON_INGOT,
    pickaxe: ItemId.IRON_PICKAXE,
    axe: ItemId.IRON_AXE,
    shovel: ItemId.IRON_SHOVEL,
    hoe: ItemId.IRON_HOE,
    sword: ItemId.IRON_SWORD,
  },
  {
    material: ItemId.DIAMOND,
    pickaxe: ItemId.DIAMOND_PICKAXE,
    axe: ItemId.DIAMOND_AXE,
    shovel: ItemId.DIAMOND_SHOVEL,
    hoe: ItemId.DIAMOND_HOE,
    sword: ItemId.DIAMOND_SWORD,
  },
  {
    material: ItemId.GOLD_INGOT,
    pickaxe: ItemId.GOLDEN_PICKAXE,
    axe: ItemId.GOLDEN_AXE,
    shovel: ItemId.GOLDEN_SHOVEL,
    hoe: ItemId.GOLDEN_HOE,
    sword: ItemId.GOLDEN_SWORD,
  },
]) {
  const ingredients = { material: tier.material, stick: ItemId.STICK };
  expectCrafts3x3([
    ["material", "material", "material"],
    [null, "stick", null],
    [null, "stick", null],
  ], ingredients, tier.pickaxe);
  expectCrafts3x3([
    ["material", "material"],
    ["material", "stick"],
    [null, "stick"],
  ], ingredients, tier.axe);
  expectCrafts3x3([
    ["material", "material"],
    ["stick", "material"],
    ["stick", null],
  ], ingredients, tier.axe);
  expectCrafts3x3([
    ["material"],
    ["stick"],
    ["stick"],
  ], ingredients, tier.shovel);
  expectCrafts3x3([
    ["material", "material"],
    [null, "stick"],
    [null, "stick"],
  ], ingredients, tier.hoe);
  expectCrafts3x3([
    ["material", "material"],
    ["stick", null],
    ["stick", null],
  ], ingredients, tier.hoe);
  expectCrafts3x3([
    ["material"],
    ["material"],
    ["stick"],
  ], ingredients, tier.sword);
}

for (const tier of [
  {
    material: ItemId.LEATHER,
    helmet: ItemId.LEATHER_HELMET,
    chestplate: ItemId.LEATHER_CHESTPLATE,
    leggings: ItemId.LEATHER_LEGGINGS,
    boots: ItemId.LEATHER_BOOTS,
  },
  {
    material: ItemId.IRON_INGOT,
    helmet: ItemId.IRON_HELMET,
    chestplate: ItemId.IRON_CHESTPLATE,
    leggings: ItemId.IRON_LEGGINGS,
    boots: ItemId.IRON_BOOTS,
  },
  {
    material: ItemId.DIAMOND,
    helmet: ItemId.DIAMOND_HELMET,
    chestplate: ItemId.DIAMOND_CHESTPLATE,
    leggings: ItemId.DIAMOND_LEGGINGS,
    boots: ItemId.DIAMOND_BOOTS,
  },
  {
    material: ItemId.GOLD_INGOT,
    helmet: ItemId.GOLDEN_HELMET,
    chestplate: ItemId.GOLDEN_CHESTPLATE,
    leggings: ItemId.GOLDEN_LEGGINGS,
    boots: ItemId.GOLDEN_BOOTS,
  },
]) {
  const ingredients = { material: tier.material };
  expectCrafts3x3([
    ["material", "material", "material"],
    ["material", null, "material"],
  ], ingredients, tier.helmet);
  expectCrafts3x3([
    ["material", null, "material"],
    ["material", "material", "material"],
    ["material", "material", "material"],
  ], ingredients, tier.chestplate);
  expectCrafts3x3([
    ["material", "material", "material"],
    ["material", null, "material"],
    ["material", null, "material"],
  ], ingredients, tier.leggings);
  expectCrafts3x3([
    ["material", null, "material"],
    ["material", null, "material"],
  ], ingredients, tier.boots);
}

expectCrafts3x3([
  ["iron", "iron", "iron"],
  ["iron", "iron", "iron"],
  ["iron", "iron", "iron"],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.IRON_BLOCK);

expectCrafts3x3([
  ["gold", "gold", "gold"],
  ["gold", "gold", "gold"],
  ["gold", "gold", "gold"],
], {
  gold: ItemId.GOLD_INGOT,
}, ItemId.GOLD_BLOCK);

expectCrafts3x3([
  ["nugget", "nugget", "nugget"],
  ["nugget", "nugget", "nugget"],
  ["nugget", "nugget", "nugget"],
], {
  nugget: ItemId.GOLD_NUGGET,
}, ItemId.GOLD_INGOT);

expectCrafts3x3([
  ["diamond", "diamond", "diamond"],
  ["diamond", "diamond", "diamond"],
  ["diamond", "diamond", "diamond"],
], {
  diamond: ItemId.DIAMOND,
}, ItemId.DIAMOND_BLOCK);

expectCrafts3x3([
  ["melon", "melon", "melon"],
  ["melon", "melon", "melon"],
  ["melon", "melon", "melon"],
], {
  melon: ItemId.MELON_SLICE,
}, ItemId.MELON);

expectCrafts3x3([
  ["iron", "iron"],
  ["iron", "iron"],
  ["iron", "iron"],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.IRON_DOOR);

expectCrafts3x3([
  ["iron", "iron", "iron"],
  ["iron", "iron", "iron"],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.IRON_BARS, 16);

expectCrafts3x3([
  ["iron", null, "iron"],
  ["iron", "stick", "iron"],
  ["iron", null, "iron"],
], {
  iron: ItemId.IRON_INGOT,
  stick: ItemId.STICK,
}, ItemId.RAIL, 16);

expectCrafts3x3([
  ["iron", null, "iron"],
  ["iron", "plate", "iron"],
  ["iron", "redstone", "iron"],
], {
  iron: ItemId.IRON_INGOT,
  plate: ItemId.STONE_PRESSURE_PLATE,
  redstone: ItemId.REDSTONE_DUST,
}, ItemId.DETECTOR_RAIL, 6);

expectCrafts3x3([
  ["iron", "stick", "iron"],
  ["iron", "torch", "iron"],
  ["iron", "stick", "iron"],
], {
  iron: ItemId.IRON_INGOT,
  stick: ItemId.STICK,
  torch: ItemId.REDSTONE_TORCH,
}, ItemId.ACTIVATOR_RAIL, 6);

expectCrafts3x3([
  ["gold", null, "gold"],
  ["gold", "stick", "gold"],
  ["gold", "redstone", "gold"],
], {
  gold: ItemId.GOLD_INGOT,
  stick: ItemId.STICK,
  redstone: ItemId.REDSTONE_DUST,
}, ItemId.POWERED_RAIL, 6);

expectCrafts3x3([
  ["iron", null, "iron"],
  ["iron", "iron", "iron"],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.MINECART);

expectCrafts3x3([
  ["iron", null, "iron"],
  ["iron", null, "iron"],
  ["iron", "iron", "iron"],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.CAULDRON);

expectCrafts3x3([
  ["planks", "planks", "planks"],
  ["cobblestone", "iron", "cobblestone"],
  ["cobblestone", "redstone", "cobblestone"],
], {
  planks: ItemId.OAK_PLANKS,
  cobblestone: ItemId.COBBLESTONE,
  iron: ItemId.IRON_INGOT,
  redstone: ItemId.REDSTONE_DUST,
}, ItemId.PISTON);

expectCrafts3x3([
  ["iron", null, "iron"],
  ["iron", "chest", "iron"],
  [null, "iron", null],
], {
  iron: ItemId.IRON_INGOT,
  chest: ItemId.CHEST,
}, ItemId.HOPPER);

expectCrafts3x3([
  ["ironBlock", "ironBlock", "ironBlock"],
  [null, "iron", null],
  ["iron", "iron", "iron"],
], {
  ironBlock: ItemId.IRON_BLOCK,
  iron: ItemId.IRON_INGOT,
}, ItemId.ANVIL);

expectCrafts3x3([
  ["iron"],
  ["stick"],
  ["planks"],
], {
  iron: ItemId.IRON_INGOT,
  stick: ItemId.STICK,
  planks: ItemId.BIRCH_PLANKS,
}, ItemId.TRIPWIRE_HOOK, 2);

expectCrafts3x3([
  [null, "gold", null],
  ["gold", "redstone", "gold"],
  [null, "gold", null],
], {
  gold: ItemId.GOLD_INGOT,
  redstone: ItemId.REDSTONE_DUST,
}, ItemId.CLOCK);

expectCrafts3x3([
  [null, "iron", null],
  ["iron", "redstone", "iron"],
  [null, "iron", null],
], {
  iron: ItemId.IRON_INGOT,
  redstone: ItemId.REDSTONE_DUST,
}, ItemId.COMPASS);

expectCrafts3x3([
  ["sugarCane", "sugarCane", "sugarCane"],
], {
  sugarCane: ItemId.SUGAR_CANE,
}, ItemId.PAPER, 3);

assertCraftsShapeless2x2([
  ItemId.SUGAR_CANE,
], ItemId.SUGAR);

expectCrafts3x3([
  ["planks", "planks", "planks"],
  ["planks", "diamond", "planks"],
  ["planks", "planks", "planks"],
], {
  planks: ItemId.SPRUCE_PLANKS,
  diamond: ItemId.DIAMOND,
}, ItemId.JUKEBOX);

expectCrafts3x3([
  [null, "book", null],
  ["diamond", "obsidian", "diamond"],
  ["obsidian", "obsidian", "obsidian"],
], {
  book: ItemId.BOOK,
  diamond: ItemId.DIAMOND,
  obsidian: ItemId.OBSIDIAN,
}, ItemId.ENCHANTING_TABLE);

expectCrafts3x3([
  [null, "blazeRod", null],
  ["cobblestone", "cobblestone", "cobblestone"],
], {
  blazeRod: ItemId.BLAZE_ROD,
  cobblestone: ItemId.COBBLESTONE,
}, ItemId.BREWING_STAND);

expectCrafts3x3([
  ["glass", null, "glass"],
  [null, "glass", null],
], {
  glass: ItemId.GLASS,
}, ItemId.GLASS_BOTTLE, 3);

for (const color of [
  { dye: ItemId.WHITE_DYE, wool: ItemId.WHITE_WOOL, glass: ItemId.WHITE_STAINED_GLASS, clay: ItemId.WHITE_HARDENED_CLAY },
  { dye: ItemId.ORANGE_DYE, wool: ItemId.ORANGE_WOOL, glass: ItemId.ORANGE_STAINED_GLASS, clay: ItemId.ORANGE_HARDENED_CLAY },
  { dye: ItemId.MAGENTA_DYE, wool: ItemId.MAGENTA_WOOL, glass: ItemId.MAGENTA_STAINED_GLASS, clay: ItemId.MAGENTA_HARDENED_CLAY },
  { dye: ItemId.LIGHT_BLUE_DYE, wool: ItemId.LIGHT_BLUE_WOOL, glass: ItemId.LIGHT_BLUE_STAINED_GLASS, clay: ItemId.LIGHT_BLUE_HARDENED_CLAY },
  { dye: ItemId.YELLOW_DYE, wool: ItemId.YELLOW_WOOL, glass: ItemId.YELLOW_STAINED_GLASS, clay: ItemId.YELLOW_HARDENED_CLAY },
  { dye: ItemId.LIME_DYE, wool: ItemId.LIME_WOOL, glass: ItemId.LIME_STAINED_GLASS, clay: ItemId.LIME_HARDENED_CLAY },
  { dye: ItemId.PINK_DYE, wool: ItemId.PINK_WOOL, glass: ItemId.PINK_STAINED_GLASS, clay: ItemId.PINK_HARDENED_CLAY },
  { dye: ItemId.GRAY_DYE, wool: ItemId.GRAY_WOOL, glass: ItemId.GRAY_STAINED_GLASS, clay: ItemId.GRAY_HARDENED_CLAY },
  { dye: ItemId.LIGHT_GRAY_DYE, wool: ItemId.LIGHT_GRAY_WOOL, glass: ItemId.LIGHT_GRAY_STAINED_GLASS, clay: ItemId.LIGHT_GRAY_HARDENED_CLAY },
  { dye: ItemId.CYAN_DYE, wool: ItemId.CYAN_WOOL, glass: ItemId.CYAN_STAINED_GLASS, clay: ItemId.CYAN_HARDENED_CLAY },
  { dye: ItemId.PURPLE_DYE, wool: ItemId.PURPLE_WOOL, glass: ItemId.PURPLE_STAINED_GLASS, clay: ItemId.PURPLE_HARDENED_CLAY },
  { dye: ItemId.BLUE_DYE, wool: ItemId.BLUE_WOOL, glass: ItemId.BLUE_STAINED_GLASS, clay: ItemId.BLUE_HARDENED_CLAY },
  { dye: ItemId.BROWN_DYE, wool: ItemId.BROWN_WOOL, glass: ItemId.BROWN_STAINED_GLASS, clay: ItemId.BROWN_HARDENED_CLAY },
  { dye: ItemId.GREEN_DYE, wool: ItemId.GREEN_WOOL, glass: ItemId.GREEN_STAINED_GLASS, clay: ItemId.GREEN_HARDENED_CLAY },
  { dye: ItemId.RED_DYE, wool: ItemId.RED_WOOL, glass: ItemId.RED_STAINED_GLASS, clay: ItemId.RED_HARDENED_CLAY },
  { dye: ItemId.BLACK_DYE, wool: ItemId.BLACK_WOOL, glass: ItemId.BLACK_STAINED_GLASS, clay: ItemId.BLACK_HARDENED_CLAY },
]) {
  assertCraftsShapeless2x2([
    ItemId.WHITE_WOOL,
    color.dye,
  ], color.wool);

  expectCrafts3x3([
    ["glass", "glass", "glass"],
    ["glass", "dye", "glass"],
    ["glass", "glass", "glass"],
  ], {
    glass: ItemId.GLASS,
    dye: color.dye,
  }, color.glass, 8);

  expectCrafts3x3([
    ["clay", "clay", "clay"],
    ["clay", "dye", "clay"],
    ["clay", "clay", "clay"],
  ], {
    clay: ItemId.HARDENED_CLAY,
    dye: color.dye,
  }, color.clay, 8);
}

expectCrafts3x3([
  ["glass", "glass", "glass"],
  ["glass", "lapis", "glass"],
  ["glass", "glass", "glass"],
], {
  glass: ItemId.GLASS,
  lapis: ItemId.LAPIS_LAZULI,
}, ItemId.BLUE_STAINED_GLASS, 8);

const furnace = getCraftingResult3x3([
  createItemStack(ItemId.COBBLESTONE, 1),
  createItemStack(ItemId.COBBLESTONE, 1),
  createItemStack(ItemId.COBBLESTONE, 1),
  createItemStack(ItemId.COBBLESTONE, 1),
  null,
  createItemStack(ItemId.COBBLESTONE, 1),
  createItemStack(ItemId.COBBLESTONE, 1),
  createItemStack(ItemId.COBBLESTONE, 1),
  createItemStack(ItemId.COBBLESTONE, 1),
]);
assert.equal(furnace.itemId, ItemId.FURNACE);

const chest = getCraftingResult3x3([
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.OAK_PLANKS, 1),
  null,
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.OAK_PLANKS, 1),
  createItemStack(ItemId.OAK_PLANKS, 1),
]);
assert.equal(chest.itemId, ItemId.CHEST);

expectCrafts3x3([
  ["planks", "planks"],
  ["planks", "planks"],
  ["planks", "planks"],
], {
  planks: ItemId.JUNGLE_PLANKS,
}, ItemId.OAK_DOOR);

expectCrafts3x3([
  ["iron", null, "iron"],
  [null, "iron", null],
], {
  iron: ItemId.IRON_INGOT,
}, ItemId.BUCKET);

expectCrafts3x3([
  [null, "stick", "string"],
  ["stick", null, "string"],
  [null, "stick", "string"],
], {
  stick: ItemId.STICK,
  string: ItemId.STRING,
}, ItemId.BOW);

expectCrafts3x3([
  ["flint"],
  ["stick"],
  ["feather"],
], {
  flint: ItemId.FLINT,
  stick: ItemId.STICK,
  feather: ItemId.FEATHER,
}, ItemId.ARROW, 4);

expectCrafts3x3([
  [null, null, "stick"],
  [null, "stick", "string"],
  ["stick", null, "string"],
], {
  stick: ItemId.STICK,
  string: ItemId.STRING,
}, ItemId.FISHING_ROD);

expectCrafts3x3([
  ["gold", "gold", "gold"],
  ["gold", "apple", "gold"],
  ["gold", "gold", "gold"],
], {
  gold: ItemId.GOLD_INGOT,
  apple: ItemId.APPLE,
}, ItemId.GOLDEN_APPLE);

const torches = getCraftingResult3x3([
  null,
  createItemStack(ItemId.COAL, 1),
  null,
  null,
  createItemStack(ItemId.STICK, 1),
  null,
  null,
  null,
  null,
]);
assert.equal(torches.itemId, ItemId.TORCH);
assert.equal(torches.count, 4);

const bread = getCraftingResult3x3([
  createItemStack(ItemId.WHEAT, 1),
  createItemStack(ItemId.WHEAT, 1),
  createItemStack(ItemId.WHEAT, 1),
  null,
  null,
  null,
  null,
  null,
  null,
]);
assert.equal(bread.itemId, ItemId.BREAD);
assert.equal(bread.count, 1);

const cookies = getCraftingResult3x3([
  createItemStack(ItemId.WHEAT, 1),
  createItemStack(ItemId.BROWN_DYE, 1),
  createItemStack(ItemId.WHEAT, 1),
  null,
  null,
  null,
  null,
  null,
  null,
]);
assert.equal(cookies.itemId, ItemId.COOKIE);
assert.equal(cookies.count, 8);

console.log("crafting tests ok");

function expectCrafts2x2(pattern, ingredients, expectedItemId, expectedCount = 1) {
  const result = getCraftingResult2x2(patternToGrid(pattern, 2, 2, ingredients));
  assert.equal(result?.itemId, expectedItemId);
  assert.equal(result?.count, expectedCount);
}

function expectCrafts3x3(pattern, ingredients, expectedItemId, expectedCount = 1) {
  const result = getCraftingResult3x3(patternToGrid(pattern, 3, 3, ingredients));
  assert.equal(result?.itemId, expectedItemId);
  assert.equal(result?.count, expectedCount);
}

function assertCraftsShapeless2x2(itemIds, expectedItemId, expectedCount = 1) {
  const grid = new Array(4).fill(null);
  for (let index = 0; index < itemIds.length; index += 1) {
    grid[index] = createItemStack(itemIds[index], 1);
  }
  const result = getCraftingResult2x2(grid);
  assert.equal(result?.itemId, expectedItemId);
  assert.equal(result?.count, expectedCount);
}

function patternToGrid(pattern, width, height, ingredients) {
  const grid = new Array(width * height).fill(null);
  for (let y = 0; y < Math.min(height, pattern.length); y += 1) {
    const row = pattern[y] ?? [];
    for (let x = 0; x < Math.min(width, row.length); x += 1) {
      const ingredientName = row[x];
      if (!ingredientName) continue;
      grid[y * width + x] = createItemStack(ingredients[ingredientName], 1);
    }
  }
  return grid;
}
