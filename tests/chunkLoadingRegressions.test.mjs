import assert from "node:assert/strict";
import { CHUNK_SIZE } from "../src/core/config.js";
import {
  REQUIRED_VISIBLE_BUDGET_FLOORS,
  ChunkWorkScheduler,
  planPreloadStorageApplyBudget,
  planPreloadStorageStarts,
  planRequiredVisibleStorageBudget,
  planRequiredVisibleStorageStarts,
} from "../src/core/chunkWorkScheduler.js";
import {
  createChunkBoundaryMovementRoute,
  createChunkPipelineLatencyTracker,
  diagnoseTerrainPipeline,
  updateChunkPipelineLatencyTracker,
} from "../src/core/terrainPipelineDiagnostics.js";
import { meshChunkMessage } from "../src/render/chunkMeshingWorker.js";
import { Renderer } from "../src/render/renderer.js";
import { GRAPHICS_PRESETS } from "../src/storage/settings.js";
import { BlockId } from "../src/world/blocks.js";
import { ChunkLifecycleState, SectionDirtyFlag } from "../src/world/chunk.js";
import { PassiveMobType } from "../src/world/entities.js";
import { isChunkTerrainDrawable } from "../src/world/terrainDrawable.js";
import { World } from "../src/world/world.js";

const lowBudgets = budgetsForPreset("low");
const balancedBudgets = budgetsForPreset("balanced");

