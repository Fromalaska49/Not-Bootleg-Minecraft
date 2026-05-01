import assert from "node:assert/strict";
import { GENERATION_WORKER_SCHEMA_VERSION } from "../src/core/workerMessages.js";
import { ChunkGenerationWorkerClient } from "../src/world/chunkGenerator.js";
import {
  CHUNK_WORK_LANE_PRELOAD,
  CHUNK_WORK_LANE_REQUIRED_VISIBLE,
  World,
  WORLDGEN_VERSION,
} from "../src/world/world.js";

class FakeWorker {
  constructor() {
    this.listeners = new Map();
    this.messages = [];
    FakeWorker.last = this;
  }

  addEventListener(type, callback) {
    this.listeners.set(type, callback);
  }

  postMessage(message) {
    this.messages.push(message);
  }

  emit(type, data) {
    this.listeners.get(type)?.(data);
  }

  terminate() {
    this.terminated = true;
  }
}

class ThrowingWorker extends FakeWorker {
  postMessage() {
    throw new Error("post failed");
  }
}

class PoolWorker extends FakeWorker {
  constructor() {
    super();
    PoolWorker.instances.push(this);
  }
}
PoolWorker.instances = [];

const world = new World(1122);
world.requestChunk(0, 0, 0);

const client = new ChunkGenerationWorkerClient({ WorkerClass: FakeWorker });
assert.equal(client.pump(world, 1), 1);
assert.equal(world.generationQueue.length, 0);
assert.equal(world.getChunkLifecycleStats().queues.generation, 0);
assert.equal(world.getChunkLifecycleStats().queues.generationInFlight, 1);
assert.equal(client.pendingCount, 1);
assert.equal(client.getStats(world).inFlight, 1);
assert.equal(client.getStats(world).workerCount, 1);
assert.equal(client.getStats(world).busyWorkers, 1);
assert.equal(client.getStats(world).inFlightRequiredVisible, 1);
assert.equal(client.getStats(world).inFlightPreload, 0);
assert.ok(client.getStats(world).clonedBytes > 0);
assert.equal(FakeWorker.last.messages[0].seed, 1122);
assert.equal(FakeWorker.last.messages[0].schemaVersion, GENERATION_WORKER_SCHEMA_VERSION);
assert.equal(FakeWorker.last.messages[0].worldgenVersion, WORLDGEN_VERSION);
assert.equal(FakeWorker.last.messages[0].terrainQuality, "balanced");

FakeWorker.last.emit("error", { message: "boom" });
assert.equal(client.available, false);
assert.equal(client.pendingCount, 0);
assert.equal(world.generationQueue.length, 1);
assert.equal(FakeWorker.last.terminated, true);
assert.equal(client.getStats(world).failures, 1);

const laneStatsWorld = new World(5566);
laneStatsWorld.requestChunk(0, 0, 0, { lane: CHUNK_WORK_LANE_PRELOAD });
laneStatsWorld.requestChunk(1, 0, 0, { lane: CHUNK_WORK_LANE_REQUIRED_VISIBLE });
const laneStatsClient = new ChunkGenerationWorkerClient({ WorkerClass: FakeWorker, maxWorkers: 2 });
assert.equal(laneStatsClient.getStats(laneStatsWorld).queuedRequiredVisible, 1);
assert.equal(laneStatsClient.getStats(laneStatsWorld).queuedPreload, 1);
assert.equal(laneStatsClient.pump(laneStatsWorld, 2), 2);
const postPumpLaneStats = laneStatsClient.getStats(laneStatsWorld);
assert.equal(postPumpLaneStats.inFlightRequiredVisible, 1);
assert.equal(postPumpLaneStats.inFlightPreload, 1);

const lanePriorityWorld = new World(5567);
lanePriorityWorld.requestChunk(0, 0, 0, { lane: CHUNK_WORK_LANE_PRELOAD });
lanePriorityWorld.requestChunk(1, 0, 1000, { lane: CHUNK_WORK_LANE_REQUIRED_VISIBLE });
const lanePriorityClient = new ChunkGenerationWorkerClient({ WorkerClass: FakeWorker, maxWorkers: 1 });
assert.equal(lanePriorityClient.pump(lanePriorityWorld, 1), 1);
assert.equal(FakeWorker.last.messages[0].cx, 1, "required-visible generation starts before older preload work");
assert.equal(lanePriorityClient.getStats(lanePriorityWorld).inFlightRequiredVisible, 1);
assert.equal(lanePriorityClient.getStats(lanePriorityWorld).queuedPreload, 1);

