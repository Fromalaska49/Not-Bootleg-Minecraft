import assert from "node:assert/strict";
import { Renderer } from "../src/render/renderer.js";
import { BlockId } from "../src/world/blocks.js";
import { ChunkLifecycleState, SectionDirtyFlag } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

{
  const world = new World(99201);
  const chunk = world.ensureChunk(0, 0);
  chunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.clearDirty(SectionDirtyFlag.RENDER);
  chunk.clearDirtySections(SectionDirtyFlag.RENDER);
  chunk.meshQueued = true;
  const renderer = createStaleRenderer(chunk, {
    jobId: 7,
    meshVersion: 4,
    snapshotVersion: 6,
    schemaVersion: 1,
    sectionYs: [0],
  });
  renderer.preloadMeshResults.set("0,0", { message: { jobId: 7 } });
  let workerErrors = 0;
  renderer.onWorkerError = () => {
    workerErrors += 1;
  };

  Renderer.prototype.handleMeshWorkerMessage.call(renderer, {
    type: "chunkMeshError",
    jobId: 7,
    cx: 0,
    cz: 0,
    schemaVersion: 1,
    meshVersion: 3,
    snapshotVersion: 6,
    sectionYs: [0],
    error: "old mesh failed",
  });

  assert.equal(workerErrors, 0, "stale current-job errors are not surfaced as live worker failures");
  assert.equal(renderer.meshJobs.size, 0);
  assert.equal(chunk.meshQueued, false);
  assert.equal(chunk.getSection(0).renderDirty, true);
  assert.equal(renderer.meshWorkerStats.staleResults, 1);
  assert.equal(renderer.meshWorkerStats.staleRequeueNeeded, 1);
  assert.equal(renderer.meshWorkerStats.staleCurrentJobResults, 1);
  assert.equal(renderer.meshWorkerStats.staleOlderJobResults, 0);
  assert.equal(renderer.meshRetryCooldownFrames.get("0,0"), 1);
}

{
  const world = new World(992011);
  const chunk = world.ensureChunk(0, 0);
  chunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.clearDirty(SectionDirtyFlag.RENDER);
  chunk.clearDirtySections(SectionDirtyFlag.RENDER);
  chunk.clearDirty(SectionDirtyFlag.LIGHT);
  chunk.clearDirtySections(SectionDirtyFlag.LIGHT);
  chunk.meshQueued = true;
  const section = chunk.getSection(0);
  const renderer = createStaleRenderer(chunk, {
    jobId: 8,
    meshVersion: chunk.meshVersion,
    snapshotVersion: 6,
    schemaVersion: 1,
    sectionYs: [0],
    sectionVersions: [{
      sy: 0,
      version: section.renderVersion,
      geometryVersion: section.geometryVersion,
    }],
  });
  let workerErrors = 0;
  renderer.onWorkerError = () => {
    workerErrors += 1;
  };

  section.bumpRenderVersion();
  Renderer.prototype.handleMeshWorkerMessage.call(renderer, {
    type: "chunkMeshError",
    jobId: 8,
    cx: 0,
    cz: 0,
    schemaVersion: 1,
    meshVersion: chunk.meshVersion,
    snapshotVersion: 6,
    sectionYs: [0],
    error: "stale edited section failed",
  });

  assert.equal(workerErrors, 0, "section-stale current-job errors are recovered, not surfaced");
  assert.equal(renderer.meshJobs.size, 0);
  assert.equal(chunk.meshQueued, false);
  assert.equal(chunk.getSection(0).renderDirty, true);
  assert.equal(renderer.meshWorkerStats.failures, 0);
  assert.equal(renderer.meshWorkerStats.staleResults, 1);
  assert.equal(renderer.meshWorkerStats.staleRequeueNeeded, 1);
  assert.equal(renderer.meshWorkerStats.staleCurrentJobResults, 1);
  assert.equal(renderer.meshWorkerStats.staleOlderJobResults, 0);
}

