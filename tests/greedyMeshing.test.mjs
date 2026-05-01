import assert from "node:assert/strict";
import { buildChunkMesh } from "../src/render/renderer.js";
import { getTextureIndex } from "../src/assets/textureManifest.js";
import {
  CHUNK_SIZE,
  FACE_DOWN,
  FACE_NORTH,
  FACE_UP,
} from "../src/core/config.js";
import { BlockId, RenderType, getBlock, tileForBlockFace } from "../src/world/blocks.js";
import { Chunk, ChunkLifecycleState } from "../src/world/chunk.js";

const MESH_VERTEX_FLOATS = 9;

const flatChunk = new Chunk(0, 0);
for (let z = 0; z < CHUNK_SIZE; z += 1) {
  for (let x = 0; x < CHUNK_SIZE; x += 1) {
    flatChunk.setLocal(x, 1, z, BlockId.DIRT);
  }
}

const flatMesh = buildChunkMesh(localChunkWorld(flatChunk), flatChunk);
assert.equal(flatMesh.opaque.length, 36 * MESH_VERTEX_FLOATS);
assert.ok(flatMesh.opaque.length < flatMesh.naiveVertices * MESH_VERTEX_FLOATS);
assert.ok(flatMesh.opaque.length / MESH_VERTEX_FLOATS <= flatMesh.naiveVertices / 4);

const boundaryLightChunk = new Chunk(0, 0);
boundaryLightChunk.setLocal(15, 1, 1, BlockId.STONE);
boundaryLightChunk.setLocal(15, 1, 2, BlockId.STONE);

const sameLightMesh = buildChunkMesh(localChunkWorld(boundaryLightChunk), boundaryLightChunk);
assert.equal(sameLightMesh.opaque.length, 36 * MESH_VERTEX_FLOATS);

const splitLightMesh = buildChunkMesh(
  localChunkWorld(boundaryLightChunk, {
    skyLight: new Map([
      ["16,1,1", 15],
      ["16,1,2", 0],
    ]),
  }),
  boundaryLightChunk,
);
assert.equal(splitLightMesh.opaque.length, 42 * MESH_VERTEX_FLOATS);
assert.ok(vertexLightPairs(splitLightMesh.opaque).some(([skyLight]) => skyLight === 15));
assert.ok(vertexLightPairs(splitLightMesh.opaque).some(([skyLight]) => skyLight === 0));

const blockLightMesh = buildChunkMesh(
  localChunkWorld(boundaryLightChunk, {
    blockLight: new Map([
      ["16,1,1", 12],
      ["16,1,2", 4],
    ]),
  }),
  boundaryLightChunk,
);
assert.equal(blockLightMesh.opaque.length, 42 * MESH_VERTEX_FLOATS);
assert.ok(vertexLightPairs(blockLightMesh.opaque).some(([, blockLight]) => blockLight === 12));
assert.ok(vertexLightPairs(blockLightMesh.opaque).some(([, blockLight]) => blockLight === 4));

const materialSplitChunk = new Chunk(0, 0);
materialSplitChunk.setLocal(1, 1, 1, BlockId.SAND);
materialSplitChunk.setLocal(2, 1, 1, BlockId.SANDSTONE);
const materialSplitMesh = buildChunkMesh(localChunkWorld(materialSplitChunk), materialSplitChunk);
assert.equal(materialSplitMesh.opaque.length, 60 * MESH_VERTEX_FLOATS);
assert.equal(materialSplitMesh.naiveOpaqueVertices, 60);

const transparentPairChunk = new Chunk(0, 0);
transparentPairChunk.setLocal(1, 1, 1, BlockId.GLASS);
transparentPairChunk.setLocal(2, 1, 1, BlockId.GLASS);
const transparentPairMesh = buildChunkMesh(localChunkWorld(transparentPairChunk), transparentPairChunk);
assert.equal(transparentPairMesh.opaque.length, 0);
assert.equal(transparentPairMesh.transparent.length, 60 * MESH_VERTEX_FLOATS);
assert.equal(transparentPairMesh.naiveTransparentVertices, 60);

