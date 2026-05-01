import {
  CHUNK_DECORATIONS_PER_FRAME,
  CHUNK_LIGHTS_PER_FRAME,
  CHUNK_LOADS_PER_FRAME,
  CHUNK_MESHES_PER_FRAME,
  CHUNK_SECTION_SAVES_PER_BATCH,
} from "./config.js";

const DEFAULT_FRAME_BUDGET_MS = 1000 / 60;
const STATIONARY_SPEED_BLOCKS_PER_SECOND = 0.08;
const FAST_MOVEMENT_SPEED_BLOCKS_PER_SECOND = 4.5;
const UNDER_BUDGET_FACTOR = 0.72;
const OVER_BUDGET_FACTOR = 1.0;
const SEVERE_OVER_BUDGET_FACTOR = 1.35;
const STATIONARY_FRAMES_FOR_CATCHUP = 24;
const UNDER_BUDGET_FRAMES_FOR_CATCHUP = 12;
const MOVING_STREAMING_THROTTLE_FACTOR = 0.5;
const CATCHUP_BUDGET_BONUS_FACTOR = 0.75;
const FRAME_INTERVAL_OVER_BUDGET_FACTOR = 1.1;
const UNLOAD_CLEANUP_BUDGET_FLOOR = 1;
const OVER_BUDGET_RECOVERY_FRAMES = 2;
const SAVE_RECOVERY_BUDGET_FLOOR = 4;
const PRESSURE_PRELOAD_THROTTLE_FACTOR = 0;
export const DEFAULT_INTERACTIVE_REPAIR_WARNING_FRAMES = 120;
export const INTERACTIVE_REPAIR_BUDGET_FLOORS = Object.freeze({
  lighting: 2,
  meshBuild: 1,
  meshUpload: 1,
});
export const REQUIRED_VISIBLE_BUDGET_FLOORS = Object.freeze({
  load: 1,
  generation: 1,
  // Required visible chunks cannot reach mesh/upload readiness if these
  // intermediate lifecycle queues are starved during movement.
  decoration: 1,
  lighting: 1,
  meshBuild: 1,
  meshUpload: 1,
});

export const CHUNK_WORK_PRESET_BUDGETS = Object.freeze({
  low: Object.freeze({
    generation: 1,
    decoration: 1,
    lighting: 0,
    meshBuild: 1,
    meshUpload: 1,
    save: 4,
    load: 1,
    unload: 1,
  }),
  medium: Object.freeze({
    generation: CHUNK_LOADS_PER_FRAME,
    decoration: Math.max(1, CHUNK_DECORATIONS_PER_FRAME - 1),
    lighting: Math.max(1, Math.floor(CHUNK_LIGHTS_PER_FRAME / 2)),
    meshBuild: CHUNK_MESHES_PER_FRAME,
    meshUpload: CHUNK_MESHES_PER_FRAME,
    save: Math.max(16, Math.floor(CHUNK_SECTION_SAVES_PER_BATCH * 0.75)),
    load: CHUNK_LOADS_PER_FRAME,
    unload: CHUNK_LOADS_PER_FRAME,
  }),
  balanced: Object.freeze({
    generation: CHUNK_LOADS_PER_FRAME,
    decoration: Math.max(1, CHUNK_DECORATIONS_PER_FRAME - 1),
    lighting: Math.max(1, Math.floor(CHUNK_LIGHTS_PER_FRAME / 2)),
    meshBuild: CHUNK_MESHES_PER_FRAME,
    meshUpload: CHUNK_MESHES_PER_FRAME,
    save: Math.max(16, Math.floor(CHUNK_SECTION_SAVES_PER_BATCH * 0.75)),
    load: CHUNK_LOADS_PER_FRAME,
    unload: CHUNK_LOADS_PER_FRAME,
  }),
  high: Object.freeze({
    generation: 3,
    decoration: 4,
    lighting: 12,
    meshBuild: 4,
    meshUpload: 3,
    save: 128,
    load: 3,
    unload: 3,
  }),
  ultra: Object.freeze({
    generation: 4,
    decoration: 6,
    lighting: 16,
    meshBuild: 5,
    meshUpload: 4,
    save: 192,
    load: 4,
    unload: 4,
  }),
  auto: Object.freeze({
    generation: 2,
    decoration: 1,
    lighting: 4,
    meshBuild: 1,
    meshUpload: 1,
    save: 16,
    load: 2,
    unload: 2,
  }),
});

export const REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET = Object.freeze({
  low: REQUIRED_VISIBLE_BUDGET_FLOORS,
  medium: REQUIRED_VISIBLE_BUDGET_FLOORS,
  balanced: REQUIRED_VISIBLE_BUDGET_FLOORS,
  high: Object.freeze({
    ...REQUIRED_VISIBLE_BUDGET_FLOORS,
    lighting: 2,
    meshBuild: 2,
    meshUpload: 2,
  }),
  ultra: Object.freeze({
    ...REQUIRED_VISIBLE_BUDGET_FLOORS,
    generation: 2,
    decoration: 2,
    lighting: 3,
    meshBuild: 3,
    meshUpload: 3,
  }),
  auto: REQUIRED_VISIBLE_BUDGET_FLOORS,
  custom: REQUIRED_VISIBLE_BUDGET_FLOORS,
});

const REQUIRED_VISIBLE_BUDGET_QUEUE_KEYS = Object.freeze({
  load: "hardStorageQueued",
  generation: "hardGenerationQueued",
  decoration: "hardDecorationQueued",
  lighting: "hardLightingQueued",
  meshBuild: "hardMeshQueued",
  meshUpload: "hardMeshUploadQueued",
});

const PRELOAD_BUDGET_QUEUE_KEYS = Object.freeze({
  load: "preloadStorageQueued",
  generation: "preloadGenerationQueued",
  lighting: "preloadLightingQueued",
});

const BUDGET_CAPS = Object.freeze({
  generation: 8,
  decoration: 12,
  lighting: 32,
  meshBuild: 8,
  meshUpload: 8,
  save: 256,
  load: 8,
  unload: 8,
});

export const CHUNK_WORK_CATCHUP_BUDGET_CAPS_BY_PRESET = Object.freeze({
  low: Object.freeze(createCatchupBudgetCaps(CHUNK_WORK_PRESET_BUDGETS.low)),
  medium: Object.freeze(createCatchupBudgetCaps(CHUNK_WORK_PRESET_BUDGETS.medium)),
  balanced: Object.freeze(createCatchupBudgetCaps(CHUNK_WORK_PRESET_BUDGETS.medium)),
  high: Object.freeze(createCatchupBudgetCaps(CHUNK_WORK_PRESET_BUDGETS.high)),
  ultra: Object.freeze(createCatchupBudgetCaps(CHUNK_WORK_PRESET_BUDGETS.ultra)),
  auto: Object.freeze(createCatchupBudgetCaps(CHUNK_WORK_PRESET_BUDGETS.auto)),
});

