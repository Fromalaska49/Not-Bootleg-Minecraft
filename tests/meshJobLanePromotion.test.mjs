import assert from "node:assert/strict";
import { meshChunkMessage } from "../src/render/chunkMeshingWorker.js";
import { Renderer } from "../src/render/renderer.js";
import { BlockId } from "../src/world/blocks.js";
import { ChunkLifecycleState, SectionDirtyFlag } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

const world = new World(98007);
const chunk = world.ensureChunk(0, 0);
chunk.setLocal(1, 80, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
chunk.setLifecycleState(ChunkLifecycleState.LIT);
chunk.clearDirty(SectionDirtyFlag.LIGHT);
chunk.clearDirtySections(SectionDirtyFlag.LIGHT);

const renderer = {
  meshWorkerAvailable: true,
  meshWorker: {
    messages: [],
    postMessage(message, transferables) {
      this.messages.push({ message, transferables });
    },
  },
  meshJobs: new Map(),
  completedMeshJobs: [],
  nextMeshJobId: 1,
  renderFrameIndex: 0,
  renderedChunks: new Set(),
};

assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, { lane: "preload" }),
  true,
);
const preloadJob = renderer.meshJobs.get("0,0");
assert.equal(preloadJob.lane, "preload");
assert.equal(preloadJob.requestedLane, "preload");
assert.equal(preloadJob.requiredVisible, false);

assert.equal(
  Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
    requiredVisible: true,
    lane: "requiredVisible",
    selectionClass: 2,
    repairPriority: 1,
  }),
  false,
);
const promotedJob = renderer.meshJobs.get("0,0");
assert.equal(promotedJob, preloadJob);
assert.equal(promotedJob.lane, "requiredVisible");
assert.equal(promotedJob.requestedLane, "preload");
assert.equal(promotedJob.requiredVisible, true);
assert.equal(promotedJob.selectionClass, 2);
assert.equal(promotedJob.repairPriority, 1);
assert.equal(renderer.meshWorker.messages.length, 1, "required-visible promotion does not queue a duplicate mesh job");

const promotedResult = meshChunkMessage(renderer.meshWorker.messages[0].message).message;
Renderer.prototype.handleMeshWorkerMessage.call(renderer, promotedResult);
assert.equal(renderer.completedMeshJobs.length, 1);
assert.equal(renderer.completedMeshJobs[0].requestedWorkLane, "preload");
assert.equal(renderer.completedMeshJobs[0].workLane, "requiredVisible");

console.log("mesh job lane promotion tests ok");
