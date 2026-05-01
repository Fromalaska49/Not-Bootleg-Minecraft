import {
  CHUNK_DECORATIONS_PER_FRAME,
  CHUNK_LIGHTS_PER_FRAME,
  CHUNK_LOADS_PER_FRAME,
  CHUNK_MESHES_PER_FRAME,
  CHUNK_SECTION_SAVES_PER_BATCH,
  CHUNK_SECTION_COUNT,
  CHUNK_UNLOAD_PADDING,
  CHUNK_SIZE,
  FIXED_TIMESTEP_SECONDS,
  INITIAL_CHUNK_RADIUS,
  REACH_DISTANCE,
  SIMULATION_TICKS_PER_SECOND,
} from "./core/config.js";
import {
  PERFORMANCE_SCENE,
  averagePerformanceSamples,
  createPerformanceCaptureTemplate,
  summarizePerformanceSamples,
} from "./core/performanceCheck.js";
import { collectPerformanceGuardrailWarnings } from "./core/performanceGuardrails.js";
import {
  autoGraphicsDebugState,
  createAutoGraphicsTunerState,
  resetAutoGraphicsTunerState,
  updateAutoGraphicsTuner,
} from "./core/autoGraphics.js";
import { ChunkPriorityOffsetCache, chunkPriority, isImmediateFovOffset } from "./core/chunkPriority.js";
import {
  buildChunkRetentionPressure,
  retainedChunkTargetForPreset,
} from "./core/chunkRetentionPressure.js";
import {
  ChunkActivityClass,
  ChunkLoadingScope,
  DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS,
  DEFAULT_CHUNK_PRELOAD_BACKLOG_CAP,
  DEFAULT_CHUNK_PRELOAD_DIRECTION_DOT_MIN,
  DEFAULT_CHUNK_PRELOAD_IN_FLIGHT_CAP,
  DEFAULT_RETAINED_CHUNK_COUNT_CAP,
  DEFAULT_RETAINED_CHUNK_MEMORY_BYTES_CAP,
  ESTIMATED_RETAINED_CHUNK_BYTES,
  chunkPreloadPriority,
  classifyChunkPreloadOffset,
  createLazyPreloadPlan,
  isHardScopeChunk,
  resolveChunkActivityTransition,
  writeChunkActivityHint,
  writeChunkPreloadDirection,
} from "./core/chunkPreload.js";
import {
  ChunkWorkScheduler,
  effectiveChunkSchedulerFrameTimeMs,
  planPreloadStorageApplyBudget,
  planPreloadStorageStarts,
  planRequiredVisibleStorageBudget,
  planRequiredVisibleStorageStarts,
} from "./core/chunkWorkScheduler.js";
import {
  createChunkBoundaryMovementRoute,
  createChunkPipelineLatencyTracker,
  diagnoseTerrainPipeline,
  resetChunkPipelineLatencyTracker,
  snapshotChunkLoadingBaselineCounters,
  TERRAIN_PIPELINE_BLOCKER_CODE,
  updateChunkPipelineLatencyTracker,
} from "./core/terrainPipelineDiagnostics.js";
import {
  DEFAULT_FRAME_RATE_CAP,
  frameRateCapIntervalMs,
  shouldRunFrameForCap,
} from "./core/frameRate.js";
import {
  collectInitialWorldLoadProgress,
  initialWorldLoadDisplayPercent,
  formatInitialWorldLoadProgress,
  initialWorldLoadPhase,
  initialWorldLoadStatus,
} from "./core/initialWorldLoad.js";
import { FixedTimestep } from "./core/timestep.js";
import { BlockId } from "./world/blocks.js";
import { ItemId, getFoodValues, getItem, getPlaceBlockId, shouldDamageItemOnMelee } from "./world/items.js";
import {
  HOTBAR_SLOT_COUNT,
  Inventory,
  createItemStack,
  createDefaultInventory,
  hotbarSlotIndex,
} from "./world/inventory.js";
import { getBlockBreakSeconds, getBlockExperienceDrop, getBlockStateDrops } from "./world/mining.js";
import { tickBlockEntity } from "./world/blockEntities.js";
import { PotionMetadata, createPotionStack, getPotionEffect } from "./world/brewing.js";
import { getFishingRodLuckLevel, getFishingRodLureLevel } from "./world/fishing.js";
import { fireBowFromInventory, throwEnderPearlFromInventory } from "./world/projectiles.js";
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_GAME_MODE,
  DEFAULT_KEEP_INVENTORY,
  isCreativeMode,
  normalizeKeepInventory,
  normalizeDifficulty,
  normalizeGameMode,
  shouldConsumeItems,
  shouldDamageTools,
  shouldDropInventoryOnDeath,
  shouldSpawnBlockDrops,
  shouldSpawnHostileMobs,
  shouldTakeSurvivalDamage,
  shouldUseHunger,
} from "./world/gameRules.js";
import {
  getCreativeInventoryCategories,
  pickBlockIntoHotbar,
} from "./world/creative.js";
import {
  CRAFTING_RECIPES_2X2,
  CRAFTING_RECIPES_3X3,
  PLAYER_CRAFTING_GRID_HEIGHT,
  PLAYER_CRAFTING_GRID_WIDTH,
  TABLE_CRAFTING_GRID_HEIGHT,
  TABLE_CRAFTING_GRID_WIDTH,
} from "./world/crafting.js";
import {
  CHUNK_WORK_LANE_PRELOAD,
  CHUNK_WORK_LANE_REQUIRED_VISIBLE,
  WORLDGEN_VERSION,
  World,
} from "./world/world.js";
import { EntityType, PassiveMobType } from "./world/entities.js";
import { terrainQualitySettings } from "./world/terrainQuality.js";
import {
  CHUNK_SECTION_BUFFER_BYTES,
  ChunkLifecycleState,
  SectionDirtyFlag,
  isChunkLifecycleAtLeast,
} from "./world/chunk.js";
import {
  chunkHasDrawableTerrainRenderSection,
  chunkHasNonAirTerrainSection,
  chunkTerrainDrawableState,
} from "./world/terrainDrawable.js";
import { ChunkGenerationWorkerClient } from "./world/chunkGenerator.js";
import {
  addChunkCoordToScopeSignature,
  canMeshChunk,
  chunkScopeSignatureHash,
  createChunkScopeSignature,
  forEachRenderDistanceScopeCoord,
  isChunkInRenderDistance,
  normalizeRenderDistance as normalizeRendererRenderDistance,
  renderDistanceChunkRadius,
  Renderer,
  resetChunkScopeSignature,
  writeRenderDistanceScopePosition,
} from "./render/renderer.js";
import {
  createSectionOcclusionDecisionTracker,
  shouldResetSectionOcclusionSamples,
} from "./render/occlusionDecision.js";
import { Input } from "./input/input.js";
import {
  ALL_ACTIONS,
  Action,
  DEFAULT_KEY_BINDINGS,
  HOTBAR_ACTIONS,
  cloneKeyBindings,
} from "./input/actions.js";
import { InputMode, isGuiInputMode } from "./input/modes.js";
import { Player } from "./systems/player.js";
import { raycastBlock } from "./systems/raycast.js";
import {
  beginStorageFrameStats,
  clearGame,
  createWorld,
  deleteWorld,
  duplicateWorld,
  getStorageStats,
  listWorldMetadata,
  loadChunkSectionRecordsForChunk,
  loadGame,
  loadGameById,
  renameWorld,
  recordChunkSectionLoadDeserialization,
  saveGame,
} from "./storage/save.js";
import {
  GRAPHICS_PRESETS,
  GRAPHICS_SETTING_SUPPORT,
  AUTO_GRAPHICS_PRESET,
  graphicsPresetSettings,
  loadGraphicsSettings,
  loadGameplaySettings,
  loadAudioSettings,
  normalizeGraphicsSettings,
  normalizeGameplaySettings,
  normalizeAudioSettings,
  saveGraphicsSettings,
  saveGameplaySettings,
  saveAudioSettings,
} from "./storage/settings.js";
import { Hud } from "./ui/hud.js";
import { InventoryUi } from "./ui/inventoryUi.js";
import {
  captureCanvasScreenshot,
  getCameraPerspective,
  getCameraPerspectiveLabel,
  nextCameraPerspectiveIndex,
  setHudVisible,
  toggleFullscreen as runFullscreenToggle,
} from "./ui/utilityActions.js";

const canvas = document.getElementById("game");
const CUSTOM_GRAPHICS_PRESET = "custom";
const loadingScreen = document.getElementById("loadingScreen");
const loadingTitle = document.getElementById("loadingTitle");
const loadingStatus = document.getElementById("loadingStatus");
const loadingProgressBar = document.getElementById("loadingProgressBar");
const loadingProgressText = document.getElementById("loadingProgressText");
installLoadingDiagnostics(buildBootstrapLoadingState);
const menu = document.getElementById("menu");
const deathOverlay = document.getElementById("deathOverlay");
const deathMessage = document.getElementById("deathMessage");
const respawnButton = document.getElementById("respawnButton");
const playButton = document.getElementById("playButton");
const saveButton = document.getElementById("saveButton");
const createWorldButton = document.getElementById("createWorldButton");
const loadWorldButton = document.getElementById("loadWorldButton");
const renameWorldButton = document.getElementById("renameWorldButton");
const duplicateWorldButton = document.getElementById("duplicateWorldButton");
const deleteWorldButton = document.getElementById("deleteWorldButton");
const worldListElement = document.getElementById("worldList");
const worldNameInput = document.getElementById("worldNameInput");
const worldSeedInput = document.getElementById("worldSeedInput");
const worldDetailElements = {
  name: document.getElementById("worldDetailName"),
  seed: document.getElementById("worldDetailSeed"),
  mode: document.getElementById("worldDetailMode"),
  difficulty: document.getElementById("worldDetailDifficulty"),
  updated: document.getElementById("worldDetailUpdated"),
  size: document.getElementById("worldDetailSize"),
};
const gameModeSelect = document.getElementById("gameModeSelect");
const difficultySelect = document.getElementById("difficultySelect");
const keepInventoryToggle = document.getElementById("keepInventoryToggle");
const graphicsPresetSelect = document.getElementById("graphicsPreset");
const graphicsInputs = {
  renderDistance: document.getElementById("renderDistanceInput"),
  simulationDistance: document.getElementById("simulationDistanceInput"),
  generationBudget: document.getElementById("generationBudgetInput"),
  decorationBudget: document.getElementById("decorationBudgetInput"),
  lightingBudget: document.getElementById("lightingBudgetInput"),
  meshBuildBudget: document.getElementById("meshBuildBudgetInput"),
  meshUploadBudget: document.getElementById("meshUploadBudgetInput"),
  saveBudget: document.getElementById("saveBudgetInput"),
  workerCount: document.getElementById("workerCountInput"),
  frameRateCap: document.getElementById("frameRateCapInput"),
  pixelRatioCap: document.getElementById("pixelRatioCapInput"),
};
const graphicsToggles = {
  particles: document.getElementById("particlesToggle"),
  fancyLeaves: document.getElementById("fancyLeavesToggle"),
  smoothLighting: document.getElementById("smoothLightingToggle"),
  clouds: document.getElementById("cloudsToggle"),
  weather: document.getElementById("weatherToggle"),
  fog: document.getElementById("fogToggle"),
  sectionOcclusion: document.getElementById("sectionOcclusionToggle"),
};
const CHUNK_SECTION_SAVE_BYTES_PER_RECORD_BUDGET = 24 * 1024;
const CHUNK_SECTION_SAVE_MS_PER_RECORD_BUDGET = 0.25;
const RETAINED_CLEANUP_SAVE_RECOVERY_FLOOR = 4;
const RETAINED_CLEANUP_SAVE_RECOVERY_CAP = 16;
const RETAINED_CLEANUP_SAVE_MAX_SERIALIZATION_MS = 2;
const controlsList = document.getElementById("controlsList");
const resetControlsButton = document.getElementById("resetControlsButton");
const gameplayInputs = {
  mouseSensitivity: document.getElementById("sensitivityInput"),
  fovDegrees: document.getElementById("fovInput"),
};
const gameplayToggles = {
  invertMouse: document.getElementById("invertMouseToggle"),
  viewBobbing: document.getElementById("viewBobbingToggle"),
};
const audioInputs = {
  masterVolume: document.getElementById("masterVolumeInput"),
  musicVolume: document.getElementById("musicVolumeInput"),
  sfxVolume: document.getElementById("sfxVolumeInput"),
};
const audioToggles = {
  muted: document.getElementById("muteToggle"),
};

const DEFAULT_HOTBAR = [
  ItemId.GRASS_BLOCK,
  ItemId.DIRT,
  ItemId.STONE,
  ItemId.OAK_LOG,
  ItemId.OAK_LEAVES,
  ItemId.SAND,
  ItemId.WATER,
  ItemId.COBBLESTONE,
  ItemId.OAK_PLANKS,
];
const CREATIVE_INVENTORY_CATEGORIES = getCreativeInventoryCategories();
const TEST_ENTITY_QUERY_PARAM = "testEntity";
const TERRAIN_QUALITY_TIER_INDEX = Object.freeze({
  low: 0,
  balanced: 1,
  medium: 1,
  high: 2,
});

const renderer = new Renderer(canvas);
const input = new Input(canvas);
const hud = new Hud();
const inventoryUi = new InventoryUi(document.getElementById("inventoryOverlay"), {
  onChange: () => refreshInventoryViews(),
  onClose: () => closeTopGui({ lockPointer: true }),
  onDrop: (stack) => dropItemStack(stack),
});
const simulationClock = new FixedTimestep();
const containerClock = new FixedTimestep();
const chunkGenerator = new ChunkGenerationWorkerClient({
  onError: (error) => console.warn("Chunk generation worker unavailable", error),
  allowSynchronousFallback: false,
});

const DEFAULT_FRAME_BUDGET_MS = frameRateCapIntervalMs(DEFAULT_FRAME_RATE_CAP);
const chunkWorkScheduler = new ChunkWorkScheduler({ frameBudgetMs: DEFAULT_FRAME_BUDGET_MS });
const sectionOcclusionDecisionTracker = createSectionOcclusionDecisionTracker();
const sectionOcclusionDecisionResetState = {
  initialized: false,
  renderDistance: null,
  preset: null,
  worldLoadGeneration: -1,
  activeWorldId: null,
  playerChunkX: 0,
  playerChunkZ: 0,
  cameraPerspectiveIndex: -1,
  yaw: 0,
  pitch: 0,
  fov: 0,
};
const GAMEPLAY_FRAME_PAUSE_THRESHOLD_SECONDS = 0.25;
const CHUNK_PRELOAD_AHEAD_RADIUS = DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS;
const CHUNK_PRELOAD_REQUESTS_PER_GENERATION_BUDGET = 2;
const CHUNK_PRELOAD_BACKLOG_CAP = DEFAULT_CHUNK_PRELOAD_BACKLOG_CAP;
const CHUNK_PRELOAD_IN_FLIGHT_CAP = DEFAULT_CHUNK_PRELOAD_IN_FLIGHT_CAP;
const RETAINED_CHUNK_COUNT_CAP = DEFAULT_RETAINED_CHUNK_COUNT_CAP;
const RETAINED_CHUNK_MEMORY_BYTES_CAP = DEFAULT_RETAINED_CHUNK_MEMORY_BYTES_CAP;
const CHUNK_UNLOAD_PRESSURE_HISTORY_SAMPLES = 8;
const CHUNK_UNLOAD_PRESSURE_MIN_SAMPLES = 4;
const CHUNK_UNLOAD_PRESSURE_FPS_DROP = 5;
const CHUNK_UNLOAD_PRESSURE_STABLE_RENDER_DELTA = 1;
const CHUNK_UNLOAD_PRESSURE_BUDGET_CAP = 8;
const CHUNK_PRELOAD_GENERATION_PRIORITY_BASE = 1_000_000;
const INITIAL_WORLD_LOAD_MIN_VISIBLE_MS = 350;
const INITIAL_WORLD_LOAD_READY_HOLD_FRAMES = 2;
const INITIAL_WORLD_LOAD_STORAGE_TIMEOUT_MS = 5000;
const INITIAL_WORLD_LOAD_MESH_STALL_TIMEOUT_MS = 5000;
const INITIAL_WORLD_LOAD_HARD_WARNING_MS = 20000;
const INITIAL_WORLD_LOAD_STORAGE_BUDGET = 4;
const INITIAL_WORLD_LOAD_GENERATION_BUDGET = 4;
const INITIAL_WORLD_LOAD_DECORATION_BUDGET = 4;
const INITIAL_WORLD_LOAD_LIGHTING_BUDGET = 128;
const INITIAL_WORLD_LOAD_MESH_BUILD_BUDGET = 4;
const INITIAL_WORLD_LOAD_MESH_UPLOAD_BUDGET = 4;

let selectedSlot = 0;
let world;
let player;
let target = null;
let fps = 0;
let lastFrame = performance.now();
let inputMode = InputMode.PAUSE;
let guiModeStack = [InputMode.PAUSE];
let loading = false;
let enterGameplayAfterInitialWorldLoad = false;
const initialWorldLoadState = {
  active: false,
  startedAt: 0,
  readyFrames: 0,
  progress: null,
  lightingDisplay: createInitialWorldLoadLightingDisplayState(),
  lastMeshProgressAt: 0,
  lastMeshSignature: "",
  meshStallFallbacks: 0,
  centerMeshFallbackApplied: false,
  storageTimeouts: 0,
  warningActive: false,
};
let debugVisible = false;
let performanceCaptureActive = false;
let performanceDiagnosticsSampleTimer = 0;
let lastFrameTimeMs = 0;
let lastFrameWorkTimeMs = 0;
let lastUpdateTimeMs = 0;
let lastRenderTimeMs = 0;
let lastSimulationSteps = 0;
let lastChunkLoadQueue = 0;
let lastGenerationTimeMs = 0;
let lastDecorationTimeMs = 0;
let lastLightingTimeMs = 0;
let lastStorageLoadStarts = 0;
let lastStorageLoadFailures = 0;
let lastStorageLoadApplies = 0;
let lastStorageLoadApplyMs = 0;
let chunkSectionRecordLoadFailures = 0;
let chunkSectionRecordLoadTimeouts = 0;
let lastStorageLoadTimeouts = 0;
let chunkSectionRecordLateSkips = 0;
let lastStorageLoadLateSkips = 0;
let lastChunkPreloadStorageStarts = 0;
let lastChunkPreloadRequests = 0;
let lastChunkPreloadBacklog = 0;
let lastChunkPreloadAdjacentStorageStarts = 0;
let lastChunkPreloadDirectionalStorageStarts = 0;
let lastChunkPreloadAdjacentRequests = 0;
let lastChunkPreloadDirectionalRequests = 0;
let lastChunkPreloadStorageDrops = 0;
let lastChunkPreloadGenerationCancels = 0;
let lastChunkPreloadDirectionSource = "none";
let lastChunkLazyPreloadPlan = createLazyPreloadPlan();
let chunkPreloadAttemptKeys = new Set();
let chunkPreloadHitKeys = new Set();
let lastHardRenderBacklog = createHardRenderBacklogStats();
let lastPreloadBacklog = createPreloadBacklogStats();
let lastChunkRetentionPressure = null;
let lastChunkUnloadPressure = createChunkUnloadPressureStats();
const chunkUnloadPressureHistory = [];
const frameRequiredWorkerChunkKeys = new Set();
let lastGenerationStarts = 0;
let lastDecorationProcessed = 0;
let lastLightingProcessed = 0;
let lastUnloadProcessed = 0;
let retainedCleanupSaveInFlight = false;
let chunkWorkDecision = chunkWorkScheduler.getState();
let overBudgetFrameCount = 0;
let renderLatencyFrame = 0;
let hudVisible = true;
let pendingScreenshot = false;
let cameraPerspectiveIndex = 0;
let activeWorldId = "default";
let selectedWorldId = null;
let worldMetadataList = [];
let chunkSectionStorageRequired = false;
let worldLoadGeneration = 0;
let loadedChunkSectionRecordChunks = new Set();
let pendingChunkSectionRecordChunks = new Set();
let pendingChunkSectionRecordLanes = new Map();
let queuedChunkSectionRecordResults = [];
let queuedChunkSectionRecordResultHead = 0;
let queuedChunkSectionRecordResultChunks = new Set();
let queuedChunkSectionRecordResultLanes = new Map();
const chunkPriorityOffsetCache = new ChunkPriorityOffsetCache();
const autoGraphicsTuner = createAutoGraphicsTunerState();
const hardScopeLatencyTracker = createChunkPipelineLatencyTracker();
const immediateFovLatencyTracker = createChunkPipelineLatencyTracker();
let graphicsSettings = loadGraphicsSettings();
let gameplaySettings = loadGameplaySettings();
let audioSettings = loadAudioSettings();
let breakState = createEmptyBreakState();
let bowChargeState = createEmptyBowChargeState();
let activeContainer = null;
let gameMode = DEFAULT_GAME_MODE;
let difficulty = DEFAULT_DIFFICULTY;
let keepInventory = DEFAULT_KEEP_INVENTORY;
const frameLookDirection = [0, 0, 1];
const framePreloadDirection = [0, 0, 1];
const frameEyePosition = [0, 0, 0];
const framePreloadMeshCandidates = [];
const frameImmediateFovVelocityDirection = [0, 0, 0];
const frameImmediateFovPriorityContext = {
  centerChunkX: 0,
  centerChunkZ: 0,
  centerViewDx: null,
  centerViewDz: null,
  centerViewRadius: 0,
  predictedDx: null,
  predictedDz: null,
  predictedRadius: 0,
  nearRadius: 1,
  nearFrustumRadius: 2,
  nearFrustumDotMin: 0.2,
  forwardRadius: 2,
  forwardDotMin: 0.45,
  velocityDirection: frameImmediateFovVelocityDirection,
  velocityDotMin: 0.55,
};
const CHUNK_STORAGE_LANE_REQUIRED_VISIBLE = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
const CHUNK_STORAGE_LANE_PRELOAD = CHUNK_WORK_LANE_PRELOAD;
const frameRaycastTarget = {
  x: 0,
  y: 0,
  z: 0,
  id: BlockId.AIR,
  metadata: 0,
  distance: 0,
  place: { x: 0, y: 0, z: 0 },
  normal: [0, 0, 0],
};
const frameCameraOptions = { fov: Math.PI / 3 };
const frameCamera = {
  position: [0, 0, 0],
  yaw: 0,
  pitch: 0,
  fov: Math.PI / 3,
};
const frameQueueOptions = {
  priorityPosition: null,
  priorityDirection: frameLookDirection,
  priorityContext: frameImmediateFovPriorityContext,
};
const frameRenderOptions = {
  meshBuildBudget: 0,
  meshUploadSectionBudget: 0,
  renderDistance: 0,
  entityRenderDistance: 0,
  pixelRatioCap: 1,
  fancyLeaves: true,
  smoothLighting: true,
  clouds: true,
  weather: true,
  fog: true,
  sectionOcclusion: false,
  sectionOcclusionRequested: false,
  sectionOcclusionDecisionReason: "disabled-setting",
  collectDiagnostics: false,
  sampleMeshLightHandoffDiagnostics: false,
  breakOverlay: null,
  preloadMeshCandidates: framePreloadMeshCandidates,
  allowPreloadMeshBuild: true,
  allowPreloadMeshUpload: false,
  preloadMeshBuildPausedReason: "none",
  preloadUploadBoundaryRadiusChunks: 1,
  stationaryPreloadUpload: false,
  preloadUploadPressureThrottle: false,
  requiredBacklog: 0,
  priorityContext: frameImmediateFovPriorityContext,
};
const frameHudUpdate = {
  fps: 0,
  player: null,
  chunkCount: 0,
  targetId: BlockId.AIR,
  debug: null,
  dt: 0,
};
const framePlayerUpdateRules = {
  gameMode: DEFAULT_GAME_MODE,
  difficulty: DEFAULT_DIFFICULTY,
  mouseSensitivity: 1,
  invertMouse: false,
};
const frameWorldUpdateOptions = {
  activeCenter: null,
  entitySimulationDistance: 0,
  player: null,
  gameMode: DEFAULT_GAME_MODE,
  difficulty: DEFAULT_DIFFICULTY,
};
const frameWeatherState = {};
const frameChunkLoadOptions = {
  priorityDirection: frameLookDirection,
  priorityContext: frameImmediateFovPriorityContext,
};
const frameChunkPreloadStartStats = {
  adjacentStorageStarts: 0,
  directionalStorageStarts: 0,
  adjacentGenerationRequests: 0,
  directionalGenerationRequests: 0,
};
const frameEnsureChunksOptions = {
  canCreateChunk: null,
  priorityDirection: frameLookDirection,
  priorityContext: frameImmediateFovPriorityContext,
};
const frameChunkGeneratorPumpOptions = {
  canCreateChunk: null,
};
const framePruneChunksOptions = {
  maxUnloads: 0,
};
const breakOverlayScratch = {
  stage: 0,
  progress: 0,
};

applyWorkerSettings();
initializeGameRulesUi();
initializeGraphicsSettingsUi();
initializeControlsUi();
initializeGameplaySettingsUi();
initializeAudioSettingsUi();
document.addEventListener("keydown", handleInventoryKeyDown);
loadInitialGame();
requestAnimationFrame(tick);

playButton.addEventListener("click", () => {
  handlePrimaryMenuAction();
});

respawnButton?.addEventListener("click", () => {
  respawnPlayer();
});

saveButton.addEventListener("click", () => {
  persist();
});

createWorldButton?.addEventListener("click", () => createSelectedWorld({ enterGameplayAfterLoad: true }));
loadWorldButton?.addEventListener("click", () => loadSelectedWorld({ enterGameplayAfterLoad: true }));
renameWorldButton?.addEventListener("click", () => renameSelectedWorld());
duplicateWorldButton?.addEventListener("click", () => duplicateSelectedWorld());
deleteWorldButton?.addEventListener("click", () => deleteSelectedWorld());

async function refreshWorldList(preferredWorldId = selectedWorldId || activeWorldId) {
  try {
    worldMetadataList = await listWorldMetadata();
  } catch (error) {
    console.error(error);
    worldMetadataList = [];
    hud.setSaveMessage("World list failed");
  }

  selectedWorldId = worldMetadataList.some((metadata) => metadata.id === preferredWorldId)
    ? preferredWorldId
    : (worldMetadataList[0]?.id ?? null);
  renderWorldList();
}

function renderWorldList() {
  if (!worldListElement) return;
  worldListElement.textContent = "";

  if (worldMetadataList.length === 0) {
    const empty = document.createElement("div");
    empty.className = "world-empty";
    empty.textContent = "No local worlds";
    worldListElement.append(empty);
  } else {
    for (const metadata of worldMetadataList) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "world-list-item";
      button.classList.toggle("selected", metadata.id === selectedWorldId);
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(metadata.id === selectedWorldId));
      button.innerHTML = `
        <span>${escapeHtml(metadata.name || "New World")}</span>
        <small>${formatWorldDate(metadata.updatedAt)} · ${formatBytes(metadata.sizeEstimateBytes)}</small>
      `;
      button.addEventListener("click", () => {
        selectedWorldId = metadata.id;
        renderWorldList();
      });
      worldListElement.append(button);
    }
  }

  const selected = selectedWorldMetadata();
  if (worldDetailElements.name) worldDetailElements.name.textContent = selected?.name || "No world selected";
  if (worldDetailElements.seed) worldDetailElements.seed.textContent = selected ? String(selected.seed) : "-";
  if (worldDetailElements.mode) worldDetailElements.mode.textContent = selected ? capitalize(selected.gameMode) : "-";
  if (worldDetailElements.difficulty) worldDetailElements.difficulty.textContent = selected ? capitalize(selected.difficulty) : "-";
  if (worldDetailElements.updated) worldDetailElements.updated.textContent = selected ? formatWorldDate(selected.updatedAt) : "-";
  if (worldDetailElements.size) worldDetailElements.size.textContent = selected ? formatBytes(selected.sizeEstimateBytes) : "-";
  if (worldNameInput) worldNameInput.value = selected?.name || "New World";

  const hasSelection = Boolean(selected);
  loadWorldButton.disabled = loading || !hasSelection;
  renameWorldButton.disabled = loading || !hasSelection;
  duplicateWorldButton.disabled = loading || !hasSelection;
  deleteWorldButton.disabled = loading || !hasSelection;
  updateMenuActionState();
}

function selectedWorldMetadata() {
  return worldMetadataList.find((metadata) => metadata.id === selectedWorldId) ?? null;
}

function updateMenuActionState() {
  const hasLoadedWorld = Boolean(world && player);
  const hasSelection = Boolean(selectedWorldMetadata());
  if (playButton) {
    playButton.textContent = hasLoadedWorld ? "Play" : "Play Selected World";
    playButton.disabled = loading || (!hasLoadedWorld && !selectedWorldId);
  }
  if (loadWorldButton) loadWorldButton.disabled = loading || !hasSelection;
  if (renameWorldButton) renameWorldButton.disabled = loading || !hasSelection;
  if (duplicateWorldButton) duplicateWorldButton.disabled = loading || !hasSelection;
  if (deleteWorldButton) deleteWorldButton.disabled = loading || !hasSelection;
  if (saveButton) {
    saveButton.disabled = loading || !hasLoadedWorld;
  }
}

async function createSelectedWorld({ enterGameplayAfterLoad = true } = {}) {
  loading = true;
  updateMenuActionState();
  showLoadingScreen("Loading world", "Preparing level", null);
  try {
    const metadata = await createWorld({
      name: worldNameInput?.value || "New World",
      seed: parseWorldSeed(worldSeedInput?.value),
      terrainQuality: graphicsSettings.terrainQuality,
      gameMode: normalizeGameMode(gameModeSelect?.value ?? gameMode),
      difficulty: normalizeDifficulty(difficultySelect?.value ?? difficulty),
      keepInventory: normalizeKeepInventory(keepInventoryToggle?.checked ?? keepInventory),
    });
    await refreshWorldList(metadata.id);
    enterGameplayAfterInitialWorldLoad = Boolean(enterGameplayAfterLoad);
    boot(await loadGameById(metadata.id));
    if (!enterGameplayAfterInitialWorldLoad) openGuiMode(InputMode.PAUSE);
    hud.showNotice("World created");
  } catch (error) {
    console.error(error);
    enterGameplayAfterInitialWorldLoad = false;
    hud.setSaveMessage("Create failed");
    hideLoadingScreen();
  } finally {
    loading = false;
    updateMenuActionState();
  }
}

async function loadSelectedWorld({ enterGameplayAfterLoad = false } = {}) {
  if (!selectedWorldId) {
    hud.showNotice("Create or select a world");
    return;
  }
  loading = true;
  updateMenuActionState();
  showLoadingScreen("Loading world", "Reading save", null);
  try {
    const save = await loadGameById(selectedWorldId);
    if (!save) {
      enterGameplayAfterInitialWorldLoad = false;
      hideLoadingScreen();
      await refreshWorldList(null);
      hud.showNotice("World not found");
      return;
    }
    enterGameplayAfterInitialWorldLoad = Boolean(enterGameplayAfterLoad);
    boot(save);
    if (!enterGameplayAfterInitialWorldLoad) openGuiMode(InputMode.PAUSE);
  } catch (error) {
    console.error(error);
    enterGameplayAfterInitialWorldLoad = false;
    hud.setSaveMessage("Load failed");
    hideLoadingScreen();
  } finally {
    loading = false;
    updateMenuActionState();
  }
}

async function renameSelectedWorld() {
  if (!selectedWorldId) return;
  const current = selectedWorldMetadata();
  const name = window.prompt("Rename world", current?.name || "New World");
  if (!name) return;
  const metadata = await renameWorld(selectedWorldId, name);
  if (!metadata) return;
  await refreshWorldList(metadata.id);
  hud.showNotice("World renamed");
}

async function duplicateSelectedWorld() {
  if (!selectedWorldId) return;
  const metadata = await duplicateWorld(selectedWorldId);
  if (!metadata) return;
  await refreshWorldList(metadata.id);
  hud.showNotice("World duplicated");
}

async function deleteSelectedWorld() {
  if (!selectedWorldId) return;
  const metadata = selectedWorldMetadata();
  if (!window.confirm(`Delete "${metadata?.name || "this world"}"? This cannot be undone.`)) return;
  const deletedId = selectedWorldId;
  await deleteWorld(deletedId);
  await refreshWorldList(activeWorldId === deletedId ? null : selectedWorldId);
  if (activeWorldId === deletedId) {
    unloadActiveWorldToMenu();
  }
  hud.showNotice("World deleted");
}

function unloadActiveWorldToMenu() {
  if (world) {
    renderer.disposeWorld(world);
  }

  world = null;
  player = null;
  target = null;
  activeWorldId = "default";
  loading = false;
  enterGameplayAfterInitialWorldLoad = false;
  initialWorldLoadState.active = false;
  chunkSectionStorageRequired = false;
  worldLoadGeneration += 1;
  loadedChunkSectionRecordChunks = new Set();
  pendingChunkSectionRecordChunks = new Set();
  pendingChunkSectionRecordLanes = new Map();
  queuedChunkSectionRecordResults = [];
  queuedChunkSectionRecordResultHead = 0;
  queuedChunkSectionRecordResultChunks = new Set();
  queuedChunkSectionRecordResultLanes = new Map();
  lastChunkLazyPreloadPlan = createLazyPreloadPlan();
  chunkPreloadAttemptKeys = new Set();
  chunkPreloadHitKeys = new Set();
  lastChunkRetentionPressure = null;
  resetChunkUnloadPressureTrend();
  frameRequiredWorkerChunkKeys.clear();
  chunkGenerator.reset(null);
  chunkWorkScheduler.reset();
  chunkWorkDecision = chunkWorkScheduler.getState();
  hideLoadingScreen();
  simulationClock.reset();
  containerClock.reset();
  activeContainer = null;
  guiModeStack = [];
  if (inventoryUi.isOpen()) inventoryUi.close();
  hud.setHotbar(Array(9).fill(null), -1);
  hud.setSaveMessage("No world loaded");
  setInputMode(InputMode.PAUSE);
  updateMenuActionState();
}

function parseWorldSeed(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return Date.now() & 0x7fffffff;
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) return numeric | 0;
  let hash = 0;
  for (let index = 0; index < trimmed.length; index += 1) {
    hash = Math.imul(hash ^ trimmed.charCodeAt(index), 16777619);
  }
  return hash & 0x7fffffff;
}

function formatWorldDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Never";
  return date.toLocaleString();
}

function formatBytes(value) {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  }[character]));
}

function initializeGameRulesUi() {
  syncGameRulesUi();

  gameModeSelect?.addEventListener("change", () => {
    const nextGameMode = normalizeGameMode(gameModeSelect.value);
    gameModeSelect.value = nextGameMode;
    hud.showNotice(`New worlds: ${capitalize(nextGameMode)} mode`);
  });

  difficultySelect?.addEventListener("change", () => {
    const nextDifficulty = normalizeDifficulty(difficultySelect.value);
    difficulty = nextDifficulty;
    difficultySelect.value = nextDifficulty;
    hud.showNotice(`${capitalize(nextDifficulty)} difficulty`);
  });

  keepInventoryToggle?.addEventListener("change", () => {
    keepInventory = normalizeKeepInventory(keepInventoryToggle.checked);
    hud.showNotice(`Keep inventory ${keepInventory ? "on" : "off"}`);
  });
}

function syncGameRulesUi() {
  if (gameModeSelect) gameModeSelect.value = gameMode;
  if (difficultySelect) difficultySelect.value = difficulty;
  if (keepInventoryToggle) keepInventoryToggle.checked = keepInventory;
}

