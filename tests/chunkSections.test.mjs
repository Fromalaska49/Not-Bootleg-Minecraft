import assert from "node:assert/strict";
import {
  CHUNK_SECTION_COUNT,
  CHUNK_SECTION_SIZE,
  WORLD_HEIGHT,
} from "../src/core/config.js";
import { raycastBlock } from "../src/systems/raycast.js";
import { BlockId } from "../src/world/blocks.js";
import { Chunk, SectionDirtyFlag, SectionDirtyReason } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

assert.equal(WORLD_HEIGHT, 256);
assert.equal(CHUNK_SECTION_SIZE, 16);
assert.equal(CHUNK_SECTION_COUNT, 16);

const renderableCacheChunk = new Chunk(0, 0);
assert.deepEqual(renderableCacheChunk.getRenderableSectionCache(), {
  mask: 0,
  minSectionY: -1,
  maxSectionY: -1,
  count: 0,
  allocatedSections: 0,
  emptySections: 0,
  version: 0,
  dirty: false,
  dirtyReason: "none",
  lastRefreshReason: "none",
});
assert.equal(renderableCacheChunk.hasRenderableSections(), false);
assert.equal(renderableCacheChunk.setSkyLightLocal(1, 1, 1, 15, SectionDirtyFlag.SAVE), true);
assert.equal(renderableCacheChunk.renderableSectionCacheDirty, true);
assert.equal(renderableCacheChunk.renderableSectionCacheDirtyReason, "section-allocate");
assert.deepEqual(renderableCacheChunk.getRenderableSectionCache(), {
  mask: 0,
  minSectionY: -1,
  maxSectionY: -1,
  count: 0,
  allocatedSections: 1,
  emptySections: 1,
  version: 1,
  dirty: false,
  dirtyReason: "none",
  lastRefreshReason: "section-allocate",
});
assert.equal(renderableCacheChunk.setSkyLightLocal(1, 1, 1, 14, SectionDirtyFlag.SAVE), true);
assert.equal(renderableCacheChunk.renderableSectionCacheDirty, false);
assert.equal(renderableCacheChunk.setLocal(1, 1, 1, BlockId.STONE, 0, SectionDirtyFlag.ALL), true);
assert.equal(renderableCacheChunk.renderableSectionCacheDirty, true);
assert.equal(renderableCacheChunk.renderableSectionCacheDirtyReason, "block-data");
let renderableCache = renderableCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.mask, 1);
assert.equal(renderableCache.minSectionY, 0);
assert.equal(renderableCache.maxSectionY, 0);
assert.equal(renderableCache.count, 1);
assert.equal(renderableCache.version, 2);
assert.equal(renderableCache.dirty, false);
assert.equal(renderableCache.dirtyReason, "none");
assert.equal(renderableCache.lastRefreshReason, "block-data");
assert.equal(renderableCacheChunk.setLocal(1, 1, 1, BlockId.STONE, 3, SectionDirtyFlag.ALL), true);
assert.equal(renderableCacheChunk.renderableSectionCacheDirty, false);
assert.equal(renderableCacheChunk.hasRenderableSections(), true);
assert.equal(renderableCacheChunk.setLocal(1, 241, 1, BlockId.STONE, 0, SectionDirtyFlag.ALL), true);
renderableCache = renderableCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.mask, (1 << 0) | (1 << 15));
assert.equal(renderableCache.minSectionY, 0);
assert.equal(renderableCache.maxSectionY, 15);
assert.equal(renderableCache.count, 2);
assert.equal(renderableCache.version, 3);
assert.deepEqual(renderableCacheChunk.getRenderableSectionBounds(), {
  minSectionY: 0,
  maxSectionY: 15,
  count: 2,
});
const renderableSectionYs = [];
assert.equal(renderableCacheChunk.forEachRenderableSectionY((sy, section) => {
  renderableSectionYs.push(sy);
  assert.ok(section);
}), 2);
assert.deepEqual(renderableSectionYs, [0, 15]);
const firstRenderableSectionY = [];
assert.equal(renderableCacheChunk.forEachRenderableSectionY((sy) => {
  firstRenderableSectionY.push(sy);
  return false;
}), 1);
assert.deepEqual(firstRenderableSectionY, [0]);
const sameBoundsVersion = renderableCache.version;
assert.equal(renderableCacheChunk.setLocal(2, 1, 1, BlockId.STONE, 0, SectionDirtyFlag.ALL), true);
assert.equal(renderableCacheChunk.renderableSectionCacheDirty, false);
renderableCache = renderableCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.version, sameBoundsVersion);
assert.equal(renderableCache.count, 2);
assert.equal(renderableCache.lastRefreshReason, "block-data");
assert.equal(renderableCacheChunk.setLocal(1, 1, 1, BlockId.AIR, 0, SectionDirtyFlag.ALL), true);
assert.equal(renderableCacheChunk.setLocal(2, 1, 1, BlockId.AIR, 0, SectionDirtyFlag.ALL), true);
renderableCache = renderableCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.mask, 1 << 15);
assert.equal(renderableCache.minSectionY, 15);
assert.equal(renderableCache.maxSectionY, 15);
assert.equal(renderableCache.count, 1);
assert.equal(renderableCache.version, sameBoundsVersion + 1);
assert.equal(renderableCache.lastRefreshReason, "block-data");
assert.equal(renderableCacheChunk.clearSectionData(15, SectionDirtyFlag.RENDER), true);
assert.deepEqual(renderableCacheChunk.getRenderableSectionCache(), {
  mask: 0,
  minSectionY: -1,
  maxSectionY: -1,
  count: 0,
  allocatedSections: 1,
  emptySections: 1,
  version: sameBoundsVersion + 2,
  dirty: false,
  dirtyReason: "none",
  lastRefreshReason: "section-prune",
});
assert.deepEqual(renderableCacheChunk.getRenderableSectionBounds(), {
  minSectionY: -1,
  maxSectionY: -1,
  count: 0,
});
assert.equal(renderableCacheChunk.forEachRenderableSectionY(() => {
  throw new Error("empty renderable cache should not invoke callback");
}), 0);

