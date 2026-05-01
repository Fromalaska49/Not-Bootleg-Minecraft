import {
  DEFAULT_RETAINED_CHUNK_COUNT_CAP,
  DEFAULT_RETAINED_CHUNK_MEMORY_BYTES_CAP,
  ESTIMATED_RETAINED_CHUNK_BYTES,
} from "./chunkPreload.js";

export const CHUNK_RETENTION_TARGETS_BY_PRESET = Object.freeze({
  low: Object.freeze({ min: 8, multiplier: 0.75 }),
  medium: Object.freeze({ min: 12, multiplier: 1 }),
  balanced: Object.freeze({ min: 12, multiplier: 1 }),
  high: Object.freeze({ min: 20, multiplier: 1.5 }),
  ultra: Object.freeze({ min: 24, multiplier: 2 }),
  auto: Object.freeze({ min: 12, multiplier: 1 }),
  custom: Object.freeze({ min: 12, multiplier: 1 }),
});

export const CHUNK_RETENTION_WATCH_RATIO = 0.8;

export function buildChunkRetentionPressure({
  loadedChunks = 0,
  renderStats = {},
  retainedStats = {},
  scopeStats = {},
  unloadStats = {},
  preset = "medium",
} = {}) {
  const loaded = nonNegativeInteger(loadedChunks);
  const inRange = nonNegativeInteger(renderStats.renderDistanceChunks);
  const visible = nonNegativeInteger(renderStats.visibleChunks);
  const drawn = nonNegativeInteger(renderStats.drawnChunks);
  const estimatedRetained = Math.max(0, loaded - inRange);
  const expectedHardScope = nonNegativeInteger(
    scopeStats.expectedHardScopeChunks ?? scopeStats.hardScopeChunks,
  );
  const loadedHardScope = nonNegativeInteger(
    scopeStats.loadedHardScopeChunks ?? scopeStats.hardChunks,
  );
  const missingHardScope = nonNegativeInteger(
    scopeStats.missingHardScopeChunks ?? Math.max(0, expectedHardScope - loadedHardScope),
  );
  const preloadChunks = nonNegativeInteger(scopeStats.preloadChunks);
  const exactRetained = nonNegativeInteger(
    scopeStats.retainedChunks ?? retainedStats.chunks,
  );
  const inactiveLoaded = nonNegativeInteger(
    scopeStats.inactiveChunks ??
      Math.max(0, loaded - loadedHardScope - preloadChunks - exactRetained),
  );
  const target = retainedChunkTargetForPreset({ preset }, renderStats, retainedStats);
  const retainedTarget = target.retainedTarget;
  const retainedOverTarget = Math.max(0, estimatedRetained - retainedTarget);
  const estimatedRetainedOverTarget = retainedOverTarget;
  const exactRetainedOverTarget = Math.max(0, exactRetained - retainedTarget);
  const retainedEstimatedBytesValue = nonNegativeInteger(
    retainedStats.estimatedBytes ?? retainedStats.retainedEstimatedBytes,
  );
  const retainedEstimatedBytes = retainedEstimatedBytesValue > 0
    ? retainedEstimatedBytesValue
    : estimatedRetained * target.estimatedChunkBytes;
  const retainedMemoryOverTargetBytes = Math.max(
    0,
    retainedEstimatedBytes - target.retainedMemoryTargetBytes,
  );
  const pressureState = chunkRetentionPressureState(
    estimatedRetained,
    retainedTarget,
    retainedOverTarget,
  );
  const exactPressureState = chunkRetentionPressureState(
    exactRetained,
    retainedTarget,
    exactRetainedOverTarget,
  );
  const protection = normalizeProtectionStats(unloadStats);
  const retainedEvictionBlockedReason = normalizeRetainedEvictionBlockedReason(
    unloadStats.retainedEvictionBlockedReason,
  );
  const retainedEvictionBlockedReasonCode = nonNegativeInteger(
    unloadStats.retainedEvictionBlockedReasonCode ??
    chunkRetentionBlockerCode(retainedEvictionBlockedReason),
  );
  const retainedEvictionBlockedCount = nonNegativeInteger(unloadStats.retainedEvictionBlockedCount);
  const blocker = retentionRecoveryBlocker({
    retainedOverTarget,
    exactRetainedOverTarget,
    unloadStats,
    protection,
    retainedEvictionBlockedReason,
    retainedEvictionBlockedCount,
    preloadChunks,
    inactiveLoaded,
    missingHardScope,
  });

  return {
    loadedChunks: loaded,
    inRangeChunks: inRange,
    visibleChunks: visible,
    drawnChunks: drawn,
    retainedChunks: estimatedRetained,
    estimatedRetainedChunks: estimatedRetained,
    estimatedOutsideHardScopeChunks: estimatedRetained,
    expectedHardScopeChunks: expectedHardScope,
    loadedHardScopeChunks: loadedHardScope,
    missingHardScopeChunks: missingHardScope,
    preloadChunks,
    exactRetainedChunks: exactRetained,
    inactiveLoadedChunks: inactiveLoaded,
    loadedToInRangeRatio: finiteRatio(loaded, inRange),
    retainedToInRangeRatio: finiteRatio(estimatedRetained, inRange),
    estimatedLoadedToInRangeRatio: finiteRatio(loaded, inRange),
    estimatedRetainedToInRangeRatio: finiteRatio(estimatedRetained, inRange),
    exactRetainedToInRangeRatio: finiteRatio(exactRetained, inRange),
    preset: target.preset,
    retainedTargetMin: target.retainedTargetMin,
    retainedTargetMultiplier: target.retainedTargetMultiplier,
    retainedPresetTarget: target.retainedPresetTarget,
    retainedCountCap: target.retainedCountCap,
    retainedMemoryCap: target.retainedMemoryCap,
    retainedMemoryCapBytes: target.retainedMemoryCapBytes,
    retainedMemoryTargetBytes: target.retainedMemoryTargetBytes,
    estimatedChunkBytes: target.estimatedChunkBytes,
    retainedEstimatedBytes,
    retainedTarget,
    retainedOverTarget,
    estimatedRetainedOverTarget,
    exactRetainedOverTarget,
    retainedMemoryOverTargetBytes,
    exactPressureState,
    exactPressureStateCode: chunkRetentionPressureStateCode(exactPressureState),
    pressureState,
    pressureStateCode: chunkRetentionPressureStateCode(pressureState),
    unloadQueuedChunks: nonNegativeInteger(unloadStats.queue),
    unloadMarkedChunks: nonNegativeInteger(unloadStats.marked),
    unloadRemovedChunks: nonNegativeInteger(unloadStats.removed),
    protectedChunks: protection.protectedChunks,
    retainedProtectedChunks: protection.retainedProtectedChunks,
    retainedEvictionProtectedChunks: protection.retainedEvictionProtectedChunks,
    protectedUnsavedDirtyChunks: protection.protectedByReason.unsavedDirty,
    protectedRequiredVisibleChunks: protection.protectedByReason.requiredVisible,
    protectedRequiredWorkerChunks: protection.protectedByReason.requiredWorker,
    protectedPolicyChunks: protection.protectedByReason.policy,
    retainedBlockedUnsavedDirtyChunks: protection.retainedProtectedByReason.unsavedDirty,
    retainedBlockedRequiredVisibleChunks: protection.retainedProtectedByReason.requiredVisible,
    retainedBlockedRequiredWorkerChunks: protection.retainedProtectedByReason.requiredWorker,
    retainedBlockedPolicyChunks: protection.retainedProtectedByReason.policy,
    retainedEvictionBlockedReason,
    retainedEvictionBlockedReasonCode,
    retainedEvictionBlockedCount,
    retentionPressureSource: retentionPressureSource({
      retainedOverTarget,
      exactRetainedOverTarget,
      preloadChunks,
      inactiveLoaded,
      missingHardScope,
    }),
    retentionBlocker: blocker.reason,
    retentionBlockerCode: blocker.code,
    retentionBlockerCount: blocker.count,
  };
}

