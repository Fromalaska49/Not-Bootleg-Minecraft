import assert from "node:assert/strict";
import { CHUNK_SIZE, WORLD_HEIGHT } from "../src/core/config.js";
import { meshChunkMessage } from "../src/render/chunkMeshingWorker.js";
import { Renderer, canMeshChunk } from "../src/render/renderer.js";
import { BlockId } from "../src/world/blocks.js";
import { ChunkLifecycleState, SectionDirtyFlag } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

const BOUNDED_RENDER_FRAMES = 4;
const BOUNDED_LIGHT_FRAMES = 128;

{
  const { world, chunk } = createCleanMeshedWorld(97001);
  const renderer = createRegressionRenderer();
  const sy = sectionY(200);

  assert.equal(world.setBlock(1, 200, 1, BlockId.CRAFTING_TABLE, undefined, {
    allowChunkGeneration: false,
  }), true);
  const frames = runMeshUntil(renderer, world, chunk, {
    maxFrames: BOUNDED_RENDER_FRAMES,
  });

  assert.ok(frames <= BOUNDED_RENDER_FRAMES, "placed-block geometry uploads within the edit latency bound");
  assert.equal(world.getBlock(1, 200, 1), BlockId.CRAFTING_TABLE);
  assert.equal(sectionHasGeometry(chunk, sy), true, "placed block is visible in the uploaded section mesh");
  assert.equal(chunk.getEditRenderLatencyStats().pending, 0);
  assert.ok(chunk.getEditRenderLatencyStats().lastTotalLatencyFrames <= BOUNDED_RENDER_FRAMES);
}

