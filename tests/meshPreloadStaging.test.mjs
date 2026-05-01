import assert from "node:assert/strict";
import {
  ChunkActivityClass,
  ChunkLoadingScope,
  writeChunkActivityHint,
} from "../src/core/chunkPreload.js";
import { meshChunkMessage } from "../src/render/chunkMeshingWorker.js";
import { Renderer, collectPreloadMeshableChunks } from "../src/render/renderer.js";
import { BlockId } from "../src/world/blocks.js";
import { ChunkLifecycleState, SectionDirtyFlag } from "../src/world/chunk.js";
import { isChunkTerrainDrawable } from "../src/world/terrainDrawable.js";
import { World } from "../src/world/world.js";

{
  const { world, chunk } = createMeshableChunk(991001);
  const renderer = createPreloadRenderer();
  writeChunkActivityHint(chunk, ChunkActivityClass.PRELOAD, {
    loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
    frame: 0,
    source: "test-preload-build-pause",
  });
  const out = [];

  collectPreloadMeshableChunks(renderer, world, {
    preloadMeshCandidates: [chunk],
    allowPreloadMeshBuild: false,
  }, out);
  assert.equal(out.length, 0, "paused preload mesh builds do not produce worker candidates");

  collectPreloadMeshableChunks(renderer, world, {
    preloadMeshCandidates: [chunk],
    allowPreloadMeshBuild: true,
  }, out);
  assert.equal(out.length, 1, "preload mesh candidates return when the build gate is active");
}

{
  const { world, chunk, sy } = createMeshableChunk();
  const renderer = createPreloadRenderer();

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
    }),
    true,
  );
  const posted = renderer.meshWorker.messages.shift();
  assert.ok(posted, "preload mesh work is queued when worker capacity is available");

  const result = meshChunkMessage(posted.message).message;
  const expectedSectionYs = result.sectionYs.slice();
  const expectedSectionCount = expectedSectionYs.length;
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
  const deferredStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });

  assert.equal(deferredStats.sections, 0, "background preload mesh is not uploaded immediately");
  assert.equal(deferredStats.preloadUploadDeferredSections, expectedSectionCount);
  assert.equal(renderer.preloadMeshResults.size, 1);
  assert.equal(isChunkTerrainDrawable(chunk), false, "upload-deferred preload is not drawable");
  assert.equal(chunk.meshQueued, true, "queued state remains while CPU mesh waits for eligibility");
  assert.equal(renderer.meshJobs.get("0,0").workerEntry, null, "upload-deferred preload frees its worker slot");
  assert.equal(Renderer.prototype.hasPendingMeshUploadForChunk.call(renderer, 0, 0), true);

  const staged = renderer.preloadMeshResults.get("0,0");
  assert.equal(staged.state, "upload-deferred");
  assert.deepEqual(staged.metadata.sectionMask, expectedSectionYs);
  assert.ok(staged.metadata.sectionMask.includes(sy));
  assert.equal(staged.metadata.chunkVersion, result.meshVersion);
  assert.equal(staged.metadata.lightingVersion, result.snapshotVersion);
  assert.ok(Array.isArray(staged.metadata.neighborVersions));
  assert.equal(staged.metadata.passMetadata.totalSections, expectedSectionCount);
  assert.equal(staged.metadata.materialMetadata.workLane, "preload");
  assert.equal(staged.metadata.materialMetadata.requestedWorkLane, "preload");

  writeChunkActivityHint(chunk, ChunkActivityClass.HARD, {
    loadingScope: ChunkLoadingScope.HARD,
    frame: 1,
    source: "test-preload-promotion",
  });
  renderer.renderDistanceScope.chunks.push(chunk);
  const uploadStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });

  assert.equal(uploadStats.sections, expectedSectionCount, "staged preload uploads once the chunk enters hard render scope");
  assert.equal(uploadStats.requiredVisibleSections, expectedSectionCount);
  assert.equal(uploadStats.preloadSections, expectedSectionCount);
  assert.equal(uploadStats.preloadRequiredVisibleSections, 0, "valid preload promotion does not warn as required-slot misuse");
  assert.equal(uploadStats.drawableTransitions, 1, "drawable transition is recorded only after GPU upload");
  assert.equal(renderer.preloadMeshResults.size, 0);
  assert.equal(renderer.preloadMeshLateHits, 1);
  assert.equal(renderer.preloadMeshUploaded, expectedSectionCount);
  assert.equal(chunk.meshQueued, false);
  assert.equal(isChunkTerrainDrawable(chunk), true);
}

