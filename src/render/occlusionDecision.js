export const SECTION_OCCLUSION_DECISION_THRESHOLDS = Object.freeze({
  low: Object.freeze({
    minCulledSectionRatio: 0.25,
    maxOcclusionTimeMs: 0.75,
  }),
  medium: Object.freeze({
    minCulledSectionRatio: 0.15,
    maxOcclusionTimeMs: 1.25,
  }),
  balanced: Object.freeze({
    minCulledSectionRatio: 0.15,
    maxOcclusionTimeMs: 1.25,
  }),
  high: Object.freeze({
    minCulledSectionRatio: 0.05,
    maxOcclusionTimeMs: 2.0,
  }),
  ultra: Object.freeze({
    minCulledSectionRatio: 0.03,
    maxOcclusionTimeMs: 2.5,
  }),
});

const DEFAULT_WINDOW_SIZE = 30;
const DEFAULT_MIN_SAMPLES = 8;
const DEFAULT_PROBE_INTERVAL_FRAMES = 120;
const DEFAULT_PROBE_FRAMES = 1;
const DEFAULT_CAMERA_RESET_RADIANS = Math.PI / 6;
const DEFAULT_FOV_RESET_RADIANS = Math.PI / 36;

export function sectionOcclusionThresholdForPreset(preset = "medium") {
  const key = normalizePreset(preset);
  if (key === "low") return SECTION_OCCLUSION_DECISION_THRESHOLDS.low;
  if (key === "high") return SECTION_OCCLUSION_DECISION_THRESHOLDS.high;
  if (key === "ultra") return SECTION_OCCLUSION_DECISION_THRESHOLDS.ultra;
  return SECTION_OCCLUSION_DECISION_THRESHOLDS.medium;
}

export function createSectionOcclusionDecisionTracker(options = {}) {
  return new SectionOcclusionDecisionTracker(options);
}

export function shouldResetSectionOcclusionSamples(previousState = {}, nextState = {}, {
  cameraResetRadians = DEFAULT_CAMERA_RESET_RADIANS,
  fovResetRadians = DEFAULT_FOV_RESET_RADIANS,
} = {}) {
  if (!previousState?.initialized) return true;
  if (previousState.renderDistance !== nextState.renderDistance) return true;
  if (previousState.preset !== nextState.preset) return true;
  if (previousState.worldLoadGeneration !== nextState.worldLoadGeneration) return true;
  if (previousState.activeWorldId !== nextState.activeWorldId) return true;
  if (previousState.playerChunkX !== nextState.playerChunkX) return true;
  if (previousState.playerChunkZ !== nextState.playerChunkZ) return true;
  if (previousState.cameraPerspectiveIndex !== nextState.cameraPerspectiveIndex) return true;

  const yawDelta = angularDistanceRadians(
    finiteNumber(previousState.yaw),
    finiteNumber(nextState.yaw),
  );
  const cameraResetThreshold = finiteNonNegativeNumber(cameraResetRadians, DEFAULT_CAMERA_RESET_RADIANS);
  const fovResetThreshold = finiteNonNegativeNumber(fovResetRadians, DEFAULT_FOV_RESET_RADIANS);
  if (yawDelta >= cameraResetThreshold) return true;

  const pitchDelta = Math.abs(finiteNumber(previousState.pitch) - finiteNumber(nextState.pitch));
  if (pitchDelta >= cameraResetThreshold) return true;

  const fovDelta = Math.abs(finiteNumber(previousState.fov) - finiteNumber(nextState.fov));
  if (fovDelta >= fovResetThreshold) return true;

  return false;
}

