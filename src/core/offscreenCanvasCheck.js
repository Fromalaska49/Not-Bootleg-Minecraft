export const OFFSCREEN_CANVAS_FEASIBILITY_VERSION = 2;

export const OFFSCREEN_CANVAS_THRESHOLDS = Object.freeze({
  minRenderShare: 0.35,
  minRenderTimeMs: 4,
  minRenderReductionShare: 0.2,
  minRenderReductionMs: 2,
  minFrameTimeReductionMs: 0,
  maxInputLatencyMs: 8,
  maxUiSyncTimeMs: 1,
});

export const OFFSCREEN_CANVAS_OWNERSHIP_RULES = Object.freeze({
  mainThread: Object.freeze([
    "DOM, menus, HUD, inventory UI, pointer lock, fullscreen, keyboard, mouse, and touch input stay on the main thread.",
    "World simulation, storage, settings, and gameplay authority stay on the main thread unless a later issue deliberately moves them.",
    "The main thread owns resize decisions, screenshot/export requests, storage prompts, settings forms, and HUD DOM updates.",
    "The main thread sends immutable render snapshots, camera state, settings, resize state, and transferable mesh payloads to the render worker.",
  ]),
  renderWorker: Object.freeze([
    "The worker owns OffscreenCanvas, WebGL context creation, GL state, GPU resources, texture atlas resources, terrain buffers, framebuffers, and render-target resources.",
    "The worker reports renderer debug counters, context loss, restore timing, upload pressure, and resource estimates back to the main thread.",
    "The worker never reads DOM state or input devices directly.",
  ]),
  resourceTransfer: Object.freeze([
    "Large mesh, texture, atlas, and asset payloads must use transferables or explicit shared ownership; structured cloning large render payloads is rejected.",
    "Debug payloads are bounded, HUD-rate snapshots so debug counter reporting cannot become a per-frame clone stream.",
    "CPU-side world state remains recoverable on the main thread so GPU resources can be rebuilt after worker or context recovery.",
    "Renderer-owned GPU handles are never shared with main-thread code.",
  ]),
  contextRecovery: Object.freeze([
    "WebGL context loss and restore are handled inside the render owner.",
    "The worker notifies the main thread while rendering is unavailable and after resources are rebuilt.",
    "Gameplay state must continue without depending on stale GPU handles.",
  ]),
  fallback: Object.freeze([
    "The current main-thread Renderer remains the baseline fallback.",
    "Unsupported browsers, blocked worker modules, failed OffscreenCanvas transfer, or failed worker context creation keep or return to the main-thread renderer.",
    "Dropping the main-thread renderer requires a deliberate project decision outside this feasibility check.",
  ]),
});

export const OFFSCREEN_CANVAS_SNAPSHOT_RULES = Object.freeze({
  camera: Object.freeze([
    "Camera snapshots are versioned and contain position, orientation, projection, view, viewport, render distance, and frame id.",
    "Camera snapshots are small structured payloads and never contain DOM objects.",
  ]),
  mesh: Object.freeze([
    "Mesh snapshots are versioned by chunk, section, mesh input generation, and graphics settings generation.",
    "Mesh vertex and index buffers use transferables; stale mesh snapshots or stale worker results are discarded by version.",
  ]),
  texture: Object.freeze([
    "Texture and atlas snapshots are versioned by resource pack, atlas generation, dimensions, format, and sampling settings.",
    "Large texture payloads use ImageBitmap, transferable buffers, or explicit loading-time ownership transfer instead of large structured clones.",
  ]),
  settings: Object.freeze([
    "Settings snapshots are versioned and include graphics preset, render distance, pixel ratio cap, smooth lighting, clouds, fog, particles, and visual gates.",
    "Settings changes are acknowledged by the render owner before old render resources are discarded.",
  ]),
  resize: Object.freeze([
    "Resize snapshots include CSS size, backing size, pixel ratio cap, and generation id.",
    "Resize is initiated on the main thread and applied by the render owner without reading DOM state in the worker.",
  ]),
  debug: Object.freeze([
    "Debug counter snapshots are bounded, HUD-rate payloads with renderer timing, upload pressure, state counters, and context recovery state.",
    "Debug snapshots never require blocking WebGL queries or large per-frame structured clones.",
  ]),
});

