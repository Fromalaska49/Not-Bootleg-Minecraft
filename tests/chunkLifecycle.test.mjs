import assert from "node:assert/strict";
import { CHUNK_SIZE } from "../src/core/config.js";
import {
  ChunkActivityClass,
  ChunkLoadingScope,
  writeChunkActivityHint,
} from "../src/core/chunkPreload.js";
import { canMeshChunk } from "../src/render/renderer.js";
import { BlockId } from "../src/world/blocks.js";
import { Chunk, ChunkLifecycleState, SectionDirtyFlag, SectionDirtyReason } from "../src/world/chunk.js";
import { PassiveMobType } from "../src/world/entities.js";
import {
  CHUNK_WORK_LANE_PRELOAD,
  CHUNK_WORK_LANE_REQUIRED_VISIBLE,
  World,
} from "../src/world/world.js";

function addLightingTestChunk(world, cx, cz) {
  const chunk = new Chunk(cx, cz);
  chunk.setLocal(1, 1, 1, BlockId.STONE);
  chunk.setLifecycleState(ChunkLifecycleState.DECORATED);
  world.chunks.set(`${cx},${cz}`, chunk);
  return chunk;
}

const world = new World(2468);
const initialScopeGeneration = world.getChunkScopeGeneration();

const requested = world.ensureChunksAround([0, 64, 0], 1, 0);
assert.equal(requested.created, 0);
assert.equal(requested.queued, 9);
assert.equal(world.getChunkScopeGeneration(), initialScopeGeneration);
assert.equal(world.getChunkLifecycleStats().queues.generation, 9);
assert.equal(world.getChunkLifecycleStats().states.requested, 9);

const requestBudgetWorld = new World(86420);
const limitedRequests = requestBudgetWorld.ensureChunksAround([0, 64, 0], 1, 0, {
  maxRequests: 2,
});
assert.equal(limitedRequests.created, 0);
assert.equal(limitedRequests.requested, 2);
assert.equal(limitedRequests.queued, 2);
assert.equal(requestBudgetWorld.getChunkLifecycleStats().queues.generation, 2);
const nextLimitedRequests = requestBudgetWorld.ensureChunksAround([0, 64, 0], 1, 0, {
  maxRequests: 2,
});
assert.equal(nextLimitedRequests.requested, 2);
assert.equal(nextLimitedRequests.queued, 4);
assert.equal(requestBudgetWorld.getChunkLifecycleStats().queues.generation, 4);

const requestGateWorld = new World(86421);
const blockedRequests = requestGateWorld.ensureChunksAround([0, 64, 0], 1, 0, {
  canRequestChunk(cx, cz) {
    return cx === 0 && cz === 0;
  },
  maxRequests: 9,
});
assert.equal(blockedRequests.requested, 1);
assert.equal(blockedRequests.queued, 1);
assert.equal(requestGateWorld.getChunkLifecycleStats().queues.generation, 1);

const laneWorld = new World(424242);
assert.equal(laneWorld.requestChunk(2, 0, 0, { lane: CHUNK_WORK_LANE_PRELOAD }), true);
assert.equal(laneWorld.requestChunk(0, 0, 1000, { lane: CHUNK_WORK_LANE_REQUIRED_VISIBLE }), true);
let laneStats = laneWorld.getChunkLifecycleStats();
assert.equal(laneStats.queues.generationPreload, 1);
assert.equal(laneStats.queues.generationRequiredVisible, 1);
const firstLaneRequest = laneWorld.takeGenerationRequests(1)[0];
assert.equal(firstLaneRequest.lane, CHUNK_WORK_LANE_REQUIRED_VISIBLE, "required-visible generation outranks preload");
assert.equal(firstLaneRequest.cx, 0);
assert.equal(firstLaneRequest.cz, 0);
laneWorld.requestChunk(2, 0, -100, { lane: CHUNK_WORK_LANE_REQUIRED_VISIBLE });
assert.equal(
  laneWorld.queuedGenerationChunks.get("2,0").lane,
  CHUNK_WORK_LANE_REQUIRED_VISIBLE,
  "required-visible requests promote existing preload generation requests",
);

const lightingLaneWorld = new World(86421);
const preloadLightChunks = [];
for (let index = 0; index < 40; index += 1) {
  const chunk = addLightingTestChunk(lightingLaneWorld, index + 10, 0);
  preloadLightChunks.push(chunk);
}
const requiredLightChunk = addLightingTestChunk(lightingLaneWorld, 0, 0);
lightingLaneWorld.lightUpdateQueue.length = 0;
lightingLaneWorld.lightUpdateQueueRead = 0;
lightingLaneWorld.queuedLightSections.clear();
lightingLaneWorld.pendingLightSections.clear();
for (const chunk of preloadLightChunks) {
  lightingLaneWorld.enqueueLightSection(chunk.cx, chunk.cz, 0, {
    workLane: CHUNK_WORK_LANE_PRELOAD,
  });
}
lightingLaneWorld.enqueueLightSection(requiredLightChunk.cx, requiredLightChunk.cz, 0, {
  workLane: CHUNK_WORK_LANE_REQUIRED_VISIBLE,
});
assert.equal(lightingLaneWorld.processLightingQueue(1, { priorityPosition: [0, 64, 0] }), 1);
let laneLightStats = lightingLaneWorld.getLightStats({ includeExpensive: false });
assert.equal(laneLightStats.processedRequiredVisible, 1, "required-visible section lighting outranks queued preload sections");
assert.equal(laneLightStats.processedPreload, 0);

