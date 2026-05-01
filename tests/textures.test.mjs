import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  MISSING_TEXTURE_ID,
  TEXTURE_MANIFEST,
  TEXTURE_IDS,
  TEXTURE_SIZE,
  getTextureEntry,
  getTextureIndex,
  isKnownTextureId,
  paintTextureEntry,
} from "../src/assets/textureManifest.js";
import { FACE_DOWN, FACE_NORTH, FACE_UP } from "../src/core/config.js";
import { ChunkActivityClass, ChunkLoadingScope, writeChunkActivityHint } from "../src/core/chunkPreload.js";
import {
  Renderer,
  TEXTURE_ATLAS_INFO,
  terrainFragmentShader,
} from "../src/render/renderer.js";
import { Chunk, SectionDirtyFlag } from "../src/world/chunk.js";
import { BLOCKS, BlockId, RenderType, getBlock, tileForBlockFace } from "../src/world/blocks.js";
import { ITEMS, ItemId, getItemTextureId } from "../src/world/items.js";
import { World } from "../src/world/world.js";

const ids = new Set();
const expectedAtlasColumns = Math.ceil(Math.sqrt(TEXTURE_MANIFEST.length));
const expectedAtlasRows = Math.ceil(TEXTURE_MANIFEST.length / expectedAtlasColumns);
const expectedAtlasBytes = expectedAtlasColumns * TEXTURE_SIZE * expectedAtlasRows * TEXTURE_SIZE * 4;

assert.equal(TEXTURE_ATLAS_INFO.textureCount, TEXTURE_MANIFEST.length);
assert.equal(TEXTURE_ATLAS_INFO.columns, expectedAtlasColumns);
assert.equal(TEXTURE_ATLAS_INFO.rows, expectedAtlasRows);
assert.equal(TEXTURE_ATLAS_INFO.width, expectedAtlasColumns * TEXTURE_SIZE);
assert.equal(TEXTURE_ATLAS_INFO.height, expectedAtlasRows * TEXTURE_SIZE);
assert.equal(TEXTURE_ATLAS_INFO.bytes, expectedAtlasBytes);
assert.equal(TEXTURE_ATLAS_INFO.usage.includes("block terrain"), true);
assert.equal(TEXTURE_ATLAS_INFO.usage.includes("item registry"), true);
assert.match(terrainFragmentShader, /floor\(vTile \+ 0\.5\)/);
assert.match(terrainFragmentShader, /floor\(repeatedUv \* 16\.0\) \+ vec2\(0\.5\)/);

for (const entry of TEXTURE_MANIFEST) {
  assert.equal(typeof entry.id, "string");
  assert.equal(ids.has(entry.id), false, `duplicate texture id ${entry.id}`);
  ids.add(entry.id);

  assert.equal(typeof entry.filePath, "string", `${entry.id} missing filePath`);
  assert.equal(existsSync(entry.filePath), true, `${entry.id} filePath does not exist`);
  assert.equal(entry.generated, true, `${entry.id} should declare generated provenance`);
  assert.equal(entry.author, "Not Bootleg Minecraft");
  assert.match(entry.source, /^Original /);
  assert.equal(entry.license, "CC0-1.0");
  assert.equal(entry.width, TEXTURE_SIZE);
  assert.equal(entry.height, TEXTURE_SIZE);
  assert.equal(typeof entry.pattern?.type, "string", `${entry.id} missing procedural pattern`);
}

assert.equal(isKnownTextureId(MISSING_TEXTURE_ID), true);
assert.equal(getTextureEntry("missing-from-registry").id, MISSING_TEXTURE_ID);
assert.equal(getTextureIndex("missing-from-registry"), getTextureIndex(MISSING_TEXTURE_ID));

for (const textureId of [
  TEXTURE_IDS.OAK_SAPLING,
  TEXTURE_IDS.SUGAR_CANE,
  TEXTURE_IDS.POPPY,
  TEXTURE_IDS.DANDELION,
  TEXTURE_IDS.TALL_GRASS,
  TEXTURE_IDS.FERN,
  TEXTURE_IDS.DEAD_BUSH,
  TEXTURE_IDS.BROWN_MUSHROOM,
  TEXTURE_IDS.RED_MUSHROOM,
  TEXTURE_IDS.LILY_PAD,
]) {
  assert.equal(getTextureEntry(textureId).pattern.type, "plant_sprite");
}