function initializeGraphicsSettingsUi() {
  syncGraphicsSettingsUi();

  graphicsPresetSelect?.addEventListener("change", () => {
    const presetId = graphicsPresetSelect.value;
    if (presetId === CUSTOM_GRAPHICS_PRESET) {
      setGraphicsSettings({
        ...graphicsSettings,
        preset: CUSTOM_GRAPHICS_PRESET,
      });
      return;
    }
    if (!GRAPHICS_PRESETS[presetId]) return;

    setGraphicsSettings(graphicsPresetSettings(presetId));
  });

  for (const [key, inputElement] of Object.entries(graphicsInputs)) {
    inputElement?.addEventListener("change", () => {
      setGraphicsSettings({
        ...graphicsSettings,
        [key]: Number(inputElement.value),
      });
    });
  }

  for (const [key, inputElement] of Object.entries(graphicsToggles)) {
    inputElement?.addEventListener("change", () => {
      setGraphicsSettings({
        ...graphicsSettings,
        [key]: inputElement.checked,
      });
    });
  }
}

function setGraphicsSettings(nextSettings) {
  const previousSettings = graphicsSettings;
  graphicsSettings = normalizeGraphicsSettings(nextSettings);
  saveGraphicsSettings(graphicsSettings);
  if (previousSettings.preset !== graphicsSettings.preset) {
    resetAutoGraphicsTunerState(autoGraphicsTuner);
  }
  if (
    previousSettings.preset !== graphicsSettings.preset ||
    previousSettings.sectionOcclusion !== graphicsSettings.sectionOcclusion
  ) {
    sectionOcclusionDecisionTracker.reset();
  }
  applyWorkerSettings();
  if (settingsAffectChunkMeshes(previousSettings, graphicsSettings)) {
    markLoadedChunkMeshesDirty();
  }
  syncGraphicsSettingsUi();
}

function applyWorkerSettings() {
  const allocation = workerAllocation(graphicsSettings.workerCount);
  chunkGenerator.setWorkerCount(allocation.generation, {
    cacheLimit: allocation.generation,
  });
  renderer.setMeshWorkerCount(allocation.mesh);
}

function workerAllocation(workerCount) {
  const hardware = Math.max(1, Math.floor(globalThis.navigator?.hardwareConcurrency ?? 1));
  const requested = Math.max(2, Math.floor(Number(workerCount) || GRAPHICS_PRESETS.medium.workerCount));
  const total = Math.min(hardware, requested);
  const mesh = total > 1 ? Math.max(1, Math.ceil(total / 2)) : 0;
  return {
    total,
    generation: Math.max(1, total - mesh),
    mesh,
  };
}

function baseChunkWorkBudgets() {
  return {
    generation: graphicsSettings.generationBudget,
    decoration: graphicsSettings.decorationBudget,
    lighting: graphicsSettings.lightingBudget,
    meshBuild: graphicsSettings.meshBuildBudget,
    meshUpload: graphicsSettings.meshUploadBudget,
    save: graphicsSettings.saveBudget,
    load: graphicsSettings.generationBudget,
    unload: graphicsSettings.generationBudget,
  };
}

function initialWorldLoadWorkBudgets(baseBudgets = baseChunkWorkBudgets()) {
  return {
    ...baseBudgets,
    load: Math.max(INITIAL_WORLD_LOAD_STORAGE_BUDGET, CHUNK_LOADS_PER_FRAME, baseBudgets.load ?? 0),
    generation: Math.max(INITIAL_WORLD_LOAD_GENERATION_BUDGET, CHUNK_LOADS_PER_FRAME, baseBudgets.generation ?? 0),
    decoration: Math.max(INITIAL_WORLD_LOAD_DECORATION_BUDGET, CHUNK_DECORATIONS_PER_FRAME, baseBudgets.decoration ?? 0),
    lighting: Math.max(INITIAL_WORLD_LOAD_LIGHTING_BUDGET, CHUNK_LIGHTS_PER_FRAME, baseBudgets.lighting ?? 0),
    meshBuild: Math.max(INITIAL_WORLD_LOAD_MESH_BUILD_BUDGET, CHUNK_MESHES_PER_FRAME, baseBudgets.meshBuild ?? 0),
    meshUpload: Math.max(INITIAL_WORLD_LOAD_MESH_UPLOAD_BUDGET, CHUNK_MESHES_PER_FRAME, baseBudgets.meshUpload ?? 0),
    unload: 0,
  };
}

function activeChunkWorkBudgets() {
  return chunkWorkDecision?.budgets ?? baseChunkWorkBudgets();
}

function activePreloadChunkWorkBudgets(workBudgets = activeChunkWorkBudgets()) {
  if (chunkWorkDecision?.preloadBudgets) return chunkWorkDecision.preloadBudgets;
  return {
    load: workBudgets.load ?? 0,
    generation: workBudgets.generation ?? 0,
  };
}

function updateChunkWorkSchedule() {
  if (!world || !player) return chunkWorkScheduler.getState();

  const baseBudgets = baseChunkWorkBudgets();
  const renderStats = renderer.getStats ? renderer.getStats() : {};
  const lightStats = world.getLightStats
    ? world.getLightStats({ includeExpensive: false })
    : {};
  const generationStats = chunkGenerator.getStats(world);
  if (initialWorldLoadState.active) {
    return createInitialWorldLoadWorkDecision(baseBudgets, renderStats, generationStats);
  }
  const frameBudgetMs = currentFrameBudgetMs();
  const schedulerFrameTimeMs = effectiveChunkSchedulerFrameTimeMs({
    frameIntervalMs: lastFrameTimeMs,
    frameWorkTimeMs: lastFrameWorkTimeMs,
    frameBudgetMs,
  });
  const inputState = chunkSchedulerInputState();
  const gameplayActive = inputMode === InputMode.GAMEPLAY;
  const hardRenderBacklog = gameplayActive
    ? countHardRenderBacklog(player.position, graphicsSettings.renderDistance, renderStats, {
      priorityDirection: frameLookDirection,
      priorityContext: frameImmediateFovPriorityContext,
    })
    : createHardRenderBacklogStats();
  const preloadBacklog = gameplayActive
    ? countPreloadBacklog(
      player.position,
      graphicsSettings.renderDistance,
      CHUNK_PRELOAD_AHEAD_RADIUS,
      framePreloadDirection,
      frameImmediateFovPriorityContext,
    )
    : createPreloadBacklogStats();
  const retentionPressure = gameplayActive
    ? currentChunkRetentionPressure(renderStats)
    : null;
  lastChunkRetentionPressure = retentionPressure;
  if (gameplayActive) {
    lastChunkUnloadPressure = updateChunkUnloadPressureTrend(renderStats);
  } else {
    resetChunkUnloadPressureTrend();
  }
  lastHardRenderBacklog = hardRenderBacklog;
  lastPreloadBacklog = preloadBacklog;
  const storageLoadQueued = gameplayActive ? hardRenderBacklog.storageQueued : 0;
  const storageLoadInFlight = gameplayActive ? hardRenderBacklog.storageInFlight : 0;
  const unloadStats = world.getUnloadStats?.() ?? {};
  const saveStats = world.getSaveStats?.({ refresh: false }) ?? {};
  const terrainGpuPressure = terrainGpuMemoryPressureForBudget(renderStats, retentionPressure);
  const unloadQueued = Math.max(
    Number(unloadStats.queue ?? 0) || 0,
    Number(retentionPressure?.retainedOverTarget ?? 0) || 0,
    (Number(retentionPressure?.retainedMemoryOverTargetBytes ?? 0) || 0) > 0 ? 1 : 0,
    terrainGpuPressure.terrainGpuMemoryOverTargetBytes > 0 ? 1 : 0,
  );
  const saveRecoveryQueued = Math.max(
    Number(unloadStats.retainedCleanupSavePriorityRecords ?? 0) || 0,
    Number(saveStats.retainedCleanupPriorityRecords ?? 0) || 0,
  );
  const gpuReleaseQueued = terrainGpuPressure.terrainGpuMemoryOverTargetBytes > 0 ||
    (unloadQueued > 0 && (Number(renderStats.gpuTerrainBufferRetainedBytes ?? 0) || 0) > 0)
    ? 1
    : 0;

  return chunkWorkScheduler.update({
    preset: graphicsSettings.preset,
    baseBudgets,
    frameTimeMs: schedulerFrameTimeMs,
    frameBudgetMs,
    playerSpeed: playerHorizontalSpeed(),
    inputActive: inputState.inputActive,
    movementInputActive: inputState.movementInputActive,
    gameplayActive,
    queues: {
      generationQueued: world.generationQueue?.length ?? generationStats.queued ?? 0,
      generationInFlight: generationStats.inFlight ?? 0,
      generationWorkerCount: generationStats.workerCount ?? 0,
      decorationQueued: world.decorationQueue?.length ?? 0,
      lightingQueued: lightStats.queue ?? world.getLightQueueSize?.() ?? 0,
      interactiveLightingQueued: lightStats.interactiveQueue ?? 0,
      meshQueued: renderStats.meshQueue ?? 0,
      meshRepairQueued: renderStats.meshRepairQueued ?? 0,
      meshUploadQueued: renderStats.meshUploadQueue ?? 0,
      meshUploadRepairQueued: renderStats.meshUploadRepairQueue ?? 0,
      interactiveRepairQueued: Math.max(
        renderStats.meshInteractiveRepairQueued ?? 0,
        renderStats.meshUploadInteractiveQueue ?? 0,
      ),
      meshInFlight: renderStats.meshWorkerInFlight ?? 0,
      meshWorkerCount: renderStats.meshWorkerCount ?? 0,
      hardStorageQueued: hardRenderBacklog.storageMissing,
      hardGenerationQueued: hardRenderBacklog.generationMissing,
      hardDecorationQueued: hardRenderBacklog.decorationMissing,
      hardLightingQueued: hardRenderBacklog.lightingMissing,
      boundaryRequiredLightingQueued: lightStats.boundaryHardScopeQueue ?? 0,
      hardMeshQueued: hardRenderBacklog.meshMissing,
      hardMeshUploadQueued: hardRenderBacklog.uploadQueuedSections,
      preloadStorageQueued: preloadBacklog.storage,
      preloadGenerationQueued: preloadBacklog.generation,
      preloadLightingQueued: lightStats.preloadQueue ?? 0,
      saveQueued: world.saveQueue?.length ?? 0,
      storageLoadQueued,
      storageLoadInFlight,
      storageLoadBudget: baseBudgets.load,
      unloadQueued,
      saveRecoveryQueued,
      gpuReleaseQueued,
    },
    pressure: {
      retainedChunksOverTarget: retentionPressure?.retainedOverTarget ?? 0,
      retainedMemoryOverTargetBytes: retentionPressure?.retainedMemoryOverTargetBytes ?? 0,
      terrainGpuMemoryOverTargetBytes: terrainGpuPressure.terrainGpuMemoryOverTargetBytes,
      estimatedChunkBytes: retentionPressure?.estimatedChunkBytes ?? ESTIMATED_RETAINED_CHUNK_BYTES,
    },
  });
}

function createInitialWorldLoadWorkDecision(baseBudgets, renderStats = {}, generationStats = {}) {
  const budgets = initialWorldLoadWorkBudgets(baseBudgets);
  const storageLoadQueued = player
    ? countChunkSectionRecordLoadBacklog(player.position, INITIAL_CHUNK_RADIUS, {
      requiredRenderScope: false,
    })
    : 0;
  const generationQueued = Math.max(world.generationQueue?.length ?? 0, generationStats.queued ?? 0);
  const pending = (
    generationQueued +
    (generationStats.inFlight ?? 0) +
    (world.decorationQueue?.length ?? 0) +
    (world.getLightQueueSize?.() ?? 0) +
    (renderStats.meshQueue ?? 0) +
    (renderStats.meshUploadQueue ?? 0) +
    storageLoadQueued +
    pendingChunkSectionRecordChunks.size
  ) > 0;

  return {
    state: "startup",
    tier: "startup",
    tierIndex: 4,
    reason: "initial-world-load",
    preset: graphicsSettings.preset,
    budgets,
    baseBudgets: { ...baseBudgets },
    presetBudgets: { ...baseBudgets },
    frameBudgetMs: currentFrameBudgetMs(),
    frameTimeMs: lastFrameWorkTimeMs,
    playerSpeed: playerHorizontalSpeed(),
    inputActive: false,
    movementInputActive: false,
    movingFast: false,
    stationary: true,
    saturated: false,
    pending,
    stationaryFrames: 0,
    underBudgetFrames: 0,
    overBudgetFrames: 0,
    requiredBudgets: {
      load: budgets.load,
      generation: budgets.generation,
      decoration: budgets.decoration,
      lighting: budgets.lighting,
      meshBuild: budgets.meshBuild,
      meshUpload: budgets.meshUpload,
    },
    preloadBudgets: {
      load: 0,
      generation: 0,
      lighting: 0,
    },
    laneBudgets: {
      total: { ...budgets },
      requiredVisible: {
        load: budgets.load,
        generation: budgets.generation,
        decoration: budgets.decoration,
        lighting: budgets.lighting,
        meshBuild: budgets.meshBuild,
        meshUpload: budgets.meshUpload,
      },
      preload: {
        load: 0,
        generation: 0,
        decoration: 0,
        lighting: 0,
        meshBuild: 0,
        meshUpload: 0,
      },
      background: {
        load: 0,
        generation: 0,
        decoration: 0,
        lighting: 0,
        meshBuild: 0,
        meshUpload: 0,
        save: budgets.save,
        unload: budgets.unload,
      },
    },
    lightingLaneBudgets: {
      total: budgets.lighting,
      requiredVisible: budgets.lighting,
      boundaryRequired: budgets.lighting,
      dirtySaveConsistency: 0,
      preload: 0,
      nonCritical: 0,
    },
  };
}

function chunkSchedulerInputState() {
  const movementInputActive = [
    Action.FORWARD,
    Action.BACK,
    Action.LEFT,
    Action.RIGHT,
    Action.JUMP,
    Action.SNEAK,
    Action.SPRINT,
  ].some((action) => input.isActionDown(action));
  const pointerActive = Math.abs(input.mouseDX ?? 0) > 0 ||
    Math.abs(input.mouseDY ?? 0) > 0 ||
    Math.abs(input.wheelDelta ?? 0) > 0;
  const mouseActive = (input.mouseButtons?.size ?? 0) > 0;
  const actionActive = (input.actionDown?.size ?? 0) > 0;
  return {
    movementInputActive,
    inputActive: movementInputActive || pointerActive || mouseActive || actionActive,
  };
}

function playerHorizontalSpeed() {
  return Math.hypot(player?.velocity?.[0] ?? 0, player?.velocity?.[2] ?? 0);
}

function currentFrameBudgetMs() {
  return frameRateCapIntervalMs(graphicsSettings?.frameRateCap ?? DEFAULT_FRAME_RATE_CAP);
}

function maybeUpdateAutoGraphicsSettings() {
  if (inputMode !== InputMode.GAMEPLAY) return;

  const renderStats = renderer.getStats ? renderer.getStats() : {};
  const result = updateAutoGraphicsTuner(autoGraphicsTuner, {
    settings: graphicsSettings,
    frameTimeMs: lastFrameTimeMs,
    frameWorkTimeMs: lastFrameWorkTimeMs,
    frameBudgetMs: currentFrameBudgetMs(),
    queuePressure: autoGraphicsQueuePressure(renderStats),
  });
  if (!result.changed) return;

  setGraphicsSettings(result.settings);
  hud.showNotice(`Auto graphics: ${autoGraphicsTierLabel(graphicsSettings)} (${result.reason})`);
}

function autoGraphicsQueuePressure(renderStats = {}) {
  if (!world) return 0;
  const generationQueued = world.generationQueue?.length ?? 0;
  const lightingQueued = world.getLightQueueSize?.() ?? 0;
  const decorationQueued = world.decorationQueue?.length ?? 0;
  const meshQueued = Number(renderStats.meshQueue ?? 0);
  const uploadQueued = Number(renderStats.meshUploadQueue ?? 0);
  const storageQueued = player
    ? countChunkSectionRecordLoadBacklog(player.position, graphicsSettings.renderDistance)
    : 0;
  return (
    generationQueued / 24 +
    decorationQueued / 48 +
    lightingQueued / 512 +
    meshQueued / 24 +
    uploadQueued / 16 +
    storageQueued / 24
  );
}

function autoGraphicsTierLabel(settings = graphicsSettings) {
  if (settings.preset !== AUTO_GRAPHICS_PRESET) return graphicsPresetLabel(settings.preset);
  return `tier ${settings.autoTier ?? 0}`;
}

function graphicsPresetLabel(preset) {
  const presetId = preset ?? CUSTOM_GRAPHICS_PRESET;
  if (presetId === CUSTOM_GRAPHICS_PRESET) return "Custom";
  return GRAPHICS_PRESETS[presetId]?.label ?? capitalize(presetId);
}

function settingsAffectChunkMeshes(previousSettings, nextSettings) {
  return previousSettings.fancyLeaves !== nextSettings.fancyLeaves ||
    previousSettings.smoothLighting !== nextSettings.smoothLighting;
}

function markLoadedChunkMeshesDirty() {
  if (!world) return;

  for (const chunk of world.chunks.values()) {
    renderer.cancelMeshJobForChunk(chunk);
    chunk.markDirty(SectionDirtyFlag.RENDER);
    chunk.forEachAllocatedSection((section) => {
      section.markDirty(SectionDirtyFlag.RENDER);
    });
  }
}

function syncGraphicsSettingsUi() {
  if (graphicsPresetSelect) {
    const presetHasVisibleOption = Array.from(graphicsPresetSelect.options || [])
      .some((option) => option.value === graphicsSettings.preset);
    graphicsPresetSelect.value = presetHasVisibleOption
      ? graphicsSettings.preset
      : CUSTOM_GRAPHICS_PRESET;
  }

  for (const [key, inputElement] of Object.entries(graphicsInputs)) {
    if (!inputElement) continue;
    inputElement.value = String(graphicsSettings[key]);
  }

  for (const [key, inputElement] of Object.entries(graphicsToggles)) {
    if (!inputElement) continue;
    const supported = GRAPHICS_SETTING_SUPPORT[key] !== false;
    const label = inputElement.closest?.("label");
    inputElement.checked = supported && Boolean(graphicsSettings[key]);
    inputElement.disabled = !supported;
    inputElement.title = supported ? "" : "Not implemented yet";
    label?.classList?.toggle("unsupported", !supported);
    label?.setAttribute?.("aria-disabled", supported ? "false" : "true");
    if (label) label.title = supported ? "" : "Not implemented yet";
  }
}

function initializeControlsUi() {
  renderControlsList();
  resetControlsButton?.addEventListener("click", () => {
    input.setKeyBindings(cloneKeyBindings(DEFAULT_KEY_BINDINGS));
    renderControlsList();
    hud.showNotice("Controls reset");
  });
}

function renderControlsList() {
  if (!controlsList) return;
  controlsList.textContent = "";

  for (const action of ALL_ACTIONS) {
    const row = document.createElement("div");
    row.className = "control-row";
    const label = document.createElement("span");
    label.textContent = controlLabel(action);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = bindingLabel(input.keyBindings[action]?.[0]);
    button.addEventListener("click", () => beginRebinding(action, button));
    row.append(label, button);
    controlsList.append(row);
  }
}

function beginRebinding(action, button) {
  button.textContent = "Press key or mouse";
  const finish = (binding) => {
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("mousedown", onMouseDown, true);
    if (!binding) {
      renderControlsList();
      return;
    }
    const previousBindings = input.keyBindings[action] ?? [];
    const secondaryBindings = previousBindings
      .slice(1)
      .filter((previousBinding) => !bindingsMatch(previousBinding, binding));
    input.setKeyBindings({
      ...input.keyBindings,
      [action]: [binding, ...secondaryBindings],
    });
    renderControlsList();
    hud.showNotice(`${controlLabel(action)} rebound`);
  };
  const onKeyDown = (event) => {
    event.preventDefault();
    event.stopPropagation();
    finish(event.code === "Escape" ? null : { type: "keyboard", code: event.code });
  };
  const onMouseDown = (event) => {
    event.preventDefault();
    event.stopPropagation();
    finish({ type: "mouse", button: event.button });
  };
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("mousedown", onMouseDown, true);
}

function bindingsMatch(a, b) {
  return a?.type === b?.type && a?.code === b?.code && a?.button === b?.button;
}

function bindingLabel(binding) {
  if (!binding) return "Unbound";
  if (binding.type === "mouse") return `Mouse ${binding.button + 1}`;
  return binding.code
    .replace(/^Key/, "")
    .replace(/^Digit/, "")
    .replace("Arrow", "")
    .replace("Control", "Ctrl ")
    .replace("Shift", "Shift ");
}

function controlLabel(action) {
  return action.replace(/([A-Z0-9])/g, " $1").replace(/^./, (character) => character.toUpperCase());
}

function initializeGameplaySettingsUi() {
  syncGameplaySettingsUi();

  for (const [key, inputElement] of Object.entries(gameplayInputs)) {
    inputElement?.addEventListener("change", () => {
      setGameplaySettings({
        ...gameplaySettings,
        [key]: Number(inputElement.value),
      });
    });
  }

  for (const [key, inputElement] of Object.entries(gameplayToggles)) {
    inputElement?.addEventListener("change", () => {
      setGameplaySettings({
        ...gameplaySettings,
        [key]: inputElement.checked,
      });
    });
  }
}

function setGameplaySettings(nextSettings) {
  gameplaySettings = normalizeGameplaySettings(nextSettings);
  saveGameplaySettings(gameplaySettings);
  syncGameplaySettingsUi();
}

function syncGameplaySettingsUi() {
  if (gameplayInputs.mouseSensitivity) gameplayInputs.mouseSensitivity.value = String(gameplaySettings.mouseSensitivity);
  if (gameplayInputs.fovDegrees) gameplayInputs.fovDegrees.value = String(gameplaySettings.fovDegrees);
  if (gameplayToggles.invertMouse) gameplayToggles.invertMouse.checked = gameplaySettings.invertMouse;
  if (gameplayToggles.viewBobbing) gameplayToggles.viewBobbing.checked = gameplaySettings.viewBobbing;
}

function initializeAudioSettingsUi() {
  syncAudioSettingsUi();

  for (const [key, inputElement] of Object.entries(audioInputs)) {
    inputElement?.addEventListener("input", () => {
      setAudioSettings({
        ...audioSettings,
        [key]: Number(inputElement.value),
      });
    });
  }

  for (const [key, inputElement] of Object.entries(audioToggles)) {
    inputElement?.addEventListener("change", () => {
      setAudioSettings({
        ...audioSettings,
        [key]: inputElement.checked,
      });
    });
  }
}

function setAudioSettings(nextSettings) {
  audioSettings = normalizeAudioSettings(nextSettings);
  saveAudioSettings(audioSettings);
  syncAudioSettingsUi();
}

function syncAudioSettingsUi() {
  for (const [key, inputElement] of Object.entries(audioInputs)) {
    if (inputElement) inputElement.value = String(audioSettings[key]);
  }
  if (audioToggles.muted) audioToggles.muted.checked = audioSettings.muted;
}

document.addEventListener("pointerlockchange", () => {
  if (inputMode === InputMode.GAMEPLAY && !input.locked) {
    openGuiMode(InputMode.PAUSE, { replaceStack: true });
  }
});

document.addEventListener("keydown", (event) => {
  if (event.repeat || !input.eventMatchesAction(event, Action.PAUSE)) return;
  handleModeActions({ lockPointer: true });
});

document.addEventListener("keydown", (event) => {
  if (event.repeat) return;
  handleUtilityKeyAction(event);
});

async function loadInitialGame() {
  hideLoadingScreen();
  setInputMode(InputMode.PAUSE);
  try {
    await refreshWorldList();
  } catch (error) {
    console.error(error);
    hud.setSaveMessage("Load failed");
  } finally {
    loading = false;
    updateMenuActionState();
  }
}

async function handlePrimaryMenuAction() {
  if (!world || !player) {
    await loadSelectedWorld({ enterGameplayAfterLoad: true });
    return;
  }
  enterGameplayMode();
}

function boot(save) {
  if (world) {
    renderer.disposeWorld(world);
  }

  world = new World(save?.world?.seed ?? save?.metadata?.seed, {
    terrainQuality: save?.world?.terrainQuality ??
      save?.world?.worldgenSettings?.terrainQuality ??
      save?.metadata?.terrainQuality ??
      (!save ? graphicsSettings.terrainQuality : undefined),
  });
  chunkGenerator.reset(world);
  chunkWorkScheduler.reset();
  resetChunkPipelineLatencyTracker(hardScopeLatencyTracker);
  resetChunkPipelineLatencyTracker(immediateFovLatencyTracker);
  resetAutoGraphicsTunerState(autoGraphicsTuner);
  chunkWorkDecision = chunkWorkScheduler.getState();
  activeWorldId = save?.metadata?.id || save?.id || "default";
  selectedWorldId = activeWorldId;
  gameMode = normalizeGameMode(save?.metadata?.gameMode ?? save?.gameMode);
  difficulty = normalizeDifficulty(save?.metadata?.difficulty ?? save?.difficulty);
  keepInventory = normalizeKeepInventory(save?.metadata?.keepInventory ?? save?.keepInventory);
  chunkSectionStorageRequired = Boolean(save?.world);
  worldLoadGeneration += 1;
  loadedChunkSectionRecordChunks = new Set();
  pendingChunkSectionRecordChunks = new Set();
  pendingChunkSectionRecordLanes = new Map();
  queuedChunkSectionRecordResults = [];
  queuedChunkSectionRecordResultHead = 0;
  queuedChunkSectionRecordResultChunks = new Set();
  queuedChunkSectionRecordResultLanes = new Map();
  lastChunkLazyPreloadPlan = createLazyPreloadPlan();
  chunkPreloadAttemptKeys = new Set();
  chunkPreloadHitKeys = new Set();
  lastChunkRetentionPressure = null;
  resetChunkUnloadPressureTrend();
  frameRequiredWorkerChunkKeys.clear();
  if (save?.world) world.import(save.world);

  player = new Player(world.getSpawnPosition());
  player.inventory = defaultInventoryForMode(gameMode);
  if (save?.player) player.import(save.player);
  if (!isCreativeMode(gameMode)) player.flying = false;
  if (!save?.player?.inventory && Array.isArray(save?.hotbar)) {
    player.inventory = Inventory.fromHotbarIds(save.hotbar);
  }
  maybeSpawnTestLivingEntity(save);

  selectedSlot = normalizeHotbarSelection(save?.selectedSlot);
  const initialLookDirection = player.writeLookDirection(frameLookDirection);
  updateFrameImmediateFovPriorityContext(
    player.position,
    initialLookDirection,
    player.velocity,
    target,
    INITIAL_CHUNK_RADIUS,
  );
  const startupBudgets = initialWorldLoadWorkBudgets(baseChunkWorkBudgets());
  queueChunkSectionRecordLoadsAround(
    player.position,
    INITIAL_CHUNK_RADIUS,
    startupBudgets.load,
    {
      priorityDirection: initialLookDirection,
      priorityContext: frameImmediateFovPriorityContext,
      storageTimeoutMs: INITIAL_WORLD_LOAD_STORAGE_TIMEOUT_MS,
      lane: CHUNK_STORAGE_LANE_REQUIRED_VISIBLE,
    },
  );
  world.ensureChunksAround(player.position, INITIAL_CHUNK_RADIUS, 0, {
    canCreateChunk: isChunkSectionRecordLoadComplete,
    priorityDirection: initialLookDirection,
    priorityContext: frameImmediateFovPriorityContext,
    lane: CHUNK_WORK_LANE_REQUIRED_VISIBLE,
  });
  const generationStart = performance.now();
  lastGenerationStarts = chunkGenerator.pump(world, startupBudgets.generation, {
    canCreateChunk: isChunkSectionRecordLoadComplete,
    allowSynchronousFallback: true,
  });
  lastGenerationTimeMs = performance.now() - generationStart;
  simulationClock.reset();
  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
  if (save?.savedAt) {
    hud.markSaved(save.savedAt);
  } else {
    hud.setSaveMessage("Unsaved");
  }
  syncGameRulesUi();
  updateMenuActionState();
  beginInitialWorldLoad();
}

function beginInitialWorldLoad() {
  initialWorldLoadState.active = true;
  initialWorldLoadState.startedAt = performance.now();
  initialWorldLoadState.readyFrames = 0;
  initialWorldLoadState.progress = null;
  initialWorldLoadState.lightingDisplay = createInitialWorldLoadLightingDisplayState();
  initialWorldLoadState.lastMeshProgressAt = initialWorldLoadState.startedAt;
  initialWorldLoadState.lastMeshSignature = "";
  initialWorldLoadState.meshStallFallbacks = 0;
  initialWorldLoadState.centerMeshFallbackApplied = false;
  initialWorldLoadState.storageTimeouts = 0;
  initialWorldLoadState.warningActive = false;
  showLoadingScreen("Loading world", "Preparing level", null);
}

function finishInitialWorldLoad() {
  initialWorldLoadState.active = false;
  initialWorldLoadState.readyFrames = 0;
  initialWorldLoadState.lightingDisplay = createInitialWorldLoadLightingDisplayState();
  const shouldEnterGameplay = enterGameplayAfterInitialWorldLoad;
  enterGameplayAfterInitialWorldLoad = false;
  hideLoadingScreen();
  simulationClock.reset();
  if (shouldEnterGameplay) {
    enterGameplayMode({ lockPointer: false });
    return;
  }
  updateMenuActionState();
}

function showLoadingScreen(title = "Loading world", status = "Preparing level", percent = null) {
  if (!loadingScreen) return;
  loadingScreen.classList.remove("hidden");
  loadingScreen.setAttribute("aria-hidden", "false");
  if (loadingTitle) loadingTitle.textContent = title;
  updateLoadingScreen(status, percent);
  syncInputModeOverlays();
}

function updateLoadingScreen(status, percent = null, detailText = null) {
  if (loadingStatus) loadingStatus.textContent = status;
  if (percent == null) {
    loadingScreen?.classList.add("indeterminate");
    if (loadingProgressBar) loadingProgressBar.style.width = "";
    if (loadingProgressText) loadingProgressText.textContent = detailText ?? "Working";
    return;
  }

  loadingScreen?.classList.remove("indeterminate");
  const normalizedPercent = Math.max(0, Math.min(100, Math.floor(Number(percent) || 0)));
  if (loadingProgressBar) loadingProgressBar.style.width = `${normalizedPercent}%`;
  if (loadingProgressText) loadingProgressText.textContent = detailText ?? `${normalizedPercent}%`;
}

function hideLoadingScreen() {
  if (!loadingScreen) return;
  loadingScreen.classList.add("hidden");
  loadingScreen.setAttribute("aria-hidden", "true");
  syncInputModeOverlays();
}

function setInputMode(mode, { lockPointer = false } = {}) {
  if (mode !== InputMode.GAMEPLAY && !isGuiInputMode(mode)) {
    throw new Error(`Unknown input mode: ${mode}`);
  }

  inputMode = mode;
  syncInputModeOverlays();
  input.setMode(mode);

  if (mode === InputMode.GAMEPLAY && lockPointer) {
    input.requestLock().then((lockedOrRequested) => {
      if (lockedOrRequested || inputMode !== InputMode.GAMEPLAY || input.locked) return;

      openGuiMode(InputMode.PAUSE, { replaceStack: true });
      hud.showNotice("Pointer lock unavailable");
    });
  }
}

function syncInputModeOverlays() {
  const loadingVisible = loadingScreen && !loadingScreen.classList.contains("hidden");
  const menuVisible = inputMode === InputMode.PAUSE && !loadingVisible;
  const deathVisible = inputMode === InputMode.DEATH && !loadingVisible;
  menu?.classList.toggle("hidden", !menuVisible);
  menu?.setAttribute("aria-hidden", String(!menuVisible));
  deathOverlay?.classList.toggle("hidden", !deathVisible);
  deathOverlay?.setAttribute("aria-hidden", String(!deathVisible));
}

function enterGameplayMode({ lockPointer = true } = {}) {
  if (initialWorldLoadState.active) {
    hud.showNotice("Building terrain");
    return;
  }

  if (player?.dead) {
    enterDeathMode();
    return;
  }

  guiModeStack = [];
  setInputMode(InputMode.GAMEPLAY, { lockPointer });
}

function openGuiMode(mode, { replaceStack = false } = {}) {
  if (!isGuiInputMode(mode)) {
    throw new Error(`Input mode is not a GUI mode: ${mode}`);
  }

  if (replaceStack) {
    guiModeStack = [mode];
  } else if (guiModeStack[guiModeStack.length - 1] !== mode) {
    guiModeStack.push(mode);
  }

  if (mode !== InputMode.CONTAINER) activeContainer = null;
  setInputMode(mode);
  if ((mode === InputMode.INVENTORY || mode === InputMode.CONTAINER) && player) {
    inventoryUi.open(player.inventory, inventoryUiOptionsForMode(mode));
    if (mode === InputMode.INVENTORY) {
      player.recordInventoryOpen();
      showAchievementUnlocks(player.consumeAchievementUnlocks());
    }
  } else if (inventoryUi.isOpen()) {
    inventoryUi.close();
  }
}

function openCraftingTableContainer() {
  activeContainer = { type: "craftingTable" };
  openGuiMode(InputMode.CONTAINER);
}

function openFurnaceContainer(x, y, z) {
  const entity = world.getBlockEntityAt(x, y, z) ?? world.createBlockEntityAt(x, y, z);
  if (!entity) return false;

  activeContainer = {
    type: "furnace",
    x,
    y,
    z,
    entity,
  };
  openGuiMode(InputMode.CONTAINER);
  return true;
}

function openBrewingStandContainer(x, y, z) {
  const entity = world.getBlockEntityAt(x, y, z) ?? world.createBlockEntityAt(x, y, z);
  if (!entity) return false;

  activeContainer = {
    type: "brewingStand",
    x,
    y,
    z,
    entity,
  };
  openGuiMode(InputMode.CONTAINER);
  return true;
}

function openChestContainer(x, y, z) {
  const entity = world.getBlockEntityAt(x, y, z) ?? world.createBlockEntityAt(x, y, z);
  if (!entity) return false;

  activeContainer = {
    type: "chest",
    x,
    y,
    z,
    entity,
  };
  openGuiMode(InputMode.CONTAINER);
  return true;
}

function closeTopGui({ lockPointer = false } = {}) {
  if (guiModeStack.length === 0) return false;

  guiModeStack.pop();

  const nextMode = guiModeStack[guiModeStack.length - 1] ?? InputMode.GAMEPLAY;
  if (nextMode !== InputMode.CONTAINER) activeContainer = null;
  setInputMode(nextMode, {
    lockPointer: lockPointer && nextMode === InputMode.GAMEPLAY,
  });
  if ((nextMode === InputMode.INVENTORY || nextMode === InputMode.CONTAINER) && player) {
    inventoryUi.open(player.inventory, inventoryUiOptionsForMode(nextMode));
    if (nextMode === InputMode.INVENTORY) {
      player.recordInventoryOpen();
      showAchievementUnlocks(player.consumeAchievementUnlocks());
    }
  } else if (inventoryUi.isOpen()) {
    inventoryUi.close();
  }
  return true;
}

