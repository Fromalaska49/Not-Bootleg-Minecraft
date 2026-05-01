import { WORLDGEN_VERSION } from "../world/world.js";
import { formatPerformanceGuardrailChecklist } from "./performanceGuardrails.js";

export const PERFORMANCE_CAPTURE_VERSION = 2;

export const PERFORMANCE_SCENE = Object.freeze({
  id: "terrain-stream-baseline-v2",
  label: "Terrain Streaming Baseline V2",
  seed: 24681357,
  worldName: "Perf Terrain Baseline",
  warmupSeconds: 20,
  captureSeconds: 20,
  sampleIntervalSeconds: 0.25,
  start: Object.freeze({
    position: Object.freeze([8, 86, 8]),
    yawDegrees: -35,
    pitchDegrees: -12,
  }),
  route: Object.freeze([
    Object.freeze({
      seconds: 6,
      action: "Stand still after setup and let storage loads, generation, meshing, and first uploads start.",
    }),
    Object.freeze({
      seconds: 6,
      action: "Remain stationary and watch chunk catch-up, mesh upload, lighting queues, and save pressure settle.",
    }),
    Object.freeze({
      seconds: 8,
      action: "Walk forward at normal speed while keeping the same view direction to stream new chunks.",
    }),
    Object.freeze({
      seconds: 6,
      action: "Pause on the ridge-facing view and hold the dense terrain scene in frame.",
    }),
  ]),
});

export const PERFORMANCE_RETENTION_PRESSURE_SCENE = Object.freeze({
  id: "retention-pressure-recovery-v1",
  label: "Retention Pressure Recovery Baseline V1",
  seed: PERFORMANCE_SCENE.seed,
  worldName: "Perf Retention Pressure Baseline",
  warmupSeconds: 12,
  captureSeconds: 56,
  sampleIntervalSeconds: 0.25,
  start: Object.freeze({
    position: Object.freeze([8, 86, 8]),
    yawDegrees: -35,
    pitchDegrees: -12,
  }),
  route: Object.freeze([
    Object.freeze({
      phase: "settle",
      seconds: 8,
      expectedChunkCrossings: 0,
      debugHudVisible: false,
      action: "Stand still after world launch so initial required-visible terrain, storage reads, lighting, mesh, upload, and autosave queues become measurable.",
    }),
    Object.freeze({
      phase: "move-out",
      seconds: 24,
      expectedChunkCrossings: 6,
      debugHudVisible: false,
      action: "Walk forward at normal survival speed without changing FOV or camera direction, crossing at least six chunk boundaries to create unload and retained-chunk pressure.",
    }),
    Object.freeze({
      phase: "stop-hud-off",
      seconds: 12,
      expectedChunkCrossings: 0,
      debugHudVisible: false,
      action: "Stop moving and capture recovery with the debug HUD hidden so core runtime cleanup, storage, save, lighting, mesh, and GPU pressure are measured without HUD overhead.",
    }),
    Object.freeze({
      phase: "stop-hud-on",
      seconds: 12,
      expectedChunkCrossings: 0,
      debugHudVisible: true,
      action: "Keep the same stopped position and view, toggle the debug HUD on, and capture the same recovery counters plus HUD update cost.",
    }),
  ]),
});

export const PERFORMANCE_RETENTION_PRESSURE_SIGNATURE = Object.freeze({
  id: "retention-pressure-over-cap-v1",
  minLoadedChunks: 120,
  minLoadedToInRangeRatio: 4,
  minRetainedToInRangeRatio: 3,
  minRetainedOverTarget: 32,
  minFrameTimeMs: 45,
  maxRenderTimeMs: 8,
  maxRenderTimeShare: 0.15,
  minTrendSamples: 4,
  minLoadedTrendIncrease: 8,
  maxStableInRangeDelta: 3,
  maxStableVisibleDelta: 3,
  maxStableDrawnDelta: 3,
  requiredCounters: Object.freeze([
    "frameTimeMs",
    "renderTimeMs",
    "timing.debugHudMs",
    "timing.indexedDbMs",
    "timing.lightingMs",
    "chunkRetentionPressure.loadedChunks",
    "chunkRetentionPressure.inRangeChunks",
    "chunkRetentionPressure.visibleChunks",
    "chunkRetentionPressure.drawnChunks",
    "chunkRetentionPressure.retainedChunks",
    "chunkRetentionPressure.estimatedRetainedChunks",
    "chunkRetentionPressure.expectedHardScopeChunks",
    "chunkRetentionPressure.loadedHardScopeChunks",
    "chunkRetentionPressure.missingHardScopeChunks",
    "chunkRetentionPressure.preloadChunks",
    "chunkRetentionPressure.exactRetainedChunks",
    "chunkRetentionPressure.inactiveLoadedChunks",
    "chunkRetentionPressure.retainedTarget",
    "chunkRetentionPressure.retainedOverTarget",
    "chunkRetentionPressure.exactRetainedOverTarget",
    "chunkRetentionPressure.retentionBlockerCode",
    "render.gpuTotalBytes",
    "render.gpuTerrainBufferBytes",
    "render.meshQueue",
    "render.meshWorkerStaleResults",
    "work.unloadMarked",
    "work.unloadRemoved",
    "chunkLifecycle.queues.saving",
    "entities.total",
    "entities.inactive",
    "scheduler.budgets.unload",
  ]),
});

export const PERFORMANCE_BASELINE_SCENARIOS = Object.freeze([
  scenario({
    id: "load-startup",
    label: "Load And First Interactive Frame",
    coverage: ["load", "asset-decode", "atlas-work", "storage"],
    setup: "Create or load the fixed world, apply the target preset, then run __voxelPerformanceSetupScene().",
    capture: "Start the capture immediately after setup so storage and initial chunk-section loads are visible.",
    primaryCounters: [
      "storage.chunkLoadQueued",
      "storage.chunkLoadInFlight",
      "storage.chunkLoadActive",
      "storage.chunkLoadApplyQueued",
      "storage.chunkLoadLargestReadMs",
      "storage.chunkLoadLargestDeserializeMs",
      "storage.largestSyncStorageStepMs",
      "render.atlasBuildTimeMs",
      "render.textureUploadTimeMs",
      "render.textureStorageAllocations",
      "render.textureImageAllocations",
      "render.textureSubImageUploads",
    ],
    expectedDirection: "Large synchronous load, decode, and atlas work should stay below frame cost and remain attributable.",
  }),
  scenario({
    id: "stationary-catchup",
    label: "Stationary Streaming Catch-Up",
    coverage: ["streaming", "generation", "meshing", "upload", "lighting"],
    setup: "Use the fixed start position and do not move during the stationary route steps.",
    capture: "Measure pending queues while nearby chunks finish generation, lighting, meshing, and upload.",
    primaryCounters: [
      "chunkLoadQueue",
      "generationWorker.queued",
      "generationWorker.inFlight",
      "render.meshQueue",
      "render.meshUploadQueue",
      "render.meshUploadTimeMs",
      "render.renderScopeCacheHit",
      "render.renderScopeScannedChunks",
      "priority.prioritySortItems",
      "priority.priorityCacheHits",
      "scheduler.tierIndex",
      "scheduler.budgets.generation",
      "scheduler.budgets.meshUpload",
    ],
    expectedDirection: "Queues should drain without increasing worst sampled frame time or over-budget frame count.",
  }),
  scenario({
    id: "movement-streaming",
    label: "Movement While Streaming",
    coverage: ["streaming", "movement", "input"],
    setup: "Follow the walking route step from the fixed start position and view direction.",
    capture: "Measure frame pacing while chunk requests, generation starts, mesh jobs, and uploads continue.",
    primaryCounters: [
      "frameTimeMs",
      "frameTimeWorstMs",
      "overBudgetFrameDelta",
      "generationWorker.queued",
      "render.meshUploadBytes",
      "render.meshUploadTimeMs",
      "scheduler.tierIndex",
      "scheduler.overBudgetFrames",
      "scheduler.zeroBudgetBlockers.total",
      "streaming.hardScope.total",
      "streaming.preload.total",
    ],
    expectedDirection: "Input and camera movement should remain responsive while pending work stays visible.",
  }),
  scenario({
    id: "dense-terrain-render",
    label: "Dense Terrain Rendering",
    coverage: ["render", "dense-terrain", "draw-submission"],
    setup: "Hold the final ridge-facing route view after chunks have settled.",
    capture: "Measure visible sections, drawn sections, terrain vertices, pass draw calls, material batches, state switches, and render time in a fixed view.",
    primaryCounters: [
      "render.visibleSections",
      "render.drawnSections",
      "render.skippedEmptySections",
      "render.terrainVertices",
      "render.terrainDrawCalls",
      "render.terrainOpaqueDrawCalls",
      "render.terrainTransparentDrawCalls",
      "render.terrainOpaqueMaterialBatches",
      "render.terrainTransparentMaterialBatches",
      "render.terrainOpaqueShaderProgramSwitches",
      "render.terrainTransparentShaderProgramSwitches",
      "render.terrainOpaqueTextureSwitches",
      "render.terrainTransparentTextureSwitches",
      "render.terrainTransparentBlendStateChanges",
      "render.drawCalls",
      "render.shaderProgramSwitches",
      "render.textureSwitches",
      "render.materialBatchCount",
      "render.renderSortItems",
      "render.renderSortTimeMs",
      "render.transparentSortItems",
      "render.meshPriorityTimeMs",
      "renderTimeMs",
    ],
    expectedDirection: "Draw and vertex counts should be stable between reruns with the same preset and viewport.",
  }),
  scenario({
    id: "open-outdoor-frustum",
    label: "Open Outdoor Frustum Baseline",
    coverage: ["render", "outdoor", "frustum", "occlusion-baseline"],
    setup: "Hold an open outdoor view with long sightlines and graphics.sectionOcclusion disabled.",
    capture: "Measure frustum traversal cost, visible/drawn section counts, and render-scope cost without occlusion traversal.",
    primaryCounters: [
      "render.frustumTimeMs",
      "render.occlusionTimeMs",
      "render.culledSections",
      "render.visibleSections",
      "render.drawnSections",
      "render.renderScopeTimeMs",
    ],
    expectedDirection: "Open outdoor captures should show occlusion disabled with zero occlusion time and stable frustum/draw counts.",
  }),
  scenario({
    id: "enclosed-occlusion",
    label: "Dense Cave Or Enclosed Occlusion Baseline",
    coverage: ["render", "cave", "enclosed", "occlusion"],
    setup: "Hold a dense enclosed cave/interior view, then capture once with graphics.sectionOcclusion disabled and once enabled.",
    capture: "Compare occlusion traversal time against the sections and chunks it removes from the draw set.",
    primaryCounters: [
      "render.occlusionCullingEnabled",
      "render.occlusionTimeMs",
      "render.occlusionVisitedSections",
      "render.occlusionCulledSections",
      "render.occlusionCulledChunks",
      "render.drawnSections",
      "frameTimeMs",
    ],
    expectedDirection: "Occlusion should only be accepted when reduced drawnSections or frame time offsets its CPU traversal cost.",
  }),
  scenario({
    id: "cluttered-terrain-render",
    label: "Forest Or Village-Like Clutter Baseline",
    coverage: ["render", "clutter", "transparent", "sort"],
    setup: "Hold a cluttered terrain view with leaves, transparent blocks, and several nearby chunk sections visible.",
    capture: "Measure frustum cost, transparent sorting, material batches, draw calls, and optional occlusion overhead.",
    primaryCounters: [
      "render.frustumTimeMs",
      "render.occlusionTimeMs",
      "render.transparentSortItems",
      "render.transparentSortTimeMs",
      "render.materialBatchCount",
      "render.drawnSections",
      "render.terrainTransparentDrawCalls",
    ],
    expectedDirection: "Clutter captures should keep traversal, sorting, and draw submission attributable separately.",
  }),
  scenario({
    id: "chunk-boundary-render-scope",
    label: "Chunk Boundary Render-Scope Baseline",
    coverage: ["render", "movement", "chunk-boundary", "scope-cache"],
    setup: "Use a deterministic route that crosses one chunk boundary while keeping the camera direction stable.",
    capture: "Measure scope cache invalidation, frustum traversal, render-scope cost, and submission cost across the boundary frame.",
    primaryCounters: [
      "render.renderScopeCacheHit",
      "render.renderScopeScannedChunks",
      "render.frustumTimeMs",
      "render.renderScopeTimeMs",
      "render.submissionTimeMs",
      "streaming.hardScope.rendererHardScopeMismatch",
    ],
    expectedDirection: "Boundary movement should make scope changes visible without unexplained render-scope spikes.",
  }),
  scenario({
    id: "lighting-edit",
    label: "Lighting Edit",
    coverage: ["lighting", "block-edit", "dirty-sections"],
    setup: "Place and remove a torch or other light-emitting block near the start position during capture.",
    capture: "Measure light queues, processed light nodes, dirty sections, mesh queue pressure, and frame pacing.",
    primaryCounters: [
      "light.queue",
      "light.blockQueue",
      "light.skyQueue",
      "light.processedBlockNodes",
      "light.processedSkyNodes",
      "render.meshQueue",
    ],
    expectedDirection: "Lighting work should stay local and visible instead of appearing as unexplained frame cost.",
  }),
  scenario({
    id: "autosave-storage",
    label: "Autosave And Dirty Persistence",
    coverage: ["autosave", "serialization", "storage"],
    setup: "Make several block edits, wait for autosave, or trigger the save action while the scene remains loaded.",
    capture: "Measure save serialization, write timing, save queue pressure, and acknowledged dirty data.",
    primaryCounters: [
      "storage.saveLastSerializationMs",
      "storage.saveLargestSerializationMs",
      "storage.saveLastSerializedBytes",
      "storage.saveLargestSerializedBytes",
      "storage.saveInFlightWrites",
      "storage.saveWriteRetries",
      "storage.saveAcknowledgedRecords",
      "storage.saveLastWriteMs",
      "storage.saveLargestWriteMs",
      "storage.largestSyncStorageStepMs",
    ],
    expectedDirection: "Serialization and writes should be bounded and attributable instead of merging into generic update cost.",
  }),
  scenario({
    id: "debug-hud-off",
    label: "Debug HUD Off",
    coverage: ["debug-hud", "observability-off"],
    setup: "Run __voxelPerformanceCapture({ debugHudVisible: false }).",
    capture: "Use the same fixed scene and route as the matching debug HUD on capture.",
    primaryCounters: [
      "debugHud.visible",
      "debugHud.lastUpdateTimeMs",
      "debugHud.domUpdates",
      "frameTimeMs",
    ],
    expectedDirection: "The HUD-off capture is the reference for measuring observability overhead.",
  }),
  scenario({
    id: "debug-hud-on",
    label: "Debug HUD On",
    coverage: ["debug-hud", "observability-on"],
    setup: "Run __voxelPerformanceCapture({ debugHudVisible: true }).",
    capture: "Compare against the HUD-off capture with the same preset, viewport, scene, and route.",
    primaryCounters: [
      "debugHud.visible",
      "debugHud.updates",
      "debugHud.skippedFrames",
      "debugHud.domUpdates",
      "debugHud.lastUpdateTimeMs",
    ],
    expectedDirection: "HUD update cost and DOM changes should remain small relative to frame time.",
  }),
  scenario({
    id: "retention-pressure-recovery",
    label: "Retention Pressure And Cleanup Recovery",
    coverage: ["retention", "unload", "storage", "save", "gpu", "debug-hud"],
    setup: "Use PERFORMANCE_RETENTION_PRESSURE_SCENE: settle, walk across at least six chunk boundaries without changing FOV/camera direction, then stop.",
    capture: "Capture once with debugHudVisible:false and once with debugHudVisible:true at the same stopped position and view.",
    primaryCounters: [
      "frameTimeMs",
      "renderTimeMs",
      "timing.debugHudMs",
      "timing.indexedDbMs",
      "timing.lightingMs",
      "chunkRetentionPressure.loadedChunks",
      "chunkRetentionPressure.inRangeChunks",
      "chunkRetentionPressure.visibleChunks",
      "chunkRetentionPressure.drawnChunks",
      "chunkRetentionPressure.retainedChunks",
      "chunkRetentionPressure.estimatedRetainedChunks",
      "chunkRetentionPressure.expectedHardScopeChunks",
      "chunkRetentionPressure.loadedHardScopeChunks",
      "chunkRetentionPressure.missingHardScopeChunks",
      "chunkRetentionPressure.preloadChunks",
      "chunkRetentionPressure.exactRetainedChunks",
      "chunkRetentionPressure.inactiveLoadedChunks",
      "chunkRetentionPressure.retainedTarget",
      "chunkRetentionPressure.retainedOverTarget",
      "chunkRetentionPressure.exactRetainedOverTarget",
      "chunkRetentionPressure.retentionBlockerCode",
      "render.gpuTotalBytes",
      "render.gpuTerrainBufferBytes",
      "render.gpuTerrainBufferReleasedBytes",
      "render.meshQueue",
      "render.meshWorkerStaleResults",
      "work.unloadMarked",
      "work.unloadRemoved",
      "work.unloadEntitiesRemoved",
      "chunkLifecycle.queues.saving",
      "chunkLifecycle.queues.unloading",
      "entities.total",
      "entities.inactive",
      "scheduler.budgets.unload",
    ],
    expectedDirection: "Loaded and retained chunks should not keep rising while in-range, visible, and drawn chunks stay flat; after stopping, unload removed, save progress, and GPU release should make retained overage trend down.",
  }),
]);