const grassSideTexture = getTextureEntry(TEXTURE_IDS.GRASS_SIDE);
assert.equal(grassSideTexture.pattern.type, "grass_side");
{
  const grassContext = createRecordingCanvas2dContext();
  paintTextureEntry(grassContext, grassSideTexture, 0, 0, TEXTURE_SIZE);
  const capHeight = 6;
  const capFillIndex = grassContext.operations.findIndex((operation) => (
    operation.type === "fillRect"
    && operation.fillStyle === grassSideTexture.pattern.grass
    && operation.x === 0
    && operation.y === 0
    && operation.width === TEXTURE_SIZE
    && operation.height === capHeight
  ));
  assert.notEqual(capFillIndex, -1, "grass side should overpaint the top cap after dirt noise");
  const dirtColors = new Set([
    grassSideTexture.pattern.dirt,
    grassSideTexture.pattern.dirtDark,
    grassSideTexture.pattern.dirtLight,
  ]);
  const dirtAfterCap = grassContext.operations.slice(capFillIndex + 1).filter((operation) => (
    operation.type === "fillRect"
    && dirtColors.has(operation.fillStyle)
    && operation.y < capHeight
  ));
  assert.equal(dirtAfterCap.length, 0, "grass side cap should not receive dirt-colored pixels after cap fill");
}

const snowTexture = getTextureEntry(TEXTURE_IDS.SNOW);
assert.equal(snowTexture.pattern.type, "speckled");
assert.equal(snowTexture.pattern.alpha ?? 1, 1, "MC 1.7 snow texture should be visually opaque");
assert.equal(tileForBlockFace(BlockId.SNOW, FACE_UP), TEXTURE_IDS.SNOW);
assert.equal(tileForBlockFace(BlockId.SNOW, FACE_NORTH), TEXTURE_IDS.SNOW);
assert.notEqual(tileForBlockFace(BlockId.SNOW, FACE_UP), TEXTURE_IDS.GLASS);

const expectedPlantTextures = new Map([
  [BlockId.OAK_SAPLING, TEXTURE_IDS.OAK_SAPLING],
  [BlockId.SUGAR_CANE, TEXTURE_IDS.SUGAR_CANE],
  [BlockId.POPPY, TEXTURE_IDS.POPPY],
  [BlockId.DANDELION, TEXTURE_IDS.DANDELION],
  [BlockId.TALL_GRASS, TEXTURE_IDS.TALL_GRASS],
  [BlockId.FERN, TEXTURE_IDS.FERN],
  [BlockId.DEAD_BUSH, TEXTURE_IDS.DEAD_BUSH],
  [BlockId.BROWN_MUSHROOM, TEXTURE_IDS.BROWN_MUSHROOM],
  [BlockId.RED_MUSHROOM, TEXTURE_IDS.RED_MUSHROOM],
  [BlockId.LILY_PAD, TEXTURE_IDS.LILY_PAD],
]);
for (const [blockId, textureId] of expectedPlantTextures) {
  assert.equal(tileForBlockFace(blockId, FACE_NORTH), textureId);
}

for (const textureId of [
  TEXTURE_IDS.OAK_SAPLING,
  TEXTURE_IDS.SUGAR_CANE,
  TEXTURE_IDS.POPPY,
  TEXTURE_IDS.DANDELION,
  TEXTURE_IDS.TALL_GRASS,
  TEXTURE_IDS.FERN,
  TEXTURE_IDS.DEAD_BUSH,
  TEXTURE_IDS.BROWN_MUSHROOM,
  TEXTURE_IDS.RED_MUSHROOM,
  TEXTURE_IDS.LILY_PAD,
]) {
  const entry = getTextureEntry(textureId);
  const context = createRecordingCanvas2dContext();
  paintTextureEntry(context, entry, 0, 0, TEXTURE_SIZE);
  assert.deepEqual(
    context.operations[0],
    {
      type: "clearRect",
      x: 0,
      y: 0,
      width: TEXTURE_SIZE,
      height: TEXTURE_SIZE,
    },
    `${textureId} should clear its tile so unpainted flora pixels stay transparent`,
  );
  const topDarkFills = context.operations.filter((operation) => (
    operation.type === "fillRect"
    && operation.y < 4
    && [
      entry.pattern.flowerDark,
      entry.pattern.leafDark,
      entry.pattern.capDark,
      "#473018",
    ].includes(operation.fillStyle)
  ));
  assert.deepEqual(topDarkFills, [], `${textureId} should not paint dark top-edge flora artifacts`);
}

assert.equal(getBlock(BlockId.TALL_GRASS).renderType, RenderType.CROSS);
assert.equal(getBlock(BlockId.BROWN_MUSHROOM).renderType, RenderType.CROSS);
assert.equal(getBlock(BlockId.RED_MUSHROOM).renderType, RenderType.CROSS);
assert.equal(getBlock(BlockId.LILY_PAD).renderType, RenderType.LAYER);

