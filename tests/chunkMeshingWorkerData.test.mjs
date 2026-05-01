import assert from "node:assert/strict";
import { CHUNK_SIZE, WORLD_HEIGHT } from "../src/core/config.js";
import {
  MESH_WORKER_SCHEMA_VERSION,
  WORKER_MESSAGE_OWNERSHIP,
  WORKER_MESSAGE_SCHEMAS,
} from "../src/core/workerMessages.js";
import { meshChunkMessage } from "../src/render/chunkMeshingWorker.js";
import {
  Renderer,
  buildChunkMesh,
  canMeshChunk,
  createChunkMeshJob,
  getMeshSectionYs,
  shouldMeshChunkForVisibleSections,
} from "../src/render/renderer.js";
import { BlockId } from "../src/world/blocks.js";
import { Chunk, ChunkLifecycleState, SectionDirtyFlag, SectionDirtyReason } from "../src/world/chunk.js";
import { isChunkTerrainDrawable } from "../src/world/terrainDrawable.js";
import { World } from "../src/world/world.js";

class PoolMeshWorker {
  constructor() {
    this.listeners = new Map();
    this.messages = [];
    PoolMeshWorker.instances.push(this);
  }

  addEventListener(type, callback) {
    this.listeners.set(type, callback);
  }

  postMessage(message, transferables) {
    this.messages.push({ message, transferables });
  }

  terminate() {
    this.terminated = true;
  }
}
PoolMeshWorker.instances = [];

const world = new World(9090);
const chunk = world.ensureChunk(0, 0);
world.ensureChunk(-1, 0).setLocal(CHUNK_SIZE - 1, 10, 0, BlockId.GLASS);
world.ensureChunk(1, 0).setLocal(0, 11, 0, BlockId.COBBLESTONE);
world.ensureChunk(0, -1).setLocal(0, 12, CHUNK_SIZE - 1, BlockId.OAK_LOG);
world.ensureChunk(0, 1).setLocal(0, 13, 0, BlockId.OAK_LEAVES);
world.getChunk(-1, 0).setSkyLightLocal(CHUNK_SIZE - 1, 10, 0, 12);
world.getChunk(1, 0).setBlockLightLocal(0, 11, 0, 7);
world.getChunk(0, -1).setSkyLightLocal(0, 12, CHUNK_SIZE - 1, 6);
world.getChunk(0, 1).setBlockLightLocal(0, 13, 0, 4);

const nonSmoothJob = createChunkMeshJob(world, chunk, 123, {
  fancyLeaves: false,
  smoothLighting: false,
});
const { message, transferables } = nonSmoothJob;

assert.equal(message.type, "meshChunk");
assert.equal(message.jobId, 123);
assert.equal(message.cx, 0);
assert.equal(message.cz, 0);
assert.equal(message.meshVersion, chunk.meshVersion);
assert.equal(message.schemaVersion, MESH_WORKER_SCHEMA_VERSION);
assert.equal(message.snapshotVersion, MESH_WORKER_SCHEMA_VERSION);
assert.ok(WORKER_MESSAGE_SCHEMAS.meshError.includes("error"));
assert.match(WORKER_MESSAGE_OWNERSHIP.meshRequest, /live chunk storage is never detached/);
assert.deepEqual(message.options, {
  fancyLeaves: false,
  smoothLighting: false,
});
assert.ok(message.sections.length > 0);
assert.ok(transferables.includes(message.sections[0].blocks));
assert.ok(transferables.includes(message.sections[0].metadata));
assert.equal(message.sections[0].skyLight, undefined);
assert.equal(message.sections[0].blockLight, undefined);
assert.equal(message.boundaryLights, null);
const nonSmoothPayloadBytes = meshJobPayloadByteLength(message);
assert.equal(nonSmoothPayloadBytes, transferablesByteLength(transferables));
assert.equal(nonSmoothPayloadBytes, messageSnapshotByteLength(message));
assert.equal(nonSmoothPayloadBytes, nonSmoothJob.copiedBytes);
assert.equal(transferablesByteLength(transferables), nonSmoothPayloadBytes);
assert.equal(boundaryValue(message, "west", 10, 0), BlockId.GLASS);
assert.equal(boundaryValue(message, "east", 11, 0), BlockId.COBBLESTONE);
assert.equal(boundaryValue(message, "north", 12, 0), BlockId.OAK_LOG);
assert.equal(boundaryValue(message, "south", 13, 0), BlockId.OAK_LEAVES);
assert.ok(new Uint8Array(message.boundaries.west).length < WORLD_HEIGHT * CHUNK_SIZE);
const nonSmoothResult = meshChunkMessage(message).message;
assert.equal(nonSmoothResult.schemaVersion, message.schemaVersion);
assert.equal(nonSmoothResult.snapshotVersion, message.snapshotVersion);
assert.equal(nonSmoothResult.workerCacheEntries, 0);
assert.equal(nonSmoothResult.workerCacheLimit, 0);
assert.equal(nonSmoothResult.workerCacheEvictions, 0);
const nonSmoothOpaque = new Float32Array(nonSmoothResult.sections[0].opaque);
assert.equal(maxVertexField(nonSmoothOpaque, 7), 15);
assert.equal(maxVertexField(nonSmoothOpaque, 8), 0);

const boundaryStatusWorld = new World(91337);
const boundaryStatusChunk = boundaryStatusWorld.ensureChunk(0, 0);
boundaryStatusChunk.setLocal(15, 250, 1, BlockId.STONE);
const boundaryStatusEast = boundaryStatusWorld.ensureChunk(1, 0);
boundaryStatusEast.setLocal(0, 250, 1, BlockId.STONE);
let boundaryStatusJob = createChunkMeshJob(boundaryStatusWorld, boundaryStatusChunk, 1232, {
  smoothLighting: false,
});
assert.equal(boundaryValue(boundaryStatusJob.message, "east", 250, 1), BlockId.STONE);
boundaryStatusEast.setLifecycleState(ChunkLifecycleState.UNLOADING);
boundaryStatusJob = createChunkMeshJob(boundaryStatusWorld, boundaryStatusChunk, 1233, {
  smoothLighting: false,
});
assert.equal(boundaryValue(boundaryStatusJob.message, "east", 250, 1), BlockId.AIR);

const smoothJob = createChunkMeshJob(world, chunk, 1231, {
  fancyLeaves: false,
  smoothLighting: true,
});
assert.ok(smoothJob.transferables.includes(smoothJob.message.sections[0].skyLight));
assert.ok(smoothJob.transferables.includes(smoothJob.message.sections[0].blockLight));
assert.ok(smoothJob.transferables.includes(smoothJob.message.boundaryLights.skyWest));
assert.ok(smoothJob.transferables.includes(smoothJob.message.boundaryLights.blockEast));
assert.equal(boundaryLightValue(smoothJob.message, "skyWest", 10, 0), 12);
assert.equal(boundaryLightValue(smoothJob.message, "blockEast", 11, 0), 7);
assert.equal(boundaryLightValue(smoothJob.message, "skyNorth", 12, 0), 6);
assert.equal(boundaryLightValue(smoothJob.message, "blockSouth", 13, 0), 4);
assert.ok(meshJobPayloadByteLength(smoothJob.message) > nonSmoothPayloadBytes);
assert.ok(transferablesByteLength(smoothJob.transferables) > transferablesByteLength(transferables));
assert.ok(smoothJob.copiedBytes > nonSmoothJob.copiedBytes);

const sameLightChunk = new Chunk(0, 0);
sameLightChunk.setLocal(15, 1, 1, BlockId.STONE);
sameLightChunk.setLocal(15, 1, 2, BlockId.STONE);
const sameLightJob = createChunkMeshJob(localChunkWorld(sameLightChunk), sameLightChunk, 124);
const sameLightResult = meshChunkMessage(sameLightJob.message).message;
assert.equal(totalOpaqueFloats(sameLightResult), 36 * 9);

const splitLightChunk = new Chunk(0, 0);
splitLightChunk.setLocal(15, 1, 1, BlockId.STONE);
splitLightChunk.setLocal(15, 1, 2, BlockId.STONE);
const splitLightJob = createChunkMeshJob(localChunkWorld(splitLightChunk, {
  blockLight: new Map([
    ["16,1,1", 5],
    ["16,1,2", 0],
  ]),
}), splitLightChunk, 125);
const splitLightResult = meshChunkMessage(splitLightJob.message).message;
assert.equal(totalOpaqueFloats(splitLightResult), 42 * 9);

const lightOnlyChunk = new Chunk(0, 0);
assert.equal(lightOnlyChunk.setSkyLightLocal(1, 1, 1, 15), true);
assert.equal(lightOnlyChunk.allocatedSectionCount, 1);
assert.equal(lightOnlyChunk.getSection(0).nonAirCount, 0);
const lightOnlyJob = createChunkMeshJob(localChunkWorld(lightOnlyChunk), lightOnlyChunk, 126);
assert.equal(lightOnlyJob.message.sections.length, 0);
const lightOnlyMesh = buildChunkMesh(localChunkWorld(lightOnlyChunk), lightOnlyChunk);
assert.equal(lightOnlyMesh.opaque.length, 0);
assert.equal(lightOnlyMesh.transparent.length, 0);
assert.equal(lightOnlyMesh.naiveVertices, 0);

const openSkyChunk = new Chunk(0, 0);
openSkyChunk.setLocal(1, 15, 1, BlockId.STONE);
const openSkyJob = createChunkMeshJob(localChunkWorld(openSkyChunk), openSkyChunk, 1261, {
  smoothLighting: true,
});
assert.equal(openSkyJob.message.sections[0].nonAirCount, 1);
const openSkyResult = meshChunkMessage(openSkyJob.message).message;
const openSkyOpaque = new Float32Array(openSkyResult.sections[0].opaque);
assert.equal(maxVertexField(openSkyOpaque, 7), 15);

const contextLightChunk = new Chunk(0, 0);
contextLightChunk.setLocal(1, 15, 1, BlockId.STONE);
contextLightChunk.setSkyLightLocal(1, 16, 1, 15);
const contextLightJob = createChunkMeshJob(localChunkWorld(contextLightChunk), contextLightChunk, 1262, {
  smoothLighting: true,
});
assert.deepEqual(contextLightJob.message.sections.map((section) => section.sy), [0]);
assert.ok(contextLightJob.message.verticalSlices.some((slice) => slice.y === 16 && slice.skyLight));
const contextLightResult = meshChunkMessage(contextLightJob.message).message;
assert.deepEqual(contextLightResult.sections.map((section) => section.sy), [0]);
const contextLightOffJob = createChunkMeshJob(localChunkWorld(contextLightChunk), contextLightChunk, 1263, {
  smoothLighting: false,
});
assert.deepEqual(contextLightOffJob.message.sections.map((section) => section.sy), [0]);
assert.equal(contextLightOffJob.message.verticalSlices.some((slice) => slice.skyLight || slice.blockLight), false);
assert.ok(meshJobPayloadByteLength(contextLightOffJob.message) < meshJobPayloadByteLength(contextLightJob.message));

const injectedLightChunk = new Chunk(0, 0);
injectedLightChunk.setLocal(1, 1, 1, BlockId.STONE);
injectedLightChunk.setBlockLightLocal(2, 1, 1, 15);
const injectedLightJob = createChunkMeshJob(localChunkWorld(injectedLightChunk), injectedLightChunk, 1264, {
  smoothLighting: true,
});
injectedLightJob.message.options.smoothLighting = false;
const injectedLightResult = meshChunkMessage(injectedLightJob.message).message;
assert.equal(maxVertexField(new Float32Array(injectedLightResult.sections[0].opaque), 8), 0);

