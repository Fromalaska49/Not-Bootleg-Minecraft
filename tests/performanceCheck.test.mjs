import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PERFORMANCE_BASELINE_SCENARIOS,
  PERFORMANCE_CAPTURE_VERSION,
  PERFORMANCE_COUNTERS,
  PERFORMANCE_HIGH_BUDGET_GUARDS,
  PERFORMANCE_PRESET_ACCEPTANCE_GROUPS,
  PERFORMANCE_PRESET_COMPARISONS,
  PERFORMANCE_RETENTION_PRESSURE_SCENE,
  PERFORMANCE_RETENTION_PRESSURE_SIGNATURE,
  PERFORMANCE_SCENE,
  averagePerformanceSamples,
  comparePerformanceCaptures,
  createPerformanceCaptureTemplate,
  createRetentionPressureBaselineCaptureTemplate,
  evaluateRetentionPressureFailureSignature,
  evaluatePresetAcceptance,
  extractPerformanceCounters,
  formatPerformanceChecklist,
  identifyPerformanceBottleneck,
  summarizeRetentionPressureSamples,
  summarizePerformanceCapture,
  summarizePerformanceSamples,
} from "../src/core/performanceCheck.js";

assert.equal(PERFORMANCE_SCENE.id, "terrain-stream-baseline-v2");
assert.equal(PERFORMANCE_SCENE.seed, 24681357);
assert.ok(PERFORMANCE_SCENE.warmupSeconds > 0);
assert.ok(PERFORMANCE_SCENE.captureSeconds > 0);
assert.ok(PERFORMANCE_SCENE.route.length > 0);
assert.equal(PERFORMANCE_RETENTION_PRESSURE_SCENE.id, "retention-pressure-recovery-v1");
assert.equal(PERFORMANCE_RETENTION_PRESSURE_SCENE.seed, PERFORMANCE_SCENE.seed);
assert.ok(PERFORMANCE_RETENTION_PRESSURE_SCENE.route.length >= 4);
assert.ok(PERFORMANCE_RETENTION_PRESSURE_SCENE.route.some((step) => step.debugHudVisible === true));
assert.ok(PERFORMANCE_RETENTION_PRESSURE_SCENE.route.some((step) => step.debugHudVisible === false));
assert.ok(PERFORMANCE_RETENTION_PRESSURE_SCENE.route.reduce((total, step) => total + step.expectedChunkCrossings, 0) >= 6);
assert.equal(
  PERFORMANCE_RETENTION_PRESSURE_SCENE.route.reduce((total, step) => total + step.seconds, 0),
  PERFORMANCE_RETENTION_PRESSURE_SCENE.captureSeconds,
);
assert.ok(PERFORMANCE_RETENTION_PRESSURE_SIGNATURE.requiredCounters.includes("work.unloadRemoved"));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.coverage.includes("streaming")));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.coverage.includes("lighting")));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.coverage.includes("autosave")));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.coverage.includes("debug-hud")));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.id === "open-outdoor-frustum"));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.id === "enclosed-occlusion"));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.id === "cluttered-terrain-render"));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.id === "chunk-boundary-render-scope"));
assert.ok(PERFORMANCE_BASELINE_SCENARIOS.some((scenario) => scenario.id === "retention-pressure-recovery"));

