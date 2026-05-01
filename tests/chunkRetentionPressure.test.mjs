import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildChunkRetentionPressure,
  retainedChunkTargetForPreset,
} from "../src/core/chunkRetentionPressure.js";

function pressure({
  preset = "balanced",
  loadedChunks = 16,
  inRangeChunks = 16,
  retainedStats = {},
} = {}) {
  return buildChunkRetentionPressure({
    loadedChunks,
    preset,
    renderStats: {
      renderDistanceChunks: inRangeChunks,
      visibleChunks: 8,
      drawnChunks: 6,
    },
    retainedStats: {
      cap: 100,
      memoryCapBytes: 100 * 100,
      estimatedChunkBytes: 100,
      ...retainedStats,
    },
  });
}

assert.equal(pressure({ preset: "low" }).retainedTarget, 12);
assert.equal(pressure({ preset: "low" }).retainedPresetTarget, 12);
assert.equal(pressure({ preset: "low" }).retainedTargetMin, 8);
assert.equal(pressure({ preset: "low" }).retainedTargetMultiplier, 0.75);

assert.equal(pressure({ preset: "balanced" }).retainedTarget, 16);
assert.equal(pressure({ preset: "balanced" }).retainedPresetTarget, 16);
assert.equal(pressure({ preset: "balanced" }).retainedTargetMin, 12);
assert.equal(pressure({ preset: "balanced" }).retainedTargetMultiplier, 1);

assert.equal(pressure({ preset: "high" }).retainedTarget, 24);
assert.equal(pressure({ preset: "high" }).retainedPresetTarget, 24);
assert.equal(pressure({ preset: "high" }).retainedTargetMin, 20);
assert.equal(pressure({ preset: "high" }).retainedTargetMultiplier, 1.5);

for (const [preset, retainedPresetTarget] of [
  ["low", 12],
  ["balanced", 16],
  ["high", 24],
]) {
  assert.equal(
    retainedChunkTargetForPreset(
      { preset },
      { renderDistanceChunks: 16 },
      { cap: 100, memoryCapBytes: 10_000, estimatedChunkBytes: 100 },
    ).retainedPresetTarget,
    retainedPresetTarget,
    `${preset} retained target uses its preset multiplier and floor`,
  );
}

assert.equal(pressure({
  preset: "high",
  retainedStats: { cap: 10 },
}).retainedTarget, 10);

assert.equal(pressure({
  preset: "high",
  retainedStats: { memoryCapBytes: 500, estimatedChunkBytes: 100 },
}).retainedTarget, 5);

const dynamicTarget = retainedChunkTargetForPreset(
  { preset: "high" },
  { renderDistanceChunks: 16 },
  { cap: 18, memoryCapBytes: 1_000, estimatedChunkBytes: 100 },
);
assert.equal(dynamicTarget.retainedPresetTarget, 24);
assert.equal(dynamicTarget.retainedCountCap, 18);
assert.equal(dynamicTarget.retainedMemoryCap, 10);
assert.equal(dynamicTarget.retainedTarget, 10);
assert.equal(dynamicTarget.retainedMemoryTargetBytes, 1_000);

const overMemoryTarget = pressure({
  preset: "high",
  loadedChunks: 24,
  inRangeChunks: 16,
  retainedStats: { memoryCapBytes: 500, estimatedChunkBytes: 100, estimatedBytes: 800 },
});
assert.equal(overMemoryTarget.retainedChunks, 8);
assert.equal(overMemoryTarget.retainedTarget, 5);
assert.equal(overMemoryTarget.retainedOverTarget, 3);
assert.equal(overMemoryTarget.retainedEstimatedBytes, 800);
assert.equal(overMemoryTarget.retainedMemoryTargetBytes, 500);
assert.equal(overMemoryTarget.retainedMemoryOverTargetBytes, 300);
assert.equal(overMemoryTarget.pressureState, "over-cap");
assert.equal(overMemoryTarget.pressureStateCode, 2);

