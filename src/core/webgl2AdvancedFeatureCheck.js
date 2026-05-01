export const WEBGL2_ADVANCED_FEATURE_EVALUATION_VERSION = 1;

export const WEBGL2_ADVANCED_FEATURE_THRESHOLDS = Object.freeze({
  minUniformUpdates: 32,
  minUniformUpdateTimeMs: 0.25,
  minUniformUpdateShare: 0.1,
  minUniformReductionMs: 0.1,
  minUniformReductionShare: 0.2,
  minRenderSubmissionReductionMs: 0.2,
  minRenderSubmissionReductionShare: 0.08,
  minSamplerStateVariants: 2,
  minSamplerStateChanges: 2,
  minSamplerReductionMs: 0.05,
  minSamplerReductionShare: 0.2,
  minAtlasRebuilds: 1,
  minTextureUploadEvents: 2,
  minTextureUploadTimeMs: 1,
  minTextureCoordinateComplexityScore: 1,
  minTextureArrayUploadReductionMs: 0.5,
  minTextureArrayUploadReductionShare: 0.2,
});

export const WEBGL2_ADVANCED_FEATURE_POLICY = Object.freeze({
  baseline: Object.freeze([
    "The WebGL 1-compatible terrain atlas and per-draw uniforms remain the baseline renderer path.",
    "WebGL 2-only UBO, sampler-object, and texture-array paths must remain optional and feature-gated.",
    "A capability being available is not enough to accept a path; measured overhead or a compatibility need must be present.",
  ]),
  uniformBufferObjects: Object.freeze([
    "UBOs are candidates only when uniform update count or uniform update time is a measured render-submission cost.",
    "Accepted UBO prototypes must reduce uniform or render-submission time and keep the WebGL 1 uniform fallback.",
  ]),
  samplerObjects: Object.freeze([
    "Sampler objects are candidates only when texture sampling state varies by material.",
    "A single terrain atlas with one nearest-clamp sampling state should not add sampler-object complexity.",
  ]),
  textureArrays: Object.freeze([
    "Texture arrays are candidates only when atlas rebuild pressure, texture upload pressure, or texture-coordinate complexity is measured.",
    "The simple 2D atlas remains preferred while atlas rebuild counts and texture upload cost are low.",
  ]),
});

export function createWebGl2AdvancedFeaturePlan({
  thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS,
} = {}) {
  return {
    version: WEBGL2_ADVANCED_FEATURE_EVALUATION_VERSION,
    thresholds: { ...thresholds },
    policy: WEBGL2_ADVANCED_FEATURE_POLICY,
    requiredMeasurements: Object.freeze([
      "render.webgl2Enabled",
      "render.webglUniformBufferObjectSupported",
      "render.webglSamplerObjectSupported",
      "render.webglTextureArraySupported",
      "render.webglUniformUpdates",
      "render.webglUniformUpdateTimeMs",
      "render.renderSubmissionTimeMs",
      "render.materialBatchCount",
      "render.textureSwitches",
      "render.textureSamplerStateVariants",
      "render.textureSamplerStateChanges",
      "render.atlasRebuildCount",
      "render.textureUploadEvents",
      "render.textureUploadTimeMs",
      "render.textureUploadBytes",
      "render.textureStorageAllocations",
      "render.textureImageAllocations",
      "render.textureSubImageUploads",
      "prototype.uniformBufferObjects.uniformUpdateTimeMs",
      "prototype.uniformBufferObjects.renderSubmissionTimeMs",
      "prototype.uniformBufferObjects.fallbackSupported",
      "prototype.samplerObjects.samplerStateUpdateTimeMs",
      "prototype.samplerObjects.renderSubmissionTimeMs",
      "prototype.samplerObjects.fallbackSupported",
      "prototype.textureArrays.textureUploadTimeMs",
      "prototype.textureArrays.atlasRebuildCount",
      "prototype.textureArrays.fallbackSupported",
    ]),
  };
}

