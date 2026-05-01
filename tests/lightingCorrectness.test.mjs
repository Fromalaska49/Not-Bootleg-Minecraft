import assert from "node:assert/strict";
import {
  LIGHTING_CHECK_DEFAULT_BUDGET,
  LIGHTING_CORRECTNESS_CHECK_VERSION,
  LIGHTING_CORRECTNESS_SCENARIOS,
  formatLightingCorrectnessReport,
  runLightingCorrectnessCheck,
} from "../src/core/lightingCorrectnessCheck.js";
import { WORLDGEN_VERSION } from "../src/world/world.js";

const result = runLightingCorrectnessCheck();
const report = formatLightingCorrectnessReport(result);

assert.equal(result.version, LIGHTING_CORRECTNESS_CHECK_VERSION);
assert.equal(result.worldgenVersion, WORLDGEN_VERSION);
assert.equal(result.budget, LIGHTING_CHECK_DEFAULT_BUDGET);
assert.equal(result.passed, true, report);
assert.equal(result.scenarios.length, LIGHTING_CORRECTNESS_SCENARIOS.length);

for (const id of [
  "torch-placement-removal",
  "chunk-boundary-edit",
  "section-boundary-edit",
  "skylight-blocker",
  "chunk-load-order",
  "delayed-neighbor-arrival",
]) {
  assert.ok(result.scenarios.some((scenario) => scenario.id === id), `${id} scenario is covered`);
}

for (const scenario of result.scenarios) {
  assert.equal(scenario.passed, true, `${scenario.id} passed`);
  assert.equal(scenario.mismatches.length, 0, `${scenario.id} local light arrays match recovery relight`);
  assert.equal(scenario.fullRelightCalls, 0, `${scenario.id} did not call full relight in the local path`);
  assert.ok(scenario.profile.totalFrames > 0, `${scenario.id} recorded lighting frames`);
  assert.ok(scenario.profile.maxQueueBefore > 0, `${scenario.id} recorded queue pressure`);
  assert.ok(scenario.profile.maxProcessed <= result.budget, `${scenario.id} obeyed the light budget`);
  assert.ok(scenario.profile.maxProcessedNodes <= result.budget, `${scenario.id} node processing obeyed the light budget`);
  assert.equal(scenario.profile.stalled, false, `${scenario.id} did not stall with ready lighting work pending`);
  assert.equal(Number.isFinite(scenario.profile.maxFrameMs), true, `${scenario.id} recorded frame cost`);
}

const delayedNeighbor = result.scenarios.find((scenario) => scenario.id === "delayed-neighbor-arrival");
assert.ok(delayedNeighbor.profile.drains.some((drain) => drain.label === "deferred-boundary-before-neighbor"));
assert.ok(delayedNeighbor.profile.maxDeferredBoundaryQueueBefore > 0, "delayed neighbor scenario records deferred boundary queue pressure");
assert.ok(delayedNeighbor.profile.finalInactiveBoundaryQueue >= 0);

assert.match(report, /Lighting correctness check/);
assert.match(report, new RegExp(`Worldgen version: ${WORLDGEN_VERSION}`));
assert.match(report, /PASS local lighting matches recovery relight/);
assert.match(report, /torch-placement-removal/);
assert.match(report, /delayed-neighbor-arrival/);
assert.match(report, /Known intentional differences/);
assert.match(report, /Deferred boundary light entries/);

console.log("lighting correctness tests ok");
