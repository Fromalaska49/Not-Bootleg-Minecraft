import {
  CHUNK_SECTION_SIZE,
  CHUNK_SIZE,
  WORLD_HEIGHT,
} from "../core/config.js";
import { MESH_WORKER_SCHEMA_VERSION } from "../core/workerMessages.js";
import { BLOCK_OPACITY, BlockId } from "../world/blocks.js";
import { buildChunkSectionMesh } from "./renderer.js";

const SECTION_VOLUME = CHUNK_SIZE * CHUNK_SECTION_SIZE * CHUNK_SIZE;
// The meshing worker currently retains no scratch buffers between jobs. Keep
// cache telemetry at zero until a real bounded reuse cache is introduced.
const WORKER_SCRATCH_CACHE_ENTRIES = 0;
const WORKER_SCRATCH_CACHE_LIMIT = 0;
const WORKER_CACHE_EVICTIONS = 0;

const workerScope = globalThis.self;

if (workerScope?.addEventListener) {
  workerScope.addEventListener("message", (event) => {
    const result = meshChunkMessage(event.data);
    if (!result) return;

    // Mesh vertex buffers are worker-owned until this post; transfer them back
    // to avoid cloning dense section geometry.
    workerScope.postMessage(result.message, result.transferables);
  });
}

export function meshChunkMessage(message) {
  if (message?.type !== "meshChunk") return;
  const startedAt = currentTimeMs();

  try {
    if (message.schemaVersion !== MESH_WORKER_SCHEMA_VERSION) {
      throw new Error("Unsupported mesh worker message schema");
    }
    const includeLightPayloads = message.options?.smoothLighting !== false;
    const chunk = makeWorkerChunk(message, includeLightPayloads);
    const world = makeWorkerWorld(message, chunk, includeLightPayloads);
    const sections = [];
    const transferables = [];
    const requestedSectionYs = normalizeSectionYs(message.sectionYs);

    for (const [sy, section] of chunk.sectionEntries) {
      if (requestedSectionYs.length > 0 && !requestedSectionYs.includes(sy)) continue;
      if (section.nonAirCount === 0) continue;

      const mesh = buildChunkSectionMesh(world, chunk, section, sy, message.options);
      sections.push({
        sy,
        opaque: mesh.opaque.buffer,
        transparent: mesh.transparent.buffer,
        naiveOpaqueVertices: mesh.naiveOpaqueVertices,
        naiveTransparentVertices: mesh.naiveTransparentVertices,
      });
      transferables.push(mesh.opaque.buffer, mesh.transparent.buffer);
    }

    return {
      message: {
        type: "chunkMeshed",
        schemaVersion: MESH_WORKER_SCHEMA_VERSION,
        jobId: message.jobId,
        cx: message.cx,
        cz: message.cz,
        meshVersion: message.meshVersion,
        snapshotVersion: message.snapshotVersion,
        neighborVersions: message.neighborVersions,
        provisional: Boolean(message.provisional),
        sectionYs: message.sectionYs || sectionYsForMeshedSections(sections),
        sections,
        workerCacheEntries: WORKER_SCRATCH_CACHE_ENTRIES,
        workerCacheLimit: WORKER_SCRATCH_CACHE_LIMIT,
        workerCacheEvictions: WORKER_CACHE_EVICTIONS,
        workerExecutionTimeMs: Math.max(0, currentTimeMs() - startedAt),
      },
      transferables,
    };
  } catch (error) {
    return {
      message: {
        type: "chunkMeshError",
        schemaVersion: MESH_WORKER_SCHEMA_VERSION,
        jobId: message.jobId,
        cx: message.cx,
        cz: message.cz,
        meshVersion: message.meshVersion,
        snapshotVersion: message.snapshotVersion,
        neighborVersions: message.neighborVersions,
        provisional: Boolean(message.provisional),
        workerCacheEntries: WORKER_SCRATCH_CACHE_ENTRIES,
        workerCacheLimit: WORKER_SCRATCH_CACHE_LIMIT,
        workerCacheEvictions: WORKER_CACHE_EVICTIONS,
        workerExecutionTimeMs: Math.max(0, currentTimeMs() - startedAt),
        error: error?.message || String(error),
      },
      transferables: [],
    };
  }
}

function currentTimeMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function makeWorkerChunk(message, includeLightPayloads = true) {
  const sections = new Map();
  for (const sectionData of message.sections || []) {
    const section = makeWorkerSection(sectionData, includeLightPayloads);
    sections.set(sectionData.sy, section);
  }

  return {
    cx: message.cx,
    cz: message.cz,
    sectionEntries: sections.entries(),
    getSkyLightLocal(lx, y, lz) {
      return getLightLocal(sections, "skyLight", lx, y, lz);
    },
    getBlockLightLocal(lx, y, lz) {
      return getLightLocal(sections, "blockLight", lx, y, lz);
    },
  };
}