export function retainedChunkTargetForPreset(settings = {}, renderStats = {}, retainedStats = {}) {
  const preset = typeof settings === "string"
    ? settings
    : settings?.preset ?? "medium";
  const normalizedPreset = preset === "balanced" ? "medium" : preset;
  const inRange = nonNegativeInteger(renderStats.renderDistanceChunks);
  const targetPolicy = CHUNK_RETENTION_TARGETS_BY_PRESET[normalizedPreset] ??
    CHUNK_RETENTION_TARGETS_BY_PRESET.medium;
  const retainedPresetTarget = Math.max(
    targetPolicy.min,
    Math.ceil(inRange * targetPolicy.multiplier),
  );
  const retainedCountCap = nonNegativeInteger(
    retainedStats.cap ?? DEFAULT_RETAINED_CHUNK_COUNT_CAP,
  );
  const retainedMemoryCapBytes = nonNegativeInteger(
    retainedStats.memoryCapBytes ?? DEFAULT_RETAINED_CHUNK_MEMORY_BYTES_CAP,
  );
  const estimatedChunkBytes = Math.max(
    1,
    nonNegativeInteger(retainedStats.estimatedChunkBytes ?? ESTIMATED_RETAINED_CHUNK_BYTES),
  );
  const retainedMemoryCap = Math.floor(retainedMemoryCapBytes / estimatedChunkBytes);
  const retainedTarget = Math.min(
    retainedPresetTarget,
    retainedCountCap,
    retainedMemoryCap,
  );
  const retainedMemoryTargetBytes = Math.min(
    retainedMemoryCapBytes,
    retainedTarget * estimatedChunkBytes,
  );

  return {
    preset: normalizedPreset,
    inRangeChunks: inRange,
    retainedTargetMin: targetPolicy.min,
    retainedTargetMultiplier: targetPolicy.multiplier,
    retainedPresetTarget,
    retainedCountCap,
    retainedMemoryCap,
    retainedMemoryCapBytes,
    retainedMemoryTargetBytes,
    estimatedChunkBytes,
    retainedTarget,
  };
}

