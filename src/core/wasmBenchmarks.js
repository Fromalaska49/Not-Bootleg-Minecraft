import {
  CHUNK_SECTION_COUNT,
  CHUNK_SECTION_SIZE,
  CHUNK_SIZE,
  WORLD_HEIGHT,
} from "./config.js";
import { buildChunkSectionMesh } from "../render/renderer.js";
import { BlockId } from "../world/blocks.js";
import { fbm2, fbm3 } from "../world/noise.js";
import { World } from "../world/world.js";

const SECTION_VOLUME = CHUNK_SIZE * CHUNK_SECTION_SIZE * CHUNK_SIZE;
const CHUNK_VOLUME = CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE;
const CARVER_MASK_BYTES = Math.ceil(CHUNK_VOLUME / 8);
const PATHFINDING_RADIUS = 8;
const PATHFINDING_MAX_NODES = 160;
const LIGHT_PROPAGATION_RADIUS = 15;
const LIGHT_VOLUME_SIZE = LIGHT_PROPAGATION_RADIUS * 2 + 1;
const LIGHT_VOLUME = LIGHT_VOLUME_SIZE * LIGHT_VOLUME_SIZE * LIGHT_VOLUME_SIZE;
const LIGHT_NIBBLE_BYTES_PER_SECTION = Math.ceil(SECTION_VOLUME / 2);
const MESH_SECTION_BOUNDARY_BYTES = CHUNK_SIZE * CHUNK_SECTION_SIZE * 4;
const MESH_SECTION_PAYLOAD_BYTES = SECTION_VOLUME + LIGHT_NIBBLE_BYTES_PER_SECTION * 2 + MESH_SECTION_BOUNDARY_BYTES;
const NOISE_BENCHMARK_CHUNKS = 4;
const NOISE_CAVE_SAMPLES = CHUNK_SIZE * 128 * CHUNK_SIZE * NOISE_BENCHMARK_CHUNKS;
const NOISE_BENCHMARK_OUTPUT_BYTES = Float32Array.BYTES_PER_ELEMENT *
  (NOISE_CAVE_SAMPLES + CHUNK_SIZE * CHUNK_SIZE * NOISE_BENCHMARK_CHUNKS);
const CARVER_BENCHMARK_CHUNKS = 4;
const CARVER_SYSTEMS_PER_CHUNK = 8;
const SAVE_BENCHMARK_SECTIONS = 64;
const SECTION_SAVE_PAYLOAD_BYTES = SECTION_VOLUME + SECTION_VOLUME + LIGHT_NIBBLE_BYTES_PER_SECTION * 2;
const SAVE_BENCHMARK_BYTES = SECTION_SAVE_PAYLOAD_BYTES * SAVE_BENCHMARK_SECTIONS;
const WASM_PAGE_SIZE = 64 * 1024;
const DEFAULT_ITERATIONS = 5;
const DEFAULT_WARMUP_ITERATIONS = 1;
const DEFAULT_MIN_SPEEDUP = 1.25;
const DEFAULT_MIN_JS_RUNTIME_MS = 0.2;
const DEFAULT_STARTUP_AMORTIZATION_ITERATIONS = 120;

export const WASM_BENCHMARK_VERSION = 3;

export const WASM_BOUNDARY_POLICY = Object.freeze({
  rejectedGranularities: Object.freeze([
    "per-block",
    "per-voxel",
    "per-vertex",
    "per-face",
    "per-node",
    "per-light-node",
  ]),
  acceptedGranularities: Object.freeze([
    "chunk-batch",
    "section-batch",
    "node-queue-batch",
    "path-query-batch",
    "save-batch",
  ]),
  minimumBatchElements: Object.freeze({
    "chunk-batch": CHUNK_VOLUME,
    "section-batch": SECTION_VOLUME,
    "node-queue-batch": 256,
    "path-query-batch": PATHFINDING_MAX_NODES,
    "save-batch": SECTION_VOLUME,
  }),
  note: "Wasm candidates must cross the JS/Wasm boundary with whole chunk, section, queue, path, or save batches; per-block, per-face, per-vertex, and per-light-node calls are rejected.",
});