function inventoryUiOptionsForMode(mode) {
  if (mode === InputMode.CONTAINER) {
    if (activeContainer?.type === "furnace") {
      return {
        title: "Furnace",
        furnaceEntity: activeContainer.entity,
        onAcquire: recordAcquiredItem,
      };
    }
    if (activeContainer?.type === "chest") {
      return {
        title: "Chest",
        chestEntity: activeContainer.entity,
      };
    }
    if (activeContainer?.type === "brewingStand") {
      return {
        title: "Brewing Stand",
        brewingStandEntity: activeContainer.entity,
      };
    }

    return {
      title: "Crafting Table",
      craftingWidth: TABLE_CRAFTING_GRID_WIDTH,
      craftingHeight: TABLE_CRAFTING_GRID_HEIGHT,
      recipes: CRAFTING_RECIPES_3X3,
      onCraft: recordCraftedItem,
      onAcquire: recordAcquiredItem,
    };
  }

  return {
    title: isCreativeMode(gameMode) ? "Creative inventory" : "Survival inventory",
    craftingWidth: PLAYER_CRAFTING_GRID_WIDTH,
    craftingHeight: PLAYER_CRAFTING_GRID_HEIGHT,
    recipes: CRAFTING_RECIPES_2X2,
    onCraft: recordCraftedItem,
    onAcquire: recordAcquiredItem,
    ...(isCreativeMode(gameMode) ? { creativeCategories: CREATIVE_INVENTORY_CATEGORIES } : {}),
  };
}

function handleModeActions({ lockPointer = false } = {}) {
  if (initialWorldLoadState.active) {
    input.clearTransient();
    return;
  }

  if (inputMode === InputMode.DEATH) {
    input.clearTransient();
    return;
  }

  if (input.consumeActionPress(Action.INVENTORY)) {
    if (inputMode === InputMode.GAMEPLAY) {
      openGuiMode(InputMode.INVENTORY);
    }
    return;
  }

  if (!input.consumeActionPress(Action.PAUSE)) return;

  if (inputMode === InputMode.GAMEPLAY) {
    openGuiMode(InputMode.PAUSE);
    return;
  }

  if (!closeTopGui({ lockPointer })) {
    openGuiMode(InputMode.PAUSE);
  }
}

function handleInventoryKeyDown(event) {
  if (event.repeat || event.code !== "KeyE" || !player || loading || initialWorldLoadState.active) return;
  if (inputMode === InputMode.GAMEPLAY) {
    openGuiMode(InputMode.INVENTORY);
    event.preventDefault();
    return;
  }
  if (inputMode === InputMode.INVENTORY) {
    closeTopGui({ lockPointer: true });
    event.preventDefault();
  }
}

function refreshInventoryViews() {
  if (!player) return;
  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
  if (activeContainer?.type === "furnace" || activeContainer?.type === "chest") {
    world.syncBlockEntityToSaveData(activeContainer.x, activeContainer.y, activeContainer.z, activeContainer.entity);
  }
}

function recordCraftedItem(stack) {
  if (!stack?.itemId || !player) return;

  player.recordCraftedItem(stack.itemId, stack.count ?? 1);
  showAchievementUnlocks(player.consumeAchievementUnlocks());
}

function recordAcquiredItem(stack) {
  if (!stack?.itemId || !player) return;

  player.recordAcquiredItem(stack.itemId, stack.count ?? 1);
  showAchievementUnlocks(player.consumeAchievementUnlocks());
}

function processEntityDeathProgressionEvents() {
  if (!world?.consumeEntityDeathEvents || !player) return;

  for (const event of world.consumeEntityDeathEvents()) {
    if (event.ownerId !== "player") continue;
    player.recordKilledMob(event.entityType, event.mobType);
  }
  showAchievementUnlocks(player.consumeAchievementUnlocks());
}

function showAchievementUnlocks(unlocked = []) {
  if (!Array.isArray(unlocked) || unlocked.length === 0) return;

  const [first] = unlocked;
  const suffix = unlocked.length > 1 ? ` (+${unlocked.length - 1})` : "";
  hud.showNotice(`Achievement get! ${first.title}${suffix}`, 3);
}

function updateRenderDiagnosticSampling(dt) {
  const collectDiagnostics = debugVisible || performanceCaptureActive;
  if (!collectDiagnostics) {
    performanceDiagnosticsSampleTimer = 0;
    return { collectDiagnostics: false, sampleDiagnostics: false };
  }

  if (debugVisible) {
    performanceDiagnosticsSampleTimer = 0;
    return {
      collectDiagnostics: true,
      sampleDiagnostics: hud.willSampleDebugOverlay?.(dt) === true,
    };
  }

  performanceDiagnosticsSampleTimer += Math.max(0, Number(dt) || 0);
  if (performanceDiagnosticsSampleTimer >= 0.25) {
    performanceDiagnosticsSampleTimer = 0;
    return { collectDiagnostics: true, sampleDiagnostics: true };
  }
  return { collectDiagnostics: true, sampleDiagnostics: false };
}

function sectionOcclusionDecisionForFrame(requested) {
  maybeResetSectionOcclusionDecisionTracker();
  const renderStats = renderer.lastStats ?? {};
  const frameBudgetMs = currentFrameBudgetMs();
  return sectionOcclusionDecisionTracker.decide({
    requested: Boolean(requested),
    preset: graphicsSettings?.preset ?? "medium",
    frameBudgetMs,
    supported: GRAPHICS_SETTING_SUPPORT.sectionOcclusion !== false && renderer.webglContextLost !== true,
    sceneSignals: sectionOcclusionSceneSignals(renderStats),
  });
}

function sectionOcclusionSceneSignals(renderStats = {}) {
  const visibleSections = Math.max(0, Number(renderStats.visibleSections) || 0);
  const culledSections = Math.max(0, Number(renderStats.occlusionCulledSections) || 0);
  const culledRatio = Number(renderStats.occlusionCulledSectionRatio ?? (
    culledSections / Math.max(1, visibleSections)
  ));
  return {
    dense: visibleSections >= 48,
    enclosed: culledSections >= 8 || culledRatio >= 0.15,
    denseOrEnclosed: visibleSections >= 48 || culledSections >= 8 || culledRatio >= 0.15,
    recoveryMode: chunkWorkDecision?.recoveryMode === true,
    severeOverBudget: chunkWorkDecision?.severeOverBudget === true ||
      lastFrameTimeMs > currentFrameBudgetMs() * 1.5,
  };
}

function maybeResetSectionOcclusionDecisionTracker() {
  if (!player || !graphicsSettings) return;
  const { cx, cz } = chunkCoordsForPosition(player.position);
  const yaw = finiteNumber(frameCamera.yaw, player.yaw ?? 0);
  const pitch = finiteNumber(frameCamera.pitch, player.pitch ?? 0);
  const fallbackFov = (gameplaySettings?.fovDegrees ?? 60) * Math.PI / 180;
  const fov = finiteNumber(frameCamera.fov, fallbackFov);
  const nextResetState = {
    renderDistance: graphicsSettings.renderDistance,
    preset: graphicsSettings.preset,
    worldLoadGeneration,
    activeWorldId,
    playerChunkX: cx,
    playerChunkZ: cz,
    cameraPerspectiveIndex,
    yaw,
    pitch,
    fov,
  };
  const shouldReset = shouldResetSectionOcclusionSamples(
    sectionOcclusionDecisionResetState,
    nextResetState,
  );

  if (!shouldReset) return;

  sectionOcclusionDecisionTracker.reset({
    preserveLowBenefit: isSoftSectionOcclusionSampleReset(
      sectionOcclusionDecisionResetState,
      nextResetState,
    ),
  });
  sectionOcclusionDecisionResetState.initialized = true;
  Object.assign(sectionOcclusionDecisionResetState, nextResetState);
}

function isSoftSectionOcclusionSampleReset(previousState = {}, nextState = {}) {
  if (!previousState?.initialized) return false;
  if (previousState.renderDistance !== nextState.renderDistance) return false;
  if (previousState.preset !== nextState.preset) return false;
  if (previousState.worldLoadGeneration !== nextState.worldLoadGeneration) return false;
  if (previousState.activeWorldId !== nextState.activeWorldId) return false;
  if (previousState.cameraPerspectiveIndex !== nextState.cameraPerspectiveIndex) return false;
  if (Math.abs(finiteNumber(previousState.fov) - finiteNumber(nextState.fov)) >= Math.PI / 36) {
    return false;
  }
  return true;
}

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function recordSectionOcclusionFrame(renderStats) {
  if (!renderStats) return;
  const snapshot = sectionOcclusionDecisionTracker.observe(renderStats, {
    requested: Boolean(graphicsSettings?.sectionOcclusion),
    preset: graphicsSettings?.preset ?? "medium",
    frameTimeMs: lastFrameTimeMs,
    frameBudgetMs: currentFrameBudgetMs(),
  });
  writeSectionOcclusionDecisionStats(renderStats, snapshot);
}

function writeSectionOcclusionDecisionStats(renderStats, snapshot) {
  renderStats.occlusionAverageTimeMs = snapshot.averageOcclusionTimeMs;
  renderStats.occlusionAverageCulledSections = snapshot.averageOcclusionCulledSections;
  renderStats.occlusionAverageDrawnSections = snapshot.averageDrawnSections;
  renderStats.occlusionAverageVisibleSections = snapshot.averageVisibleSections;
  renderStats.occlusionAverageFrameTimeImpactMs = snapshot.averageFrameTimeImpactMs;
  renderStats.occlusionCulledSectionRatio = snapshot.culledSectionRatio;
  renderStats.occlusionCostRatio = snapshot.costRatio;
  renderStats.occlusionMinCulledSectionRatio = snapshot.minCulledSectionRatio;
  renderStats.occlusionMaxTimeMs = snapshot.maxOcclusionTimeMs;
  renderStats.occlusionHardMaxTimeMs = snapshot.hardMaxOcclusionTimeMs;
  renderStats.occlusionSampleCount = snapshot.sampleCount;
  renderStats.occlusionSampleMode = snapshot.sampleMode ?? "off";
  renderStats.occlusionDecisionDisabledFrames = snapshot.disabledFrames;
  renderStats.occlusionProbeFramesRemaining = snapshot.probeFramesRemaining;
  renderStats.occlusionSamplingFramesRemaining = snapshot.probeFramesRemaining;
  renderStats.occlusionSampleNextFrames = snapshot.sampleNextFrames;
  renderStats.occlusionSkipSamplingFrames = snapshot.skipSamplingFrames;
}

function tick(now) {
  if (loading || !world || !player) {
    lastFrame = now;
    requestAnimationFrame(tick);
    return;
  }

  if (!shouldRunFrameForCap({
    now,
    lastFrameTime: lastFrame,
    frameRateCap: graphicsSettings.frameRateCap,
  })) {
    requestAnimationFrame(tick);
    return;
  }

  const frameDt = Math.max(0, (now - lastFrame) / 1000);
  lastFrame = now;
  lastFrameTimeMs = frameDt * 1000;
  renderLatencyFrame += 1;
  world.setRenderLatencyFrame?.(renderLatencyFrame);
  const frameWorkStart = performance.now();
  const frameBudgetMs = currentFrameBudgetMs();
  if (
    inputMode === InputMode.GAMEPLAY &&
    frameDt <= GAMEPLAY_FRAME_PAUSE_THRESHOLD_SECONDS &&
    lastFrameTimeMs > frameBudgetMs
  ) {
    overBudgetFrameCount += 1;
  }
  const instantFps = frameDt > 0 ? 1 / frameDt : fps;
  fps = fps === 0 ? instantFps : fps * 0.92 + instantFps * 0.08;

  if (!initialWorldLoadState.active) {
    handleModeActions();
  }

  lastUpdateTimeMs = 0;
  lastSimulationSteps = 0;
  lastChunkLoadQueue = 0;
  lastGenerationTimeMs = 0;
  lastDecorationTimeMs = 0;
  lastLightingTimeMs = 0;
  lastStorageLoadStarts = 0;
  lastStorageLoadFailures = 0;
  lastStorageLoadApplies = 0;
  lastStorageLoadApplyMs = 0;
  lastStorageLoadTimeouts = 0;
  lastStorageLoadLateSkips = 0;
  lastChunkPreloadStorageStarts = 0;
  lastChunkPreloadRequests = 0;
  lastChunkPreloadBacklog = 0;
  lastChunkPreloadAdjacentStorageStarts = 0;
  lastChunkPreloadDirectionalStorageStarts = 0;
  lastChunkPreloadAdjacentRequests = 0;
  lastChunkPreloadDirectionalRequests = 0;
  lastChunkPreloadStorageDrops = 0;
  lastChunkPreloadGenerationCancels = 0;
  lastChunkPreloadDirectionSource = "none";
  lastChunkLazyPreloadPlan = createLazyPreloadPlan();
  lastGenerationStarts = 0;
  lastDecorationProcessed = 0;
  lastLightingProcessed = 0;
  lastUnloadProcessed = 0;
  beginStorageFrameStats();
  chunkPriorityOffsetCache.resetFrameStats();
  player.writeLookDirection(frameLookDirection);
  lastChunkPreloadDirectionSource = writeChunkPreloadDirection(framePreloadDirection, {
    lookDirection: frameLookDirection,
    velocity: player.velocity,
  });
  updateFrameImmediateFovPriorityContext(
    player.position,
    frameLookDirection,
    player.velocity,
    target,
    graphicsSettings.renderDistance,
  );
  chunkWorkDecision = updateChunkWorkSchedule();
  const workBudgets = chunkWorkDecision.budgets;

  if (initialWorldLoadState.active) {
    processInitialWorldLoadFrame(now, workBudgets, frameLookDirection);
    lastFrameWorkTimeMs = performance.now() - frameWorkStart;
    input.clearTransient();
    requestAnimationFrame(tick);
    return;
  }

  if (inputMode === InputMode.GAMEPLAY) {
    containerClock.reset();
    lastChunkLoadQueue = streamWorldForFrame(workBudgets, frameLookDirection);

    const simulationSteps = simulationClock.accumulate(frameDt);
    const updateStart = performance.now();
    for (let step = 0; step < simulationSteps; step += 1) {
      simulateGameplayTick();
    }
    lastUpdateTimeMs = performance.now() - updateStart;
    lastSimulationSteps = simulationSteps;
  } else if (inputMode === InputMode.CONTAINER) {
    simulationClock.accumulator = 0;
    const simulationSteps = containerClock.accumulate(frameDt);
    const updateStart = performance.now();
    for (let step = 0; step < simulationSteps; step += 1) {
      simulateOpenContainerTick();
    }
    lastUpdateTimeMs = performance.now() - updateStart;
    lastSimulationSteps = simulationSteps;
    input.clearTransient();
  } else {
    simulationClock.accumulator = 0;
    containerClock.reset();
    input.clearTransient();
  }

  player.writeLookDirection(frameLookDirection);
  player.writeEyePosition(frameEyePosition);
  frameQueueOptions.priorityPosition = player.position;
  frameQueueOptions.priorityDirection = frameLookDirection;
  frameQueueOptions.priorityContext = frameImmediateFovPriorityContext;
  frameQueueOptions.preloadBudget = chunkWorkDecision?.laneBudgets?.preload?.lighting ?? 0;

  const decorationStart = performance.now();
  lastDecorationProcessed = world.processDecorationQueue(workBudgets.decoration, frameQueueOptions);
  lastDecorationTimeMs = performance.now() - decorationStart;
  const lightingStart = performance.now();
  lastLightingProcessed = world.processLightingQueue(workBudgets.lighting, frameQueueOptions);
  lastLightingTimeMs = performance.now() - lightingStart;
  frameQueueOptions.priorityPosition = null;
  frameQueueOptions.preloadBudget = Infinity;

  target = raycastBlock(world, frameEyePosition, frameLookDirection, REACH_DISTANCE, frameRaycastTarget);
  updateFrameImmediateFovPriorityContext(
    player.position,
    frameLookDirection,
    player.velocity,
    target,
    graphicsSettings.renderDistance,
  );
  const renderStart = performance.now();
  frameCameraOptions.fov = gameplaySettings.fovDegrees * Math.PI / 180;
  player.writeCamera(getActiveCameraPerspective(), frameCameraOptions, frameCamera);
  frameRenderOptions.meshBuildBudget = workBudgets.meshBuild;
  frameRenderOptions.meshUploadSectionBudget = workBudgets.meshUpload;
  frameRenderOptions.renderDistance = graphicsSettings.renderDistance;
  frameRenderOptions.entityRenderDistance = Math.min(
    graphicsSettings.simulationDistance,
    graphicsSettings.renderDistance,
  );
  frameRenderOptions.pixelRatioCap = graphicsSettings.pixelRatioCap;
  frameRenderOptions.fancyLeaves = graphicsSettings.fancyLeaves;
  frameRenderOptions.smoothLighting = graphicsSettings.smoothLighting;
  frameRenderOptions.particles = graphicsSettings.particles;
  frameRenderOptions.clouds = graphicsSettings.clouds;
  frameRenderOptions.weather = graphicsSettings.weather;
  frameRenderOptions.fog = graphicsSettings.fog;
  const sectionOcclusionDecision = sectionOcclusionDecisionForFrame(graphicsSettings.sectionOcclusion);
  frameRenderOptions.occlusionRequested = sectionOcclusionDecision.requested;
  frameRenderOptions.occlusionActive = sectionOcclusionDecision.active;
  frameRenderOptions.occlusionDecisionReason = sectionOcclusionDecision.reason;
  frameRenderOptions.occlusionSampleMode = sectionOcclusionDecision.sampleMode;
  frameRenderOptions.sectionOcclusion = sectionOcclusionDecision.active;
  frameRenderOptions.sectionOcclusionRequested = sectionOcclusionDecision.requested;
  frameRenderOptions.sectionOcclusionDecisionReason = sectionOcclusionDecision.reason;
  const diagnosticSampling = updateRenderDiagnosticSampling(frameDt);
  frameRenderOptions.collectDiagnostics = diagnosticSampling.collectDiagnostics;
  frameRenderOptions.sampleMeshLightHandoffDiagnostics = diagnosticSampling.sampleDiagnostics;
  frameRenderOptions.breakOverlay = getBreakOverlayForTarget(target);
  frameRenderOptions.startupWatchChunk = null;
  frameRenderOptions.frameIndex = renderLatencyFrame;
  frameRenderOptions.priorityContext = frameImmediateFovPriorityContext;
  frameRenderOptions.requiredBacklog = lastHardRenderBacklog.total;
  const preloadThrottledByBudgetPressure = chunkWorkDecision?.budgetPressureActive === true;
  const preloadMeshPausedReason = chunkWorkDecision?.recoveryMode === true
    ? "recovery"
    : chunkWorkDecision?.overBudget === true
      ? "over-budget"
      : preloadThrottledByBudgetPressure
        ? "memory-pressure"
        : "none";
  const preloadMeshWorkPaused = preloadMeshPausedReason !== "none";
  frameRenderOptions.allowPreloadMeshBuild = !preloadMeshWorkPaused;
  frameRenderOptions.allowPreloadMeshUpload = !preloadMeshWorkPaused;
  frameRenderOptions.preloadMeshBuildPausedReason = preloadMeshPausedReason;
  frameRenderOptions.preloadUploadBoundaryRadiusChunks = preloadMeshWorkPaused ? 0 : 1;
  frameRenderOptions.stationaryPreloadUpload =
    chunkWorkDecision?.reason === "stationary-under-budget" && !preloadMeshWorkPaused;
  frameRenderOptions.preloadUploadPressureThrottle = preloadMeshWorkPaused;
  if (preloadMeshWorkPaused) {
    framePreloadMeshCandidates.length = 0;
    frameRenderOptions.preloadMeshCandidates = framePreloadMeshCandidates;
  } else {
    frameRenderOptions.preloadMeshCandidates = collectPreloadMeshCandidatesForFrame(
      player.position,
      graphicsSettings.renderDistance,
      CHUNK_PRELOAD_AHEAD_RADIUS,
      framePreloadDirection,
      frameImmediateFovPriorityContext,
      frameRenderOptions,
      framePreloadMeshCandidates,
      {
        allowAdjacent: lastChunkLazyPreloadPlan.adjacent,
        allowDirectional: lastChunkLazyPreloadPlan.directional,
      },
    );
  }
  renderer.render(world, frameCamera, target, frameRenderOptions);
  lastRenderTimeMs = performance.now() - renderStart;
  recordSectionOcclusionFrame(renderer.lastStats);
  capturePendingScreenshot();

  frameHudUpdate.fps = fps;
  frameHudUpdate.player = player;
  frameHudUpdate.chunkCount = world.chunks.size;
  frameHudUpdate.targetId = target?.id ?? BlockId.AIR;
  frameHudUpdate.debug = buildDebugMetrics;
  frameHudUpdate.dt = frameDt;
  hud.update(frameHudUpdate);
  frameHudUpdate.player = null;
  lastFrameWorkTimeMs = performance.now() - frameWorkStart;
  maybeUpdateAutoGraphicsSettings();

  requestAnimationFrame(tick);
}

function processInitialWorldLoadFrame(now, workBudgets = activeChunkWorkBudgets(), lookDirection = frameLookDirection) {
  const startupBudgets = initialWorldLoadWorkBudgets(workBudgets);
  lastChunkLoadQueue = streamInitialWorldLoadForFrame(startupBudgets, lookDirection);

  player.writeLookDirection(frameLookDirection);
  player.writeEyePosition(frameEyePosition);
  frameQueueOptions.priorityPosition = player.position;
  frameQueueOptions.priorityDirection = lookDirection;
  frameQueueOptions.priorityContext = frameImmediateFovPriorityContext;
  frameQueueOptions.preloadBudget = 0;

  const decorationStart = performance.now();
  lastDecorationProcessed = world.processDecorationQueue(
    startupBudgets.decoration,
    frameQueueOptions,
  );
  lastDecorationTimeMs = performance.now() - decorationStart;

  const lightingStart = performance.now();
  lastLightingProcessed = world.processLightingQueue(
    startupBudgets.lighting,
    frameQueueOptions,
  );
  lastLightingTimeMs = performance.now() - lightingStart;
  const startupLightStats = world.getLightStats
    ? world.getLightStats({ includeExpensive: false })
    : null;
  updateInitialWorldLoadLightingProgress(startupLightStats, startupBudgets.lighting);
  frameQueueOptions.priorityPosition = null;
  frameQueueOptions.preloadBudget = Infinity;

  target = null;
  const renderStart = performance.now();
  frameCameraOptions.fov = gameplaySettings.fovDegrees * Math.PI / 180;
  player.writeCamera(getActiveCameraPerspective(), frameCameraOptions, frameCamera);
  frameRenderOptions.meshBuildBudget = startupBudgets.meshBuild;
  frameRenderOptions.meshUploadSectionBudget = startupBudgets.meshUpload;
  frameRenderOptions.renderDistance = Math.max(INITIAL_CHUNK_RADIUS, graphicsSettings.renderDistance);
  frameRenderOptions.entityRenderDistance = Math.min(
    graphicsSettings.simulationDistance,
    frameRenderOptions.renderDistance,
  );
  frameRenderOptions.pixelRatioCap = graphicsSettings.pixelRatioCap;
  frameRenderOptions.fancyLeaves = graphicsSettings.fancyLeaves;
  frameRenderOptions.smoothLighting = graphicsSettings.smoothLighting;
  frameRenderOptions.particles = graphicsSettings.particles;
  frameRenderOptions.clouds = graphicsSettings.clouds;
  frameRenderOptions.weather = graphicsSettings.weather;
  frameRenderOptions.fog = graphicsSettings.fog;
  const sectionOcclusionDecision = sectionOcclusionDecisionForFrame(graphicsSettings.sectionOcclusion);
  frameRenderOptions.occlusionRequested = sectionOcclusionDecision.requested;
  frameRenderOptions.occlusionActive = sectionOcclusionDecision.active;
  frameRenderOptions.occlusionDecisionReason = sectionOcclusionDecision.reason;
  frameRenderOptions.occlusionSampleMode = sectionOcclusionDecision.sampleMode;
  frameRenderOptions.sectionOcclusion = sectionOcclusionDecision.active;
  frameRenderOptions.sectionOcclusionRequested = sectionOcclusionDecision.requested;
  frameRenderOptions.sectionOcclusionDecisionReason = sectionOcclusionDecision.reason;
  const diagnosticSampling = updateRenderDiagnosticSampling(lastFrameTimeMs / 1000);
  frameRenderOptions.collectDiagnostics = diagnosticSampling.collectDiagnostics;
  frameRenderOptions.sampleMeshLightHandoffDiagnostics = diagnosticSampling.sampleDiagnostics;
  frameRenderOptions.breakOverlay = null;
  frameRenderOptions.startupWatchChunk = chunkCoordsForPosition(player.position);
  frameRenderOptions.frameIndex = renderLatencyFrame;
  frameRenderOptions.priorityContext = frameImmediateFovPriorityContext;
  framePreloadMeshCandidates.length = 0;
  frameRenderOptions.preloadMeshCandidates = framePreloadMeshCandidates;
  frameRenderOptions.requiredBacklog = 0;
  frameRenderOptions.allowPreloadMeshBuild = false;
  frameRenderOptions.allowPreloadMeshUpload = false;
  frameRenderOptions.preloadMeshBuildPausedReason = "startup";
  frameRenderOptions.preloadUploadBoundaryRadiusChunks = 0;
  frameRenderOptions.stationaryPreloadUpload = false;
  frameRenderOptions.preloadUploadPressureThrottle = false;
  renderer.render(world, frameCamera, null, frameRenderOptions);
  lastRenderTimeMs = performance.now() - renderStart;
  recordSectionOcclusionFrame(renderer.lastStats);
  let renderStats = renderer.getStats ? renderer.getStats() : {};
  const extraMeshBuildBudget = Math.max(0, startupBudgets.meshBuild - (renderStats.meshBuilds ?? 0));
  const initialMeshWarmup = queueInitialChunkMeshesForFrame(
    extraMeshBuildBudget,
    frameRenderOptions,
    lookDirection,
  );
  if (initialMeshWarmup.asyncQueued > 0) {
    renderStats = {
      ...renderStats,
      meshQueue: (renderStats.meshQueue ?? 0) + initialMeshWarmup.asyncQueued,
      meshWorkerInFlight: (renderStats.meshWorkerInFlight ?? 0) + initialMeshWarmup.asyncQueued,
    };
  }

  let progress = collectInitialWorldLoadProgress({
    world,
    position: player.position,
    radius: INITIAL_CHUNK_RADIUS,
    storageRequired: chunkSectionStorageRequired,
    isStorageReady: isChunkSectionRecordLoadComplete,
    renderStats,
    ...initialWorldLoadRuntimeProgressFields(),
  });
  updateInitialWorldLoadLightingDisplay(progress);
  applyInitialWorldLoadRuntimeProgress(progress);
  noteInitialWorldLoadMeshProgress(now, progress, initialMeshWarmup);
  if (maybeApplyInitialMeshStallFallback(now, progress, frameRenderOptions)) {
    renderStats = renderer.getStats ? renderer.getStats() : renderStats;
    progress = collectInitialWorldLoadProgress({
      world,
      position: player.position,
      radius: INITIAL_CHUNK_RADIUS,
      storageRequired: chunkSectionStorageRequired,
      isStorageReady: isChunkSectionRecordLoadComplete,
      renderStats,
      ...initialWorldLoadRuntimeProgressFields(),
    });
    updateInitialWorldLoadLightingDisplay(progress);
    applyInitialWorldLoadRuntimeProgress(progress);
    noteInitialWorldLoadMeshProgress(now, progress, { started: 1, asyncQueued: 0, syncUploaded: 1 });
  }
  initialWorldLoadState.warningActive = !progress.ready &&
    now - initialWorldLoadState.startedAt >= INITIAL_WORLD_LOAD_HARD_WARNING_MS;

  if (progress.ready) {
    initialWorldLoadState.readyFrames += 1;
  } else {
    initialWorldLoadState.readyFrames = 0;
  }
  applyInitialWorldLoadRuntimeProgress(progress);
  initialWorldLoadState.progress = progress;

  const loadingStatusText = initialWorldLoadState.warningActive
    ? `Still loading - ${initialWorldLoadStatus(progress)}`
    : initialWorldLoadStatus(progress);
  updateLoadingScreen(
    loadingStatusText,
    initialWorldLoadDisplayPercent(progress),
    formatInitialWorldLoadProgress(progress),
  );

  if (
    initialWorldLoadState.readyFrames >= INITIAL_WORLD_LOAD_READY_HOLD_FRAMES &&
    now - initialWorldLoadState.startedAt >= INITIAL_WORLD_LOAD_MIN_VISIBLE_MS
  ) {
    finishInitialWorldLoad();
  }
}

function updateInitialWorldLoadLightingProgress(lightStats = null, budget = 0) {
  if (!initialWorldLoadState.active) return;

  const lighting = initialWorldLoadState.lightingDisplay;
  lighting.processedSections += nonNegativeInteger(lightStats?.processedSections);
  lighting.processedLocalNodes += nonNegativeInteger(lightStats?.processedBlockNodes) +
    nonNegativeInteger(lightStats?.processedSkyNodes);
  lighting.queue = nonNegativeInteger(lightStats?.queue);
  lighting.sectionQueue = nonNegativeInteger(lightStats?.sectionQueue);
  lighting.localQueue = nonNegativeInteger(lightStats?.blockQueue) +
    nonNegativeInteger(lightStats?.skyQueue) +
    nonNegativeInteger(lightStats?.boundaryQueue);
  lighting.deferredBoundaryQueue = nonNegativeInteger(lightStats?.deferredBoundaryQueue);
  lighting.budget = nonNegativeInteger(budget);
}

function initialWorldLoadRuntimeProgressFields() {
  return {
    lightingDisplay: currentInitialWorldLoadLightingDisplay(),
    readyFrames: initialWorldLoadState.readyFrames,
    requiredReadyFrames: INITIAL_WORLD_LOAD_READY_HOLD_FRAMES,
  };
}

function applyInitialWorldLoadRuntimeProgress(progress = {}) {
  progress.lightingDisplay = currentInitialWorldLoadLightingDisplay();
  progress.readyFrames = initialWorldLoadState.readyFrames;
  progress.requiredReadyFrames = INITIAL_WORLD_LOAD_READY_HOLD_FRAMES;
}

function updateInitialWorldLoadLightingDisplay(progress = {}) {
  const lighting = initialWorldLoadState.lightingDisplay;
  const totalChunks = Math.max(1, Math.floor(Number(progress.totalChunks) || 1));
  const litChunks = Math.max(0, Math.min(totalChunks, Math.floor(Number(progress.litChunks) || 0)));
  lighting.chunksLit = litChunks;
  lighting.chunksTotal = totalChunks;

  const allDecorated = progress.decoratedChunks >= totalChunks;
  if (!allDecorated) {
    const provisionalTotal = Math.max(1, lighting.processedSections + lighting.sectionQueue);
    setInitialWorldLoadLightingDisplay("Preparing light sections", {
      stageCount: Math.min(provisionalTotal, lighting.processedSections),
      stageTotal: provisionalTotal,
      percent: Math.min(lighting.percent, 1),
    });
    return;
  }

  if (!lighting.sectionTotalLocked) {
    lighting.sectionTotal = Math.max(1, lighting.processedSections + lighting.sectionQueue);
    lighting.sectionTotalLocked = true;
  }

  if (litChunks >= totalChunks) {
    setInitialWorldLoadLightingDisplay("Finalizing chunks", {
      stageCount: totalChunks,
      stageTotal: totalChunks,
      percent: 100,
    });
    return;
  }

  if (lighting.sectionQueue > 0 || lighting.processedSections < lighting.sectionTotal) {
    const stageCount = visibleStartupLightingStageCount(
      lighting.processedSections,
      lighting.sectionTotal,
      lighting.sectionQueue,
    );
    const stagePercent = ratio(stageCount, lighting.sectionTotal) * 35;
    setInitialWorldLoadLightingDisplay("Preparing light sections", {
      stageCount,
      stageTotal: lighting.sectionTotal,
      percent: stagePercent,
    });
    return;
  }

  if (!lighting.propagationTotalLocked) {
    lighting.propagationTotal = Math.max(1, lighting.processedLocalNodes + lighting.localQueue);
    lighting.propagationTotalLocked = true;
  }

  if (lighting.localQueue > 0 || lighting.processedLocalNodes < lighting.propagationTotal) {
    const stageCount = visibleStartupLightingStageCount(
      lighting.processedLocalNodes,
      lighting.propagationTotal,
      lighting.localQueue,
    );
    const stagePercent = 35 + (ratio(stageCount, lighting.propagationTotal) * 50);
    setInitialWorldLoadLightingDisplay("Propagating light", {
      stageCount,
      stageTotal: lighting.propagationTotal,
      percent: stagePercent,
    });
    return;
  }

  const stagePercent = 85 + (ratio(litChunks, totalChunks) * 15);
  setInitialWorldLoadLightingDisplay("Finalizing chunks", {
    stageCount: litChunks,
    stageTotal: totalChunks,
    percent: stagePercent,
  });
}

function visibleStartupLightingStageCount(processed, total, activeQueue) {
  const normalizedTotal = Math.max(1, nonNegativeInteger(total));
  const normalizedCount = Math.min(normalizedTotal, nonNegativeInteger(processed));
  if (activeQueue > 0 && normalizedCount >= normalizedTotal) {
    return Math.max(0, normalizedTotal - 1);
  }
  return normalizedCount;
}

function setInitialWorldLoadLightingDisplay(label, {
  stageCount = 0,
  stageTotal = 1,
  percent = 0,
} = {}) {
  const lighting = initialWorldLoadState.lightingDisplay;
  const normalizedStageTotal = Math.max(1, nonNegativeInteger(stageTotal));
  const normalizedStageCount = Math.min(normalizedStageTotal, nonNegativeInteger(stageCount));
  const normalizedStagePercent = clampPercent(ratio(normalizedStageCount, normalizedStageTotal) * 100);
  const normalizedPercent = Math.max(lighting.percent, clampPercent(percent));
  const total = 1000;
  const count = Math.max(lighting.count, Math.floor((normalizedPercent / 100) * total));

  lighting.label = label;
  lighting.stageCount = normalizedStageCount;
  lighting.stageTotal = normalizedStageTotal;
  lighting.stagePercent = normalizedStagePercent;
  lighting.percent = normalizedPercent;
  lighting.total = total;
  lighting.count = count;
}

function currentInitialWorldLoadLightingDisplay() {
  const lighting = initialWorldLoadState.lightingDisplay;
  return {
    label: lighting.label,
    count: lighting.count,
    total: lighting.total,
    percent: lighting.percent,
    stageCount: lighting.stageCount,
    stageTotal: lighting.stageTotal,
    stagePercent: lighting.stagePercent,
    chunksLit: lighting.chunksLit,
    chunksTotal: lighting.chunksTotal,
    queue: lighting.queue,
    sectionQueue: lighting.sectionQueue,
    localQueue: lighting.localQueue,
    deferredBoundaryQueue: lighting.deferredBoundaryQueue,
    budget: lighting.budget,
  };
}

function createInitialWorldLoadLightingDisplayState() {
  return {
    label: "Preparing light sections",
    count: 0,
    total: 1000,
    percent: 0,
    stageCount: 0,
    stageTotal: 1,
    stagePercent: 0,
    chunksLit: 0,
    chunksTotal: 1,
    queue: 0,
    sectionQueue: 0,
    localQueue: 0,
    deferredBoundaryQueue: 0,
    budget: 0,
    processedSections: 0,
    processedLocalNodes: 0,
    sectionTotal: 0,
    sectionTotalLocked: false,
    propagationTotal: 0,
    propagationTotalLocked: false,
  };
}

function nonNegativeInteger(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.floor(Number(value) || 0)));
}

