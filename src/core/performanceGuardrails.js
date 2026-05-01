const DEFAULT_SYNC_STEP_WARNING_MS = 2;
const DEFAULT_DEBUG_HUD_WARNING_MS = 2;
const DEFAULT_RENDER_SCOPE_WARNING_MS = 2;
const DEFAULT_WORKER_CLONE_WARNING_BYTES = 64 * 1024;

export const PERFORMANCE_GUARDRAIL_ALLOWED_CONTEXTS = Object.freeze([
  "load",
  "explicit user action",
  "debug-only inspection",
  "recovery",
  "migration",
  "rare settings or resource transition",
  "test/tooling harness",
]);

export const PERFORMANCE_REVIEW_GUARDRAILS = Object.freeze([
  guardrail({
    id: "full-world-scans",
    label: "Full-world scans",
    check: "No ordinary gameplay path may scan every world object, section, chunk, entity, or save record unless the active set is already bounded.",
    allowed: "Allowed only for load, recovery, migration, explicit maintenance, explicit user action, or debug-only inspection.",
    evidence: "Use render scope, simulation active/inactive, storage queue, and debug HUD timing counters to prove the work is sampled, cached, or bounded.",
  }),
  guardrail({
    id: "all-loaded-chunk-loops",
    label: "All-loaded-chunk loops",
    check: "Per-frame and per-tick loops must use render distance, simulation distance, dirty queues, cached active scopes, or explicit work budgets instead of all loaded chunks.",
    allowed: "Allowed for world import/export, load-time repair, explicit maintenance, and debug actions that are visibly throttled.",
    evidence: "Compare loaded, retained, in-range, visible, active, dirty, queued, and processed counters.",
  }),
  guardrail({
    id: "blocking-webgl",
    label: "Blocking WebGL calls",
    check: "Recurring readPixels, getBufferSubData, broad getParameter, frequent getError, shader status polling, runtime texture storage/allocation, clientWaitSync/finish waits, and query result polling must stay out of gameplay hot paths.",
    allowed: "Allowed during renderer initialization, context recovery, explicit screenshot/export actions, failure handling, and asynchronous profiling paths that first prove query results are available.",
    evidence: "Run the WebGL hot-path test and check WebGL capability/state counters; shader compilation/linking and broad driver queries must be absent from normal chunk streaming.",
  }),
  guardrail({
    id: "sync-fallbacks",
    label: "Large synchronous fallbacks",
    check: "Worker failures must not replace budgeted generation, decoration, lighting, meshing, upload, save, or load work with unbounded synchronous work.",
    allowed: "Small test/tool fallback paths may exist when counted and clearly excluded from normal gameplay.",
    evidence: "Review fallback counts, main-thread fallback timing, worker failure counts, and queue depth.",
  }),
  guardrail({
    id: "unbounded-serialization",
    label: "Unbounded serialization",
    check: "Autosave, load, import/export, and IndexedDB preparation must not serialize or parse unbounded chunk data in one gameplay frame.",
    allowed: "Explicit export/import and migration may do larger work when the UI or debug output makes it obvious.",
    evidence: "Check save serialization, largest sync storage step, queued records, and in-flight write counters.",
  }),
  guardrail({
    id: "worker-message-cloning",
    label: "Worker message cloning",
    check: "Large block, biome, light, vertex, texture, or debug payloads crossing worker boundaries must use transferables or documented shared-memory ownership.",
    allowed: "Small command messages, ids, counts, and error messages may be structured-cloned.",
    evidence: "Compare transferred, returned, cloned, discarded stale, queued, and in-flight worker byte counters.",
  }),
  guardrail({
    id: "hot-loop-allocation",
    label: "Hot-loop allocation",
    check: "Proven hot loops must avoid avoidable temporary arrays, object literals, closures, strings, iterator-heavy code, and full-array shift/sort churn.",
    allowed: "Small bounded sets are acceptable when measurement shows allocation is not visible.",
    evidence: "Review render, simulation, chunk processing, meshing, lighting, and worker prep paths with timing counters.",
  }),
]);

