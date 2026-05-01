import {
  CHUNK_SIZE,
  WORLD_HEIGHT,
} from "../core/config.js";

export const GENERATION_ARTIFACT_VERSION = 1;
export const GENERATION_STAGE_NAMES = Object.freeze([
  "biome",
  "terrain",
  "surface",
  "carver",
  "ore",
  "structure",
  "decoration",
  "lightSources",
  "total",
]);
export const STRUCTURE_CANDIDATE_STRIDE = 9;
export const DECORATION_CANDIDATE_STRIDE = 3;
export const STRUCTURE_CANDIDATE_TYPE = Object.freeze({
  unknown: 0,
  dungeon: 1,
  village: 2,
  desert_pyramid: 3,
  jungle_temple: 4,
  witch_hut: 5,
  mineshaft: 6,
  stronghold: 7,
});

const COLUMN_COUNT = CHUNK_SIZE * CHUNK_SIZE;
const CHUNK_VOLUME = CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE;
const CARVER_MASK_BYTES = Math.ceil(CHUNK_VOLUME / 8);

export function createGenerationStageTimings() {
  return Object.fromEntries(GENERATION_STAGE_NAMES.map((name) => [name, 0]));
}

export function cloneGenerationStageTimings(source = null) {
  const timings = createGenerationStageTimings();
  for (const name of GENERATION_STAGE_NAMES) {
    timings[name] = finiteNonNegative(source?.[name]);
  }
  return timings;
}

export function createChunkGenerationArtifacts({
  seed,
  cx,
  cz,
  worldgenVersion,
  worldgenSettings = null,
  terrainMode = "heightmap",
} = {}) {
  return {
    version: GENERATION_ARTIFACT_VERSION,
    worldgenVersion,
    worldgenSettings: cloneWorldgenSettings(worldgenSettings),
    seed,
    cx,
    cz,
    terrainMode,
    preliminaryHeightmap: new Int16Array(COLUMN_COUNT),
    finalHeightmap: new Int16Array(COLUMN_COUNT),
    biomeMap: new Uint8Array(COLUMN_COUNT),
    surfaceMap: new Uint16Array(COLUMN_COUNT),
    caveMask: new Uint8Array(CARVER_MASK_BYTES),
    ravineMask: new Uint8Array(CARVER_MASK_BYTES),
    oreCandidates: [],
    decorationCandidates: [],
    structureCandidates: [],
    structureCandidateRecords: null,
    lightSourceCandidates: [],
    postProcessingQueues: {
      decoration: 0,
      structures: 0,
      lightSources: 0,
    },
    stageTimings: createGenerationStageTimings(),
  };
}

export function finalizeChunkGenerationArtifacts(artifact) {
  if (!artifact) return null;

  artifact.worldgenSettings = cloneWorldgenSettings(artifact.worldgenSettings);
  artifact.preliminaryHeightmap = int16Array(artifact.preliminaryHeightmap, COLUMN_COUNT);
  artifact.finalHeightmap = int16Array(artifact.finalHeightmap, COLUMN_COUNT);
  artifact.biomeMap = uint8Array(artifact.biomeMap, COLUMN_COUNT);
  artifact.surfaceMap = uint16Array(artifact.surfaceMap, COLUMN_COUNT);
  artifact.caveMask = uint8Array(artifact.caveMask, CARVER_MASK_BYTES);
  artifact.ravineMask = uint8Array(artifact.ravineMask, CARVER_MASK_BYTES);
  artifact.oreCandidates = uint32Array(artifact.oreCandidates);
  artifact.decorationCandidates = int32Array(artifact.decorationCandidates);
  artifact.structureCandidates = int32Array(artifact.structureCandidates);
  artifact.structureCandidateRecords = normalizeStructureCandidateRecords(artifact.structureCandidateRecords);
  artifact.lightSourceCandidates = uint32Array(artifact.lightSourceCandidates);
  artifact.stageTimings = cloneGenerationStageTimings(artifact.stageTimings);
  artifact.postProcessingQueues = normalizePostProcessingQueues(artifact.postProcessingQueues);
  return artifact;
}