const localLightLaneWorld = new World(86422);
addLightingTestChunk(localLightLaneWorld, 0, 0);
addLightingTestChunk(localLightLaneWorld, 1, 0);
localLightLaneWorld.lightUpdateQueue.length = 0;
localLightLaneWorld.lightUpdateQueueRead = 0;
localLightLaneWorld.queuedLightSections.clear();
localLightLaneWorld.pendingLightSections.clear();
localLightLaneWorld.enqueueBlockLightIncrease(CHUNK_SIZE + 1, 1, 1, {
  workLane: CHUNK_WORK_LANE_PRELOAD,
});
localLightLaneWorld.enqueueBlockLightIncrease(1, 1, 1, {
  workLane: CHUNK_WORK_LANE_REQUIRED_VISIBLE,
});
assert.equal(localLightLaneWorld.processLightingQueue(1), 1);
laneLightStats = localLightLaneWorld.getLightStats({ includeExpensive: false });
assert.equal(laneLightStats.processedRequiredVisible, 1, "required-visible local lighting outranks preload local nodes");
assert.equal(laneLightStats.processedPreload, 0);

const skyColumnLaneWorld = new World(86423);
addLightingTestChunk(skyColumnLaneWorld, 0, 0);
skyColumnLaneWorld.lightUpdateQueue.length = 0;
skyColumnLaneWorld.lightUpdateQueueRead = 0;
skyColumnLaneWorld.queuedLightSections.clear();
skyColumnLaneWorld.pendingLightSections.clear();
skyColumnLaneWorld.enqueueSkyLightColumn(1, 1, 2, {
  workLane: CHUNK_WORK_LANE_PRELOAD,
});
assert.equal(skyColumnLaneWorld.processLightingQueue(1), 1);
const continuedSkyColumn = skyColumnLaneWorld.skyLightColumnQueue
  .slice(skyColumnLaneWorld.skyLightColumnQueueRead)
  .find((entry) => entry.x === 1 && entry.z === 1 && entry.y === 1);
assert.equal(
  continuedSkyColumn?.workLane,
  CHUNK_WORK_LANE_PRELOAD,
  "sky-light column continuations preserve their preload lane",
);

const generated = world.ensureChunksAround([0, 64, 0], 1, 2, {
  priorityDirection: [1, 0, 0],
});
assert.equal(generated.created, 2);
assert.equal(world.chunks.size, 2);
assert.equal(world.getChunkScopeGeneration(), initialScopeGeneration + 2);
assert.equal(world.getChunkLifecycleStats().processed.generationProcessed, 2);

let stats = world.getChunkLifecycleStats();
assert.equal(stats.queues.generation, 7);
assert.equal(stats.queues.decoration, 2);
assert.equal(stats.queues.lighting, 0);
assert.equal(stats.states.generated, 2);

for (const chunk of world.chunks.values()) {
  assert.equal(chunk.lifecycleState, ChunkLifecycleState.GENERATED);
  assert.equal(canMeshChunk(chunk), false);
}

const decorated = world.processDecorationQueue(Infinity, {
  priorityPosition: [0, 64, 0],
  priorityDirection: [1, 0, 0],
});
assert.equal(decorated, 2);

stats = world.getChunkLifecycleStats();
assert.equal(stats.processed.decorationProcessed, 2);
assert.equal(stats.queues.decoration, 0);
assert.ok(stats.queues.lighting > 0);
assert.equal(stats.states.decorated, 2);

const processedLight = world.processLightingQueue(Infinity, {
  priorityPosition: [0, 64, 0],
  priorityDirection: [1, 0, 0],
});
assert.ok(processedLight > 0);

stats = world.getChunkLifecycleStats();
assert.equal(stats.processed.lightingProcessed, processedLight);
assert.equal(stats.queues.lighting, 0);
assert.equal(stats.queues.meshing, 2);
assert.equal(stats.states.lit, 2);

for (const chunk of world.chunks.values()) {
  assert.equal(canMeshChunk(chunk), true);
  chunk.setLifecycleState(ChunkLifecycleState.MESHED);
  chunk.renderState = { opaque: { count: 0 }, transparent: { count: 0 } };
  chunk.dirty = false;
  assert.equal(canMeshChunk(chunk), false);
}

const pendingPropagationRenderWorld = new World(97532);
const pendingPropagationRenderChunk = new Chunk(0, 0);
pendingPropagationRenderChunk.setLocal(
  1,
  1,
  1,
  BlockId.GLASS,
  undefined,
  SectionDirtyFlag.RENDER,
  SectionDirtyReason.LOAD,
);
pendingPropagationRenderChunk.setLifecycleState(ChunkLifecycleState.DECORATED);
pendingPropagationRenderWorld.chunks.set("0,0", pendingPropagationRenderChunk);
assert.equal(pendingPropagationRenderWorld.enqueueLightSection(0, 0, 0), true);
assert.equal(pendingPropagationRenderWorld.processLightingQueue(1), 1);
assert.ok(
  pendingPropagationRenderWorld.getLightStats({ includeExpensive: false }).queue > 0,
  "local light propagation can remain queued after the section lighting pass",
);
assert.equal(pendingPropagationRenderChunk.lightDirty, false);
assert.equal(pendingPropagationRenderChunk.lifecycleState, ChunkLifecycleState.LIT);
assert.equal(
  canMeshChunk(pendingPropagationRenderChunk, { world: pendingPropagationRenderWorld }),
  true,
  "loaded chunks can mesh once section lighting is seeded even while local propagation continues",
);

const decorationBudgetWorld = new World(97531);
decorationBudgetWorld.ensureChunksAround([0, 64, 0], 1, 2);
assert.equal(decorationBudgetWorld.getChunkLifecycleStats().queues.decoration, 2);
assert.equal(decorationBudgetWorld.processDecorationQueue(1, {
  priorityPosition: [0, 64, 0],
  priorityDirection: [1, 0, 0],
}), 1);
assert.equal(decorationBudgetWorld.getChunkLifecycleStats().processed.decorationBudget, 1);
assert.equal(decorationBudgetWorld.getChunkLifecycleStats().processed.decorationProcessed, 1);
assert.equal(decorationBudgetWorld.getChunkLifecycleStats().queues.decoration, 1);

