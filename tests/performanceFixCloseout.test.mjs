import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  REQUIRED_VISIBLE_BUDGET_FLOORS,
  REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET,
  ChunkWorkScheduler,
} from "../src/core/chunkWorkScheduler.js";
import {
  ESTIMATED_RETAINED_CHUNK_BYTES,
  createLazyPreloadPlan,
} from "../src/core/chunkPreload.js";
import {
  buildChunkRetentionPressure,
  retainedChunkTargetForPreset,
} from "../src/core/chunkRetentionPressure.js";
import {
  createChunkBoundaryMovementRoute,
  createChunkPipelineLatencyTracker,
  updateChunkPipelineLatencyTracker,
} from "../src/core/terrainPipelineDiagnostics.js";
import {
  CUSTOM_GRAPHICS_PRESET,
  graphicsPresetSettings,
  normalizeGraphicsSettings,
} from "../src/storage/settings.js";
import { Chunk, SectionDirtyFlag } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

const FIXED_ROUTE_IN_RANGE_CHUNKS = 16;
const CUSTOM_ROUTE_SETTINGS = normalizeGraphicsSettings({
  preset: CUSTOM_GRAPHICS_PRESET,
  renderDistance: 5,
  simulationDistance: 4,
  generationBudget: 2,
  decorationBudget: 2,
  lightingBudget: 6,
  meshBuildBudget: 2,
  meshUploadBudget: 2,
  saveBudget: 24,
  workerCount: 3,
  pixelRatioCap: 1.25,
  terrainQuality: "balanced",
  particles: false,
  clouds: false,
  weather: false,
  fog: true,
  sectionOcclusion: false,
});

const CLOSEOUT_PRESETS = Object.freeze([
  Object.freeze({ id: "low", settings: graphicsPresetSettings("low"), loadedRatioLimit: 1.75 }),
  Object.freeze({ id: "medium", settings: graphicsPresetSettings("medium"), loadedRatioLimit: 2 }),
  Object.freeze({ id: "high", settings: graphicsPresetSettings("high"), loadedRatioLimit: 2.5 }),
  Object.freeze({ id: "ultra", settings: graphicsPresetSettings("ultra"), loadedRatioLimit: 3.25 }),
  Object.freeze({ id: "custom", settings: CUSTOM_ROUTE_SETTINGS, loadedRatioLimit: 2.25 }),
]);

for (const preset of CLOSEOUT_PRESETS) {
  const route = createChunkBoundaryMovementRoute({
    startChunkX: 0,
    startChunkZ: 0,
    axis: "x",
    direction: 1,
    framesBeforeBoundary: 3,
    framesAfterBoundary: 4,
  });

  assert.notEqual(
    route.frames[0].chunk.cx,
    route.frames.at(-1).chunk.cx,
    `${preset.id} fixed route crosses a chunk boundary`,
  );

  assertRequiredVisibleTerrainProgresses(preset, route);
  assertRecoveryKeepsRequiredAndCleanupBudgets(preset);
  assertRetainedTargetPolicy(preset);
  assertRetainedCleanupDrainsTowardTarget(preset);
}

{
  const low = movementDecisionForPreset(CLOSEOUT_PRESETS[0]);
  const medium = movementDecisionForPreset(CLOSEOUT_PRESETS[1]);
  const high = movementDecisionForPreset(CLOSEOUT_PRESETS[2]);
  const ultra = movementDecisionForPreset(CLOSEOUT_PRESETS[3]);

  assert.equal(low.preloadBudgets.load, 0, "Low disables movement preload storage");
  assert.equal(low.preloadBudgets.generation, 0, "Low disables movement preload generation");
  assert.ok(low.requiredBudgets.meshBuild > 0, "Low keeps required-visible mesh repair alive");
  assert.ok(low.requiredBudgets.meshUpload > 0, "Low keeps required-visible upload repair alive");

  assert.equal(medium.preloadBudgets.load, 1, "Medium keeps one bounded storage preload slot when required floors fit");
  assert.equal(medium.preloadBudgets.generation, 1, "Medium keeps one bounded generation preload slot when required floors fit");
  assert.ok(medium.budgets.load <= medium.baseBudgets.load, "Medium does not exceed its movement storage cap");
  assert.ok(medium.budgets.generation <= medium.baseBudgets.generation, "Medium does not exceed its movement generation cap");

  assert.ok(high.preloadBudgets.load >= medium.preloadBudgets.load, "High allows at least Medium preload storage");
  assert.ok(high.preloadBudgets.generation >= medium.preloadBudgets.generation, "High allows at least Medium preload generation");
  assert.ok(ultra.preloadBudgets.load >= high.preloadBudgets.load, "Ultra allows at least High preload storage");
  assert.ok(ultra.preloadBudgets.generation >= high.preloadBudgets.generation, "Ultra allows at least High preload generation");
  assert.ok(high.budgets.meshUpload <= high.baseBudgets.meshUpload, "High does not bypass upload cap under movement");
  assert.ok(ultra.budgets.meshUpload <= ultra.baseBudgets.meshUpload, "Ultra does not bypass upload cap under movement");
}