const promotedLaneWorld = new World(5568);
promotedLaneWorld.requestChunk(2, 0, 0, { lane: CHUNK_WORK_LANE_PRELOAD });
const promotedLaneClient = new ChunkGenerationWorkerClient({ WorkerClass: FakeWorker });
assert.equal(promotedLaneClient.pump(promotedLaneWorld, 1), 1);
const promotedLaneRequest = FakeWorker.last.messages[0];
promotedLaneWorld.promoteChunkWorkLane(2, 0, CHUNK_WORK_LANE_REQUIRED_VISIBLE);
const promotedGenerated = new World(promotedLaneWorld.seed).generateChunk(2, 0, { decorate: false });
const { data: promotedData } = promotedLaneWorld.serializeGeneratedChunk(promotedGenerated);
const promotedMessage = {
  type: "chunkGenerated",
  requestId: promotedLaneRequest.requestId,
  seed: promotedLaneRequest.seed,
  ...promotedData,
};
FakeWorker.last.emit("message", { data: promotedMessage });
assert.equal(promotedMessage.requestedLane, CHUNK_WORK_LANE_PRELOAD);
assert.equal(promotedMessage.currentLane, CHUNK_WORK_LANE_REQUIRED_VISIBLE);
assert.equal(promotedLaneWorld.getChunk(2, 0)?.workLane, CHUNK_WORK_LANE_REQUIRED_VISIBLE);

client.reset(new World(3344));
assert.equal(client.pendingCount, 0);
assert.equal(world.generationQueue.length, 1);

const staleWorld = new World(7788);
staleWorld.requestChunk(4, 0, 0);
const staleClient = new ChunkGenerationWorkerClient({ WorkerClass: FakeWorker });
assert.equal(staleClient.pump(staleWorld, 1), 1);
const staleRequest = FakeWorker.last.messages[0];
assert.equal(staleWorld.generationQueue.length, 0);
assert.equal(staleClient.pendingCount, 1);
staleWorld.pruneChunksAround([0, 64, 0], 0);
assert.equal(staleWorld.getChunkLifecycleStats().queues.generation, 0);
const generated = new World(staleWorld.seed).generateChunk(4, 0, { decorate: false });
const { data } = staleWorld.serializeGeneratedChunk(generated);
FakeWorker.last.emit("message", {
  data: {
    type: "chunkGenerated",
    requestId: staleRequest.requestId,
    seed: staleRequest.seed,
    ...data,
    workerCacheEntries: 1,
    workerCacheLimit: 4,
    workerCacheEvictions: 2,
  },
});
assert.equal(staleClient.pendingCount, 0);
assert.equal(staleWorld.getChunk(4, 0), null);
assert.equal(staleWorld.getChunkLifecycleStats().queues.decoration, 0);
assert.equal(staleClient.getStats(staleWorld).staleResults, 1);
assert.ok(staleClient.getStats(staleWorld).transferredBytes > 0);
assert.equal(
  staleClient.getStats(staleWorld).discardedStaleBytes,
  staleClient.getStats(staleWorld).returnedBytes,
);
assert.equal(
  staleClient.getStats(staleWorld).returnedBytes,
  staleClient.getStats(staleWorld).transferredBytes,
);
assert.ok(staleClient.getStats(staleWorld).clonedBytes < staleClient.getStats(staleWorld).transferredBytes);
assert.equal(staleClient.getStats(staleWorld).cacheEntries, 1);
assert.equal(staleClient.getStats(staleWorld).cacheEvictions, 2);
staleClient.reset(new World(7790));
assert.equal(staleClient.getStats().cacheEntries, 0);
assert.equal(staleClient.getStats().cacheEvictions, 3);
assert.equal(FakeWorker.last.messages.some((message) => message.type === "releaseGenerationCaches"), true);

