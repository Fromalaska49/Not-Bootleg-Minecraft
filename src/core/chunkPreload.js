import {
  CHUNK_SIZE,
  RENDER_DISTANCE,
} from "./config.js";
import { isImmediateFovOffset } from "./chunkPriority.js";

export const DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS = 2;
export const DEFAULT_CHUNK_PRELOAD_DIRECTION_DOT_MIN = 0.25;
export const DEFAULT_CHUNK_PRELOAD_MIN_MOVEMENT_SPEED = 0.08;
export const DEFAULT_CHUNK_PRELOAD_LOOK_WEIGHT = 0.35;
export const DEFAULT_CHUNK_PRELOAD_BACKLOG_CAP = 64;
export const DEFAULT_CHUNK_PRELOAD_IN_FLIGHT_CAP = 8;
export const DEFAULT_CHUNK_PRELOAD_REQUIRED_BACKLOG_LOW_WATERMARK = 2;
export const DEFAULT_CHUNK_PRELOAD_HEALTHY_FRAME_FACTOR = 0.9;
export const DEFAULT_RETAINED_CHUNK_COUNT_CAP = 192;
export const DEFAULT_RETAINED_CHUNK_MEMORY_BYTES_CAP = 96 * 1024 * 1024;
export const ESTIMATED_RETAINED_CHUNK_BYTES = 256 * 1024;

export const ChunkLoadingScope = Object.freeze({
  HARD: "hard",
  ADJACENT_PRELOAD: "adjacentPreload",
  DIRECTIONAL_PRELOAD: "directionalPreload",
  RETAINED: "retained",
  OUTSIDE: "outside",
});

export const ChunkActivityClass = Object.freeze({
  HARD: "hard",
  PRELOAD: "preload",
  RETAINED: "retained",
  INACTIVE: "inactive",
});

export function chunkActivityClassForLoadingScope(scope) {
  switch (scope) {
    case ChunkLoadingScope.HARD:
      return ChunkActivityClass.HARD;
    case ChunkLoadingScope.ADJACENT_PRELOAD:
    case ChunkLoadingScope.DIRECTIONAL_PRELOAD:
      return ChunkActivityClass.PRELOAD;
    case ChunkLoadingScope.RETAINED:
      return ChunkActivityClass.RETAINED;
    default:
      return ChunkActivityClass.INACTIVE;
  }
}

export function resolveChunkActivityTransition(
  previousActivityClass,
  loadingScope,
  {
    demotePreviousHardToRetained = false,
  } = {},
) {
  const nextLoadingScope = normalizeChunkActivityLoadingScope(
    loadingScope,
    chunkActivityClassForLoadingScope(loadingScope),
  );
  const previousClass = normalizeChunkActivityClass(previousActivityClass);
  let activityClass = chunkActivityClassForLoadingScope(nextLoadingScope);
  let effectiveLoadingScope = nextLoadingScope;

  if (
    demotePreviousHardToRetained &&
    previousClass === ChunkActivityClass.HARD &&
    activityClass !== ChunkActivityClass.HARD &&
    effectiveLoadingScope !== ChunkLoadingScope.OUTSIDE
  ) {
    activityClass = ChunkActivityClass.RETAINED;
    effectiveLoadingScope = ChunkLoadingScope.RETAINED;
  }

  return {
    previousActivityClass: previousClass,
    activityClass,
    loadingScope: effectiveLoadingScope,
  };
}

export function classifyChunkActivityOffset(
  dx,
  dz,
  hardRadius,
  preloadRadius = DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS,
  direction = null,
  options = {},
) {
  return chunkActivityClassForLoadingScope(
    classifyChunkPreloadOffset(dx, dz, hardRadius, preloadRadius, direction, options),
  );
}

export function isHardScopeChunk(cx, cz, playerPosition, renderDistance = RENDER_DISTANCE) {
  if (!Number.isInteger(cx) || !Number.isInteger(cz) || !playerPosition) return false;

  const scopePosition = writeHardScopePosition(playerPosition);
  const centerX = cx * CHUNK_SIZE + CHUNK_SIZE / 2;
  const centerZ = cz * CHUNK_SIZE + CHUNK_SIZE / 2;
  const dx = centerX - scopePosition[0];
  const dz = centerZ - scopePosition[2];
  const max = CHUNK_SIZE * (normalizeRenderDistance(renderDistance) + 1.2);
  return dx * dx + dz * dz <= max * max;
}

