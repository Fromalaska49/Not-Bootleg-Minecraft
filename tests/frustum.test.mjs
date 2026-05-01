import assert from "node:assert/strict";
import {
  createMat4,
  lookAt,
  multiplyMat4,
  perspective,
} from "../src/core/math.js";
import { CHUNK_SECTION_SIZE, CHUNK_SIZE, WORLD_HEIGHT } from "../src/core/config.js";
import {
  aabbIntersectsFrustum,
  compareTransparentTerrainChunks,
  countVisibleDrawableSections,
  countVisibleDrawableSectionsForPass,
  computeCanvasBackingSize,
  createChunkScopeSignature,
  extractFrustumPlanes,
  addChunkCoordToScopeSignature,
  chunkScopeSignatureHash,
  forEachRenderDistanceScopeCoord,
  getCachedRenderDistanceScope,
  getRenderDistanceScope,
  getRenderDistanceScopeOffsets,
  getMeshSectionYs,
  getVisibleSectionYs,
  isChunkInRenderDistance,
  renderDistanceChunkRadius,
  Renderer,
  WEBGL_CAPABILITY_NOTES,
  WEBGL_CONTEXT_ATTRIBUTES,
  WEBGL_CONTEXT_ATTRIBUTE_NOTES,
  applyConservativeSectionOcclusion,
  detectWebGlCapabilities,
  shouldMeshChunkForVisibleSections,
  writeRenderDistanceScopePosition,
} from "../src/render/renderer.js";
import { GRAPHICS_PRESETS } from "../src/storage/settings.js";
import {
  ChunkActivityClass,
  ChunkLoadingScope,
  writeChunkActivityHint,
} from "../src/core/chunkPreload.js";
import { BlockId } from "../src/world/blocks.js";
import { Chunk, ChunkLifecycleState, SectionDirtyFlag } from "../src/world/chunk.js";

const projection = createMat4();
const view = createMat4();
const viewProjection = createMat4();
const planes = Array.from({ length: 6 }, () => new Float32Array(4));

assert.equal(WEBGL_CONTEXT_ATTRIBUTES.alpha, false);
assert.equal(WEBGL_CONTEXT_ATTRIBUTES.antialias, false);
assert.equal(WEBGL_CONTEXT_ATTRIBUTES.depth, true);
assert.equal(WEBGL_CONTEXT_ATTRIBUTES.stencil, false);
assert.equal(WEBGL_CONTEXT_ATTRIBUTES.preserveDrawingBuffer, false);
for (const key of Object.keys(WEBGL_CONTEXT_ATTRIBUTES)) {
  assert.equal(typeof WEBGL_CONTEXT_ATTRIBUTE_NOTES[key], "string", `${key} context attribute has a note`);
  assert.ok(WEBGL_CONTEXT_ATTRIBUTE_NOTES[key].length > 0, `${key} context attribute note is not empty`);
}
for (const key of ["webgl2", "vertexArrayObjects", "immutableTextureStorage", "instancing", "uniformBufferObjects", "samplerObjects", "textureArrays", "framebufferInvalidation", "syncObjects", "queryObjects", "timerQueries"]) {
  assert.equal(typeof WEBGL_CAPABILITY_NOTES[key], "string", `${key} capability has a note`);
  assert.ok(WEBGL_CAPABILITY_NOTES[key].length > 0, `${key} capability note is not empty`);
}

const webgl1Capabilities = detectWebGlCapabilities({
  getExtension(name) {
    assert.equal(
      name === "OES_vertex_array_object" ||
      name === "ANGLE_instanced_arrays" ||
      name === "EXT_disjoint_timer_query",
      true,
    );
    return null;
  },
}, { contextType: "webgl" });
assert.equal(webgl1Capabilities.contextVersion, 1);
assert.equal(webgl1Capabilities.webgl2, false);
assert.equal(webgl1Capabilities.vertexArrayObjects.supported, false);
assert.equal(webgl1Capabilities.immutableTextureStorage.supported, false);
assert.equal(webgl1Capabilities.uniformBufferObjects.supported, false);
assert.equal(webgl1Capabilities.samplerObjects.supported, false);
assert.equal(webgl1Capabilities.textureArrays.supported, false);
assert.equal(webgl1Capabilities.syncObjects.supported, false);
assert.equal(webgl1Capabilities.queryObjects.supported, false);
assert.equal(webgl1Capabilities.timerQueries.supported, false);
assert.match(webgl1Capabilities.uniformBufferObjects.fallbackReason, /requires WebGL 2/);