export const PERFORMANCE_COUNTERS = Object.freeze([
  counter("sampleCount", "Captured samples", "context"),
  counter("fps", "FPS", "higher"),
  counter("frameBudgetMs", "Frame budget", "context", "ms"),
  counter("frameTimeMs", "Frame time", "lower", "ms"),
  counter("frameTimeWorstMs", "Worst sampled frame time", "lower", "ms"),
  counter("updateTimeMs", "Update time", "lower", "ms"),
  counter("renderTimeMs", "Render time", "lower", "ms"),
  counter("overBudgetFrames", "Over-budget frames", "lower"),
  counter("overBudgetSampleCount", "Over-budget sampled frames", "lower"),
  counter("overBudgetFrameDelta", "Over-budget frame counter delta", "lower"),
  counter("timing.generationMs", "Generation start/fallback cost", "lower", "ms"),
  counter("timing.decorationMs", "Decoration cost", "lower", "ms"),
  counter("timing.lightingMs", "Lighting queue cost", "lower", "ms"),
  counter("timing.renderScopeMs", "Render scope traversal cost", "lower", "ms"),
  counter("timing.renderFrustumMs", "Render frustum/scope visibility pass cost before occlusion", "lower", "ms"),
  counter("timing.renderOcclusionMs", "Section occlusion traversal cost", "lower", "ms"),
  counter("timing.renderSubmissionMs", "Render submission cost", "lower", "ms"),
  counter("timing.meshPrepMs", "Mesh job preparation cost", "lower", "ms"),
  counter("timing.workerGenerationMs", "Generation worker execution cost", "lower", "ms"),
  counter("timing.workerMeshingMs", "Mesh worker execution cost", "lower", "ms"),
  counter("timing.meshUploadMs", "Mesh upload cost", "lower", "ms"),
  counter("timing.saveSerializationMs", "Save serialization cost", "lower", "ms"),
  counter("timing.storageSyncMs", "Largest synchronous storage step this frame", "lower", "ms"),
  counter("timing.storageApplyMs", "Storage apply/deserialization cost", "lower", "ms"),
  counter("timing.storageReadSyncMs", "Synchronous storage read cost", "lower", "ms"),
  counter("timing.storageWriteSyncMs", "Synchronous storage write cost", "lower", "ms"),
  counter("timing.storageAsyncWaitMs", "Async storage wait latency", "lower", "ms"),
  counter("timing.storageReadAsyncWaitMs", "Async storage read wait latency", "lower", "ms"),
  counter("timing.storageWriteAsyncWaitMs", "Async storage write wait latency", "lower", "ms"),
  counter("timing.indexedDbMs", "Legacy async IndexedDB/storage wait latency", "lower", "ms"),
  counter("timing.assetDecodeMs", "Asset decode/preparation cost", "lower", "ms"),
  counter("timing.debugHudMs", "Debug HUD update cost", "lower", "ms"),
  counter("guardrails.warningCount", "Performance guardrail warnings", "lower"),
  counter("chunkRetentionPressure.loadedChunks", "Loaded chunks used for retention pressure", "lower"),
  counter("chunkRetentionPressure.inRangeChunks", "Renderer in-range chunks used for retention pressure", "context"),
  counter("chunkRetentionPressure.visibleChunks", "Frustum-visible chunks used for retention pressure", "context"),
  counter("chunkRetentionPressure.drawnChunks", "Drawn chunks used for retention pressure", "context"),
  counter("chunkRetentionPressure.retainedChunks", "Estimated loaded chunks outside renderer scope", "lower"),
  counter("chunkRetentionPressure.estimatedRetainedChunks", "Estimated loaded chunks outside renderer scope", "lower"),
  counter("chunkRetentionPressure.estimatedOutsideHardScopeChunks", "Estimated chunks outside hard render scope", "lower"),
  counter("chunkRetentionPressure.expectedHardScopeChunks", "Expected chunks in hard render scope", "context"),
  counter("chunkRetentionPressure.loadedHardScopeChunks", "Loaded chunks in hard render scope", "higher-or-equal"),
  counter("chunkRetentionPressure.missingHardScopeChunks", "Expected hard-scope chunks not loaded", "lower"),
  counter("chunkRetentionPressure.preloadChunks", "Loaded chunks classified as preload", "lower"),
  counter("chunkRetentionPressure.exactRetainedChunks", "Loaded chunks classified as retained", "lower"),
  counter("chunkRetentionPressure.inactiveLoadedChunks", "Loaded chunks classified as inactive", "lower"),
  counter("chunkRetentionPressure.loadedToInRangeRatio", "Estimated loaded-to-in-range chunk ratio", "lower"),
  counter("chunkRetentionPressure.retainedToInRangeRatio", "Estimated retained-to-in-range chunk ratio", "lower"),
  counter("chunkRetentionPressure.estimatedLoadedToInRangeRatio", "Estimated loaded-to-in-range chunk ratio", "lower"),
  counter("chunkRetentionPressure.estimatedRetainedToInRangeRatio", "Estimated retained-to-in-range chunk ratio", "lower"),
  counter("chunkRetentionPressure.exactRetainedToInRangeRatio", "Exact retained-to-in-range chunk ratio", "lower"),
  counter("chunkRetentionPressure.retainedTargetMin", "Preset retained chunk target floor", "context"),
  counter("chunkRetentionPressure.retainedTargetMultiplier", "Preset retained chunk target multiplier", "context"),
  counter("chunkRetentionPressure.retainedPresetTarget", "Preset-derived retained chunk target", "context"),
  counter("chunkRetentionPressure.retainedCountCap", "Retained chunk count hard cap", "context"),
  counter("chunkRetentionPressure.retainedMemoryCap", "Retained chunk memory-derived hard cap", "context"),
  counter("chunkRetentionPressure.retainedMemoryCapBytes", "Retained chunk memory hard cap", "context", "bytes"),
  counter("chunkRetentionPressure.retainedMemoryTargetBytes", "Retained chunk memory pressure target", "context", "bytes"),
  counter("chunkRetentionPressure.retainedEstimatedBytes", "Estimated retained chunk memory", "lower", "bytes"),
  counter("chunkRetentionPressure.retainedTarget", "Retained chunk pressure target", "context"),
  counter("chunkRetentionPressure.retainedOverTarget", "Estimated retained chunks over pressure target", "lower"),
  counter("chunkRetentionPressure.estimatedRetainedOverTarget", "Estimated retained chunks over pressure target", "lower"),
  counter("chunkRetentionPressure.exactRetainedOverTarget", "Exact retained chunks over pressure target", "lower"),
  counter("chunkRetentionPressure.retainedMemoryOverTargetBytes", "Retained memory over pressure target", "lower", "bytes"),
  counter("chunkRetentionPressure.pressureStateCode", "Chunk retention pressure state", "lower"),
  counter("chunkRetentionPressure.exactPressureStateCode", "Exact retained pressure state", "lower"),
  counter("chunkRetentionPressure.unloadQueuedChunks", "Chunks queued for unload consideration", "lower"),
  counter("chunkRetentionPressure.unloadMarkedChunks", "Chunks marked for unload", "lower"),
  counter("chunkRetentionPressure.unloadRemovedChunks", "Chunks removed by unload", "higher-or-equal"),
  counter("chunkRetentionPressure.protectedChunks", "Chunks protected from unload", "lower"),
  counter("chunkRetentionPressure.retainedProtectedChunks", "Retained chunks protected from unload", "lower"),
  counter("chunkRetentionPressure.retainedEvictionProtectedChunks", "Retained eviction candidates protected from unload", "lower"),
  counter("chunkRetentionPressure.protectedUnsavedDirtyChunks", "Chunks protected because they contain unsaved dirty data", "lower"),
  counter("chunkRetentionPressure.protectedRequiredVisibleChunks", "Chunks protected because they are required-visible", "context"),
  counter("chunkRetentionPressure.protectedRequiredWorkerChunks", "Chunks protected because required worker jobs reference them", "context"),
  counter("chunkRetentionPressure.protectedPolicyChunks", "Chunks protected by generic unload policy", "lower"),
  counter("chunkRetentionPressure.retainedBlockedUnsavedDirtyChunks", "Retained chunks blocked by unsaved dirty data", "lower"),
  counter("chunkRetentionPressure.retainedBlockedRequiredVisibleChunks", "Retained chunks blocked because they are required-visible", "context"),
  counter("chunkRetentionPressure.retainedBlockedRequiredWorkerChunks", "Retained chunks blocked because required worker jobs reference them", "context"),
  counter("chunkRetentionPressure.retainedBlockedPolicyChunks", "Retained chunks blocked by generic unload policy", "lower"),
  counter("chunkRetentionPressure.retainedEvictionBlockedReasonCode", "Retained eviction blocked reason", "lower"),
  counter("chunkRetentionPressure.retainedEvictionBlockedCount", "Retained eviction blocked candidate count", "lower"),
  counter("chunkRetentionPressure.retentionBlockerCode", "Primary retained recovery blocker", "lower"),
  counter("chunkRetentionPressure.retentionBlockerCount", "Primary retained recovery blocker count", "lower"),
  counter("scheduler.tierIndex", "Dynamic chunk scheduler tier", "context"),
  counter("scheduler.playerSpeed", "Player horizontal speed used by scheduler", "context"),
  counter("scheduler.stationaryFrames", "Scheduler stationary frame count", "higher-or-equal"),
  counter("scheduler.underBudgetFrames", "Scheduler under-budget frame count", "higher-or-equal"),
  counter("scheduler.overBudget", "Current frame over-budget scheduler gate active", "lower"),
  counter("scheduler.severeOverBudget", "Current frame severe over-budget scheduler gate active", "lower"),
  counter("scheduler.overBudgetFrames", "Scheduler over-budget frame count", "lower"),
  counter("scheduler.recoveryMode", "Scheduler over-budget recovery mode active", "lower"),
  counter("scheduler.recoverySubsystemCode", "Active over-budget recovery subsystem", "context"),
  counter("scheduler.recoveryBlockerCode", "Primary over-budget recovery blocker", "lower"),
  counter("scheduler.budgetPressureActive", "Scheduler memory/GPU pressure budget adjustment active", "lower"),
  counter("scheduler.budgetPressureSourceCode", "Scheduler pressure source that changed budgets", "context"),
  counter("scheduler.pressureCleanupBonus", "Additional cleanup budget from memory/GPU pressure", "context"),
  counter("scheduler.uploadPressure", "Scheduler upload pressure gate active", "lower"),
  counter("scheduler.interactiveRepairFrames", "Frames with pending interactive repair work", "lower"),
  counter("scheduler.interactiveRepairWarning", "Interactive repair queue age warning", "lower"),
  counter("scheduler.zeroBudgetBlockers.total", "Required-visible queues blocked by zero budgets", "lower"),
  counter("scheduler.zeroBudgetBlockers.storage", "Required-visible storage blocked by zero load budget", "lower"),
  counter("scheduler.zeroBudgetBlockers.generation", "Required-visible generation blocked by zero budget", "lower"),
  counter("scheduler.zeroBudgetBlockers.decoration", "Required-visible decoration blocked by zero budget", "lower"),
  counter("scheduler.zeroBudgetBlockers.lighting", "Required-visible lighting blocked by zero budget", "lower"),
  counter("scheduler.zeroBudgetBlockers.meshBuild", "Required-visible meshing blocked by zero budget", "lower"),
  counter("scheduler.zeroBudgetBlockers.meshUpload", "Required-visible upload blocked by zero budget", "lower"),
  counter("scheduler.requiredBudgets.load", "Reserved required-visible storage load budget", "context"),
  counter("scheduler.requiredBudgets.generation", "Reserved required-visible generation budget", "context"),
  counter("scheduler.requiredBudgets.decoration", "Reserved required-visible decoration budget", "context"),
  counter("scheduler.requiredBudgets.lighting", "Reserved required-visible lighting budget", "context"),
  counter("scheduler.requiredBudgets.meshBuild", "Reserved required-visible mesh build budget", "context"),
  counter("scheduler.requiredBudgets.meshUpload", "Reserved required-visible mesh upload budget", "context"),
  counter("scheduler.preloadBudgets.generation", "Preload generation request budget", "context"),
  counter("scheduler.preloadBudgets.load", "Preload storage load budget", "context"),
  counter("scheduler.preloadBudgets.lighting", "Preload lighting budget", "context"),
  counter("scheduler.laneBudgets.requiredVisible.load", "Required-visible lane storage load budget", "context"),
  counter("scheduler.laneBudgets.requiredVisible.generation", "Required-visible lane generation budget", "context"),
  counter("scheduler.laneBudgets.requiredVisible.decoration", "Required-visible lane decoration budget", "context"),
  counter("scheduler.laneBudgets.requiredVisible.lighting", "Required-visible lane lighting budget", "context"),
  counter("scheduler.laneBudgets.requiredVisible.meshBuild", "Required-visible lane mesh build budget", "context"),
  counter("scheduler.laneBudgets.requiredVisible.meshUpload", "Required-visible lane mesh upload budget", "context"),
  counter("scheduler.laneBudgets.preload.load", "Preload lane storage load budget", "context"),
  counter("scheduler.laneBudgets.preload.generation", "Preload lane generation budget", "context"),
  counter("scheduler.laneBudgets.preload.lighting", "Preload lane lighting budget", "context"),
  counter("scheduler.laneBudgets.background.load", "Background lane storage load budget", "context"),
  counter("scheduler.laneBudgets.background.generation", "Background lane generation budget", "context"),
  counter("scheduler.lightingLaneBudgets.requiredVisible", "Required-visible lighting lane budget", "context"),
  counter("scheduler.lightingLaneBudgets.boundaryRequired", "Boundary-required lighting lane budget", "context"),
  counter("scheduler.lightingLaneBudgets.dirtySaveConsistency", "Dirty-save consistency lighting lane budget", "context"),
  counter("scheduler.lightingLaneBudgets.preload", "Preload lighting lane budget", "context"),
  counter("scheduler.lightingLaneBudgets.nonCritical", "Noncritical lighting lane budget", "context"),
  counter("scheduler.budgets.generation", "Effective generation budget", "context"),
  counter("scheduler.budgets.lighting", "Effective lighting budget", "context"),
  counter("scheduler.budgets.meshBuild", "Effective mesh build budget", "context"),
  counter("scheduler.budgets.meshUpload", "Effective mesh upload budget", "context"),
  counter("scheduler.budgets.load", "Effective chunk storage load budget", "context"),
  counter("scheduler.budgets.save", "Effective save serialization budget", "context"),
  counter("scheduler.budgetCaps.generation", "Preset catch-up generation budget cap", "context"),
  counter("scheduler.budgetCaps.meshBuild", "Preset catch-up mesh-build budget cap", "context"),
  counter("scheduler.budgetCaps.meshUpload", "Preset catch-up mesh-upload budget cap", "context"),
  counter("scheduler.budgetCaps.load", "Preset catch-up storage load budget cap", "context"),
  counter("scheduler.budgetCaps.save", "Preset catch-up save serialization budget cap", "context"),
  counter("work.generationStarted", "Generation starts processed this frame", "lower"),
  counter("work.decorationProcessed", "Decoration work processed this frame", "lower"),
  counter("work.lightingProcessed", "Lighting work processed this frame", "lower"),
  counter("work.meshBuilds", "Mesh jobs started this frame", "lower"),
  counter("work.meshUploadSections", "Mesh upload sections processed this frame", "lower"),
  counter("work.saveSerializedRecords", "Save records serialized in last batch", "lower"),
  counter("work.storageLoadStarted", "Chunk storage loads started this frame", "lower"),
  counter("work.storageLoadApplied", "Chunk storage load results applied this frame", "lower"),
  counter("work.storageLoadFailures", "Chunk storage load failures this frame", "lower"),
  counter("work.unloadProcessed", "Chunk unload work processed this frame", "lower"),
  counter("work.unloadMarked", "Chunks marked for unload this frame", "lower"),
  counter("work.unloadRemoved", "Chunks removed by unload this frame", "higher-or-equal"),
  counter("work.unloadEntitiesRemoved", "Entities removed by chunk unload this frame", "context"),
  counter("work.unloadEntitiesRemovedHardUnload", "Entities removed by hard chunk unload this frame", "context"),
  counter("work.unloadEntitiesRemovedRetainedEviction", "Entities removed by retained chunk eviction this frame", "context"),
  counter("streaming.hardScope.total", "Required-visible streaming backlog", "lower"),
  counter("streaming.hardScope.storageMissing", "Required-visible chunks missing storage readiness", "lower"),
  counter("streaming.hardScope.storageQueued", "Required-visible storage loads queued or ready to apply", "lower"),
  counter("streaming.hardScope.storageInFlight", "Required-visible storage reads in flight", "lower"),
  counter("streaming.hardScope.storageBlockedGeneration", "Required-visible generation blocked by storage readiness", "lower"),
  counter("streaming.hardScope.hardScopeChunks", "Required-visible chunks in the renderer-aligned hard scope", "context"),
  counter("streaming.hardScope.hardScopeLoadedChunks", "Loaded chunks inside the renderer-aligned hard scope", "higher-or-equal"),
  counter("streaming.hardScope.hardScopeLoadedHash", "Hash of loaded chunks inside required hard scope", "context"),
  counter("streaming.hardScope.rendererScopeChunks", "Renderer-reported chunks inside render scope", "context"),
  counter("streaming.hardScope.rendererScopeHash", "Hash of renderer-reported chunks inside render scope", "context"),
  counter("streaming.hardScope.rendererHardScopeCountMismatch", "Count mismatch between renderer scope and hard-scope loaded chunks", "lower"),
  counter("streaming.hardScope.rendererHardScopeSignatureMismatch", "Signature mismatch between renderer scope and hard-scope loaded chunks", "lower"),
  counter("streaming.hardScope.rendererHardScopeMismatch", "Mismatch between renderer scope and hard-scope loaded chunks", "lower"),
  counter("streaming.hardScope.generationMissing", "Required-visible chunks missing generation", "lower"),
  counter("streaming.hardScope.decorationMissing", "Required-visible chunks missing decoration", "lower"),
  counter("streaming.hardScope.lightingMissing", "Required-visible chunks missing lighting", "lower"),
  counter("streaming.hardScope.meshMissing", "Required-visible chunks missing a render mesh", "lower"),
  counter("streaming.hardScope.drawableTerrainChunks", "Required-visible chunks with drawable terrain", "higher-or-equal"),
  counter("streaming.hardScope.countOnlyRenderStateChunks", "Required-visible chunks with count-only render state", "lower"),
  counter("streaming.hardScope.uploadQueuedSections", "Required-visible mesh sections waiting upload", "lower"),
  counter("streaming.hardScope.meshWorkerUnavailableAttempts", "Mesh worker unavailable attempts while tracking hard scope", "lower"),
  counter("streaming.hardScope.immediateFov.total", "Immediate-FOV required-visible backlog", "lower"),
  counter("streaming.hardScope.immediateFov.chunks", "Immediate-FOV chunks sampled in hard scope", "context"),
  counter("streaming.hardScope.immediateFov.storageMissing", "Immediate-FOV chunks missing storage readiness", "lower"),
  counter("streaming.hardScope.immediateFov.generationMissing", "Immediate-FOV chunks missing generation", "lower"),
  counter("streaming.hardScope.immediateFov.decorationMissing", "Immediate-FOV chunks missing decoration", "lower"),
  counter("streaming.hardScope.immediateFov.lightingMissing", "Immediate-FOV chunks missing lighting", "lower"),
  counter("streaming.hardScope.immediateFov.meshMissing", "Immediate-FOV chunks missing a render mesh", "lower"),
  counter("streaming.hardScope.immediateFov.drawableTerrainChunks", "Immediate-FOV chunks with drawable terrain", "higher-or-equal"),
  counter("streaming.hardScope.immediateFov.latency.pending.drawable", "Immediate-FOV chunks still waiting for drawable transition", "lower"),
  counter("streaming.hardScope.immediateFov.latency.lastLatencyFrames.drawable", "Most recent immediate-FOV drawable latency", "lower"),
  counter("streaming.hardScope.immediateFov.latency.maxLatencyFrames.drawable", "Worst immediate-FOV drawable latency", "lower"),
  counter("streaming.hardScope.immediateFov.latency.oldestPendingFrames.drawable", "Oldest pending immediate-FOV drawable latency", "lower"),
  counter("streaming.hardScope.general.total", "Non-immediate required-visible backlog", "lower"),
  counter("streaming.hardScope.general.chunks", "Non-immediate chunks sampled in hard scope", "context"),
  counter("streaming.hardScope.general.storageMissing", "Non-immediate hard-scope chunks missing storage readiness", "lower"),
  counter("streaming.hardScope.general.generationMissing", "Non-immediate hard-scope chunks missing generation", "lower"),
  counter("streaming.hardScope.general.decorationMissing", "Non-immediate hard-scope chunks missing decoration", "lower"),
  counter("streaming.hardScope.general.lightingMissing", "Non-immediate hard-scope chunks missing lighting", "lower"),
  counter("streaming.hardScope.general.meshMissing", "Non-immediate hard-scope chunks missing a render mesh", "lower"),
  counter("streaming.hardScope.general.drawableTerrainChunks", "Non-immediate hard-scope chunks with drawable terrain", "higher-or-equal"),
  counter("streaming.hardScope.general.countOnlyRenderStateChunks", "Non-immediate hard-scope chunks with count-only render state", "lower"),
  counter("streaming.hardScope.latency.activeChunks", "Hard-scope chunks currently tracked for lifecycle latency", "context"),
  counter("streaming.hardScope.latency.pending.drawable", "Hard-scope chunks still waiting for drawable transition", "lower"),
  counter("streaming.hardScope.latency.lastLatencyFrames.drawable", "Most recent hard-scope drawable latency", "lower"),
  counter("streaming.hardScope.latency.maxLatencyFrames.drawable", "Worst hard-scope drawable latency", "lower"),
  counter("streaming.hardScope.latency.oldestPendingFrames.drawable", "Oldest pending hard-scope drawable latency", "lower"),
  counter("streaming.pipeline.blockerCode", "Dominant required-visible terrain pipeline blocker", "context"),
  counter("streaming.pipeline.backlog", "Required-visible terrain pipeline blocker backlog", "lower"),
  counter("streaming.pipeline.evidence.meshRequiredVisibleQueued", "Required-visible mesh build queue evidence", "lower"),
  counter("streaming.pipeline.evidence.meshUploadRequiredVisibleQueue", "Required-visible mesh upload queue evidence", "lower"),
  counter("streaming.pipeline.evidence.meshBuiltButNotUploaded", "Built mesh sections still waiting for upload", "lower"),
  counter("streaming.pipeline.evidence.requiredUploadQueued", "Priority mesh upload queue evidence", "lower"),
  counter("streaming.pipeline.evidence.meshLightDirtyBlockedSections", "Light-dirty sections blocking required-visible meshes", "lower"),
  counter("streaming.pipeline.evidence.meshLightPropagationPendingSections", "Sections waiting for light propagation before final mesh", "lower"),
  counter("streaming.pipeline.evidence.meshLightSettledSections", "Mesh candidate sections with settled lighting", "higher-or-equal"),
  counter("streaming.preload.total", "Preload backlog outside hard render scope", "lower"),
  counter("streaming.preload.storage", "Preload storage backlog", "lower"),
  counter("streaming.preload.storageQueued", "Preload storage records ready to apply", "lower"),
  counter("streaming.preload.storageInFlight", "Preload storage reads in flight", "lower"),
  counter("streaming.preload.activeStorage", "Active preload storage work", "lower"),
  counter("streaming.preload.generation", "Preload generation backlog", "lower"),
  counter("streaming.preload.activeWork", "Active preload storage/generation work consuming the preload cap", "lower"),
  counter("streaming.preload.adjacentScope", "Adjacent preload candidate chunks outside hard scope", "context"),
  counter("streaming.preload.directionalScope", "Directional/FOV preload candidate chunks outside hard scope", "context"),
  counter("streaming.preload.candidateScope", "Total preload candidate chunks outside hard scope", "context"),
  counter("streaming.preload.backlogCap", "Preload backlog cap", "context"),
  counter("streaming.preload.inFlightCap", "Preload in-flight cap", "context"),
  counter("streaming.preload.capacity", "Remaining preload backlog capacity", "higher-or-equal"),
  counter("preload.adjacentStorageStarts", "Adjacent preload storage starts", "context"),
  counter("preload.directionalStorageStarts", "Directional preload storage starts", "context"),
  counter("preload.adjacentChunkRequests", "Adjacent preload generation requests", "context"),
  counter("preload.directionalChunkRequests", "Directional preload generation requests", "context"),
  counter("preload.attempts", "Unique preload chunks attempted", "context"),
  counter("preload.hits", "Preload chunks later promoted into hard scope", "higher-or-equal"),
  counter("preload.hitRate", "Preload hit rate", "higher-or-equal"),
  counter("preload.lateHits", "Deferred preload mesh late hits", "higher-or-equal"),
  counter("preload.lateHitRate", "Deferred preload mesh late hit rate", "higher-or-equal"),
  counter("preload.cancellations", "Preload cancellations across storage, generation, and mesh", "lower"),
  counter("preload.demotions", "Preload demotions retained as background work", "lower"),
  counter("preload.retainedUsefulChunks", "Useful retained preload chunks", "context"),
  counter("streaming.retained.chunks", "Retained loaded chunks outside active hard/preload scope", "context"),
  counter("streaming.retained.usefulChunks", "Retained chunks with useful preload data", "context"),
  counter("streaming.retained.cap", "Retained chunk count cap", "context"),
  counter("streaming.retained.overCap", "Retained chunks over count cap", "lower"),
  counter("streaming.retained.estimatedBytes", "Estimated retained chunk memory", "lower", "bytes"),
  counter("streaming.retained.memoryCapBytes", "Retained chunk memory cap", "context", "bytes"),
  counter("streaming.retained.memoryOverCapBytes", "Retained chunk memory over cap", "lower", "bytes"),
  counter("streaming.scope.hardChunks", "Loaded hard-scope chunks classified for active traversal", "context"),
  counter("streaming.scope.preloadChunks", "Preload-scope chunks outside hard traversal", "context"),
  counter("streaming.scope.retainedChunks", "Retained chunks outside hard/preload traversal", "context"),
  counter("streaming.scope.inactiveChunks", "Loaded chunks inactive for active traversal", "context"),
  counter("streaming.scope.preloadTraversalSkips", "Preload chunks rejected before render traversal", "higher-or-equal"),
  counter("streaming.scope.retainedTraversalSkips", "Retained chunks rejected before render traversal", "higher-or-equal"),
  counter("streaming.scope.nonHardTraversalAttempts", "Non-hard chunks attempting active render traversal", "lower"),
  counter("streaming.scope.preloadVisibleTraversalAttempts", "Preload chunks reaching visible terrain traversal", "lower"),
  counter("streaming.scope.retainedVisibleTraversalAttempts", "Retained chunks reaching visible terrain traversal", "lower"),
  counter("streaming.scope.nonHardVisibleTraversalAttempts", "Non-hard chunks reaching visible terrain traversal", "lower"),
  counter("streaming.scope.preloadRequiredUploadSections", "Preload chunks uploaded through required-visible slots", "lower"),
  counter("streaming.scope.retainedTickedChunks", "Retained chunks ticked by simulation", "lower"),
  counter("streaming.scope.retainedUnexpectedLightRuns", "Retained chunks lit without dirty or promotion reason", "lower"),
  counter("streaming.scope.retainedTraversalWarning", "Retained traversal warning active", "lower"),
  counter("streaming.scope.nonHardVisibleTraversalWarning", "Non-hard visible traversal warning active", "lower"),
  counter("streaming.scope.preloadRequiredUploadWarning", "Preload consumed required upload slot warning active", "lower"),
  counter("streaming.scope.retainedTickOrLightWarning", "Retained tick/light warning active", "lower"),
  counter("streaming.scope.warningCount", "Active scope-class boundary warnings", "lower"),
  counter("editRender.pendingChunks", "Chunks waiting for edit-to-render repair", "lower"),
  counter("editRender.oldestPendingAgeMs", "Oldest pending edit render age", "lower", "ms"),
  counter("editRender.lastTotalLatencyFrames", "Last edit-to-render latency", "lower"),
  counter("editRender.maxTotalLatencyFrames", "Worst edit-to-render latency", "lower"),
  counter("debugHud.visible", "Debug HUD visible", "context"),
  counter("debugHud.updateIntervalSeconds", "Debug HUD update interval", "context", "s"),
  counter("debugHud.throttledUpdateIntervalSeconds", "Debug HUD throttled update interval", "context", "s"),
  counter("debugHud.costThresholdMs", "Debug HUD throttle cost threshold", "context", "ms"),
  counter("debugHud.throttled", "Debug HUD throttle active", "lower"),
  counter("debugHud.throttleEvents", "Debug HUD throttle activations", "lower"),
  counter("debugHud.skippedVerboseLines", "Debug HUD verbose lines skipped while throttled", "lower"),
  counter("debugHud.fullLineCount", "Debug HUD full diagnostic line count", "context"),
  counter("debugHud.renderedLineCount", "Debug HUD rendered diagnostic line count", "context"),
  counter("debugHud.maxLines", "Debug HUD line cap", "context"),
  counter("debugHud.maxLineLengthLimit", "Debug HUD line length cap", "context"),
  counter("debugHud.updates", "Debug HUD updates", "lower"),
  counter("debugHud.skippedFrames", "Debug HUD skipped frames", "higher-or-equal"),
  counter("debugHud.metricBuilds", "Debug HUD metric builds", "lower"),
  counter("debugHud.domUpdates", "Debug HUD DOM field updates", "lower"),
  counter("debugHud.changedLines", "Debug HUD changed lines", "lower"),
  counter("debugHud.lineCount", "Debug HUD line count", "context"),
  counter("debugHud.maxLineLength", "Debug HUD longest rendered line", "lower"),
  counter("debugHud.truncatedLines", "Debug HUD truncated lines", "lower"),
  counter("debugHud.cappedLines", "Debug HUD lines hidden by cap", "lower"),
  counter("debugHud.lastUpdateTimeMs", "Debug HUD update cost", "lower", "ms"),
  counter("chunkLifecycle.queues.saving", "Chunk save queue", "lower"),
  counter("chunkLifecycle.queues.savingInFlight", "Chunk save records in flight", "lower"),
  counter("chunkLifecycle.save.dirtyRecords", "Dirty chunk-section save records", "lower"),
  counter("chunkLifecycle.save.dirtyChunks", "Chunks with dirty save records", "lower"),
  counter("chunkLifecycle.save.oldestQueuedAgeMs", "Oldest queued save record age", "lower", "ms"),
  counter("chunkLifecycle.save.oldestDirtyAgeMs", "Oldest dirty save record age", "lower", "ms"),
  counter("chunkLifecycle.save.oldestInFlightAgeMs", "Oldest in-flight save record age", "lower", "ms"),
  counter("chunkLifecycle.save.acknowledgedRecords", "World save acknowledged records", "higher-or-equal"),
  counter("chunkLifecycle.save.staleRecords", "World save stale records requeued", "lower"),
  counter("chunkLifecycle.save.failedRecords", "World save failed records requeued", "lower"),
  counter("chunkLifecycle.save.retainedCleanupPriorityChunks", "Retained cleanup dirty chunks prioritized for save", "lower"),
  counter("chunkLifecycle.save.retainedCleanupPriorityRecords", "Retained cleanup dirty records prioritized for save", "lower"),
  counter("chunkLifecycle.save.retainedCleanupSerializedRecords", "Retained cleanup save records serialized in last batch", "higher-or-equal"),
  counter("chunkLifecycle.save.retainedCleanupAcknowledgedRecords", "Retained cleanup save records acknowledged", "higher-or-equal"),
  counter("chunkLifecycle.save.retainedCleanupAcknowledgedChunks", "Retained cleanup chunks with acknowledged saves", "higher-or-equal"),
  counter("chunkLifecycle.save.retainedCleanupEvictableChunks", "Retained cleanup chunks made evictable after save", "higher-or-equal"),
  counter("chunkLifecycle.queues.unloading", "Chunks currently marked unloading", "lower"),
  counter("chunkLifecycle.states.unloading", "Chunks in unloading lifecycle state", "lower"),
  counter("chunkLifecycle.unload.marked", "Chunks marked for unload in last prune", "lower"),
  counter("chunkLifecycle.unload.removed", "Chunks removed in last prune", "higher-or-equal"),
  counter("chunkLifecycle.unload.protectedChunks", "Chunks protected from unload in last prune", "lower"),
  counter("chunkLifecycle.unload.retainedProtectedChunks", "Retained chunks protected from unload in last prune", "lower"),
  counter("chunkLifecycle.unload.retainedCleanupSavePriorityChunks", "Retained cleanup chunks blocked only by unsaved data", "lower"),
  counter("chunkLifecycle.unload.retainedCleanupSavePriorityRecords", "Retained cleanup records blocking eviction", "lower"),
  counter("chunkLifecycle.unload.retainedEvictionMarked", "Retained chunks marked for eviction in last prune", "lower"),
  counter("chunkLifecycle.unload.retainedEvictionRemoved", "Retained chunks removed by eviction in last prune", "higher-or-equal"),
  counter("chunkLifecycle.unload.retainedEvictionBlockedReasonCode", "Retained eviction blocked reason in last prune", "lower"),
  counter("chunkLifecycle.unload.retainedEvictionBlockedCount", "Retained eviction blocked candidate count in last prune", "lower"),
  counter("chunk.drawableTerrain", "Chunks with drawable terrain in required hard scope", "higher-or-equal"),
  counter("chunk.countOnlyRenderState", "Chunks with count-only terrain render state in required hard scope", "lower"),
  counter("chunk.hardScope", "Required hard-scope chunk count", "context"),
  counter("chunk.hardScopeLoaded", "Loaded chunks in required hard scope", "higher-or-equal"),
  counter("chunk.immediateFovScope", "Immediate-FOV chunk count in hard scope", "context"),
  counter("chunk.immediateFovDrawableLatencyFrames", "Immediate-FOV drawable latency surfaced for HUD", "lower"),
  counter("chunk.centerViewBlockedStageCode", "Center-view chunk terrain blocker stage", "context"),
  counter("chunk.throttleReasonCode", "Chunk loading active throttle reason", "context"),
  counter("chunk.preloadScope", "Optional preload backlog count", "lower"),
  counter("chunk.retained", "Retained loaded chunk count outside active hard/preload scope", "context"),
  counter("totalChunks", "Loaded chunks", "lower"),
  counter("totalSections", "Loaded sections", "lower"),
  counter("sectionAllocation.possible", "Possible chunk sections", "context"),
  counter("sectionAllocation.empty", "Empty allocated sections", "lower"),
  counter("sectionAllocation.skippedEmpty", "Skipped empty sections", "higher"),
  counter("sectionAllocation.allocatedBytes", "Allocated section backing bytes", "lower", "bytes"),
  counter("sectionAllocation.allocations", "Section allocation events", "lower"),
  counter("sectionAllocation.prunes", "Section prune events", "context"),
  counter("sectionAllocation.skippedEmptyPayloads", "Skipped empty section payloads", "higher-or-equal"),
  counter("render.renderDistanceChunks", "In-range chunks", "lower"),
  counter("render.renderDistanceScopeHash", "In-range chunk scope hash", "context"),
  counter("render.renderDistanceScopePlayerChunkX", "In-range scope player chunk X", "context"),
  counter("render.renderDistanceScopePlayerChunkZ", "In-range scope player chunk Z", "context"),
  counter("render.renderDistanceScopeChunkRadius", "In-range scope chunk radius", "context"),
  counter("render.renderDistanceSections", "In-range sections", "lower"),
  counter("render.renderDistanceAllocatedSections", "Allocated sections inside render scope", "lower"),
  counter("render.renderDistanceEmptySections", "Allocated empty sections inside render scope", "lower"),
  counter("render.renderDistanceRenderableSections", "Renderable sections inside render scope", "lower"),
  counter("render.renderableSectionCacheHits", "Renderable section cache hits this frame", "higher-or-equal"),
  counter("render.renderableSectionCacheRefreshes", "Renderable section cache refreshes this frame", "lower"),
  counter("render.renderableSectionCacheDirtyRefreshes", "Dirty renderable section cache refreshes this frame", "lower"),
  counter("render.renderableSectionCacheSkippedEmptyChunks", "Chunks skipped because renderable section cache is empty", "higher-or-equal"),
  counter("render.renderableEmptyChunkSkips", "Chunks skipped by empty renderable section cache", "higher-or-equal"),
  counter("render.renderableSectionMaskTests", "Renderable section mask entries tested for visibility", "lower"),
  counter("render.renderableSectionScansAvoided", "Section scans avoided by renderable section cache", "higher-or-equal"),
  counter("render.allocatedSectionScansAvoided", "Allocated section scans avoided by renderable section cache", "higher-or-equal"),
  counter("render.skippedUnallocatedSections", "Unallocated sections skipped before visibility work", "higher-or-equal"),
  counter("render.skippedEmptySections", "Empty or unallocated sections skipped before visibility work", "higher-or-equal"),
  counter("render.retainedChunks", "Loaded chunks outside terrain render scope", "context"),
  counter("render.renderScopeCacheHit", "Render-distance scope cache hit this frame", "higher-or-equal"),
  counter("render.renderScopeCacheHits", "Render-distance scope cache hits", "higher-or-equal"),
  counter("render.renderScopeCacheMisses", "Render-distance scope cache misses", "lower"),
  counter("render.renderScopeScannedChunks", "Render-scope coordinate visits while rebuilding render scope", "lower"),
  counter("render.renderScopeTimeMs", "Render-scope visibility traversal cost", "lower", "ms"),
  counter("render.frustumTimeMs", "Render frustum/scope visibility pass cost before occlusion", "lower", "ms"),
  counter("render.preloadTraversalSkips", "Preload chunks rejected before render traversal", "higher-or-equal"),
  counter("render.retainedTraversalSkips", "Retained chunks rejected before render traversal", "higher-or-equal"),
  counter("render.nonHardScopeTraversalAttempts", "Non-hard-scope chunks rejected before or during render traversal", "lower"),
  counter("render.preloadVisibleTraversalAttempts", "Preload chunks rejected after reaching visible terrain traversal", "lower"),
  counter("render.retainedVisibleTraversalAttempts", "Retained chunks rejected after reaching visible terrain traversal", "lower"),
  counter("render.nonHardVisibleTraversalAttempts", "Non-hard chunks rejected after reaching visible terrain traversal", "lower"),
  counter("render.nonHardVisibleTraversalWarning", "Visible traversal warning for non-hard chunks", "lower"),
  counter("render.renderSortItems", "Terrain render items sorted this frame", "lower"),
  counter("render.renderSortTimeMs", "Terrain render sort cost", "lower", "ms"),
  counter("render.transparentSortItems", "Transparent terrain chunks sorted this frame", "lower"),
  counter("render.transparentSortTimeMs", "Transparent terrain sort cost", "lower", "ms"),
  counter("render.meshPriorityItems", "Mesh priority candidates scanned this frame", "lower"),
  counter("render.meshPrioritySelected", "Mesh priority candidates selected this frame", "context"),
  counter("render.meshPriorityTimeMs", "Mesh priority selection cost", "lower", "ms"),
  counter("priority.distanceSortItems", "Cached radius offset items sorted this frame", "lower"),
  counter("priority.distanceSortTimeMs", "Cached radius offset sort cost", "lower", "ms"),
  counter("priority.prioritySortItems", "Look-direction offset items sorted this frame", "lower"),
  counter("priority.prioritySortTimeMs", "Look-direction offset sort cost", "lower", "ms"),
  counter("priority.priorityCacheHits", "Look-direction priority offset cache hits", "higher-or-equal"),
  counter("priority.priorityCacheMisses", "Look-direction priority offset cache misses", "lower"),
  counter("render.visibleChunks", "Frustum-visible chunks", "lower"),
  counter("render.visibleSections", "Frustum-visible sections", "lower"),
  counter("render.drawnChunks", "Drawn chunks", "lower"),
  counter("render.drawnSections", "Drawn sections", "lower"),
  counter("render.culledChunks", "Frustum-culled chunks", "context"),
  counter("render.culledSections", "Frustum-culled sections", "context"),
  counter("render.occlusionRequested", "Section occlusion requested by settings or preset", "context"),
  counter("render.sectionOcclusionRequested", "Section occlusion requested by settings or preset", "context"),
  counter("render.occlusionActive", "Section occlusion active for this render frame", "context"),
  counter("render.sectionOcclusionActive", "Section occlusion active for this render frame", "context"),
  counter("render.occlusionDecisionReasonCode", "Section occlusion runtime decision reason code", "context"),
  counter("render.occlusionSampleFrame", "Section occlusion runtime probe/sample frame", "context"),
  counter("render.occlusionMeasuringFrame", "Section occlusion bootstrap measuring frame", "context"),
  counter("render.occlusionNormalActiveFrame", "Section occlusion normal active frame", "context"),
  counter("render.occlusionCullingEnabled", "Section occlusion culling enabled", "context"),
  counter("render.occlusionCulledChunks", "Occlusion-culled chunks", "context"),
  counter("render.occlusionCulledSections", "Occlusion-culled sections", "lower"),
  counter("render.occlusionVisitedSections", "Occlusion visited sections", "context"),
  counter("render.occlusionDrawableSections", "Occlusion drawable sections", "context"),
  counter("render.occlusionTimeMs", "Section occlusion traversal cost", "lower", "ms"),
  counter("render.occlusionAverageTimeMs", "Rolling average section occlusion traversal cost", "lower", "ms"),
  counter("render.occlusionAverageCulledSections", "Rolling average occlusion-culled sections", "context"),
  counter("render.occlusionAverageDrawnSections", "Rolling average drawn sections while occlusion is sampled", "context"),
  counter("render.occlusionAverageVisibleSections", "Rolling average visible sections while occlusion is sampled", "context"),
  counter("render.occlusionAverageFrameTimeImpactMs", "Rolling average over-budget frame-time impact while occlusion is sampled", "lower", "ms"),
  counter("render.occlusionCulledSectionRatio", "Rolling occlusion benefit ratio", "higher-or-equal"),
  counter("render.occlusionCostRatio", "Rolling occlusion cost-to-frame-budget ratio", "lower"),
  counter("render.occlusionMinCulledSectionRatio", "Active preset minimum occlusion benefit ratio", "context"),
  counter("render.occlusionMaxTimeMs", "Active preset maximum occlusion cost", "context", "ms"),
  counter("render.occlusionHardMaxTimeMs", "Hard occlusion over-budget cost limit", "context", "ms"),
  counter("render.occlusionSampleCount", "Rolling occlusion decision sample count", "context"),
  counter("render.occlusionDecisionDisabledFrames", "Frames since occlusion was disabled by runtime decision", "context"),
  counter("render.occlusionProbeFramesRemaining", "Runtime occlusion probe frames remaining", "context"),
  counter("render.occlusionSamplingFramesRemaining", "Runtime occlusion sampling frames remaining", "context"),
  counter("render.occlusionSampleNextFrames", "Frames until next runtime occlusion sampling frame", "lower"),
  counter("render.occlusionSkipSamplingFrames", "Runtime occlusion sampling frames skipped while over budget", "lower"),
  counter("render.vertices", "Terrain and overlay vertices", "lower"),
  counter("render.terrainVertices", "Submitted terrain vertices", "lower"),
  counter("render.terrainNaiveVertices", "Naive visible terrain vertices", "context"),
  counter("render.naiveVertices", "Legacy naive terrain vertex comparison", "context"),
  counter("render.terrainDrawCalls", "Terrain draw calls", "lower"),
  counter("render.terrainOpaqueDrawCalls", "Opaque terrain draw calls", "lower"),
  counter("render.terrainTransparentDrawCalls", "Transparent terrain draw calls", "lower"),
  counter("render.terrainOpaqueVertices", "Opaque terrain vertices", "lower"),
  counter("render.terrainTransparentVertices", "Transparent terrain vertices", "lower"),
  counter("render.terrainOpaqueNaiveVertices", "Naive opaque terrain vertices", "context"),
  counter("render.terrainTransparentNaiveVertices", "Naive transparent terrain vertices", "context"),
  counter("render.terrainOpaqueTimeMs", "Opaque terrain submission time", "lower", "ms"),
  counter("render.terrainTransparentTimeMs", "Transparent terrain submission time", "lower", "ms"),
  counter("render.terrainOpaqueMaterialBatches", "Opaque terrain material batches", "lower"),
  counter("render.terrainTransparentMaterialBatches", "Transparent terrain material batches", "lower"),
  counter("render.terrainOpaqueShaderProgramSwitches", "Opaque terrain shader switches", "lower"),
  counter("render.terrainTransparentShaderProgramSwitches", "Transparent terrain shader switches", "lower"),
  counter("render.terrainOpaqueTextureSwitches", "Opaque terrain texture switches", "lower"),
  counter("render.terrainTransparentTextureSwitches", "Transparent terrain texture switches", "lower"),
  counter("render.terrainOpaqueBlendStateChanges", "Opaque terrain blend state changes", "lower"),
  counter("render.terrainTransparentBlendStateChanges", "Transparent terrain blend state changes", "lower"),
  counter("render.terrainOpaqueDepthMaskChanges", "Opaque terrain depth-mask changes", "lower"),
  counter("render.terrainTransparentDepthMaskChanges", "Transparent terrain depth-mask changes", "lower"),
  counter("render.drawCalls", "Total draw calls", "lower"),
  counter("render.cloudDrawCalls", "Cloud draw calls", "lower"),
  counter("render.cloudVertices", "Cloud vertices", "lower"),
  counter("render.cloudsEnabled", "Clouds enabled", "lower"),
  counter("render.fogEnabled", "Fog enabled", "lower"),
  counter("render.fancyLeavesEnabled", "Fancy leaves enabled", "lower"),
  counter("render.smoothLightingEnabled", "Smooth lighting enabled", "lower"),
  counter("render.particlesEnabled", "Particles enabled", "context"),
  counter("visual.activeSettings", "Supported visual settings requested", "context"),
  counter("visual.disabledSettings", "Supported visual settings disabled", "context"),
  counter("visual.unavailableSettings", "Unavailable visual settings", "context"),
  counter("visual.requestedUnavailableSettings", "Unavailable visual settings requested", "lower"),
  counter("visual.cloudsActive", "Cloud runtime gate active", "lower"),
  counter("visual.fogActive", "Fog runtime gate active", "lower"),
  counter("visual.fancyLeavesActive", "Fancy leaf runtime gate active", "lower"),
  counter("visual.smoothLightingActive", "Smooth lighting runtime gate active", "lower"),
  counter("visual.particlesSupported", "Particle visual setting implemented", "context"),
  counter("visual.particlesActive", "Particle runtime gate active", "context"),
  counter("visual.sectionOcclusionActive", "Section occlusion runtime gate active", "context"),
  counter("visual.terrainQualityTier", "World terrain quality tier", "lower"),
  counter("visual.terrainQualityRequestedTier", "Requested terrain quality tier", "lower"),
  counter("visual.decorationCandidateStep", "Decoration candidate sampling step", "higher-or-equal"),
  counter("visual.entityDistance", "Entity visual distance", "lower"),
  counter("render.entityRenderDistance", "Entity render distance", "context"),
  counter("render.entitiesRendered", "Entities rendered", "lower"),
  counter("render.entitiesSkippedTerrainNotDrawable", "Entities skipped because terrain is not drawable", "context"),
  counter("render.entitiesSkippedPreloadChunk", "Entities skipped from preload chunks during rendering", "context"),
  counter("render.entitiesSkippedRetainedChunk", "Entities skipped from retained chunks during rendering", "context"),
  counter("render.entityRenderTimeMs", "Entity render time", "lower", "ms"),
  counter("render.entityInstancedBatches", "Instanced entity batches", "lower"),
  counter("render.entityInstancedInstances", "Instanced entity instances", "context"),
  counter("render.entityInstancedUploadBytes", "Instanced entity upload bytes", "lower", "bytes"),
  counter("render.entityInstancedUploadTimeMs", "Instanced entity upload time", "lower", "ms"),
  counter("render.entityModelParts", "Entity model parts", "context"),
  counter("render.entityModelDrawCalls", "Entity model draw calls", "lower"),
  counter("render.entityModelUploadBytes", "Entity model upload bytes", "lower", "bytes"),
  counter("render.entityModelUploadTimeMs", "Entity model upload time", "lower", "ms"),
  counter("render.entityFallbackDrawCalls", "Entity fallback draw calls", "lower"),
  counter("render.entityFallbackUploadBytes", "Entity fallback upload bytes", "lower", "bytes"),
  counter("render.entityFallbackUploadTimeMs", "Entity fallback upload time", "lower", "ms"),
  counter("render.pixelRatio", "Effective pixel ratio", "lower"),
  counter("render.canvasCssWidth", "Canvas CSS width", "context"),
  counter("render.canvasCssHeight", "Canvas CSS height", "context"),
  counter("render.canvasBackingWidth", "Canvas backing width", "lower"),
  counter("render.canvasBackingHeight", "Canvas backing height", "lower"),
  counter("render.canvasPixels", "Canvas pixels", "lower"),
  counter("chunkLoadQueue", "Chunk load queue", "lower"),
  counter("storage.chunkLoadQueued", "Chunk storage load queue", "lower"),
  counter("storage.chunkLoadInFlight", "Chunk storage loads in flight", "lower"),
  counter("storage.chunkLoadInFlightRequiredVisible", "Required-visible storage reads in flight by lane", "lower"),
  counter("storage.chunkLoadInFlightPreload", "Preload storage reads in flight by lane", "lower"),
  counter("storage.chunkLoadActive", "Chunk storage reads pending or waiting to apply", "lower"),
  counter("storage.chunkLoadActiveRequiredVisible", "Required-visible storage reads pending or waiting to apply", "lower"),
  counter("storage.chunkLoadActivePreload", "Preload storage reads pending or waiting to apply", "lower"),
  counter("storage.requiredChunkLoadQueued", "Required-visible chunk storage queued", "lower"),
  counter("storage.requiredChunkLoadInFlight", "Required-visible chunk storage in flight", "lower"),
  counter("storage.preloadChunkLoadQueued", "Preload chunk storage queued", "lower"),
  counter("storage.preloadChunkLoadInFlight", "Preload chunk storage in flight", "lower"),
  counter("storage.chunkPreloadStorageDrops", "Queued preload storage results dropped after direction/scope change", "lower"),
  counter("storage.chunkPreloadGenerationCancels", "Queued preload generation requests cancelled after direction/scope change", "lower"),
  counter("storage.storageBlockedGeneration", "Generation blocked by required storage reads", "lower"),
  counter("storage.chunkLoadLoadedChunks", "Chunk storage loaded chunks", "context"),
  counter("storage.chunkLoadRequests", "Chunk storage load requests", "context"),
  counter("storage.chunkLoadRecords", "Chunk storage records loaded", "context"),
  counter("storage.chunkLoadStarts", "Chunk storage load starts this frame", "lower"),
  counter("storage.chunkLoadReadStarts", "Chunk storage low-level read starts", "context"),
  counter("storage.chunkLoadLastReadStartedAtMs", "Last chunk storage read start timestamp", "context", "ms"),
  counter("storage.chunkLoadFailures", "Chunk storage load failures", "context"),
  counter("storage.chunkLoadLastFailures", "Chunk storage load failures this frame", "lower"),
  counter("storage.chunkLoadLateSkips", "Late chunk storage records skipped to preserve runtime data", "lower"),
  counter("storage.chunkLoadLastLateSkips", "Late chunk storage records skipped in the last frame", "lower"),
  counter("storage.chunkLoadLastReadMs", "Legacy chunk storage read elapsed time", "lower", "ms"),
  counter("storage.chunkLoadLargestReadMs", "Largest legacy chunk storage read elapsed time", "lower", "ms"),
  counter("storage.chunkLoadLastAsyncWaitMs", "Chunk storage async read wait latency", "lower", "ms"),
  counter("storage.chunkLoadLargestAsyncWaitMs", "Largest chunk storage async read wait latency", "lower", "ms"),
  counter("storage.chunkLoadLastSyncReadMs", "Chunk storage synchronous read cost", "lower", "ms"),
  counter("storage.chunkLoadLargestSyncReadMs", "Largest chunk storage synchronous read cost", "lower", "ms"),
  counter("storage.chunkLoadApplyQueued", "Chunk storage loaded-result apply queue", "lower"),
  counter("storage.chunkLoadApplyQueuedRequiredVisible", "Required-visible storage apply queue by lane", "lower"),
  counter("storage.chunkLoadApplyQueuedPreload", "Preload storage apply queue by lane", "lower"),
  counter("storage.chunkLoadApplies", "Chunk storage loaded results applied", "lower"),
  counter("storage.chunkLoadAppliedRecords", "Chunk storage records applied", "context"),
  counter("storage.chunkLoadLastDeserializeMs", "Chunk storage deserialize/apply cost", "lower", "ms"),
  counter("storage.chunkLoadLargestDeserializeMs", "Largest chunk storage deserialize/apply", "lower", "ms"),
  counter("storage.saveLastSerializationMs", "Save serialization cost", "lower", "ms"),
  counter("storage.saveLargestSerializationMs", "Largest save serialization", "lower", "ms"),
  counter("storage.saveLastMetadataReadStartedAtMs", "Last save metadata read start timestamp", "context", "ms"),
  counter("storage.saveLastMetadataReadAsyncWaitMs", "Save metadata async read wait latency", "lower", "ms"),
  counter("storage.saveLargestMetadataReadAsyncWaitMs", "Largest save metadata async read wait latency", "lower", "ms"),
  counter("storage.saveLastMetadataReadSyncMs", "Save metadata synchronous read cost", "lower", "ms"),
  counter("storage.saveLargestMetadataReadSyncMs", "Largest save metadata synchronous read cost", "lower", "ms"),
  counter("storage.saveSerializedBytes", "Total save serialized bytes", "lower"),
  counter("storage.saveLastSerializedBytes", "Last save serialized bytes", "lower"),
  counter("storage.saveLargestSerializedBytes", "Largest save serialized bytes", "lower"),
  counter("storage.saveLargestSerializationStepMs", "Largest single save serialization step", "lower", "ms"),
  counter("storage.saveInFlightWrites", "Save writes in flight", "lower"),
  counter("storage.saveWriteRetries", "Save write retries", "lower"),
  counter("storage.saveAcknowledgedRecords", "Acknowledged dirty save records", "higher-or-equal"),
  counter("storage.saveLastAcknowledgedRecords", "Dirty save records acknowledged by the last write", "higher-or-equal"),
  counter("storage.saveLastWriteStartedAtMs", "Last save write start timestamp", "context", "ms"),
  counter("storage.saveLastWriteMs", "Legacy save write elapsed time", "lower", "ms"),
  counter("storage.saveLargestWriteMs", "Largest legacy save write elapsed time", "lower", "ms"),
  counter("storage.saveLastAsyncWriteMs", "Save async write wait latency", "lower", "ms"),
  counter("storage.saveLargestAsyncWriteMs", "Largest save async write wait latency", "lower", "ms"),
  counter("storage.saveLastSyncWriteMs", "Save synchronous write cost", "lower", "ms"),
  counter("storage.saveLargestSyncWriteMs", "Largest save synchronous write cost", "lower", "ms"),
  counter("storage.worldListRecords", "World list records", "context"),
  counter("storage.worldListLastReadStartedAtMs", "Last world-list read start timestamp", "context", "ms"),
  counter("storage.worldListLastReadMs", "Legacy world list read elapsed time", "lower", "ms"),
  counter("storage.worldListLargestReadMs", "Largest legacy world list read elapsed time", "lower", "ms"),
  counter("storage.worldListLastAsyncWaitMs", "World-list async read wait latency", "lower", "ms"),
  counter("storage.worldListLargestAsyncWaitMs", "Largest world-list async read wait latency", "lower", "ms"),
  counter("storage.worldListLastSyncReadMs", "World-list synchronous read cost", "lower", "ms"),
  counter("storage.worldListLargestSyncReadMs", "Largest world-list synchronous read cost", "lower", "ms"),
  counter("storage.lastSyncStorageStepMs", "Last synchronous storage step", "lower", "ms"),
  counter("storage.largestSyncStorageStepMs", "Largest synchronous storage step", "lower", "ms"),
  counter("storage.frameSyncStorageStepMs", "Largest synchronous storage step this frame", "lower", "ms"),
  counter("storage.frameSyncStorageSteps", "Synchronous storage steps this frame", "lower"),
  counter("storage.lastAsyncStorageWaitMs", "Last async storage wait latency", "lower", "ms"),
  counter("storage.largestAsyncStorageWaitMs", "Largest async storage wait latency", "lower", "ms"),
  counter("storage.localJsonLargestParseMs", "Largest local JSON parse", "lower", "ms"),
  counter("storage.localJsonLargestStringifyMs", "Largest local JSON stringify", "lower", "ms"),
  counter("render.meshQueue", "Mesh queue", "lower"),
  counter("render.meshUploadQueue", "Mesh upload queue", "lower"),
  counter("render.meshUploadRepairQueue", "Interactive/visible mesh upload queue", "lower"),
  counter("render.meshUploadImmediateFovQueue", "Immediate-FOV mesh upload queue", "lower"),
  counter("render.meshUploadRequiredVisibleQueue", "Required-visible mesh upload queue", "lower"),
  counter("render.meshBuiltButNotUploaded", "Built mesh sections waiting for upload", "lower"),
  counter("render.requiredUploadQueued", "Priority mesh uploads queued", "lower"),
  counter("render.immediateFovUploadQueued", "Immediate-FOV priority mesh uploads queued", "lower"),
  counter("render.meshUploadBackgroundQueue", "Background mesh upload queue", "lower"),
  counter("render.meshUploadPreloadQueue", "Preload mesh upload queue", "lower"),
  counter("render.meshUploadQueuedBytes", "Mesh upload queued bytes", "lower", "bytes"),
  counter("render.meshUploadRepairQueuedBytes", "Interactive/visible mesh upload queued bytes", "lower", "bytes"),
  counter("render.meshUploadImmediateFovQueuedBytes", "Immediate-FOV mesh upload queued bytes", "lower", "bytes"),
  counter("render.meshUploadRequiredVisibleQueuedBytes", "Required-visible mesh upload queued bytes", "lower", "bytes"),
  counter("render.meshUploadBackgroundQueuedBytes", "Background mesh upload queued bytes", "lower", "bytes"),
  counter("render.meshUploadPreloadQueuedBytes", "Preload mesh upload queued bytes", "lower", "bytes"),
  counter("render.meshUploadSections", "Mesh upload sections", "lower"),
  counter("render.meshUploadImmediateFovSections", "Immediate-FOV mesh upload sections", "lower"),
  counter("render.meshUploadRequiredVisibleSections", "Required-visible mesh upload sections", "lower"),
  counter("render.meshUploadPreloadSections", "Preload mesh upload sections", "lower"),
  counter("render.meshUploadPreloadRequiredVisibleSections", "Preload chunks uploaded through required-visible slots", "lower"),
  counter("render.meshUploadBytes", "Mesh upload bytes per frame", "lower", "bytes"),
  counter("render.meshUploadBytesPerSecond", "Mesh upload bytes per second", "lower", "bytes/s"),
  counter("render.meshUploadLargestBytes", "Largest single mesh upload", "lower", "bytes"),
  counter("render.meshUploadTimeMs", "Mesh upload processing time", "lower", "ms"),
  counter("render.drawableTransitionFrame", "Last drawable terrain transition frame", "context"),
  counter("render.drawableTransitions", "Drawable terrain transitions this frame", "context"),
  counter("render.meshUploadPrioritySlotReserved", "Priority mesh upload slot reserved", "context"),
  counter("render.meshBuilds", "Mesh builds", "context"),
  counter("render.meshPreloadQueued", "Preload mesh build queue", "lower"),
  counter("render.meshPreloadBuilds", "Preload mesh builds", "lower"),
  counter("render.meshPreloadDataReady", "Preload chunks with data ready for CPU mesh", "context"),
  counter("render.meshPreloadMeshReady", "Preload chunks with CPU mesh ready", "higher-or-equal"),
  counter("render.meshPreloadUploadDeferred", "Preload mesh sections waiting for deferred upload", "lower"),
  counter("render.meshPreloadUploaded", "Preload mesh sections uploaded after becoming eligible", "context"),
  counter("render.meshPreloadLateHits", "Deferred preload meshes reused after entering required scope", "higher-or-equal"),
  counter("render.meshPreloadCancellations", "Deferred preload meshes cancelled as stale", "lower"),
  counter("render.meshPreloadDemotions", "Background preload meshes uploaded outside required scope", "lower"),
  counter("render.gpuTerrainBufferBytes", "GPU terrain buffer bytes", "lower", "bytes"),
  counter("render.gpuTerrainBufferCount", "GPU terrain buffer count", "lower"),
  counter("render.gpuTerrainBufferHardBytes", "GPU terrain buffer bytes in hard scope", "lower", "bytes"),
  counter("render.gpuTerrainBufferPreloadBytes", "GPU terrain buffer bytes in preload scope", "lower", "bytes"),
  counter("render.gpuTerrainBufferRetainedBytes", "GPU terrain buffer bytes in retained chunks", "lower", "bytes"),
  counter("render.gpuTerrainBufferInactiveBytes", "GPU terrain buffer bytes in inactive chunks", "lower", "bytes"),
  counter("render.gpuTerrainBufferUnknownBytes", "GPU terrain buffer bytes with unknown activity", "lower", "bytes"),
  counter("render.gpuTerrainBufferReleasedBytes", "GPU terrain buffer bytes released this frame", "context", "bytes"),
  counter("render.gpuTerrainBufferReleasedBytesTotal", "GPU terrain buffer bytes released total", "context", "bytes"),
  counter("render.gpuTerrainBufferReleaseQueuedBytes", "GPU terrain buffer bytes queued for release this frame", "context", "bytes"),
  counter("render.gpuTerrainBufferReleaseQueuedBytesTotal", "GPU terrain buffer bytes queued for release total", "context", "bytes"),
  counter("render.gpuTerrainBufferReleaseDemotionBytes", "GPU terrain bytes released by demotion", "context", "bytes"),
  counter("render.gpuTerrainBufferReleaseRetainedEvictionBytes", "GPU terrain bytes released by retained eviction", "context", "bytes"),
  counter("render.gpuTerrainBufferReleaseHardUnloadBytes", "GPU terrain bytes released by hard unload", "context", "bytes"),
  counter("render.gpuTerrainBufferReleaseWorldCloseBytes", "GPU terrain bytes released by world close", "context", "bytes"),
  counter("render.gpuTerrainBufferReleaseStaleMeshResultBytes", "GPU terrain bytes released by stale mesh result", "context", "bytes"),
  counter("render.gpuTerrainBufferReleaseContextLossBytes", "GPU terrain bytes released by WebGL context loss", "context", "bytes"),
  counter("render.gpuTerrainBufferOrphanedBytes", "Orphaned GPU terrain buffer bytes", "lower", "bytes"),
  counter("render.gpuTerrainBufferOrphanedChunks", "Orphaned GPU terrain chunks", "lower"),
  counter("render.gpuTerrainBufferStaleBytes", "Stale GPU terrain render-state bytes", "lower", "bytes"),
  counter("render.gpuTerrainBufferStaleChunks", "Stale GPU terrain render-state chunks", "lower"),
  counter("render.gpuDynamicBufferBytes", "GPU dynamic buffer bytes", "lower", "bytes"),
  counter("render.gpuTextureBytes", "GPU texture bytes", "context", "bytes"),
  counter("render.gpuTextureCount", "GPU texture count", "context"),
  counter("render.atlasCount", "Texture atlas count", "context"),
  counter("render.atlasBuildCount", "Texture atlas build count", "context"),
  counter("render.atlasRebuildCount", "Texture atlas rebuild count", "lower"),
  counter("render.atlasBuildTimeMs", "Texture atlas build cost", "lower", "ms"),
  counter("render.textureUploadEvents", "Texture upload events", "lower"),
  counter("render.textureUploadBytes", "Texture upload bytes", "lower", "bytes"),
  counter("render.textureUploadTimeMs", "Texture upload cost", "lower", "ms"),
  counter("render.textureUploadLargestBytes", "Largest texture upload", "lower", "bytes"),
  counter("render.textureStorageAllocations", "Immutable texture storage allocations", "lower"),
  counter("render.textureImageAllocations", "Mutable texture image allocations", "lower"),
  counter("render.textureSubImageUploads", "Texture sub-image uploads", "lower"),
  counter("render.gpuFramebufferBytes", "GPU framebuffer bytes", "context", "bytes"),
  counter("render.gpuFramebufferCount", "GPU framebuffer count", "context"),
  counter("render.gpuRenderTargetBytes", "GPU render target bytes", "lower", "bytes"),
  counter("render.gpuRenderTargetCount", "GPU render target count", "context"),
  counter("render.gpuTotalBytes", "Estimated GPU bytes", "lower", "bytes"),
  counter("render.shaderProgramSwitches", "Shader program switches", "lower"),
  counter("render.textureSwitches", "Texture switches", "lower"),
  counter("render.blendStateChanges", "Blend enable/disable state changes", "lower"),
  counter("render.depthMaskChanges", "Depth-mask state changes", "lower"),
  counter("render.materialBatchCount", "Material batch count", "lower"),
  counter("render.webglContextLossCount", "WebGL context loss count", "context"),
  counter("render.webglContextRestoreAttempts", "WebGL context restore attempts", "context"),
  counter("render.webglContextRestoreCount", "WebGL context restore count", "context"),
  counter("render.webglContextRestoreFailures", "WebGL context restore failures", "lower"),
  counter("render.webglContextRestoreTimeMs", "WebGL context restore time", "lower", "ms"),
  counter("render.webglContextLastRestorePrograms", "Programs rebuilt on last context restore", "context"),
  counter("render.webglContextLastRestoreDynamicBuffers", "Dynamic buffers rebuilt on last context restore", "context"),
  counter("render.webglContextLastRestoreTextures", "Textures rebuilt on last context restore", "context"),
  counter("render.webglContextLastRestoreAtlases", "Atlases rebuilt on last context restore", "context"),
  counter("render.webglContextLastRestoreTerrainBuffers", "Terrain buffers rebuilt on last context restore", "context"),
  counter("render.webglContextLastRestoreTerrainBytes", "Terrain bytes rebuilt on last context restore", "context", "bytes"),
  counter("render.webglContextLastRestoreVaos", "VAOs rebuilt on last context restore", "context"),
  counter("render.webglContextLastRestoreRenderTargets", "Render targets rebuilt on last context restore", "context"),
  counter("render.webglContextVersion", "WebGL context version", "context"),
  counter("render.webgl2Enabled", "WebGL 2 enabled", "context"),
  counter("render.webglContextFallbackUsed", "WebGL context fallback used", "context"),
  counter("render.webglFallbackActive", "WebGL fallback state active", "context"),
  counter("render.webglUniformUpdates", "WebGL uniform update calls", "lower"),
  counter("render.webglUniformUpdateTimeMs", "WebGL uniform update time", "lower", "ms"),
  counter("render.webglVertexArrayObjectSupported", "Vertex array objects supported", "context"),
  counter("render.webglVertexArrayObjectUsed", "Vertex array objects used", "context"),
  counter("render.webglVertexArrayObjects", "Vertex array object count", "lower"),
  counter("render.webglVertexArrayObjectBinds", "Vertex array object binds", "lower"),
  counter("render.webglVertexAttribPointerCalls", "Vertex attrib pointer calls", "lower"),
  counter("render.webglImmutableTextureStorageSupported", "Immutable texture storage supported", "context"),
  counter("render.webglImmutableTextureStorageUsed", "Immutable texture storage used", "context"),
  counter("render.webglInstancingSupported", "Instancing supported", "context"),
  counter("render.webglInstancedDrawCalls", "Instanced draw calls", "lower"),
  counter("render.webglUniformBufferObjectSupported", "Uniform buffer objects supported", "context"),
  counter("render.webglSamplerObjectSupported", "Sampler objects supported", "context"),
  counter("render.webglTextureArraySupported", "Texture arrays supported", "context"),
  counter("render.webglFramebufferInvalidationSupported", "Framebuffer invalidation supported", "context"),
  counter("render.webglFramebufferInvalidations", "Framebuffer invalidations", "lower"),
  counter("render.webglSyncObjectSupported", "Sync objects supported", "context"),
  counter("render.webglQueryObjectSupported", "Query objects supported", "context"),
  counter("render.webglTimerQuerySupported", "GPU timer query supported", "context"),
  counter("render.webglTimerQueryExtension", "GPU timer query extension present", "context"),
  counter("render.contextAntialias", "Context antialias enabled", "lower"),
  counter("render.contextAlpha", "Context alpha enabled", "lower"),
  counter("render.contextPreserveDrawingBuffer", "Context preserve drawing buffer", "lower"),
  counter("render.contextDepth", "Context depth enabled", "context"),
  counter("render.contextStencil", "Context stencil enabled", "lower"),
  counter("render.contextPowerPreferenceHighPerformance", "Context high-performance power preference requested", "context"),
  counter("generationWorker.queued", "Generation worker queued", "lower"),
  counter("generationWorker.queuedRequiredVisible", "Required-visible generation queued", "lower"),
  counter("generationWorker.queuedPreload", "Preload generation queued", "lower"),
  counter("generationWorker.inFlight", "Generation worker in flight", "lower"),
  counter("generationWorker.inFlightRequiredVisible", "Required-visible generation in flight", "lower"),
  counter("generationWorker.inFlightPreload", "Preload generation in flight", "lower"),
  counter("generationWorker.workerCount", "Generation worker count", "lower"),
  counter("generationWorker.busyWorkers", "Generation busy workers", "lower"),
  counter("generationWorker.maxWorkers", "Generation worker cap", "context"),
  counter("generationWorker.hardwareConcurrency", "Hardware concurrency", "context"),
  counter("generationWorker.cacheEntries", "Generation worker cache entries", "lower"),
  counter("generationWorker.cacheLimit", "Generation worker cache limit", "context"),
  counter("generationWorker.cachePressure", "Generation worker cache pressure", "lower"),
  counter("generationWorker.cacheEvictions", "Generation worker cache evictions", "context"),
  counter("generationWorker.shutdownReleases", "Generation worker shutdown releases", "context"),
  counter("generationWorker.staleResults", "Generation worker stale results", "context"),
  counter("generationWorker.failures", "Generation worker failures", "context"),
  counter("generationWorker.unavailableAttempts", "Generation worker unavailable attempts", "context"),
  counter("generationWorker.fallbackRuns", "Generation fallback runs", "context"),
  counter("generationWorker.mainThreadTimeMs", "Generation fallback/main-thread cost", "lower", "ms"),
  counter("generationWorker.workerExecutionTimeMs", "Last generation worker execution", "lower", "ms"),
  counter("generationWorker.largestWorkerExecutionTimeMs", "Largest generation worker execution", "lower", "ms"),
  counter("generationWorker.transferredBytes", "Generation worker transferred bytes", "context", "bytes"),
  counter("generationWorker.returnedBytes", "Generation worker returned bytes", "context", "bytes"),
  counter("generationWorker.clonedBytes", "Generation worker cloned bytes", "context", "bytes"),
  counter("generationWorker.discardedStaleBytes", "Generation stale discarded bytes", "context", "bytes"),
  counter("render.meshWorkerInFlight", "Mesh worker in flight", "lower"),
  counter("render.meshWorkerInFlightRequiredVisible", "Required-visible mesh worker jobs in flight", "lower"),
  counter("render.meshWorkerInFlightPreload", "Preload mesh worker jobs in flight", "lower"),
  counter("render.meshWorkerCount", "Mesh worker count", "lower"),
  counter("render.meshWorkerBusyWorkers", "Mesh busy workers", "lower"),
  counter("render.meshWorkerMaxWorkers", "Mesh worker cap", "context"),
  counter("render.meshWorkerHardwareConcurrency", "Mesh worker hardware concurrency", "context"),
  counter("render.meshWorkerCacheEntries", "Mesh worker cache entries", "lower"),
  counter("render.meshWorkerCacheLimit", "Mesh worker cache limit", "context"),
  counter("render.meshWorkerCachePressure", "Mesh worker cache pressure", "lower"),
  counter("render.meshWorkerCacheEvictions", "Mesh worker cache evictions", "context"),
  counter("render.meshWorkerShutdownReleases", "Mesh worker shutdown releases", "context"),
  counter("render.meshWorkerStaleResults", "Mesh worker stale results", "context"),
  counter("render.meshStaleRequeueNeeded", "Mesh stale requeues needed", "context"),
  counter("render.meshWorkerStaleCurrentJobResults", "Mesh stale current-job clears", "context"),
  counter("render.meshWorkerStaleOlderJobResults", "Mesh stale older-job discards", "context"),
  counter("render.meshWorkerBlockedReasonCode", "Mesh worker blocked reason", "context"),
  counter("render.meshPreloadBuildPaused", "Preload mesh build paused", "context"),
  counter("render.meshPreloadBuildPausedReasonCode", "Preload mesh pause reason", "context"),
  counter("render.meshWorkerFailures", "Mesh worker failures", "context"),
  counter("render.meshWorkerCreationFailures", "Mesh worker creation failures", "context"),
  counter("render.meshWorkerUnavailableAttempts", "Mesh worker unavailable attempts", "context"),
  counter("render.meshWorkerFallbackRuns", "Mesh fallback runs", "context"),
  counter("render.meshWorkerRequiredVisibleFallbackRuns", "Required-visible mesh fallback runs", "context"),
  counter("render.meshWorkerRequiredVisibleFallbackSections", "Required-visible mesh fallback sections", "context"),
  counter("render.meshWorkerRecoveryAttempts", "Mesh worker recovery attempts", "context"),
  counter("render.meshWorkerRecoverySuccesses", "Mesh worker recovery successes", "context"),
  counter("render.meshPrepTimeMs", "Mesh job preparation cost", "lower", "ms"),
  counter("render.submissionTimeMs", "Render submission cost", "lower", "ms"),
  counter("render.renderSubmissionTimeMs", "Legacy render submission cost", "lower", "ms"),
  counter("render.meshWorkerExecutionTimeMs", "Last mesh worker execution", "lower", "ms"),
  counter("render.meshWorkerLargestExecutionTimeMs", "Largest mesh worker execution", "lower", "ms"),
  counter("render.meshWorkerCopiedBytes", "Mesh worker copied bytes", "lower", "bytes"),
  counter("render.meshWorkerTransferredBytes", "Mesh worker transferred bytes", "context", "bytes"),
  counter("render.meshWorkerReturnedBytes", "Mesh worker returned bytes", "context", "bytes"),
  counter("render.meshWorkerClonedBytes", "Mesh worker cloned bytes", "context", "bytes"),
  counter("render.meshWorkerDiscardedStaleBytes", "Mesh stale discarded bytes", "context", "bytes"),
  counter("light.queue", "Light queue", "lower"),
  counter("light.sectionQueue", "Light section queue", "lower"),
  counter("light.blockQueue", "Block light queue", "lower"),
  counter("light.skyQueue", "Sky light queue", "lower"),
  counter("light.boundaryQueue", "Light boundary queue", "lower"),
  counter("light.boundaryHardScopeQueue", "Hard-scope boundary light queue", "lower"),
  counter("light.deferredBoundaryQueue", "Deferred light boundary queue", "context"),
  counter("light.inactiveBoundaryQueue", "Inactive light boundary queue", "context"),
  counter("light.dirtyChunks", "Light dirty chunks", "lower"),
  counter("light.dirtySections", "Light dirty sections", "lower"),
  counter("light.processed", "Processed light work items", "context"),
  counter("light.processedNodes", "Processed light nodes", "context"),
  counter("light.processedSections", "Processed light sections", "context"),
  counter("light.processedBlockNodes", "Processed block-light nodes", "context"),
  counter("light.processedSkyNodes", "Processed sky-light nodes", "context"),
  counter("light.processedRequiredVisible", "Required-visible lighting work processed", "context"),
  counter("light.processedBoundaryRequired", "Boundary-required lighting work processed", "context"),
  counter("light.processedDirtySaveConsistency", "Dirty-save consistency lighting work processed", "context"),
  counter("light.processedPreload", "Preload lighting work processed", "context"),
  counter("light.processedNonCritical", "Noncritical lighting work processed", "context"),
  counter("light.skippedInactive", "Skipped inactive light work", "context"),
  counter("light.skippedInactiveTotal", "Total skipped inactive light work", "context"),
  counter("light.skippedPreload", "Skipped preload light work", "context"),
  counter("light.skippedRetained", "Skipped retained light work", "context"),
  counter("light.boundaryHardScopeRuns", "Hard-scope boundary light handoffs", "context"),
  counter("scheduledBlockTicks.activeDue", "Active scheduled block ticks due", "lower"),
  counter("scheduledBlockTicks.inactiveDue", "Inactive scheduled block ticks due", "context"),
  counter("blockEntities.activeChunks", "Block entity active chunks", "lower"),
  counter("blockEntities.inactiveChunks", "Block entity inactive chunks", "context"),
  counter("blockEntities.ticked", "Block entities ticked", "lower"),
  counter("entities.total", "Total entities", "lower"),
  counter("entities.active", "Active entities", "lower"),
  counter("entities.inactive", "Inactive entities", "context"),
  counter("entities.chunkCells", "Entity chunk index cells", "lower"),
  counter("entities.ticked", "Entities ticked", "lower"),
  counter("entities.skippedPreloadChunk", "Entities skipped because their chunk is preload-only", "context"),
  counter("entities.skippedRetainedChunk", "Entities skipped because their chunk is retained-only", "context"),
  counter("entities.droppedItemGcTotal", "Dropped item GC tracked item count", "lower"),
  counter("entities.droppedItemGcChecked", "Dropped item GC checks this sample", "lower"),
  counter("entities.droppedItemGcEligible", "Dropped item GC eligible items this sample", "context"),
  counter("entities.droppedItemGcRemoved", "Dropped item GC removals this sample", "context"),
  counter("entities.droppedItemGcSkippedByBudget", "Dropped item GC work skipped by budget", "context"),
  counter("entities.droppedItemGcOldestAgeSeconds", "Oldest dropped item GC age in seconds", "context"),
  counter("entities.chunkUnloadRemoved", "Entities removed by chunk unload", "context"),
  counter("entities.chunkUnloadHardRemoved", "Entities removed by hard chunk unload", "context"),
  counter("entities.chunkUnloadRetainedRemoved", "Entities removed by retained chunk eviction", "context"),
  counter("simulation.skippedRetainedChunks", "Retained chunks skipped by simulation", "context"),
  counter("simulation.retainedTickedChunks", "Retained chunks ticked by simulation", "lower"),
  counter("capabilities.webglAvailable", "WebGL context active", "context"),
  counter("capabilities.webgl1Available", "WebGL 1 fallback context active", "context"),
  counter("capabilities.webgl2Available", "WebGL 2 available", "context"),
  counter("capabilities.webglContextVersion", "Active WebGL context version", "context"),
  counter("capabilities.offscreenCanvasAvailable", "OffscreenCanvas available", "context"),
  counter("capabilities.webgpuAvailable", "WebGPU available", "context"),
  counter("capabilities.webAssemblyAvailable", "WebAssembly available", "context"),
  counter("capabilities.sharedArrayBufferAvailable", "SharedArrayBuffer available", "context"),
  counter("capabilities.atomicsAvailable", "Atomics available", "context"),
  counter("capabilities.crossOriginIsolated", "Cross-origin isolated", "context"),
  counter("capabilities.timerQueriesSupported", "GPU timer queries supported", "context"),
  counter("capabilities.vertexArrayObjectsSupported", "Vertex array objects supported", "context"),
  counter("capabilities.immutableTextureStorageSupported", "Immutable texture storage supported", "context"),
  counter("capabilities.instancingSupported", "Instancing supported", "context"),
  counter("capabilities.uniformBufferObjectsSupported", "Uniform buffer objects supported", "context"),
  counter("capabilities.samplerObjectsSupported", "Sampler objects supported", "context"),
  counter("capabilities.textureArraysSupported", "Texture arrays supported", "context"),
  counter("capabilities.framebufferInvalidationSupported", "Framebuffer invalidation supported", "context"),
  counter("capabilities.syncObjectsSupported", "Sync objects supported", "context"),
  counter("capabilities.queryObjectsSupported", "Query objects supported", "context"),
]);