const sparseLightWorld = new World(8642);
const sparseLightChunk = sparseLightWorld.ensureChunk(0, 0);
sparseLightWorld.processLightingQueue(Infinity);
sparseLightChunk.setLifecycleState(ChunkLifecycleState.MESHED);
sparseLightChunk.renderState = { opaque: { count: 0 }, transparent: { count: 0 } };
sparseLightChunk.dirty = false;
const emptySectionY = sparseLightChunk.sections.findIndex((section, sy) => sy > 8 && !section);
assert.ok(emptySectionY >= 0);
assert.equal(sparseLightWorld.enqueueLightSection(0, 0, emptySectionY), false);
assert.equal(sparseLightChunk.lightDirty, false);
assert.equal(canMeshChunk(sparseLightChunk), false);

const prunedRenderChunk = new Chunk(0, 0);
prunedRenderChunk.setLocal(1, 250, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
prunedRenderChunk.setLifecycleState(ChunkLifecycleState.LIT);
prunedRenderChunk.renderState = {
  sections: [],
  opaque: { count: 6 },
  transparent: { count: 0 },
};
prunedRenderChunk.renderState.sections[15] = {
  opaque: { count: 6 },
  transparent: { count: 0 },
};
prunedRenderChunk.dirty = false;
assert.equal(prunedRenderChunk.setLocal(1, 250, 1, BlockId.AIR, undefined, SectionDirtyFlag.RENDER), true);
assert.equal(prunedRenderChunk.getSection(15), null);
assert.deepEqual(prunedRenderChunk.getDirtySectionYs(SectionDirtyFlag.RENDER), [15]);
assert.equal(canMeshChunk(prunedRenderChunk), true);
prunedRenderChunk.clearSectionDirty(15, SectionDirtyFlag.RENDER);
assert.deepEqual(prunedRenderChunk.getDirtySectionYs(SectionDirtyFlag.RENDER), []);

const priorityWorld = new World(1357);
priorityWorld.ensureChunksAround([0, 64, 0], 1, 0, {
  priorityDirection: [-1, 0, 0],
});
priorityWorld.ensureChunk(0, 0);
priorityWorld.ensureChunksAround([0, 64, 0], 1, 1, {
  priorityDirection: [1, 0, 0],
});
assert.ok(priorityWorld.getChunk(1, 0), "current visible direction should reprioritize queued generation");
assert.equal(priorityWorld.getChunk(-1, 0), null);

const saveWorld = new World(9753);
const saveChunk = saveWorld.ensureChunk(0, 0);
saveWorld.dirtyChunkSectionKeys.clear();
saveChunk.markSectionDirty(0, SectionDirtyFlag.SAVE);
assert.equal(saveWorld.getChunkLifecycleStats().queues.saving, 1);
const saveRecords = saveWorld.serializeDirtyChunkSectionRecords({ worldId: "test", maxRecords: 1 });
assert.equal(saveRecords.length, 1);
assert.equal(saveWorld.getChunkLifecycleStats().queues.saving, 0);
assert.equal(saveWorld.getChunkLifecycleStats().queues.savingInFlight, 1);
saveWorld.markChunkSectionRecordsSaved(saveRecords);
assert.equal(saveWorld.getChunkLifecycleStats().queues.saving, 0);
assert.equal(saveWorld.getChunkLifecycleStats().queues.savingInFlight, 0);

const savePriorityWorld = new World(97531);
assert.equal(savePriorityWorld.setBlock(1, 20, 1, BlockId.TORCH, 1), true);
assert.equal(savePriorityWorld.setBlock(CHUNK_SIZE * 2 + 1, 20, 1, BlockId.TORCH, 1), true);
const prioritySaveRecords = savePriorityWorld.serializeDirtyChunkSectionRecords({
  worldId: "priority-save",
  maxRecords: 1,
  priorityChunkKeys: new Set(["2,0"]),
});
assert.equal(prioritySaveRecords.length, 1);
assert.equal(prioritySaveRecords[0].cx, 2);
assert.equal(prioritySaveRecords[0]._retainedCleanupPriority, true);

const unloadWorld = new World(7531);
const unloadChunk = unloadWorld.ensureChunk(0, 0);
unloadChunk.getRenderableSectionCache();
const unloadScopeGeneration = unloadWorld.getChunkScopeGeneration();
const stateBeforeUnload = unloadChunk.lifecycleState;
assert.equal(unloadWorld.pruneChunksAround([160, 64, 0], 0), 0);
assert.equal(unloadChunk.renderableSectionCacheDirty, true);
assert.equal(unloadChunk.renderableSectionCacheDirtyReason, "chunk-unload");
assert.equal(unloadWorld.getChunkScopeGeneration(), unloadScopeGeneration);
assert.equal(unloadWorld.getChunk(0, 0), unloadChunk);
assert.equal(unloadWorld.getChunkLifecycleStats().states.unloading, 1);
assert.equal(unloadWorld.getUnloadStats().processed, 1);
assert.equal(unloadWorld.getUnloadStats().marked, 1);
unloadWorld.pruneChunksAround([0, 64, 0], 0);
assert.equal(unloadChunk.lifecycleState, stateBeforeUnload);
assert.equal(unloadWorld.pruneChunksAround([160, 64, 0], 0), 0);
assert.equal(unloadWorld.pruneChunksAround([160, 64, 0], 0), 1);
assert.equal(unloadWorld.getChunkScopeGeneration(), unloadScopeGeneration + 1);
assert.equal(unloadWorld.getChunkLifecycleStats().processed.unloadRemoved, 1);
assert.equal(unloadWorld.getChunk(0, 0), null);

const unloadBudgetWorld = new World(86431);
unloadBudgetWorld.ensureChunk(0, 0);
unloadBudgetWorld.ensureChunk(1, 0);
assert.equal(unloadBudgetWorld.pruneChunksAround([160, 64, 0], 0, null, { maxUnloads: 1 }), 0);
assert.equal(unloadBudgetWorld.getUnloadStats().processed, 1);
assert.equal(unloadBudgetWorld.getChunkLifecycleStats().queues.unloading, 1);

const retainedPriorityWorld = new World(86432);
const outsideUnloadChunk = retainedPriorityWorld.ensureChunk(20, 0);
const retainedAlreadyUnloadingChunk = retainedPriorityWorld.ensureChunk(2, 0);
retainedAlreadyUnloadingChunk.lifecycleStateBeforeUnload = ChunkLifecycleState.LIT;
retainedAlreadyUnloadingChunk.setLifecycleState(ChunkLifecycleState.UNLOADING);
const retainedPriorityInfo = (chunk) => (
  chunk.cx === 2 ? { estimatedBytes: 1, distance: 2 } : null
);
assert.equal(retainedPriorityWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 1,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedPriorityInfo,
  frame: 30,
}), 1);
let retainedPriorityStats = retainedPriorityWorld.getUnloadStats();
assert.equal(retainedPriorityStats.retainedEvictionRemoved, 1);
assert.equal(retainedPriorityStats.retainedEvictionBlockedReason, "none");
assert.equal(retainedPriorityStats.retainedEvictionBlockedReasonCode, 0);
assert.equal(retainedPriorityWorld.getChunk(2, 0), null);
assert.equal(retainedPriorityWorld.getChunk(20, 0), outsideUnloadChunk);
assert.notEqual(outsideUnloadChunk.lifecycleState, ChunkLifecycleState.UNLOADING);

