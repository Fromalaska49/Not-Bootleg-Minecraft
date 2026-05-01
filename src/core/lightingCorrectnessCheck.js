import { WORLD_HEIGHT } from "./config.js";
import { BlockId } from "../world/blocks.js";
import { World, WORLDGEN_VERSION } from "../world/world.js";

export const LIGHTING_CORRECTNESS_CHECK_VERSION = 1;
export const LIGHTING_CHECK_DEFAULT_BUDGET = 64;
export const LIGHTING_CHECK_MAX_FRAMES = 512;

export const LIGHTING_KNOWN_INTENTIONAL_DIFFERENCES = Object.freeze([
  "Deferred boundary light entries for unloaded neighbor sections may remain queued until the neighbor arrives; they are tracked separately and are not light-array mismatches.",
]);

export const LIGHTING_CORRECTNESS_SCENARIOS = Object.freeze([
  scenario({
    id: "torch-placement-removal",
    label: "Torch Placement And Removal",
    coverage: ["torch", "block-light", "removal"],
    local(world, ctx) {
      loadChunks(world, [[0, 0]]);
      ctx.drain("initial-light");
      carveAirLine(world, [
        [1, 21, 1],
        [2, 21, 1],
        [3, 21, 1],
      ]);
      placeFloorTorch(world, 1, 21, 1);
      ctx.drain("torch-place");
      world.setBlock(1, 21, 1, BlockId.AIR);
      ctx.drain("torch-remove");
    },
    recovery(world) {
      loadChunks(world, [[0, 0]]);
      carveAirLine(world, [
        [1, 21, 1],
        [2, 21, 1],
        [3, 21, 1],
      ]);
      placeFloorTorch(world, 1, 21, 1);
      world.setBlock(1, 21, 1, BlockId.AIR);
    },
  }),
  scenario({
    id: "chunk-boundary-edit",
    label: "Chunk Boundary Light Edit",
    coverage: ["chunk-boundary", "block-light"],
    local(world, ctx) {
      loadChunks(world, [[0, 0], [1, 0]]);
      ctx.drain("initial-light");
      carveAirLine(world, [
        [15, 21, 1],
        [16, 21, 1],
        [17, 21, 1],
      ]);
      placeFloorTorch(world, 15, 21, 1);
      ctx.drain("chunk-boundary-torch");
    },
    recovery(world) {
      loadChunks(world, [[0, 0], [1, 0]]);
      carveAirLine(world, [
        [15, 21, 1],
        [16, 21, 1],
        [17, 21, 1],
      ]);
      placeFloorTorch(world, 15, 21, 1);
    },
  }),
  scenario({
    id: "section-boundary-edit",
    label: "Section Boundary Light Edit",
    coverage: ["section-boundary", "block-light"],
    local(world, ctx) {
      loadChunks(world, [[0, 0]]);
      ctx.drain("initial-light");
      carveAirLine(world, [
        [1, 32, 1],
        [2, 32, 1],
        [1, 33, 1],
        [2, 33, 1],
      ]);
      placeFloorTorch(world, 1, 32, 1);
      ctx.drain("section-boundary-torch");
    },
    recovery(world) {
      loadChunks(world, [[0, 0]]);
      carveAirLine(world, [
        [1, 32, 1],
        [2, 32, 1],
        [1, 33, 1],
        [2, 33, 1],
      ]);
      placeFloorTorch(world, 1, 32, 1);
    },
  }),
  scenario({
    id: "skylight-blocker",
    label: "Skylight Blocker",
    coverage: ["sky-light", "blocker"],
    local(world, ctx) {
      loadChunks(world, [[0, 0]]);
      ctx.drain("initial-light");
      const y = skyBlockerY(world, 3, 3);
      world.setBlock(3, y, 3, BlockId.STONE);
      ctx.drain("skylight-blocker");
    },
    recovery(world) {
      loadChunks(world, [[0, 0]]);
      world.setBlock(3, skyBlockerY(world, 3, 3), 3, BlockId.STONE);
    },
  }),
  scenario({
    id: "chunk-load-order",
    label: "Chunk Load Order",
    coverage: ["chunk-load-order", "chunk-boundary"],
    local(world, ctx) {
      loadChunks(world, [[1, 0], [0, 1], [0, 0]]);
      ctx.drain("reverse-load-order-light");
      carveAirLine(world, [
        [15, 21, 2],
        [16, 21, 2],
        [2, 21, 16],
      ]);
      placeFloorTorch(world, 15, 21, 2);
      ctx.drain("load-order-boundary-torch");
    },
    recovery(world) {
      loadChunks(world, [[0, 0], [1, 0], [0, 1]]);
      carveAirLine(world, [
        [15, 21, 2],
        [16, 21, 2],
        [2, 21, 16],
      ]);
      placeFloorTorch(world, 15, 21, 2);
    },
  }),
  scenario({
    id: "delayed-neighbor-arrival",
    label: "Delayed Neighbor Arrival",
    coverage: ["chunk-boundary", "deferred-boundary", "streaming"],
    local(world, ctx) {
      loadChunks(world, [[0, 0]]);
      ctx.drain("initial-source-chunk-light");
      carveAirLine(world, [[15, 21, 1]]);
      placeFloorTorch(world, 15, 21, 1);
      ctx.drain("deferred-boundary-before-neighbor");
      loadChunks(world, [[1, 0]]);
      carveAirLine(world, [[16, 21, 1], [17, 21, 1]]);
      ctx.drain("neighbor-arrival");
    },
    recovery(world) {
      loadChunks(world, [[0, 0], [1, 0]]);
      carveAirLine(world, [[15, 21, 1], [16, 21, 1], [17, 21, 1]]);
      placeFloorTorch(world, 15, 21, 1);
    },
  }),
]);