{
  const { world, chunk } = createMeshableChunk();
  const renderer = createPreloadRenderer();
  renderer.visibleChunkSections.set(chunk, [5]);

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      requiredVisible: true,
      lane: "requiredVisible",
      selectionClass: 2,
      repairPriority: 1,
    }),
    true,
  );
  const result = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
  const stats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 1,
    maxBytes: Infinity,
  });

  assert.equal(stats.sections, 1);
  assert.equal(stats.immediateFovSections, 1);
  assert.equal(stats.preloadUploadDeferredSections, 0);
  assert.equal(renderer.preloadMeshResults.size, 0, "required-visible mesh does not enter preload staging");
}

{
  const world = new World(99102);
  const preloadA = prepareMeshableChunk(world, 0, 0);
  const preloadB = prepareMeshableChunk(world, 1, 0);
  const immediate = prepareMeshableChunk(world, 2, 0);
  const renderer = createPreloadRenderer();

  for (const chunk of [preloadA.chunk, preloadB.chunk]) {
    assert.equal(
      Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
        lane: "preload",
        selectionClass: 3,
        repairPriority: 2,
      }),
      true,
    );
    const result = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
    Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
  }

  const stagedStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });
  assert.equal(stagedStats.sections, 0);
  assert.equal(renderer.preloadMeshResults.size, 2);
  assert.equal(isChunkTerrainDrawable(preloadA.chunk), false);
  assert.equal(isChunkTerrainDrawable(preloadB.chunk), false);

  renderer.visibleChunkSections.set(immediate.chunk, [immediate.sy]);
  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, immediate.chunk, {}, {
      requiredVisible: true,
      lane: "requiredVisible",
      selectionClass: 1,
      repairPriority: 1,
    }),
    true,
  );
  const immediateResult = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, immediateResult);

  const uploadStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: immediateResult.sectionYs.length,
    maxBytes: Infinity,
  });

  assert.equal(uploadStats.sections, immediateResult.sectionYs.length);
  assert.equal(uploadStats.immediateFovSections, immediateResult.sectionYs.length);
  assert.equal(uploadStats.repairSections, immediateResult.sectionYs.length);
  assert.equal(uploadStats.preloadSections, 0, "staged preload uploads do not consume the immediate-FOV slot");
  assert.equal(uploadStats.prioritySlotReserved, 1);
  assert.equal(isChunkTerrainDrawable(immediate.chunk), true);
  assert.equal(isChunkTerrainDrawable(preloadA.chunk), false);
  assert.equal(isChunkTerrainDrawable(preloadB.chunk), false);
  assert.equal(renderer.preloadMeshResults.size, 2, "dense preload remains upload-deferred while visible terrain uploads");
}

{
  const world = new World(99103);
  const preloadA = prepareMeshableChunk(world, 0, 0);
  const preloadB = prepareMeshableChunk(world, 1, 0);
  const required = prepareMeshableChunk(world, 2, 0);
  const renderer = createPreloadRenderer({ workerCount: 2 });

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, preloadA.chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
      reserveRequiredVisibleSlot: true,
    }),
    true,
  );
  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, preloadB.chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
      reserveRequiredVisibleSlot: true,
    }),
    false,
    "preload mesh build keeps a worker slot reserved for required-visible work",
  );
  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, required.chunk, {}, {
      lane: "requiredVisible",
      requiredVisible: true,
      selectionClass: 1,
      repairPriority: 1,
    }),
    true,
    "required-visible mesh can still start after preload uses leftover capacity",
  );
  assert.equal(renderer.meshJobs.get("0,0").lane, "preload");
  assert.equal(renderer.meshJobs.get("2,0").lane, "requiredVisible");
}

{
  const world = new World(99104);
  const { chunk } = prepareBoundaryMeshableChunk(world, 0, 0);
  const renderer = createPreloadRenderer();

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
    }),
    true,
  );
  const result = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
  Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });
  assert.equal(renderer.preloadMeshResults.size, 1);

  const eastNeighbor = world.ensureChunk(1, 0);
  eastNeighbor.setLocal(0, 80, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  eastNeighbor.setLifecycleState(ChunkLifecycleState.LIT);
  eastNeighbor.clearDirty(SectionDirtyFlag.LIGHT);
  eastNeighbor.clearDirtySections(SectionDirtyFlag.LIGHT);
  renderer.renderDistanceScope.chunks.push(chunk);
  const stats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });

  assert.equal(stats.sections, 0, "staged preload is not uploaded after neighbor snapshot changes");
  assert.equal(renderer.preloadMeshResults.size, 0);
  assert.equal(renderer.preloadMeshCancellations, 1);
  assert.equal(isChunkTerrainDrawable(chunk), false);
}