const noLightSamplingChunk = new Chunk(0, 0);
noLightSamplingChunk.setLocal(1, 1, 1, BlockId.STONE);
const noLightSamplingMesh = buildChunkMesh(noLightSamplingWorld(noLightSamplingChunk), noLightSamplingChunk, {
  smoothLighting: false,
});
assert.ok(noLightSamplingMesh.opaque.length > 0);
assert.throws(
  () => buildChunkMesh(noLightSamplingWorld(noLightSamplingChunk), noLightSamplingChunk, {
    smoothLighting: true,
  }),
  /unexpected light sampling/,
);

const redstoneTorchChunk = new Chunk(0, 0);
redstoneTorchChunk.setLocal(1, 1, 1, BlockId.REDSTONE_TORCH);
const redstoneTorchMesh = buildChunkMesh(noLightSamplingWorld(redstoneTorchChunk), redstoneTorchChunk, {
  smoothLighting: false,
});
assert.equal(maxVertexField(redstoneTorchMesh.transparent, 8), 7);

const lampChunk = new Chunk(0, 0);
lampChunk.setLocal(1, 1, 1, BlockId.LIT_REDSTONE_LAMP);
const lampMesh = buildChunkMesh(noLightSamplingWorld(lampChunk), lampChunk, {
  smoothLighting: false,
});
assert.equal(maxVertexField(lampMesh.opaque, 8), 15);

const partialChunk = new Chunk(0, 0);
partialChunk.setLocal(1, 1, 1, BlockId.STONE);
partialChunk.setLocal(1, 17, 1, BlockId.STONE);
partialChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 } };
partialChunk.dirty = false;
partialChunk.markSectionDirty(1, SectionDirtyFlag.RENDER);
const partialJob = createChunkMeshJob(localChunkWorld(partialChunk), partialChunk, 127);
assert.deepEqual(partialJob.message.sectionYs, [1]);
assert.deepEqual(partialJob.message.sections.map((section) => section.sy), [1]);
assert.deepEqual(partialJob.message.verticalSlices.map((slice) => slice.y), []);
const fullPartialJob = createChunkMeshJob(localChunkWorld(partialChunk), partialChunk, 12701, {
  sectionYs: [0, 1],
});
assert.ok(
  meshJobPayloadByteLength(partialJob.message) < meshJobPayloadByteLength(fullPartialJob.message),
  "dirty-section mesh snapshots copy less than whole-chunk section snapshots",
);
const partialResult = meshChunkMessage(partialJob.message).message;
assert.deepEqual(partialResult.sectionYs, [1]);
assert.deepEqual(partialResult.sections.map((section) => section.sy), [1]);

const verticalBoundaryChunk = new Chunk(0, 0);
verticalBoundaryChunk.setLocal(1, 15, 1, BlockId.STONE);
verticalBoundaryChunk.setLocal(1, 16, 1, BlockId.STONE);
verticalBoundaryChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 } };
verticalBoundaryChunk.dirty = false;
verticalBoundaryChunk.markSectionDirty(1, SectionDirtyFlag.RENDER);
const verticalBoundaryJob = createChunkMeshJob(localChunkWorld(verticalBoundaryChunk), verticalBoundaryChunk, 1271);
assert.deepEqual(verticalBoundaryJob.message.sectionYs, [1]);
assert.deepEqual(verticalBoundaryJob.message.sections.map((section) => section.sy), [1]);
assert.equal(verticalBoundaryJob.message.verticalSlices.length, 1);
assert.equal(verticalBoundaryJob.message.verticalSlices[0].y, 15);
const verticalBoundaryResult = meshChunkMessage(verticalBoundaryJob.message).message;
assert.deepEqual(verticalBoundaryResult.sections.map((section) => section.sy), [1]);
assert.equal(totalOpaqueFloats(verticalBoundaryResult), 30 * 9);

const queueStatsWorld = new World(9291);
const queueStatsChunk = queueStatsWorld.ensureChunk(0, 0);
queueStatsChunk.setLocal(1, 1, 1, BlockId.STONE);
queueStatsChunk.setLifecycleState(ChunkLifecycleState.LIT);
queueStatsChunk.clearDirty(SectionDirtyFlag.LIGHT);
queueStatsChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
const queueStatsRenderer = {
  meshWorkerAvailable: true,
  meshWorker: {
    messages: [],
    postMessage(message, postedTransferables) {
      this.messages.push({ message, postedTransferables });
    },
  },
  meshJobs: new Map(),
  completedMeshJobs: [],
  nextMeshJobId: 1,
};
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(queueStatsRenderer, queueStatsWorld, queueStatsChunk),
  true,
);
assert.equal(queueStatsRenderer.meshWorker.messages.length, 1);
assert.equal(
  queueStatsRenderer.meshWorkerStats.copiedBytes,
  meshJobPayloadByteLength(queueStatsRenderer.meshWorker.messages[0].message),
);
assert.ok(queueStatsRenderer.meshWorkerStats.transferredBytes > 0);
assert.ok(queueStatsRenderer.meshWorkerStats.clonedBytes > 0);
assert.ok(queueStatsRenderer.meshWorkerStats.clonedBytes < queueStatsRenderer.meshWorkerStats.transferredBytes);
assert.equal(queueStatsRenderer.meshWorkerStats.returnedBytes, 0);
const queueStatsResult = meshChunkMessage(queueStatsRenderer.meshWorker.messages[0].message).message;
const queueStatsReturnedBytes = meshResultByteLength(queueStatsResult);
Renderer.prototype.handleMeshWorkerMessage.call(queueStatsRenderer, queueStatsResult);
assert.equal(queueStatsRenderer.completedMeshJobs.length, 1);
assert.equal(queueStatsRenderer.meshWorkerStats.returnedBytes, queueStatsReturnedBytes);
assert.ok(queueStatsRenderer.meshWorkerStats.transferredBytes > queueStatsRenderer.meshWorkerStats.returnedBytes);
assert.ok(queueStatsRenderer.meshWorkerStats.clonedBytes < queueStatsRenderer.meshWorkerStats.transferredBytes);
assert.equal(queueStatsRenderer.meshWorkerStats.cacheEntries, 0);

const requiredVisibleCandidateWorld = new World(9292);
const requiredVisibleCandidateChunk = requiredVisibleCandidateWorld.ensureChunk(0, 0);
requiredVisibleCandidateChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
requiredVisibleCandidateChunk.setLifecycleState(ChunkLifecycleState.LIT);
requiredVisibleCandidateChunk.clearDirty(SectionDirtyFlag.LIGHT);
requiredVisibleCandidateChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
assert.equal(
  shouldMeshChunkForVisibleSections(requiredVisibleCandidateChunk, [], { world: requiredVisibleCandidateWorld }),
  true,
  "hard-scope chunks without a render mesh remain mesh candidates even before a visible section is selected",
);
assert.equal(queueStatsRenderer.meshWorkerStats.cacheLimit, 0);
assert.equal(queueStatsRenderer.meshWorkerStats.cacheEvictions, 0);

PoolMeshWorker.instances = [];
const poolRenderer = {
  MeshWorkerClass: PoolMeshWorker,
  meshWorkerUrl: new URL("../src/render/chunkMeshingWorker.js", import.meta.url),
  meshWorkers: [],
  meshJobs: new Map(),
  completedMeshJobs: [],
  meshWorkerStats: {},
  workerHardwareConcurrency: 2,
  maxMeshWorkers: 0,
  onWorkerError() {},
};
Object.setPrototypeOf(poolRenderer, Renderer.prototype);
poolRenderer.setMeshWorkerCount(4);
assert.equal(poolRenderer.meshWorkers.length, 2);
assert.equal(poolRenderer.meshWorkerStats.workerCount, 2);
assert.equal(poolRenderer.meshWorkerStats.cacheEntries, 0);
assert.equal(poolRenderer.meshWorkerStats.cacheLimit, 0);
assert.equal(poolRenderer.meshWorkerStats.cachePressure, 0);
poolRenderer.setMeshWorkerCount(1);
assert.equal(poolRenderer.meshWorkers.length, 1);
assert.equal(PoolMeshWorker.instances.some((worker) => worker.terminated), true);
assert.equal(poolRenderer.meshWorkerStats.shutdownReleases, 1);

const inFlightEditWorld = new World(9292);
const inFlightEditChunk = inFlightEditWorld.ensureChunk(0, 0);
inFlightEditChunk.setLocal(1, 250, 1, BlockId.STONE);
inFlightEditChunk.setLifecycleState(ChunkLifecycleState.LIT);
inFlightEditChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 } };
inFlightEditChunk.dirty = false;
inFlightEditChunk.setLocal(2, 250, 1, BlockId.STONE);
const inFlightJob = createChunkMeshJob(localChunkWorld(inFlightEditChunk), inFlightEditChunk, 128);
const inFlightResult = meshChunkMessage(inFlightJob.message).message;
const inFlightMeshVersion = inFlightEditChunk.meshVersion;
assert.equal(inFlightEditChunk.setLocal(3, 250, 1, BlockId.STONE), true);
assert.equal(inFlightEditChunk.meshVersion, inFlightMeshVersion);
inFlightEditChunk.meshQueued = true;
const inFlightRenderer = {
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 128,
      cx: 0,
      cz: 0,
      chunk: inFlightEditChunk,
      meshVersion: inFlightMeshVersion,
      sectionVersions: inFlightJob.message.sectionVersions,
    },
  ]]),
  completedMeshJobs: [inFlightResult],
  uploaded: 0,
  uploadMeshResult() {
    this.uploaded += 1;
  },
};
Renderer.prototype.applyCompletedMeshJobs.call(inFlightRenderer, inFlightEditWorld);
assert.equal(inFlightRenderer.uploaded, 0);
assert.equal(inFlightRenderer.meshWorkerStats.staleResults, 1);
assert.equal(inFlightRenderer.meshWorkerStats.staleRequeueNeeded, 1);
assert.equal(
  inFlightRenderer.meshWorkerStats.discardedStaleBytes,
  meshResultByteLength(inFlightResult),
);
assert.equal(inFlightEditChunk.meshQueued, false);
assert.equal(inFlightEditChunk.dirty, true);
assert.equal(inFlightRenderer.meshRetryCooldownFrames.get("0,0"), 1);

const staleNeighborWorld = new World(9293);
const staleNeighborChunk = staleNeighborWorld.ensureChunk(0, 0);
staleNeighborWorld.ensureChunk(1, 0);
assert.equal(staleNeighborWorld.setBlock(15, 250, 1, BlockId.STONE), true);
staleNeighborChunk.setLifecycleState(ChunkLifecycleState.LIT);
staleNeighborChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 } };
staleNeighborChunk.clearDirty(SectionDirtyFlag.ALL);
staleNeighborChunk.clearDirtySections(SectionDirtyFlag.ALL);
const staleNeighborJob = createChunkMeshJob(staleNeighborWorld, staleNeighborChunk, 1281);
const staleNeighborResult = meshChunkMessage(staleNeighborJob.message).message;
const staleNeighborSectionVersion = staleNeighborJob.message.sectionVersions.find((entry) => entry.sy === 15)?.version;
staleNeighborChunk.meshQueued = true;
assert.equal(staleNeighborWorld.setBlock(16, 250, 1, BlockId.STONE), true);
assert.notEqual(staleNeighborChunk.getSection(15).renderVersion, staleNeighborSectionVersion);
const staleNeighborRenderer = {
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 1281,
      cx: 0,
      cz: 0,
      chunk: staleNeighborChunk,
      schemaVersion: staleNeighborJob.message.schemaVersion,
      meshVersion: staleNeighborJob.message.meshVersion,
      snapshotVersion: staleNeighborJob.message.snapshotVersion,
      sectionVersions: staleNeighborJob.message.sectionVersions,
    },
  ]]),
  completedMeshJobs: [staleNeighborResult],
  uploaded: 0,
  uploadMeshResult() {
    this.uploaded += 1;
  },
};
Renderer.prototype.applyCompletedMeshJobs.call(staleNeighborRenderer, staleNeighborWorld);
assert.equal(staleNeighborRenderer.uploaded, 0);
assert.equal(staleNeighborRenderer.meshWorkerStats.staleResults, 1);
assert.equal(staleNeighborRenderer.meshWorkerStats.staleRequeueNeeded, 1);
assert.equal(staleNeighborChunk.meshQueued, false);
assert.equal(staleNeighborChunk.getSection(15).renderDirty, true);
assert.equal(staleNeighborRenderer.meshRetryCooldownFrames.get("0,0"), 1);