const crossPairChunk = new Chunk(0, 0);
crossPairChunk.setLocal(1, 1, 1, BlockId.POPPY);
crossPairChunk.setLocal(2, 1, 1, BlockId.DANDELION);
const crossPairMesh = buildChunkMesh(localChunkWorld(crossPairChunk), crossPairChunk);
assert.equal(crossPairMesh.opaque.length, 0);
assert.equal(crossPairMesh.transparent.length, 24 * MESH_VERTEX_FLOATS);
assert.equal(crossPairMesh.naiveTransparentVertices, 24);
const crossTextureCounts = textureCounts(crossPairMesh.transparent);
assert.equal(crossTextureCounts.get(getTextureIndex(tileForBlockFace(BlockId.POPPY, FACE_NORTH))), 12);
assert.equal(crossTextureCounts.get(getTextureIndex(tileForBlockFace(BlockId.DANDELION, FACE_NORTH))), 12);

const vegetationChunk = new Chunk(0, 0);
vegetationChunk.setLocal(1, 1, 1, BlockId.TALL_GRASS);
vegetationChunk.setLocal(2, 1, 1, BlockId.BROWN_MUSHROOM);
vegetationChunk.setLocal(3, 1, 1, BlockId.RED_MUSHROOM);
vegetationChunk.setLocal(4, 1, 1, BlockId.FERN);
const vegetationMesh = buildChunkMesh(localChunkWorld(vegetationChunk), vegetationChunk);
assert.equal(vegetationMesh.opaque.length, 0);
assert.equal(vegetationMesh.transparent.length, 48 * MESH_VERTEX_FLOATS);
const vegetationTextureCounts = textureCounts(vegetationMesh.transparent);
for (const blockId of [BlockId.TALL_GRASS, BlockId.BROWN_MUSHROOM, BlockId.RED_MUSHROOM, BlockId.FERN]) {
  assert.equal(vegetationTextureCounts.get(getTextureIndex(tileForBlockFace(blockId, FACE_NORTH))), 12);
}

const lilyPadChunk = new Chunk(0, 0);
lilyPadChunk.setLocal(1, 1, 1, BlockId.LILY_PAD);
const lilyPadMesh = buildChunkMesh(localChunkWorld(lilyPadChunk), lilyPadChunk);
assert.equal(getBlock(BlockId.LILY_PAD).renderType, RenderType.LAYER);
assert.equal(lilyPadMesh.opaque.length, 0);
assert.equal(lilyPadMesh.transparent.length, 30 * MESH_VERTEX_FLOATS);
assert.equal(
  textureCounts(lilyPadMesh.transparent).get(getTextureIndex(tileForBlockFace(BlockId.LILY_PAD, FACE_UP))),
  30,
);

const floorTorchChunk = new Chunk(0, 0);
floorTorchChunk.setLocal(1, 1, 1, BlockId.TORCH, 5);
const floorTorchMesh = buildChunkMesh(localChunkWorld(floorTorchChunk), floorTorchChunk);
assert.equal(getBlock(BlockId.TORCH).renderType, RenderType.TORCH);
assert.equal(floorTorchMesh.opaque.length, 0);
assert.equal(floorTorchMesh.transparent.length, 30 * MESH_VERTEX_FLOATS);
assert.equal(floorTorchMesh.naiveTransparentVertices, 30);
const floorTorchBounds = meshBounds(floorTorchMesh.transparent);
assert.ok(floorTorchBounds.minX > 1.43 && floorTorchBounds.maxX < 1.57);
assert.ok(floorTorchBounds.minZ > 1.43 && floorTorchBounds.maxZ < 1.57);
assert.ok(floorTorchBounds.minY >= 1 && floorTorchBounds.maxY <= 1.625);

