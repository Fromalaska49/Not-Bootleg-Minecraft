import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { INITIAL_CHUNK_RADIUS } from "../src/core/config.js";
import { collectInitialWorldLoadProgress } from "../src/core/initialWorldLoad.js";
import { World } from "../src/world/world.js";

const STARTUP_LIGHTING_SEED = 9876;
const STARTUP_LIGHTING_POSITION = Object.freeze([0, 64, 0]);
const STARTUP_LIGHTING_DIRECTION = Object.freeze([0, 0, 1]);
const STARTUP_LIGHTING_BUDGET = 128;
const STARTUP_LIGHTING_MAX_FRAMES = 450;

const result = measureStartupLightingPass();

console.log(
  `startup lighting performance seed ${result.seed} budget ${result.budget}: ` +
  `${result.frames}/${STARTUP_LIGHTING_MAX_FRAMES} frames, ` +
  `${result.elapsedMs.toFixed(2)} ms, processed ${result.processed}, ` +
  `lit ${result.litChunks}/${result.totalChunks}, ` +
  `max queue ${result.maxQueue}, max sky ${result.maxSkyQueue}, ` +
  `deferred boundary ${result.deferredBoundaryQueue}`,
);

assert.equal(result.totalChunks, 9);
assert.equal(result.litChunks, result.totalChunks);
assert.ok(result.processed > 0);
assert.ok(
  result.frames <= STARTUP_LIGHTING_MAX_FRAMES,
  `startup lighting took ${result.frames} frames; expected <= ${STARTUP_LIGHTING_MAX_FRAMES}`,
);
assert.equal(result.queue, 0);
assert.equal(result.sectionQueue, 0);
assert.equal(result.blockQueue, 0);
assert.equal(result.skyQueue, 0);
assert.equal(result.boundaryQueue, 0);

function measureStartupLightingPass({
  seed = STARTUP_LIGHTING_SEED,
  position = STARTUP_LIGHTING_POSITION,
  priorityDirection = STARTUP_LIGHTING_DIRECTION,
  budget = STARTUP_LIGHTING_BUDGET,
  maxFrames = STARTUP_LIGHTING_MAX_FRAMES,
} = {}) {
  const world = new World(seed);
  const startedAt = performance.now();
  world.ensureChunksAround(position, INITIAL_CHUNK_RADIUS, Infinity, {
    priorityDirection,
  });
  const decorated = world.processDecorationQueue(Infinity, {
    priorityPosition: position,
    priorityDirection,
  });
  assert.equal(decorated, 9);

  let progress = collectInitialWorldLoadProgress({
    world,
    position,
    radius: INITIAL_CHUNK_RADIUS,
    renderStats: {},
  });
  let frames = 0;
  let processed = 0;
  let maxQueue = 0;
  let maxSkyQueue = 0;
  let maxBlockQueue = 0;
  let maxSectionQueue = 0;
  let stats = world.getLightStats({ includeExpensive: false });

  while (frames < maxFrames && (progress.litChunks < progress.totalChunks || stats.queue > 0)) {
    const before = stats;
    maxQueue = Math.max(maxQueue, before.queue);
    maxSkyQueue = Math.max(maxSkyQueue, before.skyQueue);
    maxBlockQueue = Math.max(maxBlockQueue, before.blockQueue);
    maxSectionQueue = Math.max(maxSectionQueue, before.sectionQueue);

    const frameProcessed = world.processLightingQueue(budget, {
      priorityPosition: position,
      priorityDirection,
    });
    processed += frameProcessed;
    frames += 1;
    progress = collectInitialWorldLoadProgress({
      world,
      position,
      radius: INITIAL_CHUNK_RADIUS,
      renderStats: {},
    });
    stats = world.getLightStats({ includeExpensive: false });

    assert.ok(
      frameProcessed > 0 || progress.litChunks === progress.totalChunks,
      `startup lighting stalled at frame ${frames} with ${progress.litChunks}/${progress.totalChunks} chunks lit`,
    );
  }

  return {
    seed,
    budget,
    frames,
    processed,
    elapsedMs: performance.now() - startedAt,
    litChunks: progress.litChunks,
    totalChunks: progress.totalChunks,
    maxQueue,
    maxSkyQueue,
    maxBlockQueue,
    maxSectionQueue,
    queue: stats.queue,
    sectionQueue: stats.sectionQueue,
    blockQueue: stats.blockQueue,
    skyQueue: stats.skyQueue,
    boundaryQueue: stats.boundaryQueue,
    deferredBoundaryQueue: stats.deferredBoundaryQueue ?? 0,
  };
}