const blockEditRemeshWorld = new World(9392);
const blockEditRemeshChunk = blockEditRemeshWorld.ensureChunk(0, 0);
blockEditRemeshWorld.clearLightUpdateQueue();
blockEditRemeshChunk.setLifecycleState(ChunkLifecycleState.MESHED);
blockEditRemeshChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
blockEditRemeshChunk.clearDirty(SectionDirtyFlag.ALL);
blockEditRemeshChunk.clearDirtySections(SectionDirtyFlag.ALL);
assert.equal(canMeshChunk(blockEditRemeshChunk), false);
assert.equal(
  blockEditRemeshWorld.setBlock(1, 1, 1, BlockId.CRAFTING_TABLE, undefined, { allowChunkGeneration: false }),
  true,
);
for (let pass = 0; pass < 1000 && blockEditRemeshChunk.lightDirty; pass += 1) {
  blockEditRemeshWorld.processLightingQueue(128, { priorityPosition: [0, 64, 0] });
}
assert.equal(blockEditRemeshChunk.lightDirty, false);
assert.equal(canMeshChunk(blockEditRemeshChunk), true);

const provisionalRemeshWorld = new World(93921);
const provisionalRemeshChunk = provisionalRemeshWorld.ensureChunk(0, 0);
const provisionalRemeshY = 250;
const provisionalRemeshSy = 15;
provisionalRemeshWorld.clearLightUpdateQueue();
provisionalRemeshChunk.setLocal(1, provisionalRemeshY, 1, BlockId.GLASS, undefined, SectionDirtyFlag.RENDER);
provisionalRemeshChunk.setLifecycleState(ChunkLifecycleState.MESHED);
provisionalRemeshChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
provisionalRemeshChunk.clearDirty(SectionDirtyFlag.ALL);
provisionalRemeshChunk.clearDirtySections(SectionDirtyFlag.ALL);
assert.equal(
  provisionalRemeshWorld.setBlock(1, provisionalRemeshY, 1, BlockId.CRAFTING_TABLE, undefined, { allowChunkGeneration: false }),
  true,
);
assert.equal(provisionalRemeshChunk.lightDirty, false);
assert.equal(
  provisionalRemeshWorld.isLightSectionPropagationPendingForMeshSection(0, 0, provisionalRemeshSy),
  true,
);
assert.equal(canMeshChunk(provisionalRemeshChunk), true, "block-edit geometry can mesh before lighting settles");
const provisionalRenderer = {
  gl: createFakeUploadGl(),
  meshWorkerAvailable: true,
  meshWorker: {
    messages: [],
    postMessage(message, postedTransferables) {
      this.messages.push({ message, postedTransferables });
    },
  },
  meshJobs: new Map(),
  completedMeshJobs: [],
  nextMeshJobId: 1,
  renderFrameIndex: 1,
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(provisionalRenderer, provisionalRemeshWorld, provisionalRemeshChunk),
  true,
);
const provisionalRequest = provisionalRenderer.meshWorker.messages[0].message;
assert.equal(provisionalRequest.provisional, true);
assert.deepEqual(provisionalRequest.sectionYs, [provisionalRemeshSy], "provisional remesh is limited to edited sections");
const provisionalGeometryVersion = provisionalRemeshChunk.getSection(provisionalRemeshSy).geometryVersion;
provisionalRemeshChunk.markSectionDirty(provisionalRemeshSy, SectionDirtyFlag.RENDER, SectionDirtyReason.LIGHT);
assert.equal(provisionalRemeshChunk.getSection(provisionalRemeshSy).geometryVersion, provisionalGeometryVersion);
const provisionalResult = meshChunkMessage(provisionalRequest).message;
assert.equal(provisionalResult.provisional, true);
Renderer.prototype.handleMeshWorkerMessage.call(provisionalRenderer, provisionalResult);
provisionalRenderer.renderFrameIndex = 2;
const provisionalUploadStats = Renderer.prototype.applyCompletedMeshJobs.call(
  provisionalRenderer,
  provisionalRemeshWorld,
  { maxSections: 1, maxBytes: Infinity },
);
assert.equal(provisionalUploadStats.sections, 1);
assert.equal(provisionalRemeshChunk.renderState.sections[provisionalRemeshSy].provisional, true);
assert.equal(provisionalRemeshChunk.getSection(provisionalRemeshSy).renderDirty, false);
assert.equal(provisionalRemeshChunk.lightDirty, false);
assert.equal(
  provisionalRemeshWorld.isLightSectionPropagationPendingForMeshSection(0, 0, provisionalRemeshSy),
  true,
);
assert.notEqual(provisionalRemeshChunk.provisionalMeshSectionMask, 0);
provisionalRemeshChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
provisionalRemeshChunk.clearDirty(SectionDirtyFlag.LIGHT);
assert.equal(provisionalRemeshChunk.markProvisionalMeshSectionsDirty(SectionDirtyReason.LIGHT), true);
assert.equal(provisionalRemeshChunk.provisionalMeshSectionMask, 0);
assert.equal(provisionalRemeshChunk.getSection(provisionalRemeshSy).renderDirty, true, "light settling queues a final light-correct mesh");
assert.equal(canMeshChunk(provisionalRemeshChunk), true);

