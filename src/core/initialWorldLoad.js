import { CHUNK_SIZE } from "./config.js";
import {
  ChunkLifecycleState,
  isChunkLifecycleAtLeast,
} from "../world/chunk.js";

export function collectInitialWorldLoadProgress({
  world,
  position,
  radius,
  storageRequired = false,
  isStorageReady = null,
  renderStats = {},
  lightingDisplay = null,
  readyFrames = null,
  requiredReadyFrames = 1,
} = {}) {
  const chunkRadius = Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
  const center = chunkCoordsForPosition(position);
  const totalChunks = (chunkRadius * 2 + 1) ** 2;
  const surroundingTotalChunks = Math.max(0, totalChunks - 1);
  const progress = {
    totalChunks,
    surroundingTotalChunks,
    storageReadyChunks: 0,
    loadedChunks: 0,
    generatedChunks: 0,
    decoratedChunks: 0,
    litChunks: 0,
    meshedChunks: 0,
    drawnChunks: Math.max(0, Math.floor(Number(renderStats?.drawnChunks) || 0)),
    drawnSections: Math.max(0, Math.floor(Number(renderStats?.drawnSections) || 0)),
    startupWatchChunkDrawn: Math.max(0, Math.floor(Number(renderStats?.startupWatchChunkDrawn) || 0)),
    startupWatchChunkDrawableSections: Math.max(0, Math.floor(Number(renderStats?.startupWatchChunkDrawableSections) || 0)),
    webglContextLost: Boolean(renderStats?.webglContextLost),
    meshQueue: Math.max(0, Math.floor(Number(renderStats?.meshQueue) || 0)),
    meshUploadQueue: Math.max(0, Math.floor(Number(renderStats?.meshUploadQueue) || 0)),
    meshWorkerInFlight: Math.max(0, Math.floor(Number(renderStats?.meshWorkerInFlight) || 0)),
    lightingDisplay: null,
    readyFrames: optionalNonNegativeInteger(readyFrames),
    requiredReadyFrames: positiveInteger(requiredReadyFrames, 1),
    center: createCenterProgress(),
    surrounding: createSurroundingProgress(surroundingTotalChunks),
    stallReason: "waitingForWorld",
    percent: 0,
    ready: false,
  };

  if (!world || totalChunks <= 0) return progress;
  progress.stallReason = null;

  for (let dz = -chunkRadius; dz <= chunkRadius; dz += 1) {
    for (let dx = -chunkRadius; dx <= chunkRadius; dx += 1) {
      const cx = center.cx + dx;
      const cz = center.cz + dz;
      const isCenter = dx === 0 && dz === 0;
      const storageReady = !storageRequired || (typeof isStorageReady === "function" && isStorageReady(cx, cz));
      if (storageReady) progress.storageReadyChunks += 1;
      if (isCenter) {
        progress.center.storageReady = storageReady;
      } else if (storageReady) {
        progress.surrounding.storageReady += 1;
      }

      const chunk = world.getChunk?.(cx, cz);
      const loaded = Boolean(chunk);
      const generated = isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.GENERATED);
      const decorated = isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED);
      const lit = isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT);
      const meshed = isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.MESHED) || Boolean(chunk?.renderState);

      if (loaded) progress.loadedChunks += 1;
      if (generated) progress.generatedChunks += 1;
      if (decorated) progress.decoratedChunks += 1;
      if (lit) progress.litChunks += 1;
      if (meshed) progress.meshedChunks += 1;

      if (isCenter) {
        progress.center.loaded = loaded;
        progress.center.generated = generated;
        progress.center.decorated = decorated;
        progress.center.lit = lit;
        progress.center.meshed = meshed;
        progress.center.renderable = meshed && (
          progress.startupWatchChunkDrawableSections > 0 ||
          chunkHasDrawableRenderState(chunk)
        );
      } else {
        if (loaded) progress.surrounding.loaded += 1;
        if (generated) progress.surrounding.generated += 1;
        if (decorated) progress.surrounding.decorated += 1;
        if (lit) progress.surrounding.lit += 1;
        if (meshed) progress.surrounding.meshed += 1;
      }
    }
  }
  progress.center.drawn = progress.center.renderable && progress.startupWatchChunkDrawn > 0;
  progress.lightingDisplay = normalizeLightingDisplay(lightingDisplay, progress.litChunks, totalChunks);

  const storageRatio = ratio(progress.storageReadyChunks, totalChunks);
  const generatedRatio = ratio(progress.generatedChunks, totalChunks);
  const decoratedRatio = ratio(progress.decoratedChunks, totalChunks);
  const litRatio = ratio(progress.litChunks, totalChunks);
  const meshedRatio = ratio(progress.meshedChunks, totalChunks);
  const centerMeshRatio = progress.center.meshed ? 1 : 0;
  const renderedRatio = progress.center.drawn ? 1 : 0;
  progress.percent = Math.max(0, Math.min(100, Math.floor((
    storageRatio * 14 +
    generatedRatio * 22 +
    decoratedRatio * 10 +
    litRatio * 20 +
    meshedRatio * 8 +
    centerMeshRatio * 14 +
    renderedRatio * 12
  ))));
  const surroundingReady = progress.surrounding.total === 0 || (
    progress.surrounding.storageReady === progress.surrounding.total &&
    progress.surrounding.generated === progress.surrounding.total &&
    progress.surrounding.lit === progress.surrounding.total
  );
  const centerReady = (
    progress.center.storageReady &&
    progress.center.loaded &&
    progress.center.generated &&
    progress.center.decorated &&
    progress.center.lit &&
    progress.center.meshed &&
    progress.center.renderable &&
    !progress.webglContextLost
  );
  progress.ready = (
    centerReady &&
    surroundingReady
  );
  progress.center.ready = centerReady;
  progress.surrounding.ready = surroundingReady;
  progress.stallReason = progress.ready ? null : initialWorldLoadStallReason(progress);
  if (progress.ready) progress.percent = 100;
  return progress;
}