export function analyzeWebGl2AdvancedFeatureCosts(captureOrMetrics = {}, {
  thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS,
} = {}) {
  const webgl2Enabled = flag(captureOrMetrics, "render.webgl2Enabled");
  const support = {
    webgl2: webgl2Enabled,
    uniformBufferObjects: flag(captureOrMetrics, "render.webglUniformBufferObjectSupported"),
    samplerObjects: flag(captureOrMetrics, "render.webglSamplerObjectSupported"),
    textureArrays: flag(captureOrMetrics, "render.webglTextureArraySupported"),
  };
  const renderSubmissionTimeMs = metricNumber(captureOrMetrics, "render.renderSubmissionTimeMs");
  const uniformUpdateTimeMs = metricNumber(captureOrMetrics, "render.webglUniformUpdateTimeMs");
  const uniformUpdates = metricNumber(captureOrMetrics, "render.webglUniformUpdates");
  const textureSwitches = metricNumber(captureOrMetrics, "render.textureSwitches");
  const materialBatchCount = metricNumber(captureOrMetrics, "render.materialBatchCount");
  const samplerStateVariants = Math.max(
    1,
    metricNumber(captureOrMetrics, "render.textureSamplerStateVariants", 1),
  );
  const samplerStateChanges = metricNumber(captureOrMetrics, "render.textureSamplerStateChanges");
  const samplerStateUpdateTimeMs = metricNumber(captureOrMetrics, "render.textureSamplerStateUpdateTimeMs");
  const atlasRebuildCount = metricNumber(captureOrMetrics, "render.atlasRebuildCount");
  const textureUploadEvents = metricNumber(captureOrMetrics, "render.textureUploadEvents");
  const textureUploadTimeMs = metricNumber(captureOrMetrics, "render.textureUploadTimeMs");
  const textureUploadBytes = metricNumber(captureOrMetrics, "render.textureUploadBytes");
  const textureCoordinateComplexityScore = metricNumber(
    captureOrMetrics,
    "render.textureCoordinateComplexityScore",
  );

  const uniformShare = share(uniformUpdateTimeMs, renderSubmissionTimeMs);
  const uniformCandidate = support.uniformBufferObjects && (
    uniformUpdates >= thresholds.minUniformUpdates ||
    uniformUpdateTimeMs >= thresholds.minUniformUpdateTimeMs ||
    uniformShare >= thresholds.minUniformUpdateShare
  );
  const samplerCandidate = support.samplerObjects && (
    samplerStateVariants >= thresholds.minSamplerStateVariants ||
    samplerStateChanges >= thresholds.minSamplerStateChanges
  );
  const textureArrayCandidate = support.textureArrays && (
    atlasRebuildCount >= thresholds.minAtlasRebuilds ||
    (
      textureUploadEvents >= thresholds.minTextureUploadEvents &&
      textureUploadTimeMs >= thresholds.minTextureUploadTimeMs
    ) ||
    textureCoordinateComplexityScore >= thresholds.minTextureCoordinateComplexityScore
  );

  return {
    support,
    uniforms: {
      uniformUpdates,
      uniformUpdateTimeMs,
      renderSubmissionTimeMs,
      uniformShare,
      materialBatchCount,
      candidate: uniformCandidate,
    },
    samplers: {
      textureSwitches,
      materialBatchCount,
      samplerStateVariants,
      samplerStateChanges,
      samplerStateUpdateTimeMs,
      candidate: samplerCandidate,
    },
    textureArrays: {
      atlasRebuildCount,
      textureUploadEvents,
      textureUploadTimeMs,
      textureUploadBytes,
      textureCoordinateComplexityScore,
      candidate: textureArrayCandidate,
    },
  };
}

