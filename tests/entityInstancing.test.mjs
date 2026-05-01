import assert from "node:assert/strict";
import { CHUNK_SECTION_COUNT, CHUNK_SECTION_SIZE, CHUNK_SIZE } from "../src/core/config.js";
import {
  Renderer,
  collectLightHandoffDiagnostics,
  getMeshSectionYs,
  needsLightHandoffCheck,
  writeRenderDistanceScopePosition,
} from "../src/render/renderer.js";
import {
  ChunkActivityClass,
  ChunkLoadingScope,
  writeChunkActivityHint,
} from "../src/core/chunkPreload.js";
import {
  EntityType,
  HostileMobType,
  PassiveMobType,
} from "../src/world/entities.js";
import { ItemId, getItemTextureId } from "../src/world/items.js";
import { BlockId } from "../src/world/blocks.js";
import { ChunkLifecycleState, SectionDirtyFlag, SectionDirtyReason } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

function createNoopCanvas2dContext() {
  return new Proxy({}, {
    get(target, property) {
      if (!(property in target)) target[property] = () => {};
      return target[property];
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    },
  });
}

function createFakeWebGlContext({ webgl2 = false } = {}) {
  let nextAttrib = 0;
  const attribs = new Map();
  return {
    ARRAY_BUFFER: 0x8892,
    BLEND: 0x0be2,
    COLOR_BUFFER_BIT: 0x4000,
    COMPILE_STATUS: 0x8b81,
    CULL_FACE: 0x0b44,
    DEPTH_BUFFER_BIT: 0x0100,
    DEPTH_TEST: 0x0b71,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    FRAGMENT_SHADER: 0x8b30,
    LEQUAL: 0x0203,
    LINK_STATUS: 0x8b82,
    LINES: 0x0001,
    NEAREST: 0x2600,
    RGBA: 0x1908,
    RGBA8: 0x8058,
    STATIC_DRAW: 0x88e4,
    TEXTURE_2D: 0x0de1,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TRIANGLES: 0x0004,
    CLAMP_TO_EDGE: 0x812f,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    SRC_ALPHA: 0x0302,
    UNSIGNED_BYTE: 0x1401,
    VERTEX_SHADER: 0x8b31,
    drawCalls: 0,
    instancedDraws: 0,
    bufferUploadBytes: 0,
    bufferDataHadNonFinite: false,
    programsCreated: 0,
    uniform4fHadNonFinite: false,
    vertexAttribDivisorCalls: 0,
    activeTexture() {},
    attachShader() {},
    beginQuery: webgl2 ? function beginQuery() {} : undefined,
    bindBuffer() {},
    bindBufferBase: webgl2 ? function bindBufferBase() {} : undefined,
    bindSampler: webgl2 ? function bindSampler() {} : undefined,
    bindTexture() {},
    bindVertexArray: webgl2 ? function bindVertexArray() {} : undefined,
    blendFunc() {},
    bufferData(_target, data) {
      this.bufferUploadBytes += Number(data?.byteLength ?? data ?? 0);
      if (data && typeof data.length === "number") {
        for (let index = 0; index < data.length; index += 1) {
          if (!Number.isFinite(data[index])) {
            this.bufferDataHadNonFinite = true;
            break;
          }
        }
      }
    },
    clear() {},
    clearColor() {},
    clientWaitSync: webgl2 ? function clientWaitSync() { return 0; } : undefined,
    compileShader() {},
    createBuffer() { return {}; },
    createProgram() {
      this.programsCreated += 1;
      return {};
    },
    createQuery: webgl2 ? function createQuery() { return {}; } : undefined,
    createSampler: webgl2 ? function createSampler() { return {}; } : undefined,
    createShader() { return {}; },
    createTexture() { return {}; },
    createVertexArray: webgl2 ? function createVertexArray() { return {}; } : undefined,
    deleteBuffer() {},
    deleteQuery: webgl2 ? function deleteQuery() {} : undefined,
    deleteSampler: webgl2 ? function deleteSampler() {} : undefined,
    deleteShader() {},
    deleteSync: webgl2 ? function deleteSync() {} : undefined,
    deleteVertexArray: webgl2 ? function deleteVertexArray() {} : undefined,
    depthFunc() {},
    depthMask() {},
    disable() {},
    drawArrays() { this.drawCalls += 1; },
    drawArraysInstanced: webgl2 ? function drawArraysInstanced() { this.instancedDraws += 1; } : undefined,
    enable() {},
    enableVertexAttribArray() {},
    endQuery: webgl2 ? function endQuery() {} : undefined,
    fenceSync: webgl2 ? function fenceSync() { return {}; } : undefined,
    getAttribLocation(_program, name) {
      if (!attribs.has(name)) attribs.set(name, nextAttrib++);
      return attribs.get(name);
    },
    getExtension() { return null; },
    getProgramInfoLog() { return ""; },
    getProgramParameter() { return true; },
    getQueryParameter: webgl2 ? function getQueryParameter() { return 0; } : undefined,
    getShaderInfoLog() { return ""; },
    getShaderParameter() { return true; },
    getUniformLocation() { return {}; },
    invalidateFramebuffer: webgl2 ? function invalidateFramebuffer() {} : undefined,
    linkProgram() {},
    samplerParameteri: webgl2 ? function samplerParameteri() {} : undefined,
    shaderSource() {},
    texImage2D() {},
    texImage3D: webgl2 ? function texImage3D() {} : undefined,
    texParameteri() {},
    texStorage2D: webgl2 ? function texStorage2D() {} : undefined,
    texSubImage2D: webgl2 ? function texSubImage2D() {} : undefined,
    texSubImage3D: webgl2 ? function texSubImage3D() {} : undefined,
    uniform1f() {},
    uniform1i() {},
    uniform3fv() {},
    uniform4f(_location, x, y, z, w) {
      if (![x, y, z, w].every(Number.isFinite)) this.uniform4fHadNonFinite = true;
    },
    uniformBlockBinding: webgl2 ? function uniformBlockBinding() {} : undefined,
    uniformMatrix4fv() {},
    useProgram() {},
    vertexAttribDivisor: webgl2 ? function vertexAttribDivisor() {
      this.vertexAttribDivisorCalls += 1;
    } : undefined,
    vertexAttribPointer() {},
    viewport() {},
  };
}

function createCanvas(gl, { webgl2 = false } = {}) {
  return {
    clientWidth: 640,
    clientHeight: 360,
    width: 640,
    height: 360,
    addEventListener() {},
    getContext(type) {
      if (type === "webgl2") return webgl2 ? gl : null;
      if (type === "webgl") return webgl2 ? null : gl;
      return null;
    },
  };
}