export function decideSectionOcclusion({
  preset = "medium",
  requested = false,
  frameBudgetMs = 16,
  rollingStats = {},
  sceneSignals = {},
} = {}) {
  if (!requested) {
    return {
      active: false,
      reason: "disabled-setting",
      sampleMode: "off",
    };
  }
  if (sceneSignals.supported === false) {
    return {
      active: false,
      reason: "unsupported",
      sampleMode: "off",
    };
  }
  if (sceneSignals.probe === true || sceneSignals.sampling === true) {
    return {
      active: true,
      reason: "sampling",
      sampleMode: "sampling",
    };
  }

  const normalizedPreset = normalizePreset(preset);
  const threshold = sectionOcclusionThresholdForPreset(normalizedPreset);
  const stats = normalizeRollingStats(rollingStats, frameBudgetMs);
  const minSamples = Math.max(1, Math.floor(Number(sceneSignals.minSamples) || DEFAULT_MIN_SAMPLES));
  if (stats.sampleCount < minSamples) {
    return {
      active: true,
      reason: "measuring",
      sampleMode: "measuring",
    };
  }

  if (stats.averageOcclusionTimeMs > hardOcclusionCostLimitMs(threshold, frameBudgetMs) ||
    stats.averageOcclusionTimeMs > threshold.maxOcclusionTimeMs
  ) {
    return {
      active: false,
      reason: "high-cost",
      sampleMode: "disabled",
    };
  }

  const benefitMeetsPreset = stats.culledSectionRatio >= threshold.minCulledSectionRatio;
  const denseOrEnclosed = sceneSignals.denseOrEnclosed === true ||
    sceneSignals.dense === true ||
    sceneSignals.enclosed === true;
  if (benefitMeetsPreset || (denseOrEnclosed && stats.culledSectionRatio >= threshold.minCulledSectionRatio)) {
    return {
      active: true,
      reason: "beneficial",
      sampleMode: "active",
    };
  }

  if (normalizedPreset === "low" || normalizedPreset === "medium") {
    return {
      active: false,
      reason: "low-benefit",
      sampleMode: "disabled",
    };
  }

  return {
    active: true,
    reason: "high-preset",
    sampleMode: "active",
  };
}

export class SectionOcclusionDecisionTracker {
  constructor({
    windowSize = DEFAULT_WINDOW_SIZE,
    minSamples = DEFAULT_MIN_SAMPLES,
    probeIntervalFrames = DEFAULT_PROBE_INTERVAL_FRAMES,
    probeFrames = DEFAULT_PROBE_FRAMES,
  } = {}) {
    this.windowSize = Math.max(1, Math.floor(Number(windowSize) || DEFAULT_WINDOW_SIZE));
    this.minSamples = Math.max(1, Math.floor(Number(minSamples) || DEFAULT_MIN_SAMPLES));
    this.probeIntervalFrames = Math.max(1, Math.floor(Number(probeIntervalFrames) || DEFAULT_PROBE_INTERVAL_FRAMES));
    this.probeFrames = Math.max(1, Math.floor(Number(probeFrames) || DEFAULT_PROBE_FRAMES));
    this.samples = [];
    this.totals = createTotals();
    this.disabledFrames = 0;
    this.probeFramesRemaining = 0;
    this.skipSamplingFrames = 0;
    this.lastRequested = false;
    this.lastPreset = "medium";
    this.lastDecision = {
      requested: false,
      active: false,
      reason: "disabled-setting",
      sampleMode: "off",
    };
  }

  reset({ preserveLowBenefit = false } = {}) {
    if (preserveLowBenefit && this.#canPreserveDisabledSamples()) {
      this.probeFramesRemaining = 0;
      this.skipSamplingFrames = 0;
      this.lastDecision = {
        ...this.lastDecision,
        requested: true,
        active: false,
        sampleMode: "disabled",
      };
      return;
    }

    this.samples.length = 0;
    resetTotals(this.totals);
    this.disabledFrames = 0;
    this.probeFramesRemaining = 0;
    this.skipSamplingFrames = 0;
    this.lastDecision = {
      requested: false,
      active: false,
      reason: "disabled-setting",
      sampleMode: "off",
    };
  }

  decide({
    requested = false,
    preset = "medium",
    frameBudgetMs = 16,
    supported = true,
    sceneSignals = {},
  } = {}) {
    const occlusionRequested = Boolean(requested);
    const normalizedPreset = normalizePreset(preset);
    if (!occlusionRequested) {
      this.reset();
      this.lastRequested = false;
      this.lastPreset = normalizedPreset;
      return this.#writeDecision(false, false, "disabled-setting", "off", frameBudgetMs);
    }

    if (this.lastPreset !== normalizedPreset || this.lastRequested !== occlusionRequested) {
      this.reset();
      this.lastPreset = normalizedPreset;
      this.lastRequested = occlusionRequested;
    }

    if (this.probeFramesRemaining > 0) {
      const skipReason = samplingSkipReason(sceneSignals);
      if (skipReason) {
        this.skipSamplingFrames += 1;
        return this.#writeDecision(true, false, skipReason, "disabled", frameBudgetMs);
      }
      this.probeFramesRemaining -= 1;
      this.disabledFrames = 0;
      this.skipSamplingFrames = 0;
      const probeDecision = decideSectionOcclusion({
        preset: normalizedPreset,
        requested: true,
        frameBudgetMs,
        rollingStats: this.averages(frameBudgetMs),
        sceneSignals: {
          ...sceneSignals,
          supported,
          minSamples: this.minSamples,
          sampling: true,
        },
      });
      return this.#writeDecision(true, probeDecision.active, probeDecision.reason, probeDecision.sampleMode, frameBudgetMs);
    }

    const averages = this.averages(frameBudgetMs);
    const decision = decideSectionOcclusion({
      preset: normalizedPreset,
      requested: true,
      frameBudgetMs,
      rollingStats: averages,
      sceneSignals: {
        ...sceneSignals,
        supported,
        minSamples: this.minSamples,
      },
    });
    if (decision.reason === "high-cost" || decision.reason === "low-benefit") {
      return this.#disabledDecision(decision.reason, decision.sampleMode, frameBudgetMs, sceneSignals);
    }

    this.disabledFrames = 0;
    this.skipSamplingFrames = 0;
    return this.#writeDecision(true, decision.active, decision.reason, decision.sampleMode, frameBudgetMs);
  }

