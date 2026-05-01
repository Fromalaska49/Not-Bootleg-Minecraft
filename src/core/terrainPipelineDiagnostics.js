export const TERRAIN_PIPELINE_BLOCKER_CODE = Object.freeze({
  none: 0,
  storage: 1,
  generation: 2,
  decoration: 3,
  lighting: 4,
  lightDirty: 5,
  meshWorkerUnavailable: 6,
  meshWorkerSaturated: 7,
  meshBuild: 8,
  meshUpload: 9,
  webglContextLost: 10,
  lightPropagationPending: 11,
  drawableStateMismatch: 12,
  unknown: 99,
});

export const CHUNK_PIPELINE_LATENCY_STAGES = Object.freeze([
  "storageReady",
  "generated",
  "lit",
  "meshQueued",
  "meshAccepted",
  "uploaded",
  "drawable",
]);

const DEFAULT_PIPELINE_TRACKER_RETAIN_FRAMES = 600;

function count(value) {
  return Math.max(0, Number(value) || 0);
}

function positive(...values) {
  return values.some((value) => count(value) > 0);
}

function createEvidence({ hardScope = {}, render = {}, generationWorker = {} } = {}) {
  return {
    hardScopeTotal: count(hardScope.total),
    storageMissing: count(hardScope.storageMissing),
    storageQueued: count(hardScope.storageQueued),
    storageInFlight: count(hardScope.storageInFlight),
    storageBlockedGeneration: count(hardScope.storageBlockedGeneration),
    generationMissing: count(hardScope.generationMissing),
    generationQueued: count(generationWorker.queued),
    generationInFlight: count(generationWorker.inFlight),
    decorationMissing: count(hardScope.decorationMissing),
    lightingMissing: count(hardScope.lightingMissing),
    meshMissing: count(hardScope.meshMissing),
    countOnlyRenderStateChunks: count(hardScope.countOnlyRenderStateChunks),
    drawableTerrainChunks: count(hardScope.drawableTerrainChunks),
    hardScopeChunks: count(hardScope.hardScopeChunks ?? hardScope.chunks),
    hardScopeLoadedChunks: count(hardScope.hardScopeLoadedChunks),
    rendererScopeChunks: count(hardScope.rendererScopeChunks ?? render.renderDistanceChunks),
    rendererHardScopeCountMismatch: count(hardScope.rendererHardScopeCountMismatch),
    rendererHardScopeSignatureMismatch: count(hardScope.rendererHardScopeSignatureMismatch),
    rendererHardScopeMismatch: count(hardScope.rendererHardScopeMismatch),
    meshRequiredVisibleQueued: count(render.meshRequiredVisibleQueued),
    meshVisibleRepairQueued: count(render.meshVisibleRepairQueued),
    meshRepairQueued: count(render.meshRepairQueued),
    meshQueue: count(render.meshQueue),
    meshUploadRequiredVisibleQueue: count(render.meshUploadRequiredVisibleQueue),
    meshBuiltButNotUploaded: count(render.meshBuiltButNotUploaded ?? render.meshUploadQueue),
    requiredUploadQueued: count(
      render.requiredUploadQueued ??
        (count(render.meshUploadRepairQueue) + count(render.meshUploadRequiredVisibleQueue)),
    ),
    meshUploadRepairQueue: count(render.meshUploadRepairQueue),
    meshUploadQueue: count(render.meshUploadQueue),
    uploadQueuedSections: count(hardScope.uploadQueuedSections),
    meshLightDirtyBlockedSections: count(render.meshLightDirtyBlockedSections ?? hardScope.meshLightDirtyBlockedSections),
    meshLightDirtyBlockedChunks: count(render.meshLightDirtyBlockedChunks ?? hardScope.meshLightDirtyBlockedChunks),
    meshLightPropagationPendingSections: count(render.meshLightPropagationPendingSections ?? hardScope.meshLightPropagationPendingSections),
    meshLightPropagationPendingChunks: count(render.meshLightPropagationPendingChunks ?? hardScope.meshLightPropagationPendingChunks),
    meshLightSettledSections: count(render.meshLightSettledSections ?? hardScope.meshLightSettledSections),
    meshWorkerInFlight: count(render.meshWorkerInFlight ?? hardScope.meshWorkerInFlight),
    meshWorkerCount: count(render.meshWorkerCount ?? hardScope.meshWorkerCount),
    meshWorkerBusyWorkers: count(render.meshWorkerBusyWorkers),
    meshWorkerUnavailableAttempts: count(render.meshWorkerUnavailableAttempts ?? hardScope.meshWorkerUnavailableAttempts),
    meshWorkerFailures: count(render.meshWorkerFailures),
    meshWorkerCreationFailures: count(render.meshWorkerCreationFailures),
    meshWorkerSaturated: count(render.meshWorkerSaturated ?? hardScope.meshWorkerSaturated),
    webglContextLost: render.webglContextLost ? 1 : 0,
  };
}