function ratio(value, total) {
  return total > 0 ? Math.max(0, Math.min(1, value / total)) : 0;
}

function noteInitialWorldLoadMeshProgress(now, progress = {}, warmup = {}) {
  const signature = [
    progress.center?.lit ? 1 : 0,
    progress.center?.meshed ? 1 : 0,
    progress.center?.renderable ? 1 : 0,
    progress.center?.drawn ? 1 : 0,
    progress.meshedChunks ?? 0,
    progress.meshQueue ?? 0,
    progress.meshUploadQueue ?? 0,
    progress.meshWorkerInFlight ?? 0,
    warmup.started ?? 0,
    warmup.syncUploaded ?? 0,
  ].join(":");
  if (signature === initialWorldLoadState.lastMeshSignature) return;

  initialWorldLoadState.lastMeshSignature = signature;
  initialWorldLoadState.lastMeshProgressAt = now;
}

function maybeApplyInitialMeshStallFallback(now, progress = {}, meshOptions = frameRenderOptions) {
  if (!initialWorldLoadState.active || initialWorldLoadState.centerMeshFallbackApplied) return false;
  if (progress.center?.meshed && progress.center?.drawn) return false;
  if (now - initialWorldLoadState.lastMeshProgressAt < INITIAL_WORLD_LOAD_MESH_STALL_TIMEOUT_MS) {
    return false;
  }

  const center = chunkCoordsForPosition(player.position);
  const chunk = world.getChunk(center.cx, center.cz);
  if (!chunk || !isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)) return false;

  renderer.uploadChunk(world, chunk, meshOptions);
  initialWorldLoadState.meshStallFallbacks += 1;
  initialWorldLoadState.centerMeshFallbackApplied = true;
  initialWorldLoadState.lastMeshProgressAt = now;
  return true;
}

function queueInitialChunkMeshesForFrame(
  maxBuilds = 0,
  meshOptions = frameRenderOptions,
  priorityDirection = frameLookDirection,
  priorityContext = frameImmediateFovPriorityContext,
) {
  const budget = Math.max(0, Math.floor(Number.isFinite(maxBuilds) ? maxBuilds : 0));
  const result = { started: 0, asyncQueued: 0, syncUploaded: 0 };
  if (!world || !player || budget <= 0) return result;

  const { cx: pcx, cz: pcz } = chunkCoordsForPosition(player.position);
  const offsets = priorityDirection
    ? chunkPriorityOffsetCache.getPriorityOffsets(INITIAL_CHUNK_RADIUS, priorityDirection, priorityContext)
    : chunkPriorityOffsetCache.getDistanceOffsets(INITIAL_CHUNK_RADIUS);
  const meshWorkerCount = Math.max(0, Math.floor(renderer.getStats?.().meshWorkerCount ?? 0));

  for (const { dx, dz } of offsets) {
    if (result.started >= budget) break;
    const chunk = world.getChunk(pcx + dx, pcz + dz);
    if (
      !chunk ||
      !isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT) ||
      !canMeshChunk(chunk, { ...meshOptions, world })
    ) {
      continue;
    }

    if (renderer.queueOrBuildChunkMesh(world, chunk, meshOptions)) {
      result.started += 1;
      result.asyncQueued += 1;
      continue;
    }

    if (meshWorkerCount === 0) {
      renderer.uploadChunk(world, chunk, meshOptions);
      result.started += 1;
      result.syncUploaded += 1;
    }
  }

  return result;
}

function streamInitialWorldLoadForFrame(workBudgets = activeChunkWorkBudgets(), lookDirection = frameLookDirection) {
  updateFrameImmediateFovPriorityContext(
    player.position,
    lookDirection,
    player.velocity,
    target,
    INITIAL_CHUNK_RADIUS,
  );
  const startupBudgets = initialWorldLoadWorkBudgets(workBudgets);
  const loadBudget = startupBudgets.load;
  const appliedLoads = processQueuedChunkSectionRecordLoadResults(loadBudget, {
    priorityPosition: player.position,
    priorityRadius: INITIAL_CHUNK_RADIUS,
    priorityDirection: lookDirection,
    priorityContext: frameImmediateFovPriorityContext,
    fallbackToAny: false,
  });
  lastStorageLoadApplies = appliedLoads;
  const activeLoads = countActiveChunkSectionRecordLoadsInRadius(
    player.position,
    INITIAL_CHUNK_RADIUS,
  );
  const loadStartBudget = Math.max(0, Math.min(
    loadBudget - appliedLoads,
    loadBudget - activeLoads,
  ));
  frameChunkLoadOptions.priorityDirection = lookDirection;
  frameChunkLoadOptions.priorityContext = frameImmediateFovPriorityContext;
  lastStorageLoadStarts = queueChunkSectionRecordLoadsAround(
    player.position,
    INITIAL_CHUNK_RADIUS,
    loadStartBudget,
    {
      ...frameChunkLoadOptions,
      storageTimeoutMs: INITIAL_WORLD_LOAD_STORAGE_TIMEOUT_MS,
      lane: CHUNK_STORAGE_LANE_REQUIRED_VISIBLE,
    },
  );

  frameEnsureChunksOptions.canCreateChunk = isChunkSectionRecordLoadComplete;
  frameEnsureChunksOptions.priorityDirection = lookDirection;
  frameEnsureChunksOptions.priorityContext = frameImmediateFovPriorityContext;
  const chunkRequestBudget = chunkGenerationRequestBudget(startupBudgets.generation);
  world.ensureChunksAround(
    player.position,
    INITIAL_CHUNK_RADIUS,
    0,
    {
      ...frameEnsureChunksOptions,
      canRequestChunk: isChunkSectionRecordLoadComplete,
      maxRequests: chunkRequestBudget,
      lane: CHUNK_WORK_LANE_REQUIRED_VISIBLE,
    },
  );

  const generationStart = performance.now();
  frameChunkGeneratorPumpOptions.canCreateChunk = isChunkSectionRecordLoadComplete;
  lastGenerationStarts = chunkGenerator.pump(
    world,
    startupBudgets.generation,
    {
      ...frameChunkGeneratorPumpOptions,
      allowSynchronousFallback: true,
    },
  );
  lastGenerationTimeMs = performance.now() - generationStart;

  return Math.max(
    pendingChunkSectionRecordChunks.size,
    queuedChunkSectionRecordResultCount(),
    world.getChunkLifecycleStats?.().queues?.generation ?? 0,
    chunkGenerator.pendingCount,
  );
}

function streamWorldForFrame(
  workBudgets = activeChunkWorkBudgets(),
  lookDirection = frameLookDirection,
  preloadBudgets = activePreloadChunkWorkBudgets(workBudgets),
) {
  updateFrameImmediateFovPriorityContext(
    player.position,
    lookDirection,
    player.velocity,
    target,
    graphicsSettings.renderDistance,
  );
  const loadBudget = workBudgets.load ?? 0;
  const requiredLoadBudget = chunkWorkDecision?.requiredBudgets?.load ?? 0;
  promoteChunkSectionRecordLoadsInRequiredRenderScope(
    player.position,
    graphicsSettings.renderDistance,
  );
  lastChunkPreloadDirectionSource = writeChunkPreloadDirection(framePreloadDirection, {
    lookDirection,
    velocity: player.velocity,
  });
  lastChunkLazyPreloadPlan = createLazyPreloadPlan({
    requiredBacklog: lastHardRenderBacklog.total,
    preloadBudgets,
    frameTimeMs: chunkWorkDecision?.frameTimeMs ?? lastFrameWorkTimeMs,
    frameBudgetMs: chunkWorkDecision?.frameBudgetMs ?? currentFrameBudgetMs(),
    saturated: chunkWorkDecision?.saturated ?? false,
    movingFast: chunkWorkDecision?.movingFast ?? false,
    inputActive: chunkWorkDecision?.inputActive ?? false,
    uploadPressure: chunkWorkDecision?.uploadPressure ?? false,
    overBudget: chunkWorkDecision?.overBudget ?? false,
    directionSource: lastChunkPreloadDirectionSource,
  });
  const preloadLoadBudget = Math.max(0, Math.min(
    lastChunkLazyPreloadPlan.loadBudget ?? 0,
    loadBudget,
  ));
  lastChunkPreloadStorageDrops = dropQueuedChunkSectionRecordPreloadResultsOutsideScope(
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    frameImmediateFovPriorityContext,
    CHUNK_PRELOAD_BACKLOG_CAP,
  );
  lastChunkPreloadGenerationCancels = cancelQueuedChunkPreloadRequestsOutsideScope(
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    frameImmediateFovPriorityContext,
    CHUNK_PRELOAD_BACKLOG_CAP,
  );
  const requiredStorageBacklog = countChunkSectionRecordLoadBacklog(
    player.position,
    graphicsSettings.renderDistance,
  );
  const requiredStorageActiveBeforeApply = countActiveChunkSectionRecordLoadsInRenderScope(
    player.position,
    graphicsSettings.renderDistance,
  );
  const requiredStorageBudgetPlan = planRequiredVisibleStorageBudget({
    loadBudget,
    requiredStorageBacklog,
    requiredStorageActive: requiredStorageActiveBeforeApply,
  });
  const { requiredStorageReserve, hardLoadBudget, totalStorageActiveCap } = requiredStorageBudgetPlan;
  // Required render-scope storage work gets first claim on the shared load budget.
  const hardStorageLoadApplies = processQueuedChunkSectionRecordLoadResults(hardLoadBudget, {
    priorityPosition: player.position,
    priorityRadius: graphicsSettings.renderDistance,
    priorityRenderScope: true,
    priorityDirection: lookDirection,
    priorityContext: frameImmediateFovPriorityContext,
    fallbackToAny: false,
  });
  const requiredStorageActive = countActiveChunkSectionRecordLoadsInRenderScope(
    player.position,
    graphicsSettings.renderDistance,
  );
  const totalStorageActiveBeforeHardStarts = activeChunkSectionRecordLoadCount();
  const requiredStorageStartPlan = planRequiredVisibleStorageStarts({
    hardLoadBudget,
    totalStorageActiveCap,
    requiredStorageReserve,
    hardStorageLoadApplies,
    requiredStorageActive,
    totalStorageActiveBeforeHardStarts,
  });
  const loadStartBudget = requiredStorageStartPlan.loadStartBudget;
  frameChunkLoadOptions.priorityDirection = lookDirection;
  frameChunkLoadOptions.priorityContext = frameImmediateFovPriorityContext;
  lastStorageLoadStarts = queueChunkSectionRecordLoadsAround(
    player.position,
    graphicsSettings.renderDistance,
    loadStartBudget,
    {
      ...frameChunkLoadOptions,
      requiredRenderScope: true,
    },
  );
  const requiredStorageWorkThisFrame = hardStorageLoadApplies + lastStorageLoadStarts;
  const preloadStorageApplyPlan = planPreloadStorageApplyBudget({
    preloadLoadBudget,
    requiredLoadBudget,
    requiredStorageReserve,
    requiredStorageWorkThisFrame,
  });
  const preloadApplyBudget = preloadStorageApplyPlan.preloadApplyBudget;
  // Leftover load budget can apply optional preload results without taking required-visible results.
  const preloadStorageLoadApplies = processQueuedChunkSectionRecordLoadResults(preloadApplyBudget, {
    preloadPosition: player.position,
    hardRadius: graphicsSettings.renderDistance,
    preloadRadius: CHUNK_PRELOAD_AHEAD_RADIUS,
    priorityDirection: framePreloadDirection,
    priorityContext: frameImmediateFovPriorityContext,
    lane: CHUNK_STORAGE_LANE_PRELOAD,
    fallbackToAny: false,
  });
  lastStorageLoadApplies = hardStorageLoadApplies + preloadStorageLoadApplies;
  const preloadStorageActive = countActiveChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_PRELOAD);
  const totalStorageActive = activeChunkSectionRecordLoadCount();
  const preloadBacklogBeforeStarts = countPreloadBacklog(
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    frameImmediateFovPriorityContext,
  );
  const preloadActiveWorkBeforeStarts = preloadBacklogBeforeStarts.activeWork ?? preloadBacklogBeforeStarts.total;
  const preloadBacklogCapacity = Math.max(0, CHUNK_PRELOAD_BACKLOG_CAP - preloadActiveWorkBeforeStarts);
  const preloadInFlightCapacity = Math.max(0, CHUNK_PRELOAD_IN_FLIGHT_CAP - preloadBacklogBeforeStarts.inFlight);
  const preloadStorageStartPlan = planPreloadStorageStarts({
    preloadApplyBudget,
    preloadStorageLoadApplies,
    preloadStorageActive,
    totalStorageActive,
    totalStorageActiveCap,
    requiredStorageReserve,
    preloadBacklogCapacity,
    preloadInFlightCapacity,
  });
  const preloadLoadStartBudget = preloadStorageStartPlan.preloadLoadStartBudget;
  frameChunkPreloadStartStats.adjacentStorageStarts = 0;
  frameChunkPreloadStartStats.directionalStorageStarts = 0;
  lastChunkPreloadStorageStarts = preloadLoadStartBudget > 0
    ? queueChunkSectionRecordPreloadsAround(
      player.position,
      graphicsSettings.renderDistance,
      CHUNK_PRELOAD_AHEAD_RADIUS,
      preloadLoadStartBudget,
      framePreloadDirection,
      frameImmediateFovPriorityContext,
      {
        allowAdjacent: lastChunkLazyPreloadPlan.adjacent,
        allowDirectional: lastChunkLazyPreloadPlan.directional,
        stats: frameChunkPreloadStartStats,
      },
    )
    : 0;
  lastChunkPreloadAdjacentStorageStarts = frameChunkPreloadStartStats.adjacentStorageStarts;
  lastChunkPreloadDirectionalStorageStarts = frameChunkPreloadStartStats.directionalStorageStarts;
  frameEnsureChunksOptions.canCreateChunk = isChunkSectionRecordLoadComplete;
  frameEnsureChunksOptions.priorityDirection = lookDirection;
  frameEnsureChunksOptions.priorityContext = frameImmediateFovPriorityContext;
  const chunkRequestBudget = chunkGenerationRequestBudget(workBudgets.generation ?? 0, {
    reserveRequiredVisible: lastHardRenderBacklog.generationMissing > 0,
    position: player.position,
    hardRadius: graphicsSettings.renderDistance,
  });
  requestChunksForRequiredRenderScope(
    player.position,
    graphicsSettings.renderDistance,
    chunkRequestBudget,
    {
      canRequestChunk: isChunkSectionRecordLoadComplete,
      priorityDirection: lookDirection,
      priorityContext: frameImmediateFovPriorityContext,
    },
  );
  const preloadGenerationRequestBudget = chunkPreloadGenerationRequestBudget(
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    Math.min(
      chunkPreloadRequestBudget({ generation: lastChunkLazyPreloadPlan.generationBudget }),
      Math.max(0, CHUNK_PRELOAD_BACKLOG_CAP - preloadActiveWorkBeforeStarts - lastChunkPreloadStorageStarts),
    ),
    frameImmediateFovPriorityContext,
  );
  frameChunkPreloadStartStats.adjacentGenerationRequests = 0;
  frameChunkPreloadStartStats.directionalGenerationRequests = 0;
  lastChunkPreloadRequests = preloadGenerationRequestBudget > 0
    ? queueChunkPreloadRequestsAround(
      player.position,
      graphicsSettings.renderDistance,
      CHUNK_PRELOAD_AHEAD_RADIUS,
      preloadGenerationRequestBudget,
      framePreloadDirection,
      frameImmediateFovPriorityContext,
      {
        allowAdjacent: lastChunkLazyPreloadPlan.adjacent,
        allowDirectional: lastChunkLazyPreloadPlan.directional,
        stats: frameChunkPreloadStartStats,
      },
    )
    : 0;
  lastChunkPreloadAdjacentRequests = frameChunkPreloadStartStats.adjacentGenerationRequests;
  lastChunkPreloadDirectionalRequests = frameChunkPreloadStartStats.directionalGenerationRequests;
  const generationStart = performance.now();
  frameChunkGeneratorPumpOptions.canCreateChunk = isChunkSectionRecordLoadComplete;
  lastGenerationStarts = chunkGenerator.pump(world, workBudgets.generation, frameChunkGeneratorPumpOptions);
  lastGenerationTimeMs = performance.now() - generationStart;
  const pruneRenderStats = renderer.getStats ? renderer.getStats() : {};
  const pruneRetainedStats = currentRetainedStatsForTarget();
  const retentionTarget = retainedChunkTargetForPreset(
    graphicsSettings,
    pruneRenderStats,
    pruneRetainedStats,
  );
  const retentionPressure = buildChunkRetentionPressure({
    loadedChunks: world.chunks?.size ?? 0,
    renderStats: pruneRenderStats,
    retainedStats: pruneRetainedStats,
    unloadStats: world.getUnloadStats?.() ?? {},
    preset: graphicsSettings.preset,
  });
  lastChunkRetentionPressure = retentionPressure;
  refreshRequiredWorkerChunkKeys();
  framePruneChunksOptions.maxUnloads = chunkUnloadBudgetForPressure(
    workBudgets.unload,
    retentionPressure,
    lastChunkUnloadPressure,
  );
  framePruneChunksOptions.retainedCountCap = retentionTarget.retainedTarget;
  framePruneChunksOptions.retainedMemoryBytesCap = retentionTarget.retainedMemoryTargetBytes;
  framePruneChunksOptions.getRetainedChunkInfo = retainedChunkPruneInfo;
  framePruneChunksOptions.shouldProtectChunk = shouldProtectChunkFromUnload;
  framePruneChunksOptions.releaseRetainedResources = true;
  framePruneChunksOptions.frame = renderLatencyFrame;
  world.pruneChunksAround(
    player.position,
    retainedChunkScopeRadius(graphicsSettings.renderDistance, CHUNK_PRELOAD_AHEAD_RADIUS),
    disposeRendererChunk,
    framePruneChunksOptions,
  );
  lastUnloadProcessed = world.getUnloadStats?.().processed ?? 0;
  maybeStartRetainedCleanupSave();
  lastChunkPreloadBacklog = countChunkSectionRecordPreloadBacklog(
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    frameImmediateFovPriorityContext,
  );
  return Math.max(
    pendingChunkSectionRecordChunks.size,
    queuedChunkSectionRecordResultCount(),
    world.getChunkLifecycleStats?.().queues?.generation ?? 0,
    chunkGenerator.pendingCount,
  );
}

function disposeRendererChunk(chunk, context = {}) {
  return renderer.disposeChunk(chunk, context);
}

function refreshRequiredWorkerChunkKeys() {
  frameRequiredWorkerChunkKeys.clear();
  for (const request of chunkGenerator?.inFlight?.values?.() ?? []) {
    if (request?.lane !== CHUNK_WORK_LANE_REQUIRED_VISIBLE) continue;
    frameRequiredWorkerChunkKeys.add(request.key ?? chunkRecordChunkKey(request.cx, request.cz));
  }
  for (const job of renderer?.meshJobs?.values?.() ?? []) {
    if (job?.requiredVisible !== true && job?.lane !== CHUNK_WORK_LANE_REQUIRED_VISIBLE) continue;
    frameRequiredWorkerChunkKeys.add(job.key ?? chunkRecordChunkKey(job.cx, job.cz));
  }
}

function shouldProtectChunkFromUnload(chunk) {
  if (!chunk || !player?.position) return false;
  const key = chunkRecordChunkKey(chunk.cx, chunk.cz);
  if (frameRequiredWorkerChunkKeys.has(key)) {
    return { protected: true, requiredWorker: true };
  }
  if (isChunkCoordInRequiredRenderScope(
    chunk.cx,
    chunk.cz,
    player.position,
    graphicsSettings.renderDistance,
  )) {
    return { protected: true, requiredVisible: true };
  }
  return false;
}

function retainedChunkPruneInfo(chunk) {
  if (!chunk || !player?.position) return null;

  const activity = classifyChunkCoordActivity(
    chunk.cx,
    chunk.cz,
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    frameImmediateFovPriorityContext,
    {
      chunk,
      source: "retained-prune",
      demotePreviousHardToRetained: true,
    },
  );
  if (activity.activityClass !== ChunkActivityClass.RETAINED) return null;

  const center = chunkCoordsForPosition(player.position);
  const key = chunkRecordChunkKey(chunk.cx, chunk.cz);
  const usefulPreloadRetainedChunk = chunk.workLane === CHUNK_WORK_LANE_PRELOAD ||
    chunkPreloadHitKeys.has(key);
  return {
    estimatedBytes: estimateRetainedChunkBytes(chunk),
    distance: Math.max(Math.abs(chunk.cx - center.cx), Math.abs(chunk.cz - center.cz)),
    useful: usefulPreloadRetainedChunk &&
      isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.GENERATED),
  };
}

function normalizeChunkStorageLane(lane) {
  return lane === CHUNK_STORAGE_LANE_REQUIRED_VISIBLE
    ? CHUNK_STORAGE_LANE_REQUIRED_VISIBLE
    : CHUNK_STORAGE_LANE_PRELOAD;
}

function chunkStorageLanePriority(lane) {
  return normalizeChunkStorageLane(lane) === CHUNK_STORAGE_LANE_REQUIRED_VISIBLE ? 1 : 0;
}

function promoteChunkSectionRecordStorageLane(key, lane) {
  const nextLane = normalizeChunkStorageLane(lane);
  const pendingLane = pendingChunkSectionRecordLanes.get(key);
  if (
    pendingChunkSectionRecordChunks.has(key) &&
    (!pendingLane || chunkStorageLanePriority(nextLane) > chunkStorageLanePriority(pendingLane))
  ) {
    if (
      nextLane === CHUNK_STORAGE_LANE_REQUIRED_VISIBLE &&
      pendingLane != null &&
      normalizeChunkStorageLane(pendingLane) === CHUNK_STORAGE_LANE_PRELOAD
    ) {
      recordChunkPreloadHitKey(key);
    }
    pendingChunkSectionRecordLanes.set(key, nextLane);
  }

  const queuedLane = queuedChunkSectionRecordResultLanes.get(key);
  if (
    queuedChunkSectionRecordResultChunks.has(key) &&
    (!queuedLane || chunkStorageLanePriority(nextLane) > chunkStorageLanePriority(queuedLane))
  ) {
    if (
      nextLane === CHUNK_STORAGE_LANE_REQUIRED_VISIBLE &&
      queuedLane != null &&
      normalizeChunkStorageLane(queuedLane) === CHUNK_STORAGE_LANE_PRELOAD
    ) {
      recordChunkPreloadHitKey(key);
    }
    queuedChunkSectionRecordResultLanes.set(key, nextLane);
    for (let index = queuedChunkSectionRecordResultHead; index < queuedChunkSectionRecordResults.length; index += 1) {
      const result = queuedChunkSectionRecordResults[index];
      if (result?.key === key) {
        result.lane = nextLane;
        break;
      }
    }
  }
}

function promoteChunkSectionRecordLoadsInRequiredRenderScope(position, radius) {
  if (!position) return;

  const scopePosition = writeRenderDistanceScopePosition(position, [0, 0, 0]);
  const renderDistance = normalizedRenderDistance(radius);
  for (const key of pendingChunkSectionRecordChunks) {
    const coords = parseChunkRecordChunkKey(key);
    if (!coords || !chunkRecordResultInRenderScope(coords, scopePosition, renderDistance)) continue;
    promoteChunkSectionRecordStorageLane(key, CHUNK_STORAGE_LANE_REQUIRED_VISIBLE);
  }
  for (let index = queuedChunkSectionRecordResultHead; index < queuedChunkSectionRecordResults.length; index += 1) {
    const result = queuedChunkSectionRecordResults[index];
    if (!chunkRecordResultInRenderScope(result, scopePosition, renderDistance)) continue;
    promoteChunkSectionRecordStorageLane(result.key, CHUNK_STORAGE_LANE_REQUIRED_VISIBLE);
  }
}

function queueChunkSectionRecordLoadsAround(position, radius, maxStarts = Infinity, {
  priorityDirection = null,
  priorityContext = null,
  storageTimeoutMs = null,
  requiredRenderScope = false,
  lane = requiredRenderScope ? CHUNK_STORAGE_LANE_REQUIRED_VISIBLE : CHUNK_STORAGE_LANE_PRELOAD,
} = {}) {
  if (!chunkSectionStorageRequired) return 0;

  const startBudget = Number.isFinite(maxStarts)
    ? Math.max(0, Math.floor(maxStarts))
    : Infinity;
  if (requiredRenderScope) {
    let started = 0;
    forEachRequiredRenderScopeChunk(position, radius, priorityDirection, (cx, cz) => {
      if (started >= startBudget) return false;
      if (queueChunkSectionRecordLoad(cx, cz, { storageTimeoutMs, lane })) started += 1;
      return true;
    }, priorityContext);
    return started;
  }

  const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
  const normalizedRadius = Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
  const offsets = priorityDirection
    ? chunkPriorityOffsetCache.getPriorityOffsets(normalizedRadius, priorityDirection, priorityContext)
    : chunkPriorityOffsetCache.getDistanceOffsets(normalizedRadius);

  let started = 0;
  for (const { dx, dz } of offsets) {
    if (started >= startBudget) break;
    const cx = pcx + dx;
    const cz = pcz + dz;
    if (queueChunkSectionRecordLoad(cx, cz, { storageTimeoutMs, lane })) started += 1;
  }
  return started;
}

function queueChunkSectionRecordPreloadsAround(
  position,
  hardRadius,
  preloadRadius,
  maxStarts = Infinity,
  priorityDirection = null,
  priorityContext = null,
  {
    allowAdjacent = true,
    allowDirectional = true,
    stats = null,
  } = {},
) {
  if (!chunkSectionStorageRequired) return 0;

  let started = 0;
  forEachChunkPreloadCandidate(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
    { allowAdjacent, allowDirectional },
    (cx, cz, _dx, _dz, scope) => {
      if (started >= maxStarts) return false;
      if (queueChunkSectionRecordLoad(cx, cz, {
        lane: CHUNK_STORAGE_LANE_PRELOAD,
      })) {
        started += 1;
        recordChunkPreloadAttempt(cx, cz);
        if (scope === ChunkLoadingScope.ADJACENT_PRELOAD) {
          if (stats) stats.adjacentStorageStarts = (stats.adjacentStorageStarts ?? 0) + 1;
        } else if (scope === ChunkLoadingScope.DIRECTIONAL_PRELOAD) {
          if (stats) stats.directionalStorageStarts = (stats.directionalStorageStarts ?? 0) + 1;
        }
      }
      return true;
    },
  );
  return started;
}

function queueChunkPreloadRequestsAround(
  position,
  hardRadius,
  preloadRadius,
  maxRequests = Infinity,
  priorityDirection = null,
  priorityContext = null,
  {
    allowAdjacent = true,
    allowDirectional = true,
    stats = null,
  } = {},
) {
  if (!world) return 0;

  let requested = 0;
  forEachChunkPreloadCandidate(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
    { allowAdjacent, allowDirectional },
    (cx, cz, dx, dz, scope) => {
      if (requested >= maxRequests) return false;
      if (!isChunkSectionRecordLoadComplete(cx, cz)) return true;
      if (world.requestChunk(
        cx,
        cz,
        CHUNK_PRELOAD_GENERATION_PRIORITY_BASE +
          Math.min(
            chunkPreloadPriority(dx, dz, priorityDirection),
            chunkPriority(dx, dz, priorityDirection, { priorityContext }),
          ),
        { lane: CHUNK_WORK_LANE_PRELOAD },
      )) {
        requested += 1;
        recordChunkPreloadAttempt(cx, cz);
        if (scope === ChunkLoadingScope.ADJACENT_PRELOAD) {
          if (stats) stats.adjacentGenerationRequests = (stats.adjacentGenerationRequests ?? 0) + 1;
        } else if (scope === ChunkLoadingScope.DIRECTIONAL_PRELOAD) {
          if (stats) stats.directionalGenerationRequests = (stats.directionalGenerationRequests ?? 0) + 1;
        }
      }
      return true;
    },
  );
  return requested;
}

function collectPreloadMeshCandidatesForFrame(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
  meshOptions = frameRenderOptions,
  out = framePreloadMeshCandidates,
  {
    allowAdjacent = true,
    allowDirectional = true,
  } = {},
) {
  out.length = 0;
  if (!world || !position) return out;

  forEachChunkPreloadCandidate(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
    { allowAdjacent, allowDirectional },
    (cx, cz, _dx, _dz, scope) => {
      const chunk = world.getChunk(cx, cz);
      if (chunk) {
        const currentlyRetained = chunk.activityClass === ChunkActivityClass.RETAINED;
        if (!currentlyRetained) {
          writeChunkActivityHint(chunk, ChunkActivityClass.PRELOAD, {
            loadingScope: scope,
            frame: world?.renderLatencyFrame ?? -1,
            source: "preload-mesh-candidate",
          });
        }
      }
      if (
        chunk &&
        chunk.activityClass === ChunkActivityClass.PRELOAD &&
        isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT) &&
        canMeshChunk(chunk, { ...meshOptions, world })
      ) {
        out.push(chunk);
      }
      return true;
    },
  );
  return out;
}

function forEachChunkPreloadCandidate(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
  {
    allowAdjacent = true,
    allowDirectional = true,
  } = {},
  callback,
) {
  if (!position || typeof callback !== "function") return 0;

  const allowedScopes = [];
  if (allowAdjacent) allowedScopes.push(ChunkLoadingScope.ADJACENT_PRELOAD);
  if (allowDirectional) allowedScopes.push(ChunkLoadingScope.DIRECTIONAL_PRELOAD);
  if (allowedScopes.length === 0) return 0;

  const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
  const hardScopeRadius = requiredRenderScopeChunkRadius(hardRadius);
  const offsets = chunkPriorityOffsetCache.getPriorityOffsets(
    hardScopeRadius + preloadRadius,
    priorityDirection,
    priorityContext,
  );
  let visited = 0;
  for (const expectedScope of allowedScopes) {
    for (const { dx, dz } of offsets) {
      const cx = pcx + dx;
      const cz = pcz + dz;
      const scope = classifyChunkCoordLoadingScope(
        cx,
        cz,
        position,
        hardRadius,
        preloadRadius,
        priorityDirection,
        priorityContext,
      );
      if (scope !== expectedScope) continue;
      visited += 1;
      if (callback(cx, cz, dx, dz, scope) === false) return visited;
    }
  }
  return visited;
}

function requestChunksForRequiredRenderScope(position, radius, maxRequests = Infinity, {
  canRequestChunk = null,
  priorityDirection = null,
  priorityContext = null,
} = {}) {
  if (!world || !position) {
    return { requested: 0, loaded: 0, total: 0, queued: world?.queuedGenerationChunks?.size ?? 0 };
  }

  const budget = maxRequests === Infinity
    ? Infinity
    : Math.max(0, Math.floor(Number(maxRequests) || 0));
  let requested = 0;
  let loaded = 0;
  const total = forEachRequiredRenderScopeChunk(position, radius, priorityDirection, (cx, cz, dx, dz) => {
    const key = `${cx},${cz}`;
    if (world.chunks.has(key)) {
      const chunk = world.chunks.get(key);
      if (chunk?.workLane === CHUNK_WORK_LANE_PRELOAD) recordChunkPreloadHitKey(key);
      writeChunkActivityHint(chunk, ChunkActivityClass.HARD, {
        loadingScope: ChunkLoadingScope.HARD,
        frame: world?.renderLatencyFrame ?? -1,
        source: "required-render-scope",
      });
      world.promoteChunkWorkLane?.(cx, cz, CHUNK_WORK_LANE_REQUIRED_VISIBLE);
      loaded += 1;
      return;
    }

    const priority = chunkPriority(dx, dz, priorityDirection, { priorityContext });
    const existing = world.queuedGenerationChunks?.get(key);
    if (existing) {
      existing.priority = priority;
      if (existing.lane === CHUNK_WORK_LANE_PRELOAD) recordChunkPreloadHitKey(key);
      existing.lane = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
      return;
    }
    if (canRequestChunk && !canRequestChunk(cx, cz)) return;
    if (requested >= budget) return;
    if (world.requestChunk(cx, cz, priority, { lane: CHUNK_WORK_LANE_REQUIRED_VISIBLE })) requested += 1;
  }, priorityContext);

  return {
    requested,
    loaded,
    total,
    queued: world.queuedGenerationChunks?.size ?? 0,
    complete: loaded === total,
  };
}

function chunkPreloadRequestBudget(workBudgets = {}) {
  const generationBudget = Number(workBudgets.generation);
  if (generationBudget === Infinity) return Infinity;
  if (!Number.isFinite(generationBudget)) return 0;
  return Math.max(
    0,
    Math.floor(generationBudget * CHUNK_PRELOAD_REQUESTS_PER_GENERATION_BUDGET),
  );
}

function chunkGenerationRequestBudget(generationBudget, {
  reserveRequiredVisible = false,
  position = null,
  hardRadius = 0,
} = {}) {
  const budget = Number(generationBudget);
  if (budget === Infinity) return Infinity;
  if (!Number.isFinite(budget)) return 0;

  const queued = countQueuedGenerationRequestsByLane(CHUNK_WORK_LANE_REQUIRED_VISIBLE);
  const inFlight = chunkGenerator?.getStats?.(world)?.inFlightRequiredVisible ?? 0;
  const available = Math.max(0, Math.floor(budget) - queued - inFlight);
  if (available > 0) return available;
  if (
    reserveRequiredVisible &&
    Math.floor(budget) > 0 &&
    releaseQueuedGenerationRequestOutsideRenderScope(position, hardRadius)
  ) {
    return 1;
  }
  return 0;
}

function countQueuedGenerationRequestsByLane(lane) {
  let count = 0;
  for (const request of world?.generationQueue ?? []) {
    if ((request?.lane ?? CHUNK_WORK_LANE_REQUIRED_VISIBLE) === lane) count += 1;
  }
  return count;
}