const retainedFinalDisposeWorld = new World(864322);
const retainedFinalDisposeChunk = retainedFinalDisposeWorld.ensureChunk(2, 0);
retainedFinalDisposeChunk.lifecycleStateBeforeUnload = ChunkLifecycleState.LIT;
retainedFinalDisposeChunk.setLifecycleState(ChunkLifecycleState.UNLOADING);
retainedFinalDisposeChunk.renderState = { sections: [], opaque: { count: 1 }, transparent: { count: 0 } };
retainedFinalDisposeChunk.meshQueued = true;
const retainedFinalDisposals = [];
assert.equal(retainedFinalDisposeWorld.pruneChunksAround([0, 64, 0], 8, (chunk, context = {}) => {
  retainedFinalDisposals.push(`${chunk.cx},${chunk.cz}:${context.cause ?? "none"}`);
  chunk.renderState = null;
  chunk.meshQueued = false;
}, {
  maxUnloads: 1,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedPriorityInfo,
  releaseRetainedResources: false,
  frame: 32,
}), 1);
assert.deepEqual(retainedFinalDisposals, ["2,0:retained-eviction"]);
assert.equal(retainedFinalDisposeWorld.getChunk(2, 0), null);

const retainedProtectedOnlyWorld = new World(864321);
for (const cx of [2, 3]) {
  const chunk = retainedProtectedOnlyWorld.ensureChunk(cx, 0);
  chunk.workLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
}
const retainedProtectedOnlyInfo = (chunk) => (
  chunk.cx >= 2 ? { estimatedBytes: 1, distance: chunk.cx } : null
);
assert.equal(retainedProtectedOnlyWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 4,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedProtectedOnlyInfo,
  shouldProtectChunk: (chunk) => chunk.workLane === CHUNK_WORK_LANE_REQUIRED_VISIBLE
    ? { protected: true, requiredVisible: true }
    : false,
  frame: 31,
}), 0);
retainedPriorityStats = retainedProtectedOnlyWorld.getUnloadStats();
assert.equal(retainedPriorityStats.retainedEvictionProtected, 2);
assert.equal(retainedPriorityStats.retainedEvictionBlockedReason, "all-protected");
assert.equal(retainedPriorityStats.retainedEvictionBlockedReasonCode, 12);
assert.equal(retainedPriorityStats.retainedEvictionBlockedCount, 2);
assert.notEqual(retainedProtectedOnlyWorld.getChunk(2, 0).lifecycleState, ChunkLifecycleState.UNLOADING);
assert.notEqual(retainedProtectedOnlyWorld.getChunk(3, 0).lifecycleState, ChunkLifecycleState.UNLOADING);

const retainedSavePriorityWorld = new World(864323);
const retainedSavePriorityChunk = retainedSavePriorityWorld.ensureChunk(2, 0);
retainedSavePriorityChunk.setLocal(1, 250, 1, BlockId.STONE);
const retainedSavePriorityInfo = (chunk) => (
  chunk.cx === 2 ? { estimatedBytes: 1, distance: 2 } : null
);
assert.equal(retainedSavePriorityWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 2,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedSavePriorityInfo,
  frame: 32,
}), 0);
let retainedSaveStats = retainedSavePriorityWorld.getUnloadStats();
assert.equal(retainedSaveStats.retainedEvictionProtected, 1);
assert.equal(retainedSaveStats.retainedCleanupSavePriorityChunks, 1);
assert.equal(retainedSaveStats.retainedCleanupSavePriorityRecords, 1);
assert.deepEqual([...retainedSavePriorityWorld.getRetainedCleanupSavePriorityChunkKeys()], ["2,0"]);
const retainedCleanupRecords = retainedSavePriorityWorld.serializeDirtyChunkSectionRecords({
  worldId: "retained-cleanup-save",
  maxRecords: 1,
  priorityChunkKeys: retainedSavePriorityWorld.getRetainedCleanupSavePriorityChunkKeys(),
});
assert.equal(retainedCleanupRecords.length, 1);
assert.equal(retainedCleanupRecords[0].cx, 2);
assert.equal(retainedSavePriorityWorld.getSaveStats().retainedCleanupSerializedRecords, 1);
retainedSavePriorityWorld.markChunkSectionRecordsSaved(retainedCleanupRecords);
let retainedCleanupSaveStats = retainedSavePriorityWorld.getSaveStats();
assert.equal(retainedCleanupSaveStats.retainedCleanupAcknowledgedRecords, 1);
assert.equal(retainedCleanupSaveStats.retainedCleanupAcknowledgedChunks, 1);
assert.equal(retainedCleanupSaveStats.retainedCleanupEvictableChunks, 1);
assert.equal(retainedSavePriorityWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 1,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedSavePriorityInfo,
  frame: 33,
}), 0);
retainedSaveStats = retainedSavePriorityWorld.getUnloadStats();
assert.equal(retainedSaveStats.retainedEvictionMarked, 1);
assert.equal(retainedSavePriorityChunk.lifecycleState, ChunkLifecycleState.UNLOADING);
assert.equal(retainedSavePriorityWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 1,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedSavePriorityInfo,
  frame: 34,
}), 1);
retainedSaveStats = retainedSavePriorityWorld.getUnloadStats();
assert.equal(retainedSaveStats.retainedEvictionRemoved, 1);
assert.equal(retainedSavePriorityWorld.getChunk(2, 0), null);