let instancedDraws = 0;
let framebufferInvalidations = 0;
const webgl2Capabilities = detectWebGlCapabilities({
  getExtension(name) {
    assert.equal(name, "EXT_disjoint_timer_query_webgl2");
    return {};
  },
  bindVertexArray() {},
  createVertexArray() {
    return {};
  },
  drawArraysInstanced() {
    instancedDraws += 1;
  },
  invalidateFramebuffer() {
    framebufferInvalidations += 1;
  },
  beginQuery() {},
  bindBufferBase() {},
  bindSampler() {},
  clientWaitSync() {},
  createQuery() {
    return {};
  },
  createSampler() {
    return {};
  },
  texStorage2D() {},
  texImage3D() {},
  texSubImage3D() {},
  texSubImage2D() {},
  deleteQuery() {},
  deleteSampler() {},
  deleteSync() {},
  endQuery() {},
  fenceSync() {
    return {};
  },
  getQueryParameter() {
    return 0;
  },
  samplerParameteri() {},
  uniformBlockBinding() {},
  vertexAttribDivisor() {},
}, { contextType: "webgl2" });
assert.equal(webgl2Capabilities.contextVersion, 2);
assert.equal(webgl2Capabilities.webgl2, true);
assert.equal(webgl2Capabilities.vertexArrayObjects.supported, true);
assert.equal(webgl2Capabilities.immutableTextureStorage.supported, true);
assert.equal(webgl2Capabilities.instancing.supported, true);
assert.equal(webgl2Capabilities.uniformBufferObjects.supported, true);
assert.equal(webgl2Capabilities.samplerObjects.supported, true);
assert.equal(webgl2Capabilities.textureArrays.supported, true);
assert.equal(webgl2Capabilities.framebufferInvalidation.supported, true);
assert.equal(webgl2Capabilities.syncObjects.supported, true);
assert.equal(webgl2Capabilities.queryObjects.supported, true);
assert.equal(webgl2Capabilities.timerQueries.supported, true);
assert.equal(webgl2Capabilities.syncObjects.fallbackReason, "");
const webglCapabilityRenderer = {
  webglCapabilities: webgl2Capabilities,
};
Object.setPrototypeOf(webglCapabilityRenderer, Renderer.prototype);
assert.equal(webglCapabilityRenderer.drawArraysInstanced(4, 0, 6, 2), true);
assert.equal(instancedDraws, 1);
assert.equal(webglCapabilityRenderer.webglCapabilityStats.webglInstancedDrawCalls, 1);
assert.equal(webglCapabilityRenderer.invalidateFramebuffer(0x8d40, [0x8ce0]), false);
assert.equal(webglCapabilityRenderer.invalidateFramebuffer(0x8d40, [0x8ce0], { preserveContents: false }), true);
assert.equal(framebufferInvalidations, 1);
assert.equal(webglCapabilityRenderer.webglCapabilityStats.webglFramebufferInvalidations, 1);

perspective(projection, Math.PI / 2, 1, 0.1, 100);
lookAt(view, [0, 0, 0], [0, 0, 1], [0, 1, 0]);
multiplyMat4(viewProjection, projection, view);
extractFrustumPlanes(planes, viewProjection);

assert.equal(aabbIntersectsFrustum(planes, -1, -1, 4, 1, 1, 6), true);
assert.equal(aabbIntersectsFrustum(planes, -1, -1, -6, 1, 1, -4), false);
assert.equal(aabbIntersectsFrustum(planes, 100, -1, 4, 102, 1, 6), false);
assert.equal(aabbIntersectsFrustum(planes, -1, -1, 120, 1, 1, 122), false);

const sectionPlanes = [
  new Float32Array([1, 0, 0, 0]),
  new Float32Array([-1, 0, 0, 16]),
  new Float32Array([0, 1, 0, 0]),
  new Float32Array([0, -1, 0, 24]),
  new Float32Array([0, 0, 1, 0]),
  new Float32Array([0, 0, -1, 16]),
];

const sectionChunk = new Chunk(0, 0);
sectionChunk.setLocal(1, 1, 1, BlockId.STONE);
sectionChunk.setLocal(1, 20, 1, BlockId.STONE);
sectionChunk.setLocal(1, 40, 1, BlockId.STONE);
assert.deepEqual(getVisibleSectionYs(sectionChunk, sectionPlanes), [0, 1]);
const reusedSectionYs = [99];
assert.equal(getVisibleSectionYs(sectionChunk, sectionPlanes, reusedSectionYs), reusedSectionYs);
assert.deepEqual(reusedSectionYs, [0, 1]);

const cleanCacheVisibilityChunk = new Chunk(0, 0);
cleanCacheVisibilityChunk.setLocal(1, 1, 1, BlockId.STONE);
cleanCacheVisibilityChunk.setLocal(1, 20, 1, BlockId.STONE);
cleanCacheVisibilityChunk.getRenderableSectionCache();
cleanCacheVisibilityChunk.forEachAllocatedSection = () => {
  throw new Error("clean renderable cache visibility should not scan allocated sections");
};
assert.deepEqual(getVisibleSectionYs(cleanCacheVisibilityChunk, sectionPlanes), [0, 1]);

const dirtyCacheVisibilityChunk = new Chunk(0, 0);
dirtyCacheVisibilityChunk.setLocal(1, 1, 1, BlockId.STONE);
dirtyCacheVisibilityChunk.setLocal(1, 20, 1, BlockId.STONE);
const dirtyCacheVisibilityStats = {
  allocatedSections: 0,
  emptySections: 0,
  renderableSections: 0,
  culledSections: 0,
  renderableSectionCacheHits: 0,
  renderableSectionCacheRefreshes: 0,
  renderableSectionCacheDirtyRefreshes: 0,
  renderableSectionCacheSkippedEmptyChunks: 0,
  renderableEmptyChunkSkips: 0,
  renderableSectionMaskTests: 0,
  renderableSectionScansAvoided: 0,
  allocatedSectionScansAvoided: 0,
};
assert.equal(dirtyCacheVisibilityChunk.renderableSectionCacheDirty, true);
assert.deepEqual(
  getVisibleSectionYs(dirtyCacheVisibilityChunk, sectionPlanes, [], dirtyCacheVisibilityStats),
  [0, 1],
);
assert.equal(dirtyCacheVisibilityChunk.renderableSectionCacheDirty, false);
assert.equal(dirtyCacheVisibilityStats.renderableSectionCacheRefreshes, 1);
assert.equal(dirtyCacheVisibilityStats.renderableSectionCacheDirtyRefreshes, 1);
assert.equal(dirtyCacheVisibilityStats.renderableSectionMaskTests, 2);
assert.equal(dirtyCacheVisibilityStats.renderableSectionScansAvoided, 0);
assert.equal(dirtyCacheVisibilityStats.allocatedSectionScansAvoided, 0);

