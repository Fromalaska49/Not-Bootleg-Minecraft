import { getBlock } from "../world/blocks.js";
import { getItemStackDisplayName } from "../world/itemDisplay.js";
import { normalizeItemStack } from "../world/inventory.js";
import { createItemIconElement } from "./itemIcon.js";

const DEBUG_UPDATE_INTERVAL_SECONDS = 0.25;
const DEBUG_COST_THRESHOLD_MS = 4;
const DEBUG_THROTTLED_UPDATE_INTERVAL_SECONDS = 1;
const DEBUG_THROTTLE_RECOVERY_SAMPLE_COUNT = 3;
const DEBUG_THROTTLED_MAX_LINES = 18;
const DEBUG_MAX_LINES = 64;
const DEBUG_MAX_LINE_LENGTH = 1024;
const CHUNK_RETENTION_TREND_SAMPLE_COUNT = 12;
const CHUNK_RETENTION_MIN_TREND_SAMPLES = 4;
const CHUNK_RETENTION_SUSPECTED_LEAK_SAMPLE_COUNT = 4;
const CHUNK_RETENTION_NEAR_ZERO_DELTA = 1;
const NOTICE_SECONDS = 2;

function createMeterCells(element, className) {
  if (!element) return [];

  element.replaceChildren();
  const cells = [];

  for (let i = 0; i < 10; i += 1) {
    const cell = document.createElement("span");
    cell.className = `meter-cell ${className}`;
    cells.push(cell);
  }

  element.append(...cells);
  return cells;
}

function updateMeterCells(cells, value, className, previousFilledCells) {
  const filledCells = Math.max(0, Math.min(10, Math.ceil((Number(value) || 0) / 2)));
  if (filledCells === previousFilledCells) return filledCells;

  for (let i = 0; i < cells.length; i += 1) {
    const nextClassName = `meter-cell ${className}${i < filledCells ? " full" : ""}`;
    if (cells[i].className !== nextClassName) {
      cells[i].className = nextClassName;
    }
  }

  return filledCells;
}

function setTextIfChanged(element, text) {
  if (!element || element.textContent === text) return false;

  element.textContent = text;
  return true;
}

function terrainBlockerHudLabel(pipeline = {}) {
  if (pipeline.label) return pipeline.label;

  switch (pipeline.blocker ?? pipeline.stage) {
    case "storage":
    case "generation":
    case "decoration":
    case "lighting":
    case "none":
      return pipeline.blocker ?? pipeline.stage;
    case "lightDirty":
    case "lightPropagationPending":
      return "lighting";
    case "meshBuild":
    case "meshWorkerUnavailable":
    case "meshWorkerSaturated":
    case "mesh worker":
      return "mesh worker";
    case "meshUpload":
    case "upload":
      return "mesh upload";
    case "webglContextLost":
      return "WebGL context lost";
    case "drawableStateMismatch":
    case "drawable-state mismatch":
    case "drawable mismatch":
      return "drawable mismatch";
    default:
      return pipeline.stage ?? pipeline.blocker ?? "none";
  }
}

export class Hud {
  constructor(options = {}) {
    const { debugCostThresholdMs = DEBUG_COST_THRESHOLD_MS } = options ?? {};
    this.fps = document.getElementById("fps");
    this.position = document.getElementById("position");
    this.chunks = document.getElementById("chunks");
    this.target = document.getElementById("target");
    this.saveState = document.getElementById("saveState");
    this.notice = document.getElementById("notice");
    this.hotbar = document.getElementById("hotbar");
    this.health = document.getElementById("health");
    this.hunger = document.getElementById("hunger");
    this.debugOverlay = document.getElementById("debugOverlay");
    this.lastSavedAt = null;
    this.saveMessage = "Unsaved";
    this.debugVisible = false;
    this.debugUpdateTimer = 0;
    this.noticeTimer = 0;
    this.healthCells = createMeterCells(this.health, "health");
    this.hungerCells = createMeterCells(this.hunger, "hunger");
    this.healthFilledCells = -1;
    this.hungerFilledCells = -1;
    this.lastSaveStateKey = null;
    this.lastSaveStateText = "";
    this.debugLineNodes = [];
    this.debugLineValues = [];
    this.debugLineBuffer = [];
    this.debugFilteredLineBuffer = [];
    this.debugCostThresholdMs = normalizeDebugCostThresholdMs(debugCostThresholdMs);
    this.debugStats = createDebugStats(false, this.debugCostThresholdMs);
    this.chunkRetentionTrend = createChunkRetentionTrendState();
  }

  setHotbar(stacks, selectedSlot) {
    this.hotbar.replaceChildren();

    stacks.forEach((entry, index) => {
      const stack = normalizeItemStack(entry);
      const slot = document.createElement("div");
      slot.className = `hotbar-slot${index === selectedSlot ? " selected" : ""}`;
      slot.title = stack ? getItemStackDisplayName(stack) : "Empty";

      const key = document.createElement("span");
      key.className = "hotbar-key";
      key.textContent = String(index + 1);

      const children = [key];
      if (stack) {
        children.push(createItemIconElement(stack, "hotbar-item-icon"));

        if (stack.count > 1) {
          const count = document.createElement("span");
          count.className = "hotbar-count";
          count.textContent = String(stack.count);
          children.push(count);
        }
      }

      slot.append(...children);
      this.hotbar.append(slot);
    });
  }

  markSaved(savedAt) {
    this.lastSavedAt = savedAt;
    this.saveMessage = null;
  }

  setSaveMessage(message) {
    this.lastSavedAt = null;
    this.saveMessage = message;
  }

  update({ fps, player, chunkCount, targetId, debug = null, dt = 0 }) {
    const [x, y, z] = player.position;
    setTextIfChanged(this.fps, `${Math.round(fps)} FPS`);
    setTextIfChanged(this.position, `${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`);
    setTextIfChanged(this.chunks, `${chunkCount} chunks`);
    setTextIfChanged(this.target, getBlock(targetId ?? 0).name);
    setTextIfChanged(this.saveState, this.getSaveStateText());
    this.updateNotice(dt);

    this.healthFilledCells = updateMeterCells(this.healthCells, player.health, "health", this.healthFilledCells);
    this.hungerFilledCells = updateMeterCells(this.hungerCells, player.hunger, "hunger", this.hungerFilledCells);

    this.updateDebugOverlay(debug, dt);
  }

  getSaveStateText() {
    const key = this.saveMessage ?? this.lastSavedAt ?? "Unsaved";
    if (key === this.lastSaveStateKey) return this.lastSaveStateText;

    this.lastSaveStateKey = key;
    this.lastSaveStateText = this.saveMessage
      || (this.lastSavedAt ? `Saved ${new Date(this.lastSavedAt).toLocaleTimeString()}` : "Unsaved");
    return this.lastSaveStateText;
  }

  setDebugVisible(visible) {
    this.debugVisible = visible;
    this.resetDebugStats();
    if (!this.debugOverlay) return;

    this.debugOverlay.classList.toggle("hidden", !visible);
    this.debugOverlay.setAttribute("aria-hidden", String(!visible));
    if (visible) {
      this.adoptDebugLineNodes();
      this.debugUpdateTimer = this.getDebugUpdateIntervalSeconds();
    }
    if (!visible) {
      this.clearDebugLines();
      this.debugUpdateTimer = 0;
    }
  }

  showNotice(message, duration = NOTICE_SECONDS) {
    if (!this.notice) return;

    this.notice.textContent = message;
    this.noticeTimer = duration;
  }

  updateNotice(dt) {
    if (!this.notice || this.noticeTimer <= 0) return;

    this.noticeTimer = Math.max(0, this.noticeTimer - dt);
    if (this.noticeTimer === 0) {
      this.notice.textContent = "";
    }
  }

  updateDebugOverlay(debug, dt) {
    if (!this.debugOverlay || !this.debugVisible || !debug) return;

    const updateInterval = this.getDebugUpdateIntervalSeconds();
    this.debugStats.updateIntervalSeconds = updateInterval;
    this.debugUpdateTimer += Math.max(0, Number(dt) || 0);
    if (this.debugUpdateTimer < updateInterval) {
      this.debugStats.skippedFrames += 1;
      return;
    }
    this.debugUpdateTimer = 0;
    const startTime = nowMs();

    const metrics = typeof debug === "function" ? debug() : debug;
    if (typeof debug === "function") this.debugStats.metricBuilds += 1;
    if (!metrics) return;

    const sampledMetrics = addChunkRetentionTrendWarning(metrics, this.chunkRetentionTrend);
    const lines = formatDebugLines(sampledMetrics, this.debugLineBuffer);
    const fullLineCount = lines.length;
    const displayLines = prepareDebugLinesForDisplay(lines, this.debugStats, this.debugFilteredLineBuffer);
    const uncappedLineCount = displayLines.length;
    normalizeDebugLines(displayLines);
    this.ensureDebugLineNodes(displayLines.length);
    let changedLines = 0;

    for (let index = 0; index < displayLines.length; index += 1) {
      const nextValue = displayLines[index];
      const node = this.debugLineNodes[index];
      const wasHidden = node.hidden === true;
      node.hidden = false;
      if (this.debugLineValues[index] === nextValue) {
        if (wasHidden) changedLines += 1;
        continue;
      }

      this.debugLineValues[index] = nextValue;
      node.textContent = nextValue;
      changedLines += 1;
    }

    for (let index = displayLines.length; index < this.debugLineNodes.length; index += 1) {
      const node = this.debugLineNodes[index];
      const wasHidden = node.hidden === true;
      node.hidden = true;
      if (this.debugLineValues[index] === "") {
        if (!wasHidden) changedLines += 1;
        continue;
      }
      this.debugLineValues[index] = "";
      node.textContent = "";
      changedLines += 1;
    }

    const elapsed = nowMs() - startTime;
    this.debugStats.updates += 1;
    this.debugStats.changedLines = changedLines;
    this.debugStats.lineCount = displayLines.length;
    this.debugStats.fullLineCount = fullLineCount;
    this.debugStats.renderedLineCount = displayLines.length;
    this.debugStats.domUpdates += changedLines;
    this.debugStats.lastUpdateTimeMs = elapsed;
    this.debugStats.totalUpdateTimeMs += elapsed;
    this.debugStats.maxLineLength = maxDebugLineLength(displayLines);
    this.debugStats.truncatedLines = countTruncatedDebugLines(displayLines);
    this.debugStats.cappedLines = Math.max(0, uncappedLineCount - displayLines.length);
    updateDebugHudThrottleState(this.debugStats, elapsed, this.debugCostThresholdMs);
  }

  willSampleDebugOverlay(dt = 0) {
    const updateInterval = this.getDebugUpdateIntervalSeconds();
    return Boolean(
      this.debugOverlay &&
      this.debugVisible &&
      this.debugUpdateTimer + Math.max(0, Number(dt) || 0) >= updateInterval
    );
  }

  getDebugUpdateIntervalSeconds() {
    return this.debugStats?.throttled
      ? DEBUG_THROTTLED_UPDATE_INTERVAL_SECONDS
      : DEBUG_UPDATE_INTERVAL_SECONDS;
  }

  setDebugCostThresholdMs(value) {
    this.debugCostThresholdMs = normalizeDebugCostThresholdMs(value);
    this.debugStats.costThresholdMs = this.debugCostThresholdMs;
  }

  getBlockName(id) {
    return getBlock(id).name;
  }

  ensureDebugLineNodes(count) {
    this.adoptDebugLineNodes();
    while (this.debugLineNodes.length < count) {
      const line = document.createElement("span");
      line.className = "debug-line";
      line.hidden = true;
      this.debugLineNodes.push(line);
      this.debugLineValues.push("");
      this.debugOverlay.append(line);
    }
  }

  adoptDebugLineNodes() {
    if (this.debugLineNodes.length > 0 || !this.debugOverlay?.children) return;

    for (const child of this.debugOverlay.children) {
      this.debugLineNodes.push(child);
      this.debugLineValues.push(child.textContent ?? "");
    }
  }

  clearDebugLines() {
    for (let index = 0; index < this.debugLineNodes.length; index += 1) {
      this.debugLineValues[index] = "";
      this.debugLineNodes[index].textContent = "";
      this.debugLineNodes[index].hidden = true;
    }
    this.debugLineBuffer.length = 0;
    this.debugFilteredLineBuffer.length = 0;
    this.debugStats.changedLines = 0;
    this.debugStats.lineCount = 0;
    this.debugStats.renderedLineCount = 0;
  }

  resetDebugStats() {
    this.debugStats = createDebugStats(this.debugVisible, this.debugCostThresholdMs);
    this.chunkRetentionTrend = createChunkRetentionTrendState();
  }

  getDebugStats() {
    return { ...this.debugStats };
  }
}

function createDebugStats(visible, costThresholdMs = DEBUG_COST_THRESHOLD_MS) {
  return {
    visible,
    updateIntervalSeconds: DEBUG_UPDATE_INTERVAL_SECONDS,
    throttledUpdateIntervalSeconds: DEBUG_THROTTLED_UPDATE_INTERVAL_SECONDS,
    costThresholdMs: normalizeDebugCostThresholdMs(costThresholdMs),
    throttled: false,
    throttleReason: "none",
    throttleRecoveryUpdates: 0,
    throttleEvents: 0,
    detailMode: "full",
    skippedLineGroups: "none",
    skippedVerboseLines: 0,
    fullLineCount: 0,
    renderedLineCount: 0,
    maxLines: DEBUG_MAX_LINES,
    maxLineLengthLimit: DEBUG_MAX_LINE_LENGTH,
    updates: 0,
    skippedFrames: 0,
    metricBuilds: 0,
    domUpdates: 0,
    changedLines: 0,
    lineCount: 0,
    maxLineLength: 0,
    truncatedLines: 0,
    cappedLines: 0,
    lastUpdateTimeMs: 0,
    totalUpdateTimeMs: 0,
  };
}

function normalizeDebugCostThresholdMs(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : DEBUG_COST_THRESHOLD_MS;
}