function chunkPreloadGenerationRequestBudget(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection,
  requestBudget,
  priorityContext = null,
) {
  const budget = Number(requestBudget);
  if (budget === Infinity) return Infinity;
  if (!Number.isFinite(budget)) return 0;

  const queued = countChunkPreloadGenerationBacklog(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
  const inFlight = countInFlightPreloadGenerationRequests();
  return Math.max(0, Math.floor(budget) - queued - inFlight);
}

function countInFlightPreloadGenerationRequests() {
  return chunkGenerator?.getStats?.(world)?.inFlightPreload ?? 0;
}

function releaseQueuedGenerationRequestOutsideRenderScope(position, radius) {
  if (!world?.queuedGenerationChunks || !position) return false;

  const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
  const scopePosition = writeRenderDistanceScopePosition(position, [0, 0, 0]);
  const renderDistance = normalizedRenderDistance(radius);
  let best = null;
  let bestDistance = -1;
  for (const request of world.queuedGenerationChunks.values()) {
    if (isChunkCoordInRequiredRenderScope(request.cx, request.cz, position, renderDistance, scopePosition)) {
      continue;
    }
    const distance = Math.max(Math.abs(request.cx - pcx), Math.abs(request.cz - pcz));
    if (distance <= bestDistance) continue;
    best = request;
    bestDistance = distance;
  }
  return best ? world.removeChunkRequest(best.cx, best.cz) : false;
}

function queueChunkSectionRecordLoad(cx, cz, {
  storageTimeoutMs = null,
  lane = CHUNK_STORAGE_LANE_PRELOAD,
} = {}) {
  const key = chunkRecordChunkKey(cx, cz);
  if (loadedChunkSectionRecordChunks.has(key)) return false;
  const normalizedLane = normalizeChunkStorageLane(lane);
  if (pendingChunkSectionRecordChunks.has(key) || queuedChunkSectionRecordResultChunks.has(key)) {
    promoteChunkSectionRecordStorageLane(key, normalizedLane);
    return false;
  }

  const generation = worldLoadGeneration;
  let timedOut = false;
  const timeoutMs = Math.max(0, Number(storageTimeoutMs) || 0);
  pendingChunkSectionRecordChunks.add(key);
  pendingChunkSectionRecordLanes.set(key, normalizedLane);
  const timeoutId = timeoutMs > 0
    ? setTimeout(() => {
      if (generation !== worldLoadGeneration || !pendingChunkSectionRecordChunks.has(key)) return;
      timedOut = true;
      pendingChunkSectionRecordChunks.delete(key);
      pendingChunkSectionRecordLanes.delete(key);
      loadedChunkSectionRecordChunks.add(key);
      chunkSectionRecordLoadTimeouts += 1;
      lastStorageLoadTimeouts += 1;
      if (initialWorldLoadState.active) initialWorldLoadState.storageTimeouts += 1;
      console.warn(`Chunk section storage read timed out for ${key}; continuing with generated chunk data.`);
    }, timeoutMs)
    : null;
  loadChunkSectionRecordsForChunk({ worldId: activeWorldId, cx, cz })
    .then((records) => {
      if (generation !== worldLoadGeneration || !world || timedOut || loadedChunkSectionRecordChunks.has(key)) return;
      const resultLane = pendingChunkSectionRecordLanes.get(key) ?? normalizedLane;
      queuedChunkSectionRecordResultChunks.add(key);
      queuedChunkSectionRecordResultLanes.set(key, resultLane);
      queuedChunkSectionRecordResults.push({
        key,
        cx,
        cz,
        generation,
        lane: resultLane,
        records,
      });
    })
    .catch((error) => {
      if (timedOut) return;
      if (generation === worldLoadGeneration) {
        loadedChunkSectionRecordChunks.add(key);
      }
      chunkSectionRecordLoadFailures += 1;
      lastStorageLoadFailures += 1;
      console.warn(error);
    })
    .finally(() => {
      if (timeoutId != null) clearTimeout(timeoutId);
      if (generation !== worldLoadGeneration) return;
      pendingChunkSectionRecordChunks.delete(key);
      pendingChunkSectionRecordLanes.delete(key);
    });

  return true;
}

function processQueuedChunkSectionRecordLoadResults(maxApplies = Infinity, {
  priorityPosition = null,
  priorityRadius = 0,
  priorityRenderScope = false,
  preloadPosition = null,
  hardRadius = 0,
  preloadRadius = 0,
  priorityDirection = null,
  priorityContext = null,
  lane = null,
  fallbackToAny = true,
} = {}) {
  if (!chunkSectionStorageRequired || !world) return 0;

  const budget = Number.isFinite(maxApplies)
    ? Math.max(0, Math.floor(maxApplies))
    : Infinity;
  const priorityCenter = priorityPosition ? chunkCoordsForPosition(priorityPosition) : null;
  const priorityScopePosition = priorityRenderScope && priorityPosition
    ? writeRenderDistanceScopePosition(priorityPosition, [0, 0, 0])
    : null;
  const preloadCenter = preloadPosition ? chunkCoordsForPosition(preloadPosition) : null;
  const normalizedPriorityRadius = priorityRenderScope
    ? normalizedRenderDistance(priorityRadius)
    : Math.max(0, Math.floor(Number.isFinite(priorityRadius) ? priorityRadius : 0));
  const normalizedHardRadius = Math.max(0, Math.floor(Number.isFinite(hardRadius) ? hardRadius : 0));
  const normalizedPreloadRadius = Math.max(0, Math.floor(Number.isFinite(preloadRadius) ? preloadRadius : 0));
  const normalizedLane = lane == null ? null : normalizeChunkStorageLane(lane);
  const resultLaneMatches = (result) => {
    if (normalizedLane == null) return true;
    const resultLane = queuedChunkSectionRecordResultLanes.get(result?.key) ?? result?.lane;
    return normalizeChunkStorageLane(resultLane) === normalizedLane;
  };
  const shouldTakeResult = preloadCenter
    ? (result) => resultLaneMatches(result) &&
      chunkRecordResultMatchesPreload(
        result,
        preloadPosition,
        normalizedHardRadius,
        normalizedPreloadRadius,
        priorityDirection,
        priorityContext,
      )
    : priorityCenter
      ? priorityRenderScope
        ? (result) => resultLaneMatches(result) &&
          chunkRecordResultInRenderScope(result, priorityScopePosition, normalizedPriorityRadius)
        : (result) => resultLaneMatches(result) &&
          chunkRecordResultInRadius(result, priorityCenter.cx, priorityCenter.cz, normalizedPriorityRadius)
      : null;
  const resultPriorityCenter = priorityCenter ?? preloadCenter;
  const priorityForResult = resultPriorityCenter
    ? (result) => chunkPriority(
      result.cx - resultPriorityCenter.cx,
      result.cz - resultPriorityCenter.cz,
      priorityDirection,
      { priorityContext },
    )
    : null;
  let applied = 0;
  while (
    applied < budget &&
    queuedChunkSectionRecordResultHead < queuedChunkSectionRecordResults.length
  ) {
    const result = takeQueuedChunkSectionRecordResult(shouldTakeResult, fallbackToAny, priorityForResult);
    if (!result) break;
    queuedChunkSectionRecordResultChunks.delete(result.key);
    queuedChunkSectionRecordResultLanes.delete(result.key);

    if (result.generation !== worldLoadGeneration) continue;

    const startedAt = performance.now();
    try {
      const loadResult = world.loadChunkSectionRecords(result.records, {
        skipExistingChunks: true,
        skipDirtyRecords: true,
      });
      const skipped = loadResult?.skipped ?? 0;
      if (skipped > 0) {
        chunkSectionRecordLateSkips += skipped;
        lastStorageLoadLateSkips += skipped;
      }
      const elapsedMs = performance.now() - startedAt;
      lastStorageLoadApplyMs += elapsedMs;
      recordChunkSectionLoadDeserialization({
        records: loadResult?.loaded ?? result.records?.length ?? 0,
        elapsedMs,
      });
      loadedChunkSectionRecordChunks.add(result.key);
    } catch (error) {
      chunkSectionRecordLoadFailures += 1;
      lastStorageLoadFailures += 1;
      loadedChunkSectionRecordChunks.add(result.key);
      console.warn(error);
    }
    applied += 1;
  }

  compactQueuedChunkSectionRecordResults();
  return applied;
}

function takeQueuedChunkSectionRecordResult(
  shouldTakeResult = null,
  fallbackToAny = true,
  priorityForResult = null,
) {
  const head = queuedChunkSectionRecordResultHead;
  if (head >= queuedChunkSectionRecordResults.length) return null;

  let selectedIndex = fallbackToAny ? head : -1;
  let selectedPriority = Infinity;
  if (shouldTakeResult) {
    for (let index = head; index < queuedChunkSectionRecordResults.length; index += 1) {
      const result = queuedChunkSectionRecordResults[index];
      if (shouldTakeResult(result)) {
        if (!priorityForResult) {
          selectedIndex = index;
          break;
        }
        const priority = priorityForResult(result);
        if (selectedIndex < head || priority < selectedPriority) {
          selectedIndex = index;
          selectedPriority = priority;
        }
      }
    }
  } else {
    selectedIndex = head;
  }
  if (selectedIndex < head) return null;

  if (selectedIndex > head) {
    const selected = queuedChunkSectionRecordResults[selectedIndex];
    for (let index = selectedIndex; index > head; index -= 1) {
      queuedChunkSectionRecordResults[index] = queuedChunkSectionRecordResults[index - 1];
    }
    queuedChunkSectionRecordResults[head] = selected;
  }

  const result = queuedChunkSectionRecordResults[head];
  queuedChunkSectionRecordResultHead = head + 1;
  return result;
}

function compactQueuedChunkSectionRecordResults() {
  if (queuedChunkSectionRecordResultHead === 0) return;
  if (queuedChunkSectionRecordResultHead >= queuedChunkSectionRecordResults.length) {
    queuedChunkSectionRecordResults = [];
    queuedChunkSectionRecordResultHead = 0;
    queuedChunkSectionRecordResultChunks.clear();
    queuedChunkSectionRecordResultLanes.clear();
    return;
  }
  if (queuedChunkSectionRecordResultHead < 32) return;

  queuedChunkSectionRecordResults = queuedChunkSectionRecordResults.slice(queuedChunkSectionRecordResultHead);
  queuedChunkSectionRecordResultHead = 0;
}

function queuedChunkSectionRecordResultCount() {
  return Math.max(0, queuedChunkSectionRecordResults.length - queuedChunkSectionRecordResultHead);
}

function queuedChunkSectionRecordResultCountByLane(lane) {
  const normalizedLane = normalizeChunkStorageLane(lane);
  let count = 0;
  for (let index = queuedChunkSectionRecordResultHead; index < queuedChunkSectionRecordResults.length; index += 1) {
    const result = queuedChunkSectionRecordResults[index];
    const resultLane = queuedChunkSectionRecordResultLanes.get(result?.key) ?? result?.lane;
    if (normalizeChunkStorageLane(resultLane) === normalizedLane) count += 1;
  }
  return count;
}

function dropQueuedChunkSectionRecordPreloadResultsOutsideScope(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
  maxDrops = Infinity,
) {
  if (!position || queuedChunkSectionRecordResultHead >= queuedChunkSectionRecordResults.length) return 0;
  const budget = Number.isFinite(maxDrops) ? Math.max(0, Math.floor(maxDrops)) : Infinity;
  if (budget <= 0) return 0;

  let dropped = 0;
  for (let index = queuedChunkSectionRecordResultHead; index < queuedChunkSectionRecordResults.length; index += 1) {
    const result = queuedChunkSectionRecordResults[index];
    const resultLane = queuedChunkSectionRecordResultLanes.get(result?.key) ?? result?.lane;
    if (normalizeChunkStorageLane(resultLane) !== CHUNK_STORAGE_LANE_PRELOAD) continue;
    if (chunkRecordResultMatchesPreload(
      result,
      position,
      hardRadius,
      preloadRadius,
      priorityDirection,
      priorityContext,
    )) continue;

    queuedChunkSectionRecordResultChunks.delete(result.key);
    queuedChunkSectionRecordResultLanes.delete(result.key);
    queuedChunkSectionRecordResults.splice(index, 1);
    index -= 1;
    dropped += 1;
    if (dropped >= budget) break;
  }
  return dropped;
}

function cancelQueuedChunkPreloadRequestsOutsideScope(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
  maxCancels = Infinity,
) {
  if (!world?.queuedGenerationChunks || !position) return 0;
  const budget = Number.isFinite(maxCancels) ? Math.max(0, Math.floor(maxCancels)) : Infinity;
  if (budget <= 0) return 0;

  let cancelled = 0;
  for (const request of Array.from(world.queuedGenerationChunks.values())) {
    if ((request?.lane ?? CHUNK_WORK_LANE_REQUIRED_VISIBLE) !== CHUNK_WORK_LANE_PRELOAD) continue;
    if (isChunkCoordInRequiredRenderScope(request.cx, request.cz, position, hardRadius)) continue;
    if (isChunkCoordInPreloadScope(
      request.cx,
      request.cz,
      position,
      hardRadius,
      preloadRadius,
      priorityDirection,
      priorityContext,
    )) continue;

    if (world.removeChunkRequest(request.cx, request.cz)) {
      cancelled += 1;
      if (cancelled >= budget) break;
    }
  }
  return cancelled;
}

function activeChunkSectionRecordLoadCount() {
  return pendingChunkSectionRecordChunks.size + queuedChunkSectionRecordResultCount();
}

function countPendingChunkSectionRecordLoadsByLane(lane) {
  const normalizedLane = normalizeChunkStorageLane(lane);
  let count = 0;
  for (const key of pendingChunkSectionRecordChunks) {
    const pendingLane = pendingChunkSectionRecordLanes.get(key);
    if (normalizeChunkStorageLane(pendingLane) === normalizedLane) count += 1;
  }
  return count;
}

function countActiveChunkSectionRecordLoadsByLane(lane) {
  return countPendingChunkSectionRecordLoadsByLane(lane) +
    queuedChunkSectionRecordResultCountByLane(lane);
}

function isChunkSectionRecordLoadComplete(cx, cz) {
  return !chunkSectionStorageRequired ||
    loadedChunkSectionRecordChunks.has(chunkRecordChunkKey(cx, cz));
}

function countChunkSectionRecordLoadBacklog(position, radius, {
  requiredRenderScope = true,
} = {}) {
  if (!chunkSectionStorageRequired) return 0;

  let queued = 0;
  const countMissingChunk = (cx, cz) => {
    const key = chunkRecordChunkKey(cx, cz);
    if (
      loadedChunkSectionRecordChunks.has(key) ||
      pendingChunkSectionRecordChunks.has(key) ||
      queuedChunkSectionRecordResultChunks.has(key)
    ) {
      return;
    }
    queued += 1;
  };
  if (requiredRenderScope) {
    forEachRequiredRenderScopeChunk(position, radius, null, countMissingChunk);
    return queued + countQueuedChunkSectionRecordResultsInRenderScope(position, radius);
  }

  const chunkRadius = Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
  const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
  const offsets = chunkPriorityOffsetCache.getDistanceOffsets(chunkRadius);
  for (const { dx, dz } of offsets) {
    countMissingChunk(pcx + dx, pcz + dz);
  }
  return queued + countQueuedChunkSectionRecordResultsInRadius(pcx, pcz, chunkRadius);
}

function countChunkSectionRecordPreloadBacklog(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  if (!chunkSectionStorageRequired) return 0;

  const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
  const hardScopeRadius = requiredRenderScopeChunkRadius(hardRadius);
  const offsets = chunkPriorityOffsetCache.getDistanceOffsets(hardScopeRadius + preloadRadius);
  let queued = 0;
  for (const { dx, dz } of offsets) {
    const cx = pcx + dx;
    const cz = pcz + dz;
    if (!isChunkCoordInPreloadScope(
      cx,
      cz,
      position,
      hardRadius,
      preloadRadius,
      priorityDirection,
      priorityContext,
    )) continue;
    const key = chunkRecordChunkKey(cx, cz);
    if (
      loadedChunkSectionRecordChunks.has(key) ||
      pendingChunkSectionRecordChunks.has(key) ||
      queuedChunkSectionRecordResultChunks.has(key)
    ) {
      continue;
    }
    queued += 1;
  }
  return queued + countQueuedChunkSectionRecordPreloadResults(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
}

function createHardRenderBacklogStats() {
  const immediateFov = createPipelineLaneBacklogStats();
  const general = createPipelineLaneBacklogStats();
  return {
    chunks: 0,
    storageMissing: 0,
    storageQueued: 0,
    storageInFlight: 0,
    storageBlockedGeneration: 0,
    generationMissing: 0,
    decorationMissing: 0,
    lightingMissing: 0,
    meshMissing: 0,
    meshLightDirtyBlockedChunks: 0,
    meshLightDirtyBlockedSections: 0,
    meshLightPropagationPendingChunks: 0,
    meshLightPropagationPendingSections: 0,
    meshLightSettledSections: 0,
    uploadQueuedSections: 0,
    uploadQueuedBytes: 0,
    meshBuiltButNotUploaded: 0,
    requiredUploadQueued: 0,
    meshWorkerInFlight: 0,
    meshWorkerCount: 0,
    meshWorkerUnavailableAttempts: 0,
    meshWorkerSaturated: 0,
    countOnlyRenderStateChunks: 0,
    drawableTerrainChunks: 0,
    hardScopeChunks: 0,
    hardScopeLoadedChunks: 0,
    hardScopeLoadedHash: 0,
    rendererScopeChunks: 0,
    rendererScopeHash: 0,
    rendererHardScopeCountMismatch: 0,
    rendererHardScopeSignatureMismatch: 0,
    rendererHardScopeMismatch: 0,
    immediateFov,
    general,
    latency: null,
    total: 0,
  };
}

function createPipelineLaneBacklogStats() {
  return {
    chunks: 0,
    storageMissing: 0,
    storageQueued: 0,
    storageInFlight: 0,
    storageBlockedGeneration: 0,
    generationMissing: 0,
    decorationMissing: 0,
    lightingMissing: 0,
    meshMissing: 0,
    countOnlyRenderStateChunks: 0,
    drawableTerrainChunks: 0,
    latency: null,
    total: 0,
  };
}

function chunkHasRenderableTerrainSections(chunk) {
  return chunkHasNonAirTerrainSection(chunk);
}

function chunkNeedsRenderMesh(chunk) {
  if (!chunk) return true;
  if (chunk.dirty) return true;

  const hasRenderableTerrain = chunkHasRenderableTerrainSections(chunk);
  if (!chunk.renderState) return hasRenderableTerrain;
  return hasRenderableTerrain && !chunkHasDrawableTerrainRenderSection(chunk);
}

function countHardRenderBacklog(position, radius, renderStats = {}, {
  frame = renderLatencyFrame,
  latencyTracker = hardScopeLatencyTracker,
  immediateFovTracker = immediateFovLatencyTracker,
  pendingMeshUploadForChunk = (cx, cz) => renderer.hasPendingMeshUploadForChunk?.(cx, cz) ?? false,
  priorityDirection = null,
  priorityContext = null,
} = {}) {
  const stats = createHardRenderBacklogStats();
  if (!world || !position) return stats;

  const center = chunkCoordsForPosition(position);
  const hardScopeRadius = requiredRenderScopeChunkRadius(radius);
  const latencySamples = [];
  const immediateFovLatencySamples = [];
  const hardScopeLoadedSignature = resetChunkScopeSignature(createChunkScopeSignature());

  forEachRequiredRenderScopeChunk(position, radius, null, (cx, cz) => {
    const key = chunkRecordChunkKey(cx, cz);
    const immediateFov = isDiagnosticImmediateFovChunk(
      cx,
      cz,
      center,
      hardScopeRadius,
      priorityDirection,
      priorityContext,
    );
    const immediateFovStats = immediateFov ? stats.immediateFov : null;
    const generalStats = immediateFov ? null : stats.general;
    stats.chunks += 1;
    if (immediateFovStats) immediateFovStats.chunks += 1;
    if (generalStats) generalStats.chunks += 1;

    let chunk = null;
    let storageReady = false;
    let generated = false;
    let decorated = false;
    let lit = false;
    let meshQueued = false;
    let meshAccepted = false;
    let uploaded = false;
    let drawable = false;

    if (!isChunkSectionRecordLoadComplete(cx, cz)) {
      stats.storageMissing += 1;
      if (immediateFovStats) immediateFovStats.storageMissing += 1;
      if (generalStats) generalStats.storageMissing += 1;
      if (pendingChunkSectionRecordChunks.has(key)) {
        stats.storageInFlight += 1;
        if (immediateFovStats) immediateFovStats.storageInFlight += 1;
        if (generalStats) generalStats.storageInFlight += 1;
      } else {
        stats.storageQueued += 1;
        if (immediateFovStats) immediateFovStats.storageQueued += 1;
        if (generalStats) generalStats.storageQueued += 1;
      }
      chunk = world.getChunk(cx, cz);
      if (chunk) {
        stats.hardScopeLoadedChunks += 1;
        addChunkCoordToScopeSignature(hardScopeLoadedSignature, cx, cz);
      }
      if (!chunk || !isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.GENERATED)) {
        stats.storageBlockedGeneration += 1;
        if (immediateFovStats) immediateFovStats.storageBlockedGeneration += 1;
        if (generalStats) generalStats.storageBlockedGeneration += 1;
      }
      const sample = {
        key,
        storageReady,
        generated,
        decorated,
        lit,
        meshQueued,
        meshAccepted,
        uploaded,
        drawable,
      };
      latencySamples.push(sample);
      if (immediateFovStats) immediateFovLatencySamples.push(sample);
      return;
    }

    storageReady = true;
    chunk = world.getChunk(cx, cz);
    if (chunk) {
      stats.hardScopeLoadedChunks += 1;
      addChunkCoordToScopeSignature(hardScopeLoadedSignature, cx, cz);
      generated = isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.GENERATED);
      decorated = isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED);
      lit = isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT);
      const meshUploadPending = Boolean(pendingMeshUploadForChunk(cx, cz));
      meshQueued = Boolean(chunk.meshQueued || chunk.renderState);
      meshAccepted = Boolean(meshUploadPending || chunk.renderState || isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.MESHED));
      const drawableState = chunkTerrainDrawableState(chunk);
      uploaded = drawableState.hasDrawableBuffer;
      drawable = drawableState.drawable;
      if (drawableState.drawable) {
        stats.drawableTerrainChunks += 1;
        if (immediateFovStats) immediateFovStats.drawableTerrainChunks += 1;
        if (generalStats) generalStats.drawableTerrainChunks += 1;
      } else if (drawableState.hasCountOnlyRenderState) {
        stats.countOnlyRenderStateChunks += 1;
        if (immediateFovStats) immediateFovStats.countOnlyRenderStateChunks += 1;
        if (generalStats) generalStats.countOnlyRenderStateChunks += 1;
      }
    }

    if (!chunk || !isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.GENERATED)) {
      stats.generationMissing += 1;
      if (immediateFovStats) immediateFovStats.generationMissing += 1;
      if (generalStats) generalStats.generationMissing += 1;
    } else if (!isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED)) {
      stats.decorationMissing += 1;
      if (immediateFovStats) immediateFovStats.decorationMissing += 1;
      if (generalStats) generalStats.decorationMissing += 1;
    } else if (!isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)) {
      stats.lightingMissing += 1;
      if (immediateFovStats) immediateFovStats.lightingMissing += 1;
      if (generalStats) generalStats.lightingMissing += 1;
    } else if (chunkNeedsRenderMesh(chunk)) {
      stats.meshMissing += 1;
      if (immediateFovStats) immediateFovStats.meshMissing += 1;
      if (generalStats) generalStats.meshMissing += 1;
    }

    const sample = {
      key,
      storageReady,
      generated,
      decorated,
      lit,
      meshQueued,
      meshAccepted,
      uploaded,
      drawable,
    };
    latencySamples.push(sample);
    if (immediateFovStats) immediateFovLatencySamples.push(sample);
  });

  stats.hardScopeChunks = stats.chunks;
  stats.rendererScopeChunks = Number(renderStats.renderDistanceChunks ?? 0);
  stats.hardScopeLoadedHash = chunkScopeSignatureHash(hardScopeLoadedSignature);
  stats.rendererScopeHash = Number(renderStats.renderDistanceScopeHash ?? 0) >>> 0;
  stats.rendererHardScopeCountMismatch = renderStats.renderDistanceChunks == null
    ? 0
    : Math.abs(stats.rendererScopeChunks - stats.hardScopeLoadedChunks);
  stats.rendererHardScopeSignatureMismatch = renderStats.renderDistanceScopeHash == null
    ? 0
    : (stats.rendererScopeHash === stats.hardScopeLoadedHash ? 0 : 1);
  stats.rendererHardScopeMismatch = stats.rendererHardScopeCountMismatch +
    stats.rendererHardScopeSignatureMismatch;
  stats.meshLightDirtyBlockedChunks = Number(renderStats.meshLightDirtyBlockedChunks ?? 0);
  stats.meshLightDirtyBlockedSections = Number(renderStats.meshLightDirtyBlockedSections ?? 0);
  stats.meshLightPropagationPendingChunks = Number(renderStats.meshLightPropagationPendingChunks ?? 0);
  stats.meshLightPropagationPendingSections = Number(renderStats.meshLightPropagationPendingSections ?? 0);
  stats.meshLightSettledSections = Number(renderStats.meshLightSettledSections ?? 0);
  const repairUploadSections = Number(renderStats.meshUploadRepairQueue ?? 0);
  const requiredVisibleUploadSections = Number(renderStats.meshUploadRequiredVisibleQueue ?? 0);
  const repairUploadBytes = Number(renderStats.meshUploadRepairQueuedBytes ?? 0);
  const requiredVisibleUploadBytes = Number(renderStats.meshUploadRequiredVisibleQueuedBytes ?? 0);
  const hasSplitUploadQueues = renderStats.meshUploadRepairQueue != null ||
    renderStats.meshUploadRequiredVisibleQueue != null;
  stats.uploadQueuedSections = hasSplitUploadQueues
    ? repairUploadSections + requiredVisibleUploadSections
    : Number(renderStats.meshUploadQueue ?? 0);
  stats.uploadQueuedBytes = hasSplitUploadQueues
    ? repairUploadBytes + requiredVisibleUploadBytes
    : Number(renderStats.meshUploadQueuedBytes ?? 0);
  stats.meshBuiltButNotUploaded = Number(renderStats.meshBuiltButNotUploaded ?? stats.uploadQueuedSections);
  stats.requiredUploadQueued = Number(renderStats.requiredUploadQueued ?? requiredVisibleUploadSections);
  stats.meshWorkerInFlight = Number(renderStats.meshWorkerInFlight ?? 0);
  stats.meshWorkerCount = Number(renderStats.meshWorkerCount ?? 0);
  stats.meshWorkerUnavailableAttempts = Number(renderStats.meshWorkerUnavailableAttempts ?? 0);
  stats.meshWorkerSaturated = Number(renderStats.meshWorkerSaturated ?? 0);
  stats.total = stats.storageMissing +
    stats.generationMissing +
    stats.decorationMissing +
    stats.lightingMissing +
    stats.meshMissing +
    stats.uploadQueuedSections;
  stats.immediateFov.total = stats.immediateFov.storageMissing +
    stats.immediateFov.generationMissing +
    stats.immediateFov.decorationMissing +
    stats.immediateFov.lightingMissing +
    stats.immediateFov.meshMissing;
  stats.general.total = stats.general.storageMissing +
    stats.general.generationMissing +
    stats.general.decorationMissing +
    stats.general.lightingMissing +
    stats.general.meshMissing;
  stats.latency = updateChunkPipelineLatencyTracker(latencyTracker, latencySamples, { frame });
  stats.immediateFov.latency = updateChunkPipelineLatencyTracker(
    immediateFovTracker,
    immediateFovLatencySamples,
    { frame },
  );
  return stats;
}

function updateFrameImmediateFovPriorityContext(
  position,
  lookDirection = frameLookDirection,
  velocity = null,
  rayTarget = null,
  renderDistance = graphicsSettings.renderDistance,
  out = frameImmediateFovPriorityContext,
) {
  if (!position) return out;

  const center = chunkCoordsForPosition(position);
  out.centerChunkX = center.cx;
  out.centerChunkZ = center.cz;
  out.nearRadius = 1;
  const hardScopeRadius = requiredRenderScopeChunkRadius(renderDistance);
  out.nearFrustumRadius = Math.max(1, Math.min(3, Math.ceil(hardScopeRadius / 3)));
  out.nearFrustumDotMin = 0.2;
  out.forwardRadius = Math.max(2, Math.ceil(hardScopeRadius / 2));
  out.forwardDotMin = 0.45;
  out.centerViewRadius = 0;
  out.predictedRadius = 0;
  out.velocityDotMin = 0.55;

  let centerViewPosition = null;
  if (
    rayTarget &&
    Number.isFinite(rayTarget.x) &&
    Number.isFinite(rayTarget.z) &&
    isTargetAlignedWithLook(position, lookDirection, rayTarget)
  ) {
    centerViewPosition = [rayTarget.x, position[1] ?? 0, rayTarget.z];
  } else {
    const lookX = Number(lookDirection?.[0]) || 0;
    const lookZ = Number(lookDirection?.[2]) || 0;
    const lookLength = Math.hypot(lookX, lookZ);
    if (lookLength > 0.0001) {
      const lookAheadChunks = Math.max(1, Math.min(4, out.forwardRadius));
      const lookAheadBlocks = lookAheadChunks * CHUNK_SIZE;
      centerViewPosition = [
        position[0] + lookX / lookLength * lookAheadBlocks,
        position[1] ?? 0,
        position[2] + lookZ / lookLength * lookAheadBlocks,
      ];
    }
  }

  if (centerViewPosition) {
    const centerView = chunkCoordsForPosition(centerViewPosition);
    out.centerViewDx = centerView.cx - center.cx;
    out.centerViewDz = centerView.cz - center.cz;
  } else {
    out.centerViewDx = null;
    out.centerViewDz = null;
  }

  const velocityX = Number(velocity?.[0]) || 0;
  const velocityZ = Number(velocity?.[2]) || 0;
  const velocityLength = Math.hypot(velocityX, velocityZ);
  if (velocityLength > 0.01) {
    frameImmediateFovVelocityDirection[0] = velocityX / velocityLength;
    frameImmediateFovVelocityDirection[1] = 0;
    frameImmediateFovVelocityDirection[2] = velocityZ / velocityLength;
    const predictedBlocks = Math.max(CHUNK_SIZE, Math.min(CHUNK_SIZE * 3, velocityLength * 1.25));
    const predicted = chunkCoordsForPosition([
      position[0] + frameImmediateFovVelocityDirection[0] * predictedBlocks,
      position[1] ?? 0,
      position[2] + frameImmediateFovVelocityDirection[2] * predictedBlocks,
    ]);
    out.predictedDx = predicted.cx - center.cx;
    out.predictedDz = predicted.cz - center.cz;
  } else {
    frameImmediateFovVelocityDirection[0] = 0;
    frameImmediateFovVelocityDirection[1] = 0;
    frameImmediateFovVelocityDirection[2] = 0;
    out.predictedDx = null;
    out.predictedDz = null;
  }

  return out;
}

function isTargetAlignedWithLook(position, lookDirection, rayTarget) {
  const toTargetX = Number(rayTarget.x) + 0.5 - Number(position?.[0] ?? 0);
  const toTargetZ = Number(rayTarget.z) + 0.5 - Number(position?.[2] ?? 0);
  const targetLength = Math.hypot(toTargetX, toTargetZ);
  if (targetLength <= 0.0001) return true;

  const lookX = Number(lookDirection?.[0]) || 0;
  const lookZ = Number(lookDirection?.[2]) || 0;
  const lookLength = Math.hypot(lookX, lookZ);
  if (lookLength <= 0.0001) return false;

  return (toTargetX * lookX + toTargetZ * lookZ) / (targetLength * lookLength) >= 0.35;
}

function isDiagnosticImmediateFovChunk(cx, cz, center, hardScopeRadius, priorityDirection, priorityContext = null) {
  if (!center) return false;
  const dx = cx - center.cx;
  const dz = cz - center.cz;
  return isImmediateFovOffset(dx, dz, priorityDirection, priorityContext ?? {
    nearRadius: 1,
    forwardRadius: Math.max(2, Math.ceil(hardScopeRadius / 2)),
    forwardDotMin: 0.45,
  });
}

function terrainBlockerStageLabel(blocker) {
  switch (blocker) {
    case "storage":
    case "generation":
    case "decoration":
    case "lighting":
    case "none":
      return blocker;
    case "meshUpload":
      return "mesh upload";
    case "meshWorkerUnavailable":
    case "meshWorkerSaturated":
    case "meshBuild":
      return "mesh worker";
    case "webglContextLost":
      return "WebGL context lost";
    case "drawableStateMismatch":
      return "drawable mismatch";
    default:
      return "unknown";
  }
}

function createChunkTerrainBlocker(cx, cz, blocker = "none", reason = "") {
  return {
    cx,
    cz,
    blocker,
    stage: terrainBlockerStageLabel(blocker),
    blockerCode: TERRAIN_PIPELINE_BLOCKER_CODE[blocker] ?? TERRAIN_PIPELINE_BLOCKER_CODE.unknown,
    reason,
  };
}

function centerViewChunkCoords(position, priorityContext = frameImmediateFovPriorityContext) {
  const center = chunkCoordsForPosition(position);
  const dx = Number.isFinite(Number(priorityContext?.centerViewDx))
    ? Math.trunc(Number(priorityContext.centerViewDx))
    : 0;
  const dz = Number.isFinite(Number(priorityContext?.centerViewDz))
    ? Math.trunc(Number(priorityContext.centerViewDz))
    : 0;
  return { cx: center.cx + dx, cz: center.cz + dz };
}

function diagnoseChunkTerrainBlocker(cx, cz, renderStats = {}) {
  if (renderStats?.webglContextLost) {
    return createChunkTerrainBlocker(cx, cz, "webglContextLost", "WebGL context is lost.");
  }

  if (!isChunkSectionRecordLoadComplete(cx, cz)) {
    return createChunkTerrainBlocker(cx, cz, "storage", "Chunk-section storage is not ready.");
  }

  const chunk = world?.getChunk(cx, cz);
  if (!chunk || !isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.GENERATED)) {
    return createChunkTerrainBlocker(cx, cz, "generation", "Terrain has not been generated.");
  }

  if (!isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED)) {
    return createChunkTerrainBlocker(cx, cz, "decoration", "Terrain decoration has not finished.");
  }

  if (!isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)) {
    return createChunkTerrainBlocker(cx, cz, "lighting", "Terrain lighting has not finished.");
  }

  if (renderer.hasPendingMeshUploadForChunk?.(cx, cz)) {
    return createChunkTerrainBlocker(cx, cz, "meshUpload", "Mesh data is waiting for GPU upload.");
  }

  const drawableState = chunkTerrainDrawableState(chunk);
  if (drawableState.drawable || !drawableState.hasNonAirTerrain) {
    return createChunkTerrainBlocker(cx, cz, "none", "Center-view chunk terrain is drawable or empty.");
  }

  if (drawableState.hasCountOnlyRenderState || (drawableState.hasRenderState && !drawableState.hasDrawableBuffer)) {
    return createChunkTerrainBlocker(
      cx,
      cz,
      "drawableStateMismatch",
      "Render-state metadata exists without drawable GPU buffers.",
    );
  }

  return createChunkTerrainBlocker(cx, cz, "meshBuild", "Chunk terrain is lit but waiting for mesh build.");
}

function centerViewTerrainBlocker(position, renderStats, priorityContext = frameImmediateFovPriorityContext) {
  if (!position) return createChunkTerrainBlocker(0, 0, "unknown", "Player position is unavailable.");
  const { cx, cz } = centerViewChunkCoords(position, priorityContext);
  return diagnoseChunkTerrainBlocker(cx, cz, renderStats);
}

function drawableLatencyFrameValue(latency) {
  const oldestPending = Number(latency?.oldestPendingFrames?.drawable ?? 0);
  if (oldestPending > 0) return oldestPending;
  const last = Number(latency?.lastLatencyFrames?.drawable ?? 0);
  return Math.max(0, last || 0);
}

function chunkThrottleReasonCode(reason) {
  switch (reason) {
    case "none":
      return 0;
    case "required-visible":
      return 1;
    case "interactive-repair":
      return 2;
    case "storage":
    case "streaming":
      return 3;
    case "generation":
      return 4;
    case "lighting":
      return 5;
    case "mesh-build":
      return 6;
    case "upload":
      return 7;
    case "preload":
      return 8;
    case "movement-throttled-preload":
      return 9;
    case "over-budget-preload":
      return 10;
    case "worker-saturated":
      return 11;
    default:
      return 99;
  }
}

function createPreloadBacklogStats() {
  return {
    adjacentScope: 0,
    directionalScope: 0,
    retainedScope: 0,
    candidateScope: 0,
    storage: 0,
    storageInFlight: 0,
    generation: 0,
    generationInFlight: 0,
    inFlight: 0,
    backlogCap: CHUNK_PRELOAD_BACKLOG_CAP,
    inFlightCap: CHUNK_PRELOAD_IN_FLIGHT_CAP,
    capacity: CHUNK_PRELOAD_BACKLOG_CAP,
    total: 0,
  };
}

