import assert from "node:assert/strict";
import {
  CHUNK_WORK_CATCHUP_BUDGET_CAPS_BY_PRESET,
  CHUNK_WORK_PRESET_BUDGETS,
  INTERACTIVE_REPAIR_BUDGET_FLOORS,
  REQUIRED_VISIBLE_BUDGET_FLOORS,
  REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET,
  ChunkWorkScheduler,
  effectiveChunkSchedulerFrameTimeMs,
} from "../src/core/chunkWorkScheduler.js";
import { GRAPHICS_PRESETS } from "../src/storage/settings.js";

const baseBudgets = {
  generation: 2,
  decoration: 2,
  lighting: 4,
  meshBuild: 2,
  meshUpload: 2,
  save: 8,
  load: 2,
  unload: 2,
};

const zeroBaseBudgets = {
  generation: 0,
  decoration: 0,
  lighting: 0,
  meshBuild: 0,
  meshUpload: 0,
  save: 4,
  load: 0,
  unload: 0,
};

const pendingQueues = {
  generationQueued: 8,
  decorationQueued: 4,
  lightingQueued: 4,
  meshQueued: 6,
  meshUploadQueued: 3,
  saveQueued: 2,
  storageLoadQueued: 5,
  storageLoadInFlight: 0,
  storageLoadBudget: 2,
  unloadQueued: 1,
  generationInFlight: 0,
  generationWorkerCount: 2,
  meshInFlight: 0,
  meshWorkerCount: 2,
};

assert.equal(
  effectiveChunkSchedulerFrameTimeMs({
    frameIntervalMs: 33.5,
    frameWorkTimeMs: 8,
    frameBudgetMs: 1000 / 30,
  }),
  8,
  "normal capped-frame jitter keeps scheduling based on measured work time",
);

assert.equal(
  effectiveChunkSchedulerFrameTimeMs({
    frameIntervalMs: 200,
    frameWorkTimeMs: 8,
    frameBudgetMs: 1000 / 30,
  }),
  200,
  "large frame interval drops are visible to chunk scheduling",
);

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

function requiredFloorsForPreset(presetId) {
  return REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET[presetId] || REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET.custom;
}

for (const presetId of ["low", "medium", "high", "ultra"]) {
  assert.deepEqual(
    CHUNK_WORK_PRESET_BUDGETS[presetId],
    budgetsForPreset(presetId),
    `${presetId} scheduler total budgets match the graphics preset`,
  );
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: presetId,
    baseBudgets: budgetsForPreset(presetId),
    queues: {},
    frameTimeMs: 8,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  assert.deepEqual(
    decision.budgetCaps,
    CHUNK_WORK_CATCHUP_BUDGET_CAPS_BY_PRESET[presetId],
    `${presetId} exposes preset-aware catch-up caps`,
  );
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  let decision;
  for (let frame = 0; frame < 30; frame += 1) {
    decision = scheduler.update({
      baseBudgets,
      queues: pendingQueues,
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 0,
      inputActive: false,
      movementInputActive: false,
      gameplayActive: true,
    });
  }

  assert.equal(decision.tier, "catchup");
  assert.equal(decision.reason, "stationary-under-budget");
  assert.ok(decision.budgets.generation > baseBudgets.generation);
  assert.ok(decision.budgets.meshBuild > baseBudgets.meshBuild);
  assert.ok(decision.budgets.meshUpload > baseBudgets.meshUpload);
  assert.ok(decision.budgets.load > baseBudgets.load);
  assert.ok(decision.budgets.save > baseBudgets.save);
  assert.ok(decision.budgets.generation <= decision.budgetCaps.generation);
  assert.ok(decision.budgets.meshBuild <= decision.budgetCaps.meshBuild);
  assert.ok(decision.budgets.meshUpload <= decision.budgetCaps.meshUpload);
  assert.ok(decision.budgets.load <= decision.budgetCaps.load);
  assert.ok(decision.budgets.save <= decision.budgetCaps.save);
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  let decision;
  for (let frame = 0; frame < 30; frame += 1) {
    decision = scheduler.update({
      baseBudgets,
      queues: pendingQueues,
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 0,
      inputActive: false,
      movementInputActive: false,
      gameplayActive: false,
    });
  }

  assert.equal(decision.reason, "not-gameplay");
  assert.equal(decision.stationaryFrames, 0);
  assert.equal(decision.underBudgetFrames, 0);
  assert.equal(decision.overBudgetFrames, 0);
  assert.notEqual(decision.tier, "catchup");
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  let decision;
  for (let frame = 0; frame < 30; frame += 1) {
    decision = scheduler.update({
      baseBudgets,
      queues: {
        preloadStorageQueued: 8,
        preloadGenerationQueued: 8,
        storageLoadQueued: 8,
        storageLoadInFlight: 0,
        storageLoadBudget: baseBudgets.load,
      },
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 0,
      inputActive: false,
      movementInputActive: false,
      gameplayActive: true,
    });
  }

  assert.equal(decision.tier, "catchup");
  assert.equal(decision.reason, "stationary-under-budget");
  assert.equal(decision.throttleReason, "preload");
  assert.equal(decision.preloadThrottleReason, "none");
  assert.ok(decision.budgets.load > baseBudgets.load, "stationary catch-up boosts preload storage");
  assert.ok(decision.budgets.generation > baseBudgets.generation, "stationary catch-up boosts preload generation");
  assert.equal(decision.preloadBudgets.load, decision.budgets.load);
  assert.equal(decision.preloadBudgets.generation, decision.budgets.generation);
  assert.ok(decision.budgets.load <= decision.budgetCaps.load, "preload storage catch-up stays under the preset cap");
  assert.ok(
    decision.budgets.generation <= decision.budgetCaps.generation,
    "preload generation catch-up stays under the preset cap",
  );
}

