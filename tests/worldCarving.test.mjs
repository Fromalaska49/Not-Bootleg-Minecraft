import assert from "node:assert/strict";
import { BlockId } from "../src/world/blocks.js";
import { World, WORLDGEN_VERSION } from "../src/world/world.js";

assert.equal(WORLDGEN_VERSION, 21);

const world = new World(2028);

assertChunkEdgeCarveX(world, { x: -2105, y: 51, z: -2200 }, BlockId.AIR, "cave");
assertChunkEdgeCarveX(world, { x: -481, y: 41, z: -1200 }, BlockId.AIR, "cave system");
assertChunkEdgeCarveX(world, { x: -2041, y: 32, z: -2187 }, BlockId.AIR, "ravine");
assertChunkEdgeCarveX(world, { x: -2025, y: 7, z: -2200 }, BlockId.LAVA, "lava intersection");
assertChunkEdgeCarveX(world, { x: -1977, y: 11, z: -2200 }, BlockId.WATER, "water intersection");
assertChunkEdgeCarveZ(world, { x: -2200, y: 13, z: -2105 }, BlockId.AIR, "cave");
assertChunkEdgeCarveZ(world, { x: -1200, y: 33, z: -913 }, BlockId.AIR, "cave system");
assertChunkEdgeCarveZ(world, { x: -2200, y: 40, z: 663 }, BlockId.AIR, "ravine");
assertChunkEdgeCarveZ(world, { x: -2200, y: 10, z: -2121 }, BlockId.LAVA, "lava intersection");
assertChunkEdgeCarveZ(world, { x: -2200, y: 17, z: -1961 }, BlockId.WATER, "water intersection");

const repeated = new World(2028);
assert.equal(repeated.carvedBlockAt(-2105, 51, -2200), world.carvedBlockAt(-2105, 51, -2200));
assert.equal(repeated.carvedBlockAt(-2041, 32, -2187), world.carvedBlockAt(-2041, 32, -2187));
assert.equal(world.caveSystemCarveAt(-481, 41, -1200), true, "cave system fixture is system-carved");
assert.ok(
  connectedSystemCaveSize(world, { x: -481, y: 41, z: -1200 }) >= 128,
  "cave system fixture connects to a continuous explorable path",
);

let caveCount = 0;
let sampledUnderground = 0;
for (let z = -64; z < 64; z += 4) {
  for (let x = -64; x < 64; x += 4) {
    const height = world.heightAt(x, z);
    for (let y = 12; y < Math.min(height - 6, 72); y += 4) {
      sampledUnderground += 1;
      if (world.caveCarveAt(x, y, z, height)) caveCount += 1;
    }
  }
}

assert.ok(caveCount > 0, "cave carvers produce underground passages");
assert.ok(caveCount / sampledUnderground < 0.24, "cave density stays readable");

let ravineColumns = 0;
for (let z = -1024; z <= 1024; z += 16) {
  for (let x = -1024; x <= 1024; x += 16) {
    const height = world.heightAt(x, z);
    for (let y = 12; y < Math.min(height - 3, 80); y += 4) {
      if (world.ravineCarveAt(x, y, z, height)) {
        ravineColumns += 1;
        break;
      }
    }
  }
}

assert.ok(ravineColumns > 0, "ravines are present");
assert.ok(ravineColumns < 200, "ravines remain controlled in rarity");

console.log("world carving tests ok");