function makeWorkerSection(sectionData, includeLightPayloads = true) {
  const blocks = new Uint8Array(sectionData.blocks);
  const metadata = new Uint8Array(sectionData.metadata || 0);
  const skyLight = includeLightPayloads && sectionData.skyLight ? new Uint8Array(sectionData.skyLight) : null;
  const blockLight = includeLightPayloads && sectionData.blockLight ? new Uint8Array(sectionData.blockLight) : null;
  return {
    blocks,
    metadata,
    skyLight,
    blockLight,
    nonAirCount: Number.isInteger(sectionData.nonAirCount)
      ? Math.max(0, sectionData.nonAirCount)
      : countNonAirBlocks(blocks),
    getLocal(lx, ly, lz) {
      return blocks[sectionIndex(lx, ly, lz)] || BlockId.AIR;
    },
    getMetadataLocal(lx, ly, lz) {
      return metadata[sectionIndex(lx, ly, lz)] || 0;
    },
    getStateLocal(lx, ly, lz) {
      const index = sectionIndex(lx, ly, lz);
      return {
        id: blocks[index] || BlockId.AIR,
        metadata: metadata[index] || 0,
      };
    },
  };
}

function makeWorkerWorld(message, chunk, includeLightPayloads = true) {
  const sections = new Map(chunk.sectionEntries);
  chunk.sectionEntries = sections.entries();
  const openSkyCache = includeLightPayloads ? new Map() : null;
  const verticalSlices = makeVerticalSliceMap(message.verticalSlices, includeLightPayloads);
  const boundaryYMin = Number.isInteger(message.boundaryYMin) ? message.boundaryYMin : 0;
  const boundaryYMax = Number.isInteger(message.boundaryYMax)
    ? message.boundaryYMax
    : inferBoundaryYMax(message.boundaries);
  const boundaries = {
    west: new Uint8Array(message.boundaries?.west || 0),
    east: new Uint8Array(message.boundaries?.east || 0),
    north: new Uint8Array(message.boundaries?.north || 0),
    south: new Uint8Array(message.boundaries?.south || 0),
  };
  const boundaryLights = includeLightPayloads ? {
    skyWest: new Uint8Array(message.boundaryLights?.skyWest || 0),
    skyEast: new Uint8Array(message.boundaryLights?.skyEast || 0),
    skyNorth: new Uint8Array(message.boundaryLights?.skyNorth || 0),
    skySouth: new Uint8Array(message.boundaryLights?.skySouth || 0),
    blockWest: new Uint8Array(message.boundaryLights?.blockWest || 0),
    blockEast: new Uint8Array(message.boundaryLights?.blockEast || 0),
    blockNorth: new Uint8Array(message.boundaryLights?.blockNorth || 0),
    blockSouth: new Uint8Array(message.boundaryLights?.blockSouth || 0),
  } : null;
  const baseX = message.cx * CHUNK_SIZE;
  const baseZ = message.cz * CHUNK_SIZE;
  const getBlock = (x, y, z) => {
    if (y < 0 || y >= WORLD_HEIGHT) return BlockId.AIR;

    const lx = x - baseX;
    const lz = z - baseZ;
    if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
      const sectionBlock = getSectionBlock(sections, lx, y, lz);
      if (sectionBlock != null) return sectionBlock;
      const sliceBlock = getVerticalSliceBlock(verticalSlices, y, lx, lz);
      return sliceBlock ?? BlockId.AIR;
    }

    if (lx === -1 && lz >= 0 && lz < CHUNK_SIZE) return getBoundaryValue(boundaries.west, boundaryYMin, boundaryYMax, y, lz) ?? BlockId.AIR;
    if (lx === CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) return getBoundaryValue(boundaries.east, boundaryYMin, boundaryYMax, y, lz) ?? BlockId.AIR;
    if (lz === -1 && lx >= 0 && lx < CHUNK_SIZE) return getBoundaryValue(boundaries.north, boundaryYMin, boundaryYMax, y, lx) ?? BlockId.AIR;
    if (lz === CHUNK_SIZE && lx >= 0 && lx < CHUNK_SIZE) return getBoundaryValue(boundaries.south, boundaryYMin, boundaryYMax, y, lx) ?? BlockId.AIR;
    return BlockId.AIR;
  };

  return {
    getBlock,
    getSkyLight(x, y, z) {
      if (!includeLightPayloads) return 15;
      const level = getWorldLight(chunk, verticalSlices, boundaryLights, boundaryYMin, boundaryYMax, "sky", x, y, z, baseX, baseZ);
      if (level != null) return level;
      return isOpenToSky(getBlock, openSkyCache, x, y, z) ? 15 : 0;
    },
    getBlockLight(x, y, z) {
      if (!includeLightPayloads) return 0;
      return getWorldLight(chunk, verticalSlices, boundaryLights, boundaryYMin, boundaryYMax, "block", x, y, z, baseX, baseZ) ?? 0;
    },
  };
}

function makeVerticalSliceMap(sliceData = [], includeLightPayloads = true) {
  const slices = new Map();
  for (const entry of sliceData || []) {
    if (!Number.isInteger(entry?.y)) continue;
    slices.set(entry.y, {
      blocks: new Uint8Array(entry.blocks || 0),
      skyLight: includeLightPayloads && entry.skyLight ? new Uint8Array(entry.skyLight) : null,
      blockLight: includeLightPayloads && entry.blockLight ? new Uint8Array(entry.blockLight) : null,
    });
  }
  return slices;
}