const sparseRenderableVisibilityChunk = new Chunk(0, 0);
for (let sy = 0; sy < 10; sy += 1) {
  sparseRenderableVisibilityChunk.setSkyLightLocal(1, sy * 16 + 1, 1, 15);
}
sparseRenderableVisibilityChunk.setLocal(1, 1, 1, BlockId.STONE);
sparseRenderableVisibilityChunk.setLocal(1, 20, 1, BlockId.STONE);
sparseRenderableVisibilityChunk.getRenderableSectionCache();
sparseRenderableVisibilityChunk.forEachAllocatedSection = () => {
  throw new Error("clean renderable cache visibility should not scan allocated sections");
};
const sparseRenderableVisibilityStats = {
  allocatedSections: 0,
  emptySections: 0,
  renderableSections: 0,
  culledSections: 0,
  renderableSectionCacheHits: 0,
  renderableSectionCacheRefreshes: 0,
  renderableSectionCacheDirtyRefreshes: 0,
  renderableSectionCacheSkippedEmptyChunks: 0,
  renderableEmptyChunkSkips: 0,
  renderableSectionMaskTests: 0,
  renderableSectionScansAvoided: 0,
  allocatedSectionScansAvoided: 0,
};
assert.deepEqual(
  getVisibleSectionYs(sparseRenderableVisibilityChunk, sectionPlanes, [], sparseRenderableVisibilityStats),
  [0, 1],
);
assert.equal(sparseRenderableVisibilityStats.allocatedSections, 10);
assert.equal(sparseRenderableVisibilityStats.emptySections, 8);
assert.equal(sparseRenderableVisibilityStats.renderableSections, 2);
assert.equal(sparseRenderableVisibilityStats.renderableSectionCacheHits, 1);
assert.equal(sparseRenderableVisibilityStats.renderableSectionCacheRefreshes, 0);
assert.equal(sparseRenderableVisibilityStats.renderableSectionCacheDirtyRefreshes, 0);
assert.equal(sparseRenderableVisibilityStats.renderableSectionMaskTests, 2);
assert.equal(sparseRenderableVisibilityStats.renderableSectionScansAvoided, 10);
assert.equal(sparseRenderableVisibilityStats.allocatedSectionScansAvoided, 10);
assert.deepEqual(getMeshSectionYs(sparseRenderableVisibilityChunk, { provisional: true }), [0, 1]);

const cachedVisibilityParityChunk = new Chunk(0, 0);
for (let sy = 0; sy < 8; sy += 1) {
  cachedVisibilityParityChunk.setSkyLightLocal(1, sy * CHUNK_SECTION_SIZE + 1, 1, 15);
}
cachedVisibilityParityChunk.setLocal(1, 1, 1, BlockId.STONE);
cachedVisibilityParityChunk.setLocal(1, 20, 1, BlockId.STONE);
cachedVisibilityParityChunk.setLocal(1, 40, 1, BlockId.STONE);
cachedVisibilityParityChunk.setLocal(1, 241, 1, BlockId.STONE);
cachedVisibilityParityChunk.getRenderableSectionCache();
cachedVisibilityParityChunk.renderState = { sections: [] };
for (const sy of [0, 1, 2, 15]) {
  cachedVisibilityParityChunk.renderState.sections[sy] = {
    opaque: { buffer: {}, count: sy + 1, naiveVertices: sy + 1 },
    transparent: { buffer: null, count: 0, naiveVertices: 0 },
  };
}
const naiveVisibleSections = naiveVisibleSectionYs(cachedVisibilityParityChunk, sectionPlanes);
const cachedVisibilityStats = {
  allocatedSections: 0,
  emptySections: 0,
  renderableSections: 0,
  culledSections: 0,
  renderableSectionMaskTests: 0,
};
const cachedVisibleSections = getVisibleSectionYs(
  cachedVisibilityParityChunk,
  sectionPlanes,
  [],
  cachedVisibilityStats,
);
assert.deepEqual(cachedVisibleSections, naiveVisibleSections);
assert.deepEqual(cachedVisibleSections, [0, 1]);
assert.equal(cachedVisibilityStats.renderableSectionMaskTests, 4);
assert.equal(
  countVisibleDrawableSections(cachedVisibilityParityChunk, cachedVisibleSections),
  countVisibleDrawableSections(cachedVisibilityParityChunk, naiveVisibleSections),
);
const naiveDrawRenderer = countingRenderer();
const cachedDrawRenderer = countingRenderer();
assert.equal(
  Renderer.prototype.drawVisibleChunkSections.call(
    cachedDrawRenderer,
    cachedVisibilityParityChunk,
    cachedVisibleSections,
    "opaque",
  ),
  Renderer.prototype.drawVisibleChunkSections.call(
    naiveDrawRenderer,
    cachedVisibilityParityChunk,
    naiveVisibleSections,
    "opaque",
  ),
);
assert.equal(cachedDrawRenderer.drawCalls, 2);

const farSectionChunk = new Chunk(2, 0);
farSectionChunk.setLocal(1, 1, 1, BlockId.STONE);
assert.deepEqual(getVisibleSectionYs(farSectionChunk, sectionPlanes), []);

const emptyVisibleChunk = new Chunk(0, 0);
emptyVisibleChunk.setSkyLightLocal(1, 1, 1, 15);
const emptyVisibilityStats = {
  allocatedSections: 0,
  emptySections: 0,
  renderableSections: 0,
  culledSections: 0,
  renderableSectionCacheSkippedEmptyChunks: 0,
  renderableEmptyChunkSkips: 0,
  renderableSectionMaskTests: 0,
};
assert.deepEqual(getVisibleSectionYs(emptyVisibleChunk, sectionPlanes, [], emptyVisibilityStats), []);
assert.equal(emptyVisibilityStats.allocatedSections, 1);
assert.equal(emptyVisibilityStats.emptySections, 1);
assert.equal(emptyVisibilityStats.renderableSections, 0);
assert.equal(emptyVisibilityStats.renderableSectionCacheSkippedEmptyChunks, 1);
assert.equal(emptyVisibilityStats.renderableEmptyChunkSkips, 1);
assert.equal(emptyVisibilityStats.renderableSectionMaskTests, 0);

