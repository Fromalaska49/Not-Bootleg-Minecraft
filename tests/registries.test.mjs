import assert from "node:assert/strict";
import { buildChunkMesh } from "../src/render/renderer.js";
import { TEXTURE_SIZE, getTextureEntry, getTextureIndex } from "../src/assets/textureManifest.js";
import {
  BLOCK_COLLIDABLE,
  BLOCK_LIGHT_EMISSION,
  BLOCK_OPACITY,
  BLOCK_RENDER_TYPE,
  BLOCKS,
  BlockId,
  RenderType,
  RenderTypeCode,
  getBlock,
  isKnownBlockId,
  tileForBlockFace,
} from "../src/world/blocks.js";
import {
  FACE_DOWN,
  FACE_NORTH,
  FACE_UP,
  CHUNK_SIZE,
} from "../src/core/config.js";
import { Chunk } from "../src/world/chunk.js";
import {
  ITEM_BURN_TIME,
  ITEM_DURABILITY,
  ITEM_HARVEST_LEVEL,
  ITEM_MAX_STACK,
  ITEM_PLACE_BLOCK,
  ItemId,
  ItemUseAction,
  getAttackDamage,
  getItem,
  getPlaceBlockId,
  isKnownItemId,
  shouldDamageItemOnMelee,
} from "../src/world/items.js";
import {
  canBreakBlock,
  getBlockBreakSeconds,
  getBlockDrops,
  getMiningProfile,
} from "../src/world/mining.js";

const requiredBlockIds = [
  BlockId.AIR,
  BlockId.STONE,
  BlockId.GRASS_BLOCK,
  BlockId.DIRT,
  BlockId.COBBLESTONE,
  BlockId.BEDROCK,
  BlockId.SAND,
  BlockId.GRAVEL,
  BlockId.CLAY,
  BlockId.WATER,
  BlockId.LAVA,
  BlockId.GLASS,
  BlockId.OAK_LOG,
  BlockId.OAK_PLANKS,
  BlockId.OAK_LEAVES,
  BlockId.OAK_SAPLING,
  BlockId.CRAFTING_TABLE,
  BlockId.FURNACE,
  BlockId.CHEST,
  BlockId.TORCH,
  BlockId.COAL_ORE,
  BlockId.IRON_ORE,
  BlockId.GOLD_ORE,
  BlockId.REDSTONE_ORE,
  BlockId.LAPIS_ORE,
  BlockId.DIAMOND_ORE,
  BlockId.EMERALD_ORE,
  BlockId.FARMLAND,
  BlockId.WHEAT_CROP,
  BlockId.WHITE_WOOL,
  BlockId.SNOW,
  BlockId.ICE,
  BlockId.PACKED_ICE,
  BlockId.ACACIA_LOG,
  BlockId.ACACIA_PLANKS,
  BlockId.ACACIA_LEAVES,
  BlockId.DARK_OAK_LOG,
  BlockId.DARK_OAK_PLANKS,
  BlockId.DARK_OAK_LEAVES,
  BlockId.PODZOL,
  BlockId.MYCELIUM,
  BlockId.RED_SAND,
  BlockId.CACTUS,
  BlockId.SUGAR_CANE,
  BlockId.POPPY,
  BlockId.DANDELION,
  BlockId.TALL_GRASS,
  BlockId.FERN,
  BlockId.DEAD_BUSH,
  BlockId.BROWN_MUSHROOM,
  BlockId.RED_MUSHROOM,
  BlockId.LILY_PAD,
  BlockId.WHITE_STAINED_GLASS,
  BlockId.BLACK_STAINED_GLASS,
  BlockId.HARDENED_CLAY,
  BlockId.BLACK_HARDENED_CLAY,
  BlockId.BLACK_WOOL,
  BlockId.SANDSTONE,
  BlockId.BIRCH_LOG,
  BlockId.BIRCH_PLANKS,
  BlockId.BIRCH_LEAVES,
  BlockId.SPRUCE_LOG,
  BlockId.SPRUCE_PLANKS,
  BlockId.SPRUCE_LEAVES,
  BlockId.JUNGLE_LOG,
  BlockId.JUNGLE_PLANKS,
  BlockId.JUNGLE_LEAVES,
  BlockId.PUMPKIN,
  BlockId.MELON,
  BlockId.OAK_DOOR,
  BlockId.STONE_BUTTON,
  BlockId.LEVER,
  BlockId.STONE_PRESSURE_PLATE,
  BlockId.REDSTONE_WIRE,
  BlockId.REDSTONE_TORCH,
  BlockId.REDSTONE_LAMP,
  BlockId.LIT_REDSTONE_LAMP,
  BlockId.MONSTER_SPAWNER,
  BlockId.MOSSY_COBBLESTONE,
  BlockId.IRON_BLOCK,
  BlockId.IRON_DOOR,
  BlockId.IRON_BARS,
  BlockId.RAIL,
  BlockId.DETECTOR_RAIL,
  BlockId.ACTIVATOR_RAIL,
  BlockId.CAULDRON,
  BlockId.PISTON,
  BlockId.HOPPER,
  BlockId.ANVIL,
  BlockId.TRIPWIRE_HOOK,
  BlockId.HEAVY_WEIGHTED_PRESSURE_PLATE,
  BlockId.GOLD_BLOCK,
  BlockId.LIGHT_WEIGHTED_PRESSURE_PLATE,
  BlockId.POWERED_RAIL,
  BlockId.DIAMOND_BLOCK,
  BlockId.JUKEBOX,
  BlockId.OBSIDIAN,
  BlockId.ENCHANTING_TABLE,
  BlockId.BREWING_STAND,
];

