const DEFAULT_DIRECTION_BUCKETS = 16;

export function chunkPriority(dx, dz, priorityDirection = null, {
  distanceScale = 1,
  facingBias = 0.5,
  priorityContext = null,
  requestAge = 0,
  ageBias = 0,
} = {}) {
  const distance = dx * dx + dz * dz;
  let priority = distance * distanceScale;

  const dirX = Number(priorityDirection?.[0]) || 0;
  const dirZ = Number(priorityDirection?.[2]) || 0;
  const dirLength = Math.hypot(dirX, dirZ);
  if (priorityDirection && distance > 0 && dirLength > 0) {
    const facing = (dx * dirX + dz * dirZ) / (Math.sqrt(distance) * dirLength);
    priority -= Math.max(0, facing) * facingBias;
  }

  const age = Math.max(0, Number(requestAge) || 0);
  if (age > 0 && ageBias > 0) priority -= Math.min(age, 10_000) * ageBias;

  return priority + immediateFovPriorityAdjustment(dx, dz, priorityDirection, priorityContext);
}

export function isImmediateFovOffset(dx, dz, priorityDirection = null, priorityContext = null) {
  const distanceSq = dx * dx + dz * dz;
  if (distanceSq === 0) return true;

  const nearRadius = Math.max(0, Math.floor(Number(priorityContext?.nearRadius) || 1));
  if (nearRadius > 0 && distanceSq <= nearRadius * nearRadius) return true;

  const centerViewDx = normalizedOffset(priorityContext?.centerViewDx);
  const centerViewDz = normalizedOffset(priorityContext?.centerViewDz);
  const centerViewRadius = Math.max(0, Math.floor(Number(priorityContext?.centerViewRadius) || 0));
  if (
    centerViewDx != null &&
    centerViewDz != null &&
    offsetDistanceSq(dx, dz, centerViewDx, centerViewDz) <= centerViewRadius * centerViewRadius
  ) {
    return true;
  }

  const predictedDx = normalizedOffset(priorityContext?.predictedDx);
  const predictedDz = normalizedOffset(priorityContext?.predictedDz);
  const predictedRadius = Math.max(0, Math.floor(Number(priorityContext?.predictedRadius) || 0));
  if (
    predictedDx != null &&
    predictedDz != null &&
    offsetDistanceSq(dx, dz, predictedDx, predictedDz) <= predictedRadius * predictedRadius
  ) {
    return true;
  }

  const forwardRadius = Math.max(0, Math.floor(Number(priorityContext?.forwardRadius) || 0));
  const nearFrustumRadius = Math.max(0, Math.floor(Number(priorityContext?.nearFrustumRadius) || 0));
  if (nearFrustumRadius > 0 && distanceSq <= nearFrustumRadius * nearFrustumRadius) {
    const dot = normalizedDot(dx, dz, priorityDirection);
    const dotMin = Number.isFinite(priorityContext?.nearFrustumDotMin)
      ? priorityContext.nearFrustumDotMin
      : 0.2;
    if (dot >= dotMin) return true;
  }

  if (forwardRadius > 0 && distanceSq <= forwardRadius * forwardRadius) {
    const dot = normalizedDot(dx, dz, priorityDirection);
    const dotMin = Number.isFinite(priorityContext?.forwardDotMin)
      ? priorityContext.forwardDotMin
      : 0.45;
    if (dot >= dotMin) return true;
  }

  const velocityDot = normalizedDot(dx, dz, priorityContext?.velocityDirection);
  const velocityDotMin = Number.isFinite(priorityContext?.velocityDotMin)
    ? priorityContext.velocityDotMin
    : 0.55;
  return velocityDot >= velocityDotMin && distanceSq <= Math.max(4, forwardRadius * forwardRadius);
}

export class ChunkPriorityOffsetCache {
  constructor({ directionBuckets = DEFAULT_DIRECTION_BUCKETS } = {}) {
    this.directionBuckets = Math.max(4, Math.floor(Number(directionBuckets) || DEFAULT_DIRECTION_BUCKETS));
    this.distanceOffsetsByRadius = new Map();
    this.priorityOffsetsByRadiusAndDirection = new Map();
    this.frameStats = createChunkPriorityStats();
  }

  resetFrameStats() {
    resetChunkPriorityStats(this.frameStats);
  }

  getFrameStats() {
    return { ...this.frameStats };
  }