const verticalCullChunk = new Chunk(0, 0);
verticalCullChunk.setLocal(1, 241, 1, BlockId.STONE);
const verticalCullStats = {
  allocatedSections: 0,
  emptySections: 0,
  renderableSections: 0,
  culledSections: 0,
  renderableSectionMaskTests: 0,
};
assert.deepEqual(getVisibleSectionYs(verticalCullChunk, sectionPlanes, [], verticalCullStats), []);
assert.equal(verticalCullStats.renderableSections, 1);
assert.equal(verticalCullStats.culledSections, 1);
assert.equal(verticalCullStats.renderableSectionMaskTests, 0);

const partialVerticalCullChunk = new Chunk(0, 0);
partialVerticalCullChunk.setLocal(1, 1, 1, BlockId.STONE);
partialVerticalCullChunk.setLocal(1, 241, 1, BlockId.STONE);
const partialVerticalCullStats = {
  allocatedSections: 0,
  emptySections: 0,
  renderableSections: 0,
  culledSections: 0,
  renderableSectionMaskTests: 0,
};
assert.deepEqual(
  getVisibleSectionYs(partialVerticalCullChunk, sectionPlanes, [], partialVerticalCullStats),
  [0],
);
assert.equal(partialVerticalCullStats.renderableSections, 2);
assert.equal(partialVerticalCullStats.culledSections, 1);
assert.equal(partialVerticalCullStats.renderableSectionMaskTests, 2);

const hiddenFreshMeshChunk = new Chunk(0, 0);
hiddenFreshMeshChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
hiddenFreshMeshChunk.setLifecycleState(ChunkLifecycleState.LIT);
assert.equal(shouldMeshChunkForVisibleSections(hiddenFreshMeshChunk, []), true);
assert.equal(shouldMeshChunkForVisibleSections(hiddenFreshMeshChunk, [0]), true);

const prunedStaleMeshChunk = new Chunk(0, 0);
prunedStaleMeshChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
prunedStaleMeshChunk.setLifecycleState(ChunkLifecycleState.LIT);
prunedStaleMeshChunk.renderState = renderStateForSection(0, { opaqueCount: 6 });
prunedStaleMeshChunk.dirty = false;
assert.equal(prunedStaleMeshChunk.setLocal(1, 1, 1, BlockId.AIR, undefined, SectionDirtyFlag.RENDER), true);
assert.deepEqual(getVisibleSectionYs(prunedStaleMeshChunk, sectionPlanes), []);
assert.equal(shouldMeshChunkForVisibleSections(prunedStaleMeshChunk, []), true);

const fakeRenderer = {
  drawCalls: 0,
  lastStats: {
    naiveVertices: 0,
    terrainVertices: 0,
    terrainNaiveVertices: 0,
  },
  drawBuffer() {
    this.drawCalls += 1;
    return true;
  },
};
const mixedPassChunk = {
  cx: 0,
  cz: 0,
  renderState: {
    sections: [
      {
        opaque: { buffer: {}, count: 3, naiveVertices: 6 },
        transparent: { buffer: {}, count: 2, naiveVertices: 4 },
      },
      {
        opaque: { count: 0, naiveVertices: 0 },
        transparent: { count: 0, naiveVertices: 0 },
      },
    ],
  },
};
assert.equal(
  Renderer.prototype.drawVisibleChunkSections.call(fakeRenderer, mixedPassChunk, [0], "opaque"),
  1,
);
assert.equal(
  Renderer.prototype.drawVisibleChunkSections.call(fakeRenderer, mixedPassChunk, [0], "transparent"),
  1,
);
assert.equal(fakeRenderer.drawCalls, 2);
assert.equal(fakeRenderer.lastStats.naiveVertices, 10);
assert.equal(fakeRenderer.lastStats.terrainVertices, 5);
assert.equal(fakeRenderer.lastStats.terrainNaiveVertices, 10);
assert.equal(fakeRenderer.lastStats.terrainOpaqueVertices, 3);
assert.equal(fakeRenderer.lastStats.terrainTransparentVertices, 2);
assert.equal(fakeRenderer.lastStats.terrainOpaqueNaiveVertices, 6);
assert.equal(fakeRenderer.lastStats.terrainTransparentNaiveVertices, 4);
assert.equal(fakeRenderer.lastStats.terrainDrawCalls, 2);
assert.equal(fakeRenderer.lastStats.terrainOpaqueDrawCalls, 1);
assert.equal(fakeRenderer.lastStats.terrainTransparentDrawCalls, 1);
assert.equal(countVisibleDrawableSections(mixedPassChunk, [0, 1]), 1);
assert.equal(countVisibleDrawableSectionsForPass(mixedPassChunk, [0, 1], "opaque"), 1);
assert.equal(countVisibleDrawableSectionsForPass(mixedPassChunk, [0, 1], "transparent"), 1);
assert.equal(countVisibleDrawableSectionsForPass(mixedPassChunk, [1], "transparent"), 0);

const renderScopePosition = writeRenderDistanceScopePosition([CHUNK_SIZE - 0.1, 70, 0]);
assert.deepEqual(renderScopePosition, [CHUNK_SIZE / 2, 70, CHUNK_SIZE / 2]);
assert.equal(renderDistanceChunkRadius(1), 3);
assert.equal(isChunkInRenderDistance(new Chunk(2, 0), [CHUNK_SIZE / 2, 70, CHUNK_SIZE / 2], 0), false);
assert.equal(isChunkInRenderDistance(new Chunk(2, 0), [CHUNK_SIZE / 2, 70, CHUNK_SIZE / 2], 1), true);
const renderScopeEdgeWorld = {
  chunks: new Map([
    ["-2,0", new Chunk(-2, 0)],
    ["2,0", new Chunk(2, 0)],
  ]),
  getChunkScopeGeneration() {
    return this.chunks.size;
  },
};
const renderScopeEdge = getCachedRenderDistanceScope(
  renderScopeEdgeWorld,
  [CHUNK_SIZE - 0.1, 70, 0],
  { renderDistance: 1 },
  null,
);
assert.deepEqual(
  renderScopeEdge.chunks.map((chunk) => `${chunk.cx},${chunk.cz}`).sort(),
  ["-2,0", "2,0"],
);
assert.equal(renderScopeEdge.preloadTraversalSkips, 0);
assert.equal(renderScopeEdge.retainedTraversalSkips, 0);
assert.equal(renderScopeEdge.nonHardScopeTraversalAttempts, 0);

