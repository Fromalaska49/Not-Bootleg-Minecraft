import assert from "node:assert/strict";
import {
  createSectionOcclusionDecisionTracker,
  decideSectionOcclusion,
  sectionOcclusionThresholdForPreset,
  shouldResetSectionOcclusionSamples,
} from "../src/render/occlusionDecision.js";

assert.deepEqual(sectionOcclusionThresholdForPreset("low"), {
  minCulledSectionRatio: 0.25,
  maxOcclusionTimeMs: 0.75,
});
assert.deepEqual(sectionOcclusionThresholdForPreset("balanced"), {
  minCulledSectionRatio: 0.15,
  maxOcclusionTimeMs: 1.25,
});
assert.deepEqual(sectionOcclusionThresholdForPreset("high"), {
  minCulledSectionRatio: 0.05,
  maxOcclusionTimeMs: 2,
});
assert.equal(sectionOcclusionThresholdForPreset("auto").minCulledSectionRatio, 0.15);

assert.deepEqual(decideSectionOcclusion({
  requested: false,
}), {
  active: false,
  reason: "disabled-setting",
  sampleMode: "off",
});
assert.deepEqual(decideSectionOcclusion({
  requested: true,
  sceneSignals: { supported: false },
}), {
  active: false,
  reason: "unsupported",
  sampleMode: "off",
});
assert.deepEqual(decideSectionOcclusion({
  requested: true,
  sceneSignals: { probe: true },
}), {
  active: true,
  reason: "sampling",
  sampleMode: "sampling",
});
assert.deepEqual(decideSectionOcclusion({
  preset: "balanced",
  requested: true,
  rollingStats: {
    sampleCount: 8,
    averageOcclusionTimeMs: 0.5,
    averageOcclusionCulledSections: 24,
    averageVisibleSections: 100,
  },
  sceneSignals: {
    denseOrEnclosed: true,
    minSamples: 8,
  },
}), {
  active: true,
  reason: "beneficial",
  sampleMode: "active",
});
assert.deepEqual(decideSectionOcclusion({
  preset: "high",
  requested: true,
  rollingStats: {
    sampleCount: 8,
    averageOcclusionTimeMs: 0.5,
    averageOcclusionCulledSections: 1,
    averageVisibleSections: 100,
  },
  sceneSignals: { minSamples: 8 },
}), {
  active: true,
  reason: "high-preset",
  sampleMode: "active",
});

function feedSamples(tracker, count, stats, options = {}) {
  for (let index = 0; index < count; index += 1) {
    tracker.decide({
      requested: true,
      preset: options.preset ?? "balanced",
      frameBudgetMs: options.frameBudgetMs ?? 16,
    });
    tracker.observe({
      occlusionActive: 1,
      ...stats,
    }, {
      requested: true,
      preset: options.preset ?? "balanced",
      frameTimeMs: options.frameTimeMs ?? 16,
      frameBudgetMs: options.frameBudgetMs ?? 16,
    });
  }
}