function updateDebugHudThrottleState(stats, elapsedMs, thresholdMs) {
  const normalizedThresholdMs = normalizeDebugCostThresholdMs(thresholdMs);
  const wasThrottled = stats.throttled;
  stats.costThresholdMs = normalizedThresholdMs;

  if (elapsedMs >= normalizedThresholdMs) {
    stats.throttled = true;
    stats.throttleReason = "cost-threshold";
    stats.throttleRecoveryUpdates = 0;
    if (!wasThrottled) stats.throttleEvents += 1;
  } else if (stats.throttled) {
    stats.throttleRecoveryUpdates += 1;
    if (stats.throttleRecoveryUpdates >= DEBUG_THROTTLE_RECOVERY_SAMPLE_COUNT) {
      stats.throttled = false;
      stats.throttleReason = "none";
      stats.throttleRecoveryUpdates = 0;
    } else {
      stats.throttleReason = "cooldown";
    }
  } else {
    stats.throttleReason = "none";
    stats.throttleRecoveryUpdates = 0;
  }

  stats.updateIntervalSeconds = stats.throttled
    ? DEBUG_THROTTLED_UPDATE_INTERVAL_SECONDS
    : DEBUG_UPDATE_INTERVAL_SECONDS;
}

function prepareDebugLinesForDisplay(lines, stats, out) {
  if (!stats.throttled) {
    stats.detailMode = "full";
    stats.skippedLineGroups = "none";
    stats.skippedVerboseLines = 0;
    return lines;
  }

  out.length = 0;
  let skippedVerboseLines = 0;
  for (const line of lines) {
    if (isHighPriorityDebugLine(line)) {
      out.push(line);
    } else {
      skippedVerboseLines += 1;
    }
  }

  if (out.length > DEBUG_THROTTLED_MAX_LINES) {
    skippedVerboseLines += out.length - DEBUG_THROTTLED_MAX_LINES;
    out.length = DEBUG_THROTTLED_MAX_LINES;
  }

  stats.detailMode = "summary";
  stats.skippedLineGroups = skippedVerboseLines > 0 ? "verbose" : "none";
  stats.skippedVerboseLines = skippedVerboseLines;
  return out;
}

function isHighPriorityDebugLine(line) {
  const text = String(line ?? "");
  return (
    text.startsWith("Performance FPS ") ||
    text.startsWith("Performance sample ") ||
    text.startsWith("Timing work ") ||
    text.startsWith("Chunk pressure ") ||
    text.startsWith("Recovery primary blocker ") ||
    text.startsWith("Performance ratios ") ||
    text.startsWith("Chunk retention ") ||
    text.startsWith("Entity pressure ") ||
    text.startsWith("GPU pressure ") ||
    text.startsWith("GPU terrain classes ") ||
    text.startsWith("Worker pressure ") ||
    text.startsWith("Storage pressure ") ||
    text.startsWith("Storage timing ") ||
    text.startsWith("Scheduler pressure ") ||
    text.startsWith("Debug HUD ") ||
    text.startsWith("Ticks ")
  );
}

function hardRenderBacklogValue(debug = {}, key) {
  return debug.streaming?.hardScope?.[key] ??
    debug.scheduler?.hardRenderBacklog?.[key] ??
    0;
}

function recoveryBlockerDiagnostic({
  debug = {},
  frameBudgetMs = 0,
  debugHudMs = 0,
  storageSyncMs = 0,
  storageAsyncWaitMs = 0,
  lightingMs = 0,
  retainedOverTarget = 0,
  unloadQueuedChunks = 0,
  unloadRemovedChunks = 0,
  protectedUnsavedDirtyChunks = 0,
  retainedBlockedUnsavedDirtyChunks = 0,
  saveQueue = 0,
  saveInFlight = 0,
  requiredStorageQueued = 0,
  requiredStorageInFlight = 0,
  meshRequiredQueued = 0,
  uploadRequiredQueued = 0,
  meshWorkerBusyWorkers = 0,
  meshWorkerCount = 0,
  meshWorkerInFlight = 0,
  meshWorkerUnavailableAttempts = 0,
  terrainGpuOverTargetBytes = 0,
} = {}) {
  const scheduler = debug.scheduler ?? {};
  const render = debug.render ?? {};
  const debugHud = debug.debugHud ?? {};
  const budgetMs = Math.max(1, Number(frameBudgetMs) || 0);
  const debugThresholdMs = Number(debugHud.costThresholdMs ?? DEBUG_COST_THRESHOLD_MS) || DEBUG_COST_THRESHOLD_MS;
  const storageFrameBlockingThresholdMs = Math.max(4, budgetMs * 0.25);
  const lightingThresholdMs = Math.max(4, budgetMs * 0.25);
  const storageAsyncThresholdMs = Math.max(250, budgetMs * 4);
  const recoveryActive =
    scheduler.recoveryMode === true ||
    scheduler.state === "recovery" ||
    scheduler.state === "paused" ||
    scheduler.recoveryPending === true ||
    (scheduler.recoveryBlocker != null && scheduler.recoveryBlocker !== "none") ||
    Number(retainedOverTarget) > 0 ||
    Number(terrainGpuOverTargetBytes) > 0;

  if (!recoveryActive) {
    return {
      id: "none",
      reason: "recovery is progressing or no recovery pressure is active",
    };
  }

  if (Number(storageSyncMs) > storageFrameBlockingThresholdMs) {
    return {
      id: "storage-frame-blocking",
      reason: "synchronous storage/apply/save work exceeds the frame-blocking threshold",
    };
  }

  if (Number(debugHudMs) > debugThresholdMs) {
    return {
      id: "debug-cost",
      reason: "debug HUD sampled update cost exceeds its threshold",
    };
  }

  if (Number(lightingMs) > lightingThresholdMs) {
    return {
      id: "lighting-cost",
      reason: "lighting work exceeds the recovery frame budget share",
    };
  }

  const gpuReleaseQueuedBytes = Number(render.gpuTerrainBufferReleaseQueuedBytes ?? 0) || 0;
  const gpuReleasedBytes = Number(render.gpuTerrainBufferReleasedBytes ?? 0) || 0;
  if (Number(terrainGpuOverTargetBytes) > 0 && gpuReleasedBytes <= 0) {
    return {
      id: "gpu-release-failure",
      reason: gpuReleaseQueuedBytes > 0
        ? "terrain GPU memory is over target but queued releases are not completing"
        : "terrain GPU memory is over target but no release work is queued",
    };
  }

  if (
    Number(retainedOverTarget) > 0 &&
    (Number(protectedUnsavedDirtyChunks) > 0 || Number(retainedBlockedUnsavedDirtyChunks) > 0)
  ) {
    const saveWorkPending = Number(saveQueue) > 0 || Number(saveInFlight) > 0;
    return {
      id: "dirty-save-backlog",
      reason: saveWorkPending
        ? "dirty chunks are protected from unload until save work is acknowledged"
        : "dirty chunks are protected from unload but save work is not queued",
    };
  }

  if (
    Number(retainedOverTarget) > 0 &&
    Number(unloadQueuedChunks) > 0 &&
    Number(unloadRemovedChunks) <= 0
  ) {
    const unloadBudget = Number(scheduler.budgets?.unload ?? 0) || 0;
    return {
      id: unloadBudget <= 0 ? "unload-budget" : "unload-not-removing",
      reason: unloadBudget <= 0
        ? "retained chunks are over target but unload removal has no budget"
        : "retained chunks are queued for unload but removal is not progressing",
    };
  }

  const workerSaturated =
    Number(meshWorkerCount) <= 0 ||
    Number(meshWorkerBusyWorkers) >= Number(meshWorkerCount) ||
    Number(meshWorkerUnavailableAttempts) > 0;
  if (Number(meshRequiredQueued) > 0 && workerSaturated) {
    return {
      id: "required-worker-backlog",
      reason: "required-visible mesh work is waiting behind worker availability",
    };
  }

  if (
    (Number(requiredStorageQueued) > 0 || Number(requiredStorageInFlight) > 0) &&
    Number(storageAsyncWaitMs) > storageAsyncThresholdMs
  ) {
    return {
      id: "storage-async-latency",
      reason: "required-visible storage is waiting on async storage latency, not a frame-blocking slice",
    };
  }

  const schedulerBlocker = scheduler.recoveryBlocker ?? "none";
  if (schedulerBlocker !== "none") {
    return {
      id: schedulerBlocker,
      reason: "scheduler selected this active recovery blocker",
    };
  }

  return {
    id: "watch",
    reason: "recovery pressure is active but no single blocking subsystem dominates",
  };
}

function createChunkRetentionTrendState() {
  return {
    history: [],
    suspectedLeakSamples: 0,
  };
}

function addChunkRetentionTrendWarning(metrics, trendState) {
  const chunkRetentionPressure = metrics?.chunkRetentionPressure;
  if (!chunkRetentionPressure) {
    trendState.history.length = 0;
    trendState.suspectedLeakSamples = 0;
    return metrics;
  }

  const sample = {
    loadedChunks: nonNegativeNumber(chunkRetentionPressure.loadedChunks ?? metrics.totalChunks),
    inRangeChunks: nonNegativeNumber(
      chunkRetentionPressure.inRangeChunks ?? metrics.render?.renderDistanceChunks,
    ),
    visibleChunks: nonNegativeNumber(
      chunkRetentionPressure.visibleChunks ?? metrics.render?.visibleChunks,
    ),
    drawnChunks: nonNegativeNumber(
      chunkRetentionPressure.drawnChunks ?? metrics.render?.drawnChunks ?? metrics.render?.visibleChunks,
    ),
    retainedChunks: nonNegativeNumber(
      chunkRetentionPressure.estimatedRetainedChunks ?? chunkRetentionPressure.retainedChunks,
    ),
    retainedTarget: nonNegativeNumber(chunkRetentionPressure.retainedTarget),
  };
  trendState.history.push(sample);
  while (trendState.history.length > CHUNK_RETENTION_TREND_SAMPLE_COUNT) {
    trendState.history.shift();
  }

  const trend = chunkRetentionTrendDeltas(trendState.history);
  const renderTrendNearZero =
    Math.abs(trend.inRangeChunksDelta) <= CHUNK_RETENTION_NEAR_ZERO_DELTA &&
    Math.abs(trend.visibleChunksDelta) <= CHUNK_RETENTION_NEAR_ZERO_DELTA &&
    Math.abs(trend.drawnChunksDelta) <= CHUNK_RETENTION_NEAR_ZERO_DELTA;
  const suspectedLeakCandidate =
    trend.sampleCount >= CHUNK_RETENTION_MIN_TREND_SAMPLES &&
    sample.retainedTarget > 0 &&
    sample.retainedChunks > sample.retainedTarget &&
    trend.loadedChunksDelta > 0 &&
    renderTrendNearZero;

  trendState.suspectedLeakSamples = suspectedLeakCandidate
    ? trendState.suspectedLeakSamples + 1
    : 0;

  const warningActive =
    trendState.suspectedLeakSamples >= CHUNK_RETENTION_SUSPECTED_LEAK_SAMPLE_COUNT;
  const warning = warningActive
    ? `suspected leak: loaded trend ${formatSignedInt(trend.loadedChunksDelta)} while in-range/visible/drawn trends are near zero over ${trend.sampleCount} samples and retained exceeds target`
    : "none";
  const pressureState = warningActive
    ? "suspected-leak"
    : chunkRetentionPressure.pressureState ?? "normal";

  return {
    ...metrics,
    chunkRetentionPressure: {
      ...chunkRetentionPressure,
      pressureState,
      pressureStateCode: warningActive ? 3 : chunkRetentionPressure.pressureStateCode,
      warning,
      warningActive,
      warningSamples: trendState.suspectedLeakSamples,
      trend: {
        ...trend,
        renderTrendNearZero,
        suspectedLeakCandidate,
        suspectedLeakSamples: trendState.suspectedLeakSamples,
      },
    },
  };
}

function chunkRetentionTrendDeltas(history) {
  const sampleCount = history.length;
  const first = history[0] ?? {};
  const latest = history[sampleCount - 1] ?? first;
  return {
    sampleCount,
    loadedChunksDelta: retentionDelta(latest.loadedChunks, first.loadedChunks),
    inRangeChunksDelta: retentionDelta(latest.inRangeChunks, first.inRangeChunks),
    visibleChunksDelta: retentionDelta(latest.visibleChunks, first.visibleChunks),
    drawnChunksDelta: retentionDelta(latest.drawnChunks, first.drawnChunks),
    retainedChunksDelta: retentionDelta(latest.retainedChunks, first.retainedChunks),
  };
}

function retentionDelta(latest, first) {
  return Math.round((Number(latest) || 0) - (Number(first) || 0));
}

function formatDebugText(debug) {
  return normalizeDebugLines(formatDebugLines(debug, [])).join("\n");
}