const counterPaths = new Set(PERFORMANCE_COUNTERS.map((counter) => counter.path));
for (const requiredPath of [
  "fps",
  "sampleCount",
  "frameBudgetMs",
  "frameTimeMs",
  "frameTimeWorstMs",
  "updateTimeMs",
  "renderTimeMs",
  "overBudgetFrames",
  "overBudgetSampleCount",
  "overBudgetFrameDelta",
  "timing.generationMs",
  "timing.decorationMs",
  "timing.lightingMs",
  "timing.renderScopeMs",
  "timing.renderFrustumMs",
  "timing.renderOcclusionMs",
  "timing.renderSubmissionMs",
  "timing.meshPrepMs",
  "timing.workerGenerationMs",
  "timing.workerMeshingMs",
	  "timing.meshUploadMs",
	  "timing.saveSerializationMs",
	  "timing.storageSyncMs",
	  "timing.storageApplyMs",
	  "timing.storageAsyncWaitMs",
	  "timing.indexedDbMs",
  "timing.assetDecodeMs",
  "timing.debugHudMs",
  "guardrails.warningCount",
  "scheduler.tierIndex",
  "scheduler.playerSpeed",
  "scheduler.stationaryFrames",
  "scheduler.underBudgetFrames",
  "scheduler.overBudget",
  "scheduler.severeOverBudget",
  "scheduler.overBudgetFrames",
  "scheduler.recoveryMode",
  "scheduler.recoverySubsystemCode",
  "scheduler.recoveryBlockerCode",
  "scheduler.budgetPressureActive",
  "scheduler.budgetPressureSourceCode",
  "scheduler.pressureCleanupBonus",
  "scheduler.uploadPressure",
  "scheduler.interactiveRepairFrames",
  "scheduler.interactiveRepairWarning",
  "scheduler.zeroBudgetBlockers.total",
  "scheduler.zeroBudgetBlockers.decoration",
  "scheduler.zeroBudgetBlockers.lighting",
  "scheduler.requiredBudgets.load",
  "scheduler.requiredBudgets.generation",
  "scheduler.requiredBudgets.decoration",
  "scheduler.requiredBudgets.lighting",
  "scheduler.requiredBudgets.meshBuild",
  "scheduler.requiredBudgets.meshUpload",
  "scheduler.preloadBudgets.generation",
  "scheduler.preloadBudgets.load",
  "scheduler.preloadBudgets.lighting",
  "scheduler.laneBudgets.requiredVisible.load",
  "scheduler.laneBudgets.requiredVisible.generation",
  "scheduler.laneBudgets.requiredVisible.decoration",
  "scheduler.laneBudgets.requiredVisible.lighting",
  "scheduler.laneBudgets.requiredVisible.meshBuild",
  "scheduler.laneBudgets.requiredVisible.meshUpload",
  "scheduler.laneBudgets.preload.load",
  "scheduler.laneBudgets.preload.generation",
  "scheduler.laneBudgets.preload.lighting",
  "scheduler.laneBudgets.background.load",
  "scheduler.laneBudgets.background.generation",
  "scheduler.lightingLaneBudgets.requiredVisible",
  "scheduler.lightingLaneBudgets.boundaryRequired",
  "scheduler.lightingLaneBudgets.dirtySaveConsistency",
  "scheduler.lightingLaneBudgets.preload",
  "scheduler.lightingLaneBudgets.nonCritical",
  "scheduler.budgets.generation",
  "scheduler.budgets.lighting",
  "scheduler.budgets.meshBuild",
  "scheduler.budgets.meshUpload",
  "scheduler.budgets.load",
  "scheduler.budgets.save",
  "scheduler.budgetCaps.generation",
  "scheduler.budgetCaps.meshBuild",
  "scheduler.budgetCaps.meshUpload",
  "scheduler.budgetCaps.load",
  "scheduler.budgetCaps.save",
  "streaming.hardScope.total",
  "streaming.hardScope.storageMissing",
  "streaming.hardScope.storageQueued",
  "streaming.hardScope.storageInFlight",
  "streaming.hardScope.storageBlockedGeneration",
  "streaming.hardScope.generationMissing",
  "streaming.hardScope.meshMissing",
  "streaming.hardScope.rendererScopeChunks",
  "streaming.hardScope.hardScopeLoadedHash",
  "streaming.hardScope.rendererScopeHash",
  "streaming.hardScope.rendererHardScopeMismatch",
  "streaming.hardScope.rendererHardScopeCountMismatch",
  "streaming.hardScope.rendererHardScopeSignatureMismatch",
  "streaming.hardScope.drawableTerrainChunks",
  "streaming.hardScope.countOnlyRenderStateChunks",
  "streaming.hardScope.uploadQueuedSections",
  "streaming.hardScope.immediateFov.total",
  "streaming.hardScope.immediateFov.chunks",
  "streaming.hardScope.immediateFov.decorationMissing",
  "streaming.hardScope.immediateFov.latency.pending.drawable",
  "streaming.hardScope.immediateFov.latency.lastLatencyFrames.drawable",
  "streaming.hardScope.immediateFov.latency.maxLatencyFrames.drawable",
  "streaming.hardScope.latency.pending.drawable",
  "streaming.hardScope.latency.lastLatencyFrames.drawable",
  "streaming.hardScope.latency.maxLatencyFrames.drawable",
  "chunk.drawableTerrain",
  "chunk.countOnlyRenderState",
  "chunk.hardScope",
  "chunk.hardScopeLoaded",
  "chunk.immediateFovScope",
  "chunk.immediateFovDrawableLatencyFrames",
  "chunk.centerViewBlockedStageCode",
  "chunk.throttleReasonCode",
  "chunk.preloadScope",
  "streaming.scope.hardChunks",
  "streaming.scope.preloadChunks",
  "streaming.scope.retainedChunks",
  "streaming.scope.inactiveChunks",
  "streaming.scope.preloadTraversalSkips",
  "streaming.scope.retainedTraversalSkips",
  "streaming.scope.nonHardTraversalAttempts",
  "streaming.scope.preloadVisibleTraversalAttempts",
  "streaming.scope.retainedVisibleTraversalAttempts",
  "streaming.scope.nonHardVisibleTraversalAttempts",
  "streaming.scope.nonHardVisibleTraversalWarning",
  "streaming.scope.warningCount",
  "streaming.preload.total",
  "streaming.preload.storageQueued",
  "streaming.preload.storageInFlight",
  "streaming.preload.activeStorage",
  "streaming.preload.activeWork",
  "work.generationStarted",
  "work.decorationProcessed",
  "work.lightingProcessed",
  "work.meshBuilds",
  "work.meshUploadSections",
  "work.saveSerializedRecords",
  "work.storageLoadStarted",
  "work.storageLoadApplied",
  "work.storageLoadFailures",
  "work.unloadProcessed",
  "work.unloadMarked",
  "work.unloadRemoved",
  "work.unloadEntitiesRemoved",
  "editRender.pendingChunks",
  "editRender.oldestPendingAgeMs",
  "editRender.lastTotalLatencyFrames",
  "editRender.maxTotalLatencyFrames",
  "debugHud.visible",
  "debugHud.updateIntervalSeconds",
  "debugHud.throttledUpdateIntervalSeconds",
  "debugHud.costThresholdMs",
  "debugHud.throttled",
  "debugHud.throttleEvents",
  "debugHud.skippedVerboseLines",
  "debugHud.fullLineCount",
  "debugHud.renderedLineCount",
  "debugHud.maxLines",
  "debugHud.maxLineLengthLimit",
  "debugHud.updates",
  "debugHud.skippedFrames",
  "debugHud.metricBuilds",
  "debugHud.domUpdates",
  "debugHud.changedLines",
  "debugHud.lineCount",
  "debugHud.maxLineLength",
  "debugHud.truncatedLines",
  "debugHud.cappedLines",
  "debugHud.lastUpdateTimeMs",
  "chunkLifecycle.queues.saving",
  "chunkLifecycle.queues.savingInFlight",
  "chunkLifecycle.save.dirtyRecords",
  "chunkLifecycle.save.dirtyChunks",
  "chunkLifecycle.save.oldestQueuedAgeMs",
  "chunkLifecycle.save.oldestDirtyAgeMs",
  "chunkLifecycle.save.oldestInFlightAgeMs",
  "chunkLifecycle.save.failedRecords",
  "chunkLifecycle.save.retainedCleanupPriorityChunks",
  "chunkLifecycle.save.retainedCleanupPriorityRecords",
  "chunkLifecycle.save.retainedCleanupSerializedRecords",
  "chunkLifecycle.save.retainedCleanupAcknowledgedRecords",
  "chunkLifecycle.save.retainedCleanupAcknowledgedChunks",
  "chunkLifecycle.save.retainedCleanupEvictableChunks",
  "chunkLifecycle.queues.unloading",
  "chunkLifecycle.states.unloading",
  "chunkLifecycle.unload.marked",
  "chunkLifecycle.unload.removed",
  "chunkLifecycle.unload.protectedChunks",
  "chunkLifecycle.unload.retainedProtectedChunks",
  "chunkLifecycle.unload.retainedCleanupSavePriorityChunks",
  "chunkLifecycle.unload.retainedCleanupSavePriorityRecords",
  "chunkLifecycle.unload.retainedEvictionMarked",
  "chunkLifecycle.unload.retainedEvictionRemoved",
  "chunkLifecycle.unload.retainedEvictionBlockedReasonCode",
  "chunkLifecycle.unload.retainedEvictionBlockedCount",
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
  "chunkRetentionPressure.loadedToInRangeRatio",
  "chunkRetentionPressure.retainedToInRangeRatio",
  "chunkRetentionPressure.estimatedLoadedToInRangeRatio",
  "chunkRetentionPressure.estimatedRetainedToInRangeRatio",
  "chunkRetentionPressure.exactRetainedToInRangeRatio",
  "chunkRetentionPressure.retainedTargetMin",
  "chunkRetentionPressure.retainedTargetMultiplier",
  "chunkRetentionPressure.retainedPresetTarget",
  "chunkRetentionPressure.retainedCountCap",
  "chunkRetentionPressure.retainedMemoryCap",
  "chunkRetentionPressure.retainedMemoryCapBytes",
  "chunkRetentionPressure.retainedMemoryTargetBytes",
  "chunkRetentionPressure.retainedEstimatedBytes",
  "chunkRetentionPressure.retainedTarget",
  "chunkRetentionPressure.retainedOverTarget",
  "chunkRetentionPressure.estimatedRetainedOverTarget",
  "chunkRetentionPressure.exactRetainedOverTarget",
  "chunkRetentionPressure.retainedMemoryOverTargetBytes",
  "chunkRetentionPressure.pressureStateCode",
  "chunkRetentionPressure.exactPressureStateCode",
  "chunkRetentionPressure.retainedEvictionBlockedReasonCode",
  "chunkRetentionPressure.retainedEvictionBlockedCount",
  "chunkRetentionPressure.retentionBlockerCode",
  "chunkRetentionPressure.retentionBlockerCount",
	  "totalChunks",
	  "totalSections",
	  "sectionAllocation.possible",
	  "sectionAllocation.empty",
	  "sectionAllocation.skippedEmpty",
	  "sectionAllocation.allocatedBytes",
	  "sectionAllocation.allocations",
	  "sectionAllocation.prunes",
	  "sectionAllocation.skippedEmptyPayloads",
	  "render.renderDistanceChunks",
	  "render.renderDistanceSections",
  "render.renderDistanceAllocatedSections",
  "render.renderDistanceEmptySections",
  "render.renderDistanceRenderableSections",
  "render.skippedUnallocatedSections",
  "render.skippedEmptySections",
  "render.renderableSectionCacheHits",
  "render.renderableSectionCacheRefreshes",
  "render.renderableSectionCacheDirtyRefreshes",
  "render.renderableSectionCacheSkippedEmptyChunks",
  "render.renderableEmptyChunkSkips",
  "render.renderableSectionMaskTests",
  "render.renderableSectionScansAvoided",
  "render.allocatedSectionScansAvoided",
  "render.retainedChunks",
  "render.renderScopeCacheHit",
  "render.renderScopeCacheHits",
  "render.renderScopeCacheMisses",
  "render.renderScopeScannedChunks",
  "render.renderScopeTimeMs",
  "render.frustumTimeMs",
  "render.occlusionTimeMs",
  "render.submissionTimeMs",
  "render.renderSubmissionTimeMs",
  "render.preloadTraversalSkips",
  "render.retainedTraversalSkips",
  "render.nonHardScopeTraversalAttempts",
  "render.preloadVisibleTraversalAttempts",
  "render.retainedVisibleTraversalAttempts",
  "render.nonHardVisibleTraversalAttempts",
  "render.nonHardVisibleTraversalWarning",
  "render.renderSortItems",
  "render.renderSortTimeMs",
  "render.transparentSortItems",
  "render.transparentSortTimeMs",
  "render.meshPriorityItems",
  "render.meshPrioritySelected",
  "render.meshPriorityTimeMs",
  "priority.distanceSortItems",
  "priority.distanceSortTimeMs",
  "priority.prioritySortItems",
  "priority.prioritySortTimeMs",
  "priority.priorityCacheHits",
  "priority.priorityCacheMisses",
  "render.occlusionRequested",
  "render.occlusionActive",
  "render.occlusionDecisionReasonCode",
  "render.occlusionSampleFrame",
  "render.occlusionMeasuringFrame",
  "render.occlusionNormalActiveFrame",
  "render.occlusionCullingEnabled",
  "render.occlusionCulledChunks",
  "render.occlusionCulledSections",
  "render.occlusionVisitedSections",
  "render.occlusionDrawableSections",
  "render.occlusionAverageTimeMs",
  "render.occlusionAverageCulledSections",
  "render.occlusionAverageDrawnSections",
  "render.occlusionAverageVisibleSections",
  "render.occlusionAverageFrameTimeImpactMs",
  "render.occlusionCulledSectionRatio",
  "render.occlusionCostRatio",
  "render.occlusionMinCulledSectionRatio",
  "render.occlusionMaxTimeMs",
  "render.occlusionHardMaxTimeMs",
  "render.occlusionSampleCount",
  "render.vertices",
  "render.terrainVertices",
  "render.terrainNaiveVertices",
  "render.terrainDrawCalls",
  "render.terrainOpaqueDrawCalls",
  "render.terrainTransparentDrawCalls",
  "render.terrainOpaqueVertices",
  "render.terrainTransparentVertices",
  "render.terrainOpaqueNaiveVertices",
	  "render.terrainTransparentNaiveVertices",
	  "render.terrainOpaqueTimeMs",
	  "render.terrainTransparentTimeMs",
	  "render.terrainOpaqueMaterialBatches",
	  "render.terrainTransparentMaterialBatches",
	  "render.terrainOpaqueShaderProgramSwitches",
	  "render.terrainTransparentShaderProgramSwitches",
	  "render.terrainOpaqueTextureSwitches",
	  "render.terrainTransparentTextureSwitches",
	  "render.terrainOpaqueBlendStateChanges",
	  "render.terrainTransparentBlendStateChanges",
	  "render.terrainOpaqueDepthMaskChanges",
	  "render.terrainTransparentDepthMaskChanges",
	  "render.drawCalls",
  "render.renderDistanceScopeHash",
  "render.renderDistanceScopePlayerChunkX",
  "render.renderDistanceScopePlayerChunkZ",
  "render.renderDistanceScopeChunkRadius",
  "render.cloudDrawCalls",
  "render.cloudVertices",
  "render.cloudsEnabled",
  "render.fogEnabled",
  "render.fancyLeavesEnabled",
  "render.smoothLightingEnabled",
  "render.particlesEnabled",
  "visual.activeSettings",
  "visual.disabledSettings",
  "visual.unavailableSettings",
  "visual.requestedUnavailableSettings",
  "visual.cloudsActive",
  "visual.fogActive",
  "visual.fancyLeavesActive",
  "visual.smoothLightingActive",
  "visual.particlesSupported",
  "visual.particlesActive",
  "visual.sectionOcclusionActive",
  "visual.terrainQualityTier",
  "visual.terrainQualityRequestedTier",
  "visual.decorationCandidateStep",
  "visual.entityDistance",
  "render.entityRenderDistance",
  "render.entitiesRendered",
  "render.entitiesSkippedTerrainNotDrawable",
  "render.entitiesSkippedPreloadChunk",
  "render.entitiesSkippedRetainedChunk",
  "render.entityRenderTimeMs",
  "render.entityInstancedBatches",
  "render.entityInstancedInstances",
  "render.entityInstancedUploadBytes",
  "render.entityInstancedUploadTimeMs",
  "render.entityFallbackDrawCalls",
  "render.entityFallbackUploadBytes",
  "render.entityFallbackUploadTimeMs",
	  "render.pixelRatio",
	  "render.canvasCssWidth",
	  "render.canvasCssHeight",
	  "render.canvasBackingWidth",
	  "render.canvasBackingHeight",
	  "render.canvasPixels",
	  "storage.chunkLoadQueued",
	  "storage.chunkLoadInFlight",
	  "storage.requiredChunkLoadQueued",
	  "storage.requiredChunkLoadInFlight",
	  "storage.preloadChunkLoadQueued",
	  "storage.preloadChunkLoadInFlight",
	  "storage.storageBlockedGeneration",
	  "storage.chunkLoadLoadedChunks",
	  "storage.chunkLoadRequests",
	  "storage.chunkLoadRecords",
	  "storage.chunkLoadStarts",
	  "storage.chunkLoadFailures",
	  "storage.chunkLoadLastFailures",
	  "storage.chunkLoadLateSkips",
	  "storage.chunkLoadLastLateSkips",
	  "storage.chunkLoadLastReadMs",
	  "storage.chunkLoadLargestReadMs",
	  "storage.chunkLoadApplyQueued",
	  "storage.chunkLoadApplies",
	  "storage.chunkLoadAppliedRecords",
	  "storage.chunkLoadLastDeserializeMs",
	  "storage.chunkLoadLargestDeserializeMs",
	  "storage.saveLastSerializationMs",
	  "storage.saveLargestSerializationMs",
	  "storage.saveSerializedBytes",
	  "storage.saveLastSerializedBytes",
	  "storage.saveLargestSerializedBytes",
	  "storage.saveLargestSerializationStepMs",
	  "storage.saveInFlightWrites",
	  "storage.saveWriteRetries",
	  "storage.saveAcknowledgedRecords",
	  "storage.saveLastWriteMs",
	  "storage.saveLargestWriteMs",
	  "storage.worldListRecords",
	  "storage.worldListLastReadMs",
	  "storage.worldListLargestReadMs",
	  "storage.largestSyncStorageStepMs",
	  "storage.localJsonLargestParseMs",
	  "storage.localJsonLargestStringifyMs",
		  "generationWorker.queued",
		  "generationWorker.inFlight",
		  "generationWorker.workerCount",
		  "generationWorker.busyWorkers",
		  "generationWorker.maxWorkers",
		  "generationWorker.hardwareConcurrency",
		  "generationWorker.cacheEntries",
		  "generationWorker.cacheLimit",
		  "generationWorker.cachePressure",
		  "generationWorker.cacheEvictions",
		  "generationWorker.shutdownReleases",
		  "generationWorker.staleResults",
		  "generationWorker.failures",
		  "generationWorker.unavailableAttempts",
			  "generationWorker.fallbackRuns",
			  "generationWorker.mainThreadTimeMs",
			  "generationWorker.workerExecutionTimeMs",
			  "generationWorker.largestWorkerExecutionTimeMs",
			  "generationWorker.transferredBytes",
			  "generationWorker.returnedBytes",
			  "generationWorker.clonedBytes",
			  "generationWorker.discardedStaleBytes",
			  "render.meshUploadQueue",
			  "render.meshUploadRepairQueue",
			  "render.meshUploadImmediateFovQueue",
			  "render.meshUploadRequiredVisibleQueue",
			  "render.meshBuiltButNotUploaded",
			  "render.requiredUploadQueued",
			  "render.immediateFovUploadQueued",
			  "render.meshUploadBackgroundQueue",
			  "render.meshUploadPreloadQueue",
			  "render.meshUploadQueuedBytes",
			  "render.meshUploadRepairQueuedBytes",
			  "render.meshUploadImmediateFovQueuedBytes",
			  "render.meshUploadRequiredVisibleQueuedBytes",
			  "render.meshUploadBackgroundQueuedBytes",
			  "render.meshUploadPreloadQueuedBytes",
			  "render.meshUploadSections",
			  "render.meshUploadImmediateFovSections",
			  "render.meshUploadRequiredVisibleSections",
			  "render.meshUploadPreloadSections",
			  "render.meshUploadBytes",
			  "render.meshUploadBytesPerSecond",
			  "render.meshUploadLargestBytes",
			  "preload.adjacentStorageStarts",
			  "preload.directionalStorageStarts",
			  "preload.adjacentChunkRequests",
			  "preload.directionalChunkRequests",
			  "preload.attempts",
			  "preload.hits",
			  "preload.hitRate",
			  "preload.lateHits",
			  "preload.lateHitRate",
			  "preload.cancellations",
			  "preload.demotions",
			  "preload.retainedUsefulChunks",
				  "render.meshUploadTimeMs",
				  "render.drawableTransitionFrame",
				  "render.drawableTransitions",
				  "render.meshUploadPrioritySlotReserved",
				  "render.gpuTerrainBufferBytes",
				  "render.gpuTerrainBufferCount",
				  "render.gpuTerrainBufferReleasedBytes",
				  "render.gpuTerrainBufferReleasedBytesTotal",
				  "render.gpuDynamicBufferBytes",
			  "render.gpuTextureBytes",
			  "render.gpuTextureCount",
			  "render.atlasCount",
			  "render.atlasBuildCount",
			  "render.atlasRebuildCount",
			  "render.atlasBuildTimeMs",
			  "render.textureUploadEvents",
			  "render.textureUploadBytes",
			  "render.textureUploadTimeMs",
			  "render.textureUploadLargestBytes",
			  "render.textureStorageAllocations",
			  "render.textureImageAllocations",
			  "render.textureSubImageUploads",
			  "render.gpuFramebufferBytes",
			  "render.gpuFramebufferCount",
			  "render.gpuRenderTargetBytes",
			  "render.gpuRenderTargetCount",
			  "render.gpuTotalBytes",
			  "render.shaderProgramSwitches",
			  "render.textureSwitches",
			  "render.blendStateChanges",
			  "render.depthMaskChanges",
			  "render.materialBatchCount",
			  "render.webglContextLossCount",
			  "render.webglContextRestoreAttempts",
			  "render.webglContextRestoreCount",
			  "render.webglContextRestoreFailures",
			  "render.webglContextRestoreTimeMs",
			  "render.webglContextLastRestorePrograms",
			  "render.webglContextLastRestoreDynamicBuffers",
			  "render.webglContextLastRestoreTextures",
			  "render.webglContextLastRestoreAtlases",
			  "render.webglContextLastRestoreTerrainBuffers",
			  "render.webglContextLastRestoreTerrainBytes",
			  "render.webglContextLastRestoreVaos",
			  "render.webglContextLastRestoreRenderTargets",
			  "render.webglContextVersion",
			  "render.webgl2Enabled",
			  "render.webglContextFallbackUsed",
			  "render.webglFallbackActive",
			  "render.webglUniformUpdates",
			  "render.webglUniformUpdateTimeMs",
			  "render.webglVertexArrayObjectSupported",
			  "render.webglVertexArrayObjectUsed",
			  "render.webglVertexArrayObjects",
			  "render.webglVertexArrayObjectBinds",
			  "render.webglVertexAttribPointerCalls",
			  "render.webglImmutableTextureStorageSupported",
			  "render.webglImmutableTextureStorageUsed",
			  "render.webglInstancingSupported",
			  "render.webglInstancedDrawCalls",
			  "render.webglUniformBufferObjectSupported",
			  "render.webglSamplerObjectSupported",
			  "render.webglTextureArraySupported",
			  "render.webglFramebufferInvalidationSupported",
			  "render.webglFramebufferInvalidations",
			  "render.webglSyncObjectSupported",
			  "render.webglQueryObjectSupported",
			  "render.webglTimerQuerySupported",
			  "render.webglTimerQueryExtension",
			  "render.contextAntialias",
			  "render.contextAlpha",
			  "render.contextPreserveDrawingBuffer",
			  "render.contextDepth",
			  "render.contextStencil",
			  "render.contextPowerPreferenceHighPerformance",
			  "render.meshWorkerInFlight",
			  "render.meshWorkerCount",
			  "render.meshWorkerBusyWorkers",
			  "render.meshWorkerMaxWorkers",
			  "render.meshWorkerHardwareConcurrency",
			  "render.meshWorkerCacheEntries",
			  "render.meshWorkerCacheLimit",
			  "render.meshWorkerCachePressure",
			  "render.meshWorkerCacheEvictions",
		  "render.meshWorkerShutdownReleases",
		  "render.meshWorkerStaleResults",
		  "render.meshStaleRequeueNeeded",
		  "render.meshWorkerStaleCurrentJobResults",
		  "render.meshWorkerStaleOlderJobResults",
		  "render.meshWorkerBlockedReasonCode",
		  "render.meshPreloadBuildPaused",
		  "render.meshPreloadBuildPausedReasonCode",
		  "render.meshWorkerFailures",
		  "render.meshWorkerCreationFailures",
		  "render.meshWorkerUnavailableAttempts",
		  "render.meshWorkerFallbackRuns",
		  "render.meshWorkerRequiredVisibleFallbackRuns",
		  "render.meshWorkerRequiredVisibleFallbackSections",
		  "render.meshWorkerRecoveryAttempts",
		  "render.meshWorkerRecoverySuccesses",
		  "render.meshPrepTimeMs",
		  "render.meshWorkerExecutionTimeMs",
		  "render.meshWorkerLargestExecutionTimeMs",
		  "render.meshWorkerCopiedBytes",
		  "render.meshWorkerTransferredBytes",
		  "render.meshWorkerReturnedBytes",
		  "render.meshWorkerClonedBytes",
		  "render.meshWorkerDiscardedStaleBytes",
		  "light.queue",
		  "light.sectionQueue",
		  "light.blockQueue",
		  "light.skyQueue",
		  "light.boundaryQueue",
		  "light.boundaryHardScopeQueue",
		  "light.deferredBoundaryQueue",
		  "light.inactiveBoundaryQueue",
		  "light.dirtyChunks",
		  "light.dirtySections",
		  "light.processed",
		  "light.processedNodes",
		  "light.processedSections",
		  "light.processedBlockNodes",
		  "light.processedSkyNodes",
		  "light.processedRequiredVisible",
		  "light.processedBoundaryRequired",
		  "light.processedDirtySaveConsistency",
		  "light.processedPreload",
		  "light.processedNonCritical",
		  "light.skippedInactive",
		  "light.skippedInactiveTotal",
		  "light.skippedPreload",
		  "light.skippedRetained",
		  "light.boundaryHardScopeRuns",
		  "scheduledBlockTicks.activeDue",
	  "scheduledBlockTicks.inactiveDue",
	  "blockEntities.activeChunks",
	  "blockEntities.inactiveChunks",
	  "blockEntities.ticked",
	  "entities.total",
	  "entities.active",
	  "entities.inactive",
	  "entities.chunkCells",
	  "entities.ticked",
	  "entities.skippedPreloadChunk",
	  "entities.skippedRetainedChunk",
	  "simulation.skippedRetainedChunks",
	  "capabilities.webglAvailable",
	  "capabilities.webgl1Available",
	  "capabilities.webgl2Available",
	  "capabilities.webglContextVersion",
	  "capabilities.offscreenCanvasAvailable",
	  "capabilities.webgpuAvailable",
	  "capabilities.webAssemblyAvailable",
	  "capabilities.sharedArrayBufferAvailable",
	  "capabilities.atomicsAvailable",
	  "capabilities.crossOriginIsolated",
	  "capabilities.timerQueriesSupported",
	  "capabilities.vertexArrayObjectsSupported",
	  "capabilities.immutableTextureStorageSupported",
	  "capabilities.instancingSupported",
	  "capabilities.uniformBufferObjectsSupported",
	  "capabilities.samplerObjectsSupported",
	  "capabilities.textureArraysSupported",
	  "capabilities.framebufferInvalidationSupported",
	  "capabilities.syncObjectsSupported",
	  "capabilities.queryObjectsSupported",
	]) {
  assert.ok(counterPaths.has(requiredPath), `${requiredPath} is included`);
}