function assertClose(actual, expected, epsilon = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} ~= ${expected}`);
}

const lowBenefitTracker = createSectionOcclusionDecisionTracker({ minSamples: 3 });
feedSamples(lowBenefitTracker, 3, {
  occlusionTimeMs: 0.2,
  occlusionCulledSections: 10,
  visibleSections: 100,
  drawnSections: 90,
}, { preset: "low" });
let decision = lowBenefitTracker.decide({ requested: true, preset: "low", frameBudgetMs: 16 });
assert.equal(decision.active, false);
assert.equal(decision.reason, "low-benefit");
let snapshot = lowBenefitTracker.snapshot({ preset: "low", frameBudgetMs: 16 });
assert.equal(snapshot.sampleCount, 3);
assertClose(snapshot.averageOcclusionTimeMs, 0.2);
assert.equal(snapshot.averageOcclusionCulledSections, 10);
assert.equal(snapshot.averageDrawnSections, 90);
assert.equal(snapshot.averageVisibleSections, 100);
assertClose(snapshot.culledSectionRatio, 0.1);

lowBenefitTracker.reset({ preserveLowBenefit: true });
decision = lowBenefitTracker.decide({ requested: true, preset: "low", frameBudgetMs: 16 });
assert.equal(decision.active, false);
assert.equal(decision.reason, "low-benefit");
assert.equal(decision.sampleMode, "disabled");
assert.equal(lowBenefitTracker.snapshot({ preset: "low", frameBudgetMs: 16 }).sampleCount, 3);
lowBenefitTracker.reset();
decision = lowBenefitTracker.decide({ requested: true, preset: "low", frameBudgetMs: 16 });
assert.equal(decision.active, true);
assert.equal(decision.reason, "measuring");
assert.equal(decision.sampleMode, "measuring");

const balancedBenefitTracker = createSectionOcclusionDecisionTracker({ minSamples: 3 });
feedSamples(balancedBenefitTracker, 3, {
  occlusionTimeMs: 0.8,
  occlusionCulledSections: 20,
  visibleSections: 100,
  drawnSections: 80,
}, { preset: "balanced", frameTimeMs: 18, frameBudgetMs: 16 });
decision = balancedBenefitTracker.decide({ requested: true, preset: "balanced", frameBudgetMs: 16 });
assert.equal(decision.active, true);
assert.equal(decision.reason, "beneficial");
assert.equal(decision.sampleMode, "active");
snapshot = balancedBenefitTracker.snapshot({ preset: "balanced", frameBudgetMs: 16 });
assert.equal(snapshot.averageFrameTimeImpactMs, 2);
assertClose(snapshot.culledSectionRatio, 0.2);
assertClose(snapshot.costRatio, 0.05);

const costTracker = createSectionOcclusionDecisionTracker({ minSamples: 2 });
feedSamples(costTracker, 2, {
  occlusionTimeMs: 1.5,
  occlusionCulledSections: 40,
  visibleSections: 100,
  drawnSections: 60,
}, { preset: "balanced" });
decision = costTracker.decide({ requested: true, preset: "balanced", frameBudgetMs: 16 });
assert.equal(decision.active, false);
assert.equal(decision.reason, "high-cost");

const lowHighCostTracker = createSectionOcclusionDecisionTracker({ minSamples: 2 });
feedSamples(lowHighCostTracker, 2, {
  occlusionTimeMs: 1,
  occlusionCulledSections: 80,
  visibleSections: 100,
  drawnSections: 20,
}, { preset: "low" });
decision = lowHighCostTracker.decide({ requested: true, preset: "low", frameBudgetMs: 16 });
assert.equal(decision.active, false);
assert.equal(decision.reason, "high-cost");

const hardCostTracker = createSectionOcclusionDecisionTracker({ minSamples: 2 });
feedSamples(hardCostTracker, 2, {
  occlusionTimeMs: 3,
  occlusionCulledSections: 80,
  visibleSections: 100,
  drawnSections: 20,
}, { preset: "high", frameBudgetMs: 16 });
decision = hardCostTracker.decide({ requested: true, preset: "high", frameBudgetMs: 16 });
assert.equal(decision.active, false);
assert.equal(decision.reason, "high-cost");

const probeTracker = createSectionOcclusionDecisionTracker({
  minSamples: 1,
  probeIntervalFrames: 2,
  probeFrames: 2,
});
feedSamples(probeTracker, 1, {
  occlusionTimeMs: 0.1,
  occlusionCulledSections: 0,
  visibleSections: 100,
  drawnSections: 100,
}, { preset: "balanced" });
assert.equal(probeTracker.decide({ requested: true, preset: "balanced", frameBudgetMs: 16 }).active, false);
assert.equal(probeTracker.snapshot({ preset: "balanced", frameBudgetMs: 16 }).sampleNextFrames, 1);
decision = probeTracker.decide({ requested: true, preset: "balanced", frameBudgetMs: 16 });
assert.equal(decision.active, true);
assert.equal(decision.reason, "sampling");
assert.equal(decision.sampleMode, "sampling");
assert.equal(probeTracker.snapshot({ preset: "balanced", frameBudgetMs: 16 }).sampleCount, 1);

const skipSamplingTracker = createSectionOcclusionDecisionTracker({
  minSamples: 1,
  probeIntervalFrames: 1,
  probeFrames: 1,
});
feedSamples(skipSamplingTracker, 1, {
  occlusionTimeMs: 0.1,
  occlusionCulledSections: 0,
  visibleSections: 100,
  drawnSections: 100,
}, { preset: "balanced" });
decision = skipSamplingTracker.decide({
  requested: true,
  preset: "balanced",
  frameBudgetMs: 16,
  sceneSignals: { severeOverBudget: true },
});
assert.equal(decision.active, false);
assert.equal(decision.reason, "severe-over-budget");
assert.equal(decision.sampleMode, "disabled");
assert.equal(skipSamplingTracker.snapshot({ preset: "balanced", frameBudgetMs: 16 }).skipSamplingFrames, 1);
decision = skipSamplingTracker.decide({
  requested: true,
  preset: "balanced",
  frameBudgetMs: 16,
  sceneSignals: { severeOverBudget: false },
});
assert.equal(decision.active, true);
assert.equal(decision.reason, "sampling");
assert.equal(skipSamplingTracker.snapshot({ preset: "balanced", frameBudgetMs: 16 }).sampleNextFrames, 0);

const highRecoverySkipTracker = createSectionOcclusionDecisionTracker({
  minSamples: 1,
  probeIntervalFrames: 1,
  probeFrames: 1,
});
feedSamples(highRecoverySkipTracker, 1, {
  occlusionTimeMs: 3,
  occlusionCulledSections: 80,
  visibleSections: 100,
  drawnSections: 20,
}, { preset: "high" });
decision = highRecoverySkipTracker.decide({
  requested: true,
  preset: "high",
  frameBudgetMs: 16,
  sceneSignals: { recoveryMode: true },
});
assert.equal(decision.active, false);
assert.equal(decision.reason, "recovery");
assert.equal(decision.sampleMode, "disabled");
assert.equal(highRecoverySkipTracker.snapshot({ preset: "high", frameBudgetMs: 16 }).skipSamplingFrames, 1);
decision = highRecoverySkipTracker.decide({
  requested: true,
  preset: "high",
  frameBudgetMs: 16,
  sceneSignals: { recoveryMode: false },
});
assert.equal(decision.active, true);
assert.equal(decision.reason, "sampling");

const preservedProbeTracker = createSectionOcclusionDecisionTracker({
  windowSize: 2,
  minSamples: 2,
  probeIntervalFrames: 2,
  probeFrames: 1,
});
feedSamples(preservedProbeTracker, 2, {
  occlusionTimeMs: 0.1,
  occlusionCulledSections: 0,
  visibleSections: 100,
  drawnSections: 100,
}, { preset: "balanced" });
assert.equal(
  preservedProbeTracker.decide({ requested: true, preset: "balanced", frameBudgetMs: 16 }).reason,
  "low-benefit",
);
preservedProbeTracker.reset({ preserveLowBenefit: true });
decision = preservedProbeTracker.decide({
  requested: true,
  preset: "balanced",
  frameBudgetMs: 16,
  sceneSignals: { denseOrEnclosed: true },
});
assert.equal(decision.active, true);
assert.equal(decision.reason, "sampling");
preservedProbeTracker.observe({
  occlusionActive: 1,
  occlusionTimeMs: 0.2,
  occlusionCulledSections: 60,
  visibleSections: 100,
  drawnSections: 40,
}, {
  requested: true,
  preset: "balanced",
  frameTimeMs: 16,
  frameBudgetMs: 16,
});
decision = preservedProbeTracker.decide({
  requested: true,
  preset: "balanced",
  frameBudgetMs: 16,
  sceneSignals: { denseOrEnclosed: true },
});
assert.equal(decision.active, true);
assert.equal(decision.reason, "beneficial");
assert.equal(decision.sampleMode, "active");

decision = probeTracker.decide({ requested: false, preset: "balanced", frameBudgetMs: 16 });
assert.equal(decision.active, false);
assert.equal(decision.reason, "disabled-setting");
assert.equal(decision.sampleMode, "off");
assert.equal(probeTracker.snapshot({ preset: "balanced", frameBudgetMs: 16 }).sampleCount, 0);

const resetState = {
  initialized: true,
  renderDistance: 2,
  preset: "balanced",
  worldLoadGeneration: 1,
  activeWorldId: "world-a",
  playerChunkX: 0,
  playerChunkZ: 0,
  cameraPerspectiveIndex: 0,
  yaw: 0,
  pitch: 0,
  fov: Math.PI / 3,
};
assert.equal(shouldResetSectionOcclusionSamples({}, resetState), true);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState }), false);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState, renderDistance: 3 }), true);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState, preset: "low" }), true);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState, worldLoadGeneration: 2 }), true);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState, activeWorldId: "world-b" }), true);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState, playerChunkX: 1 }), true);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState, cameraPerspectiveIndex: 1 }), true);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState, yaw: Math.PI / 3 }), true);
assert.equal(shouldResetSectionOcclusionSamples(resetState, { ...resetState, fov: Math.PI / 2 }), true);

console.log("section occlusion decision tests ok");
