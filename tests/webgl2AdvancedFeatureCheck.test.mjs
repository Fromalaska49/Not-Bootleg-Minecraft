import assert from "node:assert/strict";
import {
  WEBGL2_ADVANCED_FEATURE_POLICY,
  analyzeWebGl2AdvancedFeatureCosts,
  createWebGl2AdvancedFeaturePlan,
  evaluateTextureArrayPrototype,
  evaluateUniformPrototype,
  evaluateWebGl2AdvancedFeatures,
  summarizeWebGl2AdvancedFeatureEvaluation,
} from "../src/core/webgl2AdvancedFeatureCheck.js";

const plan = createWebGl2AdvancedFeaturePlan();
assert.equal(plan.version, 1);
assert.ok(plan.requiredMeasurements.includes("render.webglUniformUpdates"));
assert.ok(plan.requiredMeasurements.includes("render.webglUniformUpdateTimeMs"));
assert.ok(plan.requiredMeasurements.includes("render.textureSamplerStateVariants"));
assert.ok(plan.requiredMeasurements.includes("prototype.textureArrays.textureUploadTimeMs"));
assert.ok(WEBGL2_ADVANCED_FEATURE_POLICY.baseline.some((line) => line.includes("baseline")));

const simpleAtlasCapture = {
  counters: {
    "render.webgl2Enabled": 1,
    "render.webglUniformBufferObjectSupported": 1,
    "render.webglSamplerObjectSupported": 1,
    "render.webglTextureArraySupported": 1,
    "render.webglUniformUpdates": 10,
    "render.webglUniformUpdateTimeMs": 0.12,
    "render.renderSubmissionTimeMs": 1.4,
    "render.materialBatchCount": 4,
    "render.textureSwitches": 1,
    "render.atlasRebuildCount": 0,
    "render.textureUploadEvents": 1,
    "render.textureUploadTimeMs": 0.75,
  },
};
const simpleCosts = analyzeWebGl2AdvancedFeatureCosts(simpleAtlasCapture);
assert.equal(simpleCosts.uniforms.candidate, false);
assert.equal(simpleCosts.samplers.candidate, false);
assert.equal(simpleCosts.textureArrays.candidate, false);

const simpleEvaluation = evaluateWebGl2AdvancedFeatures({ capture: simpleAtlasCapture });
assert.equal(simpleEvaluation.decisions.uniformBufferObjects.status, "rejected");
assert.equal(simpleEvaluation.decisions.samplerObjects.status, "rejected");
assert.equal(simpleEvaluation.decisions.textureArrays.status, "rejected");
assert.match(simpleEvaluation.decisions.textureArrays.reason, /do not justify texture arrays/);

const unsupportedEvaluation = evaluateWebGl2AdvancedFeatures({
  capture: {
    counters: {
      "render.webgl2Enabled": 0,
      "render.webglUniformBufferObjectSupported": 0,
      "render.webglSamplerObjectSupported": 0,
      "render.webglTextureArraySupported": 0,
    },
  },
});
assert.equal(unsupportedEvaluation.decisions.uniformBufferObjects.status, "fallback");
assert.equal(unsupportedEvaluation.decisions.samplerObjects.status, "fallback");
assert.equal(unsupportedEvaluation.decisions.textureArrays.status, "fallback");

const uniformPressureCapture = {
  counters: {
    ...simpleAtlasCapture.counters,
    "render.webglUniformUpdates": 80,
    "render.webglUniformUpdateTimeMs": 0.9,
    "render.renderSubmissionTimeMs": 3,
  },
};
const uniformDeferred = evaluateWebGl2AdvancedFeatures({ capture: uniformPressureCapture });
assert.equal(uniformDeferred.decisions.uniformBufferObjects.status, "deferred");
assert.equal(evaluateWebGl2AdvancedFeatures({
  capture: uniformPressureCapture,
  prototypes: {
    uniformBufferObjects: {
      uniformUpdateTimeMs: 0.2,
      renderSubmissionTimeMs: 2.6,
      fallbackSupported: true,
    },
  },
}).decisions.uniformBufferObjects.status, "accepted");
assert.equal(evaluateUniformPrototype(uniformDeferred.costs.uniforms, {
  uniformUpdateTimeMs: 0.85,
  fallbackSupported: true,
}).accepted, false);

const samplerEvaluation = evaluateWebGl2AdvancedFeatures({
  capture: {
    counters: {
      ...simpleAtlasCapture.counters,
      "render.textureSamplerStateVariants": 3,
      "render.textureSamplerStateChanges": 12,
      "render.textureSamplerStateUpdateTimeMs": 0.4,
    },
  },
  prototypes: {
    samplerObjects: {
      samplerStateUpdateTimeMs: 0.1,
      fallbackSupported: true,
    },
  },
});
assert.equal(samplerEvaluation.decisions.samplerObjects.status, "accepted");

const textureArrayPressureCapture = {
  counters: {
    ...simpleAtlasCapture.counters,
    "render.atlasRebuildCount": 2,
    "render.textureUploadEvents": 4,
    "render.textureUploadTimeMs": 3,
  },
};
const textureArrayDeferred = evaluateWebGl2AdvancedFeatures({ capture: textureArrayPressureCapture });
assert.equal(textureArrayDeferred.decisions.textureArrays.status, "deferred");
const textureArrayAccepted = evaluateWebGl2AdvancedFeatures({
  capture: textureArrayPressureCapture,
  prototypes: {
    textureArrays: {
      textureUploadTimeMs: 1.8,
      atlasRebuildCount: 0,
      fallbackSupported: true,
    },
  },
});
assert.equal(textureArrayAccepted.decisions.textureArrays.status, "accepted");
assert.equal(evaluateTextureArrayPrototype(textureArrayDeferred.costs.textureArrays, {
  textureUploadTimeMs: 2.9,
  atlasRebuildCount: 2,
  fallbackSupported: true,
}).accepted, false);

const summary = summarizeWebGl2AdvancedFeatureEvaluation(textureArrayAccepted);
assert.equal(summary.length, 3);
assert.equal(summary.find((row) => row.id === "textureArrays").status, "accepted");

console.log("webgl2 advanced feature check tests ok");