export function evaluateWebGl2AdvancedFeatures({
  capture = null,
  metrics = null,
  prototypes = {},
  thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS,
} = {}) {
  const costs = analyzeWebGl2AdvancedFeatureCosts(capture ?? metrics ?? {}, { thresholds });
  const decisions = {
    uniformBufferObjects: evaluateUniformBufferObjects(costs, prototypes.uniformBufferObjects, thresholds),
    samplerObjects: evaluateSamplerObjects(costs, prototypes.samplerObjects, thresholds),
    textureArrays: evaluateTextureArrays(costs, prototypes.textureArrays, thresholds),
  };

  return {
    version: WEBGL2_ADVANCED_FEATURE_EVALUATION_VERSION,
    costs,
    decisions,
  };
}

export function summarizeWebGl2AdvancedFeatureEvaluation(evaluation) {
  const decisions = evaluation?.decisions ?? {};
  return Object.entries(decisions).map(([id, decision]) => ({
    id,
    status: decision?.status ?? "deferred",
    reason: decision?.reason ?? "",
    supported: decision?.supported === true,
    candidate: decision?.candidate === true,
    prototypeAccepted: decision?.prototype?.accepted === true,
  }));
}

export function evaluateUniformBufferObjects(costs, prototype = null, thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS) {
  const supported = costs.support.webgl2 && costs.support.uniformBufferObjects;
  const candidate = costs.uniforms.candidate;

  if (!supported) {
    return featureDecision("fallback", "UBOs are unavailable; keep the existing uniform calls.", {
      supported,
      candidate: false,
    });
  }

  if (!candidate) {
    return featureDecision("rejected", "Uniform updates are not a measured render-submission bottleneck.", {
      supported,
      candidate,
    });
  }

  if (!prototype) {
    return featureDecision("deferred", "UBOs are a candidate, but no prototype measurement was supplied.", {
      supported,
      candidate,
    });
  }

  const prototypeEvaluation = evaluateUniformPrototype(costs.uniforms, prototype, thresholds);
  if (!prototypeEvaluation.accepted) {
    return featureDecision("rejected", prototypeEvaluation.reason, {
      supported,
      candidate,
      prototype: prototypeEvaluation,
    });
  }

  return featureDecision("accepted", "UBO prototype lowers measured uniform or render-submission overhead while preserving fallback.", {
    supported,
    candidate,
    prototype: prototypeEvaluation,
  });
}

export function evaluateSamplerObjects(costs, prototype = null, thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS) {
  const supported = costs.support.webgl2 && costs.support.samplerObjects;
  const candidate = costs.samplers.candidate;

  if (!supported) {
    return featureDecision("fallback", "Sampler objects are unavailable; keep texture-owned sampler state.", {
      supported,
      candidate: false,
    });
  }

  if (!candidate) {
    return featureDecision("rejected", "Texture sampling state does not vary by material in the current atlas path.", {
      supported,
      candidate,
    });
  }

  if (!prototype) {
    return featureDecision("deferred", "Sampler objects are a candidate, but no prototype measurement was supplied.", {
      supported,
      candidate,
    });
  }

  const prototypeEvaluation = evaluateSamplerPrototype(costs.samplers, prototype, thresholds);
  if (!prototypeEvaluation.accepted) {
    return featureDecision("rejected", prototypeEvaluation.reason, {
      supported,
      candidate,
      prototype: prototypeEvaluation,
    });
  }

  return featureDecision("accepted", "Sampler-object prototype lowers measured sampler/render-submission overhead while preserving fallback.", {
    supported,
    candidate,
    prototype: prototypeEvaluation,
  });
}