function blockerStage(blocker) {
  switch (blocker) {
    case "storage":
    case "generation":
    case "decoration":
    case "none":
      return blocker;
    case "meshBuild":
    case "meshWorkerUnavailable":
    case "meshWorkerSaturated":
      return "mesh worker";
    case "meshUpload":
      return "upload";
    case "drawableStateMismatch":
      return "drawable mismatch";
    case "webglContextLost":
      return "WebGL context lost";
    case "lighting":
    case "lightDirty":
    case "lightPropagationPending":
      return "lighting";
    default:
      return "unknown";
  }
}

function blockerLabel(blocker) {
  switch (blocker) {
    case "storage":
    case "generation":
    case "decoration":
    case "lighting":
    case "none":
      return blocker;
    case "lightDirty":
    case "lightPropagationPending":
      return "lighting";
    case "meshBuild":
    case "meshWorkerUnavailable":
    case "meshWorkerSaturated":
      return "mesh worker";
    case "meshUpload":
      return "mesh upload";
    case "webglContextLost":
      return "WebGL context lost";
    case "drawableStateMismatch":
    case "unknown":
    default:
      return "drawable mismatch";
  }
}

function diagnosis(blocker, reason, evidence, backlog = evidence.hardScopeTotal) {
  return {
    blocked: blocker !== "none",
    blocker,
    stage: blockerStage(blocker),
    label: blockerLabel(blocker),
    blockerCode: TERRAIN_PIPELINE_BLOCKER_CODE[blocker] ?? TERRAIN_PIPELINE_BLOCKER_CODE.unknown,
    reason,
    backlog: count(backlog),
    evidence,
  };
}

export function diagnoseTerrainPipeline({ hardScope = {}, render = {}, generationWorker = {} } = {}) {
  const evidence = createEvidence({ hardScope, render, generationWorker });

  if (evidence.webglContextLost > 0) {
    return diagnosis("webglContextLost", "WebGL context is lost, so uploaded terrain cannot be drawn.", evidence);
  }

  if (positive(
    evidence.storageMissing,
    evidence.storageQueued,
    evidence.storageInFlight,
    evidence.storageBlockedGeneration,
  )) {
    return diagnosis("storage", "Required-visible chunks are waiting for chunk-section storage readiness.", evidence);
  }

  if (evidence.generationMissing > 0) {
    return diagnosis("generation", "Required-visible chunks are missing generated terrain.", evidence);
  }

  if (evidence.decorationMissing > 0) {
    return diagnosis("decoration", "Required-visible chunks are generated but still waiting for decoration.", evidence);
  }

  if (evidence.lightingMissing > 0) {
    return diagnosis("lighting", "Required-visible chunks are decorated but still waiting for lighting.", evidence);
  }

  if (positive(evidence.meshLightDirtyBlockedSections, evidence.meshLightDirtyBlockedChunks)) {
    return diagnosis("lightDirty", "Required-visible mesh work is blocked by dirty light sections.", evidence);
  }

  if (positive(evidence.meshLightPropagationPendingSections, evidence.meshLightPropagationPendingChunks)) {
    return diagnosis("lightPropagationPending", "Required-visible mesh work is waiting for local or boundary light propagation to settle.", evidence);
  }

  const meshUploadBlocked = positive(
    evidence.requiredUploadQueued,
    evidence.meshUploadRequiredVisibleQueue,
    evidence.meshUploadRepairQueue,
    evidence.uploadQueuedSections,
  ) || (evidence.hardScopeTotal > 0 && evidence.meshBuiltButNotUploaded > 0);
  if (meshUploadBlocked) {
    return diagnosis("meshUpload", "Required-visible mesh results are built but waiting for upload budget.", evidence);
  }

  if (positive(evidence.countOnlyRenderStateChunks, evidence.rendererHardScopeMismatch)) {
    return diagnosis(
      "drawableStateMismatch",
      "Required-visible chunks have render state that is not backed by drawable GPU buffers or the renderer scope disagrees with hard scope.",
      evidence,
      evidence.countOnlyRenderStateChunks + evidence.rendererHardScopeMismatch,
    );
  }

  const requiredMeshWork = positive(
    evidence.meshMissing,
    evidence.meshRequiredVisibleQueued,
    evidence.meshVisibleRepairQueued,
    evidence.meshRepairQueued,
  );

  if (requiredMeshWork && evidence.meshWorkerCount <= 0 && evidence.meshWorkerUnavailableAttempts > 0) {
    return diagnosis("meshWorkerUnavailable", "Required-visible mesh work cannot use a mesh worker.", evidence);
  }

  if (
    requiredMeshWork &&
    evidence.meshWorkerCount > 0 &&
    (evidence.meshWorkerSaturated > 0 || evidence.meshWorkerBusyWorkers >= evidence.meshWorkerCount)
  ) {
    return diagnosis("meshWorkerSaturated", "Required-visible mesh work is waiting behind busy mesh workers.", evidence);
  }

  if (requiredMeshWork) {
    return diagnosis("meshBuild", "Required-visible chunks are lit but still waiting for mesh build.", evidence);
  }

  if (evidence.hardScopeTotal > 0) {
    return diagnosis(
      "drawableStateMismatch",
      "Required-visible terrain is backlogged but no dominant pipeline stage is identifiable.",
      evidence,
    );
  }

  return diagnosis("none", "Required-visible terrain pipeline is clear.", evidence, 0);
}

