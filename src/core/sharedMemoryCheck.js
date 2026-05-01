export const SHARED_MEMORY_FEASIBILITY_VERSION = 2;

export const SHARED_MEMORY_THRESHOLDS = Object.freeze({
  minMessageBytes: 256 * 1024,
  minWorkerPressure: 2,
  maxClonedBytes: 0,
  minMessageByteReductionShare: 0.35,
  maxSynchronizationOverheadMs: 0.5,
  maxSharedBufferBytes: 64 * 1024 * 1024,
});

export const SHARED_MEMORY_DEPLOYMENT_HEADERS = Object.freeze({
  crossOriginOpenerPolicy: "same-origin",
  crossOriginEmbedderPolicy: Object.freeze(["require-corp", "credentialless"]),
});

export const SHARED_MEMORY_PIPELINE_POLICY = Object.freeze({
  baseline: Object.freeze([
    "Transferable ArrayBuffer worker messages remain the baseline generation and meshing pipeline.",
    "SharedArrayBuffer can only be introduced as an optional path after measured worker message pressure remains a bottleneck.",
  ]),
  sharedOwnership: Object.freeze([
    "Shared buffers must have one explicit writer per region or queue slot.",
    "Atomics are limited to coarse worker queue state, ownership flags, and readiness signals.",
    "Per-block, per-voxel, per-face, per-vertex, and per-light-node Atomics are rejected.",
    "Workers may write only staging buffers; CPU-side world, save, light, and GPU resource state remain authoritative outside shared memory.",
    "Shared results must be world/version/job checked before adoption so stale workers cannot mutate current state.",
  ]),
  deployment: Object.freeze([
    "Browser deployment must provide cross-origin isolation.",
    "Required headers are Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp or credentialless.",
    "Runtime feature detection must verify SharedArrayBuffer, Atomics, and crossOriginIsolated before enabling the shared path.",
  ]),
  fallback: Object.freeze([
    "Unsupported browsers, missing isolation headers, failed worker initialization, or failed shared allocation keep the transferable-buffer path.",
    "Existing worker message telemetry remains active for both shared and transferable paths.",
    "Shutdown must release shared-buffer references so abandoned worlds, old chunks, and stale render resources can be collected.",
  ]),
});

export const SHARED_MEMORY_PROTOTYPE_CONTRACT = Object.freeze({
  requiredSafetyFields: Object.freeze([
    "singleWriterPerSlot",
    "atomicsForOwnership",
    "usesPerElementAtomics:false",
    "mainThreadOwnsWorldState",
    "versionedResults",
    "staleResultDiscard",
    "fallbackOnInitFailure",
    "shutdownReleasesBuffers",
    "maxSharedBufferBytes",
  ]),
  allowedSharedBufferRoles: Object.freeze([
    "generation-input",
    "generation-output",
    "mesh-input",
    "mesh-output",
    "queue-state",
    "scratch",
  ]),
  rejectedSharedBufferRoles: Object.freeze([
    "authoritative-world-state",
    "authoritative-save-record",
    "gpu-resource",
    "live-light-state",
  ]),
});

export function createSharedMemoryFeasibilityPlan({
  support = detectSharedMemorySupport(),
  deployment = validateSharedMemoryDeployment({ crossOriginIsolated: support.crossOriginIsolated }),
  thresholds = SHARED_MEMORY_THRESHOLDS,
} = {}) {
  return {
    version: SHARED_MEMORY_FEASIBILITY_VERSION,
    support,
    deployment,
    thresholds: { ...thresholds },
    requiredHeaders: SHARED_MEMORY_DEPLOYMENT_HEADERS,
    policy: SHARED_MEMORY_PIPELINE_POLICY,
    requiredMeasurements: Object.freeze([
      "generationWorker.transferredBytes",
      "generationWorker.returnedBytes",
      "generationWorker.clonedBytes",
      "generationWorker.discardedStaleBytes",
      "generationWorker.queued",
      "generationWorker.inFlight",
      "render.meshWorkerTransferredBytes",
      "render.meshWorkerReturnedBytes",
      "render.meshWorkerClonedBytes",
      "render.meshWorkerDiscardedStaleBytes",
      "render.meshQueue",
      "render.meshWorkerInFlight",
      "prototype.sharedMessageBytes",
      "prototype.synchronizationOverheadMs",
      "prototype.transferableFallbackSupported",
      "prototype.safety.singleWriterPerSlot",
      "prototype.safety.atomicsForOwnership",
      "prototype.safety.usesPerElementAtomics",
      "prototype.safety.mainThreadOwnsWorldState",
      "prototype.safety.versionedResults",
      "prototype.safety.staleResultDiscard",
      "prototype.safety.fallbackOnInitFailure",
      "prototype.safety.shutdownReleasesBuffers",
      "prototype.safety.maxSharedBufferBytes",
    ]),
    prototypeContract: SHARED_MEMORY_PROTOTYPE_CONTRACT,
  };
}

