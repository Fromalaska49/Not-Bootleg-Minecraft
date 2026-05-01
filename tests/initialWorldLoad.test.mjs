import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  collectInitialWorldLoadProgress,
  formatInitialWorldLoadProgress,
  initialWorldLoadDisplayPercent,
  initialWorldLoadPhase,
  initialWorldLoadStatus,
} from "../src/core/initialWorldLoad.js";
import { ChunkLifecycleState } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

function expectedPhase({
  step,
  stepCount = 7,
  label,
  count,
  total,
  percent,
  phasePercent = percent,
  detailCount = count,
  detailTotal = total,
  detailPercent = percent,
  ...extra
}) {
  return {
    step,
    stepCount,
    label,
    count,
    total,
    percent,
    phasePercent,
    detailCount,
    detailTotal,
    detailPercent,
    ...extra,
  };
}

const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const mainSource = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const chunkWorkSchedulerSource = readFileSync(new URL("../src/core/chunkWorkScheduler.js", import.meta.url), "utf8");

function functionSource(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `${signature} exists`);
  const bodyStart = source.indexOf("{", start);
  assert.notEqual(bodyStart, -1, `${signature} has a body`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  assert.fail(`${signature} body did not close`);
}

const loadInitialGameSource = functionSource(mainSource, "async function loadInitialGame()");
const deleteSelectedWorldSource = functionSource(mainSource, "async function deleteSelectedWorld()");

