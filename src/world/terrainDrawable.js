import { ChunkLifecycleState, isChunkLifecycleAtLeast } from "./chunk.js";

export function drawBufferHasGpuBuffer(drawBuffer) {
  return Boolean(drawBuffer && drawBuffer.count > 0 && drawBuffer.buffer);
}

export function renderSectionHasDrawableBuffer(sectionState) {
  return Boolean(
    drawBufferHasGpuBuffer(sectionState?.opaque) ||
    drawBufferHasGpuBuffer(sectionState?.transparent),
  );
}

function drawBufferHasCountOnlyData(drawBuffer) {
  return Boolean(drawBuffer && drawBuffer.count > 0 && !drawBufferHasGpuBuffer(drawBuffer));
}

export function renderSectionHasCountOnlyData(sectionState) {
  return Boolean(
    drawBufferHasCountOnlyData(sectionState?.opaque) ||
    drawBufferHasCountOnlyData(sectionState?.transparent),
  );
}

export function chunkHasNonAirTerrainSection(chunk, sectionY = null) {
  if (!chunk) return false;

  if (Number.isInteger(sectionY)) {
    return (chunk.sections?.[sectionY]?.nonAirCount ?? 0) > 0;
  }

  if (typeof chunk.forEachAllocatedSection === "function") {
    let hasNonAirSection = false;
    chunk.forEachAllocatedSection((section) => {
      if ((section?.nonAirCount ?? 0) > 0) hasNonAirSection = true;
    });
    return hasNonAirSection;
  }

  if (!Array.isArray(chunk.sections)) return false;
  return chunk.sections.some((section) => (section?.nonAirCount ?? 0) > 0);
}

export function chunkHasDrawableTerrainRenderSection(chunk) {
  const renderState = chunk?.renderState;
  if (!renderState) return false;

  if (Array.isArray(renderState.sections)) {
    for (let sy = 0; sy < renderState.sections.length; sy += 1) {
      const sectionState = renderState.sections[sy];
      if (!sectionState || !chunkHasNonAirTerrainSection(chunk, sy)) continue;
      if (renderSectionHasDrawableBuffer(sectionState)) return true;
    }
    return false;
  }

  return Boolean(
    chunkHasNonAirTerrainSection(chunk) &&
    (drawBufferHasGpuBuffer(renderState.opaque) ||
      drawBufferHasGpuBuffer(renderState.transparent)),
  );
}

export function chunkHasCountOnlyTerrainRenderState(chunk) {
  const renderState = chunk?.renderState;
  if (!renderState) return false;

  if (Array.isArray(renderState.sections)) {
    for (let sy = 0; sy < renderState.sections.length; sy += 1) {
      const sectionState = renderState.sections[sy];
      if (!sectionState || !chunkHasNonAirTerrainSection(chunk, sy)) continue;
      if (renderSectionHasCountOnlyData(sectionState)) return true;
    }
    return false;
  }

  const hasNonAirTerrain = chunkHasNonAirTerrainSection(chunk);
  return Boolean(
    hasNonAirTerrain &&
      (drawBufferHasCountOnlyData(renderState.opaque) ||
        drawBufferHasCountOnlyData(renderState.transparent)),
  );
}

export function chunkTerrainDrawableState(chunk) {
  const exists = Boolean(chunk);
  const lifecycleReady = Boolean(chunk && isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT));
  const hasRenderState = Boolean(chunk?.renderState);
  const hasNonAirTerrain = chunkHasNonAirTerrainSection(chunk);
  const hasDrawableBuffer = chunkHasDrawableTerrainRenderSection(chunk);
  const hasCountOnlyRenderState = chunkHasCountOnlyTerrainRenderState(chunk);

  return {
    exists,
    lifecycleReady,
    hasRenderState,
    hasNonAirTerrain,
    hasDrawableBuffer,
    hasCountOnlyRenderState,
    drawable: Boolean(
      exists &&
      lifecycleReady &&
      hasRenderState &&
      hasNonAirTerrain &&
      hasDrawableBuffer,
    ),
  };
}

export function isChunkTerrainDrawable(chunk) {
  return chunkTerrainDrawableState(chunk).drawable;
}