export function serializeChunkGenerationArtifacts(artifact) {
  const finalized = finalizeChunkGenerationArtifacts(artifact);
  if (!finalized) return null;

  const preliminaryHeightmap = new Int16Array(finalized.preliminaryHeightmap);
  const finalHeightmap = new Int16Array(finalized.finalHeightmap);
  const biomeMap = new Uint8Array(finalized.biomeMap);
  const surfaceMap = new Uint16Array(finalized.surfaceMap);
  const caveMask = new Uint8Array(finalized.caveMask);
  const ravineMask = new Uint8Array(finalized.ravineMask);
  const oreCandidates = new Uint32Array(finalized.oreCandidates);
  const decorationCandidates = new Int32Array(finalized.decorationCandidates);
  const structureCandidates = new Int32Array(finalized.structureCandidates);
  const lightSourceCandidates = new Uint32Array(finalized.lightSourceCandidates);

  const transferables = [
    preliminaryHeightmap.buffer,
    finalHeightmap.buffer,
    biomeMap.buffer,
    surfaceMap.buffer,
    caveMask.buffer,
    ravineMask.buffer,
    oreCandidates.buffer,
    decorationCandidates.buffer,
    structureCandidates.buffer,
    lightSourceCandidates.buffer,
  ];

  return {
    data: {
      version: finalized.version,
      worldgenVersion: finalized.worldgenVersion,
      worldgenSettings: cloneWorldgenSettings(finalized.worldgenSettings),
      seed: finalized.seed,
      cx: finalized.cx,
      cz: finalized.cz,
      terrainMode: finalized.terrainMode,
      maskEncoding: "bitset-local-yzx",
      structureCandidateStride: STRUCTURE_CANDIDATE_STRIDE,
      preliminaryHeightmap: preliminaryHeightmap.buffer,
      finalHeightmap: finalHeightmap.buffer,
      biomeMap: biomeMap.buffer,
      surfaceMap: surfaceMap.buffer,
      caveMask: caveMask.buffer,
      ravineMask: ravineMask.buffer,
      oreCandidates: oreCandidates.buffer,
      decorationCandidateStride: DECORATION_CANDIDATE_STRIDE,
      decorationCandidates: decorationCandidates.buffer,
      structureCandidates: structureCandidates.buffer,
      structureCandidateRecords: finalized.structureCandidateRecords.map(cloneStructureCandidateRecord),
      lightSourceCandidates: lightSourceCandidates.buffer,
      postProcessingQueues: { ...finalized.postProcessingQueues },
      stageTimings: cloneGenerationStageTimings(finalized.stageTimings),
    },
    transferables,
  };
}

export function deserializeChunkGenerationArtifacts(data) {
  if (!data || data.version !== GENERATION_ARTIFACT_VERSION) return null;
  const preliminaryHeightmap = int16View(data.preliminaryHeightmap);
  const finalHeightmap = int16View(data.finalHeightmap);
  const biomeMap = uint8View(data.biomeMap);
  const surfaceMap = uint16View(data.surfaceMap);
  const caveMask = uint8View(data.caveMask);
  const ravineMask = uint8View(data.ravineMask);
  const oreCandidates = uint32View(data.oreCandidates);
  const decorationCandidates = int32View(data.decorationCandidates);
  const structureCandidates = int32View(data.structureCandidates);
  const lightSourceCandidates = uint32View(data.lightSourceCandidates);

  if (
    preliminaryHeightmap.length < COLUMN_COUNT ||
    finalHeightmap.length < COLUMN_COUNT ||
    biomeMap.length < COLUMN_COUNT ||
    surfaceMap.length < COLUMN_COUNT ||
    caveMask.length < CARVER_MASK_BYTES ||
    ravineMask.length < CARVER_MASK_BYTES ||
    decorationCandidates.length % DECORATION_CANDIDATE_STRIDE !== 0 ||
    structureCandidates.length % STRUCTURE_CANDIDATE_STRIDE !== 0
  ) {
    return null;
  }

  return finalizeChunkGenerationArtifacts({
    version: data.version,
    worldgenVersion: data.worldgenVersion,
    worldgenSettings: cloneWorldgenSettings(data.worldgenSettings),
    seed: data.seed,
    cx: data.cx,
    cz: data.cz,
    terrainMode: data.terrainMode || "heightmap",
    preliminaryHeightmap: preliminaryHeightmap.slice(0, COLUMN_COUNT),
    finalHeightmap: finalHeightmap.slice(0, COLUMN_COUNT),
    biomeMap: biomeMap.slice(0, COLUMN_COUNT),
    surfaceMap: surfaceMap.slice(0, COLUMN_COUNT),
    caveMask: caveMask.slice(0, CARVER_MASK_BYTES),
    ravineMask: ravineMask.slice(0, CARVER_MASK_BYTES),
    oreCandidates: oreCandidates.slice(),
    decorationCandidates: decorationCandidates.slice(),
    structureCandidates: structureCandidates.slice(),
    structureCandidateRecords: data.structureCandidateRecords,
    lightSourceCandidates: lightSourceCandidates.slice(),
    postProcessingQueues: data.postProcessingQueues,
    stageTimings: data.stageTimings,
  });
}