const template = createPerformanceCaptureTemplate({
  preset: "balanced",
  counters: {
    fps: 60,
    chunkRetentionPressure: {
      loadedChunks: 24,
      inRangeChunks: 18,
      visibleChunks: 12,
      drawnChunks: 10,
      retainedChunks: 6,
      estimatedRetainedChunks: 6,
      expectedHardScopeChunks: 18,
      loadedHardScopeChunks: 18,
      missingHardScopeChunks: 0,
      preloadChunks: 4,
      exactRetainedChunks: 6,
      inactiveLoadedChunks: 0,
      loadedToInRangeRatio: 24 / 18,
      retainedToInRangeRatio: 6 / 18,
      estimatedLoadedToInRangeRatio: 24 / 18,
      estimatedRetainedToInRangeRatio: 6 / 18,
      exactRetainedToInRangeRatio: 6 / 18,
      retainedTargetMin: 12,
      retainedTargetMultiplier: 1,
      retainedPresetTarget: 18,
      retainedCountCap: 192,
      retainedMemoryCap: 384,
      retainedMemoryCapBytes: 100_663_296,
      retainedMemoryTargetBytes: 4_718_592,
      estimatedChunkBytes: 262_144,
      retainedEstimatedBytes: 1_572_864,
      retainedTarget: 18,
      retainedOverTarget: 0,
      estimatedRetainedOverTarget: 0,
      exactRetainedOverTarget: 0,
      retainedMemoryOverTargetBytes: 0,
      pressureStateCode: 0,
      exactPressureStateCode: 0,
      unloadQueuedChunks: 1,
      unloadMarkedChunks: 0,
      unloadRemovedChunks: 0,
      protectedChunks: 2,
      retainedProtectedChunks: 1,
      retainedEvictionProtectedChunks: 1,
      protectedUnsavedDirtyChunks: 1,
      protectedRequiredVisibleChunks: 1,
      protectedRequiredWorkerChunks: 0,
      protectedPolicyChunks: 0,
      retainedBlockedUnsavedDirtyChunks: 1,
      retainedBlockedRequiredVisibleChunks: 0,
      retainedBlockedRequiredWorkerChunks: 0,
      retainedBlockedPolicyChunks: 0,
      retainedEvictionBlockedReasonCode: 0,
      retainedEvictionBlockedCount: 0,
      retentionBlockerCode: 0,
      retentionBlockerCount: 0,
    },
    debugHud: {
      visible: true,
      updateIntervalSeconds: 0.25,
      throttledUpdateIntervalSeconds: 1,
      costThresholdMs: 4,
      throttled: false,
      throttleEvents: 0,
      skippedVerboseLines: 0,
      fullLineCount: 31,
      renderedLineCount: 31,
      maxLines: 64,
      maxLineLengthLimit: 1024,
      updates: 4,
      skippedFrames: 20,
      metricBuilds: 4,
      domUpdates: 12,
      changedLines: 3,
      lineCount: 31,
      maxLineLength: 640,
      truncatedLines: 0,
      cappedLines: 0,
      lastUpdateTimeMs: 0.42,
    },
    storage: {
      chunkLoadQueued: 2,
      chunkLoadInFlight: 1,
      requiredChunkLoadQueued: 1,
      requiredChunkLoadInFlight: 1,
      preloadChunkLoadQueued: 4,
      preloadChunkLoadInFlight: 1,
      storageBlockedGeneration: 2,
      chunkLoadLoadedChunks: 8,
      chunkLoadRequests: 12,
      chunkLoadRecords: 6,
      chunkLoadStarts: 1,
      chunkLoadReadStarts: 5,
      chunkLoadLastReadStartedAtMs: 100,
      chunkLoadFailures: 1,
      chunkLoadLastFailures: 0,
      chunkLoadLateSkips: 2,
      chunkLoadLastLateSkips: 1,
      chunkLoadLastReadMs: 0.35,
      chunkLoadLargestReadMs: 1.5,
      chunkLoadLastAsyncWaitMs: 1.5,
      chunkLoadLargestAsyncWaitMs: 2.5,
      chunkLoadLastSyncReadMs: 0.05,
      chunkLoadLargestSyncReadMs: 0.25,
      chunkLoadApplyQueued: 2,
      chunkLoadApplies: 1,
      chunkLoadAppliedRecords: 6,
      chunkLoadLastDeserializeMs: 0.2,
      chunkLoadLargestDeserializeMs: 0.7,
      saveLastMetadataReadStartedAtMs: 95,
      saveLastMetadataReadAsyncWaitMs: 0.6,
      saveLargestMetadataReadAsyncWaitMs: 0.9,
      saveLastMetadataReadSyncMs: 0,
      saveLargestMetadataReadSyncMs: 0.1,
      saveLastSerializationMs: 2.25,
      saveLargestSerializationMs: 4.5,
      saveSerializedBytes: 32768,
      saveLastSerializedBytes: 8192,
      saveLargestSerializedBytes: 16384,
      saveLargestSerializationStepMs: 1.25,
      saveInFlightWrites: 3,
      saveWriteRetries: 1,
      saveAcknowledgedRecords: 9,
      saveLastAcknowledgedRecords: 4,
      saveLastWriteStartedAtMs: 110,
      saveLastWriteMs: 0.8,
      saveLargestWriteMs: 3.2,
      saveLastAsyncWriteMs: 3.2,
      saveLargestAsyncWriteMs: 4.2,
      saveLastSyncWriteMs: 0,
      saveLargestSyncWriteMs: 1.1,
      worldListRecords: 3,
      worldListLastReadStartedAtMs: 90,
      worldListLastReadMs: 0.4,
      worldListLargestReadMs: 0.9,
      worldListLastAsyncWaitMs: 0.4,
      worldListLargestAsyncWaitMs: 0.6,
      worldListLastSyncReadMs: 0,
      worldListLargestSyncReadMs: 0.2,
      lastSyncStorageStepMs: 0.4,
      largestSyncStorageStepMs: 1.75,
      frameSyncStorageStepMs: 1.75,
      frameSyncStorageSteps: 3,
      lastAsyncStorageWaitMs: 3.2,
      largestAsyncStorageWaitMs: 4.2,
      localJsonLargestParseMs: 0.6,
      localJsonLargestStringifyMs: 0.9,
    },
    timing: {
      generationMs: 0.2,
      decorationMs: 0.3,
      lightingMs: 0.4,
      renderScopeMs: 0.5,
      renderFrustumMs: 0.35,
      renderOcclusionMs: 0.08,
      renderSubmissionMs: 0.6,
      meshPrepMs: 0.7,
      workerGenerationMs: 1.1,
      workerMeshingMs: 1.2,
      meshUploadMs: 0.8,
      saveSerializationMs: 2.25,
      indexedDbMs: 0.8,
      storageSyncMs: 1.75,
      storageApplyMs: 0.2,
      storageReadSyncMs: 0.05,
      storageWriteSyncMs: 0,
      storageAsyncWaitMs: 3.2,
      storageReadAsyncWaitMs: 1.5,
      storageWriteAsyncWaitMs: 3.2,
      assetDecodeMs: 1.25,
      debugHudMs: 0.42,
    },
    scheduler: {
      tierIndex: 3,
      playerSpeed: 0,
      stationaryFrames: 30,
      underBudgetFrames: 18,
      overBudget: false,
      severeOverBudget: false,
      overBudgetFrames: 0,
      recoveryMode: false,
      recoverySubsystemCode: 0,
      recoveryBlockerCode: 0,
      budgetPressureActive: false,
      budgetPressureSourceCode: 0,
      pressureCleanupBonus: 0,
      uploadPressure: true,
      interactiveRepairFrames: 5,
      interactiveRepairWarning: 0,
      zeroBudgetBlockers: {
        total: 2,
        storage: 1,
        generation: 1,
        decoration: 0,
        lighting: 0,
        meshBuild: 0,
        meshUpload: 0,
      },
      requiredBudgets: {
        load: 1,
        generation: 1,
        decoration: 0,
        lighting: 0,
        meshBuild: 0,
        meshUpload: 0,
      },
      preloadBudgets: {
        generation: 1,
        load: 1,
        lighting: 2,
      },
      laneBudgets: {
        requiredVisible: {
          load: 1,
          generation: 1,
          decoration: 0,
          lighting: 0,
          meshBuild: 0,
          meshUpload: 0,
        },
        preload: {
          load: 1,
          generation: 1,
          lighting: 2,
        },
        background: {
          load: 1,
          generation: 1,
          lighting: 4,
        },
      },
      lightingLaneBudgets: {
        requiredVisible: 0,
        boundaryRequired: 0,
        dirtySaveConsistency: 4,
        preload: 2,
        nonCritical: 4,
      },
      budgets: {
        generation: 3,
        decoration: 2,
        lighting: 6,
        meshBuild: 3,
        meshUpload: 3,
        load: 3,
        save: 16,
        unload: 2,
      },
      budgetCaps: {
        generation: 4,
        decoration: 4,
        lighting: 14,
        meshBuild: 4,
        meshUpload: 4,
        load: 4,
        save: 112,
        unload: 4,
      },
    },
    preload: {
      adjacentStorageStarts: 1,
      directionalStorageStarts: 1,
      adjacentChunkRequests: 1,
      directionalChunkRequests: 1,
      attempts: 8,
      hits: 3,
      hitRate: 0.375,
      lateHits: 2,
      lateHitRate: 0.25,
      cancellations: 4,
      demotions: 1,
      retainedUsefulChunks: 5,
    },
    streaming: {
      hardScope: {
        total: 7,
        storageMissing: 2,
        storageQueued: 1,
        storageInFlight: 1,
        storageBlockedGeneration: 2,
        generationMissing: 3,
        decorationMissing: 0,
        lightingMissing: 0,
        meshMissing: 1,
        hardScopeChunks: 9,
        hardScopeLoadedChunks: 8,
        hardScopeLoadedHash: 1234,
        rendererScopeChunks: 8,
        rendererScopeHash: 1234,
        rendererHardScopeCountMismatch: 0,
        rendererHardScopeSignatureMismatch: 0,
        rendererHardScopeMismatch: 0,
        drawableTerrainChunks: 4,
        countOnlyRenderStateChunks: 1,
        uploadQueuedSections: 1,
        meshWorkerUnavailableAttempts: 8,
        general: {
          total: 4,
          chunks: 6,
          storageMissing: 1,
          generationMissing: 2,
          decorationMissing: 0,
          lightingMissing: 0,
          meshMissing: 0,
          drawableTerrainChunks: 3,
          countOnlyRenderStateChunks: 0,
        },
        immediateFov: {
          total: 3,
          chunks: 3,
          storageMissing: 1,
          generationMissing: 1,
          lightingMissing: 1,
          meshMissing: 1,
          drawableTerrainChunks: 1,
          latency: {
            pending: { drawable: 2 },
            oldestPendingFrames: { drawable: 9 },
            lastLatencyFrames: { drawable: 6 },
            maxLatencyFrames: { drawable: 12 },
          },
        },
      },
      pipeline: {
        blockerCode: 1,
        backlog: 7,
        evidence: {
          meshRequiredVisibleQueued: 5,
          meshUploadRequiredVisibleQueue: 1,
          meshBuiltButNotUploaded: 3,
          requiredUploadQueued: 2,
          meshLightDirtyBlockedSections: 2,
        },
      },
      preload: {
        total: 6,
        storage: 4,
        storageQueued: 2,
        storageInFlight: 1,
        activeStorage: 3,
        generation: 1,
        activeWork: 4,
      },
      retained: {
        chunks: 6,
        usefulChunks: 5,
      },
      scope: {
        hardChunks: 8,
        preloadChunks: 6,
        retainedChunks: 6,
        inactiveChunks: 4,
        preloadTraversalSkips: 2,
        retainedTraversalSkips: 1,
        nonHardTraversalAttempts: 3,
        preloadRequiredUploadSections: 1,
        retainedTickedChunks: 2,
        retainedUnexpectedLightRuns: 0,
        retainedTraversalWarning: 1,
        preloadRequiredUploadWarning: 1,
        retainedTickOrLightWarning: 1,
        warningCount: 3,
      },
    },
    chunk: {
      drawableTerrain: 4,
      countOnlyRenderState: 1,
      hardScope: 9,
      hardScopeLoaded: 8,
      immediateFovScope: 3,
      immediateFovDrawableLatencyFrames: 9,
      centerViewBlockedStageCode: 4,
      throttleReasonCode: 8,
      preloadScope: 6,
    },
    render: {
      renderDistanceChunks: 18,
      renderDistanceScopeHash: 1234,
      renderDistanceScopePlayerChunkX: 0,
      renderDistanceScopePlayerChunkZ: 0,
      renderDistanceScopeChunkRadius: 5,
      renderDistanceSections: 24,
      renderDistanceAllocatedSections: 30,
      renderDistanceEmptySections: 6,
      renderDistanceRenderableSections: 24,
      renderableSectionCacheHits: 14,
      renderableSectionCacheRefreshes: 4,
      renderableSectionCacheDirtyRefreshes: 4,
      renderableSectionCacheSkippedEmptyChunks: 2,
      renderableEmptyChunkSkips: 2,
      renderableSectionMaskTests: 24,
      renderableSectionScansAvoided: 26,
      allocatedSectionScansAvoided: 26,
      skippedUnallocatedSections: 258,
      skippedEmptySections: 264,
      retainedChunks: 6,
      visibleChunks: 12,
      visibleSections: 20,
      drawnChunks: 10,
      drawnSections: 16,
      culledChunks: 6,
      culledSections: 4,
      renderScopeCacheHit: 1,
      renderScopeCacheHits: 7,
      renderScopeCacheMisses: 2,
      renderScopeScannedChunks: 0,
      renderScopeTimeMs: 0.5,
      frustumTimeMs: 0.35,
      occlusionTimeMs: 0.08,
      preloadTraversalSkips: 2,
      retainedTraversalSkips: 1,
      nonHardScopeTraversalAttempts: 3,
      renderSortItems: 2,
      renderSortTimeMs: 0.05,
      transparentSortItems: 2,
      transparentSortTimeMs: 0.05,
      meshPriorityItems: 6,
      meshPrioritySelected: 3,
      meshPriorityTimeMs: 0.04,
      submissionTimeMs: 0.6,
      renderSubmissionTimeMs: 0.6,
      pixelRatio: 1,
      cloudDrawCalls: 1,
      cloudVertices: 54,
      cloudsEnabled: true,
      fogEnabled: false,
      fancyLeavesEnabled: false,
      smoothLightingEnabled: true,
      particlesEnabled: false,
      entityRenderDistance: 2,
      entitiesRendered: 3,
      entitiesSkippedTerrainNotDrawable: 1,
      entitiesSkippedPreloadChunk: 2,
      entitiesSkippedRetainedChunk: 1,
      entityRenderTimeMs: 0.35,
      entityInstancedBatches: 1,
      entityInstancedInstances: 3,
      entityInstancedUploadBytes: 120,
      entityInstancedUploadTimeMs: 0.04,
      entityFallbackDrawCalls: 0,
      entityFallbackUploadBytes: 0,
      entityFallbackUploadTimeMs: 0,
		      meshWorkerInFlight: 2,
		      meshWorkerCount: 2,
		      meshWorkerBusyWorkers: 1,
		      meshWorkerMaxWorkers: 2,
		      meshWorkerHardwareConcurrency: 4,
		      meshWorkerCacheEntries: 0,
		      meshWorkerCacheLimit: 0,
		      meshWorkerCachePressure: 0,
		      meshWorkerCacheEvictions: 0,
		      meshWorkerShutdownReleases: 1,
	      meshWorkerStaleResults: 5,
	      meshStaleRequeueNeeded: 2,
	      meshWorkerStaleCurrentJobResults: 2,
	      meshWorkerStaleOlderJobResults: 3,
		      meshWorkerBlockedReasonCode: 4,
		      meshPreloadBuildPaused: 0,
		      meshPreloadBuildPausedReasonCode: 0,
		      meshWorkerFailures: 1,
		      meshWorkerCreationFailures: 1,
		      meshWorkerUnavailableAttempts: 8,
		      meshWorkerFallbackRuns: 3,
		      meshWorkerRequiredVisibleFallbackRuns: 2,
		      meshWorkerRequiredVisibleFallbackSections: 2,
		      meshWorkerRecoveryAttempts: 4,
		      meshWorkerRecoverySuccesses: 1,
		      meshPrepTimeMs: 0.7,
		      meshWorkerExecutionTimeMs: 1.2,
		      meshWorkerLargestExecutionTimeMs: 1.8,
		      meshWorkerCopiedBytes: 24576,
		      meshWorkerTransferredBytes: 32768,
		      meshWorkerReturnedBytes: 16384,
		      meshWorkerClonedBytes: 512,
		      meshWorkerDiscardedStaleBytes: 4096,
			      meshUploadQueue: 3,
			      meshUploadRepairQueue: 1,
			      meshUploadImmediateFovQueue: 1,
			      meshUploadRequiredVisibleQueue: 1,
			      meshBuiltButNotUploaded: 3,
			      requiredUploadQueued: 2,
			      immediateFovUploadQueued: 1,
			      meshUploadBackgroundQueue: 2,
			      meshUploadPreloadQueue: 1,
			      meshUploadQueuedBytes: 12288,
			      meshUploadRepairQueuedBytes: 4096,
			      meshUploadImmediateFovQueuedBytes: 4096,
			      meshUploadRequiredVisibleQueuedBytes: 4096,
			      meshUploadBackgroundQueuedBytes: 8192,
			      meshUploadPreloadQueuedBytes: 2048,
			      meshUploadSections: 2,
			      meshUploadImmediateFovSections: 1,
			      meshUploadRequiredVisibleSections: 1,
			      meshUploadPreloadSections: 0,
			      meshUploadPreloadRequiredVisibleSections: 1,
			      meshUploadBytes: 8192,
			      meshUploadBytesPerSecond: 16384,
			      meshUploadLargestBytes: 4096,
				      meshUploadTimeMs: 0.8,
				      drawableTransitionFrame: 42,
				      drawableTransitions: 1,
				      meshUploadPrioritySlotReserved: 1,
				      gpuTerrainBufferBytes: 65536,
				      gpuTerrainBufferCount: 8,
				      gpuTerrainBufferHardBytes: 40960,
				      gpuTerrainBufferPreloadBytes: 8192,
				      gpuTerrainBufferRetainedBytes: 12288,
				      gpuTerrainBufferInactiveBytes: 2048,
				      gpuTerrainBufferUnknownBytes: 2048,
				      gpuTerrainBufferReleasedBytes: 8192,
				      gpuTerrainBufferReleasedBytesTotal: 32768,
				      gpuTerrainBufferReleaseQueuedBytes: 8192,
				      gpuTerrainBufferReleaseQueuedBytesTotal: 32768,
				      gpuTerrainBufferReleaseDemotionBytes: 0,
				      gpuTerrainBufferReleaseRetainedEvictionBytes: 8192,
				      gpuTerrainBufferReleaseHardUnloadBytes: 0,
				      gpuTerrainBufferReleaseWorldCloseBytes: 0,
				      gpuTerrainBufferReleaseStaleMeshResultBytes: 0,
				      gpuTerrainBufferReleaseContextLossBytes: 0,
				      gpuTerrainBufferOrphanedBytes: 2048,
				      gpuTerrainBufferOrphanedChunks: 1,
				      gpuTerrainBufferStaleBytes: 1024,
				      gpuTerrainBufferStaleChunks: 1,
				      gpuDynamicBufferBytes: 768,
			      gpuTextureBytes: 16384,
			      gpuTextureCount: 1,
			      atlasCount: 1,
			      atlasBuildCount: 1,
			      atlasRebuildCount: 0,
			      atlasBuildTimeMs: 1.25,
			      textureUploadEvents: 1,
			      textureUploadBytes: 16384,
			      textureUploadTimeMs: 0.75,
			      textureUploadLargestBytes: 16384,
			      textureStorageAllocations: 1,
			      textureImageAllocations: 0,
			      textureSubImageUploads: 1,
			      gpuFramebufferBytes: 0,
			      gpuFramebufferCount: 0,
			      gpuRenderTargetBytes: 7372800,
			      gpuRenderTargetCount: 1,
			      gpuTotalBytes: 7455488,
			      shaderProgramSwitches: 3,
			      textureSwitches: 1,
			      blendStateChanges: 2,
			      depthMaskChanges: 2,
			      materialBatchCount: 4,
			      occlusionRequested: 1,
			      occlusionActive: 1,
			      occlusionDecisionReason: "requested",
			      occlusionDecisionReasonCode: 1,
			      occlusionSampleFrame: 0,
			      occlusionMeasuringFrame: 0,
			      occlusionNormalActiveFrame: 1,
			      occlusionCullingEnabled: true,
			      occlusionCulledChunks: 2,
			      occlusionCulledSections: 4,
			      occlusionVisitedSections: 18,
			      occlusionDrawableSections: 22,
			      occlusionAverageTimeMs: 0.08,
			      occlusionAverageCulledSections: 4,
			      occlusionAverageDrawnSections: 16,
			      occlusionAverageVisibleSections: 20,
			      occlusionAverageFrameTimeImpactMs: 0.67,
			      occlusionCulledSectionRatio: 0.2,
			      occlusionCostRatio: 0.005,
			      occlusionMinCulledSectionRatio: 0.25,
			      occlusionMaxTimeMs: 0.75,
			      occlusionHardMaxTimeMs: 1.5,
			      occlusionSampleCount: 8,
			      terrainVertices: 12000,
			      terrainNaiveVertices: 20000,
			      webglContextLossCount: 1,
			      webglContextRestoreAttempts: 1,
			      webglContextRestoreCount: 1,
			      webglContextRestoreFailures: 0,
			      webglContextRestoreTimeMs: 12.34,
			      webglContextLastRestorePrograms: 3,
			      webglContextLastRestoreDynamicBuffers: 4,
			      webglContextLastRestoreTextures: 1,
			      webglContextLastRestoreAtlases: 1,
			      webglContextLastRestoreTerrainBuffers: 2,
			      webglContextLastRestoreTerrainBytes: 8192,
			      webglContextLastRestoreVaos: 5,
			      webglContextLastRestoreRenderTargets: 1,
			      webglContextVersion: 2,
			      webgl2Enabled: 1,
			      webglContextFallbackUsed: 0,
			      webglFallbackActive: 0,
			      webglUniformUpdates: 10,
			      webglUniformUpdateTimeMs: 0.12,
			      webglVertexArrayObjectSupported: 1,
			      webglVertexArrayObjectUsed: 1,
			      webglVertexArrayObjects: 12,
			      webglVertexArrayObjectBinds: 8,
			      webglVertexAttribPointerCalls: 0,
			      webglImmutableTextureStorageSupported: 1,
			      webglImmutableTextureStorageUsed: 1,
			      webglInstancingSupported: 1,
			      webglInstancedDrawCalls: 1,
			      webglUniformBufferObjectSupported: 1,
			      webglSamplerObjectSupported: 1,
			      webglTextureArraySupported: 1,
			      webglFramebufferInvalidationSupported: 1,
			      webglFramebufferInvalidations: 0,
			      webglSyncObjectSupported: 1,
			      webglQueryObjectSupported: 1,
			      webglTimerQuerySupported: 1,
			      webglTimerQueryExtension: 1,
	      contextAntialias: 0,
	      contextAlpha: 0,
	      contextPreserveDrawingBuffer: 0,
	      contextDepth: 1,
	      contextStencil: 0,
	      contextPowerPreferenceHighPerformance: 1,
	      terrainOpaqueDrawCalls: 3,
	      terrainTransparentDrawCalls: 1,
	      terrainOpaqueVertices: 9000,
	      terrainTransparentVertices: 3000,
	      terrainOpaqueNaiveVertices: 15000,
	      terrainTransparentNaiveVertices: 5000,
	      terrainOpaqueTimeMs: 0.4,
	      terrainTransparentTimeMs: 0.2,
	      terrainOpaqueMaterialBatches: 1,
	      terrainTransparentMaterialBatches: 1,
	      terrainOpaqueShaderProgramSwitches: 1,
	      terrainTransparentShaderProgramSwitches: 0,
	      terrainOpaqueTextureSwitches: 1,
	      terrainTransparentTextureSwitches: 0,
	      terrainOpaqueBlendStateChanges: 0,
	      terrainTransparentBlendStateChanges: 2,
	      terrainOpaqueDepthMaskChanges: 0,
	      terrainTransparentDepthMaskChanges: 2,
			      canvasCssWidth: 1280,
      canvasCssHeight: 720,
      canvasBackingWidth: 1280,
      canvasBackingHeight: 720,
      canvasPixels: 921600,
	    },
    visual: {
      activeSettings: 3,
      disabledSettings: 2,
      unavailableSettings: 1,
      requestedUnavailableSettings: 0,
      cloudsActive: 1,
      fogActive: 0,
      fancyLeavesActive: 0,
      smoothLightingActive: 1,
      particlesSupported: 0,
      particlesActive: 0,
      sectionOcclusionActive: 1,
      terrainQualityTier: 0,
      terrainQualityRequestedTier: 0,
      decorationCandidateStep: 2,
      entityDistance: 2,
    },
    entities: {
      active: 5,
      inactive: 3,
      ticked: 4,
      skippedPreloadChunk: 2,
      skippedRetainedChunk: 1,
    },
    simulation: {
      skippedRetainedChunks: 3,
      retainedTickedChunks: 2,
    },
	    sectionAllocation: {
	      skippedEmpty: 12,
	      allocatedBytes: 4096,
	      allocations: 3,
	      prunes: 1,
	      skippedEmptyPayloads: 2,
	    },
    priority: {
      distanceSortItems: 0,
      distanceSortTimeMs: 0,
      prioritySortItems: 0,
      prioritySortTimeMs: 0,
      priorityCacheHits: 8,
      priorityCacheMisses: 1,
    },
	    generationWorker: {
		      queued: 7,
		      inFlight: 3,
		      workerCount: 2,
		      busyWorkers: 1,
		      maxWorkers: 2,
		      hardwareConcurrency: 4,
		      cacheEntries: 2,
		      cacheLimit: 4,
		      cachePressure: 0.5,
		      cacheEvictions: 3,
		      shutdownReleases: 1,
		      staleResults: 4,
		      failures: 2,
		      unavailableAttempts: 1,
		      fallbackRuns: 6,
		      mainThreadTimeMs: 0.2,
		      workerExecutionTimeMs: 1.1,
		      largestWorkerExecutionTimeMs: 1.5,
		      transferredBytes: 24576,
		      returnedBytes: 24576,
		      clonedBytes: 384,
		      discardedStaleBytes: 8192,
		    },
	      work: {
	      generationStarted: 1,
	      decorationProcessed: 1,
	      lightingProcessed: 4,
	      meshBuilds: 2,
	      meshUploadSections: 2,
	      saveSerializedRecords: 4,
	      storageLoadStarted: 1,
	      storageLoadApplied: 1,
	      storageLoadFailures: 0,
	      unloadProcessed: 1,
	    },
	    editRender: {
	      pendingChunks: 1,
	      oldestPendingAgeMs: 12.5,
	      lastTotalLatencyFrames: 4,
	      maxTotalLatencyFrames: 8,
	    },
	    capabilities: {
	      webglAvailable: 1,
	      webgl1Available: 0,
	      webgl2Available: 1,
	      webglContextVersion: 2,
	      offscreenCanvasAvailable: 1,
	      webgpuAvailable: 0,
	      webAssemblyAvailable: 1,
	      sharedArrayBufferAvailable: 0,
	      atomicsAvailable: 1,
	      crossOriginIsolated: 0,
	      timerQueriesSupported: 1,
	      vertexArrayObjectsSupported: 1,
	      immutableTextureStorageSupported: 1,
	      instancingSupported: 1,
	      uniformBufferObjectsSupported: 1,
	      samplerObjectsSupported: 1,
	      textureArraysSupported: 1,
	      framebufferInvalidationSupported: 1,
	      syncObjectsSupported: 1,
	      queryObjectsSupported: 1,
	    },
	  },
	});