function createChunkUnloadPressureStats() {
  return {
    sampleCount: 0,
    fpsDelta: 0,
    inRangeChunksDelta: 0,
    visibleChunksDelta: 0,
    drawnChunksDelta: 0,
    fpsFallingStableRender: false,
  };
}

function countPreloadScopeStats(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  const stats = createPreloadBacklogStats();
  if (!position) return stats;

  const center = chunkCoordsForPosition(position);
  const hardScopeRadius = requiredRenderScopeChunkRadius(hardRadius);
  const retainedRadius = retainedChunkScopeRadius(hardRadius, preloadRadius);
  const offsets = chunkPriorityOffsetCache.getDistanceOffsets(retainedRadius);
  for (const { dx, dz } of offsets) {
    const scope = classifyChunkCoordLoadingScope(
      center.cx + dx,
      center.cz + dz,
      position,
      hardRadius,
      preloadRadius,
      priorityDirection,
      priorityContext,
    );
    if (scope === ChunkLoadingScope.ADJACENT_PRELOAD) {
      stats.adjacentScope += 1;
      stats.candidateScope += 1;
    } else if (scope === ChunkLoadingScope.DIRECTIONAL_PRELOAD) {
      stats.directionalScope += 1;
      stats.candidateScope += 1;
    } else if (scope === ChunkLoadingScope.RETAINED) {
      stats.retainedScope += 1;
    }
  }
  stats.backlogCap = CHUNK_PRELOAD_BACKLOG_CAP;
  stats.inFlightCap = CHUNK_PRELOAD_IN_FLIGHT_CAP;
  stats.retainedRadius = retainedRadius;
  stats.hardScopeRadius = hardScopeRadius;
  return stats;
}

function countPreloadBacklog(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  const scope = countPreloadScopeStats(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
  const storage = countChunkSectionRecordPreloadBacklog(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
  const storageQueued = countQueuedChunkSectionRecordPreloadResults(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
  const storageInFlight = countPendingChunkSectionRecordPreloads(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
  const generation = countChunkPreloadGenerationBacklog(
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
  const generationInFlight = countInFlightPreloadGenerationRequests();
  const activeStorage = storageQueued + storageInFlight;
  const inFlight = storageInFlight + generationInFlight;
  const activeWork = activeStorage + generation + generationInFlight;
  return {
    ...scope,
    storage,
    storageQueued,
    storageInFlight,
    activeStorage,
    generation,
    generationInFlight,
    inFlight,
    activeWork,
    backlogCap: CHUNK_PRELOAD_BACKLOG_CAP,
    inFlightCap: CHUNK_PRELOAD_IN_FLIGHT_CAP,
    capacity: Math.max(0, CHUNK_PRELOAD_BACKLOG_CAP - activeWork),
    total: storage + storageInFlight + generation + generationInFlight,
  };
}

function countRetainedScopeStats(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  const stats = {
    chunks: 0,
    usefulChunks: 0,
    cap: RETAINED_CHUNK_COUNT_CAP,
    overCap: 0,
    estimatedBytes: 0,
    memoryCapBytes: RETAINED_CHUNK_MEMORY_BYTES_CAP,
    memoryOverCapBytes: 0,
    estimatedChunkBytes: ESTIMATED_RETAINED_CHUNK_BYTES,
  };
  if (!world || !position) return stats;

  const unloadStats = world.getUnloadStats?.() ?? {};
  stats.chunks = Math.max(0, Math.floor(Number(unloadStats.retainedChunks) || 0));
  stats.usefulChunks = Math.max(0, Math.floor(Number(unloadStats.retainedUsefulChunks) || 0));
  stats.estimatedBytes = Math.max(0, Math.floor(Number(unloadStats.retainedEstimatedBytes) || 0));
  stats.overCap = Math.max(0, Math.floor(Number(unloadStats.retainedOverCap) || 0));
  stats.memoryOverCapBytes = Math.max(
    0,
    Math.floor(Number(unloadStats.retainedMemoryOverCapBytes) || 0),
  );
  return stats;
}

function currentRetainedStatsForTarget() {
  const unloadStats = world?.getUnloadStats?.() ?? {};
  return {
    cap: RETAINED_CHUNK_COUNT_CAP,
    memoryCapBytes: RETAINED_CHUNK_MEMORY_BYTES_CAP,
    estimatedChunkBytes: ESTIMATED_RETAINED_CHUNK_BYTES,
    estimatedBytes: unloadStats.retainedEstimatedBytes ?? 0,
  };
}

function retainedCleanupSaveBudgetForPressure(baseBudget, unloadStats = {}, saveStats = {}) {
  const hasRetainedPressure =
    (Number(unloadStats.retainedOverCap) || 0) > 0 ||
    (Number(unloadStats.retainedMemoryOverCapBytes) || 0) > 0;
  const hasCleanupBlockedDirty =
    (Number(unloadStats.retainedCleanupSavePriorityChunks) || 0) > 0 ||
    (Number(saveStats.retainedCleanupPriorityChunks) || 0) > 0;
  const normalizedBase = Math.max(0, Math.floor(Number(baseBudget) || 0));
  if (!hasRetainedPressure || !hasCleanupBlockedDirty) return normalizedBase;

  const largestSerializationStepMs = Number(saveStats.largestSerializationStepMs) || 0;
  if (largestSerializationStepMs > RETAINED_CLEANUP_SAVE_MAX_SERIALIZATION_MS) {
    return Math.min(1, Math.max(1, normalizedBase));
  }
  return Math.min(
    RETAINED_CLEANUP_SAVE_RECOVERY_CAP,
    Math.max(normalizedBase, RETAINED_CLEANUP_SAVE_RECOVERY_FLOOR),
  );
}

function retainedCleanupSaveSerializationBudgetMs(saveBudget) {
  return Math.min(
    RETAINED_CLEANUP_SAVE_MAX_SERIALIZATION_MS,
    Math.max(1, saveBudget * CHUNK_SECTION_SAVE_MS_PER_RECORD_BUDGET),
  );
}

function currentChunkRetentionPressure(renderStats = {}) {
  if (!world) return null;
  return buildChunkRetentionPressure({
    loadedChunks: world.chunks?.size ?? 0,
    renderStats,
    retainedStats: currentRetainedStatsForTarget(),
    unloadStats: world.getUnloadStats?.() ?? {},
    preset: graphicsSettings.preset,
  });
}

function updateChunkUnloadPressureTrend(renderStats = {}) {
  const sample = {
    fps: Math.max(0, Number(fps) || 0),
    inRangeChunks: nonNegativeInteger(renderStats.renderDistanceChunks),
    visibleChunks: nonNegativeInteger(renderStats.visibleChunks),
    drawnChunks: nonNegativeInteger(renderStats.drawnChunks ?? renderStats.visibleChunks),
  };
  chunkUnloadPressureHistory.push(sample);
  while (chunkUnloadPressureHistory.length > CHUNK_UNLOAD_PRESSURE_HISTORY_SAMPLES) {
    chunkUnloadPressureHistory.shift();
  }

  const first = chunkUnloadPressureHistory[0] ?? sample;
  const latest = chunkUnloadPressureHistory[chunkUnloadPressureHistory.length - 1] ?? sample;
  const fpsDelta = latest.fps - first.fps;
  const inRangeChunksDelta = latest.inRangeChunks - first.inRangeChunks;
  const visibleChunksDelta = latest.visibleChunks - first.visibleChunks;
  const drawnChunksDelta = latest.drawnChunks - first.drawnChunks;
  const renderCountsStable =
    Math.abs(inRangeChunksDelta) <= CHUNK_UNLOAD_PRESSURE_STABLE_RENDER_DELTA &&
    Math.abs(visibleChunksDelta) <= CHUNK_UNLOAD_PRESSURE_STABLE_RENDER_DELTA &&
    Math.abs(drawnChunksDelta) <= CHUNK_UNLOAD_PRESSURE_STABLE_RENDER_DELTA;

  return {
    sampleCount: chunkUnloadPressureHistory.length,
    fpsDelta,
    inRangeChunksDelta,
    visibleChunksDelta,
    drawnChunksDelta,
    fpsFallingStableRender:
      chunkUnloadPressureHistory.length >= CHUNK_UNLOAD_PRESSURE_MIN_SAMPLES &&
      fpsDelta <= -CHUNK_UNLOAD_PRESSURE_FPS_DROP &&
      renderCountsStable,
  };
}

function resetChunkUnloadPressureTrend() {
  chunkUnloadPressureHistory.length = 0;
  lastChunkUnloadPressure = createChunkUnloadPressureStats();
}

function chunkUnloadBudgetForPressure(baseBudget, retentionPressure, unloadPressure) {
  let budget = nonNegativeInteger(baseBudget);
  const retainedOverTarget = nonNegativeInteger(retentionPressure?.retainedOverTarget);
  const memoryOverTargetBytes = nonNegativeInteger(retentionPressure?.retainedMemoryOverTargetBytes);
  const estimatedChunkBytes = Math.max(
    1,
    nonNegativeInteger(retentionPressure?.estimatedChunkBytes ?? ESTIMATED_RETAINED_CHUNK_BYTES),
  );
  if (retainedOverTarget > 0 || memoryOverTargetBytes > 0) {
    budget = Math.max(1, budget);
  }

  let pressureBonus = 0;
  if (retainedOverTarget > 0) {
    pressureBonus += Math.min(4, Math.ceil(retainedOverTarget / 8));
  }
  if (memoryOverTargetBytes > 0) {
    pressureBonus += Math.min(4, Math.ceil(memoryOverTargetBytes / (estimatedChunkBytes * 4)));
  }
  if (
    unloadPressure?.fpsFallingStableRender &&
    (retainedOverTarget > 0 || memoryOverTargetBytes > 0)
  ) {
    pressureBonus += 1;
  }

  return Math.min(CHUNK_UNLOAD_PRESSURE_BUDGET_CAP, budget + pressureBonus);
}

function terrainGpuMemoryPressureForBudget(renderStats = {}, retentionPressure = {}) {
  const retainedGpuBytes = nonNegativeInteger(renderStats.gpuTerrainBufferRetainedBytes);
  const inactiveGpuBytes = nonNegativeInteger(renderStats.gpuTerrainBufferInactiveBytes);
  const unknownGpuBytes = nonNegativeInteger(renderStats.gpuTerrainBufferUnknownBytes);
  const orphanedGpuBytes = nonNegativeInteger(renderStats.gpuTerrainBufferOrphanedBytes);
  const staleGpuBytes = nonNegativeInteger(renderStats.gpuTerrainBufferStaleBytes);
  const activityClassReleasableBytes = retainedGpuBytes + inactiveGpuBytes + unknownGpuBytes;
  const staleOrOrphanedBytes = orphanedGpuBytes + staleGpuBytes;
  const releasableTerrainGpuBytes = Math.max(activityClassReleasableBytes, staleOrOrphanedBytes);
  const targetBytes = nonNegativeInteger(
    retentionPressure?.retainedMemoryTargetBytes ?? ESTIMATED_RETAINED_CHUNK_BYTES,
  );
  return {
    releasableTerrainGpuBytes,
    terrainGpuMemoryTargetBytes: targetBytes,
    terrainGpuMemoryOverTargetBytes: Math.max(0, releasableTerrainGpuBytes - targetBytes),
  };
}

function estimateRetainedChunkBytes(chunk) {
  let allocatedSections = 0;
  chunk?.forEachAllocatedSection?.(() => {
    allocatedSections += 1;
  });
  if (allocatedSections <= 0) return ESTIMATED_RETAINED_CHUNK_BYTES;
  return Math.max(
    ESTIMATED_RETAINED_CHUNK_BYTES,
    allocatedSections * ESTIMATED_RETAINED_CHUNK_BYTES / 2,
  );
}

function countChunkPreloadGenerationBacklog(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  if (!world || !position || !world.queuedGenerationChunks) return 0;

  let queued = 0;
  for (const request of world.queuedGenerationChunks.values()) {
    if ((request?.lane ?? CHUNK_WORK_LANE_REQUIRED_VISIBLE) !== CHUNK_WORK_LANE_PRELOAD) continue;
    if (!isChunkCoordInPreloadScope(
      request.cx,
      request.cz,
      position,
      hardRadius,
      preloadRadius,
      priorityDirection,
      priorityContext,
    )) {
      continue;
    }
    queued += 1;
  }
  return queued;
}

function countQueuedChunkSectionRecordResultsInRadius(pcx, pcz, radius) {
  let count = 0;
  for (let index = queuedChunkSectionRecordResultHead; index < queuedChunkSectionRecordResults.length; index += 1) {
    if (chunkRecordResultInRadius(queuedChunkSectionRecordResults[index], pcx, pcz, radius)) count += 1;
  }
  return count;
}

function countQueuedChunkSectionRecordResultsInRenderScope(position, radius) {
  if (!position) return 0;

  const scopePosition = writeRenderDistanceScopePosition(position, [0, 0, 0]);
  const normalizedRadius = normalizedRenderDistance(radius);
  let count = 0;
  for (let index = queuedChunkSectionRecordResultHead; index < queuedChunkSectionRecordResults.length; index += 1) {
    if (chunkRecordResultInRenderScope(queuedChunkSectionRecordResults[index], scopePosition, normalizedRadius)) {
      count += 1;
    }
  }
  return count;
}

function countQueuedChunkSectionRecordPreloadResults(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  let count = 0;
  for (let index = queuedChunkSectionRecordResultHead; index < queuedChunkSectionRecordResults.length; index += 1) {
    const result = queuedChunkSectionRecordResults[index];
    if (
      chunkSectionRecordResultIsPreloadLane(result) &&
      chunkRecordResultMatchesPreload(
        result,
        position,
        hardRadius,
        preloadRadius,
        priorityDirection,
        priorityContext,
      )
    ) {
      count += 1;
    }
  }
  return count;
}

function chunkSectionRecordResultIsPreloadLane(result) {
  const resultLane = queuedChunkSectionRecordResultLanes.get(result?.key) ?? result?.lane;
  return normalizeChunkStorageLane(resultLane) === CHUNK_STORAGE_LANE_PRELOAD;
}

function pendingChunkSectionRecordLoadIsPreloadLane(key) {
  const pendingLane = pendingChunkSectionRecordLanes.get(key);
  return normalizeChunkStorageLane(pendingLane) === CHUNK_STORAGE_LANE_PRELOAD;
}

function countPendingChunkSectionRecordLoadsInRadius(position, radius) {
  if (!chunkSectionStorageRequired || !position) return 0;

  const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
  const normalizedRadius = Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
  let count = 0;
  for (const key of pendingChunkSectionRecordChunks) {
    const coords = parseChunkRecordChunkKey(key);
    if (!coords) continue;
    if (chunkRecordResultInRadius(coords, pcx, pcz, normalizedRadius)) count += 1;
  }
  return count;
}

function countActiveChunkSectionRecordLoadsInRadius(position, radius) {
  if (!chunkSectionStorageRequired || !position) return 0;

  const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
  const normalizedRadius = Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
  return countPendingChunkSectionRecordLoadsInRadius(position, radius) +
    countQueuedChunkSectionRecordResultsInRadius(pcx, pcz, normalizedRadius);
}

function countPendingChunkSectionRecordLoadsInRenderScope(position, radius) {
  if (!chunkSectionStorageRequired || !position) return 0;

  const scopePosition = writeRenderDistanceScopePosition(position, [0, 0, 0]);
  const normalizedRadius = normalizedRenderDistance(radius);
  let count = 0;
  for (const key of pendingChunkSectionRecordChunks) {
    const coords = parseChunkRecordChunkKey(key);
    if (!coords) continue;
    if (chunkRecordResultInRenderScope(coords, scopePosition, normalizedRadius)) count += 1;
  }
  return count;
}

function countActiveChunkSectionRecordLoadsInRenderScope(position, radius) {
  return countPendingChunkSectionRecordLoadsInRenderScope(position, radius) +
    countQueuedChunkSectionRecordResultsInRenderScope(position, radius);
}

function countPendingChunkSectionRecordPreloads(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  if (!chunkSectionStorageRequired || !position) return 0;

  let count = 0;
  for (const key of pendingChunkSectionRecordChunks) {
    if (!pendingChunkSectionRecordLoadIsPreloadLane(key)) continue;
    const coords = parseChunkRecordChunkKey(key);
    if (!coords) continue;
    if (chunkRecordResultMatchesPreload(
      coords,
      position,
      hardRadius,
      preloadRadius,
      priorityDirection,
      priorityContext,
    )) {
      count += 1;
    }
  }
  return count;
}

function chunkRecordResultInRadius(result, pcx, pcz, radius) {
  return (
    Number.isInteger(result?.cx) &&
    Number.isInteger(result?.cz) &&
    Math.max(Math.abs(result.cx - pcx), Math.abs(result.cz - pcz)) <= radius
  );
}

function chunkRecordResultInRenderScope(result, scopePosition, renderDistance) {
  return (
    Number.isInteger(result?.cx) &&
    Number.isInteger(result?.cz) &&
    Array.isArray(scopePosition) &&
    isChunkInRenderDistance({ cx: result.cx, cz: result.cz }, scopePosition, renderDistance)
  );
}

function chunkRecordResultMatchesPreload(
  result,
  position,
  hardRadius,
  preloadRadius,
  priorityDirection,
  priorityContext = null,
) {
  return Number.isInteger(result?.cx) &&
    Number.isInteger(result?.cz) &&
    isChunkCoordInPreloadScope(
      result.cx,
      result.cz,
      position,
      hardRadius,
      preloadRadius,
      priorityDirection,
      priorityContext,
    );
}

function chunkRecordChunkKey(cx, cz) {
  return `${cx},${cz}`;
}

function recordChunkPreloadAttempt(cx, cz) {
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) return;
  chunkPreloadAttemptKeys.add(chunkRecordChunkKey(cx, cz));
}

function recordChunkPreloadHitKey(key) {
  if (!chunkPreloadAttemptKeys.has(key) || chunkPreloadHitKeys.has(key)) return;
  chunkPreloadHitKeys.add(key);
}

function chunkPreloadHitRate() {
  const attempts = chunkPreloadAttemptKeys.size;
  return attempts > 0 ? chunkPreloadHitKeys.size / attempts : 0;
}

function parseChunkRecordChunkKey(key) {
  const [cxValue, czValue] = String(key).split(",");
  const cx = Number(cxValue);
  const cz = Number(czValue);
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) return null;
  return { cx, cz };
}

function normalizedRenderDistance(radius) {
  return normalizeRendererRenderDistance(radius);
}

function requiredRenderScopeChunkRadius(radius) {
  return renderDistanceChunkRadius(normalizedRenderDistance(radius));
}

function isChunkCoordInRequiredRenderScope(cx, cz, position, radius, scopePosition = null) {
  if (!position) return false;
  return isHardScopeChunk(cx, cz, scopePosition ?? position, normalizedRenderDistance(radius));
}

function classifyChunkCoordLoadingScope(
  cx,
  cz,
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  if (!position || !Number.isInteger(cx) || !Number.isInteger(cz)) return ChunkLoadingScope.OUTSIDE;
  const center = chunkCoordsForPosition(position);
  const inHardScope = isChunkCoordInRequiredRenderScope(cx, cz, position, hardRadius);
  return classifyChunkPreloadOffset(
    cx - center.cx,
    cz - center.cz,
    requiredRenderScopeChunkRadius(hardRadius),
    preloadRadius,
    priorityDirection,
    {
      inHardScope,
      priorityContext,
      retainedRadius: retainedChunkScopeRadius(hardRadius, preloadRadius),
      minDot: DEFAULT_CHUNK_PRELOAD_DIRECTION_DOT_MIN,
    },
  );
}

function classifyChunkCoordActivity(
  cx,
  cz,
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
  {
    chunk = null,
    source = "frame",
    demotePreviousHardToRetained = false,
  } = {},
) {
  const previousActivityClass = chunk?.activityClass ?? ChunkActivityClass.INACTIVE;
  const loadingScope = classifyChunkCoordLoadingScope(
    cx,
    cz,
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
  const transition = resolveChunkActivityTransition(previousActivityClass, loadingScope, {
    demotePreviousHardToRetained,
  });
  const activityClass = transition.activityClass;
  const effectiveLoadingScope = transition.loadingScope;
  writeChunkActivityHint(chunk, activityClass, {
    loadingScope: effectiveLoadingScope,
    frame: world?.renderLatencyFrame ?? -1,
    source,
  });
  return {
    activityClass,
    loadingScope: effectiveLoadingScope,
    previousActivityClass,
  };
}

function isChunkCoordInPreloadScope(
  cx,
  cz,
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  const scope = classifyChunkCoordLoadingScope(
    cx,
    cz,
    position,
    hardRadius,
    preloadRadius,
    priorityDirection,
    priorityContext,
  );
  return scope === ChunkLoadingScope.ADJACENT_PRELOAD ||
    scope === ChunkLoadingScope.DIRECTIONAL_PRELOAD;
}

function retainedChunkScopeRadius(hardRadius, preloadRadius) {
  return requiredRenderScopeChunkRadius(hardRadius) +
    Math.max(CHUNK_UNLOAD_PADDING, Math.max(0, Math.floor(Number(preloadRadius) || 0)));
}

function debugCounterValue(value) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function buildStreamingScopeDiagnostics({
  hardScope = null,
  preload = null,
  retained = null,
  render = null,
  simulation = null,
  light = null,
  loadedChunks = 0,
  loadedClasses = null,
} = {}) {
  const expectedHardScopeChunks = debugCounterValue(
    hardScope?.hardScopeChunks ?? hardScope?.chunks,
  );
  const loadedHardScopeChunks = debugCounterValue(
    hardScope?.hardScopeLoadedChunks ?? loadedClasses?.hardChunks,
  );
  const missingHardScopeChunks = Math.max(
    0,
    expectedHardScopeChunks - loadedHardScopeChunks,
  );
  const hardChunks = debugCounterValue(
    loadedClasses?.hardChunks ?? loadedHardScopeChunks,
  );
  const preloadChunks = debugCounterValue(
    loadedClasses?.preloadChunks ?? preload?.candidateScope ?? preload?.total,
  );
  const retainedChunks = debugCounterValue(loadedClasses?.retainedChunks ?? retained?.chunks);
  const inactiveChunks = loadedClasses
    ? debugCounterValue(loadedClasses.inactiveChunks)
    : Math.max(0, debugCounterValue(loadedChunks) - hardChunks - preloadChunks - retainedChunks);
  const preloadTraversalSkips = debugCounterValue(render?.preloadTraversalSkips);
  const retainedTraversalSkips = debugCounterValue(render?.retainedTraversalSkips);
  const nonHardTraversalAttempts = debugCounterValue(render?.nonHardScopeTraversalAttempts);
  const preloadVisibleTraversalAttempts = debugCounterValue(render?.preloadVisibleTraversalAttempts);
  const retainedVisibleTraversalAttempts = debugCounterValue(render?.retainedVisibleTraversalAttempts);
  const nonHardVisibleTraversalAttempts = debugCounterValue(render?.nonHardVisibleTraversalAttempts);
  const preloadRequiredUploadSections = debugCounterValue(
    render?.meshUploadPreloadRequiredVisibleSections,
  );
  const retainedTickedChunks = debugCounterValue(simulation?.retainedTickedChunks);
  const retainedUnexpectedLightRuns = debugCounterValue(
    light?.retainedUnexpectedRuns ?? light?.retainedLightRuns,
  );
  const retainedTraversalWarning = retainedTraversalSkips > 0 ? 1 : 0;
  const preloadRequiredUploadWarning = preloadRequiredUploadSections > 0 ? 1 : 0;
  const retainedTickOrLightWarning =
    retainedTickedChunks > 0 || retainedUnexpectedLightRuns > 0 ? 1 : 0;
  const nonHardVisibleTraversalWarning = nonHardVisibleTraversalAttempts > 0 ? 1 : 0;
  const warnings = [];

  if (retainedTraversalWarning) warnings.push("retained chunks reached render traversal");
  if (nonHardVisibleTraversalWarning) warnings.push("non-hard chunks reached visible traversal");
  if (preloadRequiredUploadWarning) warnings.push("preload used required upload slots");
  if (retainedTickOrLightWarning) warnings.push("retained chunks ticked or lit without promotion");

  return {
    expectedHardScopeChunks,
    loadedHardScopeChunks,
    missingHardScopeChunks,
    hardChunks,
    preloadChunks,
    retainedChunks,
    inactiveChunks,
    loadedClassifiedChunks: debugCounterValue(loadedClasses?.loadedChunks),
    estimatedPreloadScopeChunks: debugCounterValue(preload?.candidateScope),
    estimatedRetainedScopeChunks: debugCounterValue(retained?.chunks),
    preloadTraversalSkips,
    retainedTraversalSkips,
    nonHardTraversalAttempts,
    preloadVisibleTraversalAttempts,
    retainedVisibleTraversalAttempts,
    nonHardVisibleTraversalAttempts,
    preloadRequiredUploadSections,
    retainedTickedChunks,
    retainedUnexpectedLightRuns,
    retainedTraversalWarning,
    nonHardVisibleTraversalWarning,
    preloadRequiredUploadWarning,
    retainedTickOrLightWarning,
    warningCount: warnings.length,
    warnings,
  };
}

function countLoadedChunkScopeClasses(
  position,
  hardRadius,
  preloadRadius,
  priorityDirection = null,
  priorityContext = null,
) {
  // This is sampled debug/capture telemetry, not an ordinary gameplay path.
  const stats = {
    loadedChunks: 0,
    hardChunks: 0,
    preloadChunks: 0,
    retainedChunks: 0,
    inactiveChunks: 0,
  };
  if (!world || !position || !world.chunks) return stats;

  for (const chunk of world.chunks.values()) {
    stats.loadedChunks += 1;
    const scope = classifyChunkCoordLoadingScope(
      chunk.cx,
      chunk.cz,
      position,
      hardRadius,
      preloadRadius,
      priorityDirection,
      priorityContext,
    );
    if (scope === ChunkLoadingScope.HARD) {
      stats.hardChunks += 1;
    } else if (
      scope === ChunkLoadingScope.ADJACENT_PRELOAD ||
      scope === ChunkLoadingScope.DIRECTIONAL_PRELOAD
    ) {
      stats.preloadChunks += 1;
    } else if (scope === ChunkLoadingScope.RETAINED) {
      stats.retainedChunks += 1;
    } else {
      stats.inactiveChunks += 1;
    }
  }

  return stats;
}

function forEachRequiredRenderScopeChunk(position, radius, priorityDirection, callback, priorityContext = null) {
  if (!position || typeof callback !== "function") return 0;

  const normalizedRadius = normalizedRenderDistance(radius);
  const chunkRadius = requiredRenderScopeChunkRadius(normalizedRadius);
  const offsets = priorityDirection
    ? chunkPriorityOffsetCache.getPriorityOffsets(chunkRadius, priorityDirection, priorityContext)
    : chunkPriorityOffsetCache.getDistanceOffsets(chunkRadius);
  return forEachRenderDistanceScopeCoord(position, normalizedRadius, offsets, callback);
}

function chunkCoordsForPosition(position) {
  return {
    cx: Math.floor(Math.floor(position[0]) / CHUNK_SIZE),
    cz: Math.floor(Math.floor(position[2]) / CHUNK_SIZE),
  };
}

function simulateGameplayTick() {
  handleDebugActions();
  framePlayerUpdateRules.gameMode = gameMode;
  framePlayerUpdateRules.difficulty = difficulty;
  framePlayerUpdateRules.mouseSensitivity = gameplaySettings.mouseSensitivity;
  framePlayerUpdateRules.invertMouse = gameplaySettings.invertMouse;
  player.update(FIXED_TIMESTEP_SECONDS, input, world, framePlayerUpdateRules);
  showAchievementUnlocks(player.consumeAchievementUnlocks());
  if (handlePlayerDeath()) {
    clearInvalidFishingBobber();
    input.endSimulationTick();
    return;
  }

  frameWorldUpdateOptions.activeCenter = player.position;
  frameWorldUpdateOptions.entitySimulationDistance = graphicsSettings.simulationDistance;
  frameWorldUpdateOptions.player = player;
  frameWorldUpdateOptions.gameMode = gameMode;
  frameWorldUpdateOptions.difficulty = difficulty;
  world.update(FIXED_TIMESTEP_SECONDS, frameWorldUpdateOptions);
  processEntityDeathProgressionEvents();
  showAchievementUnlocks(player.consumeAchievementUnlocks());
  frameWorldUpdateOptions.activeCenter = null;
  frameWorldUpdateOptions.player = null;
  if (handlePlayerDeath()) {
    clearInvalidFishingBobber();
    input.endSimulationTick();
    return;
  }

  updateSelection();
  clearInvalidFishingBobber();
  player.writeEyePosition(frameEyePosition);
  player.writeLookDirection(frameLookDirection);
  target = raycastBlock(world, frameEyePosition, frameLookDirection, REACH_DISTANCE, frameRaycastTarget);
  handlePickBlock();
  if (handleMeleeAttack()) {
    resetBreakState();
  } else {
    updateBlockBreaking(FIXED_TIMESTEP_SECONDS);
  }
  if (
    !handleFishingUse() &&
    !handleBowUse() &&
    !handleEnderPearlUse() &&
    !handleShearsUse() &&
    !handlePotionUse() &&
    !handleEating()
  ) {
    handleInteractions();
  }
  handleDropAction();

  input.endSimulationTick();
}

function simulateOpenContainerTick() {
  if (!world || !activeContainer?.entity) return;
  if (activeContainer.type !== "furnace" && activeContainer.type !== "brewingStand") return;

  const { x, y, z } = activeContainer;
  const currentEntity = world.getBlockEntityAt(x, y, z);
  if (!currentEntity) {
    closeTopGui({ lockPointer: false });
    return;
  }
  activeContainer.entity = currentEntity;

  const changed = tickBlockEntity(currentEntity, {
    world,
    x,
    y,
    z,
    dt: FIXED_TIMESTEP_SECONDS,
  });
  if (!changed) return;

  world.syncBlockEntityToSaveData(x, y, z, currentEntity);
  if (inventoryUi.isOpen()) inventoryUi.render();
}

function handleDebugActions() {
  if (!input.consumeActionPress(Action.DEBUG)) return;

  toggleDebugOverlay();
}

function handleUtilityKeyAction(event) {
  if (input.eventMatchesAction(event, Action.TOGGLE_HUD)) {
    input.consumeActionPress(Action.TOGGLE_HUD);
    toggleHud();
    return true;
  }

  if (input.eventMatchesAction(event, Action.SCREENSHOT)) {
    input.consumeActionPress(Action.SCREENSHOT);
    queueScreenshot();
    return true;
  }

  if (input.eventMatchesAction(event, Action.DEBUG)) {
    input.consumeActionPress(Action.DEBUG);
    toggleDebugOverlay();
    return true;
  }

  if (input.eventMatchesAction(event, Action.TOGGLE_PERSPECTIVE)) {
    input.consumeActionPress(Action.TOGGLE_PERSPECTIVE);
    cycleCameraPerspective();
    return true;
  }

  if (input.eventMatchesAction(event, Action.FULLSCREEN)) {
    input.consumeActionPress(Action.FULLSCREEN);
    toggleFullscreen();
    return true;
  }

  return false;
}

function toggleHud() {
  hudVisible = setHudVisible(document, !hudVisible);
  if (hudVisible) {
    hud.showNotice("HUD shown");
  }
}

function queueScreenshot() {
  pendingScreenshot = true;
  hud.showNotice("Screenshot queued");
}

function capturePendingScreenshot() {
  if (!pendingScreenshot) return;

  pendingScreenshot = false;
  captureCanvasScreenshot({
    canvas,
    documentRef: document,
    urlApi: globalThis.URL,
    onNotice: (message) => hud.showNotice(message),
    onWarn: (error) => console.warn(error),
  });
}

function toggleDebugOverlay() {
  debugVisible = !debugVisible;
  hud.setDebugVisible(debugVisible);
}

function cycleCameraPerspective() {
  cameraPerspectiveIndex = nextCameraPerspectiveIndex(cameraPerspectiveIndex);
  hud.showNotice(getCameraPerspectiveLabel(getActiveCameraPerspective()));
}

function getActiveCameraPerspective() {
  return getCameraPerspective(cameraPerspectiveIndex);
}

function toggleFullscreen() {
  runFullscreenToggle({
    documentRef: document,
    onNotice: (message) => hud.showNotice(message),
    onWarn: (error) => console.warn(error),
  });
}

function buildDebugMetrics() {
  // Debug metrics may touch broad world state, so keep this behind the HUD and
  // performance-capture sampling rate instead of calling it from gameplay loops.
  const weatherState = world.getWeatherState ? world.getWeatherState(frameWeatherState) : null;
  const sectionStats = getLoadedSectionStats(world);
  const storageStats = getStorageStats();
  const renderStats = renderer.getStats();
  if (renderer.collectGpuResourceLifetimeDiagnostics) {
    Object.assign(renderStats, renderer.collectGpuResourceLifetimeDiagnostics(world));
  }
  const generationStats = chunkGenerator.getStats ? chunkGenerator.getStats(world) : null;
  const debugHudStats = hud.getDebugStats ? hud.getDebugStats() : null;
  const chunkLifecycleStats = world.getChunkLifecycleStats ? world.getChunkLifecycleStats() : null;
  const lightStats = world.getLightStats ? world.getLightStats() : null;
  const simulationStats = world.getSimulationStats ? world.getSimulationStats() : null;
  const chunkSectionLoadBacklog = countChunkSectionRecordLoadBacklog(
    player.position,
    graphicsSettings.renderDistance,
  );
  const hardRenderBacklog = countHardRenderBacklog(
    player.position,
    graphicsSettings.renderDistance,
    renderStats,
    {
      priorityDirection: frameLookDirection,
      priorityContext: frameImmediateFovPriorityContext,
    },
  );
  const terrainPipeline = diagnoseTerrainPipeline({
    hardScope: hardRenderBacklog,
    render: renderStats,
    generationWorker: generationStats,
  });
  const centerViewBlocker = centerViewTerrainBlocker(
    player.position,
    renderStats,
    frameImmediateFovPriorityContext,
  );
  const preloadBacklog = countPreloadBacklog(
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    frameImmediateFovPriorityContext,
  );
  const retainedBacklog = countRetainedScopeStats(
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    frameImmediateFovPriorityContext,
  );
  const loadedScopeClasses = countLoadedChunkScopeClasses(
    player.position,
    graphicsSettings.renderDistance,
    CHUNK_PRELOAD_AHEAD_RADIUS,
    framePreloadDirection,
    frameImmediateFovPriorityContext,
  );
  const streamingScope = buildStreamingScopeDiagnostics({
    hardScope: hardRenderBacklog,
    preload: preloadBacklog,
    retained: retainedBacklog,
    render: renderStats,
    simulation: simulationStats,
    light: lightStats,
    loadedChunks: world.chunks.size,
    loadedClasses: loadedScopeClasses,
  });
  const preloadAttempts = chunkPreloadAttemptKeys.size;
  const preloadLateHits = renderStats.meshPreloadLateHits ?? 0;
  const chunkRetentionPressure = buildChunkRetentionPressure({
    loadedChunks: world.chunks.size,
    renderStats,
    retainedStats: retainedBacklog,
    scopeStats: streamingScope,
    unloadStats: world.getUnloadStats?.() ?? {},
    preset: graphicsSettings.preset,
  });
  lastHardRenderBacklog = hardRenderBacklog;
  lastPreloadBacklog = preloadBacklog;
  const timing = buildSubsystemTiming({
    renderStats,
    storageStats,
    generationStats,
    debugHudStats,
  });
  const capabilities = buildCapabilityTelemetry(renderStats);
  const metrics = {
    fps,
    frameTimeMs: lastFrameTimeMs,
    updateTimeMs: lastUpdateTimeMs,
    renderTimeMs: lastRenderTimeMs,
    frameBudgetMs: currentFrameBudgetMs(),
    overBudgetFrames: overBudgetFrameCount,
    simulationSteps: lastSimulationSteps,
    ticksPerSecond: SIMULATION_TICKS_PER_SECOND,
    tick: simulationClock.tick,
    worldgenVersion: world.loadedWorldgenVersion ?? WORLDGEN_VERSION,
    terrainQuality: world.terrainQuality,
    totalChunks: world.chunks.size,
    totalSections: sectionStats.loaded,
    emptySections: sectionStats.empty,
    sectionAllocation: sectionStats,
    chunkLoadQueue: lastChunkLoadQueue,
    chunkRetentionPressure,
    timing,
    capabilities,
    visual: buildVisualSettingsTelemetry(renderStats),
    priority: chunkPriorityOffsetCache.getFrameStats(),
    preload: {
      aheadRadius: CHUNK_PRELOAD_AHEAD_RADIUS,
      keepRadius: retainedChunkScopeRadius(graphicsSettings.renderDistance, CHUNK_PRELOAD_AHEAD_RADIUS),
      directionSource: lastChunkPreloadDirectionSource,
      directionX: framePreloadDirection[0],
      directionZ: framePreloadDirection[2],
      plan: lastChunkLazyPreloadPlan,
      storageStarts: lastChunkPreloadStorageStarts,
      adjacentStorageStarts: lastChunkPreloadAdjacentStorageStarts,
      directionalStorageStarts: lastChunkPreloadDirectionalStorageStarts,
      chunkRequests: lastChunkPreloadRequests,
      adjacentChunkRequests: lastChunkPreloadAdjacentRequests,
      directionalChunkRequests: lastChunkPreloadDirectionalRequests,
      backlog: lastChunkPreloadBacklog,
      backlogCap: CHUNK_PRELOAD_BACKLOG_CAP,
      inFlightCap: CHUNK_PRELOAD_IN_FLIGHT_CAP,
      attempts: preloadAttempts,
      hits: chunkPreloadHitKeys.size,
      hitRate: chunkPreloadHitRate(),
      lateHits: preloadLateHits,
      lateHitRate: preloadAttempts > 0 ? preloadLateHits / preloadAttempts : 0,
      cancellations: lastChunkPreloadStorageDrops +
        lastChunkPreloadGenerationCancels +
        (renderStats.meshPreloadCancellations ?? 0),
      demotions: renderStats.meshPreloadDemotions ?? 0,
      retainedUsefulChunks: retainedBacklog.usefulChunks ?? 0,
      storageDrops: lastChunkPreloadStorageDrops,
      generationCancels: lastChunkPreloadGenerationCancels,
    },
    streaming: {
      hardScope: hardRenderBacklog,
      preload: preloadBacklog,
      retained: retainedBacklog,
      scope: streamingScope,
      pipeline: terrainPipeline,
      pipelineBlocker: terrainPipeline.blocker,
      pipelineBlockerCode: terrainPipeline.blockerCode,
      zeroBudgetBlockers: chunkWorkDecision?.zeroBudgetBlockers || null,
      throttleReason: chunkWorkDecision?.throttleReason ?? "none",
      schedulerReason: chunkWorkDecision?.reason ?? "base",
    },
    render: renderStats,
    debugHud: debugHudStats,
    graphics: graphicsSettings,
    autoGraphics: autoGraphicsDebugState(autoGraphicsTuner),
    scheduler: chunkWorkDecision,
    chunkLifecycle: chunkLifecycleStats,
    chunk: {
      drawableTerrain: hardRenderBacklog.drawableTerrainChunks,
      countOnlyRenderState: hardRenderBacklog.countOnlyRenderStateChunks,
      hardScope: hardRenderBacklog.hardScopeChunks,
      hardScopeLoaded: hardRenderBacklog.hardScopeLoadedChunks,
      immediateFovScope: hardRenderBacklog.immediateFov?.chunks ?? 0,
      immediateFovDrawableLatencyFrames: drawableLatencyFrameValue(hardRenderBacklog.immediateFov?.latency),
      centerViewChunkX: centerViewBlocker.cx,
      centerViewChunkZ: centerViewBlocker.cz,
      centerViewBlockedStage: centerViewBlocker.stage,
      centerViewBlockedStageCode: centerViewBlocker.blockerCode,
      centerViewBlocker: centerViewBlocker.blocker,
      throttleReason: chunkWorkDecision?.throttleReason ?? "none",
      throttleReasonCode: chunkThrottleReasonCode(chunkWorkDecision?.throttleReason ?? "none"),
      preloadScope: preloadBacklog.total,
      retained: retainedBacklog.chunks,
    },
    spawn: world.getSpawnStats ? world.getSpawnStats() : null,
    terrain: world.explainTerrainColumn
      ? world.explainTerrainColumn(player.position[0], player.position[2], { y: player.position[1] })
      : null,
    storage: {
      ...storageStats,
      chunkLoadQueued: chunkSectionLoadBacklog,
      hardScopeChunkLoadQueued: hardRenderBacklog.storageMissing,
      requiredChunkLoadQueued: hardRenderBacklog.storageQueued,
      requiredChunkLoadInFlight: hardRenderBacklog.storageInFlight,
      preloadChunkLoadQueued: preloadBacklog.storage,
      preloadChunkLoadInFlight: preloadBacklog.storageInFlight,
      storageBlockedGeneration: hardRenderBacklog.storageBlockedGeneration,
      chunkLoadInFlight: pendingChunkSectionRecordChunks.size,
      chunkLoadInFlightRequiredVisible: countPendingChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_REQUIRED_VISIBLE),
      chunkLoadInFlightPreload: countPendingChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_PRELOAD),
      chunkLoadApplyQueued: queuedChunkSectionRecordResultCount(),
      chunkLoadApplyQueuedRequiredVisible: queuedChunkSectionRecordResultCountByLane(CHUNK_STORAGE_LANE_REQUIRED_VISIBLE),
      chunkLoadApplyQueuedPreload: queuedChunkSectionRecordResultCountByLane(CHUNK_STORAGE_LANE_PRELOAD),
      chunkLoadActive: activeChunkSectionRecordLoadCount(),
      chunkLoadActiveRequiredVisible: countActiveChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_REQUIRED_VISIBLE),
      chunkLoadActivePreload: countActiveChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_PRELOAD),
      chunkLoadLoadedChunks: loadedChunkSectionRecordChunks.size,
      chunkLoadStarts: lastStorageLoadStarts,
      chunkPreloadStorageStarts: lastChunkPreloadStorageStarts,
      chunkPreloadRequests: lastChunkPreloadRequests,
      chunkPreloadBacklog: lastChunkPreloadBacklog,
      chunkPreloadStorageDrops: lastChunkPreloadStorageDrops,
      chunkPreloadGenerationCancels: lastChunkPreloadGenerationCancels,
      chunkLoadApplies: lastStorageLoadApplies,
      chunkLoadLastApplyMs: lastStorageLoadApplyMs,
      chunkLoadFailures: chunkSectionRecordLoadFailures,
      chunkLoadLastFailures: lastStorageLoadFailures,
      chunkLoadLateSkips: chunkSectionRecordLateSkips,
      chunkLoadLastLateSkips: lastStorageLoadLateSkips,
      chunkSectionStorageRequired,
    },
    generationWorker: generationStats,
    work: {
      generationStarted: lastGenerationStarts,
      decorationProcessed: lastDecorationProcessed,
      lightingProcessed: lastLightingProcessed,
      meshBuilds: renderStats.meshBuilds ?? 0,
      meshUploadSections: renderStats.meshUploadSections ?? 0,
      saveSerializedRecords: chunkLifecycleStats?.save?.serializedRecords ?? 0,
      storageLoadStarted: lastStorageLoadStarts,
      storagePreloadStarted: lastChunkPreloadStorageStarts,
      chunkPreloadRequests: lastChunkPreloadRequests,
      storageLoadApplied: lastStorageLoadApplies,
      storageLoadFailures: lastStorageLoadFailures,
      unloadProcessed: lastUnloadProcessed,
      unloadMarked: chunkLifecycleStats?.unload?.marked ?? chunkLifecycleStats?.processed?.unloadMarked ?? 0,
      unloadRemoved: chunkLifecycleStats?.unload?.removed ?? 0,
      unloadEntitiesRemoved: chunkLifecycleStats?.unload?.entitiesRemoved ?? 0,
    },
    light: lightStats,
    editRender: world.getEditRenderLatencyStats ? world.getEditRenderLatencyStats() : null,
    scheduledBlockTicks: world.getScheduledBlockTickStats ? world.getScheduledBlockTickStats() : null,
    blockEntities: world.getBlockEntityStats ? world.getBlockEntityStats() : null,
    entities: world.getEntityStats ? world.getEntityStats() : null,
    simulation: simulationStats,
    navigation: world.getNavigationStats ? world.getNavigationStats() : null,
    hostileMobs: world.getHostileMobStats ? world.getHostileMobStats() : null,
    rules: {
      gameMode,
      difficulty,
      survivalDamage: shouldTakeSurvivalDamage(gameMode, difficulty),
      hostileMobs: shouldSpawnHostileMobs(gameMode, difficulty),
      keepInventory,
      dropInventoryOnDeath: shouldDropInventoryOnDeath(gameMode, keepInventory),
    },
    time: {
      ticks: Math.floor(world.timeTicks ?? 0),
      dayFraction: world.timeOfDay ?? 0,
      skyBrightness: world.getSkyBrightness ? world.getSkyBrightness() : 1,
      ambientBrightness: world.getAmbientBrightness ? world.getAmbientBrightness() : 0.2,
      weatherActive: weatherState?.precipitation ?? false,
      weatherIntensity: world.getWeatherIntensity ? world.getWeatherIntensity() : 0,
    },
    player: {
      position: player.position,
      yaw: player.yaw,
      pitch: player.pitch,
      facing: facingFromYaw(player.yaw),
      flying: player.flying,
      health: player.health,
      hunger: player.hunger,
      saturation: player.saturation,
      exhaustion: player.exhaustion,
      experience: player.experience,
      experienceLevel: player.experienceLevel,
      effects: player.effects,
    },
    progression: player.getProgressionSummary ? player.getProgressionSummary() : null,
    biome: world.getBiomeNameAt
      ? world.getBiomeNameAt(Math.floor(player.position[0]), Math.floor(player.position[2]))
      : "unknown",
    biomeId: world.getBiomeIdAt
      ? world.getBiomeIdAt(Math.floor(player.position[0]), Math.floor(player.position[2]))
      : null,
  };
  const guardrailWarnings = collectPerformanceGuardrailWarnings(metrics);
  metrics.guardrails = {
    warnings: guardrailWarnings,
    warningCount: guardrailWarnings.length,
  };
  return metrics;
}