const TIER_INDEX = Object.freeze({
  paused: 0,
  recovery: 1,
  throttled: 1,
  base: 2,
  catchup: 3,
});

const RECOVERY_SUBSYSTEM_CODES = Object.freeze({
  none: 0,
  "required-visible": 1,
  "interactive-repair": 2,
  unload: 3,
  save: 4,
  "gpu-release": 5,
});

const RECOVERY_BLOCKER_CODES = Object.freeze({
  none: 0,
  storage: 1,
  generation: 2,
  decoration: 3,
  lighting: 4,
  "mesh-build": 5,
  upload: 6,
  "interactive-repair": 7,
  unload: 8,
  save: 9,
  "gpu-release": 10,
});

const BUDGET_PRESSURE_SOURCE_CODES = Object.freeze({
  none: 0,
  "retained-chunks": 1,
  "retained-memory": 2,
  "terrain-gpu": 3,
  mixed: 4,
});

const PRESSURE_CLEANUP_BUDGET_CAPS_BY_PRESET = Object.freeze({
  low: Object.freeze({ unload: 2, save: 8 }),
  medium: Object.freeze({ unload: 3, save: 16 }),
  balanced: Object.freeze({ unload: 3, save: 16 }),
  high: Object.freeze({ unload: 5, save: 64 }),
  ultra: Object.freeze({ unload: 6, save: 96 }),
  auto: Object.freeze({ unload: 3, save: 16 }),
  custom: Object.freeze({ unload: 3, save: 16 }),
});

export class ChunkWorkScheduler {
  constructor({
    frameBudgetMs = DEFAULT_FRAME_BUDGET_MS,
    interactiveRepairWarningFrames = DEFAULT_INTERACTIVE_REPAIR_WARNING_FRAMES,
  } = {}) {
    this.frameBudgetMs = normalizePositiveNumber(frameBudgetMs, DEFAULT_FRAME_BUDGET_MS);
    this.interactiveRepairWarningFrames = normalizeBudget(
      interactiveRepairWarningFrames,
      DEFAULT_INTERACTIVE_REPAIR_WARNING_FRAMES,
    );
    this.stationaryFrames = 0;
    this.underBudgetFrames = 0;
    this.overBudgetFrames = 0;
    this.interactiveRepairFrames = 0;
    this.lastDecision = createDecision({
      state: "base",
      tier: "base",
      reason: "initial",
      preset: "custom",
      baseBudgets: normalizeBudgets(),
      budgets: normalizeBudgets(),
      presetBudgets: normalizeBudgets(),
      budgetCaps: budgetCapsForPreset("custom", normalizeBudgets()),
      requiredVisibleBudgetFloors: requiredVisibleBudgetFloorsForPreset("custom"),
      requiredBudgets: createEmptyRequiredBudgets(),
      interactiveRepairWarningFrames: this.interactiveRepairWarningFrames,
    });
  }

  reset() {
    this.stationaryFrames = 0;
    this.underBudgetFrames = 0;
    this.overBudgetFrames = 0;
    this.interactiveRepairFrames = 0;
    this.lastDecision = createDecision({
      state: "base",
      tier: "base",
      reason: "reset",
      preset: "custom",
      baseBudgets: normalizeBudgets(),
      budgets: normalizeBudgets(),
      presetBudgets: normalizeBudgets(),
      budgetCaps: budgetCapsForPreset("custom", normalizeBudgets()),
      requiredVisibleBudgetFloors: requiredVisibleBudgetFloorsForPreset("custom"),
      requiredBudgets: createEmptyRequiredBudgets(),
      interactiveRepairWarningFrames: this.interactiveRepairWarningFrames,
    });
  }

