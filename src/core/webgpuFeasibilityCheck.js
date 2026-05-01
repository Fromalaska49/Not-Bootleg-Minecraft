export const WEBGPU_FEASIBILITY_VERSION = 1;

export const WEBGPU_FEASIBILITY_THRESHOLDS = Object.freeze({
  minBaselineCpuTimeMs: 2,
  minBaselineGpuTimeMs: 2,
  minBaselineUploadBytes: 128 * 1024,
  minBaselineUploadTimeMs: 1,
  minCpuReductionMs: 0.5,
  minCpuReductionShare: 0.12,
  minGpuReductionMs: 0.5,
  minGpuReductionShare: 0.12,
  minUploadReductionShare: 0.2,
  maxUploadRegressionShare: 0.1,
  maxMemoryRegressionShare: 0.35,
  maxStartupCostMs: 1000,
  maxShaderCompilationCostMs: 250,
});

export const WEBGPU_FEASIBILITY_POLICY = Object.freeze({
  baseline: Object.freeze([
    "The WebGL 2 renderer remains the baseline production path while WebGPU is evaluated.",
    "WebGPU must stay a separate prototype or optional backend until measured benefit, device-loss recovery, validation handling, and fallback behavior are proven.",
    "Unsupported browsers, insecure contexts, missing adapters, failed device creation, or failed validation keep the WebGL 2 path.",
  ]),
  deployment: Object.freeze([
    "WebGPU requires runtime feature detection through navigator.gpu and a secure context.",
    "A prototype must document supported browsers, deployment constraints, adapter selection, required features, and required limits.",
    "WebGPU support is limited availability and must not be treated as a universal browser baseline.",
  ]),
  ownership: Object.freeze([
    "The WebGPU backend owns GPUAdapter, GPUDevice, GPUQueue, buffers, textures, bind groups, pipelines, command encoders, render bundles, and canvas configuration.",
    "CPU-side world, save, gameplay, and WebGL renderer state remain authoritative outside the WebGPU backend.",
    "The WebGL 2 renderer owns its WebGL resources and remains recoverable independently of WebGPU device loss.",
  ]),
  deviceLossAndErrors: Object.freeze([
    "GPUDevice.lost must be observed and recovery or fallback must be explicit before production adoption.",
    "Validation errors and uncaptured errors must be captured during prototype development and exposed in feasibility output.",
    "A lost WebGPU device must not corrupt gameplay, dirty world data, or WebGL fallback resources.",
  ]),
  candidateWins: Object.freeze([
    "GPU-resident terrain or entity rendering may be evaluated when CPU submission, upload pressure, or GPU time remains high.",
    "Render bundles, large instance sets, particles, visibility experiments, and compute that keeps results on the GPU are acceptable candidates.",
    "Terrain generation, lighting, meshing, compression, or other compute paths are rejected when they require per-frame CPU readback.",
  ]),
});

export const WEBGPU_PROTOTYPE_CONTRACT = Object.freeze({
  acceptedCandidateTypes: Object.freeze([
    "gpu-resident-rendering",
    "render-bundles",
    "large-instance-sets",
    "particles",
    "visibility-experiments",
    "gpu-resident-compute",
  ]),
  rejectedCandidateTypes: Object.freeze([
    "terrain-generation-cpu-readback",
    "lighting-cpu-readback",
    "meshing-cpu-readback",
    "compression-cpu-readback",
    "per-frame-cpu-readback",
  ]),
  requiredFields: Object.freeze([
    "candidateTypes",
    "cpuTimeMs",
    "gpuTimeMs",
    "uploadBytes",
    "memoryBytes",
    "startupCostMs",
    "shaderCompilationCostMs",
    "deviceLossHandled",
    "validationErrorsHandled",
    "fallbackSupported",
    "separateBackend",
    "avoidsPerFrameCpuReadback",
  ]),
});

