import assert from "node:assert/strict";
import { BlockId } from "../src/world/blocks.js";
import { BiomeId } from "../src/world/biomes.js";
import { World, WORLDGEN_VERSION } from "../src/world/world.js";

assert.equal(WORLDGEN_VERSION, 21);

const expectedDecorations = [
  {
    biomeId: BiomeId.FOREST,
    present: [BlockId.OAK_LOG, BlockId.OAK_LEAVES, BlockId.TALL_GRASS],
  },
  {
    biomeId: BiomeId.BIRCH_FOREST,
    present: [BlockId.BIRCH_LOG, BlockId.BIRCH_LEAVES],
    absent: [BlockId.OAK_LOG],
  },
  {
    biomeId: BiomeId.SAVANNA,
    present: [BlockId.ACACIA_LOG, BlockId.ACACIA_LEAVES, BlockId.TALL_GRASS],
  },
  {
    biomeId: BiomeId.TAIGA,
    present: [BlockId.SPRUCE_LOG, BlockId.SPRUCE_LEAVES, BlockId.FERN],
  },
  {
    biomeId: BiomeId.COLD_TAIGA,
    present: [BlockId.SPRUCE_LOG, BlockId.SPRUCE_LEAVES, BlockId.FERN, BlockId.SNOW],
  },
  {
    biomeId: BiomeId.ROOFED_FOREST,
    present: [BlockId.DARK_OAK_LOG, BlockId.DARK_OAK_LEAVES],
  },
  {
    biomeId: BiomeId.DESERT,
    present: [BlockId.CACTUS, BlockId.DEAD_BUSH],
    absent: [BlockId.OAK_LOG],
  },
  {
    biomeId: BiomeId.SWAMP,
    present: [BlockId.OAK_LOG, BlockId.OAK_LEAVES, BlockId.LILY_PAD],
  },
  {
    biomeId: BiomeId.JUNGLE,
    present: [BlockId.JUNGLE_LOG, BlockId.JUNGLE_LEAVES, BlockId.MELON],
  },
  {
    biomeId: BiomeId.MEGA_TAIGA,
    present: [BlockId.SPRUCE_LOG, BlockId.SPRUCE_LEAVES, BlockId.FERN, BlockId.COBBLESTONE],
  },
];

for (const expectation of expectedDecorations) {
  const chunk = decoratedForcedBiomeChunk(expectation.biomeId);
  const counts = countBlocks(chunk);

  for (const id of expectation.present) {
    assert.ok((counts.get(id) || 0) > 0, `biome ${expectation.biomeId} includes ${id}`);
  }
  for (const id of expectation.absent || []) {
    assert.equal(counts.get(id) || 0, 0, `biome ${expectation.biomeId} excludes ${id}`);
  }
}

const forestChunk = decoratedForcedBiomeChunk(BiomeId.FOREST);
assert.ok(hasEdgeTreeBlock(forestChunk), "neighbor-margin trees can contribute clipped blocks at chunk edges");
assertCrossChunkTreeMargin();
assertSugarCaneGeneratesAtWaterEdge();
assertNoUnsupportedSugarCane();
assertNoSnowFloatingAboveFerns();

const first = countBlocks(decoratedForcedBiomeChunk(BiomeId.JUNGLE));
const repeated = countBlocks(decoratedForcedBiomeChunk(BiomeId.JUNGLE));
assert.deepEqual([...repeated.entries()], [...first.entries()], "biome decoration is deterministic");

console.log("biome decoration tests ok");

function decoratedForcedBiomeChunk(biomeId) {
  const world = new World(3030);
  for (let z = -8; z < 24; z += 1) {
    for (let x = -8; x < 24; x += 1) {
      world.biomeModifications.set(`${x},${z}`, biomeId);
    }
  }
  return world.generateChunk(0, 0, { decorate: true });
}

function assertCrossChunkTreeMargin() {
  const world = new World(3030);
  for (let z = -8; z < 40; z += 1) {
    for (let x = -8; x < 40; x += 1) {
      world.biomeModifications.set(`${x},${z}`, BiomeId.FOREST);
    }
  }

  const leftChunk = world.generateChunk(0, 0, { decorate: true });
  const rightChunk = world.generateChunk(1, 0, { decorate: true });
  assert.equal(leftChunk.getLocal(15, 72, 0), BlockId.OAK_LEAVES);
  assert.equal(rightChunk.getLocal(0, 72, 0), BlockId.OAK_LEAVES);
}