const provisionalSectionSettledWorld = new World(939211);
const provisionalSectionSettledChunk = provisionalSectionSettledWorld.ensureChunk(0, 0);
provisionalSectionSettledChunk.setLocal(1, 1, 1, BlockId.CRAFTING_TABLE, undefined, SectionDirtyFlag.RENDER);
provisionalSectionSettledChunk.setLocal(1, 49, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
provisionalSectionSettledChunk.setLifecycleState(ChunkLifecycleState.MESHED);
provisionalSectionSettledChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
provisionalSectionSettledChunk.clearDirty(SectionDirtyFlag.ALL);
provisionalSectionSettledChunk.clearDirtySections(SectionDirtyFlag.ALL);
provisionalSectionSettledWorld.clearLightUpdateQueue();
provisionalSectionSettledChunk.markProvisionalMeshSections([0]);
provisionalSectionSettledWorld.markPendingLightAt(1, 1, 1);
assert.equal(provisionalSectionSettledWorld.enqueueLightSection(0, 0, 3), true);
assert.equal(provisionalSectionSettledChunk.lightDirty, true);
provisionalSectionSettledWorld.clearPendingLightSections();
assert.equal(provisionalSectionSettledChunk.getSection(0).lightDirty, false);
assert.equal(provisionalSectionSettledChunk.getSection(0).renderDirty, true, "settled provisional sections queue final remesh without waiting for unrelated light-dirty sections");
assert.equal(provisionalSectionSettledChunk.getSection(3).lightDirty, true);
assert.equal(provisionalSectionSettledChunk.provisionalMeshSectionMask, 0);
assert.equal(canMeshChunk(provisionalSectionSettledChunk, { world: provisionalSectionSettledWorld }), true);

const sectionScopedWorld = new World(93922);
const sectionScopedChunk = sectionScopedWorld.ensureChunk(0, 0);
sectionScopedChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
sectionScopedChunk.setLocal(1, 49, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
sectionScopedChunk.setLifecycleState(ChunkLifecycleState.LIT);
sectionScopedChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
sectionScopedChunk.clearDirty(SectionDirtyFlag.ALL);
sectionScopedChunk.clearDirtySections(SectionDirtyFlag.ALL);
sectionScopedWorld.clearLightUpdateQueue();
sectionScopedChunk.markSectionDirty(0, SectionDirtyFlag.RENDER, SectionDirtyReason.BLOCK_EDIT);
assert.equal(sectionScopedWorld.enqueueLightSection(0, 0, 3), true);
assert.equal(sectionScopedChunk.lightDirty, true);
assert.equal(canMeshChunk(sectionScopedChunk, { world: sectionScopedWorld }), true);
assert.deepEqual(
  getMeshSectionYs(sectionScopedChunk, { world: sectionScopedWorld }),
  [0],
  "unrelated light-dirty sections do not hold the whole chunk",
);

const pendingLightHandoffWorld = new World(939215);
const pendingLightHandoffChunk = pendingLightHandoffWorld.ensureChunk(0, 0);
pendingLightHandoffChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
pendingLightHandoffChunk.setLifecycleState(ChunkLifecycleState.LIT);
pendingLightHandoffChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
pendingLightHandoffChunk.clearDirty(SectionDirtyFlag.ALL);
pendingLightHandoffChunk.clearDirtySections(SectionDirtyFlag.ALL);
pendingLightHandoffWorld.clearLightUpdateQueue();
pendingLightHandoffChunk.markSectionDirty(0, SectionDirtyFlag.RENDER, SectionDirtyReason.BLOCK_EDIT);
pendingLightHandoffWorld.markPendingLightAt(1, 1, 1);
pendingLightHandoffChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
pendingLightHandoffChunk.clearDirty(SectionDirtyFlag.LIGHT);
assert.equal(
  pendingLightHandoffWorld.isLightSectionPropagationPendingForMeshSection(0, 0, 0),
  true,
);
assert.deepEqual(
  getMeshSectionYs(pendingLightHandoffChunk, { world: pendingLightHandoffWorld }),
  [],
  "pending local light propagation blocks final mesh selection",
);
assert.deepEqual(
  getMeshSectionYs(pendingLightHandoffChunk, { world: pendingLightHandoffWorld, provisional: true }),
  [0],
  "pending local light propagation can still use provisional edit geometry",
);
assert.equal(
  canMeshChunk(pendingLightHandoffChunk, { world: pendingLightHandoffWorld }),
  true,
  "pending local light propagation still allows provisional mesh work while later light writes trigger remeshes",
);

const skyColumnPendingWorld = new World(939217);
const skyColumnPendingChunk = skyColumnPendingWorld.ensureChunk(0, 0);
skyColumnPendingChunk.setLocal(1, 1, 1, BlockId.GLASS, undefined, SectionDirtyFlag.RENDER);
skyColumnPendingChunk.setLifecycleState(ChunkLifecycleState.LIT);
skyColumnPendingWorld.clearLightUpdateQueue();
assert.equal(skyColumnPendingWorld.enqueueSkyLightColumn(1, 1, 250, { fullColumn: true }), true);
assert.equal(
  skyColumnPendingWorld.isLightSectionPropagationPendingForMeshSection(0, 0, 0),
  true,
  "queued sky column work marks lower sections as unsettled before the column reaches them",
);

const loadDirtyProvisionalWorld = new World(939216);
const loadDirtyProvisionalChunk = loadDirtyProvisionalWorld.ensureChunk(0, 0);
loadDirtyProvisionalChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
loadDirtyProvisionalChunk.setLifecycleState(ChunkLifecycleState.LIT);
loadDirtyProvisionalChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
loadDirtyProvisionalChunk.clearDirty(SectionDirtyFlag.ALL);
loadDirtyProvisionalChunk.clearDirtySections(SectionDirtyFlag.ALL);
loadDirtyProvisionalChunk.markSectionDirty(0, SectionDirtyFlag.RENDER, SectionDirtyReason.LOAD);
loadDirtyProvisionalChunk.markSectionDirty(0, SectionDirtyFlag.LIGHT, SectionDirtyReason.LIGHT);
assert.equal(
  canMeshChunk(loadDirtyProvisionalChunk, { world: loadDirtyProvisionalWorld }),
  false,
  "streaming/load light dirtiness cannot enter the provisional edit mesh path",
);

const verticalLightBoundaryWorld = new World(93923);
const verticalLightBoundaryChunk = verticalLightBoundaryWorld.ensureChunk(0, 0);
verticalLightBoundaryChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
verticalLightBoundaryChunk.setLocal(1, 17, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
verticalLightBoundaryChunk.setLifecycleState(ChunkLifecycleState.LIT);
verticalLightBoundaryChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
verticalLightBoundaryChunk.clearDirty(SectionDirtyFlag.ALL);
verticalLightBoundaryChunk.clearDirtySections(SectionDirtyFlag.ALL);
verticalLightBoundaryWorld.clearLightUpdateQueue();
verticalLightBoundaryChunk.markSectionDirty(0, SectionDirtyFlag.RENDER, SectionDirtyReason.BLOCK_EDIT);
assert.equal(verticalLightBoundaryWorld.enqueueLightSection(0, 0, 1), true);
assert.deepEqual(
  getMeshSectionYs(verticalLightBoundaryChunk, { world: verticalLightBoundaryWorld }),
  [],
  "vertical neighbor light dirtiness blocks final section mesh",
);
assert.equal(canMeshChunk(verticalLightBoundaryChunk, { world: verticalLightBoundaryWorld }), true, "the edit can still use a provisional geometry mesh");

const neighborBoundaryWorld = new World(93924);
const neighborBoundaryChunk = neighborBoundaryWorld.ensureChunk(0, 0);
const neighborBoundaryWest = neighborBoundaryWorld.ensureChunk(-1, 0);
neighborBoundaryChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
neighborBoundaryWest.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
neighborBoundaryChunk.setLifecycleState(ChunkLifecycleState.LIT);
neighborBoundaryWest.setLifecycleState(ChunkLifecycleState.LIT);
neighborBoundaryChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
neighborBoundaryChunk.clearDirty(SectionDirtyFlag.ALL);
neighborBoundaryChunk.clearDirtySections(SectionDirtyFlag.ALL);
neighborBoundaryWest.clearDirty(SectionDirtyFlag.ALL);
neighborBoundaryWest.clearDirtySections(SectionDirtyFlag.ALL);
neighborBoundaryWorld.clearLightUpdateQueue();
neighborBoundaryChunk.markSectionDirty(0, SectionDirtyFlag.RENDER, SectionDirtyReason.BLOCK_EDIT);
assert.equal(neighborBoundaryWorld.enqueueLightSection(-1, 0, 0), true);
assert.deepEqual(
  getMeshSectionYs(neighborBoundaryChunk, { world: neighborBoundaryWorld }),
  [],
  "dirty neighbor boundary light data blocks the final mesh section",
);

const activeBoundaryPendingWorld = new World(939241);
const activeBoundarySource = activeBoundaryPendingWorld.ensureChunk(0, 0);
activeBoundarySource.setLocal(15, 1, 1, BlockId.GLASS, undefined, SectionDirtyFlag.RENDER);
activeBoundarySource.setLifecycleState(ChunkLifecycleState.LIT);
activeBoundaryPendingWorld.clearLightUpdateQueue();
assert.equal(
  activeBoundaryPendingWorld.enqueueLightBoundary("sky", "increase", 15, 1, 1, 16, 1, 1, 15),
  true,
);
const activeBoundaryTarget = activeBoundaryPendingWorld.ensureChunk(1, 0);
activeBoundaryTarget.setLocal(0, 1, 1, BlockId.GLASS, undefined, SectionDirtyFlag.RENDER);
activeBoundaryTarget.setLifecycleState(ChunkLifecycleState.LIT);
activeBoundaryPendingWorld.wakeDeferredLightBoundariesForChunk(1, 0);
assert.equal(
  activeBoundaryPendingWorld.isLightSectionPropagationPendingForMeshSection(1, 0, 0),
  true,
  "woken boundary light work marks the target section pending before it can final-mesh",
);

const editLatencyWorld = new World(93925);
const editLatencyChunk = editLatencyWorld.ensureChunk(0, 0);
editLatencyWorld.ensureChunksAround([0, 64, 0], 1, 0);
assert.ok(editLatencyWorld.generationQueue.length > 0);
editLatencyWorld.clearLightUpdateQueue();
editLatencyChunk.setLifecycleState(ChunkLifecycleState.MESHED);
editLatencyChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
editLatencyChunk.clearDirty(SectionDirtyFlag.ALL);
editLatencyChunk.clearDirtySections(SectionDirtyFlag.ALL);
editLatencyWorld.setRenderLatencyFrame(1);
assert.equal(
  editLatencyWorld.setBlock(1, 200, 1, BlockId.CRAFTING_TABLE, undefined, { allowChunkGeneration: false }),
  true,
);
let editLatencyStats = editLatencyWorld.getEditRenderLatencyStats();
assert.equal(editLatencyStats.editCount, 1);
assert.equal(editLatencyStats.pendingChunks, 1);
assert.equal(editLatencyStats.lastEditFrame, 1);
assert.equal(editLatencyStats.lightReadyCount, 0);
let editLatencyFrame = 1;
for (
  ;
  editLatencyFrame < 1000 &&
    (editLatencyChunk.lightDirty || editLatencyWorld.hasLightPropagationPendingForChunk(editLatencyChunk));
  editLatencyFrame += 1
) {
  editLatencyWorld.setRenderLatencyFrame(editLatencyFrame + 1);
  editLatencyWorld.processLightingQueue(8, { priorityPosition: [0, 200, 0] });
}
editLatencyStats = editLatencyWorld.getEditRenderLatencyStats();
assert.equal(editLatencyChunk.lightDirty, false);
assert.equal(editLatencyStats.lightReadyCount, 1);
assert.ok(editLatencyStats.lastLightReadyFrame > editLatencyStats.lastEditFrame);
assert.equal(canMeshChunk(editLatencyChunk), true);

const editLatencyRenderer = {
  gl: createFakeUploadGl(),
  meshWorkerAvailable: true,
  meshWorker: {
    messages: [],
    postMessage(message, postedTransferables) {
      this.messages.push({ message, postedTransferables });
    },
  },
  meshJobs: new Map(),
  completedMeshJobs: [],
  nextMeshJobId: 1,
  renderFrameIndex: editLatencyFrame + 1,
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(editLatencyRenderer, editLatencyWorld, editLatencyChunk),
  true,
);
editLatencyStats = editLatencyWorld.getEditRenderLatencyStats();
assert.equal(editLatencyStats.meshQueuedCount, 1);
assert.equal(editLatencyStats.lastMeshQueuedFrame, editLatencyFrame + 1);
const editLatencyResult = meshChunkMessage(editLatencyRenderer.meshWorker.messages[0].message).message;
Renderer.prototype.handleMeshWorkerMessage.call(editLatencyRenderer, editLatencyResult);
editLatencyRenderer.renderFrameIndex = editLatencyFrame + 2;
Renderer.prototype.applyCompletedMeshJobs.call(editLatencyRenderer, editLatencyWorld, {
  maxSections: 1,
  maxBytes: Infinity,
});
editLatencyStats = editLatencyWorld.getEditRenderLatencyStats();
assert.equal(editLatencyStats.meshUploadedCount, 1);
assert.equal(editLatencyStats.completedCount, 1);
assert.equal(editLatencyStats.pendingChunks, 0);
assert.equal(editLatencyStats.lastMeshUploadedFrame, editLatencyFrame + 2);
assert.ok(editLatencyStats.lastTotalLatencyFrames >= 1);

const uploadBudgetWorld = new World(9393);
const uploadBudgetChunk = uploadBudgetWorld.ensureChunk(0, 0);
uploadBudgetChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
uploadBudgetChunk.setLocal(1, 17, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
uploadBudgetChunk.setLifecycleState(ChunkLifecycleState.LIT);
uploadBudgetChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
uploadBudgetChunk.clearDirty(SectionDirtyFlag.ALL);
uploadBudgetChunk.clearDirtySections(SectionDirtyFlag.ALL);
uploadBudgetChunk.markSectionDirty(0, SectionDirtyFlag.RENDER);
uploadBudgetChunk.markSectionDirty(1, SectionDirtyFlag.RENDER);
uploadBudgetChunk.meshQueued = true;
const section0Opaque = new Float32Array(18);
const section1Opaque = new Float32Array(36);
const uploadBudgetMessage = {
  type: "chunkMeshed",
  jobId: 129,
  cx: 0,
  cz: 0,
  meshVersion: uploadBudgetChunk.meshVersion,
  sectionYs: [0, 1],
  sections: [
    {
      sy: 0,
      opaque: section0Opaque.buffer,
      transparent: new Float32Array(0).buffer,
      naiveOpaqueVertices: 2,
      naiveTransparentVertices: 0,
    },
    {
      sy: 1,
      opaque: section1Opaque.buffer,
      transparent: new Float32Array(0).buffer,
      naiveOpaqueVertices: 4,
      naiveTransparentVertices: 0,
    },
  ],
};
const uploadBudgetRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 129,
      cx: 0,
      cz: 0,
      chunk: uploadBudgetChunk,
      meshVersion: uploadBudgetChunk.meshVersion,
      sectionVersions: [0, 1].map((sy) => ({
        sy,
        version: uploadBudgetChunk.getSection(sy).renderVersion,
      })),
    },
  ]]),
  completedMeshJobs: [uploadBudgetMessage],
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
let uploadStats = Renderer.prototype.applyCompletedMeshJobs.call(uploadBudgetRenderer, uploadBudgetWorld, {
  maxSections: 2,
  maxBytes: section0Opaque.byteLength,
});
assert.equal(uploadStats.sections, 1);
assert.equal(uploadStats.bytes, section0Opaque.byteLength);
assert.equal(uploadStats.largestBytes, section0Opaque.byteLength);
assert.equal(uploadStats.budgetLimited, 1);
assert.equal(uploadStats.deferredSections, 1);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferBytes, section0Opaque.byteLength);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferCount, 2);
assert.equal(uploadBudgetRenderer.completedMeshJobs.length, 1);
assert.equal(uploadBudgetRenderer.meshJobs.size, 1);
assert.equal(uploadBudgetChunk.meshQueued, true);
assert.equal(uploadBudgetChunk.getSection(0).renderDirty, false);
assert.equal(uploadBudgetChunk.getSection(1).renderDirty, true);
uploadStats = Renderer.prototype.applyCompletedMeshJobs.call(uploadBudgetRenderer, uploadBudgetWorld, {
  maxSections: 2,
  maxBytes: section1Opaque.byteLength,
});
assert.equal(uploadStats.sections, 1);
assert.equal(uploadStats.bytes, section1Opaque.byteLength);
assert.equal(uploadStats.budgetLimited, 0);
assert.equal(uploadStats.deferredSections, 0);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferBytes, section0Opaque.byteLength + section1Opaque.byteLength);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferCount, 4);
assert.equal(uploadBudgetRenderer.completedMeshJobs.length, 0);
assert.equal(uploadBudgetRenderer.meshJobs.size, 0);
assert.equal(uploadBudgetChunk.meshQueued, false);
assert.equal(uploadBudgetChunk.dirty, false);