assert.equal(template.version, PERFORMANCE_CAPTURE_VERSION);
assert.equal(template.sceneId, PERFORMANCE_SCENE.id);
assert.equal(template.preset, "balanced");
assert.equal(template.environment.worldgenVersion, 21);
assert.equal(template.environment.preset, "balanced");
assert.equal(template.scene.worldName, PERFORMANCE_SCENE.worldName);
assert.equal(template.scene.sampleIntervalSeconds, PERFORMANCE_SCENE.sampleIntervalSeconds);
assert.ok(Array.isArray(template.scene.route));
assert.equal(template.sampleSummary.count, 0);
assert.equal(template.bottleneck.id, "save-load");
assert.equal(template.counters.fps, 60);
assert.equal(template.counters["timing.generationMs"], 0.2);
assert.equal(template.counters["timing.renderScopeMs"], 0.5);
assert.equal(template.counters["timing.renderFrustumMs"], 0.35);
assert.equal(template.counters["timing.renderOcclusionMs"], 0.08);
assert.equal(template.counters["timing.workerGenerationMs"], 1.1);
assert.equal(template.counters["timing.workerMeshingMs"], 1.2);
assert.equal(template.counters["timing.storageSyncMs"], 1.75);
assert.equal(template.counters["timing.storageApplyMs"], 0.2);
assert.equal(template.counters["timing.storageAsyncWaitMs"], 3.2);
assert.equal(template.counters["timing.indexedDbMs"], 0.8);
assert.equal(template.counters["timing.assetDecodeMs"], 1.25);
assert.equal(template.counters["scheduler.tierIndex"], 3);
assert.equal(template.counters["scheduler.stationaryFrames"], 30);
assert.equal(template.counters["scheduler.underBudgetFrames"], 18);
assert.equal(template.counters["scheduler.overBudget"], 0);
assert.equal(template.counters["scheduler.severeOverBudget"], 0);
assert.equal(template.counters["scheduler.recoveryMode"], 0);
assert.equal(template.counters["scheduler.recoverySubsystemCode"], 0);
assert.equal(template.counters["scheduler.recoveryBlockerCode"], 0);
assert.equal(template.counters["scheduler.budgetPressureActive"], 0);
assert.equal(template.counters["scheduler.budgetPressureSourceCode"], 0);
assert.equal(template.counters["scheduler.pressureCleanupBonus"], 0);
assert.equal(template.counters["scheduler.uploadPressure"], 1);
assert.equal(template.counters["scheduler.interactiveRepairFrames"], 5);
assert.equal(template.counters["scheduler.interactiveRepairWarning"], 0);
assert.equal(template.counters["scheduler.zeroBudgetBlockers.total"], 2);
assert.equal(template.counters["scheduler.zeroBudgetBlockers.decoration"], 0);
assert.equal(template.counters["scheduler.zeroBudgetBlockers.lighting"], 0);
assert.equal(template.counters["scheduler.requiredBudgets.load"], 1);
assert.equal(template.counters["scheduler.requiredBudgets.generation"], 1);
assert.equal(template.counters["scheduler.requiredBudgets.decoration"], 0);
assert.equal(template.counters["scheduler.requiredBudgets.lighting"], 0);
assert.equal(template.counters["scheduler.requiredBudgets.meshBuild"], 0);
assert.equal(template.counters["scheduler.requiredBudgets.meshUpload"], 0);
assert.equal(template.counters["scheduler.preloadBudgets.generation"], 1);
assert.equal(template.counters["scheduler.preloadBudgets.load"], 1);
assert.equal(template.counters["scheduler.preloadBudgets.lighting"], 2);
assert.equal(template.counters["scheduler.laneBudgets.requiredVisible.load"], 1);
assert.equal(template.counters["scheduler.laneBudgets.requiredVisible.generation"], 1);
assert.equal(template.counters["scheduler.laneBudgets.preload.load"], 1);
assert.equal(template.counters["scheduler.laneBudgets.preload.generation"], 1);
assert.equal(template.counters["scheduler.laneBudgets.preload.lighting"], 2);
assert.equal(template.counters["scheduler.laneBudgets.background.load"], 1);
assert.equal(template.counters["scheduler.laneBudgets.background.generation"], 1);
assert.equal(template.counters["scheduler.lightingLaneBudgets.requiredVisible"], 0);
assert.equal(template.counters["scheduler.lightingLaneBudgets.boundaryRequired"], 0);
assert.equal(template.counters["scheduler.lightingLaneBudgets.dirtySaveConsistency"], 4);
assert.equal(template.counters["scheduler.lightingLaneBudgets.preload"], 2);
assert.equal(template.counters["scheduler.lightingLaneBudgets.nonCritical"], 4);
assert.equal(template.counters["scheduler.budgets.generation"], 3);
assert.equal(template.counters["scheduler.budgets.lighting"], 6);
assert.equal(template.counters["scheduler.budgets.meshUpload"], 3);
assert.equal(template.counters["scheduler.budgets.save"], 16);
assert.equal(template.counters["scheduler.budgetCaps.generation"], 4);
assert.equal(template.counters["scheduler.budgetCaps.meshBuild"], 4);
assert.equal(template.counters["scheduler.budgetCaps.meshUpload"], 4);
assert.equal(template.counters["scheduler.budgetCaps.load"], 4);
assert.equal(template.counters["scheduler.budgetCaps.save"], 112);
assert.equal(template.counters["streaming.hardScope.total"], 7);
assert.equal(template.counters["streaming.hardScope.storageMissing"], 2);
assert.equal(template.counters["streaming.hardScope.storageQueued"], 1);
assert.equal(template.counters["streaming.hardScope.storageInFlight"], 1);
assert.equal(template.counters["streaming.hardScope.storageBlockedGeneration"], 2);
assert.equal(template.counters["streaming.hardScope.generationMissing"], 3);
assert.equal(template.counters["streaming.hardScope.meshMissing"], 1);
assert.equal(template.counters["streaming.hardScope.uploadQueuedSections"], 1);
assert.equal(template.counters["streaming.pipeline.blockerCode"], 1);
assert.equal(template.counters["streaming.pipeline.backlog"], 7);
assert.equal(template.counters["streaming.pipeline.evidence.meshRequiredVisibleQueued"], 5);
assert.equal(template.counters["streaming.pipeline.evidence.meshUploadRequiredVisibleQueue"], 1);
assert.equal(template.counters["streaming.pipeline.evidence.meshBuiltButNotUploaded"], 3);
assert.equal(template.counters["streaming.pipeline.evidence.requiredUploadQueued"], 2);
assert.equal(template.counters["streaming.pipeline.evidence.meshLightDirtyBlockedSections"], 2);
assert.equal(template.counters["streaming.pipeline.evidence.meshLightPropagationPendingSections"], 0);
assert.equal(template.counters["streaming.pipeline.evidence.meshLightSettledSections"], 0);
assert.equal(template.counters["streaming.preload.total"], 6);
assert.equal(template.counters["streaming.preload.storageQueued"], 2);
assert.equal(template.counters["streaming.preload.storageInFlight"], 1);
assert.equal(template.counters["streaming.preload.activeStorage"], 3);
assert.equal(template.counters["streaming.preload.activeWork"], 4);
assert.equal(template.counters["preload.adjacentStorageStarts"], 1);
assert.equal(template.counters["preload.directionalStorageStarts"], 1);
assert.equal(template.counters["preload.adjacentChunkRequests"], 1);
assert.equal(template.counters["preload.directionalChunkRequests"], 1);
assert.equal(template.counters["preload.attempts"], 8);
assert.equal(template.counters["preload.hits"], 3);
assert.equal(template.counters["preload.hitRate"], 0.375);
assert.equal(template.counters["preload.lateHits"], 2);
assert.equal(template.counters["preload.lateHitRate"], 0.25);
assert.equal(template.counters["preload.cancellations"], 4);
assert.equal(template.counters["preload.demotions"], 1);
assert.equal(template.counters["preload.retainedUsefulChunks"], 5);
assert.equal(template.counters["streaming.retained.usefulChunks"], 5);
assert.equal(template.counters["streaming.scope.hardChunks"], 8);
assert.equal(template.counters["streaming.scope.preloadChunks"], 6);
assert.equal(template.counters["streaming.scope.retainedChunks"], 6);
assert.equal(template.counters["streaming.scope.inactiveChunks"], 4);
assert.equal(template.counters["streaming.scope.preloadTraversalSkips"], 2);
assert.equal(template.counters["streaming.scope.retainedTraversalSkips"], 1);
assert.equal(template.counters["streaming.scope.nonHardTraversalAttempts"], 3);
assert.equal(template.counters["streaming.scope.preloadRequiredUploadSections"], 1);
assert.equal(template.counters["streaming.scope.retainedTickedChunks"], 2);
assert.equal(template.counters["streaming.scope.retainedUnexpectedLightRuns"], 0);
assert.equal(template.counters["streaming.scope.retainedTraversalWarning"], 1);
assert.equal(template.counters["streaming.scope.preloadRequiredUploadWarning"], 1);
assert.equal(template.counters["streaming.scope.retainedTickOrLightWarning"], 1);
assert.equal(template.counters["streaming.scope.warningCount"], 3);
assert.equal(template.counters["editRender.pendingChunks"], 1);
assert.equal(template.counters["editRender.oldestPendingAgeMs"], 12.5);
assert.equal(template.counters["editRender.maxTotalLatencyFrames"], 8);
assert.equal(template.counters["debugHud.visible"], 1);
assert.equal(template.counters["debugHud.updateIntervalSeconds"], 0.25);
assert.equal(template.counters["debugHud.throttledUpdateIntervalSeconds"], 1);
assert.equal(template.counters["debugHud.costThresholdMs"], 4);
assert.equal(template.counters["debugHud.throttled"], 0);
assert.equal(template.counters["debugHud.throttleEvents"], 0);
assert.equal(template.counters["debugHud.skippedVerboseLines"], 0);
assert.equal(template.counters["debugHud.fullLineCount"], 31);
assert.equal(template.counters["debugHud.renderedLineCount"], 31);
assert.equal(template.counters["debugHud.updates"], 4);
assert.equal(template.counters["debugHud.skippedFrames"], 20);
assert.equal(template.counters["debugHud.metricBuilds"], 4);
assert.equal(template.counters["debugHud.domUpdates"], 12);
assert.equal(template.counters["debugHud.changedLines"], 3);
assert.equal(template.counters["debugHud.lineCount"], 31);
assert.equal(template.counters["debugHud.maxLines"], 64);
assert.equal(template.counters["debugHud.maxLineLengthLimit"], 1024);
assert.equal(template.counters["debugHud.maxLineLength"], 640);
assert.equal(template.counters["debugHud.truncatedLines"], 0);
assert.equal(template.counters["debugHud.cappedLines"], 0);
assert.equal(template.counters["debugHud.lastUpdateTimeMs"], 0.42);
assert.equal(template.counters["chunkRetentionPressure.loadedChunks"], 24);
assert.equal(template.counters["chunkRetentionPressure.inRangeChunks"], 18);
assert.equal(template.counters["chunkRetentionPressure.visibleChunks"], 12);
assert.equal(template.counters["chunkRetentionPressure.drawnChunks"], 10);
assert.equal(template.counters["chunkRetentionPressure.retainedChunks"], 6);
assert.equal(template.counters["chunkRetentionPressure.estimatedRetainedChunks"], 6);
assert.equal(template.counters["chunkRetentionPressure.expectedHardScopeChunks"], 18);
assert.equal(template.counters["chunkRetentionPressure.loadedHardScopeChunks"], 18);
assert.equal(template.counters["chunkRetentionPressure.missingHardScopeChunks"], 0);
assert.equal(template.counters["chunkRetentionPressure.preloadChunks"], 4);
assert.equal(template.counters["chunkRetentionPressure.exactRetainedChunks"], 6);
assert.equal(template.counters["chunkRetentionPressure.inactiveLoadedChunks"], 0);
assert.equal(template.counters["chunkRetentionPressure.loadedToInRangeRatio"], 24 / 18);
assert.equal(template.counters["chunkRetentionPressure.retainedToInRangeRatio"], 6 / 18);
assert.equal(template.counters["chunkRetentionPressure.estimatedLoadedToInRangeRatio"], 24 / 18);
assert.equal(template.counters["chunkRetentionPressure.estimatedRetainedToInRangeRatio"], 6 / 18);
assert.equal(template.counters["chunkRetentionPressure.exactRetainedToInRangeRatio"], 6 / 18);
assert.equal(template.counters["chunkRetentionPressure.retainedTargetMin"], 12);
assert.equal(template.counters["chunkRetentionPressure.retainedTargetMultiplier"], 1);
assert.equal(template.counters["chunkRetentionPressure.retainedPresetTarget"], 18);
assert.equal(template.counters["chunkRetentionPressure.retainedCountCap"], 192);
assert.equal(template.counters["chunkRetentionPressure.retainedMemoryCap"], 384);
assert.equal(template.counters["chunkRetentionPressure.retainedMemoryCapBytes"], 100_663_296);
assert.equal(template.counters["chunkRetentionPressure.retainedMemoryTargetBytes"], 4_718_592);
assert.equal(template.counters["chunkRetentionPressure.retainedEstimatedBytes"], 1_572_864);
assert.equal(template.counters["chunkRetentionPressure.retainedTarget"], 18);
assert.equal(template.counters["chunkRetentionPressure.retainedOverTarget"], 0);
assert.equal(template.counters["chunkRetentionPressure.estimatedRetainedOverTarget"], 0);
assert.equal(template.counters["chunkRetentionPressure.exactRetainedOverTarget"], 0);
assert.equal(template.counters["chunkRetentionPressure.retainedMemoryOverTargetBytes"], 0);
assert.equal(template.counters["chunkRetentionPressure.pressureStateCode"], 0);
assert.equal(template.counters["chunkRetentionPressure.exactPressureStateCode"], 0);
assert.equal(template.counters["chunkRetentionPressure.unloadQueuedChunks"], 1);
assert.equal(template.counters["chunkRetentionPressure.protectedChunks"], 2);
assert.equal(template.counters["chunkRetentionPressure.retainedProtectedChunks"], 1);
assert.equal(template.counters["chunkRetentionPressure.retainedEvictionProtectedChunks"], 1);
assert.equal(template.counters["chunkLifecycle.unload.retainedEvictionBlockedReasonCode"], 0);
assert.equal(template.counters["chunkLifecycle.unload.retainedEvictionBlockedCount"], 0);
assert.equal(template.counters["chunkRetentionPressure.retainedEvictionBlockedReasonCode"], 0);
assert.equal(template.counters["chunkRetentionPressure.retainedEvictionBlockedCount"], 0);
assert.equal(template.counters["chunkRetentionPressure.protectedUnsavedDirtyChunks"], 1);
assert.equal(template.counters["chunkRetentionPressure.protectedRequiredVisibleChunks"], 1);
assert.equal(template.counters["chunkRetentionPressure.retainedBlockedUnsavedDirtyChunks"], 1);
assert.equal(template.counters["chunkRetentionPressure.retentionBlockerCode"], 0);
assert.equal(template.counters["chunkRetentionPressure.retentionBlockerCount"], 0);
assert.equal(template.counters["storage.chunkLoadQueued"], 2);
assert.equal(template.counters["storage.chunkLoadInFlight"], 1);
assert.equal(template.counters["storage.chunkLoadRecords"], 6);
assert.equal(template.counters["storage.chunkLoadStarts"], 1);
assert.equal(template.counters["storage.chunkLoadReadStarts"], 5);
assert.equal(template.counters["storage.chunkLoadLastReadStartedAtMs"], 100);
assert.equal(template.counters["storage.chunkLoadFailures"], 1);
assert.equal(template.counters["storage.chunkLoadLargestReadMs"], 1.5);
assert.equal(template.counters["storage.chunkLoadLastAsyncWaitMs"], 1.5);
assert.equal(template.counters["storage.chunkLoadLargestAsyncWaitMs"], 2.5);
assert.equal(template.counters["storage.chunkLoadLastSyncReadMs"], 0.05);
assert.equal(template.counters["storage.chunkLoadLargestSyncReadMs"], 0.25);
assert.equal(template.counters["storage.chunkLoadApplyQueued"], 2);
assert.equal(template.counters["storage.chunkLoadApplies"], 1);
assert.equal(template.counters["storage.chunkLoadAppliedRecords"], 6);
assert.equal(template.counters["storage.chunkLoadLargestDeserializeMs"], 0.7);
assert.equal(template.counters["storage.saveLargestSerializationMs"], 4.5);
assert.equal(template.counters["storage.saveLastMetadataReadStartedAtMs"], 95);
assert.equal(template.counters["storage.saveLastMetadataReadAsyncWaitMs"], 0.6);
assert.equal(template.counters["storage.saveLargestMetadataReadAsyncWaitMs"], 0.9);
assert.equal(template.counters["storage.saveLargestMetadataReadSyncMs"], 0.1);
assert.equal(template.counters["storage.saveLastSerializedBytes"], 8192);
assert.equal(template.counters["storage.saveLargestSerializedBytes"], 16384);
assert.equal(template.counters["storage.saveLargestSerializationStepMs"], 1.25);
assert.equal(template.counters["storage.saveInFlightWrites"], 3);
assert.equal(template.counters["storage.saveWriteRetries"], 1);
assert.equal(template.counters["storage.saveAcknowledgedRecords"], 9);
assert.equal(template.counters["storage.saveLastAcknowledgedRecords"], 4);
assert.equal(template.counters["storage.saveLastWriteStartedAtMs"], 110);
assert.equal(template.counters["storage.saveLargestWriteMs"], 3.2);
assert.equal(template.counters["storage.saveLastAsyncWriteMs"], 3.2);
assert.equal(template.counters["storage.saveLargestAsyncWriteMs"], 4.2);
assert.equal(template.counters["storage.saveLastSyncWriteMs"], 0);
assert.equal(template.counters["storage.saveLargestSyncWriteMs"], 1.1);
assert.equal(template.counters["storage.worldListRecords"], 3);
assert.equal(template.counters["storage.worldListLastReadStartedAtMs"], 90);
assert.equal(template.counters["storage.worldListLastReadMs"], 0.4);
assert.equal(template.counters["storage.worldListLargestReadMs"], 0.9);
assert.equal(template.counters["storage.worldListLastAsyncWaitMs"], 0.4);
assert.equal(template.counters["storage.worldListLargestAsyncWaitMs"], 0.6);
assert.equal(template.counters["storage.worldListLastSyncReadMs"], 0);
assert.equal(template.counters["storage.worldListLargestSyncReadMs"], 0.2);
assert.equal(template.counters["storage.lastSyncStorageStepMs"], 0.4);
assert.equal(template.counters["storage.largestSyncStorageStepMs"], 1.75);
assert.equal(template.counters["storage.frameSyncStorageStepMs"], 1.75);
assert.equal(template.counters["storage.frameSyncStorageSteps"], 3);
assert.equal(template.counters["storage.lastAsyncStorageWaitMs"], 3.2);
assert.equal(template.counters["storage.largestAsyncStorageWaitMs"], 4.2);
assert.equal(template.counters["storage.localJsonLargestParseMs"], 0.6);
assert.equal(template.counters["render.renderDistanceChunks"], 18);
assert.equal(template.counters["render.renderDistanceScopeHash"], 1234);
assert.equal(template.counters["render.renderDistanceScopePlayerChunkX"], 0);
assert.equal(template.counters["render.renderDistanceScopePlayerChunkZ"], 0);
assert.equal(template.counters["render.renderDistanceScopeChunkRadius"], 5);
assert.equal(template.counters["render.renderDistanceSections"], 24);
assert.equal(template.counters["render.renderDistanceAllocatedSections"], 30);
assert.equal(template.counters["render.renderDistanceEmptySections"], 6);
assert.equal(template.counters["render.renderDistanceRenderableSections"], 24);
assert.equal(template.counters["render.renderableSectionCacheHits"], 14);
assert.equal(template.counters["render.renderableSectionCacheRefreshes"], 4);
assert.equal(template.counters["render.renderableSectionCacheDirtyRefreshes"], 4);
assert.equal(template.counters["render.renderableSectionCacheSkippedEmptyChunks"], 2);
assert.equal(template.counters["render.renderableEmptyChunkSkips"], 2);
assert.equal(template.counters["render.renderableSectionMaskTests"], 24);
assert.equal(template.counters["render.renderableSectionScansAvoided"], 26);
assert.equal(template.counters["render.allocatedSectionScansAvoided"], 26);
assert.equal(template.counters["render.skippedUnallocatedSections"], 258);
assert.equal(template.counters["render.skippedEmptySections"], 264);
assert.equal(template.counters["render.retainedChunks"], 6);
assert.equal(template.counters["render.renderScopeCacheHit"], 1);
assert.equal(template.counters["render.renderScopeCacheHits"], 7);
assert.equal(template.counters["render.renderScopeCacheMisses"], 2);
assert.equal(template.counters["render.renderScopeScannedChunks"], 0);
assert.equal(template.counters["render.renderScopeTimeMs"], 0.5);
assert.equal(template.counters["render.frustumTimeMs"], 0.35);
assert.equal(template.counters["render.preloadTraversalSkips"], 2);
assert.equal(template.counters["render.retainedTraversalSkips"], 1);
assert.equal(template.counters["render.nonHardScopeTraversalAttempts"], 3);
assert.equal(template.counters["render.renderSortItems"], 2);
assert.equal(template.counters["render.transparentSortItems"], 2);
assert.equal(template.counters["render.meshPriorityItems"], 6);
assert.equal(template.counters["render.meshPrioritySelected"], 3);
assert.equal(template.counters["render.meshPriorityTimeMs"], 0.04);
assert.equal(template.counters["priority.priorityCacheHits"], 8);
assert.equal(template.counters["priority.priorityCacheMisses"], 1);
assert.equal(template.counters["chunk.drawableTerrain"], 4);
assert.equal(template.counters["chunk.countOnlyRenderState"], 1);
assert.equal(template.counters["chunk.hardScope"], 9);
assert.equal(template.counters["chunk.hardScopeLoaded"], 8);
assert.equal(template.counters["chunk.immediateFovScope"], 3);
assert.equal(template.counters["chunk.preloadScope"], 6);
assert.equal(template.counters["streaming.hardScope.drawableTerrainChunks"], 4);
assert.equal(template.counters["streaming.hardScope.countOnlyRenderStateChunks"], 1);
assert.equal(template.counters["streaming.hardScope.rendererScopeChunks"], 8);
assert.equal(template.counters["streaming.hardScope.hardScopeLoadedHash"], 1234);
assert.equal(template.counters["streaming.hardScope.rendererScopeHash"], 1234);
assert.equal(template.counters["streaming.hardScope.rendererHardScopeMismatch"], 0);
assert.equal(template.counters["streaming.hardScope.rendererHardScopeCountMismatch"], 0);
assert.equal(template.counters["streaming.hardScope.rendererHardScopeSignatureMismatch"], 0);
assert.equal(template.counters["streaming.hardScope.immediateFov.total"], 3);
assert.equal(template.counters["streaming.hardScope.immediateFov.chunks"], 3);
assert.equal(template.counters["streaming.hardScope.immediateFov.storageMissing"], 1);
assert.equal(template.counters["streaming.hardScope.immediateFov.generationMissing"], 1);
assert.equal(template.counters["streaming.hardScope.immediateFov.decorationMissing"], 0);
assert.equal(template.counters["streaming.hardScope.immediateFov.lightingMissing"], 1);
assert.equal(template.counters["streaming.hardScope.immediateFov.meshMissing"], 1);
assert.equal(template.counters["streaming.hardScope.immediateFov.drawableTerrainChunks"], 1);
assert.equal(template.counters["streaming.hardScope.immediateFov.latency.pending.drawable"], 2);
assert.equal(template.counters["streaming.hardScope.immediateFov.latency.oldestPendingFrames.drawable"], 9);
assert.equal(template.counters["streaming.hardScope.immediateFov.latency.lastLatencyFrames.drawable"], 6);
assert.equal(template.counters["streaming.hardScope.immediateFov.latency.maxLatencyFrames.drawable"], 12);
assert.equal(template.counters["streaming.hardScope.general.total"], 4);
assert.equal(template.counters["streaming.hardScope.general.chunks"], 6);
assert.equal(template.counters["streaming.hardScope.general.storageMissing"], 1);
assert.equal(template.counters["streaming.hardScope.general.generationMissing"], 2);
assert.equal(template.counters["streaming.hardScope.general.decorationMissing"], 0);
assert.equal(template.counters["streaming.hardScope.general.lightingMissing"], 0);
assert.equal(template.counters["streaming.hardScope.general.meshMissing"], 0);
assert.equal(template.counters["streaming.hardScope.general.drawableTerrainChunks"], 3);
assert.equal(template.counters["streaming.hardScope.general.countOnlyRenderStateChunks"], 0);
assert.equal(template.counters["chunk.immediateFovDrawableLatencyFrames"], 9);
assert.equal(template.counters["chunk.centerViewBlockedStageCode"], 4);
assert.equal(template.counters["chunk.throttleReasonCode"], 8);
assert.equal(template.counters["render.entitiesRendered"], 3);
assert.equal(template.counters["render.entitiesSkippedTerrainNotDrawable"], 1);
assert.equal(template.counters["render.entitiesSkippedPreloadChunk"], 2);
assert.equal(template.counters["render.entitiesSkippedRetainedChunk"], 1);
assert.equal(template.counters["render.entityRenderDistance"], 2);
assert.equal(template.counters["render.entityRenderTimeMs"], 0.35);
assert.equal(template.counters["render.entityInstancedBatches"], 1);
assert.equal(template.counters["render.entityInstancedInstances"], 3);
assert.equal(template.counters["render.entityInstancedUploadBytes"], 120);
assert.equal(template.counters["render.entityInstancedUploadTimeMs"], 0.04);
assert.equal(template.counters["render.entityFallbackDrawCalls"], 0);
assert.equal(template.counters["render.entityFallbackUploadBytes"], 0);
assert.equal(template.counters["render.entityFallbackUploadTimeMs"], 0);
assert.equal(template.counters["render.canvasPixels"], 921600);
assert.equal(template.counters["visual.unavailableSettings"], 1);
assert.equal(template.counters["visual.requestedUnavailableSettings"], 0);
assert.equal(template.counters["visual.particlesSupported"], 0);
assert.equal(template.counters["entities.skippedPreloadChunk"], 2);
assert.equal(template.counters["entities.skippedRetainedChunk"], 1);
assert.equal(template.counters["simulation.skippedRetainedChunks"], 3);
assert.equal(template.counters["simulation.retainedTickedChunks"], 2);
assert.equal(template.counters["visual.terrainQualityTier"], 0);
assert.equal(template.counters["visual.decorationCandidateStep"], 2);
assert.equal(template.counters["visual.entityDistance"], 2);
assert.equal(template.counters["sectionAllocation.skippedEmpty"], 12);
assert.equal(template.counters["sectionAllocation.skippedEmptyPayloads"], 2);
assert.equal(template.counters["storage.requiredChunkLoadQueued"], 1);
assert.equal(template.counters["storage.requiredChunkLoadInFlight"], 1);
assert.equal(template.counters["storage.preloadChunkLoadQueued"], 4);
assert.equal(template.counters["storage.preloadChunkLoadInFlight"], 1);
assert.equal(template.counters["storage.storageBlockedGeneration"], 2);
assert.equal(template.counters["storage.chunkLoadLateSkips"], 2);
assert.equal(template.counters["storage.chunkLoadLastLateSkips"], 1);
assert.equal(template.counters["generationWorker.inFlight"], 3);
assert.equal(template.counters["generationWorker.workerCount"], 2);
assert.equal(template.counters["generationWorker.busyWorkers"], 1);
assert.equal(template.counters["generationWorker.cacheEvictions"], 3);
assert.equal(template.counters["generationWorker.shutdownReleases"], 1);
assert.equal(template.counters["generationWorker.cacheEntries"], 2);
assert.equal(template.counters["generationWorker.cachePressure"], 0.5);
assert.equal(template.counters["generationWorker.staleResults"], 4);
assert.equal(template.counters["generationWorker.unavailableAttempts"], 1);
assert.equal(template.counters["generationWorker.mainThreadTimeMs"], 0.2);
assert.equal(template.counters["generationWorker.workerExecutionTimeMs"], 1.1);
assert.equal(template.counters["generationWorker.transferredBytes"], 24576);
assert.equal(template.counters["generationWorker.returnedBytes"], 24576);
assert.equal(template.counters["generationWorker.clonedBytes"], 384);
assert.equal(template.counters["generationWorker.discardedStaleBytes"], 8192);
assert.equal(template.counters["work.generationStarted"], 1);
assert.equal(template.counters["work.decorationProcessed"], 1);
assert.equal(template.counters["work.lightingProcessed"], 4);
assert.equal(template.counters["work.meshBuilds"], 2);
assert.equal(template.counters["work.meshUploadSections"], 2);
assert.equal(template.counters["work.saveSerializedRecords"], 4);
assert.equal(template.counters["work.storageLoadStarted"], 1);
assert.equal(template.counters["work.storageLoadApplied"], 1);
assert.equal(template.counters["work.unloadProcessed"], 1);
assert.equal(template.counters["render.meshUploadSections"], 2);
assert.equal(template.counters["render.meshUploadQueue"], 3);
assert.equal(template.counters["render.meshUploadRepairQueue"], 1);
assert.equal(template.counters["render.meshUploadImmediateFovQueue"], 1);
assert.equal(template.counters["render.meshUploadRequiredVisibleQueue"], 1);
assert.equal(template.counters["render.meshBuiltButNotUploaded"], 3);
assert.equal(template.counters["render.requiredUploadQueued"], 2);
assert.equal(template.counters["render.immediateFovUploadQueued"], 1);
assert.equal(template.counters["render.meshUploadBackgroundQueue"], 2);
assert.equal(template.counters["render.meshUploadPreloadQueue"], 1);
assert.equal(template.counters["render.meshUploadQueuedBytes"], 12288);
assert.equal(template.counters["render.meshUploadRepairQueuedBytes"], 4096);
assert.equal(template.counters["render.meshUploadImmediateFovQueuedBytes"], 4096);
assert.equal(template.counters["render.meshUploadRequiredVisibleQueuedBytes"], 4096);
assert.equal(template.counters["render.meshUploadBackgroundQueuedBytes"], 8192);
assert.equal(template.counters["render.meshUploadPreloadQueuedBytes"], 2048);
assert.equal(template.counters["render.meshUploadImmediateFovSections"], 1);
assert.equal(template.counters["render.meshUploadRequiredVisibleSections"], 1);
assert.equal(template.counters["render.meshUploadPreloadSections"], 0);
assert.equal(template.counters["render.meshUploadPreloadRequiredVisibleSections"], 1);
assert.equal(template.counters["render.meshUploadBytes"], 8192);
assert.equal(template.counters["render.meshUploadBytesPerSecond"], 16384);
assert.equal(template.counters["render.meshUploadLargestBytes"], 4096);
assert.equal(template.counters["render.meshUploadTimeMs"], 0.8);
assert.equal(template.counters["render.drawableTransitionFrame"], 42);
assert.equal(template.counters["render.drawableTransitions"], 1);
assert.equal(template.counters["render.meshUploadPrioritySlotReserved"], 1);
assert.equal(template.counters["render.gpuTerrainBufferBytes"], 65536);
assert.equal(template.counters["render.gpuTerrainBufferHardBytes"], 40960);
assert.equal(template.counters["render.gpuTerrainBufferPreloadBytes"], 8192);
assert.equal(template.counters["render.gpuTerrainBufferRetainedBytes"], 12288);
assert.equal(template.counters["render.gpuTerrainBufferInactiveBytes"], 2048);
assert.equal(template.counters["render.gpuTerrainBufferUnknownBytes"], 2048);
assert.equal(template.counters["render.gpuTerrainBufferReleasedBytes"], 8192);
assert.equal(template.counters["render.gpuTerrainBufferReleasedBytesTotal"], 32768);
assert.equal(template.counters["render.gpuTerrainBufferReleaseQueuedBytes"], 8192);
assert.equal(template.counters["render.gpuTerrainBufferReleaseQueuedBytesTotal"], 32768);
assert.equal(template.counters["render.gpuTerrainBufferReleaseRetainedEvictionBytes"], 8192);
assert.equal(template.counters["render.gpuTerrainBufferOrphanedBytes"], 2048);
assert.equal(template.counters["render.gpuTerrainBufferOrphanedChunks"], 1);
assert.equal(template.counters["render.gpuTerrainBufferStaleBytes"], 1024);
assert.equal(template.counters["render.gpuTerrainBufferStaleChunks"], 1);
assert.equal(template.counters["render.gpuTextureBytes"], 16384);
assert.equal(template.counters["render.atlasCount"], 1);
assert.equal(template.counters["render.atlasBuildCount"], 1);
assert.equal(template.counters["render.atlasRebuildCount"], 0);
assert.equal(template.counters["render.atlasBuildTimeMs"], 1.25);
assert.equal(template.counters["render.textureUploadEvents"], 1);
assert.equal(template.counters["render.textureUploadBytes"], 16384);
assert.equal(template.counters["render.textureUploadTimeMs"], 0.75);
assert.equal(template.counters["render.textureUploadLargestBytes"], 16384);
assert.equal(template.counters["render.textureStorageAllocations"], 1);
assert.equal(template.counters["render.textureImageAllocations"], 0);
assert.equal(template.counters["render.textureSubImageUploads"], 1);
assert.equal(template.counters["render.gpuRenderTargetBytes"], 7372800);
assert.equal(template.counters["render.gpuTotalBytes"], 7455488);
assert.equal(template.counters["render.shaderProgramSwitches"], 3);
assert.equal(template.counters["render.textureSwitches"], 1);
assert.equal(template.counters["render.blendStateChanges"], 2);
assert.equal(template.counters["render.depthMaskChanges"], 2);
assert.equal(template.counters["render.materialBatchCount"], 4);
assert.equal(template.counters["render.occlusionRequested"], 1);
assert.equal(template.counters["render.occlusionActive"], 1);
assert.equal(template.counters["render.occlusionDecisionReasonCode"], 1);
assert.equal(template.counters["render.occlusionSampleFrame"], 0);
assert.equal(template.counters["render.occlusionMeasuringFrame"], 0);
assert.equal(template.counters["render.occlusionNormalActiveFrame"], 1);
assert.equal(template.counters["render.occlusionCullingEnabled"], 1);
assert.equal(template.counters["render.occlusionCulledSections"], 4);
assert.equal(template.counters["render.occlusionVisitedSections"], 18);
assert.equal(template.counters["render.occlusionTimeMs"], 0.08);
assert.equal(template.counters["render.occlusionAverageTimeMs"], 0.08);
assert.equal(template.counters["render.occlusionAverageCulledSections"], 4);
assert.equal(template.counters["render.occlusionAverageDrawnSections"], 16);
assert.equal(template.counters["render.occlusionAverageVisibleSections"], 20);
assert.equal(template.counters["render.occlusionAverageFrameTimeImpactMs"], 0.67);
assert.equal(template.counters["render.occlusionCulledSectionRatio"], 0.2);
assert.equal(template.counters["render.occlusionCostRatio"], 0.005);
assert.equal(template.counters["render.occlusionMinCulledSectionRatio"], 0.25);
assert.equal(template.counters["render.occlusionMaxTimeMs"], 0.75);
assert.equal(template.counters["render.occlusionHardMaxTimeMs"], 1.5);
assert.equal(template.counters["render.occlusionSampleCount"], 8);
assert.equal(template.counters["render.terrainVertices"], 12000);
assert.equal(template.counters["render.terrainNaiveVertices"], 20000);
assert.equal(template.counters["render.terrainOpaqueDrawCalls"], 3);
assert.equal(template.counters["render.terrainTransparentDrawCalls"], 1);
assert.equal(template.counters["render.terrainOpaqueVertices"], 9000);
assert.equal(template.counters["render.terrainTransparentVertices"], 3000);
assert.equal(template.counters["render.terrainOpaqueNaiveVertices"], 15000);
assert.equal(template.counters["render.terrainTransparentNaiveVertices"], 5000);
assert.equal(template.counters["render.terrainOpaqueTimeMs"], 0.4);
assert.equal(template.counters["render.terrainTransparentTimeMs"], 0.2);
assert.equal(template.counters["render.terrainOpaqueMaterialBatches"], 1);
assert.equal(template.counters["render.terrainTransparentMaterialBatches"], 1);
assert.equal(template.counters["render.terrainOpaqueShaderProgramSwitches"], 1);
assert.equal(template.counters["render.terrainTransparentShaderProgramSwitches"], 0);
assert.equal(template.counters["render.terrainOpaqueTextureSwitches"], 1);
assert.equal(template.counters["render.terrainTransparentTextureSwitches"], 0);
assert.equal(template.counters["render.terrainOpaqueBlendStateChanges"], 0);
assert.equal(template.counters["render.terrainTransparentBlendStateChanges"], 2);
assert.equal(template.counters["render.terrainOpaqueDepthMaskChanges"], 0);
assert.equal(template.counters["render.terrainTransparentDepthMaskChanges"], 2);
assert.equal(template.counters["render.webglContextLossCount"], 1);
assert.equal(template.counters["render.webglContextRestoreAttempts"], 1);
assert.equal(template.counters["render.webglContextRestoreCount"], 1);
assert.equal(template.counters["render.webglContextRestoreFailures"], 0);
assert.equal(template.counters["render.webglContextRestoreTimeMs"], 12.34);
assert.equal(template.counters["render.webglContextLastRestorePrograms"], 3);
assert.equal(template.counters["render.webglContextLastRestoreDynamicBuffers"], 4);
assert.equal(template.counters["render.webglContextLastRestoreTextures"], 1);
assert.equal(template.counters["render.webglContextLastRestoreAtlases"], 1);
assert.equal(template.counters["render.webglContextLastRestoreTerrainBuffers"], 2);
assert.equal(template.counters["render.webglContextLastRestoreTerrainBytes"], 8192);
assert.equal(template.counters["render.webglContextLastRestoreVaos"], 5);
assert.equal(template.counters["render.webglContextLastRestoreRenderTargets"], 1);
assert.equal(template.counters["render.webglContextVersion"], 2);
assert.equal(template.counters["render.webgl2Enabled"], 1);
assert.equal(template.counters["render.webglFallbackActive"], 0);
assert.equal(template.counters["render.webglUniformUpdates"], 10);
assert.equal(template.counters["render.webglUniformUpdateTimeMs"], 0.12);
assert.equal(template.counters["render.webglVertexArrayObjectSupported"], 1);
assert.equal(template.counters["render.webglVertexArrayObjectUsed"], 1);
assert.equal(template.counters["render.webglVertexArrayObjects"], 12);
assert.equal(template.counters["render.webglVertexArrayObjectBinds"], 8);
assert.equal(template.counters["render.webglImmutableTextureStorageUsed"], 1);
assert.equal(template.counters["render.webglInstancingSupported"], 1);
assert.equal(template.counters["render.webglInstancedDrawCalls"], 1);
assert.equal(template.counters["render.webglUniformBufferObjectSupported"], 1);
assert.equal(template.counters["render.webglSamplerObjectSupported"], 1);
assert.equal(template.counters["render.webglTextureArraySupported"], 1);
assert.equal(template.counters["render.webglFramebufferInvalidationSupported"], 1);
assert.equal(template.counters["render.webglSyncObjectSupported"], 1);
assert.equal(template.counters["render.webglQueryObjectSupported"], 1);
assert.equal(template.counters["render.webglTimerQuerySupported"], 1);
assert.equal(template.counters["render.contextAntialias"], 0);
assert.equal(template.counters["render.contextDepth"], 1);
assert.equal(template.counters["render.contextPowerPreferenceHighPerformance"], 1);
assert.equal(template.counters["render.meshWorkerCount"], 2);
assert.equal(template.counters["render.meshWorkerBusyWorkers"], 1);
assert.equal(template.counters["render.meshWorkerCachePressure"], 0);
assert.equal(template.counters["render.meshWorkerCacheEvictions"], 0);
assert.equal(template.counters["render.meshWorkerShutdownReleases"], 1);
assert.equal(template.counters["render.meshWorkerStaleResults"], 5);
assert.equal(template.counters["render.meshStaleRequeueNeeded"], 2);
assert.equal(template.counters["render.meshWorkerStaleCurrentJobResults"], 2);
assert.equal(template.counters["render.meshWorkerStaleOlderJobResults"], 3);
assert.equal(template.counters["render.meshWorkerBlockedReasonCode"], 4);
assert.equal(template.counters["render.meshPreloadBuildPaused"], 0);
assert.equal(template.counters["render.meshPreloadBuildPausedReasonCode"], 0);
assert.equal(template.counters["render.meshWorkerCreationFailures"], 1);
assert.equal(template.counters["render.meshWorkerRequiredVisibleFallbackRuns"], 2);
assert.equal(template.counters["render.meshWorkerRequiredVisibleFallbackSections"], 2);
assert.equal(template.counters["render.meshWorkerRecoveryAttempts"], 4);
assert.equal(template.counters["render.meshWorkerRecoverySuccesses"], 1);
assert.equal(template.counters["render.meshPrepTimeMs"], 0.7);
assert.equal(template.counters["render.submissionTimeMs"], 0.6);
assert.equal(template.counters["render.renderSubmissionTimeMs"], 0.6);
assert.equal(template.counters["render.meshWorkerExecutionTimeMs"], 1.2);
assert.equal(template.counters["render.meshWorkerCopiedBytes"], 24576);
assert.equal(template.counters["render.meshWorkerTransferredBytes"], 32768);
assert.equal(template.counters["render.meshWorkerReturnedBytes"], 16384);
assert.equal(template.counters["render.meshWorkerClonedBytes"], 512);
assert.equal(template.counters["render.meshWorkerDiscardedStaleBytes"], 4096);
assert.equal(template.counters["capabilities.webgl2Available"], 1);
assert.equal(template.counters["capabilities.offscreenCanvasAvailable"], 1);
assert.equal(template.counters["capabilities.webgpuAvailable"], 0);
assert.equal(template.counters["capabilities.timerQueriesSupported"], 1);
assert.equal(template.counters["capabilities.uniformBufferObjectsSupported"], 1);
assert.equal(template.counters["capabilities.samplerObjectsSupported"], 1);
assert.equal(template.counters["capabilities.textureArraysSupported"], 1);
assert.equal(template.counters["capabilities.syncObjectsSupported"], 1);
assert.equal(template.counters["capabilities.queryObjectsSupported"], 1);
assert.equal(typeof template.counters["render.drawCalls"], "number");