for (const blockId of requiredBlockIds) {
  assert.equal(isKnownBlockId(blockId), true, `missing block ${blockId}`);
  assert.notEqual(getBlock(blockId).name, "Unknown Block");
}

assert.equal(isKnownBlockId(9999), false);
assert.equal(getBlock(9999).name, "Unknown Block");
assert.equal(BLOCK_OPACITY[BlockId.STONE], getBlock(BlockId.STONE).opacity);
assert.equal(BLOCK_COLLIDABLE[BlockId.TORCH], 0);
assert.equal(BLOCK_COLLIDABLE[BlockId.SNOW], 0);
assert.equal(BLOCK_LIGHT_EMISSION[BlockId.TORCH], 14);
assert.equal(BLOCK_LIGHT_EMISSION[BlockId.LAVA], 15);
assert.equal(BLOCK_LIGHT_EMISSION[BlockId.LIT_REDSTONE_LAMP], 15);
assert.equal(BLOCK_RENDER_TYPE[BlockId.POPPY], RenderTypeCode[RenderType.CROSS]);
assert.equal(BLOCK_RENDER_TYPE[BlockId.SNOW], RenderTypeCode[RenderType.LAYER]);

const requiredItemIds = [
  ItemId.STICK,
  ItemId.COAL,
  ItemId.CHARCOAL,
  ItemId.IRON_INGOT,
  ItemId.GOLD_INGOT,
  ItemId.DIAMOND,
  ItemId.REDSTONE_DUST,
  ItemId.LAPIS_LAZULI,
  ItemId.EMERALD,
  ItemId.LEATHER,
  ItemId.FEATHER,
  ItemId.BONE,
  ItemId.GUNPOWDER,
  ItemId.STRING,
  ItemId.FLINT,
  ItemId.FLINT_AND_STEEL,
  ItemId.SHEARS,
  ItemId.COMPASS,
  ItemId.MINECART,
  ItemId.GOLD_NUGGET,
  ItemId.CLOCK,
  ItemId.PAPER,
  ItemId.BOOK,
  ItemId.SUGAR,
  ItemId.BLAZE_ROD,
  ItemId.NETHER_WART,
  ItemId.GLASS_BOTTLE,
  ItemId.POTION,
  ItemId.RAW_FISH,
  ItemId.RAW_SALMON,
  ItemId.CLOWNFISH,
  ItemId.PUFFERFISH,
  ItemId.COOKED_FISH,
  ItemId.COOKED_SALMON,
  ItemId.BUCKET,
  ItemId.WATER_BUCKET,
  ItemId.LAVA_BUCKET,
  ItemId.SADDLE,
  ItemId.NAME_TAG,
  ItemId.MUSIC_DISC_13,
  ItemId.MUSIC_DISC_CAT,
  ItemId.IRON_HORSE_ARMOR,
  ItemId.GOLDEN_HORSE_ARMOR,
  ItemId.DIAMOND_HORSE_ARMOR,
  ItemId.ENCHANTED_BOOK,
  ItemId.WHEAT,
  ItemId.WHEAT_SEEDS,
  ItemId.APPLE,
  ItemId.GOLDEN_APPLE,
  ItemId.BREAD,
  ItemId.MELON_SLICE,
  ItemId.CARROT,
  ItemId.POTATO,
  ItemId.BAKED_POTATO,
  ItemId.PUMPKIN_PIE,
  ItemId.COOKIE,
  ItemId.EGG,
  ItemId.ROTTEN_FLESH,
  ItemId.ENDER_PEARL,
  ItemId.SLIMEBALL,
  ItemId.SPIDER_EYE,
  ItemId.RAW_BEEF,
  ItemId.COOKED_BEEF,
  ItemId.RAW_PORKCHOP,
  ItemId.COOKED_PORKCHOP,
  ItemId.RAW_CHICKEN,
  ItemId.COOKED_CHICKEN,
  ItemId.WHITE_DYE,
  ItemId.BLACK_DYE,
  ItemId.WOODEN_PICKAXE,
  ItemId.STONE_PICKAXE,
  ItemId.IRON_PICKAXE,
  ItemId.DIAMOND_PICKAXE,
  ItemId.GOLDEN_PICKAXE,
  ItemId.WOODEN_AXE,
  ItemId.WOODEN_SHOVEL,
  ItemId.WOODEN_HOE,
  ItemId.WOODEN_SWORD,
  ItemId.LEATHER_HELMET,
  ItemId.LEATHER_CHESTPLATE,
  ItemId.LEATHER_LEGGINGS,
  ItemId.LEATHER_BOOTS,
  ItemId.IRON_HELMET,
  ItemId.IRON_CHESTPLATE,
  ItemId.IRON_LEGGINGS,
  ItemId.IRON_BOOTS,
  ItemId.DIAMOND_HELMET,
  ItemId.DIAMOND_CHESTPLATE,
  ItemId.DIAMOND_LEGGINGS,
  ItemId.DIAMOND_BOOTS,
  ItemId.GOLDEN_HELMET,
  ItemId.GOLDEN_CHESTPLATE,
  ItemId.GOLDEN_LEGGINGS,
  ItemId.GOLDEN_BOOTS,
  ItemId.BOW,
  ItemId.ARROW,
  ItemId.FISHING_ROD,
];