export function createChunkPipelineLatencyTracker() {
  return {
    entries: new Map(),
    lastLatencyFrames: createStageNumberMap(),
    maxLatencyFrames: createStageNumberMap(),
    completed: createStageNumberMap(),
  };
}

export function resetChunkPipelineLatencyTracker(tracker) {
  if (!tracker) return createChunkPipelineLatencyTracker();
  tracker.entries?.clear?.();
  tracker.entries = tracker.entries instanceof Map ? tracker.entries : new Map();
  tracker.lastLatencyFrames = createStageNumberMap();
  tracker.maxLatencyFrames = createStageNumberMap();
  tracker.completed = createStageNumberMap();
  return tracker;
}

export function updateChunkPipelineLatencyTracker(
  tracker,
  samples = [],
  {
    frame = 0,
    retainFrames = DEFAULT_PIPELINE_TRACKER_RETAIN_FRAMES,
  } = {},
) {
  const target = tracker ?? createChunkPipelineLatencyTracker();
  if (!(target.entries instanceof Map)) resetChunkPipelineLatencyTracker(target);
  const frameIndex = Math.max(0, Math.floor(Number(frame) || 0));
  const retain = Math.max(0, Math.floor(Number(retainFrames) || 0));

  for (const sample of samples) {
    const key = String(sample?.key ?? "");
    if (!key) continue;

    let entry = target.entries.get(key);
    const missedFrames = entry ? frameIndex - entry.lastSeenFrame : 0;
    const looksLikeDrawableReentry = Boolean(
      entry &&
      missedFrames > 1 &&
      sample.drawable &&
      entry.generated == null,
    );
    if (entry && (
      missedFrames > retain ||
      looksLikeDrawableReentry
    )) {
      entry = null;
    }
    if (!entry) {
      entry = createChunkPipelineLatencyEntry(frameIndex);
      target.entries.set(key, entry);
    }
    entry.lastSeenFrame = frameIndex;
    entry.active = sample.active !== false;

    for (const stage of CHUNK_PIPELINE_LATENCY_STAGES) {
      if (!sample[stage] || entry[stage] != null) continue;
      entry[stage] = frameIndex;
      const latency = Math.max(0, frameIndex - entry.enteredFrame);
      target.lastLatencyFrames[stage] = latency;
      target.maxLatencyFrames[stage] = Math.max(target.maxLatencyFrames[stage], latency);
      target.completed[stage] += 1;
    }
  }

  for (const [key, entry] of target.entries) {
    if (frameIndex - entry.lastSeenFrame > retain) target.entries.delete(key);
  }

  return summarizeChunkPipelineLatency(target, frameIndex);
}