{
  const route = createChunkBoundaryMovementRoute({
    startChunkX: 0,
    startChunkZ: 0,
    axis: "x",
    direction: 1,
    framesBeforeBoundary: 2,
    framesAfterBoundary: 4,
  });
  const enteredChunkKey = `${route.frames.at(-1).chunk.cx},${route.frames.at(-1).chunk.cz}`;
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets: lowBudgets,
    queues: {
      hardStorageQueued: 1,
      hardGenerationQueued: 1,
      hardDecorationQueued: 1,
      hardLightingQueued: 1,
      hardMeshQueued: 1,
      hardMeshUploadQueued: 1,
      preloadStorageQueued: 16,
      preloadGenerationQueued: 16,
      storageLoadQueued: 17,
      generationQueued: 17,
      decorationQueued: 1,
      lightingQueued: 1,
      meshQueued: 1,
      meshUploadQueued: 1,
      storageLoadInFlight: 0,
      storageLoadBudget: lowBudgets.load,
      generationWorkerCount: 2,
      meshWorkerCount: 2,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.equal(decision.reason, "player-moving");
  assert.equal(decision.throttleReason, "required-visible");
  assertRequiredBudgetsAlive(decision);
  assert.equal(decision.preloadBudgets.load, 0, "low movement throttle starves optional preload before hard scope");
  assert.equal(decision.preloadBudgets.generation, 0);
  assert.equal(decision.zeroBudgetBlockers.total, 0);

  const tracker = createChunkPipelineLatencyTracker();
  updateChunkPipelineLatencyTracker(tracker, [{
    key: enteredChunkKey,
    storageReady: false,
    generated: false,
    lit: false,
    meshQueued: false,
    meshAccepted: false,
    uploaded: false,
    drawable: false,
  }], { frame: route.boundaryFrame });
  updateChunkPipelineLatencyTracker(tracker, [{
    key: enteredChunkKey,
    storageReady: true,
    generated: true,
    lit: false,
    meshQueued: false,
    meshAccepted: false,
    uploaded: false,
    drawable: false,
  }], { frame: route.boundaryFrame + 1 });
  updateChunkPipelineLatencyTracker(tracker, [{
    key: enteredChunkKey,
    storageReady: true,
    generated: true,
    lit: true,
    meshQueued: true,
    meshAccepted: true,
    uploaded: false,
    drawable: false,
  }], { frame: route.boundaryFrame + 2 });
  const summary = updateChunkPipelineLatencyTracker(tracker, [{
    key: enteredChunkKey,
    storageReady: true,
    generated: true,
    lit: true,
    meshQueued: true,
    meshAccepted: true,
    uploaded: true,
    drawable: true,
  }], { frame: route.boundaryFrame + 3 });

  assert.equal(summary.completed.storageReady, 1);
  assert.equal(summary.completed.generated, 1);
  assert.equal(summary.completed.lit, 1);
  assert.equal(summary.completed.meshQueued, 1);
  assert.equal(summary.completed.meshAccepted, 1);
  assert.equal(summary.completed.uploaded, 1);
  assert.equal(summary.completed.drawable, 1);
  assert.equal(summary.pending.drawable, 0);
}

{
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets: lowBudgets,
    queues: {
      hardStorageQueued: 2,
      preloadStorageQueued: 24,
      storageLoadQueued: 26,
      storageLoadInFlight: 0,
      storageLoadBudget: lowBudgets.load,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.equal(decision.reason, "player-moving");
  assert.equal(decision.throttleReason, "required-visible");
  assert.equal(decision.requiredBudgets.load, REQUIRED_VISIBLE_BUDGET_FLOORS.load);
  assert.equal(decision.preloadBudgets.load, 0, "movement-throttled preload cannot consume required storage");
  assert.equal(decision.hardRenderBacklog.storage, 2);
  assert.equal(decision.preloadBacklog.storage, 24);

  const blocked = diagnoseTerrainPipeline({
    hardScope: {
      total: 2,
      storageMissing: 2,
      storageQueued: 2,
      storageBlockedGeneration: 2,
    },
  });
  assert.equal(blocked.blocker, "storage");
}

{
  const requiredBudgetPlan = planRequiredVisibleStorageBudget({
    loadBudget: 0,
    requiredStorageBacklog: 1,
    requiredStorageActive: 0,
  });
  assert.equal(requiredBudgetPlan.requiredStorageReserve, 1);
  assert.equal(requiredBudgetPlan.hardLoadBudget, 1);
  assert.equal(requiredBudgetPlan.totalStorageActiveCap, 2);

  const requiredStartPlan = planRequiredVisibleStorageStarts({
    ...requiredBudgetPlan,
    hardStorageLoadApplies: 0,
    requiredStorageActive: 0,
    totalStorageActiveBeforeHardStarts: 1,
  });
  assert.equal(
    requiredStartPlan.loadStartBudget,
    1,
    "required-visible storage can start even when movement-throttled preload is already active",
  );

  const preloadApplyPlan = planPreloadStorageApplyBudget({
    preloadLoadBudget: 0,
    requiredLoadBudget: 0,
    requiredStorageReserve: requiredBudgetPlan.requiredStorageReserve,
    requiredStorageWorkThisFrame: requiredStartPlan.loadStartBudget,
  });
  assert.equal(preloadApplyPlan.preloadApplyBudget, 0);

  const preloadStartPlan = planPreloadStorageStarts({
    preloadApplyBudget: preloadApplyPlan.preloadApplyBudget,
    preloadStorageLoadApplies: 0,
    preloadStorageActive: 1,
    totalStorageActive: 2,
    totalStorageActiveCap: requiredBudgetPlan.totalStorageActiveCap,
    requiredStorageReserve: requiredBudgetPlan.requiredStorageReserve,
    preloadBacklogCapacity: 24,
    preloadInFlightCapacity: 24,
  });
  assert.equal(
    preloadStartPlan.preloadLoadStartBudget,
    0,
    "preload storage cannot consume the reserved required-visible start slot",
  );
}

{
  const stationaryScheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  let stationaryDecision;
  for (let frame = 0; frame < 30; frame += 1) {
    stationaryDecision = stationaryScheduler.update({
      baseBudgets: balancedBudgets,
      queues: {
        preloadStorageQueued: 8,
        preloadGenerationQueued: 8,
        storageLoadQueued: 8,
        generationQueued: 8,
        storageLoadInFlight: 0,
        storageLoadBudget: balancedBudgets.load,
      },
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 0,
      inputActive: false,
      movementInputActive: false,
      gameplayActive: true,
    });
  }

  const movingDecision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets: balancedBudgets,
    queues: {
      hardStorageQueued: 1,
      hardGenerationQueued: 1,
      preloadStorageQueued: 8,
      preloadGenerationQueued: 8,
      storageLoadQueued: 9,
      generationQueued: 9,
      storageLoadInFlight: 0,
      storageLoadBudget: balancedBudgets.load,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.ok(stationaryDecision.preloadBudgets.load > movingDecision.preloadBudgets.load);
  assert.ok(stationaryDecision.preloadBudgets.generation > movingDecision.preloadBudgets.generation);
  assert.ok(movingDecision.requiredBudgets.load > 0);
  assert.ok(movingDecision.requiredBudgets.generation > 0);
}

{
  const blocked = diagnoseTerrainPipeline({
    hardScope: {
      total: 1,
      meshMissing: 1,
    },
    render: {
      meshWorkerCount: 0,
      meshWorkerUnavailableAttempts: 1,
      meshRequiredVisibleQueued: 1,
    },
  });
  assert.equal(blocked.blocker, "meshWorkerUnavailable");
  assert.equal(blocked.stage, "mesh worker");

  const world = new World(99170);
  const requiredChunk = prepareMeshableChunk(world, 0, 0).chunk;
  const preloadChunk = prepareMeshableChunk(world, 1, 0).chunk;
  const renderer = {
    meshWorkerAvailable: false,
    meshWorker: null,
    requiredVisibleMeshFallbacksThisFrame: 0,
    uploadedSectionYs: [],
    uploadChunk(_world, _chunk, options) {
      this.uploadedSectionYs.push(options.sectionYs);
      return true;
    },
  };

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, preloadChunk, {}, {
      requiredVisible: false,
      lane: "preload",
      selectionClass: 3,
    }),
    false,
    "preload chunks do not use the worker-unavailable fallback",
  );
  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, requiredChunk, {}, {
      requiredVisible: true,
      lane: "requiredVisible",
      selectionClass: 2,
    }),
    true,
  );
  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, requiredChunk, {}, {
      requiredVisible: true,
      lane: "requiredVisible",
      selectionClass: 2,
    }),
    false,
    "fallback remains bounded to one required-visible section per frame",
  );
  assert.equal(renderer.uploadedSectionYs.length, 1);
  assert.equal(renderer.uploadedSectionYs[0].length, 1);
  assert.equal(renderer.meshWorkerStats.unavailableAttempts, 3);
  assert.equal(renderer.meshWorkerStats.requiredVisibleFallbackRuns, 1);
  assert.equal(renderer.meshWorkerStats.requiredVisibleFallbackSections, 1);
}