for (const itemId of requiredItemIds) {
  assert.equal(isKnownItemId(itemId), true, `missing item ${itemId}`);
  assert.notEqual(getItem(itemId).name, "Unknown Item");
}

for (const block of BLOCKS.filter(Boolean)) {
  if (block.id === BlockId.AIR) continue;

  assert.equal(getItem(block.id).useAction, ItemUseAction.PLACE_BLOCK);
  assert.equal(getPlaceBlockId(block.id), block.id);
}

assert.equal(isKnownItemId(9999), false);
assert.equal(getItem(9999).name, "Unknown Item");
assert.equal(getPlaceBlockId(9999), null);
assert.equal(ITEM_MAX_STACK[ItemId.DIRT], 64);
assert.equal(ITEM_DURABILITY[ItemId.WOODEN_PICKAXE], 59);
assert.equal(getItem(ItemId.WOODEN_PICKAXE).toolClass, "pickaxe");
assert.equal(getItem(ItemId.WOODEN_AXE).toolClass, "axe");
assert.equal(getItem(ItemId.WOODEN_SHOVEL).toolClass, "shovel");
assert.equal(getItem(ItemId.WOODEN_HOE).toolClass, "hoe");
assert.equal(getItem(ItemId.WOODEN_SWORD).toolClass, "sword");
assert.equal(getItem(ItemId.SHEARS).toolClass, "shears");
assert.equal(ITEM_DURABILITY[ItemId.FLINT_AND_STEEL], 64);
assert.equal(ITEM_DURABILITY[ItemId.SHEARS], 238);
assert.equal(getAttackDamage(null), 1);
assert.equal(getAttackDamage(ItemId.WOODEN_SWORD), 4);
assert.equal(getAttackDamage(ItemId.DIAMOND_SWORD), 7);
assert.ok(getAttackDamage(ItemId.IRON_AXE) > getAttackDamage(null));
assert.equal(getItem(ItemId.LEATHER_BOOTS).armorValues.slot, "feet");
assert.equal(getItem(ItemId.DIAMOND_CHESTPLATE).armorValues.defense, 8);
assert.equal(ITEM_DURABILITY[ItemId.GOLDEN_BOOTS], 91);
assert.equal(shouldDamageItemOnMelee(null), false);
assert.equal(shouldDamageItemOnMelee(ItemId.IRON_SWORD), true);
assert.equal(shouldDamageItemOnMelee(ItemId.IRON_PICKAXE), true);
assert.equal(shouldDamageItemOnMelee(ItemId.BOW), false);
assert.equal(shouldDamageItemOnMelee(ItemId.DIAMOND_CHESTPLATE), false);
assert.equal(ITEM_PLACE_BLOCK[ItemId.DIRT], BlockId.DIRT);
assert.equal(ITEM_HARVEST_LEVEL[ItemId.DIAMOND_PICKAXE], 3);
assert.equal(ITEM_BURN_TIME[ItemId.COAL], 1600);
assert.equal(getItem(ItemId.BUCKET).useAction, ItemUseAction.BUCKET);
assert.equal(getItem(ItemId.WATER_BUCKET).useAction, ItemUseAction.BUCKET);
assert.equal(getItem(ItemId.LAVA_BUCKET).useAction, ItemUseAction.BUCKET);
assert.equal(ITEM_MAX_STACK[ItemId.WATER_BUCKET], 1);
assert.equal(ITEM_MAX_STACK[ItemId.LAVA_BUCKET], 1);
assert.equal(getItem(ItemId.COOKED_FISH).useAction, ItemUseAction.EAT);
assert.equal(getItem(ItemId.CLOWNFISH).foodValues.hunger, 1);
assert.equal(getItem(ItemId.PUFFERFISH).foodValues.effects.some((effect) => effect.id === "hunger"), true);
assert.equal(getItem(ItemId.CARROT).foodValues.hunger, 3);
assert.equal(getItem(ItemId.PUMPKIN_PIE).foodValues.saturation, 4.8);
assert.equal(ITEM_MAX_STACK[ItemId.EGG], 16);