  getDistanceOffsets(radius) {
    const chunkRadius = normalizeRadius(radius);
    const cached = this.distanceOffsetsByRadius.get(chunkRadius);
    if (cached) return cached;

    const offsets = [];
    for (let dz = -chunkRadius; dz <= chunkRadius; dz += 1) {
      for (let dx = -chunkRadius; dx <= chunkRadius; dx += 1) {
        offsets.push({
          dx,
          dz,
          distance: dx * dx + dz * dz,
        });
      }
    }
    const sortStart = currentTimeMs();
    offsets.sort((a, b) => a.distance - b.distance);
    this.frameStats.distanceSortItems += offsets.length;
    this.frameStats.distanceSortTimeMs += Math.max(0, currentTimeMs() - sortStart);
    this.distanceOffsetsByRadius.set(chunkRadius, offsets);
    return offsets;
  }

  getPriorityOffsets(radius, priorityDirection, priorityContext = null) {
    const offsets = this.getDistanceOffsets(radius);
    const bucket = directionBucket(priorityDirection, this.directionBuckets);
    if (bucket == null) return offsets;

    const contextKey = priorityContextCacheKey(priorityContext, this.directionBuckets);
    const key = `${normalizeRadius(radius)}:${bucket}:${contextKey}`;
    const cached = this.priorityOffsetsByRadiusAndDirection.get(key);
    if (cached) {
      this.frameStats.priorityCacheHits += 1;
      return cached;
    }

    const [directionX, directionZ] = directionForBucket(bucket, this.directionBuckets);
    const prioritized = offsets.slice();
    const sortStart = currentTimeMs();
    prioritized.sort((a, b) => (
      chunkPriority(a.dx, a.dz, [directionX, 0, directionZ], {
        distanceScale: 16,
        facingBias: 2,
        priorityContext,
      }) -
        chunkPriority(b.dx, b.dz, [directionX, 0, directionZ], {
          distanceScale: 16,
          facingBias: 2,
          priorityContext,
        }) ||
      a.distance - b.distance
    ));
    this.frameStats.prioritySortItems += prioritized.length;
    this.frameStats.prioritySortTimeMs += Math.max(0, currentTimeMs() - sortStart);
    this.frameStats.priorityCacheMisses += 1;
    if (this.priorityOffsetsByRadiusAndDirection.size > 256) {
      this.priorityOffsetsByRadiusAndDirection.clear();
    }
    this.priorityOffsetsByRadiusAndDirection.set(key, prioritized);
    return prioritized;
  }
}

function immediateFovPriorityAdjustment(dx, dz, priorityDirection = null, priorityContext = null) {
  if (!priorityContext) return 0;
  if (dx === 0 && dz === 0) return -3_000_000;

  const distanceSq = dx * dx + dz * dz;
  const dot = normalizedDot(dx, dz, priorityDirection);
  const velocityDot = normalizedDot(dx, dz, priorityContext.velocityDirection);
  const centerViewDx = normalizedOffset(priorityContext.centerViewDx);
  const centerViewDz = normalizedOffset(priorityContext.centerViewDz);
  let centerViewDistanceSq = null;
  if (centerViewDx != null && centerViewDz != null) {
    centerViewDistanceSq = offsetDistanceSq(dx, dz, centerViewDx, centerViewDz);
    const centerViewRadius = Math.max(0, Math.floor(Number(priorityContext.centerViewRadius) || 0));
    if (centerViewDistanceSq <= centerViewRadius * centerViewRadius) {
      return -2_500_000 +
        centerViewDistanceSq * 8 -
        Math.max(0, dot) * 100 -
        Math.max(0, velocityDot) * 50;
    }
  }

  const nearFrustumRadius = Math.max(0, Math.floor(Number(priorityContext.nearFrustumRadius) || 0));
  if (nearFrustumRadius > 0 && distanceSq <= nearFrustumRadius * nearFrustumRadius) {
    const dotMin = Number.isFinite(priorityContext.nearFrustumDotMin)
      ? priorityContext.nearFrustumDotMin
      : 0.2;
    if (dot >= dotMin) {
      return -2_000_000 +
        distanceSq * 8 -
        dot * 100 +
        viewCenterTieBreak(centerViewDistanceSq);
    }
  }

  const predictedDx = normalizedOffset(priorityContext.predictedDx);
  const predictedDz = normalizedOffset(priorityContext.predictedDz);
  if (predictedDx != null && predictedDz != null) {
    const predictedRadius = Math.max(0, Math.floor(Number(priorityContext.predictedRadius) || 0));
    const predictedDistanceSq = offsetDistanceSq(dx, dz, predictedDx, predictedDz);
    if (predictedDistanceSq <= predictedRadius * predictedRadius) {
      return -1_500_000 +
        predictedDistanceSq * 8 +
        distanceSq * 2 -
        Math.max(0, velocityDot) * 100 +
        viewCenterTieBreak(centerViewDistanceSq);
    }
  }

  const nearRadius = Math.max(0, Math.floor(Number(priorityContext.nearRadius) || 0));
  if (nearRadius > 0 && distanceSq <= nearRadius * nearRadius) {
    return -1_000_000 +
      distanceSq * 8 -
      Math.max(0, dot) * 50 -
      Math.max(0, velocityDot) * 50 +
      viewCenterTieBreak(centerViewDistanceSq);
  }

  const forwardRadius = Math.max(0, Math.floor(Number(priorityContext.forwardRadius) || 0));
  if (forwardRadius > 0 && distanceSq <= forwardRadius * forwardRadius) {
    const dotMin = Number.isFinite(priorityContext.forwardDotMin)
      ? priorityContext.forwardDotMin
      : 0.45;
    if (dot >= dotMin) {
      return -800_000 +
        distanceSq * 8 -
        dot * 100 +
        viewCenterTieBreak(centerViewDistanceSq);
    }
  }

  const velocityDotMin = Number.isFinite(priorityContext.velocityDotMin)
    ? priorityContext.velocityDotMin
    : 0.55;
  if (velocityDot >= velocityDotMin && distanceSq <= Math.max(4, forwardRadius * forwardRadius)) {
    return -400_000 +
      distanceSq * 8 -
      velocityDot * 100 +
      viewCenterTieBreak(centerViewDistanceSq);
  }

  return viewCenterTieBreak(centerViewDistanceSq);
}