PoolWorker.instances = [];
const poolWorld = new World(8899);
poolWorld.requestChunk(0, 0, 0);
poolWorld.requestChunk(1, 0, 1);
const poolClient = new ChunkGenerationWorkerClient({
  WorkerClass: PoolWorker,
  maxWorkers: 4,
  hardwareConcurrency: 2,
});
assert.equal(poolClient.getStats(poolWorld).workerCount, 2);
assert.equal(poolClient.getStats(poolWorld).maxWorkers, 2);
poolClient.workers[0].cacheEntries = 3;
poolClient.workers[1].cacheEntries = 2;
assert.equal(poolClient.getStats(poolWorld).cacheEntries, 3);
assert.equal(poolClient.getStats(poolWorld).cachePressure, 0.75);
poolClient.setWorkerCount(2, { cacheLimit: 1 });
assert.equal(poolClient.getStats(poolWorld).cacheEntries, 0);
assert.equal(poolClient.getStats(poolWorld).cacheLimit, 1);
assert.equal(poolClient.getStats(poolWorld).cachePressure, 0);
assert.equal(poolClient.getStats(poolWorld).cacheEvictions, 5);
assert.equal(PoolWorker.instances[0].messages.some((message) => message.type === "releaseGenerationCaches"), true);
assert.equal(PoolWorker.instances[1].messages.some((message) => message.type === "releaseGenerationCaches"), true);
assert.equal(poolClient.pump(poolWorld, 2), 2);
assert.equal(PoolWorker.instances[0].messages.filter((message) => message.type === "generateChunk").length, 1);
assert.equal(PoolWorker.instances[1].messages.filter((message) => message.type === "generateChunk").length, 1);
assert.equal(poolClient.getStats(poolWorld).busyWorkers, 2);
poolClient.setWorkerCount(1);
assert.equal(poolClient.getStats(poolWorld).workerCount, 1);
assert.equal(poolClient.getStats(poolWorld).maxWorkers, 1);
assert.equal(poolWorld.generationQueue.length, 1);
assert.equal(PoolWorker.instances.some((worker) => worker.terminated), true);
assert.equal(poolClient.getStats(poolWorld).shutdownReleases, 1);

const malformedWorld = new World(9900);
malformedWorld.requestChunk(2, 0, 0);
const malformedClient = new ChunkGenerationWorkerClient({ WorkerClass: FakeWorker });
assert.equal(malformedClient.pump(malformedWorld, 1), 1);
const malformedRequest = FakeWorker.last.messages[0];
FakeWorker.last.emit("message", {
  data: {
    type: "chunkGenerated",
    requestId: malformedRequest.requestId,
    seed: malformedRequest.seed,
    worldgenVersion: -1,
    cx: 2,
    cz: 0,
    biomes: new ArrayBuffer(0),
    sections: [],
  },
});
assert.equal(malformedClient.pendingCount, 0);
assert.equal(malformedWorld.getChunk(2, 0), null);
assert.equal(malformedWorld.generationQueue.length, 1);
assert.equal(malformedClient.getStats(malformedWorld).failures, 1);

const mismatchErrors = [];
const mismatchWorld = new World(9911);
mismatchWorld.requestChunk(2, 0, 0);
const mismatchClient = new ChunkGenerationWorkerClient({
  WorkerClass: FakeWorker,
  onError: (error) => mismatchErrors.push(error),
});
assert.equal(mismatchClient.pump(mismatchWorld, 1), 1);
const mismatchRequest = FakeWorker.last.messages[0];
const wrongGenerated = new World(mismatchWorld.seed).generateChunk(3, 0, { decorate: false });
const { data: wrongData } = mismatchWorld.serializeGeneratedChunk(wrongGenerated);
FakeWorker.last.emit("message", {
  data: {
    type: "chunkGenerated",
    requestId: mismatchRequest.requestId,
    seed: mismatchRequest.seed,
    ...wrongData,
  },
});
assert.equal(mismatchClient.pendingCount, 0);
assert.equal(mismatchWorld.getChunk(2, 0), null);
assert.equal(mismatchWorld.getChunk(3, 0), null);
assert.equal(mismatchWorld.generationQueue.length, 1);
assert.equal(mismatchErrors.length, 1);
assert.equal(mismatchClient.getStats(mismatchWorld).failures, 1);