export function generationArtifactsPayloadBytes(artifactOrData) {
  if (!artifactOrData) return 0;
  return byteLength(artifactOrData.preliminaryHeightmap) +
    byteLength(artifactOrData.finalHeightmap) +
    byteLength(artifactOrData.biomeMap) +
    byteLength(artifactOrData.surfaceMap) +
    byteLength(artifactOrData.caveMask) +
    byteLength(artifactOrData.ravineMask) +
    byteLength(artifactOrData.oreCandidates) +
    byteLength(artifactOrData.decorationCandidates) +
    byteLength(artifactOrData.structureCandidates) +
    byteLength(artifactOrData.lightSourceCandidates);
}

export function setGenerationMaskBit(mask, lx, y, lz) {
  if (!mask || lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) return false;
  const index = localBlockIndex(lx, y, lz);
  mask[index >> 3] |= 1 << (index & 7);
  return true;
}

export function packBlockCandidate(lx, y, lz, blockId = 0) {
  const localIndex = localBlockIndex(lx, y, lz);
  return (localIndex * 65536 + (blockId & 0xffff)) >>> 0;
}

export function packDecorationCandidate(x, z, biomeId = 0) {
  return [finiteInt(x), finiteInt(z), finiteInt(biomeId)];
}

export function packStructureCandidate(candidate = null) {
  const type = STRUCTURE_CANDIDATE_TYPE[candidate?.type] ?? STRUCTURE_CANDIDATE_TYPE.unknown;
  return [
    type,
    finiteInt(candidate?.cellX),
    finiteInt(candidate?.cellZ),
    finiteInt(candidate?.bounds?.minX),
    finiteInt(candidate?.bounds?.minY),
    finiteInt(candidate?.bounds?.minZ),
    finiteInt(candidate?.bounds?.maxX),
    finiteInt(candidate?.bounds?.maxY),
    finiteInt(candidate?.bounds?.maxZ),
  ];
}

export function recordGenerationStageTiming(artifact, stage, elapsedMs) {
  if (!artifact?.stageTimings || !GENERATION_STAGE_NAMES.includes(stage)) return;
  artifact.stageTimings[stage] += finiteNonNegative(elapsedMs);
}

export function currentGenerationTimeMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function localBlockIndex(lx, y, lz) {
  return y * CHUNK_SIZE * CHUNK_SIZE + lz * CHUNK_SIZE + lx;
}

function normalizePostProcessingQueues(source = null) {
  return {
    decoration: Math.max(0, Math.floor(Number(source?.decoration) || 0)),
    structures: Math.max(0, Math.floor(Number(source?.structures) || 0)),
    lightSources: Math.max(0, Math.floor(Number(source?.lightSources) || 0)),
  };
}

function normalizeStructureCandidateRecords(source = null) {
  if (!Array.isArray(source)) return [];
  return source.map(cloneStructureCandidateRecord).filter(Boolean);
}