export function summarizeChunkPipelineLatency(tracker, frame = 0) {
  const frameIndex = Math.max(0, Math.floor(Number(frame) || 0));
  const summary = {
    trackedChunks: 0,
    activeChunks: 0,
    completed: createStageNumberMap(),
    pending: createStageNumberMap(),
    lastLatencyFrames: createStageNumberMap(),
    maxLatencyFrames: createStageNumberMap(),
    oldestPendingFrames: createStageNumberMap(),
  };

  if (!tracker?.entries) return summary;
  summary.trackedChunks = tracker.entries.size;
  Object.assign(summary.lastLatencyFrames, tracker.lastLatencyFrames ?? {});
  Object.assign(summary.maxLatencyFrames, tracker.maxLatencyFrames ?? {});
  Object.assign(summary.completed, tracker.completed ?? {});

  for (const entry of tracker.entries.values()) {
    if (!entry.active || entry.lastSeenFrame !== frameIndex) continue;
    summary.activeChunks += 1;
    for (const stage of CHUNK_PIPELINE_LATENCY_STAGES) {
      if (entry[stage] == null) {
        summary.pending[stage] += 1;
        summary.oldestPendingFrames[stage] = Math.max(
          summary.oldestPendingFrames[stage],
          Math.max(0, frameIndex - entry.enteredFrame),
        );
      }
    }
  }

  return summary;
}

export function createChunkBoundaryMovementRoute({
  chunkSize = 16,
  startChunkX = 0,
  startChunkZ = 0,
  y = 72,
  axis = "x",
  direction = 1,
  framesBeforeBoundary = 12,
  framesAfterBoundary = 12,
  boundaryMarginBlocks = 2,
} = {}) {
  const size = Math.max(1, Number(chunkSize) || 16);
  const sign = direction < 0 ? -1 : 1;
  const before = Math.max(1, Math.floor(Number(framesBeforeBoundary) || 1));
  const after = Math.max(1, Math.floor(Number(framesAfterBoundary) || 1));
  const margin = Math.max(0.25, Number(boundaryMarginBlocks) || 2);
  const totalFrames = before + after + 1;
  const startCx = Math.floor(Number(startChunkX) || 0);
  const startCz = Math.floor(Number(startChunkZ) || 0);
  const chunkOriginX = startCx * size;
  const chunkOriginZ = startCz * size;
  const axisName = axis === "z" ? "z" : "x";
  const startLocal = sign > 0 ? size - margin : margin;
  const endLocal = sign > 0 ? size + margin : -margin;
  const frames = [];
  let boundaryFrame = -1;

  for (let frame = 0; frame < totalFrames; frame += 1) {
    const t = totalFrames <= 1 ? 1 : frame / (totalFrames - 1);
    const local = startLocal + (endLocal - startLocal) * t;
    const x = axisName === "x" ? chunkOriginX + local : chunkOriginX + size / 2;
    const z = axisName === "z" ? chunkOriginZ + local : chunkOriginZ + size / 2;
    const chunkX = Math.floor(x / size);
    const chunkZ = Math.floor(z / size);
    if (boundaryFrame < 0) {
      const crossed = sign > 0
        ? (axisName === "x" ? chunkX > startCx : chunkZ > startCz)
        : (axisName === "x" ? chunkX < startCx : chunkZ < startCz);
      if (crossed) boundaryFrame = frame;
    }
    frames.push({
      frame,
      position: [x, y, z],
      chunk: { cx: chunkX, cz: chunkZ },
    });
  }

  return {
    chunkSize: size,
    axis: axisName,
    direction: sign,
    boundaryFrame,
    frames,
  };
}