export function initialWorldLoadStatus(progress = {}) {
  switch (progress.stallReason ?? initialWorldLoadStallReason(progress)) {
    case "waitingForWorld":
      return "Preparing level";
    case "storage":
      return "Reading chunks";
    case "generation":
      return "Generating terrain";
    case "decoration":
      return "Decorating terrain";
    case "lighting":
      return "Lighting terrain";
    case "meshing":
      return "Building spawn mesh";
    case "render":
      return "Rendering spawn";
    case "webglContextLost":
      return "Recovering graphics context";
    default:
      return "Joining world";
  }
}

export function initialWorldLoadPhase(progress = null) {
  const stepCount = 7;
  if (!progress) {
    return createInitialWorldLoadPhase(1, stepCount, "Preparing level", 0, 1);
  }

  const totalChunks = Math.max(1, Math.floor(Number(progress.totalChunks) || 1));
  switch (progress.stallReason ?? initialWorldLoadStallReason(progress)) {
    case "waitingForWorld":
      return createInitialWorldLoadPhase(1, stepCount, "Preparing level", 0, 1);
    case "storage":
      return createInitialWorldLoadPhase(2, stepCount, "Reading chunks", progress.storageReadyChunks, totalChunks);
    case "generation":
      return createInitialWorldLoadPhase(3, stepCount, "Generating terrain", progress.generatedChunks, totalChunks);
    case "decoration":
      return createInitialWorldLoadPhase(4, stepCount, "Decorating terrain", progress.decoratedChunks, totalChunks);
    case "lighting": {
      const lightingDisplay = normalizeLightingDisplay(progress.lightingDisplay, progress.litChunks, totalChunks);
      return createInitialWorldLoadPhase(
        5,
        stepCount,
        "Lighting terrain",
        lightingDisplay.count,
        lightingDisplay.total,
        {
          percent: lightingDisplay.percent,
          phasePercent: lightingDisplay.percent,
          detailLabel: lightingDisplay.label,
          detailCount: lightingDisplay.stageCount,
          detailTotal: lightingDisplay.stageTotal,
          detailPercent: lightingDisplay.stagePercent,
          stageCount: lightingDisplay.stageCount,
          stageTotal: lightingDisplay.stageTotal,
          chunkCount: lightingDisplay.chunksLit,
          chunkTotal: lightingDisplay.chunksTotal,
        },
      );
    }
    case "meshing":
      return createInitialWorldLoadPhase(6, stepCount, "Building spawn mesh", centerMeshProgress(progress), 2);
    case "render":
      return createInitialWorldLoadPhase(6, stepCount, "Building spawn mesh", centerMeshProgress(progress), 2);
    case "webglContextLost":
      return createInitialWorldLoadPhase(7, stepCount, "Recovering graphics context", 0, 1);
    default: {
      const readyHold = readyHoldProgress(progress);
      return createInitialWorldLoadPhase(7, stepCount, "Joining world", readyHold.count, readyHold.total);
    }
  }
}

export function formatInitialWorldLoadProgress(progress = null) {
  const phase = initialWorldLoadPhase(progress);
  const count = phase.detailCount ?? phase.count;
  const total = phase.detailTotal ?? phase.total;
  const percent = phase.detailPercent ?? phase.percent;
  let detail = `Step ${phase.step}/${phase.stepCount} - ${phase.label}`;
  if (phase.detailLabel) detail += `: ${phase.detailLabel}`;
  detail += ` ${count}/${total} - ${percent}%`;
  return detail;
}

export function initialWorldLoadDisplayPercent(progress = null) {
  const phase = initialWorldLoadPhase(progress);
  const stepCount = positiveInteger(phase.stepCount, 1);
  const step = Math.max(1, Math.min(stepCount, positiveInteger(phase.step, 1)));
  const phasePercent = phase.phasePercent ?? phase.percent;
  return clampPercent((((step - 1) + (clampPercent(phasePercent) / 100)) / stepCount) * 100);
}