function cloneStructureCandidateRecord(candidate = null) {
  if (!candidate) return null;
  const bounds = candidate.bounds;
  if (!bounds) return null;
  return {
    id: String(candidate.id ?? ""),
    type: String(candidate.type ?? "unknown"),
    seed: finiteInt(candidate.seed),
    cellX: finiteInt(candidate.cellX),
    cellZ: finiteInt(candidate.cellZ),
    centerX: finiteInt(candidate.centerX),
    centerZ: finiteInt(candidate.centerZ),
    floorY: finiteInt(candidate.floorY),
    width: finiteInt(candidate.width),
    depth: finiteInt(candidate.depth),
    height: finiteInt(candidate.height),
    bounds: {
      minX: finiteInt(bounds.minX),
      maxX: finiteInt(bounds.maxX),
      minY: finiteInt(bounds.minY),
      maxY: finiteInt(bounds.maxY),
      minZ: finiteInt(bounds.minZ),
      maxZ: finiteInt(bounds.maxZ),
    },
    openings: Array.isArray(candidate.openings)
      ? candidate.openings.map((opening) => ({
        x: finiteInt(opening?.x),
        z: finiteInt(opening?.z),
      }))
      : [],
    chests: Array.isArray(candidate.chests)
      ? candidate.chests.map((chest) => ({
        index: finiteInt(chest?.index),
        x: finiteInt(chest?.x),
        z: finiteInt(chest?.z),
      }))
      : [],
  };
}

function int16Array(value, expectedLength) {
  const view = int16View(value);
  if (view.length === expectedLength && value instanceof Int16Array) return value;
  const out = new Int16Array(expectedLength);
  out.set(view.slice(0, expectedLength));
  return out;
}

function uint8Array(value, expectedLength) {
  const view = uint8View(value);
  if (view.length === expectedLength && value instanceof Uint8Array) return value;
  const out = new Uint8Array(expectedLength);
  out.set(view.slice(0, expectedLength));
  return out;
}

function uint16Array(value, expectedLength) {
  const view = uint16View(value);
  if (view.length === expectedLength && value instanceof Uint16Array) return value;
  const out = new Uint16Array(expectedLength);
  out.set(view.slice(0, expectedLength));
  return out;
}

function uint32Array(value) {
  if (value instanceof Uint32Array) return value;
  return new Uint32Array(Array.isArray(value) || ArrayBuffer.isView(value) ? value : []);
}

function int32Array(value) {
  if (value instanceof Int32Array) return value;
  return new Int32Array(Array.isArray(value) || ArrayBuffer.isView(value) ? value : []);
}

function int16View(value) {
  if (value instanceof Int16Array) return value;
  if (value instanceof ArrayBuffer) return new Int16Array(value);
  if (ArrayBuffer.isView(value)) return new Int16Array(value.buffer, value.byteOffset, Math.floor(value.byteLength / 2));
  return new Int16Array(0);
}

function uint8View(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return new Uint8Array(0);
}

function uint16View(value) {
  if (value instanceof Uint16Array) return value;
  if (value instanceof ArrayBuffer) return new Uint16Array(value);
  if (ArrayBuffer.isView(value)) return new Uint16Array(value.buffer, value.byteOffset, Math.floor(value.byteLength / 2));
  return new Uint16Array(0);
}

function uint32View(value) {
  if (value instanceof Uint32Array) return value;
  if (value instanceof ArrayBuffer) return new Uint32Array(value);
  if (ArrayBuffer.isView(value)) return new Uint32Array(value.buffer, value.byteOffset, Math.floor(value.byteLength / 4));
  return new Uint32Array(0);
}

function int32View(value) {
  if (value instanceof Int32Array) return value;
  if (value instanceof ArrayBuffer) return new Int32Array(value);
  if (ArrayBuffer.isView(value)) return new Int32Array(value.buffer, value.byteOffset, Math.floor(value.byteLength / 4));
  return new Int32Array(0);
}

function byteLength(value) {
  if (!value) return 0;
  if (typeof value.byteLength === "number") return value.byteLength;
  if (value.buffer && typeof value.buffer.byteLength === "number") return value.buffer.byteLength;
  return 0;
}

function cloneWorldgenSettings(settings) {
  return settings && typeof settings === "object"
    ? { ...settings }
    : null;
}

function finiteInt(value) {
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}

function finiteNonNegative(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}
