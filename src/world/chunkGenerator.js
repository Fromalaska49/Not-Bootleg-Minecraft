import {
  CHUNK_WORK_LANE_PRELOAD,
  CHUNK_WORK_LANE_REQUIRED_VISIBLE,
  normalizeTerrainQuality,
  WORLDGEN_VERSION,
} from "./world.js";
import { generationArtifactsPayloadBytes } from "./generationArtifacts.js";
import {
  GENERATION_WORKER_SCHEMA_VERSION,
} from "../core/workerMessages.js";

export class ChunkGenerationWorkerClient {
  constructor({
    WorkerClass = globalThis.Worker,
    workerUrl = new URL("./chunkGenerationWorker.js", import.meta.url),
    onError = null,
    maxWorkers = 1,
    hardwareConcurrency = defaultHardwareConcurrency(),
    cacheLimit = 4,
    allowSynchronousFallback = false,
  } = {}) {
    this.WorkerClass = WorkerClass;
    this.workerUrl = workerUrl;
    this.available = false;
    this.worker = null;
    this.workers = [];
    this.freeWorkers = [];
    this.world = null;
    this.inFlight = new Map();
    this.nextRequestId = 1;
    this.nextWorkerId = 1;
    this.onError = onError;
    this.hardwareConcurrency = normalizeHardwareConcurrency(hardwareConcurrency);
    this.maxWorkers = normalizeWorkerCount(maxWorkers, this.hardwareConcurrency);
    this.cacheLimit = normalizeCacheLimit(cacheLimit);
    this.allowSynchronousFallback = allowSynchronousFallback === true;
    this.stats = {
      queued: 0,
      queuedRequiredVisible: 0,
      queuedPreload: 0,
      inFlight: 0,
      inFlightRequiredVisible: 0,
      inFlightPreload: 0,
      workerCount: 0,
      busyWorkers: 0,
      maxWorkers: this.maxWorkers,
      hardwareConcurrency: this.hardwareConcurrency,
      staleResults: 0,
      failures: 0,
      unavailableAttempts: 0,
      fallbackRuns: 0,
      mainThreadTimeMs: 0,
      workerExecutionTimeMs: 0,
      largestWorkerExecutionTimeMs: 0,
      transferredBytes: 0,
      returnedBytes: 0,
      clonedBytes: 0,
      discardedStaleBytes: 0,
      cacheEntries: 0,
      cacheLimit: this.cacheLimit,
      cachePressure: 0,
      cacheEvictions: 0,
      shutdownReleases: 0,
    };

    this.setWorkerCount(this.maxWorkers);
  }

  setWorkerCount(maxWorkers, { cacheLimit = this.cacheLimit } = {}) {
    const previousCacheLimit = this.cacheLimit;
    this.maxWorkers = normalizeWorkerCount(maxWorkers, this.hardwareConcurrency);
    this.cacheLimit = normalizeCacheLimit(cacheLimit);
    this.stats.maxWorkers = this.maxWorkers;
    this.stats.cacheLimit = this.cacheLimit;
    for (const entry of this.workers) {
      entry.cacheLimit = this.cacheLimit;
    }

    while (this.workers.length > this.maxWorkers) {
      const entry = this.workerForRemoval();
      if (!entry) break;
      this.removeWorker(entry, { requeue: true });
    }

    while (this.workers.length < this.maxWorkers) {
      if (!this.spawnWorker()) break;
    }

    if (this.cacheLimit < previousCacheLimit) {
      this.releaseWorkerCaches();
    }

    this.updateWorkerAvailability();
    this.updateQueueStats(this.world);
  }

  reset(world) {
    this.requeueInFlight();
    if (this.world && this.world !== world) this.releaseWorkerCaches();
    this.world = world;
    this.inFlight.clear();
    this.updateQueueStats(world);
  }

  dispose() {
    this.requeueInFlight();
    this.inFlight.clear();
    this.freeWorkers.length = 0;
    for (const entry of this.workers.splice(0)) {
      this.noteWorkerShutdownRelease(entry);
      entry.worker?.terminate?.();
    }
    this.updateWorkerAvailability();
    this.updateQueueStats(this.world);
  }