const stalePreloadHintHardChunk = new Chunk(0, 0);
writeChunkActivityHint(stalePreloadHintHardChunk, ChunkActivityClass.PRELOAD, {
  loadingScope: ChunkLoadingScope.ADJACENT_PRELOAD,
  frame: 1,
  source: "stale-test",
});
const stalePreloadHintHardWorld = {
  chunks: new Map([["0,0", stalePreloadHintHardChunk]]),
  getChunk(cx, cz) {
    return this.chunks.get(`${cx},${cz}`) ?? null;
  },
  getChunkScopeGeneration() {
    return this.chunks.size;
  },
};
const stalePreloadHintScope = getCachedRenderDistanceScope(
  stalePreloadHintHardWorld,
  [0, 64, 0],
  { renderDistance: 1 },
  null,
);
assert.deepEqual(stalePreloadHintScope.chunks, [stalePreloadHintHardChunk]);
assert.equal(stalePreloadHintHardChunk.activityClass, ChunkActivityClass.HARD);
assert.equal(stalePreloadHintScope.preloadTraversalSkips, 0);
assert.equal(stalePreloadHintScope.retainedTraversalSkips, 0);
assert.equal(stalePreloadHintScope.nonHardScopeTraversalAttempts, 0);

const retainedTraversalRejectChunk = new Chunk(10, 0);
const preloadTraversalRejectChunk = new Chunk(11, 0);
writeChunkActivityHint(retainedTraversalRejectChunk, ChunkActivityClass.RETAINED, {
  loadingScope: ChunkLoadingScope.RETAINED,
  frame: 1,
  source: "reject-test",
});
writeChunkActivityHint(preloadTraversalRejectChunk, ChunkActivityClass.PRELOAD, {
  loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
  frame: 1,
  source: "reject-test",
});
const nonHardTraversalWorld = {
  chunks: new Map([
    ["0,0", retainedTraversalRejectChunk],
    ["1,0", preloadTraversalRejectChunk],
  ]),
  getChunk(cx, cz) {
    return this.chunks.get(`${cx},${cz}`) ?? null;
  },
  getChunkScopeGeneration() {
    return this.chunks.size;
  },
};
const nonHardTraversalScope = getCachedRenderDistanceScope(
  nonHardTraversalWorld,
  [0, 64, 0],
  { renderDistance: 1 },
  null,
);
assert.deepEqual(nonHardTraversalScope.chunks, []);
assert.equal(nonHardTraversalScope.preloadTraversalSkips, 1);
assert.equal(nonHardTraversalScope.retainedTraversalSkips, 1);
assert.equal(nonHardTraversalScope.nonHardScopeTraversalAttempts, 2);
const helperScopeKeys = [];
forEachRenderDistanceScopeCoord(
  [CHUNK_SIZE - 0.1, 70, 0],
  1,
  null,
  (cx, cz) => {
    helperScopeKeys.push(`${cx},${cz}`);
  },
);
assert.equal(helperScopeKeys.includes("-2,0"), true);
assert.equal(helperScopeKeys.includes("2,0"), true);
assert.equal(helperScopeKeys.includes("3,0"), false);
const signatureA = createChunkScopeSignature();
const signatureB = createChunkScopeSignature();
addChunkCoordToScopeSignature(signatureA, -2, 0);
addChunkCoordToScopeSignature(signatureA, 2, 0);
addChunkCoordToScopeSignature(signatureB, 2, 0);
addChunkCoordToScopeSignature(signatureB, -2, 0);
assert.equal(chunkScopeSignatureHash(signatureA), chunkScopeSignatureHash(signatureB));
assert.equal(renderScopeEdge.scopeHash, chunkScopeSignatureHash(signatureA));
assert.equal(getRenderDistanceScopeOffsets(1), getRenderDistanceScopeOffsets(1));