export function detectSharedMemorySupport(env = globalThis) {
  const hasSharedArrayBuffer = typeof env?.SharedArrayBuffer === "function";
  const hasAtomics = typeof env?.Atomics === "object" && env.Atomics !== null;
  const hasRequiredAtomics = hasAtomics &&
    typeof env.Atomics.load === "function" &&
    typeof env.Atomics.store === "function" &&
    typeof env.Atomics.add === "function" &&
    typeof env.Atomics.compareExchange === "function";
  const crossOriginIsolated = env?.crossOriginIsolated === true;
  const reasons = [];

  if (!hasSharedArrayBuffer) reasons.push("SharedArrayBuffer is unavailable.");
  if (!hasAtomics) reasons.push("Atomics is unavailable.");
  if (hasAtomics && !hasRequiredAtomics) reasons.push("Required Atomics operations are unavailable.");
  if (!crossOriginIsolated) reasons.push("Runtime is not cross-origin isolated.");

  return {
    supported: hasSharedArrayBuffer && hasRequiredAtomics && crossOriginIsolated,
    hasSharedArrayBuffer,
    hasAtomics,
    hasRequiredAtomics,
    crossOriginIsolated,
    reasons,
  };
}

export function validateSharedMemoryDeployment({
  headers = null,
  crossOriginIsolated = false,
} = {}) {
  const normalizedHeaders = normalizeHeaders(headers);
  const coop = normalizedHeaders.get("cross-origin-opener-policy") || "";
  const coep = normalizedHeaders.get("cross-origin-embedder-policy") || "";
  const hasCoop = coop.toLowerCase() === SHARED_MEMORY_DEPLOYMENT_HEADERS.crossOriginOpenerPolicy;
  const hasCoep = SHARED_MEMORY_DEPLOYMENT_HEADERS.crossOriginEmbedderPolicy.includes(coep.toLowerCase());
  const reasons = [];

  if (!crossOriginIsolated) {
    if (!hasCoop) reasons.push("Missing Cross-Origin-Opener-Policy: same-origin.");
    if (!hasCoep) reasons.push("Missing Cross-Origin-Embedder-Policy: require-corp or credentialless.");
  }

  return {
    ok: crossOriginIsolated || (hasCoop && hasCoep),
    crossOriginIsolated: crossOriginIsolated === true,
    headers: {
      crossOriginOpenerPolicy: coop,
      crossOriginEmbedderPolicy: coep,
    },
    hasCoop,
    hasCoep,
    reasons,
  };
}

export function analyzeWorkerTransferCosts(captureOrMetrics = {}, {
  thresholds = SHARED_MEMORY_THRESHOLDS,
} = {}) {
  const generation = workerCostGroup(captureOrMetrics, {
    transferredBytes: "generationWorker.transferredBytes",
    returnedBytes: "generationWorker.returnedBytes",
    clonedBytes: "generationWorker.clonedBytes",
    queued: "generationWorker.queued",
    inFlight: "generationWorker.inFlight",
    busyWorkers: "generationWorker.busyWorkers",
    staleResults: "generationWorker.staleResults",
    discardedStaleBytes: "generationWorker.discardedStaleBytes",
    failures: "generationWorker.failures",
    fallbackRuns: "generationWorker.fallbackRuns",
  });
  const meshing = workerCostGroup(captureOrMetrics, {
    transferredBytes: "render.meshWorkerTransferredBytes",
    returnedBytes: "render.meshWorkerReturnedBytes",
    clonedBytes: "render.meshWorkerClonedBytes",
    queued: "render.meshQueue",
    inFlight: "render.meshWorkerInFlight",
    busyWorkers: "render.meshWorkerBusyWorkers",
    staleResults: "render.meshWorkerStaleResults",
    discardedStaleBytes: "render.meshWorkerDiscardedStaleBytes",
    failures: "render.meshWorkerFailures",
    fallbackRuns: "render.meshWorkerFallbackRuns",
  });
  const totalMessageBytes = generation.messageBytes + meshing.messageBytes;
  const totalClonedBytes = generation.clonedBytes + meshing.clonedBytes;
  const totalWorkerPressure = generation.pressure + meshing.pressure;
  const hasClonedPayloads = totalClonedBytes > thresholds.maxClonedBytes;
  const messageByteBottleneck = totalMessageBytes >= thresholds.minMessageBytes;
  const workerPressureBottleneck = totalWorkerPressure >= thresholds.minWorkerPressure;

  return {
    generation,
    meshing,
    totalMessageBytes,
    totalClonedBytes,
    totalWorkerPressure,
    hasClonedPayloads,
    messageByteBottleneck,
    workerPressureBottleneck,
    sharedMemoryCandidate: !hasClonedPayloads && messageByteBottleneck && workerPressureBottleneck,
  };
}

