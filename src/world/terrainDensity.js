import {
  CHUNK_SIZE,
  SEA_LEVEL,
  WORLD_HEIGHT,
} from "../core/config.js";

export const TERRAIN_DENSITY_ARTIFACT_VERSION = 1;
export const TERRAIN_DENSITY_HORIZONTAL_STEP = 4;
export const TERRAIN_DENSITY_VERTICAL_STEP = 8;
export const TERRAIN_DENSITY_MARGIN = TERRAIN_DENSITY_HORIZONTAL_STEP;
export const TERRAIN_DENSITY_COLUMN_COUNT = CHUNK_SIZE * CHUNK_SIZE;

export function createCoarseTerrainDensityArtifact({
  cx,
  cz,
  sampleDensity,
  horizontalStep = TERRAIN_DENSITY_HORIZONTAL_STEP,
  verticalStep = TERRAIN_DENSITY_VERTICAL_STEP,
  margin = TERRAIN_DENSITY_MARGIN,
} = {}) {
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) {
    throw new TypeError("createCoarseTerrainDensityArtifact requires integer chunk coordinates");
  }
  if (typeof sampleDensity !== "function") {
    throw new TypeError("createCoarseTerrainDensityArtifact requires a sampleDensity callback");
  }

  const normalizedHorizontalStep = Math.max(1, Math.floor(horizontalStep));
  const normalizedVerticalStep = Math.max(1, Math.floor(verticalStep));
  const normalizedMargin = Math.max(0, Math.floor(margin));
  const originX = cx * CHUNK_SIZE - normalizedMargin;
  const originZ = cz * CHUNK_SIZE - normalizedMargin;
  const sampleSizeX = CHUNK_SIZE + normalizedMargin * 2;
  const sampleSizeZ = CHUNK_SIZE + normalizedMargin * 2;
  const sizeX = Math.ceil(sampleSizeX / normalizedHorizontalStep) + 1;
  const sizeY = Math.ceil((WORLD_HEIGHT - 1) / normalizedVerticalStep) + 1;
  const sizeZ = Math.ceil(sampleSizeZ / normalizedHorizontalStep) + 1;
  const samples = new Float32Array(sizeX * sizeY * sizeZ);

  for (let iz = 0; iz < sizeZ; iz += 1) {
    const z = originZ + iz * normalizedHorizontalStep;
    for (let iy = 0; iy < sizeY; iy += 1) {
      const y = Math.min(WORLD_HEIGHT - 1, iy * normalizedVerticalStep);
      for (let ix = 0; ix < sizeX; ix += 1) {
        const x = originX + ix * normalizedHorizontalStep;
        samples[densitySampleIndex(ix, iy, iz, sizeX, sizeY)] = sampleDensity(x, y, z);
      }
    }
  }

  const artifact = {
    version: TERRAIN_DENSITY_ARTIFACT_VERSION,
    cx,
    cz,
    originX,
    originZ,
    horizontalStep: normalizedHorizontalStep,
    verticalStep: normalizedVerticalStep,
    margin: normalizedMargin,
    sizeX,
    sizeY,
    sizeZ,
    samples,
    heightmap: null,
  };
  artifact.heightmap = deriveDensityHeightmap(artifact);
  return artifact;
}

export function densityAt(artifact, x, y, z) {
  if (!artifact?.samples) return Number.NEGATIVE_INFINITY;
  if (y <= 0) return Number.POSITIVE_INFINITY;
  if (y >= WORLD_HEIGHT) return Number.NEGATIVE_INFINITY;

  const fx = clamp((x - artifact.originX) / artifact.horizontalStep, 0, artifact.sizeX - 1);
  const fy = clamp(y / artifact.verticalStep, 0, artifact.sizeY - 1);
  const fz = clamp((z - artifact.originZ) / artifact.horizontalStep, 0, artifact.sizeZ - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const z0 = Math.floor(fz);
  const x1 = Math.min(artifact.sizeX - 1, x0 + 1);
  const y1 = Math.min(artifact.sizeY - 1, y0 + 1);
  const z1 = Math.min(artifact.sizeZ - 1, z0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const tz = fz - z0;

  const c000 = sampleAt(artifact, x0, y0, z0);
  const c100 = sampleAt(artifact, x1, y0, z0);
  const c010 = sampleAt(artifact, x0, y1, z0);
  const c110 = sampleAt(artifact, x1, y1, z0);
  const c001 = sampleAt(artifact, x0, y0, z1);
  const c101 = sampleAt(artifact, x1, y0, z1);
  const c011 = sampleAt(artifact, x0, y1, z1);
  const c111 = sampleAt(artifact, x1, y1, z1);
  const c00 = lerp(c000, c100, tx);
  const c10 = lerp(c010, c110, tx);
  const c01 = lerp(c001, c101, tx);
  const c11 = lerp(c011, c111, tx);
  const c0 = lerp(c00, c10, ty);
  const c1 = lerp(c01, c11, ty);
  return lerp(c0, c1, tz);
}

export function isDensitySolid(artifact, x, y, z) {
  return y === 0 || densityAt(artifact, x, y, z) >= 0;
}

export function deriveDensityHeightmap(artifact) {
  const heightmap = new Int16Array(TERRAIN_DENSITY_COLUMN_COUNT);

  for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
    const z = artifact.cz * CHUNK_SIZE + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
      const x = artifact.cx * CHUNK_SIZE + lx;
      let height = 0;
      for (let y = WORLD_HEIGHT - 1; y >= 0; y -= 1) {
        if (isDensitySolid(artifact, x, y, z)) {
          height = y;
          break;
        }
      }
      heightmap[lz * CHUNK_SIZE + lx] = height;
    }
  }

  return heightmap;
}