export const WASM_CANDIDATE_BENCHMARKS = Object.freeze([
  candidate({
    id: "noise-sampling",
    label: "Terrain noise sampling",
    kernel: "worldgen",
    jsRunner: "noiseSampling",
    input: {
      chunks: NOISE_BENCHMARK_CHUNKS,
      columns: CHUNK_SIZE * CHUNK_SIZE * NOISE_BENCHMARK_CHUNKS,
      heightBlendSamplesPerColumn: 25,
      caveSamples: NOISE_CAVE_SAMPLES,
    },
    boundary: {
      granularity: "chunk-batch",
      minimumBatchElements: NOISE_CAVE_SAMPLES,
      payloadBytes: NOISE_BENCHMARK_OUTPUT_BYTES,
    },
    memoryLayout: createWasmMemoryLayout({
      arrays: [
        wasmArray("heightSamples", "Float32Array", CHUNK_SIZE * CHUNK_SIZE * NOISE_BENCHMARK_CHUNKS, "output"),
        wasmArray("caveDensitySamples", "Float32Array", NOISE_CAVE_SAMPLES, "output"),
      ],
      scratchBytes: 64 * 1024,
      maximumMultiplier: 2,
    }),
    fallback: wasmFallback("medium", "JavaScript worldgen remains the default unless batched terrain sampling is proven slower after worker transfer and startup costs."),
    decision: "deferred",
    rationale: "Candidate only if terrain generation samples remain a measured bottleneck after worker transfer costs.",
  }),
  candidate({
    id: "cave-carver-masks",
    label: "Cave and ravine carver masks",
    kernel: "worldgen",
    jsRunner: "caveCarverMasks",
    input: {
      chunks: CARVER_BENCHMARK_CHUNKS,
      systemsPerChunk: CARVER_SYSTEMS_PER_CHUNK,
      blocks: CHUNK_VOLUME * CARVER_BENCHMARK_CHUNKS,
      maskBytes: CARVER_MASK_BYTES * CARVER_BENCHMARK_CHUNKS,
    },
    boundary: {
      granularity: "chunk-batch",
      minimumBatchElements: CHUNK_VOLUME * CARVER_BENCHMARK_CHUNKS,
      payloadBytes: CARVER_MASK_BYTES * CARVER_BENCHMARK_CHUNKS,
    },
    memoryLayout: createWasmMemoryLayout({
      arrays: [
        wasmArray("carverMask", "Uint8Array", CARVER_MASK_BYTES * CARVER_BENCHMARK_CHUNKS, "output"),
      ],
      scratchBytes: 64 * 1024,
      maximumMultiplier: 2,
    }),
    fallback: wasmFallback("medium", "JavaScript carvers remain the default; Wasm may only replace coarse chunk-batch mask creation."),
    decision: "deferred",
    rationale: "Candidate only if deterministic carver mask generation remains a stable worldgen bottleneck.",
  }),
  candidate({
    id: "lighting-propagation",
    label: "Local light propagation",
    kernel: "lighting",
    jsRunner: "lightingPropagation",
    input: {
      radius: LIGHT_PROPAGATION_RADIUS,
      nodes: LIGHT_VOLUME,
      blockLightLevel: 15,
    },
    boundary: {
      granularity: "node-queue-batch",
      minimumBatchElements: 256,
      payloadBytes: LIGHT_VOLUME + LIGHT_VOLUME + LIGHT_VOLUME * Int32Array.BYTES_PER_ELEMENT,
    },
    memoryLayout: createWasmMemoryLayout({
      arrays: [
        wasmArray("transparentMask", "Uint8Array", LIGHT_VOLUME, "input"),
        wasmArray("lightLevels", "Uint8Array", LIGHT_VOLUME, "output"),
        wasmArray("queue", "Int32Array", LIGHT_VOLUME, "scratch"),
      ],
      scratchBytes: 16 * 1024,
      maximumMultiplier: 2,
    }),
    fallback: wasmFallback("medium", "JavaScript local propagation remains required for correctness checks and browsers without Wasm."),
    decision: "deferred",
    rationale: "Candidate only for batched propagation queues; single-node calls are rejected.",
  }),
  candidate({
    id: "greedy-meshing",
    label: "Greedy terrain meshing",
    kernel: "meshing",
    jsRunner: "greedyMeshing",
    input: {
      chunks: 1,
      sections: 1,
      blocks: SECTION_VOLUME,
      neighborBoundaryBytes: MESH_SECTION_BOUNDARY_BYTES,
      smoothLighting: false,
    },
    boundary: {
      granularity: "section-batch",
      minimumBatchElements: SECTION_VOLUME,
      payloadBytes: MESH_SECTION_PAYLOAD_BYTES,
    },
    memoryLayout: createWasmMemoryLayout({
      arrays: [
        wasmArray("sectionBlocks", "Uint8Array", SECTION_VOLUME, "input"),
        wasmArray("sectionMetadata", "Uint8Array", SECTION_VOLUME, "input"),
        wasmArray("skyLightNibbles", "Uint8Array", LIGHT_NIBBLE_BYTES_PER_SECTION, "input"),
        wasmArray("blockLightNibbles", "Uint8Array", LIGHT_NIBBLE_BYTES_PER_SECTION, "input"),
        wasmArray("neighborBoundaryBlocks", "Uint8Array", MESH_SECTION_BOUNDARY_BYTES, "input"),
        wasmArray("vertexBuffer", "Float32Array", SECTION_VOLUME * 2, "output"),
        wasmArray("indexBuffer", "Uint32Array", SECTION_VOLUME * 2, "output"),
      ],
      scratchBytes: 128 * 1024,
      maximumMultiplier: 3,
    }),
    fallback: wasmFallback("high", "JavaScript greedy meshing stays available because mesh workers, debug comparisons, and WebGL fallback paths already depend on it."),
    decision: "deferred",
    rationale: "Candidate only if worker mesh construction remains hot after upload budgeting and transferables.",
  }),
  candidate({
    id: "pathfinding",
    label: "Local pathfinding",
    kernel: "simulation",
    jsRunner: "pathfinding",
    input: {
      radius: PATHFINDING_RADIUS,
      maxNodes: PATHFINDING_MAX_NODES,
      queries: 16,
    },
    boundary: {
      granularity: "path-query-batch",
      minimumBatchElements: PATHFINDING_MAX_NODES,
      payloadBytes: PATHFINDING_MAX_NODES,
    },
    memoryLayout: createWasmMemoryLayout({
      arrays: [
        wasmArray("walkableMask", "Uint8Array", (PATHFINDING_RADIUS * 2 + 1) * (PATHFINDING_RADIUS * 2 + 1) * 4, "input"),
        wasmArray("queryEndpoints", "Float32Array", 16 * 6, "input"),
        wasmArray("openSet", "Int32Array", PATHFINDING_MAX_NODES, "scratch"),
        wasmArray("visited", "Uint8Array", PATHFINDING_MAX_NODES, "scratch"),
        wasmArray("pathOutput", "Float32Array", PATHFINDING_MAX_NODES * 3, "output"),
      ],
      scratchBytes: 32 * 1024,
      maximumMultiplier: 2,
    }),
    fallback: wasmFallback("medium", "JavaScript pathfinding remains the baseline until entity path requests are a measured bottleneck."),
    decision: "deferred",
    rationale: "Candidate only if full path queries are batched; individual node expansion calls are rejected.",
  }),
  candidate({
    id: "compression",
    label: "Save payload compression",
    kernel: "storage",
    jsRunner: "compression",
    input: {
      dirtySections: SAVE_BENCHMARK_SECTIONS,
      sectionPayloadBytes: SECTION_SAVE_PAYLOAD_BYTES,
      payloadBytes: SAVE_BENCHMARK_BYTES,
    },
    boundary: {
      granularity: "save-batch",
      minimumBatchElements: SECTION_VOLUME,
      payloadBytes: SAVE_BENCHMARK_BYTES,
    },
    memoryLayout: createWasmMemoryLayout({
      arrays: [
        wasmArray("sectionRecords", "Uint8Array", SAVE_BENCHMARK_BYTES, "input"),
        wasmArray("compressedOutput", "Uint8Array", SAVE_BENCHMARK_BYTES * 2, "output"),
      ],
      scratchBytes: 64 * 1024,
      maximumMultiplier: 2,
    }),
    fallback: wasmFallback("low", "Save payload compression is optional; JavaScript serialization must remain valid when no codec is present."),
    decision: "deferred",
    rationale: "No runtime compression codec is adopted; benchmark whole save batches before adding one to save paths.",
  }),
  candidate({
    id: "decompression",
    label: "Save payload decompression",
    kernel: "storage",
    jsRunner: "decompression",
    input: {
      dirtySections: SAVE_BENCHMARK_SECTIONS,
      sectionPayloadBytes: SECTION_SAVE_PAYLOAD_BYTES,
      outputBytes: SAVE_BENCHMARK_BYTES,
    },
    boundary: {
      granularity: "save-batch",
      minimumBatchElements: SECTION_VOLUME,
      payloadBytes: SAVE_BENCHMARK_BYTES,
    },
    memoryLayout: createWasmMemoryLayout({
      arrays: [
        wasmArray("compressedInput", "Uint8Array", SAVE_BENCHMARK_BYTES * 2, "input"),
        wasmArray("sectionRecords", "Uint8Array", SAVE_BENCHMARK_BYTES, "output"),
      ],
      scratchBytes: 64 * 1024,
      maximumMultiplier: 2,
    }),
    fallback: wasmFallback("low", "JavaScript deserialization and decompression fallback is required for old saves and browsers without Wasm."),
    decision: "deferred",
    rationale: "Candidate only if load-time decompression is measured after asynchronous storage and decode budgets.",
  }),
]);