const extracted = extractPerformanceCounters({
  fps: 58,
  render: {
    drawCalls: 12,
    cloudsEnabled: true,
    pixelRatio: 1,
    canvasPixels: 100,
  },
});
assert.equal(extracted.fps, 58);
assert.equal(extracted["render.drawCalls"], 12);
assert.equal(extracted["render.cloudsEnabled"], 1);
assert.equal(extracted["render.pixelRatio"], 1);
assert.equal(extracted["render.canvasPixels"], 100);

const averaged = averagePerformanceSamples([
  {
    fps: 60,
    frameTimeMs: 16,
    frameBudgetMs: 16.67,
    overBudgetFrames: 2,
    render: {
      drawCalls: 10,
      canvasPixels: 100,
      cloudsEnabled: true,
      cloudDrawCalls: 1,
      cloudVertices: 54,
    },
  },
  {
    fps: 30,
    frameTimeMs: 32,
    frameBudgetMs: 16.67,
    overBudgetFrames: 5,
    render: {
      drawCalls: 20,
      canvasPixels: 200,
      cloudsEnabled: false,
      cloudDrawCalls: 0,
      cloudVertices: 0,
    },
  },
]);
assert.equal(averaged.fps, 45);
assert.equal(averaged.frameTimeMs, 24);
assert.equal(averaged["render.drawCalls"], 15);
assert.equal(averaged["render.canvasPixels"], 150);
assert.equal(averaged["render.cloudsEnabled"], 0.5);
assert.equal(averaged["render.cloudDrawCalls"], 0.5);
assert.equal(averaged["render.cloudVertices"], 27);