export function createWebGpuFeasibilityPlan({
  support = detectWebGpuSupport(),
  thresholds = WEBGPU_FEASIBILITY_THRESHOLDS,
} = {}) {
  return {
    version: WEBGPU_FEASIBILITY_VERSION,
    support,
    thresholds: { ...thresholds },
    policy: WEBGPU_FEASIBILITY_POLICY,
    prototypeContract: WEBGPU_PROTOTYPE_CONTRACT,
    requiredMeasurements: Object.freeze([
      "capabilities.webgpuAvailable",
      "capabilities.webgl2Available",
      "render.webgl2Enabled",
      "render.renderSubmissionTimeMs",
      "render.meshUploadTimeMs",
      "render.textureUploadTimeMs",
      "render.meshUploadBytes",
      "render.textureUploadBytes",
      "render.gpuTotalBytes",
      "render.gpuTerrainBufferBytes",
      "render.gpuDynamicBufferBytes",
      "render.gpuTextureBytes",
      "render.gpuFramebufferBytes",
      "render.gpuRenderTargetBytes",
      "prototype.candidateTypes",
      "prototype.cpuTimeMs",
      "prototype.gpuTimeMs",
      "prototype.uploadBytes",
      "prototype.memoryBytes",
      "prototype.startupCostMs",
      "prototype.shaderCompilationCostMs",
      "prototype.deviceLossHandled",
      "prototype.validationErrorsHandled",
      "prototype.fallbackSupported",
      "prototype.separateBackend",
      "prototype.avoidsPerFrameCpuReadback",
    ]),
  };
}

export function detectWebGpuSupport(env = globalThis) {
  const navigatorRef = env?.navigator ?? {};
  const gpu = navigatorRef.gpu ?? env?.gpu ?? null;
  const hasNavigatorGpu = Boolean(gpu);
  const hasRequestAdapter = typeof gpu?.requestAdapter === "function";
  const secureContext = env?.isSecureContext === true;
  const hasGpuCanvasContext = typeof env?.GPUCanvasContext === "function" ||
    env?.hasGpuCanvasContext === true;
  const reasons = [];

  if (!secureContext) reasons.push("WebGPU requires a secure context.");
  if (!hasNavigatorGpu) reasons.push("navigator.gpu is unavailable.");
  if (hasNavigatorGpu && !hasRequestAdapter) reasons.push("navigator.gpu.requestAdapter is unavailable.");

  return {
    supported: secureContext && hasNavigatorGpu && hasRequestAdapter,
    secureContext,
    hasNavigatorGpu,
    hasRequestAdapter,
    hasGpuCanvasContext,
    limitedAvailability: true,
    reasons,
  };
}