const wallTorchChunk = new Chunk(0, 0);
wallTorchChunk.setLocal(1, 1, 1, BlockId.TORCH, 1);
const wallTorchMesh = buildChunkMesh(localChunkWorld(wallTorchChunk), wallTorchChunk);
assert.equal(wallTorchMesh.opaque.length, 0);
assert.equal(wallTorchMesh.transparent.length, 30 * MESH_VERTEX_FLOATS);
const wallTorchBounds = meshBounds(wallTorchMesh.transparent);
assert.ok(wallTorchBounds.maxX > floorTorchBounds.maxX, "east-facing wall torch leans away from its support");
assert.ok(wallTorchBounds.minX < 1.3, "east-facing wall torch starts near the supporting wall face");
assert.ok(wallTorchBounds.minY > floorTorchBounds.minY, "wall torch is mounted above the floor");
assert.ok(
  textureCounts(wallTorchMesh.transparent).has(getTextureIndex(tileForBlockFace(BlockId.TORCH, FACE_NORTH))),
  "wall torch uses the torch texture, not the generic plant texture",
);

const sectionBoundaryChunk = new Chunk(0, 0);
sectionBoundaryChunk.setLocal(1, 15, 1, BlockId.STONE);
sectionBoundaryChunk.setLocal(1, 16, 1, BlockId.STONE);
const sectionBoundaryMesh = buildChunkMesh(localChunkWorld(sectionBoundaryChunk), sectionBoundaryChunk);
assert.equal(sectionBoundaryMesh.opaque.length, 60 * MESH_VERTEX_FLOATS);
assert.equal(sectionBoundaryMesh.naiveOpaqueVertices, 60);

const westChunk = new Chunk(0, 0);
const eastChunk = new Chunk(1, 0);
westChunk.setLocal(15, 1, 1, BlockId.STONE);
eastChunk.setLocal(0, 1, 1, BlockId.STONE);
const chunkBoundaryWorld = multiChunkWorld([westChunk, eastChunk]);
const chunkBoundaryMesh = buildChunkMesh(chunkBoundaryWorld, westChunk);
assert.equal(chunkBoundaryMesh.opaque.length, 30 * MESH_VERTEX_FLOATS);
assert.equal(chunkBoundaryMesh.naiveOpaqueVertices, 30);

const missingNeighborChunk = new Chunk(0, 0);
missingNeighborChunk.setLocal(15, 1, 1, BlockId.STONE);
const missingNeighborMesh = buildChunkMesh(localChunkWorld(missingNeighborChunk), missingNeighborChunk);
assert.equal(missingNeighborMesh.opaque.length, 36 * MESH_VERTEX_FLOATS);
assert.equal(missingNeighborMesh.naiveOpaqueVertices, 36);

const generatedFallbackBoundaryChunk = new Chunk(0, 0);
generatedFallbackBoundaryChunk.setLocal(15, 1, 1, BlockId.STONE);
const generatedFallbackBoundaryMesh = buildChunkMesh(
  loadedChunkWorld([generatedFallbackBoundaryChunk], { fallbackBlock: BlockId.STONE }),
  generatedFallbackBoundaryChunk,
  { smoothLighting: false },
);
assert.equal(generatedFallbackBoundaryMesh.opaque.length, 36 * MESH_VERTEX_FLOATS);
assert.equal(generatedFallbackBoundaryMesh.naiveOpaqueVertices, 36);

const unloadingBoundaryChunk = new Chunk(0, 0);
const unloadingEastChunk = new Chunk(1, 0);
unloadingBoundaryChunk.setLocal(15, 1, 1, BlockId.STONE);
unloadingEastChunk.setLocal(0, 1, 1, BlockId.STONE);
unloadingEastChunk.setLifecycleState(ChunkLifecycleState.UNLOADING);
const unloadingBoundaryMesh = buildChunkMesh(
  loadedChunkWorld([unloadingBoundaryChunk, unloadingEastChunk]),
  unloadingBoundaryChunk,
  { smoothLighting: false },
);
assert.equal(unloadingBoundaryMesh.opaque.length, 36 * MESH_VERTEX_FLOATS);
assert.equal(unloadingBoundaryMesh.naiveOpaqueVertices, 36);

