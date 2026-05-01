import assert from "node:assert/strict";
import {
  OFFSCREEN_CANVAS_OWNERSHIP_RULES,
  OFFSCREEN_CANVAS_SNAPSHOT_RULES,
  analyzeMainThreadTiming,
  createOffscreenCanvasFeasibilityPlan,
  detectOffscreenCanvasSupport,
  evaluateOffscreenCanvasFeasibility,
  evaluateOffscreenCanvasPrototype,
  summarizeOffscreenCanvasFeasibility,
  validateOffscreenCanvasOwnershipPlan,
  validateOffscreenCanvasSnapshotPlan,
} from "../src/core/offscreenCanvasCheck.js";

const unsupported = detectOffscreenCanvasSupport({});
assert.equal(unsupported.supported, false);
assert.ok(unsupported.reasons.some((reason) => reason.includes("Worker")));

const supported = detectOffscreenCanvasSupport({
  Worker: function Worker() {},
  OffscreenCanvas: function OffscreenCanvas() {},
  HTMLCanvasElement: {
    prototype: {
      transferControlToOffscreen() {},
    },
  },
});
assert.equal(supported.supported, true);
assert.equal(supported.canTransferControlToOffscreen, true);

const moduleWorkerBlocked = detectOffscreenCanvasSupport({
  Worker: function Worker() {},
  OffscreenCanvas: function OffscreenCanvas() {},
  supportsWorkerModules: false,
  HTMLCanvasElement: {
    prototype: {
      transferControlToOffscreen() {},
    },
  },
});
assert.equal(moduleWorkerBlocked.supported, false);
assert.ok(moduleWorkerBlocked.reasons.some((reason) => reason.includes("Module workers")));

const timing = analyzeMainThreadTiming({
  counters: {
    frameTimeMs: 20,
    updateTimeMs: 4,
    renderTimeMs: 10,
    "timing.renderScopeMs": 2,
    "timing.renderSubmissionMs": 4,
    "timing.saveSerializationMs": 0.75,
    "timing.indexedDbMs": 0.5,
    "debugHud.lastUpdateTimeMs": 0.5,
    "render.meshUploadTimeMs": 2,
    "render.textureUploadTimeMs": 1,
  },
});
assert.equal(timing.frameTimeMs, 20);
assert.equal(timing.updateTimeMs, 4);
assert.equal(timing.renderTimeMs, 10);
assert.equal(timing.renderTraversalTimeMs, 2);
assert.equal(timing.renderSubmissionTimeMs, 4);
assert.equal(timing.debugHudTimeMs, 0.5);
assert.equal(timing.uploadTimeMs, 3);
assert.equal(timing.measuredRenderWorkTimeMs, 9);
assert.equal(timing.renderCandidateTimeMs, 10);
assert.equal(timing.storageTimeMs, 1.25);
assert.equal(timing.nonUploadRenderTimeMs, 7);
assert.equal(timing.otherMainThreadTimeMs, 5.5);
assert.equal(timing.renderShare, 0.5);
assert.equal(timing.uploadShare, 0.15);
assert.equal(timing.storageShare, 0.0625);

assert.equal(validateOffscreenCanvasOwnershipPlan(OFFSCREEN_CANVAS_OWNERSHIP_RULES).ok, true);
assert.equal(validateOffscreenCanvasOwnershipPlan({
  ...OFFSCREEN_CANVAS_OWNERSHIP_RULES,
  fallback: [],
}).ok, false);
assert.equal(validateOffscreenCanvasOwnershipPlan({
  mainThread: [
    "dom, input, ui, settings, hud, gameplay, resize, and screenshot ownership stays on the main thread.",
  ],
  renderWorker: [
    "render worker owns the WebGL context, GPU resources, and atlas resources.",
  ],
  resourceTransfer: [
    "mesh, texture, and debug payloads use transferables.",
  ],
  contextRecovery: [
    "context loss and restore are handled by the render owner.",
  ],
  fallback: [
    "current main-thread Renderer remains available.",
  ],
}).ok, true);
assert.equal(validateOffscreenCanvasOwnershipPlan({
  mainThread: {
    dom: "main thread",
    input: "main thread",
    ui: "main thread",
    settings: "main thread",
    hud: "main thread",
    gameplay: "main thread",
    resize: "main thread",
    screenshot: "main thread request",
  },
  renderWorker: {
    webglContext: "worker WebGL context",
    gpuResources: "worker GPU resources",
    atlas: "worker atlas resources",
  },
  resourceTransfer: {
    mesh: "transferables",
    texture: "transferables",
    debug: "bounded transferables",
  },
  contextRecovery: {
    contextLoss: "context loss",
    restore: "restore",
  },
  fallback: {
    mainThreadRenderer: "main-thread Renderer",
  },
}).ok, true);
assert.equal(validateOffscreenCanvasSnapshotPlan(OFFSCREEN_CANVAS_SNAPSHOT_RULES).ok, true);
assert.equal(validateOffscreenCanvasSnapshotPlan({
  ...OFFSCREEN_CANVAS_SNAPSHOT_RULES,
  mesh: ["Mesh payloads are transferred."],
}).ok, false);
assert.equal(validateOffscreenCanvasSnapshotPlan({
  camera: { camera: true, version: true, projection: true, view: true },
  mesh: { mesh: true, version: true, transfer: true, stale: true },
  texture: { texture: true, atlas: true, version: true, transfer: true },
  settings: { settings: true, version: true },
  resize: { resize: true, pixelRatio: "pixel ratio" },
  debug: { debug: true, bounded: true },
}).ok, true);