export const PERFORMANCE_PRESET_COMPARISONS = Object.freeze([
  comparison("render.renderDistanceChunks", "Low should reduce in-range chunks versus Balanced.", "lower"),
  comparison("render.renderDistanceSections", "Low should reduce in-range sections versus Balanced.", "lower"),
  comparison("render.renderDistanceRenderableSections", "Low should reduce renderable section scope versus Balanced.", "lower-or-equal"),
  comparison("render.visibleSections", "Low should reduce or maintain visible sections versus Balanced.", "lower-or-equal"),
  comparison("render.drawnSections", "Low should reduce or maintain drawn sections versus Balanced.", "lower-or-equal"),
  comparison("render.canvasPixels", "Low should reduce canvas pixels versus Balanced.", "lower"),
  comparison("timing.generationMs", "Low should reduce or maintain generation start/fallback cost versus Balanced.", "lower-or-equal"),
  comparison("generationWorker.workerExecutionTimeMs", "Low should reduce or maintain generation worker cost versus Balanced.", "lower-or-equal"),
  comparison("generationWorker.mainThreadTimeMs", "Low should reduce or maintain main-thread generation fallback cost versus Balanced.", "lower-or-equal"),
  comparison("render.cloudsEnabled", "Low should disable or reduce clouds versus Balanced.", "lower"),
  comparison("render.fogEnabled", "Low should disable or reduce fog versus Balanced.", "lower"),
  comparison("render.fancyLeavesEnabled", "Low should disable or reduce fancy leaves versus Balanced.", "lower"),
  comparison("render.smoothLightingEnabled", "Low should disable or reduce smooth lighting versus Balanced.", "lower"),
  comparison("visual.cloudsActive", "Low should disable or reduce runtime clouds versus Balanced.", "lower"),
  comparison("visual.fogActive", "Low should disable or reduce runtime fog versus Balanced.", "lower"),
  comparison("visual.fancyLeavesActive", "Low should disable or reduce runtime fancy leaves versus Balanced.", "lower"),
  comparison("visual.smoothLightingActive", "Low should disable or reduce runtime smooth lighting versus Balanced.", "lower"),
  comparison("visual.terrainQualityRequestedTier", "Low should request lower or equal terrain quality versus Balanced.", "lower-or-equal"),
  comparison("visual.entityDistance", "Low should reduce or maintain entity visual distance versus Balanced.", "lower-or-equal"),
  comparison("render.cloudDrawCalls", "Low should reduce or maintain cloud draw calls versus Balanced.", "lower-or-equal"),
  comparison("render.cloudVertices", "Low should reduce or maintain cloud vertices versus Balanced.", "lower-or-equal"),
  comparison("render.terrainDrawCalls", "Low should reduce or maintain terrain draw calls versus Balanced.", "lower-or-equal"),
  comparison("render.terrainVertices", "Low should reduce or maintain submitted terrain vertices versus Balanced.", "lower-or-equal"),
  comparison("render.vertices", "Low should reduce or maintain submitted vertices versus Balanced.", "lower-or-equal"),
  comparison("render.meshQueue", "Low should reduce or maintain mesh queue pressure versus Balanced.", "lower-or-equal"),
  comparison("render.meshUploadQueue", "Low should reduce or maintain mesh upload pressure versus Balanced.", "lower-or-equal"),
  comparison("render.meshUploadSections", "Low should reduce or maintain mesh upload sections versus Balanced.", "lower-or-equal"),
  comparison("render.meshUploadBytes", "Low should reduce or maintain mesh upload bytes per frame versus Balanced.", "lower-or-equal"),
  comparison("render.meshUploadTimeMs", "Low should reduce or maintain mesh upload time versus Balanced.", "lower-or-equal"),
  comparison("storage.saveLastSerializedBytes", "Low should reduce or maintain save serialization bytes versus Balanced.", "lower-or-equal"),
  comparison("storage.saveLargestSerializedBytes", "Low should reduce or maintain largest save serialization bytes versus Balanced.", "lower-or-equal"),
  comparison("storage.saveLargestSerializationStepMs", "Low should reduce or maintain save serialization step time versus Balanced.", "lower-or-equal"),
  comparison("blockEntities.activeChunks", "Low should reduce or maintain block-entity active chunks versus Balanced.", "lower-or-equal"),
  comparison("entities.active", "Low should reduce or maintain active entities versus Balanced.", "lower-or-equal"),
  comparison("scheduledBlockTicks.activeDue", "Low should reduce or maintain active scheduled block ticks versus Balanced.", "lower-or-equal"),
  comparison("light.processedNodes", "Low should reduce or maintain processed light nodes versus Balanced.", "lower-or-equal"),
]);