const grassSurfaceChunk = new Chunk(0, 0);
for (let z = 0; z < CHUNK_SIZE; z += 1) {
  for (let x = 0; x < CHUNK_SIZE; x += 1) {
    grassSurfaceChunk.setLocal(x, 1, z, BlockId.GRASS_BLOCK);
  }
}
const grassSurfaceMesh = buildChunkMesh(localChunkWorld(grassSurfaceChunk), grassSurfaceChunk);
const grassTextureCounts = textureCounts(grassSurfaceMesh.opaque);
assert.equal(grassTextureCounts.get(getTextureIndex(tileForBlockFace(BlockId.GRASS_BLOCK, FACE_UP))), 6);
assert.equal(grassTextureCounts.get(getTextureIndex(tileForBlockFace(BlockId.GRASS_BLOCK, FACE_DOWN))), 6);
assert.equal(grassTextureCounts.get(getTextureIndex(tileForBlockFace(BlockId.GRASS_BLOCK, FACE_NORTH))), 24);
assert.ok(grassSurfaceMesh.opaque.length < grassSurfaceMesh.naiveVertices * MESH_VERTEX_FLOATS);

console.log("greedy meshing tests ok");

function vertexLightPairs(mesh) {
  const pairs = [];
  for (let index = 0; index < mesh.length; index += MESH_VERTEX_FLOATS) {
    pairs.push([mesh[index + 7], mesh[index + 8]]);
  }
  return pairs;
}

function textureCounts(mesh) {
  const counts = new Map();
  for (let index = 0; index < mesh.length; index += MESH_VERTEX_FLOATS) {
    const texture = Math.floor(mesh[index + 6]);
    counts.set(texture, (counts.get(texture) ?? 0) + 1);
  }
  return counts;
}

function meshBounds(mesh) {
  const bounds = {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
    minZ: Number.POSITIVE_INFINITY,
    maxZ: Number.NEGATIVE_INFINITY,
  };
  for (let index = 0; index < mesh.length; index += MESH_VERTEX_FLOATS) {
    const x = mesh[index];
    const y = mesh[index + 1];
    const z = mesh[index + 2];
    bounds.minX = Math.min(bounds.minX, x);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxY = Math.max(bounds.maxY, y);
    bounds.minZ = Math.min(bounds.minZ, z);
    bounds.maxZ = Math.max(bounds.maxZ, z);
  }
  return bounds;
}

function localChunkWorld(chunk, { skyLight = new Map(), blockLight = new Map() } = {}) {
  return multiChunkWorld([chunk], { skyLight, blockLight });
}

function multiChunkWorld(chunks, { skyLight = new Map(), blockLight = new Map() } = {}) {
  const chunkMap = new Map(chunks.map((chunk) => [`${chunk.cx},${chunk.cz}`, chunk]));
  return {
    getBlock(x, y, z) {
      const cx = Math.floor(x / CHUNK_SIZE);
      const cz = Math.floor(z / CHUNK_SIZE);
      const chunk = chunkMap.get(`${cx},${cz}`);
      if (!chunk) return BlockId.AIR;

      const lx = x - chunk.cx * CHUNK_SIZE;
      const lz = z - chunk.cz * CHUNK_SIZE;
      return chunk.getLocal(lx, y, lz);
    },
    getSkyLight(x, y, z) {
      return skyLight.get(`${x},${y},${z}`) ?? 0;
    },
    getBlockLight(x, y, z) {
      return blockLight.get(`${x},${y},${z}`) ?? 0;
    },
  };
}

function loadedChunkWorld(chunks, { fallbackBlock = BlockId.AIR } = {}) {
  const chunkMap = new Map(chunks.map((chunk) => [`${chunk.cx},${chunk.cz}`, chunk]));
  return {
    getChunk(cx, cz) {
      return chunkMap.get(`${cx},${cz}`) ?? null;
    },
    getBlock(x, y, z) {
      const cx = Math.floor(x / CHUNK_SIZE);
      const cz = Math.floor(z / CHUNK_SIZE);
      const chunk = chunkMap.get(`${cx},${cz}`);
      if (!chunk) return fallbackBlock;

      const lx = x - chunk.cx * CHUNK_SIZE;
      const lz = z - chunk.cz * CHUNK_SIZE;
      return chunk.getLocal(lx, y, lz);
    },
    getSkyLight() {
      return 0;
    },
    getBlockLight() {
      return 0;
    },
  };
}
