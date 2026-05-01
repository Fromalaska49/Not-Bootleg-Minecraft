import {
  CHUNK_SECTION_COUNT,
  CHUNK_SECTION_SIZE,
  CHUNK_SIZE,
  WORLD_HEIGHT,
} from "../core/config.js";
import { DEFAULT_BIOME_ID, normalizeBiomeId } from "./biomes.js";

const AIR_BLOCK_ID = 0;
const SECTION_VOLUME = CHUNK_SIZE * CHUNK_SECTION_SIZE * CHUNK_SIZE;
const LIGHT_ARRAY_BYTES = SECTION_VOLUME / 2;
const COLUMN_COUNT = CHUNK_SIZE * CHUNK_SIZE;
const ALL_SECTION_MASK = (1 << CHUNK_SECTION_COUNT) - 1;
export const CHUNK_SECTION_BUFFER_BYTES = SECTION_VOLUME * 2 + LIGHT_ARRAY_BYTES * 2;
export const DEFAULT_BLOCK_METADATA = 0;
export const MAX_BLOCK_METADATA = 15;
export const MIN_LIGHT_LEVEL = 0;
export const MAX_LIGHT_LEVEL = 15;

export const SectionDirtyFlag = Object.freeze({
  RENDER: 1,
  LIGHT: 2,
  SAVE: 4,
  SIMULATION: 8,
  GENERATED: 1 | 2,
  ALL: 1 | 2 | 4 | 8,
});

export const SectionDirtyReason = Object.freeze({
  BLOCK_EDIT: 1,
  NEIGHBOR_X: 2,
  NEIGHBOR_Y: 4,
  NEIGHBOR_Z: 8,
  LIGHT: 16,
  SAVE: 32,
  SIMULATION: 64,
  GENERATION: 128,
  LOAD: 256,
  EMPTY_PRUNE: 512,
  UNKNOWN: 1024,
});

export const SECTION_DIRTY_REASON_LABELS = Object.freeze([
  [SectionDirtyReason.BLOCK_EDIT, "block"],
  [SectionDirtyReason.NEIGHBOR_X, "neighborX"],
  [SectionDirtyReason.NEIGHBOR_Y, "neighborY"],
  [SectionDirtyReason.NEIGHBOR_Z, "neighborZ"],
  [SectionDirtyReason.LIGHT, "light"],
  [SectionDirtyReason.SAVE, "save"],
  [SectionDirtyReason.SIMULATION, "simulation"],
  [SectionDirtyReason.GENERATION, "generation"],
  [SectionDirtyReason.LOAD, "load"],
  [SectionDirtyReason.EMPTY_PRUNE, "emptyPrune"],
  [SectionDirtyReason.UNKNOWN, "unknown"],
]);

export const ChunkLifecycleState = Object.freeze({
  REQUESTED: "requested",
  GENERATED: "generated",
  DECORATED: "decorated",
  LIT: "lit",
  MESHED: "meshed",
  ACTIVE: "active",
  UNLOADING: "unloading",
});

const CHUNK_LIFECYCLE_ORDER = Object.freeze({
  [ChunkLifecycleState.REQUESTED]: 0,
  [ChunkLifecycleState.GENERATED]: 1,
  [ChunkLifecycleState.DECORATED]: 2,
  [ChunkLifecycleState.LIT]: 3,
  [ChunkLifecycleState.MESHED]: 4,
  [ChunkLifecycleState.ACTIVE]: 5,
  [ChunkLifecycleState.UNLOADING]: 6,
});

export function isChunkLifecycleState(value) {
  return Object.prototype.hasOwnProperty.call(CHUNK_LIFECYCLE_ORDER, value);
}

export function isChunkLifecycleAtLeast(chunk, state) {
  return lifecycleRank(chunk?.lifecycleState) >= lifecycleRank(state);
}

function lifecycleRank(state) {
  return CHUNK_LIFECYCLE_ORDER[state] ?? -1;
}

export class ChunkSection {
  constructor(sy, owner = null) {
    this.sy = sy;
    this.owner = owner;
    this.blocks = new Uint8Array(SECTION_VOLUME);
    this.metadata = new Uint8Array(SECTION_VOLUME);
    this.skyLight = new Uint8Array(LIGHT_ARRAY_BYTES);
    this.blockLight = new Uint8Array(LIGHT_ARRAY_BYTES);
    this.nonAirCount = 0;
    this.nonZeroSkyLightCount = 0;
    this.nonZeroBlockLightCount = 0;
    this.blockLightSources = new Set();
    this.dirtyFlags = 0;
    this.dirtyReasons = 0;
    this.dirtyReasonFlags = {
      render: 0,
      light: 0,
      save: 0,
      simulation: 0,
    };
    this.geometryVersion = 0;
    this.renderVersion = 0;
    this.saveVersion = 0;
  }

  index(lx, ly, lz) {
    return ly * CHUNK_SIZE * CHUNK_SIZE + lz * CHUNK_SIZE + lx;
  }

  getLocal(lx, ly, lz) {
    return this.blocks[this.index(lx, ly, lz)];
  }

  getMetadataLocal(lx, ly, lz) {
    return this.metadata[this.index(lx, ly, lz)];
  }

  getSkyLightLocal(lx, ly, lz) {
    return getNibble(this.skyLight, this.index(lx, ly, lz));
  }

  getBlockLightLocal(lx, ly, lz) {
    return getNibble(this.blockLight, this.index(lx, ly, lz));
  }

  getStateLocal(lx, ly, lz) {
    const index = this.index(lx, ly, lz);
    return {
      id: this.blocks[index],
      metadata: this.metadata[index],
    };
  }

  setSkyLightLocal(lx, ly, lz, level) {
    const result = setNibble(this.skyLight, this.index(lx, ly, lz), level);
    if (!result.changed) return false;

    this.nonZeroSkyLightCount += result.nonZeroDelta;
    return true;
  }

  setBlockLightLocal(lx, ly, lz, level) {
    const result = setNibble(this.blockLight, this.index(lx, ly, lz), level);
    if (!result.changed) return false;

    this.nonZeroBlockLightCount += result.nonZeroDelta;
    return true;
  }

  setLocal(lx, ly, lz, id, metadata = DEFAULT_BLOCK_METADATA) {
    const index = this.index(lx, ly, lz);
    const previous = this.blocks[index];
    const nextMetadata = id === AIR_BLOCK_ID ? DEFAULT_BLOCK_METADATA : normalizeBlockMetadata(metadata);
    const previousMetadata = this.metadata[index];
    if (previous === id && previousMetadata === nextMetadata) return false;

    const previousNonAirCount = this.nonAirCount;
    if (previous === AIR_BLOCK_ID && id !== AIR_BLOCK_ID) this.nonAirCount += 1;
    if (previous !== AIR_BLOCK_ID && id === AIR_BLOCK_ID) this.nonAirCount -= 1;

    this.blocks[index] = id;
    this.metadata[index] = nextMetadata;
    if (sectionRenderableBoundaryChanged(previousNonAirCount, this.nonAirCount)) {
      this.owner?.markRenderableSectionCacheDirty?.("section-block-data");
    }
    return true;
  }