  pump(world, maxStarts = Infinity, {
    canCreateChunk = null,
    allowSynchronousFallback = this.allowSynchronousFallback,
  } = {}) {
    const startLimit = normalizeWorkLimit(maxStarts);
    if (startLimit <= 0) {
      this.updateQueueStats(world);
      return 0;
    }

    if (!this.available || this.workers.length === 0) {
      this.stats.unavailableAttempts += 1;
      if (allowSynchronousFallback !== true) {
        this.stats.mainThreadTimeMs = 0;
        this.updateQueueStats(world);
        return 0;
      }

      const startedAt = currentTimeMs();
      const processed = world.processGenerationQueue(startLimit, { canCreateChunk });
      this.stats.mainThreadTimeMs = currentTimeMs() - startedAt;
      this.stats.fallbackRuns += processed;
      this.updateQueueStats(world);
      return processed;
    }
    this.stats.mainThreadTimeMs = 0;

    if (this.world !== world) this.reset(world);

    const freeWorkers = this.freeWorkers;
    freeWorkers.length = 0;
    for (let index = 0; index < this.workers.length; index += 1) {
      const entry = this.workers[index];
      if (!this.isWorkerBusy(entry)) freeWorkers.push(entry);
    }
    const availableSlots = Math.min(startLimit, freeWorkers.length);
    if (availableSlots <= 0) {
      this.updateQueueStats(world);
      return 0;
    }

    const requests = world.takeGenerationRequests(availableSlots, { canCreateChunk });
    let started = 0;
    for (const request of requests) {
      const entry = freeWorkers[started];
      if (!entry) {
        world.requeueGenerationRequest(request.key);
        break;
      }
      const requestId = this.nextRequestId;
      this.nextRequestId += 1;
      const inFlightRequest = {
        key: request.key,
        cx: request.cx,
        cz: request.cz,
        lane: normalizeChunkWorkLane(request.lane),
        seed: world.seed,
        terrainQuality: world.terrainQuality,
        world,
        workerEntry: entry,
      };
      this.inFlight.set(requestId, inFlightRequest);
      const message = {
        type: "generateChunk",
        schemaVersion: GENERATION_WORKER_SCHEMA_VERSION,
        requestId,
        seed: world.seed,
        cx: request.cx,
        cz: request.cz,
        terrainQuality: world.terrainQuality,
        worldgenVersion: WORLDGEN_VERSION,
        cacheLimit: this.cacheLimit,
      };
      try {
        // Schema: WORKER_MESSAGE_SCHEMAS.generationRequest.
        // Ownership: scalar request data is cloned; there are no large buffers.
        entry.worker.postMessage(message);
        this.stats.clonedBytes += estimateClonedMessageBytes(message);
        started += 1;
      } catch (error) {
        this.stats.failures += 1;
        this.inFlight.delete(requestId);
        world.requeueGenerationRequest(request.key);
        this.removeWorker(entry, { requeue: true });
        this.onError?.(error);
        break;
      }
    }

    this.updateQueueStats(world);
    return started;
  }

  handleMessage(message) {
    if (message?.type === "chunkGenerationError") {
      this.recordWorkerExecution(message.workerExecutionTimeMs);
      const messageBytes = estimateClonedMessageBytes(message);
      this.stats.returnedBytes += messageBytes;
      this.stats.clonedBytes += messageBytes;
      this.stats.failures += 1;
      const request = this.inFlight.get(message.requestId);
      this.updateCacheStats(message, request?.workerEntry);
      this.inFlight.delete(message.requestId);
      this.onError?.(new Error(message.error || "Chunk generation worker failed"));
      if (request?.world && request.key) request.world.requeueGenerationRequest(request.key);
      this.updateQueueStats(request?.world ?? this.world);
      return;
    }

    if (message?.type !== "chunkGenerated") return;

    this.recordWorkerExecution(message.workerExecutionTimeMs);
    const payloadBytes = generatedChunkPayloadBytes(message);
    this.stats.returnedBytes += payloadBytes;
    this.stats.transferredBytes += payloadBytes;
    this.stats.clonedBytes += estimateClonedMessageBytes(message, generatedChunkPayloadBuffers(message));

    const request = this.inFlight.get(message.requestId);
    this.updateCacheStats(message, request?.workerEntry);
    this.inFlight.delete(message.requestId);
    const messageTerrainQuality = normalizeTerrainQuality(message.terrainQuality);
    if (
      !request ||
      request.world !== this.world ||
      request.seed !== message.seed
    ) {
      this.stats.staleResults += 1;
      this.stats.discardedStaleBytes += payloadBytes;
      this.updateQueueStats(request?.world ?? this.world);
      return;
    }

    if (message.schemaVersion !== GENERATION_WORKER_SCHEMA_VERSION) {
      this.stats.failures += 1;
      request.world.requeueGenerationRequest(request.key);
      this.onError?.(new Error("Chunk generation worker returned mismatched message schema"));
      this.updateQueueStats(request.world);
      return;
    }

    if (request.terrainQuality !== messageTerrainQuality) {
      this.stats.failures += 1;
      request.world.requeueGenerationRequest(request.key);
      this.onError?.(new Error("Chunk generation worker returned mismatched terrain quality"));
      this.updateQueueStats(request.world);
      return;
    }

    if (request.cx !== message.cx || request.cz !== message.cz) {
      this.stats.failures += 1;
      request.world.requeueGenerationRequest(request.key);
      this.onError?.(new Error("Chunk generation worker returned mismatched chunk coordinates"));
      this.updateQueueStats(request.world);
      return;
    }

    message.lane = request.lane;
    message.requestedLane = request.lane;
    message.currentLane = request.world.queuedGenerationChunks.get(request.key)?.lane ?? request.lane;
    if (!request.world.acceptGeneratedChunkData(message)) {
      this.stats.staleResults += 1;
      this.stats.discardedStaleBytes += payloadBytes;
      request.world.requeueGenerationRequest(request.key);
    }
    this.updateQueueStats(request.world);
  }