const loadedRenderableCacheChunk = new Chunk(0, 0);
const loadedBlocks = new Uint8Array(CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE);
loadedBlocks[0] = BlockId.STONE;
assert.equal(loadedRenderableCacheChunk.replaceSectionData(3, { blocks: loadedBlocks }), true);
assert.equal(loadedRenderableCacheChunk.renderableSectionCacheDirty, true);
assert.equal(loadedRenderableCacheChunk.renderableSectionCacheDirtyReason, "storage-load");
renderableCache = loadedRenderableCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.mask, 1 << 3);
assert.equal(renderableCache.minSectionY, 3);
assert.equal(renderableCache.maxSectionY, 3);
assert.equal(renderableCache.count, 1);
assert.equal(renderableCache.lastRefreshReason, "storage-load");
const samePayloadBoundsVersion = renderableCache.version;
const replacementBlocks = new Uint8Array(CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE);
replacementBlocks[17] = BlockId.STONE;
assert.equal(loadedRenderableCacheChunk.replaceSectionData(3, { blocks: replacementBlocks }), true);
assert.equal(loadedRenderableCacheChunk.renderableSectionCacheDirty, true);
assert.equal(loadedRenderableCacheChunk.renderableSectionCacheDirtyReason, "storage-load");
renderableCache = loadedRenderableCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.version, samePayloadBoundsVersion);
assert.equal(renderableCache.count, 1);
assert.equal(renderableCache.lastRefreshReason, "storage-load");
const metadataOnlyReplacement = new Uint8Array(CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE);
metadataOnlyReplacement[17] = 3;
assert.equal(loadedRenderableCacheChunk.replaceSectionData(3, {
  metadata: metadataOnlyReplacement,
}), true);
assert.equal(loadedRenderableCacheChunk.renderableSectionCacheDirty, false);
assert.equal(loadedRenderableCacheChunk.getRenderableSectionCache().version, samePayloadBoundsVersion);
assert.equal(loadedRenderableCacheChunk.replaceSectionData(3, {
  blocks: new Uint8Array(CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE),
}, SectionDirtyFlag.RENDER), true);
assert.equal(loadedRenderableCacheChunk.getRenderableSectionCache().count, 0);

