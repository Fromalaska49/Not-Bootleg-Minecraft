import assert from "node:assert/strict";
import {
  REQUIRED_VISIBLE_BUDGET_FLOORS,
  REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET,
  ChunkWorkScheduler,
} from "../src/core/chunkWorkScheduler.js";
import { createLazyPreloadPlan } from "../src/core/chunkPreload.js";
import {
  createChunkBoundaryMovementRoute,
  createChunkPipelineLatencyTracker,
  updateChunkPipelineLatencyTracker,
} from "../src/core/terrainPipelineDiagnostics.js";
import {
  AUTO_GRAPHICS_PRESET,
  DEFAULT_AUTO_GRAPHICS_TIER,
  GRAPHICS_PRESETS,
  autoGraphicsTierSettings,
} from "../src/storage/settings.js";

const presetIds = ["low", "balanced", "high", AUTO_GRAPHICS_PRESET];

for (const presetId of presetIds) {
  const settings = presetSettings(presetId);
  const route = createChunkBoundaryMovementRoute({
    startChunkX: 0,
    startChunkZ: 0,
    axis: "x",
    direction: 1,
    framesBeforeBoundary: 3,
    framesAfterBoundary: 3,
  });
  assert.notEqual(route.frames[0].chunk.cx, route.frames.at(-1).chunk.cx, `${presetId} route crosses a chunk boundary`);

  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: presetId,
    baseBudgets: budgetsForSettings(settings),
    queues: {
      hardStorageQueued: 1,
      hardGenerationQueued: 1,
      hardDecorationQueued: 1,
      hardLightingQueued: 1,
      hardMeshQueued: 1,
      hardMeshUploadQueued: 1,
      preloadStorageQueued: 12,
      preloadGenerationQueued: 12,
      storageLoadQueued: 13,
      generationQueued: 13,
      decorationQueued: 1,
      lightingQueued: 1,
      meshQueued: 1,
      meshUploadQueued: 1,
      storageLoadInFlight: 0,
      storageLoadBudget: settings.generationBudget,
      generationWorkerCount: settings.workerCount,
      meshWorkerCount: settings.workerCount,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.equal(decision.reason, "player-moving", `${presetId} fixed route is treated as active movement`);
  assert.equal(decision.throttleReason, "required-visible", `${presetId} required terrain is the active movement blocker`);
  assertRequiredFloors(decision, presetId);
  assert.equal(decision.zeroBudgetBlockers.total, 0, `${presetId} hard render scope cannot have all required budgets at zero`);
  assertFixedRouteReachesDrawable(route, presetId);
}

{
  const lowSettings = presetSettings("low");
  const balancedSettings = presetSettings("balanced");
  assert.ok(lowSettings.renderDistance < balancedSettings.renderDistance, "Low keeps a smaller hard render scope than Balanced");
  assert.ok(lowSettings.simulationDistance < balancedSettings.simulationDistance, "Low keeps a smaller simulation scope than Balanced");
  assert.ok(lowSettings.generationBudget < balancedSettings.generationBudget, "Low keeps fewer chunk updates than Balanced");
  assert.ok(lowSettings.meshBuildBudget < balancedSettings.meshBuildBudget, "Low keeps fewer mesh builds than Balanced");
  assert.ok(lowSettings.meshUploadBudget < balancedSettings.meshUploadBudget, "Low keeps fewer mesh uploads than Balanced");

  const lowDecision = movementDecisionForPreset("low", {
    hardStorageQueued: 1,
    hardGenerationQueued: 1,
    preloadStorageQueued: 8,
    preloadGenerationQueued: 8,
  });
  assert.equal(lowDecision.preloadBudgets.load, 0, "Low keeps movement preload conservative");
  assert.equal(lowDecision.preloadBudgets.generation, 0);

  const healthyPlan = createLazyPreloadPlan({
    requiredBacklog: 0,
    preloadBudgets: {
      load: balancedSettings.generationBudget,
      generation: balancedSettings.generationBudget,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    directionSource: "movement+look",
  });
  assert.equal(healthyPlan.adjacent, true, "Balanced keeps adjacent preload available on healthy frames");
  assert.equal(healthyPlan.directional, true, "Balanced keeps bounded directional preload available on healthy frames");

  const movingPlan = createLazyPreloadPlan({
    requiredBacklog: 0,
    preloadBudgets: {
      load: balancedSettings.generationBudget,
      generation: balancedSettings.generationBudget,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    directionSource: "movement+look",
    movingFast: true,
  });
  assert.equal(movingPlan.adjacent, true, "Balanced movement keeps the adjacent movement buffer");
  assert.equal(movingPlan.directional, false, "Balanced movement throttles speculative directional preload");
}

{
  const balancedStationary = stationaryCatchupDecision("balanced");
  const highStationary = stationaryCatchupDecision("high");
  assert.ok(highStationary.preloadBudgets.load >= balancedStationary.preloadBudgets.load);
  assert.ok(highStationary.preloadBudgets.generation >= balancedStationary.preloadBudgets.generation);
  assert.ok(highStationary.budgets.meshUpload <= 8, "High catch-up remains below the global upload cap");
  assert.ok(highStationary.budgets.generation <= 8, "High catch-up remains below the global generation cap");
}

{
  const autoDefault = autoGraphicsTierSettings(DEFAULT_AUTO_GRAPHICS_TIER);
  const autoFirstDowngrade = autoGraphicsTierSettings(DEFAULT_AUTO_GRAPHICS_TIER - 1);
  const autoMinimum = autoGraphicsTierSettings(0);
  assert.equal(autoFirstDowngrade.renderDistance, autoDefault.renderDistance);
  assert.ok(autoFirstDowngrade.generationBudget < autoDefault.generationBudget);
  assert.ok(autoFirstDowngrade.saveBudget < autoDefault.saveBudget);
  assert.ok(autoFirstDowngrade.pixelRatioCap < autoDefault.pixelRatioCap);
  assert.equal(autoFirstDowngrade.meshBuildBudget, REQUIRED_VISIBLE_BUDGET_FLOORS.meshBuild);
  assert.equal(autoFirstDowngrade.meshUploadBudget, REQUIRED_VISIBLE_BUDGET_FLOORS.meshUpload);
  assert.ok(autoMinimum.renderDistance < autoFirstDowngrade.renderDistance);
}

console.log("chunk loading closeout tests ok");

function presetSettings(presetId) {
  return presetId === AUTO_GRAPHICS_PRESET
    ? autoGraphicsTierSettings(DEFAULT_AUTO_GRAPHICS_TIER)
    : GRAPHICS_PRESETS[presetId];
}

function budgetsForSettings(settings) {
  return {
    generation: settings.generationBudget,
    decoration: settings.decorationBudget,
    lighting: settings.lightingBudget,
    meshBuild: settings.meshBuildBudget,
    meshUpload: settings.meshUploadBudget,
    save: settings.saveBudget,
    load: settings.generationBudget,
    unload: settings.generationBudget,
  };
}

function assertRequiredFloors(decision, label) {
  const floors = REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET[label] ||
    REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET.custom;
  assert.equal(decision.requiredBudgets.load, floors.load, `${label} reserves storage`);
  assert.equal(decision.requiredBudgets.generation, floors.generation, `${label} reserves generation`);
  assert.equal(decision.requiredBudgets.decoration, floors.decoration, `${label} reserves decoration`);
  assert.equal(decision.requiredBudgets.lighting, floors.lighting, `${label} reserves lighting`);
  assert.equal(decision.requiredBudgets.meshBuild, floors.meshBuild, `${label} reserves mesh build`);
  assert.equal(decision.requiredBudgets.meshUpload, floors.meshUpload, `${label} reserves mesh upload`);
}

function assertFixedRouteReachesDrawable(route, presetId) {
  const tracker = createChunkPipelineLatencyTracker();
  const enteredChunkKey = `${route.frames.at(-1).chunk.cx},${route.frames.at(-1).chunk.cz}`;
  const boundaryFrame = route.boundaryFrame;
  const samples = [
    {
      frame: boundaryFrame,
      storageReady: false,
      generated: false,
      lit: false,
      meshQueued: false,
      meshAccepted: false,
      uploaded: false,
      drawable: false,
    },
    {
      frame: boundaryFrame + 1,
      storageReady: true,
      generated: true,
      lit: false,
      meshQueued: false,
      meshAccepted: false,
      uploaded: false,
      drawable: false,
    },
    {
      frame: boundaryFrame + 2,
      storageReady: true,
      generated: true,
      lit: true,
      meshQueued: true,
      meshAccepted: true,
      uploaded: false,
      drawable: false,
    },
    {
      frame: boundaryFrame + 3,
      storageReady: true,
      generated: true,
      lit: true,
      meshQueued: true,
      meshAccepted: true,
      uploaded: true,
      drawable: true,
    },
  ];
  let summary = null;
  for (const sample of samples) {
    summary = updateChunkPipelineLatencyTracker(tracker, [{
      key: enteredChunkKey,
      ...sample,
    }], { frame: sample.frame });
  }

  assert.equal(summary.completed.storageReady, 1, `${presetId} route completes storage readiness`);
  assert.equal(summary.completed.generated, 1, `${presetId} route completes generation`);
  assert.equal(summary.completed.lit, 1, `${presetId} route completes lighting`);
  assert.equal(summary.completed.meshQueued, 1, `${presetId} route queues mesh work`);
  assert.equal(summary.completed.meshAccepted, 1, `${presetId} route accepts mesh work`);
  assert.equal(summary.completed.uploaded, 1, `${presetId} route completes upload`);
  assert.equal(summary.completed.drawable, 1, `${presetId} route becomes drawable`);
  assert.equal(summary.pending.drawable, 0, `${presetId} route has no drawable backlog after upload`);
}

function movementDecisionForPreset(presetId, queueOverrides = {}) {
  const settings = presetSettings(presetId);
  return new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: presetId,
    baseBudgets: budgetsForSettings(settings),
    queues: {
      storageLoadQueued: 0,
      generationQueued: 0,
      storageLoadInFlight: 0,
      storageLoadBudget: settings.generationBudget,
      generationWorkerCount: settings.workerCount,
      meshWorkerCount: settings.workerCount,
      ...queueOverrides,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });
}

function stationaryCatchupDecision(presetId) {
  const settings = presetSettings(presetId);
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  let decision;
  for (let frame = 0; frame < 30; frame += 1) {
    decision = scheduler.update({
      preset: presetId,
      baseBudgets: budgetsForSettings(settings),
      queues: {
        preloadStorageQueued: 16,
        preloadGenerationQueued: 16,
        storageLoadQueued: 16,
        generationQueued: 16,
        meshQueued: 4,
        meshUploadQueued: 4,
        storageLoadInFlight: 0,
        storageLoadBudget: settings.generationBudget,
        generationWorkerCount: settings.workerCount,
        meshWorkerCount: settings.workerCount,
      },
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 0,
      inputActive: false,
      movementInputActive: false,
      gameplayActive: true,
    });
  }
  return decision;
}