const exactClassPressure = buildChunkRetentionPressure({
  preset: "balanced",
  loadedChunks: 24,
  renderStats: {
    renderDistanceChunks: 8,
    visibleChunks: 6,
    drawnChunks: 5,
  },
  retainedStats: {
    cap: 100,
    memoryCapBytes: 10_000,
    estimatedChunkBytes: 100,
  },
  scopeStats: {
    expectedHardScopeChunks: 9,
    loadedHardScopeChunks: 8,
    missingHardScopeChunks: 1,
    preloadChunks: 7,
    retainedChunks: 6,
    inactiveChunks: 3,
  },
  unloadStats: {
    queue: 4,
    marked: 0,
    removed: 0,
    retainedProtectedChunks: 2,
    retainedEvictionProtected: 2,
    retainedProtectedByReason: {
      unsavedDirty: 1,
      requiredVisible: 0,
      requiredWorker: 1,
      policy: 0,
    },
  },
});
assert.equal(exactClassPressure.retainedChunks, 16);
assert.equal(exactClassPressure.estimatedRetainedChunks, 16);
assert.equal(exactClassPressure.expectedHardScopeChunks, 9);
assert.equal(exactClassPressure.loadedHardScopeChunks, 8);
assert.equal(exactClassPressure.missingHardScopeChunks, 1);
assert.equal(exactClassPressure.preloadChunks, 7);
assert.equal(exactClassPressure.exactRetainedChunks, 6);
assert.equal(exactClassPressure.inactiveLoadedChunks, 3);
assert.equal(exactClassPressure.retainedOverTarget, 4);
assert.equal(exactClassPressure.exactRetainedOverTarget, 0);
assert.equal(exactClassPressure.retentionPressureSource, "preload");
assert.equal(exactClassPressure.retentionBlocker, "unload-budget");
assert.equal(exactClassPressure.retentionBlockerCount, 4);
assert.equal(exactClassPressure.retainedBlockedUnsavedDirtyChunks, 1);
assert.equal(exactClassPressure.retainedBlockedRequiredWorkerChunks, 1);

const protectedExactPressure = buildChunkRetentionPressure({
  preset: "balanced",
  loadedChunks: 32,
  renderStats: { renderDistanceChunks: 12 },
  retainedStats: {
    cap: 100,
    memoryCapBytes: 10_000,
    estimatedChunkBytes: 100,
  },
  scopeStats: {
    expectedHardScopeChunks: 12,
    loadedHardScopeChunks: 12,
    retainedChunks: 18,
    preloadChunks: 1,
    inactiveChunks: 1,
  },
  unloadStats: {
    retainedProtectedChunks: 5,
    retainedEvictionProtected: 5,
    retainedProtectedByReason: {
      unsavedDirty: 4,
      requiredVisible: 1,
      requiredWorker: 0,
      policy: 0,
    },
  },
});
assert.equal(protectedExactPressure.exactRetainedOverTarget, 6);
assert.equal(protectedExactPressure.retentionBlocker, "unsaved-dirty");
assert.equal(protectedExactPressure.retentionBlockerCode, 1);
assert.equal(protectedExactPressure.retentionBlockerCount, 4);

const unloadBudgetBlockedPressure = buildChunkRetentionPressure({
  preset: "balanced",
  loadedChunks: 32,
  renderStats: { renderDistanceChunks: 12 },
  retainedStats: {
    cap: 100,
    memoryCapBytes: 10_000,
    estimatedChunkBytes: 100,
  },
  scopeStats: {
    expectedHardScopeChunks: 12,
    loadedHardScopeChunks: 12,
    retainedChunks: 18,
  },
  unloadStats: {
    retainedEvictionBlockedReason: "unload-budget",
    retainedEvictionBlockedCount: 3,
  },
});
assert.equal(unloadBudgetBlockedPressure.retainedEvictionBlockedReason, "unload-budget");
assert.equal(unloadBudgetBlockedPressure.retainedEvictionBlockedReasonCode, 5);
assert.equal(unloadBudgetBlockedPressure.retainedEvictionBlockedCount, 3);
assert.equal(unloadBudgetBlockedPressure.retentionBlocker, "unload-budget");
assert.equal(unloadBudgetBlockedPressure.retentionBlockerCount, 3);

const largeOverTarget = pressure({
  preset: "balanced",
  loadedChunks: 64,
  inRangeChunks: 16,
});
assert.equal(largeOverTarget.retainedChunks, 48);
assert.equal(largeOverTarget.retainedTarget, 16);
assert.equal(largeOverTarget.pressureState, "over-cap");
assert.equal(largeOverTarget.pressureStateCode, 2);

const mainSource = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
assert.doesNotMatch(
  mainSource,
  /ChunkLoadingScope\.HARD_RENDER/,
  "exact loaded chunk scope diagnostics must use the real hard-scope enum value",
);
assert.match(
  mainSource,
  /scope === ChunkLoadingScope\.HARD/,
  "exact loaded chunk scope diagnostics classify hard-scope chunks as hard, not inactive",
);

console.log("chunkRetentionPressure tests passed");