export function runLightingCorrectnessCheck({
  seed = 424242,
  budget = LIGHTING_CHECK_DEFAULT_BUDGET,
  maxFrames = LIGHTING_CHECK_MAX_FRAMES,
  scenarios = LIGHTING_CORRECTNESS_SCENARIOS,
} = {}) {
  const scenarioResults = scenarios.map((entry) => runLightingScenario(entry, {
    seed,
    budget,
    maxFrames,
  }));

  return {
    version: LIGHTING_CORRECTNESS_CHECK_VERSION,
    worldgenVersion: WORLDGEN_VERSION,
    seed,
    budget,
    maxFrames,
    passed: scenarioResults.every((result) => result.passed),
    scenarios: scenarioResults,
    knownIntentionalDifferences: [...LIGHTING_KNOWN_INTENTIONAL_DIFFERENCES],
  };
}

export function formatLightingCorrectnessReport(result) {
  const lines = [
    `Lighting correctness check v${result.version}`,
    `Worldgen version: ${result.worldgenVersion}`,
    `Seed: ${result.seed}`,
    `Budget: ${result.budget} light work items/frame`,
    `${result.passed ? "PASS" : "FAIL"} local lighting matches recovery relight for covered scenarios`,
    "",
    "Scenarios:",
  ];

  for (const entry of result.scenarios) {
    lines.push(`${entry.passed ? "PASS" : "FAIL"} ${entry.id} - ${entry.label}`);
    lines.push(`  coverage: ${entry.coverage.join(", ")}`);
    lines.push(`  frames: ${entry.profile.totalFrames}, processed: ${entry.profile.totalProcessed}, nodes: ${entry.profile.totalProcessedNodes}, sections: ${entry.profile.totalProcessedSections}`);
    lines.push(`  queues: max ${entry.profile.maxQueueBefore}, final ${entry.profile.finalQueue}, active boundary max ${entry.profile.maxBoundaryQueueBefore}, deferred boundary max ${entry.profile.maxDeferredBoundaryQueueBefore}, deferred final ${entry.profile.finalDeferredBoundaryQueue}, inactive boundary final ${entry.profile.finalInactiveBoundaryQueue}`);
    lines.push(`  cost: total ${formatMs(entry.profile.totalFrameMs)}, max ${formatMs(entry.profile.maxFrameMs)}`);
    lines.push(`  full relight calls in local path: ${entry.fullRelightCalls}`);
    if (entry.mismatches.length > 0) {
      for (const mismatch of entry.mismatches) {
        lines.push(`  mismatch ${mismatch.chunk}/${mismatch.sy ?? "-"} ${mismatch.type}: ${mismatch.detail}`);
      }
    }
    if (entry.profile.stalled) {
      lines.push("  warning: lighting drain stalled before reaching a stable queue state");
    }
  }

  lines.push("", "Known intentional differences:");
  for (const item of result.knownIntentionalDifferences) {
    lines.push(`- ${item}`);
  }

  return lines.join("\n");
}