  clearBlockLightSources() {
    this.blockLightSources.clear();
  }

  setBlockLightSourceIndex(index, enabled) {
    if (enabled) this.blockLightSources.add(index);
    else this.blockLightSources.delete(index);
  }

  setBlockLightSourceLocal(lx, ly, lz, enabled) {
    this.setBlockLightSourceIndex(this.index(lx, ly, lz), enabled);
  }

  rebuildBlockLightSources(isLightSourceBlock) {
    this.blockLightSources.clear();
    for (let index = 0; index < this.blocks.length; index += 1) {
      if (isLightSourceBlock(this.blocks[index])) this.blockLightSources.add(index);
    }
    return this.blockLightSources.size;
  }

  get blockLightSourceCount() {
    return this.blockLightSources.size;
  }

  forEachBlockLightSource(callback) {
    for (const index of this.blockLightSources) {
      const lx = index % CHUNK_SIZE;
      const lz = Math.floor(index / CHUNK_SIZE) % CHUNK_SIZE;
      const ly = Math.floor(index / (CHUNK_SIZE * CHUNK_SIZE));
      callback(lx, ly, lz, this.blocks[index], index);
    }
  }

  replaceData({
    blocks = null,
    metadata = null,
    skyLight = null,
    blockLight = null,
    blockDataReplaced = blocks !== null,
  } = {}) {
    const previousNonAirCount = this.nonAirCount;
    if (blocks) this.blocks.set(blocks.slice(0, SECTION_VOLUME));
    if (metadata) this.metadata.set(normalizeMetadataArray(metadata, this.blocks));
    if (skyLight) this.skyLight.set(skyLight.slice(0, LIGHT_ARRAY_BYTES));
    if (blockLight) this.blockLight.set(blockLight.slice(0, LIGHT_ARRAY_BYTES));

    this.nonAirCount = countNonZeroBytes(this.blocks);
    this.nonZeroSkyLightCount = countNonZeroNibbles(this.skyLight);
    this.nonZeroBlockLightCount = countNonZeroNibbles(this.blockLight);
    this.blockLightSources.clear();
    if (blockDataReplaced) {
      this.owner?.markRenderableSectionCacheDirty?.("section-data");
    }
  }

  get hasLightData() {
    return this.nonZeroSkyLightCount > 0 || this.nonZeroBlockLightCount > 0;
  }

  clearSkyLight() {
    if (this.nonZeroSkyLightCount === 0) return false;

    this.skyLight.fill(0);
    this.nonZeroSkyLightCount = 0;
    return true;
  }

  clearBlockLight() {
    if (this.nonZeroBlockLightCount === 0) return false;

    this.blockLight.fill(0);
    this.nonZeroBlockLightCount = 0;
    return true;
  }

  clearLight() {
    const skyChanged = this.clearSkyLight();
    const blockChanged = this.clearBlockLight();
    return skyChanged || blockChanged;
  }

  get renderDirty() {
    return (this.dirtyFlags & SectionDirtyFlag.RENDER) !== 0;
  }

  get lightDirty() {
    return (this.dirtyFlags & SectionDirtyFlag.LIGHT) !== 0;
  }

  get saveDirty() {
    return (this.dirtyFlags & SectionDirtyFlag.SAVE) !== 0;
  }

  get simulationDirty() {
    return (this.dirtyFlags & SectionDirtyFlag.SIMULATION) !== 0;
  }

  markDirty(flags, reason = SectionDirtyReason.UNKNOWN) {
    const previousFlags = this.dirtyFlags;
    const previousReasons = this.dirtyReasons;
    if ((flags & SectionDirtyFlag.SAVE) !== 0) this.bumpSaveVersion();
    this.dirtyFlags |= flags;
    this.addDirtyReason(flags, reason);
    return previousFlags !== this.dirtyFlags || previousReasons !== this.dirtyReasons;
  }

  clearDirty(flags) {
    this.dirtyFlags &= ~flags;
    if ((flags & SectionDirtyFlag.RENDER) !== 0) this.dirtyReasonFlags.render = 0;
    if ((flags & SectionDirtyFlag.LIGHT) !== 0) this.dirtyReasonFlags.light = 0;
    if ((flags & SectionDirtyFlag.SAVE) !== 0) this.dirtyReasonFlags.save = 0;
    if ((flags & SectionDirtyFlag.SIMULATION) !== 0) this.dirtyReasonFlags.simulation = 0;
    this.syncDirtyReasons();
  }

  addDirtyReason(flags, reason = SectionDirtyReason.UNKNOWN) {
    if (!reason) return;
    if ((flags & SectionDirtyFlag.RENDER) !== 0) this.dirtyReasonFlags.render |= reason;
    if ((flags & SectionDirtyFlag.LIGHT) !== 0) this.dirtyReasonFlags.light |= reason;
    if ((flags & SectionDirtyFlag.SAVE) !== 0) this.dirtyReasonFlags.save |= reason;
    if ((flags & SectionDirtyFlag.SIMULATION) !== 0) this.dirtyReasonFlags.simulation |= reason;
    this.syncDirtyReasons();
  }

  syncDirtyReasons() {
    let reasons = 0;
    if (this.renderDirty) reasons |= this.dirtyReasonFlags.render;
    if (this.lightDirty) reasons |= this.dirtyReasonFlags.light;
    if (this.saveDirty) reasons |= this.dirtyReasonFlags.save;
    if (this.simulationDirty) reasons |= this.dirtyReasonFlags.simulation;
    this.dirtyReasons = reasons;
  }

  bumpRenderVersion() {
    this.renderVersion += 1;
  }

  bumpGeometryVersion() {
    this.geometryVersion += 1;
  }