const qualityMismatchErrors = [];
const qualityMismatchWorld = new World(9922, { terrainQuality: "low" });
qualityMismatchWorld.requestChunk(0, 0, 0);
const qualityMismatchClient = new ChunkGenerationWorkerClient({
  WorkerClass: FakeWorker,
  onError: (error) => qualityMismatchErrors.push(error),
});
assert.equal(qualityMismatchClient.pump(qualityMismatchWorld, 1), 1);
const qualityMismatchRequest = FakeWorker.last.messages[0];
const balancedSource = new World(qualityMismatchWorld.seed);
const balancedGenerated = balancedSource.generateChunk(0, 0, { decorate: false });
const { data: balancedData } = balancedSource.serializeGeneratedChunk(balancedGenerated);
FakeWorker.last.emit("message", {
  data: {
    type: "chunkGenerated",
    requestId: qualityMismatchRequest.requestId,
    seed: qualityMismatchRequest.seed,
    ...balancedData,
  },
});
assert.equal(qualityMismatchClient.pendingCount, 0);
assert.equal(qualityMismatchWorld.getChunk(0, 0), null);
assert.equal(qualityMismatchWorld.generationQueue.length, 1);
assert.equal(qualityMismatchErrors.length, 1);
assert.equal(qualityMismatchClient.getStats(qualityMismatchWorld).failures, 1);

const disposeWorld = new World(5566);
disposeWorld.requestChunk(1, 0, 0);
const disposeClient = new ChunkGenerationWorkerClient({ WorkerClass: FakeWorker });
disposeClient.pump(disposeWorld, 1);
assert.equal(disposeWorld.generationQueue.length, 0);
disposeClient.dispose();
assert.equal(disposeWorld.generationQueue.length, 1);
assert.equal(FakeWorker.last.terminated, true);
assert.equal(disposeClient.getStats(disposeWorld).shutdownReleases, 1);

const throwingErrors = [];
const throwingWorld = new World(6677);
throwingWorld.requestChunk(2, 0, 0);
const throwingClient = new ChunkGenerationWorkerClient({
  WorkerClass: ThrowingWorker,
  onError: (error) => throwingErrors.push(error),
});
assert.equal(throwingClient.pump(throwingWorld, 1), 0);
assert.equal(throwingClient.available, false);
assert.equal(throwingClient.pendingCount, 0);
assert.equal(throwingWorld.generationQueue.length, 1);
assert.equal(ThrowingWorker.last.terminated, true);
assert.equal(throwingErrors.length, 1);
assert.equal(throwingClient.getStats(throwingWorld).failures, 1);

const fallbackWorld = new World(7789);
fallbackWorld.requestChunk(0, 0, 0);
fallbackWorld.requestChunk(1, 0, 1);
const fallbackClient = new ChunkGenerationWorkerClient({ WorkerClass: null });
assert.equal(fallbackClient.pump(fallbackWorld, 1), 0);
assert.equal(fallbackClient.getStats(fallbackWorld).fallbackRuns, 0);
assert.equal(fallbackClient.getStats(fallbackWorld).unavailableAttempts, 1);
assert.equal(fallbackWorld.generationQueue.length, 2);

const optionFallbackWorld = new World(7790);
optionFallbackWorld.requestChunk(0, 0, 0);
const optionFallbackClient = new ChunkGenerationWorkerClient({ WorkerClass: null });
assert.equal(optionFallbackClient.pump(optionFallbackWorld, 1, { allowSynchronousFallback: true }), 1);
assert.equal(optionFallbackClient.getStats(optionFallbackWorld).fallbackRuns, 1);
assert.equal(optionFallbackWorld.generationQueue.length, 0);

const synchronousFallbackClient = new ChunkGenerationWorkerClient({
  WorkerClass: null,
  allowSynchronousFallback: true,
});
assert.equal(synchronousFallbackClient.pump(fallbackWorld, 1), 1);
assert.equal(synchronousFallbackClient.getStats(fallbackWorld).fallbackRuns, 1);
assert.equal(fallbackWorld.generationQueue.length, 1);
assert.equal(synchronousFallbackClient.pump(fallbackWorld, 1), 1);
assert.equal(synchronousFallbackClient.getStats(fallbackWorld).fallbackRuns, 2);
assert.equal(fallbackWorld.generationQueue.length, 0);

console.log("chunk generator client tests ok");