export function createWasmCandidateBenchmarkPlan() {
  return {
    version: WASM_BENCHMARK_VERSION,
    boundaryPolicy: WASM_BOUNDARY_POLICY,
    candidates: WASM_CANDIDATE_BENCHMARKS.map((entry) => ({
      id: entry.id,
      label: entry.label,
      kernel: entry.kernel,
      input: { ...entry.input },
      boundary: { ...entry.boundary },
      memoryLayout: cloneWasmMemoryLayout(entry.memoryLayout),
      fallback: { ...entry.fallback },
      decision: entry.decision,
      rationale: entry.rationale,
    })),
  };
}

export async function runWasmCandidateBenchmarks({
  candidateIds = null,
  iterations = DEFAULT_ITERATIONS,
  warmupIterations = DEFAULT_WARMUP_ITERATIONS,
  wasmPrototypes = {},
  now = defaultNow,
  memoryUsage = defaultMemoryUsage,
  decisionOptions = {},
} = {}) {
  const selected = selectCandidates(candidateIds);
  const results = [];

  for (const benchmark of selected) {
    const js = benchmark.jsRunner
      ? await measureCandidateJs(benchmark, { iterations, warmupIterations, now, memoryUsage })
      : null;
    const wasm = await measureCandidateWasm(benchmark, wasmPrototypes[benchmark.id], {
      iterations,
      warmupIterations,
      now,
      memoryUsage,
    });
    const decision = evaluateWasmCandidate({ benchmark, js, wasm }, decisionOptions);
    results.push({
      id: benchmark.id,
      label: benchmark.label,
      kernel: benchmark.kernel,
      input: { ...benchmark.input },
      boundary: { ...benchmark.boundary },
      memoryLayout: cloneWasmMemoryLayout(benchmark.memoryLayout),
      fallback: { ...benchmark.fallback },
      js,
      wasm,
      decision,
    });
  }

  return {
    version: WASM_BENCHMARK_VERSION,
    capturedAt: new Date().toISOString(),
    iterations: normalizeIterationCount(iterations, DEFAULT_ITERATIONS),
    warmupIterations: normalizeWarmupCount(warmupIterations, DEFAULT_WARMUP_ITERATIONS),
    boundaryPolicy: WASM_BOUNDARY_POLICY,
    results,
  };
}

export function evaluateWasmCandidate({
  benchmark,
  js,
  wasm,
}, {
  minSpeedup = DEFAULT_MIN_SPEEDUP,
  minJsRuntimeMs = DEFAULT_MIN_JS_RUNTIME_MS,
  startupAmortizationIterations = DEFAULT_STARTUP_AMORTIZATION_ITERATIONS,
} = {}) {
  const boundary = validateWasmBoundaryDesign(benchmark?.boundary);
  if (!boundary.ok) {
    return decision("rejected", boundary.reason, {
      speedup: 0,
      boundary,
    });
  }

  const memory = validateWasmMemoryLayout(benchmark?.memoryLayout);
  if (!memory.ok) {
    return decision("rejected", memory.reason, {
      speedup: 0,
      boundary,
      memory,
    });
  }

  if (benchmark?.fallback?.javascript !== true && benchmark?.fallback?.runtimeRequirement !== true) {
    return decision("rejected", "No JavaScript fallback or explicit Wasm runtime requirement is documented.", {
      speedup: 0,
      boundary,
      memory,
    });
  }

  if (!benchmark?.jsRunner || !js) {
    return decision("deferred", "No JavaScript baseline exists yet for this candidate.", {
      speedup: 0,
      boundary,
      memory,
    });
  }

  if (!wasm?.supported) {
    return decision("deferred", "No Wasm prototype measurement was supplied.", {
      speedup: 0,
      boundary,
      memory,
    });
  }

  const cost = createWasmDecisionCost({ js, wasm, benchmark, memory }, { startupAmortizationIterations });
  if (!Number.isFinite(cost.jsRuntimeMs) || cost.jsRuntimeMs <= 0 || !Number.isFinite(cost.wasmRuntimeMs) || cost.wasmRuntimeMs <= 0) {
    return decision("rejected", "Runtime measurements are missing or invalid.", {
      speedup: 0,
      effectiveSpeedup: 0,
      boundary,
      memory,
      cost,
    });
  }

  if (cost.jsRuntimeMs < minJsRuntimeMs) {
    return decision("deferred", "JavaScript baseline is not a measured bottleneck.", {
      speedup: cost.rawSpeedup,
      effectiveSpeedup: cost.effectiveSpeedup,
      boundary,
      memory,
      cost,
    });
  }

  if (!Number.isFinite(cost.wasmMemoryBytes) || cost.wasmMemoryBytes <= 0) {
    return decision("rejected", "Wasm memory measurement is missing or invalid for a typed-array candidate.", {
      speedup: cost.rawSpeedup,
      effectiveSpeedup: cost.effectiveSpeedup,
      boundary,
      memory,
      cost,
    });
  }

  if (cost.wasmMemoryBytes > memory.maximumBytes) {
    return decision("rejected", `Wasm memory ${cost.wasmMemoryBytes} bytes exceeds the explicit maximum ${memory.maximumBytes} bytes.`, {
      speedup: cost.rawSpeedup,
      effectiveSpeedup: cost.effectiveSpeedup,
      boundary,
      memory,
      cost,
    });
  }

  if (!Number.isFinite(cost.wasmTransferBytes) || cost.wasmTransferBytes < 0) {
    return decision("rejected", "Wasm transfer byte measurement is missing or invalid.", {
      speedup: cost.rawSpeedup,
      effectiveSpeedup: cost.effectiveSpeedup,
      boundary,
      memory,
      cost,
    });
  }

  if (cost.wasmTransferBytes > 0 && cost.transferCostMeasured !== true) {
    return decision("deferred", "Wasm transfer cost must be measured before accepting a candidate with transferred payloads.", {
      speedup: cost.rawSpeedup,
      effectiveSpeedup: cost.effectiveSpeedup,
      boundary,
      memory,
      cost,
    });
  }

  if (cost.effectiveSpeedup < minSpeedup) {
    return decision("rejected", `Wasm effective speedup ${formatRatio(cost.effectiveSpeedup)} is below the required ${formatRatio(minSpeedup)} after transfer and startup costs.`, {
      speedup: cost.rawSpeedup,
      effectiveSpeedup: cost.effectiveSpeedup,
      boundary,
      memory,
      cost,
    });
  }

  return decision("accepted", `Wasm effective speedup ${formatRatio(cost.effectiveSpeedup)} meets the measured threshold with an accepted batch boundary and bounded memory.`, {
    speedup: cost.rawSpeedup,
    effectiveSpeedup: cost.effectiveSpeedup,
    boundary,
    memory,
    cost,
  });
}