const backgroundByteCapWorld = new World(93931);
const backgroundByteCapChunk = backgroundByteCapWorld.ensureChunk(0, 0);
backgroundByteCapChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
backgroundByteCapChunk.setLifecycleState(ChunkLifecycleState.LIT);
backgroundByteCapChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
backgroundByteCapChunk.clearDirty(SectionDirtyFlag.ALL);
backgroundByteCapChunk.clearDirtySections(SectionDirtyFlag.ALL);
backgroundByteCapChunk.markSectionDirty(0, SectionDirtyFlag.RENDER);
backgroundByteCapChunk.meshQueued = true;
const backgroundByteCapOpaque = new Float32Array(18);
const backgroundByteCapMessage = {
  type: "chunkMeshed",
  jobId: 1291,
  cx: 0,
  cz: 0,
  meshVersion: backgroundByteCapChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: backgroundByteCapOpaque.buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const backgroundByteCapRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 1291,
      cx: 0,
      cz: 0,
      chunk: backgroundByteCapChunk,
      meshVersion: backgroundByteCapChunk.meshVersion,
      lane: "requiredVisible",
      selectionClass: 3,
      repairPriority: 2,
      sectionVersions: [{
        sy: 0,
        version: backgroundByteCapChunk.getSection(0).renderVersion,
      }],
    },
  ]]),
  completedMeshJobs: [backgroundByteCapMessage],
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
const backgroundByteCapStats = Renderer.prototype.applyCompletedMeshJobs.call(
  backgroundByteCapRenderer,
  backgroundByteCapWorld,
  { maxSections: 1, maxBytes: 1 },
);
assert.equal(backgroundByteCapStats.sections, 0);
assert.equal(backgroundByteCapStats.backgroundSections, 0);
assert.equal(backgroundByteCapStats.budgetLimited, 1);
assert.equal(backgroundByteCapStats.deferredSections, 1);
assert.equal(backgroundByteCapRenderer.completedMeshJobs.length, 1);
assert.equal(backgroundByteCapChunk.getSection(0).renderDirty, true);

const countOnlyDrawableChunk = new Chunk(4, 4);
countOnlyDrawableChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
countOnlyDrawableChunk.setLifecycleState(ChunkLifecycleState.MESHED);
countOnlyDrawableChunk.renderState = {
  sections: [{
    opaque: { count: 3 },
    transparent: { count: 0 },
  }],
  opaque: { count: 3 },
  transparent: { count: 0 },
  naiveVertices: 3,
};
assert.equal(isChunkTerrainDrawable(countOnlyDrawableChunk), false);

const uploadRepairWorld = new World(9394);
const backgroundUploadChunk = uploadRepairWorld.ensureChunk(0, 0);
const repairUploadChunk = uploadRepairWorld.ensureChunk(1, 0);
for (const uploadChunk of [backgroundUploadChunk, repairUploadChunk]) {
  uploadChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  uploadChunk.setLifecycleState(ChunkLifecycleState.LIT);
  uploadChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
  uploadChunk.clearDirty(SectionDirtyFlag.ALL);
  uploadChunk.clearDirtySections(SectionDirtyFlag.ALL);
  uploadChunk.markSectionDirty(0, SectionDirtyFlag.RENDER);
  uploadChunk.meshQueued = true;
}
repairUploadChunk.recordEditRenderLatency(0, { timeMs: 1, frame: 1 });
const backgroundUploadMessage = {
  type: "chunkMeshed",
  jobId: 130,
  cx: 0,
  cz: 0,
  meshVersion: backgroundUploadChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const repairUploadMessage = {
  type: "chunkMeshed",
  jobId: 131,
  cx: 1,
  cz: 0,
  meshVersion: repairUploadChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const uploadRepairRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([
    ["0,0", {
      key: "0,0",
      jobId: 130,
      cx: 0,
      cz: 0,
      chunk: backgroundUploadChunk,
      meshVersion: backgroundUploadChunk.meshVersion,
      repairPriority: 2,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: backgroundUploadChunk.getSection(sy).renderVersion,
      })),
    }],
    ["1,0", {
      key: "1,0",
      jobId: 131,
      cx: 1,
      cz: 0,
      chunk: repairUploadChunk,
      meshVersion: repairUploadChunk.meshVersion,
      repairPriority: 2,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: repairUploadChunk.getSection(sy).renderVersion,
      })),
    }],
  ]),
  completedMeshJobs: [backgroundUploadMessage, repairUploadMessage],
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
const uploadRepairStats = Renderer.prototype.applyCompletedMeshJobs.call(uploadRepairRenderer, uploadRepairWorld, {
  maxSections: 1,
  maxBytes: Infinity,
});
assert.equal(uploadRepairStats.sections, 1);
assert.equal(uploadRepairStats.repairSections, 1, "one upload slot is reserved for pending edit repair");
assert.equal(uploadRepairStats.backgroundSections, 0);
assert.equal(uploadRepairStats.drawableTransitions, 1);
assert.equal(uploadRepairStats.drawableTransitionFrame, 0);
assert.equal(isChunkTerrainDrawable(repairUploadChunk), true);
assert.equal(repairUploadChunk.drawableTransitionFrame, 0);
assert.equal(repairUploadChunk.getSection(0).renderDirty, false);
assert.equal(backgroundUploadChunk.getSection(0).renderDirty, true);
assert.equal(uploadRepairRenderer.completedMeshJobs.length, 1);
assert.equal(uploadRepairRenderer.completedMeshJobs[0].cx, 0);

const visibleUploadWorld = new World(9395);
const backgroundVisibleUploadChunk = visibleUploadWorld.ensureChunk(0, 0);
const visibleUploadChunk = visibleUploadWorld.ensureChunk(1, 0);
for (const uploadChunk of [backgroundVisibleUploadChunk, visibleUploadChunk]) {
  uploadChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  uploadChunk.setLifecycleState(ChunkLifecycleState.LIT);
  uploadChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
  uploadChunk.clearDirty(SectionDirtyFlag.ALL);
  uploadChunk.clearDirtySections(SectionDirtyFlag.ALL);
  uploadChunk.markSectionDirty(0, SectionDirtyFlag.RENDER);
  uploadChunk.meshQueued = true;
}
const backgroundVisibleUploadMessage = {
  type: "chunkMeshed",
  jobId: 132,
  cx: 0,
  cz: 0,
  meshVersion: backgroundVisibleUploadChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const visibleUploadMessage = {
  type: "chunkMeshed",
  jobId: 133,
  cx: 1,
  cz: 0,
  meshVersion: visibleUploadChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const visiblePriorityUploadRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([
    ["0,0", {
      key: "0,0",
      jobId: 132,
      cx: 0,
      cz: 0,
      chunk: backgroundVisibleUploadChunk,
      meshVersion: backgroundVisibleUploadChunk.meshVersion,
      repairPriority: 2,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: backgroundVisibleUploadChunk.getSection(sy).renderVersion,
      })),
    }],
    ["1,0", {
      key: "1,0",
      jobId: 133,
      cx: 1,
      cz: 0,
      chunk: visibleUploadChunk,
      meshVersion: visibleUploadChunk.meshVersion,
      repairPriority: 2,
      requiredVisible: true,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: visibleUploadChunk.getSection(sy).renderVersion,
      })),
    }],
  ]),
  completedMeshJobs: [backgroundVisibleUploadMessage, visibleUploadMessage],
  visibleChunkSections: new Map(),
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
const visiblePriorityUploadStats = Renderer.prototype.applyCompletedMeshJobs.call(visiblePriorityUploadRenderer, visibleUploadWorld, {
  maxSections: 1,
  maxBytes: Infinity,
});
assert.equal(visiblePriorityUploadStats.sections, 1);
assert.equal(visiblePriorityUploadStats.repairSections, 0);
assert.equal(visiblePriorityUploadStats.requiredVisibleSections, 1, "one upload slot is reserved for required-visible mesh work");
assert.equal(visiblePriorityUploadStats.backgroundSections, 0);
assert.equal(visiblePriorityUploadStats.drawableTransitions, 1);
assert.equal(visibleUploadChunk.drawableTransitionFrame, 0);
assert.equal(visibleUploadChunk.getSection(0).renderDirty, false);
assert.equal(backgroundVisibleUploadChunk.getSection(0).renderDirty, true);
assert.equal(visiblePriorityUploadRenderer.completedMeshJobs.length, 1);
assert.equal(visiblePriorityUploadRenderer.completedMeshJobs[0].cx, 0);

const zeroBudgetPriorityUploadWorld = new World(93951);
const zeroBudgetBackgroundChunk = zeroBudgetPriorityUploadWorld.ensureChunk(0, 0);
const zeroBudgetRequiredChunk = zeroBudgetPriorityUploadWorld.ensureChunk(1, 0);
for (const uploadChunk of [zeroBudgetBackgroundChunk, zeroBudgetRequiredChunk]) {
  uploadChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  uploadChunk.setLifecycleState(ChunkLifecycleState.LIT);
  uploadChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
  uploadChunk.clearDirty(SectionDirtyFlag.ALL);
  uploadChunk.clearDirtySections(SectionDirtyFlag.ALL);
  uploadChunk.markSectionDirty(0, SectionDirtyFlag.RENDER);
  uploadChunk.meshQueued = true;
}
const zeroBudgetBackgroundMessage = {
  type: "chunkMeshed",
  jobId: 1331,
  cx: 0,
  cz: 0,
  meshVersion: zeroBudgetBackgroundChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const zeroBudgetRequiredMessage = {
  type: "chunkMeshed",
  jobId: 1332,
  cx: 1,
  cz: 0,
  meshVersion: zeroBudgetRequiredChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const zeroBudgetPriorityUploadRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([
    ["0,0", {
      key: "0,0",
      jobId: 1331,
      cx: 0,
      cz: 0,
      chunk: zeroBudgetBackgroundChunk,
      meshVersion: zeroBudgetBackgroundChunk.meshVersion,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: zeroBudgetBackgroundChunk.getSection(sy).renderVersion,
      })),
    }],
    ["1,0", {
      key: "1,0",
      jobId: 1332,
      cx: 1,
      cz: 0,
      chunk: zeroBudgetRequiredChunk,
      meshVersion: zeroBudgetRequiredChunk.meshVersion,
      requiredVisible: true,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: zeroBudgetRequiredChunk.getSection(sy).renderVersion,
      })),
    }],
  ]),
  completedMeshJobs: [zeroBudgetBackgroundMessage, zeroBudgetRequiredMessage],
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
const zeroBudgetPriorityUploadStats = Renderer.prototype.applyCompletedMeshJobs.call(
  zeroBudgetPriorityUploadRenderer,
  zeroBudgetPriorityUploadWorld,
  { maxSections: 0, maxBytes: 0 },
);
assert.equal(zeroBudgetPriorityUploadStats.sections, 1);
assert.equal(zeroBudgetPriorityUploadStats.requiredVisibleSections, 1);
assert.equal(zeroBudgetPriorityUploadStats.backgroundSections, 0);
assert.equal(zeroBudgetPriorityUploadStats.prioritySlotReserved, 1);
assert.equal(zeroBudgetPriorityUploadStats.budgetLimited, 1);
assert.equal(zeroBudgetPriorityUploadStats.deferredSections, 1);
assert.equal(zeroBudgetRequiredChunk.getSection(0).renderDirty, false);
assert.equal(zeroBudgetBackgroundChunk.getSection(0).renderDirty, true);
assert.equal(zeroBudgetPriorityUploadRenderer.completedMeshJobs.length, 1);
assert.equal(zeroBudgetPriorityUploadRenderer.completedMeshJobs[0].cx, 0);
assert.equal(zeroBudgetRequiredChunk.drawableTransitionFrame, 0);