{
  const mediumSettings = CLOSEOUT_PRESETS.find((preset) => preset.id === "medium").settings;
  const healthyMediumPlan = createLazyPreloadPlan({
    requiredBacklog: 0,
    preloadBudgets: {
      load: mediumSettings.generationBudget,
      generation: mediumSettings.generationBudget,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    directionSource: "movement+look",
  });
  assert.equal(healthyMediumPlan.adjacent, true, "Medium keeps adjacent preload on healthy frames");
  assert.equal(healthyMediumPlan.directional, true, "Medium keeps directional preload on healthy frames");

  const movingMediumPlan = createLazyPreloadPlan({
    requiredBacklog: 0,
    preloadBudgets: {
      load: mediumSettings.generationBudget,
      generation: mediumSettings.generationBudget,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    directionSource: "movement+look",
    movingFast: true,
  });
  assert.equal(movingMediumPlan.adjacent, true, "Medium keeps the adjacent movement buffer");
  assert.equal(movingMediumPlan.directional, false, "Medium throttles speculative directional preload while moving");
}

{
  const closeout = readFileSync(new URL("../PERFORMANCE_FIX_CLOSEOUT.md", import.meta.url), "utf8");
  for (const label of ["Low", "Medium", "High", "Ultra", "Custom"]) {
    assert.match(closeout, new RegExp(`\\| ${label} \\| Covered \\|`), `${label} closeout row is documented`);
  }
  for (const followUp of ["PFX-F01", "PFX-F02", "PFX-F03"]) {
    assert.match(closeout, new RegExp(`${followUp}:`), `${followUp} follow-up is documented`);
  }
}

console.log("performance fix closeout tests ok");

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

function floorsForPreset(presetId) {
  return REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET[presetId] ??
    REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET.custom ??
    REQUIRED_VISIBLE_BUDGET_FLOORS;
}

function movementDecisionForPreset(preset) {
  return new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: preset.id,
    baseBudgets: budgetsForSettings(preset.settings),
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
      storageLoadBudget: preset.settings.generationBudget,
      generationWorkerCount: preset.settings.workerCount,
      meshWorkerCount: preset.settings.workerCount,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });
}