function runLightingScenario(entry, { seed, budget, maxFrames }) {
  const localWorld = new World(seed);
  const recoveryWorld = new World(seed);
  const profile = createLightingProfile();
  let fullRelightCalls = 0;
  const originalRelight = localWorld.recomputeLoadedLight.bind(localWorld);
  localWorld.recomputeLoadedLight = (...args) => {
    fullRelightCalls += 1;
    return originalRelight(...args);
  };

  const context = {
    drain(label) {
      drainLighting(localWorld, profile, label, { budget, maxFrames });
    },
  };

  entry.local(localWorld, context);
  drainLighting(localWorld, profile, "final-drain", { budget, maxFrames });
  entry.recovery(recoveryWorld);
  recoveryWorld.recomputeLoadedLight({ reason: `lighting-check:${entry.id}`, countRecovery: false });

  const mismatches = compareLightArrays(localWorld, recoveryWorld);
  const localStats = localWorld.getLightStats();
  const recoveryStats = recoveryWorld.getLightStats();

  profile.finalQueue = localStats.queue;
  profile.finalBoundaryQueue = localStats.boundaryQueue;
  profile.finalDeferredBoundaryQueue = localStats.deferredBoundaryQueue;
  profile.finalInactiveBoundaryQueue = localStats.inactiveBoundaryQueue;

  return {
    id: entry.id,
    label: entry.label,
    coverage: entry.coverage,
    passed: mismatches.length === 0 &&
      fullRelightCalls === 0 &&
      !profile.stalled &&
      profile.maxProcessed <= budget,
    mismatches,
    fullRelightCalls,
    profile,
    localStats,
    recoveryStats,
  };
}

function createLightingProfile() {
  return {
    drains: [],
    totalFrames: 0,
    totalProcessed: 0,
    totalProcessedNodes: 0,
    totalProcessedSections: 0,
    maxProcessed: 0,
    maxProcessedNodes: 0,
    maxQueueBefore: 0,
    maxBlockQueueBefore: 0,
    maxSkyQueueBefore: 0,
    maxBoundaryQueueBefore: 0,
    maxDeferredBoundaryQueueBefore: 0,
    totalFrameMs: 0,
    maxFrameMs: 0,
    finalQueue: 0,
    finalBoundaryQueue: 0,
    finalDeferredBoundaryQueue: 0,
    finalInactiveBoundaryQueue: 0,
    stalled: false,
  };
}

function drainLighting(world, profile, label, { budget, maxFrames }) {
  const drain = {
    label,
    budget,
    frames: 0,
    totalProcessed: 0,
    totalProcessedNodes: 0,
    totalProcessedSections: 0,
    maxProcessed: 0,
    maxProcessedNodes: 0,
    maxQueueBefore: 0,
    maxBlockQueueBefore: 0,
    maxSkyQueueBefore: 0,
    maxBoundaryQueueBefore: 0,
    maxDeferredBoundaryQueueBefore: 0,
    totalFrameMs: 0,
    maxFrameMs: 0,
    stalled: false,
  };

  for (let frame = 0; frame < maxFrames; frame += 1) {
    const before = world.getLightStats();
    updateQueueProfile(drain, before);
    updateQueueProfile(profile, before);
    if (!hasReadyLightingWork(before)) break;

    const startedAt = nowMs();
    const processed = world.processLightingQueue(budget);
    const elapsed = nowMs() - startedAt;
    const after = world.getLightStats();

    drain.frames += 1;
    drain.totalProcessed += processed;
    drain.totalProcessedNodes += after.processedNodes;
    drain.totalProcessedSections += after.processedSections;
    drain.maxProcessed = Math.max(drain.maxProcessed, processed);
    drain.maxProcessedNodes = Math.max(drain.maxProcessedNodes, after.processedNodes);
    drain.totalFrameMs += elapsed;
    drain.maxFrameMs = Math.max(drain.maxFrameMs, elapsed);

    profile.totalFrames += 1;
    profile.totalProcessed += processed;
    profile.totalProcessedNodes += after.processedNodes;
    profile.totalProcessedSections += after.processedSections;
    profile.maxProcessed = Math.max(profile.maxProcessed, processed);
    profile.maxProcessedNodes = Math.max(profile.maxProcessedNodes, after.processedNodes);
    profile.totalFrameMs += elapsed;
    profile.maxFrameMs = Math.max(profile.maxFrameMs, elapsed);

    if (processed === 0 && after.skippedInactive <= 0 && hasReadyLightingWork(after)) {
      drain.stalled = true;
      profile.stalled = true;
      break;
    }
  }

  const finalStats = world.getLightStats();
  if (hasReadyLightingWork(finalStats)) {
    drain.stalled = true;
    profile.stalled = true;
  }
  profile.drains.push(drain);
  return drain;
}