export const PERFORMANCE_PRESET_ACCEPTANCE_GROUPS = Object.freeze([
  acceptanceGroup("scope", "Render distance scope", "all", [
    comparison("render.renderDistanceChunks", "Low must reduce in-range chunk scope.", "lower"),
    comparison("render.renderDistanceSections", "Low must reduce in-range section scope.", "lower"),
  ]),
  acceptanceGroup("pixel-cost", "Canvas pixel cost", "all", [
    comparison("render.canvasPixels", "Low must reduce canvas backing pixel cost.", "lower"),
  ]),
  acceptanceGroup("cost-reduction", "Terrain, render, worker, upload, simulation, save, or visual cost", "any", [
    comparison("timing.generationMs", "Low may reduce generation cost.", "lower"),
    comparison("generationWorker.workerExecutionTimeMs", "Low may reduce generation worker execution cost.", "lower"),
    comparison("generationWorker.mainThreadTimeMs", "Low may reduce main-thread generation fallback cost.", "lower"),
    comparison("render.visibleSections", "Low may reduce visible sections.", "lower"),
    comparison("render.drawnSections", "Low may reduce drawn sections.", "lower"),
    comparison("render.terrainDrawCalls", "Low may reduce terrain draw calls.", "lower"),
    comparison("render.terrainVertices", "Low may reduce submitted terrain vertices.", "lower"),
    comparison("render.vertices", "Low may reduce total submitted vertices.", "lower"),
    comparison("render.drawCalls", "Low may reduce total draw calls.", "lower"),
    comparison("render.meshQueue", "Low may reduce mesh queue pressure.", "lower"),
    comparison("render.meshUploadQueue", "Low may reduce mesh upload queue pressure.", "lower"),
    comparison("render.meshUploadSections", "Low may reduce mesh upload sections.", "lower"),
    comparison("render.meshUploadBytes", "Low may reduce mesh upload bytes.", "lower"),
    comparison("generationWorker.queued", "Low may reduce generation worker queued work.", "lower"),
    comparison("generationWorker.inFlight", "Low may reduce generation worker in-flight work.", "lower"),
    comparison("generationWorker.busyWorkers", "Low may reduce generation busy workers.", "lower"),
    comparison("render.meshWorkerInFlight", "Low may reduce mesh worker in-flight work.", "lower"),
    comparison("render.meshWorkerBusyWorkers", "Low may reduce mesh busy workers.", "lower"),
    comparison("blockEntities.activeChunks", "Low may reduce active block-entity chunk scope.", "lower"),
    comparison("entities.active", "Low may reduce active entity scope.", "lower"),
    comparison("scheduledBlockTicks.activeDue", "Low may reduce active scheduled block tick scope.", "lower"),
    comparison("storage.saveLastSerializedBytes", "Low may reduce save serialization pressure.", "lower"),
    comparison("storage.saveLargestSerializationStepMs", "Low may reduce save serialization step cost.", "lower"),
    comparison("render.cloudsEnabled", "Low may disable clouds.", "lower"),
    comparison("render.fogEnabled", "Low may disable fog.", "lower"),
    comparison("render.fancyLeavesEnabled", "Low may disable fancy leaves.", "lower"),
    comparison("render.smoothLightingEnabled", "Low may disable smooth lighting.", "lower"),
    comparison("visual.cloudsActive", "Low may disable runtime clouds.", "lower"),
    comparison("visual.fogActive", "Low may disable runtime fog.", "lower"),
    comparison("visual.fancyLeavesActive", "Low may disable runtime fancy leaves.", "lower"),
    comparison("visual.smoothLightingActive", "Low may disable runtime smooth lighting.", "lower"),
    comparison("visual.terrainQualityRequestedTier", "Low may request lower terrain quality.", "lower"),
  ]),
]);