export function evaluateTextureArrays(costs, prototype = null, thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS) {
  const supported = costs.support.webgl2 && costs.support.textureArrays;
  const candidate = costs.textureArrays.candidate;

  if (!supported) {
    return featureDecision("fallback", "Texture arrays are unavailable; keep the 2D atlas.", {
      supported,
      candidate: false,
    });
  }

  if (!candidate) {
    return featureDecision("rejected", "Atlas rebuild, texture upload, and texture-coordinate costs do not justify texture arrays.", {
      supported,
      candidate,
    });
  }

  if (!prototype) {
    return featureDecision("deferred", "Texture arrays are a candidate, but no prototype measurement was supplied.", {
      supported,
      candidate,
    });
  }

  const prototypeEvaluation = evaluateTextureArrayPrototype(costs.textureArrays, prototype, thresholds);
  if (!prototypeEvaluation.accepted) {
    return featureDecision("rejected", prototypeEvaluation.reason, {
      supported,
      candidate,
      prototype: prototypeEvaluation,
    });
  }

  return featureDecision("accepted", "Texture-array prototype lowers measured atlas/upload pressure while preserving fallback.", {
    supported,
    candidate,
    prototype: prototypeEvaluation,
  });
}

export function evaluateUniformPrototype(uniforms, prototype = {}, thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS) {
  const uniformUpdateTimeMs = requiredNumber(prototype.uniformUpdateTimeMs);
  const renderSubmissionTimeMs = optionalNumber(prototype.renderSubmissionTimeMs);
  const fallbackSupported = prototype.fallbackSupported !== false;
  const uniformReductionMs = uniforms.uniformUpdateTimeMs - uniformUpdateTimeMs;
  const uniformReductionShare = share(uniformReductionMs, uniforms.uniformUpdateTimeMs);
  const submissionReductionMs = uniforms.renderSubmissionTimeMs - renderSubmissionTimeMs;
  const submissionReductionShare = share(submissionReductionMs, uniforms.renderSubmissionTimeMs);
  const uniformPass = uniformReductionMs >= thresholds.minUniformReductionMs &&
    uniformReductionShare >= thresholds.minUniformReductionShare;
  const submissionPass = Number.isFinite(renderSubmissionTimeMs) &&
    submissionReductionMs >= thresholds.minRenderSubmissionReductionMs &&
    submissionReductionShare >= thresholds.minRenderSubmissionReductionShare;

  if (!fallbackSupported) {
    return rejectedPrototype("Prototype does not preserve the existing uniform fallback.", {
      uniformReductionMs,
      uniformReductionShare,
      submissionReductionMs,
      submissionReductionShare,
    });
  }
  if (!Number.isFinite(uniformUpdateTimeMs) || uniformUpdateTimeMs < 0) {
    return rejectedPrototype("Prototype uniform update time is missing.", {
      uniformReductionMs,
      uniformReductionShare,
      submissionReductionMs,
      submissionReductionShare,
    });
  }
  if (!uniformPass && !submissionPass) {
    return rejectedPrototype("Prototype does not lower uniform or render-submission overhead enough.", {
      uniformReductionMs,
      uniformReductionShare,
      submissionReductionMs,
      submissionReductionShare,
    });
  }

  return acceptedPrototype({
    uniformReductionMs,
    uniformReductionShare,
    submissionReductionMs,
    submissionReductionShare,
  });
}

export function evaluateSamplerPrototype(samplers, prototype = {}, thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS) {
  const samplerStateUpdateTimeMs = requiredNumber(prototype.samplerStateUpdateTimeMs);
  const renderSubmissionTimeMs = optionalNumber(prototype.renderSubmissionTimeMs);
  const fallbackSupported = prototype.fallbackSupported !== false;
  const samplerReductionMs = samplers.samplerStateUpdateTimeMs - samplerStateUpdateTimeMs;
  const samplerReductionShare = share(samplerReductionMs, samplers.samplerStateUpdateTimeMs);
  const baselineRenderSubmissionTimeMs = optionalNumber(prototype.baselineRenderSubmissionTimeMs);
  const submissionReductionMs = baselineRenderSubmissionTimeMs - renderSubmissionTimeMs;
  const submissionReductionShare = share(submissionReductionMs, baselineRenderSubmissionTimeMs);
  const samplerPass = Number.isFinite(samplerStateUpdateTimeMs) &&
    samplerReductionMs >= thresholds.minSamplerReductionMs &&
    samplerReductionShare >= thresholds.minSamplerReductionShare;
  const compatibilityReason = typeof prototype.compatibilityReason === "string" &&
    prototype.compatibilityReason.trim().length > 0;

  if (!fallbackSupported) {
    return rejectedPrototype("Prototype does not preserve texture-owned sampler-state fallback.", {
      samplerReductionMs,
      samplerReductionShare,
      submissionReductionMs,
      submissionReductionShare,
    });
  }
  if (!compatibilityReason && !samplerPass) {
    return rejectedPrototype("Prototype does not lower sampler overhead and has no compatibility reason.", {
      samplerReductionMs,
      samplerReductionShare,
      submissionReductionMs,
      submissionReductionShare,
    });
  }

  return acceptedPrototype({
    samplerReductionMs,
    samplerReductionShare,
    submissionReductionMs,
    submissionReductionShare,
    compatibilityReason: prototype.compatibilityReason || "",
  });
}