function updateQueueProfile(target, stats) {
  target.maxQueueBefore = Math.max(target.maxQueueBefore, stats.queue);
  target.maxBlockQueueBefore = Math.max(target.maxBlockQueueBefore, stats.blockQueue);
  target.maxSkyQueueBefore = Math.max(target.maxSkyQueueBefore, stats.skyQueue);
  target.maxBoundaryQueueBefore = Math.max(target.maxBoundaryQueueBefore, stats.boundaryQueue);
  target.maxDeferredBoundaryQueueBefore = Math.max(target.maxDeferredBoundaryQueueBefore, stats.deferredBoundaryQueue ?? 0);
}

function hasReadyLightingWork(stats) {
  return stats.queue > 0 || stats.boundaryQueue > 0;
}

function compareLightArrays(localWorld, recoveryWorld) {
  const mismatches = [];
  const chunkKeys = [...new Set([
    ...localWorld.chunks.keys(),
    ...recoveryWorld.chunks.keys(),
  ])].sort(compareChunkKeyStrings);

  for (const key of chunkKeys) {
    const localChunk = localWorld.chunks.get(key);
    const recoveryChunk = recoveryWorld.chunks.get(key);
    if (!localChunk || !recoveryChunk) {
      mismatches.push({
        chunk: key,
        type: "chunk",
        detail: localChunk ? "missing recovery chunk" : "missing local chunk",
      });
      continue;
    }

    const sectionCount = Math.max(localChunk.sections.length, recoveryChunk.sections.length);
    for (let sy = 0; sy < sectionCount; sy += 1) {
      const localSection = localChunk.getSection(sy);
      const recoverySection = recoveryChunk.getSection(sy);
      if (!localSection || !recoverySection) {
        if (localSection || recoverySection) {
          mismatches.push({
            chunk: key,
            sy,
            type: "section",
            detail: localSection ? "missing recovery section" : "missing local section",
          });
        }
        continue;
      }

      const skyMismatch = firstArrayMismatch(localSection.skyLight, recoverySection.skyLight);
      if (skyMismatch) {
        mismatches.push({
          chunk: key,
          sy,
          type: "sky",
          detail: skyMismatch,
        });
      }

      const blockMismatch = firstArrayMismatch(localSection.blockLight, recoverySection.blockLight);
      if (blockMismatch) {
        mismatches.push({
          chunk: key,
          sy,
          type: "block",
          detail: blockMismatch,
        });
      }
    }
  }

  return mismatches;
}

function firstArrayMismatch(a, b) {
  if (a.length !== b.length) return `length ${a.length} != ${b.length}`;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return `byte ${index}: ${a[index]} != ${b[index]}`;
  }
  return null;
}

function scenario(definition) {
  return Object.freeze({
    id: definition.id,
    label: definition.label,
    coverage: Object.freeze([...definition.coverage]),
    local: definition.local,
    recovery: definition.recovery,
  });
}

function loadChunks(world, coords) {
  for (const [cx, cz] of coords) {
    world.ensureChunk(cx, cz);
  }
}

function carveAirLine(world, coords) {
  for (const [x, y, z] of coords) {
    world.setBlock(x, y, z, BlockId.AIR);
  }
}

function placeFloorTorch(world, x, y, z) {
  world.setBlock(x, y - 1, z, BlockId.STONE);
  world.setBlock(x, y, z, BlockId.AIR);
  if (!world.placeBlock(x, y, z, BlockId.TORCH, undefined, { normal: [0, 1, 0] })) {
    throw new Error(`failed to place floor torch at ${x},${y},${z}`);
  }
}

function skyBlockerY(world, x, z) {
  return Math.min(WORLD_HEIGHT - 2, Math.max(96, world.heightAt(x, z) + 16));
}

function compareChunkKeyStrings(a, b) {
  const [ax, az] = a.split(",").map(Number);
  const [bx, bz] = b.split(",").map(Number);
  return ax - bx || az - bz;
}

function nowMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function formatMs(value) {
  return `${Number(value || 0).toFixed(3)} ms`;
}