{
  const world = new World(97002);
  const chunk = world.ensureChunk(0, 0);
  const sy = sectionY(220);
  chunk.setLocal(1, 220, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.clearDirty(SectionDirtyFlag.LIGHT);
  chunk.clearDirtySections(SectionDirtyFlag.LIGHT);
  const renderer = createRegressionRenderer();
  assert.ok(
    runMeshUntil(renderer, world, chunk, {
      maxFrames: BOUNDED_RENDER_FRAMES,
      maxSections: 2,
    }) <= BOUNDED_RENDER_FRAMES,
  );
  assert.equal(sectionHasGeometry(chunk, sy), true);
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
  world.clearLightUpdateQueue();

  assert.equal(world.setBlock(1, 220, 1, BlockId.AIR, undefined, {
    allowChunkGeneration: false,
  }), true);
  const frames = runMeshUntil(renderer, world, chunk, {
    maxFrames: BOUNDED_RENDER_FRAMES,
  });

  assert.ok(frames <= BOUNDED_RENDER_FRAMES, "sky-exposed break uploads within the edit latency bound");
  assert.equal(world.getBlock(1, 220, 1), BlockId.AIR);
  assert.equal(sectionHasGeometry(chunk, sy), false, "removed sky-exposed block disappears from the section mesh");
  assert.equal(chunk.getEditRenderLatencyStats().pending, 0);
}

{
  const { world, chunk } = createCleanMeshedWorld(97003);
  const renderer = createRegressionRenderer();
  const sy = sectionY(200);
  chunk.setLocal(1, 199, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
  world.clearLightUpdateQueue();

  assert.equal(world.setBlock(1, 200, 1, BlockId.TORCH, undefined, {
    allowChunkGeneration: false,
  }), true);
  assert.ok(world.getLightStats({ includeExpensive: false }).interactiveQueue > 0);
  assert.equal(world.getBlockLight(2, 200, 1), 0, "torch neighbor light has not finalized before queue processing");

  const frames = runMeshUntil(renderer, world, chunk, {
    maxFrames: BOUNDED_RENDER_FRAMES,
  });
  assert.ok(frames <= BOUNDED_RENDER_FRAMES, "torch geometry uploads before final light propagation");
  assert.equal(sectionHasGeometry(chunk, sy), true, "torch is visible in a provisional mesh");
  assert.equal(chunk.renderState.sections[sy].provisional, true);
  assert.ok(world.getLightStats({ includeExpensive: false }).interactiveQueue > 0);

  const lightFrames = drainLightingFrames(world, {
    maxFrames: BOUNDED_LIGHT_FRAMES,
    budget: 16,
  });
  assert.ok(lightFrames <= BOUNDED_LIGHT_FRAMES, "torch lighting finalizes within the bounded regression window");
  assert.equal(world.getLightStats({ includeExpensive: false }).interactiveQueue, 0);
  assert.equal(world.getBlockLight(1, 200, 1), 14);
  assert.ok(world.getBlockLight(2, 200, 1) > 0, "torch light propagates after geometry is already visible");
}

{
  const world = new World(97004);
  const chunk = world.ensureChunk(1, 0);
  const renderer = createRegressionRenderer();
  chunk.setLocal(1, 80, 1, BlockId.STONE, undefined, SectionDirtyFlag.RENDER);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.clearDirty(SectionDirtyFlag.LIGHT);
  chunk.clearDirtySections(SectionDirtyFlag.LIGHT);

  assert.equal(canMeshChunk(chunk, { world }), true);
  const frames = runMeshUntil(renderer, world, chunk, {
    maxFrames: BOUNDED_RENDER_FRAMES,
    maxSections: 2,
  });

  assert.ok(frames <= BOUNDED_RENDER_FRAMES, "newly ready streaming chunk uploads within the bounded render window");
  assert.equal(chunk.renderState?.sections?.[sectionY(80)] != null, true);
  assert.equal(chunk.meshQueued, false);
}

{
  const world = new World(97005);
  world.ensureChunk(0, 0);
  world.ensureChunk(1, 0);
  world.processLightingQueue(Infinity);
  world.clearLightUpdateQueue();
  assert.equal(world.enqueueLightSection(1, 0, 0), true);
  assert.ok(world.getLightStats({ includeExpensive: false }).backgroundQueue > 0);

  for (let index = 0; index < 4; index += 1) {
    assert.equal(world.setBlock(1 + index, 200, 1, BlockId.STONE), true);
  }

  let frames = 0;
  let processedInteractive = 0;
  while (
    frames < BOUNDED_LIGHT_FRAMES &&
    world.getLightStats({ includeExpensive: false }).interactiveQueue > 0
  ) {
    world.processLightingQueue(64, { priorityPosition: [0, 200, 0] });
    processedInteractive += world.getLightStats({ includeExpensive: false }).processedInteractive;
    frames += 1;
  }

  assert.ok(processedInteractive > 0, "interactive edit lighting receives work while streaming queues are present");
  assert.equal(world.getLightStats({ includeExpensive: false }).interactiveQueue, 0);
  assert.ok(frames <= BOUNDED_LIGHT_FRAMES, "repeated edit lighting does not starve behind streaming work");
}

{
  const { world, chunk } = createCleanMeshedWorld(97007);
  const renderer = createRegressionRenderer();
  const sy = sectionY(200);
  world.ensureChunk(1, 0);
  world.processLightingQueue(Infinity);
  world.clearLightUpdateQueue();
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
  world.requestChunk(0, 1);
  assert.equal(world.enqueueLightSection(1, 0, 0), true);
  assert.ok(world.generationQueue.length > 0, "streaming generation queue is active during the edit");
  assert.ok(world.getLightStats({ includeExpensive: false }).backgroundQueue > 0);

  assert.equal(world.setBlock(2, 200, 2, BlockId.CRAFTING_TABLE, undefined, {
    allowChunkGeneration: false,
  }), true);
  const frames = runMeshUntil(renderer, world, chunk, {
    maxFrames: BOUNDED_RENDER_FRAMES,
  });
  const latency = chunk.getEditRenderLatencyStats();

  assert.ok(frames <= BOUNDED_RENDER_FRAMES, "block edit renders within the bound while streaming work is queued");
  assert.equal(sectionHasGeometry(chunk, sy), true);
  assert.equal(latency.pending, 0);
  assert.ok(latency.meshQueuedFrame >= latency.editFrame, "edit-to-render diagnostics record mesh queue frame");
  assert.ok(latency.meshUploadedFrame >= latency.meshQueuedFrame, "edit-to-render diagnostics record upload frame");
  assert.ok(latency.lastTotalLatencyFrames <= BOUNDED_RENDER_FRAMES);
}

{
  const localWorld = new World(97006);
  const recoveryWorld = new World(97006);
  localWorld.ensureChunk(0, 0);
  recoveryWorld.ensureChunk(0, 0);
  localWorld.processLightingQueue(Infinity);
  recoveryWorld.recomputeLoadedLight({ reason: "phase-8-baseline", countRecovery: false });
  localWorld.clearLightUpdateQueue();

  const skyX = 6;
  const skyZ = 6;
  const skyY = Math.min(WORLD_HEIGHT - 2, localWorld.heightAt(skyX, skyZ) + 16);
  const torchSupportY = 199;
  const torchY = 200;
  const editOperations = [
    [skyX, skyY, skyZ, BlockId.STONE],
    [skyX, skyY, skyZ, BlockId.AIR],
    [1, torchSupportY, 1, BlockId.STONE],
    [1, torchY, 1, BlockId.TORCH],
  ];

  for (const [x, y, z, id] of editOperations) {
    assert.equal(localWorld.setBlock(x, y, z, id), true);
    assert.equal(recoveryWorld.setBlock(x, y, z, id), true);
  }
  localWorld.processLightingQueue(Infinity);
  recoveryWorld.recomputeLoadedLight({ reason: "phase-8-edit-comparison", countRecovery: false });

  compareLightingColumns(localWorld, recoveryWorld, [
    [skyX, skyZ],
    [skyX + 1, skyZ],
    [1, 1],
    [2, 1],
    [CHUNK_SIZE - 1, 1],
  ]);
}

console.log("edit render regression tests ok");

function createCleanMeshedWorld(seed) {
  const world = new World(seed);
  const chunk = world.ensureChunk(0, 0);
  world.clearLightUpdateQueue();
  chunk.setLifecycleState(ChunkLifecycleState.MESHED);
  chunk.renderState = {
    sections: [],
    opaque: { count: 0 },
    transparent: { count: 0 },
    naiveVertices: 0,
  };
  chunk.clearDirty(SectionDirtyFlag.ALL);
  chunk.clearDirtySections(SectionDirtyFlag.ALL);
  return { world, chunk };
}

function runMeshUntil(renderer, world, chunk, {
  maxFrames = BOUNDED_RENDER_FRAMES,
  maxSections = 1,
  maxBytes = Infinity,
  meshOptions = {},
} = {}) {
  for (let frame = 1; frame <= maxFrames; frame += 1) {
    world.setRenderLatencyFrame(frame);
    renderer.renderFrameIndex = frame;
    Renderer.prototype.queueOrBuildChunkMesh.call(renderer, world, chunk, meshOptions);
    const posted = renderer.meshWorker.messages.shift();
    if (posted) {
      const result = meshChunkMessage(posted.message).message;
      Renderer.prototype.handleMeshWorkerMessage.call(renderer, result);
    }
    Renderer.prototype.applyCompletedMeshJobs.call(renderer, world, { maxSections, maxBytes });
    if (!chunk.meshQueued && !chunk.hasDirtySections?.(SectionDirtyFlag.RENDER)) return frame;
  }
  return maxFrames + 1;
}

function drainLightingFrames(world, { maxFrames = BOUNDED_LIGHT_FRAMES, budget = 4 } = {}) {
  let frames = 0;
  while (frames < maxFrames && world.getLightStats({ includeExpensive: false }).queue > 0) {
    world.processLightingQueue(budget, { priorityPosition: [0, 200, 0] });
    frames += 1;
  }
  return frames;
}

function createRegressionRenderer() {
  return {
    gl: createFakeUploadGl(),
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
    uploadMeshResult: Renderer.prototype.uploadMeshResult,
  };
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
    bufferData() {},
  };
}

function sectionY(y) {
  return Math.floor(y / 16);
}

function sectionHasGeometry(chunk, sy) {
  const section = chunk.renderState?.sections?.[sy] ?? null;
  return ((section?.opaque?.count ?? 0) + (section?.transparent?.count ?? 0)) > 0;
}

function compareLightingColumns(localWorld, recoveryWorld, columns) {
  for (const [x, z] of columns) {
    for (let y = 0; y < WORLD_HEIGHT; y += 1) {
      assert.equal(
        localWorld.getSkyLight(x, y, z),
        recoveryWorld.getSkyLight(x, y, z),
        `local skylight matches recovery at ${x},${y},${z}`,
      );
      assert.equal(
        localWorld.getBlockLight(x, y, z),
        recoveryWorld.getBlockLight(x, y, z),
        `local block light matches recovery at ${x},${y},${z}`,
      );
    }
  }
}