export function createOffscreenCanvasFeasibilityPlan({
  support = detectOffscreenCanvasSupport(),
  thresholds = OFFSCREEN_CANVAS_THRESHOLDS,
} = {}) {
  return {
    version: OFFSCREEN_CANVAS_FEASIBILITY_VERSION,
    support,
    thresholds: { ...thresholds },
    ownership: OFFSCREEN_CANVAS_OWNERSHIP_RULES,
    snapshots: OFFSCREEN_CANVAS_SNAPSHOT_RULES,
    requiredMeasurements: Object.freeze([
      "frameTimeMs",
      "updateTimeMs",
      "renderTimeMs",
      "timing.renderScopeMs",
      "timing.renderSubmissionMs",
      "timing.meshUploadMs",
      "timing.saveSerializationMs",
      "timing.indexedDbMs",
      "timing.debugHudMs",
      "debugHud.lastUpdateTimeMs",
      "render.meshUploadTimeMs",
      "render.textureUploadTimeMs",
      "prototype.mainThreadRenderTimeMs",
      "prototype.frameTimeMs",
      "prototype.inputLatencyMs",
      "prototype.uiSyncTimeMs",
      "prototype.contextRecoverySupported",
      "prototype.mainThreadRendererFallbackSupported",
      "prototype.ownership",
      "prototype.snapshots",
    ]),
  };
}

export function detectOffscreenCanvasSupport(env = globalThis) {
  const canvasPrototype = env?.HTMLCanvasElement?.prototype ?? null;
  const createdCanvas = typeof env?.document?.createElement === "function"
    ? safeCreateCanvas(env.document)
    : null;
  const canTransfer = typeof canvasPrototype?.transferControlToOffscreen === "function" ||
    typeof createdCanvas?.transferControlToOffscreen === "function";
  const hasWorker = typeof env?.Worker === "function";
  const hasOffscreenCanvas = typeof env?.OffscreenCanvas === "function" || canTransfer;
  const supportsWorkerModules = hasWorker && env?.supportsWorkerModules !== false;
  const reasons = [];

  if (!hasWorker) reasons.push("Worker is unavailable.");
  if (!hasOffscreenCanvas) reasons.push("OffscreenCanvas is unavailable.");
  if (!canTransfer) reasons.push("HTMLCanvasElement.transferControlToOffscreen is unavailable.");
  if (hasWorker && !supportsWorkerModules) reasons.push("Module workers are unavailable or disabled.");

  return {
    supported: hasWorker && hasOffscreenCanvas && canTransfer && supportsWorkerModules,
    hasWorker,
    hasOffscreenCanvas,
    canTransferControlToOffscreen: canTransfer,
    supportsWorkerModules,
    reasons,
  };
}

