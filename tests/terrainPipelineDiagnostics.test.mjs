import assert from "node:assert/strict";
import {
  CHUNK_PIPELINE_LATENCY_STAGES,
  TERRAIN_PIPELINE_BLOCKER_CODE,
  createChunkBoundaryMovementRoute,
  createChunkPipelineLatencyTracker,
  diagnoseTerrainPipeline,
  snapshotChunkLoadingBaselineCounters,
  updateChunkPipelineLatencyTracker,
} from "../src/core/terrainPipelineDiagnostics.js";

assert.equal(diagnoseTerrainPipeline().blocker, "none");
assert.equal(diagnoseTerrainPipeline().blockerCode, TERRAIN_PIPELINE_BLOCKER_CODE.none);
assert.equal(diagnoseTerrainPipeline({
  render: {
    meshQueue: 12,
    meshUploadQueue: 4,
  },
  generationWorker: {
    queued: 3,
    inFlight: 1,
  },
}).blocker, "none");

const storageBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 3,
    storageMissing: 2,
    generationMissing: 1,
  },
});
assert.equal(storageBlocked.blocker, "storage");
assert.equal(storageBlocked.stage, "storage");
assert.equal(storageBlocked.blockerCode, TERRAIN_PIPELINE_BLOCKER_CODE.storage);
assert.equal(storageBlocked.evidence.storageMissing, 2);

const lightingBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
    lightingMissing: 1,
  },
});
assert.equal(lightingBlocked.blocker, "lighting");
assert.equal(lightingBlocked.stage, "lighting");

const lightDirtyBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
    meshMissing: 1,
  },
  render: {
    meshLightDirtyBlockedSections: 4,
    meshRequiredVisibleQueued: 2,
  },
});
assert.equal(lightDirtyBlocked.blocker, "lightDirty");
assert.equal(lightDirtyBlocked.stage, "lighting");
assert.equal(lightDirtyBlocked.evidence.meshLightDirtyBlockedSections, 4);

const lightPropagationBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
    meshMissing: 1,
  },
  render: {
    meshLightPropagationPendingSections: 3,
    meshRequiredVisibleQueued: 1,
  },
});
assert.equal(lightPropagationBlocked.blocker, "lightPropagationPending");
assert.equal(lightPropagationBlocked.stage, "lighting");
assert.equal(
  lightPropagationBlocked.blockerCode,
  TERRAIN_PIPELINE_BLOCKER_CODE.lightPropagationPending,
);
assert.equal(lightPropagationBlocked.evidence.meshLightPropagationPendingSections, 3);

const uploadBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
    meshMissing: 1,
  },
  render: {
    meshUploadRequiredVisibleQueue: 3,
    requiredUploadQueued: 3,
    meshRequiredVisibleQueued: 1,
  },
});
assert.equal(uploadBlocked.blocker, "meshUpload");
assert.equal(uploadBlocked.stage, "upload");
assert.equal(uploadBlocked.label, "mesh upload");
assert.equal(uploadBlocked.evidence.meshUploadRequiredVisibleQueue, 3);
assert.equal(uploadBlocked.evidence.requiredUploadQueued, 3);

const builtNotUploadedBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
    meshMissing: 1,
  },
  render: {
    meshBuiltButNotUploaded: 2,
  },
});
assert.equal(builtNotUploadedBlocked.blocker, "meshUpload");
assert.equal(builtNotUploadedBlocked.label, "mesh upload");
assert.equal(builtNotUploadedBlocked.evidence.meshBuiltButNotUploaded, 2);

const drawableMismatchBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
    meshMissing: 1,
    countOnlyRenderStateChunks: 1,
    rendererHardScopeMismatch: 2,
  },
  render: {
    meshRequiredVisibleQueued: 0,
    meshUploadRequiredVisibleQueue: 0,
  },
});
assert.equal(drawableMismatchBlocked.blocker, "drawableStateMismatch");
assert.equal(drawableMismatchBlocked.stage, "drawable mismatch");
assert.equal(drawableMismatchBlocked.label, "drawable mismatch");
assert.equal(
  drawableMismatchBlocked.blockerCode,
  TERRAIN_PIPELINE_BLOCKER_CODE.drawableStateMismatch,
);
assert.equal(drawableMismatchBlocked.backlog, 3);

const unavailableBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
    meshMissing: 1,
  },
  render: {
    meshWorkerCount: 0,
    meshWorkerUnavailableAttempts: 2,
    meshRequiredVisibleQueued: 1,
  },
});
assert.equal(unavailableBlocked.blocker, "meshWorkerUnavailable");
assert.equal(unavailableBlocked.stage, "mesh worker");
assert.equal(unavailableBlocked.label, "mesh worker");

const saturatedBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
    meshMissing: 1,
  },
  render: {
    meshWorkerCount: 2,
    meshWorkerBusyWorkers: 2,
    meshRequiredVisibleQueued: 1,
  },
});
assert.equal(saturatedBlocked.blocker, "meshWorkerSaturated");
assert.equal(saturatedBlocked.stage, "mesh worker");
assert.equal(saturatedBlocked.label, "mesh worker");

const webglBlocked = diagnoseTerrainPipeline({
  hardScope: { total: 1, storageMissing: 1 },
  render: { webglContextLost: true },
});
assert.equal(webglBlocked.blocker, "webglContextLost");
assert.equal(webglBlocked.stage, "WebGL context lost");
assert.equal(webglBlocked.label, "WebGL context lost");
assert.equal(webglBlocked.blockerCode, TERRAIN_PIPELINE_BLOCKER_CODE.webglContextLost);

const aggregateOnlyBlocked = diagnoseTerrainPipeline({
  hardScope: {
    total: 1,
  },
});
assert.equal(aggregateOnlyBlocked.blocker, "drawableStateMismatch");
assert.equal(aggregateOnlyBlocked.label, "drawable mismatch");

assert.deepEqual(CHUNK_PIPELINE_LATENCY_STAGES, [
  "storageReady",
  "generated",
  "lit",
  "meshQueued",
  "meshAccepted",
  "uploaded",
  "drawable",
]);

{
  const tracker = createChunkPipelineLatencyTracker();
  let summary = updateChunkPipelineLatencyTracker(tracker, [
    { key: "0,0", storageReady: false },
  ], { frame: 10 });
  assert.equal(summary.activeChunks, 1);
  assert.equal(summary.pending.storageReady, 1);
  assert.equal(summary.pending.drawable, 1);
  assert.equal(summary.oldestPendingFrames.drawable, 0);

  summary = updateChunkPipelineLatencyTracker(tracker, [
    {
      key: "0,0",
      storageReady: true,
      generated: true,
      lit: false,
      meshQueued: false,
      meshAccepted: false,
      uploaded: false,
      drawable: false,
    },
  ], { frame: 13 });
  assert.equal(summary.completed.storageReady, 1);
  assert.equal(summary.completed.generated, 1);
  assert.equal(summary.lastLatencyFrames.storageReady, 3);
  assert.equal(summary.lastLatencyFrames.generated, 3);
  assert.equal(summary.pending.lit, 1);
  assert.equal(summary.oldestPendingFrames.drawable, 3);

  summary = updateChunkPipelineLatencyTracker(tracker, [
    {
      key: "0,0",
      storageReady: true,
      generated: true,
      lit: true,
      meshQueued: true,
      meshAccepted: true,
      uploaded: true,
      drawable: true,
    },
  ], { frame: 18 });
  assert.equal(summary.completed.drawable, 1);
  assert.equal(summary.lastLatencyFrames.drawable, 8);
  assert.equal(summary.maxLatencyFrames.drawable, 8);
  assert.equal(summary.pending.drawable, 0);
}

{
  const tracker = createChunkPipelineLatencyTracker();
  updateChunkPipelineLatencyTracker(tracker, [
    { key: "old", storageReady: true },
  ], { frame: 1, retainFrames: 2 });
  const summary = updateChunkPipelineLatencyTracker(tracker, [
    { key: "new", storageReady: true },
  ], { frame: 5, retainFrames: 2 });
  assert.equal(summary.trackedChunks, 1);
  assert.equal(tracker.entries.has("old"), false);
  assert.equal(tracker.entries.has("new"), true);
}

{
  const tracker = createChunkPipelineLatencyTracker();
  updateChunkPipelineLatencyTracker(tracker, [
    { key: "0,0", storageReady: true, drawable: false },
  ], { frame: 10 });
  const summary = updateChunkPipelineLatencyTracker(tracker, [
    { key: "0,0", storageReady: true, drawable: true },
  ], { frame: 15 });
  assert.equal(summary.lastLatencyFrames.drawable, 0, "re-entered hard-scope chunks start a fresh latency window");
  assert.equal(summary.pending.drawable, 0);
}

{
  const route = createChunkBoundaryMovementRoute({
    startChunkX: 4,
    startChunkZ: -2,
    y: 70,
    axis: "x",
    direction: 1,
    framesBeforeBoundary: 4,
    framesAfterBoundary: 4,
  });
  assert.equal(route.frames.length, 9);
  assert.ok(route.boundaryFrame > 0);
  assert.equal(route.frames[0].chunk.cx, 4);
  assert.equal(route.frames.at(-1).chunk.cx, 5);
  assert.equal(route.frames[0].chunk.cz, -2);
}