export function validateWasmBoundaryDesign(boundary = {}) {
  const granularity = String(boundary.granularity || "").trim();
  if (!granularity) {
    return {
      ok: false,
      reason: "Wasm boundary granularity is missing.",
      granularity,
    };
  }

  if (WASM_BOUNDARY_POLICY.rejectedGranularities.includes(granularity)) {
    return {
      ok: false,
      reason: `${granularity} JS-to-Wasm boundary is rejected.`,
      granularity,
    };
  }

  if (!WASM_BOUNDARY_POLICY.acceptedGranularities.includes(granularity)) {
    return {
      ok: false,
      reason: `${granularity} JS-to-Wasm boundary is not in the accepted boundary list.`,
      granularity,
    };
  }

  const minimum = WASM_BOUNDARY_POLICY.minimumBatchElements[granularity] ?? 1;
  const batchElements = Number(boundary.minimumBatchElements ?? 0);
  if (!Number.isFinite(batchElements) || batchElements < minimum) {
    return {
      ok: false,
      reason: `${granularity} boundary must batch at least ${minimum} elements.`,
      granularity,
      minimumBatchElements: minimum,
    };
  }

  return {
    ok: true,
    reason: "Accepted batch boundary.",
    granularity,
    minimumBatchElements: batchElements,
  };
}

export function validateWasmMemoryLayout(layout = {}) {
  const initialPages = Number(layout.initialPages);
  const maximumPages = Number(layout.maximumPages);
  const pageSizeBytes = Number(layout.pageSizeBytes ?? WASM_PAGE_SIZE);
  if (!Number.isInteger(initialPages) || initialPages < 1) {
    return {
      ok: false,
      reason: "Wasm memory layout must declare a positive integer initialPages value.",
      initialPages,
      maximumPages,
    };
  }

  if (!Number.isInteger(maximumPages) || maximumPages < initialPages) {
    return {
      ok: false,
      reason: "Wasm memory layout must declare maximumPages greater than or equal to initialPages.",
      initialPages,
      maximumPages,
    };
  }

  const initialBytes = initialPages * pageSizeBytes;
  const maximumBytes = maximumPages * pageSizeBytes;
  const requiredBytes = Number(layout.requiredBytes ?? layout.totalBytes ?? 0);
  if (!Number.isFinite(requiredBytes) || requiredBytes < 0 || requiredBytes > initialBytes) {
    return {
      ok: false,
      reason: "Wasm memory layout requiredBytes must fit within initialPages.",
      initialPages,
      maximumPages,
      initialBytes,
      maximumBytes,
      requiredBytes,
    };
  }

  const typedArrays = Array.isArray(layout.typedArrays) ? layout.typedArrays : [];
  if (typedArrays.length === 0) {
    return {
      ok: false,
      reason: "Wasm memory layout must list the typed arrays crossing or occupying linear memory.",
      initialPages,
      maximumPages,
      initialBytes,
      maximumBytes,
      requiredBytes,
    };
  }

  for (const entry of typedArrays) {
    const byteLength = Number(entry?.byteLength);
    if (!entry?.name || !entry?.type || !Number.isFinite(byteLength) || byteLength < 0) {
      return {
        ok: false,
        reason: "Wasm memory layout typed arrays must include name, type, and byteLength.",
        initialPages,
        maximumPages,
        initialBytes,
        maximumBytes,
        requiredBytes,
      };
    }
  }

  return {
    ok: true,
    reason: "Explicit bounded Wasm memory layout.",
    initialPages,
    maximumPages,
    initialBytes,
    maximumBytes,
    requiredBytes,
  };
}

export function summarizeWasmBenchmarkResults(capture) {
  return (capture?.results || []).map((result) => ({
    id: result.id,
    status: result.decision?.status || "deferred",
    speedup: Number(result.decision?.speedup ?? 0),
    effectiveSpeedup: Number(result.decision?.effectiveSpeedup ?? result.decision?.cost?.effectiveSpeedup ?? result.decision?.speedup ?? 0),
    jsRuntimeMs: Number(result.js?.runtimeMs ?? 0),
    wasmRuntimeMs: Number(result.wasm?.runtimeMs ?? 0),
    wasmEffectiveRuntimeMs: Number(result.decision?.cost?.wasmEffectiveRuntimeMs ?? result.wasm?.runtimeMs ?? 0),
    wasmLoadCostMs: Number(result.wasm?.loadCostMs ?? 0),
    wasmStartupCostMs: Number(result.wasm?.startupCostMs ?? result.wasm?.loadCostMs ?? 0),
    wasmTransferCostMs: Number(result.wasm?.transferCostMs ?? result.decision?.cost?.wasmTransferCostMs ?? 0),
    wasmTransferBytes: Number(result.wasm?.transferBytes ?? 0),
    wasmMemoryBytes: Number(result.wasm?.memoryBytes ?? 0),
    wasmMaximumBytes: Number(result.memoryLayout?.maximumBytes ?? result.decision?.memory?.maximumBytes ?? 0),
    reason: result.decision?.reason || "",
  }));
}

async function measureCandidateJs(benchmark, options) {
  const input = createBenchmarkInput(benchmark.id);
  const runner = jsBenchmarkRunners[benchmark.jsRunner];
  if (!runner) {
    return {
      supported: false,
      reason: `Missing JavaScript runner ${benchmark.jsRunner}.`,
    };
  }

  return measureRunner(() => runner(input), {
    ...options,
    inputBytes: input.byteLength ?? benchmark.boundary?.payloadBytes ?? 0,
  });
}