export function chunkRetentionPressureState(retainedChunks, retainedTarget, retainedOverTarget) {
  if (retainedOverTarget > 0) return "over-cap";
  if (
    retainedTarget > 0 &&
    retainedChunks / retainedTarget >= CHUNK_RETENTION_WATCH_RATIO
  ) {
    return "watch";
  }
  return "normal";
}

export function chunkRetentionPressureStateCode(state) {
  switch (state) {
    case "normal":
      return 0;
    case "watch":
      return 1;
    case "over-cap":
      return 2;
    case "suspected-leak":
      return 3;
    default:
      return 4;
  }
}

export function chunkRetentionBlockerCode(reason) {
  switch (reason) {
    case "none":
      return 0;
    case "unsaved-dirty":
      return 1;
    case "required-visible":
      return 2;
    case "required-worker":
      return 3;
    case "policy-protected":
      return 4;
    case "unload-budget":
      return 5;
    case "unload-second-pass":
      return 6;
    case "preload-growth":
      return 7;
    case "inactive-loaded":
      return 8;
    case "missing-hard-scope":
      return 9;
    case "retained-over-target":
      return 10;
    case "outside-hard-scope-estimate":
      return 11;
    case "all-protected":
      return 12;
    case "no-candidates":
      return 13;
    default:
      return 99;
  }
}

function retentionPressureSource({
  retainedOverTarget,
  exactRetainedOverTarget,
  preloadChunks,
  inactiveLoaded,
  missingHardScope,
}) {
  if (exactRetainedOverTarget > 0) return "retained";
  if (preloadChunks > 0) return "preload";
  if (inactiveLoaded > 0) return "inactive";
  if (missingHardScope > 0) return "missing-hard-scope";
  if (retainedOverTarget > 0) return "outside-hard-scope-estimate";
  return "normal";
}