function offsetDistanceSq(dx, dz, targetDx, targetDz) {
  const ox = dx - targetDx;
  const oz = dz - targetDz;
  return ox * ox + oz * oz;
}

function viewCenterTieBreak(centerViewDistanceSq) {
  return centerViewDistanceSq == null ? 0 : centerViewDistanceSq * 0.25;
}

function normalizedOffset(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.trunc(number);
}

function normalizedDot(dx, dz, direction = null) {
  const distance = Math.hypot(dx, dz);
  if (distance <= 0) return 0;
  const dirX = Number(direction?.[0]) || 0;
  const dirZ = Number(direction?.[2]) || 0;
  const dirLength = Math.hypot(dirX, dirZ);
  if (dirLength <= 0) return 0;
  return (dx * dirX + dz * dirZ) / (distance * dirLength);
}

function priorityContextCacheKey(priorityContext, directionBuckets) {
  if (!priorityContext) return "none";
  const velocityBucket = directionBucket(priorityContext.velocityDirection, directionBuckets);
  return [
    normalizedOffset(priorityContext.centerViewDx) ?? "x",
    normalizedOffset(priorityContext.centerViewDz) ?? "x",
    Math.max(0, Math.floor(Number(priorityContext.centerViewRadius) || 0)),
    normalizedOffset(priorityContext.predictedDx) ?? "x",
    normalizedOffset(priorityContext.predictedDz) ?? "x",
    Math.max(0, Math.floor(Number(priorityContext.predictedRadius) || 0)),
    Math.max(0, Math.floor(Number(priorityContext.nearRadius) || 0)),
    Math.max(0, Math.floor(Number(priorityContext.nearFrustumRadius) || 0)),
    Math.round((Number(priorityContext.nearFrustumDotMin) || 0) * 100),
    Math.max(0, Math.floor(Number(priorityContext.forwardRadius) || 0)),
    Math.round((Number(priorityContext.forwardDotMin) || 0) * 100),
    velocityBucket ?? "x",
    Math.round((Number(priorityContext.velocityDotMin) || 0) * 100),
  ].join(":");
}

function normalizeRadius(radius) {
  return Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
}

function directionBucket(priorityDirection, bucketCount) {
  const dirX = Number(priorityDirection?.[0]) || 0;
  const dirZ = Number(priorityDirection?.[2]) || 0;
  if (Math.hypot(dirX, dirZ) <= 0) return null;

  const angle = Math.atan2(dirZ, dirX);
  const normalized = angle < 0 ? angle + Math.PI * 2 : angle;
  return Math.round(normalized / (Math.PI * 2) * bucketCount) % bucketCount;
}

function directionForBucket(bucket, bucketCount) {
  const angle = (bucket / bucketCount) * Math.PI * 2;
  return [Math.cos(angle), Math.sin(angle)];
}

function createChunkPriorityStats() {
  return {
    distanceSortItems: 0,
    distanceSortTimeMs: 0,
    prioritySortItems: 0,
    prioritySortTimeMs: 0,
    priorityCacheHits: 0,
    priorityCacheMisses: 0,
  };
}

function resetChunkPriorityStats(stats) {
  stats.distanceSortItems = 0;
  stats.distanceSortTimeMs = 0;
  stats.prioritySortItems = 0;
  stats.prioritySortTimeMs = 0;
  stats.priorityCacheHits = 0;
  stats.priorityCacheMisses = 0;
}

function currentTimeMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}
