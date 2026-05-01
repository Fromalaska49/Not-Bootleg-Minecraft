import assert from "node:assert/strict";
import { BlockId } from "../src/world/blocks.js";
import {
  GENERATION_WORKER_SCHEMA_VERSION,
  WORKER_MESSAGE_OWNERSHIP,
  WORKER_MESSAGE_SCHEMAS,
} from "../src/core/workerMessages.js";
import { World, WORLDGEN_VERSION } from "../src/world/world.js";

const source = new World(4242);
const generated = source.generateChunk(1, -2, { decorate: false });
const { data, transferables } = source.serializeGeneratedChunk(generated);

assert.equal(data.worldgenVersion, WORLDGEN_VERSION);
assert.equal(data.schemaVersion, GENERATION_WORKER_SCHEMA_VERSION);
assert.ok(WORKER_MESSAGE_SCHEMAS.generationError.includes("error"));
assert.match(WORKER_MESSAGE_OWNERSHIP.generationResult, /transfers them to the main thread/);
assert.equal(data.terrainQuality, "balanced");
assert.deepEqual(data.worldgenSettings, { terrainQuality: "balanced" });
assert.equal(data.seed, 4242);
assert.equal(data.cx, 1);
assert.equal(data.cz, -2);
assert.ok(data.biomes instanceof ArrayBuffer);
assert.ok(data.sections.length > 0);
assert.ok(data.generationArtifacts, "generated chunks include generation artifacts");
assert.deepEqual(data.generationArtifacts.worldgenSettings, { terrainQuality: "balanced" });
assert.ok(data.generationArtifacts.decorationCandidates instanceof ArrayBuffer);
assert.ok(data.generationArtifacts.structureCandidates instanceof ArrayBuffer);
assert.ok(Array.isArray(data.generationArtifacts.structureCandidateRecords));
assert.ok(data.generationArtifacts.decorationCandidates.byteLength > 0, "decoration candidates are transferred");
assert.deepEqual(data.postTerrainStats, generated.postTerrainStats);
assert.ok(data.postTerrainStats.ores.candidates > 0);
assert.ok(transferables.includes(data.biomes));
assert.ok(transferables.includes(data.generationArtifacts.decorationCandidates));
assert.ok(transferables.includes(data.generationArtifacts.structureCandidates));
for (const section of data.sections) {
  assert.ok(transferables.includes(section.blocks));
  assert.ok(transferables.includes(section.metadata));
}
assert.equal(
  transferablesByteLength(transferables),
  generatedDataByteLength(data),
);

const restored = new World(4242);
restored.requestChunk(1, -2, 0);
assert.equal(restored.acceptGeneratedChunkData(data), true);

const restoredChunk = restored.getChunk(1, -2);
assert.ok(restoredChunk);
assert.equal(restoredChunk.getLocal(0, 0, 0), BlockId.BEDROCK);
assert.equal(restoredChunk.getBiomeLocal(0, 0), generated.getBiomeLocal(0, 0));
assert.ok(restoredChunk.generationArtifacts);
assert.equal(
  restoredChunk.generationArtifacts.decorationCandidates.length,
  generated.generationArtifacts.decorationCandidates.length,
);
assert.deepEqual(restoredChunk.postTerrainStats, generated.postTerrainStats);
assert.equal(restored.getChunkLifecycleStats().queues.generation, 0);
assert.equal(restored.getChunkLifecycleStats().queues.decoration, 1);

const stale = new World(4242);
assert.equal(stale.acceptGeneratedChunkData(data), false);
assert.equal(stale.getChunk(1, -2), null);

const wrongSeed = new World(9001);
wrongSeed.requestChunk(1, -2, 0);
wrongSeed.takeGenerationRequests(1);
assert.equal(wrongSeed.acceptGeneratedChunkData(data), false);
assert.equal(wrongSeed.getChunk(1, -2), null);
assert.equal(wrongSeed.generationQueue.length, 1);

const malformed = new World(4242);
malformed.requestChunk(1, -2, 0);
malformed.takeGenerationRequests(1);
assert.equal(malformed.acceptGeneratedChunkData({ ...data, worldgenVersion: -1 }), false);
assert.equal(malformed.getChunk(1, -2), null);
assert.equal(malformed.generationQueue.length, 1);

const wrongSchema = new World(4242);
wrongSchema.requestChunk(1, -2, 0);
wrongSchema.takeGenerationRequests(1);
assert.equal(wrongSchema.acceptGeneratedChunkData({ ...data, schemaVersion: -1 }), false);
assert.equal(wrongSchema.getChunk(1, -2), null);
assert.equal(wrongSchema.generationQueue.length, 1);

const wrongTerrainQuality = new World(4242, { terrainQuality: "low" });
wrongTerrainQuality.requestChunk(1, -2, 0);
wrongTerrainQuality.takeGenerationRequests(1);
assert.equal(wrongTerrainQuality.acceptGeneratedChunkData(data), false);
assert.equal(wrongTerrainQuality.getChunk(1, -2), null);
assert.equal(wrongTerrainQuality.generationQueue.length, 1);

console.log("chunk generation worker data tests ok");

function generatedDataByteLength(data) {
  let bytes = data.biomes.byteLength;
  if (data.generationArtifacts) {
    bytes += data.generationArtifacts.preliminaryHeightmap.byteLength;
    bytes += data.generationArtifacts.finalHeightmap.byteLength;
    bytes += data.generationArtifacts.biomeMap.byteLength;
    bytes += data.generationArtifacts.surfaceMap.byteLength;
    bytes += data.generationArtifacts.caveMask.byteLength;
    bytes += data.generationArtifacts.ravineMask.byteLength;
    bytes += data.generationArtifacts.oreCandidates.byteLength;
    bytes += data.generationArtifacts.decorationCandidates.byteLength;
    bytes += data.generationArtifacts.structureCandidates.byteLength;
    bytes += data.generationArtifacts.lightSourceCandidates.byteLength;
  }
  for (const section of data.sections) {
    bytes += section.blocks.byteLength;
    bytes += section.metadata.byteLength;
  }
  return bytes;
}

function transferablesByteLength(transferables) {
  return transferables.reduce((total, buffer) => total + buffer.byteLength, 0);
}
