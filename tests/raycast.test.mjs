import assert from "node:assert/strict";
import { raycastBlock } from "../src/systems/raycast.js";
import { BlockId } from "../src/world/blocks.js";

const world = {
  getBlock(x, y, z) {
    return x === 0 && y === 1 && z === 2 ? BlockId.STONE : BlockId.AIR;
  },
  getBlockMetadata() {
    return 7;
  },
};

const targetScratch = {
  place: { x: 0, y: 0, z: 0 },
  normal: [0, 0, 0],
};

const hit = raycastBlock(world, [0.5, 1.5, 0.5], [0, 0, 1], 4, targetScratch);
assert.equal(hit, targetScratch);
assert.equal(hit.x, 0);
assert.equal(hit.y, 1);
assert.equal(hit.z, 2);
assert.equal(hit.id, BlockId.STONE);
assert.equal(hit.metadata, 7);
assert.deepEqual(hit.place, { x: 0, y: 1, z: 1 });
assert.deepEqual(hit.normal, [0, 0, -1]);

const placeRef = hit.place;
const normalRef = hit.normal;
assert.equal(raycastBlock(world, [8, 8, 8], [0, 1, 0], 1, targetScratch), null);
const secondHit = raycastBlock(world, [0.5, 1.5, 0.5], [0, 0, 1], 4, targetScratch);
assert.equal(secondHit, targetScratch);
assert.equal(secondHit.place, placeRef);
assert.equal(secondHit.normal, normalRef);