  update(sample = {}) {
    const frameBudgetMs = normalizePositiveNumber(sample.frameBudgetMs, this.frameBudgetMs);
    const frameTimeMs = Math.max(0, Number(sample.frameTimeMs) || 0);
    const baseBudgets = normalizeBudgets(sample.baseBudgets);
    const preset = normalizeChunkWorkPreset(sample.preset);
    const presetBudgets = chunkWorkPresetBudgetsForPreset(preset, baseBudgets);
    const budgetCaps = budgetCapsForPreset(preset, presetBudgets);
    const requiredVisibleBudgetFloors = requiredVisibleBudgetFloorsForPreset(preset);
    const queues = normalizeQueues(sample.queues);
    const budgetPressure = normalizeBudgetPressure(sample.pressure);
    const budgetPressureSource = budgetPressureSourceFor(budgetPressure);
    const budgetPressureActive = budgetPressureSource !== "none";
    const budgetPressureSourceCode = budgetPressureSourceCodeFor(budgetPressureSource);
    const pressureCleanupBonus = pressureCleanupBonusFor(budgetPressure);
    const playerSpeed = Math.max(0, Number(sample.playerSpeed) || 0);
    const inputActive = Boolean(sample.inputActive);
    const movementInputActive = Boolean(sample.movementInputActive);
    const gameplayActive = sample.gameplayActive !== false;
    const overBudget = frameTimeMs > frameBudgetMs * OVER_BUDGET_FACTOR;
    const severeOverBudget = frameTimeMs > frameBudgetMs * SEVERE_OVER_BUDGET_FACTOR;
    const underBudget = frameTimeMs > 0 && frameTimeMs < frameBudgetMs * UNDER_BUDGET_FACTOR;
    const movingFast = playerSpeed >= FAST_MOVEMENT_SPEED_BLOCKS_PER_SECOND || movementInputActive;
    const stationary = gameplayActive && playerSpeed <= STATIONARY_SPEED_BLOCKS_PER_SECOND && !inputActive;
    const saturated = queuesSaturated(queues);
    const pending = queuesPending(queues);
    const interactiveRepairPending = queues.interactiveRepairQueued > 0 ||
      queues.interactiveLightingQueued > 0 ||
      queues.meshRepairQueued > 0 ||
      queues.meshUploadRepairQueued > 0;
    const uploadPressure = queues.meshUploadQueued > 0 ||
      queues.meshUploadRepairQueued > 0 ||
      queues.hardMeshUploadQueued > 0;
    const throttleReason = activeThrottleReason(queues, interactiveRepairPending, {
      movingFast,
      inputActive,
      overBudget,
      saturated,
      uploadPressure,
    });
    const hardRenderBacklog = hardRenderBacklogFromQueues(queues);
    const preloadBacklog = preloadBacklogFromQueues(queues);
    const recoveryPending = recoveryWorkPending(
      queues,
      hardRenderBacklog,
      interactiveRepairPending,
      budgetPressure,
    );
    const preloadThrottleReason = preloadThrottleReasonFor({
      queues,
      hardRenderBacklog,
      preloadBacklog,
      movingFast,
      inputActive,
      overBudget,
      saturated,
      uploadPressure,
    });
    const repairWarningThreshold = this.interactiveRepairWarningFrames;

    this.stationaryFrames = stationary ? this.stationaryFrames + 1 : 0;
    this.underBudgetFrames = gameplayActive && underBudget && !inputActive
      ? this.underBudgetFrames + 1
      : 0;
    this.overBudgetFrames = gameplayActive && overBudget ? this.overBudgetFrames + 1 : 0;
    this.interactiveRepairFrames = gameplayActive && interactiveRepairPending
      ? this.interactiveRepairFrames + 1
      : 0;

    let tier = "base";
    let reason = "base";
    let budgets = baseBudgets;
    let recoveryMode = false;

    if (!gameplayActive) {
      reason = "not-gameplay";
    } else if (
      recoveryPending &&
      (severeOverBudget || this.overBudgetFrames >= OVER_BUDGET_RECOVERY_FRAMES)
    ) {
      tier = "recovery";
      reason = "over-budget-recovery";
      recoveryMode = true;
      budgets = createZeroBudgets();
    } else if (severeOverBudget || this.overBudgetFrames >= 2) {
      tier = severeOverBudget ? "paused" : "throttled";
      reason = "frame-over-budget";
      budgets = scaleBudgets(baseBudgets, severeOverBudget ? 0 : 0.5);
    } else if (budgetPressureActive) {
      tier = "throttled";
      reason = "memory-pressure";
    } else if (movingFast) {
      tier = "throttled";
      reason = "player-moving";
      budgets = throttleStreamingBudgets(baseBudgets);
    } else if (inputActive) {
      reason = "input-active";
    } else if (saturated) {
      reason = "worker-saturated";
    } else if (
      pending &&
      this.stationaryFrames >= STATIONARY_FRAMES_FOR_CATCHUP &&
      this.underBudgetFrames >= UNDER_BUDGET_FRAMES_FOR_CATCHUP
    ) {
      tier = "catchup";
      reason = "stationary-under-budget";
      budgets = boostBudgets(baseBudgets, queues, budgetCaps);
    }

    if (gameplayActive && interactiveRepairPending) {
      budgets = applyInteractiveRepairFloors(budgets, queues);
    }
    if (gameplayActive && (hardRenderBacklog.total > 0 || queues.boundaryRequiredLightingQueued > 0)) {
      budgets = applyRequiredVisibleFloors(budgets, queues, baseBudgets, {
        reservePreload: !overBudget && !severeOverBudget,
        floors: requiredVisibleBudgetFloors,
      });
    }
    if (gameplayActive) {
      budgets = applyUnloadCleanupFloor(budgets, queues);
    }
    if (gameplayActive) {
      budgets = applySaveRecoveryFloor(budgets, queues);
    }
    if (gameplayActive) {
      budgets = applyBudgetPressureFloors(budgets, queues, budgetPressure, preset);
    }
    const requiredBudgets = requiredBudgetsFromBudgets(budgets, queues, requiredVisibleBudgetFloors);
    const preloadBudgets = preloadBudgetsFromBudgets(budgets, requiredBudgets, {
      allowPreload: !overBudget && !severeOverBudget && !recoveryMode,
      pressureThrottleFactor: budgetPressureActive ? PRESSURE_PRELOAD_THROTTLE_FACTOR : 1,
    });
    const zeroBudgetBlockers = zeroBudgetBlockersFromQueues(budgets, queues);
    const recoverySubsystem = recoveryMode
      ? recoverySubsystemFor(queues, hardRenderBacklog, interactiveRepairPending, budgetPressure)
      : "none";
    const recoveryBlocker = recoveryMode
      ? recoveryBlockerFor(queues, hardRenderBacklog, interactiveRepairPending, budgetPressure)
      : "none";

    const state = tier === "catchup"
      ? "catchup"
      : tier === "recovery"
        ? "recovery"
      : tier === "paused"
        ? "paused"
        : tier === "throttled"
          ? "throttled"
          : "base";

    this.lastDecision = createDecision({
      state,
      tier,
      reason,
      preset,
      baseBudgets,
      budgets,
      presetBudgets,
      budgetCaps,
      requiredVisibleBudgetFloors,
      frameBudgetMs,
      frameTimeMs,
      overBudget,
      severeOverBudget,
      playerSpeed,
      inputActive,
      movementInputActive,
      movingFast,
      stationary,
      saturated,
      uploadPressure,
      pending,
      recoveryPending,
      recoveryMode,
      recoverySubsystem,
      recoverySubsystemCode: recoverySubsystemCode(recoverySubsystem),
      recoveryBlocker,
      recoveryBlockerCode: recoveryBlockerCode(recoveryBlocker),
      budgetPressure,
      budgetPressureActive,
      budgetPressureSource,
      budgetPressureSourceCode,
      pressureCleanupBonus,
      interactiveRepairPending,
      throttleReason,
      preloadThrottleReason,
      hardRenderBacklog,
      preloadBacklog,
      requiredBudgets,
      preloadBudgets,
      zeroBudgetBlockers,
      stationaryFrames: this.stationaryFrames,
      underBudgetFrames: this.underBudgetFrames,
      overBudgetFrames: this.overBudgetFrames,
      interactiveRepairFrames: this.interactiveRepairFrames,
      interactiveRepairWarningFrames: repairWarningThreshold,
      interactiveRepairWarning: repairWarningThreshold > 0 &&
        this.interactiveRepairFrames >= repairWarningThreshold,
    });
    return this.lastDecision;
  }

  getState() {
    return this.lastDecision;
  }
}

export function planRequiredVisibleStorageBudget({
  loadBudget = 0,
  requiredStorageBacklog = 0,
  requiredStorageActive = 0,
} = {}) {
  const load = normalizeBudget(loadBudget);
  const requiredStorageReserve =
    normalizeBudget(requiredStorageBacklog) > 0 || normalizeBudget(requiredStorageActive) > 0
      ? 1
      : 0;
  const hardLoadBudget = Math.max(load, requiredStorageReserve);
  return {
    requiredStorageReserve,
    hardLoadBudget,
    totalStorageActiveCap: hardLoadBudget + requiredStorageReserve,
  };
}

export function effectiveChunkSchedulerFrameTimeMs({
  frameIntervalMs = 0,
  frameWorkTimeMs = 0,
  frameBudgetMs = DEFAULT_FRAME_BUDGET_MS,
  intervalOverBudgetFactor = FRAME_INTERVAL_OVER_BUDGET_FACTOR,
} = {}) {
  const workTime = normalizeNonNegativeNumber(frameWorkTimeMs);
  const intervalTime = normalizeNonNegativeNumber(frameIntervalMs);
  const budget = normalizePositiveNumber(frameBudgetMs, DEFAULT_FRAME_BUDGET_MS);
  const factor = normalizePositiveNumber(intervalOverBudgetFactor, FRAME_INTERVAL_OVER_BUDGET_FACTOR);
  if (intervalTime > budget * factor) {
    return Math.max(workTime, intervalTime);
  }
  return workTime;
}