const batchRenderer = {
  gl: {
    ARRAY_BUFFER: 0x8892,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    TEXTURE0: 0x84c0,
    TEXTURE_2D: 0x0de1,
    activeTexture() {},
    bindTexture() {},
    blendFunc() {},
    depthMask() {},
    disable() {},
    enable() {},
    useProgram() {},
  },
  program: {},
  atlas: {},
  currentProgram: null,
  currentTexture2D: null,
  currentBlendEnabled: false,
  currentDepthMask: true,
  lastStats: {
    materialBatchCount: 0,
    shaderProgramSwitches: 0,
    textureSwitches: 0,
    blendStateChanges: 0,
    depthMaskChanges: 0,
    terrainDrawCalls: 0,
    terrainOpaqueDrawCalls: 0,
    terrainTransparentDrawCalls: 0,
    terrainOpaqueVertices: 0,
    terrainTransparentVertices: 0,
    terrainOpaqueNaiveVertices: 0,
    terrainTransparentNaiveVertices: 0,
    terrainOpaqueTimeMs: 0,
    terrainTransparentTimeMs: 0,
    terrainOpaqueMaterialBatches: 0,
    terrainTransparentMaterialBatches: 0,
    terrainOpaqueShaderProgramSwitches: 0,
    terrainTransparentShaderProgramSwitches: 0,
    terrainOpaqueTextureSwitches: 0,
    terrainTransparentTextureSwitches: 0,
    terrainOpaqueBlendStateChanges: 0,
    terrainTransparentBlendStateChanges: 0,
    terrainOpaqueDepthMaskChanges: 0,
    terrainTransparentDepthMaskChanges: 0,
    naiveVertices: 0,
  },
  drawBuffer() {
    return true;
  },
};
Object.setPrototypeOf(batchRenderer, Renderer.prototype);
const batchSections = new Map([[mixedPassChunk, [0]]]);
let terrainUniformSetups = 0;
let terrainUniformsApplied = false;
function applyTerrainUniformsOnce() {
  if (terrainUniformsApplied) return;
  terrainUniformsApplied = true;
  terrainUniformSetups += 1;
}
assert.equal(Renderer.prototype.drawTerrainMaterialBatch.call(batchRenderer, {
  chunks: [mixedPassChunk],
  visibleChunkSections: batchSections,
  beforeDraw: applyTerrainUniformsOnce,
  pass: "opaque",
  blend: false,
}), 1);
assert.equal(Renderer.prototype.drawTerrainMaterialBatch.call(batchRenderer, {
  chunks: [mixedPassChunk],
  visibleChunkSections: batchSections,
  beforeDraw: applyTerrainUniformsOnce,
  pass: "transparent",
  blend: true,
}), 1);
assert.equal(terrainUniformSetups, 1);
assert.equal(batchRenderer.lastStats.shaderProgramSwitches, 1);
assert.equal(batchRenderer.lastStats.textureSwitches, 1);
assert.equal(batchRenderer.lastStats.blendStateChanges, 2);
assert.equal(batchRenderer.lastStats.depthMaskChanges, 2);
assert.equal(batchRenderer.lastStats.materialBatchCount, 2);
assert.equal(batchRenderer.lastStats.terrainOpaqueVertices, 3);
assert.equal(batchRenderer.lastStats.terrainTransparentVertices, 2);
assert.equal(batchRenderer.lastStats.terrainOpaqueNaiveVertices, 6);
assert.equal(batchRenderer.lastStats.terrainTransparentNaiveVertices, 4);
assert.ok(batchRenderer.lastStats.terrainOpaqueTimeMs >= 0);
assert.ok(batchRenderer.lastStats.terrainTransparentTimeMs >= 0);
assert.equal(batchRenderer.lastStats.terrainOpaqueMaterialBatches, 1);
assert.equal(batchRenderer.lastStats.terrainTransparentMaterialBatches, 1);
assert.equal(batchRenderer.lastStats.terrainOpaqueDrawCalls, 1);
assert.equal(batchRenderer.lastStats.terrainTransparentDrawCalls, 1);
assert.equal(batchRenderer.lastStats.terrainOpaqueShaderProgramSwitches, 1);
assert.equal(batchRenderer.lastStats.terrainTransparentShaderProgramSwitches, 0);
assert.equal(batchRenderer.lastStats.terrainOpaqueTextureSwitches, 1);
assert.equal(batchRenderer.lastStats.terrainTransparentTextureSwitches, 0);
assert.equal(batchRenderer.lastStats.terrainOpaqueBlendStateChanges, 0);
assert.equal(batchRenderer.lastStats.terrainTransparentBlendStateChanges, 2);
assert.equal(batchRenderer.lastStats.terrainOpaqueDepthMaskChanges, 0);
assert.equal(batchRenderer.lastStats.terrainTransparentDepthMaskChanges, 2);
assert.equal(Renderer.prototype.drawTerrainMaterialBatch.call(batchRenderer, {
  chunks: [],
  visibleChunkSections: batchSections,
  pass: "transparent",
  blend: true,
}), 0);
assert.equal(batchRenderer.lastStats.shaderProgramSwitches, 1);
assert.equal(batchRenderer.lastStats.textureSwitches, 1);
assert.equal(batchRenderer.lastStats.blendStateChanges, 2);
assert.equal(batchRenderer.lastStats.depthMaskChanges, 2);

const transparentOnlyChunk = new Chunk(4, 0);
transparentOnlyChunk.renderState = renderStateForSection(0, { transparentCount: 6 });
const transparentOnlySections = new Map([[transparentOnlyChunk, [0]]]);
assert.equal(Renderer.prototype.drawTerrainMaterialBatch.call(batchRenderer, {
  chunks: [transparentOnlyChunk],
  visibleChunkSections: transparentOnlySections,
  pass: "opaque",
  blend: false,
}), 0);
assert.equal(batchRenderer.lastStats.shaderProgramSwitches, 1);
assert.equal(batchRenderer.lastStats.textureSwitches, 1);
assert.equal(batchRenderer.lastStats.blendStateChanges, 2);
assert.equal(batchRenderer.lastStats.depthMaskChanges, 2);
assert.equal(batchRenderer.lastStats.materialBatchCount, 2);

const multiOpaqueChunkA = new Chunk(5, 0);
const multiOpaqueChunkB = new Chunk(6, 0);
multiOpaqueChunkA.renderState = renderStateForSection(0, { opaqueCount: 6 });
multiOpaqueChunkB.renderState = renderStateForSection(0, { opaqueCount: 6 });
const multiOpaqueSections = new Map([
  [multiOpaqueChunkA, [0]],
  [multiOpaqueChunkB, [0]],
]);
assert.equal(Renderer.prototype.drawTerrainMaterialBatch.call(batchRenderer, {
  chunks: [multiOpaqueChunkA, multiOpaqueChunkB],
  visibleChunkSections: multiOpaqueSections,
  pass: "opaque",
  blend: false,
}), 2);
assert.equal(batchRenderer.lastStats.shaderProgramSwitches, 1);
assert.equal(batchRenderer.lastStats.textureSwitches, 1);
assert.equal(batchRenderer.lastStats.materialBatchCount, 3);
assert.equal(batchRenderer.lastStats.terrainOpaqueMaterialBatches, 2);
assert.equal(batchRenderer.lastStats.terrainOpaqueDrawCalls, 3);
assert.equal(batchRenderer.lastStats.terrainOpaqueVertices, 15);