export function analyzeWebGpuBaseline(captureOrMetrics = {}, {
  thresholds = WEBGPU_FEASIBILITY_THRESHOLDS,
} = {}) {
  const webgl2Enabled = flag(captureOrMetrics, "render.webgl2Enabled") ||
    flag(captureOrMetrics, "capabilities.webgl2Available");
  const webgpuAvailable = flag(captureOrMetrics, "capabilities.webgpuAvailable");
  const renderSubmissionTimeMs = metricNumber(captureOrMetrics, "render.renderSubmissionTimeMs");
  const meshUploadTimeMs = Math.max(
    metricNumber(captureOrMetrics, "render.meshUploadTimeMs"),
    metricNumber(captureOrMetrics, "timing.meshUploadMs"),
  );
  const textureUploadTimeMs = metricNumber(captureOrMetrics, "render.textureUploadTimeMs");
  const uploadTimeMs = meshUploadTimeMs + textureUploadTimeMs;
  const cpuTimeMs = Math.max(
    metricNumber(captureOrMetrics, "render.webgl2CpuTimeMs"),
    metricNumber(captureOrMetrics, "timing.renderSubmissionMs"),
    renderSubmissionTimeMs + uploadTimeMs,
  );
  const gpuTimeMs = Math.max(
    metricNumber(captureOrMetrics, "render.webgl2GpuTimeMs"),
    metricNumber(captureOrMetrics, "render.gpuTimeMs"),
  );
  const uploadBytes = Math.max(
    metricNumber(captureOrMetrics, "render.webgl2UploadBytes"),
    metricNumber(captureOrMetrics, "render.meshUploadBytes") +
      metricNumber(captureOrMetrics, "render.textureUploadBytes"),
  );
  const memoryBytes = Math.max(
    metricNumber(captureOrMetrics, "render.gpuTotalBytes"),
    metricNumber(captureOrMetrics, "render.gpuTerrainBufferBytes") +
      metricNumber(captureOrMetrics, "render.gpuDynamicBufferBytes") +
      metricNumber(captureOrMetrics, "render.gpuTextureBytes") +
      metricNumber(captureOrMetrics, "render.gpuFramebufferBytes") +
      metricNumber(captureOrMetrics, "render.gpuRenderTargetBytes"),
  );
  const startupCostMs = Math.max(
    metricNumber(captureOrMetrics, "render.webgl2StartupCostMs"),
    metricNumber(captureOrMetrics, "render.startupCostMs"),
  );
  const shaderCompilationCostMs = Math.max(
    metricNumber(captureOrMetrics, "render.webgl2ShaderCompilationCostMs"),
    metricNumber(captureOrMetrics, "render.shaderCompilationCostMs"),
  );
  const drawCalls = metricNumber(captureOrMetrics, "render.drawCalls");
  const terrainDrawCalls = metricNumber(captureOrMetrics, "render.terrainDrawCalls");
  const particlesRendered = metricNumber(captureOrMetrics, "render.particlesRendered");
  const instanceCandidates = Math.max(
    metricNumber(captureOrMetrics, "render.instanceCandidateCount"),
    metricNumber(captureOrMetrics, "render.webgpuInstanceCandidateCount"),
  );

  const cpuBottleneck = cpuTimeMs >= thresholds.minBaselineCpuTimeMs;
  const gpuBottleneck = gpuTimeMs >= thresholds.minBaselineGpuTimeMs;
  const uploadBottleneck = uploadBytes >= thresholds.minBaselineUploadBytes ||
    uploadTimeMs >= thresholds.minBaselineUploadTimeMs;
  const instanceCandidate = instanceCandidates > 0 || particlesRendered >= 256;
  const webgpuCandidate = cpuBottleneck || gpuBottleneck || uploadBottleneck || instanceCandidate;

  return {
    supportHints: {
      webgpuAvailable,
      webgl2Enabled,
    },
    webgl2Enabled,
    renderSubmissionTimeMs,
    meshUploadTimeMs,
    textureUploadTimeMs,
    uploadTimeMs,
    cpuTimeMs,
    gpuTimeMs,
    uploadBytes,
    memoryBytes,
    startupCostMs,
    shaderCompilationCostMs,
    drawCalls,
    terrainDrawCalls,
    particlesRendered,
    instanceCandidates,
    cpuBottleneck,
    gpuBottleneck,
    uploadBottleneck,
    instanceCandidate,
    webgpuCandidate,
  };
}

export function evaluateWebGpuFeasibility({
  capture = null,
  metrics = null,
  support = detectWebGpuSupport(),
  prototype = null,
  thresholds = WEBGPU_FEASIBILITY_THRESHOLDS,
} = {}) {
  const baseline = analyzeWebGpuBaseline(capture ?? metrics ?? {}, { thresholds });

  if (!baseline.webgl2Enabled) {
    return feasibilityDecision("rejected", "WebGPU must be compared against an active WebGL 2 baseline before adoption.", {
      support,
      baseline,
    });
  }

  if (!baseline.webgpuCandidate) {
    return feasibilityDecision("rejected", "WebGL 2 rendering is not a measured WebGPU candidate bottleneck in this capture.", {
      support,
      baseline,
    });
  }

  if (!support?.supported) {
    return feasibilityDecision("fallback", "WebGPU is unavailable or not deployable; keep the WebGL 2 renderer.", {
      support,
      baseline,
    });
  }

  if (!prototype) {
    return feasibilityDecision("deferred", "WebGPU is a candidate, but no separate prototype measurement was supplied.", {
      support,
      baseline,
    });
  }

  const prototypeEvaluation = evaluateWebGpuPrototype(baseline, prototype, thresholds);
  if (!prototypeEvaluation.accepted) {
    return feasibilityDecision("rejected", prototypeEvaluation.reason, {
      support,
      baseline,
      prototype: prototypeEvaluation,
    });
  }

  return feasibilityDecision("accepted", "WebGPU prototype shows measured benefit with explicit device-loss handling and WebGL fallback.", {
    support,
    baseline,
    prototype: prototypeEvaluation,
  });
}