const loadedMultiSectionCacheChunk = new Chunk(0, 0);
assert.equal(loadedMultiSectionCacheChunk.replaceSectionData(1, {
  blocks: sectionBlocksWithStone([0]),
}), true);
assert.equal(loadedMultiSectionCacheChunk.replaceSectionData(7, {
  blocks: sectionBlocksWithStone([42, 43]),
}), true);
assert.equal(loadedMultiSectionCacheChunk.renderableSectionCacheDirty, true);
renderableCache = loadedMultiSectionCacheChunk.getRenderableSectionCache();
assert.deepEqual(
  {
    mask: renderableCache.mask,
    minSectionY: renderableCache.minSectionY,
    maxSectionY: renderableCache.maxSectionY,
    count: renderableCache.count,
    allocatedSections: renderableCache.allocatedSections,
    emptySections: renderableCache.emptySections,
    lastRefreshReason: renderableCache.lastRefreshReason,
  },
  {
    ...expectedRenderableCacheForChunk(loadedMultiSectionCacheChunk),
    lastRefreshReason: "storage-load",
  },
);

const removalToEmptyCacheChunk = new Chunk(0, 0);
assert.equal(removalToEmptyCacheChunk.setLocal(1, 33, 1, BlockId.STONE), true);
renderableCache = removalToEmptyCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.mask, 1 << 2);
assert.equal(renderableCache.minSectionY, 2);
assert.equal(renderableCache.maxSectionY, 2);
assert.equal(renderableCache.count, 1);
assert.equal(renderableCache.allocatedSections, 1);
assert.equal(removalToEmptyCacheChunk.setLocal(1, 33, 1, BlockId.AIR), true);
assert.equal(removalToEmptyCacheChunk.renderableSectionCacheDirty, true);
assert.equal(removalToEmptyCacheChunk.renderableSectionCacheDirtyReason, "section-prune");
renderableCache = removalToEmptyCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.mask, 0);
assert.equal(renderableCache.minSectionY, -1);
assert.equal(renderableCache.maxSectionY, -1);
assert.equal(renderableCache.count, 0);
assert.equal(renderableCache.allocatedSections, 0);
assert.equal(renderableCache.emptySections, 0);
assert.equal(renderableCache.lastRefreshReason, "section-prune");

const directSectionMutationCacheChunk = new Chunk(0, 0);
const directSection = directSectionMutationCacheChunk.ensureSection(4);
renderableCache = directSectionMutationCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.count, 0);
assert.equal(renderableCache.allocatedSections, 1);
assert.equal(renderableCache.emptySections, 1);
assert.equal(directSection.setLocal(1, 0, 1, BlockId.STONE), true);
assert.equal(directSectionMutationCacheChunk.renderableSectionCacheDirty, true);
assert.equal(directSectionMutationCacheChunk.renderableSectionCacheDirtyReason, "section-block-data");
renderableCache = directSectionMutationCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.mask, 1 << 4);
assert.equal(renderableCache.minSectionY, 4);
assert.equal(renderableCache.maxSectionY, 4);
assert.equal(renderableCache.count, 1);
assert.equal(renderableCache.emptySections, 0);
assert.equal(renderableCache.lastRefreshReason, "section-block-data");
assert.equal(directSection.setLocal(2, 0, 1, BlockId.STONE), true);
assert.equal(directSectionMutationCacheChunk.renderableSectionCacheDirty, false);
assert.equal(directSection.setLocal(1, 0, 1, BlockId.AIR), true);
assert.equal(directSectionMutationCacheChunk.renderableSectionCacheDirty, false);
assert.equal(directSection.setLocal(2, 0, 1, BlockId.AIR), true);
assert.equal(directSectionMutationCacheChunk.renderableSectionCacheDirty, true);
assert.equal(directSectionMutationCacheChunk.renderableSectionCacheDirtyReason, "section-block-data");
renderableCache = directSectionMutationCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.count, 0);
assert.equal(renderableCache.emptySections, 1);
assert.equal(directSection.setLocal(1, 0, 1, BlockId.STONE), true);
assert.equal(directSectionMutationCacheChunk.renderableSectionCacheDirty, true);
renderableCache = directSectionMutationCacheChunk.getRenderableSectionCache();
assert.equal(renderableCache.count, 1);
assert.equal(directSection.setLocal(1, 0, 1, BlockId.STONE, 2), true);
assert.equal(directSectionMutationCacheChunk.renderableSectionCacheDirty, false);