{
  const { world, chunk } = createMeshableChunk(99105);
  const renderer = createPreloadRenderer();
  renderer.renderDistanceScope.chunks.push(chunk);
  writeChunkActivityHint(chunk, ChunkActivityClass.PRELOAD, {
    loadingScope: ChunkLoadingScope.ADJACENT_PRELOAD,
    frame: 0,
    source: "test-stale-preload",
  });

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
    }),
    true,
    "hard-scope chunks can still queue when called through the preload path",
  );

  const job = renderer.meshJobs.get("0,0");
  assert.equal(job.lane, "requiredVisible", "hard-scope mesh work is forced into the required-visible lane");
  assert.equal(job.requiredVisible, true);
  assert.equal(chunk.activityClass, ChunkActivityClass.HARD);
}

{
  const { world, chunk } = createMeshableChunk(99106);
  const renderer = createPreloadRenderer();
  writeChunkActivityHint(chunk, ChunkActivityClass.RETAINED, {
    loadingScope: ChunkLoadingScope.RETAINED,
    frame: 0,
    source: "test-retained",
  });

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
    }),
    false,
    "retained chunks do not start background CPU mesh work",
  );
  assert.equal(renderer.meshJobs.size, 0);
}

{
  const { world, chunk } = createMeshableChunk(99109);
  const renderer = createPreloadRenderer();
  writeChunkActivityHint(chunk, ChunkActivityClass.RETAINED, {
    loadingScope: ChunkLoadingScope.RETAINED,
    frame: 0,
    source: "test-retained-repair",
  });

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
      allowRetainedMeshRepair: true,
    }),
    true,
    "explicit retained repair may build CPU mesh data",
  );
  const result = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
  const expectedSectionCount = result.sectionYs.length;
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
  const retainedStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });
  assert.equal(retainedStats.sections, 0, "retained repair mesh data does not upload before promotion");
  assert.equal(retainedStats.preloadUploadDeferredSections, expectedSectionCount);
  assert.equal(renderer.preloadMeshResults.size, 1);
  assert.equal(isChunkTerrainDrawable(chunk), false);

  writeChunkActivityHint(chunk, ChunkActivityClass.HARD, {
    loadingScope: ChunkLoadingScope.HARD,
    frame: 1,
    source: "test-retained-promotion",
  });
  renderer.renderDistanceScope.chunks.push(chunk);
  const promotedStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });
  assert.equal(promotedStats.sections, expectedSectionCount);
  assert.equal(promotedStats.requiredVisibleSections, expectedSectionCount);
  assert.equal(promotedStats.preloadRequiredVisibleSections, 0);
  assert.equal(renderer.preloadMeshLateHits, 1);
  assert.equal(isChunkTerrainDrawable(chunk), true);
}

{
  const { world, chunk } = createMeshableChunk(99107);
  const renderer = createPreloadRenderer();

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      requiredVisible: true,
      lane: "requiredVisible",
      selectionClass: 2,
      repairPriority: 1,
    }),
    true,
  );
  const result = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
  const expectedSectionCount = result.sectionYs.length;
  writeChunkActivityHint(chunk, ChunkActivityClass.RETAINED, {
    loadingScope: ChunkLoadingScope.RETAINED,
    frame: 1,
    source: "test-demotion",
  });
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);

  const deferredStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });
  assert.equal(deferredStats.sections, 0, "demoted mesh result keeps CPU data but does not upload");
  assert.equal(deferredStats.preloadUploadDeferredSections, expectedSectionCount);
  assert.equal(renderer.preloadMeshResults.size, 1);
  assert.equal(isChunkTerrainDrawable(chunk), false);
  assert.equal(chunk.meshQueued, true);

  writeChunkActivityHint(chunk, ChunkActivityClass.HARD, {
    loadingScope: ChunkLoadingScope.HARD,
    frame: 2,
    source: "test-demotion-promotion",
  });
  renderer.renderDistanceScope.chunks.push(chunk);
  const promotedStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });
  assert.equal(promotedStats.sections, expectedSectionCount, "staged demoted result uploads after hard-scope promotion");
  assert.equal(promotedStats.requiredVisibleSections, expectedSectionCount);
  assert.equal(promotedStats.preloadRequiredVisibleSections, 0);
  assert.equal(renderer.preloadMeshResults.size, 0);
  assert.equal(chunk.meshQueued, false);
  assert.equal(isChunkTerrainDrawable(chunk), true);
}

{
  const { world, chunk } = createMeshableChunk(99108);
  const renderer = createPreloadRenderer();
  renderer.renderOptions.allowPreloadMeshUpload = true;
  renderer.renderOptions.stationaryPreloadUpload = true;
  renderer.renderOptions.requiredBacklog = 0;
  writeChunkActivityHint(chunk, ChunkActivityClass.PRELOAD, {
    loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
    frame: 0,
    source: "test-stationary-preload",
  });

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
    }),
    true,
  );
  const result = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
  const uploadStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });

  assert.equal(uploadStats.sections, result.sectionYs.length, "stationary preload upload uses existing preload rules");
  assert.equal(uploadStats.preloadSections, result.sectionYs.length);
  assert.equal(renderer.preloadMeshResults.size, 0);
  assert.equal(isChunkTerrainDrawable(chunk), true);
}