export function planRequiredVisibleStorageStarts({
  hardLoadBudget = 0,
  totalStorageActiveCap = 0,
  requiredStorageReserve = 0,
  hardStorageLoadApplies = 0,
  requiredStorageActive = 0,
  totalStorageActiveBeforeHardStarts = 0,
} = {}) {
  const hardBudget = normalizeBudget(hardLoadBudget);
  const activeCap = normalizeBudget(totalStorageActiveCap);
  const reserve = normalizeBudget(requiredStorageReserve);
  const hardApplies = normalizeBudget(hardStorageLoadApplies);
  const requiredActive = normalizeBudget(requiredStorageActive);
  const totalActiveBeforeHardStarts = normalizeBudget(totalStorageActiveBeforeHardStarts);
  const missingRequiredActiveReserve = Math.max(0, reserve - requiredActive);
  const requiredStorageStartActiveCap = missingRequiredActiveReserve > 0
    ? Math.max(
      activeCap,
      totalActiveBeforeHardStarts + missingRequiredActiveReserve,
    )
    : activeCap;
  const loadStartBudget = Math.max(0, Math.min(
    hardBudget - hardApplies,
    hardBudget - requiredActive,
    requiredStorageStartActiveCap - totalActiveBeforeHardStarts,
  ));
  return {
    missingRequiredActiveReserve,
    requiredStorageStartActiveCap,
    loadStartBudget,
  };
}

export function planPreloadStorageApplyBudget({
  preloadLoadBudget = 0,
  requiredLoadBudget = 0,
  requiredStorageReserve = 0,
  requiredStorageWorkThisFrame = 0,
} = {}) {
  const reservedRequiredLoadBudget = Math.max(
    normalizeBudget(requiredLoadBudget),
    normalizeBudget(requiredStorageReserve),
  );
  const requiredStorageOverReserve = Math.max(
    0,
    normalizeBudget(requiredStorageWorkThisFrame) - reservedRequiredLoadBudget,
  );
  return {
    reservedRequiredLoadBudget,
    requiredStorageOverReserve,
    preloadApplyBudget: Math.max(0, normalizeBudget(preloadLoadBudget) - requiredStorageOverReserve),
  };
}

export function planPreloadStorageStarts({
  preloadApplyBudget = 0,
  preloadStorageLoadApplies = 0,
  preloadStorageActive = 0,
  totalStorageActive = 0,
  totalStorageActiveCap = 0,
  requiredStorageReserve = 0,
  preloadBacklogCapacity = Infinity,
  preloadInFlightCapacity = Infinity,
} = {}) {
  const preloadActiveCap = Math.max(
    0,
    normalizeBudget(totalStorageActiveCap) - normalizeBudget(requiredStorageReserve),
  );
  const preloadLoadStartBudget = Math.max(0, Math.min(
    normalizeBudget(preloadApplyBudget) - normalizeBudget(preloadStorageLoadApplies),
    preloadActiveCap - normalizeBudget(preloadStorageActive),
    normalizeBudget(totalStorageActiveCap) - normalizeBudget(totalStorageActive),
    normalizeCapacity(preloadBacklogCapacity),
    normalizeCapacity(preloadInFlightCapacity),
  ));
  return {
    preloadActiveCap,
    preloadLoadStartBudget,
  };
}

export function normalizeBudgets(budgets = {}) {
  return {
    generation: normalizeBudget(budgets.generation),
    decoration: normalizeBudget(budgets.decoration),
    lighting: normalizeBudget(budgets.lighting),
    meshBuild: normalizeBudget(budgets.meshBuild),
    meshUpload: normalizeBudget(budgets.meshUpload),
    save: normalizeBudget(budgets.save, 1),
    load: normalizeBudget(budgets.load),
    unload: normalizeBudget(budgets.unload),
  };
}

function normalizeChunkWorkPreset(preset) {
  if (typeof preset !== "string") return "custom";
  if (preset === "balanced") return "medium";
  if (Object.prototype.hasOwnProperty.call(REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET, preset)) {
    return preset;
  }
  return "custom";
}

function chunkWorkPresetBudgetsForPreset(preset, baseBudgets) {
  if (preset === "auto" || preset === "custom") {
    return { ...baseBudgets };
  }
  const presetBudgets = CHUNK_WORK_PRESET_BUDGETS[preset];
  return presetBudgets
    ? normalizeBudgets(presetBudgets)
    : { ...baseBudgets };
}

function requiredVisibleBudgetFloorsForPreset(preset) {
  return REQUIRED_VISIBLE_BUDGET_FLOORS_BY_PRESET[preset] || REQUIRED_VISIBLE_BUDGET_FLOORS;
}

function budgetCapsForPreset(preset, presetBudgets = normalizeBudgets()) {
  const presetCaps = CHUNK_WORK_CATCHUP_BUDGET_CAPS_BY_PRESET[preset];
  return presetCaps
    ? { ...presetCaps }
    : createCatchupBudgetCaps(presetBudgets);
}

function createCatchupBudgetCaps(budgets = {}) {
  const normalized = normalizeBudgets(budgets);
  const caps = {};
  for (const [key, value] of Object.entries(normalized)) {
    const bonus = value > 0 ? Math.max(1, Math.ceil(value * CATCHUP_BUDGET_BONUS_FACTOR)) : 0;
    caps[key] = Math.min(BUDGET_CAPS[key], value + bonus);
  }
  return caps;
}

function boostBudgets(baseBudgets, queues, budgetCaps = BUDGET_CAPS) {
  const boosted = { ...baseBudgets };
  const caps = { ...BUDGET_CAPS, ...budgetCaps };
  for (const key of Object.keys(boosted)) {
    if (!queueForBudgetHasPending(key, queues)) continue;
    const base = boosted[key];
    if (base <= 0) continue;
    const bonus = Math.max(1, Math.ceil(base * CATCHUP_BUDGET_BONUS_FACTOR));
    boosted[key] = Math.min(caps[key] ?? BUDGET_CAPS[key], base + bonus);
  }
  return boosted;
}

function scaleBudgets(baseBudgets, factor) {
  const scaled = {};
  for (const [key, value] of Object.entries(baseBudgets)) {
    if (key === "save") {
      scaled[key] = factor <= 0 ? 1 : Math.max(1, Math.floor(value * factor));
    } else {
      scaled[key] = Math.max(0, Math.floor(value * factor));
    }
  }
  return scaled;
}

function createZeroBudgets() {
  return {
    generation: 0,
    decoration: 0,
    lighting: 0,
    meshBuild: 0,
    meshUpload: 0,
    save: 0,
    load: 0,
    unload: 0,
  };
}

function throttleStreamingBudgets(baseBudgets) {
  return scaleBudgets(baseBudgets, MOVING_STREAMING_THROTTLE_FACTOR);
}