const transparentNearChunk = new Chunk(0, 0);
const transparentFarChunk = new Chunk(4, 0);
const transparentMiddleChunk = new Chunk(2, 0);
const transparentSortOrder = [transparentNearChunk, transparentFarChunk, transparentMiddleChunk];
transparentSortOrder.sort((a, b) => compareTransparentTerrainChunks(a, b, [0, 64, 0]));
assert.deepEqual(transparentSortOrder.map((chunk) => chunk.cx), [4, 2, 0]);

const scopedChunks = new Map();
for (const [cx, sy] of [[0, 0], [1, 0], [2, 1], [4, 2]]) {
  const chunk = new Chunk(cx, 0);
  chunk.setLocal(1, sy * 16 + 1, 1, BlockId.STONE);
  scopedChunks.set(`${cx},0`, chunk);
}
for (let cx = 20; cx < 90; cx += 1) {
  scopedChunks.set(`${cx},0`, new Chunk(cx, 0));
}
const scopedWorld = { chunks: scopedChunks };
const narrowScope = getRenderDistanceScope(scopedWorld, [8, 64, 8], 1);
const wideScope = getRenderDistanceScope(scopedWorld, [8, 64, 8], 4);
const reusedScope = { chunks: [new Chunk(99, 99)], chunkCount: 1, sectionCount: 1 };
assert.equal(getRenderDistanceScope(scopedWorld, [8, 64, 8], 1, reusedScope), reusedScope);
assert.equal(narrowScope.chunkCount, 3);
assert.equal(narrowScope.sectionCount, 3);
assert.equal(wideScope.chunkCount, 4);
assert.equal(wideScope.sectionCount, 4);
assert.equal(reusedScope.chunkCount, 3);
assert.equal(reusedScope.sectionCount, 3);
assert.equal(reusedScope.chunks.some((chunk) => chunk.cx === 99), false);
assert.ok(narrowScope.chunkCount < wideScope.chunkCount);
assert.ok(narrowScope.sectionCount < wideScope.sectionCount);
const cachedScope = {
  chunks: [],
  chunkCount: 0,
  sectionCount: 0,
};
const scopedGenerationWorld = {
  chunks: scopedChunks,
  generation: 1,
  getChunkScopeGeneration() {
    return this.generation;
  },
};
const firstCachedScope = getCachedRenderDistanceScope(scopedGenerationWorld, [8, 64, 8], {
  renderDistance: 1,
}, cachedScope);
assert.equal(firstCachedScope, cachedScope);
assert.equal(firstCachedScope.cacheHit, false);
assert.equal(firstCachedScope.scannedChunks, getRenderDistanceScopeOffsets(1).length);
assert.ok(scopedChunks.size > firstCachedScope.scannedChunks);
const secondCachedScope = getCachedRenderDistanceScope(scopedGenerationWorld, [9, 64, 9], {
  renderDistance: 1,
}, cachedScope);
assert.equal(secondCachedScope.cacheHit, true);
assert.equal(secondCachedScope.scannedChunks, 0);
const boundaryCachedScope = getCachedRenderDistanceScope(scopedGenerationWorld, [CHUNK_SIZE + 1, 64, 9], {
  renderDistance: 1,
}, cachedScope);
assert.equal(boundaryCachedScope.cacheHit, false);
assert.equal(boundaryCachedScope.scannedChunks, getRenderDistanceScopeOffsets(1).length);
scopedGenerationWorld.generation += 1;
const invalidatedCachedScope = getCachedRenderDistanceScope(scopedGenerationWorld, [9, 64, 9], {
  renderDistance: 1,
}, cachedScope);
assert.equal(invalidatedCachedScope.cacheHit, false);
assert.equal(invalidatedCachedScope.scannedChunks, getRenderDistanceScopeOffsets(1).length);

const cameraChunk = new Chunk(-1, 0);
const wallChunk = new Chunk(0, 0);
const hiddenChunk = new Chunk(1, 0);
for (let y = 0; y < WORLD_HEIGHT; y += 1) {
  for (let z = 0; z < CHUNK_SIZE; z += 1) {
    for (let x = 0; x < CHUNK_SIZE; x += 1) {
      wallChunk.setLocal(x, y, z, BlockId.STONE);
    }
  }
}
hiddenChunk.setLocal(1, 1, 1, BlockId.STONE);
wallChunk.renderState = renderStateForSection(0, { opaqueCount: 6 });
hiddenChunk.renderState = renderStateForSection(0, { opaqueCount: 6 });
const occlusionVisibleChunks = [wallChunk, hiddenChunk];
const occlusionVisibleSections = new Map([
  [wallChunk, [0]],
  [hiddenChunk, [0]],
]);
const occlusionStats = applyConservativeSectionOcclusion({
  cameraPosition: [-8, 8, 8],
  scopeChunks: [cameraChunk, wallChunk, hiddenChunk],
  visibleChunks: occlusionVisibleChunks,
  visibleChunkSections: occlusionVisibleSections,
});
assert.equal(occlusionStats.culledSections, 1);
assert.equal(occlusionStats.culledChunks, 1);
assert.deepEqual(occlusionVisibleChunks, [wallChunk]);
assert.deepEqual(occlusionVisibleSections.get(wallChunk), [0]);
assert.equal(occlusionVisibleSections.has(hiddenChunk), false);

const openTargetChunk = new Chunk(0, 1);
openTargetChunk.setLocal(1, 1, 1, BlockId.STONE);
openTargetChunk.renderState = renderStateForSection(0, { opaqueCount: 6 });
const openVisibleChunks = [openTargetChunk];
const openVisibleSections = new Map([[openTargetChunk, [0]]]);
const openStats = applyConservativeSectionOcclusion({
  cameraPosition: [-8, 8, 24],
  scopeChunks: [new Chunk(-1, 1), openTargetChunk],
  visibleChunks: openVisibleChunks,
  visibleChunkSections: openVisibleSections,
});
assert.equal(openStats.culledSections, 0);
assert.deepEqual(openVisibleChunks, [openTargetChunk]);