async function measureCandidateWasm(benchmark, prototype, options) {
  if (!prototype) {
    return {
      supported: false,
      reason: "No Wasm prototype supplied.",
      runtimeMs: 0,
      loadCostMs: 0,
      startupCostMs: 0,
      transferCostMs: 0,
      transferCostMeasured: false,
      memoryDeltaBytes: 0,
      memoryBytes: 0,
      maximumMemoryBytes: benchmark.memoryLayout?.maximumBytes ?? 0,
      transferBytes: 0,
      checksum: 0,
    };
  }

  const input = createBenchmarkInput(benchmark.id);
  const loadStart = options.now();
  const loaded = typeof prototype.load === "function"
    ? await prototype.load(input, benchmark)
    : prototype;
  const loadCostMs = Math.max(0, options.now() - loadStart);
  const startupCostMs = measuredStartupCostMs(prototype, loaded, input, benchmark, loadCostMs);
  const run = typeof loaded?.run === "function"
    ? () => loaded.run(input, benchmark)
    : typeof prototype.run === "function"
      ? () => prototype.run(input, benchmark)
      : null;

  if (!run) {
    return {
      supported: false,
      reason: "Wasm prototype does not expose a run function.",
      runtimeMs: 0,
      loadCostMs,
      startupCostMs,
      transferCostMs: 0,
      transferCostMeasured: false,
      memoryDeltaBytes: 0,
      memoryBytes: wasmMemoryBytes(loaded, prototype),
      maximumMemoryBytes: benchmark.memoryLayout?.maximumBytes ?? 0,
      transferBytes: 0,
      checksum: 0,
    };
  }

  const measured = await measureRunner(run, {
    ...options,
    inputBytes: input.byteLength ?? benchmark.boundary?.payloadBytes ?? 0,
  });
  const transferBytes = Number(prototype.transferBytes?.(input, benchmark) ?? loaded?.transferBytes?.(input, benchmark) ?? input.byteLength ?? benchmark.boundary?.payloadBytes ?? 0);
  const transferCost = measuredTransferCostMs(prototype, loaded, input, benchmark, transferBytes);

  return {
    ...measured,
    supported: true,
    loadCostMs,
    startupCostMs,
    memoryBytes: wasmMemoryBytes(loaded, prototype),
    maximumMemoryBytes: benchmark.memoryLayout?.maximumBytes ?? 0,
    transferBytes,
    transferCostMs: transferCost.ms,
    transferCostMeasured: transferCost.measured,
  };
}

async function measureRunner(run, {
  iterations = DEFAULT_ITERATIONS,
  warmupIterations = DEFAULT_WARMUP_ITERATIONS,
  now = defaultNow,
  memoryUsage = defaultMemoryUsage,
  inputBytes = 0,
} = {}) {
  const measuredIterations = normalizeIterationCount(iterations, DEFAULT_ITERATIONS);
  const warmups = normalizeWarmupCount(warmupIterations, DEFAULT_WARMUP_ITERATIONS);

  for (let index = 0; index < warmups; index += 1) {
    await run();
  }

  const beforeMemory = memoryUsage();
  const start = now();
  let checksum = 0;
  for (let index = 0; index < measuredIterations; index += 1) {
    checksum += checksumValue(await run());
  }
  const elapsedMs = Math.max(0, now() - start);
  const afterMemory = memoryUsage();

  return {
    supported: true,
    iterations: measuredIterations,
    runtimeMs: elapsedMs / measuredIterations,
    totalRuntimeMs: elapsedMs,
    memoryDeltaBytes: afterMemory - beforeMemory,
    transferBytes: Number(inputBytes) || 0,
    checksum,
  };
}

function createBenchmarkInput(id) {
  switch (id) {
    case "noise-sampling":
      return createNoiseSamplingInput();
    case "cave-carver-masks":
      return createCaveCarverMaskInput();
    case "lighting-propagation":
      return createLightingPropagationInput();
    case "greedy-meshing":
      return createGreedyMeshingInput();
    case "pathfinding":
      return createPathfindingInput();
    case "compression":
      return createCompressionInput();
    case "decompression":
      return createDecompressionInput();
    default:
      return {};
  }
}

function createNoiseSamplingInput() {
  return {
    seed: 24681357,
    chunkCoords: Object.freeze([
      Object.freeze([0, 0]),
      Object.freeze([1, 0]),
      Object.freeze([0, 1]),
      Object.freeze([1, 1]),
    ]),
    caveMinY: 6,
    caveMaxY: 134,
    byteLength: NOISE_BENCHMARK_OUTPUT_BYTES,
  };
}

function runNoiseSamplingJs(input) {
  let checksum = 0;
  for (const [cx, cz] of input.chunkCoords) {
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = cx * CHUNK_SIZE + lx;
        const z = cz * CHUNK_SIZE + lz;
        checksum += fbm2(x / 160, z / 160, input.seed, 5);
        checksum += fbm2(x / 48, z / 48, input.seed + 71, 3);
        checksum += Math.abs(fbm2(x / 96, z / 96, input.seed + 171, 4) - 0.5);
        for (let y = input.caveMinY; y < input.caveMaxY; y += 2) {
          checksum += fbm3(x / 104, y / 42, z / 104, input.seed + 3001, 3);
        }
      }
    }
  }
  return checksum;
}

function createCaveCarverMaskInput() {
  return {
    seed: 135792468,
    chunkCoords: Object.freeze([
      Object.freeze([0, 0]),
      Object.freeze([1, 0]),
      Object.freeze([0, 1]),
      Object.freeze([1, 1]),
    ]),
    systemsPerChunk: CARVER_SYSTEMS_PER_CHUNK,
    maskBytes: CARVER_MASK_BYTES * CARVER_BENCHMARK_CHUNKS,
    byteLength: CARVER_MASK_BYTES * CARVER_BENCHMARK_CHUNKS,
  };
}

function runCaveCarverMasksJs(input) {
  const mask = new Uint8Array(input.maskBytes);
  let checksum = 0;

  for (let chunkIndex = 0; chunkIndex < input.chunkCoords.length; chunkIndex += 1) {
    const [cx, cz] = input.chunkCoords[chunkIndex];
    for (let system = 0; system < input.systemsPerChunk; system += 1) {
      const startX = 2 + Math.floor(hash01(input.seed, cx, cz, system, 1) * 12);
      const startY = 12 + Math.floor(hash01(input.seed, cx, cz, system, 2) * 92);
      const startZ = 2 + Math.floor(hash01(input.seed, cx, cz, system, 3) * 12);
      const yaw = hash01(input.seed, cx, cz, system, 4) * Math.PI * 2;
      const pitch = (hash01(input.seed, cx, cz, system, 5) - 0.5) * 0.35;
      const length = 24 + Math.floor(hash01(input.seed, cx, cz, system, 6) * 32);
      const radius = 1.4 + hash01(input.seed, cx, cz, system, 7) * 2.2;
      carveBenchmarkTunnel(mask, chunkIndex, startX, startY, startZ, yaw, pitch, length, radius);
    }
  }

  for (let index = 0; index < mask.length; index += 97) checksum += mask[index];
  return checksum;
}