export function evaluateTextureArrayPrototype(textureArrays, prototype = {}, thresholds = WEBGL2_ADVANCED_FEATURE_THRESHOLDS) {
  const textureUploadTimeMs = requiredNumber(prototype.textureUploadTimeMs);
  const atlasRebuildCount = optionalNumber(prototype.atlasRebuildCount);
  const fallbackSupported = prototype.fallbackSupported !== false;
  const uploadReductionMs = textureArrays.textureUploadTimeMs - textureUploadTimeMs;
  const uploadReductionShare = share(uploadReductionMs, textureArrays.textureUploadTimeMs);
  const atlasRebuildReduction = textureArrays.atlasRebuildCount - atlasRebuildCount;
  const uploadPass = uploadReductionMs >= thresholds.minTextureArrayUploadReductionMs &&
    uploadReductionShare >= thresholds.minTextureArrayUploadReductionShare;
  const rebuildPass = Number.isFinite(atlasRebuildCount) && atlasRebuildReduction > 0;
  const compatibilityReason = typeof prototype.compatibilityReason === "string" &&
    prototype.compatibilityReason.trim().length > 0;

  if (!fallbackSupported) {
    return rejectedPrototype("Prototype does not preserve the 2D atlas fallback.", {
      uploadReductionMs,
      uploadReductionShare,
      atlasRebuildReduction,
    });
  }
  if (!Number.isFinite(textureUploadTimeMs) || textureUploadTimeMs < 0) {
    return rejectedPrototype("Prototype texture upload time is missing.", {
      uploadReductionMs,
      uploadReductionShare,
      atlasRebuildReduction,
    });
  }
  if (!compatibilityReason && !uploadPass && !rebuildPass) {
    return rejectedPrototype("Prototype does not lower atlas rebuild or texture upload pressure enough.", {
      uploadReductionMs,
      uploadReductionShare,
      atlasRebuildReduction,
    });
  }

  return acceptedPrototype({
    uploadReductionMs,
    uploadReductionShare,
    atlasRebuildReduction,
    compatibilityReason: prototype.compatibilityReason || "",
  });
}

function featureDecision(status, reason, details = {}) {
  return {
    status,
    reason,
    ...details,
  };
}

function acceptedPrototype(details = {}) {
  return {
    accepted: true,
    reason: "Prototype meets the measured threshold.",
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
  const direct = source?.counters && Object.prototype.hasOwnProperty.call(source.counters, path)
    ? source.counters[path]
    : undefined;
  if (direct !== undefined) return numeric(direct, fallback);

  const parts = path.split(".");
  let current = source;
  for (const part of parts) {
    if (current == null || !Object.prototype.hasOwnProperty.call(current, part)) {
      return fallback;
    }
    current = current[part];
  }
  return numeric(current, fallback);
}

function flag(source, path) {
  return metricNumber(source, path) > 0;
}

function requiredNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : Number.NaN;
}

function optionalNumber(value) {
  if (value === undefined || value === null) return Number.NaN;
  return requiredNumber(value);
}

function numeric(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function share(part, whole) {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return 0;
  return Math.max(0, part / whole);
}
