import assert from "node:assert/strict";
import { Hud } from "../src/ui/hud.js";
import { BlockId } from "../src/world/blocks.js";

class TestClassList {
  constructor() {
    this.values = new Set();
  }

  toggle(className, force) {
    const enabled = force ?? !this.values.has(className);
    if (enabled) {
      this.values.add(className);
    } else {
      this.values.delete(className);
    }
    return enabled;
  }

  contains(className) {
    return this.values.has(className);
  }
}

class TestElement {
  constructor() {
    this.attributes = new Map();
    this.children = [];
    this.classList = new TestClassList();
    this.style = {};
    this._textContent = "";
  }

  get textContent() {
    return this._textContent + this.children.map((child) => child.textContent ?? String(child)).join("");
  }

  set textContent(value) {
    this._textContent = String(value);
    this.children = [];
  }

  append(...children) {
    this._textContent = "";
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this._textContent = "";
    this.children = [...children];
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
}

class TestDocument {
  constructor() {
    this.elements = new Map();
  }

  getElementById(id) {
    if (!this.elements.has(id)) {
      this.elements.set(id, new TestElement());
    }
    return this.elements.get(id);
  }

  createElement() {
    return new TestElement();
  }
}

function createDebug(overrides = {}) {
  return {
    fps: 60,
    frameTimeMs: 16.67,
    frameBudgetMs: 16,
    updateTimeMs: 2.5,
    renderTimeMs: 5.1,
    overBudgetFrames: 2,
    debugHud: {
      visible: true,
      updateIntervalSeconds: 0.25,
      maxLines: 64,
      maxLineLengthLimit: 1024,
      updates: 1,
      skippedFrames: 2,
      metricBuilds: 1,
      domUpdates: 36,
      changedLines: 36,
      lineCount: 36,
      maxLineLength: 640,
      truncatedLines: 0,
      cappedLines: 0,
      lastUpdateTimeMs: 0.5,
      totalUpdateTimeMs: 0.5,
    },
    simulationSteps: 1,
    ticksPerSecond: 20,
    tick: 42,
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
      debugHudMs: 0.5,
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
      uniformBufferObjectsSupported: 1,
      samplerObjectsSupported: 1,
      textureArraysSupported: 1,
      syncObjectsSupported: 1,
      queryObjectsSupported: 1,
    },
    totalChunks: 24,
    chunkRetentionPressure: {
      loadedChunks: 24,
      inRangeChunks: 18,
      visibleChunks: 12,
      drawnChunks: 10,
      retainedChunks: 6,
      estimatedRetainedChunks: 6,
      expectedHardScopeChunks: 9,
      loadedHardScopeChunks: 8,
      missingHardScopeChunks: 1,
      preloadChunks: 6,
      exactRetainedChunks: 6,
      inactiveLoadedChunks: 4,
      loadedToInRangeRatio: 24 / 18,
      retainedToInRangeRatio: 6 / 18,
      estimatedLoadedToInRangeRatio: 24 / 18,
      estimatedRetainedToInRangeRatio: 6 / 18,
      exactRetainedToInRangeRatio: 6 / 18,
      preset: "low",
      retainedTargetMin: 8,
      retainedTargetMultiplier: 0.75,
      retainedPresetTarget: 14,
      retainedCountCap: 192,
      retainedMemoryCap: 384,
      retainedTarget: 14,
      retainedOverTarget: 0,
      estimatedRetainedOverTarget: 0,
      exactRetainedOverTarget: 0,
      pressureState: "normal",
      pressureStateCode: 0,
      exactPressureState: "normal",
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
      retainedEvictionBlockedReason: "none",
      retainedEvictionBlockedReasonCode: 0,
      retainedEvictionBlockedCount: 0,
      retentionPressureSource: "normal",
      retentionBlocker: "none",
      retentionBlockerCode: 0,
      retentionBlockerCount: 0,
    },
    totalSections: 36,
    emptySections: 6,
    sectionAllocation: {
      possible: 384,
      loaded: 36,
      empty: 6,
      skippedEmpty: 348,
      allocatedBytes: 221184,
      allocations: 42,
      prunes: 6,
      skippedEmptyPayloads: 3,
    },
    chunkLoadQueue: 3,
    render: {
      renderDistanceChunks: 18,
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
      preloadTraversalSkips: 2,
      retainedTraversalSkips: 1,
      nonHardScopeTraversalAttempts: 3,
      retainedChunks: 6,
      visibleChunks: 12,
      visibleSections: 20,
      skippedEmptySections: 264,
      skippedUnallocatedSections: 258,
      drawnChunks: 10,
      drawnSections: 16,
      culledChunks: 6,
      culledSections: 4,
      occlusionRequested: 1,
      occlusionActive: 1,
      occlusionDecisionReason: "requested",
      occlusionDecisionReasonCode: 1,
      occlusionSampleMode: "active",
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
      occlusionSampleNextFrames: 0,
      occlusionSkipSamplingFrames: 0,
      meshQueue: 4,
      meshRequiredVisibleQueued: 5,
      meshLightDirtyBlockedSections: 2,
      meshLightPropagationPendingSections: 1,
      meshLightSettledSections: 0,
      meshLightDiagnosticsFresh: 1,
      meshLightDiagnosticsSkippedFrames: 3,
      meshLightDiagnosticsSampleMs: 0.12,
      meshLightDiagnosticsFrame: 42,
      meshLightDiagnosticsCached: 0,
      lightHandoffChunksConsidered: 3,
      lightHandoffChunksSkippedClean: 1,
      lightHandoffSectionsScanned: 2,
      lightHandoffDiagnosticSamples: 1,
      meshUploadQueue: 1,
      meshUploadRequiredVisibleQueue: 1,
      meshUploadPreloadQueue: 2,
      meshBuiltButNotUploaded: 1,
      requiredUploadQueued: 1,
      immediateFovUploadQueued: 0,
      meshUploadQueuedBytes: 12288,
      meshUploadSections: 2,
      meshUploadBytes: 8192,
      meshUploadBytesPerSecond: 16384,
      meshUploadLargestBytes: 4096,
      meshUploadTimeMs: 0.8,
      drawableTransitionFrame: 42,
      renderScopeTimeMs: 0.5,
      frustumTimeMs: 0.35,
      occlusionTimeMs: 0.08,
      renderScopeCacheHit: 1,
      renderScopeCacheHits: 7,
      renderScopeCacheMisses: 2,
      renderScopeScannedChunks: 0,
      renderSortItems: 2,
      renderSortTimeMs: 0.05,
      transparentSortItems: 2,
      transparentSortTimeMs: 0.05,
      meshPriorityItems: 6,
      meshPrioritySelected: 2,
      meshPriorityTimeMs: 0.04,
      renderSubmissionTimeMs: 0.6,
      submissionTimeMs: 0.6,
      meshPrepTimeMs: 0.7,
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
      gpuTerrainBufferReleaseQueuedChunks: 1,
      gpuTerrainBufferReleaseQueuedChunksTotal: 4,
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
      gpuTotalTargetBytes: 10000000,
      shaderProgramSwitches: 3,
      textureSwitches: 1,
      blendStateChanges: 2,
      depthMaskChanges: 2,
      materialBatchCount: 4,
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
      webglFallbackReason: "none",
      webglDisabledCapabilitySummary: "none",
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
      contextAntialias: 0,
      contextAlpha: 0,
      contextDepth: 1,
      contextStencil: 0,
      contextPreserveDrawingBuffer: 0,
      contextPowerPreference: "high-performance",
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
      meshWorkerStaleCurrentJobResults: 2,
      meshWorkerStaleOlderJobResults: 3,
      meshStaleRequeueNeeded: 2,
      meshWorkerBlockedReason: "worker-saturated",
      meshWorkerBlockedReasonCode: 4,
      meshPreloadBuildPaused: 0,
      meshPreloadBuildPausedReason: "none",
      meshPreloadBuildPausedReasonCode: 0,
      meshWorkerFailures: 1,
      meshWorkerUnavailableAttempts: 8,
      meshWorkerFallbackRuns: 3,
      meshWorkerExecutionTimeMs: 1.2,
      meshWorkerLargestExecutionTimeMs: 1.8,
      meshWorkerCopiedBytes: 24576,
      meshWorkerTransferredBytes: 32768,
      meshWorkerReturnedBytes: 16384,
      meshWorkerClonedBytes: 512,
      meshWorkerDiscardedStaleBytes: 4096,
      meshBuilds: 2,
      naiveVertices: 20000,
      terrainVertices: 12000,
      terrainNaiveVertices: 20000,
      vertices: 12345,
      drawCalls: 6,
      terrainDrawCalls: 4,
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
      entityModelDrawCalls: 4,
      entityModelParts: 4,
      entityModelUploadBytes: 432,
      entityModelUploadTimeMs: 0.05,
      entityFallbackDrawCalls: 0,
      entityFallbackUploadBytes: 0,
      pixelRatio: 1,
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
      unavailableList: "particles",
      cloudsSupported: 1,
      cloudsRequested: 1,
      cloudsActive: 1,
      fogSupported: 1,
      fogRequested: 0,
      fogActive: 0,
      fancyLeavesSupported: 1,
      fancyLeavesRequested: 0,
      fancyLeavesActive: 0,
      smoothLightingSupported: 1,
      smoothLightingRequested: 1,
      smoothLightingActive: 1,
      particlesSupported: 0,
      particlesRequested: 0,
      particlesActive: 0,
      sectionOcclusionSupported: 1,
      sectionOcclusionRequested: 1,
      sectionOcclusionActive: 1,
      terrainQuality: "low",
      terrainQualityRequested: "low",
      terrainQualityTier: 0,
      terrainQualityRequestedTier: 0,
      decorationCandidateStep: 2,
      entityDistanceSupported: 1,
      entityDistance: 2,
    },
    graphics: {
      preset: "low",
      renderDistance: 2,
      simulationDistance: 2,
      generationBudget: 1,
      decorationBudget: 1,
      lightingBudget: 4,
      meshBuildBudget: 2,
      meshUploadBudget: 1,
      saveBudget: 8,
      workerCount: 2,
      frameRateCap: 30,
      sectionOcclusion: true,
      pixelRatioCap: 1,
    },
    priority: {
      distanceSortItems: 0,
      distanceSortTimeMs: 0,
      prioritySortItems: 0,
      prioritySortTimeMs: 0,
      priorityCacheHits: 8,
      priorityCacheMisses: 1,
    },
    streaming: {
      hardScope: {
        storageMissing: 2,
        storageQueued: 1,
        storageInFlight: 1,
        storageBlockedGeneration: 2,
        generationMissing: 3,
        decorationMissing: 1,
        lightingMissing: 4,
        meshMissing: 5,
        uploadQueuedSections: 1,
        countOnlyRenderStateChunks: 1,
        drawableTerrainChunks: 4,
        hardScopeChunks: 9,
        rendererHardScopeMismatch: 2,
        general: {
          chunks: 6,
          storageMissing: 1,
          generationMissing: 2,
          decorationMissing: 1,
          lightingMissing: 3,
          meshMissing: 4,
          countOnlyRenderStateChunks: 0,
          drawableTerrainChunks: 3,
          total: 11,
        },
        immediateFov: {
          chunks: 3,
          storageMissing: 1,
          generationMissing: 1,
          decorationMissing: 0,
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
      preload: {
        storage: 6,
        storageInFlight: 1,
        generation: 2,
      },
      scope: {
        expectedHardScopeChunks: 9,
        loadedHardScopeChunks: 8,
        missingHardScopeChunks: 1,
        hardChunks: 8,
        preloadChunks: 6,
        retainedChunks: 6,
        inactiveChunks: 4,
        preloadTraversalSkips: 2,
        retainedTraversalSkips: 1,
        nonHardTraversalAttempts: 3,
        preloadRequiredUploadSections: 0,
        retainedTickedChunks: 0,
        retainedUnexpectedLightRuns: 0,
        retainedTraversalWarning: 1,
        preloadRequiredUploadWarning: 0,
        retainedTickOrLightWarning: 0,
        warningCount: 1,
        warnings: ["retained chunks reached render traversal"],
      },
      pipeline: {
        blocker: "storage",
        stage: "storage",
        label: "storage",
        blockerCode: 1,
        reason: "Required-visible chunks are waiting for chunk-section storage readiness.",
        backlog: 7,
        evidence: {
          meshRequiredVisibleQueued: 5,
          meshUploadRequiredVisibleQueue: 1,
          meshLightDirtyBlockedSections: 2,
          meshWorkerBusyWorkers: 1,
          meshWorkerCount: 2,
          meshWorkerInFlight: 2,
          meshWorkerUnavailableAttempts: 8,
          countOnlyRenderStateChunks: 1,
          drawableTerrainChunks: 4,
          hardScopeChunks: 9,
          rendererHardScopeMismatch: 2,
        },
      },
      zeroBudgetBlockers: {
        storage: 1,
        generation: 1,
        decoration: 0,
        lighting: 0,
        meshBuild: 1,
        meshUpload: 0,
      },
    },
    chunk: {
      centerViewBlockedStage: "lighting",
      centerViewBlockedStageCode: 4,
      centerViewChunkX: 2,
      centerViewChunkZ: 0,
      immediateFovDrawableLatencyFrames: 9,
      throttleReason: "preload",
      throttleReasonCode: 8,
    },
    chunkLifecycle: {
      queues: {
        generation: 7,
        generationInFlight: 3,
        decoration: 2,
        decorationInFlight: 0,
        lighting: 1,
        lightingInFlight: 0,
        meshing: 4,
        meshingInFlight: 2,
        saving: 2,
        savingInFlight: 1,
        unloading: 1,
        unloadingInFlight: 0,
      },
      states: {
        requested: 7,
        generated: 0,
        decorated: 2,
        lit: 3,
        meshed: 4,
        active: 5,
        unloading: 0,
      },
      dirtySections: {
        render: 3,
        light: 2,
        save: 1,
        simulation: 0,
      },
      dirtyReasons: {
        block: 2,
        neighborY: 1,
      },
      save: {
        batches: 3,
        completedBatches: 2,
        queue: 2,
        inFlightRecords: 1,
        dirtyRecords: 3,
        dirtyChunks: 2,
        oldestQueuedAgeMs: 1250,
        oldestDirtyAgeMs: 2500,
        oldestInFlightAgeMs: 750,
        serializedRecords: 4,
        serializedBytes: 8192,
        largestSerializationStepMs: 1.25,
        savedRecords: 9,
        acknowledgedRecords: 9,
        retries: 1,
        staleRecords: 1,
        failedRecords: 1,
        retainedCleanupPriorityChunks: 1,
        retainedCleanupPriorityRecords: 1,
        retainedCleanupSerializedRecords: 1,
        retainedCleanupAcknowledgedRecords: 1,
        retainedCleanupAcknowledgedChunks: 1,
        retainedCleanupEvictableChunks: 1,
      },
      processed: {
        generationProcessed: 1,
        decorationProcessed: 1,
        lightingProcessed: 4,
        unloadProcessed: 1,
      },
      unload: {
        queue: 1,
        marked: 0,
        removed: 0,
        entitiesRemoved: 3,
        entitiesRemovedHardUnload: 2,
        entitiesRemovedRetainedEviction: 1,
        retainedEvictionMarked: 0,
        retainedEvictionRemoved: 0,
        retainedEvictionBlockedReason: "none",
        retainedEvictionBlockedReasonCode: 0,
        retainedEvictionBlockedCount: 0,
        retainedCleanupSavePriorityChunks: 1,
        retainedCleanupSavePriorityRecords: 1,
        protectedChunks: 2,
        retainedProtectedChunks: 1,
        retainedEvictionProtected: 1,
        protectedByReason: {
          unsavedDirty: 1,
          requiredVisible: 1,
          requiredWorker: 0,
          policy: 0,
        },
        retainedProtectedByReason: {
          unsavedDirty: 1,
          requiredVisible: 0,
          requiredWorker: 0,
          policy: 0,
        },
      },
      postTerrain: {
        decorations: {
          candidates: 1024,
          cachedCandidates: 1024,
          acceptedCandidates: 24,
          neighborWrites: 448,
          repeatedScansAvoided: 1024,
        },
        structures: {
          candidates: 2,
          cachedCandidates: 2,
          acceptedCandidates: 2,
          neighborWrites: 1,
          repeatedScansAvoided: 2,
        },
      },
    },
    storage: {
      chunkLoadQueued: 2,
      chunkLoadInFlight: 1,
      requiredChunkLoadQueued: 1,
      requiredChunkLoadInFlight: 1,
      preloadChunkLoadQueued: 6,
      preloadChunkLoadInFlight: 1,
      storageBlockedGeneration: 2,
      chunkLoadApplyQueued: 2,
      chunkLoadLoadedChunks: 8,
      chunkLoadStarts: 1,
      chunkLoadApplies: 1,
      chunkLoadFailures: 1,
      chunkLoadRequests: 12,
      chunkLoadRecords: 6,
      chunkLoadReadStarts: 5,
      chunkLoadLastReadStartedAtMs: 100,
      chunkLoadLastReadMs: 0.35,
      chunkLoadLargestReadMs: 1.5,
      chunkLoadLastAsyncWaitMs: 1.5,
      chunkLoadLargestAsyncWaitMs: 2.5,
      chunkLoadLastSyncReadMs: 0.05,
      chunkLoadLargestSyncReadMs: 0.25,
      chunkLoadLastDeserializeMs: 0.2,
      chunkLoadLargestDeserializeMs: 0.7,
      saveLastMetadataReadStartedAtMs: 95,
      saveLastMetadataReadAsyncWaitMs: 0.6,
      saveLargestMetadataReadAsyncWaitMs: 0.9,
      saveLastMetadataReadSyncMs: 0,
      saveLargestMetadataReadSyncMs: 0.1,
      saveLastSerializationMs: 2.25,
      saveLargestSerializationMs: 4.5,
      saveLastSerializedBytes: 8192,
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
      worldListLastAsyncWaitMs: 0.4,
      worldListLargestAsyncWaitMs: 0.6,
      worldListLastSyncReadMs: 0,
      worldListLargestSyncReadMs: 0.2,
      lastSyncStorageStepMs: 0.4,
      frameSyncStorageStepMs: 1.75,
      frameSyncStorageSteps: 3,
      lastAsyncStorageWaitMs: 3.2,
      largestAsyncStorageWaitMs: 4.2,
      largestSyncStorageStepMs: 1.75,
      localJsonLargestParseMs: 0.6,
    },
    generationWorker: {
      queued: 7,
      inFlight: 3,
      workerCount: 2,
      busyWorkers: 1,
      maxWorkers: 2,
      hardwareConcurrency: 4,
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
      cacheEntries: 2,
      cacheLimit: 4,
      cachePressure: 0.5,
      cacheEvictions: 3,
      shutdownReleases: 1,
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
    scheduler: {
      state: "catchup",
      tier: "catchup",
      reason: "stationary-under-budget",
      playerSpeed: 0.02,
      stationaryFrames: 30,
      underBudgetFrames: 18,
      overBudgetFrames: 0,
      recoveryMode: false,
      recoverySubsystem: "none",
      recoverySubsystemCode: 0,
      recoveryBlocker: "none",
      recoveryBlockerCode: 0,
      budgetPressureActive: false,
      budgetPressureSource: "none",
      budgetPressureSourceCode: 0,
      pressureCleanupBonus: 0,
      budgetPressure: {
        terrainGpuMemoryTargetBytes: 65536,
        terrainGpuMemoryOverTargetBytes: 0,
      },
      budgets: {
        generation: 2,
        decoration: 2,
        lighting: 6,
        meshBuild: 2,
        meshUpload: 2,
        load: 2,
        save: 12,
      },
      requiredBudgets: {
        load: 1,
        generation: 1,
        decoration: 0,
        lighting: 0,
        meshBuild: 1,
        meshUpload: 0,
      },
      preloadBudgets: {
        load: 1,
        generation: 1,
        lighting: 6,
      },
    },
    light: {
      queue: 1,
      sectionQueue: 1,
      blockQueue: 2,
      skyQueue: 3,
      boundaryQueue: 4,
      boundaryHardScopeQueue: 4,
      deferredBoundaryQueue: 6,
      inactiveBoundaryQueue: 2,
      staleBoundaryEntries: 1,
      skippedInactiveTotal: 9,
      lightSourceListSize: 5,
      processed: 6,
      processedNodes: 5,
      processedSections: 1,
      processedBlockNodes: 2,
      processedSkyNodes: 3,
      processedRequiredVisible: 1,
      processedBoundaryRequired: 4,
      processedDirtySaveConsistency: 0,
      processedPreload: 1,
      processedNonCritical: 0,
      skippedInactive: 1,
      skippedPreload: 2,
      skippedRetained: 3,
      boundaryHardScopeRuns: 4,
      localPropagationRuns: 7,
      fullRecoveryRelights: 1,
      fullRecoveryRelightReason: "test-recovery",
      dirtyChunks: 2,
      dirtySections: 3,
    },
    scheduledBlockTicks: {
      queue: 6,
      due: 2,
      activeDue: 1,
      inactiveDue: 1,
      processed: 1,
      skipped: 1,
      max: 8192,
    },
    blockEntities: {
      activeChunks: 3,
      inactiveChunks: 2,
      ticked: 4,
      updated: 1,
    },
    entities: {
      total: 8,
      active: 5,
      inactive: 3,
      chunkCells: 2,
      ticked: 4,
      removed: 2,
      skippedPreloadChunk: 2,
      skippedRetainedChunk: 1,
      droppedItemGcTotal: 6,
      droppedItemGcChecked: 3,
      droppedItemGcEligible: 2,
      droppedItemGcRemoved: 1,
      droppedItemGcSkippedByBudget: 1,
      droppedItemGcOldestAgeSeconds: 181,
      chunkUnloadRemoved: 3,
      chunkUnloadHardRemoved: 2,
      chunkUnloadRetainedRemoved: 1,
    },
    simulation: {
      skippedRetainedChunks: 3,
    },
    time: {
      ticks: 6000,
      dayFraction: 0.25,
      skyBrightness: 1,
      ambientBrightness: 0.2,
    },
    terrain: {
      height: 67,
      localSlope: 1,
      density: {
        sample: 3.25,
        depthBelowSurface: 3,
        surfaceDepth: 4,
      },
      river: {
        channelStrength: 0.12,
        valleyStrength: 0.45,
      },
      shore: {
        kind: "land",
        mask: 0.25,
      },
      mountain: {
        mask: 0,
        plateauMask: 0,
      },
      surface: {
        topBlock: {
          key: "grass_block",
        },
      },
      carver: {
        atSampleY: "none",
        caveSystemId: "0,0",
      },
    },
    player: {
      position: [1.25, 64, -8.5],
      yaw: 0,
      pitch: 0,
      facing: "South",
    },
    biome: "Plains",
    biomeId: 0,
    ...overrides,
  };
}

function updateHud(hud, debug, dt = 0) {
  hud.update({
    fps: debug.fps,
    player: {
      position: debug.player.position,
      health: 20,
      hunger: 18,
    },
    chunkCount: debug.totalChunks,
    targetId: BlockId.AIR,
    debug,
    dt,
  });
}

globalThis.document = new TestDocument();

const hud = new Hud({ debugCostThresholdMs: 1000 });
const debugOverlay = document.getElementById("debugOverlay");

hud.setDebugVisible(true);
assert.equal(debugOverlay.classList.contains("hidden"), false);
assert.equal(debugOverlay.getAttribute("aria-hidden"), "false");
assert.equal(hud.willSampleDebugOverlay(0), true);

const firstDebug = createDebug();
updateHud(hud, firstDebug, 0);
assert.equal(hud.willSampleDebugOverlay(0), false);
assert.equal(hud.willSampleDebugOverlay(0.25), true);

const firstText = debugOverlay.textContent;
assert.doesNotMatch(firstText, /\bundefined\b/);
assert.match(firstText, /^Performance sample FPS 60 \| frame 16\.67 ms\/16\.00 ms \| update 2\.50 ms \| render 5\.10 ms \| debug 0\.50 ms \| over 2/);
assert.match(firstText, /Timing work sampled gen 0\.20 ms dec 0\.30 ms light 0\.40 ms mesh prep 0\.70 ms upload 0\.80 ms storage frame-blocking 1\.75 ms save-ser 2\.25 ms storage async-latency 3\.20 ms asset 1\.25 ms/);
assert.match(firstText, /Chunk pressure sampled exact loaded 24 hard loaded\/expected 8\/9 missing 1 preload 6 retained 6\/14 inactive 4 \| estimated outside 6\/14 over 0 state normal caps preset\/count\/mem 14\/192\/384 ratios estimated 1\.33\/0\.33 exact-retained 0\.33 \| queues load 3 mesh 4 upload 1 unload 1/);
assert.match(firstText, /Recovery primary blocker none \| recovery is progressing or no recovery pressure is active \| unload removed 0 budget 0 queued 1 \| dirty save protected 1\/1 save 2\/1 \| storage frame-blocking 1\.75 ms async-latency 3\.20 ms \| gpu terrain over 0 release 8,192\/8,192 \| debug 0\.50 ms threshold 4\.00 ms \| light 0\.40 ms \| required workers mesh 5\/2 busy 1\/2 unavailable 8/);
assert.match(firstText, /Performance ratios sampled visible\/in-range 0\.67 drawn\/visible 0\.83 estimated-loaded\/in-range 1\.33 render-scope\/render 0\.10 mesh-upload\/render 0\.16/);
assert.match(firstText, /Chunk retention sampled exact retained 6 over 0 protected 1 eviction-protected 1 blocker none 0 \| unload exact queued 1 marked 0 removed 0 evict 0\/0 blocked none 0 \| estimated loaded 24 in-range 18 visible 12 drawn 10 outside 6 trend sampled loaded 0 in-range 0 visible 0 drawn 0 retained-est 0 samples 1/);
assert.doesNotMatch(firstText, /Chunk retention warning/);
assert.match(firstText, /Entity pressure total 8 active 5 inactive 3 rendered 3 skipped terrain 1 preload 2 retained 1 ticked 4 removed tick 2 sim skip retained 3 cells 2 drop gc total 6 checked 3 eligible 2 removed 1 skipped 1 oldest 181\.00s chunk unload 3 hard 2 retained 1/);
assert.match(firstText, /GPU pressure sampled total 7,455,488 target 10,000,000 over 0 \| terrain 65,536 target 65,536 over 0 \| dyn 768 tex 16,384 render-target 7,372,800 \| draws 4\/6 vertices 12,000 \| mesh upload 8,192 in 0\.80 ms \| tex upload 1\/16,384 in 0\.75 ms/);
assert.match(firstText, /Worker pressure gen 1\/2 in-flight 3 queued 7 stale 4 unavailable 1 \| mesh 1\/2 in-flight 2 queued 4 stale 5 unavailable 8/);
assert.match(firstText, /Storage pressure exact load 2\/1 required 1\/1 preload 6\/1 apply 2\/1 started 1 failures 1 blocked gen 2 \| save 2\/1 ack 4\/9 dirty chunks 2 oldest 2500\.00 ms protected dirty 1/);
assert.match(firstText, /Scheduler pressure catchup tier catchup reason stationary-under-budget throttle none preload none recovery none\/none memory none \+0 \| budgets gen 2 light 6 mesh 2 upload 2 load 2 unload 0 \| req 1\/1\/1\/0 preload 1\/1\/6/);
assert.match(firstText, /FPS 60 \| Frame 16\.67 ms \| Sim 2\.50 ms \| Render 5\.10 ms \| Over budget 2/);
assert.match(firstText, /Subsystem timing gen 0\.20 ms \| dec 0\.30 ms \| light 0\.40 ms \| scope 0\.50 ms \| frustum 0\.35 ms \| occlusion 0\.08 ms \| submit 0\.60 ms \| mesh prep 0\.70 ms \| worker gen 1\.10 ms \| worker mesh 1\.20 ms/);
assert.match(firstText, /Storage timing sampled frame-blocking sync 1\.75 ms \| apply\/deser 0\.20 ms read-sync 0\.05 ms write-sync 0\.00 ms save-ser 2\.25 ms \| async latency wait 3\.20 ms read 1\.50 ms write 3\.20 ms \| asset 1\.25 ms \| debug 0\.50 ms/);
assert.match(firstText, /storage frame-blocking 1\.75 ms async-latency 3\.20 ms/);
assert.match(firstText, /Debug HUD on \| interval 250\.00 ms \| threshold 4\.00 ms \| throttle off reason none detail full skipped groups none verbose 0 \| updates 1 \| skipped 2 \| DOM changes 36 \| changed lines 36\/36 \| capped 0 trunc 0 \| cost 0\.50 ms/);
assert.match(firstText, /Ticks 1\/frame @ 20 TPS \| Tick #42/);
assert.match(firstText, /Chunks loaded 24 \| retained 6 \| in range 18 \| visible 12 \| drawn 10 \| frustum culled 6 \| scope cache hit scanned 0 \| traversal skips preload 2 retained 1 non-hard 3 \| load queue 3 \| mesh queue 4 \| upload queue 1 \| mesh builds 2/);
assert.match(firstText, /Scope classes exact hard loaded\/expected 8\/9 missing 1 preload 6 retained 6 inactive 4 \| traversal skips preload 2 retained 1 attempts 3/);
assert.match(firstText, /Scope warning retained chunks reached render traversal/);
assert.match(firstText, /Mesh upload sections 2 \| built waiting 1 priority 1 immediate 0 required 1 preload 2 \| queued bytes 12,288 \| bytes 8,192 \| per sec 16,384 \| largest 4,096 \| time 0\.80 ms \| drawable frame 42/);
assert.match(firstText, /Priority work render sort 2 in 0\.05 ms \| transparent 2 in 0\.05 ms \| mesh candidates 6 -> 2 in 0\.04 ms \| stream offset sort 0 in 0\.00 ms cache 8\/1/);
assert.match(firstText, /Sections allocated 36\/384 \| empty allocated 6 \| skipped empty 264 \| in range alloc 30 empty 6 renderable 24 \| visible 20 \| drawn 16 \| frustum culled 4 \| occlusion on culled 4 avg 0\.08 ms\/4\.00 ratio 0\.20 cost 0\.01 \| bytes 221,184 \| alloc 42 \| pruned 6 \| skipped payloads 3/);
assert.match(firstText, /Occlusion requested on active on reason requested code 1 \| culled sections 4 \/ visible 20 chunks 2 \| cost 0\.08 ms avg 0\.08 ms \| sample next 0 mode active sample 0 measuring 0 normal 1 skipped 0/);
assert.match(firstText, /Renderable cache hit 14 refresh 4 empty 2 mask 24 scans avoided 26/);
assert.match(firstText, /Light handoff sampled fresh 1 skipped 3 cost 0\.12 ms \| frame 42 cached 0 \| considered 3 clean 1 sections 2 samples 1 \| dirty 2 pending 1 settled 0/);
assert.match(firstText, /GPU memory terrain 65,536 \| released 8,192\/32,768 \| dyn 768 \| tex 16,384 \| atlases 1 \| tex uploads 1\/16,384 largest 16,384 \| tex alloc storage 1 image 0 sub 1 \| atlas builds 1 rebuilds 0 cost 1\.25 ms \| upload cost 0\.75 ms \| fb 0 \| render-target 7,372,800 \| total 7,455,488/);
assert.match(firstText, /GPU terrain classes hard 40,960 preload 8,192 retained 12,288 inactive 2,048 unknown 2,048 \| release queued 8,192\/32,768 chunks 1\/4 \| causes demotion 0 retained-evict 8,192 hard-unload 0 close 0 stale 0 ctx 0 orphan 1\/2,048 stale-state 1\/1,024/);
assert.match(firstText, /GPU pressure sampled total 7,455,488 target 10,000,000 over 0 \| terrain 65,536 target 65,536 over 0/);
assert.match(firstText, /GPU state programs 3 \| textures 1 \| blend 2 depth 2 \| batches 4 \| terrain draws 4 \(opq 3, trn 1\) \| terrain vertices opq 9,000 trn 3,000 \| terrain batches opq 1 trn 1 \| terrain time opq 0\.40 ms trn 0\.20 ms \| terrain state opq p1\/t1\/b0\/d0 trn p0\/t0\/b2\/d2 \| ctx lost 1 \| restore 1\/1 fail 0 12\.34 ms \| rebuilt p3 d4 tex1 atlas1 terrain2\/8,192 vao5 rt1 \| attrs aa off alpha off depth on stencil off preserve off power high-performance/);
assert.match(firstText, /WebGL v2 \| WebGL2 on \| fallback off \| uniforms 10 in 0\.12 ms \| VAO on used on count 12 binds 8 \| attrib ptr 0 \| immutable tex on\/on \| instancing on draws 1 \| invalidate on calls 0 \| timer query on/);
assert.match(firstText, /WebGL2 matrix UBO on \| samplers on \| tex arrays on \| sync on \| queries on \| disabled none \| fallback none/);
assert.match(firstText, /Capabilities WebGL on \| WebGL1 fallback off \| WebGL2 on \| OffscreenCanvas on \| WebGPU off \| Wasm on \| SAB off \| Atomics on \| isolated off \| timer queries on/);
assert.match(firstText, /Dirty sections render 3 \| light 2 \| save 1 \| sim 0 \| reasons block:2,neighborY:1/);
assert.match(firstText, /Work queues gen 7\/3 req 0\/0 preload 0\/0 \| dec 2\/0 req 0 preload 0 \| light 1\/0 req 0 preload 0 \| mesh 4\/2 preload 0\/0 \| save 2\/1 \| unload 1\/0 \| sched 6 \| processed gen 1 dec 1 light 4 mesh 2 upload 2 load 1 unload 1/);
assert.match(firstText, /Render backlog required storage 2 gen 3 dec 1 light 4 mesh 5 upload 1 \| drawable 4\/9 count-only 1 scope mismatch 2 \| preload storage 6\/1 gen 2 \| zero budget storage,gen,mesh/);
assert.match(firstText, /Immediate FOV backlog chunks 3 storage 1 gen 1 dec 0 light 1 mesh 1 drawable 1\/3 \| center lighting @ 2,0 \| immediate drawable latency 9f pending 2 oldest 9f/);
assert.match(firstText, /General hard-scope backlog chunks 6 storage 1 gen 2 dec 1 light 3 mesh 4 drawable 3\/6 count-only 0 total 11/);
assert.match(firstText, /Terrain blocker storage \(storage\) \| backlog 7 \| Required-visible chunks are waiting for chunk-section storage readiness\. \| mesh required 5 upload required 1 light dirty sections 2 pending light sections 1 settled light sections 0 \| drawable 4\/9 count-only 1 scope mismatch 2 \| workers 1\/2 in-flight 2 unavailable 8/);
assert.match(firstText, /Candidate cache dec 1024 cached 1024 accepted 24 neighbor 448 avoided 1024 \| structures 2 cached 2 accepted 2 neighbor 1 avoided 2/);
assert.match(firstText, /Save batches 3 \| completed 2 \| queue 2\/1 age q\/dirty\/flight 1250\.00 ms\/2500\.00 ms\/750\.00 ms \| dirty 2 chunks 3 records blocked 1\/1 \| cleanup priority 1\/1 ser 1 ack 1\/1 evictable 1 \| last serialized 4 \(8,192 bytes\) \| largest step 1\.25 ms \| ack 4\/9 \| retries 1 \| stale 1 \| failed 1/);
assert.match(firstText, /Storage load queue 2\/1 required 1\/1 preload 6\/1 blocked gen 2 apply 2\/1 \| started 1 reads 5 @ 100\.00 ms \| loaded 8 \| requests 12 \| records 6 \| failures 1 \| read async 1\.50 ms largest 2\.50 ms sync 0\.05 ms largest 0\.25 ms legacy 0\.35 ms \| deser 0\.20 ms largest 0\.70 ms \| save ser 2\.25 ms largest 4\.50 ms \| write async 3\.20 ms sync 0\.00 ms legacy 0\.80 ms in-flight 3 retries 1 ack 9 \| list async 0\.40 ms sync 0\.00 ms records 3 \| sync frame\/max 1\.75 ms\/1\.75 ms \| parse max 0\.60 ms/);
assert.match(firstText, /Worker pool gen 1\/2 max 2 \| cache 2\/4 evict 3 release 1 \| mesh 1\/2 max 2 \| cache 0\/0 evict 0 release 1/);
assert.match(firstText, /Worker stale gen 4 \| mesh 5 current 2 older 3 requeue 2 \| blocked worker-saturated \| preload mesh active none \| failures gen 2 \| mesh 1 create 0 \| unavailable gen 1 mesh 8 \| fallback gen 6 \| mesh 3 required 0\/0 \| recovery 0\/0/);
assert.match(firstText, /Worker bytes gen transfer 24,576 \| return 24,576 \| clone 384 \| stale drop 8,192 \| mesh copy 24,576 \| transfer 32,768 \| return 16,384 \| clone 512 \| stale drop 4,096/);
assert.match(firstText, /Chunk states req 7 \| gen 0 \| dec 2 \| lit 3 \| mesh 4 \| active 5 \| unload 0/);
assert.match(firstText, /Scheduler catchup tier catchup reason stationary-under-budget throttle none preload none recovery none\/none memory none \+0 \| speed 0\.02 \| stationary 30 under 18 over 0 \| budgets gen 2 dec 2 light 6 build 2 upload 2 load 2 save 12 unload 0 \| req load\/gen\/dec\/light\/build\/upload 1\/1\/0\/0\/1\/0 \| preload load\/gen\/light 1\/1\/6/);
assert.match(firstText, /Graphics low \| render 2 \| sim 2 \| budgets gen 1 dec 1 light 4 build 2 upload 1 save 8 \| workers 2 \| fps cap 30 \| occlusion requested on active on reason requested mode active \| pixel cap 1 \| pixel ratio 1\.00 \| canvas 1280x720 -> 1280x720 \| pixels 921,600/);
assert.match(firstText, /Visual clouds on \(1 draws, 54 verts\) \| weather off \(0 draws, 0 verts\) \| fog off \| fancy leaves off \| smooth light on \| particles unavailable \| terrain low step 2 \| entity dist 2 \| unavailable particles/);
assert.match(firstText, /Light queue 1 \| sections 1 \| block 2 \| sky 3 \| boundary 4 hard 4 deferred 6 inactive 2 stale 1 \| sources 5 \| processed 6 nodes 5 \(sec 1, block 2, sky 3\) \| lane req 1 boundary 4 dirty-save 0 preload 1 noncrit 0 \| skipped inactive 1\/9 preload 2 retained 3 \| boundary hard 4 \| local runs 7 \| full relights 1 \(test-recovery\) \| dirty chunks 2 \| dirty sections 3/);
assert.match(firstText, /World time 6000 ticks \| day 25% \| sky 1\.00 \| ambient 0\.20/);
assert.match(firstText, /Scheduled ticks queue 6 \| due 2 \| active due 1 \| inactive due 1 \| processed 1 \| skipped 1/);
assert.match(firstText, /Block entities active chunks 3 \| inactive chunks 2 \| ticked 4 \| updated 1/);
assert.match(firstText, /Entities total 8 \| active 5 \| inactive 3 \| rendered 3 @ 2 chunks \| skipped terrain 1 preload 2 retained 1 \| model parts 4 draws 4 upload 432 \| instanced 3\/1 upload 120 in 0\.04 ms \| fallback draws 0 upload 0 \| time 0\.35 ms \| cells 2 \| ticked 4 removed tick 2 \| sim skipped retained 3 \| drop gc total 6 checked 3 eligible 2 removed 1 skipped 1 oldest 181\.00s \| chunk unload 3 hard 2 retained 1/);
assert.match(firstText, /Vertices terrain 12,000 \| naive terrain 20,000 \| total 12,345 \| Terrain draws 4 \| Draw calls 6/);
assert.match(firstText, /XYZ 1\.25 \/ 64\.00 \/ -8\.50 \| Facing South/);
assert.match(firstText, /Biome Plains \(#0\)/);
assert.match(firstText, /Terrain h 67 slope 1\.00 density 3\.25 depth 3 river 0\.12\/0\.45/);
assert.match(firstText, /surface grass_block carved none cave 0,0/);
const healthMeter = document.getElementById("health");
const firstHealthCell = healthMeter.children[0];
assert.equal(healthMeter.children.length, 10);
assert.equal(debugOverlay.children.length, hud.getDebugStats().lineCount);
const firstDebugLineNode = debugOverlay.children[0];
const firstDebugLineCount = debugOverlay.children.length;
const firstDomUpdates = hud.getDebugStats().domUpdates;

updateHud(hud, createDebug({ fps: 30, tick: 43 }), 0.1);
assert.equal(debugOverlay.textContent, firstText);
assert.equal(healthMeter.children[0], firstHealthCell);
assert.equal(debugOverlay.children[0], firstDebugLineNode);
assert.equal(debugOverlay.children.length, firstDebugLineCount);
assert.equal(hud.getDebugStats().skippedFrames, 1);

updateHud(hud, createDebug({ fps: 30, tick: 43 }), 0.15);
assert.match(debugOverlay.textContent, /FPS 30/);
assert.match(debugOverlay.textContent, /Tick #43/);
assert.equal(debugOverlay.children[0], firstDebugLineNode);
assert.equal(debugOverlay.children.length, firstDebugLineCount);
assert.ok(hud.getDebugStats().domUpdates > firstDomUpdates);

let lazyDebugCalls = 0;
const lazyHud = new Hud({ debugCostThresholdMs: 1000 });
const lazyOverlay = document.getElementById("debugOverlay");
lazyHud.setDebugVisible(true);
lazyHud.update({
  fps: 60,
  player: {
    position: [0, 64, 0],
    health: 20,
    hunger: 20,
  },
  chunkCount: 0,
  targetId: BlockId.AIR,
  debug: () => {
    lazyDebugCalls += 1;
    return createDebug({ tick: 100 + lazyDebugCalls });
  },
  dt: 0.1,
});
assert.equal(lazyDebugCalls, 1);
assert.match(lazyOverlay.textContent, /Tick #101/);

lazyHud.update({
  fps: 60,
  player: {
    position: [0, 64, 0],
    health: 20,
    hunger: 20,
  },
  chunkCount: 0,
  targetId: BlockId.AIR,
  debug: () => {
    lazyDebugCalls += 1;
    return createDebug({ tick: 100 + lazyDebugCalls });
  },
  dt: 0.15,
});
assert.equal(lazyDebugCalls, 1);
assert.match(lazyOverlay.textContent, /Tick #101/);

lazyHud.update({
  fps: 60,
  player: {
    position: [0, 64, 0],
    health: 20,
    hunger: 20,
  },
  chunkCount: 0,
  targetId: BlockId.AIR,
  debug: () => {
    lazyDebugCalls += 1;
    return createDebug({ tick: 100 + lazyDebugCalls });
  },
  dt: 0.1,
});
assert.equal(lazyDebugCalls, 2);
assert.match(lazyOverlay.textContent, /Tick #102/);

const legacyUploadDebug = createDebug();
legacyUploadDebug.streaming.pipeline = {
  blocker: "meshUpload",
  stage: "upload",
  blockerCode: 9,
  reason: "Required-visible mesh results are built but waiting for upload budget.",
  backlog: 2,
  evidence: {
    meshUploadRequiredVisibleQueue: 2,
    hardScopeChunks: 9,
  },
};
updateHud(hud, legacyUploadDebug, 0.25);
assert.match(debugOverlay.textContent, /Terrain blocker mesh upload \(meshUpload\)/);

globalThis.document = new TestDocument();
const blockerHud = new Hud({ debugCostThresholdMs: 1000 });
const blockerOverlay = document.getElementById("debugOverlay");
blockerHud.setDebugVisible(true);
const debugCostRecovery = createDebug();
debugCostRecovery.scheduler = {
  ...debugCostRecovery.scheduler,
  state: "recovery",
  tier: "recovery",
  recoveryMode: true,
  recoverySubsystem: "debug-hud",
  recoveryBlocker: "debug-cost",
};
debugCostRecovery.debugHud = {
  ...debugCostRecovery.debugHud,
  costThresholdMs: 4,
  lastUpdateTimeMs: 16,
};
debugCostRecovery.timing = {
  ...debugCostRecovery.timing,
  debugHudMs: 16,
  storageSyncMs: 0.5,
  lightingMs: 0.5,
};
updateHud(blockerHud, debugCostRecovery, 0);
assert.match(blockerOverlay.textContent, /Recovery primary blocker debug-cost \| debug HUD sampled update cost exceeds its threshold/);

globalThis.document = new TestDocument();
const dirtySaveBlockerHud = new Hud({ debugCostThresholdMs: 1000 });
const dirtySaveBlockerOverlay = document.getElementById("debugOverlay");
dirtySaveBlockerHud.setDebugVisible(true);
const dirtySaveRecovery = createDebug();
dirtySaveRecovery.scheduler = {
  ...dirtySaveRecovery.scheduler,
  state: "recovery",
  tier: "recovery",
  recoveryMode: true,
  recoverySubsystem: "unload",
  recoveryBlocker: "unload",
  budgets: {
    ...dirtySaveRecovery.scheduler.budgets,
    unload: 1,
  },
};
dirtySaveRecovery.chunkRetentionPressure = {
  ...dirtySaveRecovery.chunkRetentionPressure,
  retainedOverTarget: 4,
  estimatedRetainedOverTarget: 4,
  exactRetainedOverTarget: 4,
  protectedUnsavedDirtyChunks: 2,
  retainedBlockedUnsavedDirtyChunks: 2,
  unloadQueuedChunks: 3,
  unloadRemovedChunks: 0,
};
dirtySaveRecovery.chunkLifecycle = {
  ...dirtySaveRecovery.chunkLifecycle,
  queues: {
    ...dirtySaveRecovery.chunkLifecycle.queues,
    saving: 0,
    savingInFlight: 0,
  },
  save: {
    ...dirtySaveRecovery.chunkLifecycle.save,
    queue: 0,
    inFlightRecords: 0,
  },
};
updateHud(dirtySaveBlockerHud, dirtySaveRecovery, 0);
assert.match(
  dirtySaveBlockerOverlay.textContent,
  /Recovery primary blocker dirty-save-backlog \| dirty chunks are protected from unload but save work is not queued/,
);
assert.doesNotMatch(dirtySaveBlockerOverlay.textContent, /\bundefined\b/);

globalThis.document = new TestDocument();
const unloadBudgetBlockerHud = new Hud({ debugCostThresholdMs: 1000 });
const unloadBudgetBlockerOverlay = document.getElementById("debugOverlay");
unloadBudgetBlockerHud.setDebugVisible(true);
const unloadBudgetRecovery = createDebug();
unloadBudgetRecovery.scheduler = {
  ...unloadBudgetRecovery.scheduler,
  state: "recovery",
  tier: "recovery",
  recoveryMode: true,
  recoverySubsystem: "unload",
  recoveryBlocker: "unload",
  budgets: {
    ...unloadBudgetRecovery.scheduler.budgets,
    unload: 0,
  },
};
unloadBudgetRecovery.chunkRetentionPressure = {
  ...unloadBudgetRecovery.chunkRetentionPressure,
  retainedChunks: 18,
  exactRetainedChunks: 18,
  estimatedRetainedChunks: 18,
  retainedTarget: 8,
  retainedOverTarget: 10,
  estimatedRetainedOverTarget: 10,
  exactRetainedOverTarget: 10,
  pressureState: "over-cap",
  retentionBlocker: "unload-budget",
  retentionBlockerCode: 5,
  retentionBlockerCount: 5,
  unloadQueuedChunks: 5,
  unloadMarkedChunks: 4,
  unloadRemovedChunks: 0,
  retainedEvictionBlockedReason: "unload-budget",
  retainedEvictionBlockedReasonCode: 5,
  retainedEvictionBlockedCount: 5,
  retainedBlockedUnsavedDirtyChunks: 0,
  protectedUnsavedDirtyChunks: 0,
};
unloadBudgetRecovery.chunkLifecycle = {
  ...unloadBudgetRecovery.chunkLifecycle,
  unload: {
    ...unloadBudgetRecovery.chunkLifecycle.unload,
    queue: 5,
    marked: 4,
    removed: 0,
    retainedEvictionMarked: 4,
    retainedEvictionRemoved: 0,
    retainedEvictionBlockedReason: "unload-budget",
    retainedEvictionBlockedReasonCode: 5,
    retainedEvictionBlockedCount: 5,
  },
  save: {
    ...unloadBudgetRecovery.chunkLifecycle.save,
    queue: 0,
    inFlightRecords: 0,
  },
};
updateHud(unloadBudgetBlockerHud, unloadBudgetRecovery, 0);
assert.match(
  unloadBudgetBlockerOverlay.textContent,
  /Recovery primary blocker unload-budget \| retained chunks are over target but unload removal has no budget/,
);
assert.match(
  unloadBudgetBlockerOverlay.textContent,
  /Chunk retention sampled exact retained 18 over 10 .* blocker unload-budget 5 \| unload exact queued 5 marked 4 removed 0 evict 4\/0 blocked unload-budget 5/,
);
assert.doesNotMatch(unloadBudgetBlockerOverlay.textContent, /\bundefined\b/);

function createRetentionTrendDebug(loadedChunks, overrides = {}) {
  const inRangeChunks = overrides.inRangeChunks ?? 18;
  const visibleChunks = overrides.visibleChunks ?? 12;
  const drawnChunks = overrides.drawnChunks ?? 10;
  const retainedChunks = Math.max(0, loadedChunks - inRangeChunks);
  const retainedTarget = 5;
  return createDebug({
    totalChunks: loadedChunks,
    chunkRetentionPressure: {
      loadedChunks,
      inRangeChunks,
      visibleChunks,
      drawnChunks,
      retainedChunks,
      estimatedRetainedChunks: retainedChunks,
      expectedHardScopeChunks: inRangeChunks,
      loadedHardScopeChunks: inRangeChunks,
      missingHardScopeChunks: 0,
      preloadChunks: 0,
      exactRetainedChunks: retainedChunks,
      inactiveLoadedChunks: 0,
      loadedToInRangeRatio: loadedChunks / inRangeChunks,
      retainedToInRangeRatio: retainedChunks / inRangeChunks,
      estimatedLoadedToInRangeRatio: loadedChunks / inRangeChunks,
      estimatedRetainedToInRangeRatio: retainedChunks / inRangeChunks,
      exactRetainedToInRangeRatio: retainedChunks / inRangeChunks,
      retainedTarget,
      retainedOverTarget: Math.max(0, retainedChunks - retainedTarget),
      estimatedRetainedOverTarget: Math.max(0, retainedChunks - retainedTarget),
      exactRetainedOverTarget: Math.max(0, retainedChunks - retainedTarget),
      pressureState: "over-cap",
      pressureStateCode: 2,
      retentionBlocker: "retained-over-target",
      retentionBlockerCode: 10,
      retentionBlockerCount: Math.max(0, retainedChunks - retainedTarget),
    },
  });
}

updateHud(hud, createRetentionTrendDebug(24), 0.25);
assert.doesNotMatch(debugOverlay.textContent, /Chunk retention warning/);
updateHud(hud, createRetentionTrendDebug(25), 0.25);
assert.doesNotMatch(debugOverlay.textContent, /Chunk retention warning/);
updateHud(hud, createRetentionTrendDebug(26), 0.25);
assert.doesNotMatch(debugOverlay.textContent, /Chunk retention warning/);
updateHud(hud, createRetentionTrendDebug(27), 0.25);
assert.doesNotMatch(debugOverlay.textContent, /Chunk retention warning/);
updateHud(hud, createRetentionTrendDebug(28), 0.25);
assert.match(debugOverlay.textContent, /Chunk retention sampled exact retained 10 over 5 protected 1 eviction-protected 1 blocker retained-over-target 5 \| unload exact queued 1 marked 0 removed 0 evict 0\/0 blocked none 0 \| estimated loaded 28 in-range 18 visible 12 drawn 10 outside 10 trend sampled loaded \+4 in-range 0 visible 0 drawn 0 retained-est \+4 samples 8/);
assert.match(debugOverlay.textContent, /Chunk retention warning suspected leak: loaded trend \+4 while in-range\/visible\/drawn trends are near zero over 8 samples and retained exceeds target blocker retained-over-target 5/);

updateHud(hud, createRetentionTrendDebug(29, { inRangeChunks: 22 }), 0.25);
assert.doesNotMatch(debugOverlay.textContent, /Chunk retention warning/);

updateHud(hud, createDebug({
  guardrails: {
    warnings: ["x".repeat(1400)],
  },
}), 0.25);
assert.ok(hud.getDebugStats().truncatedLines >= 1);
assert.ok(hud.getDebugStats().maxLineLength <= 1024);

hud.setDebugVisible(false);
assert.equal(debugOverlay.classList.contains("hidden"), true);
assert.equal(debugOverlay.getAttribute("aria-hidden"), "true");
assert.equal(debugOverlay.textContent, "");
assert.equal(firstDebugLineNode.hidden, true);
assert.deepEqual(hud.getDebugStats(), {
  visible: false,
  updateIntervalSeconds: 0.25,
  throttledUpdateIntervalSeconds: 1,
  costThresholdMs: 1000,
  throttled: false,
  throttleReason: "none",
  throttleRecoveryUpdates: 0,
  throttleEvents: 0,
  detailMode: "full",
  skippedLineGroups: "none",
  skippedVerboseLines: 0,
  fullLineCount: 0,
  renderedLineCount: 0,
  maxLines: 64,
  maxLineLengthLimit: 1024,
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
});

globalThis.document = new TestDocument();
const throttledHud = new Hud({ debugCostThresholdMs: 0 });
const throttledOverlay = document.getElementById("debugOverlay");
let throttledDebugCalls = 0;
const throttledDebug = () => {
  throttledDebugCalls += 1;
  return createDebug({
    tick: 200 + throttledDebugCalls,
    debugHud: throttledHud.getDebugStats(),
  });
};
throttledHud.setDebugVisible(true);
throttledHud.update({
  fps: 60,
  player: {
    position: [0, 64, 0],
    health: 20,
    hunger: 20,
  },
  chunkCount: 0,
  targetId: BlockId.AIR,
  debug: throttledDebug,
  dt: 0,
});
assert.equal(throttledDebugCalls, 1);
assert.equal(throttledHud.getDebugStats().throttled, true);
assert.equal(throttledHud.getDebugStats().updateIntervalSeconds, 1);
const throttledFirstText = throttledOverlay.textContent;
assert.doesNotMatch(throttledFirstText, /\bundefined\b/);
const throttledFirstDomUpdates = throttledHud.getDebugStats().domUpdates;

throttledHud.update({
  fps: 60,
  player: {
    position: [0, 64, 0],
    health: 20,
    hunger: 20,
  },
  chunkCount: 0,
  targetId: BlockId.AIR,
  debug: throttledDebug,
  dt: 0.25,
});
assert.equal(throttledDebugCalls, 1);
assert.equal(throttledOverlay.textContent, throttledFirstText);
assert.equal(throttledHud.getDebugStats().domUpdates, throttledFirstDomUpdates);
assert.equal(throttledHud.willSampleDebugOverlay(0.74), false);
assert.equal(throttledHud.willSampleDebugOverlay(0.75), true);

throttledHud.update({
  fps: 60,
  player: {
    position: [0, 64, 0],
    health: 20,
    hunger: 20,
  },
  chunkCount: 0,
  targetId: BlockId.AIR,
  debug: throttledDebug,
  dt: 0.75,
});
assert.equal(throttledDebugCalls, 2);
assert.equal(throttledHud.getDebugStats().detailMode, "summary");
assert.equal(throttledHud.getDebugStats().skippedLineGroups, "verbose");
assert.ok(throttledHud.getDebugStats().skippedVerboseLines > 0);
assert.ok(throttledHud.getDebugStats().lineCount <= 18);
assert.ok(throttledHud.getDebugStats().changedLines <= throttledHud.getDebugStats().maxLines);
assert.ok(throttledHud.getDebugStats().domUpdates <= throttledHud.getDebugStats().updates * throttledHud.getDebugStats().maxLines);
assert.match(throttledOverlay.textContent, /Performance sample FPS/);
assert.match(throttledOverlay.textContent, /Chunk pressure sampled exact/);
assert.match(throttledOverlay.textContent, /Storage pressure/);
assert.match(throttledOverlay.textContent, /GPU pressure/);
assert.match(throttledOverlay.textContent, /Scheduler pressure/);
assert.match(throttledOverlay.textContent, /Debug HUD on \| interval 1000\.00 ms \| threshold 0\.00 ms \| throttle on reason cost-threshold/);
assert.doesNotMatch(throttledOverlay.textContent, /WebGL v2/);
assert.doesNotMatch(throttledOverlay.textContent, /\bundefined\b/);

globalThis.document = new TestDocument();
const staleLightHandoffHud = new Hud();
const staleLightHandoffOverlay = document.getElementById("debugOverlay");
staleLightHandoffHud.setDebugVisible(true);
const staleLightHandoffDebug = createDebug({ fps: 30, tick: 44 });
staleLightHandoffDebug.render = {
  ...staleLightHandoffDebug.render,
  meshLightDiagnosticsFresh: 0,
  meshLightDiagnosticsCached: 1,
  meshLightDiagnosticsSkippedFrames: 7,
  lightHandoffChunksConsidered: 3,
  lightHandoffChunksSkippedClean: 1,
  lightHandoffSectionsScanned: 2,
  lightHandoffDiagnosticSamples: 1,
};
updateHud(staleLightHandoffHud, staleLightHandoffDebug, 0);
assert.match(staleLightHandoffOverlay.textContent, /Light handoff stale fresh 0 skipped 7 cost 0\.12 ms \| frame 42 cached 1 \| considered 3 clean 1 sections 2 samples 1 \| dirty 2 pending 1 settled 0/);

console.log("hud tests ok");
