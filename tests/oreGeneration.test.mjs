import assert from "node:assert/strict";
import { FACE_UP } from "../src/core/config.js";
import { TEXTURE_IDS } from "../src/assets/textureManifest.js";
import {
  BLOCK_LIGHT_EMISSION,
  BlockId,
  getBlock,
  tileForBlockFace,
} from "../src/world/blocks.js";
import { BiomeId } from "../src/world/biomes.js";
import { World, WORLDGEN_VERSION } from "../src/world/world.js";

assert.equal(WORLDGEN_VERSION, 21);

const ORE_BANDS = new Map([
  [BlockId.COAL_ORE, [1, 128]],
  [BlockId.IRON_ORE, [1, 64]],
  [BlockId.GOLD_ORE, [1, 32]],
  [BlockId.REDSTONE_ORE, [1, 16]],
  [BlockId.LAPIS_ORE, [1, 32]],
  [BlockId.DIAMOND_ORE, [1, 16]],
  [BlockId.EMERALD_ORE, [4, 32]],
]);

const ORE_TEXTURES = new Map([
  [BlockId.COAL_ORE, TEXTURE_IDS.COAL_ORE],
  [BlockId.IRON_ORE, TEXTURE_IDS.IRON_ORE],
  [BlockId.GOLD_ORE, TEXTURE_IDS.GOLD_ORE],
  [BlockId.REDSTONE_ORE, TEXTURE_IDS.REDSTONE_ORE],
  [BlockId.LAPIS_ORE, TEXTURE_IDS.LAPIS_ORE],
  [BlockId.DIAMOND_ORE, TEXTURE_IDS.DIAMOND_ORE],
  [BlockId.EMERALD_ORE, TEXTURE_IDS.EMERALD_ORE],
]);

const oreSamples = [
  { id: BlockId.COAL_ORE, x: -128, y: 48, z: -128 },
  { id: BlockId.IRON_ORE, x: -128, y: 51, z: -128 },
  { id: BlockId.GOLD_ORE, x: -66, y: 29, z: -126 },
  { id: BlockId.REDSTONE_ORE, x: -127, y: 1, z: -128 },
  { id: BlockId.LAPIS_ORE, x: -128, y: 22, z: -128 },
  { id: BlockId.DIAMOND_ORE, x: -128, y: 4, z: -128 },
  { id: BlockId.EMERALD_ORE, x: -1543, y: 13, z: -4094 },
];

const world = new World(2929);

for (const [oreId, textureId] of ORE_TEXTURES) {
  const block = getBlock(oreId);
  assert.equal(block.textureSlots.all, textureId, `${block.key} uses its ore texture`);
  assert.equal(tileForBlockFace(oreId, FACE_UP), textureId, `${block.key} renders with its ore texture`);
  assert.notEqual(textureId, TEXTURE_IDS.STONE, `${block.key} does not render as plain stone`);
}

assert.equal(getBlock(BlockId.REDSTONE_ORE).lightEmission, 0, "normal redstone ore is not the lit redstone ore state");
assert.equal(BLOCK_LIGHT_EMISSION[BlockId.REDSTONE_ORE], 0);

for (const sample of oreSamples) {
  const [minY, maxY] = ORE_BANDS.get(sample.id);
  assert.ok(sample.y >= minY && sample.y <= maxY, `ore ${sample.id} is inside its height band`);
  assert.equal(world.baseBlockAt(sample.x, sample.y, sample.z), sample.id);

  const chunk = world.generateChunk(floorDiv(sample.x, 16), floorDiv(sample.z, 16), { decorate: false });
  assert.equal(
    chunk.getLocal(localCoord(sample.x), sample.y, localCoord(sample.z)),
    sample.id,
    `generated chunk contains ore ${sample.id}`,
  );
  assertSerializedGeneratedChunkOre(world, sample);
}

assert.ok(
  [BiomeId.EXTREME_HILLS, BiomeId.EXTREME_HILLS_PLUS].includes(world.computeBiomeIdAt(-1543, -4094)),
);
assert.equal(world.oreCandidateBlockAt(-256, 25, -256), BlockId.COAL_ORE);
assert.equal(world.oreBlockAt(-256, 25, -256), null);
assert.equal(world.baseBlockAt(-256, 25, -256), BlockId.AIR);

for (let z = -256; z <= 256; z += 8) {
  for (let x = -256; x <= 256; x += 8) {
    if ([BiomeId.EXTREME_HILLS, BiomeId.EXTREME_HILLS_PLUS].includes(world.computeBiomeIdAt(x, z))) continue;
    for (let y = 4; y <= 32; y += 1) {
      assert.notEqual(world.oreBlockAt(x, y, z, world.computeBiomeIdAt(x, z)), BlockId.EMERALD_ORE);
    }
  }
}

const first = collectOrePositions(new World(2929).generateChunk(-8, -8, { decorate: false }));
const repeated = collectOrePositions(new World(2929).generateChunk(-8, -8, { decorate: false }));
assert.deepEqual(repeated, first, "fixed seed and chunk coordinate produce stable ore placement");

const orderedWorld = new World(2929);
orderedWorld.generateChunk(-7, -8, { decorate: false });
const afterNeighbor = collectOrePositions(orderedWorld.generateChunk(-8, -8, { decorate: false }));
assert.deepEqual(afterNeighbor, first, "ore placement is chunk-order independent");

console.log("ore generation tests ok");

function collectOrePositions(chunk) {
  const positions = [];
  for (let lz = 0; lz < 16; lz += 1) {
    for (let lx = 0; lx < 16; lx += 1) {
      for (let y = 1; y < 129; y += 1) {
        const id = chunk.getLocal(lx, y, lz);
        if (!ORE_BANDS.has(id)) continue;
        positions.push(`${id}:${lx},${y},${lz}`);
      }
    }
  }
  return positions;
}

function assertSerializedGeneratedChunkOre(world, sample) {
  const cx = floorDiv(sample.x, 16);
  const cz = floorDiv(sample.z, 16);
  const generated = world.generateChunk(cx, cz, { decorate: false });
  const { data } = world.serializeGeneratedChunk(generated);
  const restored = new World(world.seed);

  restored.requestChunk(cx, cz, 0);
  assert.equal(restored.acceptGeneratedChunkData(data), true, `serialized generated chunk accepted for ore ${sample.id}`);
  assert.equal(
    restored.getChunk(cx, cz).getLocal(localCoord(sample.x), sample.y, localCoord(sample.z)),
    sample.id,
    `serialized generated chunk contains ore ${sample.id}`,
  );
}

function floorDiv(value, divisor) {
  return Math.floor(value / divisor);
}

function localCoord(value) {
  return ((value % 16) + 16) % 16;
}