function formatDebugLines(debug, out = []) {
  const player = debug.player ?? {};
  const position = Array.isArray(player.position) ? player.position : [0, 0, 0];
  const timing = debug.timing ?? {};
  const render = debug.render ?? {};
  const storage = debug.storage ?? {};
  const debugHud = debug.debugHud ?? {};
  const scheduler = debug.scheduler ?? {};
  const chunkLifecycle = debug.chunkLifecycle ?? {};
  const queues = chunkLifecycle.queues ?? {};
  const processed = chunkLifecycle.processed ?? {};
  const unload = chunkLifecycle.unload ?? {};
  const entities = debug.entities ?? {};
  const generationWorker = debug.generationWorker ?? {};
  const work = debug.work ?? {};
  const graphics = debug.graphics ?? {};
  const chunkRetentionPressure = debug.chunkRetentionPressure ?? {};

  debug = {
    ...debug,
    timing,
    render,
    storage,
    debugHud,
    scheduler,
    chunkLifecycle,
    entities,
    generationWorker,
    work,
    graphics,
    chunkRetentionPressure,
    player: {
      ...player,
      position,
      facing: player.facing ?? "none",
      flying: player.flying ?? false,
      yaw: player.yaw ?? 0,
      pitch: player.pitch ?? 0,
      effects: player.effects ?? null,
    },
  };

  const frameBudgetMs = debug.frameBudgetMs ?? 0;
  const debugHudMs = timing.debugHudMs ?? debugHud.lastUpdateTimeMs ?? 0;
  const storageSyncMs = timing.storageSyncMs ?? storage.frameSyncStorageStepMs ?? storage.lastSyncStorageStepMs ?? storage.largestSyncStorageStepMs ?? 0;
  const storageAsyncWaitMs = timing.storageAsyncWaitMs ?? Math.max(
    storage.chunkLoadLastAsyncWaitMs ?? 0,
    storage.saveLastAsyncWriteMs ?? 0,
    storage.saveLastMetadataReadAsyncWaitMs ?? 0,
    storage.worldListLastAsyncWaitMs ?? 0,
  );
  const storageApplyMs = timing.storageApplyMs ?? storage.chunkLoadLastDeserializeMs ?? storage.chunkLoadLastApplyMs ?? 0;
  const storageReadSyncMs = timing.storageReadSyncMs ?? Math.max(
    storage.chunkLoadLastSyncReadMs ?? 0,
    storage.saveLastMetadataReadSyncMs ?? 0,
    storage.worldListLastSyncReadMs ?? 0,
  );
  const storageWriteSyncMs = timing.storageWriteSyncMs ?? storage.saveLastSyncWriteMs ?? 0;
  const storageReadAsyncWaitMs = timing.storageReadAsyncWaitMs ?? Math.max(
    storage.chunkLoadLastAsyncWaitMs ?? 0,
    storage.saveLastMetadataReadAsyncWaitMs ?? 0,
    storage.worldListLastAsyncWaitMs ?? 0,
  );
  const storageWriteAsyncWaitMs = timing.storageWriteAsyncWaitMs ?? storage.saveLastAsyncWriteMs ?? 0;
  const meshQueue = queues.meshing ?? render.meshQueue ?? 0;
  const uploadQueue = render.meshUploadQueue ?? 0;
  const unloadQueue = queues.unloading ?? unload.queue ?? 0;
  const unloadProcessed = work.unloadProcessed ?? processed.unloadProcessed ?? unload.processed ?? 0;
  const unloadRemoved = work.unloadRemoved ?? processed.unloadRemoved ?? unload.removed ?? 0;
  const unloadEntitiesRemoved = chunkLifecycle.unload?.entitiesRemoved ?? work.unloadEntitiesRemoved ?? 0;
  const unloadEntitiesRemovedHard = chunkLifecycle.unload?.entitiesRemovedHardUnload ??
    work.unloadEntitiesRemovedHardUnload ??
    entities.chunkUnloadHardRemoved ??
    0;
  const unloadEntitiesRemovedRetained = chunkLifecycle.unload?.entitiesRemovedRetainedEviction ??
    work.unloadEntitiesRemovedRetainedEviction ??
    entities.chunkUnloadRetainedRemoved ??
    0;
  const terrainDrawCalls = render.terrainDrawCalls ?? render.drawCalls ?? 0;
  const terrainVertices = render.terrainVertices ?? render.vertices ?? 0;
  const totalGpuBytes = render.gpuTotalBytes ?? (
    (render.gpuTerrainBufferBytes ?? 0) +
    (render.gpuDynamicBufferBytes ?? 0) +
    (render.gpuTextureBytes ?? 0) +
    (render.gpuFramebufferBytes ?? 0) +
    (render.gpuRenderTargetBytes ?? 0)
  );
  const storageQueued = storage.chunkLoadQueued ?? 0;
  const storageInFlight = storage.chunkLoadInFlight ?? 0;
  const storageApplyQueued = storage.chunkLoadApplyQueued ?? 0;
  const saveQueue = chunkLifecycle.save?.queue ?? queues.saving ?? 0;
  const saveInFlight = chunkLifecycle.save?.inFlightRecords ?? queues.savingInFlight ?? 0;
  const scope = debug.streaming?.scope ?? {};
  const loadedChunks = chunkRetentionPressure.loadedChunks ?? debug.totalChunks ?? 0;
  const inRangeChunks = chunkRetentionPressure.inRangeChunks ?? render.renderDistanceChunks ?? 0;
  const visibleChunks = chunkRetentionPressure.visibleChunks ?? render.visibleChunks ?? 0;
  const drawnChunks = chunkRetentionPressure.drawnChunks ?? render.drawnChunks ?? render.visibleChunks ?? 0;
  const retainedChunksEstimate = chunkRetentionPressure.estimatedRetainedChunks ??
    chunkRetentionPressure.retainedChunks ??
    Math.max(0, loadedChunks - inRangeChunks);
  const expectedHardScopeChunks = chunkRetentionPressure.expectedHardScopeChunks ??
    debug.streaming?.hardScope?.hardScopeChunks ??
    scope.expectedHardScopeChunks ??
    inRangeChunks;
  const loadedHardScopeChunks = chunkRetentionPressure.loadedHardScopeChunks ??
    debug.streaming?.hardScope?.hardScopeLoadedChunks ??
    scope.loadedHardScopeChunks ??
    scope.hardChunks ??
    inRangeChunks;
  const missingHardScopeChunks = chunkRetentionPressure.missingHardScopeChunks ??
    Math.max(0, expectedHardScopeChunks - loadedHardScopeChunks);
  const preloadChunksExact = chunkRetentionPressure.preloadChunks ??
    scope.preloadChunks ??
    debug.chunk?.preloadScope ??
    0;
  const retainedChunksExact = chunkRetentionPressure.exactRetainedChunks ??
    scope.retainedChunks ??
    debug.chunk?.retained ??
    debug.streaming?.retained?.chunks ??
    retainedChunksEstimate;
  const inactiveLoadedChunks = chunkRetentionPressure.inactiveLoadedChunks ??
    scope.inactiveChunks ??
    Math.max(0, loadedChunks - loadedHardScopeChunks - preloadChunksExact - retainedChunksExact);
  const retainedTarget = chunkRetentionPressure.retainedTarget ?? 0;
  const retainedPresetTarget = chunkRetentionPressure.retainedPresetTarget ?? retainedTarget;
  const retainedCountCap = chunkRetentionPressure.retainedCountCap ?? retainedTarget;
  const retainedMemoryCap = chunkRetentionPressure.retainedMemoryCap ?? retainedTarget;
  const retainedOverTargetEstimate = chunkRetentionPressure.estimatedRetainedOverTarget ??
    chunkRetentionPressure.retainedOverTarget ??
    0;
  const retainedOverTargetExact = chunkRetentionPressure.exactRetainedOverTarget ??
    Math.max(0, retainedChunksExact - retainedTarget);
  const retentionState = chunkRetentionPressure.pressureState ?? "normal";
  const loadedToInRangeRatio = chunkRetentionPressure.estimatedLoadedToInRangeRatio ??
    chunkRetentionPressure.loadedToInRangeRatio ??
    0;
  const retainedToInRangeRatio = chunkRetentionPressure.estimatedRetainedToInRangeRatio ??
    chunkRetentionPressure.retainedToInRangeRatio ??
    0;
  const exactRetainedToInRangeRatio = chunkRetentionPressure.exactRetainedToInRangeRatio ?? 0;
  const visibleToInRangeRatio = safeRatio(visibleChunks, inRangeChunks);
  const drawnToVisibleRatio = safeRatio(drawnChunks, visibleChunks);
  const renderScopeToRenderRatio = safeRatio(
    timing.renderScopeMs ?? render.renderScopeTimeMs ?? 0,
    debug.renderTimeMs ?? 0,
  );
  const meshUploadToRenderRatio = safeRatio(
    timing.meshUploadMs ?? render.meshUploadTimeMs ?? 0,
    debug.renderTimeMs ?? 0,
  );
  const retentionWarning = chunkRetentionPressure.warning ?? "none";
  const retentionWarningActive = chunkRetentionPressure.warningActive === true &&
    retentionWarning !== "none";
  const retentionTrend = chunkRetentionPressure.trend ?? {};
  const retentionBlocker = chunkRetentionPressure.retentionBlocker ?? "none";
  const retentionBlockerCount = chunkRetentionPressure.retentionBlockerCount ?? 0;
  const unloadQueuedChunks = chunkRetentionPressure.unloadQueuedChunks ?? unloadQueue;
  const unloadMarkedChunks = chunkRetentionPressure.unloadMarkedChunks ?? work.unloadMarked ?? unload.marked ?? 0;
  const unloadRemovedChunks = chunkRetentionPressure.unloadRemovedChunks ?? unloadRemoved;
  const retainedProtectedChunks = chunkRetentionPressure.retainedProtectedChunks ?? unload.retainedProtectedChunks ?? 0;
  const retainedEvictionProtectedChunks =
    chunkRetentionPressure.retainedEvictionProtectedChunks ?? unload.retainedEvictionProtected ?? 0;
  const retainedEvictionBlockedReason =
    chunkRetentionPressure.retainedEvictionBlockedReason ??
    unload.retainedEvictionBlockedReason ??
    "none";
  const retainedEvictionBlockedCount =
    chunkRetentionPressure.retainedEvictionBlockedCount ??
    unload.retainedEvictionBlockedCount ??
    0;
  const protectedUnsavedDirtyChunks =
    chunkRetentionPressure.protectedUnsavedDirtyChunks ??
    unload.protectedUnsavedDirtyChunks ??
    unload.protectedByReason?.unsavedDirty ??
    0;
  const retainedBlockedUnsavedDirtyChunks =
    chunkRetentionPressure.retainedBlockedUnsavedDirtyChunks ??
    unload.retainedProtectedUnsavedDirtyChunks ??
    unload.retainedProtectedByReason?.unsavedDirty ??
    0;
  const terrainGpuTargetBytes =
    scheduler.budgetPressure?.terrainGpuMemoryTargetBytes ??
    render.terrainGpuMemoryTargetBytes ??
    debug.memory?.terrainGpuMemoryTargetBytes ??
    0;
  const terrainGpuOverTargetBytes =
    scheduler.budgetPressure?.terrainGpuMemoryOverTargetBytes ??
    render.terrainGpuMemoryOverTargetBytes ??
    debug.memory?.terrainGpuMemoryOverTargetBytes ??
    0;
  const totalGpuTargetBytes =
    render.gpuTotalTargetBytes ??
    debug.memory?.gpuTotalTargetBytes ??
    scheduler.budgetPressure?.totalGpuMemoryTargetBytes ??
    0;
  const totalGpuOverTargetBytes =
    render.gpuTotalOverTargetBytes ??
    debug.memory?.gpuTotalOverTargetBytes ??
    Math.max(0, totalGpuTargetBytes > 0 ? totalGpuBytes - totalGpuTargetBytes : 0);
  const primaryRecoveryBlocker = recoveryBlockerDiagnostic({
    debug,
    frameBudgetMs,
    debugHudMs,
    storageSyncMs,
    storageAsyncWaitMs,
    lightingMs: timing.lightingMs ?? 0,
    retainedOverTarget: Math.max(retainedOverTargetExact, retainedOverTargetEstimate),
    unloadQueuedChunks,
    unloadRemovedChunks,
    protectedUnsavedDirtyChunks,
    retainedBlockedUnsavedDirtyChunks,
    saveQueue,
    saveInFlight,
    requiredStorageQueued: storage.requiredChunkLoadQueued ?? hardRenderBacklogValue(debug, "storageMissing"),
    requiredStorageInFlight: storage.requiredChunkLoadInFlight ?? hardRenderBacklogValue(debug, "storageInFlight"),
    meshRequiredQueued: render.meshRequiredVisibleQueued ?? hardRenderBacklogValue(debug, "meshMissing"),
    uploadRequiredQueued: render.meshUploadRequiredVisibleQueue ?? hardRenderBacklogValue(debug, "uploadQueuedSections"),
    meshWorkerBusyWorkers: render.meshWorkerBusyWorkers ?? 0,
    meshWorkerCount: render.meshWorkerCount ?? 0,
    meshWorkerInFlight: render.meshWorkerInFlight ?? 0,
    meshWorkerUnavailableAttempts: render.meshWorkerUnavailableAttempts ?? 0,
    terrainGpuOverTargetBytes,
  });
  let index = 0;
  out[index++] = `Performance sample FPS ${Math.round(debug.fps ?? 0)} | frame ${formatMs(debug.frameTimeMs ?? 0)}/${formatMs(frameBudgetMs)} | update ${formatMs(debug.updateTimeMs ?? 0)} | render ${formatMs(debug.renderTimeMs ?? 0)} | debug ${formatMs(debugHudMs)} | over ${debug.overBudgetFrames ?? 0}`;
  out[index++] = `Timing work sampled gen ${formatMs(timing.generationMs ?? 0)} dec ${formatMs(timing.decorationMs ?? 0)} light ${formatMs(timing.lightingMs ?? 0)} mesh prep ${formatMs(timing.meshPrepMs ?? render.meshPrepTimeMs ?? 0)} upload ${formatMs(timing.meshUploadMs ?? render.meshUploadTimeMs ?? 0)} storage frame-blocking ${formatMs(storageSyncMs)} save-ser ${formatMs(timing.saveSerializationMs ?? storage.saveLastSerializationMs ?? 0)} storage async-latency ${formatMs(storageAsyncWaitMs)} asset ${formatMs(timing.assetDecodeMs ?? render.atlasBuildTimeMs ?? 0)}`;
  out[index++] = `Chunk pressure sampled exact loaded ${loadedChunks} hard loaded/expected ${loadedHardScopeChunks}/${expectedHardScopeChunks} missing ${missingHardScopeChunks} preload ${preloadChunksExact} retained ${retainedChunksExact}/${retainedTarget} inactive ${inactiveLoadedChunks} | estimated outside ${retainedChunksEstimate}/${retainedTarget} over ${retainedOverTargetEstimate} state ${retentionState} caps preset/count/mem ${retainedPresetTarget}/${retainedCountCap}/${retainedMemoryCap} ratios estimated ${formatFloat(loadedToInRangeRatio)}/${formatFloat(retainedToInRangeRatio)} exact-retained ${formatFloat(exactRetainedToInRangeRatio)} | queues load ${debug.chunkLoadQueue ?? storageQueued} mesh ${meshQueue} upload ${uploadQueue} unload ${unloadQueue}`;
  out[index++] = `Recovery primary blocker ${primaryRecoveryBlocker.id} | ${primaryRecoveryBlocker.reason} | unload removed ${unloadRemovedChunks} budget ${scheduler.budgets?.unload ?? 0} queued ${unloadQueuedChunks} | dirty save protected ${protectedUnsavedDirtyChunks}/${retainedBlockedUnsavedDirtyChunks} save ${saveQueue}/${saveInFlight} | storage frame-blocking ${formatMs(storageSyncMs)} async-latency ${formatMs(storageAsyncWaitMs)} | gpu terrain over ${formatInt(terrainGpuOverTargetBytes)} release ${formatInt(render.gpuTerrainBufferReleasedBytes ?? 0)}/${formatInt(render.gpuTerrainBufferReleaseQueuedBytes ?? 0)} | debug ${formatMs(debugHudMs)} threshold ${formatMs(debugHud.costThresholdMs ?? DEBUG_COST_THRESHOLD_MS)} | light ${formatMs(timing.lightingMs ?? 0)} | required workers mesh ${render.meshRequiredVisibleQueued ?? hardRenderBacklogValue(debug, "meshMissing")}/${render.meshWorkerInFlight ?? 0} busy ${render.meshWorkerBusyWorkers ?? 0}/${render.meshWorkerCount ?? 0} unavailable ${render.meshWorkerUnavailableAttempts ?? 0}`;
  out[index++] = `Performance ratios sampled visible/in-range ${formatFloat(visibleToInRangeRatio)} drawn/visible ${formatFloat(drawnToVisibleRatio)} estimated-loaded/in-range ${formatFloat(loadedToInRangeRatio)} render-scope/render ${formatFloat(renderScopeToRenderRatio)} mesh-upload/render ${formatFloat(meshUploadToRenderRatio)}`;
  out[index++] = `Chunk retention sampled exact retained ${retainedChunksExact} over ${retainedOverTargetExact} protected ${retainedProtectedChunks} eviction-protected ${retainedEvictionProtectedChunks} blocker ${retentionBlocker} ${retentionBlockerCount} | unload exact queued ${unloadQueuedChunks} marked ${unloadMarkedChunks} removed ${unloadRemovedChunks} evict ${unload.retainedEvictionMarked ?? 0}/${unload.retainedEvictionRemoved ?? 0} blocked ${retainedEvictionBlockedReason} ${retainedEvictionBlockedCount} | estimated loaded ${loadedChunks} in-range ${inRangeChunks} visible ${visibleChunks} drawn ${drawnChunks} outside ${retainedChunksEstimate} trend sampled loaded ${formatSignedInt(retentionTrend.loadedChunksDelta ?? 0)} in-range ${formatSignedInt(retentionTrend.inRangeChunksDelta ?? 0)} visible ${formatSignedInt(retentionTrend.visibleChunksDelta ?? 0)} drawn ${formatSignedInt(retentionTrend.drawnChunksDelta ?? 0)} retained-est ${formatSignedInt(retentionTrend.retainedChunksDelta ?? 0)} samples ${retentionTrend.sampleCount ?? 0}`;
  if (retentionWarningActive) {
    out[index++] = `Chunk retention warning ${retentionWarning} blocker ${retentionBlocker} ${retentionBlockerCount}`;
  }
  out[index++] = `Entity pressure total ${entities.total ?? 0} active ${entities.active ?? 0} inactive ${entities.inactive ?? 0} rendered ${render.entitiesRendered ?? 0} skipped terrain ${render.entitiesSkippedTerrainNotDrawable ?? entities.skippedTerrainNotDrawable ?? 0} preload ${entities.skippedPreloadChunk ?? render.entitiesSkippedPreloadChunk ?? 0} retained ${entities.skippedRetainedChunk ?? render.entitiesSkippedRetainedChunk ?? 0} ticked ${entities.ticked ?? 0} removed tick ${entities.removed ?? 0} sim skip retained ${debug.simulation?.skippedRetainedChunks ?? 0} cells ${entities.chunkCells ?? 0} drop gc total ${entities.droppedItemGcTotal ?? entities.droppedItemGc?.total ?? 0} checked ${entities.droppedItemGcChecked ?? entities.droppedItemGc?.checked ?? 0} eligible ${entities.droppedItemGcEligible ?? entities.droppedItemGc?.eligible ?? 0} removed ${entities.droppedItemGcRemoved ?? entities.droppedItemGc?.removed ?? 0} skipped ${entities.droppedItemGcSkippedByBudget ?? entities.droppedItemGc?.skippedByBudget ?? 0} oldest ${formatFloat(entities.droppedItemGcOldestAgeSeconds ?? entities.droppedItemGc?.oldestAgeSeconds ?? 0)}s chunk unload ${unloadEntitiesRemoved} hard ${unloadEntitiesRemovedHard} retained ${unloadEntitiesRemovedRetained}`;
  out[index++] = `GPU pressure sampled total ${formatInt(totalGpuBytes)} target ${formatBytesOrNone(totalGpuTargetBytes)} over ${formatInt(totalGpuOverTargetBytes)} | terrain ${formatInt(render.gpuTerrainBufferBytes ?? 0)} target ${formatBytesOrNone(terrainGpuTargetBytes)} over ${formatInt(terrainGpuOverTargetBytes)} | dyn ${formatInt(render.gpuDynamicBufferBytes ?? 0)} tex ${formatInt(render.gpuTextureBytes ?? 0)} render-target ${formatInt(render.gpuRenderTargetBytes ?? 0)} | draws ${terrainDrawCalls}/${render.drawCalls ?? terrainDrawCalls} vertices ${formatInt(terrainVertices)} | mesh upload ${formatInt(render.meshUploadBytes ?? 0)} in ${formatMs(render.meshUploadTimeMs ?? 0)} | tex upload ${render.textureUploadEvents ?? 0}/${formatInt(render.textureUploadBytes ?? 0)} in ${formatMs(render.textureUploadTimeMs ?? 0)}`;
  out[index++] = `Worker pressure gen ${generationWorker.busyWorkers ?? 0}/${generationWorker.workerCount ?? 0} in-flight ${generationWorker.inFlight ?? 0} queued ${generationWorker.queued ?? queues.generation ?? 0} stale ${generationWorker.staleResults ?? 0} unavailable ${generationWorker.unavailableAttempts ?? 0} | mesh ${render.meshWorkerBusyWorkers ?? 0}/${render.meshWorkerCount ?? 0} in-flight ${render.meshWorkerInFlight ?? queues.meshingInFlight ?? 0} queued ${meshQueue} stale ${render.meshWorkerStaleResults ?? 0} unavailable ${render.meshWorkerUnavailableAttempts ?? 0}`;
  out[index++] = `Storage pressure exact load ${storageQueued}/${storageInFlight} required ${storage.requiredChunkLoadQueued ?? 0}/${storage.requiredChunkLoadInFlight ?? 0} preload ${storage.preloadChunkLoadQueued ?? 0}/${storage.preloadChunkLoadInFlight ?? 0} apply ${storageApplyQueued}/${storage.chunkLoadApplies ?? 0} started ${storage.chunkLoadStarts ?? work.storageLoadStarted ?? 0} failures ${storage.chunkLoadFailures ?? 0} blocked gen ${storage.storageBlockedGeneration ?? 0} | save ${saveQueue}/${saveInFlight} ack ${storage.saveLastAcknowledgedRecords ?? 0}/${storage.saveAcknowledgedRecords ?? 0} dirty chunks ${chunkLifecycle.save?.dirtyChunks ?? 0} oldest ${formatMs(chunkLifecycle.save?.oldestDirtyAgeMs ?? 0)} protected dirty ${protectedUnsavedDirtyChunks}`;
  out[index++] = `Scheduler pressure ${scheduler.state ?? "base"} tier ${scheduler.tier ?? "base"} reason ${scheduler.reason ?? "base"} throttle ${scheduler.throttleReason ?? "none"} preload ${scheduler.preloadThrottleReason ?? "none"} recovery ${scheduler.recoverySubsystem ?? "none"}/${scheduler.recoveryBlocker ?? "none"} memory ${scheduler.budgetPressureSource ?? "none"} +${scheduler.pressureCleanupBonus ?? 0} | budgets gen ${scheduler.budgets?.generation ?? graphics.generationBudget ?? 0} light ${scheduler.budgets?.lighting ?? graphics.lightingBudget ?? 0} mesh ${scheduler.budgets?.meshBuild ?? graphics.meshBuildBudget ?? 0} upload ${scheduler.budgets?.meshUpload ?? graphics.meshUploadBudget ?? 0} load ${scheduler.budgets?.load ?? graphics.generationBudget ?? 0} unload ${scheduler.budgets?.unload ?? 0} | req ${scheduler.requiredBudgets?.load ?? 0}/${scheduler.requiredBudgets?.generation ?? 0}/${scheduler.requiredBudgets?.meshBuild ?? 0}/${scheduler.requiredBudgets?.meshUpload ?? 0} preload ${scheduler.preloadBudgets?.load ?? 0}/${scheduler.preloadBudgets?.generation ?? 0}/${scheduler.preloadBudgets?.lighting ?? 0}`;
  out[index++] = `FPS ${Math.round(debug.fps)} | Frame ${formatMs(debug.frameTimeMs)} | Sim ${formatMs(debug.updateTimeMs)} | Render ${formatMs(debug.renderTimeMs)} | Over budget ${debug.overBudgetFrames ?? 0}`;
  out[index++] = `Subsystem timing gen ${formatMs(debug.timing?.generationMs ?? 0)} | dec ${formatMs(debug.timing?.decorationMs ?? 0)} | light ${formatMs(debug.timing?.lightingMs ?? 0)} | scope ${formatMs(debug.timing?.renderScopeMs ?? debug.render.renderScopeTimeMs ?? 0)} | frustum ${formatMs(debug.timing?.renderFrustumMs ?? debug.render.frustumTimeMs ?? 0)} | occlusion ${formatMs(debug.timing?.renderOcclusionMs ?? debug.render.occlusionTimeMs ?? 0)} | submit ${formatMs(debug.timing?.renderSubmissionMs ?? debug.render.submissionTimeMs ?? debug.render.renderSubmissionTimeMs ?? 0)} | mesh prep ${formatMs(debug.timing?.meshPrepMs ?? debug.render.meshPrepTimeMs ?? 0)} | worker gen ${formatMs(debug.timing?.workerGenerationMs ?? debug.generationWorker?.workerExecutionTimeMs ?? 0)} | worker mesh ${formatMs(debug.timing?.workerMeshingMs ?? debug.render.meshWorkerExecutionTimeMs ?? 0)}`;
  out[index++] = `Storage timing sampled frame-blocking sync ${formatMs(storageSyncMs)} | apply/deser ${formatMs(storageApplyMs)} read-sync ${formatMs(storageReadSyncMs)} write-sync ${formatMs(storageWriteSyncMs)} save-ser ${formatMs(debug.timing?.saveSerializationMs ?? debug.storage?.saveLastSerializationMs ?? 0)} | async latency wait ${formatMs(storageAsyncWaitMs)} read ${formatMs(storageReadAsyncWaitMs)} write ${formatMs(storageWriteAsyncWaitMs)} | asset ${formatMs(debug.timing?.assetDecodeMs ?? debug.render.atlasBuildTimeMs ?? 0)} | debug ${formatMs(debug.timing?.debugHudMs ?? debug.debugHud?.lastUpdateTimeMs ?? 0)}`;
  out[index++] = `Debug HUD ${debug.debugHud?.visible ? "on" : "off"} | interval ${formatMs((debug.debugHud?.updateIntervalSeconds ?? DEBUG_UPDATE_INTERVAL_SECONDS) * 1000)} | threshold ${formatMs(debug.debugHud?.costThresholdMs ?? DEBUG_COST_THRESHOLD_MS)} | throttle ${debug.debugHud?.throttled ? "on" : "off"} reason ${debug.debugHud?.throttleReason ?? "none"} detail ${debug.debugHud?.detailMode ?? "full"} skipped groups ${debug.debugHud?.skippedLineGroups ?? "none"} verbose ${debug.debugHud?.skippedVerboseLines ?? 0} | updates ${debug.debugHud?.updates ?? 0} | skipped ${debug.debugHud?.skippedFrames ?? 0} | DOM changes ${debug.debugHud?.domUpdates ?? 0} | changed lines ${debug.debugHud?.changedLines ?? 0}/${debug.debugHud?.lineCount ?? 0} | capped ${debug.debugHud?.cappedLines ?? 0} trunc ${debug.debugHud?.truncatedLines ?? 0} | cost ${formatMs(debug.debugHud?.lastUpdateTimeMs ?? 0)}`;
  out[index++] = `Ticks ${debug.simulationSteps}/frame @ ${debug.ticksPerSecond} TPS | Tick #${debug.tick} | Worldgen ${debug.worldgenVersion ?? "?"} ${debug.terrainQuality ?? "balanced"}`;
  out[index++] = `Chunks loaded ${debug.totalChunks} | retained ${debug.render.retainedChunks ?? 0} | in range ${debug.render.renderDistanceChunks ?? 0} | visible ${debug.render.visibleChunks} | drawn ${debug.render.drawnChunks ?? debug.render.visibleChunks} | frustum culled ${debug.render.culledChunks ?? 0} | scope cache ${debug.render.renderScopeCacheHit ? "hit" : "miss"} scanned ${debug.render.renderScopeScannedChunks ?? 0} | traversal skips preload ${debug.render.preloadTraversalSkips ?? 0} retained ${debug.render.retainedTraversalSkips ?? 0} non-hard ${debug.render.nonHardScopeTraversalAttempts ?? 0} | load queue ${debug.chunkLoadQueue} | mesh queue ${debug.render.meshQueue} | upload queue ${debug.render.meshUploadQueue ?? 0} | mesh builds ${debug.render.meshBuilds} | preload ${debug.preload?.directionSource ?? "none"} r${debug.preload?.aheadRadius ?? 0} req ${debug.preload?.chunkRequests ?? 0} load ${debug.preload?.storageStarts ?? 0} backlog ${debug.preload?.backlog ?? 0} hits ${debug.preload?.hits ?? 0}/${debug.preload?.attempts ?? 0}`;
  out[index++] = `Scope classes exact hard loaded/expected ${scope.loadedHardScopeChunks ?? scope.hardChunks ?? debug.chunk?.hardScopeLoaded ?? 0}/${scope.expectedHardScopeChunks ?? debug.streaming?.hardScope?.hardScopeChunks ?? 0} missing ${scope.missingHardScopeChunks ?? 0} preload ${scope.preloadChunks ?? debug.chunk?.preloadScope ?? 0} retained ${scope.retainedChunks ?? debug.chunk?.retained ?? debug.streaming?.retained?.chunks ?? 0} inactive ${scope.inactiveChunks ?? 0} | traversal skips preload ${scope.preloadTraversalSkips ?? debug.render.preloadTraversalSkips ?? 0} retained ${scope.retainedTraversalSkips ?? debug.render.retainedTraversalSkips ?? 0} attempts ${scope.nonHardTraversalAttempts ?? debug.render.nonHardScopeTraversalAttempts ?? 0} | visible attempts preload ${scope.preloadVisibleTraversalAttempts ?? debug.render.preloadVisibleTraversalAttempts ?? 0} retained ${scope.retainedVisibleTraversalAttempts ?? debug.render.retainedVisibleTraversalAttempts ?? 0} non-hard ${scope.nonHardVisibleTraversalAttempts ?? debug.render.nonHardVisibleTraversalAttempts ?? 0}`;
  const scopeWarnings = Array.isArray(scope.warnings) ? [...scope.warnings] : [];
  if (
    (scope.nonHardVisibleTraversalAttempts ?? debug.render.nonHardVisibleTraversalAttempts ?? 0) > 0 &&
    !scopeWarnings.includes("non-hard chunks reached visible traversal")
  ) {
    scopeWarnings.push("non-hard chunks reached visible traversal");
  }
  if (scopeWarnings.length > 0) {
    out[index++] = `Scope warning ${scopeWarnings.join(" | ")}`;
  }
  out[index++] = `Mesh upload sections ${debug.render.meshUploadSections ?? 0} | built waiting ${debug.render.meshBuiltButNotUploaded ?? debug.render.meshUploadQueue ?? 0} priority ${debug.render.requiredUploadQueued ?? debug.render.meshUploadRequiredVisibleQueue ?? 0} immediate ${debug.render.immediateFovUploadQueued ?? debug.render.meshUploadImmediateFovQueue ?? 0} required ${debug.render.meshUploadRequiredVisibleQueue ?? 0} preload ${debug.render.meshUploadPreloadQueue ?? 0} | queued bytes ${formatInt(debug.render.meshUploadQueuedBytes ?? 0)} | bytes ${formatInt(debug.render.meshUploadBytes ?? 0)} | per sec ${formatInt(debug.render.meshUploadBytesPerSecond ?? 0)} | largest ${formatInt(debug.render.meshUploadLargestBytes ?? 0)} | time ${formatMs(debug.render.meshUploadTimeMs ?? 0)} | drawable frame ${debug.render.drawableTransitionFrame ?? -1} | preload data/mesh/defer/upload ${debug.render.meshPreloadDataReady ?? 0}/${debug.render.meshPreloadMeshReady ?? 0}/${debug.render.meshPreloadUploadDeferred ?? 0}/${debug.render.meshPreloadUploaded ?? 0} late/cancel/demo ${debug.render.meshPreloadLateHits ?? 0}/${debug.render.meshPreloadCancellations ?? 0}/${debug.render.meshPreloadDemotions ?? 0}`;
  out[index++] = `Priority work render sort ${formatInt(debug.render.renderSortItems ?? 0)} in ${formatMs(debug.render.renderSortTimeMs ?? 0)} | transparent ${formatInt(debug.render.transparentSortItems ?? 0)} in ${formatMs(debug.render.transparentSortTimeMs ?? 0)} | mesh candidates ${formatInt(debug.render.meshPriorityItems ?? 0)} -> ${formatInt(debug.render.meshPrioritySelected ?? 0)} in ${formatMs(debug.render.meshPriorityTimeMs ?? 0)} | stream offset sort ${formatInt((debug.priority?.distanceSortItems ?? 0) + (debug.priority?.prioritySortItems ?? 0))} in ${formatMs((debug.priority?.distanceSortTimeMs ?? 0) + (debug.priority?.prioritySortTimeMs ?? 0))} cache ${debug.priority?.priorityCacheHits ?? 0}/${debug.priority?.priorityCacheMisses ?? 0}`;
  out[index++] = `Sections allocated ${debug.totalSections ?? 0}/${debug.sectionAllocation?.possible ?? 0} | empty allocated ${debug.emptySections ?? 0} | skipped empty ${debug.render.skippedEmptySections ?? debug.sectionAllocation?.skippedEmpty ?? 0} | in range alloc ${debug.render.renderDistanceAllocatedSections ?? debug.render.renderDistanceSections ?? 0} empty ${debug.render.renderDistanceEmptySections ?? 0} renderable ${debug.render.renderDistanceRenderableSections ?? debug.render.renderDistanceSections ?? 0} | visible ${debug.render.visibleSections ?? 0} | drawn ${debug.render.drawnSections ?? 0} | frustum culled ${debug.render.culledSections ?? 0} | occlusion ${(debug.render.occlusionActive ?? debug.render.occlusionCullingEnabled) ? "on" : "off"} culled ${debug.render.occlusionCulledSections ?? 0} avg ${formatMs(debug.render.occlusionAverageTimeMs ?? 0)}/${formatFloat(debug.render.occlusionAverageCulledSections ?? 0)} ratio ${formatFloat(debug.render.occlusionCulledSectionRatio ?? 0)} cost ${formatFloat(debug.render.occlusionCostRatio ?? 0)} | bytes ${formatInt(debug.sectionAllocation?.allocatedBytes ?? 0)} | alloc ${debug.sectionAllocation?.allocations ?? 0} | pruned ${debug.sectionAllocation?.prunes ?? 0} | skipped payloads ${debug.sectionAllocation?.skippedEmptyPayloads ?? 0}`;
  out[index++] = `Occlusion requested ${onOff(debug.render.occlusionRequested ?? debug.render.sectionOcclusionRequested ?? debug.graphics?.sectionOcclusion)} active ${onOff(debug.render.occlusionActive ?? debug.render.sectionOcclusionActive ?? debug.render.occlusionCullingEnabled)} reason ${debug.render.occlusionDecisionReason ?? debug.render.sectionOcclusionDecisionReason ?? "unknown"} code ${debug.render.occlusionDecisionReasonCode ?? 99} | culled sections ${debug.render.occlusionCulledSections ?? 0} / visible ${debug.render.visibleSections ?? 0} chunks ${debug.render.occlusionCulledChunks ?? 0} | cost ${formatMs(debug.render.occlusionTimeMs ?? 0)} avg ${formatMs(debug.render.occlusionAverageTimeMs ?? 0)} | sample next ${debug.render.occlusionSampleNextFrames ?? debug.render.occlusionSamplingFramesRemaining ?? debug.render.occlusionProbeFramesRemaining ?? 0} mode ${debug.render.occlusionSampleMode ?? "off"} sample ${debug.render.occlusionSampleFrame ?? 0} measuring ${debug.render.occlusionMeasuringFrame ?? 0} normal ${debug.render.occlusionNormalActiveFrame ?? 0} skipped ${debug.render.occlusionSkipSamplingFrames ?? 0}`;
  out[index++] = `Renderable cache hit ${debug.render.renderableSectionCacheHits ?? 0} refresh ${debug.render.renderableSectionCacheRefreshes ?? 0} empty ${debug.render.renderableEmptyChunkSkips ?? debug.render.renderableSectionCacheSkippedEmptyChunks ?? 0} mask ${debug.render.renderableSectionMaskTests ?? 0} scans avoided ${debug.render.renderableSectionScansAvoided ?? debug.render.allocatedSectionScansAvoided ?? 0}`;
  const lightHandoffFresh = Number(debug.render.meshLightDiagnosticsFresh ?? 0) > 0;
  out[index++] = `Light handoff ${lightHandoffFresh ? "sampled" : "stale"} fresh ${lightHandoffFresh ? 1 : 0} skipped ${debug.render.meshLightDiagnosticsSkippedFrames ?? 0} cost ${formatMs(debug.render.meshLightDiagnosticsSampleMs ?? 0)} | frame ${debug.render.meshLightDiagnosticsFrame ?? -1} cached ${debug.render.meshLightDiagnosticsCached ?? 0} | considered ${debug.render.lightHandoffChunksConsidered ?? 0} clean ${debug.render.lightHandoffChunksSkippedClean ?? 0} sections ${debug.render.lightHandoffSectionsScanned ?? 0} samples ${debug.render.lightHandoffDiagnosticSamples ?? 0} | dirty ${debug.render.meshLightDirtyBlockedSections ?? 0} pending ${debug.render.meshLightPropagationPendingSections ?? 0} settled ${debug.render.meshLightSettledSections ?? 0}`;
  out[index++] = `GPU memory terrain ${formatInt(debug.render.gpuTerrainBufferBytes ?? 0)} | released ${formatInt(debug.render.gpuTerrainBufferReleasedBytes ?? 0)}/${formatInt(debug.render.gpuTerrainBufferReleasedBytesTotal ?? 0)} | dyn ${formatInt(debug.render.gpuDynamicBufferBytes ?? 0)} | tex ${formatInt(debug.render.gpuTextureBytes ?? 0)} | atlases ${debug.render.atlasCount ?? debug.render.gpuTextureCount ?? 0} | tex uploads ${debug.render.textureUploadEvents ?? 0}/${formatInt(debug.render.textureUploadBytes ?? 0)} largest ${formatInt(debug.render.textureUploadLargestBytes ?? 0)} | tex alloc storage ${debug.render.textureStorageAllocations ?? 0} image ${debug.render.textureImageAllocations ?? 0} sub ${debug.render.textureSubImageUploads ?? 0} | atlas builds ${debug.render.atlasBuildCount ?? 0} rebuilds ${debug.render.atlasRebuildCount ?? 0} cost ${formatMs(debug.render.atlasBuildTimeMs ?? 0)} | upload cost ${formatMs(debug.render.textureUploadTimeMs ?? 0)} | fb ${formatInt(debug.render.gpuFramebufferBytes ?? 0)} | render-target ${formatInt(debug.render.gpuRenderTargetBytes ?? 0)} | total ${formatInt(debug.render.gpuTotalBytes ?? 0)}`;
  out[index++] = `GPU terrain classes hard ${formatInt(debug.render.gpuTerrainBufferHardBytes ?? 0)} preload ${formatInt(debug.render.gpuTerrainBufferPreloadBytes ?? 0)} retained ${formatInt(debug.render.gpuTerrainBufferRetainedBytes ?? 0)} inactive ${formatInt(debug.render.gpuTerrainBufferInactiveBytes ?? 0)} unknown ${formatInt(debug.render.gpuTerrainBufferUnknownBytes ?? 0)} | release queued ${formatInt(debug.render.gpuTerrainBufferReleaseQueuedBytes ?? 0)}/${formatInt(debug.render.gpuTerrainBufferReleaseQueuedBytesTotal ?? 0)} chunks ${debug.render.gpuTerrainBufferReleaseQueuedChunks ?? 0}/${debug.render.gpuTerrainBufferReleaseQueuedChunksTotal ?? 0} | causes demotion ${formatInt(debug.render.gpuTerrainBufferReleaseDemotionBytes ?? 0)} retained-evict ${formatInt(debug.render.gpuTerrainBufferReleaseRetainedEvictionBytes ?? 0)} hard-unload ${formatInt(debug.render.gpuTerrainBufferReleaseHardUnloadBytes ?? 0)} close ${formatInt(debug.render.gpuTerrainBufferReleaseWorldCloseBytes ?? 0)} stale ${formatInt(debug.render.gpuTerrainBufferReleaseStaleMeshResultBytes ?? 0)} ctx ${formatInt(debug.render.gpuTerrainBufferReleaseContextLossBytes ?? 0)} orphan ${debug.render.gpuTerrainBufferOrphanedChunks ?? 0}/${formatInt(debug.render.gpuTerrainBufferOrphanedBytes ?? 0)} stale-state ${debug.render.gpuTerrainBufferStaleChunks ?? 0}/${formatInt(debug.render.gpuTerrainBufferStaleBytes ?? 0)}`;
  out[index++] = `GPU state programs ${debug.render.shaderProgramSwitches ?? 0} | textures ${debug.render.textureSwitches ?? 0} | blend ${debug.render.blendStateChanges ?? 0} depth ${debug.render.depthMaskChanges ?? 0} | batches ${debug.render.materialBatchCount ?? 0} | terrain draws ${debug.render.terrainDrawCalls ?? debug.render.drawCalls} (opq ${debug.render.terrainOpaqueDrawCalls ?? 0}, trn ${debug.render.terrainTransparentDrawCalls ?? 0}) | terrain vertices opq ${formatInt(debug.render.terrainOpaqueVertices ?? 0)} trn ${formatInt(debug.render.terrainTransparentVertices ?? 0)} | terrain batches opq ${debug.render.terrainOpaqueMaterialBatches ?? 0} trn ${debug.render.terrainTransparentMaterialBatches ?? 0} | terrain time opq ${formatMs(debug.render.terrainOpaqueTimeMs ?? 0)} trn ${formatMs(debug.render.terrainTransparentTimeMs ?? 0)} | terrain state opq p${debug.render.terrainOpaqueShaderProgramSwitches ?? 0}/t${debug.render.terrainOpaqueTextureSwitches ?? 0}/b${debug.render.terrainOpaqueBlendStateChanges ?? 0}/d${debug.render.terrainOpaqueDepthMaskChanges ?? 0} trn p${debug.render.terrainTransparentShaderProgramSwitches ?? 0}/t${debug.render.terrainTransparentTextureSwitches ?? 0}/b${debug.render.terrainTransparentBlendStateChanges ?? 0}/d${debug.render.terrainTransparentDepthMaskChanges ?? 0} | ctx lost ${debug.render.webglContextLossCount ?? 0} | restore ${debug.render.webglContextRestoreAttempts ?? debug.render.webglContextRestoreCount ?? 0}/${debug.render.webglContextRestoreCount ?? 0} fail ${debug.render.webglContextRestoreFailures ?? 0} ${formatMs(debug.render.webglContextRestoreTimeMs ?? 0)} | rebuilt p${debug.render.webglContextLastRestorePrograms ?? 0} d${debug.render.webglContextLastRestoreDynamicBuffers ?? 0} tex${debug.render.webglContextLastRestoreTextures ?? 0} atlas${debug.render.webglContextLastRestoreAtlases ?? 0} terrain${debug.render.webglContextLastRestoreTerrainBuffers ?? 0}/${formatInt(debug.render.webglContextLastRestoreTerrainBytes ?? 0)} vao${debug.render.webglContextLastRestoreVaos ?? 0} rt${debug.render.webglContextLastRestoreRenderTargets ?? 0} | attrs aa ${onOff(debug.render.contextAntialias)} alpha ${onOff(debug.render.contextAlpha)} depth ${onOff(debug.render.contextDepth)} stencil ${onOff(debug.render.contextStencil)} preserve ${onOff(debug.render.contextPreserveDrawingBuffer)} power ${debug.render.contextPowerPreference ?? "default"}`;
  out[index++] = `WebGL v${debug.render.webglContextVersion ?? 1} | WebGL2 ${onOff(debug.render.webgl2Enabled)} | fallback ${onOff(debug.render.webglContextFallbackUsed)} | uniforms ${debug.render.webglUniformUpdates ?? 0} in ${formatMs(debug.render.webglUniformUpdateTimeMs ?? 0)} | VAO ${onOff(debug.render.webglVertexArrayObjectSupported)} used ${onOff(debug.render.webglVertexArrayObjectUsed)} count ${debug.render.webglVertexArrayObjects ?? 0} binds ${debug.render.webglVertexArrayObjectBinds ?? 0} | attrib ptr ${debug.render.webglVertexAttribPointerCalls ?? 0} | immutable tex ${onOff(debug.render.webglImmutableTextureStorageSupported)}/${onOff(debug.render.webglImmutableTextureStorageUsed)} | instancing ${onOff(debug.render.webglInstancingSupported)} draws ${debug.render.webglInstancedDrawCalls ?? 0} | invalidate ${onOff(debug.render.webglFramebufferInvalidationSupported)} calls ${debug.render.webglFramebufferInvalidations ?? 0} | timer query ${onOff(debug.render.webglTimerQuerySupported)}`;
  out[index++] = `WebGL2 matrix UBO ${onOff(debug.render.webglUniformBufferObjectSupported)} | samplers ${onOff(debug.render.webglSamplerObjectSupported)} | tex arrays ${onOff(debug.render.webglTextureArraySupported)} | sync ${onOff(debug.render.webglSyncObjectSupported)} | queries ${onOff(debug.render.webglQueryObjectSupported)} | disabled ${debug.render.webglDisabledCapabilitySummary ?? "none"} | fallback ${debug.render.webglFallbackReason ?? "none"}`;
  out[index++] = `Capabilities WebGL ${onOff(debug.capabilities?.webglAvailable ?? debug.render.webglContextVersion)} | WebGL1 fallback ${onOff(debug.capabilities?.webgl1Available)} | WebGL2 ${onOff(debug.capabilities?.webgl2Available)} | OffscreenCanvas ${onOff(debug.capabilities?.offscreenCanvasAvailable)} | WebGPU ${onOff(debug.capabilities?.webgpuAvailable)} | Wasm ${onOff(debug.capabilities?.webAssemblyAvailable)} | SAB ${onOff(debug.capabilities?.sharedArrayBufferAvailable)} | Atomics ${onOff(debug.capabilities?.atomicsAvailable)} | isolated ${onOff(debug.capabilities?.crossOriginIsolated)} | timer queries ${onOff(debug.capabilities?.timerQueriesSupported)}`;
  const guardrailWarnings = Array.isArray(debug.guardrails?.warnings) ? debug.guardrails.warnings : [];
  if (guardrailWarnings.length > 0) {
    out[index++] = `Performance warnings ${guardrailWarnings.join(" | ")}`;
  }
  out[index++] = `Dirty sections render ${debug.chunkLifecycle?.dirtySections?.render ?? 0} | light ${debug.chunkLifecycle?.dirtySections?.light ?? 0} | save ${debug.chunkLifecycle?.dirtySections?.save ?? 0} | sim ${debug.chunkLifecycle?.dirtySections?.simulation ?? 0} | reasons ${formatDirtyReasons(debug.chunkLifecycle?.dirtyReasons)}`;
  out[index++] = `Work queues gen ${debug.chunkLifecycle?.queues?.generation ?? 0}/${debug.generationWorker?.inFlight ?? debug.chunkLifecycle?.queues?.generationInFlight ?? 0} req ${debug.generationWorker?.queuedRequiredVisible ?? debug.chunkLifecycle?.queues?.generationRequiredVisible ?? 0}/${debug.generationWorker?.inFlightRequiredVisible ?? debug.chunkLifecycle?.queues?.generationInFlightRequiredVisible ?? 0} preload ${debug.generationWorker?.queuedPreload ?? debug.chunkLifecycle?.queues?.generationPreload ?? 0}/${debug.generationWorker?.inFlightPreload ?? debug.chunkLifecycle?.queues?.generationInFlightPreload ?? 0} | dec ${debug.chunkLifecycle?.queues?.decoration ?? 0}/${debug.chunkLifecycle?.queues?.decorationInFlight ?? 0} req ${debug.chunkLifecycle?.queues?.decorationRequiredVisible ?? 0} preload ${debug.chunkLifecycle?.queues?.decorationPreload ?? 0} | light ${debug.chunkLifecycle?.queues?.lighting ?? 0}/${debug.chunkLifecycle?.queues?.lightingInFlight ?? 0} req ${debug.chunkLifecycle?.queues?.lightingRequiredVisible ?? 0} preload ${debug.chunkLifecycle?.queues?.lightingPreload ?? 0} | mesh ${debug.chunkLifecycle?.queues?.meshing ?? debug.render.meshQueue}/${debug.render.meshWorkerInFlight ?? debug.chunkLifecycle?.queues?.meshingInFlight ?? 0} preload ${debug.render.meshPreloadQueued ?? debug.render.meshBackgroundQueued ?? 0}/${debug.render.meshWorkerInFlightPreload ?? 0} | save ${debug.chunkLifecycle?.queues?.saving ?? 0}/${debug.chunkLifecycle?.queues?.savingInFlight ?? 0} | unload ${debug.chunkLifecycle?.queues?.unloading ?? debug.chunkLifecycle?.states?.unloading ?? 0}/${debug.chunkLifecycle?.queues?.unloadingInFlight ?? 0} | sched ${debug.scheduledBlockTicks?.queue ?? debug.chunkLifecycle?.queues?.scheduledBlockTicks ?? 0} | processed gen ${debug.work?.generationStarted ?? debug.chunkLifecycle?.processed?.generationProcessed ?? 0} dec ${debug.work?.decorationProcessed ?? debug.chunkLifecycle?.processed?.decorationProcessed ?? 0} light ${debug.work?.lightingProcessed ?? debug.chunkLifecycle?.processed?.lightingProcessed ?? 0} mesh ${debug.work?.meshBuilds ?? debug.render.meshBuilds ?? 0} upload ${debug.work?.meshUploadSections ?? debug.render.meshUploadSections ?? 0} load ${debug.work?.storageLoadStarted ?? debug.storage?.chunkLoadStarts ?? 0} unload ${debug.work?.unloadProcessed ?? debug.chunkLifecycle?.processed?.unloadProcessed ?? 0}`;
  out[index++] = `Render backlog required storage ${debug.streaming?.hardScope?.storageMissing ?? debug.scheduler?.hardRenderBacklog?.storage ?? 0} gen ${debug.streaming?.hardScope?.generationMissing ?? debug.scheduler?.hardRenderBacklog?.generation ?? 0} dec ${debug.streaming?.hardScope?.decorationMissing ?? debug.scheduler?.hardRenderBacklog?.decoration ?? 0} light ${debug.streaming?.hardScope?.lightingMissing ?? debug.scheduler?.hardRenderBacklog?.lighting ?? 0} mesh ${debug.streaming?.hardScope?.meshMissing ?? debug.scheduler?.hardRenderBacklog?.mesh ?? 0} upload ${debug.streaming?.hardScope?.uploadQueuedSections ?? debug.scheduler?.hardRenderBacklog?.upload ?? 0} | drawable ${debug.streaming?.hardScope?.drawableTerrainChunks ?? 0}/${debug.streaming?.hardScope?.hardScopeChunks ?? debug.streaming?.hardScope?.chunks ?? 0} count-only ${debug.streaming?.hardScope?.countOnlyRenderStateChunks ?? 0} scope mismatch ${debug.streaming?.hardScope?.rendererHardScopeMismatch ?? 0} | preload storage ${debug.streaming?.preload?.storage ?? debug.scheduler?.preloadBacklog?.storage ?? 0}/${debug.streaming?.preload?.storageInFlight ?? 0} gen ${debug.streaming?.preload?.generation ?? debug.scheduler?.preloadBacklog?.generation ?? 0} | zero budget ${formatZeroBudgetBlockers(debug.streaming?.zeroBudgetBlockers ?? debug.scheduler?.zeroBudgetBlockers)}`;
  const immediateFov = debug.streaming?.hardScope?.immediateFov;
  const generalHardScope = debug.streaming?.hardScope?.general;
  const hardLatency = debug.streaming?.hardScope?.latency;
  const immediateLatency = immediateFov?.latency;
  out[index++] = `Immediate FOV backlog chunks ${immediateFov?.chunks ?? 0} storage ${immediateFov?.storageMissing ?? 0} gen ${immediateFov?.generationMissing ?? 0} dec ${immediateFov?.decorationMissing ?? 0} light ${immediateFov?.lightingMissing ?? 0} mesh ${immediateFov?.meshMissing ?? 0} drawable ${immediateFov?.drawableTerrainChunks ?? 0}/${immediateFov?.chunks ?? 0} | center ${debug.chunk?.centerViewBlockedStage ?? "none"} @ ${debug.chunk?.centerViewChunkX ?? 0},${debug.chunk?.centerViewChunkZ ?? 0} | immediate drawable latency ${debug.chunk?.immediateFovDrawableLatencyFrames ?? immediateLatency?.oldestPendingFrames?.drawable ?? 0}f pending ${immediateLatency?.pending?.drawable ?? 0} oldest ${immediateLatency?.oldestPendingFrames?.drawable ?? 0}f | hard-scope latency active ${hardLatency?.activeChunks ?? 0}/${hardLatency?.trackedChunks ?? 0} drawable last/max ${hardLatency?.lastLatencyFrames?.drawable ?? 0}/${hardLatency?.maxLatencyFrames?.drawable ?? 0}f pending ${hardLatency?.pending?.drawable ?? 0} oldest ${hardLatency?.oldestPendingFrames?.drawable ?? 0}f`;
  if (generalHardScope) {
    out[index++] = `General hard-scope backlog chunks ${generalHardScope.chunks ?? 0} storage ${generalHardScope.storageMissing ?? 0} gen ${generalHardScope.generationMissing ?? 0} dec ${generalHardScope.decorationMissing ?? 0} light ${generalHardScope.lightingMissing ?? 0} mesh ${generalHardScope.meshMissing ?? 0} drawable ${generalHardScope.drawableTerrainChunks ?? 0}/${generalHardScope.chunks ?? 0} count-only ${generalHardScope.countOnlyRenderStateChunks ?? 0} total ${generalHardScope.total ?? 0}`;
  }
  const terrainPipeline = debug.streaming?.pipeline;
  if (terrainPipeline) {
    const evidence = terrainPipeline.evidence ?? {};
    const blockerLabel = terrainBlockerHudLabel(terrainPipeline);
    out[index++] = `Terrain blocker ${blockerLabel} (${terrainPipeline.blocker ?? "none"}) | backlog ${terrainPipeline.backlog ?? 0} | ${terrainPipeline.reason ?? "Required-visible terrain pipeline is clear."} | mesh required ${evidence.meshRequiredVisibleQueued ?? debug.render.meshRequiredVisibleQueued ?? 0} upload required ${evidence.meshUploadRequiredVisibleQueue ?? debug.render.meshUploadRequiredVisibleQueue ?? 0} light dirty sections ${evidence.meshLightDirtyBlockedSections ?? debug.render.meshLightDirtyBlockedSections ?? 0} pending light sections ${evidence.meshLightPropagationPendingSections ?? debug.render.meshLightPropagationPendingSections ?? 0} settled light sections ${evidence.meshLightSettledSections ?? debug.render.meshLightSettledSections ?? 0} | drawable ${evidence.drawableTerrainChunks ?? debug.streaming?.hardScope?.drawableTerrainChunks ?? 0}/${evidence.hardScopeChunks ?? debug.streaming?.hardScope?.hardScopeChunks ?? debug.streaming?.hardScope?.chunks ?? 0} count-only ${evidence.countOnlyRenderStateChunks ?? debug.streaming?.hardScope?.countOnlyRenderStateChunks ?? 0} scope mismatch ${evidence.rendererHardScopeMismatch ?? debug.streaming?.hardScope?.rendererHardScopeMismatch ?? 0} | workers ${evidence.meshWorkerBusyWorkers ?? debug.render.meshWorkerBusyWorkers ?? 0}/${evidence.meshWorkerCount ?? debug.render.meshWorkerCount ?? 0} in-flight ${evidence.meshWorkerInFlight ?? debug.render.meshWorkerInFlight ?? 0} unavailable ${evidence.meshWorkerUnavailableAttempts ?? debug.render.meshWorkerUnavailableAttempts ?? 0}`;
  }
  out[index++] = `Candidate cache dec ${debug.chunkLifecycle?.postTerrain?.decorations?.candidates ?? 0} cached ${debug.chunkLifecycle?.postTerrain?.decorations?.cachedCandidates ?? 0} accepted ${debug.chunkLifecycle?.postTerrain?.decorations?.acceptedCandidates ?? 0} neighbor ${debug.chunkLifecycle?.postTerrain?.decorations?.neighborWrites ?? 0} avoided ${debug.chunkLifecycle?.postTerrain?.decorations?.repeatedScansAvoided ?? 0} | structures ${debug.chunkLifecycle?.postTerrain?.structures?.candidates ?? 0} cached ${debug.chunkLifecycle?.postTerrain?.structures?.cachedCandidates ?? 0} accepted ${debug.chunkLifecycle?.postTerrain?.structures?.acceptedCandidates ?? 0} neighbor ${debug.chunkLifecycle?.postTerrain?.structures?.neighborWrites ?? 0} avoided ${debug.chunkLifecycle?.postTerrain?.structures?.repeatedScansAvoided ?? 0}`;
  out[index++] = `Save batches ${debug.chunkLifecycle?.save?.batches ?? 0} | completed ${debug.chunkLifecycle?.save?.completedBatches ?? 0} | queue ${debug.chunkLifecycle?.save?.queue ?? debug.chunkLifecycle?.queues?.saving ?? 0}/${debug.chunkLifecycle?.save?.inFlightRecords ?? debug.chunkLifecycle?.queues?.savingInFlight ?? 0} age q/dirty/flight ${formatMs(debug.chunkLifecycle?.save?.oldestQueuedAgeMs ?? 0)}/${formatMs(debug.chunkLifecycle?.save?.oldestDirtyAgeMs ?? 0)}/${formatMs(debug.chunkLifecycle?.save?.oldestInFlightAgeMs ?? 0)} | dirty ${debug.chunkLifecycle?.save?.dirtyChunks ?? 0} chunks ${debug.chunkLifecycle?.save?.dirtyRecords ?? 0} records blocked ${protectedUnsavedDirtyChunks}/${retainedBlockedUnsavedDirtyChunks} | cleanup priority ${debug.chunkLifecycle?.save?.retainedCleanupPriorityChunks ?? 0}/${debug.chunkLifecycle?.save?.retainedCleanupPriorityRecords ?? 0} ser ${debug.chunkLifecycle?.save?.retainedCleanupSerializedRecords ?? 0} ack ${debug.chunkLifecycle?.save?.retainedCleanupAcknowledgedRecords ?? 0}/${debug.chunkLifecycle?.save?.retainedCleanupAcknowledgedChunks ?? 0} evictable ${debug.chunkLifecycle?.save?.retainedCleanupEvictableChunks ?? 0} | last serialized ${debug.chunkLifecycle?.save?.serializedRecords ?? 0} (${formatInt(debug.chunkLifecycle?.save?.serializedBytes ?? debug.storage?.saveLastSerializedBytes ?? 0)} bytes) | largest step ${formatMs(debug.chunkLifecycle?.save?.largestSerializationStepMs ?? debug.storage?.saveLargestSerializationStepMs ?? 0)} | ack ${debug.storage?.saveLastAcknowledgedRecords ?? 0}/${debug.chunkLifecycle?.save?.acknowledgedRecords ?? debug.chunkLifecycle?.save?.savedRecords ?? 0} | retries ${debug.chunkLifecycle?.save?.retries ?? debug.storage?.saveWriteRetries ?? 0} | stale ${debug.chunkLifecycle?.save?.staleRecords ?? 0} | failed ${debug.chunkLifecycle?.save?.failedRecords ?? debug.storage?.saveFailedRecords ?? 0}`;
  out[index++] = `Storage load queue ${debug.storage?.chunkLoadQueued ?? 0}/${debug.storage?.chunkLoadInFlight ?? 0} required ${debug.storage?.requiredChunkLoadQueued ?? 0}/${debug.storage?.requiredChunkLoadInFlight ?? 0} preload ${debug.storage?.preloadChunkLoadQueued ?? 0}/${debug.storage?.preloadChunkLoadInFlight ?? 0} blocked gen ${debug.storage?.storageBlockedGeneration ?? 0} apply ${debug.storage?.chunkLoadApplyQueued ?? 0}/${debug.storage?.chunkLoadApplies ?? 0} | started ${debug.storage?.chunkLoadStarts ?? debug.work?.storageLoadStarted ?? 0} reads ${debug.storage?.chunkLoadReadStarts ?? 0} @ ${formatMs(debug.storage?.chunkLoadLastReadStartedAtMs ?? 0)} | loaded ${debug.storage?.chunkLoadLoadedChunks ?? 0} | requests ${debug.storage?.chunkLoadRequests ?? 0} | records ${debug.storage?.chunkLoadRecords ?? 0} | failures ${debug.storage?.chunkLoadFailures ?? 0} | read async ${formatMs(debug.storage?.chunkLoadLastAsyncWaitMs ?? 0)} largest ${formatMs(debug.storage?.chunkLoadLargestAsyncWaitMs ?? 0)} sync ${formatMs(debug.storage?.chunkLoadLastSyncReadMs ?? 0)} largest ${formatMs(debug.storage?.chunkLoadLargestSyncReadMs ?? 0)} legacy ${formatMs(debug.storage?.chunkLoadLastReadMs ?? 0)} | deser ${formatMs(debug.storage?.chunkLoadLastDeserializeMs ?? debug.storage?.chunkLoadLastApplyMs ?? 0)} largest ${formatMs(debug.storage?.chunkLoadLargestDeserializeMs ?? 0)} | save ser ${formatMs(debug.storage?.saveLastSerializationMs ?? 0)} largest ${formatMs(debug.storage?.saveLargestSerializationMs ?? 0)} | write async ${formatMs(debug.storage?.saveLastAsyncWriteMs ?? 0)} sync ${formatMs(debug.storage?.saveLastSyncWriteMs ?? 0)} legacy ${formatMs(debug.storage?.saveLastWriteMs ?? 0)} in-flight ${debug.storage?.saveInFlightWrites ?? 0} retries ${debug.storage?.saveWriteRetries ?? 0} ack ${debug.storage?.saveAcknowledgedRecords ?? 0} | list async ${formatMs(debug.storage?.worldListLastAsyncWaitMs ?? 0)} sync ${formatMs(debug.storage?.worldListLastSyncReadMs ?? 0)} records ${debug.storage?.worldListRecords ?? 0} | sync frame/max ${formatMs(debug.storage?.frameSyncStorageStepMs ?? 0)}/${formatMs(debug.storage?.largestSyncStorageStepMs ?? 0)} | parse max ${formatMs(debug.storage?.localJsonLargestParseMs ?? 0)}`;
  out[index++] = `Worker pool gen ${debug.generationWorker?.busyWorkers ?? 0}/${debug.generationWorker?.workerCount ?? 0} max ${debug.generationWorker?.maxWorkers ?? 0} | cache ${debug.generationWorker?.cacheEntries ?? 0}/${debug.generationWorker?.cacheLimit ?? 0} evict ${debug.generationWorker?.cacheEvictions ?? 0} release ${debug.generationWorker?.shutdownReleases ?? 0} | mesh ${debug.render.meshWorkerBusyWorkers ?? 0}/${debug.render.meshWorkerCount ?? 0} max ${debug.render.meshWorkerMaxWorkers ?? 0} | cache ${debug.render.meshWorkerCacheEntries ?? 0}/${debug.render.meshWorkerCacheLimit ?? 0} evict ${debug.render.meshWorkerCacheEvictions ?? 0} release ${debug.render.meshWorkerShutdownReleases ?? 0}`;
  const meshWorkerWarning = debug.render.meshWorkerAvailabilityWarning
    ? ` | warning ${debug.render.meshWorkerAvailabilityWarning}`
    : "";
  out[index++] = `Worker stale gen ${debug.generationWorker?.staleResults ?? 0} | mesh ${debug.render.meshWorkerStaleResults ?? 0} current ${debug.render.meshWorkerStaleCurrentJobResults ?? 0} older ${debug.render.meshWorkerStaleOlderJobResults ?? 0} requeue ${debug.render.meshStaleRequeueNeeded ?? 0} | blocked ${debug.render.meshWorkerBlockedReason ?? "none"} | preload mesh ${debug.render.meshPreloadBuildPaused ? "paused" : "active"} ${debug.render.meshPreloadBuildPausedReason ?? "none"} | failures gen ${debug.generationWorker?.failures ?? 0} | mesh ${debug.render.meshWorkerFailures ?? 0} create ${debug.render.meshWorkerCreationFailures ?? 0} | unavailable gen ${debug.generationWorker?.unavailableAttempts ?? 0} mesh ${debug.render.meshWorkerUnavailableAttempts ?? 0} | fallback gen ${debug.generationWorker?.fallbackRuns ?? 0} | mesh ${debug.render.meshWorkerFallbackRuns ?? 0} required ${debug.render.meshWorkerRequiredVisibleFallbackRuns ?? 0}/${debug.render.meshWorkerRequiredVisibleFallbackSections ?? 0} | recovery ${debug.render.meshWorkerRecoveryAttempts ?? 0}/${debug.render.meshWorkerRecoverySuccesses ?? 0}${meshWorkerWarning}`;
  out[index++] = `Worker bytes gen transfer ${formatInt(debug.generationWorker?.transferredBytes ?? 0)} | return ${formatInt(debug.generationWorker?.returnedBytes ?? 0)} | clone ${formatInt(debug.generationWorker?.clonedBytes ?? 0)} | stale drop ${formatInt(debug.generationWorker?.discardedStaleBytes ?? 0)} | mesh copy ${formatInt(debug.render.meshWorkerCopiedBytes ?? 0)} | transfer ${formatInt(debug.render.meshWorkerTransferredBytes ?? 0)} | return ${formatInt(debug.render.meshWorkerReturnedBytes ?? 0)} | clone ${formatInt(debug.render.meshWorkerClonedBytes ?? 0)} | stale drop ${formatInt(debug.render.meshWorkerDiscardedStaleBytes ?? 0)}`;
  out[index++] = `Chunk states req ${debug.chunkLifecycle?.states?.requested ?? 0} | gen ${debug.chunkLifecycle?.states?.generated ?? 0} | dec ${debug.chunkLifecycle?.states?.decorated ?? 0} | lit ${debug.chunkLifecycle?.states?.lit ?? 0} | mesh ${debug.chunkLifecycle?.states?.meshed ?? 0} | active ${debug.chunkLifecycle?.states?.active ?? 0} | unload ${debug.chunkLifecycle?.states?.unloading ?? 0}`;
  out[index++] = `Scheduler ${debug.scheduler?.state ?? "base"} tier ${debug.scheduler?.tier ?? "base"} reason ${debug.scheduler?.reason ?? "base"} throttle ${debug.scheduler?.throttleReason ?? "none"} preload ${debug.scheduler?.preloadThrottleReason ?? "none"} recovery ${debug.scheduler?.recoverySubsystem ?? "none"}/${debug.scheduler?.recoveryBlocker ?? "none"} memory ${debug.scheduler?.budgetPressureSource ?? "none"} +${debug.scheduler?.pressureCleanupBonus ?? 0} | speed ${formatFloat(debug.scheduler?.playerSpeed ?? 0)} | stationary ${debug.scheduler?.stationaryFrames ?? 0} under ${debug.scheduler?.underBudgetFrames ?? 0} over ${debug.scheduler?.overBudgetFrames ?? 0} | budgets gen ${debug.scheduler?.budgets?.generation ?? debug.graphics?.generationBudget ?? 0} dec ${debug.scheduler?.budgets?.decoration ?? debug.graphics?.decorationBudget ?? 0} light ${debug.scheduler?.budgets?.lighting ?? debug.graphics?.lightingBudget ?? 0} build ${debug.scheduler?.budgets?.meshBuild ?? debug.graphics?.meshBuildBudget ?? 0} upload ${debug.scheduler?.budgets?.meshUpload ?? debug.graphics?.meshUploadBudget ?? 0} load ${debug.scheduler?.budgets?.load ?? debug.graphics?.generationBudget ?? 0} save ${debug.scheduler?.budgets?.save ?? debug.graphics?.saveBudget ?? 0} unload ${debug.scheduler?.budgets?.unload ?? 0} | req load/gen/dec/light/build/upload ${debug.scheduler?.requiredBudgets?.load ?? 0}/${debug.scheduler?.requiredBudgets?.generation ?? 0}/${debug.scheduler?.requiredBudgets?.decoration ?? 0}/${debug.scheduler?.requiredBudgets?.lighting ?? 0}/${debug.scheduler?.requiredBudgets?.meshBuild ?? 0}/${debug.scheduler?.requiredBudgets?.meshUpload ?? 0} | preload load/gen/light ${debug.scheduler?.preloadBudgets?.load ?? 0}/${debug.scheduler?.preloadBudgets?.generation ?? 0}/${debug.scheduler?.preloadBudgets?.lighting ?? 0}`;
  const autoGraphics = debug.graphics?.preset === "auto"
    ? ` auto tier ${debug.autoGraphics?.tier ?? debug.graphics?.autoTier ?? 0}/${debug.autoGraphics?.defaultTier ?? 0} ${debug.autoGraphics?.reason ?? "sampling"} sample ${debug.autoGraphics?.sampleFrames ?? 0}/${debug.autoGraphics?.sampleTargetFrames ?? 0}`
    : "";
  out[index++] = `Graphics ${debug.graphics?.preset ?? "medium"}${autoGraphics} | render ${debug.graphics?.renderDistance ?? 0} | sim ${debug.graphics?.simulationDistance ?? 0} | budgets gen ${debug.graphics?.generationBudget ?? 0} dec ${debug.graphics?.decorationBudget ?? 0} light ${debug.graphics?.lightingBudget ?? 0} build ${debug.graphics?.meshBuildBudget ?? 0} upload ${debug.graphics?.meshUploadBudget ?? 0} save ${debug.graphics?.saveBudget ?? 0} | workers ${debug.graphics?.workerCount ?? 0} | fps cap ${debug.graphics?.frameRateCap ?? 0} | occlusion requested ${onOff(debug.render.occlusionRequested ?? debug.graphics?.sectionOcclusion)} active ${onOff(debug.render.occlusionActive ?? debug.render.occlusionCullingEnabled)} reason ${debug.render.occlusionDecisionReason ?? "unknown"} mode ${debug.render.occlusionSampleMode ?? "off"} | pixel cap ${debug.graphics?.pixelRatioCap ?? 0} | pixel ratio ${formatFloat(debug.render.pixelRatio ?? 1)} | canvas ${debug.render.canvasCssWidth ?? 0}x${debug.render.canvasCssHeight ?? 0} -> ${debug.render.canvasBackingWidth ?? 0}x${debug.render.canvasBackingHeight ?? 0} | pixels ${formatInt(debug.render.canvasPixels ?? 0)}`;
  const unavailableVisuals = debug.visual?.unavailableList && debug.visual.unavailableList !== "none"
    ? ` | unavailable ${debug.visual.unavailableList}`
    : "";
  out[index++] = `Visual clouds ${debug.render.cloudsEnabled ? "on" : "off"} (${debug.render.cloudDrawCalls ?? 0} draws, ${formatInt(debug.render.cloudVertices ?? 0)} verts) | weather ${debug.render.weatherEnabled ? "on" : "off"} (${debug.render.precipitationDrawCalls ?? 0} draws, ${formatInt(debug.render.precipitationVertices ?? 0)} verts) | fog ${debug.render.fogEnabled ? "on" : "off"} | fancy leaves ${debug.render.fancyLeavesEnabled ? "on" : "off"} | smooth light ${debug.render.smoothLightingEnabled ? "on" : "off"} | particles ${visualState(debug.visual?.particlesSupported, debug.render.particlesEnabled)} | terrain ${debug.visual?.terrainQuality ?? debug.terrainQuality ?? "balanced"} step ${debug.visual?.decorationCandidateStep ?? 1} | entity dist ${debug.visual?.entityDistance ?? debug.render.entityRenderDistance ?? 0}${unavailableVisuals}`;
  out[index++] = `Rules mode ${debug.rules?.gameMode ?? "survival"} | difficulty ${debug.rules?.difficulty ?? "normal"} | damage ${debug.rules?.survivalDamage ? "on" : "off"} | hostile mobs ${debug.rules?.hostileMobs ? "on" : "off"}`;
  if (debug.progression) {
    out[index++] = `Progress stats mined ${formatInt(debug.progression.statistics?.blocksMined ?? 0)} | crafted ${formatInt(debug.progression.statistics?.itemsCrafted ?? 0)} | acquired ${formatInt(debug.progression.statistics?.itemsAcquired ?? 0)} | kills ${formatInt(debug.progression.statistics?.mobsKilled ?? 0)} | deaths ${formatInt(debug.progression.statistics?.deaths ?? 0)} | jumps ${formatInt(debug.progression.statistics?.jumps ?? 0)} | distance ${formatFloat(debug.progression.statistics?.distanceTraveled ?? 0)} | play ${formatInt(debug.progression.statistics?.playTimeTicks ?? 0)}t | achievements ${debug.progression.achievementsUnlocked ?? 0}/${debug.progression.achievementsTotal ?? 0}${debug.progression.latestAchievement ? ` latest ${debug.progression.latestAchievement.title}` : ""}`;
    const achievementGraph = formatAchievementGraph(debug.progression.achievementGraph);
    if (achievementGraph) out[index++] = `Achievement graph ${achievementGraph}`;
  }
  out[index++] = `Light queue ${debug.light?.queue ?? 0} | sections ${debug.light?.sectionQueue ?? 0} | block ${debug.light?.blockQueue ?? 0} | sky ${debug.light?.skyQueue ?? 0} | boundary ${debug.light?.boundaryQueue ?? 0} hard ${debug.light?.boundaryHardScopeQueue ?? 0} deferred ${debug.light?.deferredBoundaryQueue ?? 0} inactive ${debug.light?.inactiveBoundaryQueue ?? 0} stale ${debug.light?.staleBoundaryEntries ?? 0} | sources ${debug.light?.lightSourceListSize ?? 0} | processed ${debug.light?.processed ?? 0} nodes ${debug.light?.processedNodes ?? ((debug.light?.processedBlockNodes ?? 0) + (debug.light?.processedSkyNodes ?? 0))} (sec ${debug.light?.processedSections ?? 0}, block ${debug.light?.processedBlockNodes ?? 0}, sky ${debug.light?.processedSkyNodes ?? 0}) | lane req ${debug.light?.processedRequiredVisible ?? 0} boundary ${debug.light?.processedBoundaryRequired ?? 0} dirty-save ${debug.light?.processedDirtySaveConsistency ?? 0} preload ${debug.light?.processedPreload ?? 0} noncrit ${debug.light?.processedNonCritical ?? 0} | skipped inactive ${debug.light?.skippedInactive ?? 0}/${debug.light?.skippedInactiveTotal ?? 0} preload ${debug.light?.skippedPreload ?? 0} retained ${debug.light?.skippedRetained ?? 0} | boundary hard ${debug.light?.boundaryHardScopeRuns ?? 0} | local runs ${debug.light?.localPropagationRuns ?? 0} | full relights ${debug.light?.fullRecoveryRelights ?? 0}${debug.light?.fullRecoveryRelightReason ? ` (${debug.light.fullRecoveryRelightReason})` : ""} | dirty chunks ${debug.light?.dirtyChunks ?? 0} | dirty sections ${debug.light?.dirtySections ?? 0}`;
  out[index++] = `Scheduled ticks queue ${debug.scheduledBlockTicks?.queue ?? 0} | due ${debug.scheduledBlockTicks?.due ?? 0} | active due ${debug.scheduledBlockTicks?.activeDue ?? debug.scheduledBlockTicks?.due ?? 0} | inactive due ${debug.scheduledBlockTicks?.inactiveDue ?? 0} | processed ${debug.scheduledBlockTicks?.processed ?? 0} | skipped ${debug.scheduledBlockTicks?.skipped ?? 0}`;
  out[index++] = `Block entities active chunks ${debug.blockEntities?.activeChunks ?? 0} | inactive chunks ${debug.blockEntities?.inactiveChunks ?? 0} | ticked ${debug.blockEntities?.ticked ?? 0} | updated ${debug.blockEntities?.updated ?? 0}`;
  out[index++] = `World time ${debug.time?.ticks ?? 0} ticks | day ${formatPercent(debug.time?.dayFraction ?? 0)} | sky ${formatFloat(debug.time?.skyBrightness ?? 1)} | ambient ${formatFloat(debug.time?.ambientBrightness ?? 0)} | weather ${debug.time?.weatherActive ? "storm" : "clear"} ${formatPercent(debug.time?.weatherIntensity ?? 0)}`;
  out[index++] = `Entities total ${debug.entities?.total ?? 0} | active ${debug.entities?.active ?? 0} | inactive ${debug.entities?.inactive ?? 0} | rendered ${debug.render.entitiesRendered ?? 0} @ ${debug.render.entityRenderDistance ?? debug.graphics?.simulationDistance ?? 0} chunks | skipped terrain ${debug.render.entitiesSkippedTerrainNotDrawable ?? debug.entities?.skippedTerrainNotDrawable ?? 0} preload ${debug.entities?.skippedPreloadChunk ?? debug.render.entitiesSkippedPreloadChunk ?? 0} retained ${debug.entities?.skippedRetainedChunk ?? debug.render.entitiesSkippedRetainedChunk ?? 0} | model parts ${debug.render.entityModelParts ?? 0} draws ${debug.render.entityModelDrawCalls ?? 0} upload ${formatInt(debug.render.entityModelUploadBytes ?? 0)} | instanced ${debug.render.entityInstancedInstances ?? 0}/${debug.render.entityInstancedBatches ?? 0} upload ${formatInt(debug.render.entityInstancedUploadBytes ?? 0)} in ${formatMs(debug.render.entityInstancedUploadTimeMs ?? 0)} | fallback draws ${debug.render.entityFallbackDrawCalls ?? 0} upload ${formatInt(debug.render.entityFallbackUploadBytes ?? 0)} | time ${formatMs(debug.render.entityRenderTimeMs ?? 0)} | cells ${debug.entities?.chunkCells ?? 0} | ticked ${debug.entities?.ticked ?? 0} removed tick ${debug.entities?.removed ?? 0} | sim skipped retained ${debug.simulation?.skippedRetainedChunks ?? 0} | drop gc total ${debug.entities?.droppedItemGcTotal ?? debug.entities?.droppedItemGc?.total ?? 0} checked ${debug.entities?.droppedItemGcChecked ?? debug.entities?.droppedItemGc?.checked ?? 0} eligible ${debug.entities?.droppedItemGcEligible ?? debug.entities?.droppedItemGc?.eligible ?? 0} removed ${debug.entities?.droppedItemGcRemoved ?? debug.entities?.droppedItemGc?.removed ?? 0} skipped ${debug.entities?.droppedItemGcSkippedByBudget ?? debug.entities?.droppedItemGc?.skippedByBudget ?? 0} oldest ${formatFloat(debug.entities?.droppedItemGcOldestAgeSeconds ?? debug.entities?.droppedItemGc?.oldestAgeSeconds ?? 0)}s | chunk unload ${debug.chunkLifecycle?.unload?.entitiesRemoved ?? debug.work?.unloadEntitiesRemoved ?? 0} hard ${debug.chunkLifecycle?.unload?.entitiesRemovedHardUnload ?? debug.work?.unloadEntitiesRemovedHardUnload ?? debug.entities?.chunkUnloadHardRemoved ?? 0} retained ${debug.chunkLifecycle?.unload?.entitiesRemovedRetainedEviction ?? debug.work?.unloadEntitiesRemovedRetainedEviction ?? debug.entities?.chunkUnloadRetainedRemoved ?? 0}`;
  out[index++] = `Hostiles total ${debug.hostileMobs?.total ?? 0} | spawned ${debug.hostileMobs?.spawned ?? 0} | despawned ${debug.hostileMobs?.despawned ?? 0} | attempts ${debug.hostileMobs?.attempts ?? 0} checked ${debug.hostileMobs?.checked ?? 0} failed ${debug.hostileMobs?.failedPlacement ?? 0} biome ${debug.hostileMobs?.skippedBiome ?? 0} | cap ${debug.hostileMobs?.cap ?? 0}`;
  out[index++] = `Navigation jobs ${debug.navigation?.jobs ?? 0}/${debug.navigation?.budget ?? 0} rem ${debug.navigation?.budgetRemaining ?? 0} | cache hits ${debug.navigation?.cacheHits ?? 0} | direct ${debug.navigation?.direct ?? 0} | skipped ${debug.navigation?.skipped ?? 0} (budget ${debug.navigation?.skippedBudget ?? 0}, cooldown ${debug.navigation?.skippedFailedCooldown ?? 0}, far ${debug.navigation?.skippedTooFar ?? 0}) | failed ${debug.navigation?.failed ?? 0} | cached ${debug.navigation?.cachedPaths ?? 0} | cache clean ${debug.navigation?.pathCacheCleaned ?? 0}/${debug.navigation?.pathCacheChecks ?? 0}`;
  out[index++] = `Vertices terrain ${formatInt(debug.render.terrainVertices ?? debug.render.vertices)} | naive terrain ${formatInt(debug.render.terrainNaiveVertices ?? debug.render.naiveVertices ?? debug.render.vertices)} | total ${formatInt(debug.render.vertices)} | Terrain draws ${debug.render.terrainDrawCalls ?? debug.render.drawCalls} | Draw calls ${debug.render.drawCalls}`;
  out[index++] = `XYZ ${formatCoord(position[0])} / ${formatCoord(position[1])} / ${formatCoord(position[2])} | Facing ${debug.player.facing} | Flight ${debug.player.flying ? "on" : "off"} | XP ${debug.player.experienceLevel ?? 0}:${debug.player.experience ?? 0} | Effects ${formatPlayerEffects(debug.player.effects)} | Yaw ${formatDegrees(debug.player.yaw)} | Pitch ${formatDegrees(debug.player.pitch)}`;
  out[index++] = `Biome ${debug.biome}${debug.biomeId == null ? "" : ` (#${debug.biomeId})`}`;
  if (debug.terrain) {
    out[index++] = `Terrain h ${debug.terrain.height ?? 0} slope ${formatFloat(debug.terrain.localSlope ?? 0)} density ${formatFloat(debug.terrain.density?.sample ?? 0)} depth ${debug.terrain.density?.depthBelowSurface ?? 0} river ${formatFloat(debug.terrain.river?.channelStrength ?? 0)}/${formatFloat(debug.terrain.river?.valleyStrength ?? 0)} shore ${debug.terrain.shore?.kind ?? "land"}:${formatFloat(debug.terrain.shore?.mask ?? 0)} mountain ${formatFloat(debug.terrain.mountain?.mask ?? 0)} plateau ${formatFloat(debug.terrain.mountain?.plateauMask ?? 0)} surface ${debug.terrain.surface?.topBlock?.key ?? "unknown"} carved ${debug.terrain.carver?.atSampleY ?? "none"} cave ${debug.terrain.carver?.caveSystemId ?? "none"}`;
  }
  out.length = index;
  return out;
}

function normalizeDebugLines(lines) {
  let cappedLines = 0;
  if (lines.length > DEBUG_MAX_LINES) {
    cappedLines = lines.length - DEBUG_MAX_LINES;
    lines.length = DEBUG_MAX_LINES;
    lines[DEBUG_MAX_LINES - 1] = `Debug output capped at ${DEBUG_MAX_LINES} lines (${cappedLines} hidden)`;
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = String(lines[index] ?? "");
    if (line.length > DEBUG_MAX_LINE_LENGTH) {
      lines[index] = `${line.slice(0, DEBUG_MAX_LINE_LENGTH - 3)}...`;
    } else {
      lines[index] = line;
    }
  }

  return lines;
}

function formatAchievementGraph(branches) {
  if (!Array.isArray(branches) || branches.length === 0) return "";

  return branches
    .map((branch) => {
      const nodes = Array.isArray(branch?.nodes) ? branch.nodes : [];
      const chain = nodes
        .map((node) => `${node?.unlocked ? "[x]" : "[ ]"} ${node?.title ?? node?.id ?? "unknown"}`)
        .join(" > ");
      return chain ? `${branch?.title ?? "Branch"}: ${chain}` : "";
    })
    .filter(Boolean)
    .join(" | ");
}

function maxDebugLineLength(lines) {
  let maxLength = 0;
  for (const line of lines) {
    maxLength = Math.max(maxLength, line.length);
  }
  return maxLength;
}

function countTruncatedDebugLines(lines) {
  let count = 0;
  for (const line of lines) {
    if (line.length >= DEBUG_MAX_LINE_LENGTH && line.endsWith("...")) count += 1;
  }
  return count;
}

function formatMs(value) {
  return `${value.toFixed(2)} ms`;
}

function nowMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function formatDirtyReasons(reasons = {}) {
  const entries = Object.entries(reasons).filter(([, count]) => count > 0);
  if (entries.length === 0) return "none";
  return entries.map(([reason, count]) => `${reason}:${count}`).join(",");
}

function formatZeroBudgetBlockers(blockers = {}) {
  const entries = [];
  if (blockers?.storage) entries.push("storage");
  if (blockers?.generation) entries.push("gen");
  if (blockers?.decoration) entries.push("dec");
  if (blockers?.lighting) entries.push("light");
  if (blockers?.meshBuild) entries.push("mesh");
  if (blockers?.meshUpload) entries.push("upload");
  return entries.length > 0 ? entries.join(",") : "none";
}

function formatPlayerEffects(effects = {}) {
  const entries = Object.entries(effects || {})
    .filter(([, effect]) => (effect?.durationTicks ?? 0) > 0)
    .map(([id, effect]) => `${id}:${effect.durationTicks}`);
  return entries.length > 0 ? entries.join(",") : "none";
}

function formatInt(value) {
  return Math.round(value).toLocaleString();
}

function formatBytesOrNone(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? formatInt(number) : "none";
}

function formatSignedInt(value) {
  const rounded = Math.round(Number(value) || 0);
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

function nonNegativeNumber(value) {
  return Math.max(0, Number(value) || 0);
}

function safeRatio(value, total) {
  const numerator = Number(value);
  const denominator = Number(total);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return 0;
  return numerator / denominator;
}

function onOff(value) {
  return value ? "on" : "off";
}

function visualState(supported, active) {
  if (supported === 0 || supported === false) return "unavailable";
  return onOff(active);
}

function formatFloat(value) {
  return Number(value).toFixed(2);
}

function formatPercent(value) {
  return `${Math.round(Number(value) * 100)}%`;
}

function formatCoord(value) {
  return value.toFixed(2);
}

function formatDegrees(radians) {
  const degrees = radians * 180 / Math.PI;
  return `${degrees.toFixed(1)} deg`;
}