export function snapshotChunkLoadingBaselineCounters(metrics = {}) {
  const streaming = metrics?.streaming ?? {};
  const storage = metrics?.storage ?? {};
  const generationWorker = metrics?.generationWorker ?? {};
  const render = metrics?.render ?? {};
  const queues = metrics?.chunkLifecycle?.queues ?? null;

  return {
    frameTimeMs: count(metrics?.frameTimeMs),
    overBudgetFrames: count(metrics?.overBudgetFrames),
    streaming: {
      hardScope: streaming.hardScope ?? null,
      preload: streaming.preload ?? null,
      pipeline: streaming.pipeline ?? null,
      throttleReason: streaming.throttleReason ?? "none",
    },
    storage: {
      requiredChunkLoadQueued: count(storage.requiredChunkLoadQueued),
      requiredChunkLoadInFlight: count(storage.requiredChunkLoadInFlight),
      preloadChunkLoadQueued: count(storage.preloadChunkLoadQueued),
      preloadChunkLoadInFlight: count(storage.preloadChunkLoadInFlight),
      chunkLoadApplyQueuedRequiredVisible: count(storage.chunkLoadApplyQueuedRequiredVisible),
      chunkLoadApplyQueuedPreload: count(storage.chunkLoadApplyQueuedPreload),
      chunkLoadActiveRequiredVisible: count(storage.chunkLoadActiveRequiredVisible),
      chunkLoadActivePreload: count(storage.chunkLoadActivePreload),
      storageBlockedGeneration: count(storage.storageBlockedGeneration),
    },
    generationWorker: {
      queued: count(generationWorker.queued),
      queuedRequiredVisible: count(generationWorker.queuedRequiredVisible),
      queuedPreload: count(generationWorker.queuedPreload),
      inFlight: count(generationWorker.inFlight),
      inFlightRequiredVisible: count(generationWorker.inFlightRequiredVisible),
      inFlightPreload: count(generationWorker.inFlightPreload),
      workerCount: count(generationWorker.workerCount),
      busyWorkers: count(generationWorker.busyWorkers),
      unavailableAttempts: count(generationWorker.unavailableAttempts),
      staleResults: count(generationWorker.staleResults),
      failures: count(generationWorker.failures),
    },
    render: {
      meshQueue: count(render.meshQueue),
      meshRequiredVisibleQueued: count(render.meshRequiredVisibleQueued),
      meshVisibleRepairQueued: count(render.meshVisibleRepairQueued),
      meshRepairQueued: count(render.meshRepairQueued),
      meshPreloadQueued: count(render.meshPreloadQueued),
      meshPreloadDataReady: count(render.meshPreloadDataReady),
      meshPreloadMeshReady: count(render.meshPreloadMeshReady),
      meshPreloadUploadDeferred: count(render.meshPreloadUploadDeferred),
      meshPreloadUploaded: count(render.meshPreloadUploaded),
      meshPreloadLateHits: count(render.meshPreloadLateHits),
      meshPreloadCancellations: count(render.meshPreloadCancellations),
      meshPreloadDemotions: count(render.meshPreloadDemotions),
      meshBackgroundQueued: count(render.meshBackgroundQueued),
      meshUploadQueue: count(render.meshUploadQueue),
      meshUploadImmediateFovQueue: count(render.meshUploadImmediateFovQueue),
      meshUploadRequiredVisibleQueue: count(render.meshUploadRequiredVisibleQueue),
      meshUploadPreloadQueue: count(render.meshUploadPreloadQueue),
      requiredUploadQueued: count(render.requiredUploadQueued),
      immediateFovUploadQueued: count(render.immediateFovUploadQueued),
      meshBuiltButNotUploaded: count(render.meshBuiltButNotUploaded),
      meshWorkerInFlight: count(render.meshWorkerInFlight),
      meshWorkerInFlightRequiredVisible: count(render.meshWorkerInFlightRequiredVisible),
      meshWorkerInFlightPreload: count(render.meshWorkerInFlightPreload),
      meshWorkerCount: count(render.meshWorkerCount),
      meshWorkerBusyWorkers: count(render.meshWorkerBusyWorkers),
      meshWorkerUnavailableAttempts: count(render.meshWorkerUnavailableAttempts),
      meshWorkerStaleResults: count(render.meshWorkerStaleResults),
      meshWorkerFailures: count(render.meshWorkerFailures),
      webglContextLost: Boolean(render.webglContextLost),
      drawableTransitionFrame: Number.isFinite(Number(render.drawableTransitionFrame))
        ? Number(render.drawableTransitionFrame)
        : -1,
      drawableTransitions: count(render.drawableTransitions),
    },
    chunkLifecycle: {
      queues: queues ? {
        generationRequiredVisible: count(queues.generationRequiredVisible),
        generationPreload: count(queues.generationPreload),
        generationInFlightRequiredVisible: count(queues.generationInFlightRequiredVisible),
        generationInFlightPreload: count(queues.generationInFlightPreload),
        decorationRequiredVisible: count(queues.decorationRequiredVisible),
        decorationPreload: count(queues.decorationPreload),
        lightingRequiredVisible: count(queues.lightingRequiredVisible),
        lightingPreload: count(queues.lightingPreload),
      } : null,
    },
    work: metrics?.work ?? null,
  };
}

function createStageNumberMap() {
  const out = {};
  for (const stage of CHUNK_PIPELINE_LATENCY_STAGES) out[stage] = 0;
  return out;
}

function createChunkPipelineLatencyEntry(frame) {
  const entry = {
    enteredFrame: frame,
    lastSeenFrame: frame,
    active: true,
  };
  for (const stage of CHUNK_PIPELINE_LATENCY_STAGES) entry[stage] = null;
  return entry;
}