function applyInteractiveRepairFloors(budgets, queues) {
  const preserved = { ...budgets };
  if (queues.interactiveLightingQueued > 0) {
    preserved.lighting = Math.min(
      BUDGET_CAPS.lighting,
      Math.max(preserved.lighting, INTERACTIVE_REPAIR_BUDGET_FLOORS.lighting),
    );
  }
  if (queues.meshRepairQueued > 0 || queues.interactiveRepairQueued > 0) {
    preserved.meshBuild = Math.min(
      BUDGET_CAPS.meshBuild,
      Math.max(preserved.meshBuild, INTERACTIVE_REPAIR_BUDGET_FLOORS.meshBuild),
    );
  }
  if (queues.meshUploadRepairQueued > 0 || queues.interactiveRepairQueued > 0) {
    preserved.meshUpload = Math.min(
      BUDGET_CAPS.meshUpload,
      Math.max(preserved.meshUpload, INTERACTIVE_REPAIR_BUDGET_FLOORS.meshUpload),
    );
  }
  return preserved;
}

function applyRequiredVisibleFloors(budgets, queues, baseBudgets = budgets, {
  floors = REQUIRED_VISIBLE_BUDGET_FLOORS,
  reservePreload = false,
} = {}) {
  const preserved = { ...budgets };
  for (const [budgetKey, queueKey] of Object.entries(REQUIRED_VISIBLE_BUDGET_QUEUE_KEYS)) {
    const queued = queues[queueKey] +
      (budgetKey === "lighting" ? queues.boundaryRequiredLightingQueued : 0);
    if (queued <= 0) continue;

    const floor = floors[budgetKey] ?? 0;
    let target = floor;
    const preloadQueueKey = PRELOAD_BUDGET_QUEUE_KEYS[budgetKey];
    if (reservePreload && preloadQueueKey && queues[preloadQueueKey] > 0) {
      target = Math.max(target, baseBudgets[budgetKey] ?? 0);
    }
    preserved[budgetKey] = Math.min(
      BUDGET_CAPS[budgetKey],
      Math.max(preserved[budgetKey], target),
    );
  }
  return preserved;
}

function applyUnloadCleanupFloor(budgets, queues) {
  if (queues.unloadQueued <= 0 && queues.gpuReleaseQueued <= 0) return budgets;
  return {
    ...budgets,
    unload: Math.min(
      BUDGET_CAPS.unload,
      Math.max(normalizeBudget(budgets.unload), UNLOAD_CLEANUP_BUDGET_FLOOR),
    ),
  };
}

function applySaveRecoveryFloor(budgets, queues) {
  if (queues.saveRecoveryQueued <= 0) return budgets;
  return {
    ...budgets,
    save: Math.min(
      BUDGET_CAPS.save,
      Math.max(normalizeBudget(budgets.save), SAVE_RECOVERY_BUDGET_FLOOR),
    ),
  };
}

function applyBudgetPressureFloors(budgets, queues, pressure, preset) {
  if (!pressure.active) return budgets;
  const caps = pressureCleanupBudgetCapsForPreset(preset);
  const bonus = pressureCleanupBonusFor(pressure);
  const preserved = { ...budgets };
  preserved.unload = Math.min(
    caps.unload,
    Math.max(normalizeBudget(preserved.unload) + bonus, 1 + bonus),
  );
  if (queues.saveRecoveryQueued > 0) {
    preserved.save = Math.min(
      caps.save,
      Math.max(
        normalizeBudget(preserved.save) + bonus,
        SAVE_RECOVERY_BUDGET_FLOOR + bonus,
      ),
    );
  }
  return preserved;
}

function pressureCleanupBudgetCapsForPreset(preset) {
  const caps = PRESSURE_CLEANUP_BUDGET_CAPS_BY_PRESET[preset] ??
    PRESSURE_CLEANUP_BUDGET_CAPS_BY_PRESET.medium;
  return {
    unload: Math.min(BUDGET_CAPS.unload, caps.unload),
    save: Math.min(BUDGET_CAPS.save, caps.save),
  };
}

function pressureCleanupBonusFor(pressure) {
  if (!pressure?.active) return 0;
  const chunkBytes = Math.max(1, normalizeBudget(pressure.estimatedChunkBytes, 1));
  let bonus = 0;
  if (pressure.retainedChunksOverTarget > 0) {
    bonus += Math.min(4, Math.ceil(pressure.retainedChunksOverTarget / 8));
  }
  if (pressure.retainedMemoryOverTargetBytes > 0) {
    bonus += Math.min(4, Math.ceil(pressure.retainedMemoryOverTargetBytes / (chunkBytes * 4)));
  }
  if (pressure.terrainGpuMemoryOverTargetBytes > 0) {
    bonus += Math.min(4, Math.ceil(pressure.terrainGpuMemoryOverTargetBytes / (chunkBytes * 2)));
  }
  return Math.min(6, bonus);
}

function requiredBudgetsFromBudgets(budgets, queues, floors = REQUIRED_VISIBLE_BUDGET_FLOORS) {
  const requiredBudgets = createEmptyRequiredBudgets();
  for (const [budgetKey, queueKey] of Object.entries(REQUIRED_VISIBLE_BUDGET_QUEUE_KEYS)) {
    const queued = queues[queueKey] +
      (budgetKey === "lighting" ? queues.boundaryRequiredLightingQueued : 0);
    if (queued <= 0) continue;
    requiredBudgets[budgetKey] = Math.min(
      normalizeBudget(budgets[budgetKey]),
      floors[budgetKey] ?? 0,
    );
  }
  return requiredBudgets;
}

function preloadBudgetsFromBudgets(
  budgets,
  requiredBudgets = createEmptyRequiredBudgets(),
  { allowPreload = true, pressureThrottleFactor = 1 } = {},
) {
  if (!allowPreload) return createEmptyPreloadBudgets();
  const factor = Math.max(0, Math.min(1, Number(pressureThrottleFactor) || 0));
  const load = Math.max(0, normalizeBudget(budgets.load) - normalizeBudget(requiredBudgets.load));
  const generation = Math.max(
    0,
    normalizeBudget(budgets.generation) - normalizeBudget(requiredBudgets.generation),
  );
  const lighting = Math.max(
    0,
    normalizeBudget(budgets.lighting) - normalizeBudget(requiredBudgets.lighting),
  );
  return {
    load: Math.floor(load * factor),
    generation: Math.floor(generation * factor),
    lighting: Math.floor(lighting * factor),
  };
}