  observe(renderStats = {}, {
    requested = this.lastDecision.requested,
    preset = this.lastPreset,
    frameTimeMs = 0,
    frameBudgetMs = 16,
  } = {}) {
    if (!requested) return this.snapshot({ preset, frameBudgetMs });
    const active = Number(renderStats.occlusionActive ?? renderStats.occlusionCullingEnabled ?? 0) > 0;
    if (!active) return this.snapshot({ preset, frameBudgetMs });

    const visibleSections = Math.max(0, Number(renderStats.visibleSections) || 0);
    const sample = {
      occlusionTimeMs: Math.max(0, Number(renderStats.occlusionTimeMs) || 0),
      occlusionCulledSections: Math.max(0, Number(renderStats.occlusionCulledSections) || 0),
      drawnSections: Math.max(0, Number(renderStats.drawnSections) || 0),
      visibleSections,
      frameTimeImpactMs: Math.max(0, (Number(frameTimeMs) || 0) - Math.max(1, Number(frameBudgetMs) || 1)),
    };
    this.samples.push(sample);
    addSample(this.totals, sample, 1);
    while (this.samples.length > this.windowSize) {
      addSample(this.totals, this.samples.shift(), -1);
    }
    return this.snapshot({ preset, frameBudgetMs });
  }

  averages(frameBudgetMs = 16) {
    const sampleCount = this.samples.length;
    const divisor = Math.max(1, sampleCount);
    const averageVisibleSections = this.totals.visibleSections / divisor;
    const averageOcclusionTimeMs = this.totals.occlusionTimeMs / divisor;
    return {
      sampleCount,
      averageOcclusionTimeMs,
      averageOcclusionCulledSections: this.totals.occlusionCulledSections / divisor,
      averageDrawnSections: this.totals.drawnSections / divisor,
      averageVisibleSections,
      averageFrameTimeImpactMs: this.totals.frameTimeImpactMs / divisor,
      culledSectionRatio: this.totals.occlusionCulledSections / Math.max(1, this.totals.visibleSections),
      costRatio: averageOcclusionTimeMs / Math.max(1, Number(frameBudgetMs) || 1),
    };
  }

  snapshot({
    preset = this.lastPreset,
    frameBudgetMs = 16,
  } = {}) {
    const threshold = sectionOcclusionThresholdForPreset(preset);
    const averages = this.averages(frameBudgetMs);
    return {
      ...this.lastDecision,
      ...averages,
      minCulledSectionRatio: threshold.minCulledSectionRatio,
      maxOcclusionTimeMs: threshold.maxOcclusionTimeMs,
      hardMaxOcclusionTimeMs: hardOcclusionCostLimitMs(threshold, frameBudgetMs),
      disabledFrames: this.disabledFrames,
      probeFramesRemaining: this.probeFramesRemaining,
      sampleNextFrames: this.sampleNextFrames(),
      skipSamplingFrames: this.skipSamplingFrames,
    };
  }

  sampleNextFrames() {
    if (!this.lastDecision.requested) return 0;
    if (this.lastDecision.active || this.probeFramesRemaining > 0) return 0;
    return Math.max(0, this.probeIntervalFrames - this.disabledFrames);
  }