const renderStateOnlyCacheChunk = new Chunk(0, 0);
assert.equal(renderStateOnlyCacheChunk.setLocal(1, 1, 1, BlockId.STONE), true);
renderableCache = renderStateOnlyCacheChunk.getRenderableSectionCache();
const renderStateOnlyCacheVersion = renderableCache.version;
renderStateOnlyCacheChunk.renderState = {
  sections: [{ opaque: { buffer: {}, count: 6 }, transparent: { count: 0 } }],
};
assert.equal(renderStateOnlyCacheChunk.renderableSectionCacheDirty, false);
assert.equal(renderStateOnlyCacheChunk.getRenderableSectionCache().version, renderStateOnlyCacheVersion);
assert.equal(renderStateOnlyCacheChunk.setSkyLightLocal(1, 1, 1, 15, SectionDirtyFlag.RENDER), true);
assert.equal(renderStateOnlyCacheChunk.renderableSectionCacheDirty, false);
renderStateOnlyCacheChunk.markSectionDirty(0, SectionDirtyFlag.RENDER, SectionDirtyReason.LIGHT);
assert.equal(renderStateOnlyCacheChunk.renderableSectionCacheDirty, false);
assert.equal(renderStateOnlyCacheChunk.getRenderableSectionCache().version, renderStateOnlyCacheVersion);

const generatedRenderableCacheWorld = new World(999);
const generatedRenderableCacheChunk = generatedRenderableCacheWorld.generateChunk(0, 0, { decorate: false });
assert.equal(generatedRenderableCacheChunk.renderableSectionCacheDirty, true);
assert.equal(generatedRenderableCacheChunk.renderableSectionCacheDirtyReason, "generation");
renderableCache = generatedRenderableCacheChunk.getRenderableSectionCache();
assert.deepEqual(
  {
    mask: renderableCache.mask,
    minSectionY: renderableCache.minSectionY,
    maxSectionY: renderableCache.maxSectionY,
    count: renderableCache.count,
    allocatedSections: renderableCache.allocatedSections,
    emptySections: renderableCache.emptySections,
  },
  expectedRenderableCacheForChunk(generatedRenderableCacheChunk),
);
assert.ok(renderableCache.count > 0);
assert.equal(renderableCache.lastRefreshReason, "generation");

const manualRenderableCacheChunk = new Chunk(0, 0);
manualRenderableCacheChunk.markRenderableSectionCacheDirty("manual-check");
assert.equal(manualRenderableCacheChunk.renderableSectionCacheDirty, true);
assert.equal(manualRenderableCacheChunk.renderableSectionCacheDirtyReason, "manual-check");
assert.equal(manualRenderableCacheChunk.refreshRenderableSectionCache(), false);
assert.deepEqual(manualRenderableCacheChunk.getRenderableSectionCache(), {
  mask: 0,
  minSectionY: -1,
  maxSectionY: -1,
  count: 0,
  allocatedSections: 0,
  emptySections: 0,
  version: 0,
  dirty: false,
  dirtyReason: "none",
  lastRefreshReason: "manual-check",
});

