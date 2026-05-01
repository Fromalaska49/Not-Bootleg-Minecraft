import assert from "node:assert/strict";
import {
  ChunkActivityClass,
  ChunkLoadingScope,
  canMeshUploadChunk,
  canRenderEntitiesInChunk,
  canRunLightingForChunk,
  canSimulateChunk,
  canTraverseForRender,
  chunkActivityClassForLoadingScope,
  classifyChunkActivityOffset,
  classifyChunkLoadingScopeForPosition,
  classifyChunkPreloadOffset,
  createLazyPreloadPlan,
  describeChunkActivityOffset,
  isHardScopeChunk,
  isPreloadScopeChunk,
  isRetainedChunk,
  isChunkPreloadOffset,
  isChunkPreloadScopeOffset,
  resolveChunkActivityTransition,
  writeChunkActivityHint,
  writeChunkPreloadDirection,
} from "../src/core/chunkPreload.js";
import { Chunk } from "../src/world/chunk.js";

const direction = [0, 0, 0];

assert.equal(
  writeChunkPreloadDirection(direction, {
    lookDirection: [0, 0, 1],
    velocity: [0, 0, 0],
  }),
  "look",
);
assert.deepEqual(direction.map((value) => Math.round(value * 1000) / 1000), [0, 0, 1]);

assert.equal(
  writeChunkPreloadDirection(direction, {
    lookDirection: [0, 0, 1],
    velocity: [1, 0, 0],
    lookWeight: 0,
  }),
  "movement",
);
assert.deepEqual(direction.map((value) => Math.round(value * 1000) / 1000), [1, 0, 0]);

assert.equal(
  writeChunkPreloadDirection(direction, {
    lookDirection: [0, 0, 1],
    velocity: [1, 0, 0],
  }),
  "movement+look",
);
assert.ok(direction[0] > direction[2], "movement should dominate look direction");
assert.ok(direction[2] > 0, "look direction should still bias the preload cone");

assert.equal(isChunkPreloadOffset(2, 0, 2, 2, [1, 0, 0]), false, "hard radius is not preload");
assert.equal(isChunkPreloadOffset(3, 0, 2, 2, [1, 0, 0]), true, "ahead ring is preload");
assert.equal(isChunkPreloadOffset(0, 3, 2, 2, [1, 0, 0]), false, "sideways chunks outside FoV are skipped");
assert.equal(isChunkPreloadOffset(-3, 0, 2, 2, [1, 0, 0]), false, "behind chunks are skipped");
assert.equal(isChunkPreloadOffset(5, 0, 2, 2, [1, 0, 0]), false, "outside preload radius is skipped");
assert.equal(isChunkPreloadOffset(3, 0, 2, 2, null), false, "missing direction does not create directional preload");

assert.equal(
  classifyChunkPreloadOffset(0, 0, 2, 2, [1, 0, 0], { inHardScope: true }),
  ChunkLoadingScope.HARD,
  "hard scope is never preload",
);
assert.equal(
  classifyChunkPreloadOffset(3, 0, 2, 2, [1, 0, 0]),
  ChunkLoadingScope.ADJACENT_PRELOAD,
  "first ring outside hard scope is adjacent preload",
);
assert.equal(
  classifyChunkPreloadOffset(2, 2, 2, 2, [1, 0, 0], { inHardScope: false }),
  ChunkLoadingScope.ADJACENT_PRELOAD,
  "chunks outside circular hard scope but inside the square radius are still adjacent preload",
);
assert.equal(
  classifyChunkPreloadOffset(4, 0, 2, 2, [1, 0, 0]),
  ChunkLoadingScope.DIRECTIONAL_PRELOAD,
  "farther ahead within preload radius is directional preload",
);
assert.equal(
  classifyChunkPreloadOffset(-4, 0, 2, 2, [1, 0, 0]),
  ChunkLoadingScope.RETAINED,
  "old opposite-direction preload demotes to retained scope",
);
assert.equal(
  classifyChunkPreloadOffset(4, 0, 2, 2, null),
  ChunkLoadingScope.RETAINED,
  "outer-ring chunks without direction or FOV signal remain retained",
);
assert.equal(isChunkPreloadScopeOffset(3, 0, 2, 2, [1, 0, 0]), true);
assert.equal(isChunkPreloadScopeOffset(-4, 0, 2, 2, [1, 0, 0]), false);

