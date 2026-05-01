import assert from "node:assert/strict";
import {
  WASM_BOUNDARY_POLICY,
  WASM_CANDIDATE_BENCHMARKS,
  createWasmCandidateBenchmarkPlan,
  evaluateWasmCandidate,
  runWasmCandidateBenchmarks,
  summarizeWasmBenchmarkResults,
  validateWasmBoundaryDesign,
  validateWasmMemoryLayout,
} from "../src/core/wasmBenchmarks.js";

const candidateIds = new Set(WASM_CANDIDATE_BENCHMARKS.map((candidate) => candidate.id));
for (const id of [
  "noise-sampling",
  "cave-carver-masks",
  "lighting-propagation",
  "greedy-meshing",
  "pathfinding",
  "compression",
  "decompression",
]) {
  assert.ok(candidateIds.has(id), `${id} candidate is present`);
}

for (const candidate of WASM_CANDIDATE_BENCHMARKS) {
  const boundary = validateWasmBoundaryDesign(candidate.boundary);
  assert.equal(boundary.ok, true, `${candidate.id} uses an accepted batch boundary`);
  assert.ok(
    !WASM_BOUNDARY_POLICY.rejectedGranularities.includes(candidate.boundary.granularity),
    `${candidate.id} does not use a rejected boundary`,
  );
  const memory = validateWasmMemoryLayout(candidate.memoryLayout);
  assert.equal(memory.ok, true, `${candidate.id} declares bounded Wasm memory`);
  assert.ok(memory.maximumBytes >= memory.initialBytes, `${candidate.id} memory maximum is explicit`);
  assert.equal(candidate.fallback.javascript, true, `${candidate.id} keeps a JavaScript fallback`);
  assert.match(candidate.decision, /accepted|rejected|deferred/, `${candidate.id} has a documented decision`);
}

assert.equal(
  validateWasmBoundaryDesign({ granularity: "per-block", minimumBatchElements: 4096 }).ok,
  false,
);
assert.equal(
  validateWasmBoundaryDesign({ granularity: "per-vertex", minimumBatchElements: 4096 }).ok,
  false,
);
assert.equal(
  validateWasmBoundaryDesign({ granularity: "per-light-node", minimumBatchElements: 4096 }).ok,
  false,
);

assert.equal(
  validateWasmMemoryLayout({ initialPages: 1, maximumPages: 0, requiredBytes: 0, typedArrays: [] }).ok,
  false,
);

const plan = createWasmCandidateBenchmarkPlan();
assert.equal(plan.version, 3);
assert.equal(plan.candidates.length, WASM_CANDIDATE_BENCHMARKS.length);
assert.match(plan.boundaryPolicy.note, /per-light-node calls are rejected/);
assert.ok(plan.candidates.every((candidate) => candidate.memoryLayout.initialPages >= 1));
assert.ok(plan.candidates.every((candidate) => candidate.fallback.javascript === true));

const noiseBenchmark = WASM_CANDIDATE_BENCHMARKS.find((candidate) => candidate.id === "noise-sampling");
assert.equal(
  evaluateWasmCandidate({
    benchmark: noiseBenchmark,
    js: { supported: true, runtimeMs: 8 },
    wasm: null,
  }).status,
  "deferred",
);

assert.equal(
  evaluateWasmCandidate({
    benchmark: noiseBenchmark,
    js: { supported: true, runtimeMs: 8 },
    wasm: {
      supported: true,
      runtimeMs: 4,
      loadCostMs: 0.5,
      startupCostMs: 0.5,
      transferBytes: 0,
      memoryBytes: noiseBenchmark.memoryLayout.initialBytes,
    },
  }).status,
  "accepted",
);

assert.equal(
  evaluateWasmCandidate({
    benchmark: noiseBenchmark,
    js: { supported: true, runtimeMs: 8 },
    wasm: {
      supported: true,
      runtimeMs: 2,
      startupCostMs: 0,
      transferBytes: 0,
      memoryBytes: 0,
    },
  }).status,
  "rejected",
);

assert.equal(
  evaluateWasmCandidate({
    benchmark: noiseBenchmark,
    js: { supported: true, runtimeMs: 8 },
    wasm: {
      supported: true,
      runtimeMs: 2,
      startupCostMs: 0,
      transferBytes: 1024,
      memoryBytes: noiseBenchmark.memoryLayout.initialBytes,
    },
  }).status,
  "deferred",
);