export function analyzeMainThreadTiming(captureOrMetrics = {}) {
  const frameTimeMs = metricNumber(captureOrMetrics, "frameTimeMs");
  const updateTimeMs = metricNumber(captureOrMetrics, "updateTimeMs");
  const renderTimeMs = metricNumber(captureOrMetrics, "renderTimeMs");
  const debugHudTimeMs = Math.max(
    metricNumber(captureOrMetrics, "debugHud.lastUpdateTimeMs"),
    metricNumber(captureOrMetrics, "timing.debugHudMs"),
  );
  const renderTraversalTimeMs = Math.max(
    metricNumber(captureOrMetrics, "timing.renderScopeMs"),
    metricNumber(captureOrMetrics, "render.renderScopeTimeMs"),
  );
  const renderSubmissionTimeMs = Math.max(
    metricNumber(captureOrMetrics, "timing.renderSubmissionMs"),
    metricNumber(captureOrMetrics, "render.renderSubmissionTimeMs"),
  );
  const meshUploadTimeMs = Math.max(
    metricNumber(captureOrMetrics, "render.meshUploadTimeMs"),
    metricNumber(captureOrMetrics, "timing.meshUploadMs"),
  );
  const textureUploadTimeMs = metricNumber(captureOrMetrics, "render.textureUploadTimeMs");
  const saveSerializationTimeMs = Math.max(
    metricNumber(captureOrMetrics, "timing.saveSerializationMs"),
    metricNumber(captureOrMetrics, "storage.saveLastSerializationMs"),
  );
  const indexedDbTimeMs = Math.max(
    metricNumber(captureOrMetrics, "timing.indexedDbMs"),
    metricNumber(captureOrMetrics, "storage.chunkLoadLastReadMs"),
    metricNumber(captureOrMetrics, "storage.saveLastWriteMs"),
  );
  const uploadTimeMs = clampTime(meshUploadTimeMs + textureUploadTimeMs);
  const measuredRenderWorkTimeMs = clampTime(renderTraversalTimeMs + renderSubmissionTimeMs + uploadTimeMs);
  const renderCandidateTimeMs = Math.max(renderTimeMs, measuredRenderWorkTimeMs);
  const storageTimeMs = clampTime(saveSerializationTimeMs + indexedDbTimeMs);
  const nonUploadRenderTimeMs = clampTime(renderTimeMs - uploadTimeMs);
  const accountedTimeMs = updateTimeMs + renderTimeMs + debugHudTimeMs;
  const otherMainThreadTimeMs = clampTime(frameTimeMs - accountedTimeMs);

  return {
    frameTimeMs,
    updateTimeMs,
    renderTimeMs,
    renderTraversalTimeMs,
    renderSubmissionTimeMs,
    debugHudTimeMs,
    meshUploadTimeMs,
    textureUploadTimeMs,
    saveSerializationTimeMs,
    indexedDbTimeMs,
    storageTimeMs,
    uploadTimeMs,
    measuredRenderWorkTimeMs,
    renderCandidateTimeMs,
    nonUploadRenderTimeMs,
    otherMainThreadTimeMs,
    renderShare: share(renderCandidateTimeMs, frameTimeMs),
    reportedRenderShare: share(renderTimeMs, frameTimeMs),
    renderTraversalShare: share(renderTraversalTimeMs, frameTimeMs),
    renderSubmissionShare: share(renderSubmissionTimeMs, frameTimeMs),
    updateShare: share(updateTimeMs, frameTimeMs),
    debugHudShare: share(debugHudTimeMs, frameTimeMs),
    uploadShare: share(uploadTimeMs, frameTimeMs),
    storageShare: share(storageTimeMs, frameTimeMs),
    nonUploadRenderShare: share(nonUploadRenderTimeMs, frameTimeMs),
    otherMainThreadShare: share(otherMainThreadTimeMs, frameTimeMs),
  };
}

export function evaluateOffscreenCanvasFeasibility({
  capture = null,
  metrics = null,
  support = detectOffscreenCanvasSupport(),
  prototype = null,
  ownership = OFFSCREEN_CANVAS_OWNERSHIP_RULES,
  thresholds = OFFSCREEN_CANVAS_THRESHOLDS,
} = {}) {
  const timing = analyzeMainThreadTiming(capture ?? metrics ?? {});
  const ownershipValidation = validateOffscreenCanvasOwnershipPlan(ownership);
  const renderBottleneck = isRenderBottleneck(timing, thresholds);

  if (!ownershipValidation.ok) {
    return feasibilityDecision("rejected", ownershipValidation.reason, {
      support,
      timing,
      renderBottleneck,
      ownership: ownershipValidation,
    });
  }

  if (!support?.supported) {
    return feasibilityDecision("fallback", "OffscreenCanvas rendering is unavailable; keep the main-thread renderer.", {
      support,
      timing,
      renderBottleneck,
      ownership: ownershipValidation,
    });
  }

  if (!renderBottleneck) {
    return feasibilityDecision("rejected", "Rendering is not a confirmed main-thread bottleneck in this capture.", {
      support,
      timing,
      renderBottleneck,
      ownership: ownershipValidation,
    });
  }

  if (!prototype) {
    return feasibilityDecision("deferred", "Rendering is a candidate bottleneck, but no OffscreenCanvas prototype measurement was supplied.", {
      support,
      timing,
      renderBottleneck,
      ownership: ownershipValidation,
    });
  }

  const prototypeEvaluation = evaluateOffscreenCanvasPrototype(timing, prototype, thresholds);
  if (!prototypeEvaluation.accepted) {
    return feasibilityDecision("rejected", prototypeEvaluation.reason, {
      support,
      timing,
      renderBottleneck,
      ownership: ownershipValidation,
      prototype: prototypeEvaluation,
    });
  }

  return feasibilityDecision("accepted", "OffscreenCanvas prototype shows measured benefit with valid ownership and fallback boundaries.", {
    support,
    timing,
    renderBottleneck,
    ownership: ownershipValidation,
    prototype: prototypeEvaluation,
  });
}