export function evaluateSharedMemoryFeasibility({
  capture = null,
  metrics = null,
  support = detectSharedMemorySupport(),
  deployment = validateSharedMemoryDeployment({ crossOriginIsolated: support.crossOriginIsolated }),
  prototype = null,
  thresholds = SHARED_MEMORY_THRESHOLDS,
} = {}) {
  const costs = analyzeWorkerTransferCosts(capture ?? metrics ?? {}, { thresholds });

  if (costs.hasClonedPayloads) {
    return feasibilityDecision("rejected", "Large cloned worker payloads remain; fix transferable usage before considering shared memory.", {
      support,
      deployment,
      costs,
    });
  }

  if (!costs.sharedMemoryCandidate) {
    return feasibilityDecision("rejected", "Transferable worker messages are not a measured shared-memory bottleneck in this capture.", {
      support,
      deployment,
      costs,
    });
  }

  if (!support?.supported) {
    return feasibilityDecision("fallback", "Shared memory is unavailable; keep transferable-buffer worker messages.", {
      support,
      deployment,
      costs,
    });
  }

  if (!deployment?.ok) {
    return feasibilityDecision("fallback", "Shared memory deployment headers are missing; keep transferable-buffer worker messages.", {
      support,
      deployment,
      costs,
    });
  }

  if (!prototype) {
    return feasibilityDecision("deferred", "Worker message pressure is a candidate bottleneck, but no shared-memory prototype measurement was supplied.", {
      support,
      deployment,
      costs,
    });
  }

  const prototypeEvaluation = evaluateSharedMemoryPrototype(costs, prototype, thresholds);
  if (!prototypeEvaluation.accepted) {
    return feasibilityDecision("rejected", prototypeEvaluation.reason, {
      support,
      deployment,
      costs,
      prototype: prototypeEvaluation,
    });
  }

  return feasibilityDecision("accepted", "Shared-memory prototype reduces worker message pressure with valid deployment support and transferable fallback.", {
    support,
    deployment,
    costs,
    prototype: prototypeEvaluation,
  });
}

export function evaluateSharedMemoryPrototype(costs, prototype = {}, thresholds = SHARED_MEMORY_THRESHOLDS) {
  const baselineMessageBytes = requiredNumber(prototype.baselineMessageBytes ?? costs?.totalMessageBytes);
  const sharedMessageBytes = requiredNumber(prototype.sharedMessageBytes);
  const synchronizationOverheadMs = requiredNumber(prototype.synchronizationOverheadMs);
  const transferableFallbackSupported = prototype.transferableFallbackSupported !== false;
  const byteReduction = baselineMessageBytes - sharedMessageBytes;
  const byteReductionShare = share(byteReduction, baselineMessageBytes);
  const safety = validateSharedMemorySafetyContract(prototype, thresholds);

  if (!Number.isFinite(baselineMessageBytes) || baselineMessageBytes <= 0) {
    return rejectedPrototype("Prototype baseline message bytes are missing.", {
      baselineMessageBytes,
      sharedMessageBytes,
      byteReduction,
      byteReductionShare,
    });
  }

  if (!Number.isFinite(sharedMessageBytes) || sharedMessageBytes < 0) {
    return rejectedPrototype("Prototype shared message bytes are missing.", {
      baselineMessageBytes,
      sharedMessageBytes,
      byteReduction,
      byteReductionShare,
    });
  }

  if (byteReductionShare < thresholds.minMessageByteReductionShare) {
    return rejectedPrototype("Prototype does not reduce worker message bytes enough.", {
      baselineMessageBytes,
      sharedMessageBytes,
      byteReduction,
      byteReductionShare,
    });
  }

  if (!Number.isFinite(synchronizationOverheadMs) || synchronizationOverheadMs < 0) {
    return rejectedPrototype("Prototype synchronization overhead measurement is missing.", {
      baselineMessageBytes,
      sharedMessageBytes,
      byteReduction,
      byteReductionShare,
      synchronizationOverheadMs,
    });
  }

  if (synchronizationOverheadMs > thresholds.maxSynchronizationOverheadMs) {
    return rejectedPrototype("Prototype synchronization overhead is too high.", {
      baselineMessageBytes,
      sharedMessageBytes,
      byteReduction,
      byteReductionShare,
      synchronizationOverheadMs,
    });
  }

  if (!transferableFallbackSupported) {
    return rejectedPrototype("Prototype does not preserve the transferable-buffer fallback.", {
      baselineMessageBytes,
      sharedMessageBytes,
      byteReduction,
      byteReductionShare,
      synchronizationOverheadMs,
      safety,
    });
  }

  if (!safety.ok) {
    return rejectedPrototype(safety.reason, {
      baselineMessageBytes,
      sharedMessageBytes,
      byteReduction,
      byteReductionShare,
      synchronizationOverheadMs,
      transferableFallbackSupported,
      safety,
    });
  }

  return {
    accepted: true,
    reason: "Prototype passes shared-memory benefit thresholds.",
    baselineMessageBytes,
    sharedMessageBytes,
    byteReduction,
    byteReductionShare,
    synchronizationOverheadMs,
    transferableFallbackSupported,
    safety,
    maxSharedBufferBytes: safety.maxSharedBufferBytes,
    workerTimeReductionMs: numeric(prototype.workerTimeReductionMs),
    frameTimeReductionMs: numeric(prototype.frameTimeReductionMs),
  };
}