function buildSubsystemTiming({
  renderStats = {},
  storageStats = {},
  generationStats = {},
  debugHudStats = {},
} = {}) {
  const storageApplyMs = Math.max(
    Number(storageStats.chunkLoadLastDeserializeMs ?? 0),
    Number(storageStats.chunkLoadLastApplyMs ?? 0),
  );
  const storageReadAsyncWaitMs = Math.max(
    Number(storageStats.chunkLoadLastAsyncWaitMs ?? 0),
    Number(storageStats.saveLastMetadataReadAsyncWaitMs ?? 0),
    Number(storageStats.worldListLastAsyncWaitMs ?? 0),
  );
  const storageWriteAsyncWaitMs = Number(storageStats.saveLastAsyncWriteMs ?? 0);
  const storageAsyncWaitMs = Math.max(storageReadAsyncWaitMs, storageWriteAsyncWaitMs);
  const storageReadSyncMs = Math.max(
    Number(storageStats.chunkLoadLastSyncReadMs ?? 0),
    Number(storageStats.saveLastMetadataReadSyncMs ?? 0),
    Number(storageStats.worldListLastSyncReadMs ?? 0),
  );
  const storageWriteSyncMs = Number(storageStats.saveLastSyncWriteMs ?? 0);
  const saveSerializationMs = Number(storageStats.saveLastSerializationMs ?? 0);
  const storageSyncMs = Number(storageStats.frameSyncStorageStepMs ?? 0);
  const assetDecodeMs = Math.max(
    Number(renderStats.atlasBuildTimeMs ?? 0),
    Number(storageStats.localJsonLastParseMs ?? 0),
  );

  return {
    generationMs: lastGenerationTimeMs,
    decorationMs: lastDecorationTimeMs,
    lightingMs: lastLightingTimeMs,
    renderScopeMs: Number(renderStats.renderScopeTimeMs ?? 0),
    renderFrustumMs: Number(renderStats.frustumTimeMs ?? 0),
    renderOcclusionMs: Number(renderStats.occlusionTimeMs ?? 0),
    renderSubmissionMs: Number(renderStats.submissionTimeMs ?? renderStats.renderSubmissionTimeMs ?? 0),
    meshPrepMs: Number(renderStats.meshPrepTimeMs ?? 0),
    workerGenerationMs: Number(generationStats?.workerExecutionTimeMs ?? 0),
    workerMeshingMs: Number(renderStats.meshWorkerExecutionTimeMs ?? 0),
    meshUploadMs: Number(renderStats.meshUploadTimeMs ?? 0),
    saveSerializationMs,
    storageSyncMs,
    storageApplyMs,
    storageReadSyncMs,
    storageWriteSyncMs,
    storageAsyncWaitMs,
    storageReadAsyncWaitMs,
    storageWriteAsyncWaitMs,
    indexedDbMs: storageAsyncWaitMs,
    assetDecodeMs,
    debugHudMs: Number(debugHudStats?.lastUpdateTimeMs ?? 0),
  };
}

function buildCapabilityTelemetry(renderStats = {}) {
  const webglVersion = Number(renderStats.webglContextVersion ?? 0);
  return {
    webglAvailable: webglVersion >= 1 ? 1 : 0,
    webgl1Available: webglVersion === 1 ? 1 : 0,
    webgl2Available: Number(renderStats.webgl2Enabled ?? 0) ? 1 : 0,
    webglContextVersion: webglVersion,
    offscreenCanvasAvailable: typeof globalThis.OffscreenCanvas !== "undefined" ? 1 : 0,
    webgpuAvailable: globalThis.navigator?.gpu ? 1 : 0,
    webAssemblyAvailable: typeof globalThis.WebAssembly !== "undefined" ? 1 : 0,
    sharedArrayBufferAvailable: typeof globalThis.SharedArrayBuffer !== "undefined" ? 1 : 0,
    atomicsAvailable: typeof globalThis.Atomics !== "undefined" ? 1 : 0,
    crossOriginIsolated: globalThis.crossOriginIsolated ? 1 : 0,
    timerQueriesSupported: Number(renderStats.webglTimerQuerySupported ?? 0) ? 1 : 0,
    vertexArrayObjectsSupported: Number(renderStats.webglVertexArrayObjectSupported ?? 0) ? 1 : 0,
    immutableTextureStorageSupported: Number(renderStats.webglImmutableTextureStorageSupported ?? 0) ? 1 : 0,
    instancingSupported: Number(renderStats.webglInstancingSupported ?? 0) ? 1 : 0,
    uniformBufferObjectsSupported: Number(renderStats.webglUniformBufferObjectSupported ?? 0) ? 1 : 0,
    samplerObjectsSupported: Number(renderStats.webglSamplerObjectSupported ?? 0) ? 1 : 0,
    textureArraysSupported: Number(renderStats.webglTextureArraySupported ?? 0) ? 1 : 0,
    framebufferInvalidationSupported: Number(renderStats.webglFramebufferInvalidationSupported ?? 0) ? 1 : 0,
    syncObjectsSupported: Number(renderStats.webglSyncObjectSupported ?? 0) ? 1 : 0,
    queryObjectsSupported: Number(renderStats.webglQueryObjectSupported ?? 0) ? 1 : 0,
  };
}

function buildVisualSettingsTelemetry(renderStats = {}) {
  const quality = world?.terrainQuality ?? graphicsSettings.terrainQuality;
  const qualitySettings = terrainQualitySettings(quality);
  const supportedFeatureKeys = [
    "clouds",
    "weather",
    "fog",
    "fancyLeaves",
    "smoothLighting",
    "particles",
    "sectionOcclusion",
  ];
  const unavailable = [];
  let activeSettings = 0;
  let disabledSettings = 0;
  let unavailableSettings = 0;
  let requestedUnavailableSettings = 0;

  for (const key of supportedFeatureKeys) {
    const supported = GRAPHICS_SETTING_SUPPORT[key] !== false;
    const requested = Boolean(graphicsSettings[key]);
    if (!supported) {
      unavailable.push(key);
      unavailableSettings += 1;
      if (requested) requestedUnavailableSettings += 1;
      continue;
    }
    if (requested) {
      activeSettings += 1;
    } else {
      disabledSettings += 1;
    }
  }

  return {
    activeSettings,
    disabledSettings,
    unavailableSettings,
    requestedUnavailableSettings,
    unavailableList: unavailable.join(",") || "none",
    cloudsSupported: boolToCounter(GRAPHICS_SETTING_SUPPORT.clouds !== false),
    cloudsRequested: boolToCounter(graphicsSettings.clouds),
    cloudsActive: boolToCounter(renderStats.cloudsEnabled),
    cloudDrawCalls: Number(renderStats.cloudDrawCalls ?? 0),
    cloudVertices: Number(renderStats.cloudVertices ?? 0),
    weatherSupported: boolToCounter(GRAPHICS_SETTING_SUPPORT.weather !== false),
    weatherRequested: boolToCounter(graphicsSettings.weather),
    weatherEnabled: boolToCounter(renderStats.weatherEnabled),
    weatherActive: boolToCounter(renderStats.weatherActive),
    weatherIntensity: Number(renderStats.weatherIntensity ?? 0),
    precipitationDrawCalls: Number(renderStats.precipitationDrawCalls ?? 0),
    precipitationVertices: Number(renderStats.precipitationVertices ?? 0),
    fogSupported: boolToCounter(GRAPHICS_SETTING_SUPPORT.fog !== false),
    fogRequested: boolToCounter(graphicsSettings.fog),
    fogActive: boolToCounter(renderStats.fogEnabled),
    fancyLeavesSupported: boolToCounter(GRAPHICS_SETTING_SUPPORT.fancyLeaves !== false),
    fancyLeavesRequested: boolToCounter(graphicsSettings.fancyLeaves),
    fancyLeavesActive: boolToCounter(renderStats.fancyLeavesEnabled),
    smoothLightingSupported: boolToCounter(GRAPHICS_SETTING_SUPPORT.smoothLighting !== false),
    smoothLightingRequested: boolToCounter(graphicsSettings.smoothLighting),
    smoothLightingActive: boolToCounter(renderStats.smoothLightingEnabled),
    particlesSupported: boolToCounter(GRAPHICS_SETTING_SUPPORT.particles !== false),
    particlesRequested: boolToCounter(graphicsSettings.particles),
    particlesActive: boolToCounter(renderStats.particlesEnabled),
    sectionOcclusionSupported: boolToCounter(GRAPHICS_SETTING_SUPPORT.sectionOcclusion !== false),
    sectionOcclusionRequested: boolToCounter(graphicsSettings.sectionOcclusion),
    sectionOcclusionActive: boolToCounter(renderStats.occlusionActive ?? renderStats.occlusionCullingEnabled),
    terrainQuality: quality,
    terrainQualityRequested: graphicsSettings.terrainQuality,
    terrainQualityTier: TERRAIN_QUALITY_TIER_INDEX[quality] ?? TERRAIN_QUALITY_TIER_INDEX.balanced,
    terrainQualityRequestedTier: TERRAIN_QUALITY_TIER_INDEX[graphicsSettings.terrainQuality] ??
      TERRAIN_QUALITY_TIER_INDEX.balanced,
    decorationCandidateStep: Number(qualitySettings.decorationCandidateStep ?? 1),
    entityDistanceSupported: 1,
    entityDistance: Number(renderStats.entityRenderDistance ?? graphicsSettings.simulationDistance),
  };
}

function boolToCounter(value) {
  return value ? 1 : 0;
}

function buildBootstrapLoadingState() {
  return {
    loading: true,
    initialWorldLoadActive: false,
    elapsedMs: 0,
    statusSource: "bootstrap",
    stallReason: "bootstrap",
    warningActive: false,
    worldReady: false,
    status: loadingStatus?.textContent ?? "Preparing level",
    phase: initialWorldLoadPhase(null),
    progress: null,
    center: null,
    surrounding: null,
    meshStallFallbacks: 0,
    readyHold: {
      frames: 0,
      requiredFrames: INITIAL_WORLD_LOAD_READY_HOLD_FRAMES,
    },
    lighting: null,
    scheduler: null,
    startupBudgets: null,
    chunkSectionStorageRequired: false,
    storage: null,
    generationWorker: null,
    render: null,
  };
}

function buildLoadingState() {
  const renderStats = renderer.getStats ? renderer.getStats() : null;
  const generationStats = chunkGenerator.getStats ? chunkGenerator.getStats(world) : null;
  const lightStats = world?.getLightStats
    ? world.getLightStats({ includeExpensive: false })
    : null;
  const elapsedMs = initialWorldLoadState.active
    ? Math.max(0, performance.now() - initialWorldLoadState.startedAt)
    : 0;
  return {
    loading,
    initialWorldLoadActive: initialWorldLoadState.active,
    elapsedMs,
    statusSource: initialWorldLoadState.active
      ? "initialWorldLoad"
      : (loading ? "bootstrap" : "inactive"),
    stallReason: initialWorldLoadState.progress?.stallReason ?? null,
    warningActive: initialWorldLoadState.warningActive,
    worldReady: Boolean(world && player),
    status: loadingStatus?.textContent ?? "",
    phase: initialWorldLoadPhase(initialWorldLoadState.progress),
    progress: initialWorldLoadState.progress ? { ...initialWorldLoadState.progress } : null,
    center: initialWorldLoadState.progress?.center ? { ...initialWorldLoadState.progress.center } : null,
    surrounding: initialWorldLoadState.progress?.surrounding ? { ...initialWorldLoadState.progress.surrounding } : null,
    meshStallFallbacks: initialWorldLoadState.meshStallFallbacks,
    readyHold: {
      frames: initialWorldLoadState.readyFrames,
      requiredFrames: INITIAL_WORLD_LOAD_READY_HOLD_FRAMES,
    },
    lighting: {
      display: currentInitialWorldLoadLightingDisplay(),
      processedSections: initialWorldLoadState.lightingDisplay.processedSections,
      processedLocalNodes: initialWorldLoadState.lightingDisplay.processedLocalNodes,
      sectionTotal: initialWorldLoadState.lightingDisplay.sectionTotal,
      sectionTotalLocked: initialWorldLoadState.lightingDisplay.sectionTotalLocked,
      propagationTotal: initialWorldLoadState.lightingDisplay.propagationTotal,
      propagationTotalLocked: initialWorldLoadState.lightingDisplay.propagationTotalLocked,
      queue: initialWorldLoadState.lightingDisplay.queue,
      sectionQueue: initialWorldLoadState.lightingDisplay.sectionQueue,
      localQueue: initialWorldLoadState.lightingDisplay.localQueue,
      deferredBoundaryQueue: initialWorldLoadState.lightingDisplay.deferredBoundaryQueue,
      budget: initialWorldLoadState.lightingDisplay.budget,
      lastProcessed: lastLightingProcessed,
      stats: lightStats,
    },
    scheduler: chunkWorkDecision ? {
      state: chunkWorkDecision.state,
      tier: chunkWorkDecision.tier,
      reason: chunkWorkDecision.reason,
      preset: chunkWorkDecision.preset ?? graphicsSettings.preset,
      throttleReason: chunkWorkDecision.throttleReason,
      preloadThrottleReason: chunkWorkDecision.preloadThrottleReason,
      overBudget: chunkWorkDecision.overBudget,
      severeOverBudget: chunkWorkDecision.severeOverBudget,
      recoveryPending: chunkWorkDecision.recoveryPending,
      recoveryMode: chunkWorkDecision.recoveryMode,
      recoverySubsystem: chunkWorkDecision.recoverySubsystem,
      recoverySubsystemCode: chunkWorkDecision.recoverySubsystemCode,
      recoveryBlocker: chunkWorkDecision.recoveryBlocker,
      recoveryBlockerCode: chunkWorkDecision.recoveryBlockerCode,
      budgetPressure: { ...(chunkWorkDecision.budgetPressure || {}) },
      budgetPressureActive: chunkWorkDecision.budgetPressureActive,
      budgetPressureSource: chunkWorkDecision.budgetPressureSource,
      budgetPressureSourceCode: chunkWorkDecision.budgetPressureSourceCode,
      pressureCleanupBonus: chunkWorkDecision.pressureCleanupBonus,
      uploadPressure: chunkWorkDecision.uploadPressure,
      budgets: { ...(chunkWorkDecision.budgets || {}) },
      requiredBudgets: { ...(chunkWorkDecision.requiredBudgets || {}) },
      preloadBudgets: { ...(chunkWorkDecision.preloadBudgets || {}) },
      laneBudgets: { ...(chunkWorkDecision.laneBudgets || {}) },
      lightingLaneBudgets: { ...(chunkWorkDecision.lightingLaneBudgets || {}) },
      baseBudgets: { ...(chunkWorkDecision.baseBudgets || {}) },
      presetBudgets: { ...(chunkWorkDecision.presetBudgets || {}) },
      budgetCaps: { ...(chunkWorkDecision.budgetCaps || {}) },
      requiredVisibleBudgetFloors: { ...(chunkWorkDecision.requiredVisibleBudgetFloors || {}) },
      hardRenderBacklog: { ...(chunkWorkDecision.hardRenderBacklog || lastHardRenderBacklog) },
      preloadBacklog: { ...(chunkWorkDecision.preloadBacklog || lastPreloadBacklog) },
      zeroBudgetBlockers: { ...(chunkWorkDecision.zeroBudgetBlockers || {}) },
    } : null,
    startupBudgets: world && player
      ? initialWorldLoadWorkBudgets(baseChunkWorkBudgets())
      : null,
    chunkSectionStorageRequired,
    storage: {
      pendingChunkSectionRecordChunks: pendingChunkSectionRecordChunks.size,
      pendingRequiredVisible: countPendingChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_REQUIRED_VISIBLE),
      pendingPreload: countPendingChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_PRELOAD),
      queuedChunkSectionRecordResults: queuedChunkSectionRecordResultCount(),
      queuedRequiredVisibleResults: queuedChunkSectionRecordResultCountByLane(CHUNK_STORAGE_LANE_REQUIRED_VISIBLE),
      queuedPreloadResults: queuedChunkSectionRecordResultCountByLane(CHUNK_STORAGE_LANE_PRELOAD),
      activeChunkSectionRecordLoads: activeChunkSectionRecordLoadCount(),
      activeRequiredVisible: countActiveChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_REQUIRED_VISIBLE),
      activePreload: countActiveChunkSectionRecordLoadsByLane(CHUNK_STORAGE_LANE_PRELOAD),
      loadedChunkSectionRecordChunks: loadedChunkSectionRecordChunks.size,
      failures: chunkSectionRecordLoadFailures,
      timeouts: chunkSectionRecordLoadTimeouts,
      lateSkips: chunkSectionRecordLateSkips,
      startupTimeouts: initialWorldLoadState.storageTimeouts,
      lastFailures: lastStorageLoadFailures,
      lastTimeouts: lastStorageLoadTimeouts,
      lastLateSkips: lastStorageLoadLateSkips,
      lastStarts: lastStorageLoadStarts,
      lastApplies: lastStorageLoadApplies,
    },
    generationWorker: generationStats,
    render: renderStats ? {
      drawnChunks: renderStats.drawnChunks ?? 0,
      drawnSections: renderStats.drawnSections ?? 0,
      startupWatchChunkDrawn: renderStats.startupWatchChunkDrawn ?? 0,
      startupWatchChunkDrawableSections: renderStats.startupWatchChunkDrawableSections ?? 0,
      webglContextLost: Boolean(renderStats.webglContextLost),
      meshQueue: renderStats.meshQueue ?? 0,
      meshUploadQueue: renderStats.meshUploadQueue ?? 0,
      meshBuiltButNotUploaded: renderStats.meshBuiltButNotUploaded ?? renderStats.meshUploadQueue ?? 0,
      requiredUploadQueued: renderStats.requiredUploadQueued ?? renderStats.meshUploadRequiredVisibleQueue ?? 0,
      drawableTransitionFrame: renderStats.drawableTransitionFrame ?? -1,
      meshWorkerInFlight: renderStats.meshWorkerInFlight ?? 0,
      meshWorkerCount: renderStats.meshWorkerCount ?? 0,
      meshBuilds: renderStats.meshBuilds ?? 0,
      meshUploadSections: renderStats.meshUploadSections ?? 0,
    } : null,
  };
}

function installLoadingDiagnostics(getState) {
  if (typeof globalThis === "undefined") return;
  Object.defineProperty(globalThis, "__voxelLoadingState", {
    configurable: true,
    value: getState,
  });
}

if (typeof globalThis !== "undefined") {
  Object.defineProperty(globalThis, "__voxelPerformanceMetrics", {
    configurable: true,
    value: () => {
      if (loading || !world || !player) return null;
      return buildDebugMetrics();
    },
  });

  installLoadingDiagnostics(buildLoadingState);

  Object.defineProperty(globalThis, "__voxelPerformanceSetupScene", {
    configurable: true,
    value: setupPerformanceScene,
  });

  Object.defineProperty(globalThis, "__voxelPerformanceCapture", {
    configurable: true,
    value: capturePerformanceScene,
  });

  Object.defineProperty(globalThis, "__voxelChunkLoadingBaselineRoute", {
    configurable: true,
    value: buildChunkLoadingBaselineRoute,
  });

  Object.defineProperty(globalThis, "__voxelChunkLoadingBaselineCapture", {
    configurable: true,
    value: captureChunkLoadingBaselineRoute,
  });
}

function buildChunkLoadingBaselineRoute(options = {}) {
  if (loading || !world || !player) return null;
  const startChunk = chunkCoordsForPosition(player.position);
  const route = createChunkBoundaryMovementRoute({
    startChunkX: options.startChunkX ?? startChunk.cx,
    startChunkZ: options.startChunkZ ?? startChunk.cz,
    y: options.y ?? player.position[1],
    axis: options.axis ?? "x",
    direction: options.direction ?? 1,
    framesBeforeBoundary: options.framesBeforeBoundary ?? 12,
    framesAfterBoundary: options.framesAfterBoundary ?? 12,
  });
  return {
    route,
    startChunk,
    seed: world.seed,
    graphics: { ...graphicsSettings },
    requiredCounters: [
      "streaming.hardScope",
      "streaming.hardScope.immediateFov",
      "streaming.hardScope.latency",
      "streaming.preload",
      "streaming.pipeline",
      "render.meshQueue",
      "render.meshUploadQueue",
      "render.meshWorkerInFlight",
      "storage.requiredChunkLoadQueued",
      "storage.requiredChunkLoadInFlight",
      "generationWorker.queued",
      "generationWorker.queuedRequiredVisible",
      "generationWorker.queuedPreload",
      "generationWorker.inFlight",
      "generationWorker.inFlightRequiredVisible",
      "generationWorker.inFlightPreload",
      "render.meshPreloadQueued",
      "render.meshPreloadDataReady",
      "render.meshPreloadMeshReady",
      "render.meshPreloadUploadDeferred",
      "render.meshUploadPreloadQueue",
      "render.meshPreloadLateHits",
      "render.meshPreloadCancellations",
      "render.meshPreloadDemotions",
      "render.meshWorkerInFlightRequiredVisible",
      "render.meshWorkerInFlightPreload",
    ],
    currentMetrics: buildDebugMetrics(),
  };
}

function captureChunkLoadingBaselineRoute(options = {}) {
  if (loading || !world || !player || typeof requestAnimationFrame !== "function") {
    return Promise.resolve(null);
  }

  const baseline = buildChunkLoadingBaselineRoute(options);
  if (!baseline?.route?.frames?.length) return Promise.resolve(null);

  const restorePlayer = options.restorePlayer !== false;
  const originalPosition = [...player.position];
  const originalVelocity = [...player.velocity];
  const samples = [];
  let routeIndex = 0;

  return new Promise((resolve) => {
    const finish = () => {
      if (restorePlayer) {
        player.position = originalPosition;
        player.velocity = originalVelocity;
      }
      resolve({
        ...baseline,
        restorePlayer,
        samples,
      });
    };

    const step = () => {
      if (routeIndex >= baseline.route.frames.length) {
        finish();
        return;
      }

      const routeFrame = baseline.route.frames[routeIndex];
      const previousPosition = routeIndex > 0
        ? baseline.route.frames[routeIndex - 1].position
        : routeFrame.position;
      player.position = [...routeFrame.position];
      player.velocity = [
        (routeFrame.position[0] - previousPosition[0]) * SIMULATION_TICKS_PER_SECOND,
        (routeFrame.position[1] - previousPosition[1]) * SIMULATION_TICKS_PER_SECOND,
        (routeFrame.position[2] - previousPosition[2]) * SIMULATION_TICKS_PER_SECOND,
      ];

      requestAnimationFrame(() => {
        samples.push({
          routeFrame: routeFrame.frame,
          position: [...routeFrame.position],
          chunk: { ...routeFrame.chunk },
          counters: chunkLoadingBaselineCounters(buildDebugMetrics()),
        });
        routeIndex += 1;
        step();
      });
    };

    step();
  });
}

function chunkLoadingBaselineCounters(metrics) {
  return snapshotChunkLoadingBaselineCounters(metrics);
}

function setupPerformanceScene() {
  if (loading || !world || !player) return null;

  const { position, yawDegrees, pitchDegrees } = PERFORMANCE_SCENE.start;
  player.position = [...position];
  player.velocity = [0, 0, 0];
  player.yaw = yawDegrees * Math.PI / 180;
  player.pitch = pitchDegrees * Math.PI / 180;
  player.fallDistance = 0;
  chunkWorkScheduler.reset();
  chunkWorkDecision = chunkWorkScheduler.getState();

  const lookDirection = player.writeLookDirection(frameLookDirection);
  updateFrameImmediateFovPriorityContext(
    player.position,
    lookDirection,
    player.velocity,
    target,
    graphicsSettings.renderDistance,
  );
  queueChunkSectionRecordLoadsAround(
    player.position,
    graphicsSettings.renderDistance,
    graphicsSettings.generationBudget,
    {
      priorityDirection: lookDirection,
      priorityContext: frameImmediateFovPriorityContext,
      requiredRenderScope: true,
    },
  );
  frameEnsureChunksOptions.canCreateChunk = isChunkSectionRecordLoadComplete;
  frameEnsureChunksOptions.priorityDirection = lookDirection;
  frameEnsureChunksOptions.priorityContext = frameImmediateFovPriorityContext;
  requestChunksForRequiredRenderScope(player.position, graphicsSettings.renderDistance, graphicsSettings.generationBudget, {
    canRequestChunk: isChunkSectionRecordLoadComplete,
    priorityDirection: lookDirection,
    priorityContext: frameImmediateFovPriorityContext,
  });

  hud.showNotice(`Performance scene: ${PERFORMANCE_SCENE.id}`);
  return {
    sceneId: PERFORMANCE_SCENE.id,
    seed: world.seed,
    position: [...player.position],
    yawDegrees,
    pitchDegrees,
    graphics: { ...graphicsSettings },
  };
}

