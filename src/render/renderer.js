import {
  CHUNK_SECTION_COUNT,
  CHUNK_SIZE,
  CHUNK_SECTION_SIZE,
  FACE_DOWN,
  FACE_EAST,
  FACE_NORTH,
  FACE_SOUTH,
  FACE_UP,
  FACE_WEST,
  CHUNK_MESHES_PER_FRAME,
  RENDER_DISTANCE,
  WORLD_HEIGHT,
} from "../core/config.js";
import { chunkPriority as scoreChunkPriority, isImmediateFovOffset } from "../core/chunkPriority.js";
import {
  ChunkActivityClass,
  ChunkLoadingScope,
  canMeshUploadChunk,
  canRenderEntitiesInChunk,
  canTraverseForRender,
  isRetainedChunk,
  writeChunkActivityHint,
} from "../core/chunkPreload.js";
import {
  createMat4,
  lookAt,
  multiplyMat4,
  perspective,
  writeDirectionFromYawPitch,
} from "../core/math.js";
import { MESH_WORKER_SCHEMA_VERSION } from "../core/workerMessages.js";
import {
  BlockMaterial,
  BlockId,
  RenderType,
  RenderTypeCode,
  getBlock,
  tileForBlockFace,
} from "../world/blocks.js";
import {
  ChunkLifecycleState,
  SectionDirtyFlag,
  SectionDirtyReason,
  isChunkLifecycleAtLeast,
} from "../world/chunk.js";
import {
  chunkHasCountOnlyTerrainRenderState,
  drawBufferHasGpuBuffer,
  isChunkTerrainDrawable,
} from "../world/terrainDrawable.js";
import {
  TEXTURE_MANIFEST,
  TEXTURE_SIZE,
  getTextureIndex,
  paintTextureEntry,
} from "../assets/textureManifest.js";
import { getBiome } from "../world/biomes.js";

const ATLAS_COLUMNS = Math.ceil(Math.sqrt(TEXTURE_MANIFEST.length));
const ATLAS_ROWS = Math.ceil(TEXTURE_MANIFEST.length / ATLAS_COLUMNS);
const TILE_SIZE = TEXTURE_SIZE;
const FLOATS_PER_VERTEX = 9;
const ITEM_ENTITY_ICON_VERTEX_COUNT = 6;
const ITEM_ENTITY_ICON_FLOATS = ITEM_ENTITY_ICON_VERTEX_COUNT * FLOATS_PER_VERTEX;
const ITEM_ENTITY_ICON_SIZE = 0.48;
const ITEM_ENTITY_ICON_UV_MAX = 1 - 1e-4;
const SPRITE_UV_MIN = 0.5 / TILE_SIZE;
const SPRITE_UV_MAX = 1 - SPRITE_UV_MIN;
const SPRITE_UV_SCALE = SPRITE_UV_MAX - SPRITE_UV_MIN;
const TORCH_FLOOR_METADATA = 5;
const TORCH_HALF_WIDTH = 1 / 16;
const TORCH_HEIGHT = 10 / 16;
const ATLAS_TEXTURE_BYTES = ATLAS_COLUMNS * TILE_SIZE * ATLAS_ROWS * TILE_SIZE * 4;
const GREEDY_MASK_SIZE = CHUNK_SIZE * CHUNK_SIZE;
const GREEDY_EMPTY_SIGNATURE = 0;
const GREEDY_LIGHT_RADIX = 16;
const GREEDY_OPACITY_RADIX = 16;
const GREEDY_MATERIAL_RADIX = 32;
const GREEDY_RENDER_TYPE_RADIX = 8;
const GREEDY_MATERIAL_CODES = new Map(
  Object.values(BlockMaterial).map((material, index) => [material, index + 1]),
);
const MESH_WORKER_SCRATCH_CACHE_LIMIT = 0;
const CHUNK_WORK_LANE_REQUIRED_VISIBLE = "requiredVisible";
const CHUNK_WORK_LANE_PRELOAD = "preload";
const MESH_PRELOAD_STATE_DATA_READY = "data-ready";
const MESH_PRELOAD_STATE_MESH_READY = "mesh-ready";
const MESH_PRELOAD_STATE_UPLOAD_DEFERRED = "upload-deferred";
const MESH_PRELOAD_STATE_UPLOADED = "uploaded";
const CHUNK_SCOPE_HASH_PRIME = 16777619;
const CHUNK_SCOPE_HASH_COUNT_MIX = 2246822519;
const GPU_TERRAIN_RELEASE_CAUSES = Object.freeze({
  DEMOTION: "demotion",
  RETAINED_EVICTION: "retainedEviction",
  HARD_UNLOAD: "hardUnload",
  WORLD_CLOSE: "worldClose",
  STALE_MESH_RESULT: "staleMeshResult",
  CONTEXT_LOSS: "contextLoss",
  MESH_REBUILD: "meshRebuild",
  UNKNOWN: "unknown",
});
const GPU_TERRAIN_RELEASE_CAUSE_SUFFIX = Object.freeze({
  [GPU_TERRAIN_RELEASE_CAUSES.DEMOTION]: "Demotion",
  [GPU_TERRAIN_RELEASE_CAUSES.RETAINED_EVICTION]: "RetainedEviction",
  [GPU_TERRAIN_RELEASE_CAUSES.HARD_UNLOAD]: "HardUnload",
  [GPU_TERRAIN_RELEASE_CAUSES.WORLD_CLOSE]: "WorldClose",
  [GPU_TERRAIN_RELEASE_CAUSES.STALE_MESH_RESULT]: "StaleMeshResult",
  [GPU_TERRAIN_RELEASE_CAUSES.CONTEXT_LOSS]: "ContextLoss",
  [GPU_TERRAIN_RELEASE_CAUSES.MESH_REBUILD]: "MeshRebuild",
  [GPU_TERRAIN_RELEASE_CAUSES.UNKNOWN]: "Unknown",
});
const renderDistanceScopeOffsetCache = new Map();
const GREEDY_MESH_SCRATCH = {
  signatures: new Float64Array(GREEDY_MASK_SIZE),
  textures: new Uint32Array(GREEDY_MASK_SIZE),
  skyLights: new Uint8Array(GREEDY_MASK_SIZE),
  blockLights: new Uint8Array(GREEDY_MASK_SIZE),
};
export const TEXTURE_ATLAS_INFO = Object.freeze({
  id: "terrain-item-atlas",
  columns: ATLAS_COLUMNS,
  rows: ATLAS_ROWS,
  tileSize: TILE_SIZE,
  width: ATLAS_COLUMNS * TILE_SIZE,
  height: ATLAS_ROWS * TILE_SIZE,
  textureCount: TEXTURE_MANIFEST.length,
  bytes: ATLAS_TEXTURE_BYTES,
  usage: Object.freeze([
    "block terrain",
    "item registry",
  ]),
  textureIds: Object.freeze(TEXTURE_MANIFEST.map((entry) => entry.id)),
});
const DEFAULT_COLOR_TARGET_BYTES_PER_PIXEL = 4;
const DEFAULT_DEPTH_TARGET_BYTES_PER_PIXEL = 4;
const DEFAULT_STENCIL_TARGET_BYTES_PER_PIXEL = 1;
const LIGHT_LEVEL_KEY_BASE = 16;
const OPACITY_KEY_BASE = 16;
const MATERIAL_KEY_BASE = 65536;
const RENDER_TYPE_KEY_BASE = 16;
const MAX_LIGHT_LEVEL = 15;
const DEFAULT_MESH_OPTIONS = Object.freeze({
  fancyLeaves: true,
  smoothLighting: true,
});
const DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION = 512 * 1024;
const MESH_UPLOAD_BANDWIDTH_WINDOW_SECONDS = 1;
const MESH_REPAIR_PRIORITY_EDIT = 0;
const MESH_REPAIR_PRIORITY_VISIBLE = 1;
const MESH_REPAIR_PRIORITY_BACKGROUND = 2;
const MESH_SELECTION_CLASS_EDIT = 0;
const MESH_SELECTION_CLASS_VISIBLE = 1;
const MESH_SELECTION_CLASS_REQUIRED_VISIBLE = 2;
const MESH_SELECTION_CLASS_BACKGROUND = 3;
const MESH_STALE_REQUEUE_COOLDOWN_FRAMES = 1;
const PROVISIONAL_MESH_DIRTY_REASONS =
  SectionDirtyReason.BLOCK_EDIT |
  SectionDirtyReason.NEIGHBOR_X |
  SectionDirtyReason.NEIGHBOR_Y |
  SectionDirtyReason.NEIGHBOR_Z |
  SectionDirtyReason.EMPTY_PRUNE;
const MESH_LIGHT_BLOCKING_REASONS =
  SectionDirtyReason.LIGHT |
  SectionDirtyReason.LOAD |
  SectionDirtyReason.UNKNOWN;
const MESH_WORKER_STAT_KEYS = Object.freeze([
  "queued",
  "inFlight",
  "uploadQueue",
  "workerCount",
  "busyWorkers",
  "maxWorkers",
  "hardwareConcurrency",
  "staleResults",
  "staleRequeueNeeded",
  "staleCurrentJobResults",
  "staleOlderJobResults",
  "failures",
  "creationFailures",
  "unavailableAttempts",
  "fallbackRuns",
  "requiredVisibleFallbackRuns",
  "requiredVisibleFallbackSections",
  "recoveryAttempts",
  "recoverySuccesses",
  "workerExecutionTimeMs",
  "largestWorkerExecutionTimeMs",
  "copiedBytes",
  "transferredBytes",
  "returnedBytes",
  "clonedBytes",
  "discardedStaleBytes",
  "cacheEntries",
  "cacheLimit",
  "cachePressure",
  "cacheEvictions",
  "shutdownReleases",
]);
const CLOUD_LAYER_Y = 128;
const CLOUD_SCROLL_DISTANCE = 96;
const CLOUD_GRID_SIZE = 64;
const SKY_OBJECT_DISTANCE = 420;
const SUN_QUAD_SIZE = 28;
const MOON_QUAD_SIZE = 24;
const STAR_COUNT = 64;
const STAR_QUAD_SIZE = 1.25;
const SKY_OBJECT_TRIANGLE_VERTICES = (2 + STAR_COUNT) * 6;
const PRECIPITATION_RADIUS = 5;
const PRECIPITATION_SPACING = 4;
const PRECIPITATION_COLUMNS = (PRECIPITATION_RADIUS * 2 + 1) ** 2;
const PRECIPITATION_MAX_VERTICES_PER_COLUMN = 4;
const PRECIPITATION_MAX_VERTICES = PRECIPITATION_COLUMNS * PRECIPITATION_MAX_VERTICES_PER_COLUMN;
const PRECIPITATION_HEIGHT_ABOVE_CAMERA = 11;
const PRECIPITATION_HEIGHT_BELOW_CAMERA = 7;
const SNOW_TEMPERATURE_THRESHOLD = 0.15;
const PRECIPITATION_MODE_NONE = 0;
const PRECIPITATION_MODE_RAIN = 1;
const PRECIPITATION_MODE_SNOW = 2;
const CLOUD_QUADS = Object.freeze([
  Object.freeze({ x: -96, z: -72, width: 40, depth: 16 }),
  Object.freeze({ x: -58, z: -64, width: 24, depth: 24 }),
  Object.freeze({ x: 8, z: -92, width: 52, depth: 18 }),
  Object.freeze({ x: 68, z: -78, width: 28, depth: 26 }),
  Object.freeze({ x: -112, z: 4, width: 34, depth: 22 }),
  Object.freeze({ x: -38, z: 18, width: 58, depth: 18 }),
  Object.freeze({ x: 46, z: 8, width: 42, depth: 24 }),
  Object.freeze({ x: -72, z: 76, width: 48, depth: 18 }),
  Object.freeze({ x: 22, z: 72, width: 62, depth: 20 }),
]);
const CLOUD_VERTEX_COUNT = CLOUD_QUADS.length * 6;
const STAR_DIRECTIONS = createStarDirections(STAR_COUNT);
const PRECIPITATION_MODE_SCRATCH = new Uint8Array(PRECIPITATION_COLUMNS);
const UNIT_BOX_LINE_VERTICES = new Float32Array([
  0, 0, 0, 1, 0, 0,
  1, 0, 0, 1, 0, 1,
  1, 0, 1, 0, 0, 1,
  0, 0, 1, 0, 0, 0,
  0, 1, 0, 1, 1, 0,
  1, 1, 0, 1, 1, 1,
  1, 1, 1, 0, 1, 1,
  0, 1, 1, 0, 1, 0,
  0, 0, 0, 0, 1, 0,
  1, 0, 0, 1, 1, 0,
  1, 0, 1, 1, 1, 1,
  0, 0, 1, 0, 1, 1,
]);
const UNIT_BOX_LINE_VERTEX_COUNT = UNIT_BOX_LINE_VERTICES.length / 3;
const ENTITY_BOX_INSTANCE_FLOATS = 10;
const ENTITY_BOX_INITIAL_INSTANCE_CAPACITY = 64;
const ENTITY_BOX_MAX_INSTANCE_CAPACITY = 2048;
const ENTITY_MODEL_VERTEX_COUNT = 36;
const ENTITY_MODEL_VERTEX_COMPONENTS = 7;
const ENTITY_MODEL_CUBOID_FLOATS = ENTITY_MODEL_VERTEX_COUNT * ENTITY_MODEL_VERTEX_COMPONENTS;
const ENTITY_MODEL_INITIAL_PART_CAPACITY = 32;
const DEFAULT_ENTITY_BOX_COLOR = Object.freeze([1, 1, 1, 0.9]);
const DEFAULT_ITEM_ENTITY_AABB = Object.freeze({
  min: Object.freeze([-0.18, 0, -0.18]),
  max: Object.freeze([0.18, 0.36, 0.18]),
});
const SECTION_VOLUME = CHUNK_SIZE * CHUNK_SECTION_SIZE * CHUNK_SIZE;
const VERTICAL_MESH_SLICE_SIZE = CHUNK_SIZE * CHUNK_SIZE;
const OCCLUSION_FACE_EAST = 1 << 0;
const OCCLUSION_FACE_WEST = 1 << 1;
const OCCLUSION_FACE_UP = 1 << 2;
const OCCLUSION_FACE_DOWN = 1 << 3;
const OCCLUSION_FACE_SOUTH = 1 << 4;
const OCCLUSION_FACE_NORTH = 1 << 5;
const OCCLUSION_ALL_FACES =
  OCCLUSION_FACE_EAST |
  OCCLUSION_FACE_WEST |
  OCCLUSION_FACE_UP |
  OCCLUSION_FACE_DOWN |
  OCCLUSION_FACE_SOUTH |
  OCCLUSION_FACE_NORTH;
const OCCLUSION_FACE_BITS = Object.freeze([
  OCCLUSION_FACE_EAST,
  OCCLUSION_FACE_WEST,
  OCCLUSION_FACE_UP,
  OCCLUSION_FACE_DOWN,
  OCCLUSION_FACE_SOUTH,
  OCCLUSION_FACE_NORTH,
]);
const OCCLUSION_FACE_STEPS = Object.freeze([
  Object.freeze({ bit: OCCLUSION_FACE_EAST, opposite: OCCLUSION_FACE_WEST, dx: 1, dy: 0, dz: 0 }),
  Object.freeze({ bit: OCCLUSION_FACE_WEST, opposite: OCCLUSION_FACE_EAST, dx: -1, dy: 0, dz: 0 }),
  Object.freeze({ bit: OCCLUSION_FACE_UP, opposite: OCCLUSION_FACE_DOWN, dx: 0, dy: 1, dz: 0 }),
  Object.freeze({ bit: OCCLUSION_FACE_DOWN, opposite: OCCLUSION_FACE_UP, dx: 0, dy: -1, dz: 0 }),
  Object.freeze({ bit: OCCLUSION_FACE_SOUTH, opposite: OCCLUSION_FACE_NORTH, dx: 0, dy: 0, dz: 1 }),
  Object.freeze({ bit: OCCLUSION_FACE_NORTH, opposite: OCCLUSION_FACE_SOUTH, dx: 0, dy: 0, dz: -1 }),
]);
const EMPTY_SECTION_OCCLUSION_CONNECTIVITY = Object.freeze({
  faceMask: OCCLUSION_ALL_FACES,
  rows: Object.freeze([
    OCCLUSION_ALL_FACES,
    OCCLUSION_ALL_FACES,
    OCCLUSION_ALL_FACES,
    OCCLUSION_ALL_FACES,
    OCCLUSION_ALL_FACES,
    OCCLUSION_ALL_FACES,
  ]),
});
export const WEBGL_CONTEXT_ATTRIBUTES = Object.freeze({
  alpha: false,
  antialias: false,
  depth: true,
  stencil: false,
  preserveDrawingBuffer: false,
  powerPreference: "high-performance",
});
export const WEBGL_CONTEXT_ATTRIBUTE_NOTES = Object.freeze({
  alpha: "false: terrain rendering clears an opaque framebuffer and avoids unused alpha compositing.",
  antialias: "false: avoids implicit default-framebuffer MSAA; pixel ratio and graphics presets control cost instead.",
  depth: "true: terrain, entities, clouds, selection, and break overlays use depth testing.",
  stencil: "false: no current render path uses stencil operations, so no stencil attachment is requested.",
  preserveDrawingBuffer: "false: normal presentation can discard the default framebuffer; screenshots use an explicit user action.",
  powerPreference: "high-performance: prefer a GPU profile suitable for continuous terrain rendering when the browser honors it.",
});
export const WEBGL_CAPABILITY_NOTES = Object.freeze({
  webgl2: "Preferred when available; WebGL 1 remains the deliberate fallback context.",
  vertexArrayObjects: "Used for stable terrain and dynamic line/cloud draw layouts when WebGL 2 native VAOs or the WebGL 1 OES_vertex_array_object extension is available.",
  immutableTextureStorage: "Used for the generated atlas on WebGL 2 via texStorage2D plus texSubImage2D; WebGL 1 uses texImage2D.",
  instancing: "Used on the WebGL 2 path for repeated entity AABB line boxes; terrain meshing remains the baseline non-instanced path.",
  uniformBufferObjects: "Feature-detected for future shared camera/material uniform paths; current shaders keep WebGL 1-compatible uniforms.",
  samplerObjects: "Feature-detected for future texture-state separation; current atlas path keeps sampler state on the texture for WebGL 1 fallback.",
  textureArrays: "Feature-detected for future array-texture atlas experiments; current terrain atlas remains a WebGL 1-compatible 2D texture.",
  framebufferInvalidation: "Feature-detected for future explicit render-target paths; default-framebuffer rendering keeps it unused.",
  syncObjects: "Feature-detected for optional asynchronous GPU coordination only; gameplay paths must not wait on sync objects.",
  queryObjects: "Feature-detected for optional asynchronous profiling only; gameplay paths must not synchronously poll query results.",
  timerQueries: "Feature-detected for optional profiling only; gameplay does not depend on GPU query availability.",
});
export const WEBGL_HOT_PATH_REVIEW_CHECKLIST = Object.freeze({
  blockingReadbacks: Object.freeze([
    "readPixels",
    "getBufferSubData",
  ]),
  broadDriverQueries: Object.freeze([
    "getParameter",
    "getError",
    "getQueryParameter",
  ]),
  synchronizationWaits: Object.freeze([
    "clientWaitSync",
    "finish",
  ]),
  initializationOnlyChecks: Object.freeze([
    "getProgramParameter",
    "getProgramInfoLog",
    "getShaderParameter",
    "getShaderInfoLog",
  ]),
  initializationOnlyResourceCreation: Object.freeze([
    "createProgram",
    "createShader",
    "createTexture",
    "texStorage2D",
    "texImage2D",
    "texSubImage2D",
  ]),
  allowedHotPathResourceCreation: Object.freeze([
    "createBuffer/deleteBuffer inside budgeted mesh upload and section disposal",
    "createVertexArray/deleteVertexArray during renderer initialization, context restore, budgeted mesh upload, and section disposal when supported",
    "bufferData inside budgeted mesh upload and dynamic selection/cloud buffers",
  ]),
  asynchronousProfilingOnly: Object.freeze([
    "GPU timer query result polling only after availability is known and never for gameplay correctness",
    "sync object polling only with nonblocking checks and never in the render critical path",
  ]),
  explicitActionReadbacks: Object.freeze([
    "canvas.toBlob/toDataURL in the screenshot command",
  ]),
});
const FACES = [
  {
    id: FACE_EAST,
    normal: [1, 0, 0],
    shade: 0.76,
    corners: [
      [1, 0, 0, 0, 1],
      [1, 1, 0, 0, 0],
      [1, 1, 1, 1, 0],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 1, 0],
      [1, 0, 1, 1, 1],
    ],
  },
  {
    id: FACE_WEST,
    normal: [-1, 0, 0],
    shade: 0.7,
    corners: [
      [0, 0, 1, 0, 1],
      [0, 1, 1, 0, 0],
      [0, 1, 0, 1, 0],
      [0, 0, 1, 0, 1],
      [0, 1, 0, 1, 0],
      [0, 0, 0, 1, 1],
    ],
  },
  {
    id: FACE_UP,
    normal: [0, 1, 0],
    shade: 1,
    corners: [
      [0, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 0, 1, 0],
      [0, 1, 1, 0, 1],
      [1, 1, 0, 1, 0],
      [0, 1, 0, 0, 0],
    ],
  },
  {
    id: FACE_DOWN,
    normal: [0, -1, 0],
    shade: 0.46,
    corners: [
      [0, 0, 0, 0, 1],
      [1, 0, 0, 1, 1],
      [1, 0, 1, 1, 0],
      [0, 0, 0, 0, 1],
      [1, 0, 1, 1, 0],
      [0, 0, 1, 0, 0],
    ],
  },
  {
    id: FACE_SOUTH,
    normal: [0, 0, 1],
    shade: 0.82,
    corners: [
      [1, 0, 1, 0, 1],
      [1, 1, 1, 0, 0],
      [0, 1, 1, 1, 0],
      [1, 0, 1, 0, 1],
      [0, 1, 1, 1, 0],
      [0, 0, 1, 1, 1],
    ],
  },
  {
    id: FACE_NORTH,
    normal: [0, 0, -1],
    shade: 0.64,
    corners: [
      [0, 0, 0, 0, 1],
      [0, 1, 0, 0, 0],
      [1, 1, 0, 1, 0],
      [0, 0, 0, 0, 1],
      [1, 1, 0, 1, 0],
      [1, 0, 0, 1, 1],
    ],
  },
];

export class Renderer {
  constructor(canvas, {
    WorkerClass = globalThis.Worker,
    meshWorkerUrl = new URL("./chunkMeshingWorker.js", import.meta.url),
    onWorkerError = null,
    meshWorkerCount = 1,
    hardwareConcurrency = defaultHardwareConcurrency(),
  } = {}) {
    this.canvas = canvas;
    this.contextAttributes = WEBGL_CONTEXT_ATTRIBUTES;
    const context = createRendererWebGlContext(canvas, this.contextAttributes);
    this.gl = context.gl;
    this.contextType = context.type;
    this.webglContextFallbackUsed = context.fallbackUsed;

    if (!this.gl) {
      throw new Error("WebGL is not available in this browser. Tried webgl2, webgl, and experimental-webgl.");
    }
    this.webglCapabilities = detectWebGlCapabilities(this.gl, {
      contextType: this.contextType,
    });
    this.webglCapabilityStats = createWebGlCapabilityStats(
      this.webglCapabilities,
      this.webglContextFallbackUsed,
    );

    this.projection = createMat4();
    this.view = createMat4();
    this.viewProjection = createMat4();
    this.cameraDirection = new Float32Array(3);
    this.cameraTarget = new Float32Array(3);
    this.cameraUp = new Float32Array(3);
    this.cameraUp[1] = 1;
    this.skyColor = new Float32Array(3);
    this.fogColor = new Float32Array(3);
    this.canvasSizeInput = {
      cssWidth: 0,
      cssHeight: 0,
      devicePixelRatio: 1,
      pixelRatioCap: 2,
    };
    this.canvasBackingSize = {
      cssWidth: 0,
      cssHeight: 0,
      backingWidth: 1,
      backingHeight: 1,
      pixelRatio: 1,
      pixelRatioCap: 2,
      canvasPixels: 1,
    };
    this.renderDistanceScope = {
      chunks: [],
      chunkCount: 0,
      sectionCount: 0,
      scopeSignature: createChunkScopeSignature(),
      scopeHash: 0,
      world: null,
      playerChunkX: null,
      playerChunkZ: null,
      renderDistance: null,
      chunkScopeGeneration: -1,
      visibilityKey: "",
      cacheHit: false,
      scannedChunks: 0,
    };
    this.visibleChunks = [];
    this.meshableChunks = [];
    this.preloadMeshableChunks = [];
    this.selectedMeshChunks = [];
    this.selectedMeshPriorities = [];
    this.selectedPreloadMeshChunks = [];
    this.selectedPreloadMeshPriorities = [];
    this.transparentChunks = [];
    this.visibleChunkSections = new Map();
    this.sectionVisibilityStats = createSectionVisibilityStats();
    this.renderScopeCacheHits = 0;
    this.renderScopeCacheMisses = 0;
    this.sectionOcclusionScratch = createSectionOcclusionScratch();
    this.visibleSectionYsPool = [];
    this.visibleSectionYsPoolLength = 0;
    this.chunkSortPosition = null;
    this.chunkSortDirection = null;
    this.chunkSortPriorityContext = null;
    this.compareTransparentChunkDistance = (a, b) => (
      compareTransparentTerrainChunks(a, b, this.chunkSortPosition)
    );
    this.opaqueTerrainBatchOptions = {
      chunks: null,
      visibleChunkSections: null,
      beforeDraw: null,
      pass: "opaque",
      blend: false,
    };
    this.transparentTerrainBatchOptions = {
      chunks: null,
      visibleChunkSections: null,
      beforeDraw: null,
      pass: "transparent",
      blend: true,
    };
    this.renderOptions = {
      meshBuildBudget: CHUNK_MESHES_PER_FRAME,
      meshUploadSectionBudget: CHUNK_MESHES_PER_FRAME,
      meshUploadByteBudget: CHUNK_MESHES_PER_FRAME * DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION,
      renderDistance: RENDER_DISTANCE,
      pixelRatioCap: 2,
      clouds: true,
      weather: true,
      fog: true,
      particles: false,
      breakOverlay: null,
      fancyLeaves: true,
      smoothLighting: true,
      sectionOcclusion: false,
      sectionOcclusionRequested: false,
      sectionOcclusionDecisionReason: "disabled-setting",
      occlusionRequested: 0,
      occlusionActive: 0,
      occlusionDecisionReason: "disabled-setting",
      occlusionDecisionReasonCode: 0,
      occlusionSampleMode: "off",
      collectDiagnostics: false,
      sampleMeshLightHandoffDiagnostics: false,
      freshLightHandoffDiagnostics: false,
      forceLightHandoffDiagnostics: false,
      startupWatchChunk: null,
      preloadMeshCandidates: [],
      allowPreloadMeshBuild: true,
      allowPreloadMeshUpload: false,
      preloadMeshBuildPausedReason: "none",
      preloadUploadBoundaryRadiusChunks: 0,
      stationaryPreloadUpload: false,
      preloadUploadPressureThrottle: false,
      requiredBacklog: 0,
    };
    this.meshUploadBudgetRequest = {
      maxSections: CHUNK_MESHES_PER_FRAME,
      maxBytes: CHUNK_MESHES_PER_FRAME * DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION,
    };
    this.meshUploadBudget = {
      maxSections: CHUNK_MESHES_PER_FRAME,
      maxBytes: CHUNK_MESHES_PER_FRAME * DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION,
    };
    this.meshUploadStats = {
      sections: 0,
      bytes: 0,
      largestBytes: 0,
      timeMs: 0,
      deferredSections: 0,
      deferredBytes: 0,
      budgetLimited: 0,
      interactiveSections: 0,
      repairSections: 0,
      requiredVisibleSections: 0,
      backgroundSections: 0,
      preloadSections: 0,
      preloadRequiredVisibleSections: 0,
      preloadUploadDeferredSections: 0,
      drawableTransitions: 0,
      drawableTransitionFrame: -1,
      prioritySlotReserved: 0,
    };
    this.meshUploadResult = {
      sectionYs: [],
      sections: [],
      complete: true,
      provisional: false,
    };
    this.meshUploadSelectionBudget = {
      remainingSections: 0,
      remainingBytes: 0,
    };
    this.entityRenderOptions = {
      activeCenter: null,
      entitySimulationDistance: RENDER_DISTANCE,
      terrainRenderChunkKeys: null,
      renderedCount: 0,
      entitiesSkippedTerrainNotDrawable: 0,
      entitiesSkippedPreloadChunk: 0,
      entitiesSkippedRetainedChunk: 0,
    };
    this.entityRenderChunkKeys = new Set();
    this.drawEntityForRender = (renderState) => {
      this.entityRenderOptions.renderedCount += 1;
      if (renderState?.type === "item") {
        this.drawItemEntityIcon(renderState);
        return;
      }
      if (
        Array.isArray(renderState?.modelParts) &&
        renderState.modelParts.length > 0 &&
        this.drawEntityModel(renderState)
      ) {
        return;
      }
      if (!this.queueInstancedEntity(renderState)) this.drawEntity(renderState);
    };
    this.selectionLineVertices = new Float32Array(12 * 2 * 3);
    this.entityLineVertices = new Float32Array(12 * 2 * 3);
    this.entitySolidVertices = new Float32Array(
      ENTITY_MODEL_INITIAL_PART_CAPACITY * ENTITY_MODEL_CUBOID_FLOATS,
    );
    this.entitySolidUploadViews = [];
    this.itemEntityIconVertices = new Float32Array(ITEM_ENTITY_ICON_FLOATS);
    this.itemEntityIconDrawBuffer = null;
    this.itemEntityIconBufferBytes = 0;
    this.itemEntityTerrainUniforms = null;
    this.entityRenderCamera = null;
    this.breakOverlayLineVertices = new Float32Array(10 * 2 * 3);
    this.breakOverlayLineViews = [];
    for (let lineCount = 1; lineCount <= 10; lineCount += 1) {
      this.breakOverlayLineViews.push(this.breakOverlayLineVertices.subarray(0, lineCount * 2 * 3));
    }
    this.entityInstanceData = new Float32Array(
      ENTITY_BOX_INITIAL_INSTANCE_CAPACITY * ENTITY_BOX_INSTANCE_FLOATS,
    );
    this.entityInstanceCount = 0;
    this.renderedChunks = new Set();
    this.initializeProgramResources();
    // Atlas construction is an initialization-time upload. Gameplay paths bind
    // this atlas rather than rebuilding or uploading texture data.
    this.initializeTextureAtlasResource();
    this.currentProgram = null;
    this.currentTexture2D = null;
    this.currentBlendEnabled = false;
    this.currentDepthMask = true;
    this.initializeDynamicBuffers();
    this.cloudVertices = new Float32Array(CLOUD_VERTEX_COUNT * 3);
    this.skyObjectVertices = new Float32Array(SKY_OBJECT_TRIANGLE_VERTICES * 3);
    this.skyObjectRanges = createSkyObjectRanges();
    this.skyObjectUploadViews = [];
    this.precipitationVertices = new Float32Array(PRECIPITATION_MAX_VERTICES * 3);
    this.precipitationRanges = createPrecipitationRanges();
    this.precipitationUploadViews = [];
    this.precipitationColumnModes = new Uint8Array(PRECIPITATION_COLUMNS);
    this.weatherStateScratch = {};
    this.frustumPlanes = Array.from({ length: 6 }, () => new Float32Array(4));
    this.gpuTerrainBufferBytes = 0;
    this.gpuTerrainBufferCount = 0;
    this.gpuTerrainBufferReleasedBytes = 0;
    this.gpuTerrainBufferReleasedBytesTotal = 0;
    this.gpuTerrainBufferReleaseQueuedBytes = 0;
    this.gpuTerrainBufferReleaseQueuedBytesTotal = 0;
    this.gpuTerrainBufferReleaseQueuedChunks = 0;
    this.gpuTerrainBufferReleaseQueuedChunksTotal = 0;
    for (const suffix of Object.values(GPU_TERRAIN_RELEASE_CAUSE_SUFFIX)) {
      this[`gpuTerrainBufferRelease${suffix}Bytes`] = 0;
      this[`gpuTerrainBufferRelease${suffix}BytesTotal`] = 0;
      this[`gpuTerrainBufferRelease${suffix}Chunks`] = 0;
      this[`gpuTerrainBufferRelease${suffix}ChunksTotal`] = 0;
    }
    this.gpuFramebufferBytes = 0;
    this.gpuFramebufferCount = 0;
    this.gpuRenderTargetBytes = 0;
    this.gpuRenderTargetCount = 1;
    this.webglContextLost = false;
    this.webglContextLossCount = 0;
    this.webglContextRestoreAttempts = 0;
    this.webglContextRestoreCount = 0;
    this.webglContextRestoreFailures = 0;
    this.webglContextLostAt = 0;
    this.webglContextRestoreTimeMs = 0;
    this.webglContextLastRestorePrograms = 0;
    this.webglContextLastRestoreDynamicBuffers = 0;
    this.webglContextLastRestoreTextures = 0;
    this.webglContextLastRestoreAtlases = 0;
    this.webglContextLastRestoreTerrainBuffers = 0;
    this.webglContextLastRestoreTerrainBytes = 0;
    this.webglContextLastRestoreVaos = 0;
    this.webglContextLastRestoreRenderTargets = 0;
    this.installContextLossHandlers();
    this.MeshWorkerClass = WorkerClass;
    this.meshWorkerUrl = meshWorkerUrl;
    this.meshWorker = null;
    this.meshWorkers = [];
    this.meshWorkerAvailable = false;
    this.meshJobs = new Map();
    this.completedMeshJobs = [];
    this.preloadMeshResults = new Map();
    this.meshUploadCompletedScratch = [];
    this.meshUploadDeferred = [];
    this.renderFrameIndex = 0;
    this.nextMeshJobId = 1;
    this.onWorkerError = onWorkerError;
    this.workerHardwareConcurrency = normalizeHardwareConcurrency(hardwareConcurrency);
    this.maxMeshWorkers = normalizeWorkerCount(meshWorkerCount, this.workerHardwareConcurrency);
    this.meshWorkerStats = {
      queued: 0,
      inFlight: 0,
      uploadQueue: 0,
      workerCount: 0,
      busyWorkers: 0,
      maxWorkers: this.maxMeshWorkers,
      hardwareConcurrency: this.workerHardwareConcurrency,
      staleResults: 0,
      staleRequeueNeeded: 0,
      staleCurrentJobResults: 0,
      staleOlderJobResults: 0,
      failures: 0,
      creationFailures: 0,
      unavailableAttempts: 0,
      fallbackRuns: 0,
      requiredVisibleFallbackRuns: 0,
      requiredVisibleFallbackSections: 0,
      recoveryAttempts: 0,
      recoverySuccesses: 0,
      workerExecutionTimeMs: 0,
      largestWorkerExecutionTimeMs: 0,
      copiedBytes: 0,
      transferredBytes: 0,
      returnedBytes: 0,
      clonedBytes: 0,
      discardedStaleBytes: 0,
      cacheEntries: 0,
      cacheLimit: 0,
      cachePressure: 0,
      cacheEvictions: 0,
      shutdownReleases: 0,
    };
    this.meshWorkerRecoveryCooldownFrame = 0;
    this.meshRetryCooldownFrames = new Map();
    this.requiredVisibleMeshFallbacksThisFrame = 0;
    this.preloadMeshLateHits = 0;
    this.preloadMeshCancellations = 0;
    this.preloadMeshDemotions = 0;
    this.preloadMeshUploaded = 0;
    this.setMeshWorkerCount(this.maxMeshWorkers);
    this.lastMeshBuilds = 0;
    this.lastDrawableTransitionFrame = -1;
    this.meshUploadBytesThisWindow = 0;
    this.meshUploadWindowStart = currentTimeSeconds();
    this.meshUploadBytesPerSecond = 0;
    this.lastLightHandoffDiagnostics = createLightHandoffDiagnosticStats();
    this.lastLightHandoffDiagnosticsFrame = -1;
    this.lastLightHandoffDiagnosticsSampleMs = 0;
    this.lastLightHandoffDiagnosticsSkippedFrames = 0;
    this.lastStats = {
      renderDistanceChunks: 0,
      renderDistanceScopeHash: 0,
      renderDistanceScopePlayerChunkX: 0,
      renderDistanceScopePlayerChunkZ: 0,
      renderDistanceScopeChunkRadius: 0,
      renderDistanceSections: 0,
      renderDistanceAllocatedSections: 0,
      renderDistanceEmptySections: 0,
      renderDistanceRenderableSections: 0,
      renderableSectionCacheHits: 0,
      renderableSectionCacheRefreshes: 0,
      renderableSectionCacheDirtyRefreshes: 0,
      renderableSectionCacheSkippedEmptyChunks: 0,
      renderableEmptyChunkSkips: 0,
      renderableSectionMaskTests: 0,
      renderableSectionScansAvoided: 0,
      allocatedSectionScansAvoided: 0,
      preloadTraversalSkips: 0,
      retainedTraversalSkips: 0,
      nonHardScopeTraversalAttempts: 0,
      preloadVisibleTraversalAttempts: 0,
      retainedVisibleTraversalAttempts: 0,
      nonHardVisibleTraversalAttempts: 0,
      nonHardVisibleTraversalWarning: 0,
      retainedChunks: 0,
      visibleChunks: 0,
      visibleSections: 0,
      skippedEmptySections: 0,
      skippedUnallocatedSections: 0,
      drawnChunks: 0,
      drawnSections: 0,
      startupWatchChunkDrawn: 0,
      startupWatchChunkDrawableSections: 0,
      culledChunks: 0,
      culledSections: 0,
      occlusionRequested: 0,
      sectionOcclusionRequested: 0,
      occlusionActive: 0,
      sectionOcclusionActive: 0,
      occlusionDecisionReason: "disabled-setting",
      occlusionDecisionReasonCode: 0,
      sectionOcclusionDecisionReason: "disabled-setting",
      occlusionSampleMode: "off",
      occlusionSampleFrame: 0,
      occlusionMeasuringFrame: 0,
      occlusionNormalActiveFrame: 0,
      occlusionCullingEnabled: false,
      occlusionCulledChunks: 0,
      occlusionCulledSections: 0,
      occlusionVisitedSections: 0,
      occlusionDrawableSections: 0,
      meshQueue: 0,
      meshLightDirtyBlockedChunks: 0,
      meshLightDirtyBlockedSections: 0,
      meshLightPropagationPendingChunks: 0,
      meshLightPropagationPendingSections: 0,
      meshLightSettledSections: 0,
      meshLightDirtySkippedSections: 0,
      meshLightDiagnosticsFrame: -1,
      meshLightDiagnosticsSampleMs: 0,
      meshLightDiagnosticsCached: 0,
      meshLightDiagnosticsFresh: 0,
      meshLightDiagnosticsSkippedFrames: 0,
      lightHandoffChunksConsidered: 0,
      lightHandoffChunksSkippedClean: 0,
      lightHandoffSectionsScanned: 0,
      lightHandoffDiagnosticSamples: 0,
      meshWorkerSaturated: 0,
      meshRepairQueued: 0,
      meshInteractiveRepairQueued: 0,
      meshVisibleRepairQueued: 0,
      meshRequiredVisibleQueued: 0,
      meshBackgroundQueued: 0,
      meshPreloadQueued: 0,
      meshPreloadDataReady: 0,
      meshRepairBuilds: 0,
      meshRequiredVisibleBuilds: 0,
      meshBackgroundBuilds: 0,
      meshPreloadBuilds: 0,
      meshPreloadMeshReady: 0,
      meshPreloadUploadDeferred: 0,
      meshPreloadUploaded: 0,
      meshPreloadLateHits: 0,
      meshPreloadCancellations: 0,
      meshPreloadDemotions: 0,
      renderSortItems: 0,
      renderSortTimeMs: 0,
      transparentSortItems: 0,
      transparentSortTimeMs: 0,
      meshPriorityItems: 0,
      meshPrioritySelected: 0,
      meshPriorityTimeMs: 0,
      meshUploadQueue: 0,
      meshUploadRepairQueue: 0,
      meshUploadInteractiveQueue: 0,
      meshUploadImmediateFovQueue: 0,
      meshUploadRequiredVisibleQueue: 0,
      meshUploadBackgroundQueue: 0,
      meshUploadPreloadQueue: 0,
      meshBuiltButNotUploaded: 0,
      requiredUploadQueued: 0,
      immediateFovUploadQueued: 0,
      meshUploadQueuedBytes: 0,
      meshUploadRepairQueuedBytes: 0,
      meshUploadInteractiveQueuedBytes: 0,
      meshUploadImmediateFovQueuedBytes: 0,
      meshUploadRequiredVisibleQueuedBytes: 0,
      meshUploadBackgroundQueuedBytes: 0,
      meshUploadPreloadQueuedBytes: 0,
      meshUploadBudgetLimited: 0,
      meshUploadBudgetDeferredSections: 0,
      meshUploadBudgetDeferredBytes: 0,
      meshUploadSections: 0,
      meshUploadInteractiveSections: 0,
      meshUploadImmediateFovSections: 0,
      meshUploadRepairSections: 0,
      meshUploadRequiredVisibleSections: 0,
      meshUploadBackgroundSections: 0,
      meshUploadPreloadSections: 0,
      meshUploadPreloadRequiredVisibleSections: 0,
      drawableTransitionFrame: -1,
      drawableTransitions: 0,
      meshUploadPrioritySlotReserved: 0,
      meshUploadBytes: 0,
      meshUploadBytesPerSecond: 0,
      meshUploadLargestBytes: 0,
      meshUploadTimeMs: 0,
      renderScopeTimeMs: 0,
      frustumTimeMs: 0,
      occlusionTimeMs: 0,
      renderScopeCacheHit: 0,
      renderScopeCacheHits: 0,
      renderScopeCacheMisses: 0,
      renderScopeScannedChunks: 0,
      submissionTimeMs: 0,
      renderSubmissionTimeMs: 0,
      meshPrepTimeMs: 0,
      meshBuilds: 0,
      meshWorkerCount: 0,
      meshWorkerBusyWorkers: 0,
      meshWorkerMaxWorkers: this.maxMeshWorkers,
      meshWorkerHardwareConcurrency: this.workerHardwareConcurrency,
      meshWorkerCacheEntries: 0,
      meshWorkerCacheLimit: 0,
      meshWorkerCachePressure: 0,
      meshWorkerCacheEvictions: 0,
      meshWorkerShutdownReleases: 0,
      meshWorkerExecutionTimeMs: 0,
      meshWorkerLargestExecutionTimeMs: 0,
      meshWorkerCopiedBytes: 0,
      meshStaleRequeueNeeded: 0,
      meshWorkerStaleCurrentJobResults: 0,
      meshWorkerStaleOlderJobResults: 0,
      meshWorkerBlockedReason: "none",
      meshWorkerBlockedReasonCode: 0,
      meshPreloadBuildPaused: 0,
      meshPreloadBuildPausedReason: "none",
      meshPreloadBuildPausedReasonCode: 0,
      gpuTerrainBufferBytes: 0,
      gpuTerrainBufferCount: 0,
      gpuTerrainBufferHardBytes: 0,
      gpuTerrainBufferPreloadBytes: 0,
      gpuTerrainBufferRetainedBytes: 0,
      gpuTerrainBufferInactiveBytes: 0,
      gpuTerrainBufferUnknownBytes: 0,
      gpuTerrainBufferReleasedBytes: 0,
      gpuTerrainBufferReleasedBytesTotal: 0,
      gpuTerrainBufferReleaseQueuedBytes: 0,
      gpuTerrainBufferReleaseQueuedBytesTotal: 0,
      gpuTerrainBufferReleaseQueuedChunks: 0,
      gpuTerrainBufferReleaseQueuedChunksTotal: 0,
      gpuTerrainBufferReleaseDemotionBytes: 0,
      gpuTerrainBufferReleaseDemotionBytesTotal: 0,
      gpuTerrainBufferReleaseDemotionChunks: 0,
      gpuTerrainBufferReleaseDemotionChunksTotal: 0,
      gpuTerrainBufferReleaseRetainedEvictionBytes: 0,
      gpuTerrainBufferReleaseRetainedEvictionBytesTotal: 0,
      gpuTerrainBufferReleaseRetainedEvictionChunks: 0,
      gpuTerrainBufferReleaseRetainedEvictionChunksTotal: 0,
      gpuTerrainBufferReleaseHardUnloadBytes: 0,
      gpuTerrainBufferReleaseHardUnloadBytesTotal: 0,
      gpuTerrainBufferReleaseHardUnloadChunks: 0,
      gpuTerrainBufferReleaseHardUnloadChunksTotal: 0,
      gpuTerrainBufferReleaseWorldCloseBytes: 0,
      gpuTerrainBufferReleaseWorldCloseBytesTotal: 0,
      gpuTerrainBufferReleaseWorldCloseChunks: 0,
      gpuTerrainBufferReleaseWorldCloseChunksTotal: 0,
      gpuTerrainBufferReleaseStaleMeshResultBytes: 0,
      gpuTerrainBufferReleaseStaleMeshResultBytesTotal: 0,
      gpuTerrainBufferReleaseStaleMeshResultChunks: 0,
      gpuTerrainBufferReleaseStaleMeshResultChunksTotal: 0,
      gpuTerrainBufferReleaseContextLossBytes: 0,
      gpuTerrainBufferReleaseContextLossBytesTotal: 0,
      gpuTerrainBufferReleaseContextLossChunks: 0,
      gpuTerrainBufferReleaseContextLossChunksTotal: 0,
      gpuTerrainBufferReleaseMeshRebuildBytes: 0,
      gpuTerrainBufferReleaseMeshRebuildBytesTotal: 0,
      gpuTerrainBufferReleaseMeshRebuildChunks: 0,
      gpuTerrainBufferReleaseMeshRebuildChunksTotal: 0,
      gpuTerrainBufferReleaseUnknownBytes: 0,
      gpuTerrainBufferReleaseUnknownBytesTotal: 0,
      gpuTerrainBufferReleaseUnknownChunks: 0,
      gpuTerrainBufferReleaseUnknownChunksTotal: 0,
      gpuTerrainBufferOrphanedBytes: 0,
      gpuTerrainBufferOrphanedChunks: 0,
      gpuTerrainBufferStaleBytes: 0,
      gpuTerrainBufferStaleChunks: 0,
      gpuDynamicBufferBytes: 0,
      gpuTextureBytes: this.gpuTextureBytes,
      gpuTextureCount: this.gpuTextureCount,
      atlasCount: this.atlasCount,
      atlasBuildCount: this.atlasBuildCount,
      atlasRebuildCount: this.atlasRebuildCount,
      atlasBuildTimeMs: this.atlasBuildTimeMs,
      textureUploadEvents: this.textureUploadEvents,
      textureUploadBytes: this.textureUploadBytes,
      textureUploadTimeMs: this.textureUploadTimeMs,
      textureUploadLargestBytes: this.textureUploadLargestBytes,
      textureStorageAllocations: this.textureStorageAllocations ?? 0,
      textureImageAllocations: this.textureImageAllocations ?? 0,
      textureSubImageUploads: this.textureSubImageUploads ?? 0,
      gpuFramebufferBytes: 0,
      gpuFramebufferCount: 0,
      gpuRenderTargetBytes: 0,
      gpuRenderTargetCount: this.gpuRenderTargetCount,
      gpuTotalBytes: this.gpuTextureBytes,
      shaderProgramSwitches: 0,
      textureSwitches: 0,
      blendStateChanges: 0,
      depthMaskChanges: 0,
      materialBatchCount: 0,
      webglContextLossCount: 0,
      webglContextRestoreAttempts: 0,
      webglContextRestoreCount: 0,
      webglContextRestoreFailures: 0,
      webglContextRestoreTimeMs: 0,
      webglContextLost: false,
      webglContextLastRestorePrograms: 0,
      webglContextLastRestoreDynamicBuffers: 0,
      webglContextLastRestoreTextures: 0,
      webglContextLastRestoreAtlases: 0,
      webglContextLastRestoreTerrainBuffers: 0,
      webglContextLastRestoreTerrainBytes: 0,
      webglContextLastRestoreVaos: 0,
      webglContextLastRestoreRenderTargets: 0,
      webglUniformUpdates: 0,
      webglUniformUpdateTimeMs: 0,
      contextAlpha: boolToNumber(this.contextAttributes.alpha),
      contextAntialias: boolToNumber(this.contextAttributes.antialias),
      contextDepth: boolToNumber(this.contextAttributes.depth),
      contextStencil: boolToNumber(this.contextAttributes.stencil),
      contextPreserveDrawingBuffer: boolToNumber(this.contextAttributes.preserveDrawingBuffer),
      contextPowerPreference: this.contextAttributes.powerPreference,
      contextPowerPreferenceHighPerformance: boolToNumber(
        this.contextAttributes.powerPreference === "high-performance",
      ),
      ...this.webglCapabilityStats,
      naiveVertices: 0,
      terrainVertices: 0,
      terrainNaiveVertices: 0,
      vertices: 0,
      drawCalls: 0,
      terrainDrawCalls: 0,
      terrainOpaqueDrawCalls: 0,
      terrainTransparentDrawCalls: 0,
      terrainOpaqueVertices: 0,
      terrainTransparentVertices: 0,
      terrainOpaqueNaiveVertices: 0,
      terrainTransparentNaiveVertices: 0,
      terrainOpaqueTimeMs: 0,
      terrainTransparentTimeMs: 0,
      terrainOpaqueMaterialBatches: 0,
      terrainTransparentMaterialBatches: 0,
      terrainOpaqueShaderProgramSwitches: 0,
      terrainTransparentShaderProgramSwitches: 0,
      terrainOpaqueTextureSwitches: 0,
      terrainTransparentTextureSwitches: 0,
      terrainOpaqueBlendStateChanges: 0,
      terrainTransparentBlendStateChanges: 0,
      terrainOpaqueDepthMaskChanges: 0,
      terrainTransparentDepthMaskChanges: 0,
      cloudDrawCalls: 0,
      cloudVertices: 0,
      skyObjectDrawCalls: 0,
      skyObjectVertices: 0,
      starVertices: 0,
      weatherEnabled: false,
      weatherActive: false,
      weatherIntensity: 0,
      precipitationDrawCalls: 0,
      precipitationVertices: 0,
      rainVertices: 0,
      snowVertices: 0,
      cloudsEnabled: false,
      fogEnabled: false,
      fancyLeavesEnabled: true,
      smoothLightingEnabled: true,
      particlesEnabled: false,
      entityRenderDistance: RENDER_DISTANCE,
      entitiesRendered: 0,
      entitiesSkippedTerrainNotDrawable: 0,
      entitiesSkippedPreloadChunk: 0,
      entitiesSkippedRetainedChunk: 0,
      entityRenderTimeMs: 0,
      entityInstancedBatches: 0,
      entityInstancedInstances: 0,
      entityInstancedUploadBytes: 0,
      entityInstancedUploadTimeMs: 0,
      entityModelDrawCalls: 0,
      entityModelParts: 0,
      entityModelUploadBytes: 0,
      entityModelUploadTimeMs: 0,
      entityItemIconDrawCalls: 0,
      entityItemIconVertices: 0,
      entityItemIconUploadBytes: 0,
      entityItemIconUploadTimeMs: 0,
      entityFallbackDrawCalls: 0,
      entityFallbackUploadBytes: 0,
      entityFallbackUploadTimeMs: 0,
      pixelRatio: 1,
      pixelRatioCap: 2,
      canvasCssWidth: 0,
      canvasCssHeight: 0,
      canvasBackingWidth: 0,
      canvasBackingHeight: 0,
      canvasPixels: 0,
      occlusionCullingEnabled: false,
      occlusionCulledChunks: 0,
      occlusionCulledSections: 0,
      occlusionVisitedSections: 0,
      occlusionDrawableSections: 0,
      meshWorkerCopiedBytes: 0,
      meshWorkerTransferredBytes: 0,
      meshWorkerReturnedBytes: 0,
      meshWorkerClonedBytes: 0,
      meshWorkerDiscardedStaleBytes: 0,
    };

    this.initializeGlState();
  }

  initializeProgramResources() {
    let programCount = 0;
    this.program = createProgram(this.gl, terrainVertexShader, terrainFragmentShader);
    programCount += 1;
    this.lineProgram = createProgram(this.gl, lineVertexShader, lineFragmentShader);
    programCount += 1;
    this.entityModelProgram = createProgram(this.gl, entityModelVertexShader, entityModelFragmentShader);
    programCount += 1;
    this.instancedBoxProgram = null;
    this.instancedBoxAttribs = {};
    this.instancedBoxUniforms = {};
    this.attribs = {
      position: this.gl.getAttribLocation(this.program, "aPosition"),
      uv: this.gl.getAttribLocation(this.program, "aUv"),
      shade: this.gl.getAttribLocation(this.program, "aShade"),
      tile: this.gl.getAttribLocation(this.program, "aTile"),
      skyLight: this.gl.getAttribLocation(this.program, "aSkyLight"),
      blockLight: this.gl.getAttribLocation(this.program, "aBlockLight"),
    };
    this.uniforms = {
      viewProjection: this.gl.getUniformLocation(this.program, "uViewProjection"),
      atlas: this.gl.getUniformLocation(this.program, "uAtlas"),
      fogColor: this.gl.getUniformLocation(this.program, "uFogColor"),
      fogNear: this.gl.getUniformLocation(this.program, "uFogNear"),
      fogFar: this.gl.getUniformLocation(this.program, "uFogFar"),
      skyBrightness: this.gl.getUniformLocation(this.program, "uSkyBrightness"),
      ambientBrightness: this.gl.getUniformLocation(this.program, "uAmbientBrightness"),
    };
    this.lineAttribs = {
      position: this.gl.getAttribLocation(this.lineProgram, "aPosition"),
    };
    this.lineUniforms = {
      viewProjection: this.gl.getUniformLocation(this.lineProgram, "uViewProjection"),
      color: this.gl.getUniformLocation(this.lineProgram, "uColor"),
    };
    this.entityModelAttribs = {
      position: this.gl.getAttribLocation(this.entityModelProgram, "aPosition"),
      color: this.gl.getAttribLocation(this.entityModelProgram, "aColor"),
    };
    this.entityModelUniforms = {
      viewProjection: this.gl.getUniformLocation(this.entityModelProgram, "uViewProjection"),
    };
    if (!this.supportsWebGl2InstancedEntityBoxes()) return programCount;

    this.instancedBoxProgram = createProgram(
      this.gl,
      instancedBoxVertexShader,
      instancedBoxFragmentShader,
    );
    programCount += 1;
    this.instancedBoxAttribs = {
      corner: this.gl.getAttribLocation(this.instancedBoxProgram, "aCorner"),
      instanceMin: this.gl.getAttribLocation(this.instancedBoxProgram, "aInstanceMin"),
      instanceMax: this.gl.getAttribLocation(this.instancedBoxProgram, "aInstanceMax"),
      instanceColor: this.gl.getAttribLocation(this.instancedBoxProgram, "aInstanceColor"),
    };
    this.instancedBoxUniforms = {
      viewProjection: this.gl.getUniformLocation(this.instancedBoxProgram, "uViewProjection"),
    };
    return programCount;
  }

  initializeTextureAtlasResource({ restored = false } = {}) {
    const atlasUpload = createAtlasTexture(this.gl, this.webglCapabilities);
    this.atlas = atlasUpload.texture;
    this.gpuTextureBytes = atlasUpload.bytes;
    this.gpuTextureCount = atlasUpload.textureCount;
    this.atlasCount = atlasUpload.atlasCount;
    if (restored) {
      this.atlasBuildCount = (this.atlasBuildCount ?? 0) + atlasUpload.buildCount;
      this.atlasRebuildCount = (this.atlasRebuildCount ?? 0) + 1;
      this.textureUploadEvents = (this.textureUploadEvents ?? 0) + atlasUpload.uploadEvents;
      this.textureUploadBytes = (this.textureUploadBytes ?? 0) + atlasUpload.uploadBytes;
      this.textureStorageAllocations =
        (this.textureStorageAllocations ?? 0) + atlasUpload.storageAllocations;
      this.textureImageAllocations =
        (this.textureImageAllocations ?? 0) + atlasUpload.imageAllocations;
      this.textureSubImageUploads =
        (this.textureSubImageUploads ?? 0) + atlasUpload.subImageUploads;
    } else {
      this.atlasBuildCount = atlasUpload.buildCount;
      this.atlasRebuildCount = 0;
      this.textureUploadEvents = atlasUpload.uploadEvents;
      this.textureUploadBytes = atlasUpload.uploadBytes;
      this.textureStorageAllocations = atlasUpload.storageAllocations;
      this.textureImageAllocations = atlasUpload.imageAllocations;
      this.textureSubImageUploads = atlasUpload.subImageUploads;
    }
    this.atlasBuildTimeMs = atlasUpload.buildTimeMs;
    this.textureUploadTimeMs = atlasUpload.uploadTimeMs;
    this.textureUploadLargestBytes = Math.max(
      this.textureUploadLargestBytes ?? 0,
      atlasUpload.uploadBytes,
    );
    if (atlasUpload.immutableStorageUsed) {
      this.webglCapabilityStats.webglImmutableTextureStorageUsed = 1;
    }
    return atlasUpload;
  }

  initializeDynamicBuffers() {
    let bufferCount = 0;
    this.lineBuffer = this.gl.createBuffer();
    bufferCount += 1;
    this.cloudBuffer = this.gl.createBuffer();
    bufferCount += 1;
    this.skyObjectBuffer = this.gl.createBuffer();
    bufferCount += 1;
    this.precipitationBuffer = this.gl.createBuffer();
    bufferCount += 1;
    this.entitySolidBuffer = this.gl.createBuffer();
    bufferCount += 1;
    this.itemEntityIconDrawBuffer = createDrawBuffer(this.gl);
    configureTerrainVertexArrayObject(this, this.itemEntityIconDrawBuffer);
    bufferCount += 1;
    this.lineBufferVao = configureLineVertexArrayObject(this, this.lineBuffer);
    this.cloudBufferVao = configureLineVertexArrayObject(this, this.cloudBuffer);
    this.skyObjectBufferVao = configureLineVertexArrayObject(this, this.skyObjectBuffer);
    this.precipitationBufferVao = configureLineVertexArrayObject(this, this.precipitationBuffer);
    this.entitySolidBufferVao = configureEntityModelVertexArrayObject(this, this.entitySolidBuffer);
    this.lineBufferBytes = 0;
    this.cloudBufferBytes = 0;
    this.skyObjectBufferBytes = 0;
    this.precipitationBufferBytes = 0;
    this.entitySolidBufferBytes = 0;
    this.itemEntityIconBufferBytes = 0;
    bufferCount += this.initializeInstancedEntityResources();
    return bufferCount;
  }

  initializeInstancedEntityResources() {
    this.entityBoxVertexBuffer = null;
    this.entityInstanceBuffer = null;
    this.entityBoxInstancedVao = null;
    this.entityBoxVertexBufferBytes = 0;
    this.entityInstanceBufferBytes = 0;
    this.entityInstanceCount = 0;

    if (!this.canUseInstancedEntityBoxes()) return 0;

    this.entityBoxVertexBuffer = this.gl.createBuffer();
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.entityBoxVertexBuffer);
    this.gl.bufferData(
      this.gl.ARRAY_BUFFER,
      UNIT_BOX_LINE_VERTICES,
      this.gl.STATIC_DRAW ?? this.gl.DYNAMIC_DRAW,
    );
    this.entityBoxVertexBufferBytes = UNIT_BOX_LINE_VERTICES.byteLength;
    this.entityInstanceBuffer = this.gl.createBuffer();
    this.entityBoxInstancedVao = configureInstancedBoxVertexArrayObject(this);
    return 2;
  }

  initializeGlState() {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    this.currentBlendEnabled = false;
    this.currentDepthMask = true;
  }

  installContextLossHandlers() {
    this.canvas.addEventListener?.("webglcontextlost", (event) => {
      this.handleContextLost(event);
    });
    this.canvas.addEventListener?.("webglcontextrestored", () => {
      this.handleContextRestored();
    });
  }

  handleContextLost(event = null) {
    event?.preventDefault?.();
    if (this.webglContextLost) return;

    this.webglContextLost = true;
    this.webglContextLossCount += 1;
    this.webglContextLostAt = currentTimeMs();
    this.releaseGpuResourceHandlesAfterLoss();
    this.refreshGpuStats();
  }

  handleContextRestored() {
    if (!this.webglContextLost) return false;

    const restoreStart = currentTimeMs();
    this.webglContextRestoreAttempts += 1;
    this.webglContextLastRestorePrograms = 0;
    this.webglContextLastRestoreDynamicBuffers = 0;
    this.webglContextLastRestoreTextures = 0;
    this.webglContextLastRestoreAtlases = 0;
    this.webglContextLastRestoreTerrainBuffers = 0;
    this.webglContextLastRestoreTerrainBytes = 0;
    this.webglContextLastRestoreVaos = 0;
    this.webglContextLastRestoreRenderTargets = 0;

    try {
      const restoredContext = createRendererWebGlContext(this.canvas, this.contextAttributes, {
        preferredType: this.contextType || "webgl2",
      });
      if (!restoredContext.gl) {
        throw new Error("WebGL context restore failed: no context is available.");
      }

      this.gl = restoredContext.gl;
      this.contextType = restoredContext.type;
      this.webglContextFallbackUsed = restoredContext.fallbackUsed;
      this.webglCapabilities = detectWebGlCapabilities(this.gl, {
        contextType: this.contextType,
      });
      this.webglCapabilityStats = createWebGlCapabilityStats(
        this.webglCapabilities,
        this.webglContextFallbackUsed,
      );

      this.currentProgram = null;
      this.currentTexture2D = null;
      this.currentBlendEnabled = false;
      this.currentDepthMask = true;

      const vaoCountStart = this.webglCapabilityStats?.webglVertexArrayObjects ?? 0;
      const programCount = this.initializeProgramResources();
      const atlasUpload = this.initializeTextureAtlasResource({ restored: true });
      const dynamicBufferCount = this.initializeDynamicBuffers();
      this.initializeGlState();
      this.gpuRenderTargetCount = 1;
      this.gpuRenderTargetBytes = estimateDefaultRenderTargetBytes({
        canvasPixels: Math.max(0, (this.canvas.width ?? 0) * (this.canvas.height ?? 0)),
      }, this.contextAttributes);
      const terrainBufferCountStart = this.gpuTerrainBufferCount ?? 0;
      const terrainBufferBytesStart = this.gpuTerrainBufferBytes ?? 0;
      this.rebuildTerrainGpuResources();

      this.webglContextLost = false;
      this.webglContextRestoreCount += 1;
      this.webglContextLastRestorePrograms = programCount;
      this.webglContextLastRestoreDynamicBuffers = dynamicBufferCount;
      this.webglContextLastRestoreTextures = atlasUpload?.textureCount ?? 0;
      this.webglContextLastRestoreAtlases = atlasUpload?.atlasCount ?? 0;
      this.webglContextLastRestoreTerrainBuffers = Math.max(
        0,
        (this.gpuTerrainBufferCount ?? 0) - terrainBufferCountStart,
      );
      this.webglContextLastRestoreTerrainBytes = Math.max(
        0,
        (this.gpuTerrainBufferBytes ?? 0) - terrainBufferBytesStart,
      );
      this.webglContextLastRestoreVaos = Math.max(
        0,
        (this.webglCapabilityStats?.webglVertexArrayObjects ?? 0) - vaoCountStart,
      );
      this.webglContextLastRestoreRenderTargets = this.gpuRenderTargetCount ?? 0;
      this.webglContextRestoreTimeMs = currentTimeMs() - restoreStart;
      this.refreshGpuStats();
      return true;
    } catch {
      this.webglContextRestoreFailures += 1;
      this.webglContextLost = true;
      this.webglContextRestoreTimeMs = currentTimeMs() - restoreStart;
      this.releaseGpuResourceHandlesAfterLoss();
      this.refreshGpuStats();
      return false;
    }
  }

  releaseGpuResourceHandlesAfterLoss() {
    const releasedTerrainBytes = Math.max(0, Number(this.gpuTerrainBufferBytes ?? 0) || 0);
    if (releasedTerrainBytes > 0) {
      recordTerrainBufferReleaseQueued(this, releasedTerrainBytes, GPU_TERRAIN_RELEASE_CAUSES.CONTEXT_LOSS);
      recordTerrainBufferRelease(this, releasedTerrainBytes, GPU_TERRAIN_RELEASE_CAUSES.CONTEXT_LOSS);
    }
    this.program = null;
    this.lineProgram = null;
    this.entityModelProgram = null;
    this.instancedBoxProgram = null;
    this.attribs = {};
    this.uniforms = {};
    this.lineAttribs = {};
    this.lineUniforms = {};
    this.entityModelAttribs = {};
    this.entityModelUniforms = {};
    this.instancedBoxAttribs = {};
    this.instancedBoxUniforms = {};
    this.atlas = null;
    this.currentProgram = null;
    this.currentTexture2D = null;
    this.currentBlendEnabled = false;
    this.currentDepthMask = true;
    this.lineBuffer = null;
    this.cloudBuffer = null;
    this.skyObjectBuffer = null;
    this.precipitationBuffer = null;
    this.entitySolidBuffer = null;
    this.itemEntityIconDrawBuffer = null;
    this.entityBoxVertexBuffer = null;
    this.entityInstanceBuffer = null;
    this.lineBufferVao = null;
    this.cloudBufferVao = null;
    this.skyObjectBufferVao = null;
    this.precipitationBufferVao = null;
    this.entitySolidBufferVao = null;
    this.entityBoxInstancedVao = null;
    this.lineBufferBytes = 0;
    this.cloudBufferBytes = 0;
    this.skyObjectBufferBytes = 0;
    this.precipitationBufferBytes = 0;
    this.entitySolidBufferBytes = 0;
    this.itemEntityIconBufferBytes = 0;
    this.entityBoxVertexBufferBytes = 0;
    this.entityInstanceBufferBytes = 0;
    this.entityInstanceCount = 0;
    this.gpuTerrainBufferBytes = 0;
    this.gpuTerrainBufferCount = 0;
    this.gpuTextureBytes = 0;
    this.gpuTextureCount = 0;
    this.gpuFramebufferBytes = 0;
    this.gpuFramebufferCount = 0;
    this.gpuRenderTargetBytes = 0;
    this.gpuRenderTargetCount = 0;
    this.atlasCount = 0;
    resetWebGlCapabilityResourceStats(this.webglCapabilityStats);

    for (const chunk of this.renderedChunks ?? []) {
      releaseChunkRenderStateHandles(chunk.renderState);
    }
  }

  rebuildTerrainGpuResources() {
    this.gpuTerrainBufferBytes = 0;
    this.gpuTerrainBufferCount = 0;

    for (const chunk of this.renderedChunks ?? []) {
      rebuildChunkRenderStateGpuResources(this, chunk.renderState);
    }
  }

  useProgram(program) {
    if (this.currentProgram === program) return;

    this.gl.useProgram(program);
    this.currentProgram = program;
    if (this.lastStats) this.lastStats.shaderProgramSwitches += 1;
  }

  bindTexture2D(texture) {
    if (this.currentTexture2D === texture) return;

    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    this.currentTexture2D = texture;
    if (this.lastStats) this.lastStats.textureSwitches += 1;
  }

  setBlendEnabled(enabled) {
    if (this.currentBlendEnabled === enabled) return;

    if (enabled) {
      this.gl.enable(this.gl.BLEND);
    } else {
      this.gl.disable(this.gl.BLEND);
    }
    this.currentBlendEnabled = enabled;
    incrementStat(this.lastStats, "blendStateChanges");
  }

  setDepthMask(enabled) {
    if (this.currentDepthMask === enabled) return;

    this.gl.depthMask(enabled);
    this.currentDepthMask = enabled;
    incrementStat(this.lastStats, "depthMaskChanges");
  }

  setMeshWorkerCount(maxWorkers) {
    this.maxMeshWorkers = normalizeWorkerCount(maxWorkers, this.workerHardwareConcurrency);
    this.meshWorkerStats.maxWorkers = this.maxMeshWorkers;

    while (this.meshWorkers.length > this.maxMeshWorkers) {
      const entry = this.meshWorkerForRemoval();
      if (!entry) break;
      this.removeMeshWorker(entry, { cancelJobs: true });
    }

    while (this.meshWorkers.length < this.maxMeshWorkers) {
      if (!this.spawnMeshWorker()) break;
    }

    this.updateMeshWorkerAvailability();
    ensureMeshWorkerStats(this);
  }

  spawnMeshWorker() {
    if (!this.MeshWorkerClass) return false;

    const entry = {
      worker: null,
      cacheEntries: 0,
      cacheLimit: MESH_WORKER_SCRATCH_CACHE_LIMIT,
      cacheEvictions: 0,
    };

    try {
      entry.worker = new this.MeshWorkerClass(this.meshWorkerUrl, { type: "module" });
      entry.worker.addEventListener("message", (event) => this.handleMeshWorkerMessage(event.data, entry));
      entry.worker.addEventListener("error", (event) => {
        ensureMeshWorkerStats(this).failures += 1;
        this.removeMeshWorker(entry, { cancelJobs: true });
        this.scheduleMeshWorkerRecovery();
        this.onWorkerError?.(event.error || event.message || event);
      });
      this.meshWorkers.push(entry);
      this.updateMeshWorkerAvailability();
      return true;
    } catch (error) {
      const stats = ensureMeshWorkerStats(this);
      stats.failures += 1;
      stats.creationFailures += 1;
      this.scheduleMeshWorkerRecovery(60);
      this.onWorkerError?.(error);
      return false;
    }
  }

  scheduleMeshWorkerRecovery(delayFrames = 1) {
    const frame = Math.max(0, Math.floor(Number(this.renderFrameIndex ?? 0)));
    const delay = Math.max(1, Math.floor(Number(delayFrames) || 1));
    this.meshWorkerRecoveryCooldownFrame = Math.max(
      this.meshWorkerRecoveryCooldownFrame ?? 0,
      frame + delay,
    );
  }

  recoverMeshWorkers({ force = false } = {}) {
    if (!this.MeshWorkerClass || this.maxMeshWorkers <= 0) return false;
    this.meshWorkers ??= [];
    if (this.meshWorkers.length >= this.maxMeshWorkers) return false;

    const frame = Math.max(0, Math.floor(Number(this.renderFrameIndex ?? 0)));
    if (!force && frame < (this.meshWorkerRecoveryCooldownFrame ?? 0)) return false;

    const stats = ensureMeshWorkerStats(this);
    stats.recoveryAttempts += 1;
    const before = this.meshWorkers.length;
    while (this.meshWorkers.length < this.maxMeshWorkers) {
      if (!this.spawnMeshWorker()) break;
    }
    const created = Math.max(0, this.meshWorkers.length - before);
    if (created > 0) {
      stats.recoverySuccesses += created;
      this.meshWorkerRecoveryCooldownFrame = 0;
      this.updateMeshWorkerAvailability();
      ensureMeshWorkerStats(this);
      return true;
    }

    this.scheduleMeshWorkerRecovery(60);
    this.updateMeshWorkerAvailability();
    ensureMeshWorkerStats(this);
    return false;
  }

  removeMeshWorker(entry, { cancelJobs = false } = {}) {
    if (cancelJobs) {
      for (const [key, job] of this.meshJobs.entries()) {
        if (job.workerEntry !== entry) continue;
        if (job.chunk) job.chunk.meshQueued = false;
        this.meshJobs.delete(key);
      }
    }

    const index = this.meshWorkers.indexOf(entry);
    if (index >= 0) this.meshWorkers.splice(index, 1);
    this.noteMeshWorkerShutdownRelease(entry);
    entry.worker?.terminate?.();
    this.updateMeshWorkerAvailability();
    ensureMeshWorkerStats(this);
  }

  meshWorkerForRemoval() {
    for (let index = this.meshWorkers.length - 1; index >= 0; index -= 1) {
      const entry = this.meshWorkers[index];
      if (!this.isMeshWorkerBusy(entry)) return entry;
    }
    return this.meshWorkers[this.meshWorkers.length - 1] ?? null;
  }

  isMeshWorkerBusy(entry) {
    for (const job of this.meshJobs.values()) {
      if (job.workerEntry === entry) return true;
    }
    return false;
  }

  updateMeshWorkerAvailability() {
    this.meshWorker = this.meshWorkers[0]?.worker ?? null;
    this.meshWorkerAvailable = this.meshWorkers.length > 0;
  }

  noteMeshWorkerShutdownRelease(entry) {
    if (!entry || entry.shutdownReleased) return;
    entry.shutdownReleased = true;
    entry.cacheEntries = 0;
    ensureMeshWorkerStats(this).shutdownReleases += 1;
  }

  resize(pixelRatioCap = 2) {
    const sizeInput = this.canvasSizeInput;
    sizeInput.cssWidth = this.canvas.clientWidth;
    sizeInput.cssHeight = this.canvas.clientHeight;
    sizeInput.devicePixelRatio = globalThis.window?.devicePixelRatio ?? globalThis.devicePixelRatio ?? 1;
    sizeInput.pixelRatioCap = pixelRatioCap;
    const size = computeCanvasBackingSize(sizeInput, this.canvasBackingSize);

    if (this.canvas.width !== size.backingWidth || this.canvas.height !== size.backingHeight) {
      this.canvas.width = size.backingWidth;
      this.canvas.height = size.backingHeight;
      this.gl.viewport(0, 0, size.backingWidth, size.backingHeight);
    }

    return size;
  }

  render(world, camera, target, options = {}) {
    const renderOptions = normalizeRenderOptions(options, this.renderOptions);
    if (this.webglContextLost) {
      this.lastStats.occlusionRequested = renderOptions.occlusionRequested ? 1 : 0;
      this.lastStats.sectionOcclusionRequested = this.lastStats.occlusionRequested;
      this.lastStats.occlusionActive = 0;
      this.lastStats.sectionOcclusionActive = 0;
      this.lastStats.occlusionDecisionReason = renderOptions.occlusionRequested
        ? "unsupported"
        : (renderOptions.occlusionDecisionReason ?? "disabled-setting");
      this.lastStats.occlusionDecisionReasonCode = occlusionDecisionReasonCode(this.lastStats.occlusionDecisionReason);
      this.lastStats.sectionOcclusionDecisionReason = this.lastStats.occlusionDecisionReason;
      this.lastStats.occlusionSampleMode = "off";
      this.lastStats.occlusionSampleFrame = 0;
      this.lastStats.occlusionMeasuringFrame = 0;
      this.lastStats.occlusionNormalActiveFrame = 0;
      this.lastStats.occlusionCullingEnabled = false;
      this.lastStats.occlusionCulledChunks = 0;
      this.lastStats.occlusionCulledSections = 0;
      this.lastStats.occlusionVisitedSections = 0;
      this.lastStats.occlusionDrawableSections = 0;
      this.lastStats.occlusionTimeMs = 0;
      this.refreshGpuStats();
      return;
    }

    this.renderFrameIndex = Math.max(0, Math.floor(Number(renderOptions.frameIndex ?? this.renderFrameIndex + 1)));
    this.requiredVisibleMeshFallbacksThisFrame = 0;
    if (workerPoolEntries(this).length < (this.maxMeshWorkers ?? 0)) {
      this.recoverMeshWorkers();
    }
    const canvasSize = this.resize(renderOptions.pixelRatioCap);
    const uploadBudgetRequest = this.meshUploadBudgetRequest;
    uploadBudgetRequest.maxSections = renderOptions.meshUploadSectionBudget;
    uploadBudgetRequest.maxBytes = renderOptions.meshUploadByteBudget;
    const uploadStats = this.applyCompletedMeshJobs(world, uploadBudgetRequest);
    this.updateGpuRenderTargetEstimate(canvasSize);
    const workerStats = ensureMeshWorkerStats(this);
    const remainingMeshBudget = renderOptions.meshBuildBudget;
    let meshBuilds = 0;
    resetRendererFrameStats(this.lastStats, this, renderOptions, canvasSize, uploadStats, workerStats);

    const gl = this.gl;
    const skyBrightness = typeof world.getSkyBrightness === "function"
      ? world.getSkyBrightness()
      : daylightFactor(world.timeOfDay);
    const ambientBrightness = typeof world.getAmbientBrightness === "function"
      ? world.getAmbientBrightness()
      : 0.04 + skyBrightness * 0.16;
    const sky = this.skyColor;
    if (typeof world.getSkyColor === "function") {
      copyColor3(sky, world.getSkyColor(sky));
    } else {
      sky[0] = 0.33 * skyBrightness + 0.015;
      sky[1] = 0.56 * skyBrightness + 0.02;
      sky[2] = 0.86 * skyBrightness + 0.04;
    }
    const fogColor = this.fogColor;
    if (typeof world.getFogColor === "function") {
      copyColor3(fogColor, world.getFogColor(fogColor));
    } else {
      fogColor[0] = sky[0];
      fogColor[1] = sky[1];
      fogColor[2] = sky[2];
    }

    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.updateCamera(camera);
    this.drawSkyObjects(camera, world, skyBrightness);

    const renderScopeStart = currentTimeMs();
    const frustumStart = renderScopeStart;
    extractFrustumPlanes(this.frustumPlanes, this.viewProjection);
    const viewDirection = writeDirectionFromYawPitch(this.cameraDirection, camera.yaw, camera.pitch);
    const renderDistanceScope = getCachedRenderDistanceScope(
      world,
      camera.position,
      renderOptions,
      this.renderDistanceScope,
    );
    if (renderDistanceScope.cacheHit) {
      this.renderScopeCacheHits += 1;
    } else {
      this.renderScopeCacheMisses += 1;
    }
    this.chunkSortPosition = camera.position;
    this.chunkSortDirection = viewDirection;
    this.chunkSortPriorityContext = renderOptions.priorityContext;
    const distanceChunks = renderDistanceScope.chunks;
    const visibleChunks = this.visibleChunks;
    const visibleChunkSections = this.visibleChunkSections;
    const meshableChunks = this.meshableChunks;
    const preloadMeshableChunks = this.preloadMeshableChunks;
    visibleChunks.length = 0;
    meshableChunks.length = 0;
    preloadMeshableChunks.length = 0;
    visibleChunkSections.clear();
    this.visibleSectionYsPoolLength = 0;
    let renderDistanceAllocatedSections = 0;
    let renderDistanceEmptySections = 0;
    let renderDistanceRenderableSections = 0;
    let renderableSectionCacheHits = 0;
    let renderableSectionCacheRefreshes = 0;
    let renderableSectionCacheDirtyRefreshes = 0;
    let renderableSectionCacheSkippedEmptyChunks = 0;
    let renderableEmptyChunkSkips = 0;
    let renderableSectionMaskTests = 0;
    let renderableSectionScansAvoided = 0;
    let allocatedSectionScansAvoided = 0;
    let visibleSections = 0;
    let meshLightDirtyBlockedChunks = 0;
    let meshLightDirtyBlockedSections = 0;
    let meshLightPropagationPendingChunks = 0;
    let meshLightPropagationPendingSections = 0;
    let meshLightSettledSections = 0;
    let lightHandoffChunksConsidered = 0;
    let lightHandoffChunksSkippedClean = 0;
    let lightHandoffSectionsScanned = 0;
    let preloadTraversalSkips = renderDistanceScope.preloadTraversalSkips ?? 0;
    let retainedTraversalSkips = renderDistanceScope.retainedTraversalSkips ?? 0;
    let nonHardScopeTraversalAttempts = renderDistanceScope.nonHardScopeTraversalAttempts ?? 0;
    let preloadVisibleTraversalAttempts = 0;
    let retainedVisibleTraversalAttempts = 0;
    let nonHardVisibleTraversalAttempts = 0;
    const renderScopePosition = renderDistanceScope.scopePosition ??
      writeRenderDistanceScopePosition(camera.position, [0, 0, 0]);
    const renderScopeDistance = renderDistanceScope.renderDistance ?? renderOptions.renderDistance;
    const refreshMeshLightHandoffDiagnostics =
      shouldRefreshLightHandoffDiagnostics(renderOptions);
    let meshLightDiagnosticsSampleMs = 0;
    for (const chunk of distanceChunks) {
      if (!isChunkInRenderDistance(chunk, renderScopePosition, renderScopeDistance)) {
        nonHardScopeTraversalAttempts += 1;
        const activityClass = currentChunkActivityClass(chunk);
        if (activityClass === ChunkActivityClass.PRELOAD) {
          preloadTraversalSkips += 1;
        } else if (activityClass === ChunkActivityClass.RETAINED) {
          retainedTraversalSkips += 1;
        }
        continue;
      }
      writeChunkActivityHint(chunk, ChunkActivityClass.HARD, {
        loadingScope: ChunkLoadingScope.HARD,
        frame: this.renderFrameIndex,
        source: "render-traversal",
      });
      if (!canTraverseForRender(chunk)) {
        nonHardScopeTraversalAttempts += 1;
        const activityClass = currentChunkActivityClass(chunk);
        if (activityClass === ChunkActivityClass.PRELOAD) {
          preloadTraversalSkips += 1;
        } else if (activityClass === ChunkActivityClass.RETAINED) {
          retainedTraversalSkips += 1;
        }
        continue;
      }
      const sectionYs = this.acquireVisibleSectionYs();
      const sectionStats = resetSectionVisibilityStats(this.sectionVisibilityStats);
      getVisibleSectionYs(chunk, this.frustumPlanes, sectionYs, sectionStats);
      renderDistanceAllocatedSections += sectionStats.allocatedSections;
      renderDistanceEmptySections += sectionStats.emptySections;
      renderDistanceRenderableSections += sectionStats.renderableSections;
      renderableSectionCacheHits += sectionStats.renderableSectionCacheHits;
      renderableSectionCacheRefreshes += sectionStats.renderableSectionCacheRefreshes;
      renderableSectionCacheDirtyRefreshes += sectionStats.renderableSectionCacheDirtyRefreshes;
      renderableSectionCacheSkippedEmptyChunks += sectionStats.renderableSectionCacheSkippedEmptyChunks;
      renderableEmptyChunkSkips += sectionStats.renderableEmptyChunkSkips;
      renderableSectionMaskTests += sectionStats.renderableSectionMaskTests;
      renderableSectionScansAvoided += sectionStats.renderableSectionScansAvoided;
      allocatedSectionScansAvoided += sectionStats.allocatedSectionScansAvoided;
      if (sectionYs.length > 0) {
        if (!canTraverseForRender(chunk)) {
          nonHardScopeTraversalAttempts += 1;
          nonHardVisibleTraversalAttempts += 1;
          const activityClass = currentChunkActivityClass(chunk);
          if (activityClass === ChunkActivityClass.PRELOAD) {
            preloadTraversalSkips += 1;
            preloadVisibleTraversalAttempts += 1;
          } else if (activityClass === ChunkActivityClass.RETAINED) {
            retainedTraversalSkips += 1;
            retainedVisibleTraversalAttempts += 1;
          }
          continue;
        }
        visibleSections += sectionYs.length;
        visibleChunks.push(chunk);
        visibleChunkSections.set(chunk, sectionYs);
      }
      if (refreshMeshLightHandoffDiagnostics) {
        const relevance = lightHandoffDiagnosticRelevance(world, chunk, sectionYs, renderOptions);
        if (relevance.relevant) {
          lightHandoffChunksConsidered += 1;
          if (relevance.skippedClean) {
            lightHandoffChunksSkippedClean += 1;
          } else {
            const lightHandoffStart = currentTimeMs();
            const lightHandoffStats = collectLightHandoffDiagnostics(world, chunk, renderOptions);
            meshLightDiagnosticsSampleMs += Math.max(0, currentTimeMs() - lightHandoffStart);
            lightHandoffSectionsScanned += lightHandoffStats.sectionsScanned ?? 0;
            if ((lightHandoffStats.sectionsScanned ?? 0) === 0) {
              lightHandoffChunksSkippedClean += 1;
            } else {
              if (lightHandoffStats.dirty > 0) {
                meshLightDirtyBlockedChunks += 1;
                meshLightDirtyBlockedSections += lightHandoffStats.dirty;
              }
              if (lightHandoffStats.pending > 0) {
                meshLightPropagationPendingChunks += 1;
                meshLightPropagationPendingSections += lightHandoffStats.pending;
              }
              meshLightSettledSections += lightHandoffStats.settled;
            }
          }
        }
      }
      if (shouldMeshChunkForVisibleSections(chunk, sectionYs, { ...renderOptions, world })) {
        meshableChunks.push(chunk);
      }
    }
    const frustumTimeMs = Math.max(0, currentTimeMs() - frustumStart);
    collectPreloadMeshableChunks(this, world, renderOptions, preloadMeshableChunks);
    this.lastStats.renderDistanceChunks = distanceChunks.length;
    this.lastStats.renderDistanceScopeHash = renderDistanceScope.scopeHash ?? 0;
    this.lastStats.renderDistanceScopePlayerChunkX = renderDistanceScope.playerChunkX ?? 0;
    this.lastStats.renderDistanceScopePlayerChunkZ = renderDistanceScope.playerChunkZ ?? 0;
    this.lastStats.renderDistanceScopeChunkRadius = renderDistanceChunkRadius(renderOptions.renderDistance);
    this.lastStats.renderDistanceSections = renderDistanceRenderableSections;
    this.lastStats.renderDistanceAllocatedSections = renderDistanceAllocatedSections;
    this.lastStats.renderDistanceEmptySections = renderDistanceEmptySections;
    this.lastStats.renderDistanceRenderableSections = renderDistanceRenderableSections;
    this.lastStats.renderableSectionCacheHits = renderableSectionCacheHits;
    this.lastStats.renderableSectionCacheRefreshes = renderableSectionCacheRefreshes;
    this.lastStats.renderableSectionCacheDirtyRefreshes = renderableSectionCacheDirtyRefreshes;
    this.lastStats.renderableSectionCacheSkippedEmptyChunks = renderableSectionCacheSkippedEmptyChunks;
    this.lastStats.renderableEmptyChunkSkips = renderableEmptyChunkSkips;
    this.lastStats.renderableSectionMaskTests = renderableSectionMaskTests;
    this.lastStats.renderableSectionScansAvoided = renderableSectionScansAvoided;
    this.lastStats.allocatedSectionScansAvoided = allocatedSectionScansAvoided;
    this.lastStats.preloadTraversalSkips = preloadTraversalSkips;
    this.lastStats.retainedTraversalSkips = retainedTraversalSkips;
    this.lastStats.nonHardScopeTraversalAttempts = nonHardScopeTraversalAttempts;
    this.lastStats.preloadVisibleTraversalAttempts = preloadVisibleTraversalAttempts;
    this.lastStats.retainedVisibleTraversalAttempts = retainedVisibleTraversalAttempts;
    this.lastStats.nonHardVisibleTraversalAttempts = nonHardVisibleTraversalAttempts;
    this.lastStats.nonHardVisibleTraversalWarning = nonHardVisibleTraversalAttempts > 0 ? 1 : 0;
    this.lastStats.retainedChunks = Math.max(0, (world.chunks?.size ?? 0) - distanceChunks.length);
    this.lastStats.renderScopeCacheHit = renderDistanceScope.cacheHit ? 1 : 0;
    this.lastStats.renderScopeCacheHits = this.renderScopeCacheHits;
    this.lastStats.renderScopeCacheMisses = this.renderScopeCacheMisses;
    this.lastStats.renderScopeScannedChunks = renderDistanceScope.scannedChunks ?? 0;
    this.lastStats.frustumTimeMs = frustumTimeMs;
    this.lastStats.skippedUnallocatedSections = Math.max(0, distanceChunks.length * CHUNK_SECTION_COUNT - renderDistanceAllocatedSections);
    this.lastStats.skippedEmptySections = this.lastStats.skippedUnallocatedSections + renderDistanceEmptySections;
    this.lastStats.visibleChunks = visibleChunks.length;
    this.lastStats.visibleSections = visibleSections;
    this.lastStats.culledChunks = distanceChunks.length - visibleChunks.length;
    this.lastStats.culledSections = renderDistanceRenderableSections - visibleSections;
    if (renderOptions.occlusionActive) {
      const occlusionStart = currentTimeMs();
      const occlusionStats = applyConservativeSectionOcclusion({
        cameraPosition: camera.position,
        scopeChunks: distanceChunks,
        visibleChunks,
        visibleChunkSections,
        scratch: this.sectionOcclusionScratch,
      });
      this.lastStats.occlusionCullingEnabled = true;
      this.lastStats.occlusionActive = 1;
      this.lastStats.occlusionCulledChunks = occlusionStats.culledChunks;
      this.lastStats.occlusionCulledSections = occlusionStats.culledSections;
      this.lastStats.occlusionVisitedSections = occlusionStats.visitedSections;
      this.lastStats.occlusionDrawableSections = occlusionStats.drawableSections;
      this.lastStats.occlusionTimeMs = Math.max(0, currentTimeMs() - occlusionStart);
    }
    this.lastStats.meshQueue = meshableChunks.length + preloadMeshableChunks.length + this.lastStats.meshUploadQueue;
    if (refreshMeshLightHandoffDiagnostics) {
      writeLightHandoffDiagnosticStats(this.lastLightHandoffDiagnostics, {
        meshLightDirtyBlockedChunks,
        meshLightDirtyBlockedSections,
        meshLightPropagationPendingChunks,
        meshLightPropagationPendingSections,
        meshLightSettledSections,
        meshLightDirtySkippedSections: meshLightDirtyBlockedSections +
          meshLightPropagationPendingSections,
        lightHandoffChunksConsidered,
        lightHandoffChunksSkippedClean,
        lightHandoffSectionsScanned,
        lightHandoffDiagnosticSamples: 1,
      });
      this.lastLightHandoffDiagnosticsFrame = this.renderFrameIndex;
      this.lastLightHandoffDiagnosticsSampleMs = meshLightDiagnosticsSampleMs;
      this.lastLightHandoffDiagnosticsSkippedFrames = 0;
    } else {
      this.lastLightHandoffDiagnosticsSkippedFrames = Math.max(
        0,
        (this.lastLightHandoffDiagnosticsSkippedFrames ?? 0) + 1,
      );
    }
    writeLightHandoffDiagnosticsToRenderStats(this.lastStats, this.lastLightHandoffDiagnostics, {
      cached: !refreshMeshLightHandoffDiagnostics && this.lastLightHandoffDiagnosticsFrame >= 0,
      fresh: refreshMeshLightHandoffDiagnostics,
      frame: this.lastLightHandoffDiagnosticsFrame,
      sampleMs: this.lastLightHandoffDiagnosticsSampleMs,
      skippedFrames: this.lastLightHandoffDiagnosticsSkippedFrames,
    });
    promoteEligiblePreloadMeshResults(this, world);
    const meshRepairQueues = countMeshRepairQueues(
      meshableChunks,
      visibleChunkSections,
      renderOptions.priorityContext,
      this.chunkSortDirection,
      this.chunkSortPosition,
    );
    this.lastStats.meshRepairQueued = meshRepairQueues.repair;
    this.lastStats.meshInteractiveRepairQueued = meshRepairQueues.edit;
    this.lastStats.meshVisibleRepairQueued = meshRepairQueues.visible;
    this.lastStats.meshRequiredVisibleQueued = meshRepairQueues.requiredVisible;
    this.lastStats.meshBackgroundQueued = meshRepairQueues.background;
    this.lastStats.meshPreloadQueued = preloadMeshableChunks.length;
    this.lastStats.meshPreloadDataReady = preloadMeshableChunks.length;
    this.lastStats.renderScopeTimeMs = currentTimeMs() - renderScopeStart;
    const entityRenderChunkKeys = this.entityRenderChunkKeys;
    entityRenderChunkKeys.clear();
    for (const chunk of visibleChunks) {
      if (!canRenderEntitiesInChunk(chunk)) continue;
      if (!isChunkTerrainDrawable(chunk)) continue;
      if (countVisibleDrawableSections(chunk, visibleChunkSections.get(chunk)) <= 0) continue;
      entityRenderChunkKeys.add(sectionChunkKey(chunk.cx, chunk.cz));
    }

    const meshPrepStart = currentTimeMs();
    let meshRepairBuilds = 0;
    let meshBackgroundBuilds = 0;
    if (remainingMeshBudget > 0) {
      const meshPriorityStart = currentTimeMs();
      const selectedMeshChunks = selectPriorityChunks(
        meshableChunks,
        remainingMeshBudget,
        this.chunkSortPosition,
        this.chunkSortDirection,
        this.selectedMeshChunks,
        this.selectedMeshPriorities,
        visibleChunkSections,
        renderOptions.priorityContext,
      );
      this.lastStats.meshPriorityItems = meshableChunks.length;
      this.lastStats.meshPrioritySelected = selectedMeshChunks.length;
      this.lastStats.meshPriorityTimeMs = Math.max(0, currentTimeMs() - meshPriorityStart);

      for (const chunk of selectedMeshChunks) {
        const visibleSectionYs = visibleChunkSections.get(chunk);
        const selectionClass = chunkMeshSelectionClass(
          chunk,
          visibleSectionYs,
          renderOptions.priorityContext,
          this.chunkSortDirection,
          this.chunkSortPosition,
        );
        const repairPriority = meshRepairPriorityForSelectionClass(selectionClass);
        if (
          this.queueOrBuildChunkMesh(
            world,
            chunk,
            renderOptions,
            {
              repairPriority,
              requiredVisible: true,
              selectionClass,
              lane: CHUNK_WORK_LANE_REQUIRED_VISIBLE,
            },
          )
        ) {
          meshBuilds += 1;
          if (repairPriority < MESH_REPAIR_PRIORITY_BACKGROUND) meshRepairBuilds += 1;
          else meshBackgroundBuilds += 1;
          if (selectionClass === MESH_SELECTION_CLASS_REQUIRED_VISIBLE) {
            this.lastStats.meshRequiredVisibleBuilds += 1;
          }
        }
      }

      const preloadMeshBudget = Math.min(
        Math.max(0, remainingMeshBudget - meshBuilds),
        preloadMeshWorkerStartCapacity(this),
      );
      if (
        renderOptions.allowPreloadMeshBuild !== false &&
        preloadMeshBudget > 0 &&
        preloadMeshableChunks.length > 0
      ) {
        const selectedPreloadMeshChunks = selectPreloadPriorityChunks(
          preloadMeshableChunks,
          preloadMeshBudget,
          this.chunkSortPosition,
          this.chunkSortDirection,
          this.selectedPreloadMeshChunks,
          this.selectedPreloadMeshPriorities,
          renderOptions.priorityContext,
        );
        for (const chunk of selectedPreloadMeshChunks) {
          if (
            this.queueOrBuildChunkMesh(
              world,
              chunk,
              renderOptions,
              {
                repairPriority: MESH_REPAIR_PRIORITY_BACKGROUND,
                requiredVisible: false,
                selectionClass: MESH_SELECTION_CLASS_BACKGROUND,
                lane: CHUNK_WORK_LANE_PRELOAD,
                reserveRequiredVisibleSlot: true,
              },
            )
          ) {
            meshBuilds += 1;
            meshBackgroundBuilds += 1;
            this.lastStats.meshPreloadBuilds += 1;
          }
        }
      }
    }
    this.lastStats.meshRepairBuilds = meshRepairBuilds;
    this.lastStats.meshBackgroundBuilds = meshBackgroundBuilds;
    this.lastStats.meshWorkerSaturated = meshableChunks.length > meshBuilds &&
      workerPoolEntries(this).length > 0 &&
      countMeshWorkerInFlight(this) >= workerPoolEntries(this).length
      ? 1
      : 0;
    writeMeshBlockedReasonStats(this.lastStats, this, ensureMeshWorkerStats(this), renderOptions);
    this.lastStats.meshPrepTimeMs = currentTimeMs() - meshPrepStart;

    for (const chunk of visibleChunks) {
      if (
        isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.MESHED) &&
        countVisibleDrawableSections(chunk, visibleChunkSections.get(chunk)) > 0
      ) {
        chunk.setLifecycleState(ChunkLifecycleState.ACTIVE);
      }
    }

    const renderSubmissionStart = currentTimeMs();
    let terrainUniformsApplied = false;
    const applyTerrainUniforms = () => {
      if (terrainUniformsApplied) return;
      const terrainUniformStart = currentTimeMs();
      gl.uniformMatrix4fv(this.uniforms.viewProjection, false, this.viewProjection);
      gl.uniform1i(this.uniforms.atlas, 0);
      gl.uniform3fv(this.uniforms.fogColor, fogColor);
      gl.uniform1f(this.uniforms.skyBrightness, skyBrightness);
      gl.uniform1f(this.uniforms.ambientBrightness, ambientBrightness);
      if (renderOptions.fog) {
        gl.uniform1f(this.uniforms.fogNear, CHUNK_SIZE * (renderOptions.renderDistance - 1));
        gl.uniform1f(this.uniforms.fogFar, CHUNK_SIZE * (renderOptions.renderDistance + 0.9));
      } else {
        gl.uniform1f(this.uniforms.fogNear, 1000000);
        gl.uniform1f(this.uniforms.fogFar, 1000001);
      }
      recordUniformUpdates(this, 7, terrainUniformStart);
      terrainUniformsApplied = true;
    };

    let drawnChunks = 0;
    let drawnSections = 0;
    const startupWatchChunk = renderOptions.startupWatchChunk;
    for (const chunk of visibleChunks) {
      const drawableSections = countVisibleDrawableSections(chunk, visibleChunkSections.get(chunk));
      if (
        startupWatchChunk &&
        chunk.cx === startupWatchChunk.cx &&
        chunk.cz === startupWatchChunk.cz
      ) {
        this.lastStats.startupWatchChunkDrawableSections = drawableSections;
        this.lastStats.startupWatchChunkDrawn = drawableSections > 0 ? 1 : 0;
      }
      if (drawableSections === 0) continue;

      drawnChunks += 1;
      drawnSections += drawableSections;
    }

    const opaqueBatch = this.opaqueTerrainBatchOptions;
    opaqueBatch.chunks = visibleChunks;
    opaqueBatch.visibleChunkSections = visibleChunkSections;
    opaqueBatch.beforeDraw = applyTerrainUniforms;
    this.drawTerrainMaterialBatch(opaqueBatch);
    const transparentChunks = this.transparentChunks;
    transparentChunks.length = 0;
    for (const chunk of visibleChunks) {
      if (countVisibleDrawableSectionsForPass(chunk, visibleChunkSections.get(chunk), "transparent") > 0) {
        transparentChunks.push(chunk);
      }
    }
    if (transparentChunks.length > 1) {
      const transparentSortStart = currentTimeMs();
      transparentChunks.sort(this.compareTransparentChunkDistance);
      const transparentSortTimeMs = Math.max(0, currentTimeMs() - transparentSortStart);
      this.lastStats.transparentSortItems = transparentChunks.length;
      this.lastStats.transparentSortTimeMs = transparentSortTimeMs;
      this.lastStats.renderSortItems += transparentChunks.length;
      this.lastStats.renderSortTimeMs += transparentSortTimeMs;
    }
    const transparentBatch = this.transparentTerrainBatchOptions;
    transparentBatch.chunks = transparentChunks;
    transparentBatch.visibleChunkSections = visibleChunkSections;
    transparentBatch.beforeDraw = applyTerrainUniforms;
    this.drawTerrainMaterialBatch(transparentBatch);

    if (renderOptions.clouds) {
      this.drawClouds(camera, world.timeOfDay);
    }

    if (renderOptions.weather) {
      this.drawPrecipitation(camera, world);
    }

    if (typeof world.forEachRenderableEntity === "function") {
      const entityRenderStart = currentTimeMs();
      this.entityRenderOptions.activeCenter = camera.position;
      this.entityRenderOptions.entitySimulationDistance = renderOptions.entityRenderDistance;
      this.entityRenderOptions.terrainRenderChunkKeys = entityRenderChunkKeys;
      this.entityRenderOptions.renderedCount = 0;
      this.entityRenderOptions.entitiesSkippedTerrainNotDrawable = 0;
      this.entityRenderOptions.entitiesSkippedPreloadChunk = 0;
      this.entityRenderOptions.entitiesSkippedRetainedChunk = 0;
      this.lastStats.entityRenderDistance = renderOptions.entityRenderDistance;
      this.entityRenderCamera = camera;
      this.itemEntityTerrainUniforms = applyTerrainUniforms;
      world.forEachRenderableEntity(this.drawEntityForRender, this.entityRenderOptions);
      this.flushInstancedEntityBatch();
      this.lastStats.entitiesRendered = this.entityRenderOptions.renderedCount ?? 0;
      this.lastStats.entitiesSkippedTerrainNotDrawable =
        this.entityRenderOptions.entitiesSkippedTerrainNotDrawable ?? 0;
      this.lastStats.entitiesSkippedPreloadChunk =
        this.entityRenderOptions.entitiesSkippedPreloadChunk ?? 0;
      this.lastStats.entitiesSkippedRetainedChunk =
        this.entityRenderOptions.entitiesSkippedRetainedChunk ?? 0;
      this.lastStats.entityRenderTimeMs = Math.max(0, currentTimeMs() - entityRenderStart);
      this.entityRenderOptions.activeCenter = null;
      this.entityRenderOptions.terrainRenderChunkKeys = null;
      this.entityRenderOptions.renderedCount = 0;
      this.entityRenderOptions.entitiesSkippedTerrainNotDrawable = 0;
      this.entityRenderOptions.entitiesSkippedPreloadChunk = 0;
      this.entityRenderOptions.entitiesSkippedRetainedChunk = 0;
      this.entityRenderCamera = null;
      this.itemEntityTerrainUniforms = null;
    }

    this.lastStats.drawnChunks = drawnChunks;
    this.lastStats.drawnSections = drawnSections;

    if (target) {
      if (renderOptions.breakOverlay) {
        this.drawBreakOverlay(target, renderOptions.breakOverlay.stage);
      }
      this.drawSelection(target);
    }

    this.lastMeshBuilds = meshBuilds;
    this.lastStats.meshBuilds = meshBuilds;
    const submissionTimeMs = Math.max(0, currentTimeMs() - renderSubmissionStart);
    this.lastStats.submissionTimeMs = submissionTimeMs;
    this.lastStats.renderSubmissionTimeMs = submissionTimeMs;
    this.refreshGpuStats();
    this.clearFrameScratch();
  }

  updateCamera(camera) {
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    perspective(this.projection, camera.fov, aspect, 0.05, 650);
    const direction = writeDirectionFromYawPitch(this.cameraDirection, camera.yaw, camera.pitch);
    const target = this.cameraTarget;
    target[0] = camera.position[0] + direction[0];
    target[1] = camera.position[1] + direction[1];
    target[2] = camera.position[2] + direction[2];
    lookAt(
      this.view,
      camera.position,
      target,
      this.cameraUp,
    );
    multiplyMat4(this.viewProjection, this.projection, this.view);
  }

  acquireVisibleSectionYs() {
    const index = this.visibleSectionYsPoolLength;
    let sectionYs = this.visibleSectionYsPool[index];
    if (!sectionYs) {
      sectionYs = [];
      this.visibleSectionYsPool[index] = sectionYs;
    }
    sectionYs.length = 0;
    this.visibleSectionYsPoolLength += 1;
    return sectionYs;
  }

  clearFrameScratch() {
    this.visibleChunks.length = 0;
    this.meshableChunks.length = 0;
    this.preloadMeshableChunks.length = 0;
    this.selectedMeshChunks.length = 0;
    this.selectedMeshPriorities.length = 0;
    this.selectedPreloadMeshChunks.length = 0;
    this.selectedPreloadMeshPriorities.length = 0;
    this.transparentChunks.length = 0;
    this.visibleChunkSections.clear();
    this.chunkSortPosition = null;
    this.chunkSortDirection = null;
    this.opaqueTerrainBatchOptions.chunks = null;
    this.opaqueTerrainBatchOptions.visibleChunkSections = null;
    this.opaqueTerrainBatchOptions.beforeDraw = null;
    this.transparentTerrainBatchOptions.chunks = null;
    this.transparentTerrainBatchOptions.visibleChunkSections = null;
    this.transparentTerrainBatchOptions.beforeDraw = null;
    for (let index = 0; index < this.visibleSectionYsPoolLength; index += 1) {
      this.visibleSectionYsPool[index].length = 0;
    }
    this.visibleSectionYsPoolLength = 0;
  }

  invalidateRenderDistanceScopeCache() {
    const scope = this.renderDistanceScope;
    scope.chunks.length = 0;
    scope.chunkCount = 0;
    scope.sectionCount = 0;
    scope.scopeSignature = resetChunkScopeSignature(scope.scopeSignature ?? createChunkScopeSignature());
    scope.scopeHash = 0;
    scope.world = null;
    scope.playerChunkX = null;
    scope.playerChunkZ = null;
    scope.renderDistance = null;
    scope.chunkScopeGeneration = -1;
    scope.visibilityKey = "";
    scope.cacheHit = false;
    scope.scannedChunks = 0;
  }

  isChunkNearCamera(chunk, position, renderDistance = RENDER_DISTANCE) {
    return isChunkInRenderDistance(chunk, position, renderDistance);
  }

  uploadChunk(world, chunk, meshOptions = {}) {
    const selectionOptions = { ...meshOptions, world };
    const regularOptions = { ...selectionOptions, provisional: false };
    const provisionalOptions = { ...selectionOptions, provisional: true };
    let provisional = false;
    if (meshOptions.provisional === true) {
      if (!canUploadMeshResult(chunk, provisionalOptions)) return false;
      provisional = true;
    } else {
      const canUploadRegular = canUploadMeshResult(chunk, regularOptions);
      const canUploadProvisional = !canUploadRegular && canUploadMeshResult(chunk, provisionalOptions);
      if (!canUploadRegular && !canUploadProvisional) return false;
      provisional = canUploadProvisional;
    }
    const requestedSectionYs = provisional
      ? getProvisionalMeshSectionYs(chunk, provisionalOptions)
      : getMeshSectionYs(chunk, regularOptions);
    if (requestedSectionYs.length === 0) return false;

    const wasDrawable = isChunkTerrainDrawable(chunk);
    const sectionUpload = Boolean(chunk.renderState);
    const state = sectionUpload ? (chunk.renderState || createChunkRenderState()) : createChunkRenderState();
    if (sectionUpload) {
      for (const sy of requestedSectionYs) {
        disposeChunkSectionState(this, state.sections[sy], { cause: GPU_TERRAIN_RELEASE_CAUSES.MESH_REBUILD });
        state.sections[sy] = null;
      }
    } else if (chunk.renderState) {
      this.disposeChunk(chunk, { cause: GPU_TERRAIN_RELEASE_CAUSES.MESH_REBUILD });
    }

    for (const sy of requestedSectionYs) {
      const section = chunk.getSection(sy);
      if (!section || section.nonAirCount === 0) continue;
      const mesh = buildChunkSectionMesh(world, chunk, section, sy, meshOptions);
      const sectionState = {
        opaque: createTrackedDrawBuffer(this),
        transparent: createTrackedDrawBuffer(this),
      };
      uploadTrackedDrawBuffer(this, sectionState.opaque, mesh.opaque);
      uploadTrackedDrawBuffer(this, sectionState.transparent, mesh.transparent);
      sectionState.opaque.naiveVertices = mesh.naiveOpaqueVertices ?? sectionState.opaque.count;
      sectionState.transparent.naiveVertices = mesh.naiveTransparentVertices ?? sectionState.transparent.count;
      sectionState.provisional = provisional;
      state.sections[sy] = sectionState;
    }

    recomputeChunkRenderCounts(state);
    chunk.renderState = state;
    this.renderedChunks?.add(chunk);
    for (const sy of requestedSectionYs) chunk.clearSectionDirty(sy, SectionDirtyFlag.RENDER);
    if (!chunk.hasDirtySections(SectionDirtyFlag.RENDER)) chunk.clearDirty(SectionDirtyFlag.RENDER);
    if (provisional) {
      markUploadedProvisionalMeshSections(chunk, requestedSectionYs, world);
    } else {
      chunk.clearProvisionalMeshSections?.(requestedSectionYs);
    }
    chunk.setLifecycleState(ChunkLifecycleState.MESHED);
    chunk.recordEditRenderMeshUploaded?.(requestedSectionYs, {
      timeMs: currentTimeMs(),
      frame: this.renderFrameIndex,
    });
    recordDrawableTransition(this, chunk, wasDrawable);
    return true;
  }

  queueOrBuildChunkMesh(world, chunk, meshOptions = {}, queueOptions = {}) {
    if (!chunk) return false;
    this.meshJobs ??= new Map();
    this.completedMeshJobs ??= [];
    const key = chunkKey(chunk);
    if (isMeshRetryCooldownActive(this, key)) return false;
    const requestedWorkLane = queueOptions.lane ??
      (queueOptions.requiredVisible === false ? CHUNK_WORK_LANE_PRELOAD : CHUNK_WORK_LANE_REQUIRED_VISIBLE);
    let normalizedWorkLane = requestedWorkLane === CHUNK_WORK_LANE_PRELOAD
      ? CHUNK_WORK_LANE_PRELOAD
      : CHUNK_WORK_LANE_REQUIRED_VISIBLE;
    let requiredVisible = Object.prototype.hasOwnProperty.call(queueOptions, "requiredVisible")
      ? Boolean(queueOptions.requiredVisible)
      : normalizedWorkLane !== CHUNK_WORK_LANE_PRELOAD;
    const inCurrentHardScope = chunkInCurrentRenderDistanceScope(this, chunk);
    const activityClass = currentChunkActivityClass(chunk);
    const retained = activityClass === ChunkActivityClass.RETAINED || isRetainedChunk(chunk);
    const explicitRetainedMeshRepair = queueOptions.allowRetainedMeshRepair === true;

    if (retained && !inCurrentHardScope && !explicitRetainedMeshRepair) {
      return false;
    }

    if (inCurrentHardScope || activityClass === ChunkActivityClass.HARD) {
      normalizedWorkLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
      requiredVisible = true;
    }

    if (retained && explicitRetainedMeshRepair) {
      if (normalizedWorkLane !== CHUNK_WORK_LANE_PRELOAD) requiredVisible = true;
    } else {
      writeChunkActivityHint(chunk, requiredVisible ? ChunkActivityClass.HARD : ChunkActivityClass.PRELOAD, {
        loadingScope: requiredVisible ? ChunkLoadingScope.HARD : ChunkLoadingScope.DIRECTIONAL_PRELOAD,
        frame: this.renderFrameIndex,
        source: requiredVisible ? "mesh-required-visible" : "mesh-preload",
      });
    }

    const existingJob = this.meshJobs.get(key);
    if (existingJob) {
      if (existingJob.chunk === chunk) {
        promoteExistingMeshJobPriority(existingJob, queueOptions);
        return false;
      }

      if (existingJob.chunk) existingJob.chunk.meshQueued = false;
      ensureMeshWorkerStats(this).staleResults += 1;
      this.meshJobs.delete(key);
    }

    if (
      normalizedWorkLane === CHUNK_WORK_LANE_PRELOAD &&
      queueOptions.reserveRequiredVisibleSlot === true &&
      preloadMeshWorkerStartCapacity(this) <= 0
    ) {
      return false;
    }

    let workerEntry = availableMeshWorkerEntry(this);
    if (!workerEntry) {
      const stats = ensureMeshWorkerStats(this);
      const workerCount = stats.workerCount;
      if (!this.meshWorkerAvailable || workerPoolEntries(this).length === 0) {
        stats.unavailableAttempts += 1;
        this.recoverMeshWorkers?.();
        workerEntry = availableMeshWorkerEntry(this);
        if (workerEntry) return this.queueOrBuildChunkMesh(world, chunk, meshOptions, queueOptions);
      }
      if (workerCount === 0) {
        return Renderer.prototype.uploadRequiredVisibleFallbackMesh.call(
          this,
          world,
          chunk,
          meshOptions,
          queueOptions,
        );
      }
      return false;
    }

    const meshSelectionOptions = { ...meshOptions, world };
    const regularSectionYs = getMeshSectionYs(chunk, meshSelectionOptions);
    const canBuildRegular = canUploadMeshResult(chunk, meshSelectionOptions);
    const canBuildProvisional = !canBuildRegular &&
      canUploadMeshResult(chunk, { ...meshSelectionOptions, provisional: true });
    if (!canBuildRegular && !canBuildProvisional) return false;
    const provisional = canBuildProvisional;
    const meshJobOptions = provisional
      ? { ...meshOptions, sectionYs: getProvisionalMeshSectionYs(chunk), provisional: true }
      : { ...meshSelectionOptions, sectionYs: regularSectionYs };
    if (provisional && meshJobOptions.sectionYs.length === 0) return false;

    const jobId = this.nextMeshJobId;
    const job = createChunkMeshJob(world, chunk, jobId, meshJobOptions);
    this.nextMeshJobId += 1;
    this.meshJobs.set(key, {
      key,
      jobId,
      cx: chunk.cx,
      cz: chunk.cz,
      schemaVersion: job.message.schemaVersion,
      meshVersion: chunk.meshVersion,
      snapshotVersion: job.message.snapshotVersion,
      sectionYs: job.message.sectionYs,
      sectionVersions: job.message.sectionVersions,
      neighborVersions: job.message.neighborVersions,
      provisional,
      meshOptions: job.message.options,
      repairPriority: normalizeMeshRepairPriority(queueOptions.repairPriority),
      selectionClass: normalizeMeshSelectionClass(queueOptions.selectionClass),
      requiredVisible,
      lane: normalizedWorkLane,
      requestedLane: normalizedWorkLane,
      workerEntry,
      chunk,
    });
    chunk.meshQueued = true;
    chunk.recordEditRenderMeshQueued?.(job.message.sectionYs, {
      timeMs: currentTimeMs(),
      frame: this.renderFrameIndex,
    });
    try {
      const transferBytes = job.copiedBytes ?? transferablesByteLength(job.transferables);
      const clonedBytes = estimateClonedMessageBytes(job.message, job.transferables);
      // Transferables are snapshot buffers owned by this message after postMessage;
      // do not read them again from the sender side.
      workerEntry.worker.postMessage(job.message, job.transferables);
      const stats = ensureMeshWorkerStats(this);
      stats.copiedBytes += transferBytes;
      stats.transferredBytes += transferBytes;
      stats.clonedBytes += clonedBytes;
    } catch (error) {
      ensureMeshWorkerStats(this).failures += 1;
      this.meshJobs.delete(key);
      chunk.meshQueued = false;
      removeMeshWorkerEntry(this, workerEntry, { cancelJobs: true });
      this.scheduleMeshWorkerRecovery?.();
      this.onWorkerError?.(error);
      return false;
    }
    return true;
  }

  uploadRequiredVisibleFallbackMesh(world, chunk, meshOptions = {}, queueOptions = {}) {
    const repairPriority = normalizeMeshRepairPriority(queueOptions.repairPriority);
    const requestedRequiredVisible = Boolean(queueOptions.requiredVisible) ||
      queueOptions.lane === CHUNK_WORK_LANE_REQUIRED_VISIBLE ||
      normalizeMeshSelectionClass(queueOptions.selectionClass) <= MESH_SELECTION_CLASS_REQUIRED_VISIBLE ||
      repairPriority < MESH_REPAIR_PRIORITY_BACKGROUND;
    if (!requestedRequiredVisible) return false;
    if ((this.requiredVisibleMeshFallbacksThisFrame ?? 0) >= 1) return false;

    const selectionOptions = { ...meshOptions, world };
    let sectionYs = getMeshSectionYs(chunk, selectionOptions);
    let provisional = false;
    if (sectionYs.length === 0 && canUploadMeshResult(chunk, { ...selectionOptions, provisional: true })) {
      sectionYs = getProvisionalMeshSectionYs(chunk);
      provisional = true;
    }
    if (sectionYs.length === 0) return false;

    const fallbackSectionYs = [sectionYs[0]];
    const remainingSectionYs = sectionYs.slice(1);
    const uploaded = this.uploadChunk(world, chunk, {
      ...meshOptions,
      sectionYs: fallbackSectionYs,
      provisional,
    });
    if (!uploaded) return false;
    for (const sy of remainingSectionYs) {
      chunk.markSectionDirty?.(sy, SectionDirtyFlag.RENDER, SectionDirtyReason.UNKNOWN);
    }

    this.requiredVisibleMeshFallbacksThisFrame = (this.requiredVisibleMeshFallbacksThisFrame ?? 0) + 1;
    const stats = ensureMeshWorkerStats(this);
    stats.fallbackRuns += 1;
    stats.requiredVisibleFallbackRuns += 1;
    stats.requiredVisibleFallbackSections += fallbackSectionYs.length;
    return true;
  }

  handleMeshWorkerMessage(message, workerEntry = null) {
    if (message?.type === "chunkMeshError") {
      const stats = ensureMeshWorkerStats(this);
      recordMeshWorkerExecution(stats, message.workerExecutionTimeMs);
      const messageBytes = estimateClonedMessageBytes(message);
      stats.returnedBytes += messageBytes;
      stats.clonedBytes += messageBytes;
      const job = this.meshJobs.get(`${message.cx},${message.cz}`);
      updateMeshWorkerCacheStats(this, message, job?.workerEntry ?? workerEntry);
      const key = `${message.cx},${message.cz}`;
      const currentJobError = Boolean(
        job &&
        job.jobId === message.jobId &&
        (!workerEntry || job.workerEntry === workerEntry),
      );
      const staleCurrentJobError = currentJobError && isCurrentMeshJobMessageStale(job, message);
      if (!currentJobError || staleCurrentJobError) {
        stats.staleResults += 1;
        stats.discardedStaleBytes += messageBytes;
        if (staleCurrentJobError) markCurrentMeshJobStaleRequeueNeeded(this, key, job, message);
        else stats.staleOlderJobResults += 1;
        return;
      }

      stats.failures += 1;
      if (job?.chunk) job.chunk.meshQueued = false;
      this.meshJobs.delete(key);
      this.onWorkerError?.(new Error(message.error || "Chunk meshing worker failed"));
      return;
    }

    if (message?.type !== "chunkMeshed") return;
    const stats = ensureMeshWorkerStats(this);
    recordMeshWorkerExecution(stats, message.workerExecutionTimeMs);
    const payloadBytes = meshResultPayloadBytes(message);
    stats.returnedBytes += payloadBytes;
    stats.transferredBytes += payloadBytes;
    stats.clonedBytes += estimateClonedMessageBytes(message, meshResultPayloadBuffers(message));
    const key = `${message.cx},${message.cz}`;
    const job = this.meshJobs.get(key);
    updateMeshWorkerCacheStats(this, message, job?.workerEntry ?? workerEntry);
    const currentJobResult = Boolean(
      job &&
      job.jobId === message.jobId &&
      (!workerEntry || job.workerEntry === workerEntry),
    );
    const staleCurrentJobResult = currentJobResult && isCurrentMeshJobMessageStale(job, message);
    if (!currentJobResult || staleCurrentJobResult) {
      stats.staleResults += 1;
      stats.discardedStaleBytes += payloadBytes;
      if (staleCurrentJobResult) {
        markCurrentMeshJobStaleRequeueNeeded(this, key, job, message);
      } else {
        stats.staleOlderJobResults += 1;
      }
      return;
    }
    message.requestedWorkLane = job.requestedLane ?? job.lane;
    message.workLane = job.lane;
    this.completedMeshJobs.push(message);
  }

  applyCompletedMeshJobs(world, uploadBudget = Infinity) {
    ensureMeshUploadScratch(this);
    const budget = normalizeMeshUploadBudget(uploadBudget, this.meshUploadBudget);
    const stats = this.meshUploadStats;
    stats.sections = 0;
    stats.bytes = 0;
    stats.largestBytes = 0;
    stats.timeMs = 0;
    stats.deferredSections = 0;
    stats.deferredBytes = 0;
    stats.budgetLimited = 0;
    stats.interactiveSections = 0;
    stats.immediateFovSections = 0;
    stats.repairSections = 0;
    stats.requiredVisibleSections = 0;
    stats.backgroundSections = 0;
    stats.preloadSections = 0;
    stats.preloadRequiredVisibleSections = 0;
    stats.preloadUploadDeferredSections = 0;
    stats.drawableTransitions = 0;
    stats.drawableTransitionFrame = -1;
    stats.prioritySlotReserved = 0;
    promoteEligiblePreloadMeshResults(this, world);
    const queuedUploadRepair = countQueuedMeshUploadRepairStats(this, this.completedMeshJobs);
    const immediateFovUploadQueued = queuedUploadRepair.immediateFov;
    const requiredVisibleUploadQueued = queuedUploadRepair.requiredVisible;
    const priorityUploadQueued = immediateFovUploadQueued + requiredVisibleUploadQueued;
    if (priorityUploadQueued > 0) {
      budget.maxSections = Math.max(1, budget.maxSections);
      budget.maxBytes = Math.max(1, budget.maxBytes);
      stats.prioritySlotReserved = 1;
    }
    if (this.completedMeshJobs.length === 0) {
      recordRendererMeshUploadBytes(this, 0);
      return stats;
    }
    const uploadStart = currentTimeMs();

    const completed = this.meshUploadCompletedScratch;
    const deferred = this.meshUploadDeferred;
    completed.length = 0;
    deferred.length = 0;
    for (
      let selectionClass = MESH_SELECTION_CLASS_EDIT;
      selectionClass <= MESH_SELECTION_CLASS_BACKGROUND;
      selectionClass += 1
    ) {
      for (let index = 0; index < this.completedMeshJobs.length; index += 1) {
        const message = this.completedMeshJobs[index];
        if (meshUploadSelectionClass(this, world, message) === selectionClass) {
          completed.push(message);
        }
      }
    }
    completed.sort((a, b) => (
      meshUploadMessagePriority(this, world, a) - meshUploadMessagePriority(this, world, b)
    ));
    this.completedMeshJobs.length = 0;
    let uploadedSections = 0;
    let uploadedBytes = 0;
    let largestBytes = 0;
    for (const message of completed) {
      const result = validateCurrentMeshResult(this, world, message);
      if (!result.ok) {
        continue;
      }
      const { key, job, chunk } = result;
      const uploadSelectionClass = meshUploadSelectionClass(this, world, message);
      if (
        shouldStageMeshResultUntilUploadEligible(this, world, message, job, uploadSelectionClass) ||
        shouldDeferPreloadMeshUpload(this, world, message, job, uploadSelectionClass)
      ) {
        message.preloadMeshOrigin = true;
        stagePreloadMeshResult(this, key, job, message);
        stats.preloadUploadDeferredSections += countMeshMessageSections(message);
        continue;
      }

      if (uploadedSections >= budget.maxSections || uploadedBytes >= budget.maxBytes) {
        stats.budgetLimited = 1;
        stats.deferredSections += countMeshMessageSections(message);
        stats.deferredBytes += meshResultPayloadBytes(message);
        deferred.push(message);
        continue;
      }

      const selectionBudget = this.meshUploadSelectionBudget;
      selectionBudget.remainingSections = budget.maxSections - uploadedSections;
      selectionBudget.remainingBytes = budget.maxBytes - uploadedBytes;
      selectionBudget.allowOversizedFirstSection = uploadSelectionClass <= MESH_SELECTION_CLASS_REQUIRED_VISIBLE;
      const uploadPlan = selectMeshUploadSections(message, selectionBudget);
      if (uploadPlan.sectionYs.length === 0 && message.sections?.length > 0) {
        stats.budgetLimited = 1;
        stats.deferredSections += countMeshMessageSections(message);
        stats.deferredBytes += meshResultPayloadBytes(message);
        deferred.push(message);
        continue;
      }

      const uploadResult = this.meshUploadResult;
      uploadResult.sectionYs = uploadPlan.sectionYs;
      uploadResult.sections = uploadPlan.sections;
      uploadResult.complete = uploadPlan.remainingSectionYs.length === 0;
      uploadResult.provisional = Boolean(job.provisional);
      uploadResult.world = world;
      this.uploadMeshResult(chunk, uploadResult);
      uploadedSections += uploadPlan.sectionYs.length;
      uploadedBytes += uploadPlan.bytes;
      if (uploadSelectionClass === MESH_SELECTION_CLASS_EDIT) {
        stats.immediateFovSections += uploadPlan.sectionYs.length;
        stats.interactiveSections += uploadPlan.sectionYs.length;
        stats.repairSections += uploadPlan.sectionYs.length;
      } else if (uploadSelectionClass === MESH_SELECTION_CLASS_VISIBLE) {
        stats.immediateFovSections += uploadPlan.sectionYs.length;
        stats.repairSections += uploadPlan.sectionYs.length;
      } else if (uploadSelectionClass === MESH_SELECTION_CLASS_REQUIRED_VISIBLE) {
        stats.requiredVisibleSections += uploadPlan.sectionYs.length;
      } else {
        stats.backgroundSections += uploadPlan.sectionYs.length;
      }
      const preloadOrigin = message.preloadMeshOrigin === true ||
        meshJobLane(job) === CHUNK_WORK_LANE_PRELOAD;
      if (preloadOrigin) {
        stats.preloadSections += uploadPlan.sectionYs.length;
        if (
          uploadSelectionClass === MESH_SELECTION_CLASS_REQUIRED_VISIBLE &&
          !chunkInCurrentRenderDistanceScope(this, chunk)
        ) {
          stats.preloadRequiredVisibleSections += uploadPlan.sectionYs.length;
        }
        this.preloadMeshUploaded = (this.preloadMeshUploaded ?? 0) + uploadPlan.sectionYs.length;
      }
      largestBytes = Math.max(largestBytes, uploadPlan.largestBytes);

      if (uploadPlan.remainingSectionYs.length > 0) {
        message.sectionYs = uploadPlan.remainingSectionYs;
        message.sections = uploadPlan.remainingSections;
        stats.budgetLimited = 1;
        stats.deferredSections += uploadPlan.remainingSectionYs.length;
        stats.deferredBytes += meshResultPayloadBytes(message);
        deferred.push(message);
        continue;
      }

      this.meshJobs.delete(key);
      if (job.chunk) job.chunk.meshQueued = false;
    }

    if (deferred.length > 0) {
      this.completedMeshJobs.length = deferred.length;
      for (let index = 0; index < deferred.length; index += 1) {
        this.completedMeshJobs[index] = deferred[index];
      }
    }
    completed.length = 0;
    deferred.length = 0;
    this.meshUploadResult.sectionYs = null;
    this.meshUploadResult.sections = null;
    this.meshUploadResult.complete = true;
    this.meshUploadResult.provisional = false;
    this.meshUploadResult.world = null;
    recordRendererMeshUploadBytes(this, uploadedBytes);
    stats.sections = uploadedSections;
    stats.bytes = uploadedBytes;
    stats.largestBytes = largestBytes;
    stats.timeMs = Math.max(0, currentTimeMs() - uploadStart);
    return stats;
  }

  uploadMeshResult(chunk, result) {
    const requestedSectionYs = uniqueSortedSectionYs(result.sectionYs ?? []);
    const sectionUpload = requestedSectionYs.length > 0;
    const state = sectionUpload ? (chunk.renderState || createChunkRenderState()) : createChunkRenderState();
    const provisional = Boolean(result.provisional);
    const wasDrawable = isChunkTerrainDrawable(chunk);

    if (sectionUpload) {
      for (const sy of requestedSectionYs) {
        disposeChunkSectionState(this, state.sections[sy], { cause: GPU_TERRAIN_RELEASE_CAUSES.MESH_REBUILD });
        state.sections[sy] = null;
      }
    } else {
      this.disposeChunk(chunk, { cause: GPU_TERRAIN_RELEASE_CAUSES.MESH_REBUILD });
    }

    for (const sectionMesh of result.sections || []) {
      const sectionState = {
        opaque: createTrackedDrawBuffer(this),
        transparent: createTrackedDrawBuffer(this),
      };
      const opaque = new Float32Array(sectionMesh.opaque);
      const transparent = new Float32Array(sectionMesh.transparent);
      uploadTrackedDrawBuffer(this, sectionState.opaque, opaque);
      uploadTrackedDrawBuffer(this, sectionState.transparent, transparent);
      sectionState.opaque.naiveVertices = sectionMesh.naiveOpaqueVertices ?? sectionState.opaque.count;
      sectionState.transparent.naiveVertices = sectionMesh.naiveTransparentVertices ?? sectionState.transparent.count;
      sectionState.provisional = provisional;
      state.sections[sectionMesh.sy] = sectionState;
    }

    recomputeChunkRenderCounts(state);
    chunk.renderState = state;
    this.renderedChunks?.add(chunk);
    if (sectionUpload) {
      for (const sy of requestedSectionYs) chunk.clearSectionDirty(sy, SectionDirtyFlag.RENDER);
      if (result.complete !== false && !chunk.hasDirtySections(SectionDirtyFlag.RENDER)) {
        chunk.clearDirty(SectionDirtyFlag.RENDER);
      }
    } else {
      chunk.dirty = false;
    }
    if (result.complete !== false) {
      chunk.meshQueued = false;
      chunk.setLifecycleState(ChunkLifecycleState.MESHED);
    }
    if (provisional) {
      markUploadedProvisionalMeshSections(chunk, requestedSectionYs, result.world);
    } else {
      chunk.clearProvisionalMeshSections?.(requestedSectionYs);
    }
    chunk.recordEditRenderMeshUploaded?.(requestedSectionYs, {
      timeMs: currentTimeMs(),
      frame: this.renderFrameIndex,
    });
    recordDrawableTransition(this, chunk, wasDrawable);
  }

  recordMeshUploadBytes(bytes) {
    recordRendererMeshUploadBytes(this, bytes);
  }

  disposeChunk(chunk, options = {}) {
    const cause = normalizeGpuTerrainReleaseCause(options?.cause);
    const cancelledMeshWork = this.cancelMeshJobForChunk(chunk);
    if (!chunk) return cancelledMeshWork;
    if (cause !== GPU_TERRAIN_RELEASE_CAUSES.MESH_REBUILD) {
      chunk.meshQueued = false;
    }
    this.renderedChunks?.delete(chunk);
    if (!chunk.renderState) return cancelledMeshWork;

    const releasedBytes = chunkTerrainRenderStateBytes(chunk.renderState);
    if (releasedBytes > 0) recordTerrainBufferReleaseQueued(this, releasedBytes, cause);
    for (const sectionState of chunk.renderState.sections || []) {
      disposeChunkSectionState(this, sectionState, { cause });
    }

    chunk.renderState = null;
    return true;
  }

  cancelMeshJobForChunk(chunk) {
    if (!chunk) return false;

    const key = chunkKey(chunk);
    const job = this.meshJobs.get(key);
    const ownsCurrentJob = Boolean(job && job.chunk === chunk);
    const canDropPendingPayloads = !job || ownsCurrentJob;
    const removedCompleted = canDropPendingPayloads
      ? removeCompletedMeshJobsForKey(this, key)
      : 0;
    const removedStagedPreload = canDropPendingPayloads &&
      this.preloadMeshResults?.delete?.(key) === true;
    if (!ownsCurrentJob) {
      if (removedCompleted > 0 || removedStagedPreload) chunk.meshQueued = false;
      return removedCompleted > 0 || removedStagedPreload;
    }

    chunk.meshQueued = false;
    this.meshJobs.delete(key);
    this.meshRetryCooldownFrames?.delete?.(key);
    return true;
  }

  disposeWorld(world) {
    if (!world) return;
    this.clearFrameScratch();
    this.invalidateRenderDistanceScopeCache();
    for (const job of this.meshJobs.values()) {
      if (job.chunk) job.chunk.meshQueued = false;
    }
    this.meshJobs.clear();
    this.meshRetryCooldownFrames?.clear?.();
    this.completedMeshJobs.length = 0;
    this.preloadMeshResults?.clear?.();
    this.meshUploadCompletedScratch.length = 0;
    this.meshUploadDeferred.length = 0;
    this.meshUploadResult.sectionYs = null;
    this.meshUploadResult.sections = null;
    this.meshUploadResult.complete = true;
    this.meshUploadResult.provisional = false;
    this.meshUploadResult.world = null;
    const chunksToDispose = new Set(world.chunks.values());
    for (const chunk of this.renderedChunks ?? []) {
      chunksToDispose.add(chunk);
    }
    for (const chunk of chunksToDispose) {
      this.disposeChunk(chunk, { cause: GPU_TERRAIN_RELEASE_CAUSES.WORLD_CLOSE });
    }
    this.renderedChunks?.clear?.();
  }

  disposeWorkers() {
    for (const job of this.meshJobs.values()) {
      if (job.chunk) job.chunk.meshQueued = false;
    }
    this.meshJobs.clear();
    this.meshRetryCooldownFrames?.clear?.();
    this.completedMeshJobs.length = 0;
    this.preloadMeshResults?.clear?.();
    this.meshUploadCompletedScratch.length = 0;
    this.meshUploadDeferred.length = 0;
    for (const entry of this.meshWorkers.splice(0)) {
      this.noteMeshWorkerShutdownRelease(entry);
      entry.worker?.terminate?.();
    }
    this.updateMeshWorkerAvailability();
    ensureMeshWorkerStats(this);
  }

  drawBuffer(drawBuffer) {
    if (!drawBufferCanDraw(drawBuffer)) return false;

    const gl = this.gl;
    const capabilityStats = ensureWebGlCapabilityStats(this);
    if (drawBuffer.vao) {
      bindVertexArrayObject(this.webglCapabilities, drawBuffer.vao);
      capabilityStats.webglVertexArrayObjectBinds += 1;
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, drawBuffer.buffer);
      capabilityStats.webglVertexAttribPointerCalls += configureTerrainVertexAttributes(gl, this.attribs);
    }
    gl.drawArrays(gl.TRIANGLES, 0, drawBuffer.count);
    if (drawBuffer.vao) bindVertexArrayObject(this.webglCapabilities, null);
    this.lastStats.drawCalls += 1;
    this.lastStats.vertices += drawBuffer.count;
    return true;
  }

  drawArraysInstanced(mode, first, count, instanceCount) {
    const draw = this.webglCapabilities?.instancing?.drawArrays;
    if (typeof draw !== "function") return false;

    const capabilityStats = ensureWebGlCapabilityStats(this);
    draw(mode, first, count, instanceCount);
    capabilityStats.webglInstancedDrawCalls += 1;
    return true;
  }

  canUseInstancedEntityBoxes() {
    return this.supportsWebGl2InstancedEntityBoxes() &&
      Boolean(this.instancedBoxProgram);
  }

  supportsWebGl2InstancedEntityBoxes() {
    return this.webglCapabilities?.contextVersion === 2 &&
      this.webglCapabilities?.instancing?.native === true &&
      this.webglCapabilities?.vertexArrayObjects?.supported === true;
  }

  canDrawInstancedEntityBoxes() {
    return this.canUseInstancedEntityBoxes() &&
      Boolean(this.entityBoxVertexBuffer) &&
      Boolean(this.entityInstanceBuffer) &&
      Boolean(this.entityBoxInstancedVao);
  }

  invalidateFramebuffer(target, attachments, { preserveContents = true } = {}) {
    const invalidate = this.webglCapabilities?.framebufferInvalidation?.invalidate;
    if (
      preserveContents ||
      typeof invalidate !== "function" ||
      !Array.isArray(attachments) ||
      attachments.length === 0
    ) {
      return false;
    }

    const capabilityStats = ensureWebGlCapabilityStats(this);
    invalidate(target, attachments);
    capabilityStats.webglFramebufferInvalidations += 1;
    return true;
  }

  drawTerrainMaterialBatch({
    chunks,
    visibleChunkSections,
    beforeDraw = null,
    pass,
    blend,
  }) {
    if (!Array.isArray(chunks) || chunks.length === 0) return 0;
    let hasDrawableSections = false;
    for (const chunk of chunks) {
      if (countVisibleDrawableSectionsForPass(chunk, visibleChunkSections.get(chunk), pass) > 0) {
        hasDrawableSections = true;
        break;
      }
    }
    if (!hasDrawableSections) return 0;

    const gl = this.gl;
    const stats = this.lastStats;
    const shaderSwitchStart = stats?.shaderProgramSwitches ?? 0;
    const textureSwitchStart = stats?.textureSwitches ?? 0;
    const blendStateStart = stats?.blendStateChanges ?? 0;
    const depthMaskStart = stats?.depthMaskChanges ?? 0;
    const passPrefix = pass === "transparent" ? "terrainTransparent" : "terrainOpaque";
    const passTimeStart = currentTimeMs();

    this.useProgram(this.program);
    beforeDraw?.();
    gl.activeTexture(gl.TEXTURE0);
    this.bindTexture2D(this.atlas);
    if (blend) {
      this.setBlendEnabled(true);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.setDepthMask(false);
    } else {
      this.setBlendEnabled(false);
      this.setDepthMask(true);
    }

    let drawCalls = 0;
    for (const chunk of chunks) {
      drawCalls += this.drawVisibleChunkSections(chunk, visibleChunkSections.get(chunk), pass);
    }

    if (drawCalls > 0) {
      incrementStat(this.lastStats, "materialBatchCount");
      incrementStat(this.lastStats, pass === "transparent"
        ? "terrainTransparentMaterialBatches"
        : "terrainOpaqueMaterialBatches");
    }

    if (blend) {
      this.setDepthMask(true);
      this.setBlendEnabled(false);
    }

    incrementStat(
      stats,
      `${passPrefix}ShaderProgramSwitches`,
      (stats?.shaderProgramSwitches ?? 0) - shaderSwitchStart,
    );
    incrementStat(
      stats,
      `${passPrefix}TextureSwitches`,
      (stats?.textureSwitches ?? 0) - textureSwitchStart,
    );
    incrementStat(
      stats,
      `${passPrefix}BlendStateChanges`,
      (stats?.blendStateChanges ?? 0) - blendStateStart,
    );
    incrementStat(
      stats,
      `${passPrefix}DepthMaskChanges`,
      (stats?.depthMaskChanges ?? 0) - depthMaskStart,
    );
    incrementStat(stats, `${passPrefix}TimeMs`, Math.max(0, currentTimeMs() - passTimeStart));
    return drawCalls;
  }

  drawVisibleChunkSections(chunk, sectionYs, pass) {
    if (!chunk.renderState || !Array.isArray(sectionYs)) return 0;

    let drawn = 0;
    for (const sy of sectionYs) {
      const drawBuffer = chunk.renderState.sections?.[sy]?.[pass];
      if (!drawBuffer || drawBuffer.count === 0) continue;

      if (!this.drawBuffer(drawBuffer)) continue;
      const naiveVertices = drawBuffer.naiveVertices ?? drawBuffer.count;
      incrementStat(this.lastStats, "terrainVertices", drawBuffer.count);
      incrementStat(this.lastStats, "terrainNaiveVertices", naiveVertices);
      incrementStat(this.lastStats, pass === "transparent"
        ? "terrainTransparentVertices"
        : "terrainOpaqueVertices", drawBuffer.count);
      incrementStat(this.lastStats, pass === "transparent"
        ? "terrainTransparentNaiveVertices"
        : "terrainOpaqueNaiveVertices", naiveVertices);
      incrementStat(this.lastStats, "naiveVertices", naiveVertices);
      incrementStat(this.lastStats, "terrainDrawCalls");
      incrementStat(this.lastStats, pass === "transparent"
        ? "terrainTransparentDrawCalls"
        : "terrainOpaqueDrawCalls");
      drawn += 1;
    }
    return drawn;
  }

  drawSelection(target) {
    const gl = this.gl;
    const e = 0.002;
    const x0 = target.x - e;
    const y0 = target.y - e;
    const z0 = target.z - e;
    const x1 = target.x + 1 + e;
    const y1 = target.y + 1 + e;
    const z1 = target.z + 1 + e;
    const lines = writeBoxLineVertices(this.selectionLineVertices, x0, y0, z0, x1, y1, z1);

    this.useProgram(this.lineProgram);
    const uniformStart = currentTimeMs();
    gl.uniformMatrix4fv(this.lineUniforms.viewProjection, false, this.viewProjection);
    gl.uniform4f(this.lineUniforms.color, 0, 0, 0, 0.85);
    recordUniformUpdates(this, 2, uniformStart);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, lines, gl.DYNAMIC_DRAW);
    this.lineBufferBytes = lines.byteLength;
    this.bindLineLayout(this.lineBufferVao);
    const count = lines.length / 3;
    gl.drawArrays(gl.LINES, 0, count);
    this.unbindLineLayout(this.lineBufferVao);
    this.lastStats.drawCalls += 1;
    this.lastStats.materialBatchCount += 1;
    this.lastStats.vertices += count;
  }

  drawBreakOverlay(target, stage = 0) {
    const gl = this.gl;
    const e = 0.004;
    const x0 = target.x - e;
    const y0 = target.y - e;
    const z0 = target.z - e;
    const x1 = target.x + 1 + e;
    const y1 = target.y + 1 + e;
    const z1 = target.z + 1 + e;
    const crackCount = Math.max(1, Math.min(10, Math.floor(stage) + 1));
    const lines = this.breakOverlayLineVertices;
    let offset = 0;

    for (let i = 0; i < crackCount; i += 1) {
      const t = (i + 1) / 11;
      const s = ((i * 5) % 10 + 1) / 11;
      switch (i % 6) {
        case 0:
          offset = writeLineVertices(lines, offset, x0 + t, y0 + s, z0, x0 + s, y0 + t, z0);
          break;
        case 1:
          offset = writeLineVertices(lines, offset, x1 - t, y0 + s, z1, x1 - s, y0 + t, z1);
          break;
        case 2:
          offset = writeLineVertices(lines, offset, x0, y0 + t, z0 + s, x0, y0 + s, z0 + t);
          break;
        case 3:
          offset = writeLineVertices(lines, offset, x1, y0 + t, z1 - s, x1, y0 + s, z1 - t);
          break;
        case 4:
          offset = writeLineVertices(lines, offset, x0 + t, y1, z0 + s, x0 + s, y1, z0 + t);
          break;
        default:
          offset = writeLineVertices(lines, offset, x0 + t, y0, z1 - s, x0 + s, y0, z1 - t);
          break;
      }
    }
    const lineView = this.breakOverlayLineViews[crackCount - 1] ?? lines;

    this.useProgram(this.lineProgram);
    const uniformStart = currentTimeMs();
    gl.uniformMatrix4fv(this.lineUniforms.viewProjection, false, this.viewProjection);
    gl.uniform4f(this.lineUniforms.color, 0.02, 0.02, 0.02, 0.95);
    recordUniformUpdates(this, 2, uniformStart);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, lineView, gl.DYNAMIC_DRAW);
    this.lineBufferBytes = lineView.byteLength;
    this.bindLineLayout(this.lineBufferVao);
    const count = lineView.length / 3;
    gl.drawArrays(gl.LINES, 0, count);
    this.unbindLineLayout(this.lineBufferVao);
    this.lastStats.drawCalls += 1;
    this.lastStats.materialBatchCount += 1;
    this.lastStats.vertices += count;
  }

  ensureEntityInstanceCapacity(instanceCount) {
    const requiredFloats = instanceCount * ENTITY_BOX_INSTANCE_FLOATS;
    if (this.entityInstanceData.length >= requiredFloats) return;

    let nextLength = this.entityInstanceData.length || ENTITY_BOX_INSTANCE_FLOATS;
    while (nextLength < requiredFloats) nextLength *= 2;
    const nextData = new Float32Array(nextLength);
    nextData.set(this.entityInstanceData);
    this.entityInstanceData = nextData;
  }

  ensureEntityModelVertexCapacity(partCount) {
    const requiredFloats = Math.max(0, partCount | 0) * ENTITY_MODEL_CUBOID_FLOATS;
    if (this.entitySolidVertices.length >= requiredFloats) return;

    let nextLength = this.entitySolidVertices.length || ENTITY_MODEL_CUBOID_FLOATS;
    while (nextLength < requiredFloats) nextLength *= 2;
    const nextVertices = new Float32Array(nextLength);
    nextVertices.set(this.entitySolidVertices);
    this.entitySolidVertices = nextVertices;
    this.entitySolidUploadViews.length = 0;
  }

  entityModelUploadView(partCount) {
    const count = Math.max(0, partCount | 0);
    const end = count * ENTITY_MODEL_CUBOID_FLOATS;
    let view = this.entitySolidUploadViews[count];
    if (!view || view.buffer !== this.entitySolidVertices.buffer || view.length !== end) {
      view = this.entitySolidVertices.subarray(0, end);
      this.entitySolidUploadViews[count] = view;
    }
    return view;
  }

  queueInstancedEntity(renderState) {
    if (!this.canDrawInstancedEntityBoxes() || !renderState?.position || !renderState?.aabb) {
      return false;
    }
    if (this.entityInstanceCount >= ENTITY_BOX_MAX_INSTANCE_CAPACITY) return false;

    const nextCount = this.entityInstanceCount + 1;
    this.ensureEntityInstanceCapacity(nextCount);
    const data = this.entityInstanceData;
    const offset = this.entityInstanceCount * ENTITY_BOX_INSTANCE_FLOATS;
    const [px, py, pz] = renderState.position;
    const aabb = renderState.aabb;
    const color = renderState.color || DEFAULT_ENTITY_BOX_COLOR;
    const brightness = entityRenderBrightness(renderState);

    data[offset] = px + aabb.min[0];
    data[offset + 1] = py + aabb.min[1];
    data[offset + 2] = pz + aabb.min[2];
    data[offset + 3] = px + aabb.max[0];
    data[offset + 4] = py + aabb.max[1];
    data[offset + 5] = pz + aabb.max[2];
    data[offset + 6] = litEntityColorComponent(color, 0, DEFAULT_ENTITY_BOX_COLOR[0], brightness);
    data[offset + 7] = litEntityColorComponent(color, 1, DEFAULT_ENTITY_BOX_COLOR[1], brightness);
    data[offset + 8] = litEntityColorComponent(color, 2, DEFAULT_ENTITY_BOX_COLOR[2], brightness);
    data[offset + 9] = colorComponent(color, 3, DEFAULT_ENTITY_BOX_COLOR[3]);
    this.entityInstanceCount = nextCount;
    return true;
  }

  flushInstancedEntityBatch() {
    const instanceCount = this.entityInstanceCount;
    if (instanceCount === 0) return false;
    this.entityInstanceCount = 0;
    if (!this.canDrawInstancedEntityBoxes()) return false;

    const gl = this.gl;
    const uploadFloats = instanceCount * ENTITY_BOX_INSTANCE_FLOATS;
    const uploadView = this.entityInstanceData.subarray(0, uploadFloats);
    this.useProgram(this.instancedBoxProgram);
    this.setBlendEnabled(false);
    this.setDepthMask(true);
    const uniformStart = currentTimeMs();
    gl.uniformMatrix4fv(this.instancedBoxUniforms.viewProjection, false, this.viewProjection);
    recordUniformUpdates(this, 1, uniformStart);
    const capabilityStats = ensureWebGlCapabilityStats(this);
    bindVertexArrayObject(this.webglCapabilities, this.entityBoxInstancedVao);
    capabilityStats.webglVertexArrayObjectBinds += 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.entityInstanceBuffer);
    const uploadStart = currentTimeMs();
    gl.bufferData(gl.ARRAY_BUFFER, uploadView, gl.DYNAMIC_DRAW);
    this.entityInstanceBufferBytes = uploadView.byteLength;
    const uploadTimeMs = Math.max(0, currentTimeMs() - uploadStart);
    const drawn = this.drawArraysInstanced(gl.LINES, 0, UNIT_BOX_LINE_VERTEX_COUNT, instanceCount);
    bindVertexArrayObject(this.webglCapabilities, null);
    if (!drawn) return false;

    this.lastStats.drawCalls += 1;
    this.lastStats.materialBatchCount += 1;
    this.lastStats.vertices += UNIT_BOX_LINE_VERTEX_COUNT * instanceCount;
    this.lastStats.entityInstancedBatches += 1;
    this.lastStats.entityInstancedInstances += instanceCount;
    this.lastStats.entityInstancedUploadBytes += uploadView.byteLength;
    this.lastStats.entityInstancedUploadTimeMs += uploadTimeMs;
    return true;
  }

  drawEntityModel(renderState) {
    if (!renderState?.position || !Array.isArray(renderState.modelParts)) return false;

    const gl = this.gl;
    const [px, py, pz] = renderState.position;
    const tint = renderState.modelTint;
    const yaw = Number.isFinite(renderState.yaw) ? renderState.yaw : 0;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const walkPhase = Number.isFinite(renderState.walkPhase) ? renderState.walkPhase : 0;
    const walkAmount = Math.max(0, Math.min(1, Number(renderState.walkAmount) || 0));
    const brightness = entityRenderBrightness(renderState);
    this.ensureEntityModelVertexCapacity(renderState.modelParts.length);

    const vertices = this.entitySolidVertices;
    let offset = 0;
    let partCount = 0;
    for (const part of renderState.modelParts) {
      if (!isRenderableModelPart(part)) continue;
      let offsetY = 0;
      let offsetZ = 0;
      if (walkAmount > 0 && Number.isFinite(part.walkPhase)) {
        const walkScale = finiteOrDefault(part.walkScale, 1);
        const swing = Math.sin(walkPhase + part.walkPhase) * walkAmount * walkScale;
        offsetZ = swing * 0.07;
        offsetY = Math.abs(swing) * 0.018;
      }

      const color = tint || part.color || renderState.color || DEFAULT_ENTITY_BOX_COLOR;
      offset = writeColoredTransformedCuboidTriangleVertices(
        vertices,
        offset,
        px,
        py,
        pz,
        cosYaw,
        sinYaw,
        part.minX,
        part.minY + offsetY,
        part.minZ + offsetZ,
        part.maxX,
        part.maxY + offsetY,
        part.maxZ + offsetZ,
        litEntityColorComponent(color, 0, DEFAULT_ENTITY_BOX_COLOR[0], brightness),
        litEntityColorComponent(color, 1, DEFAULT_ENTITY_BOX_COLOR[1], brightness),
        litEntityColorComponent(color, 2, DEFAULT_ENTITY_BOX_COLOR[2], brightness),
        colorComponent(color, 3, DEFAULT_ENTITY_BOX_COLOR[3]),
      );
      partCount += 1;
    }

    if (partCount === 0) return false;

    const uploadView = this.entityModelUploadView(partCount);
    this.useProgram(this.entityModelProgram);
    this.setBlendEnabled(false);
    this.setDepthMask(true);
    const uniformStart = currentTimeMs();
    gl.uniformMatrix4fv(this.entityModelUniforms.viewProjection, false, this.viewProjection);
    recordUniformUpdates(this, 1, uniformStart);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.entitySolidBuffer);
    this.bindEntityModelLayout(this.entitySolidBufferVao);
    const uploadStart = currentTimeMs();
    gl.bufferData(gl.ARRAY_BUFFER, uploadView, gl.DYNAMIC_DRAW);
    const uploadTimeMs = Math.max(0, currentTimeMs() - uploadStart);
    gl.drawArrays(gl.TRIANGLES, 0, ENTITY_MODEL_VERTEX_COUNT * partCount);
    this.unbindEntityModelLayout(this.entitySolidBufferVao);

    this.entitySolidBufferBytes = uploadView.byteLength;
    this.lastStats.drawCalls += 1;
    this.lastStats.materialBatchCount += 1;
    this.lastStats.vertices += ENTITY_MODEL_VERTEX_COUNT * partCount;
    this.lastStats.entityModelDrawCalls += 1;
    this.lastStats.entityModelParts += partCount;
    this.lastStats.entityModelUploadBytes += uploadView.byteLength;
    this.lastStats.entityModelUploadTimeMs += uploadTimeMs;
    return true;
  }

  drawItemEntityIcon(renderState) {
    if (!renderState?.position || !renderState.itemTextureId || !this.itemEntityIconDrawBuffer?.buffer) {
      return false;
    }

    const gl = this.gl;
    const drawBuffer = this.itemEntityIconDrawBuffer;
    const vertexCount = writeItemEntityIconVertices(
      this.itemEntityIconVertices,
      renderState,
      this.entityRenderCamera,
      getTextureIndex(renderState.itemTextureId),
    );
    if (vertexCount <= 0) return false;

    const uploadView = this.itemEntityIconVertices.subarray(0, vertexCount * FLOATS_PER_VERTEX);
    this.useProgram(this.program);
    this.itemEntityTerrainUniforms?.();
    gl.activeTexture(gl.TEXTURE0);
    this.bindTexture2D(this.atlas);
    this.setBlendEnabled(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.setDepthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, drawBuffer.buffer);
    const uploadStart = currentTimeMs();
    gl.bufferData(gl.ARRAY_BUFFER, uploadView, gl.DYNAMIC_DRAW);
    const uploadTimeMs = Math.max(0, currentTimeMs() - uploadStart);
    drawBuffer.count = vertexCount;
    drawBuffer.bytes = uploadView.byteLength;
    this.itemEntityIconBufferBytes = uploadView.byteLength;
    const drawn = this.drawBuffer(drawBuffer);
    this.setDepthMask(true);
    this.setBlendEnabled(false);
    if (!drawn) return false;

    this.lastStats.materialBatchCount += 1;
    this.lastStats.entityItemIconDrawCalls += 1;
    this.lastStats.entityItemIconVertices += vertexCount;
    this.lastStats.entityItemIconUploadBytes += uploadView.byteLength;
    this.lastStats.entityItemIconUploadTimeMs += uploadTimeMs;
    return true;
  }

  drawEntity(renderState) {
    if (!renderState?.position || !renderState?.aabb) return;

    const gl = this.gl;
    const [px, py, pz] = renderState.position;
    const x0 = px + renderState.aabb.min[0];
    const y0 = py + renderState.aabb.min[1];
    const z0 = pz + renderState.aabb.min[2];
    const x1 = px + renderState.aabb.max[0];
    const y1 = py + renderState.aabb.max[1];
    const z1 = pz + renderState.aabb.max[2];
    const lines = writeBoxLineVertices(this.entityLineVertices, x0, y0, z0, x1, y1, z1);
    const color = renderState.color || DEFAULT_ENTITY_BOX_COLOR;
    const brightness = entityRenderBrightness(renderState);

    this.useProgram(this.lineProgram);
    this.setBlendEnabled(false);
    this.setDepthMask(true);
    const uniformStart = currentTimeMs();
    gl.uniformMatrix4fv(this.lineUniforms.viewProjection, false, this.viewProjection);
    gl.uniform4f(
      this.lineUniforms.color,
      litEntityColorComponent(color, 0, DEFAULT_ENTITY_BOX_COLOR[0], brightness),
      litEntityColorComponent(color, 1, DEFAULT_ENTITY_BOX_COLOR[1], brightness),
      litEntityColorComponent(color, 2, DEFAULT_ENTITY_BOX_COLOR[2], brightness),
      colorComponent(color, 3, 0.9),
    );
    recordUniformUpdates(this, 2, uniformStart);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    const uploadStart = currentTimeMs();
    gl.bufferData(gl.ARRAY_BUFFER, lines, gl.DYNAMIC_DRAW);
    const uploadTimeMs = Math.max(0, currentTimeMs() - uploadStart);
    this.lineBufferBytes = lines.byteLength;
    this.bindLineLayout(this.lineBufferVao);
    const count = lines.length / 3;
    gl.drawArrays(gl.LINES, 0, count);
    this.unbindLineLayout(this.lineBufferVao);
    this.lastStats.drawCalls += 1;
    this.lastStats.materialBatchCount += 1;
    this.lastStats.vertices += count;
    this.lastStats.entityFallbackDrawCalls += 1;
    this.lastStats.entityFallbackUploadBytes += lines.byteLength;
    this.lastStats.entityFallbackUploadTimeMs += uploadTimeMs;
  }

  drawClouds(camera, timeOfDay = 0) {
    const count = writeCloudVertices(this.cloudVertices, camera, timeOfDay);
    if (count === 0) return;

    const gl = this.gl;
    this.useProgram(this.lineProgram);
    const uniformStart = currentTimeMs();
    gl.uniformMatrix4fv(this.lineUniforms.viewProjection, false, this.viewProjection);
    gl.uniform4f(this.lineUniforms.color, 1, 1, 1, 0.32);
    recordUniformUpdates(this, 2, uniformStart);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.cloudVertices, gl.DYNAMIC_DRAW);
    this.cloudBufferBytes = this.cloudVertices.byteLength;
    this.bindLineLayout(this.cloudBufferVao);
    this.setBlendEnabled(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.setDepthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    this.unbindLineLayout(this.cloudBufferVao);
    this.setDepthMask(true);
    this.setBlendEnabled(false);
    this.lastStats.drawCalls += 1;
    this.lastStats.materialBatchCount += 1;
    this.lastStats.cloudDrawCalls += 1;
    this.lastStats.cloudVertices += count;
    this.lastStats.vertices += count;
  }

  drawSkyObjects(camera, world, skyBrightness = 1) {
    const ranges = this.skyObjectRanges;
    const count = writeSkyObjectVertices(
      this.skyObjectVertices,
      ranges,
      camera,
      world?.timeOfDay ?? 0,
      skyBrightness,
      typeof world?.getWeatherIntensity === "function" ? world.getWeatherIntensity() : 0,
    );
    if (count === 0) return;

    const gl = this.gl;
    const uploadView = cachedFloatView(
      this.skyObjectVertices,
      this.skyObjectUploadViews,
      count * 3,
    );
    this.useProgram(this.lineProgram);
    const uniformStart = currentTimeMs();
    gl.uniformMatrix4fv(this.lineUniforms.viewProjection, false, this.viewProjection);
    recordUniformUpdates(this, 1, uniformStart);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyObjectBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, uploadView, gl.DYNAMIC_DRAW);
    this.skyObjectBufferBytes = uploadView.byteLength;
    this.bindLineLayout(this.skyObjectBufferVao);
    gl.disable(gl.DEPTH_TEST);
    this.setDepthMask(false);
    this.setBlendEnabled(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    let drawCalls = 0;
    if (ranges.sunCount > 0) {
      gl.uniform4f(this.lineUniforms.color, 1, 0.86, 0.35, 0.96);
      gl.drawArrays(gl.TRIANGLES, ranges.sunStart, ranges.sunCount);
      drawCalls += 1;
    }
    if (ranges.moonCount > 0) {
      gl.uniform4f(this.lineUniforms.color, 0.78, 0.86, 1, 0.82);
      gl.drawArrays(gl.TRIANGLES, ranges.moonStart, ranges.moonCount);
      drawCalls += 1;
    }
    if (ranges.starCount > 0) {
      gl.uniform4f(this.lineUniforms.color, 0.92, 0.95, 1, ranges.starAlpha);
      gl.drawArrays(gl.TRIANGLES, ranges.starStart, ranges.starCount);
      drawCalls += 1;
    }

    this.unbindLineLayout(this.skyObjectBufferVao);
    this.setBlendEnabled(false);
    this.setDepthMask(true);
    gl.enable(gl.DEPTH_TEST);
    this.lastStats.drawCalls += drawCalls;
    this.lastStats.materialBatchCount += drawCalls;
    this.lastStats.skyObjectDrawCalls += drawCalls;
    this.lastStats.skyObjectVertices += count;
    this.lastStats.starVertices += ranges.starCount;
    this.lastStats.vertices += count;
  }

  drawPrecipitation(camera, world) {
    const weather = typeof world?.getWeatherState === "function"
      ? world.getWeatherState(this.weatherStateScratch)
      : null;
    const intensity = Number(weather?.intensity ?? 0);
    this.lastStats.weatherEnabled = true;
    this.lastStats.weatherActive = Boolean(weather?.precipitation);
    this.lastStats.weatherIntensity = intensity;
    if (!weather?.precipitation || intensity <= 0.02) return;

    const ranges = this.precipitationRanges;
    const count = writePrecipitationVertices(
      this.precipitationVertices,
      ranges,
      camera,
      world,
      weather,
      this.precipitationColumnModes,
    );
    if (count === 0) return;

    const gl = this.gl;
    const uploadView = cachedFloatView(
      this.precipitationVertices,
      this.precipitationUploadViews,
      count * 3,
    );
    this.useProgram(this.lineProgram);
    const uniformStart = currentTimeMs();
    gl.uniformMatrix4fv(this.lineUniforms.viewProjection, false, this.viewProjection);
    recordUniformUpdates(this, 1, uniformStart);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.precipitationBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, uploadView, gl.DYNAMIC_DRAW);
    this.precipitationBufferBytes = uploadView.byteLength;
    this.bindLineLayout(this.precipitationBufferVao);
    this.setDepthMask(false);
    this.setBlendEnabled(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    let drawCalls = 0;
    if (ranges.rainCount > 0) {
      gl.uniform4f(this.lineUniforms.color, 0.48, 0.62, 0.86, 0.55 * intensity);
      gl.drawArrays(gl.LINES, ranges.rainStart, ranges.rainCount);
      drawCalls += 1;
    }
    if (ranges.snowCount > 0) {
      gl.uniform4f(this.lineUniforms.color, 0.92, 0.96, 1, 0.72 * intensity);
      gl.drawArrays(gl.LINES, ranges.snowStart, ranges.snowCount);
      drawCalls += 1;
    }

    this.unbindLineLayout(this.precipitationBufferVao);
    this.setDepthMask(true);
    this.setBlendEnabled(false);
    this.lastStats.drawCalls += drawCalls;
    this.lastStats.materialBatchCount += drawCalls;
    this.lastStats.precipitationDrawCalls += drawCalls;
    this.lastStats.precipitationVertices += count;
    this.lastStats.rainVertices += ranges.rainCount;
    this.lastStats.snowVertices += ranges.snowCount;
    this.lastStats.vertices += count;
  }

  updateGpuRenderTargetEstimate(canvasSize) {
    this.gpuRenderTargetBytes = estimateDefaultRenderTargetBytes(canvasSize, this.contextAttributes);
  }

  bindLineLayout(vao) {
    const capabilityStats = ensureWebGlCapabilityStats(this);
    if (vao) {
      bindVertexArrayObject(this.webglCapabilities, vao);
      capabilityStats.webglVertexArrayObjectBinds += 1;
      return;
    }

    capabilityStats.webglVertexAttribPointerCalls += configureLineVertexAttributes(
      this.gl,
      this.lineAttribs,
    );
  }

  unbindLineLayout(vao) {
    if (vao) bindVertexArrayObject(this.webglCapabilities, null);
  }

  bindEntityModelLayout(vao) {
    const capabilityStats = ensureWebGlCapabilityStats(this);
    if (vao) {
      bindVertexArrayObject(this.webglCapabilities, vao);
      capabilityStats.webglVertexArrayObjectBinds += 1;
      return;
    }

    capabilityStats.webglVertexAttribPointerCalls += configureEntityModelVertexAttributes(
      this.gl,
      this.entityModelAttribs,
    );
  }

  unbindEntityModelLayout(vao) {
    if (vao) bindVertexArrayObject(this.webglCapabilities, null);
  }

  gpuDynamicBufferBytes() {
    return (
      (this.lineBufferBytes ?? 0) +
      (this.cloudBufferBytes ?? 0) +
      (this.skyObjectBufferBytes ?? 0) +
      (this.precipitationBufferBytes ?? 0) +
      (this.entitySolidBufferBytes ?? 0) +
      (this.itemEntityIconBufferBytes ?? 0) +
      (this.entityBoxVertexBufferBytes ?? 0) +
      (this.entityInstanceBufferBytes ?? 0)
    );
  }

  gpuTotalBytes() {
    return (
      (this.gpuTerrainBufferBytes ?? 0) +
      this.gpuDynamicBufferBytes() +
      (this.gpuTextureBytes ?? 0) +
      (this.gpuFramebufferBytes ?? 0) +
      (this.gpuRenderTargetBytes ?? 0)
    );
  }

  refreshGpuStats() {
    if (!this.lastStats) return;

    this.lastStats.gpuTerrainBufferBytes = this.gpuTerrainBufferBytes ?? 0;
    this.lastStats.gpuTerrainBufferCount = this.gpuTerrainBufferCount ?? 0;
    const preserveFrameRelease = this.gpuTerrainBufferFrameReleaseStatsValid === true;
    writeGpuTerrainReleaseStats(this.lastStats, this, {
      resetFrame: false,
      preserveFrameRelease,
    });
    this.lastStats.gpuTerrainBufferReleasedBytes = preserveFrameRelease
      ? Math.max(
        this.lastStats.gpuTerrainBufferReleasedBytes ?? 0,
        this.gpuTerrainBufferReleasedBytes ?? 0,
      )
      : (this.gpuTerrainBufferReleasedBytes ?? 0);
    this.lastStats.gpuTerrainBufferReleasedBytesTotal = this.gpuTerrainBufferReleasedBytesTotal ?? 0;
    this.lastStats.gpuDynamicBufferBytes = this.gpuDynamicBufferBytes();
    this.lastStats.gpuTextureBytes = this.gpuTextureBytes ?? 0;
    this.lastStats.gpuTextureCount = this.gpuTextureCount ?? 0;
    this.lastStats.atlasCount = this.atlasCount ?? 0;
    this.lastStats.atlasBuildCount = this.atlasBuildCount ?? 0;
    this.lastStats.atlasRebuildCount = this.atlasRebuildCount ?? 0;
    this.lastStats.atlasBuildTimeMs = this.atlasBuildTimeMs ?? 0;
    this.lastStats.textureUploadEvents = this.textureUploadEvents ?? 0;
    this.lastStats.textureUploadBytes = this.textureUploadBytes ?? 0;
    this.lastStats.textureUploadTimeMs = this.textureUploadTimeMs ?? 0;
    this.lastStats.textureUploadLargestBytes = this.textureUploadLargestBytes ?? 0;
    this.lastStats.textureStorageAllocations = this.textureStorageAllocations ?? 0;
    this.lastStats.textureImageAllocations = this.textureImageAllocations ?? 0;
    this.lastStats.textureSubImageUploads = this.textureSubImageUploads ?? 0;
    this.lastStats.gpuFramebufferBytes = this.gpuFramebufferBytes ?? 0;
    this.lastStats.gpuFramebufferCount = this.gpuFramebufferCount ?? 0;
    this.lastStats.gpuRenderTargetBytes = this.gpuRenderTargetBytes ?? 0;
    this.lastStats.gpuRenderTargetCount = this.gpuRenderTargetCount ?? 0;
    this.lastStats.gpuTotalBytes = this.gpuTotalBytes();
    this.lastStats.webglContextLossCount = this.webglContextLossCount ?? 0;
    this.lastStats.webglContextRestoreAttempts = this.webglContextRestoreAttempts ?? 0;
    this.lastStats.webglContextRestoreCount = this.webglContextRestoreCount ?? 0;
    this.lastStats.webglContextRestoreFailures = this.webglContextRestoreFailures ?? 0;
    this.lastStats.webglContextRestoreTimeMs = this.webglContextRestoreTimeMs ?? 0;
    this.lastStats.webglContextLost = this.webglContextLost ?? false;
    this.lastStats.webglContextLastRestorePrograms = this.webglContextLastRestorePrograms ?? 0;
    this.lastStats.webglContextLastRestoreDynamicBuffers = this.webglContextLastRestoreDynamicBuffers ?? 0;
    this.lastStats.webglContextLastRestoreTextures = this.webglContextLastRestoreTextures ?? 0;
    this.lastStats.webglContextLastRestoreAtlases = this.webglContextLastRestoreAtlases ?? 0;
    this.lastStats.webglContextLastRestoreTerrainBuffers = this.webglContextLastRestoreTerrainBuffers ?? 0;
    this.lastStats.webglContextLastRestoreTerrainBytes = this.webglContextLastRestoreTerrainBytes ?? 0;
    this.lastStats.webglContextLastRestoreVaos = this.webglContextLastRestoreVaos ?? 0;
    this.lastStats.webglContextLastRestoreRenderTargets = this.webglContextLastRestoreRenderTargets ?? 0;
    const contextAttributes = this.contextAttributes ?? WEBGL_CONTEXT_ATTRIBUTES;
    this.lastStats.contextAlpha = boolToNumber(contextAttributes.alpha);
    this.lastStats.contextAntialias = boolToNumber(contextAttributes.antialias);
    this.lastStats.contextDepth = boolToNumber(contextAttributes.depth);
    this.lastStats.contextStencil = boolToNumber(contextAttributes.stencil);
    this.lastStats.contextPreserveDrawingBuffer = boolToNumber(contextAttributes.preserveDrawingBuffer);
    this.lastStats.contextPowerPreference = contextAttributes.powerPreference;
    this.lastStats.contextPowerPreferenceHighPerformance = boolToNumber(
      contextAttributes.powerPreference === "high-performance",
    );
    Object.assign(this.lastStats, this.webglCapabilityStats ?? createWebGlCapabilityStats());
  }

  collectGpuResourceLifetimeDiagnostics(world = null) {
    const diagnostics = createGpuTerrainLifetimeDiagnostics();
    const renderedChunks = this.renderedChunks ?? new Set();
    const worldChunkValues = world?.chunks instanceof Map ? new Set(world.chunks.values()) : null;

    for (const chunk of renderedChunks) {
      const bytes = chunkTerrainRenderStateBytes(chunk?.renderState);
      if (bytes <= 0) {
        if (chunk?.renderState) diagnostics.gpuTerrainBufferStaleChunks += 1;
        continue;
      }
      const activityClass = gpuTerrainActivityClass(chunk);
      addGpuTerrainActivityBytes(diagnostics, activityClass, bytes);
      if (worldChunkValues && !worldChunkValues.has(chunk)) {
        diagnostics.gpuTerrainBufferOrphanedChunks += 1;
        diagnostics.gpuTerrainBufferOrphanedBytes += bytes;
      }
    }

    if (worldChunkValues) {
      for (const chunk of worldChunkValues) {
        if (renderedChunks.has(chunk)) continue;
        const bytes = chunkTerrainRenderStateBytes(chunk?.renderState);
        if (bytes <= 0) continue;
        diagnostics.gpuTerrainBufferStaleChunks += 1;
        diagnostics.gpuTerrainBufferStaleBytes += bytes;
      }
    }

    if (this.lastStats) Object.assign(this.lastStats, diagnostics);
    return diagnostics;
  }

  getStats() {
    this.refreshGpuStats();
    const workerStats = ensureMeshWorkerStats(this);
    return {
      ...this.lastStats,
      meshWorkerInFlight: workerStats.inFlight,
      meshWorkerCount: workerStats.workerCount,
      meshWorkerBusyWorkers: workerStats.busyWorkers,
      meshWorkerMaxWorkers: workerStats.maxWorkers,
      meshWorkerHardwareConcurrency: workerStats.hardwareConcurrency,
      meshWorkerCacheEntries: workerStats.cacheEntries,
      meshWorkerCacheLimit: workerStats.cacheLimit,
      meshWorkerCachePressure: workerStats.cachePressure,
      meshWorkerCacheEvictions: workerStats.cacheEvictions,
      meshWorkerShutdownReleases: workerStats.shutdownReleases,
      meshWorkerExecutionTimeMs: workerStats.workerExecutionTimeMs ?? 0,
      meshWorkerLargestExecutionTimeMs: workerStats.largestWorkerExecutionTimeMs ?? 0,
      meshWorkerCopiedBytes: workerStats.copiedBytes,
      meshWorkerStaleResults: workerStats.staleResults,
      meshStaleRequeueNeeded: workerStats.staleRequeueNeeded,
      meshWorkerStaleCurrentJobResults: workerStats.staleCurrentJobResults,
      meshWorkerStaleOlderJobResults: workerStats.staleOlderJobResults,
      meshWorkerFailures: workerStats.failures,
      meshWorkerCreationFailures: workerStats.creationFailures,
      meshWorkerUnavailableAttempts: workerStats.unavailableAttempts,
      meshWorkerFallbackRuns: workerStats.fallbackRuns,
      meshWorkerRequiredVisibleFallbackRuns: workerStats.requiredVisibleFallbackRuns,
      meshWorkerRequiredVisibleFallbackSections: workerStats.requiredVisibleFallbackSections,
      meshWorkerRecoveryAttempts: workerStats.recoveryAttempts,
      meshWorkerRecoverySuccesses: workerStats.recoverySuccesses,
      meshWorkerAvailabilityWarning: meshWorkerAvailabilityWarning(this, workerStats),
      meshWorkerTransferredBytes: workerStats.transferredBytes,
      meshWorkerReturnedBytes: workerStats.returnedBytes,
      meshWorkerClonedBytes: workerStats.clonedBytes,
      meshWorkerDiscardedStaleBytes: workerStats.discardedStaleBytes,
    };
  }

  hasPendingMeshUploadForChunk(cx, cz) {
    const key = `${cx},${cz}`;
    const job = this.meshJobs.get(key);
    if (!job) return false;
    for (const message of this.completedMeshJobs) {
      if (
        message?.cx === cx &&
        message?.cz === cz &&
        message.jobId === job.jobId &&
        job.meshVersion === message.meshVersion &&
        isMeshMessageSchemaCurrent(job, message) &&
        isMeshSnapshotVersionCurrent(job, message)
      ) {
        return true;
      }
    }
    const staged = this.preloadMeshResults?.get?.(key);
    if (
      staged?.message?.cx === cx &&
      staged.message.cz === cz &&
      staged.message.jobId === job.jobId &&
      job.meshVersion === staged.message.meshVersion &&
      isMeshMessageSchemaCurrent(job, staged.message) &&
      isMeshSnapshotVersionCurrent(job, staged.message)
    ) {
      return true;
    }
    return false;
  }
}

function removeCompletedMeshJobsForKey(renderer, key) {
  const queue = renderer?.completedMeshJobs;
  if (!Array.isArray(queue) || queue.length === 0) return 0;

  let write = 0;
  let removed = 0;
  for (let read = 0; read < queue.length; read += 1) {
    const message = queue[read];
    if (`${message?.cx},${message?.cz}` === key) {
      removed += 1;
      continue;
    }
    queue[write] = message;
    write += 1;
  }
  queue.length = write;
  return removed;
}

export function canMeshChunk(chunk) {
  const options = arguments.length > 1 ? arguments[1] : {};
  return Boolean(
    chunk &&
    (canUploadMeshResult(chunk, options) || canUploadMeshResult(chunk, { ...options, provisional: true })) &&
    !chunk.meshQueued &&
    chunkHasMeshWork(chunk),
  );
}

export function shouldMeshChunkForVisibleSections(chunk, sectionYs, options = {}) {
  if (!canMeshChunk(chunk, options)) return false;
  if (Array.isArray(sectionYs) && sectionYs.length > 0) return true;
  if (!chunk.renderState) return true;
  return Boolean(chunk.renderState && chunk.hasDirtySections?.(SectionDirtyFlag.RENDER));
}

function canUploadMeshResult(chunk, options = {}) {
  const { provisional = false } = options;
  return Boolean(
    chunk &&
    (chunk.dirty || !chunk.renderState || chunkHasCountOnlyTerrainRenderState(chunk)) &&
    isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT) &&
    (
      provisional
        ? getProvisionalMeshSectionYs(chunk, options).length > 0
        : getMeshSectionYs(chunk, options).length > 0
    )
  );
}

function chunkHasMeshWork(chunk) {
  if (!chunk) return false;
  if (chunk.renderState && chunk.hasDirtySections?.(SectionDirtyFlag.RENDER)) return true;

  return getRenderableSectionYsForRenderer(chunk).length > 0;
}

function canBuildProvisionalMeshChunk(chunk) {
  return Boolean(
    chunk &&
    chunk.renderState &&
    chunk.lightDirty &&
    getProvisionalMeshSectionYs(chunk).length > 0,
  );
}

function getProvisionalMeshSectionYs(chunk, options = {}) {
  if (Array.isArray(options.sectionYs)) {
    return uniqueSortedSectionYs(options.sectionYs).filter((sy) => {
      const section = chunk?.getSection?.(sy);
      return Boolean(
        (section && section.nonAirCount > 0) ||
        isProvisionalMeshClearSection(chunk, sy)
      );
    });
  }
  return uniqueSortedSectionYs(
    chunk?.getDirtySectionYsByReason?.(SectionDirtyFlag.RENDER, PROVISIONAL_MESH_DIRTY_REASONS) ?? [],
  );
}

function isProvisionalMeshClearSection(chunk, sy) {
  if (!chunk?.renderState?.sections?.[sy]) return false;
  if (!chunk?.isSectionDirty?.(sy, SectionDirtyFlag.RENDER)) return false;
  const section = chunk.getSection?.(sy);
  if (section && section.nonAirCount > 0) return false;
  return Boolean(
    chunk.getDirtySectionYsByReason?.(SectionDirtyFlag.RENDER, PROVISIONAL_MESH_DIRTY_REASONS).includes(sy)
  );
}

export function needsLightHandoffCheck(chunk, options = {}) {
  if (!chunk || options.provisional || !meshRequiresLightData(options)) return false;
  if (!isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)) return true;
  if (chunkHasMeshLightDirty(chunk)) return true;

  const world = options.world;
  if (typeof world?.getChunk === "function") {
    if (
      chunkHasMeshLightDirty(world.getChunk(chunk.cx - 1, chunk.cz)) ||
      chunkHasMeshLightDirty(world.getChunk(chunk.cx + 1, chunk.cz)) ||
      chunkHasMeshLightDirty(world.getChunk(chunk.cx, chunk.cz - 1)) ||
      chunkHasMeshLightDirty(world.getChunk(chunk.cx, chunk.cz + 1))
    ) {
      return true;
    }
  }

  return worldHasPendingLightHandoffForChunk(world, chunk);
}

export function collectLightHandoffDiagnostics(world, chunk, options = {}) {
  const stats = { dirty: 0, pending: 0, settled: 0, sectionsScanned: 0 };
  if (!chunk || !isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)) return stats;
  const handoffOptions = options.world === world ? options : { ...options, world };
  if (shouldSkipLightHandoffDiagnostics(chunk, handoffOptions)) return stats;

  const candidates = getCandidateMeshSectionYs(chunk, options);
  if (candidates.length === 0) return stats;
  stats.sectionsScanned = candidates.length;
  for (const sy of candidates) {
    const state = meshSectionLightHandoffState(world, chunk, sy, handoffOptions);
    if (state === "dirty") stats.dirty += 1;
    else if (state === "pending") stats.pending += 1;
    else if (state === "settled") stats.settled += 1;
  }
  return stats;
}

function isMeshSectionLightBlocked(world, chunk, sy, options = {}) {
  return meshSectionLightHandoffState(world, chunk, sy, options) !== "settled";
}

function shouldSkipLightHandoffDiagnostics(chunk, options = {}) {
  if (!chunk || !meshRequiresLightData(options)) return true;
  if (!isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)) return false;
  if (chunkHasRenderDirtyDueToLighting(chunk)) return false;
  return !needsLightHandoffCheck(chunk, options);
}

function chunkHasMeshLightDirty(chunk) {
  return Boolean(
    chunk?.hasLightDirtySections ||
    chunk?.lightDirty ||
    chunk?.hasDirtySections?.(SectionDirtyFlag.LIGHT)
  );
}

function chunkHasRenderDirtyDueToLighting(chunk) {
  if (!chunk?.hasDirtySections?.(SectionDirtyFlag.RENDER)) return false;
  const dirtySectionYs = chunk.getDirtySectionYsByReason?.(
    SectionDirtyFlag.RENDER,
    SectionDirtyReason.LIGHT,
  );
  return Array.isArray(dirtySectionYs) && dirtySectionYs.length > 0;
}

function chunkMeshReadinessMayBeBlockedByLighting(chunk, options = {}) {
  if (!chunk) return false;
  const hasMeshReadinessWork = !chunk.renderState ||
    chunk.meshQueued ||
    chunk.hasDirtySections?.(SectionDirtyFlag.RENDER);
  return Boolean(hasMeshReadinessWork && needsLightHandoffCheck(chunk, options));
}

function worldHasPendingLightHandoffForChunk(world, chunk) {
  if (!world || !chunk) return false;
  if (typeof world.hasLightPropagationPendingForChunk === "function") {
    if (!worldHasQueuedLightPropagation(world)) return false;
    if (world.hasLightPropagationPendingForChunk(chunk)) return true;
    if (typeof world.getChunk !== "function") return false;
    return Boolean(
      world.hasLightPropagationPendingForChunk(world.getChunk(chunk.cx - 1, chunk.cz)) ||
      world.hasLightPropagationPendingForChunk(world.getChunk(chunk.cx + 1, chunk.cz)) ||
      world.hasLightPropagationPendingForChunk(world.getChunk(chunk.cx, chunk.cz - 1)) ||
      world.hasLightPropagationPendingForChunk(world.getChunk(chunk.cx, chunk.cz + 1))
    );
  }
  return typeof world.isLightSectionPropagationPendingForMeshSection === "function";
}

function worldHasQueuedLightPropagation(world) {
  if (!world) return false;
  if ((world.pendingLightSections?.size ?? 0) > 0) return true;
  if ((world.skyLightColumnQueue?.length ?? 0) > (world.skyLightColumnQueueRead ?? 0)) return true;
  if ((world.lightBoundaryQueue?.length ?? 0) > (world.lightBoundaryQueueRead ?? 0)) return true;
  if ((world.interactiveLightBoundaryQueue?.length ?? 0) > (world.interactiveLightBoundaryQueueRead ?? 0)) return true;
  return Boolean(
    !("pendingLightSections" in world) &&
    !("skyLightColumnQueue" in world) &&
    !("lightBoundaryQueue" in world) &&
    !("interactiveLightBoundaryQueue" in world)
  );
}

function meshSectionLightHandoffState(world, chunk, sy, options = {}) {
  if (!meshRequiresLightData(options)) return "settled";
  if (!isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)) return "dirty";
  if (isChunkSectionLightDirty(chunk, sy)) return "dirty";
  if (isChunkSectionLightDirty(chunk, sy - 1)) return "dirty";
  if (isChunkSectionLightDirty(chunk, sy + 1)) return "dirty";

  const canReadLoadedChunks = typeof world?.getChunk === "function";
  if (!canReadLoadedChunks) return "settled";

  if (
    isChunkSectionLightDirty(world.getChunk(chunk.cx - 1, chunk.cz), sy) ||
    isChunkSectionLightDirty(world.getChunk(chunk.cx + 1, chunk.cz), sy) ||
    isChunkSectionLightDirty(world.getChunk(chunk.cx, chunk.cz - 1), sy) ||
    isChunkSectionLightDirty(world.getChunk(chunk.cx, chunk.cz + 1), sy)
  ) {
    return "dirty";
  }

  if (
    chunk.renderState &&
    typeof world?.isLightSectionPropagationPendingForMeshSection === "function" &&
    world.isLightSectionPropagationPendingForMeshSection(chunk.cx, chunk.cz, sy)
  ) {
    return "pending";
  }

  return "settled";
}

function isChunkSectionLightDirty(chunk, sy) {
  if (!chunk || sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;
  const section = chunk.getSection?.(sy);
  let dirty = false;
  let reasons = 0;
  if (section?.lightDirty) {
    dirty = true;
    reasons |= section.dirtyReasonFlags?.light ?? section.dirtyReasons ?? 0;
  }
  if (((chunk.sparseSectionDirtyFlags?.[sy] ?? 0) & SectionDirtyFlag.LIGHT) !== 0) {
    dirty = true;
    reasons |= chunk.sparseSectionDirtyReasons?.[sy] ?? 0;
  }
  return dirty && (reasons === 0 || (reasons & MESH_LIGHT_BLOCKING_REASONS) !== 0);
}

function markUploadedProvisionalMeshSections(chunk, sectionYs, world = null) {
  chunk?.markProvisionalMeshSections?.(sectionYs);
  if (!hasPendingProvisionalMeshLight(world, chunk, sectionYs)) {
    chunk?.markProvisionalMeshSectionsDirty?.(SectionDirtyReason.LIGHT);
  }
}

function hasPendingProvisionalMeshLight(world, chunk, sectionYs) {
  if (!chunk) return false;
  if (chunk.lightDirty) return true;
  if (typeof world?.isLightSectionPropagationPendingForMeshSection !== "function") return false;

  for (const sy of uniqueSortedSectionYs(sectionYs)) {
    if (world.isLightSectionPropagationPendingForMeshSection(chunk.cx, chunk.cz, sy)) {
      return true;
    }
  }
  return false;
}

function meshRequiresLightData(options = {}) {
  return normalizeMeshOptions(options).smoothLighting !== false;
}

function normalizeMeshUploadBudget(uploadBudget, out = {}) {
  if (typeof uploadBudget === "number") {
    const maxSections = Math.max(0, Math.floor(uploadBudget));
    out.maxSections = maxSections;
    out.maxBytes = maxSections * DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION;
    return out;
  }

  const rawSections = Number(uploadBudget?.maxSections ?? Infinity);
  const rawBytes = Number(uploadBudget?.maxBytes ?? Infinity);
  out.maxSections = Math.max(0, Math.floor(Number.isFinite(rawSections) ? rawSections : Infinity));
  out.maxBytes = Math.max(0, Math.floor(Number.isFinite(rawBytes) ? rawBytes : Infinity));
  return out;
}

function ensureMeshUploadScratch(renderer) {
  renderer.meshUploadBudget ??= {
    maxSections: CHUNK_MESHES_PER_FRAME,
    maxBytes: CHUNK_MESHES_PER_FRAME * DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION,
  };
  renderer.meshUploadStats ??= {
    sections: 0,
    bytes: 0,
    largestBytes: 0,
    timeMs: 0,
    deferredSections: 0,
    deferredBytes: 0,
    budgetLimited: 0,
    interactiveSections: 0,
    immediateFovSections: 0,
    repairSections: 0,
    requiredVisibleSections: 0,
    backgroundSections: 0,
    preloadSections: 0,
    preloadRequiredVisibleSections: 0,
    preloadUploadDeferredSections: 0,
    drawableTransitions: 0,
    drawableTransitionFrame: -1,
    prioritySlotReserved: 0,
  };
  renderer.meshUploadCompletedScratch ??= [];
  renderer.meshUploadDeferred ??= [];
  renderer.meshUploadResult ??= {
    sectionYs: null,
    sections: null,
    complete: true,
    provisional: false,
    world: null,
  };
  renderer.meshUploadSelectionBudget ??= {
    remainingSections: 0,
    remainingBytes: 0,
  };
  ensurePreloadMeshState(renderer);
}

function ensurePreloadMeshState(renderer) {
  renderer.preloadMeshResults ??= new Map();
  renderer.preloadMeshLateHits ??= 0;
  renderer.preloadMeshCancellations ??= 0;
  renderer.preloadMeshDemotions ??= 0;
  renderer.preloadMeshUploaded ??= 0;
  return renderer.preloadMeshResults;
}

function validateCurrentMeshResult(renderer, world, message, {
  countStale = true,
  markStale = true,
} = {}) {
  const key = `${message?.cx},${message?.cz}`;
  const job = renderer.meshJobs?.get?.(key);
  const worldChunk = typeof world?.getChunk === "function"
    ? world.getChunk(message?.cx, message?.cz)
    : undefined;
  const chunk = worldChunk ?? job?.chunk;

  if (!job || job.jobId !== message?.jobId) {
    if (countStale) recordStaleMeshResult(renderer, message);
    return { ok: false, key, job, chunk };
  }

  if (isCurrentMeshJobMessageStale(job, message, { world })) {
    if (countStale) recordStaleMeshResult(renderer, message);
    if (markStale) markCurrentMeshJobStaleRequeueNeeded(renderer, key, job, message);
    return { ok: false, key, job, chunk };
  }

  return { ok: true, key, job, chunk };
}

function isCurrentMeshJobMessageStale(job, message, { world = null } = {}) {
  if (!job) return true;
  if (!isMeshMessageSchemaCurrent(job, message)) return true;
  if (job.meshVersion !== message?.meshVersion) return true;
  if (!isMeshSnapshotVersionCurrent(job, message)) return true;
  return !isCurrentMeshJobChunkStateValid(job, message, world);
}

function isCurrentMeshJobChunkStateValid(job, message, world = null) {
  const chunk = job?.chunk;
  if (!chunk) return false;

  const worldChunk = typeof world?.getChunk === "function"
    ? world.getChunk(message?.cx, message?.cz)
    : null;
  if (worldChunk && worldChunk !== chunk) return false;
  if (world && typeof world.getChunk === "function" && !worldChunk) return false;

  if (!areSectionVersionsCurrent(chunk, job.sectionVersions, { provisional: job.provisional })) {
    return false;
  }
  if (
    world &&
    !areNeighborVersionsCurrent(world, chunk, job.neighborVersions, { provisional: job.provisional })
  ) {
    return false;
  }

  return canUploadMeshResult(chunk, {
    ...job.meshOptions,
    world: world ?? job.meshOptions?.world,
    provisional: job.provisional,
    sectionYs: message?.sectionYs ?? job.sectionYs,
  });
}

function recordStaleMeshResult(renderer, message) {
  const workerStats = ensureMeshWorkerStats(renderer);
  workerStats.staleResults += 1;
  workerStats.discardedStaleBytes += meshResultPayloadBytes(message);
  const key = `${message?.cx},${message?.cz}`;
  const job = renderer?.meshJobs?.get?.(key);
  if (!job || job.jobId !== message?.jobId) workerStats.staleOlderJobResults += 1;
}

function shouldStageMeshResultUntilUploadEligible(renderer, world, message, job, selectionClass = null) {
  const chunk = job?.chunk ?? world?.getChunk?.(message?.cx, message?.cz);
  if (canMeshUploadChunk(chunk)) return false;
  if (!chunk) return true;

  const activityClass = currentChunkActivityClass(chunk);
  if (
    activityClass === ChunkActivityClass.INACTIVE &&
    !chunkHasExplicitActivityHint(chunk) &&
    meshJobLane(job) !== CHUNK_WORK_LANE_PRELOAD
  ) {
    return false;
  }
  if (activityClass === ChunkActivityClass.RETAINED || activityClass === ChunkActivityClass.INACTIVE) {
    return true;
  }

  if (activityClass === ChunkActivityClass.PRELOAD) {
    const uploadSelectionClass = selectionClass ?? meshUploadSelectionClass(renderer, world, message);
    if (uploadSelectionClass !== MESH_SELECTION_CLASS_BACKGROUND) return false;
    return !shouldUploadBackgroundPreloadMesh(renderer, world, message, job);
  }

  return true;
}

function shouldDeferPreloadMeshUpload(renderer, world, message, job, selectionClass = null) {
  if (meshJobLane(job) !== CHUNK_WORK_LANE_PRELOAD) return false;
  const chunk = job?.chunk ?? world?.getChunk?.(message?.cx, message?.cz);
  if (!chunk) return true;
  const activityClass = currentChunkActivityClass(chunk);
  if (activityClass === ChunkActivityClass.RETAINED || activityClass === ChunkActivityClass.INACTIVE) {
    return true;
  }
  const uploadSelectionClass = selectionClass ?? meshUploadSelectionClass(renderer, world, message);
  if (canMeshUploadChunk(chunk)) return false;
  if (uploadSelectionClass !== MESH_SELECTION_CLASS_BACKGROUND) return false;
  return !shouldUploadBackgroundPreloadMesh(renderer, world, message, job);
}

function shouldUploadBackgroundPreloadMesh(renderer, world, message, job) {
  const options = renderer?.renderOptions ?? {};
  const chunk = job?.chunk ?? world?.getChunk?.(message?.cx, message?.cz);
  if (!chunk) return false;
  if (options.allowPreloadMeshUpload !== true) return false;
  if (options.preloadUploadPressureThrottle === true) return false;
  const nearBoundary = typeof options.preloadUploadBoundaryRadiusChunks === "number" &&
    Number.isFinite(options.preloadUploadBoundaryRadiusChunks) &&
    isChunkNearCurrentRenderBoundary(renderer, chunk, options.preloadUploadBoundaryRadiusChunks);
  const predictedImmediateFov = chunkMatchesPriorityTargetOffset(
    chunk,
    renderer?.chunkSortPosition,
    options.priorityContext ?? renderer?.chunkSortPriorityContext,
  ) || chunkIsImmediateFov(
    chunk,
    renderer?.chunkSortDirection,
    options.priorityContext ?? renderer?.chunkSortPriorityContext,
    renderer?.chunkSortPosition,
  );
  const stationaryCatchup = options.stationaryPreloadUpload === true &&
    (options.requiredBacklog ?? 0) <= 0;
  return Boolean(nearBoundary || predictedImmediateFov || stationaryCatchup);
}

function isChunkNearCurrentRenderBoundary(renderer, chunk, boundaryRadiusChunks) {
  const scope = renderer?.renderDistanceScope;
  if (!scope || scope.playerChunkX == null || scope.playerChunkZ == null || scope.renderDistance == null) {
    return false;
  }
  const radius = renderDistanceChunkRadius(scope.renderDistance);
  const dx = Math.abs(chunk.cx - scope.playerChunkX);
  const dz = Math.abs(chunk.cz - scope.playerChunkZ);
  const distance = Math.max(dx, dz);
  return distance >= Math.max(0, radius - boundaryRadiusChunks) && distance <= radius + boundaryRadiusChunks;
}

function stagePreloadMeshResult(renderer, key, job, message) {
  const staged = ensurePreloadMeshState(renderer);
  message.preloadMeshOrigin = true;
  demotePreloadMeshJob(job, message);
  staged.set(key, {
    state: MESH_PRELOAD_STATE_UPLOAD_DEFERRED,
    dataState: MESH_PRELOAD_STATE_DATA_READY,
    meshState: MESH_PRELOAD_STATE_MESH_READY,
    message,
    jobId: job.jobId,
    cx: job.cx,
    cz: job.cz,
    createdFrame: renderer.renderFrameIndex ?? 0,
    deferredFrame: renderer.renderFrameIndex ?? 0,
    metadata: createPreloadMeshResultMetadata(job, message),
  });
  job.preloadState = MESH_PRELOAD_STATE_UPLOAD_DEFERRED;
  job.workerEntry = null;
}

function demotePreloadMeshJob(job, message = null) {
  if (!job) return;
  job.requiredVisible = false;
  job.lane = CHUNK_WORK_LANE_PRELOAD;
  job.selectionClass = MESH_SELECTION_CLASS_BACKGROUND;
  job.repairPriority = MESH_REPAIR_PRIORITY_BACKGROUND;
  if (message) message.workLane = CHUNK_WORK_LANE_PRELOAD;
}

function promoteEligiblePreloadMeshResults(renderer, world) {
  const staged = ensurePreloadMeshState(renderer);
  if (staged.size === 0) return;

  for (const [key, entry] of staged) {
    const message = entry?.message;
    const validation = validateCurrentMeshResult(renderer, world, message, { countStale: true, markStale: true });
    if (!validation.ok) {
      staged.delete(key);
      renderer.preloadMeshCancellations = (renderer.preloadMeshCancellations ?? 0) + 1;
      continue;
    }

    const selectionClass = preloadMeshPromotionSelectionClass(renderer, world, message, validation.job);
    if (selectionClass !== MESH_SELECTION_CLASS_BACKGROUND) {
      promoteExistingMeshJobPriority(validation.job, {
        selectionClass,
        repairPriority: meshRepairPriorityForSelectionClass(selectionClass),
        requiredVisible: selectionClass <= MESH_SELECTION_CLASS_REQUIRED_VISIBLE,
        lane: selectionClass <= MESH_SELECTION_CLASS_REQUIRED_VISIBLE
          ? CHUNK_WORK_LANE_REQUIRED_VISIBLE
          : validation.job.lane,
      });
    }
    if (shouldDeferPreloadMeshUpload(renderer, world, message, validation.job, selectionClass)) {
      continue;
    }

    if (selectionClass !== MESH_SELECTION_CLASS_BACKGROUND) {
      renderer.preloadMeshLateHits = (renderer.preloadMeshLateHits ?? 0) + 1;
    } else {
      renderer.preloadMeshDemotions = (renderer.preloadMeshDemotions ?? 0) + 1;
    }
    entry.state = MESH_PRELOAD_STATE_UPLOADED;
    validation.job.preloadState = MESH_PRELOAD_STATE_UPLOADED;
    message.workLane = validation.job.lane;
    renderer.completedMeshJobs.push(message);
    staged.delete(key);
  }
}

function preloadMeshPromotionSelectionClass(renderer, world, message, job) {
  const directSelectionClass = meshUploadSelectionClass(renderer, world, message);
  if (directSelectionClass !== MESH_SELECTION_CLASS_BACKGROUND) return directSelectionClass;

  const chunk = job?.chunk ?? world?.getChunk?.(message?.cx, message?.cz);
  return chunkInCurrentRenderDistanceScope(renderer, chunk)
    ? MESH_SELECTION_CLASS_REQUIRED_VISIBLE
    : MESH_SELECTION_CLASS_BACKGROUND;
}

function currentChunkActivityClass(chunk) {
  switch (chunk?.activityClass) {
    case ChunkActivityClass.HARD:
    case ChunkActivityClass.PRELOAD:
    case ChunkActivityClass.RETAINED:
    case ChunkActivityClass.INACTIVE:
      return chunk.activityClass;
    default:
      return ChunkActivityClass.INACTIVE;
  }
}

function chunkHasExplicitActivityHint(chunk) {
  return Boolean(
    chunk &&
    (
      chunk.activityClassSource !== "none" ||
      chunk.activityClassFrame >= 0 ||
      chunk.activityClassVersion > 0
    )
  );
}

function chunkInCurrentRenderDistanceScope(renderer, chunk) {
  if (!chunk) return false;
  const scope = renderer?.renderDistanceScope;
  if (
    scope?.scopePosition &&
    scope.renderDistance != null &&
    !isChunkInRenderDistance(chunk, scope.scopePosition, scope.renderDistance)
  ) {
    return false;
  }
  const chunks = scope?.chunks;
  if (!Array.isArray(chunks) || chunks.length === 0) return false;
  for (const scopedChunk of chunks) {
    if (scopedChunk === chunk) {
      writeChunkActivityHint(chunk, ChunkActivityClass.HARD, {
        loadingScope: ChunkLoadingScope.HARD,
        frame: renderer?.renderFrameIndex ?? -1,
        source: "render-scope-membership",
      });
      return true;
    }
  }
  return false;
}

export function collectPreloadMeshableChunks(renderer, world, renderOptions = {}, out = []) {
  out.length = 0;
  if (renderOptions.allowPreloadMeshBuild === false) return out;
  const candidates = renderOptions.preloadMeshCandidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return out;

  const seen = new Set();
  for (const chunk of candidates) {
    if (!chunk || chunkInCurrentRenderDistanceScope(renderer, chunk)) continue;
    if (currentChunkActivityClass(chunk) !== ChunkActivityClass.PRELOAD) continue;
    const key = chunkKey(chunk);
    if (seen.has(key)) continue;
    if (!shouldMeshChunkForVisibleSections(chunk, null, { ...renderOptions, world })) continue;
    seen.add(key);
    out.push(chunk);
  }
  return out;
}

function createPreloadMeshResultMetadata(job, message) {
  const sectionMask = uniqueSortedSectionYs(
    message?.sectionYs?.length > 0
      ? message.sectionYs
      : collectSectionMeshYs(message?.sections || []),
  );
  const passMetadata = {
    totalSections: sectionMask.length,
    opaqueSections: 0,
    transparentSections: 0,
    opaqueBytes: 0,
    transparentBytes: 0,
  };
  for (const section of message?.sections || []) {
    const opaqueBytes = section?.opaque?.byteLength ?? 0;
    const transparentBytes = section?.transparent?.byteLength ?? 0;
    if (opaqueBytes > 0) passMetadata.opaqueSections += 1;
    if (transparentBytes > 0) passMetadata.transparentSections += 1;
    passMetadata.opaqueBytes += opaqueBytes;
    passMetadata.transparentBytes += transparentBytes;
  }

  return {
    chunkVersion: message?.meshVersion ?? job?.meshVersion ?? 0,
    lightingVersion: message?.snapshotVersion ?? job?.snapshotVersion ?? 0,
    neighborSnapshotVersion: message?.snapshotVersion ?? job?.snapshotVersion ?? 0,
    snapshotVersion: message?.snapshotVersion ?? job?.snapshotVersion ?? 0,
    schemaVersion: message?.schemaVersion ?? job?.schemaVersion ?? 0,
    sectionMask,
    sectionVersions: Array.isArray(job?.sectionVersions) ? job.sectionVersions.slice() : [],
    neighborVersions: Array.isArray(job?.neighborVersions) ? job.neighborVersions.slice() : [],
    passMetadata,
    materialMetadata: {
      atlasId: TEXTURE_ATLAS_INFO.id,
      workLane: job?.lane ?? CHUNK_WORK_LANE_PRELOAD,
      requestedWorkLane: job?.requestedLane ?? job?.lane ?? CHUNK_WORK_LANE_PRELOAD,
      selectionClass: normalizeMeshSelectionClass(job?.selectionClass),
      provisional: Boolean(job?.provisional),
    },
  };
}

function countStagedPreloadMeshSections(renderer) {
  let sections = 0;
  for (const entry of ensurePreloadMeshState(renderer).values()) {
    sections += countMeshMessageSections(entry?.message);
  }
  return sections;
}

function countStagedPreloadMeshBytes(renderer) {
  let bytes = 0;
  for (const entry of ensurePreloadMeshState(renderer).values()) {
    bytes += meshResultPayloadBytes(entry?.message);
  }
  return bytes;
}

function selectMeshUploadSections(message, {
  remainingSections = Infinity,
  remainingBytes = Infinity,
  allowOversizedFirstSection = false,
} = {}) {
  const sourceSections = message.sections || [];
  const sectionYs = uniqueSortedSectionYs(
    message.sectionYs?.length > 0
      ? message.sectionYs
      : collectSectionMeshYs(sourceSections),
  );
  const selectedSectionYs = [];
  const selectedSections = [];
  const remainingSectionYs = [];
  const remainingMeshSections = [];
  let bytes = 0;
  let largestBytes = 0;

  for (const sy of sectionYs) {
    const sectionMesh = findSectionMesh(sourceSections, sy);
    const sectionBytes = estimateSectionMeshBytes(sectionMesh);
    const canFitSection = selectedSectionYs.length < remainingSections;
    const canFitBytes = bytes + sectionBytes <= remainingBytes;
    const forceSingleOversizedSection = allowOversizedFirstSection && selectedSectionYs.length === 0 && canFitSection;

    if (canFitSection && (canFitBytes || forceSingleOversizedSection)) {
      selectedSectionYs.push(sy);
      if (sectionMesh) selectedSections.push(sectionMesh);
      bytes += sectionBytes;
      largestBytes = Math.max(largestBytes, sectionBytes);
    } else {
      remainingSectionYs.push(sy);
      if (sectionMesh) remainingMeshSections.push(sectionMesh);
    }
  }

  return {
    sectionYs: selectedSectionYs,
    sections: selectedSections,
    remainingSectionYs,
    remainingSections: remainingMeshSections,
    bytes,
    largestBytes,
  };
}

function collectSectionMeshYs(sections) {
  const sectionYs = [];
  for (const section of sections) {
    if (Number.isInteger(section?.sy)) sectionYs.push(section.sy);
  }
  return sectionYs;
}

function countQueuedMeshUploadSections(messages = []) {
  let count = 0;
  for (const message of messages) {
    count += countMeshMessageSections(message);
  }
  return count;
}

function countMeshMessageSections(message) {
  return uniqueSortedSectionYs(
    message?.sectionYs?.length > 0
      ? message.sectionYs
      : collectSectionMeshYs(message?.sections || []),
  ).length;
}

function countQueuedMeshUploadBytes(messages = []) {
  let bytes = 0;
  for (const message of messages) {
    for (const section of message?.sections || []) {
      bytes += estimateSectionMeshBytes(section);
    }
  }
  return bytes;
}

function countQueuedMeshUploadRepairStats(renderer, messages = []) {
  let edit = 0;
  let visible = 0;
  let requiredVisible = 0;
  let repair = 0;
  let immediateFov = 0;
  let background = 0;
  let preload = 0;
  let editBytes = 0;
  let visibleBytes = 0;
  let requiredVisibleBytes = 0;
  let repairBytes = 0;
  let immediateFovBytes = 0;
  let backgroundBytes = 0;
  let preloadBytes = 0;
  for (const message of messages) {
    const sectionCount = countMeshMessageSections(message);
    const bytes = meshResultPayloadBytes(message);
    const key = `${message?.cx},${message?.cz}`;
    const job = renderer.meshJobs?.get?.(key);
    const preloadUpload = message?.preloadMeshOrigin === true || meshJobLane(job) === CHUNK_WORK_LANE_PRELOAD;
    if (preloadUpload) {
      preload += sectionCount;
      preloadBytes += bytes;
    }
    const selectionClass = meshUploadSelectionClass(renderer, null, message);
    if (selectionClass === MESH_SELECTION_CLASS_EDIT) {
      edit += sectionCount;
      editBytes += bytes;
      repair += sectionCount;
      repairBytes += bytes;
      immediateFov += sectionCount;
      immediateFovBytes += bytes;
    } else if (selectionClass === MESH_SELECTION_CLASS_VISIBLE) {
      visible += sectionCount;
      visibleBytes += bytes;
      repair += sectionCount;
      repairBytes += bytes;
      immediateFov += sectionCount;
      immediateFovBytes += bytes;
    } else if (selectionClass === MESH_SELECTION_CLASS_REQUIRED_VISIBLE) {
      requiredVisible += sectionCount;
      requiredVisibleBytes += bytes;
    } else {
      background += sectionCount;
      backgroundBytes += bytes;
    }
  }
  return {
    edit,
    visible,
    requiredVisible,
    background,
    preload,
    repair,
    immediateFov,
    editBytes,
    visibleBytes,
    requiredVisibleBytes,
    repairBytes,
    immediateFovBytes,
    backgroundBytes,
    preloadBytes,
  };
}

function findSectionMesh(sections, sy) {
  for (const section of sections) {
    if (section.sy === sy) return section;
  }
  return null;
}

function estimateSectionMeshBytes(sectionMesh) {
  if (!sectionMesh) return 0;
  const opaqueBytes = sectionMesh.opaque?.byteLength ?? 0;
  const transparentBytes = sectionMesh.transparent?.byteLength ?? 0;
  return opaqueBytes + transparentBytes;
}

function createLightHandoffDiagnosticStats() {
  return {
    meshLightDirtyBlockedChunks: 0,
    meshLightDirtyBlockedSections: 0,
    meshLightPropagationPendingChunks: 0,
    meshLightPropagationPendingSections: 0,
    meshLightSettledSections: 0,
    meshLightDirtySkippedSections: 0,
    lightHandoffChunksConsidered: 0,
    lightHandoffChunksSkippedClean: 0,
    lightHandoffSectionsScanned: 0,
    lightHandoffDiagnosticSamples: 0,
  };
}

function writeLightHandoffDiagnosticStats(target, source = {}) {
  target.meshLightDirtyBlockedChunks = Number(source.meshLightDirtyBlockedChunks ?? 0);
  target.meshLightDirtyBlockedSections = Number(source.meshLightDirtyBlockedSections ?? 0);
  target.meshLightPropagationPendingChunks = Number(source.meshLightPropagationPendingChunks ?? 0);
  target.meshLightPropagationPendingSections = Number(source.meshLightPropagationPendingSections ?? 0);
  target.meshLightSettledSections = Number(source.meshLightSettledSections ?? 0);
  target.meshLightDirtySkippedSections = Number(source.meshLightDirtySkippedSections ?? (
    target.meshLightDirtyBlockedSections + target.meshLightPropagationPendingSections
  ));
  target.lightHandoffChunksConsidered = Number(source.lightHandoffChunksConsidered ?? 0);
  target.lightHandoffChunksSkippedClean = Number(source.lightHandoffChunksSkippedClean ?? 0);
  target.lightHandoffSectionsScanned = Number(source.lightHandoffSectionsScanned ?? 0);
  target.lightHandoffDiagnosticSamples = Number(source.lightHandoffDiagnosticSamples ?? 0);
  return target;
}

function writeLightHandoffDiagnosticsToRenderStats(stats, diagnostics, {
  cached = false,
  fresh = false,
  frame = -1,
  sampleMs = 0,
  skippedFrames = 0,
} = {}) {
  writeLightHandoffDiagnosticStats(stats, diagnostics);
  stats.meshLightDiagnosticsFrame = Number.isFinite(frame) ? frame : -1;
  stats.meshLightDiagnosticsSampleMs = Math.max(0, Number(sampleMs) || 0);
  stats.meshLightDiagnosticsCached = cached ? 1 : 0;
  stats.meshLightDiagnosticsFresh = fresh ? 1 : 0;
  stats.meshLightDiagnosticsSkippedFrames = Math.max(0, Math.floor(Number(skippedFrames) || 0));
}

function lightHandoffDiagnosticRelevance(world, chunk, visibleSectionYs = [], options = {}) {
  if (!chunk) return { relevant: false, skippedClean: false };

  const activityClass = currentChunkActivityClass(chunk);
  const includeNonHard = options.includeNonHardLightHandoffDiagnostics === true ||
    options.forceLightHandoffDiagnostics === true;
  if (
    !includeNonHard &&
    (activityClass === ChunkActivityClass.PRELOAD || activityClass === ChunkActivityClass.RETAINED)
  ) {
    return { relevant: false, skippedClean: false };
  }

  const handoffOptions = options.world === world ? options : { ...options, world };
  const visibleOrHardScope = (Array.isArray(visibleSectionYs) && visibleSectionYs.length > 0) ||
    activityClass === ChunkActivityClass.HARD ||
    canTraverseForRender(chunk);
  if (
    needsLightHandoffCheck(chunk, handoffOptions) ||
    chunkHasRenderDirtyDueToLighting(chunk) ||
    chunkMeshReadinessMayBeBlockedByLighting(chunk, handoffOptions)
  ) {
    return { relevant: true, skippedClean: false };
  }

  return {
    relevant: visibleOrHardScope,
    skippedClean: visibleOrHardScope,
  };
}

function shouldRefreshLightHandoffDiagnostics(renderOptions = {}) {
  return Boolean(
    renderOptions.collectDiagnostics &&
    (
      renderOptions.sampleMeshLightHandoffDiagnostics ||
      renderOptions.freshLightHandoffDiagnostics ||
      renderOptions.forceLightHandoffDiagnostics
    )
  );
}

function resetRendererFrameStats(stats, renderer, renderOptions, canvasSize, uploadStats, workerStats) {
  sweepExpiredMeshRetryCooldowns(renderer);
  stats.renderDistanceChunks = 0;
  stats.renderDistanceScopeHash = 0;
  stats.renderDistanceScopePlayerChunkX = 0;
  stats.renderDistanceScopePlayerChunkZ = 0;
  stats.renderDistanceScopeChunkRadius = 0;
  stats.renderDistanceSections = 0;
  stats.renderDistanceAllocatedSections = 0;
  stats.renderDistanceEmptySections = 0;
  stats.renderDistanceRenderableSections = 0;
  stats.renderableSectionCacheHits = 0;
  stats.renderableSectionCacheRefreshes = 0;
  stats.renderableSectionCacheDirtyRefreshes = 0;
  stats.renderableSectionCacheSkippedEmptyChunks = 0;
  stats.renderableEmptyChunkSkips = 0;
  stats.renderableSectionMaskTests = 0;
  stats.renderableSectionScansAvoided = 0;
  stats.allocatedSectionScansAvoided = 0;
  stats.preloadTraversalSkips = 0;
  stats.retainedTraversalSkips = 0;
  stats.nonHardScopeTraversalAttempts = 0;
  stats.preloadVisibleTraversalAttempts = 0;
  stats.retainedVisibleTraversalAttempts = 0;
  stats.nonHardVisibleTraversalAttempts = 0;
  stats.nonHardVisibleTraversalWarning = 0;
  stats.retainedChunks = 0;
  stats.visibleChunks = 0;
  stats.visibleSections = 0;
  stats.skippedEmptySections = 0;
  stats.skippedUnallocatedSections = 0;
  stats.drawnChunks = 0;
  stats.drawnSections = 0;
  stats.startupWatchChunkDrawn = 0;
  stats.startupWatchChunkDrawableSections = 0;
  stats.culledChunks = 0;
  stats.culledSections = 0;
  stats.occlusionRequested = renderOptions.occlusionRequested ? 1 : 0;
  stats.sectionOcclusionRequested = stats.occlusionRequested;
  stats.occlusionActive = renderOptions.occlusionActive ? 1 : 0;
  stats.sectionOcclusionActive = stats.occlusionActive;
  stats.occlusionDecisionReason = renderOptions.occlusionDecisionReason ?? "disabled-setting";
  stats.occlusionDecisionReasonCode = occlusionDecisionReasonCode(stats.occlusionDecisionReason);
  stats.sectionOcclusionDecisionReason = stats.occlusionDecisionReason;
  stats.occlusionSampleMode = renderOptions.occlusionSampleMode ?? (renderOptions.occlusionActive ? "active" : "off");
  stats.occlusionSampleFrame = renderOptions.occlusionActive && stats.occlusionSampleMode === "sampling" ? 1 : 0;
  stats.occlusionMeasuringFrame = renderOptions.occlusionActive && stats.occlusionSampleMode === "measuring" ? 1 : 0;
  stats.occlusionNormalActiveFrame = renderOptions.occlusionActive &&
    stats.occlusionSampleMode !== "sampling" &&
    stats.occlusionSampleMode !== "measuring"
    ? 1
    : 0;
  stats.occlusionCullingEnabled = false;
  stats.occlusionCulledChunks = 0;
  stats.occlusionCulledSections = 0;
  stats.occlusionVisitedSections = 0;
  stats.occlusionDrawableSections = 0;
  stats.meshQueue = 0;
  stats.meshLightDirtyBlockedChunks = 0;
  stats.meshLightDirtyBlockedSections = 0;
  stats.meshLightPropagationPendingChunks = 0;
  stats.meshLightPropagationPendingSections = 0;
  stats.meshLightSettledSections = 0;
  stats.meshLightDirtySkippedSections = 0;
  stats.meshLightDiagnosticsFrame = -1;
  stats.meshLightDiagnosticsSampleMs = 0;
  stats.meshLightDiagnosticsCached = 0;
  stats.meshLightDiagnosticsFresh = 0;
  stats.meshLightDiagnosticsSkippedFrames = 0;
  stats.lightHandoffChunksConsidered = 0;
  stats.lightHandoffChunksSkippedClean = 0;
  stats.lightHandoffSectionsScanned = 0;
  stats.lightHandoffDiagnosticSamples = 0;
  stats.meshWorkerSaturated = 0;
  stats.meshRepairQueued = 0;
  stats.meshInteractiveRepairQueued = 0;
  stats.meshVisibleRepairQueued = 0;
  stats.meshRequiredVisibleQueued = 0;
  stats.meshBackgroundQueued = 0;
  stats.meshPreloadQueued = 0;
  stats.meshPreloadDataReady = 0;
  stats.meshPreloadMeshReady = 0;
  stats.meshPreloadUploadDeferred = 0;
  stats.meshPreloadUploaded = renderer.preloadMeshUploaded ?? 0;
  stats.meshPreloadLateHits = renderer.preloadMeshLateHits ?? 0;
  stats.meshPreloadCancellations = renderer.preloadMeshCancellations ?? 0;
  stats.meshPreloadDemotions = renderer.preloadMeshDemotions ?? 0;
  stats.meshRepairBuilds = 0;
  stats.meshRequiredVisibleBuilds = 0;
  stats.meshBackgroundBuilds = 0;
  stats.meshPreloadBuilds = 0;
  stats.renderSortItems = 0;
  stats.renderSortTimeMs = 0;
  stats.transparentSortItems = 0;
  stats.transparentSortTimeMs = 0;
  stats.meshPriorityItems = 0;
  stats.meshPrioritySelected = 0;
  stats.meshPriorityTimeMs = 0;
  const preloadMeshResults = ensurePreloadMeshState(renderer);
  const stagedPreloadSections = countStagedPreloadMeshSections(renderer);
  const stagedPreloadBytes = countStagedPreloadMeshBytes(renderer);
  const queuedUploadRepair = countQueuedMeshUploadRepairStats(renderer, renderer.completedMeshJobs);
  stats.meshUploadQueue = countQueuedMeshUploadSections(renderer.completedMeshJobs);
  stats.meshUploadRepairQueue = queuedUploadRepair.repair;
  stats.meshUploadInteractiveQueue = queuedUploadRepair.edit;
  stats.meshUploadImmediateFovQueue = queuedUploadRepair.immediateFov;
  stats.meshUploadRequiredVisibleQueue = queuedUploadRepair.requiredVisible;
  stats.meshUploadBackgroundQueue = queuedUploadRepair.background;
  stats.meshUploadPreloadQueue = stagedPreloadSections + queuedUploadRepair.preload;
  stats.meshPreloadMeshReady = preloadMeshResults.size;
  stats.meshPreloadUploadDeferred = stagedPreloadSections;
  stats.meshBuiltButNotUploaded = stats.meshUploadQueue + stagedPreloadSections;
  stats.requiredUploadQueued = queuedUploadRepair.immediateFov + queuedUploadRepair.requiredVisible;
  stats.immediateFovUploadQueued = queuedUploadRepair.immediateFov;
  stats.meshUploadQueuedBytes = countQueuedMeshUploadBytes(renderer.completedMeshJobs);
  stats.meshUploadRepairQueuedBytes = queuedUploadRepair.repairBytes;
  stats.meshUploadInteractiveQueuedBytes = queuedUploadRepair.editBytes;
  stats.meshUploadImmediateFovQueuedBytes = queuedUploadRepair.immediateFovBytes;
  stats.meshUploadRequiredVisibleQueuedBytes = queuedUploadRepair.requiredVisibleBytes;
  stats.meshUploadBackgroundQueuedBytes = queuedUploadRepair.backgroundBytes;
  stats.meshUploadPreloadQueuedBytes = stagedPreloadBytes + queuedUploadRepair.preloadBytes;
  stats.meshUploadBudgetLimited = uploadStats.budgetLimited ?? 0;
  stats.meshUploadBudgetDeferredSections = uploadStats.deferredSections ?? 0;
  stats.meshUploadBudgetDeferredBytes = uploadStats.deferredBytes ?? 0;
  stats.meshUploadSections = uploadStats.sections;
  stats.meshUploadInteractiveSections = uploadStats.interactiveSections ?? 0;
  stats.meshUploadImmediateFovSections = uploadStats.immediateFovSections ?? 0;
  stats.meshUploadRepairSections = uploadStats.repairSections ?? 0;
  stats.meshUploadRequiredVisibleSections = uploadStats.requiredVisibleSections ?? 0;
  stats.meshUploadBackgroundSections = uploadStats.backgroundSections ?? 0;
  stats.meshUploadPreloadSections = uploadStats.preloadSections ?? 0;
  stats.meshUploadPreloadRequiredVisibleSections = uploadStats.preloadRequiredVisibleSections ?? 0;
  stats.drawableTransitionFrame = renderer.lastDrawableTransitionFrame ?? -1;
  stats.drawableTransitions = uploadStats.drawableTransitions ?? 0;
  stats.meshUploadPrioritySlotReserved = uploadStats.prioritySlotReserved ?? 0;
  stats.meshUploadBytes = uploadStats.bytes;
  stats.meshUploadBytesPerSecond = renderer.meshUploadBytesPerSecond;
  stats.meshUploadLargestBytes = uploadStats.largestBytes;
  stats.meshUploadTimeMs = uploadStats.timeMs;
  stats.renderScopeTimeMs = 0;
  stats.frustumTimeMs = 0;
  stats.occlusionTimeMs = 0;
  stats.renderScopeCacheHit = 0;
  stats.renderScopeCacheHits = renderer.renderScopeCacheHits ?? 0;
  stats.renderScopeCacheMisses = renderer.renderScopeCacheMisses ?? 0;
  stats.renderScopeScannedChunks = 0;
  stats.submissionTimeMs = 0;
  stats.renderSubmissionTimeMs = 0;
  stats.meshPrepTimeMs = 0;
  stats.meshBuilds = 0;
  stats.meshWorkerCount = workerStats.workerCount;
  stats.meshWorkerBusyWorkers = workerStats.busyWorkers;
  stats.meshWorkerMaxWorkers = workerStats.maxWorkers;
  stats.meshWorkerHardwareConcurrency = workerStats.hardwareConcurrency;
  stats.meshWorkerCacheEntries = workerStats.cacheEntries;
  stats.meshWorkerCacheLimit = workerStats.cacheLimit;
  stats.meshWorkerCachePressure = workerStats.cachePressure;
  stats.meshWorkerCacheEvictions = workerStats.cacheEvictions;
  stats.meshWorkerShutdownReleases = workerStats.shutdownReleases;
  stats.meshWorkerExecutionTimeMs = workerStats.workerExecutionTimeMs ?? 0;
  stats.meshWorkerLargestExecutionTimeMs = workerStats.largestWorkerExecutionTimeMs ?? 0;
  stats.meshWorkerCopiedBytes = workerStats.copiedBytes;
  stats.gpuTerrainBufferBytes = renderer.gpuTerrainBufferBytes;
  stats.gpuTerrainBufferCount = renderer.gpuTerrainBufferCount;
  const hadGpuTerrainFrameReleaseStats = hasGpuTerrainFrameReleaseStats(renderer);
  writeGpuTerrainReleaseStats(stats, renderer, { resetFrame: true });
  stats.gpuTerrainBufferReleasedBytes = renderer.gpuTerrainBufferReleasedBytes ?? 0;
  renderer.gpuTerrainBufferReleasedBytes = 0;
  stats.gpuTerrainBufferReleasedBytesTotal = renderer.gpuTerrainBufferReleasedBytesTotal ?? 0;
  renderer.gpuTerrainBufferFrameReleaseStatsValid = hadGpuTerrainFrameReleaseStats;
  stats.gpuDynamicBufferBytes = renderer.gpuDynamicBufferBytes();
  stats.gpuTextureBytes = renderer.gpuTextureBytes;
  stats.gpuTextureCount = renderer.gpuTextureCount;
  stats.atlasCount = renderer.atlasCount;
  stats.atlasBuildCount = renderer.atlasBuildCount;
  stats.atlasRebuildCount = renderer.atlasRebuildCount;
  stats.atlasBuildTimeMs = renderer.atlasBuildTimeMs;
  stats.textureUploadEvents = renderer.textureUploadEvents;
  stats.textureUploadBytes = renderer.textureUploadBytes;
  stats.textureUploadTimeMs = renderer.textureUploadTimeMs;
  stats.textureUploadLargestBytes = renderer.textureUploadLargestBytes;
  stats.textureStorageAllocations = renderer.textureStorageAllocations ?? 0;
  stats.textureImageAllocations = renderer.textureImageAllocations ?? 0;
  stats.textureSubImageUploads = renderer.textureSubImageUploads ?? 0;
  stats.gpuFramebufferBytes = renderer.gpuFramebufferBytes;
  stats.gpuFramebufferCount = renderer.gpuFramebufferCount;
  stats.gpuRenderTargetBytes = renderer.gpuRenderTargetBytes;
  stats.gpuRenderTargetCount = renderer.gpuRenderTargetCount;
  stats.gpuTotalBytes = renderer.gpuTotalBytes();
  stats.shaderProgramSwitches = 0;
  stats.textureSwitches = 0;
  stats.blendStateChanges = 0;
  stats.depthMaskChanges = 0;
  stats.materialBatchCount = 0;
  stats.webglContextLossCount = renderer.webglContextLossCount ?? 0;
  stats.webglContextRestoreAttempts = renderer.webglContextRestoreAttempts ?? 0;
  stats.webglContextRestoreCount = renderer.webglContextRestoreCount ?? 0;
  stats.webglContextRestoreFailures = renderer.webglContextRestoreFailures ?? 0;
  stats.webglContextRestoreTimeMs = renderer.webglContextRestoreTimeMs ?? 0;
  stats.webglContextLost = renderer.webglContextLost ?? false;
  stats.webglContextLastRestorePrograms = renderer.webglContextLastRestorePrograms ?? 0;
  stats.webglContextLastRestoreDynamicBuffers = renderer.webglContextLastRestoreDynamicBuffers ?? 0;
  stats.webglContextLastRestoreTextures = renderer.webglContextLastRestoreTextures ?? 0;
  stats.webglContextLastRestoreAtlases = renderer.webglContextLastRestoreAtlases ?? 0;
  stats.webglContextLastRestoreTerrainBuffers = renderer.webglContextLastRestoreTerrainBuffers ?? 0;
  stats.webglContextLastRestoreTerrainBytes = renderer.webglContextLastRestoreTerrainBytes ?? 0;
  stats.webglContextLastRestoreVaos = renderer.webglContextLastRestoreVaos ?? 0;
  stats.webglContextLastRestoreRenderTargets = renderer.webglContextLastRestoreRenderTargets ?? 0;
  stats.webglUniformUpdates = 0;
  stats.webglUniformUpdateTimeMs = 0;
  resetWebGlCapabilityFrameStats(ensureWebGlCapabilityStats(renderer));
  Object.assign(stats, renderer.webglCapabilityStats ?? createWebGlCapabilityStats());
  stats.contextAlpha = boolToNumber(renderer.contextAttributes.alpha);
  stats.contextAntialias = boolToNumber(renderer.contextAttributes.antialias);
  stats.contextDepth = boolToNumber(renderer.contextAttributes.depth);
  stats.contextStencil = boolToNumber(renderer.contextAttributes.stencil);
  stats.contextPreserveDrawingBuffer = boolToNumber(renderer.contextAttributes.preserveDrawingBuffer);
  stats.contextPowerPreference = renderer.contextAttributes.powerPreference;
  stats.contextPowerPreferenceHighPerformance = boolToNumber(
    renderer.contextAttributes.powerPreference === "high-performance",
  );
  stats.naiveVertices = 0;
  stats.terrainVertices = 0;
  stats.terrainNaiveVertices = 0;
  stats.vertices = 0;
  stats.drawCalls = 0;
  stats.terrainDrawCalls = 0;
  stats.terrainOpaqueDrawCalls = 0;
  stats.terrainTransparentDrawCalls = 0;
  stats.terrainOpaqueVertices = 0;
  stats.terrainTransparentVertices = 0;
  stats.terrainOpaqueNaiveVertices = 0;
  stats.terrainTransparentNaiveVertices = 0;
  stats.terrainOpaqueTimeMs = 0;
  stats.terrainTransparentTimeMs = 0;
  stats.terrainOpaqueMaterialBatches = 0;
  stats.terrainTransparentMaterialBatches = 0;
  stats.terrainOpaqueShaderProgramSwitches = 0;
  stats.terrainTransparentShaderProgramSwitches = 0;
  stats.terrainOpaqueTextureSwitches = 0;
  stats.terrainTransparentTextureSwitches = 0;
  stats.terrainOpaqueBlendStateChanges = 0;
  stats.terrainTransparentBlendStateChanges = 0;
  stats.terrainOpaqueDepthMaskChanges = 0;
  stats.terrainTransparentDepthMaskChanges = 0;
  stats.cloudDrawCalls = 0;
  stats.cloudVertices = 0;
  stats.skyObjectDrawCalls = 0;
  stats.skyObjectVertices = 0;
  stats.starVertices = 0;
  stats.weatherEnabled = renderOptions.weather;
  stats.weatherActive = false;
  stats.weatherIntensity = 0;
  stats.precipitationDrawCalls = 0;
  stats.precipitationVertices = 0;
  stats.rainVertices = 0;
  stats.snowVertices = 0;
  stats.cloudsEnabled = renderOptions.clouds;
  stats.fogEnabled = renderOptions.fog;
  stats.fancyLeavesEnabled = renderOptions.fancyLeaves;
  stats.smoothLightingEnabled = renderOptions.smoothLighting;
  stats.particlesEnabled = renderOptions.particles;
  stats.entityRenderDistance = renderOptions.entityRenderDistance;
  stats.entitiesRendered = 0;
  stats.entitiesSkippedTerrainNotDrawable = 0;
  stats.entitiesSkippedPreloadChunk = 0;
  stats.entitiesSkippedRetainedChunk = 0;
  stats.entityRenderTimeMs = 0;
  stats.entityInstancedBatches = 0;
  stats.entityInstancedInstances = 0;
  stats.entityInstancedUploadBytes = 0;
  stats.entityInstancedUploadTimeMs = 0;
  stats.entityModelDrawCalls = 0;
  stats.entityModelParts = 0;
  stats.entityModelUploadBytes = 0;
  stats.entityModelUploadTimeMs = 0;
  stats.entityItemIconDrawCalls = 0;
  stats.entityItemIconVertices = 0;
  stats.entityItemIconUploadBytes = 0;
  stats.entityItemIconUploadTimeMs = 0;
  stats.entityFallbackDrawCalls = 0;
  stats.entityFallbackUploadBytes = 0;
  stats.entityFallbackUploadTimeMs = 0;
  stats.meshWorkerInFlight = countMeshWorkerInFlight(renderer);
  stats.meshWorkerInFlightRequiredVisible = countMeshJobsByLane(renderer, CHUNK_WORK_LANE_REQUIRED_VISIBLE);
  stats.meshWorkerInFlightPreload = countMeshJobsByLane(renderer, CHUNK_WORK_LANE_PRELOAD);
  stats.meshWorkerStaleResults = workerStats.staleResults;
  stats.meshStaleRequeueNeeded = workerStats.staleRequeueNeeded;
  stats.meshWorkerStaleCurrentJobResults = workerStats.staleCurrentJobResults;
  stats.meshWorkerStaleOlderJobResults = workerStats.staleOlderJobResults;
  stats.meshWorkerFailures = workerStats.failures;
  stats.meshWorkerCreationFailures = workerStats.creationFailures;
  stats.meshWorkerUnavailableAttempts = workerStats.unavailableAttempts;
  stats.meshWorkerFallbackRuns = workerStats.fallbackRuns;
  stats.meshWorkerRequiredVisibleFallbackRuns = workerStats.requiredVisibleFallbackRuns;
  stats.meshWorkerRequiredVisibleFallbackSections = workerStats.requiredVisibleFallbackSections;
  stats.meshWorkerRecoveryAttempts = workerStats.recoveryAttempts;
  stats.meshWorkerRecoverySuccesses = workerStats.recoverySuccesses;
  stats.meshWorkerAvailabilityWarning = meshWorkerAvailabilityWarning(renderer, workerStats);
  stats.meshWorkerCopiedBytes = workerStats.copiedBytes;
  stats.meshWorkerTransferredBytes = workerStats.transferredBytes;
  stats.meshWorkerReturnedBytes = workerStats.returnedBytes;
  stats.meshWorkerClonedBytes = workerStats.clonedBytes;
  stats.meshWorkerDiscardedStaleBytes = workerStats.discardedStaleBytes;
  writeMeshBlockedReasonStats(stats, renderer, workerStats, renderOptions);
  stats.pixelRatio = canvasSize.pixelRatio;
  stats.pixelRatioCap = canvasSize.pixelRatioCap;
  stats.canvasCssWidth = canvasSize.cssWidth;
  stats.canvasCssHeight = canvasSize.cssHeight;
  stats.canvasBackingWidth = canvasSize.backingWidth;
  stats.canvasBackingHeight = canvasSize.backingHeight;
  stats.canvasPixels = canvasSize.canvasPixels;
}

function occlusionDecisionReasonCode(reason) {
  switch (String(reason ?? "disabled-setting")) {
    case "disabled-setting":
    case "off":
      return 0;
    case "requested":
      return 1;
    case "measuring":
      return 2;
    case "sampling":
    case "probe":
      return 3;
    case "beneficial":
      return 4;
    case "low-benefit":
      return 5;
    case "high-cost":
      return 6;
    case "high-preset":
      return 7;
    case "runtime-disabled":
      return 8;
    case "unsupported":
      return 9;
    case "severe-over-budget":
      return 10;
    case "recovery":
      return 11;
    default:
      return 99;
  }
}

function normalizeRenderOptions(options, out = {}) {
  if (typeof options === "number") {
    const meshBudget = Math.max(0, Math.floor(options));
    out.meshBuildBudget = meshBudget;
    out.meshUploadSectionBudget = meshBudget;
    out.meshUploadByteBudget = meshBudget * DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION;
    out.renderDistance = RENDER_DISTANCE;
    out.entityRenderDistance = RENDER_DISTANCE;
    out.pixelRatioCap = 2;
    out.clouds = true;
    out.weather = true;
    out.fog = true;
    out.particles = false;
    out.breakOverlay = null;
    out.fancyLeaves = DEFAULT_MESH_OPTIONS.fancyLeaves;
    out.smoothLighting = DEFAULT_MESH_OPTIONS.smoothLighting;
    out.sectionOcclusion = false;
    out.sectionOcclusionRequested = false;
    out.sectionOcclusionDecisionReason = "disabled-setting";
    out.occlusionRequested = false;
    out.occlusionActive = false;
    out.occlusionDecisionReason = "disabled-setting";
    out.occlusionSampleMode = "off";
    out.collectDiagnostics = false;
    out.sampleMeshLightHandoffDiagnostics = false;
    out.freshLightHandoffDiagnostics = false;
    out.forceLightHandoffDiagnostics = false;
    out.includeNonHardLightHandoffDiagnostics = false;
    out.startupWatchChunk = null;
    out.preloadMeshCandidates = [];
    out.allowPreloadMeshBuild = true;
    out.allowPreloadMeshUpload = false;
    out.preloadMeshBuildPausedReason = "none";
    out.preloadUploadBoundaryRadiusChunks = 0;
    out.stationaryPreloadUpload = false;
    out.requiredBacklog = 0;
    out.frameIndex = null;
    out.priorityContext = null;
    return out;
  }

  const meshBuildBudget = Number(options?.meshBuildBudget ?? options?.meshBudget ?? CHUNK_MESHES_PER_FRAME);
  const meshUploadSectionBudget = Number(options?.meshUploadSectionBudget ?? options?.meshUploadBudget ?? options?.meshBudget ?? CHUNK_MESHES_PER_FRAME);
  const meshUploadByteBudget = Number(options?.meshUploadByteBudget ?? (
    (Number.isFinite(meshUploadSectionBudget) ? meshUploadSectionBudget : CHUNK_MESHES_PER_FRAME) *
    DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION
  ));
  const renderDistance = Number(options?.renderDistance ?? RENDER_DISTANCE);
  const entityRenderDistance = Number(options?.entityRenderDistance ?? options?.entityDistance ?? renderDistance);
  const pixelRatioCap = Number(options?.pixelRatioCap ?? 2);
  out.meshBuildBudget = Math.max(0, Math.floor(Number.isFinite(meshBuildBudget) ? meshBuildBudget : CHUNK_MESHES_PER_FRAME));
  out.meshUploadSectionBudget = Math.max(0, Math.floor(Number.isFinite(meshUploadSectionBudget) ? meshUploadSectionBudget : CHUNK_MESHES_PER_FRAME));
  out.meshUploadByteBudget = Math.max(0, Math.floor(Number.isFinite(meshUploadByteBudget) ? meshUploadByteBudget : CHUNK_MESHES_PER_FRAME * DEFAULT_MESH_UPLOAD_BYTES_PER_SECTION));
  out.renderDistance = Math.max(1, Math.floor(Number.isFinite(renderDistance) ? renderDistance : RENDER_DISTANCE));
  out.entityRenderDistance = Math.min(
    out.renderDistance,
    Math.max(0, Math.floor(Number.isFinite(entityRenderDistance) ? entityRenderDistance : out.renderDistance)),
  );
  out.pixelRatioCap = Math.max(0.5, Number.isFinite(pixelRatioCap) ? pixelRatioCap : 2);
  out.clouds = options?.clouds !== false;
  out.weather = options?.weather !== false;
  out.fog = options?.fog !== false;
  out.particles = options?.particles === true;
  out.breakOverlay = normalizeBreakOverlay(options?.breakOverlay, out.breakOverlay);
  out.fancyLeaves = options?.fancyLeaves !== false;
  out.smoothLighting = options?.smoothLighting !== false;
  out.occlusionRequested = options?.occlusionRequested === true ||
    options?.sectionOcclusionRequested === true ||
    options?.sectionOcclusion === true ||
    options?.occlusionCulling === true;
  out.sectionOcclusionRequested = out.occlusionRequested;
  out.occlusionActive = options?.occlusionActive == null
    ? (options?.sectionOcclusion == null ? out.occlusionRequested : options.sectionOcclusion === true)
    : options.occlusionActive === true;
  out.occlusionDecisionReason = String(options?.occlusionDecisionReason ?? options?.sectionOcclusionDecisionReason ?? (
    out.occlusionActive
      ? "requested"
      : (out.occlusionRequested ? "runtime-disabled" : "disabled-setting")
  ));
  out.sectionOcclusionDecisionReason = out.occlusionDecisionReason;
  out.occlusionSampleMode = String(options?.occlusionSampleMode ?? (
    out.occlusionActive ? "active" : "off"
  ));
  out.sectionOcclusion = out.occlusionActive;
  out.sampleMeshLightHandoffDiagnostics = options?.sampleMeshLightHandoffDiagnostics === true;
  out.freshLightHandoffDiagnostics = options?.freshLightHandoffDiagnostics === true ||
    options?.performanceCaptureFreshMetrics === true ||
    options?.performanceCaptureLightHandoffDiagnostics === true;
  out.forceLightHandoffDiagnostics = options?.forceLightHandoffDiagnostics === true ||
    options?.forceMeshLightHandoffDiagnostics === true;
  out.includeNonHardLightHandoffDiagnostics = options?.includeNonHardLightHandoffDiagnostics === true ||
    options?.includeNonHardDiagnostics === true;
  out.collectDiagnostics = options?.collectDiagnostics === false && !out.forceLightHandoffDiagnostics
    ? false
    : (
      options?.collectDiagnostics === true ||
      out.sampleMeshLightHandoffDiagnostics ||
      out.freshLightHandoffDiagnostics ||
      out.forceLightHandoffDiagnostics
    );
  out.startupWatchChunk = normalizeStartupWatchChunk(options?.startupWatchChunk);
  out.preloadMeshCandidates = Array.isArray(options?.preloadMeshCandidates)
    ? options.preloadMeshCandidates
    : [];
  out.allowPreloadMeshBuild = options?.allowPreloadMeshBuild !== false;
  out.allowPreloadMeshUpload = options?.allowPreloadMeshUpload === true;
  out.preloadMeshBuildPausedReason = String(options?.preloadMeshBuildPausedReason ?? (
    out.allowPreloadMeshBuild ? "none" : "paused"
  ));
  out.preloadUploadBoundaryRadiusChunks = Math.max(
    0,
    Math.floor(Number.isFinite(options?.preloadUploadBoundaryRadiusChunks)
      ? options.preloadUploadBoundaryRadiusChunks
      : 0),
  );
  out.stationaryPreloadUpload = options?.stationaryPreloadUpload === true;
  out.preloadUploadPressureThrottle = options?.preloadUploadPressureThrottle === true;
  out.requiredBacklog = Math.max(0, Math.floor(Number.isFinite(options?.requiredBacklog)
    ? options.requiredBacklog
    : 0));
  out.frameIndex = Number.isFinite(options?.frameIndex) ? Math.max(0, Math.floor(options.frameIndex)) : null;
  out.priorityContext = options?.priorityContext ?? null;
  return out;
}

function normalizeStartupWatchChunk(value) {
  const cx = Number(value?.cx);
  const cz = Number(value?.cz);
  if (!Number.isFinite(cx) || !Number.isFinite(cz)) return null;
  return {
    cx: Math.floor(cx),
    cz: Math.floor(cz),
  };
}

function normalizeBreakOverlay(overlay, out = null) {
  if (!overlay || !Number.isFinite(overlay.stage)) return null;

  const normalized = out ?? { stage: 0 };
  normalized.stage = Math.max(0, Math.min(9, Math.floor(overlay.stage)));
  return normalized;
}

function normalizeMeshOptions(options = {}) {
  return {
    fancyLeaves: options?.fancyLeaves !== false,
    smoothLighting: options?.smoothLighting !== false,
  };
}

function chunkKey(chunk) {
  return `${chunk.cx},${chunk.cz}`;
}

function currentRenderFrame(renderer) {
  const frame = Number(renderer?.renderFrameIndex);
  return Number.isFinite(frame) ? Math.max(0, Math.floor(frame)) : 0;
}

function ensureMeshRetryCooldownFrames(renderer) {
  if (!(renderer.meshRetryCooldownFrames instanceof Map)) {
    renderer.meshRetryCooldownFrames = new Map();
  }
  return renderer.meshRetryCooldownFrames;
}

function isMeshRetryCooldownActive(renderer, key) {
  const cooldowns = renderer?.meshRetryCooldownFrames;
  if (!(cooldowns instanceof Map)) return false;

  const retryFrame = cooldowns.get(key);
  if (retryFrame == null) return false;

  if (currentRenderFrame(renderer) < retryFrame) return true;
  cooldowns.delete(key);
  return false;
}

function sweepExpiredMeshRetryCooldowns(renderer) {
  const cooldowns = renderer?.meshRetryCooldownFrames;
  if (!(cooldowns instanceof Map) || cooldowns.size === 0) return;

  const frame = currentRenderFrame(renderer);
  for (const [key, retryFrame] of cooldowns.entries()) {
    if (frame >= retryFrame) cooldowns.delete(key);
  }
}

function setMeshRetryCooldown(renderer, key) {
  ensureMeshRetryCooldownFrames(renderer).set(
    key,
    currentRenderFrame(renderer) + MESH_STALE_REQUEUE_COOLDOWN_FRAMES,
  );
}

function meshJobResultSectionYs(job, message) {
  const sectionYs = [];
  if (Array.isArray(job?.sectionYs)) sectionYs.push(...job.sectionYs);
  if (Array.isArray(message?.sectionYs)) sectionYs.push(...message.sectionYs);
  if (Array.isArray(message?.sections)) {
    for (const section of message.sections) {
      if (Number.isInteger(section?.sy)) sectionYs.push(section.sy);
    }
  }
  return uniqueSortedSectionYs(sectionYs);
}

function keepMeshJobSectionsRenderDirty(job, message) {
  const chunk = job?.chunk;
  if (!chunk) return;

  const sectionYs = meshJobResultSectionYs(job, message);
  if (sectionYs.length === 0) {
    chunk.markDirty?.(SectionDirtyFlag.RENDER, { bumpRenderVersion: false });
    return;
  }

  for (const sy of sectionYs) {
    if (chunk.isSectionDirty?.(sy, SectionDirtyFlag.RENDER)) {
      chunk.markDirty?.(SectionDirtyFlag.RENDER, { bumpRenderVersion: false });
      continue;
    }
    if (chunk.getSection?.(sy)) {
      chunk.markSectionDirty?.(sy, SectionDirtyFlag.RENDER, SectionDirtyReason.UNKNOWN);
    } else {
      chunk.markSparseSectionDirty?.(sy, SectionDirtyFlag.RENDER, SectionDirtyReason.UNKNOWN);
      chunk.markDirty?.(SectionDirtyFlag.RENDER, { bumpRenderVersion: false });
    }
  }
}

function markCurrentMeshJobStaleRequeueNeeded(renderer, key, job, message) {
  if (!renderer?.meshJobs || renderer.meshJobs.get(key) !== job) return false;

  const stats = ensureMeshWorkerStats(renderer);
  stats.staleRequeueNeeded += 1;
  stats.staleCurrentJobResults += 1;
  keepMeshJobSectionsRenderDirty(job, message);
  renderer.preloadMeshResults?.delete?.(key);
  if (job?.chunk) job.chunk.meshQueued = false;
  renderer.meshJobs.delete(key);
  setMeshRetryCooldown(renderer, key);
  return true;
}

function availableMeshWorkerEntry(renderer) {
  const entries = workerPoolEntries(renderer);
  if (entries.length > 0) {
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      if (!meshWorkerEntryBusy(renderer, entry)) return entry;
    }
    return null;
  }

  if (renderer.meshWorkerAvailable && renderer.meshWorker) {
    return { worker: renderer.meshWorker };
  }
  return null;
}

function workerPoolEntries(renderer) {
  return Array.isArray(renderer.meshWorkers) ? renderer.meshWorkers : [];
}

function meshWorkerEntryBusy(renderer, entry) {
  for (const job of renderer.meshJobs?.values?.() ?? []) {
    if (job.workerEntry === entry) return true;
  }
  return false;
}

function removeMeshWorkerEntry(renderer, entry, { cancelJobs = false } = {}) {
  if (typeof renderer.removeMeshWorker === "function" && Array.isArray(renderer.meshWorkers)) {
    renderer.removeMeshWorker(entry, { cancelJobs });
    return;
  }

  if (cancelJobs) {
    for (const [key, job] of renderer.meshJobs?.entries?.() ?? []) {
      if (job.workerEntry && job.workerEntry !== entry) continue;
      if (job.chunk) job.chunk.meshQueued = false;
      renderer.meshJobs.delete(key);
    }
  }

  entry.worker?.terminate?.();
  renderer.meshWorker?.terminate?.();
  ensureMeshWorkerStats(renderer).shutdownReleases += 1;
  renderer.meshWorkerAvailable = false;
  renderer.meshWorker = null;
  ensureMeshWorkerStats(renderer);
}

function transferablesByteLength(transferables = []) {
  let total = 0;
  for (let index = 0; index < transferables.length; index += 1) {
    total += byteLength(transferables[index]);
  }
  return total;
}

function meshResultPayloadBytes(message) {
  let bytes = 0;
  for (const section of message?.sections || []) {
    bytes += byteLength(section.opaque);
    bytes += byteLength(section.transparent);
  }
  return bytes;
}

function byteLength(value) {
  if (!value) return 0;
  if (typeof value.byteLength === "number") return value.byteLength;
  if (value.buffer && typeof value.buffer.byteLength === "number") return value.buffer.byteLength;
  return 0;
}

function meshResultPayloadBuffers(message) {
  const buffers = [];
  for (const section of message?.sections || []) {
    if (section.opaque) buffers.push(section.opaque);
    if (section.transparent) buffers.push(section.transparent);
  }
  return buffers;
}

function estimateClonedMessageBytes(message, transferables = []) {
  if (!message) return 0;
  const transferred = new Set(transferables.filter(Boolean));
  const seen = new Set();
  const estimate = (value) => {
    if (value == null) return 0;
    const type = typeof value;
    if (type === "string") return value.length * 2;
    if (type === "number") return 8;
    if (type === "boolean") return 4;
    if (type !== "object") return 0;
    if (value instanceof ArrayBuffer) return transferred.has(value) ? 0 : value.byteLength;
    if (ArrayBuffer.isView(value)) return transferred.has(value.buffer) ? 0 : value.byteLength;
    if (seen.has(value)) return 0;
    seen.add(value);
    let bytes = 0;
    if (Array.isArray(value)) {
      for (const item of value) bytes += estimate(item);
      return bytes;
    }
    for (const [key, item] of Object.entries(value)) {
      bytes += key.length * 2;
      bytes += estimate(item);
    }
    return bytes;
  };
  return estimate(message);
}

function defaultHardwareConcurrency() {
  return globalThis.navigator?.hardwareConcurrency ?? 1;
}

function normalizeHardwareConcurrency(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.max(1, Math.floor(number));
}

function normalizeWorkerCount(value, hardwareConcurrency) {
  const number = Number(value);
  if (!Number.isFinite(number)) return Math.min(1, hardwareConcurrency);
  return Math.min(hardwareConcurrency, Math.max(0, Math.floor(number)));
}

export function createChunkMeshJob(world, chunk, jobId = 0, options = {}) {
  const meshOptions = normalizeMeshOptions(options);
  const includeLightPayloads = meshOptions.smoothLighting;
  const sections = [];
  const transferables = [];
  let copiedBytes = 0;
  const addTransferable = (buffer) => {
    if (!buffer) return;
    transferables.push(buffer);
    copiedBytes += byteLength(buffer);
  };
  const sectionYs = Array.isArray(options.sectionYs)
    ? uniqueSortedSectionYs(options.sectionYs)
    : getCandidateMeshSectionYs(chunk, options);
  const sectionVersions = getSectionRenderVersions(chunk, sectionYs);

  // Meshing runs against copied snapshots. Their ArrayBuffers are transferred
  // to the worker and intentionally become detached on the sender side.
  const snapshotSectionYs = [];
  for (const sy of sectionYs) {
    const section = chunk.getSection(sy);
    if (!section || section.nonAirCount === 0) continue;

    const blocks = new Uint8Array(section.blocks);
    const metadata = new Uint8Array(section.metadata);
    const sectionMessage = {
      sy,
      blocks: blocks.buffer,
      metadata: metadata.buffer,
      nonAirCount: section.nonAirCount,
    };

    addTransferable(blocks.buffer);
    addTransferable(metadata.buffer);

    if (includeLightPayloads) {
      const skyLight = new Uint8Array(section.skyLight);
      const blockLight = new Uint8Array(section.blockLight);
      sectionMessage.skyLight = skyLight.buffer;
      sectionMessage.blockLight = blockLight.buffer;
      addTransferable(skyLight.buffer);
      addTransferable(blockLight.buffer);
    }

    sections.push(sectionMessage);
    snapshotSectionYs.push(sy);
  }

  const snapshotSectionSet = new Set(snapshotSectionYs);
  const neighborVersions = getNeighborRenderVersions(world, chunk, snapshotSectionYs);
  const verticalSlices = snapshotVerticalNeighborSlices(chunk, snapshotSectionYs, snapshotSectionSet, includeLightPayloads);
  const verticalSliceMessages = [];
  for (const slice of verticalSlices) {
    addTransferable(slice.blocks.buffer);
    if (slice.skyLight) addTransferable(slice.skyLight.buffer);
    if (slice.blockLight) addTransferable(slice.blockLight.buffer);
    verticalSliceMessages.push({
      y: slice.y,
      blocks: slice.blocks.buffer,
      skyLight: slice.skyLight?.buffer,
      blockLight: slice.blockLight?.buffer,
    });
  }

  const boundaries = snapshotChunkBoundaries(world, chunk, snapshotSectionYs);
  addTransferable(boundaries.west.buffer);
  addTransferable(boundaries.east.buffer);
  addTransferable(boundaries.north.buffer);
  addTransferable(boundaries.south.buffer);

  let boundaryLights = null;
  if (includeLightPayloads) {
    boundaryLights = snapshotChunkBoundaryLights(world, chunk, snapshotSectionYs);
    addTransferable(boundaryLights.skyWest.buffer);
    addTransferable(boundaryLights.skyEast.buffer);
    addTransferable(boundaryLights.skyNorth.buffer);
    addTransferable(boundaryLights.skySouth.buffer);
    addTransferable(boundaryLights.blockWest.buffer);
    addTransferable(boundaryLights.blockEast.buffer);
    addTransferable(boundaryLights.blockNorth.buffer);
    addTransferable(boundaryLights.blockSouth.buffer);
  }

  return {
    message: {
      type: "meshChunk",
      schemaVersion: MESH_WORKER_SCHEMA_VERSION,
      jobId,
      cx: chunk.cx,
      cz: chunk.cz,
      meshVersion: chunk.meshVersion,
      snapshotVersion: MESH_WORKER_SCHEMA_VERSION,
      provisional: Boolean(options.provisional),
      sectionYs,
      sectionVersions,
      neighborVersions,
      sections,
      verticalSlices: verticalSliceMessages,
      boundaryYMin: boundaries.yMin,
      boundaryYMax: boundaries.yMax,
      boundaries: {
        west: boundaries.west.buffer,
        east: boundaries.east.buffer,
        north: boundaries.north.buffer,
        south: boundaries.south.buffer,
      },
      boundaryLights: boundaryLights ? {
        skyWest: boundaryLights.skyWest.buffer,
        skyEast: boundaryLights.skyEast.buffer,
        skyNorth: boundaryLights.skyNorth.buffer,
        skySouth: boundaryLights.skySouth.buffer,
        blockWest: boundaryLights.blockWest.buffer,
        blockEast: boundaryLights.blockEast.buffer,
        blockNorth: boundaryLights.blockNorth.buffer,
        blockSouth: boundaryLights.blockSouth.buffer,
      } : null,
      options: meshOptions,
    },
    transferables,
    copiedBytes,
  };
}

function getSectionRenderVersions(chunk, sectionYs) {
  const versions = [];
  for (let index = 0; index < sectionYs.length; index += 1) {
    const sy = sectionYs[index];
    versions.push({
      sy,
      version: chunk.getSection(sy)?.renderVersion ?? -1,
      geometryVersion: chunk.getSection(sy)?.geometryVersion ?? -1,
    });
  }
  return versions;
}

function getNeighborRenderVersions(world, chunk, sectionYs) {
  if (!chunk || !Array.isArray(sectionYs) || sectionYs.length === 0) return [];

  const versions = [];
  const pushVersion = (direction, neighborChunk, sy) => {
    const section = neighborChunk?.getSection?.(sy) ?? null;
    versions.push({
      direction,
      cx: neighborChunk?.cx ?? chunk.cx,
      cz: neighborChunk?.cz ?? chunk.cz,
      sy,
      chunkLoaded: Boolean(neighborChunk),
      sectionLoaded: Boolean(section),
      meshVersion: neighborChunk?.meshVersion ?? -1,
      version: section?.renderVersion ?? -1,
      geometryVersion: section?.geometryVersion ?? -1,
    });
  };

  for (const sy of uniqueSortedSectionYs(sectionYs)) {
    pushVersion("west", world?.getChunk?.(chunk.cx - 1, chunk.cz), sy);
    pushVersion("east", world?.getChunk?.(chunk.cx + 1, chunk.cz), sy);
    pushVersion("north", world?.getChunk?.(chunk.cx, chunk.cz - 1), sy);
    pushVersion("south", world?.getChunk?.(chunk.cx, chunk.cz + 1), sy);
    if (sy > 0) pushVersion("down", chunk, sy - 1);
    if (sy + 1 < CHUNK_SECTION_COUNT) pushVersion("up", chunk, sy + 1);
  }
  return versions;
}

function areSectionVersionsCurrent(chunk, sectionVersions = [], { provisional = false } = {}) {
  for (const { sy, version, geometryVersion } of sectionVersions) {
    const section = chunk.getSection(sy);
    if (provisional) {
      if ((section?.geometryVersion ?? -1) !== (geometryVersion ?? -1)) return false;
      continue;
    }
    if ((section?.renderVersion ?? -1) !== version) return false;
  }
  return true;
}

function areNeighborVersionsCurrent(world, chunk, neighborVersions = [], { provisional = false } = {}) {
  if (!Array.isArray(neighborVersions) || neighborVersions.length === 0) return true;
  for (const entry of neighborVersions) {
    const neighborChunk = neighborChunkForVersionEntry(world, chunk, entry);
    const section = neighborChunk?.getSection?.(entry.sy) ?? null;
    if (Boolean(neighborChunk) !== Boolean(entry.chunkLoaded)) return false;
    if (Boolean(section) !== Boolean(entry.sectionLoaded)) return false;
    if (provisional) {
      if ((section?.geometryVersion ?? -1) !== (entry.geometryVersion ?? -1)) return false;
      continue;
    }
    if ((neighborChunk?.meshVersion ?? -1) !== (entry.meshVersion ?? -1)) return false;
    if ((section?.renderVersion ?? -1) !== (entry.version ?? -1)) return false;
  }
  return true;
}

function neighborChunkForVersionEntry(world, chunk, entry) {
  switch (entry?.direction) {
    case "west":
      return world?.getChunk?.(chunk.cx - 1, chunk.cz) ?? null;
    case "east":
      return world?.getChunk?.(chunk.cx + 1, chunk.cz) ?? null;
    case "north":
      return world?.getChunk?.(chunk.cx, chunk.cz - 1) ?? null;
    case "south":
      return world?.getChunk?.(chunk.cx, chunk.cz + 1) ?? null;
    case "up":
    case "down":
      return chunk;
    default:
      return world?.getChunk?.(entry?.cx, entry?.cz) ?? null;
  }
}

function isMeshSnapshotVersionCurrent(job, message) {
  return job?.snapshotVersion == null ||
    message?.snapshotVersion == null ||
    job.snapshotVersion === message.snapshotVersion;
}

function isMeshMessageSchemaCurrent(job, message) {
  return job?.schemaVersion == null ||
    message?.schemaVersion === job.schemaVersion;
}

export function getMeshSectionYs(chunk, options = {}) {
  const candidates = getCandidateMeshSectionYs(chunk, options);
  if (options.provisional) return candidates;
  if (candidates.length === 0 || !needsLightHandoffCheck(chunk, options)) return candidates;
  return candidates.filter((sy) => !isMeshSectionLightBlocked(options.world, chunk, sy, options));
}

function getCandidateMeshSectionYs(chunk, options = {}) {
  if (Array.isArray(options.sectionYs)) {
    return uniqueSortedSectionYs(options.sectionYs);
  }

  if (chunk?.renderState) {
    const dirtySectionYs = chunk.getDirtySectionYs?.(SectionDirtyFlag.RENDER) ?? [];
    if (dirtySectionYs.length > 0) return uniqueSortedSectionYs(dirtySectionYs);
  }

  return getRenderableSectionYsForRenderer(chunk);
}

function uniqueSortedSectionYs(sectionYs) {
  const unique = [];
  for (let index = 0; index < sectionYs.length; index += 1) {
    const sy = sectionYs[index];
    if (!Number.isInteger(sy) || sy < 0 || sy >= CHUNK_SECTION_COUNT) continue;
    if (unique.includes(sy)) continue;
    unique.push(sy);
  }
  unique.sort((a, b) => a - b);
  return unique;
}

function getRenderableSectionYsForRenderer(chunk) {
  if (!chunk) return [];
  if (typeof chunk.forEachRenderableSectionY === "function") {
    const sectionYs = [];
    chunk.forEachRenderableSectionY((sy) => {
      sectionYs.push(sy);
    });
    return sectionYs;
  }
  if (typeof chunk.refreshRenderableSectionCache === "function") {
    chunk.refreshRenderableSectionCache();
    const count = Math.max(0, Math.floor(Number(chunk.renderableSectionCount) || 0));
    let mask = Math.max(0, Math.floor(Number(chunk.renderableSectionMask) || 0));
    if (count <= 0 || mask === 0) return [];

    const minSectionY = Math.max(0, Math.floor(Number(chunk.renderableMinSectionY) || 0));
    const maxSectionY = Math.min(
      CHUNK_SECTION_COUNT - 1,
      Math.floor(Number(chunk.renderableMaxSectionY) || 0),
    );
    const sectionYs = [];
    while (mask !== 0) {
      const sectionBit = mask & -mask;
      mask &= ~sectionBit;
      const sy = 31 - Math.clz32(sectionBit);
      if (sy >= minSectionY && sy <= maxSectionY) sectionYs.push(sy);
    }
    return sectionYs;
  }

  const sectionYs = [];
  chunk.forEachAllocatedSection?.((section, sy) => {
    if (section.nonAirCount > 0) sectionYs.push(sy);
  });
  return sectionYs;
}

function meshSnapshotYRange(sectionYs) {
  if (!Array.isArray(sectionYs) || sectionYs.length === 0) {
    return {
      yMin: 0,
      yMax: -1,
      height: 0,
    };
  }

  let minSy = sectionYs[0];
  let maxSy = sectionYs[0];
  for (let index = 1; index < sectionYs.length; index += 1) {
    const sy = sectionYs[index];
    if (sy < minSy) minSy = sy;
    if (sy > maxSy) maxSy = sy;
  }
  const yMin = Math.max(0, minSy * CHUNK_SECTION_SIZE);
  const yMax = Math.min(WORLD_HEIGHT - 1, (maxSy + 1) * CHUNK_SECTION_SIZE - 1);
  return {
    yMin,
    yMax,
    height: Math.max(0, yMax - yMin + 1),
  };
}

function snapshotVerticalNeighborSlices(chunk, sectionYs, sectionSet, includeLightPayloads) {
  const slices = [];
  const queuedY = [];

  for (const sy of sectionYs) {
    maybePushVerticalSlice(chunk, sectionSet, includeLightPayloads, slices, queuedY, sy - 1, sy * CHUNK_SECTION_SIZE - 1, CHUNK_SECTION_SIZE - 1);
    maybePushVerticalSlice(chunk, sectionSet, includeLightPayloads, slices, queuedY, sy + 1, (sy + 1) * CHUNK_SECTION_SIZE, 0);
  }

  return slices;
}

function maybePushVerticalSlice(chunk, sectionSet, includeLightPayloads, slices, queuedY, neighborSy, y, ly) {
  if (neighborSy < 0 || neighborSy >= CHUNK_SECTION_COUNT || y < 0 || y >= WORLD_HEIGHT) return;
  if (sectionSet.has(neighborSy) || queuedY.includes(y)) return;

  const section = chunk.getSection(neighborSy);
  if (!section || (section.nonAirCount === 0 && !(includeLightPayloads && section.hasLightData))) return;

  const blocks = new Uint8Array(VERTICAL_MESH_SLICE_SIZE);
  const skyLight = includeLightPayloads ? new Uint8Array(VERTICAL_MESH_SLICE_SIZE) : null;
  const blockLight = includeLightPayloads ? new Uint8Array(VERTICAL_MESH_SLICE_SIZE) : null;
  let hasPayload = false;

  for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
    for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
      const index = lz * CHUNK_SIZE + lx;
      const blockId = section.getLocal(lx, ly, lz);
      blocks[index] = blockId;
      if (blockId !== BlockId.AIR) hasPayload = true;
      if (includeLightPayloads) {
        const sky = section.getSkyLightLocal(lx, ly, lz);
        const block = section.getBlockLightLocal(lx, ly, lz);
        skyLight[index] = sky;
        blockLight[index] = block;
        if (sky !== 0 || block !== 0) hasPayload = true;
      }
    }
  }

  if (!hasPayload) return;

  queuedY.push(y);
  slices.push({
    y,
    blocks,
    skyLight,
    blockLight,
  });
}

function snapshotChunkBoundaries(world, chunk, sectionYs) {
  const range = meshSnapshotYRange(sectionYs);
  const west = new Uint8Array(range.height * CHUNK_SIZE);
  const east = new Uint8Array(range.height * CHUNK_SIZE);
  const north = new Uint8Array(range.height * CHUNK_SIZE);
  const south = new Uint8Array(range.height * CHUNK_SIZE);
  const baseX = chunk.cx * CHUNK_SIZE;
  const baseZ = chunk.cz * CHUNK_SIZE;
  const canReadLoadedChunks = typeof world.getChunk === "function";
  const westChunk = canReadLoadedChunks ? meshBoundaryChunk(world, chunk.cx - 1, chunk.cz) : null;
  const eastChunk = canReadLoadedChunks ? meshBoundaryChunk(world, chunk.cx + 1, chunk.cz) : null;
  const northChunk = canReadLoadedChunks ? meshBoundaryChunk(world, chunk.cx, chunk.cz - 1) : null;
  const southChunk = canReadLoadedChunks ? meshBoundaryChunk(world, chunk.cx, chunk.cz + 1) : null;

  for (let y = range.yMin; y <= range.yMax; y += 1) {
    const row = (y - range.yMin) * CHUNK_SIZE;
    for (let offset = 0; offset < CHUNK_SIZE; offset += 1) {
      west[row + offset] = canReadLoadedChunks
        ? meshBoundaryBlock(westChunk, CHUNK_SIZE - 1, y, offset)
        : world.getBlock(baseX - 1, y, baseZ + offset);
      east[row + offset] = canReadLoadedChunks
        ? meshBoundaryBlock(eastChunk, 0, y, offset)
        : world.getBlock(baseX + CHUNK_SIZE, y, baseZ + offset);
      north[row + offset] = canReadLoadedChunks
        ? meshBoundaryBlock(northChunk, offset, y, CHUNK_SIZE - 1)
        : world.getBlock(baseX + offset, y, baseZ - 1);
      south[row + offset] = canReadLoadedChunks
        ? meshBoundaryBlock(southChunk, offset, y, 0)
        : world.getBlock(baseX + offset, y, baseZ + CHUNK_SIZE);
    }
  }

  return {
    yMin: range.yMin,
    yMax: range.yMax,
    west,
    east,
    north,
    south,
  };
}

function snapshotChunkBoundaryLights(world, chunk, sectionYs) {
  const range = meshSnapshotYRange(sectionYs);
  const skyWest = new Uint8Array(range.height * CHUNK_SIZE);
  const skyEast = new Uint8Array(range.height * CHUNK_SIZE);
  const skyNorth = new Uint8Array(range.height * CHUNK_SIZE);
  const skySouth = new Uint8Array(range.height * CHUNK_SIZE);
  const blockWest = new Uint8Array(range.height * CHUNK_SIZE);
  const blockEast = new Uint8Array(range.height * CHUNK_SIZE);
  const blockNorth = new Uint8Array(range.height * CHUNK_SIZE);
  const blockSouth = new Uint8Array(range.height * CHUNK_SIZE);
  const baseX = chunk.cx * CHUNK_SIZE;
  const baseZ = chunk.cz * CHUNK_SIZE;
  const canReadLoadedChunks = typeof world.getChunk === "function";
  const westChunk = canReadLoadedChunks ? meshBoundaryChunk(world, chunk.cx - 1, chunk.cz) : null;
  const eastChunk = canReadLoadedChunks ? meshBoundaryChunk(world, chunk.cx + 1, chunk.cz) : null;
  const northChunk = canReadLoadedChunks ? meshBoundaryChunk(world, chunk.cx, chunk.cz - 1) : null;
  const southChunk = canReadLoadedChunks ? meshBoundaryChunk(world, chunk.cx, chunk.cz + 1) : null;

  for (let y = range.yMin; y <= range.yMax; y += 1) {
    const row = (y - range.yMin) * CHUNK_SIZE;
    for (let offset = 0; offset < CHUNK_SIZE; offset += 1) {
      const westX = baseX - 1;
      const eastX = baseX + CHUNK_SIZE;
      const northZ = baseZ - 1;
      const southZ = baseZ + CHUNK_SIZE;
      const z = baseZ + offset;
      const x = baseX + offset;

      skyWest[row + offset] = canReadLoadedChunks
        ? meshBoundarySkyLight(westChunk, CHUNK_SIZE - 1, y, offset)
        : worldLightLevel(world, "getSkyLight", westX, y, z);
      skyEast[row + offset] = canReadLoadedChunks
        ? meshBoundarySkyLight(eastChunk, 0, y, offset)
        : worldLightLevel(world, "getSkyLight", eastX, y, z);
      skyNorth[row + offset] = canReadLoadedChunks
        ? meshBoundarySkyLight(northChunk, offset, y, CHUNK_SIZE - 1)
        : worldLightLevel(world, "getSkyLight", x, y, northZ);
      skySouth[row + offset] = canReadLoadedChunks
        ? meshBoundarySkyLight(southChunk, offset, y, 0)
        : worldLightLevel(world, "getSkyLight", x, y, southZ);
      blockWest[row + offset] = canReadLoadedChunks
        ? meshBoundaryBlockLight(westChunk, CHUNK_SIZE - 1, y, offset)
        : worldLightLevel(world, "getBlockLight", westX, y, z);
      blockEast[row + offset] = canReadLoadedChunks
        ? meshBoundaryBlockLight(eastChunk, 0, y, offset)
        : worldLightLevel(world, "getBlockLight", eastX, y, z);
      blockNorth[row + offset] = canReadLoadedChunks
        ? meshBoundaryBlockLight(northChunk, offset, y, CHUNK_SIZE - 1)
        : worldLightLevel(world, "getBlockLight", x, y, northZ);
      blockSouth[row + offset] = canReadLoadedChunks
        ? meshBoundaryBlockLight(southChunk, offset, y, 0)
        : worldLightLevel(world, "getBlockLight", x, y, southZ);
    }
  }

  return {
    yMin: range.yMin,
    yMax: range.yMax,
    skyWest,
    skyEast,
    skyNorth,
    skySouth,
    blockWest,
    blockEast,
    blockNorth,
    blockSouth,
  };
}

function meshBoundaryChunk(world, cx, cz) {
  const chunk = world.getChunk(cx, cz);
  if (!chunk || chunk.lifecycleState === ChunkLifecycleState.UNLOADING) return null;
  return chunk;
}

function meshBoundaryBlock(chunk, lx, y, lz) {
  return chunk?.getLocal?.(lx, y, lz) ?? BlockId.AIR;
}

function meshBoundarySkyLight(chunk, lx, y, lz) {
  return chunk?.getSkyLightLocal?.(lx, y, lz) ?? 0;
}

function meshBoundaryBlockLight(chunk, lx, y, lz) {
  return chunk?.getBlockLightLocal?.(lx, y, lz) ?? 0;
}

function meshNeighborBlock(world, chunk, x, y, z) {
  if (y < 0 || y >= WORLD_HEIGHT) return BlockId.AIR;
  if (!world || typeof world.getBlock !== "function") return BlockId.AIR;
  if (!chunk || typeof world.getChunk !== "function") return world.getBlock(x, y, z);

  const cx = blockChunkCoord(x);
  const cz = blockChunkCoord(z);
  if (cx === chunk.cx && cz === chunk.cz) return world.getBlock(x, y, z);

  const neighbor = meshBoundaryChunk(world, cx, cz);
  if (!neighbor) return BlockId.AIR;
  return meshBoundaryBlock(neighbor, blockLocalCoord(x), y, blockLocalCoord(z));
}

function blockChunkCoord(value) {
  return Math.floor(value / CHUNK_SIZE);
}

function blockLocalCoord(value) {
  return ((value % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
}

export function extractFrustumPlanes(out, matrix) {
  setFrustumPlane(out[0], matrix[3] + matrix[0], matrix[7] + matrix[4], matrix[11] + matrix[8], matrix[15] + matrix[12]);
  setFrustumPlane(out[1], matrix[3] - matrix[0], matrix[7] - matrix[4], matrix[11] - matrix[8], matrix[15] - matrix[12]);
  setFrustumPlane(out[2], matrix[3] + matrix[1], matrix[7] + matrix[5], matrix[11] + matrix[9], matrix[15] + matrix[13]);
  setFrustumPlane(out[3], matrix[3] - matrix[1], matrix[7] - matrix[5], matrix[11] - matrix[9], matrix[15] - matrix[13]);
  setFrustumPlane(out[4], matrix[3] + matrix[2], matrix[7] + matrix[6], matrix[11] + matrix[10], matrix[15] + matrix[14]);
  setFrustumPlane(out[5], matrix[3] - matrix[2], matrix[7] - matrix[6], matrix[11] - matrix[10], matrix[15] - matrix[14]);
  return out;
}

export function aabbIntersectsFrustum(planes, minX, minY, minZ, maxX, maxY, maxZ) {
  for (const plane of planes) {
    const x = plane[0] >= 0 ? maxX : minX;
    const y = plane[1] >= 0 ? maxY : minY;
    const z = plane[2] >= 0 ? maxZ : minZ;
    if (plane[0] * x + plane[1] * y + plane[2] * z + plane[3] < 0) return false;
  }
  return true;
}

function setFrustumPlane(out, a, b, c, d) {
  const length = Math.hypot(a, b, c);
  if (length <= 0.000001) {
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;
    return out;
  }

  out[0] = a / length;
  out[1] = b / length;
  out[2] = c / length;
  out[3] = d / length;
  return out;
}

function copyColor3(out, color) {
  out[0] = Number(color?.[0]) || 0;
  out[1] = Number(color?.[1]) || 0;
  out[2] = Number(color?.[2]) || 0;
  return out;
}

function writeLineVertices(out, offset, ax, ay, az, bx, by, bz) {
  out[offset] = ax;
  out[offset + 1] = ay;
  out[offset + 2] = az;
  out[offset + 3] = bx;
  out[offset + 4] = by;
  out[offset + 5] = bz;
  return offset + 6;
}

function writeColoredTransformedTriangleVertex(out, offset, px, py, pz, cosYaw, sinYaw, x, y, z, r, g, b, a) {
  out[offset] = px + x * cosYaw - z * sinYaw;
  out[offset + 1] = py + y;
  out[offset + 2] = pz + x * sinYaw + z * cosYaw;
  out[offset + 3] = r;
  out[offset + 4] = g;
  out[offset + 5] = b;
  out[offset + 6] = a;
  return offset + ENTITY_MODEL_VERTEX_COMPONENTS;
}

function writeColoredTransformedQuadTriangleVertices(
  out,
  offset,
  px,
  py,
  pz,
  cosYaw,
  sinYaw,
  ax,
  ay,
  az,
  bx,
  by,
  bz,
  cx,
  cy,
  cz,
  dx,
  dy,
  dz,
  r,
  g,
  b,
  a,
) {
  offset = writeColoredTransformedTriangleVertex(out, offset, px, py, pz, cosYaw, sinYaw, ax, ay, az, r, g, b, a);
  offset = writeColoredTransformedTriangleVertex(out, offset, px, py, pz, cosYaw, sinYaw, bx, by, bz, r, g, b, a);
  offset = writeColoredTransformedTriangleVertex(out, offset, px, py, pz, cosYaw, sinYaw, cx, cy, cz, r, g, b, a);
  offset = writeColoredTransformedTriangleVertex(out, offset, px, py, pz, cosYaw, sinYaw, ax, ay, az, r, g, b, a);
  offset = writeColoredTransformedTriangleVertex(out, offset, px, py, pz, cosYaw, sinYaw, cx, cy, cz, r, g, b, a);
  return writeColoredTransformedTriangleVertex(out, offset, px, py, pz, cosYaw, sinYaw, dx, dy, dz, r, g, b, a);
}

function writeColoredTransformedCuboidTriangleVertices(
  out,
  offset,
  px,
  py,
  pz,
  cosYaw,
  sinYaw,
  x0,
  y0,
  z0,
  x1,
  y1,
  z1,
  r,
  g,
  b,
  a,
) {
  offset = writeColoredTransformedQuadTriangleVertices(out, offset, px, py, pz, cosYaw, sinYaw, x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, r, g, b, a);
  offset = writeColoredTransformedQuadTriangleVertices(out, offset, px, py, pz, cosYaw, sinYaw, x1, y0, z1, x0, y0, z1, x0, y1, z1, x1, y1, z1, r, g, b, a);
  offset = writeColoredTransformedQuadTriangleVertices(out, offset, px, py, pz, cosYaw, sinYaw, x0, y0, z1, x0, y0, z0, x0, y1, z0, x0, y1, z1, r, g, b, a);
  offset = writeColoredTransformedQuadTriangleVertices(out, offset, px, py, pz, cosYaw, sinYaw, x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0, r, g, b, a);
  offset = writeColoredTransformedQuadTriangleVertices(out, offset, px, py, pz, cosYaw, sinYaw, x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1, r, g, b, a);
  return writeColoredTransformedQuadTriangleVertices(out, offset, px, py, pz, cosYaw, sinYaw, x0, y0, z1, x1, y0, z1, x1, y0, z0, x0, y0, z0, r, g, b, a);
}

function writeBoxLineVertices(out, x0, y0, z0, x1, y1, z1) {
  let offset = 0;
  offset = writeLineVertices(out, offset, x0, y0, z0, x1, y0, z0);
  offset = writeLineVertices(out, offset, x1, y0, z0, x1, y0, z1);
  offset = writeLineVertices(out, offset, x1, y0, z1, x0, y0, z1);
  offset = writeLineVertices(out, offset, x0, y0, z1, x0, y0, z0);
  offset = writeLineVertices(out, offset, x0, y1, z0, x1, y1, z0);
  offset = writeLineVertices(out, offset, x1, y1, z0, x1, y1, z1);
  offset = writeLineVertices(out, offset, x1, y1, z1, x0, y1, z1);
  offset = writeLineVertices(out, offset, x0, y1, z1, x0, y1, z0);
  offset = writeLineVertices(out, offset, x0, y0, z0, x0, y1, z0);
  offset = writeLineVertices(out, offset, x1, y0, z0, x1, y1, z0);
  offset = writeLineVertices(out, offset, x1, y0, z1, x1, y1, z1);
  writeLineVertices(out, offset, x0, y0, z1, x0, y1, z1);
  return out;
}

function isRenderableModelPart(part) {
  return Boolean(
    part &&
    Number.isFinite(part.minX) &&
    Number.isFinite(part.minY) &&
    Number.isFinite(part.minZ) &&
    Number.isFinite(part.maxX) &&
    Number.isFinite(part.maxY) &&
    Number.isFinite(part.maxZ) &&
    part.maxX > part.minX &&
    part.maxY > part.minY &&
    part.maxZ > part.minZ,
  );
}

function finiteOrDefault(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function colorComponent(color, index, fallback) {
  const value = Number(color?.[index]);
  return Number.isFinite(value) ? value : fallback;
}

function entityRenderBrightness(renderState) {
  const value = Number(renderState?.lightBrightness);
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

function drawBufferCanDraw(drawBuffer) {
  return drawBufferHasGpuBuffer(drawBuffer);
}

function litEntityColorComponent(color, index, fallback, brightness) {
  return colorComponent(color, index, fallback) * brightness;
}

export function getVisibleSectionYs(chunk, planes, out = [], stats = null) {
  const minX = chunk.cx * CHUNK_SIZE;
  const minZ = chunk.cz * CHUNK_SIZE;
  const maxX = minX + CHUNK_SIZE;
  const maxZ = minZ + CHUNK_SIZE;
  out.length = 0;

  const cache = getRenderableSectionCacheForVisibility(chunk);
  if (stats) {
    stats.allocatedSections += cache.allocatedSections;
    stats.emptySections += cache.emptySections;
    stats.renderableSections += cache.count;
    stats.renderableSectionCacheHits = (stats.renderableSectionCacheHits ?? 0) + cache.cacheHit;
    stats.renderableSectionCacheRefreshes = (stats.renderableSectionCacheRefreshes ?? 0) +
      cache.cacheRefresh;
    stats.renderableSectionCacheDirtyRefreshes =
      (stats.renderableSectionCacheDirtyRefreshes ?? 0) + cache.cacheRefresh;
    stats.renderableSectionScansAvoided = (stats.renderableSectionScansAvoided ?? 0) +
      cache.allocatedSectionScansAvoided;
    stats.allocatedSectionScansAvoided = (stats.allocatedSectionScansAvoided ?? 0) +
      cache.allocatedSectionScansAvoided;
  }
  if (cache.count <= 0 || cache.mask === 0) {
    if (stats) {
      stats.renderableSectionCacheSkippedEmptyChunks =
        (stats.renderableSectionCacheSkippedEmptyChunks ?? 0) + 1;
      stats.renderableEmptyChunkSkips = (stats.renderableEmptyChunkSkips ?? 0) + 1;
    }
    return out;
  }

  const chunkMinY = cache.minSectionY * CHUNK_SECTION_SIZE;
  const chunkMaxY = (cache.maxSectionY + 1) * CHUNK_SECTION_SIZE;
  if (!aabbIntersectsFrustum(planes, minX, chunkMinY, minZ, maxX, chunkMaxY, maxZ)) {
    if (stats) stats.culledSections += cache.count;
    return out;
  }

  let remainingMask = cache.mask;
  while (remainingMask !== 0) {
    const sectionBit = remainingMask & -remainingMask;
    remainingMask &= ~sectionBit;
    const sy = 31 - Math.clz32(sectionBit);
    if (sy < cache.minSectionY || sy > cache.maxSectionY) continue;
    if (stats) stats.renderableSectionMaskTests = (stats.renderableSectionMaskTests ?? 0) + 1;
    const minY = sy * CHUNK_SECTION_SIZE;
    const maxY = minY + CHUNK_SECTION_SIZE;
    if (aabbIntersectsFrustum(planes, minX, minY, minZ, maxX, maxY, maxZ)) {
      out.push(sy);
    } else if (stats) {
      stats.culledSections += 1;
    }
  }

  return out;
}

function getRenderableSectionCacheForVisibility(chunk) {
  const cacheWasDirty = chunk?.renderableSectionCacheDirty === true;
  chunk?.refreshRenderableSectionCache?.();
  const count = Math.max(0, Math.floor(Number(chunk?.renderableSectionCount) || 0));
  const mask = Math.max(0, Math.floor(Number(chunk?.renderableSectionMask) || 0));
  const minSectionY = Math.max(0, Math.floor(Number(chunk?.renderableMinSectionY) || 0));
  const maxSectionY = Math.min(
    CHUNK_SECTION_COUNT - 1,
    Math.floor(Number(chunk?.renderableMaxSectionY) || 0),
  );
  const allocatedSections = Math.max(
    0,
    Math.floor(Number(chunk?.renderableAllocatedSectionCount) || 0),
  );
  return {
    allocatedSections,
    emptySections: Math.max(0, Math.floor(Number(chunk?.renderableEmptySectionCount) || 0)),
    count,
    mask,
    minSectionY,
    maxSectionY: Math.max(minSectionY, maxSectionY),
    cacheHit: cacheWasDirty ? 0 : 1,
    cacheRefresh: cacheWasDirty ? 1 : 0,
    allocatedSectionScansAvoided: cacheWasDirty ? 0 : allocatedSections,
  };
}

function createSectionVisibilityStats() {
  return {
    allocatedSections: 0,
    emptySections: 0,
    renderableSections: 0,
    culledSections: 0,
    renderableSectionCacheHits: 0,
    renderableSectionCacheRefreshes: 0,
    renderableSectionCacheDirtyRefreshes: 0,
    renderableSectionCacheSkippedEmptyChunks: 0,
    renderableEmptyChunkSkips: 0,
    renderableSectionMaskTests: 0,
    renderableSectionScansAvoided: 0,
    allocatedSectionScansAvoided: 0,
  };
}

function resetSectionVisibilityStats(stats) {
  stats.allocatedSections = 0;
  stats.emptySections = 0;
  stats.renderableSections = 0;
  stats.culledSections = 0;
  stats.renderableSectionCacheHits = 0;
  stats.renderableSectionCacheRefreshes = 0;
  stats.renderableSectionCacheDirtyRefreshes = 0;
  stats.renderableSectionCacheSkippedEmptyChunks = 0;
  stats.renderableEmptyChunkSkips = 0;
  stats.renderableSectionMaskTests = 0;
  stats.renderableSectionScansAvoided = 0;
  stats.allocatedSectionScansAvoided = 0;
  return stats;
}

export function countVisibleDrawableSections(chunk, sectionYs) {
  if (!chunk.renderState || !Array.isArray(sectionYs)) return 0;

  let count = 0;
  for (const sy of sectionYs) {
    const sectionState = chunk.renderState.sections?.[sy];
    const hasOpaque = drawBufferCanDraw(sectionState?.opaque);
    const hasTransparent = drawBufferCanDraw(sectionState?.transparent);
    if (hasOpaque || hasTransparent) count += 1;
  }
  return count;
}

export function countVisibleDrawableSectionsForPass(chunk, sectionYs, pass) {
  if (!chunk.renderState || !Array.isArray(sectionYs)) return 0;

  let count = 0;
  for (const sy of sectionYs) {
    if (drawBufferCanDraw(chunk.renderState.sections?.[sy]?.[pass])) count += 1;
  }
  return count;
}

export function applyConservativeSectionOcclusion({
  cameraPosition,
  scopeChunks,
  visibleChunks,
  visibleChunkSections,
  scratch = createSectionOcclusionScratch(),
} = {}) {
  const stats = {
    culledChunks: 0,
    culledSections: 0,
    visitedSections: 0,
    drawableSections: 0,
    fallback: false,
  };
  if (
    !Array.isArray(cameraPosition) ||
    !Array.isArray(scopeChunks) ||
    !Array.isArray(visibleChunks) ||
    !(visibleChunkSections instanceof Map)
  ) {
    stats.fallback = true;
    return stats;
  }

  resetSectionOcclusionScratch(scratch);
  for (const chunk of scopeChunks) {
    scratch.scopeChunks.set(sectionChunkKey(chunk.cx, chunk.cz), chunk);
  }

  const cameraSection = sectionCoordsForPosition(cameraPosition);
  if (!scopeHasSection(scratch, cameraSection.cx, cameraSection.sy, cameraSection.cz)) {
    stats.fallback = true;
    return stats;
  }

  const cameraChunk = scopeChunk(scratch, cameraSection.cx, cameraSection.cz);
  const cameraChunkSection = cameraChunk?.getSection?.(cameraSection.sy) ?? null;
  if (
    cameraChunkSection &&
    !sectionCellTransparent(cameraChunkSection, cameraSection.lx, cameraSection.ly, cameraSection.lz)
  ) {
    stats.fallback = true;
    return stats;
  }

  enqueueOcclusionSection(scratch, cameraSection.cx, cameraSection.sy, cameraSection.cz, OCCLUSION_ALL_FACES);
  while (scratch.queueRead < scratch.queue.length) {
    const entry = scratch.queue[scratch.queueRead];
    scratch.queueRead += 1;
    processOcclusionSection(entry, scratch);
  }

  stats.visitedSections = scratch.visitedEntries.size;
  stats.drawableSections = scratch.drawableSections.size;

  for (let chunkIndex = visibleChunks.length - 1; chunkIndex >= 0; chunkIndex -= 1) {
    const chunk = visibleChunks[chunkIndex];
    const sectionYs = visibleChunkSections.get(chunk);
    if (!Array.isArray(sectionYs)) continue;

    let writeIndex = 0;
    let culledInChunk = 0;
    for (const sy of sectionYs) {
      const sectionKey = sectionVisibilityKey(chunk.cx, sy, chunk.cz);
      if (
        scratch.drawableSections.has(sectionKey) ||
        sectionBypassesOcclusion(chunk, sy)
      ) {
        sectionYs[writeIndex] = sy;
        writeIndex += 1;
      } else {
        culledInChunk += 1;
      }
    }
    sectionYs.length = writeIndex;
    stats.culledSections += culledInChunk;
    if (writeIndex === 0) {
      visibleChunkSections.delete(chunk);
      removeArrayEntryAt(visibleChunks, chunkIndex);
      if (culledInChunk > 0) stats.culledChunks += 1;
    }
  }

  return stats;
}

function createSectionOcclusionScratch() {
  return {
    scopeChunks: new Map(),
    drawableSections: new Set(),
    visitedEntries: new Map(),
    queue: [],
    queueRead: 0,
    sectionQueue: new Uint16Array(SECTION_VOLUME),
    sectionVisited: new Uint8Array(SECTION_VOLUME),
  };
}

function resetSectionOcclusionScratch(scratch) {
  scratch.scopeChunks ??= new Map();
  scratch.drawableSections ??= new Set();
  scratch.visitedEntries ??= new Map();
  scratch.queue ??= [];
  scratch.scopeChunks.clear();
  scratch.drawableSections.clear();
  scratch.visitedEntries.clear();
  scratch.queue.length = 0;
  scratch.queueRead = 0;
  scratch.sectionQueue ??= new Uint16Array(SECTION_VOLUME);
  scratch.sectionVisited ??= new Uint8Array(SECTION_VOLUME);
}

function processOcclusionSection(entry, scratch) {
  const { cx, sy, cz, entryMask } = entry;
  const key = sectionVisibilityKey(cx, sy, cz);
  const previousEntryMask = scratch.visitedEntries.get(key) ?? 0;
  const newEntryMask = entryMask & ~previousEntryMask;
  if (newEntryMask === 0) return;
  scratch.visitedEntries.set(key, previousEntryMask | newEntryMask);
  scratch.drawableSections.add(key);

  const chunk = scopeChunk(scratch, cx, cz);
  const section = chunk?.getSection?.(sy) ?? null;
  const connectivity = getSectionOcclusionConnectivity(section, scratch);
  const exitMask = reachableOcclusionFaceMask(connectivity, newEntryMask);
  if (exitMask === 0) return;

  for (const step of OCCLUSION_FACE_STEPS) {
    if ((exitMask & step.bit) === 0) continue;

    const nx = cx + step.dx;
    const nsy = sy + step.dy;
    const ncz = cz + step.dz;
    if (!scopeHasSection(scratch, nx, nsy, ncz)) continue;

    const neighborKey = sectionVisibilityKey(nx, nsy, ncz);
    scratch.drawableSections.add(neighborKey);

    const neighborChunk = scopeChunk(scratch, nx, ncz);
    const neighborSection = neighborChunk?.getSection?.(nsy) ?? null;
    const neighborConnectivity = getSectionOcclusionConnectivity(neighborSection, scratch);
    if ((neighborConnectivity.faceMask & step.opposite) === 0) continue;

    enqueueOcclusionSection(scratch, nx, nsy, ncz, step.opposite);
  }
}

function enqueueOcclusionSection(scratch, cx, sy, cz, entryMask) {
  scratch.queue.push({ cx, sy, cz, entryMask });
}

function getSectionOcclusionConnectivity(section, scratch) {
  if (!section || section.nonAirCount === 0) return EMPTY_SECTION_OCCLUSION_CONNECTIVITY;
  if (
    section.occlusionConnectivityVersion === section.renderVersion &&
    section.occlusionConnectivity
  ) {
    return section.occlusionConnectivity;
  }

  const rows = section.occlusionConnectivity?.rows ?? [0, 0, 0, 0, 0, 0];
  for (let index = 0; index < rows.length; index += 1) rows[index] = 0;
  const visited = scratch.sectionVisited;
  const queue = scratch.sectionQueue;
  visited.fill(0);
  let faceMask = 0;

  for (let ly = 0; ly < CHUNK_SECTION_SIZE; ly += 1) {
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const startIndex = sectionCellIndex(lx, ly, lz);
        if (visited[startIndex] || !sectionCellTransparent(section, lx, ly, lz)) continue;

        const componentMask = floodSectionTransparentComponent(section, scratch, lx, ly, lz);
        faceMask |= componentMask;
        for (let faceIndex = 0; faceIndex < OCCLUSION_FACE_BITS.length; faceIndex += 1) {
          if ((componentMask & OCCLUSION_FACE_BITS[faceIndex]) !== 0) {
            rows[faceIndex] |= componentMask;
          }
        }
      }
    }
  }

  const connectivity = {
    faceMask,
    rows,
  };
  section.occlusionConnectivity = connectivity;
  section.occlusionConnectivityVersion = section.renderVersion;
  queue[0] = 0;
  return connectivity;
}

function floodSectionTransparentComponent(section, scratch, lx, ly, lz) {
  const visited = scratch.sectionVisited;
  const queue = scratch.sectionQueue;
  let head = 0;
  let tail = 0;
  let faceMask = 0;
  const startIndex = sectionCellIndex(lx, ly, lz);
  visited[startIndex] = 1;
  queue[tail] = startIndex;
  tail += 1;

  while (head < tail) {
    const index = queue[head];
    head += 1;
    const cy = Math.floor(index / (CHUNK_SIZE * CHUNK_SIZE));
    const cz = Math.floor((index - cy * CHUNK_SIZE * CHUNK_SIZE) / CHUNK_SIZE);
    const cx = index - cy * CHUNK_SIZE * CHUNK_SIZE - cz * CHUNK_SIZE;
    faceMask |= sectionCellFaceMask(cx, cy, cz);

    tail = enqueueSectionTransparentNeighbor(section, visited, queue, tail, cx + 1, cy, cz);
    tail = enqueueSectionTransparentNeighbor(section, visited, queue, tail, cx - 1, cy, cz);
    tail = enqueueSectionTransparentNeighbor(section, visited, queue, tail, cx, cy + 1, cz);
    tail = enqueueSectionTransparentNeighbor(section, visited, queue, tail, cx, cy - 1, cz);
    tail = enqueueSectionTransparentNeighbor(section, visited, queue, tail, cx, cy, cz + 1);
    tail = enqueueSectionTransparentNeighbor(section, visited, queue, tail, cx, cy, cz - 1);
  }

  return faceMask;
}

function enqueueSectionTransparentNeighbor(section, visited, queue, tail, lx, ly, lz) {
  if (
    lx < 0 ||
    lx >= CHUNK_SIZE ||
    ly < 0 ||
    ly >= CHUNK_SECTION_SIZE ||
    lz < 0 ||
    lz >= CHUNK_SIZE
  ) {
    return tail;
  }

  const index = sectionCellIndex(lx, ly, lz);
  if (visited[index] || !sectionCellTransparent(section, lx, ly, lz)) return tail;
  visited[index] = 1;
  queue[tail] = index;
  return tail + 1;
}

function reachableOcclusionFaceMask(connectivity, entryMask) {
  if (!connectivity) return 0;
  if (connectivity === EMPTY_SECTION_OCCLUSION_CONNECTIVITY) return OCCLUSION_ALL_FACES;

  let mask = 0;
  for (let faceIndex = 0; faceIndex < OCCLUSION_FACE_BITS.length; faceIndex += 1) {
    if ((entryMask & OCCLUSION_FACE_BITS[faceIndex]) !== 0) {
      mask |= connectivity.rows[faceIndex] ?? 0;
    }
  }
  return mask;
}

function sectionBypassesOcclusion(chunk, sy) {
  const sectionState = chunk.renderState?.sections?.[sy];
  return drawBufferCanDraw(sectionState?.transparent);
}

function scopeHasSection(scratch, cx, sy, cz) {
  return sy >= 0 && sy < CHUNK_SECTION_COUNT && scratch.scopeChunks.has(sectionChunkKey(cx, cz));
}

function scopeChunk(scratch, cx, cz) {
  return scratch.scopeChunks.get(sectionChunkKey(cx, cz)) ?? null;
}

function sectionCoordsForPosition(position) {
  const x = Math.floor(Number(position[0]) || 0);
  const y = Math.floor(Number(position[1]) || 0);
  const z = Math.floor(Number(position[2]) || 0);
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const sy = Math.floor(y / CHUNK_SECTION_SIZE);
  return {
    cx,
    sy,
    cz,
    lx: x - cx * CHUNK_SIZE,
    ly: y - sy * CHUNK_SECTION_SIZE,
    lz: z - cz * CHUNK_SIZE,
  };
}

function sectionCellTransparent(section, lx, ly, lz) {
  const id = section.getLocal(lx, ly, lz);
  return !getBlock(id).opaque;
}

function sectionCellFaceMask(lx, ly, lz) {
  let mask = 0;
  if (lx === CHUNK_SIZE - 1) mask |= OCCLUSION_FACE_EAST;
  if (lx === 0) mask |= OCCLUSION_FACE_WEST;
  if (ly === CHUNK_SECTION_SIZE - 1) mask |= OCCLUSION_FACE_UP;
  if (ly === 0) mask |= OCCLUSION_FACE_DOWN;
  if (lz === CHUNK_SIZE - 1) mask |= OCCLUSION_FACE_SOUTH;
  if (lz === 0) mask |= OCCLUSION_FACE_NORTH;
  return mask;
}

function sectionCellIndex(lx, ly, lz) {
  return ly * CHUNK_SIZE * CHUNK_SIZE + lz * CHUNK_SIZE + lx;
}

function sectionVisibilityKey(cx, sy, cz) {
  return `${cx},${sy},${cz}`;
}

function sectionChunkKey(cx, cz) {
  return `${cx},${cz}`;
}

export function isChunkInRenderDistance(chunk, position, renderDistance = RENDER_DISTANCE) {
  const cx = chunk.cx * CHUNK_SIZE + CHUNK_SIZE / 2;
  const cz = chunk.cz * CHUNK_SIZE + CHUNK_SIZE / 2;
  const dx = cx - position[0];
  const dz = cz - position[2];
  const value = Number(renderDistance);
  const effectiveRenderDistance = Number.isFinite(value) ? value : RENDER_DISTANCE;
  const max = CHUNK_SIZE * (effectiveRenderDistance + 1.2);
  return dx * dx + dz * dz <= max * max;
}

export function normalizeRenderDistance(renderDistance = RENDER_DISTANCE) {
  const value = Number(renderDistance);
  return Math.max(
    1,
    Math.floor(Number.isFinite(value) ? value : RENDER_DISTANCE),
  );
}

export function renderDistanceChunkRadius(renderDistance = RENDER_DISTANCE) {
  return Math.ceil(normalizeRenderDistance(renderDistance) + 1.2);
}

export function writeRenderDistanceScopePosition(position, out = [0, 0, 0]) {
  const x = Math.floor(Number(position?.[0]) || 0);
  const z = Math.floor(Number(position?.[2]) || 0);
  const playerChunkX = Math.floor(x / CHUNK_SIZE);
  const playerChunkZ = Math.floor(z / CHUNK_SIZE);
  out[0] = playerChunkX * CHUNK_SIZE + CHUNK_SIZE / 2;
  out[1] = Number(position?.[1]) || 0;
  out[2] = playerChunkZ * CHUNK_SIZE + CHUNK_SIZE / 2;
  return out;
}

export function forEachRenderDistanceScopeCoord(position, renderDistance = RENDER_DISTANCE, offsets = null, callback = null) {
  if (!position || typeof callback !== "function") return 0;

  const normalizedRenderDistance = normalizeRenderDistance(renderDistance);
  const chunkRadius = renderDistanceChunkRadius(normalizedRenderDistance);
  const scopePosition = writeRenderDistanceScopePosition(position, [0, 0, 0]);
  const centerChunkX = Math.floor(scopePosition[0] / CHUNK_SIZE);
  const centerChunkZ = Math.floor(scopePosition[2] / CHUNK_SIZE);
  let count = 0;

  const visit = (dx, dz) => {
    const cx = centerChunkX + dx;
    const cz = centerChunkZ + dz;
    if (!isChunkInRenderDistance({ cx, cz }, scopePosition, normalizedRenderDistance)) return true;
    count += 1;
    return callback(cx, cz, dx, dz) !== false;
  };

  if (Array.isArray(offsets)) {
    for (const offset of offsets) {
      if (!offset) continue;
      if (Math.abs(offset.dx) > chunkRadius || Math.abs(offset.dz) > chunkRadius) continue;
      if (!visit(offset.dx, offset.dz)) break;
    }
    return count;
  }

  for (let dz = -chunkRadius; dz <= chunkRadius; dz += 1) {
    for (let dx = -chunkRadius; dx <= chunkRadius; dx += 1) {
      if (!visit(dx, dz)) return count;
    }
  }
  return count;
}

export function getRenderDistanceScopeOffsets(renderDistance = RENDER_DISTANCE) {
  const normalizedRenderDistance = normalizeRenderDistance(renderDistance);
  const cached = renderDistanceScopeOffsetCache.get(normalizedRenderDistance);
  if (cached) return cached;

  const chunkRadius = renderDistanceChunkRadius(normalizedRenderDistance);
  const scopePosition = [CHUNK_SIZE / 2, 0, CHUNK_SIZE / 2];
  const offsets = [];
  for (let dz = -chunkRadius; dz <= chunkRadius; dz += 1) {
    for (let dx = -chunkRadius; dx <= chunkRadius; dx += 1) {
      if (!isChunkInRenderDistance({ cx: dx, cz: dz }, scopePosition, normalizedRenderDistance)) continue;
      offsets.push({ dx, dz, distance: dx * dx + dz * dz });
    }
  }

  renderDistanceScopeOffsetCache.set(normalizedRenderDistance, offsets);
  return offsets;
}

export function createChunkScopeSignature() {
  return {
    count: 0,
    xor: 0,
    sum: 0,
  };
}

export function resetChunkScopeSignature(signature = createChunkScopeSignature()) {
  signature.count = 0;
  signature.xor = 0;
  signature.sum = 0;
  return signature;
}

export function addChunkCoordToScopeSignature(signature, cx, cz) {
  if (!signature || !Number.isInteger(cx) || !Number.isInteger(cz)) return signature;
  const hash = chunkCoordScopeHash(cx, cz);
  signature.count += 1;
  signature.xor = (signature.xor ^ hash) >>> 0;
  signature.sum = (signature.sum + hash) >>> 0;
  return signature;
}

export function chunkScopeSignatureHash(signature) {
  if (!signature) return 0;
  return (
    signature.xor ^
    Math.imul(signature.sum, CHUNK_SCOPE_HASH_PRIME) ^
    Math.imul(signature.count, CHUNK_SCOPE_HASH_COUNT_MIX)
  ) >>> 0;
}

function chunkCoordScopeHash(cx, cz) {
  let hash = 2166136261;
  hash = mixScopeHashInt(hash, cx);
  hash = mixScopeHashInt(hash, cz);
  return hash >>> 0;
}

function mixScopeHashInt(hash, value) {
  let mixed = hash >>> 0;
  const integer = value | 0;
  for (let byte = 0; byte < 4; byte += 1) {
    mixed ^= (integer >>> (byte * 8)) & 0xff;
    mixed = Math.imul(mixed, CHUNK_SCOPE_HASH_PRIME) >>> 0;
  }
  return mixed;
}

export function getRenderDistanceScope(world, position, renderDistance = RENDER_DISTANCE, out = null) {
  const chunks = out?.chunks ?? [];
  chunks.length = 0;
  let sectionCount = 0;
  const traversalStats = createRenderTraversalScopeStats();
  const normalizedRenderDistance = normalizeRenderDistance(renderDistance);
  const scopePosition = writeRenderDistanceScopePosition(position, out?.scopePosition ?? [0, 0, 0]);
  const scopeSignature = resetChunkScopeSignature(out?.scopeSignature ?? createChunkScopeSignature());
  const offsets = getRenderDistanceScopeOffsets(normalizedRenderDistance);
  forEachRenderDistanceScopeCoord(position, normalizedRenderDistance, offsets, (cx, cz) => {
    const chunk = getWorldChunkForScope(world, cx, cz);
    if (!chunk) return;
    if (!acceptChunkForHardRenderTraversal(chunk, scopePosition, normalizedRenderDistance, traversalStats)) {
      return;
    }
    chunks.push(chunk);
    addChunkCoordToScopeSignature(scopeSignature, chunk.cx, chunk.cz);
    sectionCount += chunk.allocatedSectionCount ?? 0;
  });
  if (out) {
    out.chunks = chunks;
    out.chunkCount = chunks.length;
    out.sectionCount = sectionCount;
    out.scopePosition = scopePosition;
    out.scopeSignature = scopeSignature;
    out.scopeHash = chunkScopeSignatureHash(scopeSignature);
    writeRenderTraversalScopeStats(out, traversalStats);
    return out;
  }
  return {
    chunks,
    chunkCount: chunks.length,
    sectionCount,
    scopePosition,
    scopeSignature,
    scopeHash: chunkScopeSignatureHash(scopeSignature),
    ...traversalStats,
  };
}

export function getCachedRenderDistanceScope(world, position, renderOptions = {}, cache = null) {
  const out = cache ?? {
    chunks: [],
    chunkCount: 0,
    sectionCount: 0,
  };
  const renderDistance = normalizeRenderDistance(renderOptions?.renderDistance ?? renderOptions ?? RENDER_DISTANCE);
  const playerChunkX = Math.floor(Math.floor(position[0]) / CHUNK_SIZE);
  const playerChunkZ = Math.floor(Math.floor(position[2]) / CHUNK_SIZE);
  const chunkScopeGeneration = typeof world?.getChunkScopeGeneration === "function"
    ? world.getChunkScopeGeneration()
    : (world?.chunks?.size ?? 0);
  const visibilityKey = `occlusion:${renderOptions?.occlusionActive === true ? 1 : 0}`;

  if (
    out.world === world &&
    out.playerChunkX === playerChunkX &&
    out.playerChunkZ === playerChunkZ &&
    out.renderDistance === renderDistance &&
    out.chunkScopeGeneration === chunkScopeGeneration &&
    out.visibilityKey === visibilityKey
  ) {
    out.cacheHit = true;
    out.scannedChunks = 0;
    out.preloadTraversalSkips = 0;
    out.retainedTraversalSkips = 0;
    out.nonHardScopeTraversalAttempts = 0;
    return out;
  }

  const chunks = out.chunks ?? [];
  chunks.length = 0;
  let sectionCount = 0;
  let scannedChunks = 0;
  const traversalStats = createRenderTraversalScopeStats();
  const scopePosition = writeRenderDistanceScopePosition(position, out.scopePosition ?? [0, 0, 0]);
  const scopeSignature = resetChunkScopeSignature(out.scopeSignature ?? createChunkScopeSignature());
  const offsets = getRenderDistanceScopeOffsets(renderDistance);
  forEachRenderDistanceScopeCoord(position, renderDistance, offsets, (cx, cz) => {
    scannedChunks += 1;
    const chunk = getWorldChunkForScope(world, cx, cz);
    if (!chunk) return;
    if (!acceptChunkForHardRenderTraversal(chunk, scopePosition, renderDistance, traversalStats)) {
      return;
    }
    chunks.push(chunk);
    addChunkCoordToScopeSignature(scopeSignature, chunk.cx, chunk.cz);
    sectionCount += chunk.allocatedSectionCount ?? 0;
  });

  out.chunks = chunks;
  out.chunkCount = chunks.length;
  out.sectionCount = sectionCount;
  out.world = world;
  out.playerChunkX = playerChunkX;
  out.playerChunkZ = playerChunkZ;
  out.renderDistance = renderDistance;
  out.scopePosition = scopePosition;
  out.scopeSignature = scopeSignature;
  out.scopeHash = chunkScopeSignatureHash(scopeSignature);
  out.chunkScopeGeneration = chunkScopeGeneration;
  out.visibilityKey = visibilityKey;
  out.cacheHit = false;
  out.scannedChunks = scannedChunks;
  writeRenderTraversalScopeStats(out, traversalStats);
  return out;
}

function createRenderTraversalScopeStats() {
  return {
    preloadTraversalSkips: 0,
    retainedTraversalSkips: 0,
    nonHardScopeTraversalAttempts: 0,
  };
}

function writeRenderTraversalScopeStats(out, stats) {
  out.preloadTraversalSkips = stats.preloadTraversalSkips;
  out.retainedTraversalSkips = stats.retainedTraversalSkips;
  out.nonHardScopeTraversalAttempts = stats.nonHardScopeTraversalAttempts;
  return out;
}

function acceptChunkForHardRenderTraversal(chunk, scopePosition, renderDistance, stats) {
  if (!chunk) return false;
  if (!isChunkInRenderDistance(chunk, scopePosition, renderDistance)) {
    stats.nonHardScopeTraversalAttempts += 1;
    if (chunk.activityClass === ChunkActivityClass.PRELOAD) {
      stats.preloadTraversalSkips += 1;
    } else if (chunk.activityClass === ChunkActivityClass.RETAINED) {
      stats.retainedTraversalSkips += 1;
    }
    return false;
  }

  writeChunkActivityHint(chunk, ChunkActivityClass.HARD, {
    loadingScope: ChunkLoadingScope.HARD,
    frame: -1,
    source: "render-scope-build",
  });
  return true;
}

function getWorldChunkForScope(world, cx, cz) {
  if (!world || !Number.isInteger(cx) || !Number.isInteger(cz)) return null;
  if (typeof world.getChunk === "function") return world.getChunk(cx, cz);
  return world.chunks?.get?.(sectionChunkKey(cx, cz)) ?? null;
}

export function buildChunkMesh(world, chunk, options = {}) {
  const opaque = [];
  const transparent = [];
  let naiveOpaqueVertices = 0;
  let naiveTransparentVertices = 0;
  const meshOptions = normalizeMeshOptions(options);
  const sectionYs = Array.isArray(options.sectionYs) ? new Set(uniqueSortedSectionYs(options.sectionYs)) : null;

  chunk.forEachAllocatedSection((section, sy) => {
    if (sectionYs && !sectionYs.has(sy)) return;
    if (section.nonAirCount === 0) return;

    const stats = pushSectionMesh(world, chunk, section, sy, opaque, transparent, meshOptions);
    naiveOpaqueVertices += stats.opaque;
    naiveTransparentVertices += stats.transparent;
  });

  return {
    opaque: new Float32Array(opaque),
    transparent: new Float32Array(transparent),
    naiveVertices: naiveOpaqueVertices + naiveTransparentVertices,
    naiveOpaqueVertices,
    naiveTransparentVertices,
  };
}

export function buildChunkSectionMesh(world, chunk, section, sy, options = {}) {
  const opaque = [];
  const transparent = [];
  const stats = pushSectionMesh(world, chunk, section, sy, opaque, transparent, normalizeMeshOptions(options));

  return {
    opaque: new Float32Array(opaque),
    transparent: new Float32Array(transparent),
    naiveVertices: stats.opaque + stats.transparent,
    naiveOpaqueVertices: stats.opaque,
    naiveTransparentVertices: stats.transparent,
  };
}

function pushSectionMesh(world, chunk, section, sy, opaque, transparent, meshOptions) {
  if (section.nonAirCount === 0) {
    return {
      opaque: 0,
      transparent: 0,
    };
  }

  const baseY = sy * CHUNK_SECTION_SIZE;
  let naiveOpaqueVertices = 0;
  let naiveTransparentVertices = 0;

  for (let ly = 0; ly < CHUNK_SECTION_SIZE; ly += 1) {
    const y = baseY + ly;

    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const id = section.getLocal(lx, ly, lz);
        if (id === BlockId.AIR) continue;

        const block = getBlock(id);
        if (isGreedyOpaqueCube(block)) continue;

        const wx = chunk.cx * CHUNK_SIZE + lx;
        const wz = chunk.cz * CHUNK_SIZE + lz;
        const target = block.transparent ? transparent : opaque;

        switch (block.renderType) {
          case RenderType.NONE:
            continue;
          case RenderType.CROSS: {
            const skyLight = meshSkyLightLevel(meshOptions, world, wx, y, wz);
            const blockLight = meshBlockLightLevel(meshOptions, world, wx, y, wz, block);
            pushCross(target, wx, y, wz, id, { skyLight, blockLight });
            naiveTransparentVertices += 12;
            continue;
          }
          case RenderType.TORCH: {
            const metadata = section.getMetadataLocal?.(lx, ly, lz) ?? 0;
            const skyLight = meshSkyLightLevel(meshOptions, world, wx, y, wz);
            const blockLight = meshBlockLightLevel(meshOptions, world, wx, y, wz, block);
            pushTorch(target, wx, y, wz, id, metadata, { skyLight, blockLight });
            naiveTransparentVertices += 30;
            continue;
          }
          case RenderType.LAYER: {
            const skyLight = meshSkyLightLevel(meshOptions, world, wx, y + 1, wz);
            const blockLight = meshBlockLightLevel(meshOptions, world, wx, y + 1, wz, block);
            pushLayer(target, wx, y, wz, id, { skyLight, blockLight });
            naiveTransparentVertices += 30;
            continue;
          }
          case RenderType.CUBE:
          case RenderType.FLUID:
          default:
            break;
        }

        for (const face of FACES) {
          const nx = wx + face.normal[0];
          const ny = y + face.normal[1];
          const nz = wz + face.normal[2];
          const neighborId = meshNeighborBlock(world, chunk, nx, ny, nz);
          const neighbor = getBlock(neighborId);

          if (!isFaceVisible(block, id, neighbor, neighborId, meshOptions)) continue;
          pushFace(
            target,
            wx,
            y,
            wz,
            id,
            face,
            meshSkyLightLevel(meshOptions, world, nx, ny, nz),
            meshBlockLightLevel(meshOptions, world, nx, ny, nz, block),
          );
          if (block.transparent) {
            naiveTransparentVertices += 6;
          } else {
            naiveOpaqueVertices += 6;
          }
        }
      }
    }
  }

  naiveOpaqueVertices += pushGreedyOpaqueCubeFaces(world, chunk, section, sy, opaque, meshOptions);
  return {
    opaque: naiveOpaqueVertices,
    transparent: naiveTransparentVertices,
  };
}

function isFaceVisible(block, id, neighbor, neighborId, meshOptions = DEFAULT_MESH_OPTIONS) {
  if (
    meshOptions.fancyLeaves &&
    block.material === BlockMaterial.LEAVES &&
    neighbor.material === BlockMaterial.LEAVES
  ) {
    return true;
  }

  if (block.transparent) {
    return neighborId !== id && !neighbor.opaque;
  }

  return !neighbor.opaque;
}

function isGreedyOpaqueCube(block) {
  return block.renderType === RenderType.CUBE && block.opaque && !block.transparent;
}

function pushGreedyOpaqueCubeFaces(world, chunk, section, sy, target, meshOptions) {
  let naiveVertices = 0;
  for (const face of FACES) {
    naiveVertices += pushGreedyFaceDirection(world, chunk, section, sy, face, target, meshOptions);
  }
  return naiveVertices;
}

function pushGreedyFaceDirection(world, chunk, section, sy, face, target, meshOptions) {
  const signatures = GREEDY_MESH_SCRATCH.signatures;
  const textures = GREEDY_MESH_SCRATCH.textures;
  const skyLights = GREEDY_MESH_SCRATCH.skyLights;
  const blockLights = GREEDY_MESH_SCRATCH.blockLights;
  const faceId = face.id;
  const normalX = face.normal[0];
  const normalY = face.normal[1];
  const normalZ = face.normal[2];
  const chunkBaseX = chunk.cx * CHUNK_SIZE;
  const chunkBaseZ = chunk.cz * CHUNK_SIZE;
  const sectionBaseY = sy * CHUNK_SECTION_SIZE;
  let naiveVertices = 0;

  for (let slice = 0; slice < CHUNK_SIZE; slice += 1) {
    signatures.fill(GREEDY_EMPTY_SIGNATURE);

    for (let v = 0; v < CHUNK_SIZE; v += 1) {
      for (let u = 0; u < CHUNK_SIZE; u += 1) {
        let lx = u;
        let ly = v;
        let lz = slice;
        switch (faceId) {
          case FACE_EAST:
          case FACE_WEST:
            lx = slice;
            ly = v;
            lz = u;
            break;
          case FACE_UP:
          case FACE_DOWN:
            lx = u;
            ly = slice;
            lz = v;
            break;
          default:
            break;
        }

        const id = section.getLocal(lx, ly, lz);
        if (id === BlockId.AIR) continue;

        const block = getBlock(id);
        if (!isGreedyOpaqueCube(block)) continue;

        const wx = chunkBaseX + lx;
        const y = sectionBaseY + ly;
        const wz = chunkBaseZ + lz;
        const neighborId = meshNeighborBlock(world, chunk, wx + normalX, y + normalY, wz + normalZ);
        const neighbor = getBlock(neighborId);
        if (!isFaceVisible(block, id, neighbor, neighborId, meshOptions)) continue;

        const texture = getTextureIndex(tileForBlockFace(id, faceId));
        const lightX = wx + normalX;
        const lightY = y + normalY;
        const lightZ = wz + normalZ;
        const skyLight = meshSkyLightLevel(meshOptions, world, lightX, lightY, lightZ);
        const blockLight = meshBlockLightLevel(meshOptions, world, lightX, lightY, lightZ, block);
        const maskIndex = v * CHUNK_SIZE + u;
        signatures[maskIndex] = greedyMergeSignature(texture, skyLight, blockLight, block);
        textures[maskIndex] = texture;
        skyLights[maskIndex] = skyLight;
        blockLights[maskIndex] = blockLight;
        naiveVertices += 6;
      }
    }

    for (let v = 0; v < CHUNK_SIZE; v += 1) {
      for (let u = 0; u < CHUNK_SIZE;) {
        const entryIndex = v * CHUNK_SIZE + u;
        const signature = signatures[entryIndex];
        if (signature === GREEDY_EMPTY_SIGNATURE) {
          u += 1;
          continue;
        }

        let width = 1;
        while (u + width < CHUNK_SIZE && signatures[v * CHUNK_SIZE + u + width] === signature) {
          width += 1;
        }

        let height = 1;
        let done = false;
        while (v + height < CHUNK_SIZE && !done) {
          for (let offset = 0; offset < width; offset += 1) {
            if (signatures[(v + height) * CHUNK_SIZE + u + offset] !== signature) {
              done = true;
              break;
            }
          }
          if (!done) height += 1;
        }

        pushGreedyFace(
          target,
          chunk,
          sy,
          face,
          slice,
          u,
          v,
          width,
          height,
          textures[entryIndex],
          skyLights[entryIndex],
          blockLights[entryIndex],
        );

        for (let clearV = 0; clearV < height; clearV += 1) {
          for (let clearU = 0; clearU < width; clearU += 1) {
            signatures[(v + clearV) * CHUNK_SIZE + u + clearU] = GREEDY_EMPTY_SIGNATURE;
          }
        }

        u += width;
      }
    }
  }

  return naiveVertices;
}

function greedyMergeSignature(texture, skyLight, blockLight, block) {
  // Numeric merge keys avoid per-face string construction while preserving the
  // existing merge contract: texture, light, opacity, material, and render type.
  const opacity = Math.max(0, Math.min(15, Math.floor(Number(block.opacity) || 0)));
  const material = GREEDY_MATERIAL_CODES.get(block.material) ?? 0;
  const renderType = RenderTypeCode[block.renderType] ?? 0;
  return (((((texture + 1) * GREEDY_LIGHT_RADIX + skyLight) *
    GREEDY_LIGHT_RADIX + blockLight) *
    GREEDY_OPACITY_RADIX + opacity) *
    GREEDY_MATERIAL_RADIX + material) *
    GREEDY_RENDER_TYPE_RADIX + renderType + 1;
}

function worldLightLevel(world, methodName, x, y, z) {
  const getter = world?.[methodName];
  if (typeof getter !== "function") return 0;

  const value = getter.call(world, x, y, z);
  return Number.isFinite(value) ? Math.max(0, Math.min(MAX_LIGHT_LEVEL, value)) : 0;
}

function meshSkyLightLevel(meshOptions, world, x, y, z) {
  return meshOptions.smoothLighting
    ? worldLightLevel(world, "getSkyLight", x, y, z)
    : MAX_LIGHT_LEVEL;
}

function meshBlockLightLevel(meshOptions, world, x, y, z, block) {
  const emission = blockLightEmission(block);
  if (!meshOptions.smoothLighting) return emission;
  return Math.max(worldLightLevel(world, "getBlockLight", x, y, z), emission);
}

function blockLightEmission(block) {
  const emission = Math.floor(Number(block?.lightEmission) || 0);
  return Math.max(0, Math.min(MAX_LIGHT_LEVEL, emission));
}

function pushGreedyFace(target, chunk, sy, face, slice, u, v, width, height, texture, skyLight, blockLight) {
  const x0 = chunk.cx * CHUNK_SIZE;
  const y0 = sy * CHUNK_SECTION_SIZE;
  const z0 = chunk.cz * CHUNK_SIZE;

  switch (face.id) {
    case FACE_EAST: {
      const x = x0 + slice + 1;
      const y = y0 + v;
      const z = z0 + u;
      pushTexturedQuadRaw(
        target, texture, face.shade, skyLight, blockLight,
        x, y, z, 0, height,
        x, y + height, z, 0, 0,
        x, y + height, z + width, width, 0,
        x, y, z, 0, height,
        x, y + height, z + width, width, 0,
        x, y, z + width, width, height,
      );
      return;
    }
    case FACE_WEST: {
      const x = x0 + slice;
      const y = y0 + v;
      const z = z0 + u;
      pushTexturedQuadRaw(
        target, texture, face.shade, skyLight, blockLight,
        x, y, z + width, 0, height,
        x, y + height, z + width, 0, 0,
        x, y + height, z, width, 0,
        x, y, z + width, 0, height,
        x, y + height, z, width, 0,
        x, y, z, width, height,
      );
      return;
    }
    case FACE_UP: {
      const x = x0 + u;
      const y = y0 + slice + 1;
      const z = z0 + v;
      pushTexturedQuadRaw(
        target, texture, face.shade, skyLight, blockLight,
        x, y, z + height, 0, height,
        x + width, y, z + height, width, height,
        x + width, y, z, width, 0,
        x, y, z + height, 0, height,
        x + width, y, z, width, 0,
        x, y, z, 0, 0,
      );
      return;
    }
    case FACE_DOWN: {
      const x = x0 + u;
      const y = y0 + slice;
      const z = z0 + v;
      pushTexturedQuadRaw(
        target, texture, face.shade, skyLight, blockLight,
        x, y, z, 0, height,
        x + width, y, z, width, height,
        x + width, y, z + height, width, 0,
        x, y, z, 0, height,
        x + width, y, z + height, width, 0,
        x, y, z + height, 0, 0,
      );
      return;
    }
    case FACE_SOUTH: {
      const x = x0 + u;
      const y = y0 + v;
      const z = z0 + slice + 1;
      pushTexturedQuadRaw(
        target, texture, face.shade, skyLight, blockLight,
        x + width, y, z, 0, height,
        x + width, y + height, z, 0, 0,
        x, y + height, z, width, 0,
        x + width, y, z, 0, height,
        x, y + height, z, width, 0,
        x, y, z, width, height,
      );
      return;
    }
    case FACE_NORTH:
    default: {
      const x = x0 + u;
      const y = y0 + v;
      const z = z0 + slice;
      pushTexturedQuadRaw(
        target, texture, face.shade, skyLight, blockLight,
        x, y, z, 0, height,
        x, y + height, z, 0, 0,
        x + width, y + height, z, width, 0,
        x, y, z, 0, height,
        x + width, y + height, z, width, 0,
        x + width, y, z, width, height,
      );
    }
  }
}

function pushFace(target, x, y, z, blockId, face, skyLight = 15, blockLight = 0) {
  pushTexturedQuad(target, x, y, z, blockId, face.id, face.shade, face.corners, skyLight, blockLight);
}

function pushCross(
  target,
  x,
  y,
  z,
  blockId,
  { inset = 0.12, height = 1, shade = 0.92, skyLight = 15, blockLight = 0 } = {},
) {
  const min = inset;
  const max = 1 - inset;
  const top = Math.max(0, Math.min(1, height));
  const planes = [
    [
      [min, 0, min, 0, 1],
      [min, top, min, 0, 0],
      [max, top, max, 1, 0],
      [min, 0, min, 0, 1],
      [max, top, max, 1, 0],
      [max, 0, max, 1, 1],
    ],
    [
      [max, 0, min, 0, 1],
      [max, top, min, 0, 0],
      [min, top, max, 1, 0],
      [max, 0, min, 0, 1],
      [min, top, max, 1, 0],
      [min, 0, max, 1, 1],
    ],
  ];

  for (const corners of planes) {
    pushSpriteTexturedQuad(target, x, y, z, blockId, FACE_NORTH, shade, corners, skyLight, blockLight);
  }
}

function pushTorch(target, x, y, z, blockId, metadata, { skyLight = 15, blockLight = 0 } = {}) {
  const orientation = torchOrientationFromMetadata(metadata);
  const bottomCenter = [
    x + 0.5 - orientation[0] * 0.24,
    y + (orientation[1] === 1 ? 0 : 0.2),
    z + 0.5 - orientation[2] * 0.24,
  ];
  const topCenter = [
    x + 0.5 + orientation[0] * 0.14,
    y + (orientation[1] === 1 ? TORCH_HEIGHT : 0.74),
    z + 0.5 + orientation[2] * 0.14,
  ];
  const axis = [
    topCenter[0] - bottomCenter[0],
    topCenter[1] - bottomCenter[1],
    topCenter[2] - bottomCenter[2],
  ];
  const crossU = orientation[0] !== 0
    ? [0, 0, TORCH_HALF_WIDTH]
    : [TORCH_HALF_WIDTH, 0, 0];
  const crossV = normalizeVector3(crossProduct(axis, crossU), TORCH_HALF_WIDTH);
  const u = orientation[1] === 1 ? [TORCH_HALF_WIDTH, 0, 0] : crossU;
  const v = orientation[1] === 1 ? [0, 0, TORCH_HALF_WIDTH] : crossV;

  const bottom = squareCornersAround(bottomCenter, u, v);
  const top = squareCornersAround(topCenter, u, v);
  pushTorchQuad(target, blockId, 0.94, skyLight, blockLight, bottom[0], top[0], top[1], bottom[1]);
  pushTorchQuad(target, blockId, 0.82, skyLight, blockLight, bottom[1], top[1], top[2], bottom[2]);
  pushTorchQuad(target, blockId, 0.94, skyLight, blockLight, bottom[2], top[2], top[3], bottom[3]);
  pushTorchQuad(target, blockId, 0.82, skyLight, blockLight, bottom[3], top[3], top[0], bottom[0]);
  pushTorchQuad(target, blockId, 1, skyLight, blockLight, top[0], top[3], top[2], top[1]);
}

function torchOrientationFromMetadata(metadata) {
  switch (metadata | 0) {
    case 1:
      return [1, 0, 0];
    case 2:
      return [-1, 0, 0];
    case 3:
      return [0, 0, 1];
    case 4:
      return [0, 0, -1];
    case TORCH_FLOOR_METADATA:
    default:
      return [0, 1, 0];
  }
}

function squareCornersAround(center, u, v) {
  return [
    [center[0] - u[0] - v[0], center[1] - u[1] - v[1], center[2] - u[2] - v[2]],
    [center[0] + u[0] - v[0], center[1] + u[1] - v[1], center[2] + u[2] - v[2]],
    [center[0] + u[0] + v[0], center[1] + u[1] + v[1], center[2] + u[2] + v[2]],
    [center[0] - u[0] + v[0], center[1] - u[1] + v[1], center[2] - u[2] + v[2]],
  ];
}

function crossProduct(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalizeVector3(value, length = 1) {
  const magnitude = Math.hypot(value[0], value[1], value[2]);
  if (magnitude <= 1e-8) return [0, length, 0];
  const scale = length / magnitude;
  return [value[0] * scale, value[1] * scale, value[2] * scale];
}

function pushTorchQuad(target, blockId, shade, skyLight, blockLight, a, b, c, d) {
  const tile = getTextureIndex(tileForBlockFace(blockId, FACE_NORTH));
  const u0 = spriteUv(0.375);
  const u1 = spriteUv(0.625);
  const v0 = spriteUv(0);
  const v1 = spriteUv(1);
  pushTexturedQuadRaw(
    target,
    tile,
    shade,
    skyLight,
    blockLight,
    a[0], a[1], a[2], u0, v1,
    b[0], b[1], b[2], u0, v0,
    c[0], c[1], c[2], u1, v0,
    a[0], a[1], a[2], u0, v1,
    c[0], c[1], c[2], u1, v0,
    d[0], d[1], d[2], u1, v1,
  );
}

function pushLayer(target, x, y, z, blockId, { height = 0.125, skyLight = 15, blockLight = 0 } = {}) {
  const top = Math.max(0.02, Math.min(1, height));
  const faces = [
    {
      faceId: FACE_UP,
      shade: 1,
      corners: [
        [0, top, 0, 0, 0],
        [1, top, 0, 1, 0],
        [1, top, 1, 1, 1],
        [0, top, 0, 0, 0],
        [1, top, 1, 1, 1],
        [0, top, 1, 0, 1],
      ],
    },
    {
      faceId: FACE_EAST,
      shade: 0.82,
      corners: [
        [1, 0, 0, 0, 1],
        [1, top, 0, 0, 0],
        [1, top, 1, 1, 0],
        [1, 0, 0, 0, 1],
        [1, top, 1, 1, 0],
        [1, 0, 1, 1, 1],
      ],
    },
    {
      faceId: FACE_WEST,
      shade: 0.82,
      corners: [
        [0, 0, 1, 0, 1],
        [0, top, 1, 0, 0],
        [0, top, 0, 1, 0],
        [0, 0, 1, 0, 1],
        [0, top, 0, 1, 0],
        [0, 0, 0, 1, 1],
      ],
    },
    {
      faceId: FACE_SOUTH,
      shade: 0.9,
      corners: [
        [1, 0, 1, 0, 1],
        [1, top, 1, 0, 0],
        [0, top, 1, 1, 0],
        [1, 0, 1, 0, 1],
        [0, top, 1, 1, 0],
        [0, 0, 1, 1, 1],
      ],
    },
    {
      faceId: FACE_NORTH,
      shade: 0.9,
      corners: [
        [0, 0, 0, 0, 1],
        [0, top, 0, 0, 0],
        [1, top, 0, 1, 0],
        [0, 0, 0, 0, 1],
        [1, top, 0, 1, 0],
        [1, 0, 0, 1, 1],
      ],
    },
  ];

  for (const face of faces) {
    pushSpriteTexturedQuad(target, x, y, z, blockId, face.faceId, face.shade, face.corners, skyLight, blockLight);
  }
}

function pushTexturedQuad(target, x, y, z, blockId, faceId, shade, corners, skyLight = 15, blockLight = 0) {
  const tile = getTextureIndex(tileForBlockFace(blockId, faceId));
  for (const corner of corners) {
    target.push(
      x + corner[0],
      y + corner[1],
      z + corner[2],
      corner[3],
      corner[4],
      shade,
      tile,
      skyLight,
      blockLight,
    );
  }
}

function pushSpriteTexturedQuad(target, x, y, z, blockId, faceId, shade, corners, skyLight = 15, blockLight = 0) {
  const tile = getTextureIndex(tileForBlockFace(blockId, faceId));
  for (const corner of corners) {
    target.push(
      x + corner[0],
      y + corner[1],
      z + corner[2],
      spriteUv(corner[3]),
      spriteUv(corner[4]),
      shade,
      tile,
      skyLight,
      blockLight,
    );
  }
}

function spriteUv(value) {
  return SPRITE_UV_MIN + Math.max(0, Math.min(1, value)) * SPRITE_UV_SCALE;
}

function pushTexturedQuadRaw(
  target,
  tile,
  shade,
  skyLight,
  blockLight,
  x0,
  y0,
  z0,
  u0,
  v0,
  x1,
  y1,
  z1,
  u1,
  v1,
  x2,
  y2,
  z2,
  u2,
  v2,
  x3,
  y3,
  z3,
  u3,
  v3,
  x4,
  y4,
  z4,
  u4,
  v4,
  x5,
  y5,
  z5,
  u5,
  v5,
) {
  target.push(
    x0, y0, z0, u0, v0, shade, tile, skyLight, blockLight,
    x1, y1, z1, u1, v1, shade, tile, skyLight, blockLight,
    x2, y2, z2, u2, v2, shade, tile, skyLight, blockLight,
    x3, y3, z3, u3, v3, shade, tile, skyLight, blockLight,
    x4, y4, z4, u4, v4, shade, tile, skyLight, blockLight,
    x5, y5, z5, u5, v5, shade, tile, skyLight, blockLight,
  );
}

function writeCloudVertices(target, camera, timeOfDay = 0) {
  if (!camera?.position) return 0;

  const scroll = timeOfDay * CLOUD_SCROLL_DISTANCE;
  const originX = Math.floor((camera.position[0] + scroll) / CLOUD_GRID_SIZE) * CLOUD_GRID_SIZE - scroll;
  const originZ = Math.floor(camera.position[2] / CLOUD_GRID_SIZE) * CLOUD_GRID_SIZE;
  let index = 0;

  for (const cloud of CLOUD_QUADS) {
    const x0 = originX + cloud.x;
    const x1 = x0 + cloud.width;
    const z0 = originZ + cloud.z;
    const z1 = z0 + cloud.depth;
    index = writeHorizontalQuad(target, index, x0, CLOUD_LAYER_Y, z0, x1, z1);
  }

  return index / 3;
}

function writeHorizontalQuad(target, index, x0, y, z0, x1, z1) {
  target[index++] = x0;
  target[index++] = y;
  target[index++] = z0;
  target[index++] = x1;
  target[index++] = y;
  target[index++] = z0;
  target[index++] = x1;
  target[index++] = y;
  target[index++] = z1;
  target[index++] = x0;
  target[index++] = y;
  target[index++] = z0;
  target[index++] = x1;
  target[index++] = y;
  target[index++] = z1;
  target[index++] = x0;
  target[index++] = y;
  target[index++] = z1;
  return index;
}

function createSkyObjectRanges() {
  return {
    sunStart: 0,
    sunCount: 0,
    moonStart: 0,
    moonCount: 0,
    starStart: 0,
    starCount: 0,
    starAlpha: 0,
  };
}

function createPrecipitationRanges() {
  return {
    rainStart: 0,
    rainCount: 0,
    snowStart: 0,
    snowCount: 0,
  };
}

function createStarDirections(count) {
  const directions = new Float32Array(count * 3);
  let seed = 0x9e3779b9;
  for (let i = 0; i < count; i += 1) {
    seed = lcgNext(seed);
    const u = (seed >>> 8) / 0x01000000;
    seed = lcgNext(seed);
    const v = (seed >>> 8) / 0x01000000;
    const theta = u * Math.PI * 2;
    const y = 0.08 + v * 0.9;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const offset = i * 3;
    directions[offset] = Math.cos(theta) * radius;
    directions[offset + 1] = y;
    directions[offset + 2] = Math.sin(theta) * radius;
  }
  return directions;
}

function lcgNext(seed) {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

export function writeSkyObjectVertices(
  target,
  ranges = createSkyObjectRanges(),
  camera,
  timeOfDay = 0,
  skyBrightness = 1,
  weatherIntensity = 0,
) {
  if (!target || !camera?.position) return 0;

  ranges.sunStart = 0;
  ranges.sunCount = 0;
  ranges.moonStart = 0;
  ranges.moonCount = 0;
  ranges.starStart = 0;
  ranges.starCount = 0;
  ranges.starAlpha = 0;

  const time = Number.isFinite(timeOfDay) ? timeOfDay : 0;
  const angle = time * Math.PI * 2;
  const sunX = Math.cos(angle);
  const sunY = Math.sin(angle);
  let index = 0;
  ranges.sunStart = index / 3;
  if (sunY > -0.08) {
    index = writeCelestialQuad(target, index, camera.position, sunX, sunY, -0.32, SUN_QUAD_SIZE);
    ranges.sunCount = 6;
  }
  ranges.moonStart = index / 3;
  if (-sunY > -0.08) {
    index = writeCelestialQuad(target, index, camera.position, -sunX, -sunY, 0.32, MOON_QUAD_SIZE);
    ranges.moonCount = 6;
  }

  const night = Math.max(0, Math.min(1, (0.58 - skyBrightness) / 0.4));
  const storm = Math.max(0, Math.min(1, Number(weatherIntensity) || 0));
  const starAlpha = night * (1 - storm * 0.65);
  ranges.starAlpha = starAlpha;
  ranges.starStart = index / 3;
  if (starAlpha > 0.03) {
    for (let i = 0; i < STAR_COUNT; i += 1) {
      const offset = i * 3;
      index = writeDomeBillboardQuad(
        target,
        index,
        camera.position,
        STAR_DIRECTIONS[offset],
        STAR_DIRECTIONS[offset + 1],
        STAR_DIRECTIONS[offset + 2],
        STAR_QUAD_SIZE + (i % 3) * 0.35,
      );
    }
  }
  ranges.starCount = index / 3 - ranges.starStart;
  return index / 3;
}

function writeCelestialQuad(target, index, cameraPosition, dx, dy, dz, size) {
  return writeDomeBillboardQuad(target, index, cameraPosition, dx, dy, dz, size);
}

function writeDomeBillboardQuad(target, index, cameraPosition, dx, dy, dz, size) {
  const length = Math.hypot(dx, dy, dz) || 1;
  const dirX = dx / length;
  const dirY = dy / length;
  const dirZ = dz / length;
  let rightX = dirZ;
  let rightY = 0;
  let rightZ = -dirX;
  let rightLength = Math.hypot(rightX, rightY, rightZ);
  if (rightLength < 0.001) {
    rightX = 1;
    rightY = 0;
    rightZ = 0;
    rightLength = 1;
  }
  rightX /= rightLength;
  rightY /= rightLength;
  rightZ /= rightLength;
  const upX = rightY * dirZ - rightZ * dirY;
  const upY = rightZ * dirX - rightX * dirZ;
  const upZ = rightX * dirY - rightY * dirX;
  const half = size * 0.5;
  const cx = cameraPosition[0] + dirX * SKY_OBJECT_DISTANCE;
  const cy = cameraPosition[1] + dirY * SKY_OBJECT_DISTANCE;
  const cz = cameraPosition[2] + dirZ * SKY_OBJECT_DISTANCE;
  return writeOrientedQuad(target, index, cx, cy, cz, rightX * half, rightY * half, rightZ * half, upX * half, upY * half, upZ * half);
}

function writeOrientedQuad(target, index, cx, cy, cz, rx, ry, rz, ux, uy, uz) {
  index = writePosition(target, index, cx - rx - ux, cy - ry - uy, cz - rz - uz);
  index = writePosition(target, index, cx + rx - ux, cy + ry - uy, cz + rz - uz);
  index = writePosition(target, index, cx + rx + ux, cy + ry + uy, cz + rz + uz);
  index = writePosition(target, index, cx - rx - ux, cy - ry - uy, cz - rz - uz);
  index = writePosition(target, index, cx + rx + ux, cy + ry + uy, cz + rz + uz);
  index = writePosition(target, index, cx - rx + ux, cy - ry + uy, cz - rz + uz);
  return index;
}

export function writePrecipitationVertices(
  target,
  ranges = createPrecipitationRanges(),
  camera,
  world,
  weather = null,
  columnModes = null,
) {
  if (!target || !camera?.position || !world) return 0;

  ranges.rainStart = 0;
  ranges.rainCount = 0;
  ranges.snowStart = 0;
  ranges.snowCount = 0;
  const intensity = Number(weather?.intensity ?? world.getWeatherIntensity?.() ?? 0);
  if (intensity <= 0.02) return 0;

  let index = 0;
  const timeTicks = Number(world.timeTicks ?? 0);
  const centerX = Math.floor(camera.position[0]);
  const centerZ = Math.floor(camera.position[2]);
  const cameraY = Number(camera.position[1]) || 0;
  const seed = Number(world.seed) || 0;
  const modes = columnModes && columnModes.length >= PRECIPITATION_COLUMNS
    ? columnModes
    : PRECIPITATION_MODE_SCRATCH;
  let columnIndex = 0;

  for (let dz = -PRECIPITATION_RADIUS; dz <= PRECIPITATION_RADIUS; dz += 1) {
    for (let dx = -PRECIPITATION_RADIUS; dx <= PRECIPITATION_RADIUS; dx += 1) {
      const x = centerX + dx * PRECIPITATION_SPACING;
      const z = centerZ + dz * PRECIPITATION_SPACING;
      const biome = getBiomeForPrecipitation(world, x, z);
      let mode = PRECIPITATION_MODE_NONE;
      if (biome.precipitation) {
        mode = biome.temperature <= SNOW_TEMPERATURE_THRESHOLD || biome.surface?.freezesWater === true
          ? PRECIPITATION_MODE_SNOW
          : PRECIPITATION_MODE_RAIN;
      }
      modes[columnIndex] = mode;
      columnIndex += 1;
    }
  }

  for (let pass = 0; pass < 2; pass += 1) {
    const targetMode = pass === 0 ? PRECIPITATION_MODE_RAIN : PRECIPITATION_MODE_SNOW;
    if (pass === 1) {
      ranges.rainCount = index / 3;
      ranges.snowStart = ranges.rainCount;
    }
    columnIndex = 0;
    for (let dz = -PRECIPITATION_RADIUS; dz <= PRECIPITATION_RADIUS; dz += 1) {
      for (let dx = -PRECIPITATION_RADIUS; dx <= PRECIPITATION_RADIUS; dx += 1) {
        const mode = modes[columnIndex];
        columnIndex += 1;
        if (mode !== targetMode) continue;
        const x = centerX + dx * PRECIPITATION_SPACING;
        const z = centerZ + dz * PRECIPITATION_SPACING;
        const jitterX = precipitationJitterX(x, z, seed);
        const jitterZ = precipitationJitterZ(x, z, seed);
        const px = x + (jitterX - 0.5) * PRECIPITATION_SPACING;
        const pz = z + (jitterZ - 0.5) * PRECIPITATION_SPACING;
        if (mode === PRECIPITATION_MODE_SNOW) {
          index = writeSnowStreak(target, index, px, pz, cameraY, timeTicks, jitterX, jitterZ);
        } else {
          index = writeRainStreak(target, index, px, pz, cameraY, timeTicks, jitterX);
        }
      }
    }
  }

  ranges.snowCount = index / 3 - ranges.snowStart;
  return index / 3;
}

function getBiomeForPrecipitation(world, x, z) {
  const biomeId = typeof world.getBiomeIdAt === "function"
    ? world.getBiomeIdAt(x, z)
    : null;
  return getBiome(biomeId);
}

function precipitationJitterX(x, z, seed) {
  const value = Math.sin((x * 12.9898) + (z * 78.233) + seed * 0.00013) * 43758.5453;
  return value - Math.floor(value);
}

function precipitationJitterZ(x, z, seed) {
  const value = Math.sin((x * 39.3467) + (z * 11.1351) + seed * 0.00029) * 24634.6345;
  return value - Math.floor(value);
}

function writeRainStreak(target, index, x, z, cameraY, timeTicks, jitterX) {
  const fall = ((timeTicks * 0.45 + jitterX * 11) % 7);
  const y0 = cameraY + PRECIPITATION_HEIGHT_ABOVE_CAMERA - fall;
  const y1 = Math.max(cameraY - PRECIPITATION_HEIGHT_BELOW_CAMERA, y0 - 5.5);
  index = writePosition(target, index, x, y0, z);
  index = writePosition(target, index, x - 0.35, y1, z + 0.12);
  return index;
}

function writeSnowStreak(target, index, x, z, cameraY, timeTicks, jitterX, jitterZ) {
  const fall = ((timeTicks * 0.16 + jitterZ * 13) % 6);
  const drift = Math.sin(timeTicks * 0.04 + jitterX * Math.PI * 2) * 0.35;
  const y = cameraY + PRECIPITATION_HEIGHT_ABOVE_CAMERA - fall;
  index = writePosition(target, index, x - 0.28 + drift, y, z);
  index = writePosition(target, index, x + 0.28 + drift, y - 0.18, z + 0.18);
  index = writePosition(target, index, x + drift, y + 0.2, z - 0.24);
  index = writePosition(target, index, x + 0.12 + drift, y - 0.24, z + 0.24);
  return index;
}

function writePosition(target, index, x, y, z) {
  target[index++] = x;
  target[index++] = y;
  target[index++] = z;
  return index;
}

function writeItemEntityIconVertices(target, renderState, camera, tile) {
  if (!target || !renderState?.position) return 0;

  const position = renderState.position;
  const px = finiteOrDefault(position[0], 0);
  const py = finiteOrDefault(position[1], 0);
  const pz = finiteOrDefault(position[2], 0);
  const aabb = renderState.aabb || DEFAULT_ITEM_ENTITY_AABB;
  const aabbMinY = finiteOrDefault(aabb.min?.[1], 0);
  const aabbMaxY = finiteOrDefault(aabb.max?.[1], ITEM_ENTITY_ICON_SIZE);
  const ageTicks = Math.max(0, finiteOrDefault(renderState.ageTicks, 0));
  const bob = Math.sin(ageTicks * 0.18) * 0.025;
  const centerY = py + (aabbMinY + aabbMaxY) * 0.5 + 0.06 + bob;
  const halfSize = ITEM_ENTITY_ICON_SIZE * 0.5;
  const right = itemEntityBillboardRight(px, pz, camera);
  const skyLight = clampLightLevel(renderState.skyLight, 15);
  const blockLight = clampLightLevel(renderState.blockLight, 0);
  const shade = 1;
  const u0 = 0;
  const v0 = 0;
  const u1 = ITEM_ENTITY_ICON_UV_MAX;
  const v1 = ITEM_ENTITY_ICON_UV_MAX;

  const leftX = px - right[0] * halfSize;
  const leftZ = pz - right[1] * halfSize;
  const rightX = px + right[0] * halfSize;
  const rightZ = pz + right[1] * halfSize;
  const bottomY = centerY - halfSize;
  const topY = centerY + halfSize;

  let index = 0;
  index = writeTerrainLikeVertex(target, index, leftX, bottomY, leftZ, u0, v1, shade, tile, skyLight, blockLight);
  index = writeTerrainLikeVertex(target, index, leftX, topY, leftZ, u0, v0, shade, tile, skyLight, blockLight);
  index = writeTerrainLikeVertex(target, index, rightX, topY, rightZ, u1, v0, shade, tile, skyLight, blockLight);
  index = writeTerrainLikeVertex(target, index, leftX, bottomY, leftZ, u0, v1, shade, tile, skyLight, blockLight);
  index = writeTerrainLikeVertex(target, index, rightX, topY, rightZ, u1, v0, shade, tile, skyLight, blockLight);
  writeTerrainLikeVertex(target, index, rightX, bottomY, rightZ, u1, v1, shade, tile, skyLight, blockLight);
  return ITEM_ENTITY_ICON_VERTEX_COUNT;
}

function writeTerrainLikeVertex(target, index, x, y, z, u, v, shade, tile, skyLight, blockLight) {
  target[index++] = x;
  target[index++] = y;
  target[index++] = z;
  target[index++] = u;
  target[index++] = v;
  target[index++] = shade;
  target[index++] = tile;
  target[index++] = skyLight;
  target[index++] = blockLight;
  return index;
}

function itemEntityBillboardRight(px, pz, camera) {
  const cameraPosition = camera?.position;
  let normalX = finiteOrDefault(cameraPosition?.[0], px) - px;
  let normalZ = finiteOrDefault(cameraPosition?.[2], pz + 1) - pz;
  let length = Math.hypot(normalX, normalZ);
  if (length < 0.001) {
    const yaw = finiteOrDefault(camera?.yaw, 0);
    normalX = -Math.sin(yaw);
    normalZ = Math.cos(yaw);
    length = Math.hypot(normalX, normalZ) || 1;
  }
  normalX /= length;
  normalZ /= length;
  return [normalZ, -normalX];
}

function clampLightLevel(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(15, Math.floor(number)));
}

function cachedFloatView(buffer, cache, floatCount) {
  const count = Math.max(0, Math.min(buffer.length, Math.floor(floatCount)));
  let view = cache[count];
  if (!view || view.buffer !== buffer.buffer || view.length !== count) {
    view = buffer.subarray(0, count);
    cache[count] = view;
  }
  return view;
}

function createDrawBuffer(gl) {
  return {
    buffer: gl.createBuffer(),
    count: 0,
    bytes: 0,
    cpuData: null,
  };
}

function createTrackedDrawBuffer(renderer) {
  const drawBuffer = createDrawBuffer(renderer.gl);
  configureTerrainVertexArrayObject(renderer, drawBuffer);
  recordTerrainBufferCountDelta(renderer, 1);
  return drawBuffer;
}

function configureTerrainVertexArrayObject(renderer, drawBuffer) {
  const capability = renderer.webglCapabilities?.vertexArrayObjects;
  if (!capability?.supported || !drawBuffer?.buffer || typeof capability.create !== "function") return;

  const vao = capability.create();
  if (!vao) return;

  bindVertexArrayObject(renderer.webglCapabilities, vao);
  renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER, drawBuffer.buffer);
  configureTerrainVertexAttributes(renderer.gl, renderer.attribs);
  bindVertexArrayObject(renderer.webglCapabilities, null);

  drawBuffer.vao = vao;
  drawBuffer.deleteVao = capability.delete;
  recordWebGlVertexArrayObjectDelta(renderer, 1);
}

function configureLineVertexArrayObject(renderer, buffer) {
  const capability = renderer.webglCapabilities?.vertexArrayObjects;
  if (!capability?.supported || !buffer || typeof capability.create !== "function") return null;

  const vao = capability.create();
  if (!vao) return null;

  bindVertexArrayObject(renderer.webglCapabilities, vao);
  renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER, buffer);
  configureLineVertexAttributes(renderer.gl, renderer.lineAttribs);
  bindVertexArrayObject(renderer.webglCapabilities, null);

  recordWebGlVertexArrayObjectDelta(renderer, 1);
  return vao;
}

function configureEntityModelVertexArrayObject(renderer, buffer) {
  const capability = renderer.webglCapabilities?.vertexArrayObjects;
  if (!capability?.supported || !buffer || typeof capability.create !== "function") return null;

  const vao = capability.create();
  if (!vao) return null;

  bindVertexArrayObject(renderer.webglCapabilities, vao);
  renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER, buffer);
  configureEntityModelVertexAttributes(renderer.gl, renderer.entityModelAttribs);
  bindVertexArrayObject(renderer.webglCapabilities, null);

  recordWebGlVertexArrayObjectDelta(renderer, 1);
  return vao;
}

function configureInstancedBoxVertexArrayObject(renderer) {
  const capability = renderer.webglCapabilities?.vertexArrayObjects;
  if (
    !renderer.canUseInstancedEntityBoxes() ||
    !capability?.supported ||
    !renderer.entityBoxVertexBuffer ||
    !renderer.entityInstanceBuffer ||
    typeof capability.create !== "function"
  ) {
    return null;
  }

  const vao = capability.create();
  if (!vao) return null;

  bindVertexArrayObject(renderer.webglCapabilities, vao);
  renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER, renderer.entityBoxVertexBuffer);
  configureInstancedBoxCornerAttributes(renderer.gl, renderer.instancedBoxAttribs);
  renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER, renderer.entityInstanceBuffer);
  configureInstancedBoxInstanceAttributes(
    renderer.gl,
    renderer.instancedBoxAttribs,
    renderer.webglCapabilities.instancing,
  );
  bindVertexArrayObject(renderer.webglCapabilities, null);

  recordWebGlVertexArrayObjectDelta(renderer, 1);
  return vao;
}

function configureTerrainVertexAttributes(gl, attribs) {
  const stride = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT;
  gl.enableVertexAttribArray(attribs.position);
  gl.enableVertexAttribArray(attribs.uv);
  gl.enableVertexAttribArray(attribs.shade);
  gl.enableVertexAttribArray(attribs.tile);
  gl.enableVertexAttribArray(attribs.skyLight);
  gl.enableVertexAttribArray(attribs.blockLight);
  gl.vertexAttribPointer(attribs.position, 3, gl.FLOAT, false, stride, 0);
  gl.vertexAttribPointer(attribs.uv, 2, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
  gl.vertexAttribPointer(attribs.shade, 1, gl.FLOAT, false, stride, 5 * Float32Array.BYTES_PER_ELEMENT);
  gl.vertexAttribPointer(attribs.tile, 1, gl.FLOAT, false, stride, 6 * Float32Array.BYTES_PER_ELEMENT);
  gl.vertexAttribPointer(attribs.skyLight, 1, gl.FLOAT, false, stride, 7 * Float32Array.BYTES_PER_ELEMENT);
  gl.vertexAttribPointer(attribs.blockLight, 1, gl.FLOAT, false, stride, 8 * Float32Array.BYTES_PER_ELEMENT);
  return 6;
}

function configureLineVertexAttributes(gl, attribs) {
  gl.enableVertexAttribArray(attribs.position);
  gl.vertexAttribPointer(attribs.position, 3, gl.FLOAT, false, 0, 0);
  return 1;
}

function configureEntityModelVertexAttributes(gl, attribs) {
  const stride = ENTITY_MODEL_VERTEX_COMPONENTS * Float32Array.BYTES_PER_ELEMENT;
  gl.enableVertexAttribArray(attribs.position);
  gl.enableVertexAttribArray(attribs.color);
  gl.vertexAttribPointer(attribs.position, 3, gl.FLOAT, false, stride, 0);
  gl.vertexAttribPointer(
    attribs.color,
    4,
    gl.FLOAT,
    false,
    stride,
    3 * Float32Array.BYTES_PER_ELEMENT,
  );
  return 2;
}

function configureInstancedBoxCornerAttributes(gl, attribs) {
  gl.enableVertexAttribArray(attribs.corner);
  gl.vertexAttribPointer(attribs.corner, 3, gl.FLOAT, false, 0, 0);
  return 1;
}

function configureInstancedBoxInstanceAttributes(gl, attribs, instancing) {
  const stride = ENTITY_BOX_INSTANCE_FLOATS * Float32Array.BYTES_PER_ELEMENT;
  gl.enableVertexAttribArray(attribs.instanceMin);
  gl.enableVertexAttribArray(attribs.instanceMax);
  gl.enableVertexAttribArray(attribs.instanceColor);
  gl.vertexAttribPointer(attribs.instanceMin, 3, gl.FLOAT, false, stride, 0);
  gl.vertexAttribPointer(
    attribs.instanceMax,
    3,
    gl.FLOAT,
    false,
    stride,
    3 * Float32Array.BYTES_PER_ELEMENT,
  );
  gl.vertexAttribPointer(
    attribs.instanceColor,
    4,
    gl.FLOAT,
    false,
    stride,
    6 * Float32Array.BYTES_PER_ELEMENT,
  );
  instancing.vertexAttribDivisor(attribs.instanceMin, 1);
  instancing.vertexAttribDivisor(attribs.instanceMax, 1);
  instancing.vertexAttribDivisor(attribs.instanceColor, 1);
  return 3;
}

function bindVertexArrayObject(capabilities, vao) {
  capabilities?.vertexArrayObjects?.bind?.(vao);
}

function deleteDrawBufferVertexArray(drawBuffer, renderer = null) {
  if (!drawBuffer?.vao) return;
  drawBuffer.deleteVao?.(drawBuffer.vao);
  drawBuffer.vao = null;
  drawBuffer.deleteVao = null;
  if (renderer) recordWebGlVertexArrayObjectDelta(renderer, -1);
}

function disposeChunkSectionState(rendererOrGl, sectionState, options = {}) {
  if (!sectionState) return;
  const gl = rendererOrGl.gl ?? rendererOrGl;
  const trackResources = Boolean(rendererOrGl.gl);
  const disposedBytes = drawBufferBytes(sectionState.opaque) + drawBufferBytes(sectionState.transparent);
  let disposedBuffers = 0;
  deleteDrawBufferVertexArray(sectionState.opaque, trackResources ? rendererOrGl : null);
  deleteDrawBufferVertexArray(sectionState.transparent, trackResources ? rendererOrGl : null);
  if (sectionState.opaque?.buffer) gl.deleteBuffer(sectionState.opaque.buffer);
  if (sectionState.opaque?.buffer) disposedBuffers += 1;
  if (sectionState.transparent?.buffer) gl.deleteBuffer(sectionState.transparent.buffer);
  if (sectionState.transparent?.buffer) disposedBuffers += 1;
  if (trackResources) {
    recordTerrainBufferByteDelta(rendererOrGl, -disposedBytes);
    recordTerrainBufferRelease(rendererOrGl, disposedBytes, options?.cause);
    recordTerrainBufferCountDelta(rendererOrGl, -disposedBuffers);
  }
  if (sectionState.opaque) {
    sectionState.opaque.buffer = null;
    sectionState.opaque.vao = null;
    sectionState.opaque.bytes = 0;
    sectionState.opaque.count = 0;
    sectionState.opaque.cpuData = null;
  }
  if (sectionState.transparent) {
    sectionState.transparent.buffer = null;
    sectionState.transparent.vao = null;
    sectionState.transparent.bytes = 0;
    sectionState.transparent.count = 0;
    sectionState.transparent.cpuData = null;
  }
}

function releaseChunkRenderStateHandles(renderState) {
  if (!renderState) return;

  for (const sectionState of renderState.sections || []) {
    releaseDrawBufferHandle(sectionState?.opaque);
    releaseDrawBufferHandle(sectionState?.transparent);
  }
}

function releaseDrawBufferHandle(drawBuffer) {
  if (!drawBuffer) return;

  drawBuffer.buffer = null;
  drawBuffer.vao = null;
  drawBuffer.bytes = 0;
}

function rebuildChunkRenderStateGpuResources(renderer, renderState) {
  if (!renderState) return;

  for (const sectionState of renderState.sections || []) {
    rebuildTrackedDrawBuffer(renderer, sectionState?.opaque);
    rebuildTrackedDrawBuffer(renderer, sectionState?.transparent);
  }
}

function rebuildTrackedDrawBuffer(renderer, drawBuffer) {
  if (!drawBuffer) return;

  const cpuData = drawBuffer.cpuData;
  if (!(cpuData instanceof Float32Array)) {
    drawBuffer.buffer = null;
    drawBuffer.bytes = 0;
    return;
  }

  drawBuffer.buffer = renderer.gl.createBuffer();
  configureTerrainVertexArrayObject(renderer, drawBuffer);
  recordTerrainBufferCountDelta(renderer, 1);
  uploadTrackedDrawBuffer(renderer, drawBuffer, cpuData);
}

function recomputeChunkRenderCounts(state) {
  let opaqueCount = 0;
  let transparentCount = 0;
  let naiveVertices = 0;

  for (const sectionState of state.sections || []) {
    if (!sectionState) continue;
    opaqueCount += sectionState.opaque?.count ?? 0;
    transparentCount += sectionState.transparent?.count ?? 0;
    naiveVertices += sectionState.opaque?.naiveVertices ?? sectionState.opaque?.count ?? 0;
    naiveVertices += sectionState.transparent?.naiveVertices ?? sectionState.transparent?.count ?? 0;
  }

  state.opaque.count = opaqueCount;
  state.transparent.count = transparentCount;
  state.naiveVertices = naiveVertices;
}

function recordDrawableTransition(renderer, chunk, wasDrawable) {
  if (!renderer || !chunk || wasDrawable || !isChunkTerrainDrawable(chunk)) return false;

  const frame = currentRenderFrame(renderer);
  chunk.drawableTransitionFrame = frame;
  renderer.lastDrawableTransitionFrame = frame;

  const stats = renderer.meshUploadStats;
  if (stats) {
    stats.drawableTransitions = (stats.drawableTransitions ?? 0) + 1;
    stats.drawableTransitionFrame = frame;
  }
  if (renderer.lastStats) {
    renderer.lastStats.drawableTransitions = (renderer.lastStats.drawableTransitions ?? 0) + 1;
    renderer.lastStats.drawableTransitionFrame = frame;
  }
  return true;
}

function createChunkRenderState() {
  return {
    sections: new Array(CHUNK_SECTION_COUNT).fill(null),
    opaque: { count: 0 },
    transparent: { count: 0 },
    naiveVertices: 0,
  };
}

function ensureMeshWorkerStats(renderer) {
  if (!renderer.meshWorkerStats) {
    renderer.meshWorkerStats = {
      queued: 0,
      inFlight: 0,
      uploadQueue: 0,
      workerCount: 0,
      busyWorkers: 0,
      maxWorkers: 0,
      hardwareConcurrency: 1,
      staleResults: 0,
      staleRequeueNeeded: 0,
      staleCurrentJobResults: 0,
      failures: 0,
      creationFailures: 0,
      unavailableAttempts: 0,
      fallbackRuns: 0,
      requiredVisibleFallbackRuns: 0,
      requiredVisibleFallbackSections: 0,
      recoveryAttempts: 0,
      recoverySuccesses: 0,
      workerExecutionTimeMs: 0,
      largestWorkerExecutionTimeMs: 0,
      copiedBytes: 0,
      transferredBytes: 0,
      returnedBytes: 0,
      clonedBytes: 0,
      discardedStaleBytes: 0,
      cacheEntries: 0,
      cacheLimit: 0,
      cachePressure: 0,
      cacheEvictions: 0,
      shutdownReleases: 0,
    };
  }
  for (const key of MESH_WORKER_STAT_KEYS) {
    if (renderer.meshWorkerStats[key] == null) renderer.meshWorkerStats[key] = 0;
  }
  renderer.meshWorkerStats.inFlight = countMeshWorkerInFlight(renderer);
  renderer.meshWorkerStats.uploadQueue = countQueuedMeshUploadSections(renderer.completedMeshJobs);
  const entries = workerPoolEntries(renderer);
  renderer.meshWorkerStats.workerCount = entries.length > 0
    ? entries.length
    : (renderer.meshWorkerAvailable && renderer.meshWorker ? 1 : 0);
  if (entries.length > 0) {
    let busyWorkers = 0;
    let cacheEntries = 0;
    let cacheLimit = 0;
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      if (meshWorkerEntryBusy(renderer, entry)) busyWorkers += 1;
      cacheEntries = Math.max(cacheEntries, entry.cacheEntries ?? 0);
      cacheLimit = Math.max(cacheLimit, entry.cacheLimit ?? MESH_WORKER_SCRATCH_CACHE_LIMIT);
    }
    renderer.meshWorkerStats.busyWorkers = busyWorkers;
    renderer.meshWorkerStats.cacheEntries = cacheEntries;
    renderer.meshWorkerStats.cacheLimit = cacheLimit;
  } else {
    renderer.meshWorkerStats.busyWorkers = Math.min(
      renderer.meshWorkerStats.workerCount,
      renderer.meshWorkerStats.inFlight,
    );
  }
  renderer.meshWorkerStats.maxWorkers = renderer.maxMeshWorkers ?? renderer.meshWorkerStats.workerCount;
  renderer.meshWorkerStats.hardwareConcurrency = renderer.workerHardwareConcurrency ?? defaultHardwareConcurrency();
  if (entries.length === 0 && renderer.meshWorkerStats.workerCount > 0) {
    renderer.meshWorkerStats.cacheLimit = MESH_WORKER_SCRATCH_CACHE_LIMIT;
  } else if (entries.length === 0) {
    renderer.meshWorkerStats.cacheEntries = 0;
    renderer.meshWorkerStats.cacheLimit = 0;
  }
  renderer.meshWorkerStats.cachePressure = renderer.meshWorkerStats.cacheLimit > 0
    ? renderer.meshWorkerStats.cacheEntries / renderer.meshWorkerStats.cacheLimit
    : 0;
  return renderer.meshWorkerStats;
}

function meshWorkerAvailabilityWarning(renderer, workerStats = ensureMeshWorkerStats(renderer)) {
  if ((workerStats.workerCount ?? 0) > 0) return "";
  if ((renderer.maxMeshWorkers ?? workerStats.maxWorkers ?? 0) <= 0) return "";
  if (!renderer.MeshWorkerClass) return "mesh workers unavailable: Worker API unavailable";
  if ((workerStats.creationFailures ?? 0) > 0) return "mesh workers unavailable: worker creation failed";
  if ((workerStats.failures ?? 0) > 0) return "mesh workers unavailable after worker failure";
  if ((workerStats.unavailableAttempts ?? 0) > 0) return "mesh workers unavailable";
  return "";
}

function writeMeshBlockedReasonStats(stats, renderer, workerStats = ensureMeshWorkerStats(renderer), renderOptions = {}) {
  const preloadPaused = renderOptions.allowPreloadMeshBuild === false;
  const preloadReason = preloadPaused
    ? String(renderOptions.preloadMeshBuildPausedReason ?? "paused")
    : "none";
  stats.meshPreloadBuildPaused = preloadPaused ? 1 : 0;
  stats.meshPreloadBuildPausedReason = preloadReason;
  stats.meshPreloadBuildPausedReasonCode = meshPreloadPausedReasonCode(preloadReason);

  const reason = meshBlockedReasonForStats(stats, renderer, workerStats, renderOptions);
  stats.meshWorkerBlockedReason = reason;
  stats.meshWorkerBlockedReasonCode = meshBlockedReasonCode(reason);
  return stats;
}

function meshBlockedReasonForStats(stats, renderer, workerStats = ensureMeshWorkerStats(renderer), renderOptions = {}) {
  const workerCount = workerStats.workerCount ?? 0;
  const inFlight = workerStats.inFlight ?? stats.meshWorkerInFlight ?? 0;
  const meshQueue = stats.meshQueue ?? 0;
  const requiredMeshQueued = stats.meshRequiredVisibleQueued ?? 0;
  const requiredUploadQueued = (stats.meshUploadImmediateFovQueue ?? stats.immediateFovUploadQueued ?? 0) +
    (stats.meshUploadRequiredVisibleQueue ?? 0);

  if (requiredMeshQueued > 0 && (renderOptions.meshBuildBudget ?? 0) <= 0) {
    return "required-mesh-budget-zero";
  }
  if (requiredUploadQueued > 0 && (renderOptions.meshUploadSectionBudget ?? 0) <= 0) {
    return "required-upload-budget-zero";
  }
  if ((workerStats.unavailableAttempts ?? 0) > 0 && workerCount <= 0) return "worker-unavailable";
  if (workerCount > 0 && meshQueue > 0 && inFlight >= workerCount) return "worker-saturated";
  if ((workerStats.staleRequeueNeeded ?? 0) > 0 && (renderer.meshRetryCooldownFrames?.size ?? 0) > 0) {
    return "stale-requeue-cooldown";
  }
  if (renderOptions.allowPreloadMeshBuild === false) {
    const preloadReason = String(renderOptions.preloadMeshBuildPausedReason ?? "paused");
    return preloadReason === "none" ? "preload-paused" : `preload-paused-${preloadReason}`;
  }
  return "none";
}

function meshBlockedReasonCode(reason) {
  switch (String(reason ?? "none")) {
    case "none":
      return 0;
    case "required-mesh-budget-zero":
      return 1;
    case "required-upload-budget-zero":
      return 2;
    case "worker-unavailable":
      return 3;
    case "worker-saturated":
      return 4;
    case "stale-requeue-cooldown":
      return 5;
    case "preload-paused":
    case "preload-paused-recovery":
      return 6;
    case "preload-paused-over-budget":
      return 7;
    case "preload-paused-memory-pressure":
      return 8;
    case "preload-paused-startup":
      return 9;
    default:
      return 99;
  }
}

function meshPreloadPausedReasonCode(reason) {
  switch (String(reason ?? "none")) {
    case "none":
      return 0;
    case "recovery":
      return 1;
    case "over-budget":
      return 2;
    case "memory-pressure":
      return 3;
    case "startup":
      return 4;
    case "paused":
      return 5;
    default:
      return 99;
  }
}

function updateMeshWorkerCacheStats(renderer, message, entry = null) {
  const stats = ensureMeshWorkerStats(renderer);
  const target = entry || null;
  const trackedEntry = target && workerPoolEntries(renderer).includes(target);
  if (Number.isInteger(message?.workerCacheEntries)) {
    const entries = Math.max(0, message.workerCacheEntries);
    if (target) {
      target.cacheEntries = entries;
    }
    if (!trackedEntry) {
      stats.cacheEntries = entries;
    }
  }
  if (Number.isInteger(message?.workerCacheLimit)) {
    const limit = Math.max(0, message.workerCacheLimit);
    if (target) {
      target.cacheLimit = limit;
    }
    if (!trackedEntry) {
      stats.cacheLimit = limit;
    }
  }
  if (Number.isInteger(message?.workerCacheEvictions)) {
    const evictions = Math.max(0, message.workerCacheEvictions);
    if (target) {
      const previous = target.cacheEvictions ?? 0;
      stats.cacheEvictions += Math.max(0, evictions - previous);
      target.cacheEvictions = evictions;
    } else {
      stats.cacheEvictions = Math.max(stats.cacheEvictions, evictions);
    }
  }
}

function recordMeshWorkerExecution(stats, elapsedMs) {
  const elapsed = Math.max(0, Number(elapsedMs) || 0);
  stats.workerExecutionTimeMs = elapsed;
  stats.largestWorkerExecutionTimeMs = Math.max(stats.largestWorkerExecutionTimeMs ?? 0, elapsed);
}

function createRendererWebGlContext(canvas, attributes, {
  preferredType = "webgl2",
} = {}) {
  const requestedTypes = preferredType === "webgl"
    ? ["webgl", "experimental-webgl"]
    : [preferredType, "webgl", "experimental-webgl"];
  const seen = new Set();

  for (const type of requestedTypes) {
    if (!type || seen.has(type)) continue;
    seen.add(type);
    const gl = canvas.getContext?.(type, attributes);
    if (gl) {
      return {
        gl,
        type,
        fallbackUsed: type !== "webgl2",
      };
    }
  }

  return {
    gl: null,
    type: "unsupported",
    fallbackUsed: true,
  };
}

export function detectWebGlCapabilities(gl, {
  contextType = "webgl",
} = {}) {
  const isWebGl2 = contextType === "webgl2";
  const vaoExtension = !isWebGl2
    ? gl?.getExtension?.("OES_vertex_array_object") ?? null
    : null;
  const instancingExtension = !isWebGl2
    ? gl?.getExtension?.("ANGLE_instanced_arrays") ?? null
    : null;
  const timerQueryExtension = isWebGl2
    ? gl?.getExtension?.("EXT_disjoint_timer_query_webgl2") ?? null
    : gl?.getExtension?.("EXT_disjoint_timer_query") ?? null;

  const nativeVertexArrays = isWebGl2 &&
    typeof gl?.createVertexArray === "function" &&
    typeof gl?.bindVertexArray === "function";
  const extensionVertexArrays = Boolean(
    vaoExtension?.createVertexArrayOES &&
    vaoExtension?.bindVertexArrayOES,
  );
  const nativeInstancing = isWebGl2 &&
    typeof gl?.drawArraysInstanced === "function" &&
    typeof gl?.vertexAttribDivisor === "function";
  const extensionInstancing = Boolean(
    instancingExtension?.drawArraysInstancedANGLE &&
    instancingExtension?.vertexAttribDivisorANGLE,
  );
  const uniformBufferObjectsSupported = isWebGl2 &&
    typeof gl?.bindBufferBase === "function" &&
    typeof gl?.uniformBlockBinding === "function";
  const samplerObjectsSupported = isWebGl2 &&
    typeof gl?.createSampler === "function" &&
    typeof gl?.bindSampler === "function" &&
    typeof gl?.samplerParameteri === "function" &&
    typeof gl?.deleteSampler === "function";
  const textureArraysSupported = isWebGl2 &&
    typeof gl?.texImage3D === "function" &&
    typeof gl?.texSubImage3D === "function";
  const framebufferInvalidationSupported = isWebGl2 &&
    typeof gl?.invalidateFramebuffer === "function";
  const syncObjectsSupported = isWebGl2 &&
    typeof gl?.fenceSync === "function" &&
    typeof gl?.clientWaitSync === "function" &&
    typeof gl?.deleteSync === "function";
  const queryObjectsSupported = isWebGl2 &&
    typeof gl?.createQuery === "function" &&
    typeof gl?.beginQuery === "function" &&
    typeof gl?.endQuery === "function" &&
    typeof gl?.getQueryParameter === "function" &&
    typeof gl?.deleteQuery === "function";
  const timerQueriesSupported = Boolean(timerQueryExtension);

  return Object.freeze({
    contextType,
    contextVersion: isWebGl2 ? 2 : 1,
    webgl2: isWebGl2,
    vertexArrayObjects: Object.freeze({
      supported: nativeVertexArrays || extensionVertexArrays,
      native: nativeVertexArrays,
      extension: extensionVertexArrays ? "OES_vertex_array_object" : "",
      fallbackReason: (nativeVertexArrays || extensionVertexArrays)
        ? ""
        : isWebGl2
          ? "WebGL 2 vertex array methods unavailable."
          : "OES_vertex_array_object unavailable; using vertex attrib setup baseline.",
      create: nativeVertexArrays
        ? () => gl.createVertexArray()
        : extensionVertexArrays
          ? () => vaoExtension.createVertexArrayOES()
          : null,
      bind: nativeVertexArrays
        ? (vao) => gl.bindVertexArray(vao)
        : extensionVertexArrays
          ? (vao) => vaoExtension.bindVertexArrayOES(vao)
          : null,
      delete: nativeVertexArrays && typeof gl?.deleteVertexArray === "function"
        ? (vao) => gl.deleteVertexArray(vao)
        : extensionVertexArrays && typeof vaoExtension.deleteVertexArrayOES === "function"
          ? (vao) => vaoExtension.deleteVertexArrayOES(vao)
          : null,
    }),
    immutableTextureStorage: Object.freeze({
      supported: isWebGl2 &&
        typeof gl?.texStorage2D === "function" &&
        typeof gl?.texSubImage2D === "function",
      native: isWebGl2,
      fallbackReason: capabilityFallbackReason(isWebGl2, isWebGl2 &&
        typeof gl?.texStorage2D === "function" &&
        typeof gl?.texSubImage2D === "function"),
    }),
    instancing: Object.freeze({
      supported: nativeInstancing || extensionInstancing,
      native: nativeInstancing,
      extension: extensionInstancing ? "ANGLE_instanced_arrays" : "",
      fallbackReason: (nativeInstancing || extensionInstancing)
        ? ""
        : isWebGl2
          ? "WebGL 2 instancing methods unavailable."
          : "ANGLE_instanced_arrays unavailable; using non-instanced baseline.",
      drawArrays: nativeInstancing
        ? (mode, first, count, instanceCount) => gl.drawArraysInstanced(mode, first, count, instanceCount)
        : extensionInstancing
          ? (mode, first, count, instanceCount) => instancingExtension.drawArraysInstancedANGLE(mode, first, count, instanceCount)
          : null,
      vertexAttribDivisor: nativeInstancing
        ? (index, divisor) => gl.vertexAttribDivisor(index, divisor)
        : extensionInstancing
          ? (index, divisor) => instancingExtension.vertexAttribDivisorANGLE(index, divisor)
          : null,
    }),
    uniformBufferObjects: Object.freeze({
      supported: uniformBufferObjectsSupported,
      native: uniformBufferObjectsSupported,
      fallbackReason: capabilityFallbackReason(isWebGl2, uniformBufferObjectsSupported),
    }),
    samplerObjects: Object.freeze({
      supported: samplerObjectsSupported,
      native: samplerObjectsSupported,
      fallbackReason: capabilityFallbackReason(isWebGl2, samplerObjectsSupported),
    }),
    textureArrays: Object.freeze({
      supported: textureArraysSupported,
      native: textureArraysSupported,
      fallbackReason: capabilityFallbackReason(isWebGl2, textureArraysSupported),
    }),
    framebufferInvalidation: Object.freeze({
      supported: framebufferInvalidationSupported,
      native: framebufferInvalidationSupported,
      fallbackReason: capabilityFallbackReason(isWebGl2, framebufferInvalidationSupported),
      invalidate: framebufferInvalidationSupported
        ? (target, attachments) => gl.invalidateFramebuffer(target, attachments)
        : null,
    }),
    syncObjects: Object.freeze({
      supported: syncObjectsSupported,
      native: syncObjectsSupported,
      fallbackReason: capabilityFallbackReason(isWebGl2, syncObjectsSupported),
    }),
    queryObjects: Object.freeze({
      supported: queryObjectsSupported,
      native: queryObjectsSupported,
      fallbackReason: capabilityFallbackReason(isWebGl2, queryObjectsSupported),
    }),
    timerQueries: Object.freeze({
      supported: timerQueriesSupported,
      native: false,
      extension: timerQueryExtension
        ? isWebGl2
          ? "EXT_disjoint_timer_query_webgl2"
          : "EXT_disjoint_timer_query"
        : "",
      fallbackReason: timerQueriesSupported
        ? ""
        : "timer query extension unavailable; GPU timing remains disabled.",
    }),
  });
}

function capabilityFallbackReason(isWebGl2, supported) {
  if (supported) return "";
  return isWebGl2
    ? "required WebGL 2 methods unavailable."
    : "requires WebGL 2; using WebGL 1 baseline path.";
}

function webGlFallbackReason(capabilities = null, fallbackUsed = false) {
  if (!capabilities) return "WebGL unavailable.";
  if (capabilities.webgl2) return "none";
  return fallbackUsed
    ? "WebGL 2 unavailable; using WebGL 1 baseline."
    : "WebGL 1 context active.";
}

function webGlDisabledCapabilitySummary(capabilities = null) {
  if (!capabilities) return "WebGL unavailable";

  const disabled = [];
  if (!capabilities.vertexArrayObjects?.supported) disabled.push("VAO");
  if (!capabilities.immutableTextureStorage?.supported) disabled.push("immutable texture storage");
  if (!capabilities.instancing?.supported) disabled.push("instancing");
  if (!capabilities.uniformBufferObjects?.supported) disabled.push("UBO");
  if (!capabilities.samplerObjects?.supported) disabled.push("samplers");
  if (!capabilities.textureArrays?.supported) disabled.push("texture arrays");
  if (!capabilities.framebufferInvalidation?.supported) disabled.push("framebuffer invalidation");
  if (!capabilities.syncObjects?.supported) disabled.push("sync objects");
  if (!capabilities.queryObjects?.supported) disabled.push("query objects");
  if (!capabilities.timerQueries?.supported) disabled.push("timer queries");
  return disabled.length > 0 ? disabled.join(", ") : "none";
}

function createWebGlCapabilityStats(capabilities = null, fallbackUsed = false) {
  const fallbackReason = webGlFallbackReason(capabilities, fallbackUsed);
  return {
    webglContextVersion: capabilities?.contextVersion ?? 0,
    webgl2Enabled: capabilities?.webgl2 ? 1 : 0,
    webglContextFallbackUsed: fallbackUsed ? 1 : 0,
    webglFallbackReason: fallbackReason,
    webglFallbackActive: fallbackReason === "none" ? 0 : 1,
    webglDisabledCapabilitySummary: webGlDisabledCapabilitySummary(capabilities),
    webglVertexArrayObjectSupported: capabilities?.vertexArrayObjects?.supported ? 1 : 0,
    webglVertexArrayObjectUsed: 0,
    webglVertexArrayObjects: 0,
    webglVertexArrayObjectBinds: 0,
    webglVertexAttribPointerCalls: 0,
    webglImmutableTextureStorageSupported: capabilities?.immutableTextureStorage?.supported ? 1 : 0,
    webglImmutableTextureStorageUsed: 0,
    webglInstancingSupported: capabilities?.instancing?.supported ? 1 : 0,
    webglInstancedDrawCalls: 0,
    webglUniformBufferObjectSupported: capabilities?.uniformBufferObjects?.supported ? 1 : 0,
    webglSamplerObjectSupported: capabilities?.samplerObjects?.supported ? 1 : 0,
    webglTextureArraySupported: capabilities?.textureArrays?.supported ? 1 : 0,
    webglFramebufferInvalidationSupported: capabilities?.framebufferInvalidation?.supported ? 1 : 0,
    webglFramebufferInvalidations: 0,
    webglSyncObjectSupported: capabilities?.syncObjects?.supported ? 1 : 0,
    webglQueryObjectSupported: capabilities?.queryObjects?.supported ? 1 : 0,
    webglTimerQuerySupported: capabilities?.timerQueries?.supported ? 1 : 0,
    webglTimerQueryExtension: capabilities?.timerQueries?.extension ? 1 : 0,
  };
}

function ensureWebGlCapabilityStats(renderer) {
  if (!renderer.webglCapabilityStats) {
    renderer.webglCapabilityStats = createWebGlCapabilityStats(
      renderer.webglCapabilities,
      renderer.webglContextFallbackUsed,
    );
  }
  return renderer.webglCapabilityStats;
}

function resetWebGlCapabilityFrameStats(stats) {
  if (!stats) return;
  stats.webglVertexArrayObjectBinds = 0;
  stats.webglVertexAttribPointerCalls = 0;
  stats.webglInstancedDrawCalls = 0;
  stats.webglFramebufferInvalidations = 0;
}

function resetWebGlCapabilityResourceStats(stats) {
  if (!stats) return;
  stats.webglVertexArrayObjectUsed = 0;
  stats.webglVertexArrayObjects = 0;
  stats.webglImmutableTextureStorageUsed = 0;
  resetWebGlCapabilityFrameStats(stats);
}

function recordWebGlVertexArrayObjectDelta(renderer, delta) {
  const stats = ensureWebGlCapabilityStats(renderer);
  stats.webglVertexArrayObjects = Math.max(0, (stats.webglVertexArrayObjects ?? 0) + delta);
  stats.webglVertexArrayObjectUsed = stats.webglVertexArrayObjects > 0 ? 1 : 0;
}

function currentTimeSeconds() {
  return (globalThis.performance?.now?.() ?? Date.now()) / 1000;
}

function currentTimeMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function estimateDefaultRenderTargetBytes(canvasSize, contextAttributes = WEBGL_CONTEXT_ATTRIBUTES) {
  const pixels = Math.max(0, canvasSize?.canvasPixels ?? 0);
  let bytesPerPixel = DEFAULT_COLOR_TARGET_BYTES_PER_PIXEL;
  if (contextAttributes.depth !== false) bytesPerPixel += DEFAULT_DEPTH_TARGET_BYTES_PER_PIXEL;
  if (contextAttributes.stencil === true) bytesPerPixel += DEFAULT_STENCIL_TARGET_BYTES_PER_PIXEL;
  return pixels * bytesPerPixel;
}

function boolToNumber(value) {
  return value ? 1 : 0;
}

function incrementStat(stats, key, amount = 1) {
  if (!stats) return;
  stats[key] = (stats[key] ?? 0) + amount;
}

function recordUniformUpdates(renderer, count, startedAt) {
  if (!renderer?.lastStats) return;
  renderer.lastStats.webglUniformUpdates += count;
  renderer.lastStats.webglUniformUpdateTimeMs += Math.max(0, currentTimeMs() - startedAt);
}

function drawBufferBytes(drawBuffer) {
  return drawBuffer?.bytes ?? 0;
}

function chunkTerrainRenderStateBytes(renderState) {
  if (!renderState) return 0;

  let bytes = 0;
  for (const sectionState of renderState.sections || []) {
    if (!sectionState) continue;
    bytes += drawBufferBytes(sectionState.opaque);
    bytes += drawBufferBytes(sectionState.transparent);
  }
  return bytes;
}

function createGpuTerrainLifetimeDiagnostics() {
  return {
    gpuTerrainBufferHardBytes: 0,
    gpuTerrainBufferPreloadBytes: 0,
    gpuTerrainBufferRetainedBytes: 0,
    gpuTerrainBufferInactiveBytes: 0,
    gpuTerrainBufferUnknownBytes: 0,
    gpuTerrainBufferOrphanedBytes: 0,
    gpuTerrainBufferOrphanedChunks: 0,
    gpuTerrainBufferStaleBytes: 0,
    gpuTerrainBufferStaleChunks: 0,
  };
}

function gpuTerrainActivityClass(chunk) {
  if (!chunkHasExplicitActivityHint(chunk)) return "unknown";
  return currentChunkActivityClass(chunk);
}

function addGpuTerrainActivityBytes(stats, activityClass, bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  switch (activityClass) {
    case ChunkActivityClass.HARD:
      stats.gpuTerrainBufferHardBytes += value;
      break;
    case ChunkActivityClass.PRELOAD:
      stats.gpuTerrainBufferPreloadBytes += value;
      break;
    case ChunkActivityClass.RETAINED:
      stats.gpuTerrainBufferRetainedBytes += value;
      break;
    case ChunkActivityClass.INACTIVE:
      stats.gpuTerrainBufferInactiveBytes += value;
      break;
    default:
      stats.gpuTerrainBufferUnknownBytes += value;
      break;
  }
}

function normalizeGpuTerrainReleaseCause(cause) {
  switch (cause) {
    case GPU_TERRAIN_RELEASE_CAUSES.DEMOTION:
    case "retained-demotion":
    case "demote":
      return GPU_TERRAIN_RELEASE_CAUSES.DEMOTION;
    case GPU_TERRAIN_RELEASE_CAUSES.RETAINED_EVICTION:
    case "retained-eviction":
      return GPU_TERRAIN_RELEASE_CAUSES.RETAINED_EVICTION;
    case GPU_TERRAIN_RELEASE_CAUSES.HARD_UNLOAD:
    case "hard-unload":
    case "unload":
      return GPU_TERRAIN_RELEASE_CAUSES.HARD_UNLOAD;
    case GPU_TERRAIN_RELEASE_CAUSES.WORLD_CLOSE:
    case "world-close":
      return GPU_TERRAIN_RELEASE_CAUSES.WORLD_CLOSE;
    case GPU_TERRAIN_RELEASE_CAUSES.STALE_MESH_RESULT:
    case "stale-mesh-result":
      return GPU_TERRAIN_RELEASE_CAUSES.STALE_MESH_RESULT;
    case GPU_TERRAIN_RELEASE_CAUSES.CONTEXT_LOSS:
    case "context-loss":
      return GPU_TERRAIN_RELEASE_CAUSES.CONTEXT_LOSS;
    case GPU_TERRAIN_RELEASE_CAUSES.MESH_REBUILD:
    case "mesh-rebuild":
      return GPU_TERRAIN_RELEASE_CAUSES.MESH_REBUILD;
    default:
      return GPU_TERRAIN_RELEASE_CAUSES.UNKNOWN;
  }
}

function terrainReleaseCauseSuffix(cause) {
  return GPU_TERRAIN_RELEASE_CAUSE_SUFFIX[normalizeGpuTerrainReleaseCause(cause)] ??
    GPU_TERRAIN_RELEASE_CAUSE_SUFFIX[GPU_TERRAIN_RELEASE_CAUSES.UNKNOWN];
}

function incrementTerrainReleaseStat(renderer, cause, suffixName, amount) {
  if (!renderer) return;
  const suffix = terrainReleaseCauseSuffix(cause);
  const key = `gpuTerrainBufferRelease${suffix}${suffixName}`;
  renderer[key] = (renderer[key] ?? 0) + amount;
  renderer[`${key}Total`] = (renderer[`${key}Total`] ?? 0) + amount;
}

function hasGpuTerrainFrameReleaseStats(renderer) {
  if (!renderer) return false;
  if ((renderer.gpuTerrainBufferReleasedBytes ?? 0) > 0) return true;
  if ((renderer.gpuTerrainBufferReleaseQueuedBytes ?? 0) > 0) return true;
  for (const suffix of Object.values(GPU_TERRAIN_RELEASE_CAUSE_SUFFIX)) {
    if ((renderer[`gpuTerrainBufferRelease${suffix}Bytes`] ?? 0) > 0) return true;
    if ((renderer[`gpuTerrainBufferRelease${suffix}Chunks`] ?? 0) > 0) return true;
  }
  return false;
}

function writeGpuTerrainReleaseStats(
  stats,
  renderer,
  { resetFrame = false, preserveFrameRelease = false } = {},
) {
  if (!stats || !renderer) return;
  stats.gpuTerrainBufferReleaseQueuedBytes = resetFrame
    ? (renderer.gpuTerrainBufferReleaseQueuedBytes ?? 0)
    : (preserveFrameRelease ? Math.max(
      stats.gpuTerrainBufferReleaseQueuedBytes ?? 0,
      renderer.gpuTerrainBufferReleaseQueuedBytes ?? 0,
    ) : (renderer.gpuTerrainBufferReleaseQueuedBytes ?? 0));
  stats.gpuTerrainBufferReleaseQueuedBytesTotal = renderer.gpuTerrainBufferReleaseQueuedBytesTotal ?? 0;
  stats.gpuTerrainBufferReleaseQueuedChunks = resetFrame
    ? (renderer.gpuTerrainBufferReleaseQueuedChunks ?? 0)
    : (preserveFrameRelease ? Math.max(
      stats.gpuTerrainBufferReleaseQueuedChunks ?? 0,
      renderer.gpuTerrainBufferReleaseQueuedChunks ?? 0,
    ) : (renderer.gpuTerrainBufferReleaseQueuedChunks ?? 0));
  stats.gpuTerrainBufferReleaseQueuedChunksTotal = renderer.gpuTerrainBufferReleaseQueuedChunksTotal ?? 0;
  if (resetFrame) {
    renderer.gpuTerrainBufferReleaseQueuedBytes = 0;
    renderer.gpuTerrainBufferReleaseQueuedChunks = 0;
  }

  for (const suffix of Object.values(GPU_TERRAIN_RELEASE_CAUSE_SUFFIX)) {
    for (const unit of ["Bytes", "Chunks"]) {
      const key = `gpuTerrainBufferRelease${suffix}${unit}`;
      const totalKey = `${key}Total`;
      stats[key] = resetFrame
        ? (renderer[key] ?? 0)
        : (preserveFrameRelease
          ? Math.max(stats[key] ?? 0, renderer[key] ?? 0)
          : (renderer[key] ?? 0));
      stats[totalKey] = renderer[totalKey] ?? 0;
      if (resetFrame) renderer[key] = 0;
    }
  }
}

function recordTerrainBufferByteDelta(renderer, delta) {
  if (!renderer) return;
  const current = renderer.gpuTerrainBufferBytes ?? 0;
  renderer.gpuTerrainBufferBytes = Math.max(0, current + delta);
}

function recordTerrainBufferReleaseQueued(renderer, bytes, cause = GPU_TERRAIN_RELEASE_CAUSES.UNKNOWN) {
  if (!renderer) return;
  const queuedBytes = Math.max(0, Number(bytes) || 0);
  if (queuedBytes <= 0) return;
  renderer.gpuTerrainBufferReleaseQueuedBytes =
    (renderer.gpuTerrainBufferReleaseQueuedBytes ?? 0) + queuedBytes;
  renderer.gpuTerrainBufferReleaseQueuedBytesTotal =
    (renderer.gpuTerrainBufferReleaseQueuedBytesTotal ?? 0) + queuedBytes;
  renderer.gpuTerrainBufferReleaseQueuedChunks =
    (renderer.gpuTerrainBufferReleaseQueuedChunks ?? 0) + 1;
  renderer.gpuTerrainBufferReleaseQueuedChunksTotal =
    (renderer.gpuTerrainBufferReleaseQueuedChunksTotal ?? 0) + 1;
  incrementTerrainReleaseStat(renderer, cause, "Chunks", 1);
}

function recordTerrainBufferRelease(renderer, bytes, cause = GPU_TERRAIN_RELEASE_CAUSES.UNKNOWN) {
  if (!renderer) return;
  const releasedBytes = Math.max(0, Number(bytes) || 0);
  if (releasedBytes <= 0) return;
  renderer.gpuTerrainBufferReleasedBytes = (renderer.gpuTerrainBufferReleasedBytes ?? 0) + releasedBytes;
  renderer.gpuTerrainBufferReleasedBytesTotal = (renderer.gpuTerrainBufferReleasedBytesTotal ?? 0) + releasedBytes;
  incrementTerrainReleaseStat(renderer, cause, "Bytes", releasedBytes);
}

function recordTerrainBufferCountDelta(renderer, delta) {
  if (!renderer) return;
  const current = renderer.gpuTerrainBufferCount ?? 0;
  renderer.gpuTerrainBufferCount = Math.max(0, current + delta);
}

function recordRendererMeshUploadBytes(renderer, bytes) {
  if (!renderer) return;
  const now = currentTimeSeconds();
  if (!Number.isFinite(renderer.meshUploadWindowStart)) renderer.meshUploadWindowStart = now;
  if (!Number.isFinite(renderer.meshUploadBytesThisWindow)) renderer.meshUploadBytesThisWindow = 0;
  if (!Number.isFinite(renderer.meshUploadBytesPerSecond)) renderer.meshUploadBytesPerSecond = 0;

  if (now - renderer.meshUploadWindowStart >= MESH_UPLOAD_BANDWIDTH_WINDOW_SECONDS) {
    const elapsed = Math.max(0.001, now - renderer.meshUploadWindowStart);
    renderer.meshUploadBytesPerSecond = renderer.meshUploadBytesThisWindow / elapsed;
    renderer.meshUploadBytesThisWindow = 0;
    renderer.meshUploadWindowStart = now;
  }
  renderer.meshUploadBytesThisWindow += bytes;
}

function uploadTrackedDrawBuffer(renderer, drawBuffer, data) {
  const delta = uploadDrawBuffer(renderer.gl, drawBuffer, data);
  recordTerrainBufferByteDelta(renderer, delta);
}

function uploadDrawBuffer(gl, drawBuffer, data) {
  const previousBytes = drawBuffer.bytes ?? 0;
  gl.bindBuffer(gl.ARRAY_BUFFER, drawBuffer.buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  drawBuffer.count = data.length / FLOATS_PER_VERTEX;
  drawBuffer.bytes = data.byteLength;
  drawBuffer.cpuData = data;
  return drawBuffer.bytes - previousBytes;
}

// Shader compilation, linking, and status log queries are intentionally kept
// in renderer initialization/failure handling. Frame and chunk streaming paths
// must not call this helper.
function createProgram(gl, vertexSource, fragmentSource) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "Could not link shader program.");
  }

  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  return program;
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || "Could not compile shader.");
  }

  return shader;
}

function createAtlasTexture(gl, capabilities = null) {
  const buildStartedAt = currentTimeMs();
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_ATLAS_INFO.width;
  canvas.height = TEXTURE_ATLAS_INFO.height;
  const ctx = canvas.getContext("2d");

  for (const [index, entry] of TEXTURE_MANIFEST.entries()) {
    const x = (index % ATLAS_COLUMNS) * TILE_SIZE;
    const y = Math.floor(index / ATLAS_COLUMNS) * TILE_SIZE;
    paintTextureEntry(ctx, entry, x, y, TILE_SIZE);
  }

  const texture = gl.createTexture();
  const uploadStartedAt = currentTimeMs();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  const useImmutableStorage = capabilities?.immutableTextureStorage?.supported === true;
  if (useImmutableStorage) {
    gl.texStorage2D(
      gl.TEXTURE_2D,
      1,
      gl.RGBA8 ?? 0x8058,
      TEXTURE_ATLAS_INFO.width,
      TEXTURE_ATLAS_INFO.height,
    );
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const uploadTimeMs = Math.max(0, currentTimeMs() - uploadStartedAt);
  return {
    texture,
    atlasCount: 1,
    buildCount: 1,
    textureCount: 1,
    bytes: TEXTURE_ATLAS_INFO.bytes,
    buildTimeMs: Math.max(0, currentTimeMs() - buildStartedAt),
    uploadEvents: 1,
    uploadBytes: TEXTURE_ATLAS_INFO.bytes,
    uploadTimeMs,
    storageAllocations: useImmutableStorage ? 1 : 0,
    imageAllocations: useImmutableStorage ? 0 : 1,
    subImageUploads: useImmutableStorage ? 1 : 0,
    immutableStorageUsed: useImmutableStorage,
  };
}

function daylightFactor(timeOfDay) {
  const angle = timeOfDay * Math.PI * 2;
  return Math.max(0.18, Math.sin(angle) * 0.5 + 0.55);
}

export function computeCanvasBackingSize({
  cssWidth = 0,
  cssHeight = 0,
  devicePixelRatio = 1,
  pixelRatioCap = 2,
} = {}, out = {}) {
  const normalizedCap = Math.max(0.5, Number.isFinite(pixelRatioCap) ? pixelRatioCap : 2);
  const normalizedDpr = Math.max(0.5, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1);
  const pixelRatio = Math.min(normalizedDpr, normalizedCap);
  const normalizedCssWidth = Math.max(0, Math.round(Number.isFinite(cssWidth) ? cssWidth : 0));
  const normalizedCssHeight = Math.max(0, Math.round(Number.isFinite(cssHeight) ? cssHeight : 0));
  const backingWidth = Math.max(1, Math.round(normalizedCssWidth * pixelRatio));
  const backingHeight = Math.max(1, Math.round(normalizedCssHeight * pixelRatio));

  out.cssWidth = normalizedCssWidth;
  out.cssHeight = normalizedCssHeight;
  out.backingWidth = backingWidth;
  out.backingHeight = backingHeight;
  out.pixelRatio = pixelRatio;
  out.pixelRatioCap = normalizedCap;
  out.canvasPixels = backingWidth * backingHeight;
  return out;
}

function distanceSqToChunk(chunk, position) {
  const cx = chunk.cx * CHUNK_SIZE + CHUNK_SIZE / 2;
  const cz = chunk.cz * CHUNK_SIZE + CHUNK_SIZE / 2;
  const dx = cx - position[0];
  const dz = cz - position[2];
  return dx * dx + dz * dz;
}

export function compareTransparentTerrainChunks(a, b, position) {
  return distanceSqToChunk(b, position) - distanceSqToChunk(a, position);
}

function chunkWorkPriority(chunk, position, direction = null, priorityContext = null) {
  if (!chunk || !position) return 0;
  if (priorityContext) {
    const centerChunkX = Number.isFinite(priorityContext.centerChunkX)
      ? Math.floor(priorityContext.centerChunkX)
      : Math.floor(Math.floor(position[0]) / CHUNK_SIZE);
    const centerChunkZ = Number.isFinite(priorityContext.centerChunkZ)
      ? Math.floor(priorityContext.centerChunkZ)
      : Math.floor(Math.floor(position[2]) / CHUNK_SIZE);
    return scoreChunkPriority(chunk.cx - centerChunkX, chunk.cz - centerChunkZ, direction, {
      distanceScale: CHUNK_SIZE * CHUNK_SIZE,
      facingBias: CHUNK_SIZE,
      priorityContext,
    });
  }

  const cx = chunk.cx * CHUNK_SIZE + CHUNK_SIZE / 2;
  const cz = chunk.cz * CHUNK_SIZE + CHUNK_SIZE / 2;
  const dx = cx - position[0];
  const dz = cz - position[2];
  const distance = dx * dx + dz * dz;
  if (!direction || distance === 0) return distance;

  const length = Math.sqrt(distance);
  const facing = (dx * direction[0] + dz * direction[2]) / length;
  return distance - Math.max(0, facing) * CHUNK_SIZE;
}

function chunkHasPendingEditRepair(chunk) {
  return Boolean(chunk?.editRenderLatency?.pendingSectionMask);
}

function normalizeMeshRepairPriority(priority) {
  const numeric = Number(priority);
  if (!Number.isFinite(numeric)) return MESH_REPAIR_PRIORITY_BACKGROUND;
  return Math.max(
    MESH_REPAIR_PRIORITY_EDIT,
    Math.min(MESH_REPAIR_PRIORITY_BACKGROUND, Math.floor(numeric)),
  );
}

function normalizeMeshSelectionClass(selectionClass) {
  const numeric = Number(selectionClass);
  if (!Number.isFinite(numeric)) return MESH_SELECTION_CLASS_BACKGROUND;
  return Math.max(
    MESH_SELECTION_CLASS_EDIT,
    Math.min(MESH_SELECTION_CLASS_BACKGROUND, Math.floor(numeric)),
  );
}

function chunkMeshSelectionClass(
  chunk,
  visibleSectionYs = null,
  priorityContext = null,
  direction = null,
  position = null,
) {
  if (chunkHasPendingEditRepair(chunk)) return MESH_SELECTION_CLASS_EDIT;
  if (
    (Array.isArray(visibleSectionYs) && visibleSectionYs.length > 0) ||
    chunkIsImmediateFov(chunk, direction, priorityContext, position)
  ) {
    return MESH_SELECTION_CLASS_VISIBLE;
  }
  if (!chunk?.renderState) return MESH_SELECTION_CLASS_REQUIRED_VISIBLE;
  return MESH_SELECTION_CLASS_BACKGROUND;
}

function chunkIsImmediateFov(chunk, direction = null, priorityContext = null, position = null) {
  if (!chunk || !priorityContext) return false;
  const centerChunkX = Number.isFinite(priorityContext.centerChunkX)
    ? Math.floor(priorityContext.centerChunkX)
    : Math.floor(Math.floor(Number(position?.[0]) || 0) / CHUNK_SIZE);
  const centerChunkZ = Number.isFinite(priorityContext.centerChunkZ)
    ? Math.floor(priorityContext.centerChunkZ)
    : Math.floor(Math.floor(Number(position?.[2]) || 0) / CHUNK_SIZE);
  return isImmediateFovOffset(
    chunk.cx - centerChunkX,
    chunk.cz - centerChunkZ,
    direction,
    priorityContext,
  );
}

function chunkMatchesPriorityTargetOffset(chunk, position = null, priorityContext = null) {
  if (!chunk || !priorityContext) return false;
  const centerChunkX = Number.isFinite(priorityContext.centerChunkX)
    ? Math.floor(priorityContext.centerChunkX)
    : Math.floor(Math.floor(Number(position?.[0]) || 0) / CHUNK_SIZE);
  const centerChunkZ = Number.isFinite(priorityContext.centerChunkZ)
    ? Math.floor(priorityContext.centerChunkZ)
    : Math.floor(Math.floor(Number(position?.[2]) || 0) / CHUNK_SIZE);
  const dx = chunk.cx - centerChunkX;
  const dz = chunk.cz - centerChunkZ;
  return offsetWithinPriorityTarget(
    dx,
    dz,
    priorityContext.centerViewDx,
    priorityContext.centerViewDz,
    priorityContext.centerViewRadius,
  ) || offsetWithinPriorityTarget(
    dx,
    dz,
    priorityContext.predictedDx,
    priorityContext.predictedDz,
    priorityContext.predictedRadius,
  );
}

function offsetWithinPriorityTarget(dx, dz, targetDx, targetDz, radius = 0) {
  const tx = Number(targetDx);
  const tz = Number(targetDz);
  if (!Number.isFinite(tx) || !Number.isFinite(tz)) return false;
  const normalizedRadius = Math.max(0, Math.floor(Number(radius) || 0));
  return Math.max(Math.abs(dx - Math.trunc(tx)), Math.abs(dz - Math.trunc(tz))) <= normalizedRadius;
}

function meshRepairPriorityForSelectionClass(selectionClass) {
  if (selectionClass === MESH_SELECTION_CLASS_EDIT) return MESH_REPAIR_PRIORITY_EDIT;
  if (
    selectionClass === MESH_SELECTION_CLASS_VISIBLE ||
    selectionClass === MESH_SELECTION_CLASS_REQUIRED_VISIBLE
  ) {
    return MESH_REPAIR_PRIORITY_VISIBLE;
  }
  return MESH_REPAIR_PRIORITY_BACKGROUND;
}

function chunkMeshRepairPriority(chunk, visibleSectionYs = null) {
  return meshRepairPriorityForSelectionClass(chunkMeshSelectionClass(chunk, visibleSectionYs));
}

function countMeshRepairQueues(
  chunks,
  visibleChunkSections = null,
  priorityContext = null,
  direction = null,
  position = null,
) {
  const counts = {
    edit: 0,
    visible: 0,
    requiredVisible: 0,
    background: 0,
    repair: 0,
  };
  for (const chunk of chunks) {
    const selectionClass = chunkMeshSelectionClass(
      chunk,
      visibleChunkSections?.get?.(chunk),
      priorityContext,
      direction,
      position,
    );
    if (selectionClass === MESH_SELECTION_CLASS_EDIT) {
      counts.edit += 1;
      counts.repair += 1;
    } else if (selectionClass === MESH_SELECTION_CLASS_VISIBLE) {
      counts.visible += 1;
      counts.repair += 1;
    } else if (selectionClass === MESH_SELECTION_CLASS_REQUIRED_VISIBLE) {
      counts.requiredVisible += 1;
    } else {
      counts.background += 1;
    }
  }
  return counts;
}

function meshJobLane(job) {
  if (!job) return CHUNK_WORK_LANE_PRELOAD;
  if (job.lane === CHUNK_WORK_LANE_PRELOAD) return CHUNK_WORK_LANE_PRELOAD;
  if (job.lane === CHUNK_WORK_LANE_REQUIRED_VISIBLE) return CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  if (job.requiredVisible === false) return CHUNK_WORK_LANE_PRELOAD;
  if (job.requiredVisible) return CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  if (job.selectionClass == null) return CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  const selectionClass = normalizeMeshSelectionClass(job.selectionClass);
  return selectionClass <= MESH_SELECTION_CLASS_REQUIRED_VISIBLE
    ? CHUNK_WORK_LANE_REQUIRED_VISIBLE
    : CHUNK_WORK_LANE_PRELOAD;
}

function promoteExistingMeshJobPriority(job, queueOptions = {}) {
  if (!job) return;

  const requestedRequiredVisible = Boolean(queueOptions.requiredVisible) ||
    queueOptions.lane === CHUNK_WORK_LANE_REQUIRED_VISIBLE ||
    normalizeMeshSelectionClass(queueOptions.selectionClass) <= MESH_SELECTION_CLASS_REQUIRED_VISIBLE ||
    normalizeMeshRepairPriority(queueOptions.repairPriority) < MESH_REPAIR_PRIORITY_BACKGROUND;
  if (requestedRequiredVisible) {
    job.requiredVisible = true;
    job.lane = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  }

  const currentSelectionClass = normalizeMeshSelectionClass(job.selectionClass);
  let nextSelectionClass = normalizeMeshSelectionClass(queueOptions.selectionClass);
  if (requestedRequiredVisible) {
    nextSelectionClass = Math.min(nextSelectionClass, MESH_SELECTION_CLASS_REQUIRED_VISIBLE);
  }
  job.selectionClass = Math.min(currentSelectionClass, nextSelectionClass);

  const currentRepairPriority = normalizeMeshRepairPriority(job.repairPriority);
  let nextRepairPriority = normalizeMeshRepairPriority(queueOptions.repairPriority);
  if (requestedRequiredVisible) {
    nextRepairPriority = Math.min(nextRepairPriority, MESH_REPAIR_PRIORITY_VISIBLE);
  }
  job.repairPriority = Math.min(currentRepairPriority, nextRepairPriority);
}

function countMeshJobsByLane(renderer, lane) {
  const normalizedLane = lane === CHUNK_WORK_LANE_PRELOAD
    ? CHUNK_WORK_LANE_PRELOAD
    : CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  let count = 0;
  for (const job of renderer?.meshJobs?.values?.() ?? []) {
    if (!job?.workerEntry) continue;
    if (meshJobLane(job) === normalizedLane) count += 1;
  }
  return count;
}

function countMeshWorkerInFlight(renderer) {
  let count = 0;
  for (const job of renderer?.meshJobs?.values?.() ?? []) {
    if (job?.workerEntry) count += 1;
  }
  return count;
}

function meshWorkerCapacity(renderer) {
  const entries = workerPoolEntries(renderer);
  if (entries.length > 0) return entries.length;
  return renderer?.meshWorkerAvailable && renderer?.meshWorker ? 1 : 0;
}

function preloadMeshWorkerStartCapacity(renderer) {
  const capacity = meshWorkerCapacity(renderer);
  if (capacity <= 0) return 0;
  const requiredVisibleReserve = 1;
  return Math.max(0, capacity - requiredVisibleReserve - countMeshWorkerInFlight(renderer));
}

function meshUploadRepairPriority(renderer, world, message) {
  return meshRepairPriorityForSelectionClass(meshUploadSelectionClass(renderer, world, message));
}

function meshUploadSelectionClass(renderer, world, message) {
  const key = `${message?.cx},${message?.cz}`;
  const job = renderer.meshJobs?.get?.(key);
  const chunk = job?.chunk ?? world?.getChunk?.(message?.cx, message?.cz);
  if (chunkHasPendingEditRepair(chunk)) return MESH_SELECTION_CLASS_EDIT;
  if (
    chunk &&
    (
      renderer.visibleChunkSections?.has?.(chunk) ||
      chunkIsImmediateFov(
        chunk,
        renderer.chunkSortDirection,
        renderer.chunkSortPriorityContext,
        renderer.chunkSortPosition,
      )
    )
  ) {
    return MESH_SELECTION_CLASS_VISIBLE;
  }
  if (message?.preloadMeshOrigin === true) {
    return chunkInCurrentRenderDistanceScope(renderer, chunk)
      ? MESH_SELECTION_CLASS_REQUIRED_VISIBLE
      : MESH_SELECTION_CLASS_BACKGROUND;
  }

  const selectionClass = normalizeMeshSelectionClass(job?.selectionClass);
  if (selectionClass !== MESH_SELECTION_CLASS_BACKGROUND) return selectionClass;
  if (job?.requiredVisible) return MESH_SELECTION_CLASS_REQUIRED_VISIBLE;

  const repairPriority = normalizeMeshRepairPriority(job?.repairPriority);
  if (repairPriority === MESH_REPAIR_PRIORITY_EDIT) return MESH_SELECTION_CLASS_EDIT;
  if (repairPriority === MESH_REPAIR_PRIORITY_VISIBLE) return MESH_SELECTION_CLASS_VISIBLE;
  return MESH_SELECTION_CLASS_BACKGROUND;
}

function meshUploadMessagePriority(renderer, world, message) {
  const selectionClass = meshUploadSelectionClass(renderer, world, message);
  const key = `${message?.cx},${message?.cz}`;
  const job = renderer.meshJobs?.get?.(key);
  const chunk = job?.chunk ?? world?.getChunk?.(message?.cx, message?.cz);
  return (selectionClass * 1_000_000_000) + chunkWorkPriority(
    chunk,
    renderer.chunkSortPosition,
    renderer.chunkSortDirection,
    renderer.chunkSortPriorityContext,
  );
}

function chunkMeshSelectionPriority(
  chunk,
  position,
  direction,
  visibleChunkSections = null,
  priorityContext = null,
) {
  const selectionClass = chunkMeshSelectionClass(
    chunk,
    visibleChunkSections?.get?.(chunk),
    priorityContext,
    direction,
    position,
  );
  return (selectionClass * 1_000_000_000) +
    chunkWorkPriority(chunk, position, direction, priorityContext);
}

function selectPriorityChunks(
  chunks,
  maxCount,
  position,
  direction,
  outChunks = [],
  outPriorities = [],
  visibleChunkSections = null,
  priorityContext = null,
) {
  const limit = Math.max(0, Math.floor(Number.isFinite(maxCount) ? maxCount : chunks.length));
  if (limit <= 0 || chunks.length === 0) {
    outChunks.length = 0;
    outPriorities.length = 0;
    return outChunks;
  }

  outChunks.length = 0;
  outPriorities.length = 0;
  for (const chunk of chunks) {
    const priority = chunkMeshSelectionPriority(
      chunk,
      position,
      direction,
      visibleChunkSections,
      priorityContext,
    );
    if (outChunks.length >= limit && priority >= outPriorities[outPriorities.length - 1]) {
      continue;
    }

    let insertIndex = outPriorities.length;
    while (insertIndex > 0 && priority < outPriorities[insertIndex - 1]) {
      insertIndex -= 1;
    }
    insertArrayEntryAt(outChunks, insertIndex, chunk);
    insertArrayEntryAt(outPriorities, insertIndex, priority);
    if (outChunks.length > limit) {
      outChunks.length = limit;
      outPriorities.length = limit;
    }
  }
  return outChunks;
}

function selectPreloadPriorityChunks(
  chunks,
  maxCount,
  position,
  direction,
  outChunks = [],
  outPriorities = [],
  priorityContext = null,
) {
  const limit = Math.max(0, Math.floor(Number.isFinite(maxCount) ? maxCount : chunks.length));
  if (limit <= 0 || chunks.length === 0) {
    outChunks.length = 0;
    outPriorities.length = 0;
    return outChunks;
  }

  outChunks.length = 0;
  outPriorities.length = 0;
  for (const chunk of chunks) {
    const priority = (MESH_SELECTION_CLASS_BACKGROUND * 1_000_000_000) +
      chunkWorkPriority(chunk, position, direction, priorityContext);
    if (outChunks.length >= limit && priority >= outPriorities[outPriorities.length - 1]) {
      continue;
    }

    let insertIndex = outPriorities.length;
    while (insertIndex > 0 && priority < outPriorities[insertIndex - 1]) {
      insertIndex -= 1;
    }
    insertArrayEntryAt(outChunks, insertIndex, chunk);
    insertArrayEntryAt(outPriorities, insertIndex, priority);
    if (outChunks.length > limit) {
      outChunks.length = limit;
      outPriorities.length = limit;
    }
  }
  return outChunks;
}

function removeArrayEntryAt(array, index) {
  const entry = array[index];
  for (let next = index + 1; next < array.length; next += 1) {
    array[next - 1] = array[next];
  }
  array.length = Math.max(0, array.length - 1);
  return entry;
}

function insertArrayEntryAt(array, index, entry) {
  array.length += 1;
  for (let next = array.length - 1; next > index; next -= 1) {
    array[next] = array[next - 1];
  }
  array[index] = entry;
  return array;
}

const terrainVertexShader = `
attribute vec3 aPosition;
attribute vec2 aUv;
attribute float aShade;
attribute float aTile;
attribute float aSkyLight;
attribute float aBlockLight;

uniform mat4 uViewProjection;

varying vec2 vUv;
varying float vShade;
varying float vTile;
varying float vSkyLight;
varying float vBlockLight;
varying float vDepth;

void main() {
  vec4 clip = uViewProjection * vec4(aPosition, 1.0);
  gl_Position = clip;
  vUv = aUv;
  vShade = aShade;
  vTile = aTile;
  vSkyLight = aSkyLight;
  vBlockLight = aBlockLight;
  vDepth = max(0.0, clip.w);
}
`;

export const terrainFragmentShader = `
precision mediump float;

uniform sampler2D uAtlas;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uSkyBrightness;
uniform float uAmbientBrightness;

varying vec2 vUv;
varying float vShade;
varying float vTile;
varying float vSkyLight;
varying float vBlockLight;
varying float vDepth;

void main() {
  vec2 atlasSize = vec2(${ATLAS_COLUMNS.toFixed(1)}, ${ATLAS_ROWS.toFixed(1)});
  float tileIndex = floor(vTile + 0.5);
  vec2 tileCoord = vec2(mod(tileIndex, atlasSize.x), floor(tileIndex / atlasSize.x));
  vec2 repeatedUv = fract(vUv);
  vec2 localUv = (floor(repeatedUv * ${TILE_SIZE.toFixed(1)}) + vec2(0.5)) / ${TILE_SIZE.toFixed(1)};
  vec4 color = texture2D(uAtlas, (tileCoord + localUv) / atlasSize);
  if (color.a < 0.05) {
    discard;
  }

  float fog = smoothstep(uFogNear, uFogFar, vDepth);
  float skyLight = clamp(vSkyLight / 15.0, 0.0, 1.0) * uSkyBrightness;
  float blockLight = clamp(vBlockLight / 15.0, 0.0, 1.0);
  float light = max(uAmbientBrightness, max(skyLight, blockLight));
  vec3 lit = color.rgb * vShade * light;
  gl_FragColor = vec4(mix(lit, uFogColor, fog), color.a);
}
`;

const lineVertexShader = `
attribute vec3 aPosition;
uniform mat4 uViewProjection;

void main() {
  gl_Position = uViewProjection * vec4(aPosition, 1.0);
}
`;

const lineFragmentShader = `
precision mediump float;
uniform vec4 uColor;

void main() {
  gl_FragColor = uColor;
}
`;

const entityModelVertexShader = `
attribute vec3 aPosition;
attribute vec4 aColor;
uniform mat4 uViewProjection;
varying vec4 vColor;

void main() {
  gl_Position = uViewProjection * vec4(aPosition, 1.0);
  vColor = aColor;
}
`;

const entityModelFragmentShader = `
precision mediump float;
varying vec4 vColor;

void main() {
  gl_FragColor = vColor;
}
`;

const instancedBoxVertexShader = `
attribute vec3 aCorner;
attribute vec3 aInstanceMin;
attribute vec3 aInstanceMax;
attribute vec4 aInstanceColor;

uniform mat4 uViewProjection;

varying vec4 vColor;

void main() {
  vec3 position = mix(aInstanceMin, aInstanceMax, aCorner);
  gl_Position = uViewProjection * vec4(position, 1.0);
  vColor = aInstanceColor;
}
`;

const instancedBoxFragmentShader = `
precision mediump float;

varying vec4 vColor;

void main() {
  gl_FragColor = vColor;
}
`;