function createEntityWorld() {
  const entities = [
    { position: [0, 64, 0], aabb: { min: [-0.3, 0, -0.3], max: [0.3, 1.8, 0.3] }, color: [1, 0, 0, 1] },
    { position: [2, 64, 0], aabb: { min: [-0.25, 0, -0.25], max: [0.25, 1.6, 0.25] }, color: [0, 1, 0, 1] },
    { position: [4, 64, 0], aabb: { min: [-0.35, 0, -0.35], max: [0.35, 1.9, 0.35] }, color: [0, 0, 1, 1] },
  ];
  return {
    chunks: new Map(),
    timeOfDay: 6000,
    getSkyBrightness() { return 1; },
    forEachRenderableEntity(callback) {
      for (const entity of entities) callback(entity);
    },
  };
}

function createManyEntityWorld(count) {
  return {
    chunks: new Map(),
    timeOfDay: 6000,
    getSkyBrightness() { return 1; },
    forEachRenderableEntity(callback) {
      for (let index = 0; index < count; index += 1) {
        callback({
          position: [index % 32, 64, Math.floor(index / 32)],
          aabb: { min: [-0.3, 0, -0.3], max: [0.3, 1.8, 0.3] },
          color: [1, 1, 1, 1],
        });
      }
    },
  };
}

function createDroppedItemIconWorld({ includeTexture = true } = {}) {
  return {
    chunks: new Map(),
    timeOfDay: 6000,
    getSkyBrightness() { return 1; },
    forEachRenderableEntity(callback) {
      callback({
        type: EntityType.ITEM,
        position: [0, 64, 0],
        aabb: { min: [-0.18, 0, -0.18], max: [0.18, 0.36, 0.18] },
        itemIcon: true,
        itemStack: { itemId: ItemId.DIRT, count: 1, metadata: 0 },
        ...(includeTexture ? { itemTextureId: getItemTextureId(ItemId.DIRT) } : {}),
        ageTicks: 10,
        skyLight: 15,
        blockLight: 0,
        color: [1, 1, 1, 1],
      });
    },
  };
}

function createEntityRenderDistanceSpyWorld() {
  return {
    chunks: new Map(),
    timeOfDay: 6000,
    lastEntityRenderOptions: null,
    getSkyBrightness() { return 1; },
    forEachRenderableEntity(_callback, options) {
      this.lastEntityRenderOptions = {
        activeCenter: options?.activeCenter ? [...options.activeCenter] : null,
        entitySimulationDistance: options?.entitySimulationDistance,
      };
    },
  };
}

function createModeledEntityWorld() {
  return {
    chunks: new Map(),
    timeOfDay: 6000,
    getSkyBrightness() { return 1; },
    forEachRenderableEntity(callback) {
      callback({
        position: [0, 64, 0],
        aabb: { min: [-0.3, 0, -0.3], max: [0.3, 1.8, 0.3] },
        color: [0, 1, 0, 1],
        modelParts: [
          { minX: -0.2, minY: 0, minZ: -0.1, maxX: 0.2, maxY: 1, maxZ: 0.1, color: [0, 0.5, 1, 1] },
          { minX: -0.25, minY: 1, minZ: -0.25, maxX: 0.25, maxY: 1.5, maxZ: 0.25, color: [0, 1, 0, 1] },
        ],
      });
    },
  };
}

function createInvalidModeledEntityWorld() {
  return {
    chunks: new Map(),
    timeOfDay: 6000,
    getSkyBrightness() { return 1; },
    forEachRenderableEntity(callback) {
      callback({
        position: [0, 64, 0],
        aabb: { min: [-0.3, 0, -0.3], max: [0.3, 1.8, 0.3] },
        color: [1, 0, 1, 1],
        modelParts: [
          { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 1, maxZ: 1, color: [1, 0, 1, 1] },
        ],
      });
    },
  };
}

function createMalformedAnimatedModeledEntityWorld() {
  return {
    chunks: new Map(),
    timeOfDay: 6000,
    getSkyBrightness() { return 1; },
    forEachRenderableEntity(callback) {
      callback({
        position: [0, 64, 0],
        aabb: { min: [-0.3, 0, -0.3], max: [0.3, 1.8, 0.3] },
        color: [1, 0, 1, 1],
        yaw: 0,
        walkPhase: 0.5,
        walkAmount: 1,
        modelParts: [
          {
            minX: -0.2,
            minY: 0,
            minZ: -0.1,
            maxX: 0.2,
            maxY: 1,
            maxZ: 0.1,
            color: [0.2, undefined, 0.8],
            walkPhase: 0,
            walkScale: Number.NaN,
          },
        ],
      });
    },
  };
}

function markWorldChunkTerrainRenderable(world, cx, cz, sectionY = 4) {
  const chunk = world.ensureChunk(cx, cz);
  const section = chunk.ensureSection(sectionY);
  section.setLocal(1, 0, 1, BlockId.GRASS_BLOCK);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.renderState = {
    sections: [],
    opaque: { count: 6 },
    transparent: { count: 0 },
  };
  chunk.renderState.sections[sectionY] = {
    opaque: { buffer: {}, count: 6, naiveVertices: 6 },
    transparent: { count: 0 },
  };
  return chunk;
}

function markWorldChunkOcclusionTestRenderable(world, cx, cz, { full = false } = {}) {
  const chunk = world.ensureChunk(cx, cz);
  const section = chunk.ensureSection(0);
  if (full) {
    for (let y = 0; y < CHUNK_SECTION_SIZE; y += 1) {
      for (let z = 0; z < CHUNK_SIZE; z += 1) {
        for (let x = 0; x < CHUNK_SIZE; x += 1) {
          section.setLocal(x, y, z, BlockId.STONE);
        }
      }
    }
  } else {
    section.setLocal(1, 1, 1, BlockId.GRASS_BLOCK);
  }
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.renderState = {
    sections: [],
    opaque: { count: 6 },
    transparent: { count: 0 },
  };
  chunk.renderState.sections[0] = {
    opaque: { buffer: {}, count: 6, naiveVertices: 6 },
    transparent: { count: 0 },
  };
  return chunk;
}

function createOcclusionCullWorld() {
  const world = new World(7110);
  world.ensureChunk(0, -1);
  markWorldChunkOcclusionTestRenderable(world, 0, 0, { full: true });
  markWorldChunkOcclusionTestRenderable(world, 0, 1);
  return world;
}

function createOcclusionCullCamera() {
  return {
    position: [8, 8, -8],
    yaw: 0,
    pitch: 0,
    fov: Math.PI / 3,
  };
}

function markWorldChunkTerrainUnmeshed(world, cx, cz, sectionY = 4) {
  const chunk = world.ensureChunk(cx, cz);
  const section = chunk.ensureSection(sectionY);
  section.setLocal(1, 0, 1, BlockId.GRASS_BLOCK);
  chunk.setLifecycleState(ChunkLifecycleState.LIT);
  chunk.renderState = null;
  return chunk;
}