{
  const world = new World(99171);
  const chunk = prepareMeshableChunk(world, 0, 0).chunk;
  chunk.meshQueued = true;
  const staleCurrentRenderer = createStaleRenderer(chunk, {
    jobId: 5,
    meshVersion: 10,
    snapshotVersion: 4,
    schemaVersion: 1,
    sectionYs: [5],
  });

  Renderer.prototype.handleMeshWorkerMessage.call(staleCurrentRenderer, {
    type: "chunkMeshed",
    jobId: 5,
    cx: 0,
    cz: 0,
    schemaVersion: 1,
    meshVersion: 9,
    snapshotVersion: 4,
    sectionYs: [5],
    sections: [],
  });

  assert.equal(staleCurrentRenderer.meshJobs.size, 0);
  assert.equal(chunk.meshQueued, false);
  assert.equal(staleCurrentRenderer.meshWorkerStats.staleRequeueNeeded, 1);
  assert.equal(staleCurrentRenderer.meshWorkerStats.staleCurrentJobResults, 1);
  assert.equal(staleCurrentRenderer.meshWorkerStats.staleOlderJobResults, 0);

  const newerChunk = prepareMeshableChunk(world, 1, 0).chunk;
  newerChunk.meshQueued = true;
  const oldMessageRenderer = createStaleRenderer(newerChunk, {
    jobId: 8,
    meshVersion: newerChunk.meshVersion,
    snapshotVersion: 4,
    schemaVersion: 1,
    sectionYs: [5],
  });
  Renderer.prototype.handleMeshWorkerMessage.call(oldMessageRenderer, {
    type: "chunkMeshed",
    jobId: 7,
    cx: 1,
    cz: 0,
    schemaVersion: 1,
    meshVersion: newerChunk.meshVersion,
    snapshotVersion: 4,
    sectionYs: [5],
    sections: [],
  });

  assert.equal(oldMessageRenderer.meshJobs.size, 1);
  assert.equal(newerChunk.meshQueued, true);
  assert.equal(oldMessageRenderer.meshWorkerStats.staleRequeueNeeded, 0);
  assert.equal(oldMessageRenderer.meshWorkerStats.staleOlderJobResults, 1);
}