const zeroBudgetVisibleUploadWorld = new World(93952);
const zeroBudgetVisibleBackgroundChunk = zeroBudgetVisibleUploadWorld.ensureChunk(0, 0);
const zeroBudgetVisibleChunk = zeroBudgetVisibleUploadWorld.ensureChunk(1, 0);
for (const uploadChunk of [zeroBudgetVisibleBackgroundChunk, zeroBudgetVisibleChunk]) {
  uploadChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  uploadChunk.setLifecycleState(ChunkLifecycleState.LIT);
  uploadChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
  uploadChunk.clearDirty(SectionDirtyFlag.ALL);
  uploadChunk.clearDirtySections(SectionDirtyFlag.ALL);
  uploadChunk.markSectionDirty(0, SectionDirtyFlag.RENDER);
  uploadChunk.meshQueued = true;
}
const zeroBudgetVisibleBackgroundMessage = {
  type: "chunkMeshed",
  jobId: 1333,
  cx: 0,
  cz: 0,
  meshVersion: zeroBudgetVisibleBackgroundChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const zeroBudgetVisibleMessage = {
  type: "chunkMeshed",
  jobId: 1334,
  cx: 1,
  cz: 0,
  meshVersion: zeroBudgetVisibleChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const zeroBudgetVisibleUploadRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([
    ["0,0", {
      key: "0,0",
      jobId: 1333,
      cx: 0,
      cz: 0,
      chunk: zeroBudgetVisibleBackgroundChunk,
      meshVersion: zeroBudgetVisibleBackgroundChunk.meshVersion,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: zeroBudgetVisibleBackgroundChunk.getSection(sy).renderVersion,
      })),
    }],
    ["1,0", {
      key: "1,0",
      jobId: 1334,
      cx: 1,
      cz: 0,
      chunk: zeroBudgetVisibleChunk,
      meshVersion: zeroBudgetVisibleChunk.meshVersion,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: zeroBudgetVisibleChunk.getSection(sy).renderVersion,
      })),
    }],
  ]),
  completedMeshJobs: [zeroBudgetVisibleBackgroundMessage, zeroBudgetVisibleMessage],
  visibleChunkSections: new Map([[zeroBudgetVisibleChunk, [0]]]),
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
const zeroBudgetVisibleUploadStats = Renderer.prototype.applyCompletedMeshJobs.call(
  zeroBudgetVisibleUploadRenderer,
  zeroBudgetVisibleUploadWorld,
  { maxSections: 0, maxBytes: 0 },
);
assert.equal(zeroBudgetVisibleUploadStats.sections, 1);
assert.equal(zeroBudgetVisibleUploadStats.repairSections, 1);
assert.equal(zeroBudgetVisibleUploadStats.backgroundSections, 0);
assert.equal(zeroBudgetVisibleUploadStats.prioritySlotReserved, 1);
assert.equal(zeroBudgetVisibleChunk.getSection(0).renderDirty, false);
assert.equal(zeroBudgetVisibleBackgroundChunk.getSection(0).renderDirty, true);
assert.equal(zeroBudgetVisibleUploadRenderer.completedMeshJobs.length, 1);
assert.equal(zeroBudgetVisibleUploadRenderer.completedMeshJobs[0].cx, 0);

const requiredBeforeVisibleWorld = new World(9396);
const requiredBeforeVisibleChunk = requiredBeforeVisibleWorld.ensureChunk(0, 0);
const visibleBeforeRequiredChunk = requiredBeforeVisibleWorld.ensureChunk(1, 0);
for (const uploadChunk of [requiredBeforeVisibleChunk, visibleBeforeRequiredChunk]) {
  uploadChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  uploadChunk.setLifecycleState(ChunkLifecycleState.LIT);
  uploadChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
  uploadChunk.clearDirty(SectionDirtyFlag.ALL);
  uploadChunk.clearDirtySections(SectionDirtyFlag.ALL);
  uploadChunk.markSectionDirty(0, SectionDirtyFlag.RENDER);
  uploadChunk.meshQueued = true;
}
const requiredBeforeVisibleMessage = {
  type: "chunkMeshed",
  jobId: 134,
  cx: 0,
  cz: 0,
  meshVersion: requiredBeforeVisibleChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const visibleBeforeRequiredMessage = {
  type: "chunkMeshed",
  jobId: 135,
  cx: 1,
  cz: 0,
  meshVersion: visibleBeforeRequiredChunk.meshVersion,
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
const visibleBeforeRequiredRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([
    ["0,0", {
      key: "0,0",
      jobId: 134,
      cx: 0,
      cz: 0,
      chunk: requiredBeforeVisibleChunk,
      meshVersion: requiredBeforeVisibleChunk.meshVersion,
      repairPriority: 1,
      requiredVisible: true,
      selectionClass: 2,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: requiredBeforeVisibleChunk.getSection(sy).renderVersion,
      })),
    }],
    ["1,0", {
      key: "1,0",
      jobId: 135,
      cx: 1,
      cz: 0,
      chunk: visibleBeforeRequiredChunk,
      meshVersion: visibleBeforeRequiredChunk.meshVersion,
      repairPriority: 1,
      selectionClass: 1,
      sectionVersions: [0].map((sy) => ({
        sy,
        version: visibleBeforeRequiredChunk.getSection(sy).renderVersion,
      })),
    }],
  ]),
  completedMeshJobs: [requiredBeforeVisibleMessage, visibleBeforeRequiredMessage],
  visibleChunkSections: new Map([[visibleBeforeRequiredChunk, [0]]]),
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
const visibleBeforeRequiredStats = Renderer.prototype.applyCompletedMeshJobs.call(
  visibleBeforeRequiredRenderer,
  requiredBeforeVisibleWorld,
  { maxSections: 1, maxBytes: Infinity },
);
assert.equal(visibleBeforeRequiredStats.sections, 1);
assert.equal(visibleBeforeRequiredStats.repairSections, 1);
assert.equal(visibleBeforeRequiredStats.requiredVisibleSections, 0);
assert.equal(visibleBeforeRequiredChunk.getSection(0).renderDirty, false);
assert.equal(requiredBeforeVisibleChunk.getSection(0).renderDirty, true);
assert.equal(visibleBeforeRequiredRenderer.completedMeshJobs.length, 1);
assert.equal(visibleBeforeRequiredRenderer.completedMeshJobs[0].cx, 0);

const emptyClearWorld = new World(9494);
const emptyClearChunk = emptyClearWorld.ensureChunk(0, 0);
emptyClearChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
emptyClearChunk.setLocal(1, 17, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
emptyClearChunk.setLifecycleState(ChunkLifecycleState.LIT);
emptyClearChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
emptyClearChunk.clearDirty(SectionDirtyFlag.ALL);
emptyClearChunk.clearDirtySections(SectionDirtyFlag.ALL);
emptyClearChunk.markSectionDirty(0, SectionDirtyFlag.RENDER);
emptyClearChunk.markSectionDirty(1, SectionDirtyFlag.RENDER);
emptyClearChunk.meshQueued = true;
const emptyClearMessage = {
  type: "chunkMeshed",
  jobId: 130,
  cx: 0,
  cz: 0,
  meshVersion: emptyClearChunk.meshVersion,
  sectionYs: [0, 1],
  sections: [{
    sy: 1,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
  }],
};
const emptyClearRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 130,
      cx: 0,
      cz: 0,
      chunk: emptyClearChunk,
      meshVersion: emptyClearChunk.meshVersion,
      sectionVersions: [0, 1].map((sy) => ({
        sy,
        version: emptyClearChunk.getSection(sy).renderVersion,
      })),
    },
  ]]),
  completedMeshJobs: [emptyClearMessage],
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
const emptyClearStats = Renderer.prototype.applyCompletedMeshJobs.call(emptyClearRenderer, emptyClearWorld, {
  maxSections: 1,
  maxBytes: Infinity,
});
assert.equal(emptyClearStats.sections, 1);
assert.equal(emptyClearStats.bytes, 0);
assert.equal(emptyClearChunk.getSection(0).renderDirty, false);
assert.equal(emptyClearChunk.getSection(1).renderDirty, true);
assert.equal(emptyClearRenderer.completedMeshJobs.length, 1);

const idleUploadTelemetryRenderer = {
  completedMeshJobs: [],
  meshUploadBytesThisWindow: 4096,
  meshUploadWindowStart: -10,
  meshUploadBytesPerSecond: 0,
};
const idleUploadStats = Renderer.prototype.applyCompletedMeshJobs.call(idleUploadTelemetryRenderer, uploadBudgetWorld, {
  maxSections: 1,
  maxBytes: 1024,
});
assert.equal(idleUploadStats.bytes, 0);
assert.ok(idleUploadTelemetryRenderer.meshUploadBytesPerSecond > 0);
assert.equal(idleUploadTelemetryRenderer.meshUploadBytesThisWindow, 0);

const replacementSection0Opaque = new Float32Array(54);
uploadBudgetRenderer.gpuTerrainBufferReleasedBytes = 0;
Renderer.prototype.uploadMeshResult.call(uploadBudgetRenderer, uploadBudgetChunk, {
  sectionYs: [0],
  sections: [{
    sy: 0,
    opaque: replacementSection0Opaque.buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 6,
    naiveTransparentVertices: 0,
  }],
  complete: false,
});
assert.equal(
  uploadBudgetRenderer.gpuTerrainBufferBytes,
  replacementSection0Opaque.byteLength + section1Opaque.byteLength,
);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferCount, 4);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferReleasedBytes, section0Opaque.byteLength);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferReleasedBytesTotal, section0Opaque.byteLength);

uploadBudgetRenderer.cancelMeshJobForChunk = Renderer.prototype.cancelMeshJobForChunk;
uploadBudgetRenderer.gpuTerrainBufferReleasedBytes = 0;
Renderer.prototype.disposeChunk.call(uploadBudgetRenderer, uploadBudgetChunk);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferBytes, 0);
assert.equal(uploadBudgetRenderer.gpuTerrainBufferCount, 0);
assert.equal(
  uploadBudgetRenderer.gpuTerrainBufferReleasedBytes,
  replacementSection0Opaque.byteLength + section1Opaque.byteLength,
);
assert.equal(
  uploadBudgetRenderer.gpuTerrainBufferReleasedBytesTotal,
  section0Opaque.byteLength + replacementSection0Opaque.byteLength + section1Opaque.byteLength,
);

const liveGpuStatsRenderer = {
  lastStats: {
    gpuTerrainBufferBytes: 0,
    gpuTerrainBufferReleasedBytes: 0,
    gpuTerrainBufferReleasedBytesTotal: 0,
    gpuDynamicBufferBytes: 0,
    gpuTextureBytes: 0,
    gpuFramebufferBytes: 0,
    gpuRenderTargetBytes: 0,
    gpuTotalBytes: 0,
    webglContextLossCount: 0,
    webglContextRestoreCount: 0,
    webglContextRestoreTimeMs: 0,
    webglContextLost: false,
  },
  gpuTerrainBufferBytes: 100,
  gpuTerrainBufferCount: 2,
  gpuTerrainBufferReleasedBytes: 24,
  gpuTerrainBufferReleasedBytesTotal: 48,
  lineBufferBytes: 16,
  cloudBufferBytes: 32,
  gpuTextureBytes: 64,
  gpuTextureCount: 1,
  gpuFramebufferBytes: 0,
  gpuFramebufferCount: 0,
  gpuRenderTargetBytes: 128,
  gpuRenderTargetCount: 1,
  webglContextLossCount: 2,
  webglContextRestoreCount: 1,
  webglContextRestoreTimeMs: 7.5,
  webglContextLost: true,
  meshWorkerStats: {},
  meshJobs: new Map(),
  completedMeshJobs: [],
};
Object.setPrototypeOf(liveGpuStatsRenderer, Renderer.prototype);
const liveGpuStats = Renderer.prototype.getStats.call(liveGpuStatsRenderer);
assert.equal(liveGpuStats.gpuTerrainBufferBytes, 100);
assert.equal(liveGpuStats.gpuTerrainBufferReleasedBytes, 24);
assert.equal(liveGpuStats.gpuTerrainBufferReleasedBytesTotal, 48);
assert.equal(liveGpuStats.gpuDynamicBufferBytes, 48);
assert.equal(liveGpuStats.gpuTotalBytes, 340);
assert.equal(liveGpuStats.webglContextLossCount, 2);
assert.equal(liveGpuStats.webglContextRestoreCount, 1);
assert.equal(liveGpuStats.webglContextRestoreTimeMs, 7.5);
assert.equal(liveGpuStats.contextAlpha, 0);
assert.equal(liveGpuStats.contextAntialias, 0);
assert.equal(liveGpuStats.contextDepth, 1);
assert.equal(liveGpuStats.contextStencil, 0);
assert.equal(liveGpuStats.contextPreserveDrawingBuffer, 0);
assert.equal(liveGpuStats.webglContextLost, true);
liveGpuStatsRenderer.gpuTerrainBufferReleasedBytes = 0;
assert.equal(Renderer.prototype.getStats.call(liveGpuStatsRenderer).gpuTerrainBufferReleasedBytes, 0);