export function isPreloadScopeChunk(cx, cz, preloadPlan = {}) {
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) return false;

  const position = preloadPlan.playerPosition ??
    preloadPlan.position ??
    preloadPlan.activeCenter ??
    null;
  if (!position) return false;

  const scope = classifyChunkLoadingScopeForPosition(cx, cz, position, preloadPlan);
  if (scope === ChunkLoadingScope.ADJACENT_PRELOAD) {
    return preloadPlan.allowAdjacent !== false && preloadPlan.adjacent !== false;
  }
  if (scope === ChunkLoadingScope.DIRECTIONAL_PRELOAD) {
    return preloadPlan.allowDirectional !== false && preloadPlan.directional !== false;
  }
  return false;
}

export function isRetainedChunk(chunk) {
  return activityClassForPredicate(chunk) === ChunkActivityClass.RETAINED;
}

export function canTraverseForRender(chunk) {
  return activityClassForPredicate(chunk) === ChunkActivityClass.HARD;
}

export function canMeshUploadChunk(chunk) {
  return activityClassForPredicate(chunk) === ChunkActivityClass.HARD;
}

export function canRenderEntitiesInChunk(chunk) {
  return activityClassForPredicate(chunk) === ChunkActivityClass.HARD;
}

export function canSimulateChunk(chunk, { inSimulationScope = false } = {}) {
  const activityClass = activityClassForPredicate(chunk);
  if (activityClass === ChunkActivityClass.HARD) return true;
  if (inSimulationScope !== true) return false;
  return activityClass === ChunkActivityClass.PRELOAD;
}

export function canRunLightingForChunk(chunk) {
  return activityClassForPredicate(chunk) === ChunkActivityClass.HARD;
}

export function describeChunkActivityOffset(
  dx,
  dz,
  hardRadius,
  preloadRadius = DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS,
  direction = null,
  options = {},
) {
  const loadingScope = classifyChunkPreloadOffset(
    dx,
    dz,
    hardRadius,
    preloadRadius,
    direction,
    options,
  );
  const activityClass = chunkActivityClassForLoadingScope(loadingScope);
  return {
    activityClass,
    loadingScope,
    hard: activityClass === ChunkActivityClass.HARD,
    preload: activityClass === ChunkActivityClass.PRELOAD,
    retained: activityClass === ChunkActivityClass.RETAINED,
    inactive: activityClass === ChunkActivityClass.INACTIVE,
  };
}

export function classifyChunkLoadingScopeForPosition(cx, cz, playerPosition, {
  renderDistance = RENDER_DISTANCE,
  hardRadius = null,
  preloadRadius = DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS,
  direction = null,
  priorityDirection = direction,
  priorityContext = null,
  retainedRadius = null,
  minDot = DEFAULT_CHUNK_PRELOAD_DIRECTION_DOT_MIN,
} = {}) {
  if (!playerPosition || !Number.isInteger(cx) || !Number.isInteger(cz)) {
    return ChunkLoadingScope.OUTSIDE;
  }

  const center = chunkCoordsForPosition(playerPosition);
  const hardScope = hardRadius == null
    ? renderDistanceChunkRadius(renderDistance)
    : normalizeRadius(hardRadius);
  const dx = cx - center.cx;
  const dz = cz - center.cz;
  const inHardScope = hardRadius == null
    ? isHardScopeChunk(cx, cz, playerPosition, renderDistance)
    : Math.max(Math.abs(dx), Math.abs(dz)) <= hardScope;
  return classifyChunkPreloadOffset(
    dx,
    dz,
    hardScope,
    preloadRadius,
    priorityDirection,
    {
      inHardScope,
      priorityContext,
      retainedRadius: retainedRadius == null
        ? hardScope + normalizeRadius(preloadRadius)
        : normalizeRadius(retainedRadius),
      minDot,
    },
  );
}