assert.equal(
  evaluateWasmCandidate({
    benchmark: noiseBenchmark,
    js: { supported: true, runtimeMs: 8 },
    wasm: {
      supported: true,
      runtimeMs: 4,
      startupCostMs: 0,
      transferBytes: 1024,
      transferCostMs: 4,
      transferCostMeasured: true,
      memoryBytes: noiseBenchmark.memoryLayout.initialBytes,
    },
  }).status,
  "rejected",
);

assert.equal(
  evaluateWasmCandidate({
    benchmark: noiseBenchmark,
    js: { supported: true, runtimeMs: 8 },
    wasm: {
      supported: true,
      runtimeMs: 2,
      startupCostMs: 0,
      transferBytes: 0,
      memoryBytes: noiseBenchmark.memoryLayout.maximumBytes + 1,
    },
  }).status,
  "rejected",
);

assert.equal(
  evaluateWasmCandidate({
    benchmark: {
      ...noiseBenchmark,
      boundary: { granularity: "per-block", minimumBatchElements: 1 },
    },
    js: { supported: true, runtimeMs: 8 },
    wasm: { supported: true, runtimeMs: 2 },
  }).status,
  "rejected",
);

const capture = await runWasmCandidateBenchmarks({
  candidateIds: ["noise-sampling"],
  iterations: 1,
  warmupIterations: 0,
});
assert.equal(capture.results.length, 1);
assert.equal(capture.results[0].id, "noise-sampling");
assert.equal(capture.results[0].js.supported, true);
assert.equal(capture.results[0].wasm.supported, false);
assert.equal(capture.results[0].decision.status, "deferred");
assert.ok(capture.results[0].js.runtimeMs >= 0);
assert.ok(capture.results[0].memoryLayout.maximumBytes >= capture.results[0].memoryLayout.initialBytes);

const storageCapture = await runWasmCandidateBenchmarks({
  candidateIds: ["compression", "decompression"],
  iterations: 1,
  warmupIterations: 0,
});
assert.equal(storageCapture.results.length, 2);
assert.ok(storageCapture.results.every((result) => result.js.supported === true));
assert.ok(storageCapture.results.every((result) => result.decision.status === "deferred"));

const summary = summarizeWasmBenchmarkResults(capture);
assert.equal(summary.length, 1);
assert.equal(summary[0].id, "noise-sampling");
assert.equal(summary[0].status, "deferred");
assert.ok(summary[0].wasmMaximumBytes > 0);

let clock = 0;
const pathBenchmark = WASM_CANDIDATE_BENCHMARKS.find((candidate) => candidate.id === "pathfinding");
const prototypeCapture = await runWasmCandidateBenchmarks({
  candidateIds: ["pathfinding"],
  iterations: 1,
  warmupIterations: 0,
  now: () => {
    clock += 1;
    return clock;
  },
  memoryUsage: () => 0,
  wasmPrototypes: {
    pathfinding: {
      run: () => 1,
      memoryBytes: () => pathBenchmark.memoryLayout.initialBytes,
      transferBytes: () => 0,
    },
  },
  decisionOptions: {
    minSpeedup: 0.5,
    minJsRuntimeMs: 0,
  },
});
assert.equal(prototypeCapture.results[0].decision.status, "accepted");
assert.ok(prototypeCapture.results[0].decision.effectiveSpeedup > 0);

clock = 0;
const missingTransferCostCapture = await runWasmCandidateBenchmarks({
  candidateIds: ["pathfinding"],
  iterations: 1,
  warmupIterations: 0,
  now: () => {
    clock += 1;
    return clock;
  },
  memoryUsage: () => 0,
  wasmPrototypes: {
    pathfinding: {
      run: () => 1,
      memoryBytes: () => pathBenchmark.memoryLayout.initialBytes,
      transferBytes: () => 16,
    },
  },
  decisionOptions: {
    minSpeedup: 0.5,
    minJsRuntimeMs: 0,
  },
});
assert.equal(missingTransferCostCapture.results[0].decision.status, "deferred");

console.log("wasm benchmark tests ok");