function assertRequiredVisibleTerrainProgresses(preset, route) {
  const decision = movementDecisionForPreset(preset);
  const floors = floorsForPreset(preset.id);
  assert.equal(decision.reason, "player-moving", `${preset.id} fixed route is active movement`);
  assert.equal(decision.throttleReason, "required-visible", `${preset.id} prioritizes required terrain`);
  assert.equal(decision.requiredBudgets.load, floors.load, `${preset.id} reserves storage`);
  assert.equal(decision.requiredBudgets.generation, floors.generation, `${preset.id} reserves generation`);
  assert.equal(decision.requiredBudgets.decoration, floors.decoration, `${preset.id} reserves decoration`);
  assert.equal(decision.requiredBudgets.lighting, floors.lighting, `${preset.id} reserves lighting`);
  assert.equal(decision.requiredBudgets.meshBuild, floors.meshBuild, `${preset.id} reserves mesh`);
  assert.equal(decision.requiredBudgets.meshUpload, floors.meshUpload, `${preset.id} reserves upload`);
  assert.equal(decision.zeroBudgetBlockers.total, 0, `${preset.id} has no required-visible zero-budget blockers`);

  const tracker = createChunkPipelineLatencyTracker();
  const enteredChunkKey = `${route.frames.at(-1).chunk.cx},${route.frames.at(-1).chunk.cz}`;
  const boundaryFrame = route.boundaryFrame;
  const samples = [
    { frame: boundaryFrame, storageReady: false, generated: false, lit: false, meshQueued: false, meshAccepted: false, uploaded: false, drawable: false },
    { frame: boundaryFrame + 1, storageReady: true, generated: true, lit: false, meshQueued: false, meshAccepted: false, uploaded: false, drawable: false },
    { frame: boundaryFrame + 2, storageReady: true, generated: true, lit: true, meshQueued: true, meshAccepted: true, uploaded: false, drawable: false },
    { frame: boundaryFrame + 3, storageReady: true, generated: true, lit: true, meshQueued: true, meshAccepted: true, uploaded: true, drawable: true },
    { frame: boundaryFrame + 4, storageReady: true, generated: true, lit: true, meshQueued: false, meshAccepted: true, uploaded: true, drawable: true },
  ];
  let summary = null;
  for (const sample of samples) {
    summary = updateChunkPipelineLatencyTracker(tracker, [{ key: enteredChunkKey, ...sample }], { frame: sample.frame });
  }

  assert.equal(summary.completed.storageReady, 1, `${preset.id} route completes storage readiness`);
  assert.equal(summary.completed.generated, 1, `${preset.id} route completes generation`);
  assert.equal(summary.completed.lit, 1, `${preset.id} route completes lighting`);
  assert.equal(summary.completed.meshQueued, 1, `${preset.id} route queues mesh`);
  assert.equal(summary.completed.meshAccepted, 1, `${preset.id} route accepts mesh`);
  assert.equal(summary.completed.uploaded, 1, `${preset.id} route uploads mesh`);
  assert.equal(summary.completed.drawable, 1, `${preset.id} route becomes drawable`);
  assert.equal(summary.pending.drawable, 0, `${preset.id} has no drawable backlog after stopping`);
}