const expectedLogTextures = new Map([
  [BlockId.OAK_LOG, { side: TEXTURE_IDS.OAK_LOG_SIDE, top: TEXTURE_IDS.OAK_LOG_TOP }],
  [BlockId.SPRUCE_LOG, { side: TEXTURE_IDS.SPRUCE_LOG_SIDE, top: TEXTURE_IDS.SPRUCE_LOG_TOP }],
  [BlockId.BIRCH_LOG, { side: TEXTURE_IDS.BIRCH_LOG_SIDE, top: TEXTURE_IDS.BIRCH_LOG_TOP }],
  [BlockId.JUNGLE_LOG, { side: TEXTURE_IDS.JUNGLE_LOG_SIDE, top: TEXTURE_IDS.JUNGLE_LOG_TOP }],
  [BlockId.ACACIA_LOG, { side: TEXTURE_IDS.ACACIA_LOG_SIDE, top: TEXTURE_IDS.ACACIA_LOG_TOP }],
  [BlockId.DARK_OAK_LOG, { side: TEXTURE_IDS.DARK_OAK_LOG_SIDE, top: TEXTURE_IDS.DARK_OAK_LOG_TOP }],
]);
const logSideTextureIds = new Set();
const logTopTextureIds = new Set();
for (const [blockId, textures] of expectedLogTextures) {
  assert.equal(tileForBlockFace(blockId, FACE_NORTH), textures.side);
  assert.equal(tileForBlockFace(blockId, FACE_UP), textures.top);
  assert.equal(tileForBlockFace(blockId, FACE_DOWN), textures.top);
  assert.equal(getTextureEntry(textures.side).pattern.type, "log_side");
  assert.equal(getTextureEntry(textures.top).pattern.type, "log_top");
  logSideTextureIds.add(textures.side);
  logTopTextureIds.add(textures.top);
}
assert.equal(logSideTextureIds.size, expectedLogTextures.size, "each MC 1.7 log variant has a unique side texture");
assert.equal(logTopTextureIds.size, expectedLogTextures.size, "each MC 1.7 log variant has a unique end texture");
assert.notEqual(getItemTextureId(BlockId.OAK_LOG), getItemTextureId(BlockId.BIRCH_LOG));
assert.notEqual(getItemTextureId(BlockId.OAK_LOG), getItemTextureId(BlockId.SPRUCE_LOG));

for (const block of BLOCKS.filter(Boolean)) {
  for (const [slot, textureId] of Object.entries(block.textureSlots)) {
    assert.equal(
      isKnownTextureId(textureId),
      true,
      `${block.key}.${slot} uses unknown texture ${textureId}`,
    );
    assert.equal(
      TEXTURE_ATLAS_INFO.textureIds.includes(textureId),
      true,
      `${block.key}.${slot} texture ${textureId} is in the atlas`,
    );
  }
}

for (const item of ITEMS.filter(Boolean)) {
  const textureId = getItemTextureId(item.id);
  assert.equal(
    isKnownTextureId(textureId),
    true,
    `${item.key} uses unknown texture ${textureId}`,
  );
  assert.equal(
    TEXTURE_ATLAS_INFO.textureIds.includes(textureId),
    true,
    `${item.key} texture ${textureId} is in the atlas`,
  );
  if (item.id >= 256) {
    assert.notEqual(textureId, TEXTURE_IDS.ITEM_GENERIC, `${item.key} should not use the generic dropped-item icon`);
    assert.equal(
      getTextureEntry(textureId).pattern.type,
      "item_icon",
      `${item.key} should render as an inventory-style item icon when dropped`,
    );
  }
}

const expectedMobDropItemTextureShapes = new Map([
  [ItemId.RAW_BEEF, ["meat", TEXTURE_IDS.ITEM_RAW_BEEF]],
  [ItemId.LEATHER, ["hide", TEXTURE_IDS.ITEM_LEATHER]],
  [ItemId.RAW_PORKCHOP, ["meat", TEXTURE_IDS.ITEM_RAW_PORKCHOP]],
  [ItemId.RAW_CHICKEN, ["meat", TEXTURE_IDS.ITEM_RAW_CHICKEN]],
  [ItemId.FEATHER, ["feather", TEXTURE_IDS.ITEM_FEATHER]],
  [ItemId.GUNPOWDER, ["dust", TEXTURE_IDS.ITEM_GUNPOWDER]],
  [ItemId.ENDER_PEARL, ["pearl", TEXTURE_IDS.ITEM_ENDER_PEARL]],
  [ItemId.ROTTEN_FLESH, ["rotten_flesh", TEXTURE_IDS.ITEM_ROTTEN_FLESH]],
  [ItemId.BONE, ["bone", TEXTURE_IDS.ITEM_BONE]],
  [ItemId.ARROW, ["arrow", TEXTURE_IDS.ITEM_ARROW]],
  [ItemId.SLIMEBALL, ["slimeball", TEXTURE_IDS.ITEM_SLIMEBALL]],
  [ItemId.STRING, ["string", TEXTURE_IDS.ITEM_STRING]],
  [ItemId.SPIDER_EYE, ["spider_eye", TEXTURE_IDS.ITEM_SPIDER_EYE]],
  [ItemId.SUGAR, ["dust", TEXTURE_IDS.ITEM_SUGAR]],
  [ItemId.GLASS_BOTTLE, ["bottle", TEXTURE_IDS.ITEM_GLASS_BOTTLE]],
  [ItemId.EGG, ["egg", TEXTURE_IDS.ITEM_EGG]],
]);
for (const [itemId, [shape, textureId]] of expectedMobDropItemTextureShapes) {
  assert.equal(getItemTextureId(itemId), textureId);
  const entry = getTextureEntry(textureId);
  assert.equal(entry.pattern.type, "item_icon");
  assert.equal(entry.pattern.shape, shape);
}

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

