import assert from "node:assert/strict";
import {
  PERFORMANCE_GUARDRAIL_ALLOWED_CONTEXTS,
  PERFORMANCE_REVIEW_GUARDRAILS,
  collectPerformanceGuardrailWarnings,
  formatPerformanceGuardrailChecklist,
} from "../src/core/performanceGuardrails.js";

assert.ok(PERFORMANCE_GUARDRAIL_ALLOWED_CONTEXTS.includes("load"));
assert.ok(PERFORMANCE_GUARDRAIL_ALLOWED_CONTEXTS.includes("debug-only inspection"));
assert.ok(PERFORMANCE_GUARDRAIL_ALLOWED_CONTEXTS.includes("migration"));
assert.ok(PERFORMANCE_REVIEW_GUARDRAILS.some((item) => item.id === "full-world-scans"));
assert.ok(PERFORMANCE_REVIEW_GUARDRAILS.some((item) => item.id === "all-loaded-chunk-loops"));
assert.ok(PERFORMANCE_REVIEW_GUARDRAILS.some((item) => item.id === "blocking-webgl"));
assert.ok(PERFORMANCE_REVIEW_GUARDRAILS.some((item) => item.id === "sync-fallbacks"));
assert.ok(PERFORMANCE_REVIEW_GUARDRAILS.some((item) => item.id === "unbounded-serialization"));
assert.ok(PERFORMANCE_REVIEW_GUARDRAILS.some((item) => item.id === "worker-message-cloning"));
assert.ok(PERFORMANCE_REVIEW_GUARDRAILS.some((item) => item.id === "hot-loop-allocation"));

const checklist = formatPerformanceGuardrailChecklist();
assert.match(checklist, /Performance-sensitive review guardrails/);
assert.match(checklist, /Full-world scans/);
assert.match(checklist, /All-loaded-chunk loops/);
assert.match(checklist, /Blocking WebGL calls/);
assert.match(checklist, /getBufferSubData/);
assert.match(checklist, /clientWaitSync\/finish/);
assert.match(checklist, /runtime texture storage\/allocation/);
assert.match(checklist, /shader compile\/link/);
assert.match(checklist, /Worker message cloning/);
assert.match(checklist, /Review checklist entry/);
assert.match(checklist, /load, recovery, migration/);

assert.deepEqual(collectPerformanceGuardrailWarnings({
  frameBudgetMs: 16.67,
  timing: {
    renderScopeMs: 0.5,
    generationMs: 0.2,
    debugHudMs: 0.5,
  },
  totalChunks: 24,
  render: {
    renderDistanceChunks: 18,
    meshWorkerCount: 2,
    meshWorkerUnavailableAttempts: 0,
    meshWorkerClonedBytes: 512,
  },
  generationWorker: {
    queued: 0,
    workerCount: 1,
    unavailableAttempts: 0,
    fallbackRuns: 0,
    mainThreadTimeMs: 0,
    clonedBytes: 384,
  },
  storage: {
    largestSyncStorageStepMs: 1,
    saveLargestSerializationMs: 1,
  },
  scheduler: {
    interactiveRepairWarning: false,
  },
}), []);

const warnings = collectPerformanceGuardrailWarnings({
  frameBudgetMs: 16.67,
  timing: {
    renderScopeMs: 4,
    generationMs: 3,
    debugHudMs: 3,
  },
  totalChunks: 100,
  render: {
    renderDistanceChunks: 20,
    meshWorkerCount: 0,
    meshWorkerUnavailableAttempts: 3,
    meshWorkerClonedBytes: 70000,
  },
  generationWorker: {
    queued: 2,
    workerCount: 0,
    unavailableAttempts: 1,
    fallbackRuns: 2,
    mainThreadTimeMs: 3,
    clonedBytes: 10000,
  },
  storage: {
    largestSyncStorageStepMs: 5,
    saveLargestSerializationMs: 3,
  },
  scheduler: {
    interactiveRepairWarning: true,
    interactiveRepairFrames: 180,
  },
});
assert.ok(warnings.some((warning) => warning.includes("all-loaded chunk scans")));
assert.ok(warnings.some((warning) => warning.includes("generation worker fallback")));
assert.ok(warnings.some((warning) => warning.includes("generation workers are unavailable")));
assert.ok(warnings.some((warning) => warning.includes("mesh workers are unavailable")));
assert.ok(warnings.some((warning) => warning.includes("structured-clone")));
assert.ok(warnings.some((warning) => warning.includes("storage has a large synchronous step")));
assert.ok(warnings.some((warning) => warning.includes("debug HUD update cost")));
assert.ok(warnings.some((warning) => warning.includes("interactive repair queues remain nonempty")));

console.log("performance guardrail tests ok");