export function validateSharedMemorySafetyContract(prototype = {}, thresholds = SHARED_MEMORY_THRESHOLDS) {
  const safety = prototype.safety || {};
  const sharedBufferRoles = Array.isArray(safety.sharedBufferRoles)
    ? safety.sharedBufferRoles.map((role) => String(role))
    : [];
  const rejectedRoles = sharedBufferRoles.filter((role) => SHARED_MEMORY_PROTOTYPE_CONTRACT.rejectedSharedBufferRoles.includes(role));
  const unknownRoles = sharedBufferRoles.filter((role) => (
    !SHARED_MEMORY_PROTOTYPE_CONTRACT.allowedSharedBufferRoles.includes(role) &&
    !SHARED_MEMORY_PROTOTYPE_CONTRACT.rejectedSharedBufferRoles.includes(role)
  ));
  const maxSharedBufferBytes = requiredNumber(safety.maxSharedBufferBytes ?? prototype.maxSharedBufferBytes);
  const failures = [];

  if (safety.singleWriterPerSlot !== true) failures.push("singleWriterPerSlot must be true.");
  if (safety.atomicsForOwnership !== true) failures.push("atomicsForOwnership must be true.");
  if (safety.usesPerElementAtomics !== false) failures.push("usesPerElementAtomics must be false.");
  if (safety.mainThreadOwnsWorldState !== true) failures.push("mainThreadOwnsWorldState must be true.");
  if (safety.versionedResults !== true) failures.push("versionedResults must be true.");
  if (safety.staleResultDiscard !== true) failures.push("staleResultDiscard must be true.");
  if (safety.fallbackOnInitFailure !== true) failures.push("fallbackOnInitFailure must be true.");
  if (safety.shutdownReleasesBuffers !== true) failures.push("shutdownReleasesBuffers must be true.");
  if (!Number.isFinite(maxSharedBufferBytes) || maxSharedBufferBytes <= 0) {
    failures.push("maxSharedBufferBytes must be a positive finite bound.");
  } else if (maxSharedBufferBytes > thresholds.maxSharedBufferBytes) {
    failures.push(`maxSharedBufferBytes exceeds the ${thresholds.maxSharedBufferBytes} byte threshold.`);
  }
  if (rejectedRoles.length > 0) {
    failures.push(`Rejected shared-buffer roles: ${rejectedRoles.join(", ")}.`);
  }
  if (unknownRoles.length > 0) {
    failures.push(`Unknown shared-buffer roles: ${unknownRoles.join(", ")}.`);
  }

  return {
    ok: failures.length === 0,
    reason: failures.length === 0
      ? "Shared-memory safety contract is explicit and bounded."
      : `Shared-memory safety contract is incomplete: ${failures.join(" ")}`,
    failures,
    maxSharedBufferBytes: Number.isFinite(maxSharedBufferBytes) ? maxSharedBufferBytes : 0,
    sharedBufferRoles,
    singleWriterPerSlot: safety.singleWriterPerSlot === true,
    atomicsForOwnership: safety.atomicsForOwnership === true,
    usesPerElementAtomics: safety.usesPerElementAtomics === true,
    mainThreadOwnsWorldState: safety.mainThreadOwnsWorldState === true,
    versionedResults: safety.versionedResults === true,
    staleResultDiscard: safety.staleResultDiscard === true,
    fallbackOnInitFailure: safety.fallbackOnInitFailure === true,
    shutdownReleasesBuffers: safety.shutdownReleasesBuffers === true,
  };
}

