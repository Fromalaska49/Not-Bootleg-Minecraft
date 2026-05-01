import assert from "node:assert/strict";
import { CHUNK_SIZE } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { BiomeId } from "../src/world/biomes.js";
import { World } from "../src/world/world.js";

const oreWorld = new World(2929);
const oreChunk = oreWorld.generateChunk(-8, -8, { decorate: false });
assert.ok(oreChunk.postTerrainStats.ores.candidates > 0, "ore stage reports candidates");
assert.equal(oreChunk.postTerrainStats.ores.placed, oreChunk.postTerrainStats.ores.candidates);
assert.equal(oreChunk.postTerrainStats.lakes.candidates, 0, "lake stage has not run before decoration");
assert.equal(oreChunk.postTerrainStats.decorations.candidates, 0, "decoration stage has not run before decoration");
assert.equal(oreChunk.generationArtifacts.decorationCandidates.length, 1024 * 3, "decoration candidate cache is staged before decoration");
assert.deepEqual(oreChunk.generationArtifacts.worldgenSettings, { terrainQuality: "balanced" });

const decorationWorld = new World(3030);
for (let z = -8; z < 24; z += 1) {
  for (let x = -8; x < 24; x += 1) {
    decorationWorld.biomeModifications.set(`${x},${z}`, BiomeId.FOREST);
  }
}
const decoratedChunk = decorationWorld.generateChunk(0, 0, { decorate: true });
assert.equal(decoratedChunk.postTerrainStats.decorations.candidates, 1024);
assert.equal(decoratedChunk.postTerrainStats.decorations.cachedCandidates, 1024);
assert.equal(decoratedChunk.postTerrainStats.decorations.repeatedScansAvoided, 1024);
assert.ok(decoratedChunk.postTerrainStats.decorations.treeCandidates > 0, "tree candidates are counted");
assert.ok(decoratedChunk.postTerrainStats.decorations.surfaceCandidates > 0, "surface decoration candidates are counted");
assert.equal(
  decoratedChunk.postTerrainStats.decorations.acceptedCandidates,
  decoratedChunk.postTerrainStats.decorations.treeCandidates + decoratedChunk.postTerrainStats.decorations.surfaceCandidates,
  "accepted decoration candidates are counted",
);
assert.ok(decoratedChunk.postTerrainStats.decorations.placed > 0, "decoration placements are counted");

const lowDecorationWorld = new World(3030, { terrainQuality: "low" });
for (let z = -8; z < 24; z += 1) {
  for (let x = -8; x < 24; x += 1) {
    lowDecorationWorld.biomeModifications.set(`${x},${z}`, BiomeId.FOREST);
  }
}
const lowDecoratedChunk = lowDecorationWorld.generateChunk(0, 0, { decorate: true });
assert.equal(lowDecoratedChunk.generationArtifacts.decorationCandidates.length, 256 * 3);
assert.equal(lowDecoratedChunk.postTerrainStats.decorations.candidates, 256);
assert.ok(
  lowDecoratedChunk.generationArtifacts.stageTimings.decoration >= 0,
  "low terrain quality still records decoration stage timing",
);
assert.notEqual(
  hashChunkBlocks(lowDecoratedChunk),
  hashChunkBlocks(decoratedChunk),
  "terrain quality is a deterministic world setting that can change generated output",
);

const lakeWorld = generateChunks(1, lakeFixtureChunks());
const lake = lakeWorld.getLakeCandidatesForChunk(lakeWorld.getChunk(-9, -14))
  .find((candidate) => candidate.id === "lake:7:-5,-7");
assert.ok(lake, "deterministic cross-chunk lake fixture exists");
assert.ok(crossesChunkBoundary(lake), "lake fixture crosses chunk boundaries");
assert.equal(lakeWorld.getBlock(lake.centerX, lake.centerY, lake.centerZ), BlockId.WATER);
assert.equal(lakeWorld.postTerrainFeatureBlockAt(lake.centerX, lake.centerY, lake.centerZ), BlockId.WATER);

const reverseLakeWorld = generateChunks(1, lakeFixtureChunks().reverse());
assert.deepEqual(
  snapshotFeatureArea(reverseLakeWorld, lake.bounds),
  snapshotFeatureArea(lakeWorld, lake.bounds),
  "lake feature blocks are independent of chunk load order",
);

const lakeStats = lakeWorld.getPostTerrainGenerationStats().lakes;
assert.ok(lakeStats.candidates > 0, "lake candidates are counted in aggregate stats");
assert.ok(lakeStats.waterCandidates > 0, "water lake candidates are counted");
assert.ok(lakeStats.placed > 0, "lake placements are counted");
assert.ok(lakeStats.waterPlaced > 0, "water lake placements are counted");

console.log("post-terrain stage tests ok");

function lakeFixtureChunks() {
  const chunks = [];
  for (let cz = -14; cz <= -13; cz += 1) {
    for (let cx = -9; cx <= -8; cx += 1) chunks.push({ cx, cz });
  }
  return chunks;
}

function generateChunks(seed, coords) {
  const world = new World(seed);
  for (const { cx, cz } of coords) world.ensureChunk(cx, cz);
  return world;
}

function snapshotFeatureArea(world, bounds) {
  const blocks = [];
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    for (let z = bounds.minZ; z <= bounds.maxZ; z += 1) {
      for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
        blocks.push([x, y, z, world.getBlock(x, y, z), world.getBlockMetadata(x, y, z)]);
      }
    }
  }
  return blocks;
}

function crossesChunkBoundary(candidate) {
  return floorDiv(candidate.bounds.minX, CHUNK_SIZE) !== floorDiv(candidate.bounds.maxX, CHUNK_SIZE) ||
    floorDiv(candidate.bounds.minZ, CHUNK_SIZE) !== floorDiv(candidate.bounds.maxZ, CHUNK_SIZE);
}

function floorDiv(value, divisor) {
  return Math.floor(value / divisor);
}

function hashChunkBlocks(chunk) {
  let hash = 2166136261;
  chunk.forEachAllocatedSection((section, sy) => {
    hash ^= sy & 0xff;
    hash = Math.imul(hash, 16777619) >>> 0;
    for (const id of section.blocks) {
      hash ^= id;
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  });
  return hash >>> 0;
}