function assertChunkEdgeCarveX(world, position, expectedId, label) {
  const leftChunk = world.generateChunk(Math.floor(position.x / 16), Math.floor(position.z / 16), { decorate: false });
  const rightChunk = world.generateChunk(Math.floor((position.x + 1) / 16), Math.floor(position.z / 16), { decorate: false });
  const lz = localCoord(position.z);

  assert.equal(world.carvedBlockAt(position.x, position.y, position.z), expectedId, `${label} starts at x edge`);
  assert.equal(world.carvedBlockAt(position.x + 1, position.y, position.z), expectedId, `${label} continues over x edge`);
  assert.equal(new World(2028).getBlock(position.x, position.y, position.z), expectedId, `${label} unloaded world query`);
  assert.equal(leftChunk.getLocal(localCoord(position.x), position.y, lz), expectedId, `${label} left chunk block`);
  assert.equal(rightChunk.getLocal(localCoord(position.x + 1), position.y, lz), expectedId, `${label} right chunk block`);
  assertSerializedGeneratedChunkCarve(world, position, expectedId, `${label} left chunk`);
  assertSerializedGeneratedChunkCarve(world, { ...position, x: position.x + 1 }, expectedId, `${label} right chunk`);
}

function assertChunkEdgeCarveZ(world, position, expectedId, label) {
  const northChunk = world.generateChunk(Math.floor(position.x / 16), Math.floor(position.z / 16), { decorate: false });
  const southChunk = world.generateChunk(Math.floor(position.x / 16), Math.floor((position.z + 1) / 16), { decorate: false });
  const lx = localCoord(position.x);

  assert.equal(world.carvedBlockAt(position.x, position.y, position.z), expectedId, `${label} starts at z edge`);
  assert.equal(world.carvedBlockAt(position.x, position.y, position.z + 1), expectedId, `${label} continues over z edge`);
  assert.equal(new World(2028).getBlock(position.x, position.y, position.z), expectedId, `${label} unloaded world query`);
  assert.equal(northChunk.getLocal(lx, position.y, localCoord(position.z)), expectedId, `${label} north chunk block`);
  assert.equal(southChunk.getLocal(lx, position.y, localCoord(position.z + 1)), expectedId, `${label} south chunk block`);
  assertSerializedGeneratedChunkCarve(world, position, expectedId, `${label} north chunk`);
  assertSerializedGeneratedChunkCarve(world, { ...position, z: position.z + 1 }, expectedId, `${label} south chunk`);
}

function localCoord(value) {
  return ((value % 16) + 16) % 16;
}

function connectedSystemCaveSize(world, start) {
  const queue = [start];
  const visited = new Set();
  let read = 0;

  while (read < queue.length && visited.size < 1000) {
    const position = queue[read];
    read += 1;
    const key = `${position.x},${position.y},${position.z}`;
    if (visited.has(key)) continue;
    if (
      Math.abs(position.x - start.x) > 18 ||
      Math.abs(position.y - start.y) > 10 ||
      Math.abs(position.z - start.z) > 18
    ) {
      continue;
    }

    const height = world.heightAt(position.x, position.z);
    if (!world.caveSystemCarveAt(position.x, position.y, position.z, height)) continue;

    visited.add(key);
    queue.push({ x: position.x + 1, y: position.y, z: position.z });
    queue.push({ x: position.x - 1, y: position.y, z: position.z });
    queue.push({ x: position.x, y: position.y + 1, z: position.z });
    queue.push({ x: position.x, y: position.y - 1, z: position.z });
    queue.push({ x: position.x, y: position.y, z: position.z + 1 });
    queue.push({ x: position.x, y: position.y, z: position.z - 1 });
  }

  return visited.size;
}

function assertSerializedGeneratedChunkCarve(world, position, expectedId, label) {
  const cx = Math.floor(position.x / 16);
  const cz = Math.floor(position.z / 16);
  const generated = world.generateChunk(cx, cz, { decorate: false });
  const { data } = world.serializeGeneratedChunk(generated);
  const restored = new World(world.seed);

  restored.requestChunk(cx, cz, 0);
  assert.equal(restored.acceptGeneratedChunkData(data), true, `${label} serialized generated chunk accepted`);
  assert.equal(
    restored.getChunk(cx, cz).getLocal(localCoord(position.x), position.y, localCoord(position.z)),
    expectedId,
    `${label} serialized generated chunk block`,
  );
}