export function writeChunkActivityHint(
  chunk,
  activityClass,
  {
    loadingScope = null,
    frame = -1,
    source = "classifier",
  } = {},
) {
  if (!chunk) return false;

  const normalizedActivityClass = normalizeChunkActivityClass(activityClass);
  const normalizedLoadingScope = normalizeChunkActivityLoadingScope(
    loadingScope,
    normalizedActivityClass,
  );

  if (typeof chunk.setActivityClassHint === "function") {
    return chunk.setActivityClassHint(normalizedActivityClass, {
      loadingScope: normalizedLoadingScope,
      frame,
      source,
    });
  }

  const normalizedFrame = normalizeActivityHintFrame(frame);
  const normalizedSource = normalizeActivityHintSource(source);
  const scopeChanged = chunk.activityClass !== normalizedActivityClass ||
    chunk.activityLoadingScope !== normalizedLoadingScope;
  const changed = scopeChanged ||
    chunk.activityClassFrame !== normalizedFrame ||
    chunk.activityClassSource !== normalizedSource;
  chunk.activityClass = normalizedActivityClass;
  chunk.activityLoadingScope = normalizedLoadingScope;
  chunk.activityClassFrame = normalizedFrame;
  chunk.activityClassSource = normalizedSource;
  if (!Number.isInteger(chunk.activityClassVersion)) chunk.activityClassVersion = 0;
  if (scopeChanged) chunk.activityClassVersion += 1;
  return changed;
}

export function writeChunkPreloadDirection(out, {
  lookDirection = null,
  velocity = null,
  minMovementSpeed = DEFAULT_CHUNK_PRELOAD_MIN_MOVEMENT_SPEED,
  lookWeight = DEFAULT_CHUNK_PRELOAD_LOOK_WEIGHT,
} = {}) {
  if (!out) return "none";

  const lookX = Number(lookDirection?.[0]) || 0;
  const lookZ = Number(lookDirection?.[2]) || 0;
  const lookLength = Math.hypot(lookX, lookZ);
  const velocityX = Number(velocity?.[0]) || 0;
  const velocityZ = Number(velocity?.[2]) || 0;
  const speed = Math.hypot(velocityX, velocityZ);

  let directionX = 0;
  let directionZ = 0;
  let source = "none";

  if (speed >= minMovementSpeed) {
    directionX += velocityX / speed;
    directionZ += velocityZ / speed;
    source = "movement";
    if (lookLength > 0 && lookWeight > 0) {
      directionX += (lookX / lookLength) * lookWeight;
      directionZ += (lookZ / lookLength) * lookWeight;
      source = "movement+look";
    }
  } else if (lookLength > 0) {
    directionX = lookX / lookLength;
    directionZ = lookZ / lookLength;
    source = "look";
  }

  const directionLength = Math.hypot(directionX, directionZ);
  if (directionLength <= 0) {
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    return "none";
  }

  out[0] = directionX / directionLength;
  out[1] = 0;
  out[2] = directionZ / directionLength;
  return source;
}

export function isChunkPreloadOffset(
  dx,
  dz,
  hardRadius,
  preloadRadius = DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS,
  direction = null,
  minDot = DEFAULT_CHUNK_PRELOAD_DIRECTION_DOT_MIN,
) {
  const hard = normalizeRadius(hardRadius);
  const extra = normalizeRadius(preloadRadius);
  if (extra <= 0) return false;

  const distance = Math.max(Math.abs(dx), Math.abs(dz));
  if (distance <= hard || distance > hard + extra) return false;

  const offsetLength = Math.hypot(dx, dz);
  if (offsetLength <= 0) return false;

  const directionX = Number(direction?.[0]) || 0;
  const directionZ = Number(direction?.[2]) || 0;
  const directionLength = Math.hypot(directionX, directionZ);
  if (directionLength <= 0) return false;

  const facing = (dx * directionX + dz * directionZ) / (offsetLength * directionLength);
  return facing >= minDot;
}

