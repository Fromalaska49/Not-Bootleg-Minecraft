import assert from "node:assert/strict";
import { BlockId } from "../src/world/blocks.js";
import {
  canMeshChunk,
  shouldMeshChunkForVisibleSections,
} from "../src/render/renderer.js";
import {
  Chunk,
  ChunkLifecycleState,
  SectionDirtyFlag,
} from "../src/world/chunk.js";
import {
  chunkHasCountOnlyTerrainRenderState,
  chunkHasDrawableTerrainRenderSection,
  chunkTerrainDrawableState,
  isChunkTerrainDrawable,
} from "../src/world/terrainDrawable.js";

function clearChunkDirtyState(chunk) {
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
}

function createChunkWithTerrain({
  lifecycle = ChunkLifecycleState.LIT,
  sectionY = 0,
  includeTerrain = true,
  buffer = {},
  count = 6,
} = {}) {
  const chunk = new Chunk(0, 0);
  if (includeTerrain) {
    chunk.setLocal(1, sectionY * 16 + 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  }
  chunk.setLifecycleState(lifecycle);
  chunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 } };
  chunk.renderState.sections[sectionY] = {
    opaque: buffer === null ? { count } : { buffer, count },
    transparent: { count: 0 },
  };
  return chunk;
}

{
  const drawableChunk = createChunkWithTerrain();
  clearChunkDirtyState(drawableChunk);
  const state = chunkTerrainDrawableState(drawableChunk);
  assert.equal(state.exists, true);
  assert.equal(state.lifecycleReady, true);
  assert.equal(state.hasRenderState, true);
  assert.equal(state.hasNonAirTerrain, true);
  assert.equal(state.hasDrawableBuffer, true);
  assert.equal(state.hasCountOnlyRenderState, false);
  assert.equal(state.drawable, true);
  assert.equal(chunkHasDrawableTerrainRenderSection(drawableChunk), true);
  assert.equal(isChunkTerrainDrawable(drawableChunk), true);
  assert.equal(canMeshChunk(drawableChunk), false);
}

{
  const countOnlyChunk = createChunkWithTerrain({ buffer: null });
  clearChunkDirtyState(countOnlyChunk);
  const state = chunkTerrainDrawableState(countOnlyChunk);
  assert.equal(state.hasCountOnlyRenderState, true);
  assert.equal(state.hasDrawableBuffer, false);
  assert.equal(state.drawable, false);
  assert.equal(chunkHasCountOnlyTerrainRenderState(countOnlyChunk), true);
  assert.equal(isChunkTerrainDrawable(countOnlyChunk), false);
  assert.equal(canMeshChunk(countOnlyChunk), true);
  assert.equal(shouldMeshChunkForVisibleSections(countOnlyChunk, [0]), true);
}

{
  const metadataOnlyChunk = createChunkWithTerrain({ includeTerrain: false });
  const state = chunkTerrainDrawableState(metadataOnlyChunk);
  assert.equal(state.hasNonAirTerrain, false);
  assert.equal(state.hasDrawableBuffer, false);
  assert.equal(state.hasCountOnlyRenderState, false);
  assert.equal(state.drawable, false);
  assert.equal(isChunkTerrainDrawable(metadataOnlyChunk), false);
}

{
  const unlitChunk = createChunkWithTerrain({ lifecycle: ChunkLifecycleState.DECORATED });
  const state = chunkTerrainDrawableState(unlitChunk);
  assert.equal(state.lifecycleReady, false);
  assert.equal(state.hasDrawableBuffer, true);
  assert.equal(state.drawable, false);
  assert.equal(isChunkTerrainDrawable(unlitChunk), false);
}

{
  const interactableChunk = createChunkWithTerrain();
  interactableChunk.renderState = null;
  const renderableCache = interactableChunk.getRenderableSectionCache();
  const state = chunkTerrainDrawableState(interactableChunk);
  assert.equal(renderableCache.count, 1);
  assert.equal(interactableChunk.hasRenderableSections(), true);
  assert.equal(state.hasNonAirTerrain, true);
  assert.equal(state.hasRenderState, false);
  assert.equal(interactableChunk.getLocal(1, 1, 1), BlockId.STONE);
  assert.equal(state.drawable, false);
  assert.equal(isChunkTerrainDrawable(interactableChunk), false);
}

console.log("terrain drawable tests ok");