const retainedCacheWorld = new World(86433);
const retainedGpuChunk = retainedCacheWorld.ensureChunk(2, 0);
writeChunkActivityHint(retainedGpuChunk, ChunkActivityClass.HARD, {
  loadingScope: ChunkLoadingScope.HARD,
  frame: 9,
  source: "test-demotion",
});
writeChunkActivityHint(retainedGpuChunk, ChunkActivityClass.RETAINED, {
  loadingScope: ChunkLoadingScope.RETAINED,
  frame: 10,
  source: "test-demotion",
});
retainedGpuChunk.renderState = { sections: [], opaque: { count: 6 }, transparent: { count: 0 } };
retainedGpuChunk.meshQueued = true;
const retainedCleanChunkA = retainedCacheWorld.ensureChunk(3, 0);
const retainedCleanChunkB = retainedCacheWorld.ensureChunk(4, 0);
const retainedDirtyChunk = retainedCacheWorld.ensureChunk(5, 0);
for (const chunk of [retainedGpuChunk, retainedCleanChunkA, retainedCleanChunkB]) {
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
}
retainedDirtyChunk.setLocal(1, 250, 1, BlockId.STONE);
const retainedDisposals = [];
const disposeRetainedChunk = (chunk, context = {}) => {
  retainedDisposals.push(`${chunk.cx},${chunk.cz}:${context.cause ?? "none"}`);
  chunk.renderState = null;
  chunk.meshQueued = false;
};
const retainedInfo = (chunk) => (
  Math.abs(chunk.cx) > 1
    ? { estimatedBytes: 1, distance: Math.abs(chunk.cx), useful: chunk.cx === 2 }
    : null
);
assert.equal(retainedCacheWorld.pruneChunksAround([0, 64, 0], 6, disposeRetainedChunk, {
  maxUnloads: 2,
  retainedCountCap: 2,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedInfo,
  releaseRetainedResources: true,
  frame: 10,
}), 0);
let retainedUnloadStats = retainedCacheWorld.getUnloadStats();
assert.equal(retainedUnloadStats.retainedChunks, 4);
assert.equal(retainedUnloadStats.retainedUsefulChunks, 1);
assert.equal(retainedUnloadStats.retainedOverCap, 2);
assert.equal(retainedUnloadStats.retainedResourceReleases, 1);
assert.equal(retainedUnloadStats.retainedEvictionMarked, 2);
assert.equal(retainedUnloadStats.retainedEvictionRemoved, 0);
assert.equal(retainedUnloadStats.retainedEvictionBlockedReason, "unload-second-pass");
assert.equal(retainedUnloadStats.retainedEvictionBlockedReasonCode, 6);
assert.equal(retainedUnloadStats.retainedEvictionBlockedCount, 2);
assert.deepEqual(retainedDisposals, [
  "2,0:demotion",
  "4,0:retained-eviction",
  "3,0:retained-eviction",
]);
assert.equal(retainedGpuChunk.renderState, null);
assert.equal(retainedGpuChunk.meshQueued, false);
assert.equal(retainedCacheWorld.getChunk(4, 0).lifecycleState, ChunkLifecycleState.UNLOADING);
assert.notEqual(retainedDirtyChunk.lifecycleState, ChunkLifecycleState.UNLOADING);
assert.equal(retainedCacheWorld.pruneChunksAround([0, 64, 0], 6, disposeRetainedChunk, {
  maxUnloads: 2,
  retainedCountCap: 2,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedInfo,
  releaseRetainedResources: true,
  frame: 11,
}), 2);
retainedUnloadStats = retainedCacheWorld.getUnloadStats();
assert.equal(retainedUnloadStats.retainedEvictionRemoved, 2);
assert.equal(retainedUnloadStats.retainedEvictionBlockedReason, "none");
assert.equal(retainedCacheWorld.getChunk(3, 0), null);
assert.equal(retainedCacheWorld.getChunk(4, 0), null);
assert.equal(retainedCacheWorld.getChunk(2, 0), retainedGpuChunk);
assert.equal(retainedCacheWorld.getChunk(5, 0), retainedDirtyChunk);
assert.equal(retainedCacheWorld.pruneChunksAround([2 * CHUNK_SIZE, 64, 0], 1, disposeRetainedChunk, {
  maxUnloads: 2,
  retainedCountCap: 2,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedInfo,
  releaseRetainedResources: true,
  frame: 12,
}), 0);
assert.equal(retainedCacheWorld.getChunk(2, 0), retainedGpuChunk, "short backtracking reuses retained CPU chunk data");

const retainedTargetEvictionWorld = new World(86435);
for (const cx of [1, 2, 3, 4]) {
  const chunk = retainedTargetEvictionWorld.ensureChunk(cx, 0);
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
}
const retainedTargetInfo = (chunk) => (
  chunk.cx > 0 ? { estimatedBytes: 1, distance: chunk.cx } : null
);
for (let frame = 0; frame < 8; frame += 1) {
  retainedTargetEvictionWorld.pruneChunksAround([0, 64, 0], 8, null, {
    maxUnloads: 1,
    retainedCountCap: 1,
    retainedMemoryBytesCap: 100,
    getRetainedChunkInfo: retainedTargetInfo,
    frame,
  });
}
assert.equal(retainedTargetEvictionWorld.getChunk(4, 0), null);
assert.equal(retainedTargetEvictionWorld.getChunk(3, 0), null);
assert.equal(retainedTargetEvictionWorld.getChunk(2, 0), null);
assert.notEqual(retainedTargetEvictionWorld.getChunk(1, 0), null);
assert.equal(retainedTargetEvictionWorld.getUnloadStats().retainedOverCap, 0);