  bumpSaveVersion() {
    this.saveVersion += 1;
  }
}

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx;
    this.cz = cz;
    this.sections = new Array(CHUNK_SECTION_COUNT).fill(null);
    this.sparseSectionDirtyFlags = new Uint16Array(CHUNK_SECTION_COUNT);
    this.sparseSectionDirtyReasons = new Uint16Array(CHUNK_SECTION_COUNT);
    this.biomes = new Uint8Array(COLUMN_COUNT);
    this.biomes.fill(DEFAULT_BIOME_ID);
    this.blockEntities = new Map();
    this.dirtyFlags = SectionDirtyFlag.RENDER;
    this.renderState = null;
    this.renderableSectionMask = 0;
    this.renderableMinSectionY = -1;
    this.renderableMaxSectionY = -1;
    this.renderableSectionCount = 0;
    this.renderableAllocatedSectionCount = 0;
    this.renderableEmptySectionCount = 0;
    this.renderableSectionCacheVersion = 0;
    this.renderableSectionCacheDirty = false;
    this.renderableSectionCacheDirtyReason = "none";
    this.renderableSectionCacheLastRefreshReason = "none";
    this.activityClass = "inactive";
    this.activityLoadingScope = "outside";
    this.activityClassFrame = -1;
    this.activityClassVersion = 0;
    this.activityClassSource = "none";
    this.lifecycleState = ChunkLifecycleState.REQUESTED;
    this.lifecycleStateBeforeUnload = null;
    this.meshVersion = 0;
    this.provisionalMeshSectionMask = 0;
    this.meshQueued = false;
    this.drawableTransitionFrame = -1;
    this.postTerrainStats = null;
    this.generationArtifacts = null;
    this.generationDecorationCandidates = null;
    this.generationStructureCandidates = null;
    this.sectionAllocationStats = {
      allocations: 0,
      prunes: 0,
      skippedEmptyPayloads: 0,
    };
    this.editRenderLatency = createEditRenderLatencyStats();
  }

  get dirty() {
    return this.hasDirtySections(SectionDirtyFlag.RENDER) ||
      (this.dirtyFlags & SectionDirtyFlag.RENDER) !== 0;
  }

  set dirty(value) {
    if (value) {
      this.markDirty(SectionDirtyFlag.RENDER);
    } else {
      this.clearDirty(SectionDirtyFlag.RENDER);
      this.clearDirtySections(SectionDirtyFlag.RENDER);
    }
  }

  get allocatedSectionCount() {
    return this.sections.reduce((count, section) => count + (section ? 1 : 0), 0);
  }

  get emptyAllocatedSectionCount() {
    return this.sections.reduce((count, section) => (
      count + (section && section.nonAirCount === 0 ? 1 : 0)
    ), 0);
  }

  getRenderableSectionCache() {
    this.refreshRenderableSectionCache();
    return {
      mask: this.renderableSectionMask,
      minSectionY: this.renderableMinSectionY,
      maxSectionY: this.renderableMaxSectionY,
      count: this.renderableSectionCount,
      allocatedSections: this.renderableAllocatedSectionCount,
      emptySections: this.renderableEmptySectionCount,
      version: this.renderableSectionCacheVersion,
      dirty: this.renderableSectionCacheDirty,
      dirtyReason: this.renderableSectionCacheDirtyReason,
      lastRefreshReason: this.renderableSectionCacheLastRefreshReason,
    };
  }

  refreshRenderableSectionCache() {
    if (!this.renderableSectionCacheDirty) return false;

    const refreshReason = this.renderableSectionCacheDirtyReason;
    let mask = 0;
    let minSectionY = -1;
    let maxSectionY = -1;
    let count = 0;
    let allocatedSections = 0;
    let emptySections = 0;
    this.forEachAllocatedSection((section, sy) => {
      allocatedSections += 1;
      if (!isSectionRenderableForVisibility(section)) {
        emptySections += 1;
        return;
      }
      mask |= sectionMask(sy);
      if (minSectionY < 0) minSectionY = sy;
      maxSectionY = sy;
      count += 1;
    });

    const changed = mask !== this.renderableSectionMask ||
      minSectionY !== this.renderableMinSectionY ||
      maxSectionY !== this.renderableMaxSectionY ||
      count !== this.renderableSectionCount ||
      allocatedSections !== this.renderableAllocatedSectionCount ||
      emptySections !== this.renderableEmptySectionCount;
    this.renderableSectionMask = mask;
    this.renderableMinSectionY = minSectionY;
    this.renderableMaxSectionY = maxSectionY;
    this.renderableSectionCount = count;
    this.renderableAllocatedSectionCount = allocatedSections;
    this.renderableEmptySectionCount = emptySections;
    this.renderableSectionCacheDirty = false;
    this.renderableSectionCacheDirtyReason = "none";
    this.renderableSectionCacheLastRefreshReason = refreshReason;
    if (changed) this.renderableSectionCacheVersion += 1;
    return changed;
  }

  markRenderableSectionCacheDirty(reason = "unknown") {
    this.renderableSectionCacheDirty = true;
    this.renderableSectionCacheDirtyReason = normalizeRenderableSectionCacheReason(reason);
  }

  hasRenderableSections() {
    return this.getRenderableSectionCache().count > 0;
  }

  forEachRenderableSectionY(callback) {
    if (typeof callback !== "function") return 0;

    this.refreshRenderableSectionCache();
    let remainingMask = this.renderableSectionMask;
    let visited = 0;
    while (remainingMask !== 0) {
      const mask = remainingMask & -remainingMask;
      remainingMask &= ~mask;
      const sy = 31 - Math.clz32(mask);
      if (sy < this.renderableMinSectionY || sy > this.renderableMaxSectionY) continue;
      visited += 1;
      if (callback(sy, this.sections[sy] || null) === false) break;
    }
    return visited;
  }

  getRenderableSectionBounds() {
    this.refreshRenderableSectionCache();
    return {
      minSectionY: this.renderableMinSectionY,
      maxSectionY: this.renderableMaxSectionY,
      count: this.renderableSectionCount,
    };
  }

  setActivityClassHint(activityClass = "inactive", {
    loadingScope = null,
    frame = -1,
    source = "classifier",
  } = {}) {
    const normalizedClass = normalizeChunkActivityHintClass(activityClass);
    const normalizedScope = normalizeChunkActivityHintScope(loadingScope, normalizedClass);
    const normalizedFrame = normalizeChunkActivityHintFrame(frame);
    const normalizedSource = normalizeChunkActivityHintSource(source);
    const scopeChanged = normalizedClass !== this.activityClass ||
      normalizedScope !== this.activityLoadingScope;
    const changed = scopeChanged ||
      normalizedFrame !== this.activityClassFrame ||
      normalizedSource !== this.activityClassSource;
    this.activityClass = normalizedClass;
    this.activityLoadingScope = normalizedScope;
    this.activityClassFrame = normalizedFrame;
    this.activityClassSource = normalizedSource;
    if (scopeChanged) this.activityClassVersion += 1;
    return changed;
  }

  getActivityClassHint() {
    return {
      activityClass: this.activityClass,
      loadingScope: this.activityLoadingScope,
      frame: this.activityClassFrame,
      version: this.activityClassVersion,
      source: this.activityClassSource,
    };
  }

  get lightDirty() {
    return this.hasDirtySections(SectionDirtyFlag.LIGHT) ||
      (this.dirtyFlags & SectionDirtyFlag.LIGHT) !== 0;
  }

  get hasLightDirtySections() {
    return this.hasDirtySections(SectionDirtyFlag.LIGHT);
  }

  get saveDirty() {
    return this.hasDirtySections(SectionDirtyFlag.SAVE) ||
      (this.dirtyFlags & SectionDirtyFlag.SAVE) !== 0;
  }

  get simulationDirty() {
    return this.hasDirtySections(SectionDirtyFlag.SIMULATION) ||
      (this.dirtyFlags & SectionDirtyFlag.SIMULATION) !== 0;
  }

  getSection(sy) {
    return this.sections[sy] || null;
  }

  columnIndex(lx, lz) {
    return lz * CHUNK_SIZE + lx;
  }

  getBiomeLocal(lx, lz) {
    if (!isLocalColumnInBounds(lx, lz)) return DEFAULT_BIOME_ID;

    return this.biomes[this.columnIndex(lx, lz)];
  }

  setBiomeLocal(lx, lz, id) {
    if (!isLocalColumnInBounds(lx, lz)) return false;

    const index = this.columnIndex(lx, lz);
    const normalized = normalizeBiomeId(id);
    if (this.biomes[index] === normalized) return false;

    this.biomes[index] = normalized;
    return true;
  }

  getBlockEntityLocal(lx, y, lz) {
    if (!isLocalBlockInBounds(lx, y, lz)) return null;

    return this.blockEntities.get(blockEntityKey(lx, y, lz)) || null;
  }

  setBlockEntityLocal(lx, y, lz, entity, dirtyFlags = SectionDirtyFlag.SAVE | SectionDirtyFlag.SIMULATION) {
    if (!isLocalBlockInBounds(lx, y, lz)) return false;

    this.blockEntities.set(blockEntityKey(lx, y, lz), entity);
    if (dirtyFlags) {
      this.markSectionDirtyAt(y, dirtyFlags, SectionDirtyReason.SAVE | SectionDirtyReason.SIMULATION);
    }
    return true;
  }

  removeBlockEntityLocal(lx, y, lz, dirtyFlags = SectionDirtyFlag.SAVE | SectionDirtyFlag.SIMULATION) {
    if (!isLocalBlockInBounds(lx, y, lz)) return null;

    const key = blockEntityKey(lx, y, lz);
    const entity = this.blockEntities.get(key) || null;
    if (!entity) return null;

    this.blockEntities.delete(key);
    if (dirtyFlags) {
      this.markSectionDirtyAt(y, dirtyFlags, SectionDirtyReason.SAVE | SectionDirtyReason.SIMULATION);
    }
    return entity;
  }

  forEachBlockEntity(callback) {
    for (const [key, entity] of this.blockEntities) {
      const { lx, y, lz } = parseBlockEntityKey(key);
      callback(entity, lx, y, lz);
    }
  }

  ensureSection(sy) {
    let section = this.sections[sy];
    if (!section) {
      section = this.createSection(sy);
      this.sections[sy] = section;
      this.markRenderableSectionCacheDirty("section-allocate");
      const sparseFlags = this.sparseSectionDirtyFlags[sy];
      if (sparseFlags) {
        section.markDirty(sparseFlags, this.sparseSectionDirtyReasons[sy] || SectionDirtyReason.UNKNOWN);
        this.sparseSectionDirtyFlags[sy] = 0;
        this.sparseSectionDirtyReasons[sy] = 0;
      }
      this.markDirty(SectionDirtyFlag.RENDER);
    }
    return section;
  }

  createSection(sy) {
    this.sectionAllocationStats.allocations += 1;
    return new ChunkSection(sy, this);
  }

  getSectionAllocationStats() {
    return {
      allocations: this.sectionAllocationStats.allocations,
      prunes: this.sectionAllocationStats.prunes,
      skippedEmptyPayloads: this.sectionAllocationStats.skippedEmptyPayloads,
    };
  }

  getLocal(lx, y, lz) {
    if (!isLocalBlockInBounds(lx, y, lz)) return AIR_BLOCK_ID;

    const sy = sectionIndexForY(y);
    const section = this.sections[sy];
    if (!section) return AIR_BLOCK_ID;

    return section.getLocal(lx, sectionLocalY(y), lz);
  }

  getMetadataLocal(lx, y, lz) {
    if (!isLocalBlockInBounds(lx, y, lz)) return DEFAULT_BLOCK_METADATA;

    const sy = sectionIndexForY(y);
    const section = this.sections[sy];
    if (!section) return DEFAULT_BLOCK_METADATA;

    return section.getMetadataLocal(lx, sectionLocalY(y), lz);
  }

  getStateLocal(lx, y, lz) {
    if (!isLocalBlockInBounds(lx, y, lz)) {
      return { id: AIR_BLOCK_ID, metadata: DEFAULT_BLOCK_METADATA };
    }

    const sy = sectionIndexForY(y);
    const section = this.sections[sy];
    if (!section) {
      return { id: AIR_BLOCK_ID, metadata: DEFAULT_BLOCK_METADATA };
    }

    return section.getStateLocal(lx, sectionLocalY(y), lz);
  }

  getSkyLightLocal(lx, y, lz) {
    if (!isLocalBlockInBounds(lx, y, lz)) return MIN_LIGHT_LEVEL;

    const sy = sectionIndexForY(y);
    const section = this.sections[sy];
    if (!section) return MIN_LIGHT_LEVEL;

    return section.getSkyLightLocal(lx, sectionLocalY(y), lz);
  }

  getBlockLightLocal(lx, y, lz) {
    if (!isLocalBlockInBounds(lx, y, lz)) return MIN_LIGHT_LEVEL;

    const sy = sectionIndexForY(y);
    const section = this.sections[sy];
    if (!section) return MIN_LIGHT_LEVEL;

    return section.getBlockLightLocal(lx, sectionLocalY(y), lz);
  }

  setLocal(lx, y, lz, id, metadata = DEFAULT_BLOCK_METADATA, dirtyFlags = SectionDirtyFlag.ALL, dirtyReason = SectionDirtyReason.BLOCK_EDIT) {
    if (!isLocalBlockInBounds(lx, y, lz)) return false;

    const sy = sectionIndexForY(y);
    let section = this.sections[sy];

    if (!section && id === AIR_BLOCK_ID) return false;
    section = section || this.ensureSection(sy);
    const previousNonAirCount = section.nonAirCount;

    if (!section.setLocal(lx, sectionLocalY(y), lz, id, metadata)) return false;

    if (sectionRenderableBoundaryChanged(previousNonAirCount, section.nonAirCount)) {
      this.markRenderableSectionCacheDirty(renderableSectionCacheReasonForDirtyReason(
        dirtyReason,
        "block-data",
      ));
    }
    section.bumpGeometryVersion();
    if ((dirtyFlags & SectionDirtyFlag.RENDER) !== 0) section.bumpRenderVersion();
    const sectionDirtyChanged = section.markDirty(dirtyFlags, dirtyReason);
    this.markDirty(dirtyFlags, { bumpRenderVersion: sectionDirtyChanged });

    this.pruneEmptySection(sy);

    return true;
  }

  setSkyLightLocal(lx, y, lz, level, dirtyFlags = SectionDirtyFlag.SAVE) {
    return this.setLightLocal("sky", lx, y, lz, level, dirtyFlags);
  }

  setBlockLightLocal(lx, y, lz, level, dirtyFlags = SectionDirtyFlag.SAVE) {
    return this.setLightLocal("block", lx, y, lz, level, dirtyFlags);
  }

  setLightLocal(type, lx, y, lz, level, dirtyFlags = SectionDirtyFlag.SAVE) {
    if (!isLocalBlockInBounds(lx, y, lz)) return false;

    const sy = sectionIndexForY(y);
    const normalizedLevel = normalizeLightLevel(level);
    let section = this.sections[sy];

    if (!section && normalizedLevel === MIN_LIGHT_LEVEL) return false;
    section = section || this.ensureSection(sy);

    const changed = type === "sky"
      ? section.setSkyLightLocal(lx, sectionLocalY(y), lz, normalizedLevel)
      : section.setBlockLightLocal(lx, sectionLocalY(y), lz, normalizedLevel);
    if (!changed) return false;

    if ((dirtyFlags & SectionDirtyFlag.RENDER) !== 0) section.bumpRenderVersion();
    const sectionDirtyChanged = section.markDirty(dirtyFlags, SectionDirtyReason.LIGHT);
    this.markDirty(dirtyFlags, { bumpRenderVersion: sectionDirtyChanged });
    if ((dirtyFlags & SectionDirtyFlag.SAVE) === 0) this.pruneEmptySection(sy);
    return true;
  }

  clearSkyLight(dirtyFlags = SectionDirtyFlag.SAVE) {
    return this.clearLight("sky", dirtyFlags);
  }

  clearBlockLight(dirtyFlags = SectionDirtyFlag.SAVE) {
    return this.clearLight("block", dirtyFlags);
  }

  clearLight(type = "all", dirtyFlags = SectionDirtyFlag.SAVE) {
    let changed = false;

    for (let sy = 0; sy < this.sections.length; sy += 1) {
      const section = this.sections[sy];
      if (!section) continue;

      const sectionChanged = type === "sky"
        ? section.clearSkyLight()
        : type === "block"
          ? section.clearBlockLight()
          : section.clearLight();
      if (!sectionChanged) continue;

      if ((dirtyFlags & SectionDirtyFlag.RENDER) !== 0) section.bumpRenderVersion();
      section.markDirty(dirtyFlags, SectionDirtyReason.LIGHT);
      changed = true;
      if ((dirtyFlags & SectionDirtyFlag.SAVE) === 0) this.pruneEmptySection(sy);
    }

    if (changed) this.markDirty(dirtyFlags);
    return changed;
  }

  markSectionDirtyAt(y, flags = SectionDirtyFlag.RENDER, reason = SectionDirtyReason.UNKNOWN) {
    if (y < 0 || y >= WORLD_HEIGHT) return;

    const section = this.sections[sectionIndexForY(y)];
    if (!section) return;
    if ((flags & SectionDirtyFlag.RENDER) !== 0) section.bumpRenderVersion();
    const sectionDirtyChanged = section.markDirty(flags, reason);
    this.markDirty(flags, { bumpRenderVersion: sectionDirtyChanged });
  }

  markSectionDirty(sy, flags = SectionDirtyFlag.RENDER, reason = SectionDirtyReason.UNKNOWN) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return;

    const section = this.sections[sy];
    if (!section) return;
    if ((flags & SectionDirtyFlag.RENDER) !== 0) section.bumpRenderVersion();
    const sectionDirtyChanged = section.markDirty(flags, reason);
    this.markDirty(flags, { bumpRenderVersion: sectionDirtyChanged });
  }

  markDirty(flags, { bumpRenderVersion = true } = {}) {
    if ((flags & SectionDirtyFlag.RENDER) !== 0 && bumpRenderVersion) this.meshVersion += 1;
    this.dirtyFlags |= flags;
  }

  clearDirty(flags) {
    this.dirtyFlags &= ~flags;
  }

  setLifecycleState(state) {
    if (!isChunkLifecycleState(state)) return false;
    if (this.lifecycleState === state) return false;

    this.lifecycleState = state;
    return true;
  }

  hasDirtySections(flags) {
    for (let sy = 0; sy < this.sections.length; sy += 1) {
      const section = this.sections[sy];
      if (section && (section.dirtyFlags & flags) !== 0) return true;
      if ((this.sparseSectionDirtyFlags[sy] & flags) !== 0) return true;
    }

    return false;
  }

  isSectionDirty(sy, flags) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;
    const section = this.sections[sy];
    return Boolean(
      (section && (section.dirtyFlags & flags) !== 0) ||
      ((this.sparseSectionDirtyFlags[sy] & flags) !== 0)
    );
  }

  clearDirtySections(flags) {
    for (let sy = 0; sy < this.sections.length; sy += 1) {
      const section = this.sections[sy];
      if (section) section.clearDirty(flags);
      this.sparseSectionDirtyFlags[sy] &= ~flags;
      if (this.sparseSectionDirtyFlags[sy] === 0) this.sparseSectionDirtyReasons[sy] = 0;
    }
  }

  clearSectionDirty(sy, flags) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return;
    const section = this.sections[sy];
    if (section) section.clearDirty(flags);
    this.sparseSectionDirtyFlags[sy] &= ~flags;
    if (this.sparseSectionDirtyFlags[sy] === 0) this.sparseSectionDirtyReasons[sy] = 0;
  }

  getDirtySectionYs(flags) {
    const sectionYs = [];
    for (let sy = 0; sy < this.sections.length; sy += 1) {
      const section = this.sections[sy];
      if (
        (section && (section.dirtyFlags & flags) !== 0) ||
        (this.sparseSectionDirtyFlags[sy] & flags) !== 0
      ) {
        sectionYs.push(sy);
      }
    }
    return sectionYs;
  }

  getDirtySectionYsByReason(flags, reasonMask) {
    const sectionYs = [];
    for (let sy = 0; sy < this.sections.length; sy += 1) {
      const section = this.sections[sy];
      let dirty = false;
      let reasons = 0;
      if (section && (section.dirtyFlags & flags) !== 0) {
        dirty = true;
        if ((flags & SectionDirtyFlag.RENDER) !== 0) reasons |= section.dirtyReasonFlags.render;
        if ((flags & SectionDirtyFlag.LIGHT) !== 0) reasons |= section.dirtyReasonFlags.light;
        if ((flags & SectionDirtyFlag.SAVE) !== 0) reasons |= section.dirtyReasonFlags.save;
        if ((flags & SectionDirtyFlag.SIMULATION) !== 0) reasons |= section.dirtyReasonFlags.simulation;
      }
      if ((this.sparseSectionDirtyFlags[sy] & flags) !== 0) {
        dirty = true;
        reasons |= this.sparseSectionDirtyReasons[sy];
      }
      if (dirty && (reasons & reasonMask) !== 0) sectionYs.push(sy);
    }
    return sectionYs;
  }

  getDirtySectionStats() {
    const byFlag = {
      render: 0,
      light: 0,
      save: 0,
      simulation: 0,
    };
    const reasons = Object.fromEntries(SECTION_DIRTY_REASON_LABELS.map(([, label]) => [label, 0]));

    for (const section of this.sections) {
      if (!section) continue;
      if (section.renderDirty) byFlag.render += 1;
      if (section.lightDirty) byFlag.light += 1;
      if (section.saveDirty) byFlag.save += 1;
      if (section.simulationDirty) byFlag.simulation += 1;

      for (const [reason, label] of SECTION_DIRTY_REASON_LABELS) {
        if ((section.dirtyReasons & reason) !== 0) reasons[label] += 1;
      }
    }
    for (let sy = 0; sy < this.sparseSectionDirtyFlags.length; sy += 1) {
      const flags = this.sparseSectionDirtyFlags[sy];
      if (!flags || this.sections[sy]) continue;
      if ((flags & SectionDirtyFlag.RENDER) !== 0) byFlag.render += 1;
      if ((flags & SectionDirtyFlag.LIGHT) !== 0) byFlag.light += 1;
      if ((flags & SectionDirtyFlag.SAVE) !== 0) byFlag.save += 1;
      if ((flags & SectionDirtyFlag.SIMULATION) !== 0) byFlag.simulation += 1;
      const dirtyReasons = this.sparseSectionDirtyReasons[sy];
      for (const [reason, label] of SECTION_DIRTY_REASON_LABELS) {
        if ((dirtyReasons & reason) !== 0) reasons[label] += 1;
      }
    }

    return { byFlag, reasons };
  }

  forEachAllocatedSection(callback) {
    for (let sy = 0; sy < this.sections.length; sy += 1) {
      const section = this.sections[sy];
      if (section) callback(section, sy);
    }
  }

  replaceSectionData(sy, data, dirtyFlags = 0, dirtyReason = SectionDirtyReason.LOAD) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;

    const hasBlockData = Array.isArray(data?.blocks) || ArrayBuffer.isView(data?.blocks);
    const hasMetadata = Array.isArray(data?.metadata) || ArrayBuffer.isView(data?.metadata);
    const hasSkyLight = Array.isArray(data?.skyLight) || ArrayBuffer.isView(data?.skyLight);
    const hasBlockLight = Array.isArray(data?.blockLight) || ArrayBuffer.isView(data?.blockLight);

    if (!hasBlockData && !hasMetadata && !hasSkyLight && !hasBlockLight) return false;

    if (!this.sections[sy] && !sectionDataHasPayload({ blocks: data.blocks, metadata: data.metadata, skyLight: data.skyLight, blockLight: data.blockLight })) {
      this.sectionAllocationStats.skippedEmptyPayloads += 1;
      return false;
    }

    let section = this.sections[sy];
    if (!section) {
      section = this.createSection(sy);
      this.sections[sy] = section;
      this.markRenderableSectionCacheDirty("section-allocate");
    }
    const previousNonAirCount = section.nonAirCount;

    section.replaceData({
      blocks: hasBlockData ? Uint8Array.from(data.blocks) : section.blocks,
      metadata: hasMetadata ? Uint8Array.from(data.metadata) : section.metadata,
      skyLight: hasSkyLight ? Uint8Array.from(data.skyLight) : section.skyLight,
      blockLight: hasBlockLight ? Uint8Array.from(data.blockLight) : section.blockLight,
      blockDataReplaced: hasBlockData,
    });
    if (hasBlockData || hasMetadata) section.bumpGeometryVersion();
    if (hasBlockData) {
      this.markRenderableSectionCacheDirty(renderableSectionCacheReasonForDirtyReason(
        dirtyReason,
        "section-data",
      ));
    }

    if (dirtyFlags) {
      if ((dirtyFlags & SectionDirtyFlag.RENDER) !== 0) section.bumpRenderVersion();
      const sectionDirtyChanged = section.markDirty(dirtyFlags, dirtyReason);
      this.markDirty(dirtyFlags, { bumpRenderVersion: sectionDirtyChanged });
    }

    this.pruneEmptySection(sy);
    return true;
  }

  pruneEmptySection(sy) {
    const section = this.sections[sy];
    if (!section || section.nonAirCount > 0 || section.hasLightData) return;

    if (this.renderState?.sections?.[sy]) {
      this.markSparseSectionDirty(sy, SectionDirtyFlag.RENDER, SectionDirtyReason.EMPTY_PRUNE);
    }
    this.sections[sy] = null;
    this.markRenderableSectionCacheDirty("section-prune");
    this.sectionAllocationStats.prunes += 1;
    this.markDirty(SectionDirtyFlag.RENDER);
  }

  clearSectionData(sy, dirtyFlags = SectionDirtyFlag.RENDER, dirtyReason = SectionDirtyReason.EMPTY_PRUNE) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;
    const section = this.sections[sy];
    if (!section) return false;

    section.bumpGeometryVersion();
    if ((dirtyFlags & SectionDirtyFlag.RENDER) !== 0) section.bumpRenderVersion();
    if (dirtyFlags) section.markDirty(dirtyFlags, dirtyReason);
    const shouldClearRenderState = (dirtyFlags & SectionDirtyFlag.RENDER) !== 0 &&
      Boolean(this.renderState?.sections?.[sy]);
    this.sections[sy] = null;
    this.markRenderableSectionCacheDirty(renderableSectionCacheReasonForDirtyReason(
      dirtyReason,
      "section-clear",
    ));
    if (shouldClearRenderState) this.markSparseSectionDirty(sy, SectionDirtyFlag.RENDER, dirtyReason);
    this.sectionAllocationStats.prunes += 1;
    if (dirtyFlags) this.markDirty(dirtyFlags);
    return true;
  }

  markSparseSectionDirty(sy, flags = SectionDirtyFlag.RENDER, reason = SectionDirtyReason.UNKNOWN) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT || !flags) return false;
    const previousFlags = this.sparseSectionDirtyFlags[sy];
    const previousReasons = this.sparseSectionDirtyReasons[sy];
    this.sparseSectionDirtyFlags[sy] |= flags;
    this.sparseSectionDirtyReasons[sy] |= reason || SectionDirtyReason.UNKNOWN;
    return previousFlags !== this.sparseSectionDirtyFlags[sy] ||
      previousReasons !== this.sparseSectionDirtyReasons[sy];
  }

  markProvisionalMeshSections(sectionYs) {
    const mask = sectionYsMask(sectionYs);
    if (mask === 0) return false;
    const previous = this.provisionalMeshSectionMask;
    this.provisionalMeshSectionMask |= mask;
    return previous !== this.provisionalMeshSectionMask;
  }

  clearProvisionalMeshSections(sectionYs) {
    const mask = sectionYsMask(sectionYs);
    if (mask === 0) return false;
    const previous = this.provisionalMeshSectionMask;
    this.provisionalMeshSectionMask &= ~mask;
    return previous !== this.provisionalMeshSectionMask;
  }

  markProvisionalMeshSectionsDirty(reason = SectionDirtyReason.LIGHT) {
    const mask = this.provisionalMeshSectionMask;
    if (mask === 0) return false;
    let changed = false;
    for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
      if ((mask & sectionMask(sy)) === 0) continue;
      this.markSectionDirty(sy, SectionDirtyFlag.RENDER, reason);
      changed = true;
    }
    this.provisionalMeshSectionMask = 0;
    return changed;
  }

  recordEditRenderLatency(sy, { timeMs = 0, frame = 0 } = {}) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;
    const stats = this.editRenderLatency;
    const mask = sectionMask(sy);
    if (stats.pendingSectionMask === 0) {
      stats.editTimeMs = normalizeLatencyTime(timeMs);
      stats.editFrame = normalizeLatencyFrame(frame);
      stats.lightReadyTimeMs = null;
      stats.lightReadyFrame = null;
      stats.meshQueuedTimeMs = null;
      stats.meshQueuedFrame = null;
      stats.meshUploadedTimeMs = null;
      stats.meshUploadedFrame = null;
    }
    stats.pendingSectionMask |= mask;
    stats.pending = stats.pendingSectionMask !== 0 ? 1 : 0;
    stats.editCount += 1;
    stats.lastEditTimeMs = normalizeLatencyTime(timeMs);
    stats.lastEditFrame = normalizeLatencyFrame(frame);
    return true;
  }

  recordEditRenderLightReady({ timeMs = 0, frame = 0 } = {}) {
    const stats = this.editRenderLatency;
    if (stats.pendingSectionMask === 0 || stats.lightReadyTimeMs != null) return false;
    stats.lightReadyTimeMs = normalizeLatencyTime(timeMs);
    stats.lightReadyFrame = normalizeLatencyFrame(frame);
    stats.lightReadyCount += 1;
    return true;
  }

  recordEditRenderMeshQueued(sectionYs, { timeMs = 0, frame = 0 } = {}) {
    const stats = this.editRenderLatency;
    if (stats.pendingSectionMask === 0 || stats.meshQueuedTimeMs != null) return false;
    if ((stats.pendingSectionMask & sectionYsMask(sectionYs)) === 0) return false;
    stats.meshQueuedTimeMs = normalizeLatencyTime(timeMs);
    stats.meshQueuedFrame = normalizeLatencyFrame(frame);
    stats.meshQueuedCount += 1;
    return true;
  }

  recordEditRenderMeshUploaded(sectionYs, { timeMs = 0, frame = 0 } = {}) {
    const stats = this.editRenderLatency;
    if (stats.pendingSectionMask === 0) return false;
    const mask = sectionYsMask(sectionYs);
    if ((stats.pendingSectionMask & mask) === 0) return false;

    stats.pendingSectionMask &= ~mask;
    stats.meshUploadedTimeMs = normalizeLatencyTime(timeMs);
    stats.meshUploadedFrame = normalizeLatencyFrame(frame);
    stats.meshUploadedCount += 1;
    if (stats.pendingSectionMask === 0) {
      stats.pending = 0;
      stats.completedCount += 1;
      stats.lastTotalLatencyMs = Math.max(0, stats.meshUploadedTimeMs - stats.editTimeMs);
      stats.lastTotalLatencyFrames = Math.max(0, stats.meshUploadedFrame - stats.editFrame);
      stats.maxTotalLatencyMs = Math.max(stats.maxTotalLatencyMs, stats.lastTotalLatencyMs);
      stats.maxTotalLatencyFrames = Math.max(stats.maxTotalLatencyFrames, stats.lastTotalLatencyFrames);
    }
    return true;
  }

  getEditRenderLatencyStats(nowMs = 0) {
    const stats = this.editRenderLatency;
    return {
      editCount: stats.editCount,
      pending: stats.pendingSectionMask !== 0 ? 1 : 0,
      pendingSectionMask: stats.pendingSectionMask,
      lightReadyCount: stats.lightReadyCount,
      meshQueuedCount: stats.meshQueuedCount,
      meshUploadedCount: stats.meshUploadedCount,
      completedCount: stats.completedCount,
      editTimeMs: stats.editTimeMs,
      editFrame: stats.editFrame,
      lastEditTimeMs: stats.lastEditTimeMs,
      lastEditFrame: stats.lastEditFrame,
      lightReadyTimeMs: stats.lightReadyTimeMs,
      lightReadyFrame: stats.lightReadyFrame,
      meshQueuedTimeMs: stats.meshQueuedTimeMs,
      meshQueuedFrame: stats.meshQueuedFrame,
      meshUploadedTimeMs: stats.meshUploadedTimeMs,
      meshUploadedFrame: stats.meshUploadedFrame,
      lastTotalLatencyMs: stats.lastTotalLatencyMs,
      lastTotalLatencyFrames: stats.lastTotalLatencyFrames,
      maxTotalLatencyMs: stats.maxTotalLatencyMs,
      maxTotalLatencyFrames: stats.maxTotalLatencyFrames,
      pendingAgeMs: stats.pendingSectionMask !== 0
        ? Math.max(0, normalizeLatencyTime(nowMs) - stats.editTimeMs)
        : 0,
    };
  }
}