{
  const world = new World(99202);
  const chunk = world.ensureChunk(0, 0);
  chunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.meshQueued = true;
  const renderer = createStaleRenderer(chunk, {
    jobId: 2,
    meshVersion: chunk.meshVersion,
    snapshotVersion: 6,
    schemaVersion: 1,
    sectionYs: [0],
  });
  renderer.completedMeshJobs.push({
    type: "chunkMeshed",
    jobId: 1,
    cx: 0,
    cz: 0,
    schemaVersion: 1,
    meshVersion: chunk.meshVersion,
    snapshotVersion: 6,
    sectionYs: [0],
    sections: [],
  });

  Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, { maxSections: 1, maxBytes: Infinity });

  assert.equal(chunk.meshQueued, true, "older stale messages do not clear the current replacement job");
  assert.equal(renderer.meshJobs.size, 1);
  assert.equal(renderer.meshWorkerStats.staleResults, 1);
  assert.equal(renderer.meshWorkerStats.staleRequeueNeeded, 0);
  assert.equal(renderer.meshWorkerStats.staleOlderJobResults, 1);
  assert.equal(renderer.meshRetryCooldownFrames?.has?.("0,0") ?? false, false);
}

{
  const world = new World(992021);
  const staleCurrentChunk = world.ensureChunk(0, 0);
  staleCurrentChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  staleCurrentChunk.clearDirty(SectionDirtyFlag.RENDER);
  staleCurrentChunk.clearDirtySections(SectionDirtyFlag.RENDER);
  staleCurrentChunk.meshQueued = true;
  const replacementChunk = world.ensureChunk(1, 0);
  replacementChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  replacementChunk.setLifecycleState(ChunkLifecycleState.LIT);
  replacementChunk.meshQueued = true;
  const renderer = createStaleRenderer(staleCurrentChunk, {
    jobId: 10,
    meshVersion: 4,
    snapshotVersion: 6,
    schemaVersion: 1,
    sectionYs: [0],
  });
  renderer.meshJobs.set("1,0", {
    key: "1,0",
    cx: 1,
    cz: 0,
    chunk: replacementChunk,
    jobId: 22,
    meshVersion: replacementChunk.meshVersion,
    snapshotVersion: 7,
    schemaVersion: 1,
    sectionYs: [0],
  });
  renderer.completedMeshJobs.push({
    type: "chunkMeshed",
    jobId: 21,
    cx: 1,
    cz: 0,
    schemaVersion: 1,
    meshVersion: replacementChunk.meshVersion,
    snapshotVersion: 7,
    sectionYs: [0],
    sections: [],
  });

  Renderer.prototype.handleMeshWorkerMessage.call(renderer, {
    type: "chunkMeshError",
    jobId: 10,
    cx: 0,
    cz: 0,
    schemaVersion: 1,
    meshVersion: 3,
    snapshotVersion: 6,
    sectionYs: [0],
    error: "stale current job failed during recovery",
  });

  assert.equal(staleCurrentChunk.meshQueued, false, "current stale job clears its queued flag");
  assert.equal(staleCurrentChunk.getSection(0).renderDirty, true, "current stale job leaves render work dirty");
  assert.equal(renderer.meshJobs.has("0,0"), false, "current stale job is removed");
  assert.equal(replacementChunk.meshQueued, true, "unrelated replacement job remains queued");
  assert.equal(renderer.meshJobs.has("1,0"), true, "unrelated replacement job remains active");

  Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, { maxSections: 1, maxBytes: Infinity });

  assert.equal(replacementChunk.meshQueued, true, "older stale result cannot clear the newer replacement job");
  assert.equal(renderer.meshJobs.has("1,0"), true, "older stale result cannot remove the newer replacement job");
  assert.equal(renderer.uploaded, 0, "stale recovery does not upload stale mesh payloads");
  assert.equal(renderer.meshWorkerStats.staleResults, 2);
  assert.equal(renderer.meshWorkerStats.staleRequeueNeeded, 1);
  assert.equal(renderer.meshWorkerStats.staleCurrentJobResults, 1);
  assert.equal(renderer.meshWorkerStats.staleOlderJobResults, 1);
  assert.equal(renderer.meshRetryCooldownFrames.get("0,0"), 1);
  assert.equal(renderer.meshRetryCooldownFrames?.has?.("1,0") ?? false, false);
}

