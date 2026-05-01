import assert from "node:assert/strict";
import {
  SHARED_MEMORY_PIPELINE_POLICY,
  analyzeWorkerTransferCosts,
  createSharedMemoryFeasibilityPlan,
  detectSharedMemorySupport,
  evaluateSharedMemoryFeasibility,
  evaluateSharedMemoryPrototype,
  summarizeSharedMemoryFeasibility,
  validateSharedMemorySafetyContract,
  validateSharedMemoryDeployment,
} from "../src/core/sharedMemoryCheck.js";

const unsupported = detectSharedMemorySupport({});
assert.equal(unsupported.supported, false);
assert.ok(unsupported.reasons.some((reason) => reason.includes("SharedArrayBuffer")));
assert.ok(unsupported.reasons.some((reason) => reason.includes("cross-origin")));

const supported = detectSharedMemorySupport({
  SharedArrayBuffer: function SharedArrayBuffer() {},
  Atomics: {
    load() {},
    store() {},
    add() {},
    compareExchange() {},
  },
  crossOriginIsolated: true,
});
assert.equal(supported.supported, true);
assert.equal(supported.hasRequiredAtomics, true);

assert.equal(validateSharedMemoryDeployment({
  headers: {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
  },
}).ok, true);
assert.equal(validateSharedMemoryDeployment({
  headers: {
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-embedder-policy": "credentialless",
  },
}).ok, true);
assert.equal(validateSharedMemoryDeployment({ crossOriginIsolated: true }).ok, true);
assert.equal(validateSharedMemoryDeployment({ headers: {} }).ok, false);

const plan = createSharedMemoryFeasibilityPlan({ support: supported });
assert.equal(plan.version, 2);
assert.equal(plan.support.supported, true);
assert.ok(plan.requiredMeasurements.includes("generationWorker.transferredBytes"));
assert.ok(plan.requiredMeasurements.includes("generationWorker.discardedStaleBytes"));
assert.ok(plan.requiredMeasurements.includes("render.meshWorkerReturnedBytes"));
assert.ok(plan.requiredMeasurements.includes("render.meshWorkerDiscardedStaleBytes"));
assert.ok(plan.requiredMeasurements.includes("prototype.safety.shutdownReleasesBuffers"));
assert.ok(plan.prototypeContract.requiredSafetyFields.includes("versionedResults"));
assert.ok(plan.policy.fallback.some((line) => line.includes("transferable-buffer path")));
assert.ok(SHARED_MEMORY_PIPELINE_POLICY.sharedOwnership.some((line) => line.includes("Per-block")));

const safePrototypeContract = {
  sharedBufferRoles: ["generation-output", "mesh-output", "queue-state", "scratch"],
  singleWriterPerSlot: true,
  atomicsForOwnership: true,
  usesPerElementAtomics: false,
  mainThreadOwnsWorldState: true,
  versionedResults: true,
  staleResultDiscard: true,
  fallbackOnInitFailure: true,
  shutdownReleasesBuffers: true,
  maxSharedBufferBytes: 8 * 1024 * 1024,
};
assert.equal(validateSharedMemorySafetyContract({ safety: safePrototypeContract }).ok, true);
assert.equal(validateSharedMemorySafetyContract({
  safety: {
    ...safePrototypeContract,
    usesPerElementAtomics: true,
  },
}).ok, false);
assert.equal(validateSharedMemorySafetyContract({
  safety: {
    ...safePrototypeContract,
    sharedBufferRoles: ["authoritative-world-state"],
  },
}).ok, false);

const pressureCapture = {
  counters: {
    "generationWorker.transferredBytes": 200000,
    "generationWorker.returnedBytes": 100000,
    "generationWorker.clonedBytes": 0,
    "generationWorker.discardedStaleBytes": 12000,
    "generationWorker.queued": 1,
    "generationWorker.inFlight": 1,
    "generationWorker.busyWorkers": 1,
    "render.meshWorkerTransferredBytes": 300000,
    "render.meshWorkerReturnedBytes": 200000,
    "render.meshWorkerClonedBytes": 0,
    "render.meshWorkerDiscardedStaleBytes": 24000,
    "render.meshQueue": 2,
    "render.meshWorkerInFlight": 1,
    "render.meshWorkerBusyWorkers": 1,
  },
};
const costs = analyzeWorkerTransferCosts(pressureCapture);
assert.equal(costs.generation.messageBytes, 300000);
assert.equal(costs.generation.discardedStaleBytes, 12000);
assert.equal(costs.meshing.messageBytes, 500000);
assert.equal(costs.meshing.discardedStaleBytes, 24000);
assert.equal(costs.totalMessageBytes, 800000);
assert.equal(costs.totalWorkerPressure, 7);
assert.equal(costs.sharedMemoryCandidate, true);