assert.equal(
  classifyChunkPreloadOffset(4, 1, 2, 2, null, {
    priorityContext: {
      centerViewDx: 4,
      centerViewDz: 1,
      centerViewRadius: 0,
      forwardRadius: 2,
    },
  }),
  ChunkLoadingScope.DIRECTIONAL_PRELOAD,
  "center-view scoring can keep a preload candidate without movement direction",
);
assert.equal(
  classifyChunkPreloadOffset(4, 1, 2, 2, [0, 0, 1], {
    priorityContext: {
      centerViewDx: 4,
      centerViewDz: 1,
      centerViewRadius: 0,
      forwardRadius: 2,
    },
  }),
  ChunkLoadingScope.DIRECTIONAL_PRELOAD,
  "center-view scoring can keep a preload candidate even outside the movement cone",
);

assert.equal(chunkActivityClassForLoadingScope(ChunkLoadingScope.HARD), ChunkActivityClass.HARD);
assert.equal(
  chunkActivityClassForLoadingScope(ChunkLoadingScope.ADJACENT_PRELOAD),
  ChunkActivityClass.PRELOAD,
);
assert.equal(
  chunkActivityClassForLoadingScope(ChunkLoadingScope.DIRECTIONAL_PRELOAD),
  ChunkActivityClass.PRELOAD,
);
assert.equal(chunkActivityClassForLoadingScope(ChunkLoadingScope.RETAINED), ChunkActivityClass.RETAINED);
assert.equal(chunkActivityClassForLoadingScope(ChunkLoadingScope.OUTSIDE), ChunkActivityClass.INACTIVE);
assert.equal(
  classifyChunkActivityOffset(0, 0, 2, 2, [1, 0, 0], { inHardScope: true }),
  ChunkActivityClass.HARD,
  "hard scope maps to required active terrain work",
);
assert.equal(
  classifyChunkActivityOffset(3, 0, 2, 2, [1, 0, 0]),
  ChunkActivityClass.PRELOAD,
  "adjacent preload maps to optional preload activity",
);
assert.equal(
  classifyChunkActivityOffset(4, 0, 2, 2, [1, 0, 0]),
  ChunkActivityClass.PRELOAD,
  "directional preload maps to optional preload activity",
);
assert.equal(
  classifyChunkActivityOffset(-4, 0, 2, 2, [1, 0, 0]),
  ChunkActivityClass.RETAINED,
  "demoted preload maps to retained activity",
);
assert.equal(
  classifyChunkActivityOffset(5, 0, 2, 2, [1, 0, 0]),
  ChunkActivityClass.INACTIVE,
  "chunks outside retained scope are inactive",
);
assert.deepEqual(
  resolveChunkActivityTransition(ChunkActivityClass.HARD, ChunkLoadingScope.ADJACENT_PRELOAD, {
    demotePreviousHardToRetained: true,
  }),
  {
    previousActivityClass: ChunkActivityClass.HARD,
    activityClass: ChunkActivityClass.RETAINED,
    loadingScope: ChunkLoadingScope.RETAINED,
  },
  "hard chunks leaving render scope demote to retained before optional preload work",
);
assert.deepEqual(
  resolveChunkActivityTransition(ChunkActivityClass.PRELOAD, ChunkLoadingScope.ADJACENT_PRELOAD, {
    demotePreviousHardToRetained: true,
  }),
  {
    previousActivityClass: ChunkActivityClass.PRELOAD,
    activityClass: ChunkActivityClass.PRELOAD,
    loadingScope: ChunkLoadingScope.ADJACENT_PRELOAD,
  },
  "existing preload chunks remain optional preload candidates",
);
assert.deepEqual(
  resolveChunkActivityTransition(ChunkActivityClass.HARD, ChunkLoadingScope.OUTSIDE, {
    demotePreviousHardToRetained: true,
  }),
  {
    previousActivityClass: ChunkActivityClass.HARD,
    activityClass: ChunkActivityClass.INACTIVE,
    loadingScope: ChunkLoadingScope.OUTSIDE,
  },
  "hard chunks outside retained scope become inactive and unload-eligible",
);
assert.deepEqual(
  describeChunkActivityOffset(4, 0, 2, 2, [1, 0, 0]),
  {
    activityClass: ChunkActivityClass.PRELOAD,
    loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
    hard: false,
    preload: true,
    retained: false,
    inactive: false,
  },
);