function carveBenchmarkTunnel(mask, chunkIndex, startX, startY, startZ, yaw, pitch, length, radius) {
  let x = startX;
  let y = startY;
  let z = startZ;
  let yawVelocity = 0;
  let pitchVelocity = 0;

  for (let step = 0; step < length; step += 1) {
    const taper = Math.sin((step / Math.max(1, length - 1)) * Math.PI);
    const stepRadius = Math.max(0.8, radius * (0.35 + taper));
    carveBenchmarkEllipsoid(mask, chunkIndex, x, y, z, stepRadius, stepRadius * 0.75);

    x += Math.cos(yaw) * Math.cos(pitch);
    y += Math.sin(pitch);
    z += Math.sin(yaw) * Math.cos(pitch);
    yawVelocity = yawVelocity * 0.74 + Math.sin(step * 0.37) * 0.035;
    pitchVelocity = pitchVelocity * 0.72 + Math.cos(step * 0.29) * 0.018;
    yaw += yawVelocity;
    pitch = clamp(pitch + pitchVelocity, -0.55, 0.55);
  }
}

function carveBenchmarkEllipsoid(mask, chunkIndex, centerX, centerY, centerZ, radiusXZ, radiusY) {
  const minX = Math.max(0, Math.floor(centerX - radiusXZ));
  const maxX = Math.min(CHUNK_SIZE - 1, Math.ceil(centerX + radiusXZ));
  const minY = Math.max(1, Math.floor(centerY - radiusY));
  const maxY = Math.min(WORLD_HEIGHT - 2, Math.ceil(centerY + radiusY));
  const minZ = Math.max(0, Math.floor(centerZ - radiusXZ));
  const maxZ = Math.min(CHUNK_SIZE - 1, Math.ceil(centerZ + radiusXZ));
  const baseBit = chunkIndex * CHUNK_VOLUME;

  for (let y = minY; y <= maxY; y += 1) {
    const dy = (y + 0.5 - centerY) / radiusY;
    for (let z = minZ; z <= maxZ; z += 1) {
      const dz = (z + 0.5 - centerZ) / radiusXZ;
      for (let x = minX; x <= maxX; x += 1) {
        const dx = (x + 0.5 - centerX) / radiusXZ;
        if (dx * dx + dy * dy + dz * dz > 1) continue;
        const bit = baseBit + y * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x;
        mask[bit >> 3] |= 1 << (bit & 7);
      }
    }
  }
}

function createLightingPropagationInput() {
  const transparent = new Uint8Array(LIGHT_VOLUME);
  transparent.fill(1);
  for (let z = 0; z < LIGHT_VOLUME_SIZE; z += 1) {
    for (let x = 0; x < LIGHT_VOLUME_SIZE; x += 1) {
      transparent[lightIndex(x, 0, z)] = 0;
    }
  }
  return {
    size: LIGHT_VOLUME_SIZE,
    source: [
      LIGHT_PROPAGATION_RADIUS,
      LIGHT_PROPAGATION_RADIUS,
      LIGHT_PROPAGATION_RADIUS,
    ],
    transparent,
    byteLength: transparent.byteLength,
  };
}

function runLightingPropagationJs(input) {
  const size = input.size;
  const light = new Uint8Array(input.transparent.length);
  const queue = new Int32Array(input.transparent.length);
  let head = 0;
  let tail = 0;
  let checksum = 0;

  const sourceIndex = lightIndex(input.source[0], input.source[1], input.source[2], size);
  light[sourceIndex] = 15;
  queue[tail] = sourceIndex;
  tail += 1;

  while (head < tail) {
    const current = queue[head];
    head += 1;
    const level = light[current];
    checksum += level;
    if (level <= 1) continue;

    const x = current % size;
    const y = Math.floor(current / (size * size));
    const z = Math.floor(current / size) % size;
    const nextLevel = level - 1;
    tail = enqueueLightNeighbor(input, light, queue, tail, x + 1, y, z, nextLevel);
    tail = enqueueLightNeighbor(input, light, queue, tail, x - 1, y, z, nextLevel);
    tail = enqueueLightNeighbor(input, light, queue, tail, x, y + 1, z, nextLevel);
    tail = enqueueLightNeighbor(input, light, queue, tail, x, y - 1, z, nextLevel);
    tail = enqueueLightNeighbor(input, light, queue, tail, x, y, z + 1, nextLevel);
    tail = enqueueLightNeighbor(input, light, queue, tail, x, y, z - 1, nextLevel);
  }

  return checksum + tail;
}

function enqueueLightNeighbor(input, light, queue, tail, x, y, z, level) {
  const size = input.size;
  if (x < 0 || x >= size || y < 0 || y >= size || z < 0 || z >= size) return tail;
  const index = lightIndex(x, y, z, size);
  if (!input.transparent[index] || light[index] >= level) return tail;
  light[index] = level;
  queue[tail] = index;
  return tail + 1;
}

function createGreedyMeshingInput() {
  const world = new World(24681357);
  const chunk = world.ensureChunk(0, 0);
  let section = null;
  let sy = 0;
  chunk.forEachAllocatedSection((candidateSection, candidateSy) => {
    if (!section && candidateSection.nonAirCount > 0) {
      section = candidateSection;
      sy = candidateSy;
    }
  });
  if (!section) {
    sy = Math.floor(CHUNK_SECTION_COUNT / 2);
    world.setBlock(0, sy * CHUNK_SECTION_SIZE, 0, BlockId.STONE);
    section = chunk.getSection(sy);
  }
  return {
    world,
    chunk,
    section,
    sy,
    options: {
      smoothLighting: false,
      fancyLeaves: false,
    },
    byteLength: MESH_SECTION_PAYLOAD_BYTES,
  };
}

function runGreedyMeshingJs(input) {
  const mesh = buildChunkSectionMesh(input.world, input.chunk, input.section, input.sy, input.options);
  return mesh.opaque.length + mesh.transparent.length + mesh.naiveVertices;
}

function createPathfindingInput() {
  const world = new World(24681357);
  preparePathfindingWorld(world);
  return {
    world,
    queries: Object.freeze([
      Object.freeze({
        from: Object.freeze([0.5, 21, 0.5]),
        to: Object.freeze([7.5, 21, 6.5]),
      }),
      Object.freeze({
        from: Object.freeze([7.5, 21, 0.5]),
        to: Object.freeze([0.5, 21, 6.5]),
      }),
    ]),
    byteLength: PATHFINDING_MAX_NODES,
  };
}