export const PERFORMANCE_HIGH_BUDGET_GUARDS = Object.freeze([
  highBudgetGuard("generation-starts", "work.generationStarted", "scheduler.budgets.generation", "High generation starts must stay within the effective generation budget."),
  highBudgetGuard("mesh-builds", "work.meshBuilds", "scheduler.budgets.meshBuild", "High mesh builds must stay within the effective mesh-build budget."),
  highBudgetGuard("mesh-upload-sections", "work.meshUploadSections", "scheduler.budgets.meshUpload", "High mesh uploads must stay within the effective upload budget."),
  highBudgetGuard("storage-load-starts", "work.storageLoadStarted", "scheduler.budgets.load", "High storage load starts must stay within the effective load budget."),
  highBudgetGuard("save-serialized-records", "work.saveSerializedRecords", "scheduler.budgets.save", "High save serialization must stay within the effective save budget."),
  highBudgetGuard("generation-workers", "generationWorker.workerCount", "generationWorker.maxWorkers", "High generation worker count must stay within the worker cap."),
  highBudgetGuard("generation-busy-workers", "generationWorker.busyWorkers", "generationWorker.workerCount", "High generation busy workers must stay within worker count."),
  highBudgetGuard("mesh-workers", "render.meshWorkerCount", "render.meshWorkerMaxWorkers", "High mesh worker count must stay within the worker cap."),
  highBudgetGuard("mesh-busy-workers", "render.meshWorkerBusyWorkers", "render.meshWorkerCount", "High mesh busy workers must stay within worker count."),
]);