const activityHintChunk = new Chunk(0, 0);
assert.deepEqual(activityHintChunk.getActivityClassHint(), {
  activityClass: ChunkActivityClass.INACTIVE,
  loadingScope: ChunkLoadingScope.OUTSIDE,
  frame: -1,
  version: 0,
  source: "none",
});
assert.equal(writeChunkActivityHint(activityHintChunk, ChunkActivityClass.PRELOAD, {
  loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
  frame: 12,
  source: "test",
}), true);
assert.deepEqual(activityHintChunk.getActivityClassHint(), {
  activityClass: ChunkActivityClass.PRELOAD,
  loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
  frame: 12,
  version: 1,
  source: "test",
});
assert.equal(writeChunkActivityHint(activityHintChunk, ChunkActivityClass.PRELOAD, {
  loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
  frame: 13,
  source: "test",
}), true);
assert.equal(
  activityHintChunk.activityClassVersion,
  1,
  "refreshing the diagnostic hint frame does not make a new activity-class version",
);
assert.equal(writeChunkActivityHint(activityHintChunk, ChunkActivityClass.HARD, {
  loadingScope: ChunkLoadingScope.HARD,
  frame: 13,
  source: "promoted",
}), true);
assert.deepEqual(activityHintChunk.getActivityClassHint(), {
  activityClass: ChunkActivityClass.HARD,
  loadingScope: ChunkLoadingScope.HARD,
  frame: 13,
  version: 2,
  source: "promoted",
});
assert.equal(canTraverseForRender(activityHintChunk), true);
assert.equal(canMeshUploadChunk(activityHintChunk), true);
assert.equal(canRenderEntitiesInChunk(activityHintChunk), true);
assert.equal(canSimulateChunk(activityHintChunk), true);
assert.equal(canRunLightingForChunk(activityHintChunk), true);

const retainedActivityChunk = new Chunk(0, 0);
writeChunkActivityHint(retainedActivityChunk, ChunkActivityClass.RETAINED, {
  loadingScope: ChunkLoadingScope.RETAINED,
  frame: 14,
  source: "retained-test",
});
assert.equal(isRetainedChunk(retainedActivityChunk), true);
assert.equal(canTraverseForRender(retainedActivityChunk), false);
assert.equal(canMeshUploadChunk(retainedActivityChunk), false);
assert.equal(canRenderEntitiesInChunk(retainedActivityChunk), false);
assert.equal(canSimulateChunk(retainedActivityChunk), false);
assert.equal(canSimulateChunk(retainedActivityChunk, { inSimulationScope: true }), false);
assert.equal(canRunLightingForChunk(retainedActivityChunk), false);

const preloadActivityChunk = new Chunk(0, 0);
writeChunkActivityHint(preloadActivityChunk, ChunkActivityClass.PRELOAD, {
  loadingScope: ChunkLoadingScope.ADJACENT_PRELOAD,
  frame: 15,
  source: "preload-test",
});
assert.equal(isRetainedChunk(preloadActivityChunk), false);
assert.equal(canTraverseForRender(preloadActivityChunk), false);
assert.equal(canMeshUploadChunk(preloadActivityChunk), false);
assert.equal(canRenderEntitiesInChunk(preloadActivityChunk), false);
assert.equal(canSimulateChunk(preloadActivityChunk), false);
assert.equal(canSimulateChunk(preloadActivityChunk, { inSimulationScope: true }), true);
assert.equal(canRunLightingForChunk(preloadActivityChunk), false);