const requiredVisibleRetentionWorld = new World(86436);
for (const cx of [1, 2, 5]) {
  const chunk = requiredVisibleRetentionWorld.ensureChunk(cx, 0);
  chunk.workLane = cx === 5 ? CHUNK_WORK_LANE_REQUIRED_VISIBLE : CHUNK_WORK_LANE_PRELOAD;
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
}
const requiredVisibleRetainedChunk = requiredVisibleRetentionWorld.getChunk(5, 0);
assert.equal(requiredVisibleRetentionWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 2,
  retainedCountCap: 1,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedTargetInfo,
  shouldProtectChunk: (chunk) => chunk.workLane === CHUNK_WORK_LANE_REQUIRED_VISIBLE
    ? { protected: true, requiredVisible: true }
    : false,
  frame: 20,
}), 0);
let requiredVisibleRetentionStats = requiredVisibleRetentionWorld.getUnloadStats();
assert.equal(requiredVisibleRetentionStats.retainedProtectedChunks, 1);
assert.equal(requiredVisibleRetentionStats.retainedEvictionProtected, 1);
assert.equal(requiredVisibleRetentionStats.retainedProtectedRequiredVisibleChunks, 1);
assert.equal(requiredVisibleRetentionStats.retainedProtectedPolicyChunks, 0);
assert.notEqual(requiredVisibleRetainedChunk.lifecycleState, ChunkLifecycleState.UNLOADING);
assert.equal(requiredVisibleRetentionWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 2,
  retainedCountCap: 1,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedTargetInfo,
  shouldProtectChunk: (chunk) => chunk.workLane === CHUNK_WORK_LANE_REQUIRED_VISIBLE
    ? { protected: true, requiredVisible: true }
    : false,
  frame: 21,
}), 2);
requiredVisibleRetentionStats = requiredVisibleRetentionWorld.getUnloadStats();
assert.equal(requiredVisibleRetentionStats.retainedChunks, 3);
assert.equal(requiredVisibleRetentionStats.retainedProtectedRequiredVisibleChunks, 1);
assert.equal(requiredVisibleRetentionWorld.getChunk(1, 0), null);
assert.equal(requiredVisibleRetentionWorld.getChunk(2, 0), null);
assert.equal(requiredVisibleRetentionWorld.getChunk(5, 0), requiredVisibleRetainedChunk);
assert.notEqual(requiredVisibleRetainedChunk.lifecycleState, ChunkLifecycleState.UNLOADING);

const retainedRestoreWorld = new World(86434);
const retainedRestoreChunk = retainedRestoreWorld.ensureChunk(3, 0);
retainedRestoreChunk.setLifecycleState(ChunkLifecycleState.LIT);
assert.equal(retainedRestoreWorld.pruneChunksAround([10 * CHUNK_SIZE, 64, 0], 0, null, {
  maxUnloads: 1,
}), 0);
assert.equal(retainedRestoreChunk.lifecycleState, ChunkLifecycleState.UNLOADING);
assert.equal(retainedRestoreWorld.pruneChunksAround([0, 64, 0], 6, null, {
  maxUnloads: 1,
  retainedCountCap: 10,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedInfo,
  frame: 13,
}), 0);
assert.equal(
  retainedRestoreChunk.lifecycleState,
  ChunkLifecycleState.LIT,
  "retained chunks no longer selected for cap eviction are restored from unloading",
);

const unloadBoundaryWorld = new World(86432);
const unloadBoundaryChunk = unloadBoundaryWorld.ensureChunk(0, 0);
const unloadBoundaryNeighbor = unloadBoundaryWorld.ensureChunk(1, 0);
unloadBoundaryChunk.setLocal(15, 250, 1, BlockId.STONE);
unloadBoundaryChunk.clearDirty(SectionDirtyFlag.ALL);
unloadBoundaryChunk.clearDirtySections(SectionDirtyFlag.ALL);
const unloadBoundaryVersion = unloadBoundaryChunk.getSection(15).renderVersion;
assert.equal(unloadBoundaryWorld.pruneChunksAround([0, 64, 0], 0, null, { maxUnloads: 1 }), 0);
assert.equal(unloadBoundaryNeighbor.lifecycleState, ChunkLifecycleState.UNLOADING);
assert.equal(unloadBoundaryChunk.getSection(15).renderDirty, true);
assert.ok(unloadBoundaryChunk.getSection(15).renderVersion > unloadBoundaryVersion);
assert.equal(
  (unloadBoundaryChunk.getSection(15).dirtyReasons & SectionDirtyReason.LOAD) !== 0,
  true,
);
unloadBoundaryChunk.clearDirty(SectionDirtyFlag.ALL);
unloadBoundaryChunk.clearDirtySections(SectionDirtyFlag.ALL);
const restoredBoundaryVersion = unloadBoundaryChunk.getSection(15).renderVersion;
assert.equal(unloadBoundaryWorld.pruneChunksAround([CHUNK_SIZE, 64, 0], 1, null, { maxUnloads: 1 }), 0);
assert.notEqual(unloadBoundaryNeighbor.lifecycleState, ChunkLifecycleState.UNLOADING);
assert.equal(unloadBoundaryChunk.getSection(15).renderDirty, true);
assert.ok(unloadBoundaryChunk.getSection(15).renderVersion > restoredBoundaryVersion);
assert.equal(
  (unloadBoundaryChunk.getSection(15).dirtyReasons & SectionDirtyReason.LOAD) !== 0,
  true,
);