{
  const world = new World(99172);
  const chunk = world.ensureChunk(0, 0);
  chunk.setLocal(1, 65, 1, BlockId.GRASS_BLOCK, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  world.spawnPassiveMob(PassiveMobType.COW, { position: [1, 65, 1] });

  const skippedOptions = {
    activeCenter: [1, 65, 1],
    entitySimulationDistance: 1,
    entitiesSkippedTerrainNotDrawable: 0,
  };
  let rendered = 0;
  world.forEachRenderableEntity(() => {
    rendered += 1;
  }, skippedOptions);
  assert.equal(rendered, 0);
  assert.equal(skippedOptions.entitiesSkippedTerrainNotDrawable, 1);

  markChunkTerrainRenderable(chunk, 4);
  const drawableOptions = {
    activeCenter: [1, 65, 1],
    entitySimulationDistance: 1,
    entitiesSkippedTerrainNotDrawable: 0,
  };
  world.forEachRenderableEntity(() => {
    rendered += 1;
  }, drawableOptions);
  assert.equal(rendered, 1);
  assert.equal(drawableOptions.entitiesSkippedTerrainNotDrawable, 0);
}

{
  const world = new World(99173);
  const chunk = prepareMeshableChunk(world, 0, 0).chunk;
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
  const stats = Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, {
    maxSections: 16,
    maxBytes: Infinity,
  });

  assert.equal(stats.sections, 0);
  assert.ok(stats.preloadUploadDeferredSections > 0);
  assert.equal(renderer.preloadMeshResults.size, 1);
  assert.equal(isChunkTerrainDrawable(chunk), false, "upload-deferred preload is not drawable");
}

console.log("chunk loading regression tests ok");

function budgetsForPreset(presetId) {
  const preset = GRAPHICS_PRESETS[presetId];
  return {
    generation: preset.generationBudget,
    decoration: preset.decorationBudget,
    lighting: preset.lightingBudget,
    meshBuild: preset.meshBuildBudget,
    meshUpload: preset.meshUploadBudget,
    save: preset.saveBudget,
    load: preset.generationBudget,
    unload: preset.generationBudget,
  };
}

function assertRequiredBudgetsAlive(decision) {
  assert.equal(decision.requiredBudgets.load, REQUIRED_VISIBLE_BUDGET_FLOORS.load);
  assert.equal(decision.requiredBudgets.generation, REQUIRED_VISIBLE_BUDGET_FLOORS.generation);
  assert.equal(decision.requiredBudgets.decoration, REQUIRED_VISIBLE_BUDGET_FLOORS.decoration);
  assert.equal(decision.requiredBudgets.lighting, REQUIRED_VISIBLE_BUDGET_FLOORS.lighting);
  assert.equal(decision.requiredBudgets.meshBuild, REQUIRED_VISIBLE_BUDGET_FLOORS.meshBuild);
  assert.equal(decision.requiredBudgets.meshUpload, REQUIRED_VISIBLE_BUDGET_FLOORS.meshUpload);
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

function markChunkTerrainRenderable(chunk, sectionY) {
  chunk.renderState = {
    sections: [],
    opaque: { count: 6 },
    transparent: { count: 0 },
  };
  chunk.renderState.sections[sectionY] = {
    opaque: { buffer: {}, count: 6, naiveVertices: 6 },
    transparent: { count: 0 },
  };
}

function createStaleRenderer(chunk, job) {
  return {
    meshJobs: new Map([[
      `${chunk.cx},${chunk.cz}`,
      {
        key: `${chunk.cx},${chunk.cz}`,
        cx: chunk.cx,
        cz: chunk.cz,
        chunk,
        ...job,
      },
    ]]),
    completedMeshJobs: [],
    preloadMeshResults: new Map(),
    meshUploadCompletedScratch: [],
    meshUploadDeferred: [],
    renderFrameIndex: 0,
  };
}

function createPreloadRenderer() {
  return {
    gl: createFakeUploadGl(),
    meshWorkerAvailable: true,
    meshWorker: {
      messages: [],
      postMessage(message, transferables) {
        this.messages.push({ message, transferables });
      },
    },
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