function createEditRenderLatencyStats() {
  return {
    editCount: 0,
    pending: 0,
    pendingSectionMask: 0,
    editTimeMs: 0,
    editFrame: 0,
    lastEditTimeMs: 0,
    lastEditFrame: 0,
    lightReadyTimeMs: null,
    lightReadyFrame: null,
    lightReadyCount: 0,
    meshQueuedTimeMs: null,
    meshQueuedFrame: null,
    meshQueuedCount: 0,
    meshUploadedTimeMs: null,
    meshUploadedFrame: null,
    meshUploadedCount: 0,
    completedCount: 0,
    lastTotalLatencyMs: 0,
    lastTotalLatencyFrames: 0,
    maxTotalLatencyMs: 0,
    maxTotalLatencyFrames: 0,
  };
}

function isSectionRenderableForVisibility(section) {
  return Boolean(section && section.nonAirCount > 0);
}

function sectionRenderableBoundaryChanged(previousNonAirCount, nextNonAirCount) {
  return (previousNonAirCount > 0) !== (nextNonAirCount > 0);
}

function normalizeRenderableSectionCacheReason(reason) {
  const text = String(reason || "").trim();
  return text || "unknown";
}

function renderableSectionCacheReasonForDirtyReason(dirtyReason, fallback) {
  if ((dirtyReason & SectionDirtyReason.GENERATION) !== 0) return "generation";
  if ((dirtyReason & SectionDirtyReason.LOAD) !== 0) return "storage-load";
  if ((dirtyReason & SectionDirtyReason.EMPTY_PRUNE) !== 0) return "section-prune";
  return fallback;
}

