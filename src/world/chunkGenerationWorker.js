import { normalizeTerrainQuality, World, WORLDGEN_VERSION } from "./world.js";
import { GENERATION_WORKER_SCHEMA_VERSION } from "../core/workerMessages.js";

const worldsByVersionAndSeed = new Map();
const DEFAULT_MAX_CACHED_WORLDS = 4;
let maxCachedWorlds = DEFAULT_MAX_CACHED_WORLDS;
let workerCacheEvictions = 0;

const workerScope = globalThis.self;

if (workerScope?.addEventListener) {
  workerScope.addEventListener("message", (event) => {
    const message = event.data;
    if (message?.type === "releaseGenerationCaches") {
      releaseWorldCache();
      return;
    }
    if (message?.type !== "generateChunk") return;
    const startedAt = currentTimeMs();

    const {
      requestId,
      schemaVersion,
      seed,
      cx,
      cz,
      worldgenVersion,
      terrainQuality,
      cacheLimit,
    } = message;

    maxCachedWorlds = normalizeCacheLimit(cacheLimit);

    if (schemaVersion !== GENERATION_WORKER_SCHEMA_VERSION || worldgenVersion !== WORLDGEN_VERSION) {
      workerScope.postMessage({
        type: "chunkGenerationError",
        schemaVersion: GENERATION_WORKER_SCHEMA_VERSION,
        requestId,
        seed,
        cx,
        cz,
        worldgenVersion,
        terrainQuality,
        workerCacheEntries: worldsByVersionAndSeed.size,
        workerCacheLimit: maxCachedWorlds,
        workerCacheEvictions,
        workerExecutionTimeMs: Math.max(0, currentTimeMs() - startedAt),
        error: schemaVersion !== GENERATION_WORKER_SCHEMA_VERSION
          ? "Unsupported generation worker message schema"
          : "Unsupported worldgen version",
      });
      return;
    }

    try {
      const world = worldForSeed(seed, worldgenVersion, terrainQuality);

      const chunk = world.generateChunk(cx, cz, { decorate: false });
      const { data, transferables } = world.serializeGeneratedChunk(chunk);
      // Schema: WORKER_MESSAGE_SCHEMAS.generationResult.
      // Ownership: generated chunk buffers are worker-owned snapshots until this
      // post transfers ownership to the main thread; no live worker chunk storage
      // is read after postMessage detaches these buffers.
      workerScope.postMessage({
        type: "chunkGenerated",
        schemaVersion: GENERATION_WORKER_SCHEMA_VERSION,
        requestId,
        seed,
        ...data,
        workerCacheEntries: worldsByVersionAndSeed.size,
        workerCacheLimit: maxCachedWorlds,
        workerCacheEvictions,
        workerExecutionTimeMs: Math.max(0, currentTimeMs() - startedAt),
      }, transferables);
    } catch (error) {
      workerScope.postMessage({
        type: "chunkGenerationError",
        schemaVersion: GENERATION_WORKER_SCHEMA_VERSION,
        requestId,
        seed,
        cx,
        cz,
        worldgenVersion,
        workerCacheEntries: worldsByVersionAndSeed.size,
        workerCacheLimit: maxCachedWorlds,
        workerCacheEvictions,
        workerExecutionTimeMs: Math.max(0, currentTimeMs() - startedAt),
        error: error?.message || String(error),
      });
    }
  });
}

function currentTimeMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function worldForSeed(seed, worldgenVersion, terrainQuality) {
  const normalizedTerrainQuality = normalizeTerrainQuality(terrainQuality);
  const key = `${worldgenVersion}:${normalizedTerrainQuality}:${seed}`;
  const existing = worldsByVersionAndSeed.get(key);
  if (existing) {
    worldsByVersionAndSeed.delete(key);
    worldsByVersionAndSeed.set(key, existing);
    trimWorldCache();
    return existing;
  }

  const world = new World(seed, { terrainQuality: normalizedTerrainQuality });
  worldsByVersionAndSeed.set(key, world);
  trimWorldCache();
  return world;
}

function trimWorldCache() {
  while (worldsByVersionAndSeed.size > maxCachedWorlds) {
    worldsByVersionAndSeed.delete(worldsByVersionAndSeed.keys().next().value);
    workerCacheEvictions += 1;
  }
}

function releaseWorldCache() {
  workerCacheEvictions += worldsByVersionAndSeed.size;
  worldsByVersionAndSeed.clear();
}

function normalizeCacheLimit(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_MAX_CACHED_WORLDS;
  return Math.max(0, Math.floor(number));
}