function capturePerformanceScene(options = {}) {
  if (loading || !world || !player) return Promise.resolve(null);

  const warmupSeconds = normalizeCaptureSeconds(options.warmupSeconds, PERFORMANCE_SCENE.warmupSeconds);
  const captureSeconds = normalizeCaptureSeconds(options.captureSeconds, PERFORMANCE_SCENE.captureSeconds);
  const sampleIntervalSeconds = normalizeCaptureSeconds(options.sampleIntervalSeconds, PERFORMANCE_SCENE.sampleIntervalSeconds);
  const preset = options.preset || graphicsSettings.preset || "medium";
  const requestedDebugHudVisible = typeof options.debugHudVisible === "boolean"
    ? options.debugHudVisible
    : null;
  const previousDebugVisible = debugVisible;
  const previousPerformanceCaptureActive = performanceCaptureActive;
  performanceCaptureActive = true;
  if (requestedDebugHudVisible != null && requestedDebugHudVisible !== debugVisible) {
    debugVisible = requestedDebugHudVisible;
    hud.setDebugVisible(debugVisible);
  }
  if (requestedDebugHudVisible != null) {
    hud.resetDebugStats?.();
  }

  return new Promise((resolve) => {
    const samples = [];
    const startTime = performance.now();
    const warmupMs = warmupSeconds * 1000;
    const captureMs = captureSeconds * 1000;
    const intervalMs = Math.max(50, sampleIntervalSeconds * 1000);
    const finish = () => {
      performanceCaptureActive = previousPerformanceCaptureActive;
      performanceDiagnosticsSampleTimer = 0;
      if (
        requestedDebugHudVisible != null &&
        options.restoreDebugHud !== false &&
        debugVisible !== previousDebugVisible
      ) {
        debugVisible = previousDebugVisible;
        hud.setDebugVisible(debugVisible);
      }
    };
    const timer = setInterval(() => {
      const elapsed = performance.now() - startTime;
      if (elapsed >= warmupMs + captureMs) {
        clearInterval(timer);
        finish();
        const sampleSummary = summarizePerformanceSamples(samples);
        const counters = {
          ...averagePerformanceSamples(samples),
          sampleCount: sampleSummary.count,
          frameTimeWorstMs: sampleSummary.worstFrameTimeMs,
          overBudgetSampleCount: sampleSummary.overBudgetSampleCount,
          overBudgetFrameDelta: sampleSummary.overBudgetFrameDelta,
        };
        resolve(createPerformanceCaptureTemplate({
          preset,
          capturedAt: new Date().toISOString(),
          counters,
          sampleSummary,
          environment: buildPerformanceCaptureEnvironment(options),
          notes: `Browser capture from ${PERFORMANCE_SCENE.id}; samples=${samples.length}; debugHud=${requestedDebugHudVisible == null ? "unchanged" : requestedDebugHudVisible ? "on" : "off"}`,
        }));
        return;
      }

      if (elapsed >= warmupMs) {
        samples.push(buildDebugMetrics());
      }
    }, intervalMs);
  });
}

function buildPerformanceCaptureEnvironment(options = {}) {
  const renderStats = renderer.getStats ? renderer.getStats() : {};
  return {
    build: {
      id: options.buildId || globalThis.__VOXEL_BUILD_ID || "dev",
      commit: options.commit || globalThis.__VOXEL_COMMIT || "unknown",
    },
    worldgenVersion: world?.loadedWorldgenVersion ?? WORLDGEN_VERSION,
    terrainQuality: world?.terrainQuality,
    preset: graphicsSettings.preset,
    graphics: { ...graphicsSettings },
    viewport: {
      width: globalThis.innerWidth ?? canvas.clientWidth ?? 0,
      height: globalThis.innerHeight ?? canvas.clientHeight ?? 0,
      canvasCssWidth: renderStats.canvasCssWidth ?? canvas.clientWidth ?? 0,
      canvasCssHeight: renderStats.canvasCssHeight ?? canvas.clientHeight ?? 0,
      canvasBackingWidth: renderStats.canvasBackingWidth ?? canvas.width ?? 0,
      canvasBackingHeight: renderStats.canvasBackingHeight ?? canvas.height ?? 0,
      devicePixelRatio: globalThis.devicePixelRatio ?? globalThis.window?.devicePixelRatio ?? 1,
      pixelRatioCap: graphicsSettings.pixelRatioCap,
    },
    browser: {
      userAgent: globalThis.navigator?.userAgent ?? "unknown",
      platform: globalThis.navigator?.platform ?? "unknown",
      language: globalThis.navigator?.language ?? "unknown",
    },
    hardware: {
      concurrency: globalThis.navigator?.hardwareConcurrency ?? 1,
      deviceMemory: globalThis.navigator?.deviceMemory ?? 0,
      notes: options.hardwareNotes || "",
    },
    featureFlags: {
      webgl2: Boolean(renderStats.webgl2Enabled),
      sectionOcclusion: Boolean(graphicsSettings.sectionOcclusion),
      offscreenCanvas: typeof globalThis.OffscreenCanvas !== "undefined",
      webgpu: Boolean(globalThis.navigator?.gpu),
      sharedArrayBuffer: typeof globalThis.SharedArrayBuffer !== "undefined",
      wasm: typeof globalThis.WebAssembly !== "undefined",
    },
  };
}

function normalizeCaptureSeconds(value, fallback) {
  return Math.max(0, Number.isFinite(value) ? value : fallback);
}

function getLoadedSectionStats(activeWorld) {
  if (activeWorld?.getSectionAllocationStats) {
    return activeWorld.getSectionAllocationStats();
  }

  const chunkCount = activeWorld?.chunks?.size ?? 0;
  const stats = {
    possible: chunkCount * CHUNK_SECTION_COUNT,
    loaded: 0,
    empty: 0,
    skippedEmpty: 0,
    allocatedBytes: 0,
    allocations: 0,
    prunes: 0,
    skippedEmptyPayloads: 0,
  };

  if (!activeWorld?.chunks) return stats;

  for (const chunk of activeWorld.chunks.values()) {
    chunk.forEachAllocatedSection((section) => {
      stats.loaded += 1;
      if ((section?.nonAirCount ?? 0) === 0) stats.empty += 1;
    });
  }
  stats.skippedEmpty = Math.max(0, stats.possible - stats.loaded);
  stats.allocatedBytes = stats.loaded * CHUNK_SECTION_BUFFER_BYTES;

  return stats;
}

function facingFromYaw(yaw) {
  const directions = ["South", "West", "North", "East"];
  const normalized = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const index = Math.round(normalized / (Math.PI / 2)) % directions.length;
  return directions[index];
}

function updateSelection() {
  for (let slot = 0; slot < HOTBAR_ACTIONS.length; slot += 1) {
    if (input.consumeActionPress(HOTBAR_ACTIONS[slot])) {
      selectedSlot = slot;
      hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
      player.cancelEating();
      resetBreakState();
      resetBowChargeState();
      break;
    }
  }

  const wheel = input.consumeWheelDelta();
  if (wheel !== 0) {
    selectedSlot = (selectedSlot + Math.sign(wheel) + HOTBAR_SLOT_COUNT) % HOTBAR_SLOT_COUNT;
    hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
    player.cancelEating();
    resetBreakState();
    resetBowChargeState();
  }
}

function handlePickBlock() {
  if (!target || !input.consumeActionPress(Action.PICK_BLOCK)) return;

  const result = pickBlockIntoHotbar(player.inventory, target.id, selectedSlot, {
    creative: isCreativeMode(gameMode),
  });
  if (!result) return;

  selectedSlot = result.selectedSlot;
  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
  player.cancelEating();
  resetBreakState();
}

function updateBlockBreaking(dt) {
  if (!target || !input.isActionDown(Action.ATTACK)) {
    resetBreakState();
    return;
  }

  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  const itemId = selectedStack?.itemId ?? null;
  const targetKey = blockTargetKey(target);
  if (breakState.targetKey !== targetKey || breakState.itemId !== itemId) {
    breakState = {
      targetKey,
      itemId,
      elapsed: 0,
      progress: 0,
      stage: 0,
    };
  }

  const seconds = getBlockBreakSeconds(target.id, selectedStack ?? itemId);
  if (!Number.isFinite(seconds)) {
    resetBreakState();
    return;
  }

  breakState.elapsed += dt;
  breakState.progress = seconds <= 0 ? 1 : Math.min(1, breakState.elapsed / seconds);
  breakState.stage = Math.max(0, Math.min(9, Math.floor(breakState.progress * 10)));

  if (breakState.progress >= 1) {
    breakTargetBlock(target, itemId, selectedSlot);
    resetBreakState();
  }
}

function handleMeleeAttack() {
  if (!input.consumeActionPress(Action.ATTACK)) return false;

  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  const itemId = selectedStack?.itemId ?? null;
  player.writeEyePosition(frameEyePosition);
  player.writeLookDirection(frameLookDirection);
  const attack = world.meleeAttackLivingEntity(
    frameEyePosition,
    frameLookDirection,
    selectedStack ?? itemId,
    {
      reach: REACH_DISTANCE,
      maxBlockDistance: target?.distance ?? Number.POSITIVE_INFINITY,
      attackerId: "player",
      attackerPosition: player.position,
    },
  );
  if (!attack.entity) return false;
  if (!attack.damaged) return true;

  player.recordAttack({ gameMode, difficulty });
  if (shouldDamageTools(gameMode) && shouldDamageItemOnMelee(selectedStack ?? itemId)) {
    damageHeldItemForBlockBreak(selectedSlot, itemId);
  }
  return true;
}

function handleBowUse() {
  if (isInteractableTarget(target)) {
    resetBowChargeState();
    return false;
  }

  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  const itemId = selectedStack?.itemId ?? null;
  const useDown = input.isActionDown(Action.USE);
  const canUseBow = itemId === ItemId.BOW && hasUsableArrow();

  if (!canUseBow) {
    resetBowChargeState();
    return false;
  }

  if (useDown) {
    if (bowChargeState.slot !== selectedSlot || bowChargeState.itemId !== itemId) {
      bowChargeState = {
        slot: selectedSlot,
        itemId,
        ticks: 0,
      };
    }
    bowChargeState.ticks += 1;
    player.cancelEating();
    return true;
  }

  if (bowChargeState.slot !== selectedSlot || bowChargeState.itemId !== itemId) {
    resetBowChargeState();
    return false;
  }

  const chargeTicks = bowChargeState.ticks;
  resetBowChargeState();

  fireBow(selectedSlot, itemId, chargeTicks);
  return true;
}

function handleFishingUse() {
  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  const itemId = selectedStack?.itemId ?? null;
  if (itemId !== ItemId.FISHING_ROD) return false;

  const existing = world.getFishingBobberForOwner?.("player");
  if (!existing && isInteractableTarget(target)) return false;
  if (!input.consumeActionPress(Action.USE)) return false;

  player.cancelEating();
  resetBowChargeState();

  if (existing) {
    const result = world.reelFishingBobber?.("player", {
      playerPosition: player.position,
    });
    if (shouldDamageTools(gameMode)) {
      damageHeldItemForBlockBreak(selectedSlot, itemId);
    }
    hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
    if (result?.caught && result.stack) {
      hud.showNotice(`Caught ${getItem(result.stack.itemId).name}`);
    } else {
      hud.showNotice("Reeled in");
    }
    return true;
  }

  return castFishingLine(selectedStack);
}

function handleShearsUse() {
  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  const itemId = selectedStack?.itemId ?? null;
  if (itemId !== ItemId.SHEARS || !input.isActionDown(Action.USE)) return false;

  player.writeEyePosition(frameEyePosition);
  player.writeLookDirection(frameLookDirection);
  const hit = world.raycastLivingEntity(
    frameEyePosition,
    frameLookDirection,
    REACH_DISTANCE,
    { maxBlockDistance: target?.distance ?? Number.POSITIVE_INFINITY },
  );
  if (!hit?.entity) return false;
  if (
    hit.entity.type !== EntityType.PASSIVE_MOB ||
    ![PassiveMobType.SHEEP, PassiveMobType.CHICKEN].includes(hit.entity.data?.mobType) ||
    hit.entity.data?.sheared
  ) {
    return false;
  }
  if (!input.consumeActionPress(Action.USE)) return false;

  const result = world.shearPassiveMob(hit.entity);
  if (!result?.sheared) return false;

  player.cancelEating();
  resetBowChargeState();
  if (shouldDamageTools(gameMode)) {
    damageHeldItemForBlockBreak(selectedSlot, itemId);
  }
  hud.showNotice(hit.entity.data?.mobType === PassiveMobType.CHICKEN ? "Sheared chicken" : "Sheared sheep");
  return true;
}

function clearInvalidFishingBobber() {
  const existing = world.getFishingBobberForOwner?.("player");
  if (!existing) return false;

  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  if (!player.dead && selectedStack?.itemId === ItemId.FISHING_ROD) return false;

  world.removeFishingBobberForOwner?.("player");
  return true;
}

function castFishingLine(selectedStack) {
  const eye = player.writeEyePosition(frameEyePosition);
  const look = player.writeLookDirection(frameLookDirection);
  const position = [
    eye[0] + look[0] * 0.45,
    eye[1] - 0.12 + look[1] * 0.45,
    eye[2] + look[2] * 0.45,
  ];
  const speed = 14;
  const velocity = [
    look[0] * speed + player.velocity[0] * 0.2,
    look[1] * speed + 1.2 + player.velocity[1] * 0.2,
    look[2] * speed + player.velocity[2] * 0.2,
  ];
  const bobber = world.spawnFishingBobber?.({
    position,
    velocity,
    ownerId: "player",
    lure: getFishingRodLureLevel(selectedStack),
    luck: getFishingRodLuckLevel(selectedStack),
  });
  if (bobber) hud.showNotice("Cast line");
  return Boolean(bobber);
}

function hasUsableArrow() {
  return !shouldConsumeItems(gameMode) || player.inventory.countItem(ItemId.ARROW) > 0;
}

function fireBow(hotbarIndex, itemId, chargeTicks) {
  const eye = player.writeEyePosition(frameEyePosition);
  const look = player.writeLookDirection(frameLookDirection);
  const consumeArrow = shouldConsumeItems(gameMode);
  const result = fireBowFromInventory(world, player.inventory, {
    origin: [eye[0], eye[1] - 0.1, eye[2]],
    direction: look,
    shooterVelocity: player.velocity,
    chargeTicks,
    ownerId: "player",
    consumeArrow,
  });
  if (!result.fired) return false;

  if (shouldDamageTools(gameMode)) {
    damageHeldItemForBlockBreak(hotbarIndex, itemId);
  }
  player.recordAttack({ gameMode, difficulty });
  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
  return true;
}

function handleEnderPearlUse() {
  if (isInteractableTarget(target)) return false;

  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  if (selectedStack?.itemId !== ItemId.ENDER_PEARL) return false;
  if (!input.consumeActionPress(Action.USE)) return false;

  player.cancelEating();
  resetBowChargeState();

  const eye = player.writeEyePosition(frameEyePosition);
  const look = player.writeLookDirection(frameLookDirection);
  const result = throwEnderPearlFromInventory(world, player.inventory, {
    origin: [eye[0], eye[1] - 0.1, eye[2]],
    direction: look,
    shooterVelocity: player.velocity,
    ownerId: "player",
    consumePearl: false,
  });
  if (!result.thrown) return false;

  if (shouldConsumeItems(gameMode)) {
    player.inventory.splitHotbarStack(selectedSlot, 1);
  }
  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
  return true;
}

function getBreakOverlayForTarget(blockTarget) {
  if (!blockTarget || breakState.stage < 0) return null;
  if (breakState.targetKey !== blockTargetKey(blockTarget)) return null;

  breakOverlayScratch.stage = breakState.stage;
  breakOverlayScratch.progress = breakState.progress;
  return breakOverlayScratch;
}

function handleInteractions() {
  if (!target) return false;
  let changed = false;

  if (input.consumeActionPress(Action.USE)) {
    const selectedStack = player.inventory.getHotbarStack(selectedSlot);
    const itemId = selectedStack?.itemId ?? BlockId.AIR;
    const id = getPlaceBlockId(itemId) ?? BlockId.AIR;
    const shouldSneakPlace = player.sneaking && id !== BlockId.AIR;

    if (!shouldSneakPlace) {
      if (target.id === BlockId.CRAFTING_TABLE) {
        openCraftingTableContainer();
        return changed;
      }
      if (target.id === BlockId.FURNACE && openFurnaceContainer(target.x, target.y, target.z)) {
        return changed;
      }
      if (target.id === BlockId.BREWING_STAND && openBrewingStandContainer(target.x, target.y, target.z)) {
        return changed;
      }
      if (target.id === BlockId.CHEST && openChestContainer(target.x, target.y, target.z)) {
        return changed;
      }

      if (world.interactBlock(target.x, target.y, target.z, {
        player,
        target,
        itemId,
      })) {
        return true;
      }

      if (world.interactBlockEntity(target.x, target.y, target.z, {
        player,
        target,
        itemId,
        hotbarSlot: selectedSlot,
        creative: isCreativeMode(gameMode),
      })) {
        hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
        return true;
      }
    }

    if (handleBottleFillUse(itemId, selectedSlot, selectedStack)) {
      return true;
    }

    if (handleBucketUse(itemId, selectedSlot, selectedStack)) {
      return true;
    }

    if (handleFarmingUse(itemId, selectedSlot)) {
      return true;
    }

    const { x, y, z } = target.place;
    const placementOptions = { allowChunkGeneration: false, normal: target.normal };
    if (id !== BlockId.AIR && world.canPlaceBlockAt(x, y, z, id, placementOptions) && !player.intersectsBlock(x, y, z)) {
      const placed = world.placeBlock(x, y, z, id, undefined, placementOptions);
      changed = placed || changed;
      if (placed) {
        if (shouldConsumeItems(gameMode)) {
          player.inventory.splitHotbarStack(selectedSlot, 1);
        }
        hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
      }
    }
  }

  return changed;
}

function handleBucketUse(itemId, hotbarIndex, selectedStack = null) {
  if (itemId === ItemId.BUCKET) {
    const collected = world.collectFluidSource?.(target.x, target.y, target.z);
    if (collected !== BlockId.WATER && collected !== BlockId.LAVA) return false;

    const filledItemId = collected === BlockId.WATER ? ItemId.WATER_BUCKET : ItemId.LAVA_BUCKET;
    replaceUsedBucketStack(hotbarIndex, selectedStack, filledItemId);
    hud.showNotice(collected === BlockId.WATER ? "Filled water bucket" : "Filled lava bucket");
    return true;
  }

  const fluidId = itemId === ItemId.WATER_BUCKET
    ? BlockId.WATER
    : itemId === ItemId.LAVA_BUCKET
      ? BlockId.LAVA
      : BlockId.AIR;
  if (fluidId === BlockId.AIR || !target?.place) return false;

  const placed = world.placeFluidSource?.(target.place.x, target.place.y, target.place.z, fluidId, {
    allowChunkGeneration: false,
    normal: target.normal,
  });
  if (!placed) return false;

  replaceUsedBucketStack(hotbarIndex, selectedStack, ItemId.BUCKET);
  hud.showNotice(fluidId === BlockId.WATER ? "Placed water" : "Placed lava");
  return true;
}

function replaceUsedBucketStack(hotbarIndex, selectedStack, itemId) {
  const replacement = createItemStack(itemId, 1);
  if (!shouldConsumeItems(gameMode)) {
    hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
    return replacement;
  }

  if ((selectedStack?.count ?? 0) <= 1) {
    player.inventory.setHotbarStack(hotbarIndex, replacement);
  } else {
    player.inventory.splitHotbarStack(hotbarIndex, 1);
    const remainder = player.inventory.addStack(replacement);
    if (remainder) dropItemStack(remainder);
  }

  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
  return replacement;
}

function handleFarmingUse(itemId, hotbarIndex) {
  const selectedItem = getItem(itemId);
  if (selectedItem.toolClass === "hoe" && world.tillBlock(target.x, target.y, target.z)) {
    if (shouldDamageTools(gameMode)) {
      damageHeldItemForBlockBreak(hotbarIndex, itemId);
    }
    if (shouldUseHunger(gameMode, difficulty)) {
      player.addExhaustion(0.005);
    }
    return true;
  }

  if (itemId === ItemId.WHEAT_SEEDS && target.id === BlockId.FARMLAND) {
    const planted = world.plantWheat(target.x, target.y + 1, target.z);
    if (planted) {
      if (shouldConsumeItems(gameMode)) {
        player.inventory.splitHotbarStack(hotbarIndex, 1);
      }
      hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
    }
    return planted;
  }

  return false;
}

function handleBottleFillUse(itemId, hotbarIndex, selectedStack = null) {
  if (itemId !== ItemId.GLASS_BOTTLE || target?.id !== BlockId.WATER) return false;

  const waterBottle = createPotionStack(PotionMetadata.WATER);
  if (!waterBottle) return false;

  if (shouldConsumeItems(gameMode)) {
    if ((selectedStack?.count ?? 0) <= 1) {
      player.inventory.setHotbarStack(hotbarIndex, waterBottle);
    } else {
      player.inventory.splitHotbarStack(hotbarIndex, 1);
      const remainder = player.inventory.addStack(waterBottle);
      if (remainder) dropItemStack(remainder);
    }
  } else {
    player.inventory.setHotbarStack(hotbarIndex, waterBottle);
  }

  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
  hud.showNotice("Filled bottle");
  return true;
}

function handlePotionUse() {
  if (isInteractableTarget(target)) {
    player.cancelEating();
    return false;
  }

  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  const effect = getPotionEffect(selectedStack);
  if (!effect) return false;

  if (!input.isActionDown(Action.USE)) {
    player.cancelEating();
    return false;
  }

  if (
    player.eatingTicks <= 0 ||
    player.eatingSlot !== selectedSlot ||
    player.eatingItemId !== selectedStack.itemId
  ) {
    player.startEating(selectedSlot, selectedStack.itemId);
  }

  if (player.tickEating() && player.applyEffect(effect)) {
    if (shouldConsumeItems(gameMode)) {
      player.inventory.setHotbarStack(selectedSlot, createItemStack(ItemId.GLASS_BOTTLE, 1));
    }
    hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
    hud.showNotice("Drank potion");
    player.cancelEating();
  }

  return true;
}

function handleEating() {
  if (isInteractableTarget(target)) {
    player.cancelEating();
    return false;
  }

  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  const itemId = selectedStack?.itemId ?? null;
  const foodValues = itemId == null ? null : getFoodValues(itemId);
  if (!shouldConsumeItems(gameMode) || !foodValues || player.hunger >= 20) {
    player.cancelEating();
    return false;
  }

  if (!input.isActionDown(Action.USE)) {
    player.cancelEating();
    return false;
  }

  if (
    player.eatingTicks <= 0 ||
    player.eatingSlot !== selectedSlot ||
    player.eatingItemId !== itemId
  ) {
    player.startEating(selectedSlot, itemId);
  }

  if (player.tickEating() && player.eat(foodValues)) {
    player.inventory.splitHotbarStack(selectedSlot, 1);
    hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
    hud.showNotice("Ate food");
    player.cancelEating();
  }

  return true;
}

function isInteractableTarget(blockTarget) {
  return Boolean(blockTarget && (
    blockTarget.id === BlockId.CRAFTING_TABLE ||
    blockTarget.id === BlockId.FURNACE ||
    blockTarget.id === BlockId.BREWING_STAND ||
    blockTarget.id === BlockId.ENCHANTING_TABLE ||
    blockTarget.id === BlockId.CHEST ||
    blockTarget.id === BlockId.OAK_DOOR ||
    blockTarget.id === BlockId.STONE_BUTTON ||
    blockTarget.id === BlockId.LEVER ||
    blockTarget.id === BlockId.STONE_PRESSURE_PLATE
  ));
}

function breakTargetBlock(blockTarget, itemId = null, hotbarIndex = selectedSlot) {
  const spawnDrops = shouldSpawnBlockDrops(gameMode);
  const selectedStack = player.inventory.getHotbarStack(hotbarIndex);
  const tool = selectedStack ?? itemId;
  const drops = spawnDrops ? getBlockStateDrops(blockTarget, tool) : [];
  const chestDrops = spawnDrops ? getChestContentDrops(blockTarget) : [];
  const changed = world.setBlock(
    blockTarget.x,
    blockTarget.y,
    blockTarget.z,
    BlockId.AIR,
    undefined,
    { allowChunkGeneration: false },
  );
  if (!changed) return false;

  player.recordMinedBlock(blockTarget.id);
  showAchievementUnlocks(player.consumeAchievementUnlocks());
  if (shouldDamageTools(gameMode)) {
    damageHeldItemForBlockBreak(hotbarIndex, itemId);
  }
  if (shouldUseHunger(gameMode, difficulty)) {
    player.addExhaustion(0.005);
  }
  if (spawnDrops) {
    player.addExperience(getBlockExperienceDrop(blockTarget.id, tool));
  }

  for (const drop of [...drops, ...chestDrops]) {
    spawnBlockDropStack(drop, blockTarget);
  }
  return true;
}

function getChestContentDrops(blockTarget) {
  if (blockTarget?.id !== BlockId.CHEST) return [];

  const chest = world.getBlockEntityAt(blockTarget.x, blockTarget.y, blockTarget.z);
  const slots = Array.isArray(chest?.data?.slots) ? chest.data.slots : [];
  return slots
    .filter(Boolean)
    .map((stack) => ({
      itemId: stack.itemId,
      count: stack.count,
      damage: stack.damage,
      metadata: stack.metadata,
      enchantments: stack.enchantments,
    }));
}

function spawnBlockDropStack(stack, blockTarget) {
  const normalized = createItemStack(stack.itemId, stack.count ?? 1, {
    damage: stack.damage,
    metadata: stack.metadata,
    enchantments: stack.enchantments,
  });
  if (!normalized) return false;

  return Boolean(world.spawnItemEntity(normalized, {
    position: [blockTarget.x + 0.5, blockTarget.y + 0.45, blockTarget.z + 0.5],
    velocity: [
      (Math.random() - 0.5) * 1.2,
      2.2,
      (Math.random() - 0.5) * 1.2,
    ],
    pickupDelayTicks: 10,
  }));
}

function damageHeldItemForBlockBreak(hotbarIndex, itemId) {
  if (itemId == null) return;

  const currentStack = player.inventory.getHotbarStack(hotbarIndex);
  if (!currentStack || currentStack.itemId !== itemId) return;

  const damaged = player.inventory.damageSlot(hotbarSlotIndex(hotbarIndex), 1);
  if (!damaged) {
    hud.showNotice("Tool broke");
  }
  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
}

function blockTargetKey(blockTarget) {
  return `${blockTarget.x},${blockTarget.y},${blockTarget.z},${blockTarget.id},${blockTarget.metadata ?? 0}`;
}

function resetBreakState() {
  breakState = createEmptyBreakState();
}

function resetBowChargeState() {
  bowChargeState = createEmptyBowChargeState();
}

function createEmptyBreakState() {
  return {
    targetKey: null,
    itemId: null,
    elapsed: 0,
    progress: 0,
    stage: -1,
  };
}

function createEmptyBowChargeState() {
  return {
    slot: -1,
    itemId: null,
    ticks: 0,
  };
}

function handlePlayerDeath() {
  if (!player.dead) return false;

  if (inputMode !== InputMode.DEATH) {
    if (shouldDropInventoryOnDeath(gameMode, keepInventory)) {
      dropInventoryAtPlayer();
    }
    hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
    enterDeathMode();
  }
  return true;
}

function enterDeathMode() {
  guiModeStack = [InputMode.DEATH];
  activeContainer = null;
  if (inventoryUi.isOpen()) inventoryUi.close();
  if (deathMessage) {
    deathMessage.textContent = deathMessageForSource(player.deathSource);
  }
  setInputMode(InputMode.DEATH);
}

function respawnPlayer() {
  if (!player?.dead) return;

  player.respawn(world.getSpawnPosition());
  selectedSlot = 0;
  resetBreakState();
  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
  hud.showNotice("Respawned");
  enterGameplayMode();
}

function dropInventoryAtPlayer() {
  const stacks = player.inventory.drainStacks();
  for (const stack of stacks) {
    world.spawnItemEntity(stack, {
      position: [
        player.position[0],
        player.position[1] + 0.8,
        player.position[2],
      ],
      velocity: [
        (Math.random() - 0.5) * 2,
        2.6,
        (Math.random() - 0.5) * 2,
      ],
      pickupDelayTicks: 40,
    });
  }
}

function deathMessageForSource(source) {
  switch (source) {
    case "fall":
      return "You hit the ground too hard.";
    case "lava":
      return "You tried to swim in lava.";
    case "drowning":
      return "You drowned.";
    case "starvation":
      return "You starved.";
    case "mob":
      return "You were slain.";
    case "projectile":
      return "You were shot.";
    case "ender_pearl":
      return "You teleported too hard.";
    default:
      return "Respawn at world spawn.";
  }
}

function handleDropAction() {
  if (!input.consumeActionPress(Action.DROP)) return;

  const selectedStack = player.inventory.getHotbarStack(selectedSlot);
  if (!selectedStack) return;

  const dropAll = input.isActionDown(Action.SPRINT);
  if (!shouldConsumeItems(gameMode)) {
    dropItemStack({
      ...selectedStack,
      count: dropAll ? selectedStack.count : 1,
    });
    return;
  }

  const dropped = player.inventory.splitHotbarStack(selectedSlot, dropAll ? selectedStack.count : 1);
  if (!dropped) return;

  dropItemStack(dropped);
  hud.setHotbar(player.inventory.getHotbarStacks(), selectedSlot);
}

function dropItemStack(stack) {
  if (!stack || !world || !player) return null;

  const eye = player.writeEyePosition(frameEyePosition);
  const look = player.writeLookDirection(frameLookDirection);
  const position = [
    eye[0] + look[0] * 0.45,
    eye[1] - 0.35 + look[1] * 0.25,
    eye[2] + look[2] * 0.45,
  ];
  const velocity = [
    look[0] * 4 + player.velocity[0] * 0.2,
    2.4 + look[1] * 2,
    look[2] * 4 + player.velocity[2] * 0.2,
  ];
  const entity = world.spawnItemEntity(stack, { position, velocity });
  if (entity) {
    hud.showNotice(`Dropped ${stack.count} ${stack.count === 1 ? "item" : "items"}`);
  }
  return entity;
}

async function persist() {
  if (!world || !player) {
    hud.setSaveMessage("No world loaded");
    return;
  }

  try {
    hud.setSaveMessage("Saving...");
    const unloadStats = world.getUnloadStats?.() ?? {};
    const saveStats = world.getSaveStats?.({ refresh: false }) ?? {};
    const saveBudget = retainedCleanupSaveBudgetForPressure(
      activeChunkWorkBudgets().save ?? CHUNK_SECTION_SAVES_PER_BATCH,
      unloadStats,
      saveStats,
    );
    const priorityChunkKeys = world.getRetainedCleanupSavePriorityChunkKeys?.();
    const retainedPressureSave =
      priorityChunkKeys?.size > 0 &&
      ((Number(unloadStats.retainedOverCap) || 0) > 0 ||
        (Number(unloadStats.retainedMemoryOverCapBytes) || 0) > 0);
    const savedAt = await saveGame({
      world,
      player,
      hotbar: player.inventory.getHotbarStacks().map((stack) => stack?.itemId ?? BlockId.AIR),
      selectedSlot,
      gameMode,
      difficulty,
      keepInventory,
      worldId: activeWorldId,
      maxChunkSectionRecords: saveBudget,
      maxChunkSectionBytes: saveBudget * CHUNK_SECTION_SAVE_BYTES_PER_RECORD_BUDGET,
      maxChunkSectionSerializationMs: retainedPressureSave
        ? retainedCleanupSaveSerializationBudgetMs(saveBudget)
        : Math.max(1, saveBudget * CHUNK_SECTION_SAVE_MS_PER_RECORD_BUDGET),
      priorityPosition: player.position,
      priorityDirection: player.getLookDirection(),
      priorityContext: frameImmediateFovPriorityContext,
      priorityChunkKeys,
    });
    const remainingSaveQueue = world.getChunkLifecycleStats?.().queues?.saving ?? 0;
    if (remainingSaveQueue > 0) {
      hud.setSaveMessage(`Saved batch (${remainingSaveQueue} pending)`);
    } else {
      hud.markSaved(savedAt);
    }
    await refreshWorldList(activeWorldId);
  } catch (error) {
    console.error(error);
    hud.setSaveMessage("Save failed");
  }
}

async function maybeStartRetainedCleanupSave() {
  if (!world || !player || retainedCleanupSaveInFlight) return;

  const activeWorld = world;
  const worldId = activeWorldId;
  const unloadStats = activeWorld.getUnloadStats?.() ?? {};
  const saveStats = activeWorld.getSaveStats?.({ refresh: false }) ?? {};
  const retainedPressure =
    (Number(unloadStats.retainedOverCap) || 0) > 0 ||
    (Number(unloadStats.retainedMemoryOverCapBytes) || 0) > 0;
  const priorityChunkKeys = activeWorld.getRetainedCleanupSavePriorityChunkKeys?.() ?? new Set();
  if (!retainedPressure || priorityChunkKeys.size === 0) return;
  if ((Number(saveStats.dirtyRecords) || 0) <= 0) return;

  const saveBudget = retainedCleanupSaveBudgetForPressure(
    activeChunkWorkBudgets().save ?? CHUNK_SECTION_SAVES_PER_BATCH,
    unloadStats,
    saveStats,
  );
  if (saveBudget <= 0) return;

  retainedCleanupSaveInFlight = true;
  try {
    await saveGame({
      world: activeWorld,
      player,
      hotbar: player.inventory.getHotbarStacks().map((stack) => stack?.itemId ?? BlockId.AIR),
      selectedSlot,
      gameMode,
      difficulty,
      keepInventory,
      worldId,
      maxChunkSectionRecords: saveBudget,
      maxChunkSectionBytes: saveBudget * CHUNK_SECTION_SAVE_BYTES_PER_RECORD_BUDGET,
      maxChunkSectionSerializationMs: retainedCleanupSaveSerializationBudgetMs(saveBudget),
      priorityPosition: player.position,
      priorityDirection: player.getLookDirection(),
      priorityContext: frameImmediateFovPriorityContext,
      priorityChunkKeys,
    });
  } catch (error) {
    console.error(error);
  } finally {
    retainedCleanupSaveInFlight = false;
  }
}

function maybeSpawnTestLivingEntity(save) {
  if (save?.world || !shouldSpawnTestLivingEntityFromUrl()) return;

  const look = player.writeLookDirection(frameLookDirection);
  const position = [
    player.position[0] + look[0] * 3,
    player.position[1],
    player.position[2] + look[2] * 3,
  ];
  world.spawnTestLivingEntity({ position, health: 20 });
}

function shouldSpawnTestLivingEntityFromUrl() {
  const search = globalThis.location?.search ?? "";
  if (!search) return false;
  return new URLSearchParams(search).get(TEST_ENTITY_QUERY_PARAM) === "1";
}

function normalizeHotbarSelection(value) {
  if (!Number.isInteger(value)) return 0;
  return Math.max(0, Math.min(HOTBAR_SLOT_COUNT - 1, value));
}

function defaultInventoryForMode(mode) {
  if (shouldConsumeItems(mode)) {
    return new Inventory();
  }

  return createDefaultInventory(DEFAULT_HOTBAR);
}

function capitalize(value) {
  return String(value).charAt(0).toUpperCase() + String(value).slice(1);
}