const unrelatedEditWorld = new World(9494);
const unrelatedEditChunk = unrelatedEditWorld.ensureChunk(0, 0);
unrelatedEditChunk.setLocal(1, 225, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
unrelatedEditChunk.setLocal(1, 250, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
unrelatedEditChunk.setLifecycleState(ChunkLifecycleState.LIT);
unrelatedEditChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
unrelatedEditChunk.clearDirty(SectionDirtyFlag.ALL);
unrelatedEditChunk.clearDirtySections(SectionDirtyFlag.ALL);
unrelatedEditChunk.markSectionDirty(14, SectionDirtyFlag.RENDER);
unrelatedEditChunk.meshQueued = true;
const unrelatedJobMeshVersion = unrelatedEditChunk.meshVersion;
const unrelatedSectionVersions = [{
  sy: 14,
  version: unrelatedEditChunk.getSection(14).renderVersion,
}];
const unrelatedMessage = {
  type: "chunkMeshed",
  jobId: 130,
  cx: 0,
  cz: 0,
  meshVersion: unrelatedJobMeshVersion,
  sectionYs: [14],
  sections: [{
    sy: 14,
    opaque: new Float32Array(18).buffer,
    transparent: new Float32Array(0).buffer,
    naiveOpaqueVertices: 2,
    naiveTransparentVertices: 0,
  }],
};
assert.equal(unrelatedEditChunk.setLocal(2, 250, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER), true);
assert.notEqual(unrelatedEditChunk.meshVersion, unrelatedJobMeshVersion);
const unrelatedRenderer = {
  gl: createFakeUploadGl(),
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 130,
      cx: 0,
      cz: 0,
      chunk: unrelatedEditChunk,
      meshVersion: unrelatedJobMeshVersion,
      sectionVersions: unrelatedSectionVersions,
    },
  ]]),
  completedMeshJobs: [unrelatedMessage],
  uploadMeshResult: Renderer.prototype.uploadMeshResult,
};
const unrelatedUploadStats = Renderer.prototype.applyCompletedMeshJobs.call(unrelatedRenderer, unrelatedEditWorld);
assert.equal(unrelatedUploadStats.sections, 1);
assert.equal(unrelatedRenderer.meshWorkerStats?.staleResults ?? 0, 0);
assert.equal(unrelatedRenderer.meshJobs.size, 0);
assert.equal(unrelatedEditChunk.meshQueued, false);
assert.equal(unrelatedEditChunk.getSection(14).renderDirty, false);
assert.equal(unrelatedEditChunk.getSection(15).renderDirty, true);

const oldChunk = world.getChunk(0, 0);
const replacementChunk = new World(9090).ensureChunk(0, 0);
oldChunk.meshQueued = true;
oldChunk.setLifecycleState(ChunkLifecycleState.LIT);
replacementChunk.setLifecycleState(ChunkLifecycleState.LIT);
const staleRenderer = {
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 7,
      cx: 0,
      cz: 0,
      chunk: oldChunk,
      meshVersion: oldChunk.meshVersion,
    },
  ]]),
  completedMeshJobs: [{
    type: "chunkMeshed",
    jobId: 7,
    cx: 0,
    cz: 0,
    meshVersion: oldChunk.meshVersion,
    sections: [],
  }],
  uploaded: 0,
  uploadMeshResult() {
    this.uploaded += 1;
  },
};
Renderer.prototype.applyCompletedMeshJobs.call(staleRenderer, {
  getChunk() {
    return replacementChunk;
  },
});
assert.equal(staleRenderer.uploaded, 0);
assert.equal(oldChunk.meshQueued, false);
assert.equal(staleRenderer.meshJobs.size, 0);
assert.equal(staleRenderer.meshWorkerStats.staleResults, 1);
assert.equal(staleRenderer.meshWorkerStats.staleRequeueNeeded, 1);
assert.equal(staleRenderer.meshRetryCooldownFrames.get("0,0"), 1);

replacementChunk.meshQueued = true;
const staleJobIdRenderer = {
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 2,
      cx: 0,
      cz: 0,
      chunk: replacementChunk,
      meshVersion: replacementChunk.meshVersion,
    },
  ]]),
  completedMeshJobs: [{
    type: "chunkMeshed",
    jobId: 1,
    cx: 0,
    cz: 0,
    meshVersion: replacementChunk.meshVersion,
    sections: [],
  }],
  uploaded: 0,
  uploadMeshResult() {
    this.uploaded += 1;
  },
};
Renderer.prototype.applyCompletedMeshJobs.call(staleJobIdRenderer, {
  getChunk() {
    return replacementChunk;
  },
});
assert.equal(staleJobIdRenderer.uploaded, 0);
assert.equal(replacementChunk.meshQueued, true);
assert.equal(staleJobIdRenderer.meshJobs.size, 1);
assert.equal(staleJobIdRenderer.meshWorkerStats.staleResults, 1);
assert.equal(staleJobIdRenderer.meshWorkerStats.staleRequeueNeeded, 0);

let staleErrorCount = 0;
const staleErrorRenderer = {
  meshJobs: staleJobIdRenderer.meshJobs,
  onWorkerError() {
    staleErrorCount += 1;
  },
};
Renderer.prototype.handleMeshWorkerMessage.call(staleErrorRenderer, {
  type: "chunkMeshError",
  jobId: 1,
  cx: 0,
  cz: 0,
  meshVersion: replacementChunk.meshVersion,
  error: "old job failed",
});
assert.equal(staleErrorCount, 0);
assert.equal(replacementChunk.meshQueued, true);
assert.equal(staleJobIdRenderer.meshJobs.size, 1);
assert.equal(staleErrorRenderer.meshWorkerStats.staleResults, 1);
assert.equal(staleErrorRenderer.meshWorkerStats.staleRequeueNeeded, 0);

const currentStaleErrorWorld = new World(9189);
const currentStaleErrorChunk = currentStaleErrorWorld.ensureChunk(0, 0);
currentStaleErrorChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
currentStaleErrorChunk.clearDirty(SectionDirtyFlag.RENDER);
currentStaleErrorChunk.clearDirtySections(SectionDirtyFlag.RENDER);
currentStaleErrorChunk.meshQueued = true;
let currentStaleErrorCount = 0;
const currentStaleErrorRenderer = {
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 3,
      cx: 0,
      cz: 0,
      chunk: currentStaleErrorChunk,
      schemaVersion: 2,
      sectionYs: [0],
    },
  ]]),
  onWorkerError() {
    currentStaleErrorCount += 1;
  },
};
Renderer.prototype.handleMeshWorkerMessage.call(currentStaleErrorRenderer, {
  type: "chunkMeshError",
  jobId: 3,
  cx: 0,
  cz: 0,
  schemaVersion: 1,
  error: "old schema failed",
});
assert.equal(currentStaleErrorCount, 0);
assert.equal(currentStaleErrorChunk.meshQueued, false);
assert.equal(currentStaleErrorChunk.getSection(0).renderDirty, true);
assert.equal(currentStaleErrorRenderer.meshJobs.size, 0);
assert.equal(currentStaleErrorRenderer.meshWorkerStats.staleResults, 1);
assert.equal(currentStaleErrorRenderer.meshWorkerStats.staleRequeueNeeded, 1);
assert.equal(currentStaleErrorRenderer.meshWorkerStats.staleCurrentJobResults, 1);

const completedStaleRenderer = {
  meshJobs: staleJobIdRenderer.meshJobs,
  completedMeshJobs: [],
};
Renderer.prototype.handleMeshWorkerMessage.call(completedStaleRenderer, {
  type: "chunkMeshed",
  jobId: 1,
  cx: 0,
  cz: 0,
  meshVersion: replacementChunk.meshVersion,
  sections: [],
});
assert.equal(completedStaleRenderer.completedMeshJobs.length, 0);
assert.equal(completedStaleRenderer.meshWorkerStats.staleResults, 1);
assert.equal(completedStaleRenderer.meshWorkerStats.staleRequeueNeeded, 0);
assert.equal(replacementChunk.meshQueued, true);
assert.equal(staleJobIdRenderer.meshJobs.size, 1);

const currentStaleResultWorld = new World(9190);
const currentStaleResultChunk = currentStaleResultWorld.ensureChunk(0, 0);
currentStaleResultChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
currentStaleResultChunk.clearDirty(SectionDirtyFlag.ALL);
currentStaleResultChunk.clearDirtySections(SectionDirtyFlag.ALL);
currentStaleResultChunk.setLifecycleState(ChunkLifecycleState.LIT);
currentStaleResultChunk.meshQueued = true;
const currentStaleResultWorkerMessages = [];
const currentStaleResultRenderer = {
  meshWorkerAvailable: true,
  meshWorker: {
    postMessage(message) {
      currentStaleResultWorkerMessages.push(message);
    },
  },
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 9,
      cx: 0,
      cz: 0,
      chunk: currentStaleResultChunk,
      schemaVersion: 1,
      meshVersion: 4,
      snapshotVersion: 6,
      sectionYs: [0],
    },
  ]]),
  completedMeshJobs: [],
  renderFrameIndex: 0,
  nextMeshJobId: 20,
};
Renderer.prototype.handleMeshWorkerMessage.call(currentStaleResultRenderer, {
  type: "chunkMeshed",
  jobId: 9,
  cx: 0,
  cz: 0,
  schemaVersion: 1,
  meshVersion: 3,
  snapshotVersion: 6,
  sectionYs: [0],
  sections: [],
});
assert.equal(currentStaleResultRenderer.completedMeshJobs.length, 0);
assert.equal(currentStaleResultRenderer.meshWorkerStats.staleResults, 1);
assert.equal(currentStaleResultRenderer.meshWorkerStats.staleRequeueNeeded, 1);
assert.equal(currentStaleResultRenderer.meshWorkerStats.staleCurrentJobResults, 1);
assert.equal(currentStaleResultRenderer.meshJobs.size, 0);
assert.equal(currentStaleResultChunk.meshQueued, false);
assert.equal(currentStaleResultChunk.getSection(0).renderDirty, true);
assert.equal(currentStaleResultRenderer.meshRetryCooldownFrames.get("0,0"), 1);
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(
    currentStaleResultRenderer,
    currentStaleResultWorld,
    currentStaleResultChunk,
  ),
  false,
);
assert.equal(currentStaleResultWorkerMessages.length, 0);
currentStaleResultRenderer.renderFrameIndex = 1;
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(
    currentStaleResultRenderer,
    currentStaleResultWorld,
    currentStaleResultChunk,
  ),
  true,
);
assert.equal(currentStaleResultWorkerMessages.length, 1);
assert.equal(currentStaleResultChunk.meshQueued, true);