function assertRecoveryKeepsRequiredAndCleanupBudgets(preset) {
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  const queues = {
    hardStorageQueued: 1,
    hardGenerationQueued: 1,
    hardDecorationQueued: 1,
    hardLightingQueued: 1,
    hardMeshQueued: 1,
    hardMeshUploadQueued: 1,
    preloadStorageQueued: 16,
    preloadGenerationQueued: 16,
    preloadLightingQueued: 16,
    storageLoadQueued: 16,
    generationQueued: 16,
    decorationQueued: 4,
    lightingQueued: 8,
    meshQueued: 8,
    meshUploadQueued: 4,
    unloadQueued: 4,
    saveRecoveryQueued: 2,
    gpuReleaseQueued: 2,
    storageLoadInFlight: 0,
    storageLoadBudget: preset.settings.generationBudget,
    generationWorkerCount: preset.settings.workerCount,
    meshWorkerCount: preset.settings.workerCount,
  };
  const pressure = {
    retainedChunksOverTarget: 12,
    retainedMemoryOverTargetBytes: 12 * ESTIMATED_RETAINED_CHUNK_BYTES,
    terrainGpuMemoryOverTargetBytes: 6 * ESTIMATED_RETAINED_CHUNK_BYTES,
    estimatedChunkBytes: ESTIMATED_RETAINED_CHUNK_BYTES,
  };
  scheduler.update({
    preset: preset.id,
    baseBudgets: budgetsForSettings(preset.settings),
    queues,
    pressure,
    frameTimeMs: 20,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  const decision = scheduler.update({
    preset: preset.id,
    baseBudgets: budgetsForSettings(preset.settings),
    queues,
    pressure,
    frameTimeMs: 20,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  const floors = floorsForPreset(preset.id);

  assert.equal(decision.recoveryMode, true, `${preset.id} enters recovery on sustained over-budget pressure`);
  assert.equal(decision.preloadBudgets.load, 0, `${preset.id} recovery disables preload storage`);
  assert.equal(decision.preloadBudgets.generation, 0, `${preset.id} recovery disables preload generation`);
  assert.equal(decision.preloadBudgets.lighting, 0, `${preset.id} recovery disables preload lighting`);
  assert.equal(decision.requiredBudgets.load, floors.load, `${preset.id} recovery keeps storage floor`);
  assert.equal(decision.requiredBudgets.generation, floors.generation, `${preset.id} recovery keeps generation floor`);
  assert.equal(decision.requiredBudgets.decoration, floors.decoration, `${preset.id} recovery keeps decoration floor`);
  assert.equal(decision.requiredBudgets.lighting, floors.lighting, `${preset.id} recovery keeps lighting floor`);
  assert.equal(decision.requiredBudgets.meshBuild, floors.meshBuild, `${preset.id} recovery keeps mesh floor`);
  assert.equal(decision.requiredBudgets.meshUpload, floors.meshUpload, `${preset.id} recovery keeps upload floor`);
  assert.ok(decision.budgets.unload > 0, `${preset.id} recovery keeps unload/GPU-release budget`);
  assert.ok(decision.budgets.save > 0, `${preset.id} recovery keeps save-unblock budget`);
  assert.equal(decision.zeroBudgetBlockers.total, 0, `${preset.id} recovery does not starve required-visible terrain`);
}

function assertRetainedTargetPolicy(preset) {
  const target = retainedChunkTargetForPreset(
    { preset: preset.id },
    { renderDistanceChunks: FIXED_ROUTE_IN_RANGE_CHUNKS },
    {
      cap: 192,
      memoryCapBytes: 96 * 1024 * 1024,
      estimatedChunkBytes: ESTIMATED_RETAINED_CHUNK_BYTES,
    },
  );
  const loadedToInRangeAtTarget = (FIXED_ROUTE_IN_RANGE_CHUNKS + target.retainedTarget) /
    FIXED_ROUTE_IN_RANGE_CHUNKS;
  assert.ok(
    loadedToInRangeAtTarget <= preset.loadedRatioLimit,
    `${preset.id} retained target keeps fixed-route loaded/in-range ratio bounded`,
  );

  const pressure = buildChunkRetentionPressure({
    preset: preset.id,
    loadedChunks: FIXED_ROUTE_IN_RANGE_CHUNKS + target.retainedTarget + 3,
    renderStats: {
      renderDistanceChunks: FIXED_ROUTE_IN_RANGE_CHUNKS,
      visibleChunks: 8,
      drawnChunks: 6,
    },
    retainedStats: {
      cap: 192,
      memoryCapBytes: 96 * 1024 * 1024,
      estimatedChunkBytes: ESTIMATED_RETAINED_CHUNK_BYTES,
      estimatedBytes: (target.retainedTarget + 3) * ESTIMATED_RETAINED_CHUNK_BYTES,
    },
    scopeStats: {
      expectedHardScopeChunks: FIXED_ROUTE_IN_RANGE_CHUNKS,
      loadedHardScopeChunks: FIXED_ROUTE_IN_RANGE_CHUNKS,
      retainedChunks: target.retainedTarget + 3,
    },
  });
  assert.equal(pressure.pressureState, "over-cap", `${preset.id} over-target route reports retained pressure`);
  assert.ok(pressure.retainedOverTarget > 0, `${preset.id} reports retained overage`);
  assert.ok(pressure.retainedMemoryOverTargetBytes > 0, `${preset.id} reports retained memory overage`);
}

function assertRetainedCleanupDrainsTowardTarget(preset) {
  const target = retainedChunkTargetForPreset(
    { preset: preset.id },
    { renderDistanceChunks: FIXED_ROUTE_IN_RANGE_CHUNKS },
    {
      cap: 64,
      memoryCapBytes: 64 * ESTIMATED_RETAINED_CHUNK_BYTES,
      estimatedChunkBytes: ESTIMATED_RETAINED_CHUNK_BYTES,
    },
  );
  const retainedCount = target.retainedTarget + 3;
  const world = new World(91000 + target.retainedTarget);
  for (let index = 0; index < retainedCount; index += 1) {
    const chunk = new Chunk(20 + index, 0);
    world.chunks.set(`${chunk.cx},${chunk.cz}`, chunk);
    chunk.clearDirty(SectionDirtyFlag.ALL);
    chunk.clearDirtySections(SectionDirtyFlag.ALL);
  }
  const retainedInfo = (chunk) => (
    chunk.cx >= 20 ? {
      estimatedBytes: ESTIMATED_RETAINED_CHUNK_BYTES,
      distance: chunk.cx,
    } : null
  );

  for (let frame = 0; frame < 12; frame += 1) {
    world.pruneChunksAround([0, 64, 0], 8, null, {
      maxUnloads: 2,
      retainedCountCap: target.retainedTarget,
      retainedMemoryBytesCap: target.retainedMemoryTargetBytes,
      getRetainedChunkInfo: retainedInfo,
      frame,
    });
  }

  assert.ok(
    world.chunks.size <= target.retainedTarget,
    `${preset.id} retained chunks trend back to target after cleanup frames`,
  );
  assert.equal(world.getUnloadStats().retainedOverCap, 0, `${preset.id} retained overage clears`);
}
