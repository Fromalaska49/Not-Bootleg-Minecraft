import {
  AUTO_GRAPHICS_PRESET,
  DEFAULT_AUTO_GRAPHICS_TIER,
  autoGraphicsTierSettings,
  normalizeAutoGraphicsTier,
} from "../storage/settings.js";

export const AUTO_GRAPHICS_SAMPLE_FRAMES = 90;
export const AUTO_GRAPHICS_COOLDOWN_FRAMES = 120;
export const AUTO_GRAPHICS_RECOVERY_WINDOWS = 3;

const OVER_BUDGET_RATIO_DOWNGRADE = 0.18;
const AVERAGE_WORK_BUDGET_RATIO_DOWNGRADE = 0.85;
const WORST_WORK_BUDGET_RATIO_DOWNGRADE = 1.45;
const AVERAGE_FRAME_BUDGET_RATIO_DOWNGRADE = 1.1;
const QUEUE_PRESSURE_DOWNGRADE = 1.25;
const OVER_BUDGET_RATIO_STABLE = 0.02;
const AVERAGE_WORK_BUDGET_RATIO_STABLE = 0.55;
const WORST_WORK_BUDGET_RATIO_STABLE = 0.9;
const AVERAGE_FRAME_BUDGET_RATIO_STABLE = 1.02;
const QUEUE_PRESSURE_STABLE = 0.35;

export function createAutoGraphicsTunerState() {
  return {
    sampleFrames: 0,
    totalFrameTimeMs: 0,
    totalFrameWorkTimeMs: 0,
    worstFrameTimeMs: 0,
    worstFrameWorkTimeMs: 0,
    overBudgetFrames: 0,
    totalQueuePressure: 0,
    cooldownFrames: 0,
    stableWindows: 0,
    lastTier: DEFAULT_AUTO_GRAPHICS_TIER,
    lastReason: "warming",
    lastMetrics: autoGraphicsEmptyMetrics(),
  };
}

export function resetAutoGraphicsTunerState(state = createAutoGraphicsTunerState()) {
  Object.assign(state, createAutoGraphicsTunerState());
  return state;
}

export function updateAutoGraphicsTuner(state = createAutoGraphicsTunerState(), sample = {}) {
  const settings = sample.settings ?? {};
  if (settings.preset !== AUTO_GRAPHICS_PRESET) {
    resetAutoGraphicsSamples(state);
    state.stableWindows = 0;
    state.lastReason = "inactive";
    return { changed: false, state };
  }

  const currentTier = normalizeAutoGraphicsTier(settings.autoTier);
  state.lastTier = currentTier;
  collectAutoGraphicsSample(state, sample);

  if (state.sampleFrames < AUTO_GRAPHICS_SAMPLE_FRAMES) {
    state.lastReason = "sampling";
    return { changed: false, state };
  }

  const metrics = autoGraphicsWindowMetrics(state, sample.frameBudgetMs);
  state.lastMetrics = metrics;
  resetAutoGraphicsSamples(state);

  if (state.cooldownFrames > 0) {
    state.cooldownFrames = Math.max(0, state.cooldownFrames - AUTO_GRAPHICS_SAMPLE_FRAMES);
    state.lastReason = "cooldown";
    return { changed: false, state, metrics };
  }

  if (shouldDowngradeAutoGraphics(metrics) && currentTier > 0) {
    const nextTier = currentTier - 1;
    state.cooldownFrames = AUTO_GRAPHICS_COOLDOWN_FRAMES;
    state.stableWindows = 0;
    state.lastTier = nextTier;
    state.lastReason = downgradeReason(metrics);
    return {
      changed: true,
      tier: nextTier,
      settings: autoGraphicsTierSettings(nextTier),
      reason: state.lastReason,
      metrics,
      state,
    };
  }

  if (isStableAutoGraphicsWindow(metrics) && currentTier < DEFAULT_AUTO_GRAPHICS_TIER) {
    state.stableWindows += 1;
    state.lastReason = "stable";
    if (state.stableWindows >= AUTO_GRAPHICS_RECOVERY_WINDOWS) {
      const nextTier = currentTier + 1;
      state.cooldownFrames = AUTO_GRAPHICS_COOLDOWN_FRAMES;
      state.stableWindows = 0;
      state.lastTier = nextTier;
      state.lastReason = "recovering";
      return {
        changed: true,
        tier: nextTier,
        settings: autoGraphicsTierSettings(nextTier),
        reason: state.lastReason,
        metrics,
        state,
      };
    }
  } else {
    state.stableWindows = 0;
    state.lastReason = "holding";
  }

  return { changed: false, state, metrics };
}

export function autoGraphicsDebugState(state = createAutoGraphicsTunerState()) {
  return {
    tier: state.lastTier,
    defaultTier: DEFAULT_AUTO_GRAPHICS_TIER,
    sampleFrames: state.sampleFrames,
    sampleTargetFrames: AUTO_GRAPHICS_SAMPLE_FRAMES,
    cooldownFrames: state.cooldownFrames,
    stableWindows: state.stableWindows,
    recoveryWindows: AUTO_GRAPHICS_RECOVERY_WINDOWS,
    reason: state.lastReason,
    metrics: { ...state.lastMetrics },
  };
}