function createInitialWorldLoadPhase(step, stepCount, label, count, total, extra = {}) {
  const normalizedTotal = Math.max(1, Math.floor(Number(total) || 1));
  const normalizedCount = Math.max(0, Math.min(
    normalizedTotal,
    Math.floor(Number(count) || 0),
  ));
  return {
    step,
    stepCount,
    label,
    count: normalizedCount,
    total: normalizedTotal,
    percent: Math.max(0, Math.min(100, Math.floor((normalizedCount / normalizedTotal) * 100))),
    phasePercent: Math.max(0, Math.min(100, Math.floor((normalizedCount / normalizedTotal) * 100))),
    detailCount: normalizedCount,
    detailTotal: normalizedTotal,
    detailPercent: Math.max(0, Math.min(100, Math.floor((normalizedCount / normalizedTotal) * 100))),
    ...extra,
  };
}

function centerMeshProgress(progress = {}) {
  if (progress.center?.renderable) return 2;
  if (progress.center?.meshed) return 1;
  return 0;
}

function readyHoldProgress(progress = {}) {
  const total = positiveInteger(progress.requiredReadyFrames, 1);
  if (!progress.ready) return { count: 0, total };
  if (progress.readyFrames == null) return { count: total, total };
  return {
    count: Math.min(total, nonNegativeInteger(progress.readyFrames)),
    total,
  };
}

function normalizeLightingDisplay(display = null, litChunks = 0, totalChunks = 1) {
  const chunksTotal = positiveInteger(display?.chunksTotal ?? totalChunks, 1);
  const chunksLit = Math.min(chunksTotal, nonNegativeInteger(display?.chunksLit ?? litChunks));
  const percent = clampPercent(display?.percent ?? (ratio(chunksLit, chunksTotal) * 100));
  const total = positiveInteger(display?.total, 1000);
  const count = Math.min(total, nonNegativeInteger(display?.count ?? Math.floor((percent / 100) * total)));
  const stageTotal = positiveInteger(display?.stageTotal ?? chunksTotal, 1);
  const stageCount = Math.min(stageTotal, nonNegativeInteger(display?.stageCount ?? chunksLit));
  const stagePercent = clampPercent(display?.stagePercent ?? (ratio(stageCount, stageTotal) * 100));

  return {
    label: typeof display?.label === "string" && display.label ? display.label : "Finalizing chunks",
    count,
    total,
    percent,
    stageCount,
    stageTotal,
    stagePercent,
    chunksLit,
    chunksTotal,
    queue: nonNegativeInteger(display?.queue),
    sectionQueue: nonNegativeInteger(display?.sectionQueue),
    localQueue: nonNegativeInteger(display?.localQueue),
    deferredBoundaryQueue: nonNegativeInteger(display?.deferredBoundaryQueue),
    budget: nonNegativeInteger(display?.budget),
  };
}

function nonNegativeInteger(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

function optionalNonNegativeInteger(value) {
  return value == null ? null : nonNegativeInteger(value);
}

function positiveInteger(value, fallback = 1) {
  const number = Math.floor(Number(value) || 0);
  return number > 0 ? number : fallback;
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.floor(Number(value) || 0)));
}

function ratio(value, total) {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, value / total));
}

function createCenterProgress() {
  return {
    storageReady: false,
    loaded: false,
    generated: false,
    decorated: false,
    lit: false,
    meshed: false,
    renderable: false,
    drawn: false,
    ready: false,
  };
}

function createSurroundingProgress(total = 0) {
  return {
    total,
    storageReady: 0,
    loaded: 0,
    generated: 0,
    decorated: 0,
    lit: 0,
    meshed: 0,
    ready: total === 0,
  };
}

function initialWorldLoadStallReason(progress = {}) {
  const center = progress.center ?? {};
  const surrounding = progress.surrounding ?? {};
  const surroundingTotal = Math.max(0, Number(surrounding.total) || 0);
  if (!center.loaded && !center.storageReady && (progress.totalChunks ?? 0) <= 0) return "waitingForWorld";
  if (progress.webglContextLost) return "webglContextLost";
  if (!center.storageReady || (surrounding.storageReady ?? 0) < surroundingTotal) return "storage";
  if (!center.generated || (surrounding.generated ?? 0) < surroundingTotal) return "generation";
  if ((progress.decoratedChunks ?? 0) < (progress.totalChunks ?? 0)) return "decoration";
  if (!center.lit || (surrounding.lit ?? 0) < surroundingTotal) return "lighting";
  if (!center.meshed) return "meshing";
  if (!center.renderable) return "render";
  return null;
}

function chunkHasDrawableRenderState(chunk) {
  const sections = chunk?.renderState?.sections;
  if (!Array.isArray(sections)) return false;

  for (const sectionState of sections) {
    if (!sectionState) continue;
    if ((sectionState.opaque?.count ?? 0) > 0) return true;
    if ((sectionState.transparent?.count ?? 0) > 0) return true;
  }
  return false;
}

function chunkCoordsForPosition(position = [0, 0, 0]) {
  return {
    cx: Math.floor(Math.floor(Number(position?.[0]) || 0) / CHUNK_SIZE),
    cz: Math.floor(Math.floor(Number(position?.[2]) || 0) / CHUNK_SIZE),
  };
}