export function classifyChunkPreloadOffset(
  dx,
  dz,
  hardRadius,
  preloadRadius = DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS,
  direction = null,
  {
    inHardScope = false,
    priorityContext = null,
    retainedRadius = hardRadius + preloadRadius,
    minDot = DEFAULT_CHUNK_PRELOAD_DIRECTION_DOT_MIN,
  } = {},
) {
  if (inHardScope) return ChunkLoadingScope.HARD;

  const hard = normalizeRadius(hardRadius);
  const extra = normalizeRadius(preloadRadius);
  const retained = Math.max(hard, normalizeRadius(retainedRadius));
  const distance = Math.max(Math.abs(dx), Math.abs(dz));
  if (distance <= hard) return ChunkLoadingScope.ADJACENT_PRELOAD;
  if (extra <= 0 || distance > hard + extra) {
    return distance <= retained ? ChunkLoadingScope.RETAINED : ChunkLoadingScope.OUTSIDE;
  }

  if (distance <= hard + 1) return ChunkLoadingScope.ADJACENT_PRELOAD;
  if (
    isChunkPreloadOffset(dx, dz, hard, extra, direction, minDot) ||
    isImmediateFovOffset(dx, dz, direction, {
      ...priorityContext,
      nearRadius: 0,
      forwardRadius: Math.max(extra, Number(priorityContext?.forwardRadius) || 0),
    })
  ) {
    return ChunkLoadingScope.DIRECTIONAL_PRELOAD;
  }

  return distance <= retained ? ChunkLoadingScope.RETAINED : ChunkLoadingScope.OUTSIDE;
}

export function isChunkPreloadScopeOffset(
  dx,
  dz,
  hardRadius,
  preloadRadius = DEFAULT_CHUNK_PRELOAD_AHEAD_RADIUS,
  direction = null,
  options = {},
) {
  const scope = classifyChunkPreloadOffset(dx, dz, hardRadius, preloadRadius, direction, options);
  return scope === ChunkLoadingScope.ADJACENT_PRELOAD ||
    scope === ChunkLoadingScope.DIRECTIONAL_PRELOAD;
}

export function chunkPreloadPriority(dx, dz, direction = null) {
  const distance = dx * dx + dz * dz;
  const directionX = Number(direction?.[0]) || 0;
  const directionZ = Number(direction?.[2]) || 0;
  const directionLength = Math.hypot(directionX, directionZ);
  if (directionLength <= 0 || distance <= 0) return distance;

  const facing = (dx * directionX + dz * directionZ) / (Math.sqrt(distance) * directionLength);
  return distance - Math.max(0, facing) * 0.75;
}

export function createLazyPreloadPlan({
  requiredBacklog = 0,
  preloadBudgets = {},
  frameTimeMs = 0,
  frameBudgetMs = 1000 / 60,
  saturated = false,
  movingFast = false,
  inputActive = false,
  uploadPressure = false,
  overBudget = false,
  directionSource = "none",
  requiredBacklogLowWatermark = DEFAULT_CHUNK_PRELOAD_REQUIRED_BACKLOG_LOW_WATERMARK,
  healthyFrameFactor = DEFAULT_CHUNK_PRELOAD_HEALTHY_FRAME_FACTOR,
} = {}) {
  const loadBudget = normalizeBudget(preloadBudgets.load);
  const generationBudget = normalizeBudget(preloadBudgets.generation);
  const hasBudget = loadBudget > 0 || generationBudget > 0;
  const normalizedRequiredBacklog = Math.max(0, Number(requiredBacklog) || 0);
  const requiredBacklogLow = normalizedRequiredBacklog <= Math.max(0, requiredBacklogLowWatermark);
  const normalizedFrameBudget = Math.max(0, Number(frameBudgetMs) || 0);
  const normalizedFrameTime = Math.max(0, Number(frameTimeMs) || 0);
  const healthyFrame = normalizedFrameBudget <= 0 ||
    normalizedFrameTime <= 0 ||
    normalizedFrameTime <= normalizedFrameBudget * healthyFrameFactor;
  const hasDirection = directionSource !== "none";
  const adjacentThrottleReason = overBudget
    ? "over-budget"
    : requiredBacklogLow
      ? "none"
      : "required-visible-backlog";
  const directionalThrottleReason = directionalPreloadThrottleReason({
    hasDirection,
    healthyFrame,
    saturated,
    movingFast,
    inputActive,
    uploadPressure,
    overBudget,
  });
  const adjacent = hasBudget && adjacentThrottleReason === "none";
  const directional = adjacent && directionalThrottleReason === "none";

  return {
    adjacent,
    directional,
    healthyFrame,
    requiredBacklogLow,
    adjacentThrottleReason,
    directionalThrottleReason,
    loadBudget: adjacent ? loadBudget : 0,
    generationBudget: adjacent ? generationBudget : 0,
    directionSource,
    requiredBacklog: normalizedRequiredBacklog,
  };
}