{
  const snapshot = snapshotChunkLoadingBaselineCounters({
    frameTimeMs: 18.2,
    overBudgetFrames: 2,
    streaming: {
      hardScope: { total: 4, immediateFov: { total: 2 }, drawableTerrainChunks: 1 },
      preload: { total: 3 },
      pipeline: { blocker: "meshBuild" },
      throttleReason: "movement",
    },
    storage: {
      requiredChunkLoadQueued: 5,
      requiredChunkLoadInFlight: 1,
      preloadChunkLoadQueued: 7,
      preloadChunkLoadInFlight: 2,
      chunkLoadApplyQueuedRequiredVisible: 3,
      chunkLoadApplyQueuedPreload: 4,
      chunkLoadActiveRequiredVisible: 6,
      chunkLoadActivePreload: 8,
      storageBlockedGeneration: 9,
    },
    generationWorker: {
      queued: 10,
      queuedRequiredVisible: 6,
      queuedPreload: 4,
      inFlight: 3,
      inFlightRequiredVisible: 2,
      inFlightPreload: 1,
      workerCount: 2,
      busyWorkers: 1,
      unavailableAttempts: 11,
      staleResults: 12,
      failures: 13,
    },
    render: {
      meshQueue: 14,
      meshRequiredVisibleQueued: 8,
      meshVisibleRepairQueued: 2,
      meshRepairQueued: 3,
      meshPreloadQueued: 4,
      meshPreloadDataReady: 9,
      meshPreloadMeshReady: 10,
      meshPreloadUploadDeferred: 11,
      meshPreloadUploaded: 12,
      meshPreloadLateHits: 13,
      meshPreloadCancellations: 14,
      meshPreloadDemotions: 15,
      meshBackgroundQueued: 5,
      meshUploadQueue: 15,
      meshUploadImmediateFovQueue: 1,
      meshUploadRequiredVisibleQueue: 6,
      meshUploadPreloadQueue: 7,
      requiredUploadQueued: 7,
      immediateFovUploadQueued: 1,
      meshBuiltButNotUploaded: 22,
      meshWorkerInFlight: 4,
      meshWorkerInFlightRequiredVisible: 3,
      meshWorkerInFlightPreload: 1,
      meshWorkerCount: 2,
      meshWorkerBusyWorkers: 2,
      meshWorkerUnavailableAttempts: 16,
      meshWorkerStaleResults: 17,
      meshWorkerFailures: 18,
      webglContextLost: true,
      drawableTransitionFrame: 123,
      drawableTransitions: 2,
    },
    chunkLifecycle: {
      queues: {
        generationRequiredVisible: 19,
        generationPreload: 20,
        generationInFlightRequiredVisible: 21,
        generationInFlightPreload: 22,
        decorationRequiredVisible: 23,
        decorationPreload: 24,
        lightingRequiredVisible: 25,
        lightingPreload: 26,
      },
    },
    work: { meshBuilds: 2 },
  });
  assert.equal(snapshot.streaming.throttleReason, "movement");
  assert.equal(snapshot.storage.requiredChunkLoadQueued, 5);
  assert.equal(snapshot.storage.preloadChunkLoadQueued, 7);
  assert.equal(snapshot.generationWorker.queuedRequiredVisible, 6);
  assert.equal(snapshot.generationWorker.queuedPreload, 4);
  assert.equal(snapshot.render.meshRequiredVisibleQueued, 8);
  assert.equal(snapshot.render.meshPreloadQueued, 4);
  assert.equal(snapshot.render.meshPreloadDataReady, 9);
  assert.equal(snapshot.render.meshPreloadMeshReady, 10);
  assert.equal(snapshot.render.meshPreloadUploadDeferred, 11);
  assert.equal(snapshot.render.meshPreloadLateHits, 13);
  assert.equal(snapshot.render.meshPreloadCancellations, 14);
  assert.equal(snapshot.render.meshPreloadDemotions, 15);
  assert.equal(snapshot.render.meshWorkerInFlightRequiredVisible, 3);
  assert.equal(snapshot.render.meshWorkerInFlightPreload, 1);
  assert.equal(snapshot.render.webglContextLost, true);
  assert.equal(snapshot.chunkLifecycle.queues.decorationRequiredVisible, 23);
  assert.equal(snapshot.chunkLifecycle.queues.lightingPreload, 26);
  assert.deepEqual(snapshot.work, { meshBuilds: 2 });
}

console.log("terrain pipeline diagnostics tests ok");