assert.match(indexHtml, /class="loading-screen indeterminate hidden"/);
assert.match(indexHtml, /id="loadingScreen" class="loading-screen indeterminate hidden"[^>]*aria-hidden="true"/);
assert.match(indexHtml, /<div id="loadingStatus" class="loading-status">Preparing level<\/div>/);
assert.match(indexHtml, /<div id="loadingProgressText" class="loading-progress-text">Working<\/div>/);
assert.doesNotMatch(mainSource, /function showLoadingScreen\([^)]*Building terrain[^)]*percent = 0/);
assert.match(mainSource, /function showLoadingScreen\([^)]*status = "Preparing level"[^)]*percent = null/);
assert.doesNotMatch(loadInitialGameSource, /showLoadingScreen|loadGameById|boot\(/);
assert.match(loadInitialGameSource, /hideLoadingScreen\(\);/);
assert.match(loadInitialGameSource, /setInputMode\(InputMode\.PAUSE\);/);
assert.doesNotMatch(deleteSelectedWorldSource, /showLoadingScreen|loadGameById|boot\(|loading = true/);
assert.match(deleteSelectedWorldSource, /unloadActiveWorldToMenu\(\);/);
assert.match(mainSource, /function syncInputModeOverlays\(\)/);
assert.match(mainSource, /const loadingVisible = loadingScreen && !loadingScreen\.classList\.contains\("hidden"\);/);
assert.match(mainSource, /const menuVisible = inputMode === InputMode\.PAUSE && !loadingVisible;/);
assert.match(mainSource, /menu\?\.setAttribute\("aria-hidden", String\(!menuVisible\)\);/);
assert.match(mainSource, /showLoadingScreen[\s\S]*syncInputModeOverlays\(\);/);
assert.match(mainSource, /hideLoadingScreen[\s\S]*syncInputModeOverlays\(\);/);
assert.match(mainSource, /let enterGameplayAfterInitialWorldLoad = false;/);
assert.match(mainSource, /createWorldButton\?\.addEventListener\("click", \(\) => createSelectedWorld\(\{ enterGameplayAfterLoad: true \}\)\);/);
assert.match(mainSource, /loadWorldButton\?\.addEventListener\("click", \(\) => loadSelectedWorld\(\{ enterGameplayAfterLoad: true \}\)\);/);
assert.match(mainSource, /async function createSelectedWorld\(\{ enterGameplayAfterLoad = true \} = \{\}\)/);
assert.match(mainSource, /async function loadSelectedWorld\(\{ enterGameplayAfterLoad = false \} = \{\}\)/);
assert.match(mainSource, /await loadSelectedWorld\(\{ enterGameplayAfterLoad: true \}\);/);
assert.match(mainSource, /enterGameplayAfterInitialWorldLoad = Boolean\(enterGameplayAfterLoad\);\s*boot/);
assert.match(mainSource, /if \(!enterGameplayAfterInitialWorldLoad\) openGuiMode\(InputMode\.PAUSE\);/);
assert.match(mainSource, /function unloadActiveWorldToMenu\(\)[\s\S]*enterGameplayAfterInitialWorldLoad = false;/);
assert.match(mainSource, /const shouldEnterGameplay = enterGameplayAfterInitialWorldLoad;/);
assert.match(mainSource, /enterGameplayMode\(\{ lockPointer: false \}\);/);
assert.match(mainSource, /function enterGameplayMode\(\{ lockPointer = true \} = \{\}\)/);
assert.match(mainSource, /setInputMode\(InputMode\.GAMEPLAY, \{ lockPointer \}\);/);
assert.match(mainSource, /const INITIAL_WORLD_LOAD_STORAGE_BUDGET = 4;/);
assert.match(mainSource, /const INITIAL_WORLD_LOAD_GENERATION_BUDGET = 4;/);
assert.match(mainSource, /const INITIAL_WORLD_LOAD_DECORATION_BUDGET = 4;/);
assert.match(mainSource, /const INITIAL_WORLD_LOAD_LIGHTING_BUDGET = 128;/);
assert.match(mainSource, /const INITIAL_WORLD_LOAD_MESH_BUILD_BUDGET = 4;/);
assert.match(mainSource, /const INITIAL_WORLD_LOAD_MESH_UPLOAD_BUDGET = 4;/);
assert.match(mainSource, /function initialWorldLoadWorkBudgets\(baseBudgets = baseChunkWorkBudgets\(\)\)/);
assert.match(mainSource, /load: Math\.max\(INITIAL_WORLD_LOAD_STORAGE_BUDGET, CHUNK_LOADS_PER_FRAME, baseBudgets\.load \?\? 0\)/);
assert.match(mainSource, /generation: Math\.max\(INITIAL_WORLD_LOAD_GENERATION_BUDGET, CHUNK_LOADS_PER_FRAME, baseBudgets\.generation \?\? 0\)/);
assert.match(mainSource, /decoration: Math\.max\(INITIAL_WORLD_LOAD_DECORATION_BUDGET, CHUNK_DECORATIONS_PER_FRAME, baseBudgets\.decoration \?\? 0\)/);
assert.match(mainSource, /lighting: Math\.max\(INITIAL_WORLD_LOAD_LIGHTING_BUDGET, CHUNK_LIGHTS_PER_FRAME, baseBudgets\.lighting \?\? 0\)/);
assert.match(mainSource, /meshBuild: Math\.max\(INITIAL_WORLD_LOAD_MESH_BUILD_BUDGET, CHUNK_MESHES_PER_FRAME, baseBudgets\.meshBuild \?\? 0\)/);
assert.match(mainSource, /meshUpload: Math\.max\(INITIAL_WORLD_LOAD_MESH_UPLOAD_BUDGET, CHUNK_MESHES_PER_FRAME, baseBudgets\.meshUpload \?\? 0\)/);
assert.match(mainSource, /return createInitialWorldLoadWorkDecision\(baseBudgets, renderStats, generationStats\);/);
assert.match(mainSource, /const startupBudgets = initialWorldLoadWorkBudgets\(workBudgets\);/);
assert.match(mainSource, /lastChunkLoadQueue = streamInitialWorldLoadForFrame\(startupBudgets, lookDirection\);/);
assert.match(mainSource, /function countActiveChunkSectionRecordLoadsInRadius\(position, radius\)/);
assert.match(mainSource, /const activeLoads = countActiveChunkSectionRecordLoadsInRadius\(\s*player\.position,\s*INITIAL_CHUNK_RADIUS,\s*\);/);
assert.match(mainSource, /loadBudget - activeLoads/);
assert.match(mainSource, /canRequestChunk: isChunkSectionRecordLoadComplete/);
assert.match(mainSource, /function chunkGenerationRequestBudget\(generationBudget,/);
assert.match(mainSource, /const chunkRequestBudget = chunkGenerationRequestBudget\(startupBudgets\.generation\);/);
assert.match(mainSource, /maxRequests: chunkRequestBudget/);
assert.match(mainSource, /promoteChunkSectionRecordLoadsInRequiredRenderScope\(\s*player\.position,\s*graphicsSettings\.renderDistance,\s*\);/);
assert.match(mainSource, /const requiredStorageActive = countActiveChunkSectionRecordLoadsInRenderScope\(\s*player\.position,\s*graphicsSettings\.renderDistance,\s*\);/);
assert.match(mainSource, /planRequiredVisibleStorageBudget\(\{/);
assert.match(mainSource, /planRequiredVisibleStorageStarts\(\{/);
assert.doesNotMatch(mainSource, /hardStartOverflowAllowance/);
assert.match(chunkWorkSchedulerSource, /const hardLoadBudget = Math\.max\(load, requiredStorageReserve\);/);
assert.match(chunkWorkSchedulerSource, /totalStorageActiveCap: hardLoadBudget \+ requiredStorageReserve/);
assert.match(chunkWorkSchedulerSource, /const missingRequiredActiveReserve = Math\.max\(0, reserve - requiredActive\);/);
assert.match(chunkWorkSchedulerSource, /totalActiveBeforeHardStarts \+ missingRequiredActiveReserve/);
assert.match(chunkWorkSchedulerSource, /requiredStorageStartActiveCap - totalActiveBeforeHardStarts/);
assert.match(mainSource, /let pendingChunkSectionRecordLanes = new Map\(\);/);
assert.match(mainSource, /CHUNK_WORK_LANE_REQUIRED_VISIBLE/);
assert.match(mainSource, /CHUNK_WORK_LANE_PRELOAD/);
assert.match(mainSource, /const CHUNK_STORAGE_LANE_REQUIRED_VISIBLE = CHUNK_WORK_LANE_REQUIRED_VISIBLE;/);
assert.match(mainSource, /const CHUNK_STORAGE_LANE_PRELOAD = CHUNK_WORK_LANE_PRELOAD;/);
assert.match(mainSource, /function promoteChunkSectionRecordLoadsInRequiredRenderScope\(position, radius\)/);
assert.match(mainSource, /lane: CHUNK_STORAGE_LANE_PRELOAD/);
assert.match(mainSource, /const chunkRequestBudget = chunkGenerationRequestBudget\(workBudgets\.generation \?\? 0, \{/);
assert.match(mainSource, /reserveRequiredVisible: lastHardRenderBacklog\.generationMissing > 0/);
assert.match(mainSource, /function releaseQueuedGenerationRequestOutsideRenderScope\(position, radius\)/);
assert.match(mainSource, /function chunkPreloadGenerationRequestBudget\(/);
assert.match(mainSource, /function countInFlightPreloadGenerationRequests\(\)/);
assert.match(mainSource, /inFlightPreload/);
assert.match(mainSource, /function chunkSectionRecordResultIsPreloadLane\(result\)/);
assert.match(mainSource, /function pendingChunkSectionRecordLoadIsPreloadLane\(key\)/);
assert.match(mainSource, /const usefulPreloadRetainedChunk = chunk\.workLane === CHUNK_WORK_LANE_PRELOAD \|\|\s*chunkPreloadHitKeys\.has\(key\);/);
assert.match(mainSource, /planPreloadStorageApplyBudget\(\{/);
assert.match(mainSource, /planPreloadStorageStarts\(\{/);
assert.match(chunkWorkSchedulerSource, /const preloadActiveCap = Math\.max\(/);
assert.match(chunkWorkSchedulerSource, /preloadActiveCap - normalizeBudget\(preloadStorageActive\)/);
assert.match(mainSource, /function countActiveChunkSectionRecordLoadsByLane\(lane\)/);
assert.match(chunkWorkSchedulerSource, /normalizeBudget\(totalStorageActiveCap\) - normalizeBudget\(totalStorageActive\)/);
assert.match(mainSource, /skipExistingChunks: true/);
assert.match(mainSource, /skipDirtyRecords: true/);
assert.match(mainSource, /fallbackToAny: false/);
assert.match(mainSource, /function visibleStartupLightingStageCount\(processed, total, activeQueue\)/);
assert.match(mainSource, /activeQueue > 0 && normalizedCount >= normalizedTotal/);
const mainConfigImport = mainSource.match(/import \{([\s\S]*?)\} from "\.\/core\/config\.js";/)?.[1] ?? "";
for (const constantName of [
  "CHUNK_LOADS_PER_FRAME",
  "CHUNK_DECORATIONS_PER_FRAME",
  "CHUNK_LIGHTS_PER_FRAME",
  "CHUNK_MESHES_PER_FRAME",
]) {
  assert.match(mainConfigImport, new RegExp(`\\b${constantName}\\b`));
}
assert.deepEqual(initialWorldLoadPhase(null), expectedPhase({
  step: 1,
  stepCount: 7,
  label: "Preparing level",
  count: 0,
  total: 1,
  percent: 0,
}));
assert.equal(formatInitialWorldLoadProgress(null), "Step 1/7 - Preparing level 0/1 - 0%");

const noWorldProgress = collectInitialWorldLoadProgress({
  world: null,
  position: [0, 64, 0],
  radius: 1,
});
assert.equal(noWorldProgress.ready, false);
assert.equal(noWorldProgress.stallReason, "waitingForWorld");
assert.equal(initialWorldLoadStatus(noWorldProgress), "Preparing level");

const emptyWorld = new World(1234);
const emptyProgress = collectInitialWorldLoadProgress({
  world: emptyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnSections: 0, meshQueue: 0 },
});
assert.equal(emptyProgress.totalChunks, 9);
assert.equal(emptyProgress.ready, false);
assert.equal(emptyProgress.center.storageReady, true);
assert.equal(emptyProgress.surrounding.storageReady, 8);
assert.equal(emptyProgress.stallReason, "generation");
assert.equal(initialWorldLoadStatus(emptyProgress), "Generating terrain");
assert.deepEqual(initialWorldLoadPhase(emptyProgress), expectedPhase({
  step: 3,
  stepCount: 7,
  label: "Generating terrain",
  count: 0,
  total: 9,
  percent: 0,
}));
assert.equal(formatInitialWorldLoadProgress(emptyProgress), "Step 3/7 - Generating terrain 0/9 - 0%");

const storageBlockedProgress = collectInitialWorldLoadProgress({
  world: emptyWorld,
  position: [0, 64, 0],
  radius: 1,
  storageRequired: true,
  isStorageReady: () => false,
});
assert.equal(storageBlockedProgress.storageReadyChunks, 0);
assert.equal(storageBlockedProgress.stallReason, "storage");
assert.equal(initialWorldLoadStatus(storageBlockedProgress), "Reading chunks");
assert.deepEqual(initialWorldLoadPhase(storageBlockedProgress), expectedPhase({
  step: 2,
  stepCount: 7,
  label: "Reading chunks",
  count: 0,
  total: 9,
  percent: 0,
}));
assert.equal(formatInitialWorldLoadProgress(storageBlockedProgress), "Step 2/7 - Reading chunks 0/9 - 0%");

const decorationWorld = new World(2345);
decorationWorld.ensureChunksAround([0, 64, 0], 1, Infinity);
const decorationProgress = collectInitialWorldLoadProgress({
  world: decorationWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 0, drawnSections: 0, meshQueue: 0 },
});
assert.equal(decorationProgress.stallReason, "decoration");
assert.deepEqual(initialWorldLoadPhase(decorationProgress), expectedPhase({
  step: 4,
  stepCount: 7,
  label: "Decorating terrain",
  count: 0,
  total: 9,
  percent: 0,
}));
assert.equal(formatInitialWorldLoadProgress(decorationProgress), "Step 4/7 - Decorating terrain 0/9 - 0%");
decorationWorld.processDecorationQueue(1, { priorityPosition: [0, 64, 0] });
const partialDecorationProgress = collectInitialWorldLoadProgress({
  world: decorationWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 0, drawnSections: 0, meshQueue: 0 },
});
assert.ok(partialDecorationProgress.decoratedChunks > 0);
assert.ok(partialDecorationProgress.decoratedChunks < partialDecorationProgress.totalChunks);
assert.equal(partialDecorationProgress.stallReason, "decoration");
assert.equal(initialWorldLoadPhase(partialDecorationProgress).step, 4);

const lightingWorld = new World(3456);
lightingWorld.ensureChunksAround([0, 64, 0], 1, Infinity);
lightingWorld.processDecorationQueue(Infinity, { priorityPosition: [0, 64, 0] });
const lightingProgress = collectInitialWorldLoadProgress({
  world: lightingWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 0, drawnSections: 0, meshQueue: 0 },
  lightingDisplay: {
    label: "Propagating light",
    count: 80,
    total: 1000,
    percent: 8,
    stageCount: 8,
    stageTotal: 100,
    chunksLit: 0,
    chunksTotal: 9,
    queue: 92,
    sectionQueue: 0,
    localQueue: 92,
    budget: 8,
  },
});
assert.equal(lightingProgress.stallReason, "lighting");
assert.deepEqual(initialWorldLoadPhase(lightingProgress), expectedPhase({
  step: 5,
  stepCount: 7,
  label: "Lighting terrain",
  count: 80,
  total: 1000,
  percent: 8,
  phasePercent: 8,
  detailCount: 8,
  detailTotal: 100,
  detailPercent: 8,
  detailLabel: "Propagating light",
  stageCount: 8,
  stageTotal: 100,
  chunkCount: 0,
  chunkTotal: 9,
}));
assert.equal(
  formatInitialWorldLoadProgress(lightingProgress),
  "Step 5/7 - Lighting terrain: Propagating light 8/100 - 8%",
);
assert.equal(initialWorldLoadPhase(lightingProgress).chunkCount, 0);
assert.equal(initialWorldLoadPhase(lightingProgress).chunkTotal, 9);
assert.equal(initialWorldLoadDisplayPercent(lightingProgress), 58);

const completePropagationDisplayProgress = collectInitialWorldLoadProgress({
  world: lightingWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 0, drawnSections: 0, meshQueue: 0 },
  lightingDisplay: {
    label: "Propagating light",
    count: 850,
    total: 1000,
    percent: 85,
    stageCount: 100,
    stageTotal: 100,
    chunksLit: 0,
    chunksTotal: 9,
    queue: 0,
    sectionQueue: 0,
    localQueue: 0,
    budget: 128,
  },
});
assert.equal(
  formatInitialWorldLoadProgress(completePropagationDisplayProgress),
  "Step 5/7 - Lighting terrain: Propagating light 100/100 - 100%",
);
assert.equal(initialWorldLoadPhase(completePropagationDisplayProgress).phasePercent, 85);
assert.equal(initialWorldLoadPhase(completePropagationDisplayProgress).detailPercent, 100);
assert.equal(initialWorldLoadDisplayPercent(completePropagationDisplayProgress), 69);

const completeFinalizingDisplayProgress = collectInitialWorldLoadProgress({
  world: lightingWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 0, drawnSections: 0, meshQueue: 0 },
  lightingDisplay: {
    label: "Finalizing chunks",
    count: 1000,
    total: 1000,
    percent: 100,
    stageCount: 9,
    stageTotal: 9,
    chunksLit: 9,
    chunksTotal: 9,
    queue: 0,
    sectionQueue: 0,
    localQueue: 0,
    budget: 128,
  },
});
assert.equal(
  formatInitialWorldLoadProgress(completeFinalizingDisplayProgress),
  "Step 5/7 - Lighting terrain: Finalizing chunks 9/9 - 100%",
);

const boundedLightingWorld = new World(4567);
boundedLightingWorld.ensureChunksAround([0, 64, 0], 1, Infinity);
boundedLightingWorld.processDecorationQueue(Infinity, { priorityPosition: [0, 64, 0] });
const boundedLightingProgress = collectInitialWorldLoadProgress({
  world: boundedLightingWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 0, drawnSections: 0, meshQueue: 0 },
  lightingDisplay: {
    label: "Preparing light sections",
    count: 320,
    total: 1000,
    percent: 32,
    stageCount: 32,
    stageTotal: 100,
    chunksLit: 0,
    chunksTotal: 9,
    queue: 4096,
    sectionQueue: 68,
    localQueue: 4028,
    budget: 32,
  },
});
assert.equal(boundedLightingProgress.litChunks, 0);
assert.ok(initialWorldLoadPhase(boundedLightingProgress).percent > 0);
assert.equal(initialWorldLoadPhase(boundedLightingProgress).count, 320);
assert.equal(initialWorldLoadPhase(boundedLightingProgress).total, 1000);

const growingQueueProgress = collectInitialWorldLoadProgress({
  world: boundedLightingWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 0, drawnSections: 0, meshQueue: 0 },
  lightingDisplay: {
    label: "Preparing light sections",
    count: 320,
    total: 1000,
    percent: 32,
    stageCount: 32,
    stageTotal: 100,
    chunksLit: 0,
    chunksTotal: 9,
    queue: 8192,
    sectionQueue: 68,
    localQueue: 8124,
    budget: 32,
  },
});
assert.equal(initialWorldLoadPhase(growingQueueProgress).count, 320);
assert.equal(initialWorldLoadPhase(growingQueueProgress).total, 1000);
assert.equal(initialWorldLoadPhase(growingQueueProgress).percent, 32);

const readyWorld = new World(5678);
readyWorld.ensureChunksAround([0, 64, 0], 1, Infinity);
readyWorld.processDecorationQueue(Infinity, { priorityPosition: [0, 64, 0] });
readyWorld.processLightingQueue(Infinity, { priorityPosition: [0, 64, 0] });

const notRenderedProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 0, drawnSections: 0, meshQueue: 0 },
});
assert.equal(notRenderedProgress.loadedChunks, 9);
assert.equal(notRenderedProgress.litChunks, 9);
assert.equal(notRenderedProgress.meshedChunks, 0);
assert.equal(notRenderedProgress.ready, false);
assert.equal(notRenderedProgress.center.lit, true);
assert.equal(notRenderedProgress.center.meshed, false);
assert.equal(notRenderedProgress.stallReason, "meshing");
assert.equal(initialWorldLoadStatus(notRenderedProgress), "Building spawn mesh");
assert.deepEqual(initialWorldLoadPhase(notRenderedProgress), expectedPhase({
  step: 6,
  stepCount: 7,
  label: "Building spawn mesh",
  count: 0,
  total: 2,
  percent: 0,
}));
assert.equal(formatInitialWorldLoadProgress(notRenderedProgress), "Step 6/7 - Building spawn mesh 0/2 - 0%");

const drawnButUnmeshedProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 1, drawnSections: 4, meshQueue: 0 },
});
assert.equal(drawnButUnmeshedProgress.ready, false);
assert.equal(drawnButUnmeshedProgress.stallReason, "meshing");
assert.equal(initialWorldLoadStatus(drawnButUnmeshedProgress), "Building spawn mesh");

const centerChunk = readyWorld.getChunk(0, 0);
centerChunk.renderState = {
  sections: [
    { opaque: { count: 6 }, transparent: { count: 0 } },
  ],
};
centerChunk.setLifecycleState(ChunkLifecycleState.MESHED);

const renderableButNotDrawnProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 0,
    drawnSections: 0,
    startupWatchChunkDrawn: 0,
    startupWatchChunkDrawableSections: 4,
    meshQueue: 0,
  },
});
assert.equal(renderableButNotDrawnProgress.center.renderable, true);
assert.equal(renderableButNotDrawnProgress.center.drawn, false);
assert.equal(renderableButNotDrawnProgress.center.ready, true);
assert.equal(renderableButNotDrawnProgress.ready, true);
assert.equal(initialWorldLoadStatus(renderableButNotDrawnProgress), "Joining world");

const webglLostProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 0,
    drawnSections: 0,
    startupWatchChunkDrawn: 0,
    startupWatchChunkDrawableSections: 4,
    webglContextLost: true,
    meshQueue: 0,
  },
});
assert.equal(webglLostProgress.center.renderable, true);
assert.equal(webglLostProgress.center.ready, false);
assert.equal(webglLostProgress.ready, false);
assert.equal(webglLostProgress.stallReason, "webglContextLost");
assert.equal(initialWorldLoadStatus(webglLostProgress), "Recovering graphics context");
assert.deepEqual(initialWorldLoadPhase(webglLostProgress), expectedPhase({
  step: 7,
  stepCount: 7,
  label: "Recovering graphics context",
  count: 0,
  total: 1,
  percent: 0,
}));
assert.equal(formatInitialWorldLoadProgress(webglLostProgress), "Step 7/7 - Recovering graphics context 0/1 - 0%");

const queuedMeshProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 1,
    drawnSections: 4,
    startupWatchChunkDrawn: 1,
    startupWatchChunkDrawableSections: 4,
    meshQueue: 1,
  },
});
assert.equal(queuedMeshProgress.center.ready, true);
assert.equal(queuedMeshProgress.surrounding.ready, true);
assert.equal(queuedMeshProgress.ready, true);

const inFlightMeshProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 1,
    drawnSections: 4,
    startupWatchChunkDrawn: 1,
    startupWatchChunkDrawableSections: 4,
    meshQueue: 0,
    meshWorkerInFlight: 1,
  },
});
assert.equal(inFlightMeshProgress.ready, true);
assert.equal(initialWorldLoadStatus(inFlightMeshProgress), "Joining world");

const uploadQueuedMeshProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 1,
    drawnSections: 4,
    startupWatchChunkDrawn: 1,
    startupWatchChunkDrawableSections: 4,
    meshQueue: 0,
    meshUploadQueue: 1,
  },
});
assert.equal(uploadQueuedMeshProgress.ready, true);

const readyProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 1,
    drawnSections: 4,
    startupWatchChunkDrawn: 1,
    startupWatchChunkDrawableSections: 4,
    meshQueue: 0,
  },
});
assert.equal(readyProgress.ready, true);
assert.equal(readyProgress.percent, 100);
assert.equal(readyProgress.meshedChunks, 1);
assert.equal(readyProgress.center.ready, true);
assert.equal(readyProgress.surrounding.ready, true);
assert.equal(initialWorldLoadStatus(readyProgress), "Joining world");
assert.deepEqual(initialWorldLoadPhase(readyProgress), expectedPhase({
  step: 7,
  stepCount: 7,
  label: "Joining world",
  count: 1,
  total: 1,
  percent: 100,
}));
assert.equal(formatInitialWorldLoadProgress(readyProgress), "Step 7/7 - Joining world 1/1 - 100%");

const readyHoldProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 1,
    drawnSections: 4,
    startupWatchChunkDrawn: 1,
    startupWatchChunkDrawableSections: 4,
    meshQueue: 0,
  },
  readyFrames: 1,
  requiredReadyFrames: 2,
});
assert.equal(readyHoldProgress.ready, true);
assert.deepEqual(initialWorldLoadPhase(readyHoldProgress), expectedPhase({
  step: 7,
  stepCount: 7,
  label: "Joining world",
  count: 1,
  total: 2,
  percent: 50,
}));
assert.equal(formatInitialWorldLoadProgress(readyHoldProgress), "Step 7/7 - Joining world 1/2 - 50%");

centerChunk.renderState = null;
centerChunk.setLifecycleState(ChunkLifecycleState.LIT);
const centerMissingMeshProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 1,
    drawnSections: 4,
    startupWatchChunkDrawn: 1,
    startupWatchChunkDrawableSections: 4,
    meshQueue: 0,
  },
});
assert.equal(centerMissingMeshProgress.ready, false);
assert.equal(centerMissingMeshProgress.stallReason, "meshing");

centerChunk.renderState = { sections: [] };
centerChunk.setLifecycleState(ChunkLifecycleState.MESHED);
const aggregateDrawOnlyProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: { drawnChunks: 1, drawnSections: 4, meshQueue: 0 },
});
assert.equal(aggregateDrawOnlyProgress.center.renderable, false);
assert.equal(aggregateDrawOnlyProgress.center.drawn, false);
assert.equal(aggregateDrawOnlyProgress.ready, false);
assert.equal(aggregateDrawOnlyProgress.stallReason, "render");
assert.deepEqual(initialWorldLoadPhase(aggregateDrawOnlyProgress), expectedPhase({
  step: 6,
  stepCount: 7,
  label: "Building spawn mesh",
  count: 1,
  total: 2,
  percent: 50,
}));

const centerMissingDrawProgress = collectInitialWorldLoadProgress({
  world: readyWorld,
  position: [0, 64, 0],
  radius: 1,
  renderStats: {
    drawnChunks: 0,
    drawnSections: 0,
    startupWatchChunkDrawn: 0,
    startupWatchChunkDrawableSections: 4,
    meshQueue: 0,
  },
});
assert.equal(centerMissingDrawProgress.center.renderable, true);
assert.equal(centerMissingDrawProgress.center.drawn, false);
assert.equal(centerMissingDrawProgress.ready, true);
assert.equal(centerMissingDrawProgress.stallReason, null);

console.log("initial world load tests ok");