export const PERFORMANCE_COST_BUCKETS = Object.freeze([
  costBucket("generation", "Generation", [
    "timing.generationMs",
    "generationWorker.mainThreadTimeMs",
    "generationWorker.workerExecutionTimeMs",
  ]),
  costBucket("decoration", "Decoration", ["timing.decorationMs"]),
  costBucket("lighting", "Lighting", ["timing.lightingMs"]),
  costBucket("update", "Update / simulation", ["updateTimeMs"]),
  costBucket("render-scope", "Render scope traversal", ["timing.renderScopeMs", "render.frustumTimeMs"]),
  costBucket("render-occlusion", "Section occlusion traversal", ["timing.renderOcclusionMs", "render.occlusionTimeMs"]),
  costBucket("render-submission", "Render submission", ["timing.renderSubmissionMs", "render.submissionTimeMs", "render.renderSubmissionTimeMs"]),
  costBucket("mesh-prep", "Mesh job preparation", ["timing.meshPrepMs", "render.meshPrepTimeMs"]),
  costBucket("worker-meshing", "Mesh worker execution", [
    "timing.workerMeshingMs",
    "render.meshWorkerExecutionTimeMs",
  ]),
  costBucket("mesh-upload", "Mesh upload", ["timing.meshUploadMs", "render.meshUploadTimeMs"]),
  costBucket("texture-upload", "Texture upload / atlas work", [
    "timing.assetDecodeMs",
    "render.textureUploadTimeMs",
    "render.atlasBuildTimeMs",
  ]),
  costBucket("save-load", "Save / load storage work", [
    "timing.saveSerializationMs",
    "timing.indexedDbMs",
    "storage.largestSyncStorageStepMs",
    "storage.chunkLoadLargestReadMs",
    "storage.saveLargestSerializationMs",
    "storage.saveLargestWriteMs",
  ]),
  costBucket("debug-hud", "Debug HUD", ["timing.debugHudMs", "debugHud.lastUpdateTimeMs"]),
]);

export function createPerformanceCaptureTemplate({
  preset = "balanced",
  capturedAt = null,
  counters = {},
  environment = {},
  sampleSummary = null,
  notes = "",
  scene = PERFORMANCE_SCENE,
} = {}) {
  const captureScene = scene || PERFORMANCE_SCENE;
  const summary = sampleSummary
    ? normalizeSampleSummary(sampleSummary)
    : summarizePerformanceCounters(counters);
  const normalizedCounters = extractPerformanceCounters({
    ...counters,
    sampleCount: summary.count,
    frameTimeWorstMs: summary.worstFrameTimeMs,
    overBudgetSampleCount: summary.overBudgetSampleCount,
    overBudgetFrameDelta: summary.overBudgetFrameDelta,
  });

  return {
    version: PERFORMANCE_CAPTURE_VERSION,
    sceneId: captureScene.id ?? PERFORMANCE_SCENE.id,
    preset,
    capturedAt,
    scene: {
      seed: captureScene.seed ?? PERFORMANCE_SCENE.seed,
      worldName: captureScene.worldName ?? PERFORMANCE_SCENE.worldName,
      start: captureScene.start ?? PERFORMANCE_SCENE.start,
      route: captureScene.route ?? PERFORMANCE_SCENE.route,
      warmupSeconds: captureScene.warmupSeconds ?? PERFORMANCE_SCENE.warmupSeconds,
      captureSeconds: captureScene.captureSeconds ?? PERFORMANCE_SCENE.captureSeconds,
      sampleIntervalSeconds: captureScene.sampleIntervalSeconds ?? PERFORMANCE_SCENE.sampleIntervalSeconds,
    },
    environment: normalizePerformanceEnvironment(environment, { preset }),
    sampleSummary: summary,
    bottleneck: identifyPerformanceBottleneck(normalizedCounters),
    counters: normalizedCounters,
    notes,
  };
}

export function createRetentionPressureBaselineCaptureTemplate(options = {}) {
  return createPerformanceCaptureTemplate({
    preset: "medium",
    notes: "PFX-01 retention-pressure baseline capture. Capture once with debug HUD hidden and once with it visible.",
    ...options,
    scene: PERFORMANCE_RETENTION_PRESSURE_SCENE,
  });
}

export function summarizeRetentionPressureSamples(samples = []) {
  const points = [];
  for (const sample of samples) {
    if (!sample) continue;
    const source = sample?.counters || sample;
    const extracted = extractPerformanceCounters(source);
    points.push(retentionPressurePoint(source, extracted));
  }

  if (points.length === 0) {
    return {
      sampleCount: 0,
      loadedDelta: 0,
      inRangeDelta: 0,
      visibleDelta: 0,
      drawnDelta: 0,
      retainedDelta: 0,
      loadedTrendPositive: false,
      renderCountsStable: false,
      retainedAboveTarget: false,
    };
  }

  const first = points[0];
  const last = points[points.length - 1];
  const inRangeSpread = pointSpread(points, "inRangeChunks");
  const visibleSpread = pointSpread(points, "visibleChunks");
  const drawnSpread = pointSpread(points, "drawnChunks");
  return {
    sampleCount: points.length,
    loadedDelta: last.loadedChunks - first.loadedChunks,
    inRangeDelta: last.inRangeChunks - first.inRangeChunks,
    visibleDelta: last.visibleChunks - first.visibleChunks,
    drawnDelta: last.drawnChunks - first.drawnChunks,
    retainedDelta: last.retainedChunks - first.retainedChunks,
    inRangeSpread,
    visibleSpread,
    drawnSpread,
    loadedTrendPositive: last.loadedChunks > first.loadedChunks,
    renderCountsStable: inRangeSpread <= PERFORMANCE_RETENTION_PRESSURE_SIGNATURE.maxStableInRangeDelta &&
      visibleSpread <= PERFORMANCE_RETENTION_PRESSURE_SIGNATURE.maxStableVisibleDelta &&
      drawnSpread <= PERFORMANCE_RETENTION_PRESSURE_SIGNATURE.maxStableDrawnDelta,
    retainedAboveTarget: last.retainedOverTarget > 0,
  };
}