const sampleSummary = summarizePerformanceSamples([
  { frameTimeMs: 12, frameBudgetMs: 16, overBudgetFrames: 4 },
  { frameTimeMs: 18, frameBudgetMs: 16, overBudgetFrames: 5 },
  { frameTimeMs: 24, frameBudgetMs: 16, overBudgetFrames: 7 },
]);
assert.equal(sampleSummary.count, 3);
assert.equal(sampleSummary.averageFrameTimeMs, 18);
assert.equal(sampleSummary.worstFrameTimeMs, 24);
assert.equal(sampleSummary.overBudgetSampleCount, 2);
assert.equal(sampleSummary.overBudgetFrameDelta, 3);

const summary = summarizePerformanceCapture(template);
assert.equal(summary.length, PERFORMANCE_COUNTERS.length);
assert.equal(summary.find((row) => row.path === "fps").value, 60);

const bottleneck = identifyPerformanceBottleneck({
  frameTimeMs: 20,
  updateTimeMs: 4,
  renderTimeMs: 9,
  timing: {
    renderSubmissionMs: 9,
  },
  "render.meshUploadTimeMs": 3,
  "debugHud.lastUpdateTimeMs": 0.5,
});
assert.equal(bottleneck.id, "render-submission");
assert.equal(identifyPerformanceBottleneck({}).id, "unknown");

