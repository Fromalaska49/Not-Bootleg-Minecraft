import assert from "node:assert/strict";
import {
  ChunkPriorityOffsetCache,
  chunkPriority,
  isImmediateFovOffset,
} from "../src/core/chunkPriority.js";

assert.equal(chunkPriority(0, 0), 0);
assert.equal(chunkPriority(2, 0), 4);
assert.ok(chunkPriority(2, 0, [1, 0, 0]) < chunkPriority(-2, 0, [1, 0, 0]));

const immediateFovContext = {
  centerViewDx: 2,
  centerViewDz: 0,
  centerViewRadius: 0,
  predictedDx: 1,
  predictedDz: 0,
  predictedRadius: 0,
  nearRadius: 1,
  nearFrustumRadius: 2,
  nearFrustumDotMin: 0.5,
  forwardRadius: 3,
  forwardDotMin: 0.45,
  velocityDirection: [1, 0, 0],
  velocityDotMin: 0.55,
};
assert.ok(isImmediateFovOffset(0, 0, [1, 0, 0], immediateFovContext));
assert.ok(isImmediateFovOffset(2, 0, [1, 0, 0], immediateFovContext));
assert.ok(isImmediateFovOffset(1, 1, [1, 0, 0], {
  ...immediateFovContext,
  centerViewDx: null,
  centerViewDz: null,
  predictedDx: null,
  predictedDz: null,
  forwardDotMin: 0.95,
}), "near-frustum chunks are immediate even outside the narrow forward cone");
assert.ok(!isImmediateFovOffset(-3, 0, [1, 0, 0], immediateFovContext));
assert.ok(
  chunkPriority(0, 0, [1, 0, 0], { priorityContext: immediateFovContext }) <
    chunkPriority(2, 0, [1, 0, 0], { priorityContext: immediateFovContext }),
  "current chunk outranks center-view chunks",
);
assert.ok(
  chunkPriority(2, 0, [1, 0, 0], { priorityContext: immediateFovContext }) <
    chunkPriority(1, 0, [1, 0, 0], { priorityContext: immediateFovContext }),
  "center-view chunks outrank predicted-entry chunks",
);
assert.ok(
  chunkPriority(2, 0, [1, 0, 0], { priorityContext: immediateFovContext }) <
    chunkPriority(1, 1, [1, 0, 0], { priorityContext: immediateFovContext }),
  "center-view chunks outrank near-frustum chunks",
);
const immediateFovOrderContext = {
  ...immediateFovContext,
  centerViewDx: 4,
  predictedDx: 3,
};
assert.ok(
  chunkPriority(1, 1, [1, 0, 0], { priorityContext: immediateFovOrderContext }) <
    chunkPriority(3, 0, [1, 0, 0], { priorityContext: immediateFovOrderContext }),
  "near-frustum chunks outrank predicted-entry chunks",
);
assert.ok(
  chunkPriority(-2, 0, [1, 0, 0], { requestAge: 50, ageBias: 1 }) <
    chunkPriority(-2, 0, [1, 0, 0]),
  "request age can improve priority within a lane",
);

const turnedFovContext = {
  ...immediateFovContext,
  centerViewDx: -2,
  predictedDx: -1,
  velocityDirection: [-1, 0, 0],
};
assert.ok(
  chunkPriority(-2, 0, [-1, 0, 0], { priorityContext: turnedFovContext }) <
    chunkPriority(2, 0, [-1, 0, 0], { priorityContext: turnedFovContext }),
  "new center-view chunks outrank old directional work after a turn",
);

const cache = new ChunkPriorityOffsetCache({ directionBuckets: 8 });
const distanceOffsets = cache.getDistanceOffsets(1);
assert.equal(distanceOffsets.length, 9);
assert.deepEqual(distanceOffsets[0], { dx: 0, dz: 0, distance: 0 });
let stats = cache.getFrameStats();
assert.equal(stats.distanceSortItems, 9);
assert.equal(stats.prioritySortItems, 0);

cache.resetFrameStats();
const eastOffsets = cache.getPriorityOffsets(2, [1, 0, 0]);
assert.equal(eastOffsets.length, 25);
assert.deepEqual(eastOffsets[0], { dx: 0, dz: 0, distance: 0 });
const eastNearIndex = eastOffsets.findIndex((offset) => offset.dx === 1 && offset.dz === 0);
const westNearIndex = eastOffsets.findIndex((offset) => offset.dx === -1 && offset.dz === 0);
assert.ok(eastNearIndex < westNearIndex);
stats = cache.getFrameStats();
assert.equal(stats.priorityCacheMisses, 1);
assert.equal(stats.prioritySortItems, 25);

cache.resetFrameStats();
assert.equal(cache.getPriorityOffsets(2, [0.99, 0, 0.02]), eastOffsets);
stats = cache.getFrameStats();
assert.equal(stats.priorityCacheHits, 1);
assert.equal(stats.priorityCacheMisses, 0);
assert.equal(stats.prioritySortItems, 0);

cache.resetFrameStats();
const fovOffsets = cache.getPriorityOffsets(3, [1, 0, 0], immediateFovContext);
assert.deepEqual(fovOffsets[0], { dx: 0, dz: 0, distance: 0 });
const centerViewIndex = fovOffsets.findIndex((offset) => offset.dx === 2 && offset.dz === 0);
const oldPreloadIndex = fovOffsets.findIndex((offset) => offset.dx === -2 && offset.dz === 0);
assert.ok(centerViewIndex < oldPreloadIndex);
assert.equal(cache.getPriorityOffsets(3, [1, 0, 0], immediateFovContext), fovOffsets);
stats = cache.getFrameStats();
assert.equal(stats.priorityCacheHits, 1);

console.log("chunk priority tests ok");