const dirtyUnloadWorld = new World(97531);
dirtyUnloadWorld.ensureChunk(0, 0);
dirtyUnloadWorld.dirtyChunkSectionKeys.clear();
assert.equal(dirtyUnloadWorld.setBlock(1, 250, 1, BlockId.STONE), true);
assert.equal(dirtyUnloadWorld.pruneChunksAround([160, 64, 0], 0), 0);
assert.equal(dirtyUnloadWorld.getUnloadStats().protectedChunks, 1);
assert.notEqual(dirtyUnloadWorld.getChunk(0, 0), null);
const dirtyUnloadRecords = dirtyUnloadWorld.serializeDirtyChunkSectionRecords({ worldId: "test" });
const dirtyUnloadRecord = dirtyUnloadRecords.find((record) => (
  record.cx === 0 && record.cz === 0 && record.sy === 15
));
assert.ok(dirtyUnloadRecord);
assert.equal(dirtyUnloadRecord.blocks[10 * 16 * 16 + 1 * 16 + 1], BlockId.STONE);
dirtyUnloadWorld.getChunk(0, 0).clearDirty(SectionDirtyFlag.SAVE);
dirtyUnloadWorld.getChunk(0, 0).clearDirtySections(SectionDirtyFlag.SAVE);
assert.equal(dirtyUnloadWorld.pruneChunksAround([160, 64, 0], 0), 0);
assert.equal(dirtyUnloadWorld.pruneChunksAround([160, 64, 0], 0), 1);
assert.equal(dirtyUnloadWorld.getChunk(0, 0), null);

const protectedUnloadWorld = new World(97533);
protectedUnloadWorld.ensureChunk(0, 0).clearDirty(SectionDirtyFlag.ALL);
protectedUnloadWorld.getChunk(0, 0).clearDirtySections(SectionDirtyFlag.ALL);
assert.equal(protectedUnloadWorld.pruneChunksAround([160, 64, 0], 0, null, {
  shouldProtectChunk: (chunk) => chunk.cx === 0 && chunk.cz === 0,
}), 0);
assert.equal(protectedUnloadWorld.getUnloadStats().protectedChunks, 1);
assert.notEqual(protectedUnloadWorld.getChunk(0, 0), null);
assert.equal(protectedUnloadWorld.pruneChunksAround([160, 64, 0], 0, null, {
  shouldProtectChunk: () => false,
}), 0);
assert.equal(protectedUnloadWorld.pruneChunksAround([160, 64, 0], 0, null, {
  shouldProtectChunk: () => false,
}), 1);
assert.equal(protectedUnloadWorld.getChunk(0, 0), null);

const entityUnloadWorld = new World(97532);
entityUnloadWorld.ensureChunk(0, 0);
const retainedCow = entityUnloadWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [1.5, 65, 1.5],
});
const retainedTestEntity = entityUnloadWorld.spawnTestLivingEntity({
  position: [2.5, 65, 2.5],
});
entityUnloadWorld.spawnedPassiveMobChunks.add("0,0");
assert.equal(entityUnloadWorld.getEntityStats().total, 2);
assert.equal(entityUnloadWorld.pruneChunksAround([160, 64, 0], 0, null, { maxUnloads: 1 }), 0);
assert.equal(entityUnloadWorld.getEntity(retainedCow.id), retainedCow);
assert.equal(entityUnloadWorld.pruneChunksAround([160, 64, 0], 0, null, { maxUnloads: 1 }), 1);
assert.equal(entityUnloadWorld.getChunk(0, 0), null);
assert.equal(entityUnloadWorld.getEntity(retainedCow.id), null);
assert.equal(entityUnloadWorld.getEntity(retainedTestEntity.id), null);
assert.equal(entityUnloadWorld.getEntityStats().total, 0);
assert.equal(entityUnloadWorld.spawnedPassiveMobChunks.has("0,0"), false);
assert.equal(entityUnloadWorld.getUnloadStats().entitiesRemoved, 2);
assert.equal(entityUnloadWorld.getUnloadStats().entitiesRemovedHardUnload, 2);
assert.equal(entityUnloadWorld.getUnloadStats().entitiesRemovedRetainedEviction, 0);
assert.equal(entityUnloadWorld.getEntityStats().chunkUnloadRemoved, 2);
assert.equal(entityUnloadWorld.getEntityStats().chunkUnloadHardRemoved, 2);
assert.equal(entityUnloadWorld.getEntityStats().chunkUnloadRetainedRemoved, 0);

const retainedEntityEvictionWorld = new World(97533);
const retainedEntityChunk = retainedEntityEvictionWorld.ensureChunk(2, 0);
retainedEntityChunk.clearDirty(SectionDirtyFlag.ALL);
retainedEntityChunk.clearDirtySections(SectionDirtyFlag.ALL);
const retainedEvictionCow = retainedEntityEvictionWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [2 * CHUNK_SIZE + 1.5, 65, 1.5],
});
const retainedEvictionTestEntity = retainedEntityEvictionWorld.spawnTestLivingEntity({
  position: [2 * CHUNK_SIZE + 2.5, 65, 2.5],
});
const retainedEntityInfo = (chunk) => (
  chunk.cx === 2 ? { estimatedBytes: 1, distance: 2, useful: true } : null
);
assert.equal(retainedEntityEvictionWorld.getEntityStats().total, 2);
assert.equal(retainedEntityEvictionWorld.getEntityStats().inactive, 2);
assert.equal(retainedEntityEvictionWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 1,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedEntityInfo,
  frame: 30,
}), 0);
assert.equal(retainedEntityEvictionWorld.getEntity(retainedEvictionCow.id), retainedEvictionCow);
assert.equal(retainedEntityEvictionWorld.getUnloadStats().retainedEvictionMarked, 1);
assert.equal(retainedEntityEvictionWorld.getUnloadStats().entitiesRemoved, 0);
assert.equal(retainedEntityEvictionWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 1,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: retainedEntityInfo,
  frame: 31,
}), 1);
assert.equal(retainedEntityEvictionWorld.getChunk(2, 0), null);
assert.equal(retainedEntityEvictionWorld.getEntity(retainedEvictionCow.id), null);
assert.equal(retainedEntityEvictionWorld.getEntity(retainedEvictionTestEntity.id), null);
assert.equal(retainedEntityEvictionWorld.getEntityStats().total, 0);
assert.equal(retainedEntityEvictionWorld.getEntityStats().inactive, 0);
assert.equal(retainedEntityEvictionWorld.getUnloadStats().entitiesRemoved, 2);
assert.equal(retainedEntityEvictionWorld.getUnloadStats().entitiesRemovedHardUnload, 0);
assert.equal(retainedEntityEvictionWorld.getUnloadStats().entitiesRemovedRetainedEviction, 2);
assert.equal(retainedEntityEvictionWorld.getEntityStats().chunkUnloadRetainedRemoved, 2);

