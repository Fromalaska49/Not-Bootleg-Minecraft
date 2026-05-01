import assert from "node:assert/strict";
import {
  CHUNK_SECTION_SIZE,
  CHUNK_SIZE,
} from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import {
  Chunk,
  DEFAULT_BLOCK_METADATA,
  MAX_BLOCK_METADATA,
} from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

const SECTION_VOLUME = CHUNK_SIZE * CHUNK_SECTION_SIZE * CHUNK_SIZE;

function sectionIndex(lx, ly, lz) {
  return ly * CHUNK_SIZE * CHUNK_SIZE + lz * CHUNK_SIZE + lx;
}

const chunk = new Chunk(0, 0);
assert.equal(chunk.setLocal(1, 17, 1, BlockId.TORCH, 99), true);
assert.equal(chunk.getMetadataLocal(1, 17, 1), MAX_BLOCK_METADATA);
assert.equal(chunk.getStateLocal(1, 17, 1).metadata, MAX_BLOCK_METADATA);
assert.equal(chunk.setLocal(1, 17, 1, BlockId.AIR, 7), true);
assert.equal(chunk.getMetadataLocal(1, 17, 1), DEFAULT_BLOCK_METADATA);

const replacement = new Chunk(0, 0);
const blocks = new Array(SECTION_VOLUME).fill(BlockId.AIR);
const metadata = new Array(SECTION_VOLUME).fill(255);
const torchIndex = sectionIndex(2, 3, 4);
blocks[torchIndex] = BlockId.TORCH;
replacement.replaceSectionData(0, { blocks, metadata });
assert.equal(replacement.getMetadataLocal(2, 3, 4), MAX_BLOCK_METADATA);
assert.equal(replacement.getMetadataLocal(0, 0, 0), DEFAULT_BLOCK_METADATA);

const world = new World(12);
assert.equal(world.setBlock(3, 80, 5, BlockId.TORCH, 4), true);
assert.deepEqual(world.getBlockState(3, 80, 5), { id: BlockId.TORCH, metadata: 4 });
assert.equal(world.setBlockMetadata(3, 80, 5, 99), true);
assert.deepEqual(world.getBlockState(3, 80, 5), { id: BlockId.TORCH, metadata: MAX_BLOCK_METADATA });
assert.equal(world.setBlock(3, 80, 5, BlockId.AIR, 7), true);
assert.deepEqual(world.getBlockState(3, 80, 5), { id: BlockId.AIR, metadata: DEFAULT_BLOCK_METADATA });

const saved = new World(12);
assert.equal(saved.setBlock(4, 34, 5, BlockId.TORCH, 6), true);
const records = saved.serializeDirtyChunkSectionRecords({ worldId: "test" });
const savedRecord = records.find((record) => record.cx === 0 && record.cz === 0 && record.sy === 2);
assert.ok(savedRecord);
assert.equal(savedRecord.metadata[sectionIndex(4, 2, 5)], 6);

const restored = new World(12);
restored.import({ seed: 12, chunkSections: records });
assert.deepEqual(restored.getBlockState(4, 34, 5), { id: BlockId.TORCH, metadata: 6 });

const invalidRecord = {
  version: 1,
  dimensionId: "overworld",
  cx: 0,
  cz: 0,
  sy: 2,
  blocks: new Array(SECTION_VOLUME).fill(BlockId.AIR),
  metadata: new Array(SECTION_VOLUME).fill(255),
  edits: [],
  blockEntities: [],
  biomes: [],
};
invalidRecord.blocks[sectionIndex(4, 2, 5)] = BlockId.TORCH;

const clamped = new World(12);
clamped.import({ seed: 12, chunkSections: [invalidRecord] });
assert.deepEqual(clamped.getBlockState(4, 34, 5), { id: BlockId.TORCH, metadata: MAX_BLOCK_METADATA });
assert.deepEqual(clamped.getBlockState(0, 32, 0), { id: BlockId.AIR, metadata: DEFAULT_BLOCK_METADATA });

const legacy = new World(13);
legacy.import({
  seed: 13,
  modifications: [
    ["1,80,1", BlockId.TORCH],
    ["2,80,2", { id: BlockId.TORCH, metadata: 99 }],
  ],
});
assert.deepEqual(legacy.getBlockState(1, 80, 1), { id: BlockId.TORCH, metadata: DEFAULT_BLOCK_METADATA });
assert.deepEqual(legacy.getBlockState(2, 80, 2), { id: BlockId.TORCH, metadata: MAX_BLOCK_METADATA });

console.log("block metadata tests ok");