const plan = createOffscreenCanvasFeasibilityPlan({ support: supported });
assert.equal(plan.version, 2);
assert.equal(plan.support.supported, true);
assert.ok(plan.requiredMeasurements.includes("render.meshUploadTimeMs"));
assert.ok(plan.requiredMeasurements.includes("timing.renderSubmissionMs"));
assert.ok(plan.requiredMeasurements.includes("prototype.snapshots"));
assert.ok(plan.ownership.fallback.some((line) => line.includes("main-thread Renderer")));
assert.ok(plan.snapshots.mesh.some((line) => line.includes("transferables")));

const prototypePlan = {
  ownership: OFFSCREEN_CANVAS_OWNERSHIP_RULES,
  snapshots: OFFSCREEN_CANVAS_SNAPSHOT_RULES,
  contextRecoverySupported: true,
  mainThreadRendererFallbackSupported: true,
};

const fallbackDecision = evaluateOffscreenCanvasFeasibility({
  capture: { counters: { frameTimeMs: 20, updateTimeMs: 4, renderTimeMs: 10 } },
  support: unsupported,
});
assert.equal(fallbackDecision.status, "fallback");
assert.equal(fallbackDecision.renderBottleneck, true);

const rejectedDecision = evaluateOffscreenCanvasFeasibility({
  capture: { counters: { frameTimeMs: 20, updateTimeMs: 10, renderTimeMs: 2 } },
  support: supported,
});
assert.equal(rejectedDecision.status, "rejected");
assert.equal(rejectedDecision.renderBottleneck, false);

const deferredDecision = evaluateOffscreenCanvasFeasibility({
  capture: { counters: { frameTimeMs: 20, updateTimeMs: 4, renderTimeMs: 10 } },
  support: supported,
});
assert.equal(deferredDecision.status, "deferred");
assert.equal(deferredDecision.renderBottleneck, true);

const prototype = evaluateOffscreenCanvasPrototype(timing, {
  ...prototypePlan,
  mainThreadRenderTimeMs: 6,
  workerRenderTimeMs: 9,
  frameTimeMs: 16,
  inputLatencyMs: 3,
  uiSyncTimeMs: 0.4,
  transferBytesPerFrame: 16384,
  messageCountPerFrame: 3,
});
assert.equal(prototype.accepted, true);
assert.equal(prototype.renderReductionMs, 4);
assert.equal(prototype.frameReductionMs, 4);

const rawTimingPrototype = evaluateOffscreenCanvasPrototype({
  frameTimeMs: 20,
  renderTimeMs: 10,
}, {
  ...prototypePlan,
  mainThreadRenderTimeMs: 6,
  frameTimeMs: 16,
  inputLatencyMs: 3,
  uiSyncTimeMs: 0.4,
});
assert.equal(rawTimingPrototype.accepted, true);
assert.equal(rawTimingPrototype.renderReductionMs, 4);

const acceptedDecision = evaluateOffscreenCanvasFeasibility({
  capture: { counters: { frameTimeMs: 20, updateTimeMs: 4, renderTimeMs: 10 } },
  support: supported,
  prototype: {
    ...prototypePlan,
    mainThreadRenderTimeMs: 6,
    frameTimeMs: 16,
    inputLatencyMs: 3,
    uiSyncTimeMs: 0.4,
  },
});
assert.equal(acceptedDecision.status, "accepted");

const badPrototypeDecision = evaluateOffscreenCanvasFeasibility({
  capture: { counters: { frameTimeMs: 20, updateTimeMs: 4, renderTimeMs: 10 } },
  support: supported,
  prototype: {
    ...prototypePlan,
    mainThreadRenderTimeMs: 9,
    frameTimeMs: 19,
    inputLatencyMs: 3,
    uiSyncTimeMs: 0.4,
  },
});
assert.equal(badPrototypeDecision.status, "rejected");
assert.match(badPrototypeDecision.reason, /reduce main-thread render time/);

const noFallbackDecision = evaluateOffscreenCanvasFeasibility({
  capture: { counters: { frameTimeMs: 20, updateTimeMs: 4, renderTimeMs: 10 } },
  support: supported,
  prototype: {
    ...prototypePlan,
    mainThreadRenderTimeMs: 4,
    frameTimeMs: 15,
    inputLatencyMs: 3,
    uiSyncTimeMs: 0.4,
    mainThreadRendererFallbackSupported: false,
  },
});
assert.equal(noFallbackDecision.status, "rejected");
assert.match(noFallbackDecision.reason, /fallback/);

const badSnapshotDecision = evaluateOffscreenCanvasFeasibility({
  capture: { counters: { frameTimeMs: 20, updateTimeMs: 4, renderTimeMs: 10 } },
  support: supported,
  prototype: {
    ...prototypePlan,
    snapshots: {
      ...OFFSCREEN_CANVAS_SNAPSHOT_RULES,
      texture: ["Texture payloads are sent."],
    },
    mainThreadRenderTimeMs: 4,
    frameTimeMs: 15,
    inputLatencyMs: 3,
    uiSyncTimeMs: 0.4,
  },
});
assert.equal(badSnapshotDecision.status, "rejected");
assert.match(badSnapshotDecision.reason, /texture/);

const summary = summarizeOffscreenCanvasFeasibility(acceptedDecision);
assert.equal(summary.status, "accepted");
assert.equal(summary.supported, true);
assert.equal(summary.renderBottleneck, true);
assert.equal(summary.renderTimeMs, 10);
assert.equal(summary.ownershipOk, true);
assert.equal(summary.snapshotsOk, true);
assert.equal(summary.mainThreadRendererFallbackSupported, true);

console.log("offscreen canvas check tests ok");