  get pendingCount() {
    return this.inFlight.size;
  }

  recordWorkerExecution(elapsedMs) {
    const elapsed = Math.max(0, Number(elapsedMs) || 0);
    this.stats.workerExecutionTimeMs = elapsed;
    this.stats.largestWorkerExecutionTimeMs = Math.max(this.stats.largestWorkerExecutionTimeMs, elapsed);
  }

  getStats(world = this.world) {
    this.updateQueueStats(world);
    return { ...this.stats };
  }

  updateQueueStats(world = this.world) {
    this.stats.queued = world?.generationQueue?.length ?? 0;
    this.stats.inFlight = this.inFlight.size;
    this.stats.queuedRequiredVisible = countQueuedGenerationLane(world, CHUNK_WORK_LANE_REQUIRED_VISIBLE);
    this.stats.queuedPreload = countQueuedGenerationLane(world, CHUNK_WORK_LANE_PRELOAD);
    this.stats.inFlightRequiredVisible = countInFlightGenerationLane(this.inFlight, CHUNK_WORK_LANE_REQUIRED_VISIBLE);
    this.stats.inFlightPreload = countInFlightGenerationLane(this.inFlight, CHUNK_WORK_LANE_PRELOAD);
    this.stats.workerCount = this.workers.length;
    let busyWorkers = 0;
    let cacheEntries = 0;
    for (let index = 0; index < this.workers.length; index += 1) {
      const entry = this.workers[index];
      if (this.isWorkerBusy(entry)) busyWorkers += 1;
      cacheEntries = Math.max(cacheEntries, entry.cacheEntries ?? 0);
    }
    this.stats.busyWorkers = busyWorkers;
    this.stats.maxWorkers = this.maxWorkers;
    this.stats.hardwareConcurrency = this.hardwareConcurrency;
    this.stats.cacheLimit = this.cacheLimit;
    this.stats.cacheEntries = cacheEntries;
    this.stats.cachePressure = this.stats.cacheLimit > 0
      ? this.stats.cacheEntries / this.stats.cacheLimit
      : 0;
  }

  requeueInFlight() {
    for (const request of this.inFlight.values()) {
      request.world?.requeueGenerationRequest?.(request.key);
    }
  }

  requeueInFlightForWorker(entry) {
    for (const [requestId, request] of this.inFlight.entries()) {
      if (request.workerEntry !== entry) continue;
      request.world?.requeueGenerationRequest?.(request.key);
      this.inFlight.delete(requestId);
    }
  }

  spawnWorker() {
    if (!this.WorkerClass) return false;

    const entry = {
      id: this.nextWorkerId,
      worker: null,
      cacheEntries: 0,
      cacheLimit: this.cacheLimit,
      cacheEvictions: 0,
    };
    this.nextWorkerId += 1;

    try {
      entry.worker = new this.WorkerClass(this.workerUrl, { type: "module" });
      entry.worker.addEventListener("message", (event) => this.handleMessage(event.data));
      entry.worker.addEventListener("error", (event) => {
        this.stats.failures += 1;
        this.removeWorker(entry, { requeue: true });
        this.onError?.(event.error || event.message || event);
      });
      this.workers.push(entry);
      this.updateWorkerAvailability();
      return true;
    } catch (error) {
      this.stats.failures += 1;
      this.onError?.(error);
      return false;
    }
  }

  removeWorker(entry, { requeue = false } = {}) {
    if (requeue) this.requeueInFlightForWorker(entry);
    const index = this.workers.indexOf(entry);
    if (index >= 0) this.workers.splice(index, 1);
    const freeIndex = this.freeWorkers.indexOf(entry);
    if (freeIndex >= 0) this.freeWorkers.splice(freeIndex, 1);
    this.noteWorkerShutdownRelease(entry);
    entry.worker?.terminate?.();
    this.updateWorkerAvailability();
    this.updateQueueStats(this.world);
  }

  workerForRemoval() {
    for (let index = this.workers.length - 1; index >= 0; index -= 1) {
      const entry = this.workers[index];
      if (!this.isWorkerBusy(entry)) return entry;
    }
    return this.workers[this.workers.length - 1] ?? null;
  }

  isWorkerBusy(entry) {
    for (const request of this.inFlight.values()) {
      if (request.workerEntry === entry) return true;
    }
    return false;
  }