function activeThrottleReason(queues, interactiveRepairPending = false, {
  movingFast = false,
  inputActive = false,
  overBudget = false,
  saturated = false,
  uploadPressure = false,
} = {}) {
  if (interactiveRepairPending) return "interactive-repair";
  if (hardRenderBacklogFromQueues(queues).total > 0 || queues.boundaryRequiredLightingQueued > 0) {
    return "required-visible";
  }
  if (queues.meshUploadQueued > 0) return "upload";
  if (queues.meshQueued > 0) return "mesh-build";
  if (queues.lightingQueued > 0) return "lighting";
  if (preloadBacklogFromQueues(queues).total > 0) {
    if (overBudget) return "over-budget-preload";
    if (uploadPressure) return "upload";
    if (saturated) return "worker-saturated";
    if (movingFast || inputActive) return "movement-throttled-preload";
    return "preload";
  }
  if (
    queues.generationQueued > 0 ||
    queues.decorationQueued > 0 ||
    queues.storageLoadQueued > 0 ||
    queues.saveQueued > 0 ||
    queues.saveRecoveryQueued > 0 ||
    queues.unloadQueued > 0 ||
    queues.gpuReleaseQueued > 0
  ) {
    return "streaming";
  }
  return "none";
}

function queueForBudgetHasPending(key, queues) {
  switch (key) {
    case "generation":
      return queues.generationQueued > 0 ||
        queues.hardGenerationQueued > 0 ||
        queues.preloadGenerationQueued > 0;
    case "decoration":
      return queues.decorationQueued > 0;
    case "lighting":
      return queues.lightingQueued > 0;
    case "meshBuild":
      return queues.meshQueued > 0;
    case "meshUpload":
      return queues.meshUploadQueued > 0;
    case "save":
      return queues.saveQueued > 0 || queues.saveRecoveryQueued > 0;
    case "load":
      return queues.storageLoadQueued > 0 ||
        queues.hardStorageQueued > 0 ||
        queues.preloadStorageQueued > 0;
    case "unload":
      return queues.unloadQueued > 0 || queues.gpuReleaseQueued > 0;
    default:
      return false;
  }
}

function preloadThrottleReasonFor({
  queues,
  hardRenderBacklog,
  preloadBacklog,
  movingFast = false,
  inputActive = false,
  overBudget = false,
  saturated = false,
  uploadPressure = false,
}) {
  if (preloadBacklog.total <= 0) return "none";
  if (overBudget) return "over-budget";
  if (hardRenderBacklog.total > 0) return "required-visible-reserve";
  if (uploadPressure) return "upload-pressure";
  if (saturated || queuesSaturated(queues)) return "worker-saturated";
  if (inputActive) return "input-active";
  if (movingFast) return "movement";
  return "none";
}

function queuesPending(queues) {
  return (
    queues.generationQueued +
    queues.decorationQueued +
    queues.lightingQueued +
    queues.interactiveLightingQueued +
    queues.meshQueued +
    queues.meshRepairQueued +
    queues.meshUploadQueued +
    queues.meshUploadRepairQueued +
    queues.interactiveRepairQueued +
    queues.hardStorageQueued +
    queues.hardGenerationQueued +
    queues.hardDecorationQueued +
    queues.hardLightingQueued +
    queues.boundaryRequiredLightingQueued +
    queues.hardMeshQueued +
    queues.hardMeshUploadQueued +
    queues.preloadStorageQueued +
    queues.preloadGenerationQueued +
    queues.preloadLightingQueued +
    queues.saveQueued +
    queues.saveRecoveryQueued +
    queues.storageLoadQueued +
    queues.unloadQueued +
    queues.gpuReleaseQueued
  ) > 0;
}

function recoveryWorkPending(queues, hardRenderBacklog, interactiveRepairPending = false, pressure = null) {
  return hardRenderBacklog.total > 0 ||
    queues.boundaryRequiredLightingQueued > 0 ||
    interactiveRepairPending ||
    queues.unloadQueued > 0 ||
    queues.saveRecoveryQueued > 0 ||
    queues.gpuReleaseQueued > 0 ||
    pressure?.active === true;
}

function recoverySubsystemFor(queues, hardRenderBacklog, interactiveRepairPending = false, pressure = null) {
  if (hardRenderBacklog.total > 0) return "required-visible";
  if (queues.boundaryRequiredLightingQueued > 0) return "required-visible";
  if (interactiveRepairPending) return "interactive-repair";
  if (queues.unloadQueued > 0) return "unload";
  if (queues.saveRecoveryQueued > 0) return "save";
  if (queues.gpuReleaseQueued > 0) return "gpu-release";
  if ((pressure?.terrainGpuMemoryOverTargetBytes ?? 0) > 0) return "gpu-release";
  if (
    (pressure?.retainedChunksOverTarget ?? 0) > 0 ||
    (pressure?.retainedMemoryOverTargetBytes ?? 0) > 0
  ) {
    return "unload";
  }
  return "none";
}

function recoveryBlockerFor(queues, hardRenderBacklog, interactiveRepairPending = false, pressure = null) {
  if (hardRenderBacklog.storage > 0) return "storage";
  if (hardRenderBacklog.generation > 0) return "generation";
  if (hardRenderBacklog.decoration > 0) return "decoration";
  if (hardRenderBacklog.lighting > 0 || queues.boundaryRequiredLightingQueued > 0) return "lighting";
  if (hardRenderBacklog.mesh > 0) return "mesh-build";
  if (hardRenderBacklog.upload > 0) return "upload";
  if (interactiveRepairPending) return "interactive-repair";
  if (queues.unloadQueued > 0) return "unload";
  if (queues.saveRecoveryQueued > 0) return "save";
  if (queues.gpuReleaseQueued > 0) return "gpu-release";
  if ((pressure?.terrainGpuMemoryOverTargetBytes ?? 0) > 0) return "gpu-release";
  if (
    (pressure?.retainedChunksOverTarget ?? 0) > 0 ||
    (pressure?.retainedMemoryOverTargetBytes ?? 0) > 0
  ) {
    return "unload";
  }
  return "none";
}

function recoverySubsystemCode(subsystem) {
  return RECOVERY_SUBSYSTEM_CODES[subsystem] ?? RECOVERY_SUBSYSTEM_CODES.none;
}

function recoveryBlockerCode(blocker) {
  return RECOVERY_BLOCKER_CODES[blocker] ?? RECOVERY_BLOCKER_CODES.none;
}

function normalizeBudgetPressure(pressure = {}) {
  const retainedChunksOverTarget = normalizeBudget(
    pressure.retainedChunksOverTarget ?? pressure.retainedOverTarget,
  );
  const retainedMemoryOverTargetBytes = normalizeBudget(
    pressure.retainedMemoryOverTargetBytes ?? pressure.memoryOverTargetBytes,
  );
  const terrainGpuMemoryOverTargetBytes = normalizeBudget(
    pressure.terrainGpuMemoryOverTargetBytes ?? pressure.gpuTerrainMemoryOverTargetBytes,
  );
  const estimatedChunkBytes = Math.max(
    1,
    normalizeBudget(pressure.estimatedChunkBytes, 1),
  );
  return {
    retainedChunksOverTarget,
    retainedMemoryOverTargetBytes,
    terrainGpuMemoryOverTargetBytes,
    estimatedChunkBytes,
    active: retainedChunksOverTarget > 0 ||
      retainedMemoryOverTargetBytes > 0 ||
      terrainGpuMemoryOverTargetBytes > 0,
  };
}