{
  const stationaryScheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  let stationaryDecision;
  for (let frame = 0; frame < 30; frame += 1) {
    stationaryDecision = stationaryScheduler.update({
      baseBudgets,
      queues: {
        preloadStorageQueued: 8,
        preloadGenerationQueued: 8,
        storageLoadQueued: 8,
        generationQueued: 8,
        storageLoadInFlight: 0,
        storageLoadBudget: baseBudgets.load,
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
    baseBudgets,
    queues: {
      preloadStorageQueued: 8,
      preloadGenerationQueued: 8,
      storageLoadQueued: 8,
      generationQueued: 8,
      storageLoadInFlight: 0,
      storageLoadBudget: baseBudgets.load,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.equal(movingDecision.tier, "throttled");
  assert.equal(movingDecision.reason, "player-moving");
  assert.equal(movingDecision.preloadThrottleReason, "input-active");
  assert.ok(
    stationaryDecision.preloadBudgets.load > movingDecision.preloadBudgets.load,
    "standing still drains preload storage faster than moving",
  );
  assert.ok(
    stationaryDecision.preloadBudgets.generation > movingDecision.preloadBudgets.generation,
    "standing still drains preload generation faster than moving",
  );
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  const decision = scheduler.update({
    baseBudgets,
    queues: pendingQueues,
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "throttled");
  assert.equal(decision.reason, "player-moving");
  assert.equal(decision.throttleReason, "upload");
  assert.equal(decision.overBudget, false);
  assert.equal(decision.severeOverBudget, false);
  assert.ok(decision.budgets.generation < baseBudgets.generation);
  assert.ok(decision.budgets.meshBuild < baseBudgets.meshBuild);
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  let decision = scheduler.update({
    baseBudgets,
    queues: pendingQueues,
    frameTimeMs: 18,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  assert.equal(decision.overBudget, true, "first over-budget frame is exposed immediately");
  assert.equal(decision.severeOverBudget, false);
  assert.equal(decision.preloadBudgets.load, 0, "first over-budget frame suppresses preload load budget");
  assert.equal(decision.preloadBudgets.generation, 0, "first over-budget frame suppresses preload generation budget");

  decision = scheduler.update({
    baseBudgets,
    queues: pendingQueues,
    frameTimeMs: 18,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "recovery");
  assert.equal(decision.state, "recovery");
  assert.equal(decision.reason, "over-budget-recovery");
  assert.equal(decision.recoveryMode, true);
  assert.equal(decision.recoverySubsystem, "unload");
  assert.equal(decision.recoveryBlocker, "unload");
  assert.ok(decision.budgets.generation < baseBudgets.generation);
  assert.ok(decision.budgets.meshUpload < baseBudgets.meshUpload);
  assert.equal(decision.preloadBudgets.load, 0, "recovery keeps optional preload storage disabled");
  assert.equal(decision.preloadBudgets.generation, 0, "recovery keeps optional preload generation disabled");
  assert.equal(decision.preloadBudgets.lighting, 0, "recovery keeps optional preload lighting disabled");
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  const movingDecision = scheduler.update({
    baseBudgets: zeroBaseBudgets,
    queues: {
      unloadQueued: 12,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });
  assert.equal(movingDecision.reason, "player-moving");
  assert.equal(movingDecision.budgets.unload, 1, "movement throttling keeps chunk cleanup alive");

  scheduler.update({
    baseBudgets: zeroBaseBudgets,
    queues: {
      unloadQueued: 12,
    },
    frameTimeMs: 24,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  const overBudgetDecision = scheduler.update({
    baseBudgets: zeroBaseBudgets,
    queues: {
      unloadQueued: 12,
    },
    frameTimeMs: 24,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  assert.equal(overBudgetDecision.tier, "recovery");
  assert.equal(overBudgetDecision.reason, "over-budget-recovery");
  assert.equal(overBudgetDecision.budgets.unload, 1, "over-budget frames still make cleanup progress");
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  const decision = scheduler.update({
    baseBudgets,
    queues: {
      ...pendingQueues,
      hardStorageQueued: 2,
      hardGenerationQueued: 1,
      hardMeshQueued: 1,
      hardMeshUploadQueued: 1,
      preloadStorageQueued: 20,
      preloadGenerationQueued: 20,
      saveRecoveryQueued: 3,
      gpuReleaseQueued: 1,
      storageLoadQueued: 20,
      generationQueued: 20,
    },
    frameTimeMs: 24,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "recovery");
  assert.equal(decision.state, "recovery");
  assert.equal(decision.reason, "over-budget-recovery");
  assert.equal(decision.recoveryMode, true);
  assert.equal(decision.recoveryPending, true);
  assert.equal(decision.recoverySubsystem, "required-visible");
  assert.equal(decision.recoverySubsystemCode, 1);
  assert.equal(decision.recoveryBlocker, "storage");
  assert.equal(decision.recoveryBlockerCode, 1);
  assert.equal(decision.preloadBudgets.load, 0, "recovery disables optional preload storage");
  assert.equal(decision.preloadBudgets.generation, 0, "recovery disables optional preload generation");
  assert.equal(decision.preloadBudgets.lighting, 0, "recovery disables optional preload lighting");
  assert.ok(decision.budgets.load >= 1, "recovery preserves required-visible storage repair");
  assert.ok(decision.budgets.generation >= 1, "recovery preserves required-visible generation repair");
  assert.ok(decision.budgets.meshBuild >= 1, "recovery preserves required-visible mesh repair");
  assert.ok(decision.budgets.meshUpload >= 1, "recovery preserves required-visible upload repair");
  assert.ok(decision.budgets.unload >= 1, "recovery preserves unload cleanup");
  assert.ok(decision.budgets.save >= 4, "recovery preserves save progress that unblocks unload");
  assert.equal(decision.budgets.lighting, 0, "noncritical lighting stays paused when no required lighting is queued");
  assert.equal(decision.lightingLaneBudgets.preload, 0, "recovery reports no preload lighting budget");
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  const recoveryQueues = {
    hardStorageQueued: 1,
    hardGenerationQueued: 1,
    hardDecorationQueued: 1,
    hardLightingQueued: 1,
    hardMeshQueued: 1,
    hardMeshUploadQueued: 1,
    preloadStorageQueued: 24,
    preloadGenerationQueued: 24,
    preloadLightingQueued: 24,
    storageLoadQueued: 24,
    generationQueued: 24,
    decorationQueued: 8,
    lightingQueued: 24,
    meshQueued: 24,
    meshUploadQueued: 8,
    saveRecoveryQueued: 6,
    unloadQueued: 12,
    gpuReleaseQueued: 4,
    storageLoadInFlight: 0,
    storageLoadBudget: baseBudgets.load,
    generationInFlight: 0,
    generationWorkerCount: 2,
    meshInFlight: 0,
    meshWorkerCount: 2,
  };
  const recoveryPressure = {
    retainedChunksOverTarget: 24,
    retainedMemoryOverTargetBytes: 24 * 256 * 1024,
    terrainGpuMemoryOverTargetBytes: 12 * 256 * 1024,
    estimatedChunkBytes: 256 * 1024,
  };

  const firstOverBudgetDecision = scheduler.update({
    preset: "medium",
    baseBudgets,
    queues: recoveryQueues,
    pressure: recoveryPressure,
    frameTimeMs: 20,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(firstOverBudgetDecision.overBudget, true);
  assert.equal(firstOverBudgetDecision.recoveryMode, false);
  assert.equal(firstOverBudgetDecision.preloadBudgets.load, 0, "over-budget pressure drops preload storage first");
  assert.equal(firstOverBudgetDecision.preloadBudgets.generation, 0, "over-budget pressure drops preload generation first");
  assert.equal(firstOverBudgetDecision.preloadBudgets.lighting, 0, "over-budget pressure drops preload lighting first");
  assert.ok(firstOverBudgetDecision.requiredBudgets.load > 0, "required storage floor survives first over-budget frame");
  assert.ok(firstOverBudgetDecision.requiredBudgets.generation > 0, "required generation floor survives first over-budget frame");
  assert.ok(firstOverBudgetDecision.requiredBudgets.meshBuild > 0, "required mesh floor survives first over-budget frame");
  assert.ok(firstOverBudgetDecision.requiredBudgets.meshUpload > 0, "required upload floor survives first over-budget frame");
  assert.ok(firstOverBudgetDecision.budgets.unload > 0, "cleanup floor survives first over-budget frame");
  assert.ok(firstOverBudgetDecision.budgets.save > 0, "save recovery floor survives first over-budget frame");

  const recoveryDecision = scheduler.update({
    preset: "medium",
    baseBudgets,
    queues: recoveryQueues,
    pressure: recoveryPressure,
    frameTimeMs: 20,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(recoveryDecision.tier, "recovery");
  assert.equal(recoveryDecision.reason, "over-budget-recovery");
  assert.equal(recoveryDecision.recoveryMode, true);
  assert.equal(recoveryDecision.budgetPressureSource, "mixed");
  assert.equal(recoveryDecision.preloadBudgets.load, 0, "recovery keeps preload storage shut off");
  assert.equal(recoveryDecision.preloadBudgets.generation, 0, "recovery keeps preload generation shut off");
  assert.equal(recoveryDecision.preloadBudgets.lighting, 0, "recovery keeps preload lighting shut off");
  assert.equal(recoveryDecision.laneBudgets.preload.load, 0);
  assert.equal(recoveryDecision.laneBudgets.preload.generation, 0);
  assert.equal(recoveryDecision.laneBudgets.preload.lighting, 0);
  assert.equal(recoveryDecision.laneBudgets.preload.meshBuild, 0);
  assert.equal(recoveryDecision.laneBudgets.preload.meshUpload, 0);
  assert.equal(recoveryDecision.laneBudgets.background.load, 0, "recovery does not leave background storage budget");
  assert.equal(recoveryDecision.laneBudgets.background.generation, 0, "recovery does not leave background generation budget");
  assert.equal(recoveryDecision.laneBudgets.background.decoration, 0, "recovery does not leave background decoration budget");
  assert.equal(recoveryDecision.laneBudgets.background.lighting, 0, "recovery does not leave background lighting budget");
  assert.equal(recoveryDecision.laneBudgets.background.meshBuild, 0, "recovery does not leave background mesh budget");
  assert.equal(recoveryDecision.laneBudgets.background.meshUpload, 0, "recovery does not leave background upload budget");
  assert.equal(recoveryDecision.requiredBudgets.load, REQUIRED_VISIBLE_BUDGET_FLOORS.load);
  assert.equal(recoveryDecision.requiredBudgets.generation, REQUIRED_VISIBLE_BUDGET_FLOORS.generation);
  assert.equal(recoveryDecision.requiredBudgets.decoration, REQUIRED_VISIBLE_BUDGET_FLOORS.decoration);
  assert.equal(recoveryDecision.requiredBudgets.lighting, REQUIRED_VISIBLE_BUDGET_FLOORS.lighting);
  assert.equal(recoveryDecision.requiredBudgets.meshBuild, REQUIRED_VISIBLE_BUDGET_FLOORS.meshBuild);
  assert.equal(recoveryDecision.requiredBudgets.meshUpload, REQUIRED_VISIBLE_BUDGET_FLOORS.meshUpload);
  assert.ok(recoveryDecision.budgets.load >= recoveryDecision.requiredBudgets.load);
  assert.ok(recoveryDecision.budgets.generation >= recoveryDecision.requiredBudgets.generation);
  assert.ok(recoveryDecision.budgets.decoration >= recoveryDecision.requiredBudgets.decoration);
  assert.ok(recoveryDecision.budgets.lighting >= recoveryDecision.requiredBudgets.lighting);
  assert.ok(recoveryDecision.budgets.meshBuild >= recoveryDecision.requiredBudgets.meshBuild);
  assert.ok(recoveryDecision.budgets.meshUpload >= recoveryDecision.requiredBudgets.meshUpload);
  assert.ok(recoveryDecision.budgets.unload > 0, "unload/GPU release recovery budget remains available");
  assert.ok(recoveryDecision.budgets.save > 0, "save recovery budget remains available");
  assert.equal(recoveryDecision.zeroBudgetBlockers.total, 0, "required-visible terrain can still progress");
}

{
  const healthyDecision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets,
    queues: {
      lightingQueued: 12,
      preloadLightingQueued: 12,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(healthyDecision.preloadBudgets.lighting, baseBudgets.lighting);
  assert.equal(healthyDecision.laneBudgets.preload.lighting, baseBudgets.lighting);
  assert.equal(healthyDecision.laneBudgets.background.lighting, 0);
  assert.equal(healthyDecision.lightingLaneBudgets.preload, baseBudgets.lighting);

  const pressureDecision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets,
    queues: {
      lightingQueued: 12,
      preloadLightingQueued: 12,
      unloadQueued: 1,
    },
    pressure: {
      retainedChunksOverTarget: 8,
      estimatedChunkBytes: 256 * 1024,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(pressureDecision.reason, "memory-pressure");
  assert.equal(pressureDecision.preloadBudgets.lighting, 0, "retained pressure throttles preload lighting");
  assert.equal(pressureDecision.laneBudgets.preload.lighting, 0);
  assert.equal(pressureDecision.lightingLaneBudgets.preload, 0);
}

{
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets: zeroBaseBudgets,
    queues: {
      boundaryRequiredLightingQueued: 1,
      lightingQueued: 1,
    },
    frameTimeMs: 24,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "recovery");
  assert.equal(decision.recoveryMode, true);
  assert.equal(decision.recoverySubsystem, "required-visible");
  assert.equal(decision.recoveryBlocker, "lighting");
  assert.equal(decision.budgets.lighting, REQUIRED_VISIBLE_BUDGET_FLOORS.lighting);
  assert.equal(decision.requiredBudgets.lighting, REQUIRED_VISIBLE_BUDGET_FLOORS.lighting);
  assert.equal(decision.preloadBudgets.lighting, 0);
  assert.equal(decision.lightingLaneBudgets.boundaryRequired, REQUIRED_VISIBLE_BUDGET_FLOORS.lighting);
  assert.equal(decision.zeroBudgetBlockers.lighting, 0);
}

{
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets,
    queues: {
      preloadStorageQueued: 20,
      preloadGenerationQueued: 20,
      storageLoadQueued: 20,
      generationQueued: 20,
    },
    frameTimeMs: 24,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "paused");
  assert.equal(decision.reason, "frame-over-budget");
  assert.equal(decision.recoveryMode, false);
  assert.equal(decision.preloadBudgets.load, 0);
  assert.equal(decision.preloadBudgets.generation, 0);
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  const decision = scheduler.update({
    baseBudgets,
    queues: {
      ...pendingQueues,
      generationInFlight: 2,
      generationWorkerCount: 2,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 0,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "base");
  assert.equal(decision.reason, "worker-saturated");
  assert.deepEqual(decision.budgets, baseBudgets);
  assert.equal(decision.throttleReason, "upload");
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  let decision;
  for (let frame = 0; frame < 30; frame += 1) {
    decision = scheduler.update({
      baseBudgets,
      queues: {
        ...pendingQueues,
        storageLoadQueued: 0,
        storageLoadInFlight: 2,
        storageLoadBudget: 2,
      },
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 0,
      gameplayActive: true,
    });
  }

  assert.equal(decision.tier, "catchup");
  assert.equal(decision.reason, "stationary-under-budget");
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  const decision = scheduler.update({
    baseBudgets,
    queues: {
      ...pendingQueues,
      interactiveLightingQueued: 3,
      meshRepairQueued: 2,
      meshUploadRepairQueued: 1,
      interactiveRepairQueued: 2,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "throttled");
  assert.equal(decision.reason, "player-moving");
  assert.equal(decision.throttleReason, "interactive-repair");
  assert.ok(decision.budgets.generation < baseBudgets.generation);
  assert.ok(decision.budgets.load < baseBudgets.load);
  assert.ok(decision.budgets.lighting >= 1);
  assert.ok(decision.budgets.meshBuild >= 1);
  assert.ok(decision.budgets.meshUpload >= 1);
}

{
  for (const presetId of ["low", "medium"]) {
    const presetBudgets = budgetsForPreset(presetId);
    const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
    const decision = scheduler.update({
      preset: presetId,
      baseBudgets: presetBudgets,
      queues: {
        ...pendingQueues,
        generationQueued: 16,
        storageLoadQueued: 12,
        lightingQueued: 64,
        interactiveLightingQueued: 8,
        meshQueued: 12,
        meshRepairQueued: 3,
        meshUploadQueued: 8,
        meshUploadRepairQueued: 2,
        interactiveRepairQueued: 3,
      },
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 5,
      inputActive: true,
      movementInputActive: true,
      gameplayActive: true,
    });

    assert.equal(decision.tier, "throttled", `${presetId} streaming is throttled while moving`);
    assert.equal(decision.throttleReason, "interactive-repair", `${presetId} reports repair as the active throttle`);
    assert.ok(
      decision.budgets.lighting >= INTERACTIVE_REPAIR_BUDGET_FLOORS.lighting,
      `${presetId} reserves a lighting floor for edit repair`,
    );
    assert.ok(
      decision.budgets.meshBuild >= INTERACTIVE_REPAIR_BUDGET_FLOORS.meshBuild,
      `${presetId} reserves a mesh-build floor for edit repair`,
    );
    assert.ok(
      decision.budgets.meshUpload >= INTERACTIVE_REPAIR_BUDGET_FLOORS.meshUpload,
      `${presetId} reserves an upload floor for edit repair`,
    );
    assert.ok(
      decision.budgets.generation <= Math.floor(presetBudgets.generation * 0.5),
      `${presetId} keeps background generation bounded during movement`,
    );
    assert.ok(
      decision.budgets.load <= Math.floor(presetBudgets.load * 0.5),
      `${presetId} keeps background storage loading bounded during movement`,
    );
    assert.ok(
      decision.budgets.decoration <= Math.floor(presetBudgets.decoration * 0.5),
      `${presetId} keeps background decoration bounded during movement`,
    );
  }
}

{
  const hardScopeQueues = {
    ...pendingQueues,
    hardStorageQueued: 2,
    hardGenerationQueued: 3,
    hardDecorationQueued: 1,
    hardLightingQueued: 0,
    hardMeshQueued: 4,
    hardMeshUploadQueued: 2,
    preloadStorageQueued: 5,
    preloadGenerationQueued: 3,
  };

  for (const presetId of ["low", "medium"]) {
    const presetBudgets = budgetsForPreset(presetId);
    const floors = requiredFloorsForPreset(presetId);
    const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
      preset: presetId,
      baseBudgets: presetBudgets,
      queues: hardScopeQueues,
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 5,
      inputActive: true,
      movementInputActive: true,
      gameplayActive: true,
    });

    assert.equal(decision.reason, "player-moving", `${presetId} logs movement as the active scheduler reason`);
    assert.equal(decision.throttleReason, "required-visible", `${presetId} reports required visible work first`);
    assert.equal(decision.hardRenderBacklog.storage, 2);
    assert.equal(decision.hardRenderBacklog.generation, 3);
    assert.equal(decision.hardRenderBacklog.decoration, 1);
    assert.equal(decision.hardRenderBacklog.mesh, 4);
    assert.equal(decision.hardRenderBacklog.upload, 2);
    assert.equal(decision.preloadBacklog.storage, 5);
    assert.equal(decision.preloadBacklog.generation, 3);
    assert.equal(decision.preset, presetId);
    assert.deepEqual(decision.presetBudgets, presetBudgets);
    assert.deepEqual(decision.requiredVisibleBudgetFloors, floors);
    assert.deepEqual(decision.laneBudgets.requiredVisible, decision.requiredBudgets);
    assert.equal(decision.laneBudgets.preload.load, decision.preloadBudgets.load);
    assert.equal(decision.laneBudgets.preload.generation, decision.preloadBudgets.generation);
    assert.equal(decision.laneBudgets.total.load, decision.budgets.load);
    assert.equal(decision.laneBudgets.total.generation, decision.budgets.generation);

    if (presetId === "low") {
      assert.equal(
        decision.preloadBudgets.load,
        0,
        "low movement throttle still starves soft preload storage",
      );
      assert.equal(
        decision.preloadBudgets.generation,
        0,
        "low movement throttle still starves soft preload generation",
      );
      assert.equal(
        decision.budgets.load,
        floors.load,
        "low reserves hard-scope storage work while moving",
      );
      assert.equal(
        decision.budgets.generation,
        floors.generation,
        "low reserves hard-scope generation work while moving",
      );
      assert.equal(
        decision.requiredBudgets.load,
        floors.load,
        "low reports its required storage reservation",
      );
      assert.equal(
        decision.requiredBudgets.generation,
        floors.generation,
        "low reports its required generation reservation",
      );
      assert.equal(
        decision.budgets.decoration,
        floors.decoration,
        "low reserves hard-scope decoration work while moving",
      );
      assert.equal(
        decision.budgets.meshBuild,
        floors.meshBuild,
        "low reserves hard-scope mesh builds while moving",
      );
      assert.equal(
        decision.budgets.meshUpload,
        floors.meshUpload,
        "low reserves hard-scope mesh uploads while moving",
      );
      assert.equal(decision.zeroBudgetBlockers.total, 0);
    } else {
      assert.equal(
        decision.requiredBudgets.load,
        floors.load,
        "medium reports its required storage reservation",
      );
      assert.equal(
        decision.requiredBudgets.generation,
        floors.generation,
        "medium reports its required generation reservation",
      );
      assert.equal(
        decision.preloadBudgets.load,
        Math.max(0, presetBudgets.load - floors.load),
        "medium preload storage is only the leftover load budget",
      );
      assert.equal(
        decision.preloadBudgets.generation,
        Math.max(0, presetBudgets.generation - floors.generation),
        "medium preload generation is only the leftover generation budget",
      );
      assert.ok(decision.budgets.load > 0, "medium keeps storage work alive while moving");
      assert.ok(decision.budgets.generation > 0, "medium keeps generation work alive while moving");
      assert.ok(decision.budgets.meshBuild > 0, "medium keeps mesh builds alive while moving");
      assert.ok(decision.budgets.meshUpload > 0, "medium keeps mesh uploads alive while moving");
      assert.equal(decision.zeroBudgetBlockers.total, 0);
    }
  }
}

{
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets: zeroBaseBudgets,
    queues: {
      ...pendingQueues,
      generationQueued: 4,
      storageLoadQueued: 4,
      hardStorageQueued: 0,
      hardGenerationQueued: 0,
      hardDecorationQueued: 0,
      hardLightingQueued: 0,
      hardMeshQueued: 0,
      hardMeshUploadQueued: 0,
      preloadStorageQueued: 4,
      preloadGenerationQueued: 4,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.equal(decision.reason, "player-moving");
  assert.notEqual(decision.throttleReason, "required-visible");
  assert.equal(decision.hardRenderBacklog.total, 0);
  assert.equal(decision.preloadBacklog.total, 8);
  assert.equal(decision.budgets.load, 0, "low can still suppress preload-only storage while moving");
  assert.equal(decision.budgets.generation, 0, "low can still suppress preload-only generation while moving");
  assert.equal(decision.zeroBudgetBlockers.total, 0, "preload-only zero budgets are not hard-scope blockers");
}

{
  const hardBacklogCases = [
    {
      queueKey: "hardStorageQueued",
      budgetKey: "load",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.load,
    },
    {
      queueKey: "hardGenerationQueued",
      budgetKey: "generation",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.generation,
    },
    {
      queueKey: "hardDecorationQueued",
      budgetKey: "decoration",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.decoration,
    },
    {
      queueKey: "hardLightingQueued",
      budgetKey: "lighting",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.lighting,
    },
    {
      queueKey: "hardMeshQueued",
      budgetKey: "meshBuild",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.meshBuild,
    },
    {
      queueKey: "hardMeshUploadQueued",
      budgetKey: "meshUpload",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.meshUpload,
    },
  ];

  for (const { queueKey, budgetKey, floor } of hardBacklogCases) {
    const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
      baseBudgets: zeroBaseBudgets,
      queues: {
        ...pendingQueues,
        generationQueued: 0,
        decorationQueued: 0,
        meshQueued: 0,
        meshUploadQueued: 0,
        storageLoadQueued: 0,
        hardStorageQueued: 0,
        hardGenerationQueued: 0,
        hardDecorationQueued: 0,
        hardLightingQueued: 0,
        hardMeshQueued: 0,
        hardMeshUploadQueued: 0,
        [queueKey]: 1,
      },
      frameTimeMs: 8,
      frameBudgetMs: 16,
      playerSpeed: 5,
      inputActive: true,
      movementInputActive: true,
      gameplayActive: true,
    });

    assert.equal(decision.reason, "player-moving", `${budgetKey} floor is available during movement`);
    assert.equal(decision.budgets[budgetKey], floor, `${budgetKey} gets a required-visible floor`);
    for (const key of ["load", "generation", "decoration", "lighting", "meshBuild", "meshUpload"]) {
      if (key === budgetKey) continue;
      assert.equal(decision.budgets[key], 0, `${key} is not boosted by ${queueKey}`);
    }
    assert.equal(decision.zeroBudgetBlockers.total, 0, `${budgetKey} is not reported as blocked after floor`);
  }
}

{
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets: zeroBaseBudgets,
    queues: {
      ...pendingQueues,
      generationQueued: 0,
      decorationQueued: 0,
      lightingQueued: 0,
      meshQueued: 0,
      meshUploadQueued: 0,
      storageLoadQueued: 0,
      hardStorageQueued: 1,
      hardGenerationQueued: 1,
      hardDecorationQueued: 1,
      hardLightingQueued: 1,
      hardMeshQueued: 1,
      hardMeshUploadQueued: 1,
    },
    frameTimeMs: 24,
    frameBudgetMs: 16,
    playerSpeed: 5,
    inputActive: true,
    movementInputActive: true,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "recovery");
  assert.equal(decision.reason, "over-budget-recovery");
  assert.equal(decision.budgets.load, REQUIRED_VISIBLE_BUDGET_FLOORS.load);
  assert.equal(decision.budgets.generation, REQUIRED_VISIBLE_BUDGET_FLOORS.generation);
  assert.equal(decision.budgets.decoration, REQUIRED_VISIBLE_BUDGET_FLOORS.decoration);
  assert.equal(decision.budgets.lighting, REQUIRED_VISIBLE_BUDGET_FLOORS.lighting);
  assert.equal(decision.budgets.meshBuild, REQUIRED_VISIBLE_BUDGET_FLOORS.meshBuild);
  assert.equal(decision.budgets.meshUpload, REQUIRED_VISIBLE_BUDGET_FLOORS.meshUpload);
  assert.equal(decision.requiredBudgets.meshBuild, REQUIRED_VISIBLE_BUDGET_FLOORS.meshBuild);
  assert.equal(decision.requiredBudgets.meshUpload, REQUIRED_VISIBLE_BUDGET_FLOORS.meshUpload);
  assert.equal(decision.preloadBudgets.load, 0);
  assert.equal(decision.preloadBudgets.generation, 0);
  assert.equal(decision.preloadBudgets.lighting, 0);
  assert.equal(decision.laneBudgets.preload.meshBuild, 0);
  assert.equal(decision.laneBudgets.preload.meshUpload, 0);
  assert.equal(decision.zeroBudgetBlockers.total, 0);
}

{
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    baseBudgets: zeroBaseBudgets,
    queues: {
      ...pendingQueues,
      generationQueued: 0,
      decorationQueued: 0,
      lightingQueued: 0,
      meshQueued: 0,
      meshUploadQueued: 0,
      storageLoadQueued: 0,
      hardStorageQueued: 1,
      hardGenerationQueued: 1,
      hardDecorationQueued: 1,
      hardLightingQueued: 1,
      hardMeshQueued: 1,
      hardMeshUploadQueued: 1,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    playerSpeed: 0,
    inputActive: false,
    movementInputActive: false,
    gameplayActive: true,
  });

  assert.notEqual(decision.reason, "player-moving");
  assert.equal(
    decision.budgets.load,
    REQUIRED_VISIBLE_BUDGET_FLOORS.load,
    "required-visible storage can start even when stationary background load is throttled",
  );
  assert.equal(
    decision.budgets.generation,
    REQUIRED_VISIBLE_BUDGET_FLOORS.generation,
    "required-visible floors reserve stationary generation when hard scope is missing terrain",
  );
  assert.equal(
    decision.budgets.decoration,
    REQUIRED_VISIBLE_BUDGET_FLOORS.decoration,
    "required-visible floors reserve stationary decoration when hard scope is missing decoration",
  );
  assert.equal(
    decision.budgets.lighting,
    REQUIRED_VISIBLE_BUDGET_FLOORS.lighting,
    "required-visible floors reserve stationary lighting when hard scope is missing light",
  );
  assert.equal(
    decision.budgets.meshBuild,
    REQUIRED_VISIBLE_BUDGET_FLOORS.meshBuild,
    "required-visible floors reserve stationary mesh builds when hard scope is missing mesh",
  );
  assert.equal(
    decision.budgets.meshUpload,
    REQUIRED_VISIBLE_BUDGET_FLOORS.meshUpload,
    "required-visible floors reserve stationary mesh uploads when hard scope is missing upload",
  );
  assert.equal(decision.zeroBudgetBlockers.total, 0);
}

{
  const stages = [
    {
      queueKey: "hardStorageQueued",
      workQueueKey: "storageLoadQueued",
      budgetKey: "load",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.load,
    },
    {
      queueKey: "hardGenerationQueued",
      workQueueKey: "generationQueued",
      budgetKey: "generation",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.generation,
    },
    {
      queueKey: "hardDecorationQueued",
      workQueueKey: "decorationQueued",
      budgetKey: "decoration",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.decoration,
    },
    {
      queueKey: "hardLightingQueued",
      workQueueKey: "lightingQueued",
      budgetKey: "lighting",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.lighting,
    },
    {
      queueKey: "hardMeshQueued",
      workQueueKey: "meshQueued",
      budgetKey: "meshBuild",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.meshBuild,
    },
    {
      queueKey: "hardMeshUploadQueued",
      workQueueKey: "meshUploadQueued",
      budgetKey: "meshUpload",
      floor: REQUIRED_VISIBLE_BUDGET_FLOORS.meshUpload,
    },
  ];
  for (const presetId of ["low", "medium"]) {
    const presetBudgets = budgetsForPreset(presetId);
    const floors = requiredFloorsForPreset(presetId);
    const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
    let completedStages = 0;

    for (const stage of stages) {
      const queues = {
        preloadStorageQueued: 8,
        preloadGenerationQueued: 8,
        storageLoadInFlight: 0,
        storageLoadBudget: presetBudgets.load,
        [stage.queueKey]: 1,
        [stage.workQueueKey]: 8,
      };
      const decision = scheduler.update({
        preset: presetId,
        baseBudgets: presetBudgets,
        queues,
        frameTimeMs: 8,
        frameBudgetMs: 16,
        playerSpeed: 5,
        inputActive: true,
        movementInputActive: true,
        gameplayActive: true,
      });
      const requiredBudgetTotal = decision.budgets.load +
        decision.budgets.generation +
        decision.budgets.decoration +
        decision.budgets.lighting +
        decision.budgets.meshBuild +
        decision.budgets.meshUpload;

      assert.equal(decision.reason, "player-moving", `${presetId} ${stage.budgetKey} is checked while moving`);
      assert.equal(
        decision.throttleReason,
        "required-visible",
        `${presetId} ${stage.budgetKey} reports required visible work`,
      );
      assert.ok(
        requiredBudgetTotal > 0,
        `${presetId} ${stage.budgetKey} does not leave all required-visible budgets at zero`,
      );
      assert.ok(
        decision.budgets[stage.budgetKey] >= (floors[stage.budgetKey] ?? stage.floor),
        `${presetId} ${stage.budgetKey} has a required-visible floor`,
      );
      assert.equal(decision.zeroBudgetBlockers.total, 0, `${presetId} ${stage.budgetKey} is not zero-budget blocked`);
      assert.ok(
        decision.preloadBudgets.load <= decision.budgets.load,
        `${presetId} preload storage remains bounded by the active load budget`,
      );
      assert.ok(
        decision.preloadBudgets.generation <= decision.budgets.generation,
        `${presetId} preload generation remains bounded by the active generation budget`,
      );

      completedStages += 1;
    }

    assert.equal(
      completedStages,
      stages.length,
      `${presetId} moving chunk can progress through storage to renderable upload`,
    );
  }
}

{
  const lowBudgets = budgetsForPreset("low");
  const lowFloors = requiredFloorsForPreset("low");
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "low",
    baseBudgets: lowBudgets,
    queues: {
      hardStorageQueued: 1,
      preloadStorageQueued: 12,
      storageLoadQueued: 12,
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
  assert.equal(decision.hardRenderBacklog.storage, 1);
  assert.equal(decision.budgets.load, lowFloors.load);
  assert.equal(decision.zeroBudgetBlockers.storage, 0);
  assert.equal(decision.preloadBacklog.storage, 12);
  assert.equal(decision.preloadBudgets.load, 0, "saved-world preload reads stay throttled under low movement");
}

{
  const lowBudgets = budgetsForPreset("low");
  const lowFloors = requiredFloorsForPreset("low");
  const preloadOnlyDecision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "low",
    baseBudgets: lowBudgets,
    queues: {
      preloadStorageQueued: 10,
      preloadGenerationQueued: 10,
      storageLoadQueued: 10,
      generationQueued: 10,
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
  const requiredVisibleDecision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "low",
    baseBudgets: lowBudgets,
    queues: {
      hardStorageQueued: 1,
      hardGenerationQueued: 1,
      preloadStorageQueued: 10,
      preloadGenerationQueued: 10,
      storageLoadQueued: 10,
      generationQueued: 10,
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

  assert.equal(preloadOnlyDecision.hardRenderBacklog.total, 0);
  assert.equal(preloadOnlyDecision.preloadBacklog.total, 20);
  assert.equal(preloadOnlyDecision.budgets.load, 0, "low movement throttles preload-only storage");
  assert.equal(preloadOnlyDecision.budgets.generation, 0, "low movement throttles preload-only generation");
  assert.equal(requiredVisibleDecision.preloadBudgets.load, 0, "required-visible work does not unthrottle preload storage");
  assert.equal(requiredVisibleDecision.preloadBudgets.generation, 0, "required-visible work does not unthrottle preload generation");
  assert.equal(requiredVisibleDecision.budgets.load, lowFloors.load);
  assert.equal(requiredVisibleDecision.budgets.generation, lowFloors.generation);
}

{
  const balancedBudgets = budgetsForPreset("medium");
  const balancedFloors = requiredFloorsForPreset("medium");
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "medium",
    baseBudgets: balancedBudgets,
    queues: {
      ...pendingQueues,
      hardStorageQueued: 1,
      hardGenerationQueued: 1,
      preloadStorageQueued: 8,
      preloadGenerationQueued: 8,
      storageLoadQueued: 8,
      generationQueued: 8,
      storageLoadInFlight: 0,
      storageLoadBudget: balancedBudgets.load,
    },
    frameTimeMs: 17,
    frameBudgetMs: 16,
    playerSpeed: 0,
    inputActive: false,
    movementInputActive: false,
    gameplayActive: true,
  });

  assert.equal(decision.requiredBudgets.load, balancedFloors.load);
  assert.equal(decision.requiredBudgets.generation, balancedFloors.generation);
  assert.equal(decision.preloadBudgets.load, 0, "over-budget frames suppress optional preload storage");
  assert.equal(decision.preloadBudgets.generation, 0, "over-budget frames suppress optional preload generation");
  assert.equal(decision.zeroBudgetBlockers.total, 0);
}

{
  const highBudgets = budgetsForPreset("high");
  const highFloors = requiredFloorsForPreset("high");
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "high",
    baseBudgets: highBudgets,
    queues: {
      ...pendingQueues,
      hardStorageQueued: 2,
      hardGenerationQueued: 2,
      hardDecorationQueued: 1,
      hardLightingQueued: 1,
      hardMeshQueued: 1,
      hardMeshUploadQueued: 1,
      preloadStorageQueued: 12,
      preloadGenerationQueued: 12,
      storageLoadQueued: 12,
      generationQueued: 12,
      storageLoadInFlight: 0,
      storageLoadBudget: highBudgets.load,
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
  assert.equal(decision.requiredBudgets.load, highFloors.load);
  assert.equal(decision.requiredBudgets.generation, highFloors.generation);
  assert.equal(decision.requiredBudgets.decoration, highFloors.decoration);
  assert.equal(decision.requiredBudgets.lighting, highFloors.lighting);
  assert.equal(decision.requiredBudgets.meshBuild, highFloors.meshBuild);
  assert.equal(decision.requiredBudgets.meshUpload, highFloors.meshUpload);
  assert.equal(
    decision.preloadBudgets.load,
    Math.max(0, highBudgets.load - highFloors.load),
    "high preload storage is capped to leftover load budget",
  );
  assert.equal(
    decision.preloadBudgets.generation,
    Math.max(0, highBudgets.generation - highFloors.generation),
    "high preload generation is capped to leftover generation budget",
  );
  assert.ok(decision.budgets.load <= highBudgets.load, "high does not bypass the configured storage cap");
  assert.ok(decision.budgets.generation <= highBudgets.generation, "high does not bypass the configured generation cap");
  assert.ok(decision.budgets.meshUpload <= highBudgets.meshUpload, "high does not bypass the configured upload cap");
  assert.equal(decision.zeroBudgetBlockers.total, 0);
}

{
  const decision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "medium",
    baseBudgets,
    queues: {
      ...pendingQueues,
      preloadStorageQueued: 12,
      preloadGenerationQueued: 12,
      saveRecoveryQueued: 2,
      unloadQueued: 1,
      gpuReleaseQueued: 1,
    },
    pressure: {
      retainedMemoryOverTargetBytes: 8 * 256 * 1024,
      estimatedChunkBytes: 256 * 1024,
    },
    frameTimeMs: 8,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "throttled");
  assert.equal(decision.reason, "memory-pressure");
  assert.equal(decision.budgetPressureActive, true);
  assert.equal(decision.budgetPressureSource, "retained-memory");
  assert.equal(decision.budgetPressureSourceCode, 2);
  assert.ok(decision.pressureCleanupBonus > 0);
  assert.ok(decision.budgets.unload > baseBudgets.unload, "retained memory pressure raises cleanup budget");
  assert.ok(decision.budgets.save > baseBudgets.save, "retained memory pressure raises cleanup-unblocking save budget");
  assert.equal(decision.preloadBudgets.load, 0, "memory pressure throttles optional preload storage");
  assert.equal(decision.preloadBudgets.generation, 0, "memory pressure throttles optional preload generation");
  assert.equal(decision.preloadBudgets.lighting, 0, "memory pressure throttles optional preload lighting");
}

{
  const lowPressure = {
    retainedChunksOverTarget: 64,
    retainedMemoryOverTargetBytes: 64 * 256 * 1024,
    terrainGpuMemoryOverTargetBytes: 64 * 256 * 1024,
    estimatedChunkBytes: 256 * 1024,
  };
  const lowDecision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "low",
    baseBudgets: budgetsForPreset("low"),
    queues: {
      unloadQueued: 1,
      gpuReleaseQueued: 1,
    },
    pressure: lowPressure,
    frameTimeMs: 8,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  const highDecision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "high",
    baseBudgets: budgetsForPreset("high"),
    queues: {
      unloadQueued: 1,
      gpuReleaseQueued: 1,
    },
    pressure: lowPressure,
    frameTimeMs: 8,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  const ultraDecision = new ChunkWorkScheduler({ frameBudgetMs: 16 }).update({
    preset: "ultra",
    baseBudgets: budgetsForPreset("ultra"),
    queues: {
      unloadQueued: 1,
      gpuReleaseQueued: 1,
    },
    pressure: lowPressure,
    frameTimeMs: 8,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(lowDecision.budgetPressureSource, "mixed");
  assert.equal(lowDecision.budgetPressureSourceCode, 4);
  assert.equal(lowDecision.budgets.unload, 2, "Low pressure cleanup stays bounded");
  assert.ok(highDecision.budgets.unload > lowDecision.budgets.unload, "High permits more pressure cleanup than Low");
  assert.ok(ultraDecision.budgets.unload >= highDecision.budgets.unload, "Ultra cleanup cap is at least High");
  assert.equal(lowDecision.preloadBudgets.load, 0);
  assert.equal(highDecision.preloadBudgets.generation, 0);
}

{
  const scheduler = new ChunkWorkScheduler({ frameBudgetMs: 16 });
  scheduler.update({
    preset: "medium",
    baseBudgets,
    queues: {
      preloadStorageQueued: 12,
      preloadGenerationQueued: 12,
    },
    pressure: {
      terrainGpuMemoryOverTargetBytes: 8 * 256 * 1024,
      estimatedChunkBytes: 256 * 1024,
    },
    frameTimeMs: 18,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  const decision = scheduler.update({
    preset: "medium",
    baseBudgets,
    queues: {
      preloadStorageQueued: 12,
      preloadGenerationQueued: 12,
    },
    pressure: {
      terrainGpuMemoryOverTargetBytes: 8 * 256 * 1024,
      estimatedChunkBytes: 256 * 1024,
    },
    frameTimeMs: 18,
    frameBudgetMs: 16,
    gameplayActive: true,
  });

  assert.equal(decision.tier, "recovery");
  assert.equal(decision.reason, "over-budget-recovery");
  assert.equal(decision.recoveryMode, true);
  assert.equal(decision.recoveryPending, true);
  assert.equal(decision.recoverySubsystem, "gpu-release");
  assert.equal(decision.recoveryBlocker, "gpu-release");
  assert.equal(decision.budgetPressureSource, "terrain-gpu");
  assert.ok(decision.budgets.unload > 0, "pressure-only recovery still preserves cleanup budget");
  assert.equal(decision.preloadBudgets.load, 0);
  assert.equal(decision.preloadBudgets.generation, 0);
}

{
  const scheduler = new ChunkWorkScheduler({
    frameBudgetMs: 16,
    interactiveRepairWarningFrames: 3,
  });
  let decision;
  for (let frame = 0; frame < 3; frame += 1) {
    decision = scheduler.update({
      baseBudgets,
      queues: {
        ...pendingQueues,
        interactiveLightingQueued: 2,
        interactiveRepairQueued: 1,
      },
      frameTimeMs: 8,
      frameBudgetMs: 16,
      gameplayActive: true,
    });
  }

  assert.equal(decision.interactiveRepairFrames, 3);
  assert.equal(decision.interactiveRepairWarningFrames, 3);
  assert.equal(decision.interactiveRepairWarning, true);

  decision = scheduler.update({
    baseBudgets,
    queues: pendingQueues,
    frameTimeMs: 8,
    frameBudgetMs: 16,
    gameplayActive: true,
  });
  assert.equal(decision.interactiveRepairFrames, 0);
  assert.equal(decision.interactiveRepairWarning, false);
}

console.log("chunk work scheduler tests ok");