export function evaluateRetentionPressureFailureSignature(
  captureOrMetrics = {},
  signature = PERFORMANCE_RETENTION_PRESSURE_SIGNATURE,
) {
  const source = captureOrMetrics?.counters || captureOrMetrics;
  const extracted = extractPerformanceCounters(source);
  const point = retentionPressurePoint(source, extracted);
  const frameTimeMs = retentionCounter(source, extracted, ["frameTimeMs"]);
  const renderTimeMs = retentionCounter(source, extracted, ["renderTimeMs"]);
  const debugHudMs = Math.max(
    retentionCounter(source, extracted, ["timing.debugHudMs"]),
    retentionCounter(source, extracted, ["debugHud.lastUpdateTimeMs"]),
  );
  const storageTimeMs = Math.max(
    retentionCounter(source, extracted, ["timing.indexedDbMs"]),
    retentionCounter(source, extracted, ["storage.chunkLoadLargestReadMs"]),
    retentionCounter(source, extracted, ["storage.largestSyncStorageStepMs"]),
  );
  const lightingTimeMs = retentionCounter(source, extracted, ["timing.lightingMs"]);
  const gpuTotalBytes = retentionCounter(source, extracted, ["render.gpuTotalBytes"]);
  const gpuTerrainBytes = retentionCounter(source, extracted, ["render.gpuTerrainBufferBytes"]);
  const meshQueue = retentionCounter(source, extracted, ["render.meshQueue"]);
  const meshWorkerStaleResults = retentionCounter(source, extracted, ["render.meshWorkerStaleResults"]);
  const saveQueue = retentionCounter(source, extracted, ["chunkLifecycle.queues.saving"]);
  const unloadMarked = retentionCounter(source, extracted, [
    "work.unloadMarked",
    "chunkLifecycle.unload.marked",
  ]);
  const unloadRemoved = retentionCounter(source, extracted, [
    "work.unloadRemoved",
    "chunkLifecycle.unload.removed",
  ]);
  const entityTotal = retentionCounter(source, extracted, ["entities.total"]);
  const entityInactive = retentionCounter(source, extracted, ["entities.inactive"]);
  const unloadBudget = retentionCounter(source, extracted, ["scheduler.budgets.unload"]);
  const expectedHardScopeChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.expectedHardScopeChunks",
    "streaming.scope.expectedHardScopeChunks",
    "streaming.hardScope.hardScopeChunks",
  ]);
  const loadedHardScopeChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.loadedHardScopeChunks",
    "streaming.scope.loadedHardScopeChunks",
    "streaming.scope.hardChunks",
    "streaming.hardScope.hardScopeLoadedChunks",
  ]);
  const missingHardScopeChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.missingHardScopeChunks",
    "streaming.scope.missingHardScopeChunks",
  ], Math.max(0, expectedHardScopeChunks - loadedHardScopeChunks));
  const preloadChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.preloadChunks",
    "streaming.scope.preloadChunks",
  ]);
  const exactRetainedChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.exactRetainedChunks",
    "streaming.scope.retainedChunks",
  ]);
  const inactiveLoadedChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.inactiveLoadedChunks",
    "streaming.scope.inactiveChunks",
  ]);
  const exactRetainedOverTarget = retentionCounter(source, extracted, [
    "chunkRetentionPressure.exactRetainedOverTarget",
  ], Math.max(0, exactRetainedChunks - point.retainedTarget));
  const retentionBlockerCode = retentionCounter(source, extracted, [
    "chunkRetentionPressure.retentionBlockerCode",
  ]);
  const retentionBlockerCount = retentionCounter(source, extracted, [
    "chunkRetentionPressure.retentionBlockerCount",
  ]);
  const loadedToInRangeRatio = point.loadedToInRangeRatio;
  const renderTimeShare = frameTimeMs > 0 ? renderTimeMs / frameTimeMs : 0;
  const trend = summarizeRetentionPressureSamples(captureOrMetrics?.samples || []);
  const missingCounters = signature.requiredCounters.filter((path) => counterValue(source, path) == null);
  const issues = [];

  if (missingCounters.length > 0) {
    issues.push(`Missing retention baseline counters: ${missingCounters.join(", ")}.`);
  }
  if (point.loadedChunks < signature.minLoadedChunks) {
    issues.push(`Loaded chunks ${point.loadedChunks} below signature minimum ${signature.minLoadedChunks}.`);
  }
  if (loadedToInRangeRatio < signature.minLoadedToInRangeRatio) {
    issues.push(`Loaded/in-range ratio ${loadedToInRangeRatio.toFixed(2)} below signature minimum ${signature.minLoadedToInRangeRatio}.`);
  }
  if (point.retainedToInRangeRatio < signature.minRetainedToInRangeRatio) {
    issues.push(`Retained/in-range ratio ${point.retainedToInRangeRatio.toFixed(2)} below signature minimum ${signature.minRetainedToInRangeRatio}.`);
  }
  if (point.retainedOverTarget < signature.minRetainedOverTarget) {
    issues.push(`Retained over target ${point.retainedOverTarget} below signature minimum ${signature.minRetainedOverTarget}.`);
  }
  if (frameTimeMs < signature.minFrameTimeMs) {
    issues.push(`Frame time ${frameTimeMs.toFixed(2)} ms below failure minimum ${signature.minFrameTimeMs} ms.`);
  }
  if (renderTimeMs > signature.maxRenderTimeMs || renderTimeShare > signature.maxRenderTimeShare) {
    issues.push(`Render cost ${renderTimeMs.toFixed(2)} ms (${renderTimeShare.toFixed(2)} share) is too high for this non-render bottleneck signature.`);
  }
  if (trend.sampleCount < signature.minTrendSamples) {
    issues.push(`Retention trend needs at least ${signature.minTrendSamples} samples; got ${trend.sampleCount}.`);
  } else {
    if (trend.loadedDelta < signature.minLoadedTrendIncrease) {
      issues.push(`Loaded chunk trend ${trend.loadedDelta} below required increase ${signature.minLoadedTrendIncrease}.`);
    }
    if (!trend.renderCountsStable) {
      issues.push("In-range, visible, or drawn chunk counts are not stable enough to isolate retention pressure.");
    }
    if (!trend.retainedAboveTarget) {
      issues.push("Retained chunks are not above target at the end of the sample trend.");
    }
  }

  return {
    signatureId: signature.id,
    passed: issues.length === 0,
    issues,
    missingCounters,
    metrics: {
      ...point,
      frameTimeMs,
      renderTimeMs,
      renderTimeShare,
      debugHudMs,
      storageTimeMs,
      lightingTimeMs,
      gpuTotalBytes,
      gpuTerrainBytes,
      meshQueue,
      meshWorkerStaleResults,
      saveQueue,
      unloadMarked,
      unloadRemoved,
      entityTotal,
      entityInactive,
      unloadBudget,
      expectedHardScopeChunks,
      loadedHardScopeChunks,
      missingHardScopeChunks,
      preloadChunks,
      exactRetainedChunks,
      inactiveLoadedChunks,
      exactRetainedOverTarget,
      retentionBlockerCode,
      retentionBlockerCount,
    },
    trend,
  };
}

export function extractPerformanceCounters(metrics = {}) {
  return Object.fromEntries(
    PERFORMANCE_COUNTERS.map(({ path }) => [path, numericCounterValue(counterValue(metrics, path))]),
  );
}

export function averagePerformanceSamples(samples = []) {
  const totals = Object.fromEntries(PERFORMANCE_COUNTERS.map(({ path }) => [path, 0]));
  let count = 0;

  for (const sample of samples) {
    if (!sample) continue;

    const counters = extractPerformanceCounters(sample);
    for (const { path } of PERFORMANCE_COUNTERS) {
      totals[path] += counters[path];
    }
    count += 1;
  }

  if (count === 0) return totals;

  return Object.fromEntries(
    PERFORMANCE_COUNTERS.map(({ path }) => [path, totals[path] / count]),
  );
}

export function summarizePerformanceSamples(samples = []) {
  let count = 0;
  let frameTimeTotalMs = 0;
  let worstFrameTimeMs = 0;
  let overBudgetSampleCount = 0;
  let firstOverBudgetCounter = null;
  let lastOverBudgetCounter = null;

  for (const sample of samples) {
    if (!sample) continue;
    const frameTimeMs = numericCounterValue(counterValue(sample, "frameTimeMs"));
    const frameBudgetMs = numericCounterValue(counterValue(sample, "frameBudgetMs")) || 1000 / 60;
    const overBudgetCounter = numericCounterValue(counterValue(sample, "overBudgetFrames"));

    count += 1;
    frameTimeTotalMs += frameTimeMs;
    worstFrameTimeMs = Math.max(worstFrameTimeMs, frameTimeMs);
    if (frameTimeMs > frameBudgetMs) overBudgetSampleCount += 1;
    if (firstOverBudgetCounter == null) firstOverBudgetCounter = overBudgetCounter;
    lastOverBudgetCounter = overBudgetCounter;
  }

  return normalizeSampleSummary({
    count,
    averageFrameTimeMs: count > 0 ? frameTimeTotalMs / count : 0,
    worstFrameTimeMs,
    overBudgetSampleCount,
    overBudgetFrameDelta: firstOverBudgetCounter == null || lastOverBudgetCounter == null
      ? 0
      : Math.max(0, lastOverBudgetCounter - firstOverBudgetCounter),
  });
}

export function summarizePerformanceCapture(capture) {
  const counters = capture?.counters || {};
  return PERFORMANCE_COUNTERS.map((definition) => ({
    ...definition,
    value: Number(counters[definition.path] ?? 0),
  }));
}

export function identifyPerformanceBottleneck(captureOrCounters) {
  const counters = captureOrCounters?.counters || captureOrCounters || {};
  let worst = null;
  const buckets = PERFORMANCE_COST_BUCKETS.map((bucket) => {
    const value = bucket.paths.reduce(
      (maxValue, path) => Math.max(maxValue, numericCounterValue(counterValue(counters, path))),
      0,
    );
    const result = {
      ...bucket,
      valueMs: value,
    };
    if (!worst || value > worst.valueMs) worst = result;
    return result;
  });

  if (!worst || worst.valueMs <= 0) {
    return {
      id: "unknown",
      label: "Unknown",
      valueMs: 0,
      buckets,
    };
  }

  return {
    id: worst.id,
    label: worst.label,
    valueMs: worst.valueMs,
    buckets,
  };
}

export function comparePerformanceCaptures({
  low,
  balanced,
  comparisons = PERFORMANCE_PRESET_COMPARISONS,
} = {}) {
  const lowCounters = low?.counters || {};
  const balancedCounters = balanced?.counters || {};

  return comparisons.map((definition) => {
    const lowValue = Number(lowCounters[definition.path] ?? 0);
    const balancedValue = Number(balancedCounters[definition.path] ?? 0);
    return {
      ...definition,
      low: lowValue,
      balanced: balancedValue,
      delta: lowValue - balancedValue,
      passed: comparisonPassed(lowValue, balancedValue, definition.expected),
    };
  });
}

export function evaluatePresetAcceptance({
  low,
  balanced,
  high = null,
  requireHigh = false,
  comparisons = PERFORMANCE_PRESET_COMPARISONS,
  groups = PERFORMANCE_PRESET_ACCEPTANCE_GROUPS,
  highBudgetGuards = PERFORMANCE_HIGH_BUDGET_GUARDS,
} = {}) {
  const issues = [];
  if (low?.preset !== "low") issues.push(`Expected low capture preset to be "low", got "${low?.preset ?? "missing"}".`);
  if (balanced?.preset !== "balanced") {
    issues.push(`Expected balanced capture preset to be "balanced", got "${balanced?.preset ?? "missing"}".`);
  }
  if (high && high.preset !== "high") issues.push(`Expected high capture preset to be "high", got "${high?.preset ?? "missing"}".`);
  if (requireHigh && !high) issues.push("Expected high capture for High budget guard verification.");
  issues.push(...fixedPerformanceSceneIssues(low, "low"));
  issues.push(...fixedPerformanceSceneIssues(balanced, "balanced"));
  if (high) issues.push(...fixedPerformanceSceneIssues(high, "high"));
  if (low?.sceneId && balanced?.sceneId && low.sceneId !== balanced.sceneId) {
    issues.push(`Capture scene mismatch: low ${low.sceneId}, balanced ${balanced.sceneId}.`);
  }
  if (high?.sceneId && balanced?.sceneId && high.sceneId !== balanced.sceneId) {
    issues.push(`Capture scene mismatch: high ${high.sceneId}, balanced ${balanced.sceneId}.`);
  }

  const directionResults = comparePerformanceCaptures({ low, balanced, comparisons });
  const groupResults = groups.map((group) => {
    const results = group.metrics.map((definition) => presetComparisonResult(low, balanced, definition));
    const passed = group.mode === "any"
      ? results.some((result) => result.passed)
      : results.every((result) => result.passed);
    return {
      id: group.id,
      label: group.label,
      mode: group.mode,
      passed,
      results,
    };
  });
  const highBudgetResults = high
    ? evaluateHighBudgetGuards(high, highBudgetGuards)
    : [];

  const directionPassed = directionResults.every((result) => result.passed);
  const groupsPassed = groupResults.every((group) => group.passed);
  const highBudgetPassed = high
    ? highBudgetResults.every((result) => result.passed)
    : !requireHigh;
  return {
    version: 2,
    sceneId: low?.sceneId || balanced?.sceneId || PERFORMANCE_SCENE.id,
    lowPreset: low?.preset || "",
    balancedPreset: balanced?.preset || "",
    highPreset: high?.preset || "",
    passed: issues.length === 0 && groupsPassed && highBudgetPassed,
    issues,
    directionPassed,
    groupsPassed,
    highBudgetChecked: Boolean(high),
    highBudgetPassed,
    directionResults,
    groups: groupResults,
    highBudgetResults,
  };
}

export function formatPerformanceChecklist() {
  const route = PERFORMANCE_SCENE.route
    .map((step, index) => `${index + 1}. ${step.action} (${step.seconds}s)`)
    .join("\n");
  const retentionRoute = PERFORMANCE_RETENTION_PRESSURE_SCENE.route
    .map((step, index) => `${index + 1}. [${step.phase}] ${step.action} (${step.seconds}s, expected chunk crossings ${step.expectedChunkCrossings}, HUD ${step.debugHudVisible ? "on" : "off"})`)
    .join("\n");
  const scenarios = PERFORMANCE_BASELINE_SCENARIOS
    .map((scenarioDefinition) => [
      `- ${scenarioDefinition.id}: ${scenarioDefinition.label}`,
      `  Coverage: ${scenarioDefinition.coverage.join(", ")}`,
      `  Setup: ${scenarioDefinition.setup}`,
      `  Capture: ${scenarioDefinition.capture}`,
      `  Primary counters: ${scenarioDefinition.primaryCounters.join(", ")}`,
      `  Expected: ${scenarioDefinition.expectedDirection}`,
    ].join("\n"))
    .join("\n");
  const counters = PERFORMANCE_COUNTERS
    .map(({ path, label, expected, unit }) => `- ${path}: ${label}${unit ? ` (${unit})` : ""}; expected ${expected}`)
    .join("\n");
  const metadata = [
    "- seed, worldName, start position, yaw, pitch, route, warmup, capture duration, and sample interval",
    "- graphics preset, render distance, simulation distance, queue budgets, worker cap, visual toggles, and pixel ratio cap",
    "- viewport CSS size, canvas backing size, device pixel ratio, browser user agent, platform, hardware concurrency, and hardware notes",
    "- build id or commit id, worldgen version, feature flags, capture timestamp, sample count, worst sampled frame time, over-budget samples, and over-budget frame counter delta",
  ].join("\n");
  const comparisons = PERFORMANCE_PRESET_COMPARISONS
    .map(({ path, description }) => `- ${path}: ${description}`)
    .join("\n");
  const presetAcceptance = PERFORMANCE_PRESET_ACCEPTANCE_GROUPS
    .map(({ id, label, mode, metrics }) => `- ${id}: ${label}; ${mode === "any" ? "at least one" : "all"} of ${metrics.map(({ path }) => path).join(", ")}`)
    .join("\n");
  const highBudgetAcceptance = PERFORMANCE_HIGH_BUDGET_GUARDS
    .map(({ id, valuePath, limitPath }) => `- ${id}: ${valuePath} <= ${limitPath}`)
    .join("\n");
  const debugHudCheck = [
    "- Capture once with debugHudVisible:false and once with debugHudVisible:true.",
    "- Compare debugHud.lastUpdateTimeMs and debugHud.domUpdates against frameTimeMs so observability stays below gameplay/render cost.",
    "- Confirm debugHud.skippedFrames increases while debugHud.metricBuilds stays near debugHud.updates, proving the HUD is throttled instead of updating every frame.",
    "- Confirm debugHud.lineCount, debugHud.maxLineLength, debugHud.truncatedLines, and debugHud.cappedLines stay bounded so added counters do not create unbounded text or DOM nodes.",
  ].join("\n");
  const visualCostGateCheck = [
    "- Keep CSS viewport size and device pixel ratio fixed, switch Low and Balanced, and confirm render.canvasCssWidth/Height stay constant while render.canvasBackingWidth/Height and render.canvasPixels follow the pixel ratio cap.",
    "- Confirm visual.requestedUnavailableSettings is 0 and visual.unavailableSettings explains settings such as particles before those systems exist.",
    "- Toggle clouds, fog, fancy leaves, smooth lighting, section occlusion, and entity distance where available, then compare render.cloudDrawCalls, render.cloudVertices, render.meshWorkerCopiedBytes, render.meshWorkerTransferredBytes, render.visibleSections, and visual.* active counters.",
    "- Treat visual toggles as cost gates: a disabled implemented feature should reduce or eliminate the associated runtime counter, not only hide the final result.",
  ].join("\n");
  const presetRegressionCheck = [
    "- Run node scripts/performance-check.mjs acceptance low.json balanced.json high.json for the full preset regression gate.",
    "- Low must reduce render-distance chunk and section scope, reduce canvas pixels, and reduce at least one terrain, render, worker, upload, simulation, save, or visual cost counter compared with Balanced.",
    "- Direction checks report expected movement for render scope, simulation-active scope, terrain generation cost, visible/drawn sections, draw calls, vertices, worker pressure, upload pressure, save pressure, and visual feature counters.",
    "- High must report finite effective budgets and worker caps, and processed generation, mesh-build, mesh-upload, load, save, and worker counts must stay within those visible limits.",
    "- Prefer expected direction of change over fragile absolute thresholds unless a counter has a stable justified bound.",
  ].join("\n");
  const storageBudgetCheck = [
    "- Watch storage.chunkLoadQueued, storage.chunkLoadInFlight, and storage.chunkLoadActive during world startup and streaming to confirm loads are started and applied in bounded batches.",
    "- Compare storage.largestSyncStorageStepMs, storage.worldListLastReadMs, storage.saveLargestSerializationMs, and render.atlasBuildTimeMs against frameTimeMs to catch unbudgeted decode, serialization, or atlas work.",
    "- Confirm storage.saveLastWriteMs stays asynchronous for IndexedDB-backed worlds and local JSON stringify costs are visible in storage.localJsonLargestStringifyMs.",
  ].join("\n");
  const queueBudgetCheck = [
    "- Lower generation, decoration, lighting, mesh build, mesh upload, save, and load budgets, then confirm the matching work.* processed counters fall while queued/in-flight counters remain visible.",
    "- Force or simulate worker unavailability in a test/tool context and confirm generationWorker.unavailableAttempts, render.meshWorkerUnavailableAttempts, creation failures, recovery attempts, stale results, and required-visible fallback counts are visible.",
    "- Confirm gameplay generation worker failure pauses or requeues work instead of performing synchronous chunk generation unless an explicit test/tool fallback is enabled.",
  ].join("\n");
  const renderScopeCacheCheck = [
    "- Stand still after chunk streaming settles and confirm render.renderScopeCacheHit is 1 while render.renderScopeScannedChunks stays 0 on ordinary frames.",
    "- Change player chunk or render distance and confirm render.renderScopeCacheMisses increments, then cache hits resume.",
    "- Compare totalChunks, render.retainedChunks, render.renderDistanceChunks, render.visibleChunks, render.drawnChunks, and render.culledChunks so retained chunks do not silently enter terrain submission.",
    "- Compare render.entityRenderDistance and render.entitiesRendered against entity counters so entity rendering remains separately gated from terrain render distance.",
  ].join("\n");
  const prioritySortingCheck = [
    "- In a settled opaque terrain scene, confirm render.renderSortItems stays at 0 unless transparent terrain is visible.",
    "- Compare render.renderDistanceAllocatedSections, render.renderDistanceEmptySections, render.renderDistanceRenderableSections, render.skippedEmptySections, render.visibleSections, and render.drawnSections so empty sections are skipped before frustum and draw work.",
    "- Confirm render.transparentSortItems tracks only chunks with visible transparent terrain, not every visible opaque chunk.",
    "- While streaming, confirm priority.priorityCacheHits rises after the first look-direction bucket and priority.prioritySortItems stays near 0 on ordinary frames.",
    "- Confirm render.meshPrioritySelected is bounded by the mesh build budget while nearby and look-direction chunks are still selected first.",
  ].join("\n");
  const dynamicSchedulingCheck = [
    "- In the stationary catch-up segment, confirm scheduler.tierIndex rises, scheduler.budgets.* increase above graphics budgets, and queued work drains faster without over-budget frame growth.",
    "- During movement streaming, confirm the scheduler reason reports player-moving, input-active, frame-over-budget, or worker-saturated when it avoids catch-up work.",
    "- Compare work.generationStarted, work.meshBuilds, work.meshUploadSections, work.storageLoadStarted, and work.saveSerializedRecords against scheduler.budgets.* to prove effective budgets are honored.",
  ].join("\n");
  const wasmCandidateCheck = [
    "- Print the current candidate plan with node scripts/wasm-candidate-benchmarks.mjs plan.",
    "- Run JavaScript baselines with node scripts/wasm-candidate-benchmarks.mjs run and compare any supplied Wasm prototype against runtime, memory, transfer, startup, load, and fallback cost.",
    "- Reject per-block, per-voxel, per-face, per-node, per-light-node, and per-vertex JS-to-Wasm boundaries; only whole chunk, section, queue, path, or save batches are acceptable.",
    "- Confirm each candidate declares explicit initial and maximum Wasm memory pages and remains accepted, rejected, or deferred in the plan.",
  ].join("\n");
  const sharedMemoryCheck = [
    "- Evaluate worker message pressure with node scripts/shared-memory-check.mjs from-capture <capture.json> before prototyping SharedArrayBuffer or Atomics pipelines.",
    "- Compare generationWorker.* and render.meshWorker* transferred, returned, cloned, queued, and in-flight counters against any shared-memory prototype.",
    "- Require a safety contract covering one writer per slot, Atomics ownership state, no per-element Atomics, versioned stale-result discard, bounded shared-buffer bytes, initialization fallback, and shutdown release.",
    "- Keep transferable-buffer worker messages as the fallback when SharedArrayBuffer, Atomics, cross-origin isolation, or deployment headers are unavailable.",
  ].join("\n");
  const offscreenCanvasCheck = [
    "- Evaluate a capture with node scripts/offscreen-canvas-check.mjs from-capture <capture.json> before prototyping an OffscreenCanvas renderer.",
    "- Compare frameTimeMs, updateTimeMs, renderTimeMs, timing.renderScopeMs, timing.renderSubmissionMs, timing.meshUploadMs, timing.saveSerializationMs, timing.indexedDbMs, debugHud.lastUpdateTimeMs, render.meshUploadTimeMs, and render.textureUploadTimeMs to prove rendering is the bottleneck after storage, UI, and simulation costs are controlled.",
    "- Prototype JSON must define versioned camera, mesh, texture, settings, resize, and debug snapshots; large mesh and texture payloads must use transferables or explicit shared ownership.",
    "- Keep DOM, input, UI, settings, HUD DOM updates, gameplay state, screenshot/export requests, and resize decisions on the main thread; keep GPU resources, atlases, render targets, WebGL context loss/restore, and renderer counters in the render owner.",
    "- Preserve the main-thread Renderer fallback unless the project deliberately drops it with separate unsupported-state documentation.",
  ].join("\n");
  const webgl2AdvancedFeatureCheck = [
    "- Evaluate a capture with node scripts/webgl2-advanced-feature-check.mjs from-capture <capture.json> before adopting UBOs, sampler objects, or texture arrays.",
    "- Compare render.webglUniformUpdates, render.webglUniformUpdateTimeMs, render.textureSwitches, render.atlasRebuildCount, render.textureUploadEvents, and render.textureUploadTimeMs against any prototype.",
    "- Keep the simple 2D atlas and WebGL 1-compatible uniform path unless the feature check accepts a measured prototype or documents a clear compatibility reason.",
  ].join("\n");
  const webGpuFeasibilityCheck = [
    "- Evaluate the WebGL 2 baseline with node scripts/webgpu-feasibility-check.mjs from-capture <capture.json> before prototyping a WebGPU backend.",
    "- Compare CPU submission/upload time, GPU time, upload bytes, estimated GPU memory, startup cost, shader compilation cost, device-loss handling, validation-error handling, and fallback behavior against any prototype.",
    "- Accept only GPU-resident rendering, render bundles, large instance sets, particles, visibility experiments, or compute that keeps results on the GPU.",
    "- Reject terrain generation, lighting, meshing, compression, and other compute paths that require per-frame CPU readback.",
    "- Keep WebGPU as a separate backend/prototype and preserve WebGL 2 fallback unless the project deliberately drops it with unsupported-state documentation.",
  ].join("\n");
  const sectionOcclusionCheck = [
    "- Capture open outdoor, enclosed cave/interior, cluttered forest/village-like, and chunk-boundary movement baselines before tuning section occlusion.",
    "- Capture an enclosed scene with graphics.sectionOcclusion enabled and disabled, then compare render.occlusionTimeMs, render.occlusionCulledSections, render.drawnSections, and frameTimeMs.",
    "- Capture an open terrain scene as a correctness guard; missing visible terrain is a failure even if render.frustumTimeMs, render.occlusionTimeMs, or drawn counters improve.",
    "- Keep render.culledSections as frustum-only and use render.occlusionCulledSections for conservative section occlusion.",
  ].join("\n");
  const performanceGuardrails = formatPerformanceGuardrailChecklist();

  return [
    `Scene: ${PERFORMANCE_SCENE.label} (${PERFORMANCE_SCENE.id})`,
    `Seed: ${PERFORMANCE_SCENE.seed}`,
    `Start: ${PERFORMANCE_SCENE.start.position.join(", ")} | yaw ${PERFORMANCE_SCENE.start.yawDegrees} deg | pitch ${PERFORMANCE_SCENE.start.pitchDegrees} deg`,
    `Warmup: ${PERFORMANCE_SCENE.warmupSeconds}s | Capture: ${PERFORMANCE_SCENE.captureSeconds}s | Sample interval: ${PERFORMANCE_SCENE.sampleIntervalSeconds}s`,
    "",
    "Baseline scenarios:",
    scenarios,
    "",
    "Route:",
    route,
    "",
    `PFX-01 retention pressure route: ${PERFORMANCE_RETENTION_PRESSURE_SCENE.label} (${PERFORMANCE_RETENTION_PRESSURE_SCENE.id})`,
    `Seed: ${PERFORMANCE_RETENTION_PRESSURE_SCENE.seed}`,
    `Start: ${PERFORMANCE_RETENTION_PRESSURE_SCENE.start.position.join(", ")} | yaw ${PERFORMANCE_RETENTION_PRESSURE_SCENE.start.yawDegrees} deg | pitch ${PERFORMANCE_RETENTION_PRESSURE_SCENE.start.pitchDegrees} deg`,
    `Warmup: ${PERFORMANCE_RETENTION_PRESSURE_SCENE.warmupSeconds}s | Capture: ${PERFORMANCE_RETENTION_PRESSURE_SCENE.captureSeconds}s | Sample interval: ${PERFORMANCE_RETENTION_PRESSURE_SCENE.sampleIntervalSeconds}s`,
    retentionRoute,
    "",
    "Required capture metadata:",
    metadata,
    "",
    "Counters:",
    counters,
    "",
    "Low vs Balanced expectations:",
    comparisons,
    "",
    "Preset acceptance groups:",
    presetAcceptance,
    "",
    "High budget guards:",
    highBudgetAcceptance,
    "",
    "Preset regression check:",
    presetRegressionCheck,
    "",
    "Canvas pixel stability and visual cost gates:",
    visualCostGateCheck,
    "",
    "Debug HUD on/off check:",
    debugHudCheck,
    "",
    "Storage and asset loading check:",
    storageBudgetCheck,
    "",
    "Queue budget and worker failure check:",
    queueBudgetCheck,
    "",
    "Dynamic chunk work scheduling check:",
    dynamicSchedulingCheck,
    "",
    "Render-distance scope cache check:",
    renderScopeCacheCheck,
    "",
    "Render sorting and priority-list check:",
    prioritySortingCheck,
    "",
    performanceGuardrails,
    "",
    "Optional Wasm candidate check:",
    wasmCandidateCheck,
    "",
    "Optional SharedArrayBuffer feasibility check:",
    sharedMemoryCheck,
    "",
    "Optional OffscreenCanvas feasibility check:",
    offscreenCanvasCheck,
    "",
    "Optional WebGL 2 advanced feature check:",
    webgl2AdvancedFeatureCheck,
    "",
    "Optional WebGPU feasibility check:",
    webGpuFeasibilityCheck,
    "",
    "Optional section occlusion check:",
    sectionOcclusionCheck,
  ].join("\n");
}