const postFailureWorld = new World(9191);
const postFailureChunk = postFailureWorld.ensureChunk(0, 0);
postFailureChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
postFailureChunk.setLifecycleState(ChunkLifecycleState.LIT);
postFailureChunk.clearDirty(SectionDirtyFlag.LIGHT);
postFailureChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
const postFailureErrors = [];
const postFailureRenderer = {
  meshWorkerAvailable: true,
  meshWorker: {
    postMessage() {
      throw new Error("post failed");
    },
    terminate() {
      this.terminated = true;
    },
  },
  meshJobs: new Map(),
  nextMeshJobId: 1,
  onWorkerError(error) {
    postFailureErrors.push(error);
  },
  uploaded: 0,
  uploadChunk() {
    this.uploaded += 1;
  },
};
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(postFailureRenderer, postFailureWorld, postFailureChunk),
  false,
);
assert.equal(postFailureRenderer.uploaded, 0);
assert.equal(postFailureRenderer.meshWorkerAvailable, false);
assert.equal(postFailureRenderer.meshWorker, null);
assert.equal(postFailureChunk.meshQueued, false);
assert.equal(postFailureRenderer.meshJobs.size, 0);
assert.equal(postFailureErrors.length, 1);
assert.equal(postFailureRenderer.meshWorkerStats.failures, 1);

const unavailableChunk = postFailureWorld.ensureChunk(1, 0);
unavailableChunk.clearDirty(SectionDirtyFlag.LIGHT);
unavailableChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
const unavailableRenderer = {
  meshWorkerAvailable: false,
  meshWorker: null,
  uploaded: 0,
  uploadChunk() {
    this.uploaded += 1;
  },
};
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(unavailableRenderer, postFailureWorld, unavailableChunk),
  false,
);
assert.equal(unavailableRenderer.uploaded, 0);
assert.equal(unavailableRenderer.meshWorkerStats.unavailableAttempts, 1);
assert.equal(unavailableRenderer.meshWorkerStats.fallbackRuns, 0);

const visibleFallbackChunk = postFailureWorld.ensureChunk(2, 0);
visibleFallbackChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
visibleFallbackChunk.setLocal(1, 17, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
visibleFallbackChunk.setLifecycleState(ChunkLifecycleState.LIT);
visibleFallbackChunk.clearDirty(SectionDirtyFlag.LIGHT);
visibleFallbackChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
const visibleFallbackRenderer = {
  meshWorkerAvailable: false,
  meshWorker: null,
  requiredVisibleMeshFallbacksThisFrame: 0,
  uploaded: 0,
  uploadedOptions: null,
  uploadChunk(_world, _chunk, options) {
    this.uploaded += 1;
    this.uploadedOptions = options;
    return true;
  },
};
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(
    visibleFallbackRenderer,
    postFailureWorld,
    visibleFallbackChunk,
    {},
    { repairPriority: 1, requiredVisible: true, selectionClass: 2 },
  ),
  true,
);
assert.equal(visibleFallbackRenderer.uploaded, 1);
assert.deepEqual(visibleFallbackRenderer.uploadedOptions.sectionYs, [0]);
assert.equal(visibleFallbackRenderer.meshWorkerStats.unavailableAttempts, 1);
assert.equal(visibleFallbackRenderer.meshWorkerStats.fallbackRuns, 1);
assert.equal(visibleFallbackRenderer.meshWorkerStats.requiredVisibleFallbackRuns, 1);
assert.equal(visibleFallbackRenderer.meshWorkerStats.requiredVisibleFallbackSections, 1);

const secondVisibleFallbackChunk = postFailureWorld.ensureChunk(3, 0);
secondVisibleFallbackChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
secondVisibleFallbackChunk.setLifecycleState(ChunkLifecycleState.LIT);
secondVisibleFallbackChunk.clearDirty(SectionDirtyFlag.LIGHT);
secondVisibleFallbackChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(
    visibleFallbackRenderer,
    postFailureWorld,
    secondVisibleFallbackChunk,
    {},
    { repairPriority: 1, requiredVisible: true, selectionClass: 2 },
  ),
  false,
);
assert.equal(visibleFallbackRenderer.uploaded, 1);

class RecoveringWorker extends PoolMeshWorker {}
const recoveryRenderer = {
  MeshWorkerClass: RecoveringWorker,
  meshWorkerUrl: new URL("../src/render/chunkMeshingWorker.js", import.meta.url),
  meshWorkers: [],
  meshJobs: new Map(),
  meshWorkerStats: {},
  workerHardwareConcurrency: 1,
  maxMeshWorkers: 1,
  meshWorkerAvailable: false,
  meshWorker: null,
  renderFrameIndex: 10,
  meshWorkerRecoveryCooldownFrame: 0,
  onWorkerError() {},
};
Object.setPrototypeOf(recoveryRenderer, Renderer.prototype);
assert.equal(recoveryRenderer.recoverMeshWorkers(), true);
assert.equal(recoveryRenderer.meshWorkers.length, 1);
assert.equal(recoveryRenderer.meshWorkerStats.recoveryAttempts, 1);
assert.equal(recoveryRenderer.meshWorkerStats.recoverySuccesses, 1);
assert.equal(recoveryRenderer.meshWorkerStats.workerCount, 1);

class ThrowingWorker {
  constructor() {
    throw new Error("worker denied");
  }
}
const creationFailureRenderer = {
  MeshWorkerClass: ThrowingWorker,
  meshWorkerUrl: new URL("../src/render/chunkMeshingWorker.js", import.meta.url),
  meshWorkers: [],
  meshJobs: new Map(),
  meshWorkerStats: {},
  workerHardwareConcurrency: 1,
  maxMeshWorkers: 1,
  meshWorkerAvailable: false,
  meshWorker: null,
  renderFrameIndex: 20,
  meshWorkerRecoveryCooldownFrame: 0,
  onWorkerError() {},
};
Object.setPrototypeOf(creationFailureRenderer, Renderer.prototype);
assert.equal(creationFailureRenderer.recoverMeshWorkers(), false);
assert.equal(creationFailureRenderer.meshWorkerStats.recoveryAttempts, 1);
assert.equal(creationFailureRenderer.meshWorkerStats.recoverySuccesses, 0);
assert.equal(creationFailureRenderer.meshWorkerStats.creationFailures, 1);
assert.equal(creationFailureRenderer.meshWorkerStats.failures, 1);
assert.ok(creationFailureRenderer.meshWorkerRecoveryCooldownFrame > creationFailureRenderer.renderFrameIndex);

const provisionalUploadWorld = new World(9192);
const provisionalUploadChunk = provisionalUploadWorld.ensureChunk(0, 0);
provisionalUploadChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
provisionalUploadChunk.setLifecycleState(ChunkLifecycleState.LIT);
provisionalUploadChunk.renderState = { sections: [], opaque: { count: 0 }, transparent: { count: 0 }, naiveVertices: 0 };
provisionalUploadChunk.markSectionDirty(0, SectionDirtyFlag.LIGHT, SectionDirtyReason.LIGHT);
const provisionalUploadRenderer = {
  gl: {
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88E4,
    createBuffer() {
      return {};
    },
    bindBuffer() {},
    bufferData() {},
  },
  webglCapabilities: {},
  gpuTerrainBufferBytes: 0,
  gpuTerrainBufferCount: 0,
  renderedChunks: new Set(),
  renderFrameIndex: 1,
};
assert.equal(
  Renderer.prototype.uploadChunk.call(provisionalUploadRenderer, provisionalUploadWorld, provisionalUploadChunk, {
    sectionYs: [0],
    provisional: true,
  }),
  true,
);
assert.equal(
  provisionalUploadChunk.renderState.sections[0].provisional,
  true,
  "explicit provisional sync uploads preserve provisional render state",
);

replacementChunk.meshQueued = true;
const cancelRenderer = {
  meshJobs: new Map([[
    "0,0",
    {
      key: "0,0",
      jobId: 3,
      chunk: replacementChunk,
      meshVersion: replacementChunk.meshVersion,
    },
  ]]),
  completedMeshJobs: [
    { cx: 0, cz: 0, jobId: 3 },
    { cx: 1, cz: 0, jobId: 4 },
  ],
  preloadMeshResults: new Map([
    ["0,0", { jobId: 3 }],
    ["1,0", { jobId: 4 }],
  ]),
};
assert.equal(Renderer.prototype.cancelMeshJobForChunk.call(cancelRenderer, replacementChunk), true);
assert.equal(replacementChunk.meshQueued, false);
assert.equal(cancelRenderer.meshJobs.size, 0);
assert.deepEqual(cancelRenderer.completedMeshJobs, [{ cx: 1, cz: 0, jobId: 4 }]);
assert.equal(cancelRenderer.preloadMeshResults.has("0,0"), false);
assert.equal(cancelRenderer.preloadMeshResults.has("1,0"), true);

console.log("chunk meshing worker data tests ok");

function totalOpaqueFloats(result) {
  return (result.sections || []).reduce((total, section) => (
    total + new Float32Array(section.opaque).length
  ), 0);
}

function maxVertexField(vertices, offset) {
  let max = -Infinity;
  for (let index = offset; index < vertices.length; index += 9) {
    max = Math.max(max, vertices[index]);
  }
  return max;
}

function transferablesByteLength(transferables) {
  return transferables.reduce((total, buffer) => total + buffer.byteLength, 0);
}

function meshJobPayloadByteLength(message) {
  let bytes = 0;
  for (const section of message.sections) {
    bytes += bufferByteLength(section.blocks);
    bytes += bufferByteLength(section.metadata);
    bytes += bufferByteLength(section.skyLight);
    bytes += bufferByteLength(section.blockLight);
  }
  for (const slice of message.verticalSlices || []) {
    bytes += bufferByteLength(slice.blocks);
    bytes += bufferByteLength(slice.skyLight);
    bytes += bufferByteLength(slice.blockLight);
  }
  for (const buffer of Object.values(message.boundaries || {})) bytes += bufferByteLength(buffer);
  for (const buffer of Object.values(message.boundaryLights || {})) bytes += bufferByteLength(buffer);
  return bytes;
}

function messageSnapshotByteLength(message) {
  return meshJobPayloadByteLength(message);
}

function boundaryValue(message, side, y, offset) {
  return compactBoundaryValue(message.boundaries?.[side], message.boundaryYMin, y, offset);
}

function boundaryLightValue(message, key, y, offset) {
  return compactBoundaryValue(message.boundaryLights?.[key], message.boundaryYMin, y, offset);
}

function compactBoundaryValue(buffer, yMin, y, offset) {
  const view = new Uint8Array(buffer || 0);
  return view[(y - yMin) * CHUNK_SIZE + offset];
}

function bufferByteLength(buffer) {
  return buffer?.byteLength ?? 0;
}

function meshResultByteLength(message) {
  let bytes = 0;
  for (const section of message.sections || []) {
    bytes += section.opaque.byteLength;
    bytes += section.transparent.byteLength;
  }
  return bytes;
}

function createFakeUploadGl() {
  return {
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    createBuffer() {
      return {};
    },
    deleteBuffer() {},
    bindBuffer() {},
    bufferData(_target, data) {
      this.lastBufferBytes = data.byteLength;
    },
  };
}

function localChunkWorld(chunk, { skyLight = new Map(), blockLight = new Map() } = {}) {
  return {
    getBlock(x, y, z) {
      const lx = x - chunk.cx * CHUNK_SIZE;
      const lz = z - chunk.cz * CHUNK_SIZE;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return BlockId.AIR;
      return chunk.getLocal(lx, y, lz);
    },
    getSkyLight(x, y, z) {
      return skyLight.get(`${x},${y},${z}`) ?? 0;
    },
    getBlockLight(x, y, z) {
      return blockLight.get(`${x},${y},${z}`) ?? 0;
    },
  };
}

function noLightSamplingWorld(chunk) {
  return {
    ...localChunkWorld(chunk),
    getSkyLight() {
      throw new Error("unexpected light sampling");
    },
    getBlockLight() {
      throw new Error("unexpected light sampling");
    },
  };
}