function keepOnlySection(chunk, sectionY) {
  for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
    if (sy !== sectionY) chunk.clearSectionData(sy, 0);
  }
}

function createLightHandoffDiagnosticWorld() {
  const world = new World(7106);
  const dirtyChunk = markWorldChunkTerrainRenderable(world, 0, 0);
  const pendingChunk = markWorldChunkTerrainRenderable(world, 4, 0);
  const settledChunk = markWorldChunkTerrainRenderable(world, -4, 0);

  for (const chunk of [dirtyChunk, pendingChunk, settledChunk]) {
    keepOnlySection(chunk, 4);
    chunk.clearDirty(SectionDirtyFlag.ALL);
    chunk.clearDirtySections(SectionDirtyFlag.ALL);
  }
  dirtyChunk.markSectionDirty(4, SectionDirtyFlag.LIGHT, SectionDirtyReason.LIGHT);
  world.markPendingLightAt(4 * CHUNK_SIZE + 1, 4 * CHUNK_SECTION_SIZE + 1, 1);

  return { world, dirtyChunk, pendingChunk, settledChunk };
}

function createActualMobWorld() {
  const world = new World(7101);
  markWorldChunkTerrainRenderable(world, 0, 0);
  world.spawnHostileMob(HostileMobType.ZOMBIE, { position: [0, 64, 0] });
  world.spawnHostileMob(HostileMobType.SKELETON, { position: [2, 64, 0] });
  world.spawnHostileMob(HostileMobType.SPIDER, { position: [4, 64, 0] });
  world.spawnPassiveMob(PassiveMobType.COW, { position: [6, 64, 0] });
  return world;
}

function createTerrainScopeGatedMobWorld() {
  const world = new World(7102);
  markWorldChunkTerrainRenderable(world, 0, 0);
  markWorldChunkTerrainRenderable(world, 3, 3);
  world.spawnPassiveMob(PassiveMobType.COW, { position: [0, 64, 0] });
  world.spawnPassiveMob(PassiveMobType.PIG, {
    position: [3 * CHUNK_SIZE + 1, 64, 3 * CHUNK_SIZE + 1],
  });
  return world;
}

function createCamera() {
  return {
    position: [0, 66, -6],
    yaw: 0,
    pitch: 0,
    fov: Math.PI / 3,
  };
}

const previousDocument = globalThis.document;
const fake2d = createNoopCanvas2dContext();
globalThis.document = {
  createElement(tagName) {
    assert.equal(tagName, "canvas");
    return {
      width: 0,
      height: 0,
      getContext(type) {
        assert.equal(type, "2d");
        return fake2d;
      },
    };
  },
};