export function evaluateOffscreenCanvasPrototype(timing, prototype = {}, thresholds = OFFSCREEN_CANVAS_THRESHOLDS) {
  const baselineRenderTimeMs = baselineRenderTime(timing);
  const baselineFrameTimeMs = numeric(timing?.frameTimeMs);
  const mainThreadRenderTimeMs = requiredNumber(prototype.mainThreadRenderTimeMs);
  const frameTimeMs = requiredNumber(prototype.frameTimeMs);
  const inputLatencyMs = numeric(prototype.inputLatencyMs);
  const uiSyncTimeMs = numeric(prototype.uiSyncTimeMs);
  const contextRecoverySupported = prototype.contextRecoverySupported === true;
  const mainThreadRendererFallbackSupported = prototype.mainThreadRendererFallbackSupported === true ||
    prototype.fallbackSupported === true;
  const ownershipValidation = validateOffscreenCanvasOwnershipPlan(prototype.ownership);
  const snapshotValidation = validateOffscreenCanvasSnapshotPlan(prototype.snapshots);
  const renderReductionMs = baselineRenderTimeMs - mainThreadRenderTimeMs;
  const frameReductionMs = baselineFrameTimeMs - frameTimeMs;
  const renderReductionShare = share(renderReductionMs, baselineRenderTimeMs);

  if (!Number.isFinite(mainThreadRenderTimeMs) || mainThreadRenderTimeMs < 0) {
    return rejectedPrototype("Prototype main-thread render time is missing.", {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (!Number.isFinite(frameTimeMs) || frameTimeMs <= 0) {
    return rejectedPrototype("Prototype frame time is missing.", {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (!contextRecoverySupported) {
    return rejectedPrototype("Prototype does not document WebGL context recovery.", {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (!mainThreadRendererFallbackSupported) {
    return rejectedPrototype("Prototype does not explicitly preserve the main-thread renderer fallback.", {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (!ownershipValidation.ok) {
    return rejectedPrototype(ownershipValidation.reason, {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (!snapshotValidation.ok) {
    return rejectedPrototype(snapshotValidation.reason, {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (inputLatencyMs > thresholds.maxInputLatencyMs) {
    return rejectedPrototype("Prototype input latency exceeds the allowed boundary.", {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      inputLatencyMs,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (uiSyncTimeMs > thresholds.maxUiSyncTimeMs) {
    return rejectedPrototype("Prototype UI sync cost exceeds the allowed boundary.", {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      uiSyncTimeMs,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (
    renderReductionMs < thresholds.minRenderReductionMs ||
    renderReductionShare < thresholds.minRenderReductionShare
  ) {
    return rejectedPrototype("Prototype does not reduce main-thread render time enough.", {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      inputLatencyMs,
      uiSyncTimeMs,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  if (frameReductionMs < thresholds.minFrameTimeReductionMs) {
    return rejectedPrototype("Prototype does not improve frame time.", {
      renderReductionMs,
      frameReductionMs,
      renderReductionShare,
      inputLatencyMs,
      uiSyncTimeMs,
      ownership: ownershipValidation,
      snapshots: snapshotValidation,
    });
  }

  return {
    accepted: true,
    reason: "Prototype passes measured benefit thresholds.",
    mainThreadRenderTimeMs,
    frameTimeMs,
    inputLatencyMs,
    uiSyncTimeMs,
    contextRecoverySupported,
    mainThreadRendererFallbackSupported,
    fallbackSupported: mainThreadRendererFallbackSupported,
    ownership: ownershipValidation,
    snapshots: snapshotValidation,
    renderReductionMs,
    frameReductionMs,
    renderReductionShare,
    workerRenderTimeMs: numeric(prototype.workerRenderTimeMs),
    transferBytesPerFrame: numeric(prototype.transferBytesPerFrame),
    messageCountPerFrame: numeric(prototype.messageCountPerFrame),
  };
}

export function validateOffscreenCanvasOwnershipPlan(ownership = {}) {
  const mainThread = snapshotSectionText(ownership.mainThread);
  const renderWorker = snapshotSectionText(ownership.renderWorker);
  const resourceTransfer = snapshotSectionText(ownership.resourceTransfer);
  const contextRecovery = snapshotSectionText(ownership.contextRecovery);
  const fallback = snapshotSectionText(ownership.fallback);
  const all = `${mainThread} ${renderWorker} ${resourceTransfer} ${contextRecovery} ${fallback}`;

  const checks = [
    [mainThread, "DOM", "Main-thread DOM ownership is missing."],
    [mainThread, "input", "Main-thread input ownership is missing."],
    [mainThread, "UI", "Main-thread UI ownership is missing."],
    [mainThread, "settings", "Main-thread settings ownership is missing."],
    [mainThread, "HUD", "Main-thread HUD ownership is missing."],
    [mainThread, "gameplay", "Main-thread gameplay ownership is missing."],
    [mainThread, "resize", "Main-thread resize boundary is missing."],
    [mainThread, "screenshot", "Main-thread screenshot/export boundary is missing."],
    [renderWorker, "WebGL context", "Worker WebGL ownership is missing."],
    [renderWorker, "GPU resources", "Worker GPU resource ownership is missing."],
    [renderWorker, "atlas", "Worker atlas ownership is missing."],
    [resourceTransfer, "transferables", "Transferable resource boundary is missing."],
    [resourceTransfer, "mesh", "Mesh transfer boundary is missing."],
    [resourceTransfer, "texture", "Texture transfer boundary is missing."],
    [resourceTransfer, "Debug", "Debug payload boundary is missing."],
    [contextRecovery, "context loss", "Context recovery boundary is missing."],
    [contextRecovery, "restore", "Context restore boundary is missing."],
    [fallback, "main-thread Renderer", "Main-thread renderer fallback is missing."],
  ];

  for (const [text, needle, reason] of checks) {
    if (!includesTerm(text, needle)) {
      return {
        ok: false,
        reason,
      };
    }
  }

  if (/worker owns[^.]*DOM|worker owns[^.]*input/i.test(all)) {
    return {
      ok: false,
      reason: "Render-worker plan cannot own DOM or input state.",
    };
  }

  return {
    ok: true,
    reason: "Ownership boundaries are explicit.",
  };
}

export function validateOffscreenCanvasSnapshotPlan(snapshots = {}) {
  const sections = [
    ["camera", ["camera", "version", "projection", "view"]],
    ["mesh", ["mesh", "version", "transfer", "stale"]],
    ["texture", ["texture", "atlas", "version", "transfer"]],
    ["settings", ["settings", "version"]],
    ["resize", ["resize", "pixel ratio"]],
    ["debug", ["debug", "bounded"]],
  ];

  for (const [section, terms] of sections) {
    const text = snapshotSectionText(snapshots[section]);
    if (!text) {
      return {
        ok: false,
        reason: `Snapshot plan is missing ${section} payload rules.`,
      };
    }

    for (const term of terms) {
      if (!text.toLowerCase().includes(term.toLowerCase())) {
        return {
          ok: false,
          reason: `Snapshot plan for ${section} is missing "${term}".`,
        };
      }
    }
  }

  const all = Object.values(snapshots)
    .map(snapshotSectionText)
    .join(" ");
  if (/contains DOM objects|reads DOM state|requires direct input-device access/i.test(all)) {
    return {
      ok: false,
      reason: "Snapshot payloads cannot contain DOM objects or direct input-device access.",
    };
  }

  return {
    ok: true,
    reason: "Render-worker snapshot boundaries are explicit.",
  };
}

export function summarizeOffscreenCanvasFeasibility(decision) {
  const timing = decision?.timing || {};
  const prototype = decision?.prototype || {};
  return {
    status: decision?.status || "deferred",
    reason: decision?.reason || "",
    supported: decision?.support?.supported === true,
    renderBottleneck: decision?.renderBottleneck === true,
    frameTimeMs: numeric(timing.frameTimeMs),
    updateTimeMs: numeric(timing.updateTimeMs),
    renderTimeMs: numeric(timing.renderTimeMs),
    renderCandidateTimeMs: numeric(timing.renderCandidateTimeMs),
    renderTraversalTimeMs: numeric(timing.renderTraversalTimeMs),
    renderSubmissionTimeMs: numeric(timing.renderSubmissionTimeMs),
    debugHudTimeMs: numeric(timing.debugHudTimeMs),
    uploadTimeMs: numeric(timing.uploadTimeMs),
    storageTimeMs: numeric(timing.storageTimeMs),
    renderShare: numeric(timing.renderShare),
    updateShare: numeric(timing.updateShare),
    uploadShare: numeric(timing.uploadShare),
    storageShare: numeric(timing.storageShare),
    renderReductionMs: numeric(prototype.renderReductionMs),
    frameReductionMs: numeric(prototype.frameReductionMs),
    ownershipOk: prototype.ownership?.ok === true || decision?.ownership?.ok === true,
    snapshotsOk: prototype.snapshots?.ok === true,
    mainThreadRendererFallbackSupported: prototype.mainThreadRendererFallbackSupported === true ||
      prototype.fallbackSupported === true,
  };
}

function isRenderBottleneck(timing, thresholds) {
  return timing.renderCandidateTimeMs >= thresholds.minRenderTimeMs &&
    timing.renderShare >= thresholds.minRenderShare;
}

function feasibilityDecision(status, reason, details = {}) {
  return {
    version: OFFSCREEN_CANVAS_FEASIBILITY_VERSION,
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

function safeCreateCanvas(documentRef) {
  try {
    return documentRef.createElement("canvas");
  } catch {
    return null;
  }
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

function snapshotSectionText(section) {
  if (Array.isArray(section)) return section.map(snapshotSectionText).join(" ");
  if (typeof section === "string") return section;
  if (section && typeof section === "object") {
    return Object.entries(section)
      .map(([key, value]) => `${key} ${snapshotSectionText(value)}`)
      .join(" ");
  }
  if (section != null) return String(section);
  return "";
}

function baselineRenderTime(timing = {}) {
  const measuredRenderWorkTimeMs = clampTime(
    numeric(timing.renderTraversalTimeMs) +
      numeric(timing.renderSubmissionTimeMs) +
      numeric(timing.uploadTimeMs),
  );
  return Math.max(
    numeric(timing.renderCandidateTimeMs),
    numeric(timing.renderTimeMs),
    measuredRenderWorkTimeMs,
  );
}

function includesTerm(text, term) {
  return String(text || "").toLowerCase().includes(String(term || "").toLowerCase());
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

function clampTime(value) {
  return Math.max(0, numeric(value));
}

function share(value, total) {
  const numerator = numeric(value);
  const denominator = numeric(total);
  if (denominator <= 0) return 0;
  return numerator / denominator;
}