function budgetPressureSourceFor(pressure) {
  if (!pressure?.active) return "none";
  const sources = [
    pressure.retainedChunksOverTarget > 0 ? "retained-chunks" : null,
    pressure.retainedMemoryOverTargetBytes > 0 ? "retained-memory" : null,
    pressure.terrainGpuMemoryOverTargetBytes > 0 ? "terrain-gpu" : null,
  ].filter(Boolean);
  if (sources.length === 0) return "none";
  if (sources.length > 1) return "mixed";
  return sources[0];
}

function budgetPressureSourceCodeFor(source) {
  return BUDGET_PRESSURE_SOURCE_CODES[source] ?? BUDGET_PRESSURE_SOURCE_CODES.none;
}

function queuesSaturated(queues) {
  const generationSaturated = (
    queues.generationQueued > 0 &&
    queues.generationWorkerCount > 0 &&
    queues.generationInFlight >= queues.generationWorkerCount
  );
  const meshSaturated = (
    queues.meshQueued > 0 &&
    queues.meshWorkerCount > 0 &&
    queues.meshInFlight >= queues.meshWorkerCount
  );
  const storageSaturated = (
    queues.storageLoadQueued > 0 &&
    queues.storageLoadInFlight >= Math.max(1, queues.storageLoadBudget)
  );
  return generationSaturated || meshSaturated || storageSaturated;
}

function normalizeQueues(queues = {}) {
  return {
    generationQueued: normalizeBudget(queues.generationQueued),
    generationInFlight: normalizeBudget(queues.generationInFlight),
    generationWorkerCount: normalizeBudget(queues.generationWorkerCount),
    decorationQueued: normalizeBudget(queues.decorationQueued),
    lightingQueued: normalizeBudget(queues.lightingQueued),
    interactiveLightingQueued: normalizeBudget(queues.interactiveLightingQueued),
    meshQueued: normalizeBudget(queues.meshQueued),
    meshRepairQueued: normalizeBudget(queues.meshRepairQueued),
    meshUploadQueued: normalizeBudget(queues.meshUploadQueued),
    meshUploadRepairQueued: normalizeBudget(queues.meshUploadRepairQueued),
    interactiveRepairQueued: normalizeBudget(queues.interactiveRepairQueued),
    meshInFlight: normalizeBudget(queues.meshInFlight),
    meshWorkerCount: normalizeBudget(queues.meshWorkerCount),
    hardStorageQueued: normalizeBudget(queues.hardStorageQueued),
    hardGenerationQueued: normalizeBudget(queues.hardGenerationQueued),
    hardDecorationQueued: normalizeBudget(queues.hardDecorationQueued),
    hardLightingQueued: normalizeBudget(queues.hardLightingQueued),
    boundaryRequiredLightingQueued: normalizeBudget(queues.boundaryRequiredLightingQueued),
    hardMeshQueued: normalizeBudget(queues.hardMeshQueued),
    hardMeshUploadQueued: normalizeBudget(queues.hardMeshUploadQueued),
    preloadStorageQueued: normalizeBudget(queues.preloadStorageQueued),
    preloadGenerationQueued: normalizeBudget(queues.preloadGenerationQueued),
    preloadLightingQueued: normalizeBudget(queues.preloadLightingQueued),
    saveQueued: normalizeBudget(queues.saveQueued),
    saveRecoveryQueued: normalizeBudget(queues.saveRecoveryQueued),
    storageLoadQueued: normalizeBudget(queues.storageLoadQueued),
    storageLoadInFlight: normalizeBudget(queues.storageLoadInFlight),
    storageLoadBudget: normalizeBudget(queues.storageLoadBudget),
    unloadQueued: normalizeBudget(queues.unloadQueued),
    gpuReleaseQueued: normalizeBudget(queues.gpuReleaseQueued),
  };
}

function createDecision({
  state,
  tier,
  reason,
  preset = "custom",
  baseBudgets,
  budgets,
  presetBudgets = baseBudgets,
  budgetCaps = BUDGET_CAPS,
  requiredVisibleBudgetFloors = REQUIRED_VISIBLE_BUDGET_FLOORS,
  frameBudgetMs = DEFAULT_FRAME_BUDGET_MS,
  frameTimeMs = 0,
  overBudget = false,
  severeOverBudget = false,
  playerSpeed = 0,
  inputActive = false,
  movementInputActive = false,
  movingFast = false,
  stationary = false,
  saturated = false,
  uploadPressure = false,
  pending = false,
  recoveryPending = false,
  recoveryMode = false,
  recoverySubsystem = "none",
  recoverySubsystemCode = RECOVERY_SUBSYSTEM_CODES.none,
  recoveryBlocker = "none",
  recoveryBlockerCode = RECOVERY_BLOCKER_CODES.none,
  budgetPressure = null,
  budgetPressureActive = false,
  budgetPressureSource = "none",
  budgetPressureSourceCode = BUDGET_PRESSURE_SOURCE_CODES.none,
  pressureCleanupBonus = 0,
  interactiveRepairPending = false,
  throttleReason = "none",
  preloadThrottleReason = "none",
  hardRenderBacklog = null,
  preloadBacklog = null,
  requiredBudgets = null,
  preloadBudgets = null,
  zeroBudgetBlockers = null,
  stationaryFrames = 0,
  underBudgetFrames = 0,
  overBudgetFrames = 0,
  interactiveRepairFrames = 0,
  interactiveRepairWarningFrames = DEFAULT_INTERACTIVE_REPAIR_WARNING_FRAMES,
  interactiveRepairWarning = false,
}) {
  return {
    state,
    tier,
    tierIndex: TIER_INDEX[tier] ?? TIER_INDEX.base,
    reason,
    preset,
    budgets: { ...budgets },
    baseBudgets: { ...baseBudgets },
    presetBudgets: { ...presetBudgets },
    budgetCaps: { ...budgetCaps },
    requiredVisibleBudgetFloors: { ...requiredVisibleBudgetFloors },
    frameBudgetMs,
    frameTimeMs,
    overBudget,
    severeOverBudget,
    playerSpeed,
    inputActive,
    movementInputActive,
    movingFast,
    stationary,
    saturated,
    uploadPressure,
    pending,
    recoveryPending,
    recoveryMode,
    recoverySubsystem,
    recoverySubsystemCode,
    recoveryBlocker,
    recoveryBlockerCode,
    budgetPressure: budgetPressure || normalizeBudgetPressure(),
    budgetPressureActive,
    budgetPressureSource,
    budgetPressureSourceCode,
    pressureCleanupBonus,
    interactiveRepairPending,
    throttleReason,
    preloadThrottleReason,
    hardRenderBacklog: hardRenderBacklog || createEmptyBacklog(),
    preloadBacklog: preloadBacklog || createEmptyBacklog(),
    requiredBudgets: requiredBudgets || createEmptyRequiredBudgets(),
    preloadBudgets: preloadBudgets || createEmptyPreloadBudgets(),
    laneBudgets: createLaneBudgetReport(
      budgets,
      requiredBudgets || createEmptyRequiredBudgets(),
      preloadBudgets || createEmptyPreloadBudgets(),
    ),
    lightingLaneBudgets: createLightingLaneBudgetReport(
      budgets,
      requiredBudgets || createEmptyRequiredBudgets(),
      preloadBudgets || createEmptyPreloadBudgets(),
      hardRenderBacklog || createEmptyBacklog(),
    ),
    zeroBudgetBlockers: zeroBudgetBlockers || createEmptyZeroBudgetBlockers(),
    stationaryFrames,
    underBudgetFrames,
    overBudgetFrames,
    interactiveRepairFrames,
    interactiveRepairWarningFrames,
    interactiveRepairWarning,
  };
}