{
  const { world, chunk } = createMeshableChunk(991081);
  const renderer = createPreloadRenderer();
  renderer.renderOptions.allowPreloadMeshUpload = false;
  renderer.renderOptions.stationaryPreloadUpload = true;
  renderer.renderOptions.requiredBacklog = 0;
  writeChunkActivityHint(chunk, ChunkActivityClass.PRELOAD, {
    loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
    frame: 0,
    source: "test-recovery-preload-upload-paused",
  });

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
    }),
    true,
  );
  const result = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
  const uploadStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });

  assert.equal(uploadStats.sections, 0, "disabled preload upload gate keeps recovery-mode preload staged");
  assert.equal(uploadStats.preloadUploadDeferredSections, result.sectionYs.length);
  assert.equal(renderer.preloadMeshResults.size, 1);
  assert.equal(isChunkTerrainDrawable(chunk), false);
}

{
  const { world, chunk } = createMeshableChunk(99109);
  const renderer = createPreloadRenderer();
  renderer.renderOptions.allowPreloadMeshUpload = true;
  renderer.renderOptions.stationaryPreloadUpload = true;
  renderer.renderOptions.preloadUploadPressureThrottle = true;
  renderer.renderOptions.requiredBacklog = 0;
  writeChunkActivityHint(chunk, ChunkActivityClass.PRELOAD, {
    loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
    frame: 0,
    source: "test-pressure-throttle",
  });

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      lane: "preload",
      selectionClass: 3,
      repairPriority: 2,
    }),
    true,
  );
  const result = meshChunkMessage(renderer.meshWorker.messages.shift().message).message;
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
  const uploadStats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });

  assert.equal(uploadStats.sections, 0, "memory pressure keeps staged preload upload deferred");
  assert.equal(uploadStats.preloadSections, 0);
  assert.equal(renderer.preloadMeshResults.size, 1);
  assert.equal(isChunkTerrainDrawable(chunk), false);
}

console.log("mesh preload staging tests ok");

function createMeshableChunk(seed = 99101) {
  const world = new World(seed);
  const { chunk, sy } = prepareMeshableChunk(world, 0, 0);
  return { world, chunk, sy };
}

function prepareMeshableChunk(world, cx, cz) {
  const chunk = world.ensureChunk(cx, cz);
  const y = 80;
  const sy = Math.floor(y / 16);
  chunk.setLocal(1, y, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.clearDirty(SectionDirtyFlag.LIGHT);
  chunk.clearDirtySections(SectionDirtyFlag.LIGHT);
  return { chunk, sy };
}

function prepareBoundaryMeshableChunk(world, cx, cz) {
  const chunk = world.ensureChunk(cx, cz);
  const y = 80;
  const sy = Math.floor(y / 16);
  chunk.setLocal(15, y, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.clearDirty(SectionDirtyFlag.LIGHT);
  chunk.clearDirtySections(SectionDirtyFlag.LIGHT);
  return { chunk, sy };
}

function createPreloadRenderer({ workerCount = 0 } = {}) {
  const meshWorker = {
    messages: [],
    postMessage(message, transferables) {
      this.messages.push({ message, transferables });
    },
  };
  const meshWorkers = Array.from({ length: workerCount }, () => ({
    worker: {
      messages: [],
      postMessage(message, transferables) {
        this.messages.push({ message, transferables });
        meshWorker.messages.push({ message, transferables });
      },
    },
  }));
  return {
    gl: createFakeUploadGl(),
    meshWorkerAvailable: true,
    meshWorker,
    meshWorkers,
    maxMeshWorkers: workerCount || 1,
    meshJobs: new Map(),
    completedMeshJobs: [],
    preloadMeshResults: new Map(),
    meshUploadCompletedScratch: [],
    meshUploadDeferred: [],
    visibleChunkSections: new Map(),
    nextMeshJobId: 1,
    renderFrameIndex: 0,
    renderedChunks: new Set(),
    renderDistanceScope: {
      chunks: [],
    },
    renderOptions: {
      allowPreloadMeshBuild: true,
      allowPreloadMeshUpload: false,
      preloadUploadBoundaryRadiusChunks: 0,
      stationaryPreloadUpload: false,
      preloadUploadPressureThrottle: false,
      requiredBacklog: 0,
    },
    uploadMeshResult: Renderer.prototype.uploadMeshResult,
  };
}

function createFakeUploadGl() {
  return {
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    createBuffer() {
      return {};
    },
    deleteBuffer() {},
    bindBuffer() {},
    bufferData() {},
  };
}