  updateWorkerAvailability() {
    this.worker = this.workers[0]?.worker ?? null;
    this.available = this.workers.length > 0;
  }

  releaseWorkerCaches() {
    for (const entry of this.workers) {
      const releasedEntries = entry.cacheEntries ?? 0;
      if (releasedEntries > 0) this.stats.cacheEvictions += releasedEntries;
      entry.cacheEntries = 0;
      entry.cacheEvictions = (entry.cacheEvictions ?? 0) + releasedEntries;
      entry.worker?.postMessage?.({ type: "releaseGenerationCaches" });
    }
    this.stats.cacheEntries = 0;
    this.stats.cachePressure = 0;
  }

  noteWorkerShutdownRelease(entry) {
    if (!entry || entry.shutdownReleased) return;
    entry.shutdownReleased = true;
    entry.cacheEntries = 0;
    this.stats.shutdownReleases += 1;
  }

  updateCacheStats(message, entry = null) {
    const target = entry || null;
    if (Number.isInteger(message?.workerCacheEntries)) {
      if (target) {
        target.cacheEntries = Math.max(0, message.workerCacheEntries);
      } else {
        this.stats.cacheEntries = Math.max(0, message.workerCacheEntries);
      }
    }
    if (Number.isInteger(message?.workerCacheLimit)) {
      if (target) {
        target.cacheLimit = Math.max(0, message.workerCacheLimit);
      }
      this.stats.cacheLimit = Math.max(0, message.workerCacheLimit);
    }
    if (Number.isInteger(message?.workerCacheEvictions)) {
      const evictions = Math.max(0, message.workerCacheEvictions);
      if (target) {
        const previous = target.cacheEvictions ?? 0;
        this.stats.cacheEvictions += Math.max(0, evictions - previous);
        target.cacheEvictions = evictions;
      } else {
        this.stats.cacheEvictions = Math.max(this.stats.cacheEvictions, evictions);
      }
    }
  }
}

function generatedChunkPayloadBytes(message) {
  let bytes = byteLength(message?.biomes);
  bytes += byteLength(message?.terrainDensity?.samples);
  bytes += byteLength(message?.terrainDensity?.heightmap);
  bytes += generationArtifactsPayloadBytes(message?.generationArtifacts);
  for (const section of message?.sections || []) {
    bytes += byteLength(section.blocks);
    bytes += byteLength(section.metadata);
    bytes += byteLength(section.skyLight);
    bytes += byteLength(section.blockLight);
  }
  return bytes;
}

function generatedChunkPayloadBuffers(message) {
  const buffers = [];
  const add = (buffer) => {
    if (buffer) buffers.push(buffer);
  };
  add(message?.biomes);
  add(message?.terrainDensity?.samples);
  add(message?.terrainDensity?.heightmap);
  const artifacts = message?.generationArtifacts;
  add(artifacts?.preliminaryHeightmap);
  add(artifacts?.finalHeightmap);
  add(artifacts?.biomeMap);
  add(artifacts?.surfaceMap);
  add(artifacts?.caveMask);
  add(artifacts?.ravineMask);
  add(artifacts?.oreCandidates);
  add(artifacts?.decorationCandidates);
  add(artifacts?.structureCandidates);
  add(artifacts?.lightSourceCandidates);
  for (const section of message?.sections || []) {
    add(section.blocks);
    add(section.metadata);
    add(section.skyLight);
    add(section.blockLight);
  }
  return buffers;
}

function byteLength(value) {
  if (!value) return 0;
  if (typeof value.byteLength === "number") return value.byteLength;
  if (value.buffer && typeof value.buffer.byteLength === "number") return value.buffer.byteLength;
  return 0;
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

function currentTimeMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function normalizeChunkWorkLane(lane) {
  return lane === CHUNK_WORK_LANE_PRELOAD
    ? CHUNK_WORK_LANE_PRELOAD
    : CHUNK_WORK_LANE_REQUIRED_VISIBLE;
}

function countQueuedGenerationLane(world, lane) {
  const normalizedLane = normalizeChunkWorkLane(lane);
  let count = 0;
  for (const request of world?.generationQueue ?? []) {
    if (normalizeChunkWorkLane(request?.lane) === normalizedLane) count += 1;
  }
  return count;
}

function countInFlightGenerationLane(inFlight, lane) {
  const normalizedLane = normalizeChunkWorkLane(lane);
  let count = 0;
  for (const request of inFlight?.values?.() ?? []) {
    if (normalizeChunkWorkLane(request?.lane) === normalizedLane) count += 1;
  }
  return count;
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

function normalizeWorkLimit(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return Infinity;
  return Math.max(0, Math.floor(number));
}

function normalizeCacheLimit(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 4;
  return Math.max(0, Math.floor(number));
}