function runPathfindingJs(input) {
  let checksum = 0;
  for (const query of input.queries) {
    const path = input.world.findLocalNavigationPath(query.from, query.to) || [];
    checksum += path.length;
  }
  return checksum;
}

function preparePathfindingWorld(world) {
  world.ensureChunk(0, 0);
  for (let z = -1; z <= 8; z += 1) {
    for (let x = -1; x <= 8; x += 1) {
      world.setBlock(x, 20, z, BlockId.GRASS_BLOCK);
      world.setBlock(x, 21, z, BlockId.AIR);
      world.setBlock(x, 22, z, BlockId.AIR);
    }
  }

  for (let z = 0; z <= 6; z += 1) {
    if (z === 3) continue;
    world.setBlock(3, 21, z, BlockId.STONE);
    world.setBlock(3, 22, z, BlockId.STONE);
  }
}

function createCompressionInput() {
  const payload = createSaveBenchmarkPayload();
  return {
    payload,
    dirtySections: SAVE_BENCHMARK_SECTIONS,
    sectionPayloadBytes: SECTION_SAVE_PAYLOAD_BYTES,
    byteLength: payload.byteLength,
  };
}

function runCompressionJs(input) {
  const output = new Uint8Array(input.payload.length * 2);
  return rleCompress(input.payload, output).checksum;
}

function createDecompressionInput() {
  const payload = createSaveBenchmarkPayload();
  const compressed = new Uint8Array(payload.length * 2);
  const compressedLength = rleCompress(payload, compressed).length;
  return {
    compressed: compressed.slice(0, compressedLength),
    outputBytes: payload.byteLength,
    dirtySections: SAVE_BENCHMARK_SECTIONS,
    sectionPayloadBytes: SECTION_SAVE_PAYLOAD_BYTES,
    byteLength: compressedLength,
  };
}

function runDecompressionJs(input) {
  const output = new Uint8Array(input.outputBytes);
  return rleDecompress(input.compressed, output).checksum;
}

function createSaveBenchmarkPayload() {
  const payload = new Uint8Array(SAVE_BENCHMARK_BYTES);
  for (let section = 0; section < SAVE_BENCHMARK_SECTIONS; section += 1) {
    const sectionOffset = section * SECTION_SAVE_PAYLOAD_BYTES;
    for (let index = 0; index < SECTION_VOLUME; index += 1) {
      const column = index & (CHUNK_SIZE * CHUNK_SIZE - 1);
      const localY = index >> 8;
      const stone = localY < 6 || hash01(97531, section, column, localY, 0) > 0.78;
      payload[sectionOffset + index] = stone ? BlockId.STONE : BlockId.AIR;
      payload[sectionOffset + SECTION_VOLUME + index] = stone && localY === 5 ? 1 : 0;
    }

    const lightOffset = sectionOffset + SECTION_VOLUME * 2;
    for (let index = 0; index < LIGHT_NIBBLE_BYTES_PER_SECTION * 2; index += 1) {
      payload[lightOffset + index] = index % 11 === 0 ? 0xff : 0;
    }
  }
  return payload;
}

function rleCompress(input, output) {
  let write = 0;
  let checksum = 0;
  for (let read = 0; read < input.length;) {
    const value = input[read];
    let count = 1;
    while (read + count < input.length && input[read + count] === value && count < 255) {
      count += 1;
    }
    output[write] = count;
    output[write + 1] = value;
    write += 2;
    checksum += count * (value + 1);
    read += count;
  }
  return { length: write, checksum };
}

function rleDecompress(input, output) {
  let write = 0;
  let checksum = 0;
  for (let read = 0; read + 1 < input.length && write < output.length; read += 2) {
    const count = input[read];
    const value = input[read + 1];
    for (let index = 0; index < count && write < output.length; index += 1) {
      output[write] = value;
      write += 1;
    }
    checksum += count * (value + 1);
  }
  return { length: write, checksum };
}

const jsBenchmarkRunners = Object.freeze({
  noiseSampling: runNoiseSamplingJs,
  caveCarverMasks: runCaveCarverMasksJs,
  lightingPropagation: runLightingPropagationJs,
  greedyMeshing: runGreedyMeshingJs,
  pathfinding: runPathfindingJs,
  compression: runCompressionJs,
  decompression: runDecompressionJs,
});

function candidate(definition) {
  return Object.freeze({
    ...definition,
    input: Object.freeze({ ...definition.input }),
    boundary: Object.freeze({ ...definition.boundary }),
    memoryLayout: Object.freeze(cloneWasmMemoryLayout(definition.memoryLayout)),
    fallback: Object.freeze({ ...definition.fallback }),
  });
}

function wasmArray(name, type, elements, role) {
  const bytesPerElement = wasmBytesPerElement(type);
  const count = Math.max(0, Math.floor(Number(elements) || 0));
  return Object.freeze({
    name,
    type,
    role,
    elements: count,
    bytesPerElement,
    byteLength: count * bytesPerElement,
  });
}

function wasmFallback(fallbackComplexity, note) {
  return Object.freeze({
    javascript: true,
    runtimeRequirement: false,
    fallbackComplexity,
    note,
  });
}

function createWasmMemoryLayout({
  arrays = [],
  scratchBytes = 0,
  maximumMultiplier = 2,
} = {}) {
  const typedArrays = arrays.map((entry) => ({ ...entry }));
  const arrayBytes = typedArrays.reduce((total, entry) => total + (Number(entry.byteLength) || 0), 0);
  const requiredBytes = alignWasmBytes(arrayBytes + Math.max(0, Math.floor(Number(scratchBytes) || 0)));
  const initialPages = Math.max(1, Math.ceil(requiredBytes / WASM_PAGE_SIZE));
  const maximumPages = Math.max(initialPages, Math.ceil(initialPages * Math.max(1, Number(maximumMultiplier) || 1)));
  return {
    pageSizeBytes: WASM_PAGE_SIZE,
    initialPages,
    maximumPages,
    initialBytes: initialPages * WASM_PAGE_SIZE,
    maximumBytes: maximumPages * WASM_PAGE_SIZE,
    requiredBytes,
    scratchBytes: Math.max(0, Math.floor(Number(scratchBytes) || 0)),
    typedArrays,
    alignment: "4-byte aligned offsets; existing Uint8Array, Uint32Array, Int32Array, and Float32Array chunk data map directly into linear memory.",
    growthPolicy: "Memory growth is not part of acceptance unless startup and growth stalls are measured explicitly.",
  };
}

