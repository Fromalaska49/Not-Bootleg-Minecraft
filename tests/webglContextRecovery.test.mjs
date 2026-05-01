import assert from "node:assert/strict";
import {
  Renderer,
  TEXTURE_ATLAS_INFO,
} from "../src/render/renderer.js";
import {
  Chunk,
  ChunkLifecycleState,
} from "../src/world/chunk.js";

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
  let nextId = 1;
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
    NEAREST: 0x2600,
    RGBA: 0x1908,
    RGBA8: 0x8058,
    STATIC_DRAW: 0x88e4,
    TEXTURE_2D: 0x0de1,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    CLAMP_TO_EDGE: 0x812f,
    UNSIGNED_BYTE: 0x1401,
    VERTEX_SHADER: 0x8b31,
    bufferUploads: 0,
    textureUploads: 0,
    textureStorageUploads: 0,
    textureSubImageUploads: 0,
    viewportCalls: 0,
    vertexArrayCreates: 0,
    activeTexture() {},
    attachShader() {},
    bindBuffer() {},
    bindTexture() {},
    bindVertexArray: webgl2 ? function bindVertexArray() {} : undefined,
    bufferData() {
      this.bufferUploads += 1;
    },
    clear() {},
    clearColor() {},
    compileShader() {},
    createBuffer() {
      return { type: "buffer", id: nextId++ };
    },
    createProgram() {
      return { type: "program", id: nextId++ };
    },
    createShader() {
      return { type: "shader", id: nextId++ };
    },
    createTexture() {
      return { type: "texture", id: nextId++ };
    },
    createVertexArray: webgl2 ? function createVertexArray() {
      this.vertexArrayCreates += 1;
      return { type: "vao", id: nextId++ };
    } : undefined,
    deleteBuffer() {},
    deleteShader() {},
    deleteVertexArray: webgl2 ? function deleteVertexArray() {} : undefined,
    depthFunc() {},
    depthMask() {},
    disable() {},
    drawArraysInstanced: webgl2 ? function drawArraysInstanced() {} : undefined,
    enable() {},
    enableVertexAttribArray() {},
    getAttribLocation() {
      return 0;
    },
    getExtension() {
      return null;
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
    getUniformLocation() {
      return {};
    },
    linkProgram() {},
    shaderSource() {},
    texImage2D() {
      this.textureUploads += 1;
    },
    texParameteri() {},
    texStorage2D: webgl2 ? function texStorage2D() {
      this.textureStorageUploads += 1;
    } : undefined,
    texSubImage2D: webgl2 ? function texSubImage2D() {
      this.textureSubImageUploads += 1;
    } : undefined,
    useProgram() {},
    vertexAttribDivisor: webgl2 ? function vertexAttribDivisor() {} : undefined,
    vertexAttribPointer() {},
    viewport() {
      this.viewportCalls += 1;
    },
  };
}

function createFakeCanvas(gl, { restoreAvailable = true, webgl2 = false } = {}) {
  const listeners = new Map();
  let contextCreates = 0;
  return {
    clientWidth: 640,
    clientHeight: 360,
    width: 640,
    height: 360,
    preventedLossDefault: false,
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    dispatch(type) {
      const event = type === "webglcontextlost"
        ? {
            preventDefault: () => {
              this.preventedLossDefault = true;
            },
          }
        : {};
      listeners.get(type)?.(event);
    },
    getContext(type, attributes) {
      if (type === "webgl2") {
        if (!webgl2) return null;
        if (!restoreAvailable && contextCreates > 0) return null;
        contextCreates += 1;
        return gl;
      }
      assert.equal(type === "webgl" || type === "experimental-webgl", true);
      assert.equal(attributes.preserveDrawingBuffer, false);
      if (webgl2) return null;
      if (!restoreAvailable && contextCreates > 0) return null;
      contextCreates += 1;
      return gl;
    },
  };
}

const previousDocument = globalThis.document;
globalThis.document = {
  createElement(tagName) {
    assert.equal(tagName, "canvas");
    return {
      width: 0,
      height: 0,
      getContext(type) {
        assert.equal(type, "2d");
        return createNoopCanvas2dContext();
      },
    };
  },
};

