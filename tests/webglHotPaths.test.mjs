import assert from "node:assert/strict";
import {
  buildChunkMesh,
  buildChunkSectionMesh,
  createChunkMeshJob,
  Renderer,
  WEBGL_HOT_PATH_REVIEW_CHECKLIST,
} from "../src/render/renderer.js";
import {
  averagePerformanceSamples,
  createPerformanceCaptureTemplate,
  extractPerformanceCounters,
  summarizePerformanceSamples,
} from "../src/core/performanceCheck.js";
import { Hud } from "../src/ui/hud.js";
import { captureCanvasScreenshot } from "../src/ui/utilityActions.js";

const recurringSyncHazards = [
  /\breadPixels\s*\(/,
  /\bgetBufferSubData\s*\(/,
  /\bgetParameter\s*\(/,
  /\bgetError\s*\(/,
  /\bgetQueryParameter\s*\(/,
  /\bgetProgramParameter\s*\(/,
  /\bgetProgramInfoLog\s*\(/,
  /\bgetShaderParameter\s*\(/,
  /\bgetShaderInfoLog\s*\(/,
  /\bclientWaitSync\s*\(/,
  /\bfinish\s*\(/,
];

const streamingShaderCreationHazards = [
  /\bcompileShader\s*\(/,
  /\blinkProgram\s*\(/,
  /\bcreateProgram\s*\(/,
  /\bcreateShader\s*\(/,
  /\bcreateTexture\s*\(/,
  /\btexStorage2D\s*\(/,
  /\btexImage2D\s*\(/,
  /\btexSubImage2D\s*\(/,
];

const allowedRendererMethodHotPathPrefixes = [
  "addContextEventListeners",
  "attachContextEventListeners",
  "delete",
  "dispose",
  "handleContext",
  "initialize",
  "refresh",
  "release",
  "remove",
  "restore",
  "setMeshWorker",
];

function assertFunctionAvoidsPatterns(fn, patterns, label) {
  const source = Function.prototype.toString.call(fn);
  for (const pattern of patterns) {
    assert.equal(
      pattern.test(source),
      false,
      `${label} should not include ${pattern}`,
    );
  }
}

assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.blockingReadbacks.includes("readPixels"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.blockingReadbacks.includes("getBufferSubData"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.broadDriverQueries.includes("getParameter"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.broadDriverQueries.includes("getError"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.broadDriverQueries.includes("getQueryParameter"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.synchronizationWaits.includes("clientWaitSync"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.synchronizationWaits.includes("finish"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.initializationOnlyChecks.includes("getProgramParameter"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.initializationOnlyResourceCreation.includes("createProgram"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.initializationOnlyResourceCreation.includes("texStorage2D"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.initializationOnlyResourceCreation.includes("texSubImage2D"));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.allowedHotPathResourceCreation.some((entry) => entry.includes("createVertexArray")));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.asynchronousProfilingOnly.some((entry) => entry.includes("query result polling")));
assert.ok(WEBGL_HOT_PATH_REVIEW_CHECKLIST.explicitActionReadbacks.some((entry) => entry.includes("screenshot")));

for (const [label, fn] of [
  ["render frame", Renderer.prototype.render],
  ["completed mesh upload queue", Renderer.prototype.applyCompletedMeshJobs],
  ["mesh result upload", Renderer.prototype.uploadMeshResult],
  ["terrain material batch draw", Renderer.prototype.drawTerrainMaterialBatch],
  ["terrain section draw", Renderer.prototype.drawVisibleChunkSections],
  ["terrain buffer draw", Renderer.prototype.drawBuffer],
  ["chunk upload fallback", Renderer.prototype.uploadChunk],
  ["selection draw", Renderer.prototype.drawSelection],
  ["break overlay draw", Renderer.prototype.drawBreakOverlay],
  ["entity draw", Renderer.prototype.drawEntity],
  ["cloud draw", Renderer.prototype.drawClouds],
]) {
  assertFunctionAvoidsPatterns(fn, recurringSyncHazards, label);
}

for (const [label, fn] of [
  ["render frame", Renderer.prototype.render],
  ["completed mesh upload queue", Renderer.prototype.applyCompletedMeshJobs],
  ["mesh result upload", Renderer.prototype.uploadMeshResult],
  ["terrain material batch draw", Renderer.prototype.drawTerrainMaterialBatch],
  ["terrain section draw", Renderer.prototype.drawVisibleChunkSections],
  ["terrain buffer draw", Renderer.prototype.drawBuffer],
  ["chunk upload fallback", Renderer.prototype.uploadChunk],
  ["selection draw", Renderer.prototype.drawSelection],
  ["break overlay draw", Renderer.prototype.drawBreakOverlay],
  ["entity draw", Renderer.prototype.drawEntity],
  ["cloud draw", Renderer.prototype.drawClouds],
]) {
  assertFunctionAvoidsPatterns(fn, streamingShaderCreationHazards, label);
}

for (const name of Object.getOwnPropertyNames(Renderer.prototype)) {
  if (name === "constructor") continue;
  if (allowedRendererMethodHotPathPrefixes.some((prefix) => name.startsWith(prefix))) continue;
  const descriptor = Object.getOwnPropertyDescriptor(Renderer.prototype, name);
  if (typeof descriptor?.value !== "function") continue;

  assertFunctionAvoidsPatterns(
    descriptor.value,
    recurringSyncHazards,
    `renderer method ${name}`,
  );
  assertFunctionAvoidsPatterns(
    descriptor.value,
    streamingShaderCreationHazards,
    `renderer method ${name}`,
  );
}

for (const [label, fn] of [
  ["HUD update", Hud.prototype.update],
  ["HUD debug overlay update", Hud.prototype.updateDebugOverlay],
  ["HUD debug stats read", Hud.prototype.getDebugStats],
  ["performance capture template", createPerformanceCaptureTemplate],
  ["performance counter extraction", extractPerformanceCounters],
  ["performance sample averaging", averagePerformanceSamples],
  ["performance sample summary", summarizePerformanceSamples],
]) {
  assertFunctionAvoidsPatterns(fn, recurringSyncHazards, label);
  assertFunctionAvoidsPatterns(fn, streamingShaderCreationHazards, label);
}

for (const [label, fn] of [
  ["chunk mesh job creation", createChunkMeshJob],
  ["chunk mesh build", buildChunkMesh],
  ["chunk section mesh build", buildChunkSectionMesh],
]) {
  assertFunctionAvoidsPatterns(fn, recurringSyncHazards, label);
  assertFunctionAvoidsPatterns(fn, streamingShaderCreationHazards, label);
}

assertFunctionAvoidsPatterns(captureCanvasScreenshot, [
  /\breadPixels\s*\(/,
  /\bgetBufferSubData\s*\(/,
  /\bgetParameter\s*\(/,
  /\bgetError\s*\(/,
  /\bgetQueryParameter\s*\(/,
  /\bclientWaitSync\s*\(/,
  /\bfinish\s*\(/,
], "explicit screenshot action");