export function evaluateWebGpuPrototype(baseline = {}, prototype = {}, thresholds = WEBGPU_FEASIBILITY_THRESHOLDS) {
  const cpuTimeMs = requiredNumber(prototype.cpuTimeMs);
  const gpuTimeMs = requiredNumber(prototype.gpuTimeMs);
  const uploadBytes = requiredNumber(prototype.uploadBytes);
  const memoryBytes = requiredNumber(prototype.memoryBytes);
  const startupCostMs = requiredNumber(prototype.startupCostMs);
  const shaderCompilationCostMs = requiredNumber(prototype.shaderCompilationCostMs);
  const deviceLossHandled = prototype.deviceLossHandled === true;
  const validationErrorsHandled = prototype.validationErrorsHandled === true;
  const fallbackSupported = prototype.fallbackSupported === true || prototype.webgl2FallbackSupported === true;
  const separateBackend = prototype.separateBackend === true;
  const avoidsPerFrameCpuReadback = prototype.avoidsPerFrameCpuReadback === true;
  const candidateValidation = validateWebGpuPrototypeCandidates(prototype);
  const baselineCpuTimeMs = numeric(baseline.cpuTimeMs);
  const baselineGpuTimeMs = numeric(baseline.gpuTimeMs);
  const baselineUploadBytes = numeric(baseline.uploadBytes);
  const baselineMemoryBytes = numeric(baseline.memoryBytes);
  const cpuReductionMs = baselineCpuTimeMs - cpuTimeMs;
  const gpuReductionMs = baselineGpuTimeMs - gpuTimeMs;
  const uploadReductionBytes = baselineUploadBytes - uploadBytes;
  const memoryIncreaseBytes = memoryBytes - baselineMemoryBytes;
  const cpuReductionShare = share(cpuReductionMs, baselineCpuTimeMs);
  const gpuReductionShare = share(gpuReductionMs, baselineGpuTimeMs);
  const uploadReductionShare = share(uploadReductionBytes, baselineUploadBytes);
  const uploadRegressionShare = share(Math.max(0, -uploadReductionBytes), baselineUploadBytes);
  const memoryRegressionShare = share(Math.max(0, memoryIncreaseBytes), baselineMemoryBytes);
  const cpuPass = cpuReductionMs >= thresholds.minCpuReductionMs &&
    cpuReductionShare >= thresholds.minCpuReductionShare;
  const gpuPass = baselineGpuTimeMs > 0 &&
    gpuReductionMs >= thresholds.minGpuReductionMs &&
    gpuReductionShare >= thresholds.minGpuReductionShare;
  const uploadPass = baselineUploadBytes > 0 &&
    uploadReductionShare >= thresholds.minUploadReductionShare;

  if (baselineCpuTimeMs <= 0) {
    return rejectedPrototype("Baseline WebGL 2 CPU time is missing.", {
      baselineCpuTimeMs,
      cpuReductionMs,
      gpuReductionMs,
      uploadReductionBytes,
    });
  }
  if (baselineGpuTimeMs <= 0) {
    return rejectedPrototype("Baseline WebGL 2 GPU time is missing.", {
      baselineGpuTimeMs,
      cpuReductionMs,
      gpuReductionMs,
      uploadReductionBytes,
    });
  }
  if (baselineMemoryBytes <= 0) {
    return rejectedPrototype("Baseline WebGL 2 memory bytes are missing.", {
      baselineMemoryBytes,
      cpuReductionMs,
      gpuReductionMs,
      uploadReductionBytes,
    });
  }
  if (!Number.isFinite(cpuTimeMs) || cpuTimeMs < 0) {
    return rejectedPrototype("Prototype CPU time is missing.", { cpuReductionMs, gpuReductionMs, uploadReductionBytes });
  }
  if (!Number.isFinite(gpuTimeMs) || gpuTimeMs < 0) {
    return rejectedPrototype("Prototype GPU time is missing.", { cpuReductionMs, gpuReductionMs, uploadReductionBytes });
  }
  if (!Number.isFinite(uploadBytes) || uploadBytes < 0) {
    return rejectedPrototype("Prototype upload bytes are missing.", { cpuReductionMs, gpuReductionMs, uploadReductionBytes });
  }
  if (!Number.isFinite(memoryBytes) || memoryBytes <= 0) {
    return rejectedPrototype("Prototype memory bytes are missing.", { cpuReductionMs, gpuReductionMs, uploadReductionBytes });
  }
  if (!Number.isFinite(startupCostMs) || startupCostMs < 0) {
    return rejectedPrototype("Prototype startup cost is missing.", { cpuReductionMs, gpuReductionMs, uploadReductionBytes });
  }
  if (!Number.isFinite(shaderCompilationCostMs) || shaderCompilationCostMs < 0) {
    return rejectedPrototype("Prototype shader compilation cost is missing.", { cpuReductionMs, gpuReductionMs, uploadReductionBytes });
  }
  if (startupCostMs > thresholds.maxStartupCostMs) {
    return rejectedPrototype("Prototype startup cost is too high.", { startupCostMs });
  }
  if (shaderCompilationCostMs > thresholds.maxShaderCompilationCostMs) {
    return rejectedPrototype("Prototype shader compilation cost is too high.", { shaderCompilationCostMs });
  }
  if (!deviceLossHandled) {
    return rejectedPrototype("Prototype does not explicitly handle WebGPU device loss.", { deviceLossHandled });
  }
  if (!validationErrorsHandled) {
    return rejectedPrototype("Prototype does not explicitly handle WebGPU validation errors.", { validationErrorsHandled });
  }
  if (!fallbackSupported) {
    return rejectedPrototype("Prototype does not preserve the WebGL 2 fallback.", { fallbackSupported });
  }
  if (!separateBackend) {
    return rejectedPrototype("Prototype is not documented as a separate backend/prototype path.", { separateBackend });
  }
  if (!avoidsPerFrameCpuReadback) {
    return rejectedPrototype("Prototype includes or fails to reject per-frame CPU readback.", { avoidsPerFrameCpuReadback });
  }
  if (!candidateValidation.ok) {
    return rejectedPrototype(candidateValidation.reason, { candidateValidation });
  }
  if (uploadRegressionShare > thresholds.maxUploadRegressionShare) {
    return rejectedPrototype("Prototype upload bytes regress too much.", { uploadRegressionShare });
  }
  if (memoryRegressionShare > thresholds.maxMemoryRegressionShare) {
    return rejectedPrototype("Prototype memory usage regresses too much.", { memoryRegressionShare });
  }
  if (!cpuPass && !gpuPass && !uploadPass) {
    return rejectedPrototype("Prototype does not improve CPU time, GPU time, or upload bytes enough.", {
      cpuReductionMs,
      cpuReductionShare,
      gpuReductionMs,
      gpuReductionShare,
      uploadReductionBytes,
      uploadReductionShare,
    });
  }

  return {
    accepted: true,
    reason: "Prototype passes WebGPU benefit and safety thresholds.",
    cpuTimeMs,
    gpuTimeMs,
    uploadBytes,
    memoryBytes,
    startupCostMs,
    shaderCompilationCostMs,
    cpuReductionMs,
    cpuReductionShare,
    gpuReductionMs,
    gpuReductionShare,
    uploadReductionBytes,
    uploadReductionShare,
    memoryIncreaseBytes,
    memoryRegressionShare,
    deviceLossHandled,
    validationErrorsHandled,
    fallbackSupported,
    separateBackend,
    avoidsPerFrameCpuReadback,
    candidateValidation,
  };
}