function directionalPreloadThrottleReason({
  hasDirection,
  healthyFrame,
  saturated,
  movingFast,
  inputActive,
  uploadPressure,
  overBudget,
}) {
  if (overBudget) return "over-budget";
  if (!healthyFrame) return "frame-time";
  if (saturated) return "worker-saturated";
  if (uploadPressure) return "upload-pressure";
  if (inputActive) return "input-active";
  if (movingFast) return "movement";
  if (!hasDirection) return "no-direction";
  return "none";
}

function normalizeBudget(value) {
  if (value === Infinity) return Infinity;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.floor(numeric));
}

function activityClassForPredicate(chunk) {
  if (!chunk) return ChunkActivityClass.INACTIVE;
  return normalizeChunkActivityClass(chunk.activityClass);
}

function normalizeChunkActivityClass(activityClass) {
  switch (activityClass) {
    case ChunkActivityClass.HARD:
    case ChunkActivityClass.PRELOAD:
    case ChunkActivityClass.RETAINED:
    case ChunkActivityClass.INACTIVE:
      return activityClass;
    default:
      return ChunkActivityClass.INACTIVE;
  }
}

function normalizeChunkActivityLoadingScope(loadingScope, activityClass) {
  switch (loadingScope) {
    case ChunkLoadingScope.HARD:
    case ChunkLoadingScope.ADJACENT_PRELOAD:
    case ChunkLoadingScope.DIRECTIONAL_PRELOAD:
    case ChunkLoadingScope.RETAINED:
    case ChunkLoadingScope.OUTSIDE:
      return loadingScope;
    default:
      return defaultLoadingScopeForActivityClass(activityClass);
  }
}

function defaultLoadingScopeForActivityClass(activityClass) {
  switch (activityClass) {
    case ChunkActivityClass.HARD:
      return ChunkLoadingScope.HARD;
    case ChunkActivityClass.PRELOAD:
      return ChunkLoadingScope.ADJACENT_PRELOAD;
    case ChunkActivityClass.RETAINED:
      return ChunkLoadingScope.RETAINED;
    default:
      return ChunkLoadingScope.OUTSIDE;
  }
}

function normalizeActivityHintFrame(frame) {
  return Number.isFinite(Number(frame)) ? Math.max(-1, Math.floor(Number(frame))) : -1;
}

function normalizeActivityHintSource(source) {
  const text = String(source || "").trim();
  return text || "classifier";
}

function normalizeRenderDistance(renderDistance = RENDER_DISTANCE) {
  const value = Number(renderDistance);
  return Math.max(
    1,
    Math.floor(Number.isFinite(value) ? value : RENDER_DISTANCE),
  );
}

function renderDistanceChunkRadius(renderDistance = RENDER_DISTANCE) {
  return Math.ceil(normalizeRenderDistance(renderDistance) + 1.2);
}

function writeHardScopePosition(position, out = [0, 0, 0]) {
  const x = Math.floor(Number(position?.[0]) || 0);
  const z = Math.floor(Number(position?.[2]) || 0);
  const playerChunkX = Math.floor(x / CHUNK_SIZE);
  const playerChunkZ = Math.floor(z / CHUNK_SIZE);
  out[0] = playerChunkX * CHUNK_SIZE + CHUNK_SIZE / 2;
  out[1] = Number(position?.[1]) || 0;
  out[2] = playerChunkZ * CHUNK_SIZE + CHUNK_SIZE / 2;
  return out;
}

function chunkCoordsForPosition(position) {
  return {
    cx: Math.floor(Math.floor(Number(position?.[0]) || 0) / CHUNK_SIZE),
    cz: Math.floor(Math.floor(Number(position?.[2]) || 0) / CHUNK_SIZE),
  };
}

function normalizeRadius(radius) {
  return Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
}