const transparentHiddenChunk = new Chunk(1, 1);
transparentHiddenChunk.setLocal(1, 1, 1, BlockId.GLASS);
transparentHiddenChunk.renderState = renderStateForSection(0, { transparentCount: 6 });
const transparentVisibleChunks = [transparentHiddenChunk];
const transparentVisibleSections = new Map([[transparentHiddenChunk, [0]]]);
const transparentStats = applyConservativeSectionOcclusion({
  cameraPosition: [-8, 8, 24],
  scopeChunks: [new Chunk(-1, 1), wallChunk, transparentHiddenChunk],
  visibleChunks: transparentVisibleChunks,
  visibleChunkSections: transparentVisibleSections,
});
assert.equal(transparentStats.culledSections, 0);
assert.deepEqual(transparentVisibleSections.get(transparentHiddenChunk), [0]);

assert.deepEqual(computeCanvasBackingSize({
  cssWidth: 960,
  cssHeight: 540,
  devicePixelRatio: 2,
  pixelRatioCap: 1,
}), {
  cssWidth: 960,
  cssHeight: 540,
  backingWidth: 960,
  backingHeight: 540,
  pixelRatio: 1,
  pixelRatioCap: 1,
  canvasPixels: 518400,
});
assert.deepEqual(computeCanvasBackingSize({
  cssWidth: 960,
  cssHeight: 540,
  devicePixelRatio: 2,
  pixelRatioCap: 2,
}), {
  cssWidth: 960,
  cssHeight: 540,
  backingWidth: 1920,
  backingHeight: 1080,
  pixelRatio: 2,
  pixelRatioCap: 2,
  canvasPixels: 2073600,
});

const lowPresetSize = computeCanvasBackingSize({
  cssWidth: 960,
  cssHeight: 540,
  devicePixelRatio: 2,
  pixelRatioCap: GRAPHICS_PRESETS.low.pixelRatioCap,
});
const mediumPresetSize = computeCanvasBackingSize({
  cssWidth: 960,
  cssHeight: 540,
  devicePixelRatio: 2,
  pixelRatioCap: GRAPHICS_PRESETS.medium.pixelRatioCap,
});
const highPresetSize = computeCanvasBackingSize({
  cssWidth: 960,
  cssHeight: 540,
  devicePixelRatio: 2,
  pixelRatioCap: GRAPHICS_PRESETS.high.pixelRatioCap,
});
const ultraPresetSize = computeCanvasBackingSize({
  cssWidth: 960,
  cssHeight: 540,
  devicePixelRatio: 2,
  pixelRatioCap: GRAPHICS_PRESETS.ultra.pixelRatioCap,
});
assert.ok(lowPresetSize.canvasPixels < mediumPresetSize.canvasPixels);
assert.ok(mediumPresetSize.canvasPixels <= highPresetSize.canvasPixels);
assert.ok(highPresetSize.canvasPixels <= ultraPresetSize.canvasPixels);
assert.ok(GRAPHICS_PRESETS.low.pixelRatioCap < GRAPHICS_PRESETS.medium.pixelRatioCap);
assert.ok(GRAPHICS_PRESETS.low.pixelRatioCap < GRAPHICS_PRESETS.high.pixelRatioCap);
assert.ok(GRAPHICS_PRESETS.high.pixelRatioCap < GRAPHICS_PRESETS.ultra.pixelRatioCap);

assert.deepEqual(
  computeCanvasBackingSize({
    cssWidth: 960.2,
    cssHeight: 539.8,
    devicePixelRatio: 1.25,
    pixelRatioCap: Number.POSITIVE_INFINITY,
  }),
  computeCanvasBackingSize({
    cssWidth: 960.2,
    cssHeight: 539.8,
    devicePixelRatio: 1.25,
    pixelRatioCap: Number.POSITIVE_INFINITY,
  }),
);
assert.deepEqual(
  computeCanvasBackingSize({
    cssWidth: 960.2,
    cssHeight: 539.8,
    devicePixelRatio: 1.25,
    pixelRatioCap: Number.POSITIVE_INFINITY,
  }),
  computeCanvasBackingSize({
    cssWidth: 960.49,
    cssHeight: 540.49,
    devicePixelRatio: 1.25,
    pixelRatioCap: Number.POSITIVE_INFINITY,
  }),
);

console.log("frustum tests ok");

function naiveVisibleSectionYs(chunk, planes) {
  const out = [];
  const minX = chunk.cx * CHUNK_SIZE;
  const minZ = chunk.cz * CHUNK_SIZE;
  const maxX = minX + CHUNK_SIZE;
  const maxZ = minZ + CHUNK_SIZE;
  chunk.forEachAllocatedSection((section, sy) => {
    if (!section || section.nonAirCount <= 0) return;
    const minY = sy * CHUNK_SECTION_SIZE;
    const maxY = minY + CHUNK_SECTION_SIZE;
    if (aabbIntersectsFrustum(planes, minX, minY, minZ, maxX, maxY, maxZ)) {
      out.push(sy);
    }
  });
  return out;
}

function countingRenderer() {
  return {
    drawCalls: 0,
    lastStats: {},
    drawBuffer() {
      this.drawCalls += 1;
      return true;
    },
  };
}

function renderStateForSection(sy, {
  opaqueCount = 0,
  transparentCount = 0,
} = {}) {
  const sections = [];
  sections[sy] = {
    opaque: { buffer: opaqueCount > 0 ? {} : null, count: opaqueCount, naiveVertices: opaqueCount },
    transparent: {
      buffer: transparentCount > 0 ? {} : null,
      count: transparentCount,
      naiveVertices: transparentCount,
    },
  };
  return { sections };
}