export function validateWebGpuPrototypeCandidates(prototype = {}) {
  const candidateTypes = Array.isArray(prototype.candidateTypes)
    ? prototype.candidateTypes.map((type) => String(type))
    : [];
  const rejected = candidateTypes.filter((type) => WEBGPU_PROTOTYPE_CONTRACT.rejectedCandidateTypes.includes(type));
  const unknown = candidateTypes.filter((type) => (
    !WEBGPU_PROTOTYPE_CONTRACT.acceptedCandidateTypes.includes(type) &&
    !WEBGPU_PROTOTYPE_CONTRACT.rejectedCandidateTypes.includes(type)
  ));
  const accepted = candidateTypes.filter((type) => WEBGPU_PROTOTYPE_CONTRACT.acceptedCandidateTypes.includes(type));
  const failures = [];

  if (candidateTypes.length === 0) failures.push("candidateTypes must name at least one WebGPU-only win.");
  if (accepted.length === 0) failures.push("candidateTypes must include an accepted WebGPU-only win.");
  if (rejected.length > 0) failures.push(`Rejected WebGPU candidate types: ${rejected.join(", ")}.`);
  if (unknown.length > 0) failures.push(`Unknown WebGPU candidate types: ${unknown.join(", ")}.`);

  return {
    ok: failures.length === 0,
    reason: failures.length === 0
      ? "WebGPU candidate types are explicit and avoid CPU-readback paths."
      : `WebGPU candidate contract is incomplete: ${failures.join(" ")}`,
    candidateTypes,
    accepted,
    rejected,
    unknown,
    failures,
  };
}