function sectionMask(sy) {
  return 1 << sy;
}

function normalizeChunkActivityHintClass(activityClass) {
  switch (activityClass) {
    case "hard":
    case "preload":
    case "retained":
    case "inactive":
      return activityClass;
    default:
      return "inactive";
  }
}

function normalizeChunkActivityHintScope(loadingScope, activityClass) {
  switch (loadingScope) {
    case "hard":
    case "adjacentPreload":
    case "directionalPreload":
    case "retained":
    case "outside":
      return loadingScope;
    default:
      return defaultChunkActivityHintScope(activityClass);
  }
}

function defaultChunkActivityHintScope(activityClass) {
  switch (activityClass) {
    case "hard":
      return "hard";
    case "preload":
      return "adjacentPreload";
    case "retained":
      return "retained";
    default:
      return "outside";
  }
}

function normalizeChunkActivityHintFrame(frame) {
  return Number.isFinite(Number(frame)) ? Math.max(-1, Math.floor(Number(frame))) : -1;
}

function normalizeChunkActivityHintSource(source) {
  const text = String(source || "").trim();
  return text || "classifier";
}

function sectionYsMask(sectionYs) {
  if (!Array.isArray(sectionYs) || sectionYs.length === 0) return ALL_SECTION_MASK;
  let mask = 0;
  for (let index = 0; index < sectionYs.length; index += 1) {
    const sy = sectionYs[index];
    if (Number.isInteger(sy) && sy >= 0 && sy < CHUNK_SECTION_COUNT) mask |= sectionMask(sy);
  }
  return mask || ALL_SECTION_MASK;
}

