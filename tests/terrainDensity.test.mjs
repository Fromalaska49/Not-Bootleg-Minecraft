import assert from "node:assert/strict";
import {
  CHUNK_SIZE,
  WORLD_HEIGHT,
} from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import {
  TERRAIN_DENSITY_ARTIFACT_VERSION,
  densityAt,
  deserializeTerrainDensityArtifact,
  serializeTerrainDensityArtifact,
  terrainDensityPayloadBytes,
} from "../src/world/terrainDensity.js";
import { World } from "../src/world/world.js";

const world = new World(2028);
const firstArtifact = world.createTerrainDensityArtifact(0, 0);
const repeatedArtifact = new World(2028).createTerrainDensityArtifact(0, 0);

assert.equal(firstArtifact.version, TERRAIN_DENSITY_ARTIFACT_VERSION);
assert.ok(firstArtifact.samples instanceof Float32Array);
assert.ok(firstArtifact.heightmap instanceof Int16Array);
assert.ok(firstArtifact.samples.length < CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE, "density artifact is coarser than block storage");
assert.deepEqual([...repeatedArtifact.samples], [...firstArtifact.samples], "density samples are deterministic");
assert.deepEqual([...repeatedArtifact.heightmap], [...firstArtifact.heightmap], "density heightmap is deterministic");
assert.equal(densityAt(firstArtifact, 0, 0, 0), Number.POSITIVE_INFINITY);
assert.ok(Number.isFinite(densityAt(firstArtifact, 8, 64, 8)), "interpolated density is numeric");

const densityChunk = world.generateChunk(0, 0, {
  decorate: false,
  terrainMode: "density",
  terrainDensity: firstArtifact,
});
assert.equal(densityChunk.terrainGenerationMode, "density");
assert.equal(densityChunk.terrainDensity, firstArtifact);
assert.equal(densityChunk.terrainHeightmap, firstArtifact.heightmap);
assert.ok(densityChunk.allocatedSectionCount > 0, "density terrain produces a generated chunk");

for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
  for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
    const expectedHeight = firstArtifact.heightmap[lz * CHUNK_SIZE + lx];
    assert.equal(highestTerrainBlockY(densityChunk, lx, lz), expectedHeight, `heightmap matches terrain surface at ${lx},${lz}`);
  }
}

const fallbackChunk = world.generateChunk(0, 0, { decorate: false });
assert.equal(fallbackChunk.terrainGenerationMode, "heightmap");
assert.equal(fallbackChunk.terrainDensity, undefined);

const serialized = serializeTerrainDensityArtifact(firstArtifact);
assert.ok(serialized.data.samples instanceof ArrayBuffer);
assert.ok(serialized.data.heightmap instanceof ArrayBuffer);
assert.ok(serialized.transferables.includes(serialized.data.samples));
assert.ok(serialized.transferables.includes(serialized.data.heightmap));
assert.equal(
  serialized.transferables.reduce((total, buffer) => total + buffer.byteLength, 0),
  terrainDensityPayloadBytes(firstArtifact),
);
const deserialized = deserializeTerrainDensityArtifact(serialized.data);
assert.ok(deserialized);
assert.deepEqual([...deserialized.samples], [...firstArtifact.samples]);
assert.deepEqual([...deserialized.heightmap], [...firstArtifact.heightmap]);

const generatedSnapshot = world.serializeGeneratedChunk(densityChunk);
assert.ok(generatedSnapshot.data.terrainDensity, "generated density chunk includes density artifact data");
assert.ok(generatedSnapshot.transferables.includes(generatedSnapshot.data.terrainDensity.samples));
assert.ok(generatedSnapshot.transferables.includes(generatedSnapshot.data.terrainDensity.heightmap));

const restored = new World(2028);
restored.requestChunk(0, 0, 0);
assert.equal(restored.acceptGeneratedChunkData(generatedSnapshot.data), true);
const restoredChunk = restored.getChunk(0, 0);
assert.equal(restoredChunk.terrainGenerationMode, "density");
assert.deepEqual([...restoredChunk.terrainHeightmap], [...densityChunk.terrainHeightmap]);
assert.equal(restoredChunk.getLocal(0, 0, 0), BlockId.BEDROCK);

const malformed = new World(2028);
malformed.requestChunk(0, 0, 0);
malformed.takeGenerationRequests(1);
assert.equal(
  malformed.acceptGeneratedChunkData({ ...generatedSnapshot.data, terrainDensity: null }),
  false,
  "density generated data requires the density artifact",
);

console.log("terrain density tests ok");

function highestTerrainBlockY(chunk, lx, lz) {
  for (let y = WORLD_HEIGHT - 1; y >= 0; y -= 1) {
    const id = chunk.getLocal(lx, y, lz);
    if (id !== BlockId.AIR && id !== BlockId.WATER) return y;
  }
  return 0;
}