assert.equal(isHardScopeChunk(0, 0, [0, 64, 0], 2), true);
assert.equal(isHardScopeChunk(10, 0, [0, 64, 0], 2), false);
assert.equal(
  classifyChunkLoadingScopeForPosition(0, 0, [0, 64, 0], {
    renderDistance: 2,
    preloadRadius: 2,
    priorityDirection: [1, 0, 0],
  }),
  ChunkLoadingScope.HARD,
);
assert.equal(isPreloadScopeChunk(3, 0, {
  playerPosition: [0, 64, 0],
  hardRadius: 2,
  preloadRadius: 2,
  priorityDirection: [1, 0, 0],
}), true);
assert.equal(isPreloadScopeChunk(4, 0, {
  playerPosition: [0, 64, 0],
  hardRadius: 2,
  preloadRadius: 2,
  priorityDirection: [1, 0, 0],
  directional: false,
}), false);
assert.equal(isPreloadScopeChunk(-4, 0, {
  playerPosition: [0, 64, 0],
  hardRadius: 2,
  preloadRadius: 2,
  priorityDirection: [1, 0, 0],
}), false);

let plan = createLazyPreloadPlan({
  requiredBacklog: 0,
  preloadBudgets: { load: 1, generation: 1 },
  frameTimeMs: 10,
  frameBudgetMs: 16,
  directionSource: "movement+look",
});
assert.equal(plan.adjacent, true, "adjacent preload starts when required backlog is low and budget exists");
assert.equal(plan.directional, true, "directional preload starts on healthy frames with a direction");
assert.equal(plan.loadBudget, 1);
assert.equal(plan.generationBudget, 1);

plan = createLazyPreloadPlan({
  requiredBacklog: 8,
  preloadBudgets: { load: 4, generation: 4 },
  frameTimeMs: 10,
  frameBudgetMs: 16,
  directionSource: "movement+look",
});
assert.equal(plan.adjacent, false, "required-visible backlog suppresses new optional preload starts");
assert.equal(plan.directional, false);
assert.equal(plan.loadBudget, 0);
assert.equal(plan.generationBudget, 0);

plan = createLazyPreloadPlan({
  requiredBacklog: 0,
  preloadBudgets: { load: 2, generation: 2 },
  frameTimeMs: 15,
  frameBudgetMs: 16,
  directionSource: "movement+look",
});
assert.equal(plan.adjacent, true, "adjacent preload may still fill the movement buffer on marginal frames");
assert.equal(plan.directional, false, "directional preload requires a healthy frame");
assert.equal(plan.directionalThrottleReason, "frame-time");

plan = createLazyPreloadPlan({
  requiredBacklog: 0,
  preloadBudgets: { load: 2, generation: 2 },
  frameTimeMs: 8,
  frameBudgetMs: 16,
  directionSource: "movement+look",
  movingFast: true,
});
assert.equal(plan.adjacent, true, "movement still allows adjacent lazy preload when backlog is low");
assert.equal(plan.directional, false, "movement throttles directional speculative preload");
assert.equal(plan.directionalThrottleReason, "movement");

plan = createLazyPreloadPlan({
  requiredBacklog: 0,
  preloadBudgets: { load: 2, generation: 2 },
  frameTimeMs: 8,
  frameBudgetMs: 16,
  directionSource: "look",
  inputActive: true,
});
assert.equal(plan.adjacent, true, "input activity still allows adjacent preload");
assert.equal(plan.directional, false, "input activity throttles directional preload");
assert.equal(plan.directionalThrottleReason, "input-active");

plan = createLazyPreloadPlan({
  requiredBacklog: 0,
  preloadBudgets: { load: 2, generation: 2 },
  frameTimeMs: 8,
  frameBudgetMs: 16,
  directionSource: "look",
  uploadPressure: true,
});
assert.equal(plan.directional, false, "upload pressure throttles directional preload");
assert.equal(plan.directionalThrottleReason, "upload-pressure");

plan = createLazyPreloadPlan({
  requiredBacklog: 0,
  preloadBudgets: { load: 2, generation: 2 },
  frameTimeMs: 8,
  frameBudgetMs: 16,
  directionSource: "look",
  overBudget: true,
});
assert.equal(plan.adjacent, false, "over-budget frames stop optional preload starts");
assert.equal(plan.directional, false);
assert.equal(plan.adjacentThrottleReason, "over-budget");
assert.equal(plan.loadBudget, 0);
assert.equal(plan.generationBudget, 0);

console.log("chunk preload tests ok");