function createRecordingCanvas2dContext() {
  return {
    fillStyle: "#000000",
    globalAlpha: 1,
    operations: [],
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    fillRect(x, y, width, height) {
      this.operations.push({
        type: "fillRect",
        fillStyle: this.fillStyle,
        globalAlpha: this.globalAlpha,
        x,
        y,
        width,
        height,
      });
    },
    clearRect(x, y, width, height) {
      this.operations.push({
        type: "clearRect",
        x,
        y,
        width,
        height,
      });
    },
  };
}

function createFakeWebGlContext({ webgl2 = false } = {}) {
  return {
    ARRAY_BUFFER: 0x8892,
    COMPILE_STATUS: 0x8b81,
    CULL_FACE: 0x0b44,
    DEPTH_TEST: 0x0b71,
    FRAGMENT_SHADER: 0x8b30,
    LEQUAL: 0x0203,
    LINK_STATUS: 0x8b82,
    LINES: 0x0001,
    NEAREST: 0x2600,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    RGBA: 0x1908,
    RGBA8: 0x8058,
    SRC_ALPHA: 0x0302,
    TEXTURE_2D: 0x0de1,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TRIANGLES: 0x0004,
    CLAMP_TO_EDGE: 0x812f,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    UNSIGNED_BYTE: 0x1401,
    VERTEX_SHADER: 0x8b31,
    textureUploads: 0,
    immutableTextureUploads: 0,
    textureSubUploads: 0,
    framebufferInvalidations: 0,
    bufferUploads: 0,
    drawCalls: 0,
    vertexArrayBinds: 0,
    vertexArrayDeletes: 0,
    vertexAttribPointerCalls: 0,
    activeTexture() {},
    attachShader() {},
    bindBuffer() {},
    bindVertexArray: webgl2 ? function bindVertexArray() {
      this.vertexArrayBinds += 1;
    } : undefined,
    bindBufferBase: webgl2 ? function bindBufferBase() {} : undefined,
    bindSampler: webgl2 ? function bindSampler() {} : undefined,
    bindTexture() {},
    bufferData() {
      this.bufferUploads += 1;
    },
    beginQuery: webgl2 ? function beginQuery() {} : undefined,
    compileShader() {},
    createBuffer() {
      return {};
    },
    createProgram() {
      return {};
    },
    createShader() {
      return {};
    },
    createTexture() {
      return {};
    },
    createQuery: webgl2 ? function createQuery() {
      return {};
    } : undefined,
    createSampler: webgl2 ? function createSampler() {
      return {};
    } : undefined,
    createVertexArray: webgl2 ? function createVertexArray() {
      return {};
    } : undefined,
    clientWaitSync: webgl2 ? function clientWaitSync() {
      return 0;
    } : undefined,
    deleteBuffer() {},
    deleteQuery: webgl2 ? function deleteQuery() {} : undefined,
    deleteSampler: webgl2 ? function deleteSampler() {} : undefined,
    deleteSync: webgl2 ? function deleteSync() {} : undefined,
    deleteVertexArray: webgl2 ? function deleteVertexArray() {
      this.vertexArrayDeletes += 1;
    } : undefined,
    deleteShader() {},
    depthMask() {},
    depthFunc() {},
    disable() {},
    enable() {},
    enableVertexAttribArray() {},
    getAttribLocation() {
      return 0;
    },
    getProgramInfoLog() {
      return "";
    },
    getProgramParameter() {
      return true;
    },
    getShaderInfoLog() {
      return "";
    },
    getShaderParameter() {
      return true;
    },
    getQueryParameter: webgl2 ? function getQueryParameter() {
      return 0;
    } : undefined,
    getUniformLocation() {
      return {};
    },
    endQuery: webgl2 ? function endQuery() {} : undefined,
    fenceSync: webgl2 ? function fenceSync() {
      return {};
    } : undefined,
    invalidateFramebuffer: webgl2 ? function invalidateFramebuffer() {
      this.framebufferInvalidations += 1;
    } : undefined,
    linkProgram() {},
    samplerParameteri: webgl2 ? function samplerParameteri() {} : undefined,
    shaderSource() {},
    texImage2D() {
      this.textureUploads += 1;
    },
    texStorage2D: webgl2 ? function texStorage2D() {
      this.immutableTextureUploads += 1;
    } : undefined,
    texImage3D: webgl2 ? function texImage3D() {} : undefined,
    texSubImage3D: webgl2 ? function texSubImage3D() {} : undefined,
    texSubImage2D: webgl2 ? function texSubImage2D() {
      this.textureSubUploads += 1;
    } : undefined,
    texParameteri() {},
    uniformBlockBinding: webgl2 ? function uniformBlockBinding() {} : undefined,
    uniform4f() {},
    uniformMatrix4fv() {},
    useProgram() {},
    vertexAttribPointer() {
      this.vertexAttribPointerCalls += 1;
    },
    drawArrays() {
      this.drawCalls += 1;
    },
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
  const fakeGl = createFakeWebGlContext();
  let capturedAttributes = null;
  const renderer = new Renderer({
    clientWidth: 640,
    clientHeight: 360,
    width: 0,
    height: 0,
    addEventListener() {},
    getContext(type, attributes) {
      if (type === "webgl2") return null;
      assert.equal(type, "webgl");
      capturedAttributes = attributes;
      return fakeGl;
    },
  }, {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  assert.equal(capturedAttributes.preserveDrawingBuffer, false);
  assert.equal(fakeGl.textureUploads, 1);
  assert.equal(renderer.atlasCount, 1);
  assert.equal(renderer.atlasBuildCount, 1);
  assert.equal(renderer.atlasRebuildCount, 0);
  assert.equal(renderer.textureUploadEvents, 1);
  assert.equal(renderer.textureUploadBytes, expectedAtlasBytes);
  const stats = renderer.getStats();
  assert.equal(stats.atlasCount, 1);
  assert.equal(stats.atlasBuildCount, 1);
  assert.equal(stats.atlasRebuildCount, 0);
  assert.equal(stats.textureUploadEvents, 1);
  assert.equal(stats.textureUploadBytes, expectedAtlasBytes);
  assert.equal(stats.textureStorageAllocations, 0);
  assert.equal(stats.textureImageAllocations, 1);
  assert.equal(stats.textureSubImageUploads, 0);
  assert.equal(stats.gpuTextureBytes, expectedAtlasBytes);
  assert.equal(stats.gpuTextureCount, 1);
  assert.equal(stats.webglContextVersion, 1);
  assert.equal(stats.webgl2Enabled, 0);
  assert.equal(stats.webglContextFallbackUsed, 1);
  assert.equal(stats.webglFallbackActive, 1);
  assert.match(stats.webglFallbackReason, /WebGL 2 unavailable/);
  assert.equal(stats.webglImmutableTextureStorageSupported, 0);
  assert.equal(stats.webglImmutableTextureStorageUsed, 0);
  assert.equal(stats.webglUniformBufferObjectSupported, 0);
  assert.match(stats.webglDisabledCapabilitySummary, /UBO/);
  const webgl1LinePointerCalls = fakeGl.vertexAttribPointerCalls;
  renderer.drawSelection({ x: 0, y: 0, z: 0 });
  assert.equal(fakeGl.vertexAttribPointerCalls, webgl1LinePointerCalls + 1);

  const fakeGl2 = createFakeWebGlContext({ webgl2: true });
  const renderer2 = new Renderer({
    clientWidth: 640,
    clientHeight: 360,
    width: 0,
    height: 0,
    addEventListener() {},
    getContext(type, attributes) {
      capturedAttributes = attributes;
      return type === "webgl2" ? fakeGl2 : null;
    },
  }, {
    WorkerClass: null,
    meshWorkerCount: 0,
  });
  assert.equal(capturedAttributes.preserveDrawingBuffer, false);
  assert.equal(fakeGl2.textureUploads, 0);
  assert.equal(fakeGl2.immutableTextureUploads, 1);
  assert.equal(fakeGl2.textureSubUploads, 1);
  const webgl2Stats = renderer2.getStats();
  assert.equal(webgl2Stats.webglContextVersion, 2);
  assert.equal(webgl2Stats.webgl2Enabled, 1);
  assert.equal(webgl2Stats.webglContextFallbackUsed, 0);
  assert.equal(webgl2Stats.webglFallbackActive, 0);
  assert.equal(webgl2Stats.webglImmutableTextureStorageSupported, 1);
  assert.equal(webgl2Stats.webglImmutableTextureStorageUsed, 1);
  assert.equal(webgl2Stats.textureStorageAllocations, 1);
  assert.equal(webgl2Stats.textureImageAllocations, 0);
  assert.equal(webgl2Stats.textureSubImageUploads, 1);
  assert.equal(webgl2Stats.webglUniformBufferObjectSupported, 1);
  assert.equal(webgl2Stats.webglSamplerObjectSupported, 1);
  assert.equal(webgl2Stats.webglTextureArraySupported, 1);
  assert.equal(webgl2Stats.webglFramebufferInvalidationSupported, 1);
  assert.equal(webgl2Stats.webglSyncObjectSupported, 1);
  assert.equal(webgl2Stats.webglQueryObjectSupported, 1);
  assert.equal(webgl2Stats.webglVertexArrayObjects, 6);
  assert.equal(fakeGl2.framebufferInvalidations, 0);
  const atlasBuildsBeforeGameplay = renderer2.atlasBuildCount;
  const atlasRebuildsBeforeGameplay = renderer2.atlasRebuildCount;
  const textureUploadsBeforeGameplay = renderer2.textureUploadEvents;
  const textureUploadBytesBeforeGameplay = renderer2.textureUploadBytes;
  const immutableUploadsBeforeGameplay = fakeGl2.immutableTextureUploads;
  const textureSubUploadsBeforeGameplay = fakeGl2.textureSubUploads;
  const textureImageUploadsBeforeGameplay = fakeGl2.textureUploads;

  const chunk = new Chunk(0, 0);
  renderer2.uploadMeshResult(chunk, {
    sections: [{
      sy: 0,
      opaque: new Float32Array(18).buffer,
      transparent: new Float32Array(0).buffer,
    }],
  });
  assert.equal(renderer2.atlasBuildCount, atlasBuildsBeforeGameplay);
  assert.equal(renderer2.atlasRebuildCount, atlasRebuildsBeforeGameplay);
  assert.equal(renderer2.textureUploadEvents, textureUploadsBeforeGameplay);
  assert.equal(renderer2.textureUploadBytes, textureUploadBytesBeforeGameplay);
  assert.equal(fakeGl2.immutableTextureUploads, immutableUploadsBeforeGameplay);
  assert.equal(fakeGl2.textureSubUploads, textureSubUploadsBeforeGameplay);
  assert.equal(fakeGl2.textureUploads, textureImageUploadsBeforeGameplay);
  const drawBuffer = chunk.renderState.sections[0].opaque;
  assert.equal(renderer2.webglCapabilityStats.webglVertexArrayObjectUsed, 1);
  assert.equal(renderer2.webglCapabilityStats.webglVertexArrayObjects, 8);
  assert.equal(fakeGl2.vertexAttribPointerCalls, 24);
  renderer2.drawBuffer(drawBuffer);
  assert.equal(fakeGl2.drawCalls, 1);
  assert.equal(renderer2.atlasBuildCount, atlasBuildsBeforeGameplay);
  assert.equal(renderer2.atlasRebuildCount, atlasRebuildsBeforeGameplay);
  assert.equal(renderer2.textureUploadEvents, textureUploadsBeforeGameplay);
  assert.equal(renderer2.textureUploadBytes, textureUploadBytesBeforeGameplay);
  assert.equal(fakeGl2.immutableTextureUploads, immutableUploadsBeforeGameplay);
  assert.equal(fakeGl2.textureSubUploads, textureSubUploadsBeforeGameplay);
  assert.equal(fakeGl2.textureUploads, textureImageUploadsBeforeGameplay);
  assert.equal(fakeGl2.vertexArrayBinds, 18);
  assert.equal(renderer2.getStats().webglVertexArrayObjectBinds, 1);
  const webgl2PointerCallsAfterTerrain = fakeGl2.vertexAttribPointerCalls;
  const webgl2VertexArrayBindsAfterTerrain = fakeGl2.vertexArrayBinds;
  renderer2.drawSelection({ x: 1, y: 2, z: 3 });
  assert.equal(fakeGl2.vertexAttribPointerCalls, webgl2PointerCallsAfterTerrain);
  assert.equal(fakeGl2.vertexArrayBinds, webgl2VertexArrayBindsAfterTerrain + 2);
  assert.equal(renderer2.atlasBuildCount, atlasBuildsBeforeGameplay);
  assert.equal(renderer2.atlasRebuildCount, atlasRebuildsBeforeGameplay);
  assert.equal(renderer2.textureUploadEvents, textureUploadsBeforeGameplay);
  assert.equal(renderer2.textureUploadBytes, textureUploadBytesBeforeGameplay);
  assert.equal(fakeGl2.immutableTextureUploads, immutableUploadsBeforeGameplay);
  assert.equal(fakeGl2.textureSubUploads, textureSubUploadsBeforeGameplay);
  assert.equal(fakeGl2.textureUploads, textureImageUploadsBeforeGameplay);
  assert.equal(fakeGl2.framebufferInvalidations, 0);
  writeChunkActivityHint(chunk, ChunkActivityClass.RETAINED, {
    loadingScope: ChunkLoadingScope.RETAINED,
    frame: 1,
    source: "test-gpu-lifetime",
  });
  const resourceDiagnostics = renderer2.collectGpuResourceLifetimeDiagnostics({
    chunks: new Map([["0,0", chunk]]),
  });
  assert.equal(resourceDiagnostics.gpuTerrainBufferRetainedBytes, opaqueByteLength(18));
  assert.equal(resourceDiagnostics.gpuTerrainBufferOrphanedBytes, 0);
  renderer2.disposeChunk(chunk, { cause: "retained-eviction" });
  assert.equal(renderer2.atlasBuildCount, atlasBuildsBeforeGameplay);
  assert.equal(renderer2.atlasRebuildCount, atlasRebuildsBeforeGameplay);
  assert.equal(renderer2.textureUploadEvents, textureUploadsBeforeGameplay);
  assert.equal(renderer2.textureUploadBytes, textureUploadBytesBeforeGameplay);
  assert.equal(fakeGl2.immutableTextureUploads, immutableUploadsBeforeGameplay);
  assert.equal(fakeGl2.textureSubUploads, textureSubUploadsBeforeGameplay);
  assert.equal(fakeGl2.textureUploads, textureImageUploadsBeforeGameplay);
  assert.equal(fakeGl2.vertexArrayDeletes, 2);
  const disposeStats = renderer2.getStats();
  assert.equal(disposeStats.gpuTerrainBufferBytes, 0);
  assert.equal(disposeStats.gpuTerrainBufferReleasedBytes, opaqueByteLength(18));
  assert.equal(disposeStats.gpuTerrainBufferReleasedBytesTotal, opaqueByteLength(18));
  assert.equal(disposeStats.gpuTerrainBufferReleaseQueuedBytes, opaqueByteLength(18));
  assert.equal(disposeStats.gpuTerrainBufferReleaseRetainedEvictionBytes, opaqueByteLength(18));
  assert.equal(disposeStats.gpuTextureBytes, TEXTURE_ATLAS_INFO.bytes);
  assert.equal(disposeStats.webglVertexArrayObjects, 6);
  assert.equal(disposeStats.webglVertexArrayObjectUsed, 1);
  assert.equal(renderer2.renderedChunks.has(chunk), false);
  assert.equal(renderer2.disposeChunk(chunk, { cause: "retained-eviction" }), false);
  const repeatedDisposeStats = renderer2.getStats();
  assert.equal(repeatedDisposeStats.gpuTerrainBufferBytes, 0);
  assert.equal(repeatedDisposeStats.gpuTerrainBufferReleasedBytes, opaqueByteLength(18));
  assert.equal(repeatedDisposeStats.gpuTerrainBufferReleasedBytesTotal, opaqueByteLength(18));
  assert.equal(repeatedDisposeStats.gpuTerrainBufferReleaseRetainedEvictionBytes, opaqueByteLength(18));
  assert.equal(repeatedDisposeStats.gpuTerrainBufferReleaseRetainedEvictionBytesTotal, opaqueByteLength(18));
  const retainedPruneReleaseTotalBefore = repeatedDisposeStats.gpuTerrainBufferReleasedBytesTotal;
  const retainedPruneEvictionReleaseTotalBefore =
    repeatedDisposeStats.gpuTerrainBufferReleaseRetainedEvictionBytesTotal;
  const retainedPruneEvictionChunkTotalBefore =
    repeatedDisposeStats.gpuTerrainBufferReleaseRetainedEvictionChunksTotal;

  const retainedPruneWorld = new World(919191);
  const retainedPruneChunk = retainedPruneWorld.ensureChunk(3, 0);
  renderer2.uploadMeshResult(retainedPruneChunk, {
    sections: [{
      sy: 0,
      opaque: new Float32Array(24).buffer,
      transparent: new Float32Array(0).buffer,
    }],
  });
  writeChunkActivityHint(retainedPruneChunk, ChunkActivityClass.RETAINED, {
    loadingScope: ChunkLoadingScope.RETAINED,
    frame: 2,
    source: "test-retained-prune-gpu-release",
  });
  retainedPruneChunk.clearDirty(SectionDirtyFlag.ALL);
  retainedPruneChunk.clearDirtySections(SectionDirtyFlag.ALL);
  const retainedPruneBytes = opaqueByteLength(24);
  assert.equal(renderer2.gpuTerrainBufferBytes, retainedPruneBytes);
  const retainedPruneInfo = (candidate) => (
    candidate === retainedPruneChunk ? { estimatedBytes: 1, distance: 3 } : null
  );
  assert.equal(retainedPruneWorld.pruneChunksAround([0, 64, 0], 8, (chunkToDispose, context = {}) => {
    renderer2.disposeChunk(chunkToDispose, { cause: context.cause });
  }, {
    maxUnloads: 1,
    retainedCountCap: 0,
    retainedMemoryBytesCap: 100,
    getRetainedChunkInfo: retainedPruneInfo,
    frame: 2,
  }), 0);
  assert.equal(retainedPruneChunk.renderState, null);
  assert.equal(renderer2.gpuTerrainBufferBytes, 0);
  const retainedPruneReleaseStats = renderer2.getStats();
  assert.equal(
    retainedPruneReleaseStats.gpuTerrainBufferReleasedBytesTotal - retainedPruneReleaseTotalBefore,
    retainedPruneBytes,
  );
  assert.equal(
    retainedPruneReleaseStats.gpuTerrainBufferReleaseRetainedEvictionBytesTotal -
      retainedPruneEvictionReleaseTotalBefore,
    retainedPruneBytes,
  );
  assert.equal(
    retainedPruneReleaseStats.gpuTerrainBufferReleaseRetainedEvictionChunksTotal -
      retainedPruneEvictionChunkTotalBefore,
    1,
  );
  assert.equal(retainedPruneWorld.pruneChunksAround([0, 64, 0], 8, (chunkToDispose, context = {}) => {
    renderer2.disposeChunk(chunkToDispose, { cause: context.cause });
  }, {
    maxUnloads: 1,
    retainedCountCap: 0,
    retainedMemoryBytesCap: 100,
    getRetainedChunkInfo: retainedPruneInfo,
    frame: 3,
  }), 1);
  assert.equal(retainedPruneWorld.getChunk(3, 0), null);

  const worldCloseChunk = new Chunk(1, 0);
  const orphanChunk = new Chunk(2, 0);
  renderer2.uploadMeshResult(worldCloseChunk, {
    sections: [{
      sy: 0,
      opaque: new Float32Array(12).buffer,
      transparent: new Float32Array(0).buffer,
    }],
  });
  renderer2.uploadMeshResult(orphanChunk, {
    sections: [{
      sy: 0,
      opaque: new Float32Array(6).buffer,
      transparent: new Float32Array(0).buffer,
    }],
  });
  worldCloseChunk.meshQueued = true;
  orphanChunk.meshQueued = true;
  renderer2.meshJobs.set("1,0", {
    key: "1,0",
    cx: 1,
    cz: 0,
    chunk: worldCloseChunk,
    jobId: 91,
  });
  renderer2.meshJobs.set("2,0", {
    key: "2,0",
    cx: 2,
    cz: 0,
    chunk: orphanChunk,
    jobId: 92,
  });
  renderer2.meshRetryCooldownFrames.set("1,0", 1);
  renderer2.completedMeshJobs.push({
    type: "chunkMeshed",
    jobId: 91,
    cx: 1,
    cz: 0,
    sections: [],
  });
  renderer2.preloadMeshResults.set("2,0", {
    message: {
      jobId: 92,
      cx: 2,
      cz: 0,
      sections: [],
    },
  });
  renderer2.meshUploadDeferred.push({
    jobId: 92,
    cx: 2,
    cz: 0,
    sections: [],
  });
  renderer2.meshUploadResult.world = { stale: true };
  renderer2.disposeWorld({ chunks: new Map([["1,0", worldCloseChunk]]) });
  assert.equal(worldCloseChunk.renderState, null);
  assert.equal(orphanChunk.renderState, null);
  assert.equal(worldCloseChunk.meshQueued, false);
  assert.equal(orphanChunk.meshQueued, false);
  assert.equal(renderer2.meshJobs.size, 0);
  assert.equal(renderer2.meshRetryCooldownFrames.size, 0);
  assert.equal(renderer2.completedMeshJobs.length, 0);
  assert.equal(renderer2.preloadMeshResults.size, 0);
  assert.equal(renderer2.meshUploadDeferred.length, 0);
  assert.equal(renderer2.renderedChunks.size, 0);
  assert.equal(renderer2.meshUploadResult.world, null);
  const worldCloseStats = renderer2.getStats();
  const worldCloseBytes = opaqueByteLength(12) + opaqueByteLength(6);
  assert.equal(worldCloseStats.gpuTerrainBufferBytes, 0);
  assert.equal(worldCloseStats.gpuTerrainBufferCount, 0);
  assert.equal(worldCloseStats.gpuTerrainBufferReleaseWorldCloseBytes, worldCloseBytes);
  assert.equal(worldCloseStats.gpuTerrainBufferReleaseWorldCloseBytesTotal, worldCloseBytes);
  const postCloseDiagnostics = renderer2.collectGpuResourceLifetimeDiagnostics({
    chunks: new Map([["1,0", worldCloseChunk]]),
  });
  assert.equal(postCloseDiagnostics.gpuTerrainBufferStaleChunks, 0);
  assert.equal(postCloseDiagnostics.gpuTerrainBufferOrphanedChunks, 0);
} finally {
  if (previousDocument === undefined) {
    delete globalThis.document;
  } else {
    globalThis.document = previousDocument;
  }
}

function opaqueByteLength(floatCount) {
  return new Float32Array(floatCount).byteLength;
}

console.log("texture tests ok");