function assertNoUnsupportedSugarCane() {
  const world = new World(3030);
  for (let z = -8; z < 24; z += 1) {
    for (let x = -8; x < 24; x += 1) {
      world.biomeModifications.set(`${x},${z}`, BiomeId.JUNGLE);
    }
  }

  const chunk = world.generateChunk(0, 0, { decorate: true });
  for (let z = 0; z < 16; z += 1) {
    for (let x = 0; x < 16; x += 1) {
      for (let y = 1; y < 160; y += 1) {
        if (chunk.getLocal(x, y, z) !== BlockId.SUGAR_CANE) continue;
        assertSugarCaneColumnSupported(world, chunk, x, y, z);
      }
    }
  }
}

function assertSugarCaneGeneratesAtWaterEdge() {
  const world = new World(3030);
  for (let z = -300; z < 300; z += 1) {
    for (let x = -300; x < 300; x += 1) {
      world.biomeModifications.set(`${x},${z}`, BiomeId.SWAMP);
    }
  }

  const chunk = world.generateChunk(-1, -16, { decorate: true });
  let caneBlocks = 0;
  for (let z = 0; z < 16; z += 1) {
    for (let x = 0; x < 16; x += 1) {
      for (let y = 1; y < 160; y += 1) {
        if (chunk.getLocal(x, y, z) !== BlockId.SUGAR_CANE) continue;
        caneBlocks += 1;
        assertSugarCaneColumnSupported(world, chunk, x, y, z);
      }
    }
  }
  assert.ok(caneBlocks > 0, "sugar cane generates on suitable water-edge columns");
}

function assertSugarCaneColumnSupported(world, chunk, lx, y, lz) {
  let baseY = y;
  while (baseY > 0 && chunk.getLocal(lx, baseY - 1, lz) === BlockId.SUGAR_CANE) {
    baseY -= 1;
  }

  assert.equal(
    world.hasAdjacentWater(chunk.cx * 16 + lx, baseY - 1, chunk.cz * 16 + lz),
    true,
    "sugar cane requires adjacent water",
  );
}

function assertNoSnowFloatingAboveFerns() {
  const chunk = decoratedForcedBiomeChunk(BiomeId.COLD_TAIGA);
  for (let z = 0; z < 16; z += 1) {
    for (let x = 0; x < 16; x += 1) {
      for (let y = 1; y < 159; y += 1) {
        if (chunk.getLocal(x, y, z) !== BlockId.FERN) continue;
        assert.notEqual(chunk.getLocal(x, y + 1, z), BlockId.SNOW, "snow should not float above fern decoration");
      }
    }
  }
}

function countBlocks(chunk) {
  const counts = new Map();
  chunk.forEachAllocatedSection((section) => {
    for (const id of section.blocks) {
      if (id === BlockId.AIR) continue;
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  });
  return counts;
}

function hasEdgeTreeBlock(chunk) {
  const treeIds = new Set([
    BlockId.OAK_LOG,
    BlockId.OAK_LEAVES,
    BlockId.BIRCH_LOG,
    BlockId.BIRCH_LEAVES,
    BlockId.SPRUCE_LOG,
    BlockId.SPRUCE_LEAVES,
    BlockId.JUNGLE_LOG,
    BlockId.JUNGLE_LEAVES,
    BlockId.ACACIA_LOG,
    BlockId.ACACIA_LEAVES,
    BlockId.DARK_OAK_LOG,
    BlockId.DARK_OAK_LEAVES,
  ]);
  for (let y = 1; y < 160; y += 1) {
    for (let z = 0; z < 16; z += 1) {
      if (treeIds.has(chunk.getLocal(0, y, z)) || treeIds.has(chunk.getLocal(15, y, z))) return true;
    }
    for (let x = 0; x < 16; x += 1) {
      if (treeIds.has(chunk.getLocal(x, y, 0)) || treeIds.has(chunk.getLocal(x, y, 15))) return true;
    }
  }
  return false;
}