function createLaneBudgetReport(
  budgets,
  requiredBudgets = createEmptyRequiredBudgets(),
  preloadBudgets = createEmptyPreloadBudgets(),
) {
  const normalizedBudgets = normalizeBudgets(budgets);
  const normalizedRequired = {
    ...createEmptyRequiredBudgets(),
    ...requiredBudgets,
  };
  const normalizedPreload = {
    ...createEmptyPreloadBudgets(),
    ...preloadBudgets,
    decoration: 0,
    meshBuild: 0,
    meshUpload: 0,
  };
  const background = {
    load: Math.max(
      0,
      normalizedBudgets.load - normalizeBudget(normalizedRequired.load) - normalizeBudget(normalizedPreload.load),
    ),
    generation: Math.max(
      0,
      normalizedBudgets.generation -
        normalizeBudget(normalizedRequired.generation) -
        normalizeBudget(normalizedPreload.generation),
    ),
    decoration: Math.max(0, normalizedBudgets.decoration - normalizeBudget(normalizedRequired.decoration)),
    lighting: Math.max(
      0,
      normalizedBudgets.lighting -
        normalizeBudget(normalizedRequired.lighting) -
        normalizeBudget(normalizedPreload.lighting),
    ),
    meshBuild: Math.max(0, normalizedBudgets.meshBuild - normalizeBudget(normalizedRequired.meshBuild)),
    meshUpload: Math.max(0, normalizedBudgets.meshUpload - normalizeBudget(normalizedRequired.meshUpload)),
    save: normalizedBudgets.save,
    unload: normalizedBudgets.unload,
  };
  return {
    total: normalizedBudgets,
    requiredVisible: normalizedRequired,
    preload: normalizedPreload,
    background,
  };
}

function createLightingLaneBudgetReport(
  budgets,
  requiredBudgets = createEmptyRequiredBudgets(),
  preloadBudgets = createEmptyPreloadBudgets(),
  hardRenderBacklog = createEmptyBacklog(),
) {
  const total = normalizeBudget(budgets?.lighting);
  const requiredVisible = Math.min(total, normalizeBudget(requiredBudgets?.lighting));
  const boundaryRequired = (hardRenderBacklog?.lighting ?? 0) > 0
    ? 0
    : requiredVisible;
  const preload = Math.min(
    Math.max(0, total - requiredVisible),
    normalizeBudget(preloadBudgets?.lighting),
  );
  const nonCritical = Math.max(0, total - requiredVisible - preload);
  return {
    total,
    requiredVisible,
    boundaryRequired,
    dirtySaveConsistency: nonCritical,
    preload,
    nonCritical,
  };
}

function hardRenderBacklogFromQueues(queues) {
  const storage = queues.hardStorageQueued;
  const generation = queues.hardGenerationQueued;
  const decoration = queues.hardDecorationQueued;
  const lighting = queues.hardLightingQueued;
  const mesh = queues.hardMeshQueued;
  const upload = queues.hardMeshUploadQueued;
  return {
    storage,
    generation,
    decoration,
    lighting,
    mesh,
    upload,
    total: storage + generation + decoration + lighting + mesh + upload,
  };
}

function preloadBacklogFromQueues(queues) {
  const storage = queues.preloadStorageQueued;
  const generation = queues.preloadGenerationQueued;
  const lighting = queues.preloadLightingQueued;
  return {
    storage,
    generation,
    lighting,
    total: storage + generation + lighting,
  };
}

function zeroBudgetBlockersFromQueues(budgets, queues) {
  const storage = budgets.load <= 0 && queues.hardStorageQueued > 0 ? 1 : 0;
  const generation = budgets.generation <= 0 && queues.hardGenerationQueued > 0 ? 1 : 0;
  const decoration = budgets.decoration <= 0 && queues.hardDecorationQueued > 0 ? 1 : 0;
  const lighting = budgets.lighting <= 0 &&
    (queues.hardLightingQueued > 0 || queues.boundaryRequiredLightingQueued > 0)
    ? 1
    : 0;
  const meshBuild = budgets.meshBuild <= 0 && queues.hardMeshQueued > 0 ? 1 : 0;
  const meshUpload = budgets.meshUpload <= 0 && queues.hardMeshUploadQueued > 0 ? 1 : 0;
  return {
    storage,
    generation,
    decoration,
    lighting,
    meshBuild,
    meshUpload,
    total: storage + generation + decoration + lighting + meshBuild + meshUpload,
  };
}

function createEmptyBacklog() {
  return {
    storage: 0,
    generation: 0,
    decoration: 0,
    lighting: 0,
    mesh: 0,
    upload: 0,
    total: 0,
  };
}

function createEmptyZeroBudgetBlockers() {
  return {
    storage: 0,
    generation: 0,
    decoration: 0,
    lighting: 0,
    meshBuild: 0,
    meshUpload: 0,
    total: 0,
  };
}

function createEmptyPreloadBudgets() {
  return {
    load: 0,
    generation: 0,
    lighting: 0,
  };
}

function createEmptyRequiredBudgets() {
  return {
    load: 0,
    generation: 0,
    decoration: 0,
    lighting: 0,
    meshBuild: 0,
    meshUpload: 0,
  };
}

function normalizeBudget(value, fallback = 0) {
  const numeric = Number(value);
  const finite = Number.isFinite(numeric) ? numeric : fallback;
  return Math.max(0, Math.floor(finite));
}

function normalizeNonNegativeNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, number);
}

function normalizeCapacity(value, fallback = 0) {
  const numeric = Number(value);
  if (numeric === Infinity) return Infinity;
  const finite = Number.isFinite(numeric) ? numeric : fallback;
  return Math.max(0, Math.floor(finite));
}

function normalizePositiveNumber(value, fallback) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
}