{
  const world = new World(99203);
  const requiredChunk = world.ensureChunk(0, 0);
  requiredChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  requiredChunk.setLocal(1, 17, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  requiredChunk.setLifecycleState(ChunkLifecycleState.LIT);
  requiredChunk.clearDirty(SectionDirtyFlag.LIGHT);
  requiredChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
  const backgroundChunk = world.ensureChunk(1, 0);
  backgroundChunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  backgroundChunk.setLifecycleState(ChunkLifecycleState.LIT);
  backgroundChunk.clearDirty(SectionDirtyFlag.LIGHT);
  backgroundChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
  const renderer = {
    meshWorkerAvailable: false,
    meshWorker: null,
    requiredVisibleMeshFallbacksThisFrame: 0,
    uploaded: 0,
    uploadedSectionYs: [],
    uploadChunk(_world, _chunk, options) {
      this.uploaded += 1;
      this.uploadedSectionYs.push(options.sectionYs);
      return true;
    },
  };

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, backgroundChunk, {}, {
      requiredVisible: false,
      lane: "preload",
      repairPriority: 2,
      selectionClass: 3,
    }),
    false,
    "preload/background work never uses the required-visible fallback",
  );
  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, requiredChunk, {}, {
      requiredVisible: true,
      lane: "requiredVisible",
      repairPriority: 1,
      selectionClass: 2,
    }),
    true,
  );
  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, requiredChunk, {}, {
      requiredVisible: true,
      lane: "requiredVisible",
      repairPriority: 1,
      selectionClass: 2,
    }),
    false,
    "required-visible fallback runs at most once per frame",
  );
  assert.equal(renderer.uploaded, 1);
  assert.deepEqual(renderer.uploadedSectionYs, [[0]]);
  assert.equal(renderer.meshWorkerStats.unavailableAttempts, 3);
  assert.equal(renderer.meshWorkerStats.requiredVisibleFallbackRuns, 1);
  assert.equal(renderer.meshWorkerStats.requiredVisibleFallbackSections, 1);
}

{
  const world = new World(99204);
  const chunk = world.ensureChunk(0, 0);
  chunk.setLocal(1, 1, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.clearDirty(SectionDirtyFlag.LIGHT);
  chunk.clearDirtySections(SectionDirtyFlag.LIGHT);
  const renderer = {
    meshWorkerAvailable: false,
    meshWorker: null,
    requiredVisibleMeshFallbacksThisFrame: 0,
    uploaded: 0,
    uploadChunk(_world, _chunk, options) {
      this.uploaded += 1;
      assert.deepEqual(options.sectionYs, [0]);
      return true;
    },
  };

  assert.equal(
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, {}, {
      requiredVisible: true,
      lane: "requiredVisible",
      selectionClass: 2,
    }),
    true,
    "required-visible fallback does not require a separate visible repair priority",
  );
  assert.equal(renderer.uploaded, 1);
  assert.equal(renderer.meshWorkerStats.requiredVisibleFallbackRuns, 1);
}

console.log("mesh stale recovery tests ok");

function createStaleRenderer(chunk, job) {
  return {
    meshJobs: new Map([[
      `${chunk.cx},${chunk.cz}`,
      {
        key: `${chunk.cx},${chunk.cz}`,
        cx: chunk.cx,
        cz: chunk.cz,
        chunk,
        ...job,
      },
    ]]),
    completedMeshJobs: [],
    preloadMeshResults: new Map(),
    meshUploadCompletedScratch: [],
    meshUploadDeferred: [],
    renderFrameIndex: 0,
    uploaded: 0,
    uploadMeshResult() {
      this.uploaded += 1;
    },
  };
}