const chunk = new Chunk(0, 0);
assert.equal(chunk.allocatedSectionCount, 0);
assert.deepEqual(chunk.getSectionAllocationStats(), {
  allocations: 0,
  prunes: 0,
  skippedEmptyPayloads: 0,
});
assert.equal(chunk.getLocal(0, 255, 0), BlockId.AIR);
assert.equal(chunk.setLocal(0, 255, 0, BlockId.STONE, 0, SectionDirtyFlag.ALL), true);
assert.equal(chunk.allocatedSectionCount, 1);
assert.equal(chunk.getSectionAllocationStats().allocations, 1);
assert.equal(chunk.getSection(15).getLocal(0, 15, 0), BlockId.STONE);
assert.equal(chunk.getSection(15).renderDirty, true);
assert.equal(chunk.getSection(15).lightDirty, true);
assert.equal(chunk.getSection(15).saveDirty, true);
assert.equal(chunk.getSection(15).simulationDirty, true);
assert.equal(chunk.getSection(0), null);
assert.equal(chunk.setLocal(0, 255, 0, BlockId.AIR), true);
assert.equal(chunk.allocatedSectionCount, 0);
assert.equal(chunk.getSection(15), null);
assert.equal(chunk.getSectionAllocationStats().prunes, 1);
assert.equal(chunk.setLocal(0, WORLD_HEIGHT, 0, BlockId.STONE), false);
assert.equal(chunk.replaceSectionData(0, {
  blocks: new Uint8Array(16 * 16 * 16),
  metadata: new Uint8Array(16 * 16 * 16),
  skyLight: new Uint8Array((16 * 16 * 16) / 2),
  blockLight: new Uint8Array((16 * 16 * 16) / 2),
}), false);
assert.equal(chunk.allocatedSectionCount, 0);
assert.equal(chunk.getSectionAllocationStats().skippedEmptyPayloads, 1);

const lightOnlyChunk = new Chunk(0, 0);
assert.equal(lightOnlyChunk.setSkyLightLocal(1, 1, 1, 15, SectionDirtyFlag.RENDER), true);
assert.equal(lightOnlyChunk.allocatedSectionCount, 1);
assert.equal(lightOnlyChunk.emptyAllocatedSectionCount, 1);

const world = new World(123);
assert.equal(world.setBlock(0, 255, 0, BlockId.STONE), true);
assert.equal(world.getBlock(0, 255, 0), BlockId.STONE);
assert.equal(world.getBlock(0, 256, 0), BlockId.AIR);
assert.equal(world.isCollidable(0, 255, 0), true);
assert.equal(world.isCollidable(0, 256, 0), false);

const highTarget = raycastBlock(world, [0.5, 255.5, -2], [0, 0, 1], 4);
assert.equal(highTarget.id, BlockId.STONE);
assert.equal(highTarget.y, 255);

const records = world.serializeDirtyChunkSectionRecords({ worldId: "test" });
const topRecord = records.find((record) => record.cx === 0 && record.cz === 0 && record.sy === 15);
assert.ok(topRecord);
assert.equal(topRecord.blocks[15 * 16 * 16], BlockId.STONE);

const clearedWorld = new World(456);
assert.equal(clearedWorld.setBlock(0, 255, 0, BlockId.STONE), true);
assert.equal(clearedWorld.setBlock(0, 255, 0, BlockId.AIR), true);
const clearRecord = clearedWorld.serializeDirtyChunkSectionRecords({ worldId: "test" })
  .find((record) => record.cx === 0 && record.cz === 0 && record.sy === 15);
assert.ok(clearRecord);
assert.equal(clearRecord.empty, true);
assert.equal(clearRecord.blocks, null);
assert.equal(clearRecord.metadata, null);