export function densityHeightAt(artifact, lx, lz) {
  if (!artifact?.heightmap) return 0;
  const x = Math.max(0, Math.min(CHUNK_SIZE - 1, Math.floor(lx)));
  const z = Math.max(0, Math.min(CHUNK_SIZE - 1, Math.floor(lz)));
  return artifact.heightmap[z * CHUNK_SIZE + x];
}

export function densityBaseBlockKind(artifact, x, y, z) {
  if (y < 0 || y >= WORLD_HEIGHT) return "air";
  if (y === 0) return "solid";
  if (isDensitySolid(artifact, x, y, z)) return "solid";
  return y <= SEA_LEVEL ? "water" : "air";
}

export function serializeTerrainDensityArtifact(artifact) {
  if (!artifact?.samples || !artifact?.heightmap) return null;

  const samples = new Float32Array(artifact.samples);
  const heightmap = new Int16Array(artifact.heightmap);
  return {
    data: {
      version: artifact.version,
      cx: artifact.cx,
      cz: artifact.cz,
      originX: artifact.originX,
      originZ: artifact.originZ,
      horizontalStep: artifact.horizontalStep,
      verticalStep: artifact.verticalStep,
      margin: artifact.margin,
      sizeX: artifact.sizeX,
      sizeY: artifact.sizeY,
      sizeZ: artifact.sizeZ,
      samples: samples.buffer,
      heightmap: heightmap.buffer,
    },
    transferables: [samples.buffer, heightmap.buffer],
  };
}

export function deserializeTerrainDensityArtifact(data) {
  if (!data || data.version !== TERRAIN_DENSITY_ARTIFACT_VERSION) return null;
  if (!Number.isInteger(data.cx) || !Number.isInteger(data.cz)) return null;
  if (!Number.isInteger(data.sizeX) || !Number.isInteger(data.sizeY) || !Number.isInteger(data.sizeZ)) return null;

  const samples = float32View(data.samples);
  const heightmap = int16View(data.heightmap);
  const expectedSamples = data.sizeX * data.sizeY * data.sizeZ;
  if (samples.length < expectedSamples || heightmap.length < TERRAIN_DENSITY_COLUMN_COUNT) return null;

  return {
    version: data.version,
    cx: data.cx,
    cz: data.cz,
    originX: Number(data.originX),
    originZ: Number(data.originZ),
    horizontalStep: Math.max(1, Math.floor(Number(data.horizontalStep))),
    verticalStep: Math.max(1, Math.floor(Number(data.verticalStep))),
    margin: Math.max(0, Math.floor(Number(data.margin))),
    sizeX: data.sizeX,
    sizeY: data.sizeY,
    sizeZ: data.sizeZ,
    samples: samples.slice(0, expectedSamples),
    heightmap: heightmap.slice(0, TERRAIN_DENSITY_COLUMN_COUNT),
  };
}

export function terrainDensityPayloadBytes(artifact) {
  if (!artifact?.samples || !artifact?.heightmap) return 0;
  return artifact.samples.byteLength + artifact.heightmap.byteLength;
}

function densitySampleIndex(ix, iy, iz, sizeX, sizeY) {
  return iz * sizeY * sizeX + iy * sizeX + ix;
}

function sampleAt(artifact, ix, iy, iz) {
  return artifact.samples[densitySampleIndex(ix, iy, iz, artifact.sizeX, artifact.sizeY)] ?? 0;
}

function float32View(value) {
  if (value instanceof Float32Array) return value;
  if (value instanceof ArrayBuffer) return new Float32Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Float32Array(value.buffer, value.byteOffset, Math.floor(value.byteLength / Float32Array.BYTES_PER_ELEMENT));
  }
  return new Float32Array(0);
}

function int16View(value) {
  if (value instanceof Int16Array) return value;
  if (value instanceof ArrayBuffer) return new Int16Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Int16Array(value.buffer, value.byteOffset, Math.floor(value.byteLength / Int16Array.BYTES_PER_ELEMENT));
  }
  return new Int16Array(0);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