  #disabledDecision(reason, sampleMode, frameBudgetMs, sceneSignals = {}) {
    this.disabledFrames += 1;
    if (this.disabledFrames >= this.probeIntervalFrames) {
      const skipReason = samplingSkipReason(sceneSignals);
      if (skipReason) {
        this.skipSamplingFrames += 1;
        return this.#writeDecision(true, false, skipReason, "disabled", frameBudgetMs);
      }
      this.probeFramesRemaining = Math.max(0, this.probeFrames - 1);
      this.disabledFrames = 0;
      this.skipSamplingFrames = 0;
      return this.#writeDecision(true, true, "sampling", "sampling", frameBudgetMs);
    }
    return this.#writeDecision(true, false, reason, sampleMode, frameBudgetMs);
  }

  #writeDecision(requested, active, reason, sampleMode, frameBudgetMs) {
    const snapshot = this.snapshot({ frameBudgetMs });
    this.lastDecision = {
      requested,
      active,
      reason,
      sampleMode,
      averageOcclusionTimeMs: snapshot.averageOcclusionTimeMs,
      averageOcclusionCulledSections: snapshot.averageOcclusionCulledSections,
      averageDrawnSections: snapshot.averageDrawnSections,
      averageVisibleSections: snapshot.averageVisibleSections,
      averageFrameTimeImpactMs: snapshot.averageFrameTimeImpactMs,
      culledSectionRatio: snapshot.culledSectionRatio,
      costRatio: snapshot.costRatio,
      sampleCount: snapshot.sampleCount,
    };
    return this.lastDecision;
  }

  #canPreserveDisabledSamples() {
    if (!isLowOrMediumPreset(this.lastPreset)) return false;
    if (this.samples.length < this.minSamples) return false;
    const decision = decideSectionOcclusion({
      preset: this.lastPreset,
      requested: true,
      rollingStats: this.averages(),
      sceneSignals: {
        minSamples: this.minSamples,
      },
    });
    return decision.active === false &&
      (decision.reason === "low-benefit" || decision.reason === "high-cost");
  }
}

function normalizePreset(preset) {
  const key = String(preset || "medium").toLowerCase();
  if (key === "balanced") return "medium";
  if (key === "low" || key === "medium" || key === "high" || key === "ultra") return key;
  return "medium";
}

function samplingSkipReason(sceneSignals = {}) {
  if (sceneSignals.severeOverBudget === true) return "severe-over-budget";
  if (sceneSignals.recoveryMode === true) return "recovery";
  return null;
}

function isLowOrMediumPreset(preset) {
  const normalizedPreset = normalizePreset(preset);
  return normalizedPreset === "low" || normalizedPreset === "medium";
}

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function finiteNonNegativeNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function angularDistanceRadians(a, b) {
  const twoPi = Math.PI * 2;
  const delta = ((b - a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  return Math.abs(delta);
}

function normalizeRollingStats(rollingStats = {}, frameBudgetMs = 16) {
  const averageOcclusionTimeMs = Math.max(0, Number(
    rollingStats.averageOcclusionTimeMs ??
    rollingStats.occlusionTimeMs ??
    0,
  ) || 0);
  const averageOcclusionCulledSections = Math.max(0, Number(
    rollingStats.averageOcclusionCulledSections ??
    rollingStats.occlusionCulledSections ??
    0,
  ) || 0);
  const averageVisibleSections = Math.max(0, Number(
    rollingStats.averageVisibleSections ??
    rollingStats.visibleSections ??
    0,
  ) || 0);
  const culledSectionRatio = Number.isFinite(Number(rollingStats.culledSectionRatio))
    ? Math.max(0, Number(rollingStats.culledSectionRatio))
    : averageOcclusionCulledSections / Math.max(1, averageVisibleSections);
  const costRatio = Number.isFinite(Number(rollingStats.costRatio))
    ? Math.max(0, Number(rollingStats.costRatio))
    : averageOcclusionTimeMs / Math.max(1, Number(frameBudgetMs) || 1);
  return {
    sampleCount: Math.max(0, Math.floor(Number(rollingStats.sampleCount) || 0)),
    averageOcclusionTimeMs,
    averageOcclusionCulledSections,
    averageVisibleSections,
    culledSectionRatio,
    costRatio,
  };
}

function hardOcclusionCostLimitMs(threshold, frameBudgetMs) {
  const budgetLimit = Math.max(1, Number(frameBudgetMs) || 1) * 0.15;
  return Math.max(
    threshold.maxOcclusionTimeMs,
    Math.min(threshold.maxOcclusionTimeMs * 2, budgetLimit),
  );
}

function createTotals() {
  return {
    occlusionTimeMs: 0,
    occlusionCulledSections: 0,
    drawnSections: 0,
    visibleSections: 0,
    frameTimeImpactMs: 0,
  };
}

function resetTotals(totals) {
  totals.occlusionTimeMs = 0;
  totals.occlusionCulledSections = 0;
  totals.drawnSections = 0;
  totals.visibleSections = 0;
  totals.frameTimeImpactMs = 0;
}

function addSample(totals, sample, direction) {
  totals.occlusionTimeMs += sample.occlusionTimeMs * direction;
  totals.occlusionCulledSections += sample.occlusionCulledSections * direction;
  totals.drawnSections += sample.drawnSections * direction;
  totals.visibleSections += sample.visibleSections * direction;
  totals.frameTimeImpactMs += sample.frameTimeImpactMs * direction;
}