function cloneWasmMemoryLayout(layout = {}) {
  return {
    ...layout,
    typedArrays: Array.isArray(layout.typedArrays)
      ? layout.typedArrays.map((entry) => ({ ...entry }))
      : [],
  };
}

function wasmBytesPerElement(type) {
  switch (type) {
    case "Float32Array":
    case "Int32Array":
    case "Uint32Array":
      return 4;
    case "Uint16Array":
    case "Int16Array":
      return 2;
    case "Uint8Array":
    case "Int8Array":
    default:
      return 1;
  }
}

function alignWasmBytes(bytes, alignment = 4) {
  return Math.ceil(Math.max(0, Number(bytes) || 0) / alignment) * alignment;
}

function selectCandidates(candidateIds) {
  if (!candidateIds || candidateIds.length === 0) return WASM_CANDIDATE_BENCHMARKS;
  const ids = new Set(candidateIds);
  return WASM_CANDIDATE_BENCHMARKS.filter((entry) => ids.has(entry.id));
}

function decision(status, reason, {
  speedup = 0,
  effectiveSpeedup = speedup,
  boundary = null,
  memory = null,
  cost = null,
} = {}) {
  return {
    status,
    reason,
    speedup,
    effectiveSpeedup,
    boundary,
    memory,
    cost,
  };
}

function createWasmDecisionCost({ js, wasm, benchmark, memory }, {
  startupAmortizationIterations = DEFAULT_STARTUP_AMORTIZATION_ITERATIONS,
} = {}) {
  const jsRuntimeMs = Number(js?.runtimeMs ?? 0);
  const wasmRuntimeMs = Number(wasm?.runtimeMs ?? 0);
  const suppliedTransferCostMs = optionalFiniteNonNegative(wasm?.transferCostMs);
  const wasmTransferCostMs = suppliedTransferCostMs == null ? 0 : suppliedTransferCostMs;
  const wasmStartupCostMs = finiteNonNegative(wasm?.startupCostMs ?? wasm?.loadCostMs);
  const amortization = Math.max(1, Math.floor(Number(startupAmortizationIterations) || DEFAULT_STARTUP_AMORTIZATION_ITERATIONS));
  const wasmStartupAmortizedMs = wasmStartupCostMs / amortization;
  const wasmEffectiveRuntimeMs = wasmRuntimeMs + wasmTransferCostMs + wasmStartupAmortizedMs;
  const rawSpeedup = wasmRuntimeMs > 0 ? jsRuntimeMs / wasmRuntimeMs : 0;
  const effectiveSpeedup = wasmEffectiveRuntimeMs > 0 ? jsRuntimeMs / wasmEffectiveRuntimeMs : 0;
  const wasmTransferBytes = Number(wasm?.transferBytes ?? benchmark?.boundary?.payloadBytes ?? 0);
  const transferCostMeasured = wasmTransferBytes <= 0 ||
    wasm?.transferCostMeasured === true ||
    (wasm?.transferCostMeasured !== false && Object.prototype.hasOwnProperty.call(wasm ?? {}, "transferCostMs"));
  return {
    jsRuntimeMs,
    wasmRuntimeMs,
    wasmEffectiveRuntimeMs,
    wasmTransferCostMs,
    wasmStartupCostMs,
    wasmStartupAmortizedMs,
    startupAmortizationIterations: amortization,
    rawSpeedup,
    effectiveSpeedup,
    wasmTransferBytes,
    transferCostMeasured,
    wasmMemoryBytes: Number(wasm?.memoryBytes ?? 0),
    wasmMaximumBytes: Number(memory?.maximumBytes ?? benchmark?.memoryLayout?.maximumBytes ?? 0),
    fallbackComplexity: benchmark?.fallback?.fallbackComplexity ?? "unknown",
  };
}

function lightIndex(x, y, z, size = LIGHT_VOLUME_SIZE) {
  return y * size * size + z * size + x;
}

function hash01(seed, a, b, c, d) {
  let value = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  value ^= Math.imul(a + 0x632be5ab, 0xc2b2ae35);
  value ^= Math.imul(b + 0x85157af5, 0x27d4eb2f);
  value ^= Math.imul(c + 0x165667b1, 0x9e3779b1);
  value ^= Math.imul(d + 0xd3a2646c, 0x85ebca77);
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  return ((value >>> 0) & 0xffffff) / 0x1000000;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function checksumValue(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (ArrayBuffer.isView(value)) {
    let total = 0;
    for (let index = 0; index < value.length; index += 1) total += Number(value[index]) || 0;
    return total;
  }
  if (value && typeof value === "object") {
    if (typeof value.checksum === "number") return value.checksum;
    if (typeof value.value === "number") return value.value;
  }
  return 0;
}

function wasmMemoryBytes(loaded, prototype) {
  const explicit = Number(prototype?.memoryBytes?.(loaded));
  if (Number.isFinite(explicit) && explicit >= 0) return explicit;

  const memory = loaded?.memory || loaded?.instance?.exports?.memory || prototype?.memory;
  if (memory?.buffer?.byteLength) return memory.buffer.byteLength;
  return 0;
}

function measuredStartupCostMs(prototype, loaded, input, benchmark, fallback) {
  const explicit = typeof prototype?.startupCostMs === "function"
    ? prototype.startupCostMs(loaded, input, benchmark)
    : loaded?.startupCostMs ?? prototype?.startupCostMs;
  const value = optionalFiniteNonNegative(explicit);
  return value == null ? finiteNonNegative(fallback) : value;
}

function measuredTransferCostMs(prototype, loaded, input, benchmark, transferBytes) {
  const explicit = typeof prototype?.transferCostMs === "function"
    ? prototype.transferCostMs(input, benchmark)
    : typeof loaded?.transferCostMs === "function"
      ? loaded.transferCostMs(input, benchmark)
      : prototype?.transferCostMs ?? loaded?.transferCostMs;
  const value = optionalFiniteNonNegative(explicit);
  return {
    ms: value == null ? 0 : value,
    measured: transferBytes <= 0 || value != null,
  };
}

function normalizeIterationCount(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(1, Math.floor(number));
}

function normalizeWarmupCount(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.floor(number));
}

function defaultNow() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function defaultMemoryUsage() {
  return typeof process !== "undefined" ? process.memoryUsage?.().heapUsed ?? 0 : 0;
}

function formatRatio(value) {
  return `${Number(value).toFixed(2)}x`;
}

function finiteNonNegative(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, number);
}

function optionalFiniteNonNegative(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, number);
}