assert.equal(analyzeWorkerTransferCosts({
  counters: {
    "generationWorker.transferredBytes": 4096,
    "generationWorker.returnedBytes": 4096,
    "generationWorker.queued": 0,
  },
}).sharedMemoryCandidate, false);

const clonedDecision = evaluateSharedMemoryFeasibility({
  capture: {
    counters: {
      ...pressureCapture.counters,
      "generationWorker.clonedBytes": 64,
    },
  },
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
});
assert.equal(clonedDecision.status, "rejected");
assert.match(clonedDecision.reason, /cloned worker payloads/);

const fallbackDecision = evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: unsupported,
  deployment: validateSharedMemoryDeployment({ headers: {} }),
});
assert.equal(fallbackDecision.status, "fallback");
assert.match(fallbackDecision.reason, /transferable-buffer worker messages/);

const deploymentFallbackDecision = evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: supported,
  deployment: validateSharedMemoryDeployment({ headers: {} }),
});
assert.equal(deploymentFallbackDecision.status, "fallback");
assert.match(deploymentFallbackDecision.reason, /headers/);

const rejectedDecision = evaluateSharedMemoryFeasibility({
  capture: { counters: {} },
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
});
assert.equal(rejectedDecision.status, "rejected");
assert.equal(rejectedDecision.costs.sharedMemoryCandidate, false);

const deferredDecision = evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
});
assert.equal(deferredDecision.status, "deferred");

const acceptedPrototype = evaluateSharedMemoryPrototype(costs, {
  sharedMessageBytes: 200000,
  synchronizationOverheadMs: 0.1,
  transferableFallbackSupported: true,
  workerTimeReductionMs: 1.5,
  safety: safePrototypeContract,
});
assert.equal(acceptedPrototype.accepted, true);
assert.equal(acceptedPrototype.byteReduction, 600000);
assert.equal(acceptedPrototype.byteReductionShare, 0.75);
assert.equal(acceptedPrototype.safety.ok, true);

const acceptedDecision = evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
  prototype: {
    sharedMessageBytes: 200000,
    synchronizationOverheadMs: 0.1,
    transferableFallbackSupported: true,
    safety: safePrototypeContract,
  },
});
assert.equal(acceptedDecision.status, "accepted");

assert.equal(evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
  prototype: {
    sharedMessageBytes: 700000,
    synchronizationOverheadMs: 0.1,
    safety: safePrototypeContract,
  },
}).status, "rejected");

assert.equal(evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
  prototype: {
    sharedMessageBytes: 200000,
    transferableFallbackSupported: true,
    safety: safePrototypeContract,
  },
}).status, "rejected");

assert.equal(evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
  prototype: {
    sharedMessageBytes: 200000,
    synchronizationOverheadMs: 0.1,
    transferableFallbackSupported: false,
    safety: safePrototypeContract,
  },
}).status, "rejected");

assert.equal(evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
  prototype: {
    sharedMessageBytes: 200000,
    synchronizationOverheadMs: 0.1,
    transferableFallbackSupported: true,
  },
}).status, "rejected");

assert.match(evaluateSharedMemoryFeasibility({
  capture: pressureCapture,
  support: supported,
  deployment: validateSharedMemoryDeployment({ crossOriginIsolated: true }),
  prototype: {
    sharedMessageBytes: 200000,
    synchronizationOverheadMs: 0.1,
    transferableFallbackSupported: true,
    safety: {
      ...safePrototypeContract,
      maxSharedBufferBytes: 128 * 1024 * 1024,
    },
  },
}).reason, /safety contract/);

const summary = summarizeSharedMemoryFeasibility(acceptedDecision);
assert.equal(summary.status, "accepted");
assert.equal(summary.supported, true);
assert.equal(summary.deploymentOk, true);
assert.equal(summary.totalMessageBytes, 800000);
assert.equal(summary.sharedMessageBytes, 200000);
assert.equal(summary.safetyOk, true);
assert.equal(summary.shutdownReleasesBuffers, true);

console.log("shared memory check tests ok");
