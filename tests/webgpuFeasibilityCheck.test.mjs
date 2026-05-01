import assert from "node:assert/strict";
import {
  WEBGPU_FEASIBILITY_POLICY,
  analyzeWebGpuBaseline,
  createWebGpuFeasibilityPlan,
  detectWebGpuSupport,
  evaluateWebGpuFeasibility,
  evaluateWebGpuPrototype,
  summarizeWebGpuFeasibility,
  validateWebGpuPrototypeCandidates,
} from "../src/core/webgpuFeasibilityCheck.js";

const unsupported = detectWebGpuSupport({});
assert.equal(unsupported.supported, false);
assert.ok(unsupported.reasons.some((reason) => reason.includes("secure context")));
assert.ok(unsupported.reasons.some((reason) => reason.includes("navigator.gpu")));

const supported = detectWebGpuSupport({
  isSecureContext: true,
  navigator: {
    gpu: {
      requestAdapter() {},
    },
  },
  GPUCanvasContext: function GPUCanvasContext() {},
});
assert.equal(supported.supported, true);
assert.equal(supported.secureContext, true);
assert.equal(supported.hasRequestAdapter, true);

const noAdapterRequest = detectWebGpuSupport({
  isSecureContext: true,
  navigator: {
    gpu: {},
  },
});
assert.equal(noAdapterRequest.supported, false);
assert.ok(noAdapterRequest.reasons.some((reason) => reason.includes("requestAdapter")));

const plan = createWebGpuFeasibilityPlan({ support: supported });
assert.equal(plan.version, 1);
assert.ok(plan.requiredMeasurements.includes("prototype.deviceLossHandled"));
assert.ok(plan.requiredMeasurements.includes("prototype.shaderCompilationCostMs"));
assert.ok(WEBGPU_FEASIBILITY_POLICY.baseline.some((line) => line.includes("WebGL 2 renderer")));

const baselineCapture = {
  counters: {
    "capabilities.webgpuAvailable": 1,
    "render.webgl2Enabled": 1,
    "render.renderSubmissionTimeMs": 3,
    "render.meshUploadTimeMs": 2,
    "render.textureUploadTimeMs": 0.5,
    "render.webgl2GpuTimeMs": 4,
    "render.meshUploadBytes": 400 * 1024,
    "render.textureUploadBytes": 128 * 1024,
    "render.gpuTerrainBufferBytes": 4 * 1024 * 1024,
    "render.gpuDynamicBufferBytes": 512 * 1024,
    "render.gpuTextureBytes": 2 * 1024 * 1024,
    "render.gpuFramebufferBytes": 256 * 1024,
    "render.gpuRenderTargetBytes": 256 * 1024,
    "render.terrainDrawCalls": 120,
    "render.drawCalls": 128,
    "render.particlesRendered": 512,
  },
};

const baseline = analyzeWebGpuBaseline(baselineCapture);
assert.equal(baseline.webgl2Enabled, true);
assert.equal(baseline.webgpuCandidate, true);
assert.equal(baseline.cpuTimeMs, 5.5);
assert.equal(baseline.gpuTimeMs, 4);
assert.equal(baseline.uploadBytes, 528 * 1024);
assert.ok(baseline.memoryBytes > 0);
assert.equal(baseline.instanceCandidate, true);

const prototype = {
  candidateTypes: ["render-bundles", "large-instance-sets"],
  cpuTimeMs: 4,
  gpuTimeMs: 3.2,
  uploadBytes: 320 * 1024,
  memoryBytes: 8 * 1024 * 1024,
  startupCostMs: 150,
  shaderCompilationCostMs: 40,
  deviceLossHandled: true,
  validationErrorsHandled: true,
  fallbackSupported: true,
  separateBackend: true,
  avoidsPerFrameCpuReadback: true,
};