const requiredVisibleEntityRetentionWorld = new World(97534);
const requiredVisibleEntityChunk = requiredVisibleEntityRetentionWorld.ensureChunk(5, 0);
const optionalRetainedEntityChunk = requiredVisibleEntityRetentionWorld.ensureChunk(6, 0);
for (const chunk of [requiredVisibleEntityChunk, optionalRetainedEntityChunk]) {
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
}
requiredVisibleEntityChunk.workLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
optionalRetainedEntityChunk.workLane = CHUNK_WORK_LANE_PRELOAD;
const requiredVisibleCow = requiredVisibleEntityRetentionWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [5 * CHUNK_SIZE + 1.5, 65, 1.5],
});
const optionalRetainedCow = requiredVisibleEntityRetentionWorld.spawnPassiveMob(PassiveMobType.COW, {
  position: [6 * CHUNK_SIZE + 1.5, 65, 1.5],
});
const requiredVisibleEntityInfo = (chunk) => (
  chunk.cx === 5 || chunk.cx === 6 ? { estimatedBytes: 1, distance: chunk.cx } : null
);
const protectRequiredVisibleEntityChunk = (chunk) => (
  chunk.workLane === CHUNK_WORK_LANE_REQUIRED_VISIBLE
    ? { protected: true, requiredVisible: true }
    : false
);
assert.equal(requiredVisibleEntityRetentionWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 2,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: requiredVisibleEntityInfo,
  shouldProtectChunk: protectRequiredVisibleEntityChunk,
  frame: 40,
}), 0);
assert.equal(requiredVisibleEntityRetentionWorld.pruneChunksAround([0, 64, 0], 8, null, {
  maxUnloads: 2,
  retainedCountCap: 0,
  retainedMemoryBytesCap: 100,
  getRetainedChunkInfo: requiredVisibleEntityInfo,
  shouldProtectChunk: protectRequiredVisibleEntityChunk,
  frame: 41,
}), 1);
assert.equal(requiredVisibleEntityRetentionWorld.getEntity(requiredVisibleCow.id), requiredVisibleCow);
assert.equal(requiredVisibleEntityRetentionWorld.getChunk(5, 0), requiredVisibleEntityChunk);
assert.equal(requiredVisibleEntityRetentionWorld.getEntity(optionalRetainedCow.id), null);
assert.equal(requiredVisibleEntityRetentionWorld.getChunk(6, 0), null);
assert.equal(requiredVisibleEntityRetentionWorld.getEntityStats().total, 1);
assert.equal(requiredVisibleEntityRetentionWorld.getUnloadStats().retainedProtectedRequiredVisibleChunks, 1);
assert.equal(requiredVisibleEntityRetentionWorld.getUnloadStats().entitiesRemovedRetainedEviction, 1);

const noSyncEditWorld = new World(86420);
assert.equal(noSyncEditWorld.setBlock(1, 250, 1, BlockId.STONE, undefined, {
  allowChunkGeneration: false,
}), false);
assert.equal(noSyncEditWorld.getChunk(0, 0), null);
noSyncEditWorld.ensureChunk(0, 0);
assert.equal(noSyncEditWorld.setBlock(1, 250, 1, BlockId.STONE, undefined, {
  allowChunkGeneration: false,
}), true);

const dirtySectionWorld = new World(112233);
const dirtySectionChunk = dirtySectionWorld.ensureChunk(0, 0);
dirtySectionWorld.ensureChunk(1, 0);
dirtySectionChunk.setLocal(1, 250, 1, BlockId.STONE);
dirtySectionChunk.dirty = false;
const meshVersionBeforeLocalEdits = dirtySectionChunk.meshVersion;
assert.equal(dirtySectionChunk.setLocal(2, 250, 1, BlockId.STONE), true);
assert.equal(dirtySectionChunk.setLocal(3, 250, 1, BlockId.STONE), true);
assert.equal(dirtySectionChunk.getDirtySectionYs(SectionDirtyFlag.RENDER).length, 1);
assert.equal(dirtySectionChunk.meshVersion, meshVersionBeforeLocalEdits + 1);
assert.equal(
  (dirtySectionChunk.getSection(15).dirtyReasons & SectionDirtyReason.BLOCK_EDIT) !== 0,
  true,
);
dirtySectionChunk.getSection(15).markDirty(
  SectionDirtyFlag.SAVE,
  SectionDirtyReason.SAVE,
);
dirtySectionChunk.clearSectionDirty(15, SectionDirtyFlag.RENDER);
assert.equal(dirtySectionChunk.getSection(15).renderDirty, false);
assert.equal(dirtySectionChunk.getSection(15).saveDirty, true);
assert.equal(
  (dirtySectionChunk.getSection(15).dirtyReasons & SectionDirtyReason.SAVE) !== 0,
  true,
);

dirtySectionChunk.dirty = false;
const neighborChunk = dirtySectionWorld.getChunk(1, 0);
neighborChunk.setLocal(0, 1, 1, BlockId.STONE);
neighborChunk.dirty = false;
dirtySectionWorld.markDirtyAround(15, 15, 1);
assert.deepEqual(dirtySectionChunk.getDirtySectionYs(SectionDirtyFlag.RENDER), [0, 1]);
assert.deepEqual(neighborChunk.getDirtySectionYs(SectionDirtyFlag.RENDER), [0, 1]);
assert.equal(
  (neighborChunk.getSection(0).dirtyReasons & SectionDirtyReason.NEIGHBOR_X) !== 0,
  true,
);
const dirtyStats = dirtySectionWorld.getChunkLifecycleStats();
assert.equal(dirtyStats.dirtySections.render, 4);
assert.equal(dirtyStats.dirtyReasons.block, 2);
assert.equal(dirtyStats.dirtyReasons.neighborX, 1);
assert.equal(dirtyStats.dirtyReasons.neighborY, 2);

console.log("chunk lifecycle tests ok");