try {
  const gl = createFakeWebGlContext();
  const canvas = createFakeCanvas(gl);
  const renderer = new Renderer(canvas, {
    WorkerClass: null,
    hardwareConcurrency: 1,
    meshWorkerCount: 0,
  });
  assert.equal(renderer.textureUploadEvents, 1);
  assert.equal(renderer.textureImageAllocations, 1);
  assert.equal(renderer.textureStorageAllocations, 0);
  assert.equal(renderer.textureSubImageUploads, 0);
  assert.equal(gl.textureUploads, 1);

  const chunk = new Chunk(0, 0);
  const opaque = new Float32Array(18);
  const transparent = new Float32Array(0);
  renderer.uploadMeshResult(chunk, {
    sections: [{
      sy: 0,
      opaque: opaque.buffer,
      transparent: transparent.buffer,
      naiveOpaqueVertices: 2,
      naiveTransparentVertices: 0,
    }],
    complete: true,
  });
  const sectionState = chunk.renderState.sections[0];
  const previousOpaqueBuffer = sectionState.opaque.buffer;
  assert.equal(chunk.lifecycleState, ChunkLifecycleState.MESHED);
  assert.equal(chunk.dirty, false);
  assert.equal(sectionState.opaque.cpuData.length, opaque.length);
  assert.equal(renderer.gpuTerrainBufferBytes, opaque.byteLength);
  assert.equal(renderer.gpuTerrainBufferCount, 2);

  canvas.dispatch("webglcontextlost");
  assert.equal(canvas.preventedLossDefault, true);
  assert.equal(renderer.webglContextLost, true);
  assert.equal(renderer.webglContextLossCount, 1);
  assert.equal(sectionState.opaque.buffer, null);
  assert.equal(sectionState.opaque.count, 2);
  assert.equal(sectionState.opaque.cpuData.length, opaque.length);
  assert.equal(renderer.gpuTerrainBufferBytes, 0);
  assert.equal(renderer.gpuTerrainBufferCount, 0);
  assert.equal(renderer.gpuTextureBytes, 0);

  renderer.render({}, { position: [0, 0, 0] }, null);
  assert.equal(renderer.getStats().webglContextLost, true);

  canvas.dispatch("webglcontextrestored");
  assert.equal(renderer.webglContextLost, false);
  assert.equal(renderer.webglContextRestoreAttempts, 1);
  assert.equal(renderer.webglContextRestoreCount, 1);
  assert.equal(renderer.webglContextRestoreFailures, 0);
  assert.notEqual(sectionState.opaque.buffer, null);
  assert.notEqual(sectionState.opaque.buffer, previousOpaqueBuffer);
  assert.notEqual(sectionState.transparent.buffer, null);
  assert.equal(sectionState.opaque.count, 2);
  assert.equal(renderer.gpuTerrainBufferBytes, opaque.byteLength);
  assert.equal(renderer.gpuTerrainBufferCount, 2);
  assert.equal(renderer.gpuTextureBytes, TEXTURE_ATLAS_INFO.bytes);
  assert.equal(renderer.gpuTextureCount, 1);
  assert.equal(renderer.gpuRenderTargetCount, 1);
  assert.equal(renderer.gpuRenderTargetBytes, 640 * 360 * 8);
  assert.equal(renderer.atlasCount, 1);
  assert.equal(renderer.atlasBuildCount, 2);
  assert.equal(renderer.atlasRebuildCount, 1);
  assert.equal(renderer.textureUploadEvents, 2);
  assert.equal(renderer.textureUploadBytes, TEXTURE_ATLAS_INFO.bytes * 2);
  assert.equal(renderer.textureImageAllocations, 2);
  assert.equal(renderer.textureStorageAllocations, 0);
  assert.equal(renderer.textureSubImageUploads, 0);
  assert.equal(gl.textureUploads, 2);
  assert.equal(renderer.webglContextLastRestorePrograms, 3);
  assert.equal(renderer.webglContextLastRestoreDynamicBuffers, 6);
  assert.equal(renderer.webglContextLastRestoreTextures, 1);
  assert.equal(renderer.webglContextLastRestoreAtlases, 1);
  assert.equal(renderer.webglContextLastRestoreTerrainBuffers, 2);
  assert.equal(renderer.webglContextLastRestoreTerrainBytes, opaque.byteLength);
  assert.equal(renderer.webglContextLastRestoreVaos, 0);
  assert.equal(renderer.webglContextLastRestoreRenderTargets, 1);
  assert.equal(chunk.lifecycleState, ChunkLifecycleState.MESHED);
  assert.equal(chunk.dirty, false);

  const restoredStats = renderer.getStats();
  assert.equal(restoredStats.webglContextLost, false);
  assert.equal(restoredStats.webglContextLossCount, 1);
  assert.equal(restoredStats.webglContextRestoreAttempts, 1);
  assert.equal(restoredStats.webglContextRestoreCount, 1);
  assert.equal(restoredStats.webglContextRestoreFailures, 0);
  assert.ok(restoredStats.webglContextRestoreTimeMs >= 0);
  assert.equal(restoredStats.webglContextLastRestorePrograms, 3);
  assert.equal(restoredStats.webglContextLastRestoreDynamicBuffers, 6);
  assert.equal(restoredStats.webglContextLastRestoreTerrainBuffers, 2);
  assert.equal(restoredStats.webglContextLastRestoreTerrainBytes, opaque.byteLength);
  assert.equal(restoredStats.contextPowerPreference, "high-performance");
  assert.equal(restoredStats.contextPowerPreferenceHighPerformance, 1);
  assert.equal(restoredStats.gpuTerrainBufferBytes, opaque.byteLength);

  const webgl2 = createFakeWebGlContext({ webgl2: true });
  const webgl2Canvas = createFakeCanvas(webgl2, { webgl2: true });
  const webgl2Renderer = new Renderer(webgl2Canvas, {
    WorkerClass: null,
    hardwareConcurrency: 1,
    meshWorkerCount: 0,
  });
  assert.equal(webgl2Renderer.contextType, "webgl2");
  assert.equal(webgl2Renderer.webglCapabilityStats.webglVertexArrayObjects, 7);
  assert.equal(webgl2Renderer.textureStorageAllocations, 1);
  assert.equal(webgl2Renderer.textureImageAllocations, 0);
  assert.equal(webgl2Renderer.textureSubImageUploads, 1);
  const webgl2Chunk = new Chunk(1, 0);
  webgl2Renderer.uploadMeshResult(webgl2Chunk, {
    sections: [{
      sy: 0,
      opaque: opaque.buffer.slice(0),
      transparent: transparent.buffer.slice(0),
      naiveOpaqueVertices: 2,
      naiveTransparentVertices: 0,
    }],
    complete: true,
  });
  const webgl2SectionState = webgl2Chunk.renderState.sections[0];
  assert.notEqual(webgl2SectionState.opaque.vao, null);
  assert.equal(webgl2Renderer.webglCapabilityStats.webglVertexArrayObjects, 9);
  webgl2Canvas.dispatch("webglcontextlost");
  assert.equal(webgl2Renderer.webglContextLost, true);
  assert.equal(webgl2SectionState.opaque.buffer, null);
  assert.equal(webgl2SectionState.opaque.vao, null);
  assert.equal(webgl2SectionState.opaque.cpuData.length, opaque.length);
  webgl2Canvas.dispatch("webglcontextrestored");
  assert.equal(webgl2Renderer.webglContextLost, false);
  assert.equal(webgl2Renderer.webglContextRestoreAttempts, 1);
  assert.equal(webgl2Renderer.webglContextRestoreCount, 1);
  assert.equal(webgl2Renderer.webglContextRestoreFailures, 0);
  assert.equal(webgl2Renderer.webglContextLastRestorePrograms, 4);
  assert.equal(webgl2Renderer.webglContextLastRestoreDynamicBuffers, 8);
  assert.equal(webgl2Renderer.webglContextLastRestoreTextures, 1);
  assert.equal(webgl2Renderer.webglContextLastRestoreAtlases, 1);
  assert.equal(webgl2Renderer.webglContextLastRestoreTerrainBuffers, 2);
  assert.equal(webgl2Renderer.webglContextLastRestoreTerrainBytes, opaque.byteLength);
  assert.equal(webgl2Renderer.webglContextLastRestoreVaos, 9);
  assert.equal(webgl2Renderer.webglContextLastRestoreRenderTargets, 1);
  assert.equal(webgl2Renderer.webglCapabilityStats.webglVertexArrayObjects, 9);
  assert.equal(webgl2Renderer.webglCapabilityStats.webglImmutableTextureStorageUsed, 1);
  assert.equal(webgl2Renderer.textureStorageAllocations, 2);
  assert.equal(webgl2Renderer.textureImageAllocations, 0);
  assert.equal(webgl2Renderer.textureSubImageUploads, 2);
  assert.notEqual(webgl2SectionState.opaque.buffer, null);
  assert.notEqual(webgl2SectionState.opaque.vao, null);
  assert.equal(webgl2Chunk.lifecycleState, ChunkLifecycleState.MESHED);
  assert.equal(webgl2Chunk.dirty, false);

  const failingGl = createFakeWebGlContext();
  const failingCanvas = createFakeCanvas(failingGl, { restoreAvailable: false });
  const failingRenderer = new Renderer(failingCanvas, {
    WorkerClass: null,
    hardwareConcurrency: 1,
    meshWorkerCount: 0,
  });
  failingCanvas.dispatch("webglcontextlost");
  failingCanvas.dispatch("webglcontextrestored");
  assert.equal(failingRenderer.webglContextLost, true);
  assert.equal(failingRenderer.webglContextLossCount, 1);
  assert.equal(failingRenderer.webglContextRestoreAttempts, 1);
  assert.equal(failingRenderer.webglContextRestoreCount, 0);
  assert.equal(failingRenderer.webglContextRestoreFailures, 1);
  assert.equal(failingRenderer.webglContextLastRestorePrograms, 0);
  assert.equal(failingRenderer.webglContextLastRestoreTerrainBuffers, 0);
  const failedStats = failingRenderer.getStats();
  assert.equal(failedStats.webglContextLost, true);
  assert.equal(failedStats.webglContextRestoreAttempts, 1);
  assert.equal(failedStats.webglContextRestoreFailures, 1);
} finally {
  if (previousDocument === undefined) {
    delete globalThis.document;
  } else {
    globalThis.document = previousDocument;
  }
}

console.log("webgl context recovery tests ok");