function inferBoundaryYMax(boundaries = {}) {
  const height = Math.floor((boundaries.west?.byteLength ?? 0) / CHUNK_SIZE);
  return height > 0 ? height - 1 : -1;
}

function getBoundaryValue(buffer, yMin, yMax, y, offset) {
  if (!buffer || y < yMin || y > yMax || offset < 0 || offset >= CHUNK_SIZE) return null;
  const index = (y - yMin) * CHUNK_SIZE + offset;
  return index >= 0 && index < buffer.length ? buffer[index] : null;
}

function getVerticalSliceBlock(slices, y, lx, lz) {
  const slice = slices.get(y);
  if (!slice) return null;
  return slice.blocks[lz * CHUNK_SIZE + lx] ?? BlockId.AIR;
}

function getVerticalSliceLight(slices, type, y, lx, lz) {
  const slice = slices.get(y);
  if (!slice) return null;
  const buffer = type === "sky" ? slice.skyLight : slice.blockLight;
  if (!buffer) return null;
  return buffer[lz * CHUNK_SIZE + lx] ?? 0;
}

function getSectionBlock(sections, lx, y, lz) {
  const sy = Math.floor(y / CHUNK_SECTION_SIZE);
  const section = sections.get(sy);
  if (!section) return null;
  return section.getLocal(lx, y % CHUNK_SECTION_SIZE, lz);
}

function getLightLocal(sections, field, lx, y, lz) {
  const sy = Math.floor(y / CHUNK_SECTION_SIZE);
  const section = sections.get(sy);
  if (!section || !section[field]) return null;
  return getNibble(section[field], sectionIndex(lx, y % CHUNK_SECTION_SIZE, lz));
}

function getWorldLight(chunk, verticalSlices, boundaryLights, boundaryYMin, boundaryYMax, type, x, y, z, baseX, baseZ) {
  if (y < 0 || y >= WORLD_HEIGHT) return 0;

  const lx = x - baseX;
  const lz = z - baseZ;
  if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
    const sectionLevel = type === "sky"
      ? chunk.getSkyLightLocal(lx, y, lz)
      : chunk.getBlockLightLocal(lx, y, lz);
    if (sectionLevel != null) return sectionLevel;
    return getVerticalSliceLight(verticalSlices, type, y, lx, lz);
  }

  const prefix = type === "sky" ? "sky" : "block";
  if (lx === -1 && lz >= 0 && lz < CHUNK_SIZE) {
    return getBoundaryValue(boundaryLights[`${prefix}West`], boundaryYMin, boundaryYMax, y, lz);
  }
  if (lx === CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
    return getBoundaryValue(boundaryLights[`${prefix}East`], boundaryYMin, boundaryYMax, y, lz);
  }
  if (lz === -1 && lx >= 0 && lx < CHUNK_SIZE) {
    return getBoundaryValue(boundaryLights[`${prefix}North`], boundaryYMin, boundaryYMax, y, lx);
  }
  if (lz === CHUNK_SIZE && lx >= 0 && lx < CHUNK_SIZE) {
    return getBoundaryValue(boundaryLights[`${prefix}South`], boundaryYMin, boundaryYMax, y, lx);
  }
  return null;
}

function isOpenToSky(getBlock, cache, x, y, z) {
  if (y < 0 || y >= WORLD_HEIGHT) return false;

  const key = `${x},${z}`;
  let highestOpaqueY = cache.get(key);
  if (highestOpaqueY == null) {
    highestOpaqueY = -1;
    for (let scanY = WORLD_HEIGHT - 1; scanY >= 0; scanY -= 1) {
      if ((BLOCK_OPACITY[getBlock(x, scanY, z)] ?? 0) >= 15) {
        highestOpaqueY = scanY;
        break;
      }
    }
    cache.set(key, highestOpaqueY);
  }

  return y > highestOpaqueY;
}

function countNonAirBlocks(blocks) {
  let count = 0;
  for (const id of blocks) {
    if (id !== BlockId.AIR) count += 1;
  }
  return count;
}

function normalizeSectionYs(sectionYs) {
  if (!Array.isArray(sectionYs)) return [];
  const unique = [];
  for (let index = 0; index < sectionYs.length; index += 1) {
    const sy = sectionYs[index];
    if (!Number.isInteger(sy) || sy < 0) continue;
    if (unique.includes(sy)) continue;
    unique.push(sy);
  }
  unique.sort((a, b) => a - b);
  return unique;
}

function sectionYsForMeshedSections(sections) {
  const sectionYs = [];
  for (let index = 0; index < sections.length; index += 1) {
    sectionYs.push(sections[index].sy);
  }
  return sectionYs;
}

function sectionIndex(lx, ly, lz) {
  return ly * CHUNK_SIZE * CHUNK_SIZE + lz * CHUNK_SIZE + lx;
}

function getNibble(array, index) {
  const byte = array[index >> 1] || 0;
  return (index & 1) === 0 ? byte & 0x0f : byte >> 4;
}