function normalizeLatencyTime(value) {
  return Math.max(0, Number.isFinite(value) ? Number(value) : 0);
}

function normalizeLatencyFrame(value) {
  return Math.max(0, Math.floor(Number.isFinite(value) ? Number(value) : 0));
}

function sectionDataHasPayload({
  blocks = null,
  metadata = null,
  skyLight = null,
  blockLight = null,
} = {}) {
  return hasNonZeroValue(blocks) ||
    hasNonDefaultMetadata(metadata, blocks) ||
    hasNonZeroNibbleData(skyLight) ||
    hasNonZeroNibbleData(blockLight);
}

function hasNonZeroValue(values) {
  if (!values) return false;

  for (let index = 0; index < values.length; index += 1) {
    if (values[index] !== 0) return true;
  }
  return false;
}

function hasNonDefaultMetadata(metadata, blocks = null) {
  if (!metadata) return false;

  for (let index = 0; index < metadata.length; index += 1) {
    if (metadata[index] === DEFAULT_BLOCK_METADATA) continue;
    if (!blocks || blocks[index] !== AIR_BLOCK_ID) return true;
  }
  return false;
}

function hasNonZeroNibbleData(values) {
  return hasNonZeroValue(values);
}

function isLocalBlockInBounds(lx, y, lz) {
  return (
    isLocalColumnInBounds(lx, lz) &&
    y >= 0 &&
    y < WORLD_HEIGHT
  );
}