function counter(path, label, expected = "context", unit = "") {
  return Object.freeze({ path, label, expected, unit });
}

function scenario({
  id,
  label,
  coverage,
  setup,
  capture,
  primaryCounters,
  expectedDirection,
}) {
  return Object.freeze({
    id,
    label,
    coverage: Object.freeze([...coverage]),
    setup,
    capture,
    primaryCounters: Object.freeze([...primaryCounters]),
    expectedDirection,
  });
}

function comparison(path, description, expected = "lower") {
  return Object.freeze({ path, description, expected });
}

function acceptanceGroup(id, label, mode, metrics) {
  return Object.freeze({
    id,
    label,
    mode,
    metrics: Object.freeze([...metrics]),
  });
}

function highBudgetGuard(id, valuePath, limitPath, description) {
  return Object.freeze({
    id,
    valuePath,
    limitPath,
    description,
  });
}

function costBucket(id, label, paths) {
  return Object.freeze({
    id,
    label,
    paths: Object.freeze([...paths]),
  });
}

function presetComparisonResult(low, balanced, definition) {
  const lowValue = Number(low?.counters?.[definition.path] ?? 0);
  const balancedValue = Number(balanced?.counters?.[definition.path] ?? 0);
  return {
    ...definition,
    low: lowValue,
    balanced: balancedValue,
    delta: lowValue - balancedValue,
    passed: comparisonPassed(lowValue, balancedValue, definition.expected),
  };
}

function evaluateHighBudgetGuards(high, guards) {
  return guards.map((guard) => {
    const value = numericCounterValue(counterValue(high?.counters || {}, guard.valuePath));
    const limit = numericCounterValue(counterValue(high?.counters || {}, guard.limitPath));
    const hasValue = counterValue(high?.counters || {}, guard.valuePath) != null;
    const hasLimit = counterValue(high?.counters || {}, guard.limitPath) != null;
    const passed = hasValue && hasLimit && Number.isFinite(value) && Number.isFinite(limit) && limit >= 0 && value <= limit;
    return {
      ...guard,
      value,
      limit,
      passed,
      reason: passed
        ? "High work stays within the visible budget or worker limit."
        : highBudgetFailureReason({ hasValue, hasLimit, value, limit }),
    };
  });
}

function highBudgetFailureReason({ hasValue, hasLimit, value, limit }) {
  if (!hasValue) return "High capture is missing the processed work or worker count counter.";
  if (!hasLimit) return "High capture is missing the effective budget or worker limit counter.";
  if (!Number.isFinite(value)) return "High processed work or worker count is not finite.";
  if (!Number.isFinite(limit) || limit < 0) return "High effective budget or worker limit is missing, negative, or unbounded.";
  return "High processed work or worker count exceeds the visible budget or worker limit.";
}

function summarizePerformanceCounters(counters = {}) {
  const frameTimeMs = numericCounterValue(counterValue(counters, "frameTimeMs"));
  const frameBudgetMs = numericCounterValue(counterValue(counters, "frameBudgetMs")) || 1000 / 60;
  const hasFrameTime = counterValue(counters, "frameTimeMs") != null;
  const sampleCount = counterValue(counters, "sampleCount") != null
    ? numericCounterValue(counterValue(counters, "sampleCount"))
    : hasFrameTime
      ? 1
      : 0;
  const worstFrameTimeMs = counterValue(counters, "frameTimeWorstMs") != null
    ? numericCounterValue(counterValue(counters, "frameTimeWorstMs"))
    : frameTimeMs;
  const overBudgetSampleCount = counterValue(counters, "overBudgetSampleCount") != null
    ? numericCounterValue(counterValue(counters, "overBudgetSampleCount"))
    : hasFrameTime && frameTimeMs > frameBudgetMs
      ? 1
      : 0;

  return normalizeSampleSummary({
    count: sampleCount,
    averageFrameTimeMs: frameTimeMs,
    worstFrameTimeMs,
    overBudgetSampleCount,
    overBudgetFrameDelta: numericCounterValue(counterValue(counters, "overBudgetFrameDelta")),
  });
}

function normalizeSampleSummary(summary = {}) {
  return {
    count: Math.max(0, Math.floor(numericCounterValue(summary.count))),
    averageFrameTimeMs: numericCounterValue(summary.averageFrameTimeMs),
    worstFrameTimeMs: numericCounterValue(summary.worstFrameTimeMs),
    overBudgetSampleCount: Math.max(0, Math.floor(numericCounterValue(summary.overBudgetSampleCount))),
    overBudgetFrameDelta: Math.max(0, Math.floor(numericCounterValue(summary.overBudgetFrameDelta))),
  };
}

function normalizePerformanceEnvironment(environment = {}, { preset = "balanced" } = {}) {
  const viewport = environment.viewport || {};
  const graphics = environment.graphics || {};
  const browser = environment.browser || {};
  const hardware = environment.hardware || {};
  const build = environment.build || {};

  return {
    build: {
      id: stringValue(build.id ?? environment.buildId, "dev"),
      commit: stringValue(build.commit ?? environment.commit, "unknown"),
    },
    worldgenVersion: Number.isInteger(environment.worldgenVersion)
      ? environment.worldgenVersion
      : WORLDGEN_VERSION,
    terrainQuality: stringValue(environment.terrainQuality ?? graphics.terrainQuality, "balanced"),
    preset: stringValue(environment.preset ?? preset, preset),
    graphics: {
      ...graphics,
      preset: graphics.preset ?? environment.preset ?? preset,
    },
    viewport: {
      width: numericCounterValue(viewport.width ?? environment.viewportWidth),
      height: numericCounterValue(viewport.height ?? environment.viewportHeight),
      canvasCssWidth: numericCounterValue(viewport.canvasCssWidth ?? environment.canvasCssWidth),
      canvasCssHeight: numericCounterValue(viewport.canvasCssHeight ?? environment.canvasCssHeight),
      canvasBackingWidth: numericCounterValue(viewport.canvasBackingWidth ?? environment.canvasBackingWidth),
      canvasBackingHeight: numericCounterValue(viewport.canvasBackingHeight ?? environment.canvasBackingHeight),
      devicePixelRatio: numericCounterValue(viewport.devicePixelRatio ?? environment.devicePixelRatio),
      pixelRatioCap: numericCounterValue(viewport.pixelRatioCap ?? environment.pixelRatioCap ?? graphics.pixelRatioCap),
    },
    browser: {
      userAgent: stringValue(browser.userAgent ?? environment.userAgent, "unknown"),
      platform: stringValue(browser.platform ?? environment.platform, "unknown"),
      language: stringValue(browser.language ?? environment.language, "unknown"),
    },
    hardware: {
      concurrency: numericCounterValue(hardware.concurrency ?? environment.hardwareConcurrency),
      deviceMemory: numericCounterValue(hardware.deviceMemory ?? environment.deviceMemory),
      notes: stringValue(hardware.notes ?? environment.hardwareNotes, ""),
    },
    featureFlags: {
      ...(environment.featureFlags || {}),
    },
  };
}

function stringValue(value, fallback) {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

function fixedPerformanceSceneIssues(capture, label) {
  const issues = [];
  if (capture?.version !== PERFORMANCE_CAPTURE_VERSION) {
    issues.push(`Expected ${label} capture version to be ${PERFORMANCE_CAPTURE_VERSION}, got ${capture?.version ?? "missing"}.`);
  }
  if (capture?.sceneId !== PERFORMANCE_SCENE.id) {
    issues.push(`Expected ${label} capture sceneId to be "${PERFORMANCE_SCENE.id}", got "${capture?.sceneId ?? "missing"}".`);
  }

  const scene = capture?.scene;
  if (!scene || typeof scene !== "object") {
    issues.push(`Expected ${label} capture scene metadata for "${PERFORMANCE_SCENE.id}".`);
    return issues;
  }

  if (scene.seed !== PERFORMANCE_SCENE.seed) {
    issues.push(`Expected ${label} capture seed to be ${PERFORMANCE_SCENE.seed}, got ${scene.seed ?? "missing"}.`);
  }
  if (scene.warmupSeconds !== PERFORMANCE_SCENE.warmupSeconds) {
    issues.push(`Expected ${label} capture warmupSeconds to be ${PERFORMANCE_SCENE.warmupSeconds}, got ${scene.warmupSeconds ?? "missing"}.`);
  }
  if (scene.captureSeconds !== PERFORMANCE_SCENE.captureSeconds) {
    issues.push(`Expected ${label} capture captureSeconds to be ${PERFORMANCE_SCENE.captureSeconds}, got ${scene.captureSeconds ?? "missing"}.`);
  }
  if (scene.sampleIntervalSeconds !== PERFORMANCE_SCENE.sampleIntervalSeconds) {
    issues.push(`Expected ${label} capture sampleIntervalSeconds to be ${PERFORMANCE_SCENE.sampleIntervalSeconds}, got ${scene.sampleIntervalSeconds ?? "missing"}.`);
  }
  if (!sameNumberArray(scene.start?.position, PERFORMANCE_SCENE.start.position)) {
    issues.push(`Expected ${label} capture start position to be ${PERFORMANCE_SCENE.start.position.join(", ")}.`);
  }
  if (scene.start?.yawDegrees !== PERFORMANCE_SCENE.start.yawDegrees) {
    issues.push(`Expected ${label} capture yawDegrees to be ${PERFORMANCE_SCENE.start.yawDegrees}, got ${scene.start?.yawDegrees ?? "missing"}.`);
  }
  if (scene.start?.pitchDegrees !== PERFORMANCE_SCENE.start.pitchDegrees) {
    issues.push(`Expected ${label} capture pitchDegrees to be ${PERFORMANCE_SCENE.start.pitchDegrees}, got ${scene.start?.pitchDegrees ?? "missing"}.`);
  }
  if (!capture.environment || typeof capture.environment !== "object") {
    issues.push(`Expected ${label} capture environment metadata.`);
  }

  return issues;
}

function sameNumberArray(a, b) {
  return Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((value, index) => value === b[index]);
}

function comparisonPassed(low, balanced, expected) {
  if (!Number.isFinite(low) || !Number.isFinite(balanced)) return false;

  switch (expected) {
    case "higher":
      return low > balanced;
    case "higher-or-equal":
      return low >= balanced;
    case "lower-or-equal":
      return low <= balanced;
    case "lower":
    default:
      return low < balanced;
  }
}

function retentionPressurePoint(source, extracted) {
  const loadedChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.loadedChunks",
    "totalChunks",
  ]);
  const inRangeChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.inRangeChunks",
    "render.renderDistanceChunks",
  ]);
  const visibleChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.visibleChunks",
    "render.visibleChunks",
  ]);
  const drawnChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.drawnChunks",
    "render.drawnChunks",
  ]);
  const retainedChunks = retentionCounter(source, extracted, [
    "chunkRetentionPressure.estimatedRetainedChunks",
    "chunkRetentionPressure.retainedChunks",
    "render.retainedChunks",
  ], Math.max(0, loadedChunks - inRangeChunks));
  const retainedTarget = retentionCounter(source, extracted, [
    "chunkRetentionPressure.retainedTarget",
    "streaming.retained.cap",
  ]);
  const retainedOverTarget = retentionCounter(source, extracted, [
    "chunkRetentionPressure.retainedOverTarget",
    "streaming.retained.overCap",
  ], Math.max(0, retainedChunks - retainedTarget));

  return {
    loadedChunks,
    inRangeChunks,
    visibleChunks,
    drawnChunks,
    retainedChunks,
    retainedTarget,
    retainedOverTarget,
    loadedToInRangeRatio: finiteRatio(loadedChunks, inRangeChunks),
    retainedToInRangeRatio: finiteRatio(retainedChunks, inRangeChunks),
  };
}

function retentionCounter(source, extracted, paths, fallback = 0) {
  for (const path of paths) {
    const value = counterValue(source, path);
    if (value != null) return numericCounterValue(value);
  }
  for (const path of paths) {
    if (extracted && Object.prototype.hasOwnProperty.call(extracted, path)) {
      return numericCounterValue(extracted[path]);
    }
  }
  return numericCounterValue(fallback);
}

function pointSpread(points, key) {
  let min = Infinity;
  let max = -Infinity;
  for (const point of points) {
    const value = Number(point?.[key] ?? 0);
    if (!Number.isFinite(value)) continue;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (min === Infinity || max === -Infinity) return 0;
  return max - min;
}

function finiteRatio(numerator, denominator) {
  const den = Number(denominator);
  if (!Number.isFinite(den) || den <= 0) return 0;
  const num = Number(numerator);
  return Number.isFinite(num) ? num / den : 0;
}

function counterValue(metrics, path) {
  if (Object.prototype.hasOwnProperty.call(metrics, path)) return metrics[path];

  let value = metrics;
  for (const part of path.split(".")) {
    if (value == null || typeof value !== "object") return undefined;
    value = value[part];
  }
  return value;
}

function numericCounterValue(value) {
  if (typeof value === "boolean") return value ? 1 : 0;

  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}