try {
  const webgl2 = createFakeWebGlContext({ webgl2: true });
  const webgl2Renderer = new Renderer(createCanvas(webgl2, { webgl2: true }), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  webgl2Renderer.render(createEntityWorld(), createCamera(), null, { clouds: false });
  const webgl2Stats = webgl2Renderer.getStats();
  assert.equal(webgl2Stats.webglContextVersion, 2);
  assert.equal(webgl2Stats.webglInstancingSupported, 1);
  assert.equal(webgl2Stats.entitiesRendered, 3);
  assert.equal(webgl2Stats.entityInstancedBatches, 1);
  assert.equal(webgl2Stats.entityInstancedInstances, 3);
  assert.equal(webgl2Stats.entityInstancedUploadBytes, 3 * 10 * Float32Array.BYTES_PER_ELEMENT);
  assert.equal(webgl2Stats.entityFallbackDrawCalls, 0);
  assert.equal(webgl2Stats.entityFallbackUploadBytes, 0);
  assert.equal(webgl2Stats.webglInstancedDrawCalls, 1);
  assert.equal(webgl2Stats.webglVertexArrayObjectBinds, 2);
  assert.equal(webgl2Stats.drawCalls, 3);
  assert.equal(webgl2Stats.vertices, 84);
  assert.equal(webgl2.programsCreated, 4);
  assert.equal(webgl2.instancedDraws, 1);
  assert.equal(webgl2.drawCalls, 2);
  assert.equal(webgl2.vertexAttribDivisorCalls, 3);

  const itemIconGl = createFakeWebGlContext({ webgl2: true });
  const itemIconRenderer = new Renderer(createCanvas(itemIconGl, { webgl2: true }), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  itemIconRenderer.render(createDroppedItemIconWorld(), createCamera(), null, { clouds: false });
  const itemIconStats = itemIconRenderer.getStats();
  assert.equal(itemIconStats.entitiesRendered, 1);
  assert.equal(itemIconStats.entityItemIconDrawCalls, 1);
  assert.equal(itemIconStats.entityItemIconVertices, 6);
  assert.equal(itemIconStats.entityInstancedBatches, 0);
  assert.equal(itemIconStats.entityFallbackDrawCalls, 0);
  assert.ok(itemIconStats.entityItemIconUploadBytes > 0);

  const itemNoTextureGl = createFakeWebGlContext({ webgl2: true });
  const itemNoTextureRenderer = new Renderer(createCanvas(itemNoTextureGl, { webgl2: true }), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  itemNoTextureRenderer.render(createDroppedItemIconWorld({ includeTexture: false }), createCamera(), null, { clouds: false });
  const itemNoTextureStats = itemNoTextureRenderer.getStats();
  assert.equal(itemNoTextureStats.entitiesRendered, 1);
  assert.equal(itemNoTextureStats.entityItemIconDrawCalls, 0);
  assert.equal(itemNoTextureStats.entityInstancedBatches, 0);
  assert.equal(itemNoTextureStats.entityFallbackDrawCalls, 0);

  const clampedDistanceGl = createFakeWebGlContext();
  const clampedDistanceRenderer = new Renderer(createCanvas(clampedDistanceGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const clampedDistanceWorld = createEntityRenderDistanceSpyWorld();
  clampedDistanceRenderer.render(clampedDistanceWorld, createCamera(), null, {
    clouds: false,
    renderDistance: 1,
    entityRenderDistance: 5,
  });
  assert.equal(clampedDistanceWorld.lastEntityRenderOptions.entitySimulationDistance, 1);
  assert.equal(clampedDistanceRenderer.getStats().entityRenderDistance, 1);

  const scopedMobGl = createFakeWebGlContext();
  const scopedMobRenderer = new Renderer(createCanvas(scopedMobGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  scopedMobRenderer.render(
    createTerrainScopeGatedMobWorld(),
    { ...createCamera(), position: [0, 66, 0] },
    null,
    {
      clouds: false,
      renderDistance: 3,
      entityRenderDistance: 3,
    },
  );
  const scopedMobStats = scopedMobRenderer.getStats();
  assert.equal(scopedMobStats.entitiesRendered, 1);
  assert.equal(scopedMobStats.entitiesSkippedTerrainNotDrawable, 1);

  const staleScopeGl = createFakeWebGlContext();
  const staleScopeRenderer = new Renderer(createCanvas(staleScopeGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const staleScopeWorld = new World(7104);
  const hardScopeChunk = markWorldChunkTerrainRenderable(staleScopeWorld, 0, 0);
  const preloadScopeChunk = markWorldChunkTerrainRenderable(staleScopeWorld, 0, 4);
  const retainedScopeChunk = markWorldChunkTerrainRenderable(staleScopeWorld, 1, 4);
  writeChunkActivityHint(preloadScopeChunk, ChunkActivityClass.PRELOAD, {
    loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
    frame: 0,
    source: "test-stale-cache",
  });
  writeChunkActivityHint(retainedScopeChunk, ChunkActivityClass.RETAINED, {
    loadingScope: ChunkLoadingScope.RETAINED,
    frame: 0,
    source: "test-stale-cache",
  });
  const staleScopeCamera = createCamera();
  Object.assign(staleScopeRenderer.renderDistanceScope, {
    chunks: [hardScopeChunk, preloadScopeChunk, retainedScopeChunk],
    world: staleScopeWorld,
    playerChunkX: Math.floor(Math.floor(staleScopeCamera.position[0]) / CHUNK_SIZE),
    playerChunkZ: Math.floor(Math.floor(staleScopeCamera.position[2]) / CHUNK_SIZE),
    renderDistance: 1,
    chunkScopeGeneration: staleScopeWorld.getChunkScopeGeneration(),
    visibilityKey: "occlusion:0",
    scopePosition: writeRenderDistanceScopePosition(staleScopeCamera.position, [0, 0, 0]),
  });
  staleScopeRenderer.render(staleScopeWorld, staleScopeCamera, null, {
    clouds: false,
    renderDistance: 1,
    meshBuildBudget: 0,
  });
  const staleScopeStats = staleScopeRenderer.getStats();
  assert.equal(staleScopeStats.renderDistanceChunks, 3);
  assert.equal(staleScopeRenderer.renderDistanceScope.chunks.includes(hardScopeChunk), true);
  assert.equal(staleScopeRenderer.visibleChunks.includes(preloadScopeChunk), false);
  assert.equal(staleScopeRenderer.visibleChunks.includes(retainedScopeChunk), false);
  assert.equal(staleScopeStats.preloadTraversalSkips, 1);
  assert.equal(staleScopeStats.retainedTraversalSkips, 1);
  assert.equal(staleScopeStats.nonHardScopeTraversalAttempts, 2);

  const retainedLoadedGl = createFakeWebGlContext();
  const retainedLoadedRenderer = new Renderer(createCanvas(retainedLoadedGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const retainedLoadedWorld = new World(7111);
  markWorldChunkTerrainRenderable(retainedLoadedWorld, 0, 0);
  const retainedLoadedOutsideChunks = [];
  for (let index = 0; index < 24; index += 1) {
    const chunk = markWorldChunkTerrainRenderable(retainedLoadedWorld, 24 + index, 0);
    retainedLoadedOutsideChunks.push(chunk);
    writeChunkActivityHint(
      chunk,
      index % 2 === 0 ? ChunkActivityClass.PRELOAD : ChunkActivityClass.RETAINED,
      {
        loadingScope: index % 2 === 0
          ? ChunkLoadingScope.DIRECTIONAL_PRELOAD
          : ChunkLoadingScope.RETAINED,
        frame: 0,
        source: "loaded-outside-hard-scope",
      },
    );
  }
  retainedLoadedRenderer.render(retainedLoadedWorld, createCamera(), null, {
    clouds: false,
    renderDistance: 1,
    meshBuildBudget: 0,
  });
  const retainedLoadedStats = retainedLoadedRenderer.getStats();
  assert.equal(retainedLoadedWorld.chunks.size, 25);
  assert.equal(retainedLoadedStats.renderDistanceChunks, 1);
  assert.equal(retainedLoadedStats.visibleChunks <= 1, true);
  assert.equal(
    retainedLoadedOutsideChunks.some((chunk) => retainedLoadedRenderer.visibleChunks.includes(chunk)),
    false,
  );
  assert.equal(retainedLoadedStats.preloadTraversalSkips, 0);
  assert.equal(retainedLoadedStats.retainedTraversalSkips, 0);
  assert.equal(retainedLoadedStats.nonHardScopeTraversalAttempts, 0);

  const blockedScopeGl = createFakeWebGlContext();
  const blockedScopeRenderer = new Renderer(createCanvas(blockedScopeGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const blockedScopeWorld = new World(7112);
  const blockedScopeChunk = markWorldChunkTerrainRenderable(blockedScopeWorld, 0, 0);
  writeChunkActivityHint(blockedScopeChunk, ChunkActivityClass.PRELOAD, {
    loadingScope: ChunkLoadingScope.DIRECTIONAL_PRELOAD,
    frame: 0,
    source: "blocked-hard-promotion",
  });
  blockedScopeChunk.setActivityClassHint = () => false;
  const blockedScopeCamera = createCamera();
  Object.assign(blockedScopeRenderer.renderDistanceScope, {
    chunks: [blockedScopeChunk],
    world: blockedScopeWorld,
    playerChunkX: Math.floor(Math.floor(blockedScopeCamera.position[0]) / CHUNK_SIZE),
    playerChunkZ: Math.floor(Math.floor(blockedScopeCamera.position[2]) / CHUNK_SIZE),
    renderDistance: 1,
    chunkScopeGeneration: blockedScopeWorld.getChunkScopeGeneration(),
    visibilityKey: "occlusion:0",
    scopePosition: writeRenderDistanceScopePosition(blockedScopeCamera.position, [0, 0, 0]),
  });
  blockedScopeRenderer.render(blockedScopeWorld, blockedScopeCamera, null, {
    clouds: false,
    renderDistance: 1,
    meshBuildBudget: 0,
  });
  const blockedScopeStats = blockedScopeRenderer.getStats();
  assert.equal(blockedScopeStats.renderDistanceChunks, 1);
  assert.equal(blockedScopeStats.visibleChunks, 0);
  assert.equal(blockedScopeStats.preloadTraversalSkips, 1);
  assert.equal(blockedScopeStats.retainedTraversalSkips, 0);
  assert.equal(blockedScopeStats.nonHardScopeTraversalAttempts, 1);
  assert.equal(blockedScopeStats.nonHardVisibleTraversalAttempts, 0);

  const visibleScopeGl = createFakeWebGlContext();
  const visibleScopeRenderer = new Renderer(createCanvas(visibleScopeGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const visibleScopeWorld = new World(7113);
  const visibleScopeChunk = markWorldChunkTerrainRenderable(visibleScopeWorld, 0, 0);
  const originalRefreshRenderableSectionCache =
    visibleScopeChunk.refreshRenderableSectionCache.bind(visibleScopeChunk);
  visibleScopeChunk.refreshRenderableSectionCache = function refreshThenDemote() {
    const result = originalRefreshRenderableSectionCache();
    this.activityClass = ChunkActivityClass.PRELOAD;
    return result;
  };
  const visibleScopeCamera = createCamera();
  Object.assign(visibleScopeRenderer.renderDistanceScope, {
    chunks: [visibleScopeChunk],
    world: visibleScopeWorld,
    playerChunkX: Math.floor(Math.floor(visibleScopeCamera.position[0]) / CHUNK_SIZE),
    playerChunkZ: Math.floor(Math.floor(visibleScopeCamera.position[2]) / CHUNK_SIZE),
    renderDistance: 1,
    chunkScopeGeneration: visibleScopeWorld.getChunkScopeGeneration(),
    visibilityKey: "occlusion:0",
    scopePosition: writeRenderDistanceScopePosition(visibleScopeCamera.position, [0, 0, 0]),
  });
  visibleScopeRenderer.render(visibleScopeWorld, visibleScopeCamera, null, {
    clouds: false,
    renderDistance: 1,
    meshBuildBudget: 0,
  });
  const visibleScopeStats = visibleScopeRenderer.getStats();
  assert.equal(visibleScopeStats.renderDistanceChunks, 1);
  assert.equal(visibleScopeStats.visibleChunks, 0);
  assert.equal(visibleScopeStats.preloadTraversalSkips, 1);
  assert.equal(visibleScopeStats.nonHardScopeTraversalAttempts, 1);
  assert.equal(visibleScopeStats.preloadVisibleTraversalAttempts, 1);
  assert.equal(visibleScopeStats.retainedVisibleTraversalAttempts, 0);
  assert.equal(visibleScopeStats.nonHardVisibleTraversalAttempts, 1);
  assert.equal(visibleScopeStats.nonHardVisibleTraversalWarning, 1);

  const occlusionGateGl = createFakeWebGlContext();
  const occlusionGateRenderer = new Renderer(createCanvas(occlusionGateGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const occlusionGateWorld = new World(7109);
  markWorldChunkTerrainRenderable(occlusionGateWorld, 0, 0);
  occlusionGateRenderer.render(occlusionGateWorld, createCamera(), null, {
    clouds: false,
    renderDistance: 2,
    meshBuildBudget: 0,
    meshUploadSectionBudget: 0,
    occlusionActive: false,
    sectionOcclusionDecisionReason: "test-runtime-disabled",
    sectionOcclusion: false,
    sectionOcclusionRequested: true,
  });
  const occlusionOffStats = occlusionGateRenderer.getStats();
  assert.equal(occlusionOffStats.occlusionRequested, 1);
  assert.equal(occlusionOffStats.sectionOcclusionRequested, 1);
  assert.equal(occlusionOffStats.occlusionActive, 0);
  assert.equal(occlusionOffStats.sectionOcclusionActive, 0);
  assert.equal(occlusionOffStats.occlusionDecisionReason, "test-runtime-disabled");
  assert.equal(occlusionOffStats.sectionOcclusionDecisionReason, "test-runtime-disabled");
  assert.equal(occlusionOffStats.occlusionSampleMode, "off");
  assert.equal(occlusionOffStats.occlusionCullingEnabled, false);
  assert.equal(occlusionOffStats.occlusionCulledSections, 0);
  assert.equal(occlusionOffStats.occlusionVisitedSections, 0);
  assert.equal(occlusionOffStats.occlusionTimeMs, 0);
  assert.ok(occlusionOffStats.frustumTimeMs >= 0);
  assert.equal(occlusionOffStats.submissionTimeMs, occlusionOffStats.renderSubmissionTimeMs);
  occlusionGateRenderer.render(occlusionGateWorld, createCamera(), null, {
    clouds: false,
    renderDistance: 2,
    meshBuildBudget: 0,
    meshUploadSectionBudget: 0,
    sectionOcclusionRequested: true,
    sectionOcclusion: true,
  });
  const occlusionOnStats = occlusionGateRenderer.getStats();
  assert.equal(occlusionOnStats.occlusionRequested, 1);
  assert.equal(occlusionOnStats.sectionOcclusionRequested, 1);
  assert.equal(occlusionOnStats.occlusionActive, 1);
  assert.equal(occlusionOnStats.sectionOcclusionActive, 1);
  assert.equal(occlusionOnStats.occlusionDecisionReason, "requested");
  assert.equal(occlusionOnStats.sectionOcclusionDecisionReason, "requested");
  assert.equal(occlusionOnStats.occlusionSampleMode, "active");
  assert.equal(occlusionOnStats.occlusionCullingEnabled, true);
  assert.ok(occlusionOnStats.occlusionTimeMs >= 0);
  assert.ok(occlusionOnStats.occlusionVisitedSections >= 0);
  assert.equal(occlusionOnStats.submissionTimeMs, occlusionOnStats.renderSubmissionTimeMs);

  const occlusionCullGl = createFakeWebGlContext();
  const occlusionCullRenderer = new Renderer(createCanvas(occlusionCullGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const occlusionCullWorld = createOcclusionCullWorld();
  occlusionCullRenderer.render(occlusionCullWorld, createOcclusionCullCamera(), null, {
    clouds: false,
    renderDistance: 2,
    meshBuildBudget: 0,
    meshUploadSectionBudget: 0,
    sectionOcclusionRequested: true,
    sectionOcclusion: false,
    occlusionActive: false,
    occlusionDecisionReason: "low-benefit",
  });
  const frustumOnlyStats = occlusionCullRenderer.getStats();
  assert.equal(frustumOnlyStats.occlusionRequested, 1);
  assert.equal(frustumOnlyStats.occlusionActive, 0);
  assert.equal(frustumOnlyStats.occlusionCullingEnabled, false);
  assert.equal(frustumOnlyStats.occlusionVisitedSections, 0);
  assert.equal(frustumOnlyStats.occlusionCulledSections, 0);
  assert.equal(frustumOnlyStats.occlusionTimeMs, 0);
  assert.ok(frustumOnlyStats.visibleSections >= 2);
  assert.equal(frustumOnlyStats.drawnSections, 2);

  occlusionCullRenderer.render(occlusionCullWorld, createOcclusionCullCamera(), null, {
    clouds: false,
    renderDistance: 2,
    meshBuildBudget: 0,
    meshUploadSectionBudget: 0,
    sectionOcclusionRequested: true,
    sectionOcclusion: true,
  });
  const culledRenderStats = occlusionCullRenderer.getStats();
  assert.equal(culledRenderStats.occlusionRequested, 1);
  assert.equal(culledRenderStats.occlusionActive, 1);
  assert.equal(culledRenderStats.occlusionCullingEnabled, true);
  assert.ok(culledRenderStats.occlusionVisitedSections > 0);
  assert.ok(culledRenderStats.occlusionCulledSections > 0);
  assert.ok(culledRenderStats.drawnSections < frustumOnlyStats.drawnSections);

  const lightHandoffGl = createFakeWebGlContext();
  const lightHandoffRenderer = new Renderer(createCanvas(lightHandoffGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const cleanLightHandoffGl = createFakeWebGlContext();
  const cleanLightHandoffRenderer = new Renderer(createCanvas(cleanLightHandoffGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const cleanLightHandoffWorld = new World(7107);
  const cleanLightHandoffChunk = markWorldChunkTerrainRenderable(cleanLightHandoffWorld, 0, 0);
  cleanLightHandoffChunk.clearDirty(SectionDirtyFlag.ALL);
  cleanLightHandoffChunk.clearDirtySections(SectionDirtyFlag.ALL);
  cleanLightHandoffRenderer.render(cleanLightHandoffWorld, createCamera(), null, {
    clouds: false,
    renderDistance: 2,
    meshBuildBudget: 0,
    meshUploadSectionBudget: 0,
    smoothLighting: true,
    sampleMeshLightHandoffDiagnostics: true,
  });
  const cleanLightStats = cleanLightHandoffRenderer.getStats();
  assert.equal(cleanLightStats.lightHandoffChunksConsidered, 1);
  assert.equal(cleanLightStats.lightHandoffChunksSkippedClean, 1);
  assert.equal(cleanLightStats.lightHandoffSectionsScanned, 0);
  assert.equal(cleanLightStats.lightHandoffDiagnosticSamples, 1);
  assert.equal(cleanLightStats.meshLightDirtyBlockedSections, 0);
  assert.equal(cleanLightStats.meshLightPropagationPendingSections, 0);
  assert.equal(cleanLightStats.meshLightSettledSections, 0);

  const lightHandoff = createLightHandoffDiagnosticWorld();
  const lightHandoffOptions = {
    clouds: false,
    renderDistance: 8,
    meshBuildBudget: 0,
    meshUploadSectionBudget: 0,
    smoothLighting: true,
  };
  assert.deepEqual(
    getMeshSectionYs(lightHandoff.dirtyChunk, { world: lightHandoff.world, smoothLighting: true }),
    [],
    "light-dirty sections still block final mesh selection outside diagnostic sampling",
  );
  assert.equal(
    needsLightHandoffCheck(lightHandoff.dirtyChunk, { world: lightHandoff.world, smoothLighting: true }),
    true,
  );
  assert.deepEqual(
    getMeshSectionYs(lightHandoff.pendingChunk, { world: lightHandoff.world, smoothLighting: true }),
    [],
    "pending light propagation still blocks final mesh selection outside diagnostic sampling",
  );
  assert.equal(
    needsLightHandoffCheck(lightHandoff.pendingChunk, { world: lightHandoff.world, smoothLighting: true }),
    true,
  );
  assert.deepEqual(
    getMeshSectionYs(lightHandoff.settledChunk, { world: lightHandoff.world, smoothLighting: true }),
    [4],
  );
  assert.equal(
    needsLightHandoffCheck(lightHandoff.settledChunk, { world: lightHandoff.world, smoothLighting: true }),
    false,
  );
  assert.equal(
    needsLightHandoffCheck(lightHandoff.dirtyChunk, { world: lightHandoff.world, smoothLighting: false }),
    false,
  );
  const fastPathStats = collectLightHandoffDiagnostics(
    {
      getChunk() { return null; },
      pendingLightSections: new Set(),
      skyLightColumnQueue: [],
      skyLightColumnQueueRead: 0,
      lightBoundaryQueue: [],
      lightBoundaryQueueRead: 0,
      interactiveLightBoundaryQueue: [],
      interactiveLightBoundaryQueueRead: 0,
    },
    {
      cx: 0,
      cz: 0,
      lifecycleState: ChunkLifecycleState.LIT,
      hasDirtySections() { return false; },
      getDirtySectionYsByReason() {
        throw new Error("fast-path diagnostics should not scan dirty section reasons");
      },
      forEachRenderableSectionY() {
        throw new Error("fast-path diagnostics should not scan renderable sections");
      },
    },
    { smoothLighting: true },
  );
  assert.deepEqual(fastPathStats, { dirty: 0, pending: 0, settled: 0, sectionsScanned: 0 });
  lightHandoffRenderer.render(lightHandoff.world, createCamera(), null, lightHandoffOptions);
  const unsampledLightStats = lightHandoffRenderer.getStats();
  assert.equal(unsampledLightStats.meshLightDirtyBlockedChunks, 0);
  assert.equal(unsampledLightStats.meshLightDirtyBlockedSections, 0);
  assert.equal(unsampledLightStats.meshLightPropagationPendingChunks, 0);
  assert.equal(unsampledLightStats.meshLightPropagationPendingSections, 0);
  assert.equal(unsampledLightStats.meshLightSettledSections, 0);
  assert.equal(unsampledLightStats.meshLightDiagnosticsCached, 0);
  assert.equal(unsampledLightStats.meshLightDiagnosticsFrame, -1);
  lightHandoffRenderer.render(lightHandoff.world, createCamera(), null, {
    ...lightHandoffOptions,
    sampleMeshLightHandoffDiagnostics: true,
  });
  const sampledLightStats = lightHandoffRenderer.getStats();
  assert.equal(sampledLightStats.meshLightDirtyBlockedChunks, 1);
  assert.equal(sampledLightStats.meshLightDirtyBlockedSections, 1);
  assert.equal(sampledLightStats.meshLightPropagationPendingChunks, 1);
  assert.equal(sampledLightStats.meshLightPropagationPendingSections, 1);
  assert.equal(sampledLightStats.meshLightSettledSections, 0);
  assert.equal(sampledLightStats.meshLightDirtySkippedSections, 2);
  assert.equal(sampledLightStats.lightHandoffChunksConsidered, 3);
  assert.equal(sampledLightStats.lightHandoffChunksSkippedClean, 1);
  assert.equal(sampledLightStats.lightHandoffSectionsScanned, 2);
  assert.equal(sampledLightStats.lightHandoffDiagnosticSamples, 1);
  assert.equal(sampledLightStats.meshLightDiagnosticsCached, 0);
  assert.ok(sampledLightStats.meshLightDiagnosticsFrame >= 0);
  assert.ok(sampledLightStats.meshLightDiagnosticsSampleMs >= 0);
  const sampledLightFrame = sampledLightStats.meshLightDiagnosticsFrame;
  lightHandoffRenderer.render(lightHandoff.world, createCamera(), null, lightHandoffOptions);
  const cachedLightStats = lightHandoffRenderer.getStats();
  assert.equal(cachedLightStats.meshLightDirtyBlockedChunks, 1);
  assert.equal(cachedLightStats.meshLightDirtyBlockedSections, 1);
  assert.equal(cachedLightStats.meshLightPropagationPendingChunks, 1);
  assert.equal(cachedLightStats.meshLightPropagationPendingSections, 1);
  assert.equal(cachedLightStats.meshLightDirtySkippedSections, 2);
  assert.equal(cachedLightStats.lightHandoffChunksConsidered, 3);
  assert.equal(cachedLightStats.lightHandoffChunksSkippedClean, 1);
  assert.equal(cachedLightStats.lightHandoffSectionsScanned, 2);
  assert.equal(cachedLightStats.lightHandoffDiagnosticSamples, 1);
  assert.equal(cachedLightStats.meshLightDiagnosticsCached, 1);
  assert.equal(cachedLightStats.meshLightDiagnosticsFrame, sampledLightFrame);
  lightHandoffRenderer.render(lightHandoff.world, createCamera(), null, {
    ...lightHandoffOptions,
    performanceCaptureLightHandoffDiagnostics: true,
  });
  const freshLightStats = lightHandoffRenderer.getStats();
  assert.equal(freshLightStats.meshLightDiagnosticsCached, 0);
  assert.ok(freshLightStats.meshLightDiagnosticsFrame > sampledLightFrame);
  assert.equal(freshLightStats.meshLightDirtySkippedSections, 2);
  assert.equal(freshLightStats.lightHandoffSectionsScanned, 2);
  const freshLightFrame = freshLightStats.meshLightDiagnosticsFrame;
  lightHandoffRenderer.render(lightHandoff.world, createCamera(), null, {
    ...lightHandoffOptions,
    collectDiagnostics: false,
    sampleMeshLightHandoffDiagnostics: true,
  });
  const disabledCollectionStats = lightHandoffRenderer.getStats();
  assert.equal(disabledCollectionStats.meshLightDiagnosticsCached, 1);
  assert.equal(disabledCollectionStats.meshLightDiagnosticsFrame, freshLightFrame);
  assert.equal(disabledCollectionStats.meshLightDirtySkippedSections, 2);
  assert.equal(disabledCollectionStats.lightHandoffSectionsScanned, freshLightStats.lightHandoffSectionsScanned);
  assert.equal(disabledCollectionStats.lightHandoffDiagnosticSamples, 1);
  lightHandoffRenderer.render(lightHandoff.world, createCamera(), null, {
    ...lightHandoffOptions,
    collectDiagnostics: false,
    forceLightHandoffDiagnostics: true,
  });
  const forcedLightStats = lightHandoffRenderer.getStats();
  assert.equal(forcedLightStats.meshLightDiagnosticsCached, 0);
  assert.ok(forcedLightStats.meshLightDiagnosticsFrame > freshLightFrame);
  assert.equal(forcedLightStats.meshLightDirtyBlockedSections, 1);
  assert.equal(forcedLightStats.meshLightPropagationPendingSections, 1);
  assert.equal(forcedLightStats.lightHandoffSectionsScanned, 2);
  assert.equal(forcedLightStats.lightHandoffDiagnosticSamples, 1);

  const retainedEntityWorld = new World(7105);
  const retainedEntityChunk = markWorldChunkTerrainRenderable(retainedEntityWorld, 0, 0);
  writeChunkActivityHint(retainedEntityChunk, ChunkActivityClass.RETAINED, {
    loadingScope: ChunkLoadingScope.RETAINED,
    frame: 0,
    source: "test-retained-entity",
  });
  retainedEntityWorld.spawnPassiveMob(PassiveMobType.COW, { position: [1, 64, 1] });
  let retainedEntityRendered = 0;
  retainedEntityWorld.forEachRenderableEntity(() => {
    retainedEntityRendered += 1;
  }, {
    activeCenter: [0, 64, 0],
    entitySimulationDistance: 1,
    terrainRenderChunkKeys: new Set(["0,0"]),
  });
  let retainedEntityStats = retainedEntityWorld.getEntityStats();
  assert.equal(retainedEntityRendered, 0);
  assert.equal(retainedEntityStats.skippedRetainedChunk, 1);

  writeChunkActivityHint(retainedEntityChunk, ChunkActivityClass.HARD, {
    loadingScope: ChunkLoadingScope.HARD,
    frame: 1,
    source: "test-retained-entity-promotion",
  });
  retainedEntityRendered = 0;
  retainedEntityWorld.forEachRenderableEntity(() => {
    retainedEntityRendered += 1;
  }, {
    activeCenter: [0, 64, 0],
    entitySimulationDistance: 1,
    terrainRenderChunkKeys: new Set(["0,0"]),
  });
  retainedEntityStats = retainedEntityWorld.getEntityStats();
  assert.equal(retainedEntityRendered, 1);
  assert.equal(retainedEntityStats.skippedRetainedChunk, 0);

  const retainedSimulationWorld = new World(7106);
  const retainedSimulationChunk = retainedSimulationWorld.ensureChunk(4, 0);
  writeChunkActivityHint(retainedSimulationChunk, ChunkActivityClass.RETAINED, {
    loadingScope: ChunkLoadingScope.RETAINED,
    frame: 0,
    source: "test-retained-simulation",
  });
  retainedSimulationWorld.spawnPassiveMob(PassiveMobType.COW, {
    position: [4 * CHUNK_SIZE + 1, 64, 1],
  });
  const retainedSimulationStats = retainedSimulationWorld.tickEntities(1 / 20, {
    activeCenter: [0, 64, 0],
    entitySimulationDistance: 1,
  });
  assert.equal(retainedSimulationStats.ticked, 0);
  assert.equal(retainedSimulationWorld.getSimulationStats().skippedRetainedChunks, 1);
  assert.equal(retainedSimulationWorld.getSimulationStats().retainedTickedChunks, 0);

  const boundaryMoveGl = createFakeWebGlContext();
  const boundaryMoveRenderer = new Renderer(createCanvas(boundaryMoveGl), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  const boundaryMoveWorld = new World(7103);
  markWorldChunkTerrainUnmeshed(boundaryMoveWorld, 1, 0);
  boundaryMoveWorld.spawnPassiveMob(PassiveMobType.COW, {
    position: [CHUNK_SIZE + 1, 64, 1],
  });
  const boundaryMoveCamera = {
    ...createCamera(),
    position: [CHUNK_SIZE + 1, 66, -6],
  };
  const boundaryMoveOptions = {
    clouds: false,
    renderDistance: 1,
    entityRenderDistance: 1,
    meshBuildBudget: 0,
  };
  boundaryMoveRenderer.render(
    boundaryMoveWorld,
    boundaryMoveCamera,
    null,
    boundaryMoveOptions,
  );
  let boundaryMoveStats = boundaryMoveRenderer.getStats();
  assert.equal(boundaryMoveStats.drawnSections, 0);
  assert.equal(boundaryMoveStats.entitiesRendered, 0);
  assert.equal(boundaryMoveStats.entitiesSkippedTerrainNotDrawable, 1);

  const boundaryMoveChunk = boundaryMoveWorld.getChunk(1, 0);
  boundaryMoveChunk.renderState = {
    sections: [],
    opaque: { count: 6 },
    transparent: { count: 0 },
  };
  boundaryMoveChunk.renderState.sections[4] = {
    opaque: { count: 6 },
    transparent: { count: 0 },
  };
  boundaryMoveRenderer.render(
    boundaryMoveWorld,
    boundaryMoveCamera,
    null,
    boundaryMoveOptions,
  );
  boundaryMoveStats = boundaryMoveRenderer.getStats();
  assert.equal(boundaryMoveStats.drawnSections, 0);
  assert.equal(boundaryMoveStats.entitiesRendered, 0);
  assert.equal(boundaryMoveStats.entitiesSkippedTerrainNotDrawable, 1);

  markWorldChunkTerrainRenderable(boundaryMoveWorld, 1, 0);
  boundaryMoveRenderer.render(
    boundaryMoveWorld,
    boundaryMoveCamera,
    null,
    boundaryMoveOptions,
  );
  boundaryMoveStats = boundaryMoveRenderer.getStats();
  assert.ok(boundaryMoveStats.drawnSections > 0);
  assert.equal(boundaryMoveStats.entitiesRendered, 1);
  assert.equal(boundaryMoveStats.entitiesSkippedTerrainNotDrawable, 0);

  const cappedWebgl2 = createFakeWebGlContext({ webgl2: true });
  const cappedRenderer = new Renderer(createCanvas(cappedWebgl2, { webgl2: true }), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  cappedRenderer.render(createManyEntityWorld(2050), createCamera(), null, { clouds: false });
  const cappedStats = cappedRenderer.getStats();
  assert.equal(cappedStats.entitiesRendered, 2050);
  assert.equal(cappedStats.entityInstancedBatches, 1);
  assert.equal(cappedStats.entityInstancedInstances, 2048);
  assert.equal(cappedStats.entityFallbackDrawCalls, 2);
  assert.equal(cappedStats.drawCalls, 5);

  const modeledWebgl2 = createFakeWebGlContext({ webgl2: true });
  const modeledRenderer = new Renderer(createCanvas(modeledWebgl2, { webgl2: true }), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  modeledRenderer.render(createModeledEntityWorld(), createCamera(), null, { clouds: false });
  const modeledStats = modeledRenderer.getStats();
  assert.equal(modeledStats.entitiesRendered, 1);
  assert.equal(modeledStats.entityModelParts, 2);
  assert.equal(modeledStats.entityModelDrawCalls, 1);
  assert.equal(modeledStats.entityModelUploadBytes, 2 * 36 * 7 * Float32Array.BYTES_PER_ELEMENT);
  assert.equal(modeledStats.entityInstancedBatches, 0);
  assert.equal(modeledStats.entityFallbackDrawCalls, 0);
  assert.equal(modeledStats.drawCalls, 3);
  assert.equal(modeledStats.vertices, 84);
  assert.equal(modeledWebgl2.instancedDraws, 0);
  assert.equal(modeledWebgl2.drawCalls, 3);

  const invalidModeledWebgl1 = createFakeWebGlContext();
  const invalidModeledRenderer = new Renderer(createCanvas(invalidModeledWebgl1), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  invalidModeledRenderer.render(createInvalidModeledEntityWorld(), createCamera(), null, { clouds: false });
  const invalidModeledStats = invalidModeledRenderer.getStats();
  assert.equal(invalidModeledStats.entitiesRendered, 1);
  assert.equal(invalidModeledStats.entityModelParts, 0);
  assert.equal(invalidModeledStats.entityModelDrawCalls, 0);
  assert.equal(invalidModeledStats.entityFallbackDrawCalls, 1);
  assert.equal(invalidModeledStats.drawCalls, 3);

  const malformedModeledWebgl1 = createFakeWebGlContext();
  const malformedModeledRenderer = new Renderer(createCanvas(malformedModeledWebgl1), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  malformedModeledRenderer.render(createMalformedAnimatedModeledEntityWorld(), createCamera(), null, { clouds: false });
  const malformedModeledStats = malformedModeledRenderer.getStats();
  assert.equal(malformedModeledStats.entitiesRendered, 1);
  assert.equal(malformedModeledStats.entityModelParts, 1);
  assert.equal(malformedModeledStats.entityFallbackDrawCalls, 0);
  assert.equal(malformedModeledWebgl1.bufferDataHadNonFinite, false);
  assert.equal(malformedModeledWebgl1.uniform4fHadNonFinite, false);

  const actualMobWebgl1 = createFakeWebGlContext();
  const actualMobRenderer = new Renderer(createCanvas(actualMobWebgl1), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  actualMobRenderer.render(createActualMobWorld(), createCamera(), null, {
    clouds: false,
    entityRenderDistance: 1,
  });
  const actualMobStats = actualMobRenderer.getStats();
  assert.equal(actualMobStats.entitiesRendered, 4);
  assert.equal(actualMobStats.entityModelDrawCalls, 4);
  assert.ok(actualMobStats.entityModelParts > 20);
  assert.equal(actualMobStats.entityInstancedBatches, 0);
  assert.equal(actualMobStats.entityFallbackDrawCalls, 0);
  assert.equal(actualMobWebgl1.bufferDataHadNonFinite, false);
  assert.equal(actualMobWebgl1.uniform4fHadNonFinite, false);

  const webgl1 = createFakeWebGlContext();
  const webgl1Renderer = new Renderer(createCanvas(webgl1), {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  webgl1Renderer.render(createEntityWorld(), createCamera(), null, { clouds: false });
  const webgl1Stats = webgl1Renderer.getStats();
  assert.equal(webgl1Stats.webglContextVersion, 1);
  assert.equal(webgl1Stats.webglInstancingSupported, 0);
  assert.equal(webgl1Stats.entitiesRendered, 3);
  assert.equal(webgl1Stats.entityInstancedBatches, 0);
  assert.equal(webgl1Stats.entityInstancedInstances, 0);
  assert.equal(webgl1Stats.entityFallbackDrawCalls, 3);
  assert.equal(webgl1Stats.entityFallbackUploadBytes, 3 * 24 * 3 * Float32Array.BYTES_PER_ELEMENT);
  assert.equal(webgl1Stats.webglInstancedDrawCalls, 0);
  assert.equal(webgl1Stats.drawCalls, 5);
  assert.equal(webgl1.programsCreated, 3);
  assert.equal(webgl1.drawCalls, 5);
} finally {
  globalThis.document = previousDocument;
}

console.log("entity instancing tests ok");