export function collectPerformanceGuardrailWarnings(metrics = {}, {
  syncStepWarningMs = DEFAULT_SYNC_STEP_WARNING_MS,
  debugHudWarningMs = DEFAULT_DEBUG_HUD_WARNING_MS,
  renderScopeWarningMs = DEFAULT_RENDER_SCOPE_WARNING_MS,
  workerCloneWarningBytes = DEFAULT_WORKER_CLONE_WARNING_BYTES,
} = {}) {
  const warnings = [];
  const frameBudgetMs = metricNumber(metrics, "frameBudgetMs") || 1000 / 60;
  const syncThresholdMs = Math.min(frameBudgetMs, syncStepWarningMs);
  const renderScopeMs = Math.max(
    metricNumber(metrics, "timing.renderScopeMs"),
    metricNumber(metrics, "render.renderScopeTimeMs"),
  );
  const loadedChunks = metricNumber(metrics, "totalChunks");
  const inRangeChunks = metricNumber(metrics, "render.renderDistanceChunks");

  if (
    renderScopeMs > renderScopeWarningMs &&
    loadedChunks > 0 &&
    inRangeChunks > 0 &&
    loadedChunks > inRangeChunks * 1.5
  ) {
    warnings.push("render scope cost is high while many loaded chunks are out of range; check for all-loaded chunk scans");
  }

  const generationFallbackMs = Math.max(
    metricNumber(metrics, "timing.generationMs"),
    metricNumber(metrics, "generationWorker.mainThreadTimeMs"),
  );
  if (
    metricNumber(metrics, "generationWorker.fallbackRuns") > 0 &&
    generationFallbackMs > syncThresholdMs
  ) {
    warnings.push("generation worker fallback is doing visible main-thread work");
  }

  if (
    metricNumber(metrics, "generationWorker.workerCount") === 0 &&
    metricNumber(metrics, "generationWorker.unavailableAttempts") > 0 &&
    metricNumber(metrics, "generationWorker.queued") > 0
  ) {
    warnings.push("generation workers are unavailable; generation progress is paused instead of replacing it with synchronous work");
  }

  if (
    metricNumber(metrics, "render.meshWorkerCount") === 0 &&
    metricNumber(metrics, "render.meshWorkerUnavailableAttempts") > 0
  ) {
    warnings.push("mesh workers are unavailable; meshing progress is paused instead of replacing it with synchronous work");
  }

  const clonedBytes = metricNumber(metrics, "generationWorker.clonedBytes") +
    metricNumber(metrics, "render.meshWorkerClonedBytes");
  if (clonedBytes > workerCloneWarningBytes) {
    warnings.push(`worker structured-clone volume is high (${formatBytes(clonedBytes)})`);
  }

  const syncStorageMs = Math.max(
    metricNumber(metrics, "storage.largestSyncStorageStepMs"),
    metricNumber(metrics, "storage.saveLargestSerializationMs"),
  );
  if (syncStorageMs > syncThresholdMs) {
    warnings.push(`storage has a large synchronous step (${formatMs(syncStorageMs)})`);
  }

  const debugHudMs = Math.max(
    metricNumber(metrics, "timing.debugHudMs"),
    metricNumber(metrics, "debugHud.lastUpdateTimeMs"),
  );
  if (debugHudMs > debugHudWarningMs) {
    warnings.push(`debug HUD update cost is high (${formatMs(debugHudMs)})`);
  }

  if (Boolean(metricValue(metrics, "scheduler.interactiveRepairWarning"))) {
    const frames = metricNumber(metrics, "scheduler.interactiveRepairFrames");
    warnings.push(`interactive repair queues remain nonempty for ${frames} frames; check lighting, mesh-build, and upload repair budgets`);
  }

  return warnings;
}

export function formatPerformanceGuardrailChecklist() {
  const guardrails = PERFORMANCE_REVIEW_GUARDRAILS
    .map((item) => [
      `- ${item.label}: ${item.check}`,
      `  Allowed contexts: ${item.allowed}`,
      `  Evidence: ${item.evidence}`,
    ].join("\n"))
    .join("\n");
  const allowedContexts = PERFORMANCE_GUARDRAIL_ALLOWED_CONTEXTS
    .map((context) => `- ${context}`)
    .join("\n");
  const reviewEntry = [
    "- State which guardrails were touched by the change.",
    "- Attach before/after captures or explain why the changed path is not runtime-sensitive.",
    "- Confirm known hazards are absent from gameplay paths or marked as load, recovery, migration, explicit action, maintenance, tooling, or debug-only work.",
    "- For WebGL changes, confirm shader compile/link, broad driver queries, readbacks, and blocking waits are initialization, recovery, explicit-action, failure-handling, or nonblocking profiling only.",
    "- Confirm any remaining fallback, clone, synchronization, serialization, or allocation risk has a counter, warning, test, or comment at the boundary.",
  ].join("\n");

  return [
    "Performance-sensitive review guardrails:",
    guardrails,
    "",
    "Allowed expensive-work contexts:",
    allowedContexts,
    "",
    "Review checklist entry:",
    reviewEntry,
  ].join("\n");
}

function guardrail({ id, label, check, allowed, evidence }) {
  return Object.freeze({ id, label, check, allowed, evidence });
}

function metricNumber(metrics, path) {
  const value = metricValue(metrics, path);
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function metricValue(metrics, path) {
  if (!metrics || typeof metrics !== "object") return undefined;
  if (Object.prototype.hasOwnProperty.call(metrics, path)) return metrics[path];

  let value = metrics;
  for (const part of path.split(".")) {
    if (value == null || typeof value !== "object") return undefined;
    value = value[part];
  }
  return value;
}

function formatMs(value) {
  return `${Number(value).toFixed(2)} ms`;
}

function formatBytes(value) {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