export function summarizeSharedMemoryFeasibility(decision) {
  const costs = decision?.costs || {};
  const prototype = decision?.prototype || {};
  return {
    status: decision?.status || "deferred",
    reason: decision?.reason || "",
    supported: decision?.support?.supported === true,
    deploymentOk: decision?.deployment?.ok === true,
    sharedMemoryCandidate: costs.sharedMemoryCandidate === true,
    totalMessageBytes: numeric(costs.totalMessageBytes),
    totalClonedBytes: numeric(costs.totalClonedBytes),
    totalWorkerPressure: numeric(costs.totalWorkerPressure),
    generationMessageBytes: numeric(costs.generation?.messageBytes),
    meshMessageBytes: numeric(costs.meshing?.messageBytes),
    sharedMessageBytes: numeric(prototype.sharedMessageBytes),
    byteReductionShare: numeric(prototype.byteReductionShare),
    synchronizationOverheadMs: numeric(prototype.synchronizationOverheadMs),
    safetyOk: prototype.safety?.ok === true,
    maxSharedBufferBytes: numeric(prototype.maxSharedBufferBytes ?? prototype.safety?.maxSharedBufferBytes),
    shutdownReleasesBuffers: prototype.safety?.shutdownReleasesBuffers === true,
  };
}

function workerCostGroup(source, paths) {
  const transferredBytes = metricNumber(source, paths.transferredBytes);
  const returnedBytes = metricNumber(source, paths.returnedBytes);
  const clonedBytes = metricNumber(source, paths.clonedBytes);
  const queued = metricNumber(source, paths.queued);
  const inFlight = metricNumber(source, paths.inFlight);
  const busyWorkers = metricNumber(source, paths.busyWorkers);
  const staleResults = metricNumber(source, paths.staleResults);
  const discardedStaleBytes = metricNumber(source, paths.discardedStaleBytes);
  const failures = metricNumber(source, paths.failures);
  const fallbackRuns = metricNumber(source, paths.fallbackRuns);

  return {
    transferredBytes,
    returnedBytes,
    clonedBytes,
    messageBytes: transferredBytes + returnedBytes,
    queued,
    inFlight,
    busyWorkers,
    pressure: queued + inFlight + busyWorkers,
    staleResults,
    discardedStaleBytes,
    failures,
    fallbackRuns,
  };
}

function feasibilityDecision(status, reason, details = {}) {
  return {
    version: SHARED_MEMORY_FEASIBILITY_VERSION,
    status,
    reason,
    ...details,
  };
}

function rejectedPrototype(reason, details = {}) {
  return {
    accepted: false,
    reason,
    ...details,
  };
}

function normalizeHeaders(headers) {
  const normalized = new Map();
  if (!headers) return normalized;

  if (headers instanceof Map) {
    for (const [key, value] of headers) normalized.set(String(key).toLowerCase(), String(value).trim());
    return normalized;
  }

  if (typeof headers.entries === "function") {
    for (const [key, value] of headers.entries()) normalized.set(String(key).toLowerCase(), String(value).trim());
    return normalized;
  }

  for (const [key, value] of Object.entries(headers)) {
    normalized.set(String(key).toLowerCase(), String(value).trim());
  }
  return normalized;
}

function metricNumber(source, path) {
  const counters = source?.counters && typeof source.counters === "object"
    ? source.counters
    : source;
  return numeric(counterValue(counters, path));
}

function counterValue(metrics, path) {
  if (!metrics || typeof metrics !== "object") return undefined;
  if (Object.prototype.hasOwnProperty.call(metrics, path)) return metrics[path];

  let value = metrics;
  for (const part of path.split(".")) {
    if (value == null || typeof value !== "object") return undefined;
    value = value[part];
  }
  return value;
}

function numeric(value) {
  if (typeof value === "boolean") return value ? 1 : 0;
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function requiredNumber(value) {
  if (value == null || value === "") return Number.NaN;
  const number = Number(value);
  return Number.isFinite(number) ? number : Number.NaN;
}

function share(value, total) {
  const numerator = numeric(value);
  const denominator = numeric(total);
  if (denominator <= 0) return 0;
  return numerator / denominator;
}