function retentionRecoveryBlocker({
  retainedOverTarget,
  exactRetainedOverTarget,
  unloadStats = {},
  protection,
  retainedEvictionBlockedReason = "none",
  retainedEvictionBlockedCount = 0,
  preloadChunks,
  inactiveLoaded,
  missingHardScope,
}) {
  const protectedReason = dominantProtectionReason(protection.retainedProtectedByReason);
  if (exactRetainedOverTarget > 0 && protectedReason.count > 0) {
    return {
      reason: protectedReason.reason,
      code: chunkRetentionBlockerCode(protectedReason.reason),
      count: protectedReason.count,
    };
  }

  if (exactRetainedOverTarget > 0 && retainedEvictionBlockedReason !== "none") {
    return {
      reason: retainedEvictionBlockedReason,
      code: chunkRetentionBlockerCode(retainedEvictionBlockedReason),
      count: retainedEvictionBlockedCount,
    };
  }

  const queued = nonNegativeInteger(unloadStats.queue);
  const marked = nonNegativeInteger(unloadStats.marked);
  const removed = nonNegativeInteger(unloadStats.removed);
  if (retainedOverTarget > 0 && queued > 0 && marked === 0 && removed === 0) {
    return {
      reason: "unload-budget",
      code: chunkRetentionBlockerCode("unload-budget"),
      count: queued,
    };
  }
  if (retainedOverTarget > 0 && marked > 0 && removed === 0) {
    return {
      reason: "unload-second-pass",
      code: chunkRetentionBlockerCode("unload-second-pass"),
      count: marked,
    };
  }
  if (exactRetainedOverTarget > 0) {
    return {
      reason: "retained-over-target",
      code: chunkRetentionBlockerCode("retained-over-target"),
      count: exactRetainedOverTarget,
    };
  }
  if (retainedOverTarget > 0 && preloadChunks > 0) {
    return {
      reason: "preload-growth",
      code: chunkRetentionBlockerCode("preload-growth"),
      count: preloadChunks,
    };
  }
  if (retainedOverTarget > 0 && inactiveLoaded > 0) {
    return {
      reason: "inactive-loaded",
      code: chunkRetentionBlockerCode("inactive-loaded"),
      count: inactiveLoaded,
    };
  }
  if (missingHardScope > 0) {
    return {
      reason: "missing-hard-scope",
      code: chunkRetentionBlockerCode("missing-hard-scope"),
      count: missingHardScope,
    };
  }
  if (retainedOverTarget > 0) {
    return {
      reason: "outside-hard-scope-estimate",
      code: chunkRetentionBlockerCode("outside-hard-scope-estimate"),
      count: retainedOverTarget,
    };
  }
  return { reason: "none", code: chunkRetentionBlockerCode("none"), count: 0 };
}

function dominantProtectionReason(reasons = {}) {
  const ordered = [
    ["unsaved-dirty", reasons.unsavedDirty],
    ["required-visible", reasons.requiredVisible],
    ["required-worker", reasons.requiredWorker],
    ["policy-protected", reasons.policy],
  ];
  let best = { reason: "none", count: 0 };
  for (const [reason, value] of ordered) {
    const count = nonNegativeInteger(value);
    if (count > best.count) best = { reason, count };
  }
  return best;
}

function normalizeProtectionStats(unloadStats = {}) {
  const protectedByReason = normalizeProtectionReasonCounts(
    unloadStats.protectedByReason,
    {
      unsavedDirty: unloadStats.protectedUnsavedDirtyChunks,
      requiredVisible: unloadStats.protectedRequiredVisibleChunks,
      requiredWorker: unloadStats.protectedRequiredWorkerChunks,
      policy: unloadStats.protectedPolicyChunks,
    },
  );
  const retainedProtectedByReason = normalizeProtectionReasonCounts(
    unloadStats.retainedProtectedByReason,
    {
      unsavedDirty: unloadStats.retainedProtectedUnsavedDirtyChunks,
      requiredVisible: unloadStats.retainedProtectedRequiredVisibleChunks,
      requiredWorker: unloadStats.retainedProtectedRequiredWorkerChunks,
      policy: unloadStats.retainedProtectedPolicyChunks,
    },
  );
  return {
    protectedChunks: nonNegativeInteger(unloadStats.protectedChunks),
    retainedProtectedChunks: nonNegativeInteger(unloadStats.retainedProtectedChunks),
    retainedEvictionProtectedChunks: nonNegativeInteger(unloadStats.retainedEvictionProtected),
    protectedByReason,
    retainedProtectedByReason,
  };
}

function normalizeProtectionReasonCounts(primary = {}, fallback = {}) {
  return {
    unsavedDirty: nonNegativeInteger(primary?.unsavedDirty ?? fallback.unsavedDirty),
    requiredVisible: nonNegativeInteger(primary?.requiredVisible ?? fallback.requiredVisible),
    requiredWorker: nonNegativeInteger(primary?.requiredWorker ?? fallback.requiredWorker),
    policy: nonNegativeInteger(primary?.policy ?? fallback.policy),
  };
}

function normalizeRetainedEvictionBlockedReason(reason) {
  switch (reason) {
    case "all-protected":
    case "unload-budget":
    case "unload-second-pass":
    case "no-candidates":
    case "retained-over-target":
      return reason;
    case "none":
    default:
      return "none";
  }
}

function nonNegativeInteger(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

function finiteRatio(numerator, denominator) {
  const top = Math.max(0, Number(numerator) || 0);
  const bottom = Math.max(0, Number(denominator) || 0);
  if (bottom > 0) return top / bottom;
  return top > 0 ? top : 0;
}