function collectAutoGraphicsSample(state, {
  frameTimeMs = 0,
  frameWorkTimeMs = 0,
  frameBudgetMs = 1000 / 30,
  queuePressure = 0,
} = {}) {
  const budget = normalizePositiveNumber(frameBudgetMs, 1000 / 30);
  const frameTime = normalizeNonNegativeNumber(frameTimeMs);
  const workTime = normalizeNonNegativeNumber(frameWorkTimeMs);
  const normalizedQueuePressure = normalizeNonNegativeNumber(queuePressure);

  state.sampleFrames += 1;
  state.totalFrameTimeMs += frameTime;
  state.totalFrameWorkTimeMs += workTime;
  state.worstFrameTimeMs = Math.max(state.worstFrameTimeMs, frameTime);
  state.worstFrameWorkTimeMs = Math.max(state.worstFrameWorkTimeMs, workTime);
  state.totalQueuePressure += normalizedQueuePressure;
  if (workTime > budget || frameTime > budget * AVERAGE_FRAME_BUDGET_RATIO_DOWNGRADE) {
    state.overBudgetFrames += 1;
  }
}

function autoGraphicsWindowMetrics(state, frameBudgetMs) {
  const frames = Math.max(1, state.sampleFrames);
  const budget = normalizePositiveNumber(frameBudgetMs, 1000 / 30);
  const averageFrameTimeMs = state.totalFrameTimeMs / frames;
  const averageFrameWorkTimeMs = state.totalFrameWorkTimeMs / frames;
  const averageQueuePressure = state.totalQueuePressure / frames;
  return {
    frames,
    frameBudgetMs: budget,
    averageFrameTimeMs,
    averageFrameWorkTimeMs,
    worstFrameTimeMs: state.worstFrameTimeMs,
    worstFrameWorkTimeMs: state.worstFrameWorkTimeMs,
    overBudgetRatio: state.overBudgetFrames / frames,
    averageQueuePressure,
  };
}

function autoGraphicsEmptyMetrics() {
  return {
    frames: 0,
    frameBudgetMs: 1000 / 30,
    averageFrameTimeMs: 0,
    averageFrameWorkTimeMs: 0,
    worstFrameTimeMs: 0,
    worstFrameWorkTimeMs: 0,
    overBudgetRatio: 0,
    averageQueuePressure: 0,
  };
}

function resetAutoGraphicsSamples(state) {
  state.sampleFrames = 0;
  state.totalFrameTimeMs = 0;
  state.totalFrameWorkTimeMs = 0;
  state.worstFrameTimeMs = 0;
  state.worstFrameWorkTimeMs = 0;
  state.overBudgetFrames = 0;
  state.totalQueuePressure = 0;
}

function shouldDowngradeAutoGraphics(metrics) {
  return metrics.overBudgetRatio >= OVER_BUDGET_RATIO_DOWNGRADE ||
    metrics.averageFrameWorkTimeMs >= metrics.frameBudgetMs * AVERAGE_WORK_BUDGET_RATIO_DOWNGRADE ||
    metrics.worstFrameWorkTimeMs >= metrics.frameBudgetMs * WORST_WORK_BUDGET_RATIO_DOWNGRADE ||
    metrics.averageFrameTimeMs >= metrics.frameBudgetMs * AVERAGE_FRAME_BUDGET_RATIO_DOWNGRADE ||
    metrics.averageQueuePressure >= QUEUE_PRESSURE_DOWNGRADE;
}

function isStableAutoGraphicsWindow(metrics) {
  return metrics.overBudgetRatio <= OVER_BUDGET_RATIO_STABLE &&
    metrics.averageFrameWorkTimeMs <= metrics.frameBudgetMs * AVERAGE_WORK_BUDGET_RATIO_STABLE &&
    metrics.worstFrameWorkTimeMs <= metrics.frameBudgetMs * WORST_WORK_BUDGET_RATIO_STABLE &&
    metrics.averageFrameTimeMs <= metrics.frameBudgetMs * AVERAGE_FRAME_BUDGET_RATIO_STABLE &&
    metrics.averageQueuePressure <= QUEUE_PRESSURE_STABLE;
}

function downgradeReason(metrics) {
  if (metrics.averageQueuePressure >= QUEUE_PRESSURE_DOWNGRADE) return "queue-pressure";
  if (metrics.overBudgetRatio >= OVER_BUDGET_RATIO_DOWNGRADE) return "over-budget";
  if (metrics.worstFrameWorkTimeMs >= metrics.frameBudgetMs * WORST_WORK_BUDGET_RATIO_DOWNGRADE) return "worst-frame-work";
  if (metrics.averageFrameWorkTimeMs >= metrics.frameBudgetMs * AVERAGE_WORK_BUDGET_RATIO_DOWNGRADE) return "frame-work";
  return "frame-time";
}

function normalizePositiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function normalizeNonNegativeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}