const prototypeEvaluation = evaluateWebGpuPrototype(baseline, prototype);
assert.equal(prototypeEvaluation.accepted, true);
assert.equal(prototypeEvaluation.deviceLossHandled, true);
assert.equal(prototypeEvaluation.validationErrorsHandled, true);
assert.ok(prototypeEvaluation.cpuReductionMs > 0);
assert.ok(prototypeEvaluation.uploadReductionBytes > 0);

const accepted = evaluateWebGpuFeasibility({
  capture: baselineCapture,
  support: supported,
  prototype,
});
assert.equal(accepted.status, "accepted");

const fallback = evaluateWebGpuFeasibility({
  capture: baselineCapture,
  support: unsupported,
});
assert.equal(fallback.status, "fallback");

const noWebGl2 = evaluateWebGpuFeasibility({
  capture: {
    counters: {
      ...baselineCapture.counters,
      "render.webgl2Enabled": 0,
      "capabilities.webgl2Available": 0,
    },
  },
  support: supported,
});
assert.equal(noWebGl2.status, "rejected");
assert.match(noWebGl2.reason, /WebGL 2 baseline/);

const notCandidate = evaluateWebGpuFeasibility({
  capture: {
    counters: {
      "capabilities.webgpuAvailable": 1,
      "render.webgl2Enabled": 1,
      "render.renderSubmissionTimeMs": 0.2,
      "render.meshUploadTimeMs": 0.1,
      "render.textureUploadTimeMs": 0,
      "render.meshUploadBytes": 1024,
      "render.textureUploadBytes": 0,
    },
  },
  support: supported,
});
assert.equal(notCandidate.status, "rejected");
assert.match(notCandidate.reason, /not a measured WebGPU candidate/);

const deferred = evaluateWebGpuFeasibility({
  capture: baselineCapture,
  support: supported,
});
assert.equal(deferred.status, "deferred");

const readbackCandidate = evaluateWebGpuPrototype(baseline, {
  ...prototype,
  candidateTypes: ["terrain-generation-cpu-readback"],
});
assert.equal(readbackCandidate.accepted, false);
assert.match(readbackCandidate.reason, /candidate/);

const missingDeviceLoss = evaluateWebGpuPrototype(baseline, {
  ...prototype,
  deviceLossHandled: false,
});
assert.equal(missingDeviceLoss.accepted, false);
assert.match(missingDeviceLoss.reason, /device loss/);

const missingFallback = evaluateWebGpuPrototype(baseline, {
  ...prototype,
  fallbackSupported: false,
});
assert.equal(missingFallback.accepted, false);
assert.match(missingFallback.reason, /fallback/);

const missingBaselineGpu = evaluateWebGpuPrototype({
  ...baseline,
  gpuTimeMs: 0,
}, prototype);
assert.equal(missingBaselineGpu.accepted, false);
assert.match(missingBaselineGpu.reason, /Baseline WebGL 2 GPU time/);

const noBenefit = evaluateWebGpuPrototype(baseline, {
  ...prototype,
  cpuTimeMs: 5.4,
  gpuTimeMs: 3.95,
  uploadBytes: 526 * 1024,
});
assert.equal(noBenefit.accepted, false);
assert.match(noBenefit.reason, /does not improve/);

const candidates = validateWebGpuPrototypeCandidates({
  candidateTypes: ["particles", "gpu-resident-compute"],
});
assert.equal(candidates.ok, true);
assert.deepEqual(candidates.accepted, ["particles", "gpu-resident-compute"]);

const summary = summarizeWebGpuFeasibility(accepted);
assert.equal(summary.status, "accepted");
assert.equal(summary.supported, true);
assert.equal(summary.webgpuCandidate, true);
assert.equal(summary.deviceLossHandled, true);
assert.equal(summary.validationErrorsHandled, true);
assert.equal(summary.fallbackSupported, true);
assert.equal(summary.separateBackend, true);
assert.equal(summary.avoidsPerFrameCpuReadback, true);

console.log("webgpu feasibility check tests ok");