const low = createPerformanceCaptureTemplate({
  preset: "low",
  counters: {
    "render.renderDistanceChunks": 13,
    "render.renderDistanceSections": 80,
    "render.canvasPixels": 500000,
    "render.terrainDrawCalls": 20,
    "render.terrainVertices": 9000,
    "render.vertices": 10000,
    "render.cloudsEnabled": 0,
    "render.fogEnabled": 0,
    "render.fancyLeavesEnabled": 0,
    "render.smoothLightingEnabled": 0,
    "visual.cloudsActive": 0,
    "visual.fogActive": 0,
    "visual.fancyLeavesActive": 0,
    "visual.smoothLightingActive": 0,
    "visual.terrainQualityRequestedTier": 0,
    "render.cloudDrawCalls": 0,
    "render.cloudVertices": 0,
	    "render.meshQueue": 1,
	    "render.meshUploadQueue": 0,
	    "render.meshUploadBytes": 4096,
	    "scheduledBlockTicks.activeDue": 1,
    "blockEntities.activeChunks": 4,
    "entities.active": 8,
  },
});
const balanced = createPerformanceCaptureTemplate({
  preset: "balanced",
  counters: {
    "render.renderDistanceChunks": 49,
    "render.renderDistanceSections": 320,
    "render.canvasPixels": 1200000,
    "render.terrainDrawCalls": 40,
    "render.terrainVertices": 18000,
    "render.vertices": 20000,
    "render.cloudsEnabled": 1,
    "render.fogEnabled": 1,
    "render.fancyLeavesEnabled": 1,
    "render.smoothLightingEnabled": 1,
    "visual.cloudsActive": 1,
    "visual.fogActive": 1,
    "visual.fancyLeavesActive": 1,
    "visual.smoothLightingActive": 1,
    "visual.terrainQualityRequestedTier": 1,
    "render.cloudDrawCalls": 1,
    "render.cloudVertices": 54,
	    "render.meshQueue": 3,
	    "render.meshUploadQueue": 1,
	    "render.meshUploadBytes": 8192,
	    "scheduledBlockTicks.activeDue": 2,
    "blockEntities.activeChunks": 9,
    "entities.active": 15,
  },
});
const results = comparePerformanceCaptures({ low, balanced });
assert.equal(results.length, PERFORMANCE_PRESET_COMPARISONS.length);
assert.equal(results.every((result) => result.passed), true);

assert.deepEqual(
  PERFORMANCE_PRESET_ACCEPTANCE_GROUPS.map((group) => group.id),
  ["scope", "pixel-cost", "cost-reduction"],
);
const acceptance = evaluatePresetAcceptance({ low, balanced });
assert.equal(acceptance.passed, true);
assert.equal(acceptance.groups.length, PERFORMANCE_PRESET_ACCEPTANCE_GROUPS.length);
assert.equal(acceptance.groups.find((group) => group.id === "scope").passed, true);
assert.equal(acceptance.groups.find((group) => group.id === "pixel-cost").passed, true);
assert.equal(acceptance.groups.find((group) => group.id === "cost-reduction").passed, true);
assert.equal(acceptance.highBudgetChecked, false);
assert.equal(acceptance.highBudgetPassed, true);
assert.equal(PERFORMANCE_HIGH_BUDGET_GUARDS.length > 0, true);

const unavailableVisualsLow = createPerformanceCaptureTemplate({
  preset: "low",
  counters: {
    ...low.counters,
    "render.cloudsEnabled": 0,
    "render.fogEnabled": 0,
    "render.fancyLeavesEnabled": 0,
    "render.smoothLightingEnabled": 0,
    "visual.cloudsActive": 0,
    "visual.fogActive": 0,
    "visual.fancyLeavesActive": 0,
    "visual.smoothLightingActive": 0,
    "render.cloudDrawCalls": 0,
    "render.cloudVertices": 0,
  },
});
const unavailableVisualsBalanced = createPerformanceCaptureTemplate({
  preset: "balanced",
  counters: {
    ...balanced.counters,
    "render.cloudsEnabled": 0,
    "render.fogEnabled": 0,
    "render.fancyLeavesEnabled": 0,
    "render.smoothLightingEnabled": 0,
    "visual.cloudsActive": 0,
    "visual.fogActive": 0,
    "visual.fancyLeavesActive": 0,
    "visual.smoothLightingActive": 0,
    "render.cloudDrawCalls": 0,
    "render.cloudVertices": 0,
  },
});
const unavailableVisualsAcceptance = evaluatePresetAcceptance({
  low: unavailableVisualsLow,
  balanced: unavailableVisualsBalanced,
});
assert.equal(unavailableVisualsAcceptance.directionPassed, false);
assert.equal(unavailableVisualsAcceptance.passed, true);