function isLocalColumnInBounds(lx, lz) {
  return (
    Number.isInteger(lx) &&
    Number.isInteger(lz) &&
    lx >= 0 &&
    lx < CHUNK_SIZE &&
    lz >= 0 &&
    lz < CHUNK_SIZE
  );
}

function blockEntityKey(lx, y, lz) {
  return `${lx},${y},${lz}`;
}

function parseBlockEntityKey(key) {
  const [lx, y, lz] = key.split(",").map(Number);
  return { lx, y, lz };
}

function sectionIndexForY(y) {
  return Math.floor(y / CHUNK_SECTION_SIZE);
}

function sectionLocalY(y) {
  return y % CHUNK_SECTION_SIZE;
}

function normalizeMetadataArray(metadata, blocks) {
  const normalized = new Uint8Array(SECTION_VOLUME);
  const limit = Math.min(SECTION_VOLUME, metadata.length);
  for (let index = 0; index < limit; index += 1) {
    normalized[index] = blocks[index] === AIR_BLOCK_ID
      ? DEFAULT_BLOCK_METADATA
      : normalizeBlockMetadata(metadata[index]);
  }
  return normalized;
}

export function normalizeBlockMetadata(metadata) {
  if (!Number.isFinite(metadata)) return DEFAULT_BLOCK_METADATA;
  return Math.max(DEFAULT_BLOCK_METADATA, Math.min(MAX_BLOCK_METADATA, metadata | 0));
}