assert.equal(canBreakBlock(BlockId.BEDROCK), false);
assert.equal(canBreakBlock(BlockId.WATER), false);
assert.equal(canBreakBlock(BlockId.DIRT), true);
assert.equal(getMiningProfile(BlockId.DIRT, ItemId.WOODEN_SHOVEL).effectiveTool, true);
assert.equal(getMiningProfile(BlockId.STONE, ItemId.WOODEN_PICKAXE).effectiveTool, true);
assert.ok(
  getMiningProfile(BlockId.STONE, ItemId.WOODEN_PICKAXE).speedMultiplier >
    getMiningProfile(BlockId.STONE).speedMultiplier,
);
assert.ok(
  getMiningProfile(BlockId.STONE, ItemId.DIAMOND_PICKAXE).speedMultiplier >
    getMiningProfile(BlockId.STONE, ItemId.IRON_PICKAXE).speedMultiplier,
);
assert.ok(
  getMiningProfile(BlockId.STONE, ItemId.GOLDEN_PICKAXE).speedMultiplier >
    getMiningProfile(BlockId.STONE, ItemId.DIAMOND_PICKAXE).speedMultiplier,
);
assert.equal(getMiningProfile(BlockId.OAK_LOG, ItemId.WOODEN_PICKAXE).effectiveTool, false);
assert.ok(getBlockBreakSeconds(BlockId.DIRT) < getBlockBreakSeconds(BlockId.STONE));
assert.ok(getBlockBreakSeconds(BlockId.OAK_LOG) < getBlockBreakSeconds(BlockId.STONE));
assert.ok(
  getBlockBreakSeconds(BlockId.STONE, ItemId.WOODEN_PICKAXE) <
    getBlockBreakSeconds(BlockId.STONE),
);
assert.ok(
  getBlockBreakSeconds(BlockId.OAK_LOG, ItemId.WOODEN_AXE) <
    getBlockBreakSeconds(BlockId.OAK_LOG, ItemId.WOODEN_PICKAXE),
);
assert.deepEqual(getBlockDrops(BlockId.GRASS_BLOCK), [{ itemId: ItemId.DIRT, count: 1 }]);
assert.deepEqual(getBlockDrops(BlockId.STONE), []);
assert.deepEqual(getBlockDrops(BlockId.STONE, ItemId.WOODEN_PICKAXE), [
  { itemId: ItemId.COBBLESTONE, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.COAL_ORE, ItemId.WOODEN_PICKAXE), [
  { itemId: ItemId.COAL, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.IRON_ORE, ItemId.STONE_PICKAXE), [
  { itemId: ItemId.IRON_ORE, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.IRON_BLOCK), []);
assert.deepEqual(getBlockDrops(BlockId.IRON_BLOCK, ItemId.STONE_PICKAXE), [
  { itemId: ItemId.IRON_BLOCK, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.GOLD_BLOCK, ItemId.STONE_PICKAXE), []);
assert.deepEqual(getBlockDrops(BlockId.GOLD_BLOCK, ItemId.IRON_PICKAXE), [
  { itemId: ItemId.GOLD_BLOCK, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.DIAMOND_BLOCK, ItemId.IRON_PICKAXE), [
  { itemId: ItemId.DIAMOND_BLOCK, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.OBSIDIAN, ItemId.IRON_PICKAXE), []);
assert.deepEqual(getBlockDrops(BlockId.OBSIDIAN, ItemId.DIAMOND_PICKAXE), [
  { itemId: ItemId.OBSIDIAN, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.GOLD_ORE, ItemId.IRON_PICKAXE), [
  { itemId: ItemId.GOLD_ORE, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.REDSTONE_ORE, ItemId.IRON_PICKAXE), [
  { itemId: ItemId.REDSTONE_DUST, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.LAPIS_ORE, ItemId.STONE_PICKAXE), [
  { itemId: ItemId.LAPIS_LAZULI, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.DIAMOND_ORE, ItemId.IRON_PICKAXE), [
  { itemId: ItemId.DIAMOND, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.EMERALD_ORE, ItemId.IRON_PICKAXE), [
  { itemId: ItemId.EMERALD, count: 1 },
]);
assert.deepEqual(getBlockDrops(BlockId.DIAMOND_ORE, ItemId.STONE_PICKAXE), []);
assert.deepEqual(getBlockDrops(9999, ItemId.DIAMOND_PICKAXE), []);

const emptyNeighborWorld = {
  getBlock() {
    return BlockId.AIR;
  },
};
const MESH_VERTEX_FLOATS = 9;
const SPRITE_UV_MIN = 0.5 / TEXTURE_SIZE;
const SPRITE_UV_MAX = 1 - SPRITE_UV_MIN;

const cubeChunk = new Chunk(0, 0);
cubeChunk.setLocal(1, 1, 1, BlockId.STONE);
const cubeMesh = buildChunkMesh(emptyNeighborWorld, cubeChunk);
assert.equal(cubeMesh.opaque.length, 36 * MESH_VERTEX_FLOATS);
assert.equal(cubeMesh.transparent.length, 0);

const crossChunk = new Chunk(0, 0);
crossChunk.setLocal(1, 1, 1, BlockId.POPPY);
const crossMesh = buildChunkMesh(emptyNeighborWorld, crossChunk);
assert.equal(crossMesh.opaque.length, 0);
assert.equal(crossMesh.transparent.length, 12 * MESH_VERTEX_FLOATS);
assert.equal(crossMesh.naiveTransparentVertices, 12);
assertSpriteMeshUsesInsetUvs(crossMesh.transparent, "poppy cross mesh");

const crossSpritePlantBlocks = [
  BlockId.OAK_SAPLING,
  BlockId.SUGAR_CANE,
  BlockId.POPPY,
  BlockId.DANDELION,
  BlockId.TALL_GRASS,
  BlockId.FERN,
  BlockId.DEAD_BUSH,
  BlockId.BROWN_MUSHROOM,
  BlockId.RED_MUSHROOM,
];
for (const blockId of crossSpritePlantBlocks) {
  assert.equal(getBlock(blockId).renderType, RenderType.CROSS);
  assert.equal(getTextureEntry(tileForBlockFace(blockId, FACE_NORTH)).pattern.type, "plant_sprite");
  const chunk = new Chunk(0, 0);
  chunk.setLocal(1, 1, 1, blockId);
  const mesh = buildChunkMesh(emptyNeighborWorld, chunk);
  assertSpriteMeshUsesInsetUvs(mesh.transparent, `${getBlock(blockId).key} cross mesh`);
}

const fluidChunk = new Chunk(0, 0);
fluidChunk.setLocal(1, 1, 1, BlockId.WATER);
const fluidMesh = buildChunkMesh(emptyNeighborWorld, fluidChunk);
assert.equal(fluidMesh.opaque.length, 0);
assert.equal(fluidMesh.transparent.length, 36 * MESH_VERTEX_FLOATS);

const snowChunk = new Chunk(0, 0);
snowChunk.setLocal(1, 1, 1, BlockId.SNOW);
const snowMesh = buildChunkMesh(emptyNeighborWorld, snowChunk);
assert.equal(snowMesh.opaque.length, 0);
assert.equal(snowMesh.transparent.length, 30 * MESH_VERTEX_FLOATS);
assert.ok(maxVertexY(snowMesh.transparent) <= 1.125);
assertSpriteMeshUsesInsetUvs(snowMesh.transparent, "snow layer mesh");
assert.ok(
  textureIndicesFromMesh(snowMesh.transparent).every((texture) => (
    texture === getTextureIndex(tileForBlockFace(BlockId.SNOW, FACE_UP))
  )),
);

const lilyPadChunk = new Chunk(0, 0);
lilyPadChunk.setLocal(1, 1, 1, BlockId.LILY_PAD);
const lilyPadMesh = buildChunkMesh(emptyNeighborWorld, lilyPadChunk);
assert.equal(lilyPadMesh.transparent.length, 30 * MESH_VERTEX_FLOATS);
assertSpriteMeshUsesInsetUvs(lilyPadMesh.transparent, "lily pad layer mesh");

const flatChunk = new Chunk(0, 0);
for (let z = 0; z < CHUNK_SIZE; z += 1) {
  for (let x = 0; x < CHUNK_SIZE; x += 1) {
    flatChunk.setLocal(x, 1, z, BlockId.DIRT);
  }
}
const flatMesh = buildChunkMesh(localChunkWorld(flatChunk), flatChunk);
assert.ok(flatMesh.opaque.length < flatMesh.naiveVertices * MESH_VERTEX_FLOATS);
assert.equal(flatMesh.opaque.length, 36 * MESH_VERTEX_FLOATS);
assert.ok(
  maxTileRepeatU(flatMesh.opaque, getTextureIndex(tileForBlockFace(BlockId.DIRT, FACE_UP))) >= CHUNK_SIZE,
);

const unevenLightChunk = new Chunk(0, 0);
unevenLightChunk.setLocal(1, 1, 1, BlockId.DIRT);
unevenLightChunk.setLocal(2, 1, 1, BlockId.DIRT);
unevenLightChunk.setSkyLightLocal(1, 2, 1, 15);
unevenLightChunk.setSkyLightLocal(2, 2, 1, 7);
const smoothLightMesh = buildChunkMesh(localChunkWorld(unevenLightChunk), unevenLightChunk, {
  smoothLighting: true,
});
const fastLightMesh = buildChunkMesh(localChunkWorld(unevenLightChunk), unevenLightChunk, {
  smoothLighting: false,
});
assert.ok(fastLightMesh.opaque.length < smoothLightMesh.opaque.length);

const leafChunk = new Chunk(0, 0);
leafChunk.setLocal(1, 1, 1, BlockId.OAK_LEAVES);
leafChunk.setLocal(2, 1, 1, BlockId.OAK_LEAVES);
const fancyLeafMesh = buildChunkMesh(localChunkWorld(leafChunk), leafChunk, { fancyLeaves: true });
const fastLeafMesh = buildChunkMesh(localChunkWorld(leafChunk), leafChunk, { fancyLeaves: false });
assert.ok(fastLeafMesh.opaque.length < fancyLeafMesh.opaque.length);

const grassChunk = new Chunk(0, 0);
grassChunk.setLocal(1, 1, 1, BlockId.GRASS_BLOCK);
const grassMesh = buildChunkMesh(emptyNeighborWorld, grassChunk);
const grassTextureIndices = new Set(textureIndicesFromMesh(grassMesh.opaque));
assert.ok(grassTextureIndices.has(getTextureIndex(tileForBlockFace(BlockId.GRASS_BLOCK, FACE_UP))));
assert.ok(grassTextureIndices.has(getTextureIndex(tileForBlockFace(BlockId.GRASS_BLOCK, FACE_NORTH))));
assert.ok(grassTextureIndices.has(getTextureIndex(tileForBlockFace(BlockId.GRASS_BLOCK, FACE_DOWN))));

console.log("registry tests ok");

function textureIndicesFromMesh(mesh) {
  const indices = [];
  for (let index = 0; index < mesh.length; index += MESH_VERTEX_FLOATS) {
    indices.push(Math.floor(mesh[index + 6]));
  }
  return indices;
}

function maxTileRepeatU(mesh, tile) {
  let max = 0;
  for (let index = 0; index < mesh.length; index += MESH_VERTEX_FLOATS) {
    if (Math.floor(mesh[index + 6]) !== tile) continue;
    max = Math.max(max, mesh[index + 3]);
  }
  return max;
}

function assertSpriteMeshUsesInsetUvs(mesh, label) {
  const extents = uvExtents(mesh);
  assert.equal(extents.minU, SPRITE_UV_MIN, `${label} should not use wrapping U=0`);
  assert.equal(extents.minV, SPRITE_UV_MIN, `${label} should not use wrapping V=0`);
  assert.equal(extents.maxU, SPRITE_UV_MAX, `${label} should not use wrapping U=1`);
  assert.equal(extents.maxV, SPRITE_UV_MAX, `${label} should not use wrapping V=1`);
}

function uvExtents(mesh) {
  let minU = Infinity;
  let minV = Infinity;
  let maxU = -Infinity;
  let maxV = -Infinity;
  for (let index = 0; index < mesh.length; index += MESH_VERTEX_FLOATS) {
    minU = Math.min(minU, mesh[index + 3]);
    minV = Math.min(minV, mesh[index + 4]);
    maxU = Math.max(maxU, mesh[index + 3]);
    maxV = Math.max(maxV, mesh[index + 4]);
  }
  return { minU, minV, maxU, maxV };
}

function maxVertexY(mesh) {
  let max = -Infinity;
  for (let index = 0; index < mesh.length; index += MESH_VERTEX_FLOATS) {
    max = Math.max(max, mesh[index + 1]);
  }
  return max;
}

function localChunkWorld(chunk) {
  return {
    getBlock(x, y, z) {
      const lx = x - chunk.cx * CHUNK_SIZE;
      const lz = z - chunk.cz * CHUNK_SIZE;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return BlockId.AIR;
      return chunk.getLocal(lx, y, lz);
    },
    getSkyLight(x, y, z) {
      const lx = x - chunk.cx * CHUNK_SIZE;
      const lz = z - chunk.cz * CHUNK_SIZE;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return 0;
      return chunk.getSkyLightLocal(lx, y, lz);
    },
    getBlockLight(x, y, z) {
      const lx = x - chunk.cx * CHUNK_SIZE;
      const lz = z - chunk.cz * CHUNK_SIZE;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return 0;
      return chunk.getBlockLightLocal(lx, y, lz);
    },
  };
}