export function summarizeWebGpuFeasibility(decision) {
  const baseline = decision?.baseline || {};
  const prototype = decision?.prototype || {};
  return {
    status: decision?.status || "deferred",
    reason: decision?.reason || "",
    supported: decision?.support?.supported === true,
    secureContext: decision?.support?.secureContext === true,
    webgl2Enabled: baseline.webgl2Enabled === true,
    webgpuCandidate: baseline.webgpuCandidate === true,
    baselineCpuTimeMs: numeric(baseline.cpuTimeMs),
    baselineGpuTimeMs: numeric(baseline.gpuTimeMs),
    baselineUploadBytes: numeric(baseline.uploadBytes),
    baselineMemoryBytes: numeric(baseline.memoryBytes),
    cpuReductionMs: numeric(prototype.cpuReductionMs),
    gpuReductionMs: numeric(prototype.gpuReductionMs),
    uploadReductionBytes: numeric(prototype.uploadReductionBytes),
    memoryRegressionShare: numeric(prototype.memoryRegressionShare),
    deviceLossHandled: prototype.deviceLossHandled === true,
    validationErrorsHandled: prototype.validationErrorsHandled === true,
    fallbackSupported: prototype.fallbackSupported === true,
    separateBackend: prototype.separateBackend === true,
    avoidsPerFrameCpuReadback: prototype.avoidsPerFrameCpuReadback === true,
  };
}

function feasibilityDecision(status, reason, details = {}) {
  return {
    version: WEBGPU_FEASIBILITY_VERSION,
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

function metricNumber(source, path, fallback = 0) {
  const counters = source?.counters && typeof source.counters === "object"
    ? source.counters
    : source;
  return numeric(counterValue(counters, path), fallback);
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

function flag(source, path) {
  return metricNumber(source, path) > 0;
}

function numeric(value, fallback = 0) {
  if (typeof value === "boolean") return value ? 1 : 0;
  const number = Number(value ?? fallback);
  return Number.isFinite(number) ? number : fallback;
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