const emptyOverride = new World(789);
assert.notEqual(emptyOverride.getBlock(0, 1, 0), BlockId.AIR);
emptyOverride.loadChunkSectionRecords([{
  cx: 0,
  cz: 0,
  sy: 0,
  empty: true,
}]);
assert.equal(emptyOverride.getBlock(0, 1, 0), BlockId.AIR);
const emptyOverrideChunk = emptyOverride.ensureChunk(0, 0);
assert.equal(emptyOverrideChunk.getSection(0), null);
assert.ok(emptyOverride.getSectionAllocationStats().skippedEmpty > 0);

const restored = new World(123);
restored.import({
  seed: 123,
  chunkSections: records,
});
assert.equal(restored.getBlock(0, 255, 0), BlockId.STONE);

const lateLoaded = new World(123);
lateLoaded.ensureChunk(0, 0);
lateLoaded.loadChunkSectionRecords([{
  cx: 0,
  cz: 0,
  sy: 5,
  edits: [[0, { id: BlockId.TORCH, metadata: 7 }]],
  blockEntities: [],
  biomes: [],
}]);
assert.deepEqual(lateLoaded.getBlockState(0, 80, 0), {
  id: BlockId.TORCH,
  metadata: 7,
});

const lateGeneratedProtected = new World(123);
lateGeneratedProtected.ensureChunk(0, 0);
const lateGeneratedOriginal = lateGeneratedProtected.getBlockState(0, 80, 0);
const lateGeneratedResult = lateGeneratedProtected.loadChunkSectionRecords([{
  cx: 0,
  cz: 0,
  sy: 5,
  edits: [[0, { id: BlockId.TORCH, metadata: 7 }]],
  blockEntities: [],
  biomes: [],
}], { skipExistingChunks: true });
assert.deepEqual(lateGeneratedResult, { loaded: 0, skipped: 1 });
assert.deepEqual(
  lateGeneratedProtected.getBlockState(0, 80, 0),
  lateGeneratedOriginal,
  "late async storage records do not overwrite an already-generated chunk",
);

const dirtyRuntimeProtected = new World(123);
dirtyRuntimeProtected.setBlock(0, 80, 0, BlockId.STONE);
const dirtyRuntimeResult = dirtyRuntimeProtected.loadChunkSectionRecords([{
  cx: 0,
  cz: 0,
  sy: 5,
  edits: [[0, { id: BlockId.TORCH, metadata: 7 }]],
  blockEntities: [],
  biomes: [],
}], { skipDirtyRecords: true });
assert.deepEqual(dirtyRuntimeResult, { loaded: 0, skipped: 1 });
assert.deepEqual(
  dirtyRuntimeProtected.getBlockState(0, 80, 0),
  { id: BlockId.STONE, metadata: 0 },
  "late async storage records do not overwrite dirty runtime edits",
);

const generated = new World(999);
const generatedChunk = generated.ensureChunk(0, 0);
const highestGeneratedSection = Math.max(...generatedChunk.sections
  .map((section, sy) => (section ? sy : -1)));
for (let sy = highestGeneratedSection + 1; sy < CHUNK_SECTION_COUNT; sy += 1) {
  assert.equal(generatedChunk.getSection(sy), null);
}
assert.ok(highestGeneratedSection < CHUNK_SECTION_COUNT - 1);

console.log("chunk section tests ok");

function sectionBlocksWithStone(indices) {
  const blocks = new Uint8Array(CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE * CHUNK_SECTION_SIZE);
  for (const index of indices) {
    blocks[index] = BlockId.STONE;
  }
  return blocks;
}

function expectedRenderableCacheForChunk(chunk) {
  let mask = 0;
  let minSectionY = -1;
  let maxSectionY = -1;
  let count = 0;
  let allocatedSections = 0;
  let emptySections = 0;
  chunk.sections.forEach((section, sy) => {
    if (!section) return;
    allocatedSections += 1;
    if (section.nonAirCount <= 0) {
      emptySections += 1;
      return;
    }
    mask |= 1 << sy;
    if (minSectionY < 0) minSectionY = sy;
    maxSectionY = sy;
    count += 1;
  });
  return {
    mask,
    minSectionY,
    maxSectionY,
    count,
    allocatedSections,
    emptySections,
  };
}