const weakPressureLow = createPerformanceCaptureTemplate({
  preset: "low",
  counters: {
    ...low.counters,
    "timing.generationMs": balanced.counters["timing.generationMs"],
    "generationWorker.workerExecutionTimeMs": balanced.counters["generationWorker.workerExecutionTimeMs"],
    "generationWorker.mainThreadTimeMs": balanced.counters["generationWorker.mainThreadTimeMs"],
    "render.visibleSections": balanced.counters["render.visibleSections"],
    "render.drawnSections": balanced.counters["render.drawnSections"],
    "render.terrainDrawCalls": balanced.counters["render.terrainDrawCalls"],
    "render.terrainVertices": balanced.counters["render.terrainVertices"],
    "render.vertices": balanced.counters["render.vertices"],
    "render.drawCalls": balanced.counters["render.drawCalls"],
    "render.meshQueue": balanced.counters["render.meshQueue"],
    "render.meshUploadQueue": balanced.counters["render.meshUploadQueue"],
    "render.meshUploadSections": balanced.counters["render.meshUploadSections"],
    "render.meshUploadBytes": balanced.counters["render.meshUploadBytes"],
    "generationWorker.queued": balanced.counters["generationWorker.queued"],
    "generationWorker.inFlight": balanced.counters["generationWorker.inFlight"],
    "generationWorker.busyWorkers": balanced.counters["generationWorker.busyWorkers"],
    "render.meshWorkerInFlight": balanced.counters["render.meshWorkerInFlight"],
    "render.meshWorkerBusyWorkers": balanced.counters["render.meshWorkerBusyWorkers"],
    "blockEntities.activeChunks": balanced.counters["blockEntities.activeChunks"],
    "entities.active": balanced.counters["entities.active"],
    "scheduledBlockTicks.activeDue": balanced.counters["scheduledBlockTicks.activeDue"],
    "storage.saveLastSerializedBytes": balanced.counters["storage.saveLastSerializedBytes"],
    "storage.saveLargestSerializationStepMs": balanced.counters["storage.saveLargestSerializationStepMs"],
    "render.cloudsEnabled": balanced.counters["render.cloudsEnabled"],
    "render.fogEnabled": balanced.counters["render.fogEnabled"],
    "render.fancyLeavesEnabled": balanced.counters["render.fancyLeavesEnabled"],
    "render.smoothLightingEnabled": balanced.counters["render.smoothLightingEnabled"],
    "visual.cloudsActive": balanced.counters["visual.cloudsActive"],
    "visual.fogActive": balanced.counters["visual.fogActive"],
    "visual.fancyLeavesActive": balanced.counters["visual.fancyLeavesActive"],
    "visual.smoothLightingActive": balanced.counters["visual.smoothLightingActive"],
    "visual.terrainQualityRequestedTier": balanced.counters["visual.terrainQualityRequestedTier"],
  },
});
const weakAcceptance = evaluatePresetAcceptance({ low: weakPressureLow, balanced });
assert.equal(weakAcceptance.directionPassed, false);
assert.equal(weakAcceptance.passed, false);
assert.equal(weakAcceptance.groups.find((group) => group.id === "scope").passed, true);
assert.equal(weakAcceptance.groups.find((group) => group.id === "pixel-cost").passed, true);
assert.equal(weakAcceptance.groups.find((group) => group.id === "cost-reduction").passed, false);

const visualOnlyLow = createPerformanceCaptureTemplate({
  preset: "low",
  counters: {
    ...weakPressureLow.counters,
    "visual.cloudsActive": 0,
    "visual.fogActive": 0,
    "visual.fancyLeavesActive": 0,
    "visual.smoothLightingActive": 0,
  },
});
const visualOnlyAcceptance = evaluatePresetAcceptance({ low: visualOnlyLow, balanced });
assert.equal(visualOnlyAcceptance.passed, true);
assert.equal(visualOnlyAcceptance.groups.find((group) => group.id === "cost-reduction").passed, true);

const high = createPerformanceCaptureTemplate({
  preset: "high",
  counters: {
    "scheduler.budgets.generation": 4,
    "scheduler.budgets.meshBuild": 5,
    "scheduler.budgets.meshUpload": 4,
    "scheduler.budgets.load": 3,
    "scheduler.budgets.save": 128,
    "work.generationStarted": 3,
    "work.meshBuilds": 4,
    "work.meshUploadSections": 3,
    "work.storageLoadStarted": 2,
    "work.saveSerializedRecords": 64,
    "generationWorker.workerCount": 3,
    "generationWorker.maxWorkers": 3,
    "generationWorker.busyWorkers": 2,
    "render.meshWorkerCount": 3,
    "render.meshWorkerMaxWorkers": 3,
    "render.meshWorkerBusyWorkers": 2,
  },
});
const fullAcceptance = evaluatePresetAcceptance({ low, balanced, high, requireHigh: true });
assert.equal(fullAcceptance.passed, true);
assert.equal(fullAcceptance.highBudgetChecked, true);
assert.equal(fullAcceptance.highBudgetPassed, true);
assert.equal(fullAcceptance.highBudgetResults.length, PERFORMANCE_HIGH_BUDGET_GUARDS.length);

const highZeroLimits = createPerformanceCaptureTemplate({
  preset: "high",
  counters: {
    "scheduler.budgets.generation": 0,
    "scheduler.budgets.meshBuild": 0,
    "scheduler.budgets.meshUpload": 0,
    "scheduler.budgets.load": 0,
    "scheduler.budgets.save": 0,
    "work.generationStarted": 0,
    "work.meshBuilds": 0,
    "work.meshUploadSections": 0,
    "work.storageLoadStarted": 0,
    "work.saveSerializedRecords": 0,
    "generationWorker.workerCount": 0,
    "generationWorker.maxWorkers": 0,
    "generationWorker.busyWorkers": 0,
    "render.meshWorkerCount": 0,
    "render.meshWorkerMaxWorkers": 0,
    "render.meshWorkerBusyWorkers": 0,
  },
});
const zeroBudgetAcceptance = evaluatePresetAcceptance({ low, balanced, high: highZeroLimits, requireHigh: true });
assert.equal(zeroBudgetAcceptance.passed, true);
assert.equal(zeroBudgetAcceptance.highBudgetPassed, true);

const highZeroBudgetBypass = createPerformanceCaptureTemplate({
  preset: "high",
  counters: {
    ...highZeroLimits.counters,
    "work.generationStarted": 1,
  },
});
const zeroBudgetBypassAcceptance = evaluatePresetAcceptance({ low, balanced, high: highZeroBudgetBypass, requireHigh: true });
assert.equal(zeroBudgetBypassAcceptance.passed, false);
assert.ok(zeroBudgetBypassAcceptance.highBudgetResults.some((result) => result.id === "generation-starts" && !result.passed));

const highBypass = createPerformanceCaptureTemplate({
  preset: "high",
  counters: {
    ...high.counters,
    "work.meshUploadSections": 99,
  },
});
const highBypassAcceptance = evaluatePresetAcceptance({ low, balanced, high: highBypass, requireHigh: true });
assert.equal(highBypassAcceptance.passed, false);
assert.equal(highBypassAcceptance.highBudgetPassed, false);
assert.ok(highBypassAcceptance.highBudgetResults.some((result) => result.id === "mesh-upload-sections" && !result.passed));

const missingHighAcceptance = evaluatePresetAcceptance({ low, balanced, requireHigh: true });
assert.equal(missingHighAcceptance.passed, false);
assert.ok(missingHighAcceptance.issues.some((issue) => issue.includes("high capture")));

const wrongPresetAcceptance = evaluatePresetAcceptance({ low: balanced, balanced: low });
assert.equal(wrongPresetAcceptance.passed, false);
assert.ok(wrongPresetAcceptance.issues.length > 0);

const wrongSceneAcceptance = evaluatePresetAcceptance({ low: { ...low, sceneId: "ad-hoc-scene" }, balanced });
assert.equal(wrongSceneAcceptance.passed, false);
assert.ok(wrongSceneAcceptance.issues.some((issue) => issue.includes("sceneId")));

const missingSceneMetadataAcceptance = evaluatePresetAcceptance({
  low: { ...low, scene: undefined },
  balanced,
});
assert.equal(missingSceneMetadataAcceptance.passed, false);
assert.ok(missingSceneMetadataAcceptance.issues.some((issue) => issue.includes("scene metadata")));

const wrongSceneSeedAcceptance = evaluatePresetAcceptance({
  low: { ...low, scene: { ...low.scene, seed: PERFORMANCE_SCENE.seed + 1 } },
  balanced,
});
assert.equal(wrongSceneSeedAcceptance.passed, false);
assert.ok(wrongSceneSeedAcceptance.issues.some((issue) => issue.includes("seed")));

const wrongCaptureWindowAcceptance = evaluatePresetAcceptance({
  low,
  balanced: { ...balanced, scene: { ...balanced.scene, captureSeconds: PERFORMANCE_SCENE.captureSeconds + 5 } },
});
assert.equal(wrongCaptureWindowAcceptance.passed, false);
assert.ok(wrongCaptureWindowAcceptance.issues.some((issue) => issue.includes("captureSeconds")));

const wrongStartAcceptance = evaluatePresetAcceptance({
  low: {
    ...low,
    scene: {
      ...low.scene,
      start: { ...low.scene.start, position: [0, 64, 0] },
    },
  },
  balanced,
});
assert.equal(wrongStartAcceptance.passed, false);
assert.ok(wrongStartAcceptance.issues.some((issue) => issue.includes("start position")));

const failed = comparePerformanceCaptures({
  low: createPerformanceCaptureTemplate({
    preset: "low",
    counters: {
      "render.renderDistanceChunks": 60,
    },
  }),
  balanced: createPerformanceCaptureTemplate({
    preset: "balanced",
    counters: {
      "render.renderDistanceChunks": 49,
    },
  }),
  comparisons: [
    {
      path: "render.renderDistanceChunks",
      description: "Low should reduce in-range chunks.",
      expected: "lower",
    },
  ],
});
assert.equal(failed[0].passed, false);
assert.equal(failed[0].delta, 11);

const retentionFixture = JSON.parse(
  readFileSync(new URL("./performanceRetentionPressureSample.json", import.meta.url), "utf8"),
);
const retentionTrend = summarizeRetentionPressureSamples(retentionFixture.samples);
assert.equal(retentionTrend.sampleCount, 12);
assert.ok(retentionTrend.loadedDelta >= PERFORMANCE_RETENTION_PRESSURE_SIGNATURE.minLoadedTrendIncrease);
assert.equal(retentionTrend.renderCountsStable, true);
assert.equal(retentionTrend.retainedAboveTarget, true);

const retentionEvaluation = evaluateRetentionPressureFailureSignature(retentionFixture);
assert.equal(retentionEvaluation.passed, true);
assert.equal(retentionEvaluation.missingCounters.length, 0);
assert.equal(retentionEvaluation.metrics.loadedChunks, 177);
assert.equal(retentionEvaluation.metrics.inRangeChunks, 13);
assert.equal(retentionEvaluation.metrics.retainedOverTarget, 154);
assert.ok(retentionEvaluation.metrics.renderTimeShare < PERFORMANCE_RETENTION_PRESSURE_SIGNATURE.maxRenderTimeShare);
assert.equal(retentionEvaluation.metrics.unloadRemoved, 0);
assert.equal(retentionEvaluation.metrics.saveQueue, 362);

const noTrendEvaluation = evaluateRetentionPressureFailureSignature({
  counters: retentionFixture.counters,
});
assert.equal(noTrendEvaluation.passed, false);
assert.ok(noTrendEvaluation.issues.some((issue) => issue.includes("Retention trend needs at least")));

const retentionTemplate = createRetentionPressureBaselineCaptureTemplate({
  preset: "medium",
  counters: retentionFixture.counters,
  environment: retentionFixture.environment,
  sampleSummary: summarizePerformanceSamples(retentionFixture.samples),
});
assert.equal(retentionTemplate.sceneId, PERFORMANCE_RETENTION_PRESSURE_SCENE.id);
assert.equal(retentionTemplate.scene.seed, PERFORMANCE_RETENTION_PRESSURE_SCENE.seed);
assert.equal(retentionTemplate.scene.route.length, PERFORMANCE_RETENTION_PRESSURE_SCENE.route.length);
assert.equal(retentionTemplate.counters["debugHud.visible"], 1);
assert.equal(retentionTemplate.counters["work.unloadRemoved"], 0);
assert.equal(retentionTemplate.counters["chunkLifecycle.queues.saving"], 362);

const hiddenRetentionTemplate = createRetentionPressureBaselineCaptureTemplate();
assert.equal(hiddenRetentionTemplate.counters["debugHud.visible"], 0);
assert.equal(hiddenRetentionTemplate.scene.captureSeconds, PERFORMANCE_RETENTION_PRESSURE_SCENE.captureSeconds);

const checklist = formatPerformanceChecklist();
assert.match(checklist, /Terrain Streaming Baseline V2/);
assert.match(checklist, /Retention Pressure Recovery Baseline V1/);
assert.match(checklist, /retention-pressure-recovery/);
assert.match(checklist, /Seed: 24681357/);
assert.match(checklist, /Baseline scenarios/);
assert.match(checklist, /movement-streaming/);
assert.match(checklist, /autosave-storage/);
assert.match(checklist, /Required capture metadata/);
assert.match(checklist, /worldgen version/);
assert.match(checklist, /render\.canvasPixels/);
assert.match(checklist, /frameTimeWorstMs/);
assert.match(checklist, /overBudgetFrameDelta/);
assert.match(checklist, /timing\.generationMs/);
assert.match(checklist, /timing\.renderScopeMs/);
assert.match(checklist, /capabilities\.webgpuAvailable/);
assert.match(checklist, /render\.webglTimerQuerySupported/);
assert.match(checklist, /render\.cloudsEnabled/);
assert.match(checklist, /render\.fancyLeavesEnabled/);
assert.match(checklist, /Low vs Balanced expectations/);
assert.match(checklist, /Preset acceptance groups/);
assert.match(checklist, /cost-reduction/);
assert.match(checklist, /render\.meshUploadBytes/);
assert.match(checklist, /High budget guards/);
assert.match(checklist, /Preset regression check/);
assert.match(checklist, /terrain, render, worker, upload, simulation, save, or visual/);
assert.match(checklist, /work\.meshUploadSections <= scheduler\.budgets\.meshUpload/);
assert.match(checklist, /Canvas pixel stability and visual cost gates/);
assert.match(checklist, /visual\.requestedUnavailableSettings/);
assert.match(checklist, /render\.canvasBackingWidth/);
assert.match(checklist, /Debug HUD on\/off check/);
assert.match(checklist, /debugHudVisible:false/);
assert.match(checklist, /debugHud\.lastUpdateTimeMs/);
assert.match(checklist, /debugHud\.maxLineLength/);
assert.match(checklist, /debugHud\.cappedLines/);
assert.match(checklist, /Storage and asset loading check/);
assert.match(checklist, /storage\.largestSyncStorageStepMs/);
assert.match(checklist, /Queue budget and worker failure check/);
assert.match(checklist, /work\.generationStarted/);
assert.match(checklist, /generationWorker\.unavailableAttempts/);
assert.match(checklist, /Dynamic chunk work scheduling check/);
assert.match(checklist, /scheduler\.tierIndex/);
assert.match(checklist, /scheduler\.budgets/);
assert.match(checklist, /Render-distance scope cache check/);
assert.match(checklist, /render\.renderScopeCacheHit/);
assert.match(checklist, /render\.retainedChunks/);
assert.match(checklist, /Render sorting and priority-list check/);
assert.match(checklist, /render\.renderSortItems/);
assert.match(checklist, /priority\.priorityCacheHits/);
assert.match(checklist, /Performance-sensitive review guardrails/);
assert.match(checklist, /Full-world scans/);
assert.match(checklist, /Worker message cloning/);
assert.match(checklist, /Review checklist entry/);
assert.match(checklist, /Optional Wasm candidate check/);
assert.match(checklist, /wasm-candidate-benchmarks\.mjs run/);
assert.match(checklist, /per-block, per-voxel, per-face, per-node, per-light-node, and per-vertex/);
assert.match(checklist, /initial and maximum Wasm memory pages/);
assert.match(checklist, /Optional SharedArrayBuffer feasibility check/);
assert.match(checklist, /shared-memory-check\.mjs from-capture/);
assert.match(checklist, /cross-origin isolation/);
assert.match(checklist, /Optional OffscreenCanvas feasibility check/);
assert.match(checklist, /offscreen-canvas-check\.mjs from-capture/);
assert.match(checklist, /render\.meshUploadTimeMs/);
assert.match(checklist, /Optional WebGL 2 advanced feature check/);
assert.match(checklist, /webgl2-advanced-feature-check\.mjs from-capture/);
assert.match(checklist, /render\.webglUniformUpdateTimeMs/);
assert.match(checklist, /Optional WebGPU feasibility check/);
assert.match(checklist, /webgpu-feasibility-check\.mjs from-capture/);
assert.match(checklist, /device-loss handling/);
assert.match(checklist, /per-frame CPU readback/);
assert.match(checklist, /Optional section occlusion check/);
assert.match(checklist, /open outdoor, enclosed cave\/interior, cluttered forest\/village-like, and chunk-boundary movement baselines/);
assert.match(checklist, /render\.occlusionTimeMs/);
assert.match(checklist, /render\.frustumTimeMs/);
assert.match(checklist, /render\.occlusionCulledSections/);
assert.match(checklist, /missing visible terrain is a failure/);

console.log("performance check tests ok");