export function normalizeLightLevel(level) {
  if (!Number.isFinite(level)) return MIN_LIGHT_LEVEL;
  return Math.max(MIN_LIGHT_LEVEL, Math.min(MAX_LIGHT_LEVEL, level | 0));
}

function getNibble(array, index) {
  const byte = array[index >> 1];
  const shift = (index & 1) * 4;
  return (byte >> shift) & 0x0f;
}

function setNibble(array, index, level) {
  const normalizedLevel = normalizeLightLevel(level);
  const byteIndex = index >> 1;
  const shift = (index & 1) * 4;
  const mask = 0x0f << shift;
  const previous = (array[byteIndex] >> shift) & 0x0f;
  if (previous === normalizedLevel) {
    return { changed: false, nonZeroDelta: 0 };
  }

  array[byteIndex] = (array[byteIndex] & ~mask) | (normalizedLevel << shift);
  return {
    changed: true,
    nonZeroDelta: (previous === 0 && normalizedLevel !== 0 ? 1 : 0) +
      (previous !== 0 && normalizedLevel === 0 ? -1 : 0),
  };
}

function countNonZeroBytes(array) {
  let count = 0;
  for (let index = 0; index < array.length; index += 1) {
    if (array[index] !== 0) count += 1;
  }
  return count;
}

function countNonZeroNibbles(array) {
  let count = 0;
  for (let index = 0; index < array.length; index += 1) {
    const byte = array[index];
    if ((byte & 0x0f) !== 0) count += 1;
    if ((byte >> 4) !== 0) count += 1;
  }
  return count;
}
