import {
  CHUNK_SECTION_COUNT,
  CHUNK_SECTION_SIZE,
  CHUNK_SIZE,
  DAY_LENGTH_SECONDS,
  ENTITY_SIMULATION_DISTANCE,
  MAX_SCHEDULED_BLOCK_TICKS,
  SEA_LEVEL,
  SCHEDULED_BLOCK_TICKS_PER_SIMULATION_TICK,
  WORLD_HEIGHT,
} from "../core/config.js";
import { chunkPriority as scoreChunkPriority } from "../core/chunkPriority.js";
import {
  ChunkActivityClass,
  canSimulateChunk,
} from "../core/chunkPreload.js";
import { GENERATION_WORKER_SCHEMA_VERSION } from "../core/workerMessages.js";
import {
  BLOCK_LIGHT_EMISSION,
  BLOCK_OPACITY,
  BlockId,
  getBlock,
  isBlockCollidable,
} from "./blocks.js";
import {
  BiomeCategory,
  BiomeId,
  DEFAULT_BIOME_ID,
  areBiomeCategoriesCompatible,
  getBiome,
  getBiomeCategory,
  getBiomeName,
  normalizeBiomeId,
  riverLayerAt,
  selectBiomeLayers,
  selectBiomeId,
} from "./biomes.js";
import {
  createBlockEntity,
  getBlockEntityTypeForBlock,
  interactBlockEntity as runBlockEntityInteract,
  isKnownBlockEntityType,
  loadBlockEntity,
  removeBlockEntity as runBlockEntityRemove,
  saveBlockEntity,
  tickBlockEntity,
} from "./blockEntities.js";
import {
  EntityType,
  HostileMobType,
  createItemEntityContext,
  createEntity,
  damageLivingEntity as runDamageLivingEntity,
  getEntityDrops,
  getHostileMobSpawnHeight,
  getHostileMobSpawnWeight,
  getHostileMobTypes,
  getPassiveMobTypesForBiomeSpawns,
  DROPPED_ITEM_GC_WAIT_TICKS,
  getDroppedItemGcAgeTicks,
  isDroppedItemGarbageCollectible,
  isLivingEntity,
  isKnownEntityType,
  loadEntity,
  raycastEntityAabb,
  renderEntity,
  saveEntity,
  shearChicken as runShearChicken,
  shearPassiveMob as runShearPassiveMob,
  shearSheep as runShearSheep,
  tickEntity,
} from "./entities.js";
import { shouldSpawnHostileMobs } from "./gameRules.js";
import { createItemStack } from "./inventory.js";
import { getAttackDamage } from "./items.js";
import { rollFishingLoot } from "./fishing.js";
import { getBlockStateDrops } from "./mining.js";
import {
  Chunk,
  CHUNK_SECTION_BUFFER_BYTES,
  ChunkLifecycleState,
  DEFAULT_BLOCK_METADATA,
  MAX_LIGHT_LEVEL,
  SectionDirtyFlag,
  SectionDirtyReason,
  isChunkLifecycleAtLeast,
  normalizeBlockMetadata,
} from "./chunk.js";
import { isChunkTerrainDrawable } from "./terrainDrawable.js";
import { fbm2, fbm3, hash2, hash3 } from "./noise.js";
import {
  STRUCTURE_GENERATION_VERSION,
  StructureType,
  createDungeonChestData,
  createDungeonSpawnerData,
  getDungeonBlockState,
  getStructureCandidatesForChunk,
} from "./structures.js";
import {
  createCoarseTerrainDensityArtifact,
  densityBaseBlockKind,
  densityHeightAt,
  deserializeTerrainDensityArtifact,
  serializeTerrainDensityArtifact,
} from "./terrainDensity.js";
import {
  cloneGenerationStageTimings,
  createChunkGenerationArtifacts,
  currentGenerationTimeMs,
  DECORATION_CANDIDATE_STRIDE,
  deserializeChunkGenerationArtifacts,
  finalizeChunkGenerationArtifacts,
  generationArtifactsPayloadBytes,
  packBlockCandidate,
  packDecorationCandidate,
  packStructureCandidate,
  recordGenerationStageTiming,
  serializeChunkGenerationArtifacts,
  setGenerationMaskBit,
  STRUCTURE_CANDIDATE_STRIDE,
} from "./generationArtifacts.js";
import {
  DEFAULT_TERRAIN_QUALITY,
  normalizeTerrainQuality,
  terrainQualitySettings,
  terrainQualityWorldgenSettings,
} from "./terrainQuality.js";
export {
  DEFAULT_TERRAIN_QUALITY,
  normalizeTerrainQuality,
  terrainQualitySettings,
} from "./terrainQuality.js";

const DEFAULT_DIMENSION_ID = "overworld";
const CHUNK_SECTION_RECORD_VERSION = 1;
const SCHEDULED_BLOCK_TICK_VERSION = 1;
export const WORLDGEN_VERSION = 21;
export const WORLDGEN_SAVE_COMPATIBILITY_POLICY = "saved-sections-authoritative-unloaded-current-worldgen";
export const WORLD_TICKS_PER_DAY = 24000;
const SECTION_VOLUME = CHUNK_SIZE * CHUNK_SECTION_SIZE * CHUNK_SIZE;
const LIGHT_ARRAY_BYTES = SECTION_VOLUME / 2;
const BLOCK_EDIT_DIRTY_FLAGS = SectionDirtyFlag.RENDER | SectionDirtyFlag.SAVE | SectionDirtyFlag.SIMULATION;
const LIGHT_QUEUE_BACKGROUND = "background";
const LIGHT_QUEUE_INTERACTIVE = "interactive";
const LIGHT_QUEUE_PHASE_LOCAL = "local";
const LIGHT_QUEUE_PHASE_SECTION = "section";
const LIGHT_WORK_BLOCKED_PRELOAD = "blockedPreload";
const LIGHT_WORK_SKIPPED_INACTIVE = "skipped";
const LIGHT_WORK_SKIPPED_PRELOAD = "skippedPreload";
const LIGHT_WORK_SKIPPED_RETAINED = "skippedRetained";
const LIGHT_WORK_CATEGORY_REQUIRED_VISIBLE = "requiredVisible";
const LIGHT_WORK_CATEGORY_BOUNDARY_REQUIRED = "boundaryRequired";
const LIGHT_WORK_CATEGORY_DIRTY_SAVE = "dirtySaveConsistency";
const LIGHT_WORK_CATEGORY_PRELOAD = "preload";
const LIGHT_WORK_CATEGORY_NONCRITICAL = "nonCritical";
const LIGHT_WORK_CATEGORY_INACTIVE = "inactive";
export const CHUNK_WORK_LANE_REQUIRED_VISIBLE = "requiredVisible";
export const CHUNK_WORK_LANE_PRELOAD = "preload";
const INTERACTIVE_LIGHT_RESERVED_BUDGET = 4;
const HEIGHT_BLEND_RADIUS = 2;
const HEIGHT_BLEND_SAMPLE_SPACING = 4;
const SURFACE_DEPTH_MIN = 1;
const SURFACE_DEPTH_MAX = 8;
const RIVER_CHANNEL_TARGET_Y = SEA_LEVEL - 4;
const RIVER_SHOULDER_TARGET_Y = SEA_LEVEL + 5;
const DEFAULT_TERRAIN_DETAIL_PROFILE = Object.freeze({
  detailScale: 42,
  roughnessScale: 18,
  rollScale: 96,
  detailBase: 5,
  detailVariation: 24,
  roughnessVariation: 8,
  rollBase: 0,
  rollVariation: 0,
});
const COMMON_TERRAIN_DETAIL_PROFILE = Object.freeze({
  detailScale: 58,
  roughnessScale: 34,
  rollScale: 104,
  detailBase: 3.25,
  detailVariation: 14,
  roughnessVariation: 3.25,
  rollBase: 1.75,
  rollVariation: 10,
});
const LAVA_LEVEL = 10;
const CAVE_MIN_Y = 6;
const CAVE_SURFACE_CLEARANCE = 6;
const CAVE_SYSTEM_CELL_SIZE = 96;
const CAVE_SYSTEM_SEARCH_RADIUS = 1;
const CAVE_SYSTEM_MAX_REACH = 132;
const CAVE_SYSTEM_SEGMENTS = 10;
const CAVE_SYSTEM_CACHE_LIMIT = 2048;
const RAVINE_CELL_SIZE = 128;
const RAVINE_SEARCH_RADIUS = 1;
const LAKE_CELL_SIZE = 32;
const LAKE_SEARCH_RADIUS = 1;
const LAKE_MAX_RADIUS_XZ = 8;
const LAKE_CANDIDATE_CACHE_LIMIT = 2048;
const WATER_LAKE_CHANCE = 0.028;
const LAVA_LAKE_CHANCE = 0.006;
const DECORATION_MARGIN = 8;
const SPAWN_SEARCH_RADIUS = 192;
const SPAWN_SEARCH_STEP = 8;
const SPAWN_MIN_SEARCH_RADIUS = 32;
const SPAWN_ACCEPTED_SAMPLE_TARGET = 6;
const SPAWN_TARGET_Y = SEA_LEVEL + 7;
const SPAWN_MAX_LOCAL_SLOPE = 4;
const SPAWN_MAX_FOOTPRINT_DELTA = 2;
const SPAWN_MIN_CLEARANCE_COLUMNS = 6;
const SPAWN_NEARBY_WATER_RADIUS = 6;
const SPAWN_MIN_WATER_DISTANCE = 2;
const SPAWN_CARVER_RISK_RADIUS = 2;
const SPAWN_CARVER_RISK_DEPTH = 7;
const LIGHT_PROPAGATION_RADIUS = 15;
const LIGHT_QUEUE_COMPACT_THRESHOLD = 64;
const LIGHT_PRIORITY_SCAN_LIMIT = 32;
const LIGHT_BOUNDARY_SCAN_LIMIT = 32;
const BOW_FULL_CHARGE_TICKS = 20;
const BOW_MIN_CHARGE_TICKS = 3;
const BOW_MIN_SPEED = 12;
const BOW_MAX_SPEED = 34;
const BOW_MIN_DAMAGE = 2;
const BOW_MAX_DAMAGE = 8;
const FLUID_SOURCE_METADATA = 0;
const WATER_MAX_FLOW_METADATA = 7;
const LAVA_MAX_FLOW_METADATA = 4;
const WATER_TICK_DELAY = 5;
const LAVA_TICK_DELAY = 30;
const FARMLAND_TICK_DELAY = 40;
const WHEAT_GROWTH_TICK_DELAY = 20;
const WHEAT_MAX_AGE = 7;
const FARMLAND_DRY_METADATA = 0;
const FARMLAND_HYDRATED_METADATA = 7;
const INTERACTABLE_POWERED_METADATA = 1;
const DOOR_OPEN_METADATA = 1;
const DOOR_UPPER_METADATA = 2;
const DOOR_REDSTONE_POWERED_METADATA = 4;
const REDSTONE_MAX_POWER = 15;
const REDSTONE_UPDATE_TICK_DELAY = 1;
const TORCH_FLOOR_METADATA = 5;
const BUTTON_RELEASE_TICK_DELAY = 20;
const PRESSURE_PLATE_RELEASE_TICK_DELAY = 10;
const PASSIVE_MOB_SPAWN_RADIUS = 1;
const PASSIVE_MOB_SPAWN_BUDGET = 1;
const PASSIVE_MOB_MAX_PER_CHUNK = 3;
const HOSTILE_MOB_SPAWN_RADIUS = 2;
const HOSTILE_MOB_SPAWN_BUDGET = 1;
const HOSTILE_MOB_MAX_PER_CHUNK = 4;
const HOSTILE_MOB_MAX_PER_CHUNK_SPAWN_PASS = 1;
const HOSTILE_MOB_WORLD_CAP = 16;
const HOSTILE_MOB_MIN_PLAYER_DISTANCE = 8;
const HOSTILE_MOB_MIN_SPAWN_SEPARATION = 6;
const HOSTILE_MOB_DESPAWN_DISTANCE = 48;
const HOSTILE_MOB_LIGHT_LIMIT = 7;
const PATHFINDING_JOBS_PER_TICK = 2;
const PATH_CACHE_TICKS = 40;
const PATH_CACHE_CLEANUP_PER_TICK = 16;
const PATH_FAILURE_COOLDOWN_TICKS = 40;
const PATHFINDING_RADIUS = 8;
const PATHFINDING_MAX_NODES = 160;
const DROPPED_ITEM_GC_CHECKS_PER_TICK = 32;
const DROPPED_ITEM_GC_QUEUE_COMPACT_THRESHOLD = 128;
const WEATHER_VERSION = 1;
const WEATHER_MIN_CLEAR_TICKS = WORLD_TICKS_PER_DAY;
const WEATHER_CLEAR_VARIATION_TICKS = WORLD_TICKS_PER_DAY * 2;
const WEATHER_MIN_STORM_TICKS = 6000;
const WEATHER_STORM_VARIATION_TICKS = 12000;
const WEATHER_TRANSITION_TICKS = 240;
const WEATHER_SKY_DARKENING = 0.32;
const FLUID_DIRECTIONS = Object.freeze([
  Object.freeze([1, 0, 0]),
  Object.freeze([-1, 0, 0]),
  Object.freeze([0, 0, 1]),
  Object.freeze([0, 0, -1]),
]);
const FLUID_DIRECTIONS_WITH_VERTICAL = Object.freeze([
  ...FLUID_DIRECTIONS,
  Object.freeze([0, 1, 0]),
  Object.freeze([0, -1, 0]),
]);
const FLUID_REPLACEABLE_BLOCKS = new Set([
  BlockId.OAK_SAPLING,
  BlockId.TORCH,
  BlockId.WHEAT_CROP,
  BlockId.SNOW,
  BlockId.SUGAR_CANE,
  BlockId.POPPY,
  BlockId.DANDELION,
  BlockId.TALL_GRASS,
  BlockId.FERN,
  BlockId.DEAD_BUSH,
  BlockId.BROWN_MUSHROOM,
  BlockId.RED_MUSHROOM,
  BlockId.LILY_PAD,
  BlockId.STONE_BUTTON,
  BlockId.LEVER,
  BlockId.STONE_PRESSURE_PLATE,
  BlockId.REDSTONE_WIRE,
  BlockId.REDSTONE_TORCH,
  BlockId.RAIL,
  BlockId.DETECTOR_RAIL,
  BlockId.ACTIVATOR_RAIL,
  BlockId.TRIPWIRE_HOOK,
  BlockId.HEAVY_WEIGHTED_PRESSURE_PLATE,
  BlockId.LIGHT_WEIGHTED_PRESSURE_PLATE,
  BlockId.POWERED_RAIL,
]);
const LIGHT_DIRECTIONS = Object.freeze([
  Object.freeze([1, 0, 0]),
  Object.freeze([-1, 0, 0]),
  Object.freeze([0, 1, 0]),
  Object.freeze([0, -1, 0]),
  Object.freeze([0, 0, 1]),
  Object.freeze([0, 0, -1]),
]);
const TORCH_PLACEMENT_RULES = Object.freeze([
  Object.freeze({ metadata: TORCH_FLOOR_METADATA, normal: [0, 1, 0], support: [0, -1, 0] }),
  Object.freeze({ metadata: 1, normal: [1, 0, 0], support: [-1, 0, 0] }),
  Object.freeze({ metadata: 2, normal: [-1, 0, 0], support: [1, 0, 0] }),
  Object.freeze({ metadata: 3, normal: [0, 0, 1], support: [0, 0, -1] }),
  Object.freeze({ metadata: 4, normal: [0, 0, -1], support: [0, 0, 1] }),
]);
const ORE_DEFINITIONS = Object.freeze([
  oreDefinition(BlockId.EMERALD_ORE, 4, 32, 15, 9, 56, 0.7, 0.011, 5101, {
    emeraldBiomeOnly: true,
  }),
  oreDefinition(BlockId.DIAMOND_ORE, 1, 16, 22, 9, 62, 0.66, 0.016, 5111),
  oreDefinition(BlockId.REDSTONE_ORE, 1, 16, 18, 8, 52, 0.6, 0.026, 5121),
  oreDefinition(BlockId.LAPIS_ORE, 1, 32, 20, 8, 54, 0.62, 0.021, 5131, {
    peakY: 16,
    peakRange: 16,
  }),
  oreDefinition(BlockId.GOLD_ORE, 1, 32, 20, 9, 58, 0.62, 0.022, 5141),
  oreDefinition(BlockId.IRON_ORE, 1, 64, 22, 11, 52, 0.55, 0.032, 5151),
  oreDefinition(BlockId.COAL_ORE, 1, 128, 26, 14, 56, 0.5, 0.041, 5161),
]);

function chunkKey(cx, cz) {
  return `${cx},${cz}`;
}

function chunkSectionKey(cx, cz, sy) {
  return `${cx},${cz},${sy}`;
}

function lightQueueKey(cx, cz, sy) {
  return `${cx},${cz},${sy}`;
}

function boundaryLightQueueKey(type, mode, x, y, z, nx, ny, nz) {
  return `${type}:${mode}:${x},${y},${z}->${nx},${ny},${nz}`;
}

function isLightBoundaryCrossing(x, y, z, nx, ny, nz) {
  return floorDiv(x, CHUNK_SIZE) !== floorDiv(nx, CHUNK_SIZE) ||
    floorDiv(z, CHUNK_SIZE) !== floorDiv(nz, CHUNK_SIZE) ||
    sectionIndexForY(y) !== sectionIndexForY(ny);
}

function blockKey(x, y, z) {
  return `${x},${y},${z}`;
}

function scheduledBlockTickKey(x, y, z, dueTick, blockId) {
  return `${x},${y},${z},${dueTick},${blockId}`;
}

function columnKey(x, z) {
  return `${x},${z}`;
}

function normalizeColumnCoord(value) {
  return Number.isFinite(value) ? Math.floor(value) : null;
}

function normalizeBlockCoord(value) {
  return Number.isFinite(value) ? Math.floor(value) : null;
}

function normalizeTickDelay(value) {
  return Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
}

function normalizeSimulationTick(value) {
  return Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
}

function normalizeWeatherTicks(value, fallback = WEATHER_MIN_CLEAR_TICKS) {
  const number = Number(value);
  return Math.max(1, Math.floor(Number.isFinite(number) ? number : fallback));
}

function weatherDurationTicks(seed, active, sequence = 0) {
  const roll = hash2(
    Number(seed) || 0,
    Math.floor(sequence),
    active ? 9209 : 9199,
  );
  const min = active ? WEATHER_MIN_STORM_TICKS : WEATHER_MIN_CLEAR_TICKS;
  const variation = active ? WEATHER_STORM_VARIATION_TICKS : WEATHER_CLEAR_VARIATION_TICKS;
  return Math.floor(min + roll * variation);
}

function normalizeWeatherIntensity(value, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
}

function compareScheduledBlockTicks(a, b) {
  return (
    a.dueTick - b.dueTick ||
    a.priority - b.priority ||
    a.sequence - b.sequence
  );
}

function isFluidBlock(id) {
  return id === BlockId.WATER || id === BlockId.LAVA;
}

function fishingReelVelocity(from, to) {
  if (!Array.isArray(to)) return [0, 2.2, 0];

  const dx = to[0] - from[0];
  const dy = to[1] + 0.8 - from[1];
  const dz = to[2] - from[2];
  const horizontal = Math.hypot(dx, dz);
  if (horizontal < 0.001) return [0, 2.2, 0];
  const pull = Math.min(7, Math.max(3, horizontal * 0.8));
  return [
    (dx / horizontal) * pull,
    2.1 + Math.max(-0.4, Math.min(1.2, dy * 0.12)),
    (dz / horizontal) * pull,
  ];
}

function fluidTickDelay(id) {
  return id === BlockId.LAVA ? LAVA_TICK_DELAY : WATER_TICK_DELAY;
}

function fluidMaxFlowMetadata(id) {
  return id === BlockId.LAVA ? LAVA_MAX_FLOW_METADATA : WATER_MAX_FLOW_METADATA;
}

function normalizeFluidMetadata(metadata, id) {
  return Math.max(FLUID_SOURCE_METADATA, Math.min(fluidMaxFlowMetadata(id), normalizeBlockMetadata(metadata)));
}

function isTorchSupportBlock(id) {
  return isBlockCollidable(id) && BLOCK_OPACITY[id] >= 15;
}

function normalMatches(a, b) {
  return Array.isArray(a) &&
    a.length === 3 &&
    a[0] === b[0] &&
    a[1] === b[1] &&
    a[2] === b[2];
}

function torchPlacementRuleForMetadata(metadata) {
  const normalized = normalizeBlockMetadata(metadata);
  return TORCH_PLACEMENT_RULES.find((rule) => rule.metadata === normalized) ||
    TORCH_PLACEMENT_RULES[0];
}

function isFluidInteraction(a, b) {
  return (
    (a === BlockId.WATER && b === BlockId.LAVA) ||
    (a === BlockId.LAVA && b === BlockId.WATER)
  );
}

function fluidMixResultForLavaLevel(level) {
  return normalizeBlockMetadata(level) === FLUID_SOURCE_METADATA
    ? BlockId.OBSIDIAN
    : BlockId.COBBLESTONE;
}

function canFluidReplace(id) {
  return id === BlockId.AIR || FLUID_REPLACEABLE_BLOCKS.has(id);
}

function bowChargeProfile(chargeTicks) {
  const ticks = Math.max(0, Math.floor(Number(chargeTicks) || 0));
  if (ticks < BOW_MIN_CHARGE_TICKS) return null;

  const charge = Math.min(1, ticks / BOW_FULL_CHARGE_TICKS);
  return {
    charge,
    speed: BOW_MIN_SPEED + (BOW_MAX_SPEED - BOW_MIN_SPEED) * charge,
    damage: BOW_MIN_DAMAGE + (BOW_MAX_DAMAGE - BOW_MIN_DAMAGE) * charge,
  };
}

function normalizeDirectionVector(direction) {
  const x = Number(direction?.[0]) || 0;
  const y = Number(direction?.[1]) || 0;
  const z = Number(direction?.[2]) || 0;
  const length = Math.hypot(x, y, z);
  if (length <= 0.000001) return null;
  return [x / length, y / length, z / length];
}

function isTillableBlock(id) {
  return id === BlockId.DIRT || id === BlockId.GRASS_BLOCK;
}

function normalizeWorldColumnCoords(x, z) {
  const columnX = normalizeColumnCoord(x);
  const columnZ = normalizeColumnCoord(z);
  if (columnX == null || columnZ == null) return null;

  return { x: columnX, z: columnZ };
}

function treeChanceForBiome(biome) {
  const decorations = biome?.decorations || [];
  if (
    decorations.includes("jungle_trees") ||
    decorations.includes("dark_oak_trees") ||
    decorations.includes("large_spruce_trees")
  ) {
    return 0.86;
  }
  if (
    decorations.includes("oak_trees") ||
    decorations.includes("birch_trees") ||
    decorations.includes("spruce_trees") ||
    decorations.includes("swamp_trees") ||
    decorations.includes("acacia_trees")
  ) {
    return 0.925;
  }
  return 0.985;
}

function isReplaceableDecoration(id) {
  return (
    id === BlockId.AIR ||
    id === BlockId.TALL_GRASS ||
    id === BlockId.FERN ||
    id === BlockId.POPPY ||
    id === BlockId.DANDELION ||
    id === BlockId.DEAD_BUSH ||
    id === BlockId.SNOW ||
    id === BlockId.BROWN_MUSHROOM ||
    id === BlockId.RED_MUSHROOM ||
    id === BlockId.SUGAR_CANE ||
    id === BlockId.LILY_PAD
  );
}

function isGrassLikeGround(id) {
  return (
    id === BlockId.GRASS ||
    id === BlockId.PODZOL ||
    id === BlockId.MYCELIUM ||
    id === BlockId.SNOW
  );
}

function isSandLikeGround(id) {
  return id === BlockId.SAND || id === BlockId.RED_SAND;
}

function isSugarCaneGround(id) {
  return (
    id === BlockId.GRASS ||
    id === BlockId.DIRT ||
    id === BlockId.PODZOL ||
    isSandLikeGround(id)
  );
}

function isLightTransparentBlock(id) {
  return (BLOCK_OPACITY[id] ?? 15) < 15;
}

function mesaBandBlock(y) {
  const bands = [
    BlockId.HARDENED_CLAY,
    BlockId.ORANGE_HARDENED_CLAY,
    BlockId.HARDENED_CLAY,
    BlockId.YELLOW_HARDENED_CLAY,
    BlockId.BROWN_HARDENED_CLAY,
    BlockId.RED_HARDENED_CLAY,
    BlockId.HARDENED_CLAY,
    BlockId.WHITE_HARDENED_CLAY,
  ];
  return bands[((y % bands.length) + bands.length) % bands.length];
}

function canBlendBiomeHeights(a, b) {
  const categoryA = getBiomeCategory(a);
  const categoryB = getBiomeCategory(b);
  if (categoryA === categoryB) return true;
  if (categoryA === BiomeCategory.BEACH || categoryB === BiomeCategory.BEACH) return true;
  if (categoryA === BiomeCategory.OCEAN || categoryB === BiomeCategory.OCEAN) return false;
  if (categoryA === BiomeCategory.RIVER || categoryB === BiomeCategory.RIVER) return false;
  return areBiomeCategoriesCompatible(categoryA, categoryB);
}

function oreDefinition(
  id,
  minY,
  maxY,
  horizontalScale,
  verticalScale,
  gateScale,
  gateThreshold,
  veinWidth,
  seedOffset,
  options = {},
) {
  return Object.freeze({
    id,
    minY,
    maxY,
    horizontalScale,
    verticalScale,
    gateScale,
    gateThreshold,
    veinWidth,
    seedOffset,
    emeraldBiomeOnly: Boolean(options.emeraldBiomeOnly),
    peakY: options.peakY ?? null,
    peakRange: options.peakRange ?? null,
  });
}

function deterministicLakeSubsurfaceY(seed, cellX, cellZ, fluidId, surfaceY) {
  const minY = fluidId === BlockId.LAVA ? 8 : 12;
  const maxY = Math.min(fluidId === BlockId.LAVA ? 36 : 54, surfaceY - 5, WORLD_HEIGHT - 8);
  if (maxY < minY) return null;
  return minY + Math.floor(hash2(cellX, cellZ, seed + 7681 + fluidId * 17) * (maxY - minY + 1));
}

function waterLakeChanceForBiome(biomeId) {
  switch (biomeId) {
    case BiomeId.DESERT:
    case BiomeId.DESERT_HILLS:
    case BiomeId.MESA:
    case BiomeId.MESA_PLATEAU:
      return WATER_LAKE_CHANCE * 0.28;
    case BiomeId.SWAMP:
    case BiomeId.FOREST:
    case BiomeId.BIRCH_FOREST:
    case BiomeId.ROOFED_FOREST:
    case BiomeId.JUNGLE:
    case BiomeId.JUNGLE_EDGE:
      return WATER_LAKE_CHANCE * 1.35;
    default:
      return WATER_LAKE_CHANCE;
  }
}

function compareGeneratedFeatureCandidates(a, b) {
  return a.bounds.minZ - b.bounds.minZ ||
    a.bounds.minX - b.bounds.minX ||
    a.bounds.minY - b.bounds.minY ||
    a.id.localeCompare(b.id);
}

function boxesOverlapXZ(a, b) {
  return a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minZ <= b.maxZ &&
    a.maxZ >= b.minZ;
}

function structureCrossesChunkBoundary(candidate) {
  if (!candidate?.bounds) return false;
  return floorDiv(candidate.bounds.minX, CHUNK_SIZE) !== floorDiv(candidate.bounds.maxX, CHUNK_SIZE) ||
    floorDiv(candidate.bounds.minZ, CHUNK_SIZE) !== floorDiv(candidate.bounds.maxZ, CHUNK_SIZE);
}

function unpackDecorationCandidates(data) {
  const candidates = [];
  for (let index = 0; index + DECORATION_CANDIDATE_STRIDE - 1 < data.length; index += DECORATION_CANDIDATE_STRIDE) {
    candidates.push({
      x: data[index],
      z: data[index + 1],
      biomeId: data[index + 2],
    });
  }
  return candidates;
}

function unpackBlockCandidate(packed) {
  const localIndex = Math.floor(Number(packed) / 65536);
  return {
    lx: localIndex % CHUNK_SIZE,
    y: Math.floor(localIndex / (CHUNK_SIZE * CHUNK_SIZE)),
    lz: Math.floor(localIndex / CHUNK_SIZE) % CHUNK_SIZE,
    blockId: Number(packed) & 0xffff,
  };
}

function cloneStructureCandidateForArtifact(candidate) {
  if (!candidate?.bounds) return null;
  return {
    id: candidate.id,
    type: candidate.type,
    seed: candidate.seed,
    cellX: candidate.cellX,
    cellZ: candidate.cellZ,
    centerX: candidate.centerX,
    centerZ: candidate.centerZ,
    floorY: candidate.floorY,
    width: candidate.width,
    depth: candidate.depth,
    height: candidate.height,
    bounds: { ...candidate.bounds },
    openings: Array.isArray(candidate.openings) ? candidate.openings.map((opening) => ({ ...opening })) : [],
    chests: Array.isArray(candidate.chests) ? candidate.chests.map((chest) => ({ ...chest })) : [],
  };
}

function materializeStructureCandidateRecord(record) {
  const candidate = cloneStructureCandidateForArtifact(record);
  if (!candidate?.bounds) return null;
  candidate.bounds = Object.freeze(candidate.bounds);
  candidate.openings = Object.freeze(candidate.openings.map((opening) => Object.freeze(opening)));
  candidate.chests = Object.freeze(candidate.chests.map((chest) => Object.freeze(chest)));
  return Object.freeze(candidate);
}

function createPostTerrainStats() {
  return {
    ores: {
      candidates: 0,
      placed: 0,
    },
    lakes: {
      candidates: 0,
      waterCandidates: 0,
      lavaCandidates: 0,
      placed: 0,
      waterPlaced: 0,
      lavaPlaced: 0,
    },
    decorations: {
      candidates: 0,
      cachedCandidates: 0,
      acceptedCandidates: 0,
      deferredCandidates: 0,
      neighborWrites: 0,
      cacheHits: 0,
      repeatedScansAvoided: 0,
      treeCandidates: 0,
      surfaceCandidates: 0,
      placed: 0,
    },
    structures: {
      candidates: 0,
      cachedCandidates: 0,
      acceptedCandidates: 0,
      deferredCandidates: 0,
      neighborWrites: 0,
      cacheHits: 0,
      repeatedScansAvoided: 0,
      dungeonCandidates: 0,
      placed: 0,
      blockEntities: 0,
    },
  };
}

function ensurePostTerrainStats(chunk) {
  if (!chunk.postTerrainStats) chunk.postTerrainStats = createPostTerrainStats();
  return chunk.postTerrainStats;
}

function clonePostTerrainStats(source = null) {
  return mergePostTerrainStats(createPostTerrainStats(), source);
}

function createGenerationArtifactStats() {
  return {
    worldgenSettings: terrainQualityWorldgenSettings(DEFAULT_TERRAIN_QUALITY),
    stageTimings: cloneGenerationStageTimings(),
    payloadBytes: 0,
    generatedPayloadBytes: 0,
    artifacts: {
      oreCandidates: 0,
      decorationCandidates: 0,
      structureCandidates: 0,
      lightSourceCandidates: 0,
    },
  };
}

function createSaveStats() {
  return {
    queue: 0,
    inFlightRecords: 0,
    inFlightBytes: 0,
    dirtyRecords: 0,
    dirtyChunks: 0,
    oldestQueuedAgeMs: 0,
    oldestDirtyAgeMs: 0,
    oldestInFlightAgeMs: 0,
    serializedRecords: 0,
    serializedBytes: 0,
    largestSerializedBytes: 0,
    largestSerializationStepMs: 0,
    batches: 0,
    completedBatches: 0,
    failedBatches: 0,
    savedRecords: 0,
    acknowledgedRecords: 0,
    staleRecords: 0,
    retries: 0,
    retryRecords: 0,
    failedRecords: 0,
    retainedCleanupPriorityChunks: 0,
    retainedCleanupPriorityRecords: 0,
    retainedCleanupSerializedRecords: 0,
    retainedCleanupAcknowledgedRecords: 0,
    retainedCleanupAcknowledgedChunks: 0,
    retainedCleanupEvictableChunks: 0,
  };
}

function createDroppedItemGcStats() {
  return {
    total: 0,
    checked: 0,
    eligible: 0,
    removed: 0,
    skippedByBudget: 0,
    oldestAgeTicks: 0,
    oldestAgeSeconds: 0,
    queue: 0,
    budget: DROPPED_ITEM_GC_CHECKS_PER_TICK,
  };
}

function currentSaveTimeMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function currentWorldTimeMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function normalizeSaveSerializationLimit(value) {
  if (value == null || !Number.isFinite(value)) return Infinity;
  return Math.max(0, Number(value));
}

function estimatedStringBytes(value) {
  return String(value ?? "").length * 2;
}

function estimatedArrayStorageBytes(value, bytesPerEntry = 4) {
  if (!value) return 0;
  if (typeof value.byteLength === "number") return value.byteLength;
  if (typeof value.length === "number") return value.length * bytesPerEntry;
  return 0;
}

function estimateChunkSectionStorageRecordBytes(record) {
  if (!record) return 0;

  let bytes = 128;
  bytes += estimatedStringBytes(record.id);
  bytes += estimatedStringBytes(record.worldId);
  bytes += estimatedStringBytes(record.dimensionId);
  bytes += estimatedArrayStorageBytes(record.blocks, 1);
  bytes += estimatedArrayStorageBytes(record.metadata, 1);
  bytes += estimatedArrayStorageBytes(record.skyLight, 1);
  bytes += estimatedArrayStorageBytes(record.blockLight, 1);
  bytes += estimatedArrayStorageBytes(record.edits, 16);
  bytes += estimatedArrayStorageBytes(record.blockEntities, 96);
  bytes += estimatedArrayStorageBytes(record.biomes, 12);
  return bytes;
}

function runGenerationStage(artifact, stage, callback) {
  const startedAt = currentGenerationTimeMs();
  const result = callback();
  recordGenerationStageTiming(artifact, stage, currentGenerationTimeMs() - startedAt);
  return result;
}

function mergePostTerrainStats(target, source) {
  if (!source) return target;

  for (const stage of Object.keys(target)) {
    const targetStage = target[stage];
    const sourceStage = source[stage];
    if (!sourceStage) continue;
    for (const key of Object.keys(targetStage)) {
      targetStage[key] += sourceStage[key] ?? 0;
    }
  }

  return target;
}

function createSpawnEvaluation({
  seed,
  originX,
  originZ,
  searchRadius,
  searchStep,
}) {
  return {
    version: 1,
    seed,
    originX,
    originZ,
    searchRadius,
    searchStep,
    targetY: SPAWN_TARGET_Y,
    completedRadius: 0,
    evaluated: 0,
    accepted: 0,
    rejected: 0,
    rejectionReasons: {
      biome: 0,
      ground: 0,
      water: 0,
      slope: 0,
      clearance: 0,
      cave: 0,
      ravine: 0,
    },
    fallback: false,
    selected: null,
  };
}

function cloneSpawnEvaluation(source) {
  return {
    ...source,
    rejectionReasons: { ...(source?.rejectionReasons ?? {}) },
    selected: source?.selected ? { ...source.selected } : null,
  };
}

function spawnCandidateScore(candidate, rejectionReason = null) {
  const waterPenalty = Math.max(0, SPAWN_MIN_WATER_DISTANCE + 2 - candidate.waterDistance) * 45;
  const biomePenalty = spawnBiomeScorePenalty(candidate.biomeId);
  const riskPenalty = (candidate.caveRisk ? 180 : 0) +
    (candidate.ravineRisk ? 260 : 0) +
    candidate.treeCoverRisk * 80;
  const rejectionPenalty = rejectionReason ? 10000 : 0;
  return rejectionPenalty +
    candidate.distanceFromOrigin * 0.08 +
    Math.abs(candidate.groundY - SPAWN_TARGET_Y) * 2.5 +
    candidate.localSlope * 35 +
    candidate.footprintDelta * 30 +
    Math.max(0, SPAWN_MIN_CLEARANCE_COLUMNS - candidate.clearanceColumns) * 45 +
    waterPenalty +
    biomePenalty +
    riskPenalty;
}

function isDrySpawnCandidate(candidate) {
  return Boolean(candidate?.waterSafe) &&
    Boolean(candidate?.postTerrainClearanceOk) &&
    candidate.groundY > SEA_LEVEL &&
    candidate.waterDistance >= SPAWN_MIN_WATER_DISTANCE &&
    !isSpawnFluidBlock(candidate.groundBlockId);
}

function isCommonSpawnLandBiome(biomeId) {
  switch (biomeId) {
    case BiomeId.PLAINS:
    case BiomeId.SUNFLOWER_PLAINS:
    case BiomeId.FOREST:
    case BiomeId.FLOWER_FOREST:
    case BiomeId.BIRCH_FOREST:
    case BiomeId.SAVANNA:
    case BiomeId.TAIGA:
    case BiomeId.COLD_TAIGA:
    case BiomeId.DESERT:
    case BiomeId.ICE_PLAINS:
    case BiomeId.SWAMP:
      return true;
    default:
      return false;
  }
}

function spawnBiomeScorePenalty(biomeId) {
  if (biomeId === BiomeId.PLAINS || biomeId === BiomeId.SUNFLOWER_PLAINS) return 0;
  if (biomeId === BiomeId.FOREST || biomeId === BiomeId.BIRCH_FOREST || biomeId === BiomeId.SAVANNA) return 12;
  if (biomeId === BiomeId.TAIGA || biomeId === BiomeId.COLD_TAIGA || biomeId === BiomeId.DESERT || biomeId === BiomeId.ICE_PLAINS) return 18;
  if (biomeId === BiomeId.FLOWER_FOREST || biomeId === BiomeId.SWAMP) return 35;
  return 180;
}

function denseSpawnBiomePenalty(biomeId) {
  switch (biomeId) {
    case BiomeId.ROOFED_FOREST:
      return 3;
    case BiomeId.JUNGLE:
    case BiomeId.MEGA_TAIGA:
      return 2;
    default:
      return 0;
  }
}

function spawnTreeCandidateAt(seed, x, z, biomeId) {
  const roll = hash2(x, z, seed + 991);
  switch (biomeId) {
    case BiomeId.FOREST:
    case BiomeId.FOREST_HILLS:
    case BiomeId.FLOWER_FOREST:
      return roll < 0.04;
    case BiomeId.BIRCH_FOREST:
    case BiomeId.BIRCH_FOREST_HILLS:
      return roll < 0.045;
    case BiomeId.ROOFED_FOREST:
      return roll < 0.08;
    case BiomeId.SAVANNA:
    case BiomeId.SAVANNA_PLATEAU:
      return roll < 0.024;
    case BiomeId.TAIGA:
    case BiomeId.COLD_TAIGA:
    case BiomeId.TAIGA_HILLS:
    case BiomeId.COLD_TAIGA_HILLS:
      return roll < 0.04;
    case BiomeId.MEGA_TAIGA:
      return roll < 0.03;
    case BiomeId.JUNGLE:
    case BiomeId.JUNGLE_EDGE:
      return roll < 0.065;
    case BiomeId.SWAMP:
      return roll < 0.025;
    case BiomeId.PLAINS:
    case BiomeId.SUNFLOWER_PLAINS:
      return roll < 0.004;
    default:
      return false;
  }
}

function isSpawnGroundBlock(id) {
  return isBlockCollidable(id) && !isSpawnFluidBlock(id) && id !== BlockId.ICE;
}

function isSpawnPassableBlock(id) {
  return !isBlockCollidable(id) && !isSpawnFluidBlock(id);
}

function isSpawnFluidBlock(id) {
  return id === BlockId.WATER || id === BlockId.LAVA;
}

function blockSummary(id) {
  const block = getBlock(id);
  return {
    id,
    key: block.key,
    name: block.name,
  };
}

function biomeKeyForId(id) {
  return id == null ? null : getBiome(id).key;
}

function summarizeBiomeLayers(layers) {
  return {
    climateCategory: layers.climate.category,
    temperature: layers.climate.temperature,
    rainfall: layers.climate.rainfall,
    landOceanKind: layers.landOcean?.kind ?? "land",
    baseBiomeKey: biomeKeyForId(layers.baseBiomeId),
    edgeBiomeKey: biomeKeyForId(layers.edgeBiomeId),
    hillBiomeKey: biomeKeyForId(layers.hillBiomeId),
    rareBiomeKey: biomeKeyForId(layers.rareBiomeId),
    riverBiomeKey: biomeKeyForId(layers.riverBiomeId),
    shoreBiomeKey: biomeKeyForId(layers.shoreBiomeId),
    finalBiomeKey: biomeKeyForId(layers.finalBiomeId),
  };
}

function terrainShoreMask(preliminaryHeight, biomeId, landOceanKind, commonShoulderApplies) {
  if (biomeId === BiomeId.BEACH || biomeId === BiomeId.COLD_BEACH || biomeId === BiomeId.STONE_BEACH) return 1;
  if (landOceanKind === "shore") return 1;
  return commonShoulderApplies ? 1 - smoothstep(SEA_LEVEL + 2, SEA_LEVEL + 12, preliminaryHeight) : 0;
}

function terrainMountainMaskAt(seed, x, z, biomeId) {
  if (!isExtremeHillsBiome(biomeId)) return 0;
  const massif = fbm2(x / 264, z / 264, seed + 2781, 4);
  return smoothstep(0.28, 0.72, massif);
}

function terrainPlateauMaskAt(seed, x, z, biomeId) {
  if (biomeId !== BiomeId.MESA_PLATEAU && biomeId !== BiomeId.SAVANNA_PLATEAU) return 0;
  const mesa = biomeId === BiomeId.MESA_PLATEAU;
  const rimNoise = Math.abs(fbm2((x + 33) / 88, (z - 21) / 88, seed + (mesa ? 2822 : 2812), 3) - 0.5) * 2;
  return 1 - smoothstep(0.62, 0.9, rimNoise);
}

function terrainCarverName(cave, ravine) {
  if (ravine) return "ravine";
  if (cave) return "cave";
  return "none";
}

function terrainExplanationFactors({
  biome,
  localSlope,
  riverLayer,
  shoreMask,
  mountainMask,
  plateauMask,
  caveAtSampleY,
  ravineAtSampleY,
  caveNearSurface,
  ravineNearSurface,
  topBlockId,
}) {
  const factors = [];
  factors.push(`biome ${biome.key} depth ${biome.baseHeight} scale ${biome.heightVariation}`);
  if (riverLayer.channelStrength > 0.05 || riverLayer.valleyStrength > 0.05) {
    factors.push(`river channel ${riverLayer.channelStrength.toFixed(2)} valley ${riverLayer.valleyStrength.toFixed(2)}`);
  }
  if (shoreMask > 0.05) factors.push(`shore mask ${shoreMask.toFixed(2)}`);
  if (mountainMask > 0.05) factors.push(`mountain mask ${mountainMask.toFixed(2)}`);
  if (plateauMask > 0.05) factors.push(`plateau mask ${plateauMask.toFixed(2)}`);
  if (localSlope > 2) factors.push(`steep local slope ${localSlope.toFixed(2)}`);
  if (ravineAtSampleY || ravineNearSurface) factors.push("ravine carving nearby");
  if (caveAtSampleY || caveNearSurface) factors.push("cave carving nearby");
  factors.push(`surface ${getBlock(topBlockId).key}`);
  return factors;
}

function isEmeraldOreBiome(biomeId) {
  return isExtremeHillsBiome(biomeId);
}

function isExtremeHillsBiome(biomeId) {
  return biomeId === BiomeId.EXTREME_HILLS || biomeId === BiomeId.EXTREME_HILLS_PLUS;
}

function terrainDetailProfileForBiome(biomeId) {
  switch (biomeId) {
    case BiomeId.PLAINS:
    case BiomeId.SUNFLOWER_PLAINS:
    case BiomeId.DESERT:
    case BiomeId.FOREST:
    case BiomeId.BIRCH_FOREST:
    case BiomeId.ROOFED_FOREST:
    case BiomeId.TAIGA:
    case BiomeId.COLD_TAIGA:
    case BiomeId.SAVANNA:
      return COMMON_TERRAIN_DETAIL_PROFILE;
    default:
      return DEFAULT_TERRAIN_DETAIL_PROFILE;
  }
}

function shapeExtremeHillsHeight(height, seed, x, z, {
  biomeId,
  continent,
  detail,
  ridge,
}) {
  const massif = fbm2(x / 264, z / 264, seed + 2781, 4);
  const mountainMask = smoothstep(0.28, 0.72, massif);
  const peakBand = smoothstep(0.58, 0.88, massif);
  const valleyNoise = fbm2((x + 91) / 192, (z - 47) / 192, seed + 2782, 3);
  const valleyPocket = (1 - smoothstep(0.24, 0.48, valleyNoise)) * (1 - peakBand * 0.75);
  const cliffNoise = Math.abs(fbm2((x - 37) / 34, (z + 61) / 34, seed + 2783, 3) - 0.5) * 2;
  const cliff = smoothstep(0.7, 0.94, cliffNoise) * smoothstep(0.36, 0.72, massif);
  const variantLift = biomeId === BiomeId.EXTREME_HILLS_PLUS ? 1.22 : 1;

  let shaped = height;
  shaped += mountainMask * 12 * variantLift;
  shaped += peakBand * 18 * variantLift;
  shaped += ridge * ridge * (12 + peakBand * 34) * (1 - valleyPocket * 0.7) * variantLift;
  shaped += cliff * (5 + peakBand * 9) * (1 - valleyPocket * 0.85);

  if (valleyPocket > 0) {
    const valleyTarget = SEA_LEVEL + 10 + continent * 8 + detail * 4;
    shaped = lerp(shaped, valleyTarget, valleyPocket * 0.55);
  }

  return shaped;
}

function shapePlateauHeight(height, seed, x, z, {
  biomeId,
  continent,
  detail,
  ridge,
}) {
  const mesa = biomeId === BiomeId.MESA_PLATEAU;
  const topNoise = fbm2(x / 136, z / 136, seed + (mesa ? 2821 : 2811), 3) - 0.5;
  const rimNoise = Math.abs(fbm2((x + 33) / 88, (z - 21) / 88, seed + (mesa ? 2822 : 2812), 3) - 0.5) * 2;
  const rim = smoothstep(0.62, 0.9, rimNoise);
  const topBase = mesa ? SEA_LEVEL + 25 : SEA_LEVEL + 22;
  const topVariation = mesa ? 6 : 7;
  const plateauTop = topBase + continent * 8 + detail * 2 + topNoise * topVariation;
  const flattenStrength = mesa ? 0.68 : 0.58;
  const rimLift = mesa ? 7 : 4;
  const ridgeLift = mesa ? 6 : 4;

  return lerp(height, plateauTop, flattenStrength) + rim * rimLift + ridge * ridgeLift;
}

function distanceToSegment2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq <= 0.00001) {
    return {
      along: 0,
      distance: Math.hypot(px - ax, pz - az),
      t: 0,
    };
  }

  const rawT = ((px - ax) * dx + (pz - az) * dz) / lengthSq;
  const t = Math.max(0, Math.min(1, rawT));
  const closestX = ax + dx * t;
  const closestZ = az + dz * t;
  return {
    along: t * Math.sqrt(lengthSq),
    distance: Math.hypot(px - closestX, pz - closestZ),
    t,
  };
}

function distanceToSegment3Sq(px, py, pz, ax, ay, az, bx, by, bz) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const lengthSq = dx * dx + dy * dy + dz * dz;
  if (lengthSq <= 0.00001) {
    const ox = px - ax;
    const oy = py - ay;
    const oz = pz - az;
    return ox * ox + oy * oy + oz * oz;
  }

  const rawT = ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / lengthSq;
  const t = Math.max(0, Math.min(1, rawT));
  const closestX = ax + dx * t;
  const closestY = ay + dy * t;
  const closestZ = az + dz * t;
  const ox = px - closestX;
  const oy = py - closestY;
  const oz = pz - closestZ;
  return ox * ox + oy * oy + oz * oz;
}

function cavePathX(originX, yaw, length, bend, phase, t) {
  return originX + Math.cos(yaw) * length * t + Math.cos(yaw + Math.PI / 2) * Math.sin(t * Math.PI * 2 + phase) * bend;
}

function cavePathY(originY, pitch, length, phaseY, t) {
  return originY + pitch * length * t + Math.sin(t * Math.PI + phaseY) * 3;
}

function cavePathZ(originZ, yaw, length, bend, phase, t) {
  return originZ + Math.sin(yaw) * length * t + Math.sin(yaw + Math.PI / 2) * Math.sin(t * Math.PI * 2 + phase) * bend;
}

function floorDiv(value, divisor) {
  return Math.floor(value / divisor);
}

function lerp(a, b, t) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0, edge1, value) {
  if (edge0 === edge1) return value < edge0 ? 0 : 1;
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function clampWorldHeight(value) {
  return Math.max(8, Math.min(WORLD_HEIGHT - 24, Math.floor(value)));
}

function clampLightLevel(value) {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number, 0, 15) : 0;
}

function localCoord(value) {
  return ((value % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
}

function parseBlockKey(key) {
  const [x, y, z] = String(key).split(",").map(Number);
  return { x, y, z };
}

function parseChunkSectionKey(key) {
  const [cx, cz, sy] = String(key).split(",").map(Number);
  return { cx, cz, sy };
}

function sectionIndexForY(y) {
  return Math.floor(y / CHUNK_SECTION_SIZE);
}

function sectionLocalY(y) {
  return y % CHUNK_SECTION_SIZE;
}

function sectionLocalIndex(lx, ly, lz) {
  return ly * CHUNK_SIZE * CHUNK_SIZE + lz * CHUNK_SIZE + lx;
}

function readNibble(source, index) {
  const byte = source[index >> 1] ?? 0;
  return (index & 1) === 0 ? byte & 0x0f : (byte >> 4) & 0x0f;
}

function localCoordsFromSectionIndex(index) {
  const ly = Math.floor(index / (CHUNK_SIZE * CHUNK_SIZE));
  const remainder = index - ly * CHUNK_SIZE * CHUNK_SIZE;
  const lz = Math.floor(remainder / CHUNK_SIZE);
  const lx = remainder - lz * CHUNK_SIZE;
  return { lx, ly, lz };
}

function normalizeBlockState(value, fallbackId = BlockId.AIR) {
  const state = typeof value === "number"
    ? { id: value, metadata: DEFAULT_BLOCK_METADATA }
    : value;
  const id = Number.isInteger(state?.id) ? state.id : fallbackId;
  const metadata = id === BlockId.AIR
    ? DEFAULT_BLOCK_METADATA
    : normalizeBlockMetadata(state?.metadata ?? DEFAULT_BLOCK_METADATA);
  return { id, metadata };
}

function uint8View(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return Uint8Array.from(value || []);
}

function serializeBlockState(state) {
  return {
    id: state.id,
    metadata: state.metadata,
  };
}

function normalizeSavedModifications(modifications) {
  const entries = modifications instanceof Map
    ? [...modifications.entries()]
    : Array.isArray(modifications)
      ? modifications
      : [];

  return entries.map(([key, value]) => [
    key,
    normalizeBlockState(value),
  ]);
}

function normalizeSavedBiomeColumns(biomes) {
  const entries = biomes instanceof Map
    ? [...biomes.entries()]
    : Array.isArray(biomes)
      ? biomes
      : [];

  return entries.map(([key, id]) => [key, normalizeBiomeId(id)]);
}

function normalizeSavedBlockEntities(blockEntities) {
  const entries = blockEntities instanceof Map
    ? [...blockEntities.entries()]
    : Array.isArray(blockEntities)
      ? blockEntities.map((entry) => (
        Array.isArray(entry) ? entry : [blockKey(entry.x, entry.y, entry.z), entry]
      ))
      : [];

  const normalized = [];
  for (const [key, payload] of entries) {
    const { x, y, z } = parseBlockKey(key);
    if (
      !payload?.type ||
      !isKnownBlockEntityType(payload.type) ||
      !Number.isInteger(payload.blockId) ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z)
    ) {
      continue;
    }

    normalized.push([
      key,
      {
        type: payload.type,
        blockId: payload.blockId,
        metadata: normalizeBlockMetadata(payload.metadata ?? DEFAULT_BLOCK_METADATA),
        data: { ...(payload.data || {}) },
      },
    ]);
  }

  return normalized;
}

function normalizeSavedEntities(entities) {
  const entries = entities instanceof Map
    ? [...entities.values()]
    : Array.isArray(entities)
      ? entities
      : [];

  return entries.filter((payload) => (
    typeof payload?.id === "string" &&
    payload.id.length > 0 &&
    isKnownEntityType(payload.type)
  ));
}

function normalizeSavedChunkSections(records) {
  const entries = records instanceof Map
    ? [...records.values()]
    : Array.isArray(records)
      ? records
      : [];

  const normalized = [];
  for (const record of entries) {
    const cx = Number(record?.cx);
    const cz = Number(record?.cz);
    const sy = Number(record?.sy);
    if (
      !Number.isInteger(cx) ||
      !Number.isInteger(cz) ||
      !Number.isInteger(sy) ||
      sy < 0 ||
      sy >= CHUNK_SECTION_COUNT
    ) {
      continue;
    }

    const empty = record.empty === true;
    const blocks = empty ? null : normalizeByteArray(record.blocks, SECTION_VOLUME);
    const metadata = empty ? null : normalizeMetadataArray(record.metadata, blocks, SECTION_VOLUME);

    normalized.push({
      version: record.version ?? CHUNK_SECTION_RECORD_VERSION,
      dimensionId: record.dimensionId || DEFAULT_DIMENSION_ID,
      cx,
      cz,
      sy,
      empty,
      blocks,
      metadata,
      skyLight: record.skyLight ? normalizeByteArray(record.skyLight, LIGHT_ARRAY_BYTES) : null,
      blockLight: record.blockLight ? normalizeByteArray(record.blockLight, LIGHT_ARRAY_BYTES) : null,
      edits: normalizeSectionEdits(record.edits),
      blockEntities: normalizeSavedBlockEntities(record.blockEntities),
      biomes: normalizeSavedBiomeColumns(record.biomes),
    });
  }

  return normalized;
}

function preserveSparseChunkSectionRecord(record) {
  if (!record) return null;
  const hasSparsePayload = record.empty === true ||
    (record.edits?.length ?? 0) > 0 ||
    (record.blockEntities?.length ?? 0) > 0 ||
    (record.biomes?.length ?? 0) > 0;
  if (!hasSparsePayload) return null;

  return {
    empty: record.empty === true,
    blocks: record.blocks ?? null,
    metadata: record.metadata ?? null,
    edits: [...(record.edits || [])],
    blockEntities: [...(record.blockEntities || [])],
    biomes: [...(record.biomes || [])],
  };
}

function normalizeByteArray(value, length) {
  if (!value) return null;

  const source = ArrayBuffer.isView(value)
    ? value
    : Array.isArray(value)
      ? value
      : [];
  if (source.length === 0) return null;

  const normalized = new Array(length).fill(0);
  const limit = Math.min(length, source.length);
  for (let index = 0; index < limit; index += 1) {
    normalized[index] = source[index] & 0xff;
  }
  return normalized;
}

function byteArraysEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function normalizeMetadataArray(value, blocks, length) {
  if (!value) return null;

  const source = ArrayBuffer.isView(value)
    ? value
    : Array.isArray(value)
      ? value
      : [];
  if (source.length === 0) return null;

  const normalized = new Array(length).fill(DEFAULT_BLOCK_METADATA);
  const limit = Math.min(length, source.length);
  for (let index = 0; index < limit; index += 1) {
    normalized[index] = blocks?.[index] === BlockId.AIR
      ? DEFAULT_BLOCK_METADATA
      : normalizeBlockMetadata(source[index]);
  }
  return normalized;
}

function normalizeSectionEdits(edits) {
  if (!Array.isArray(edits)) return [];

  const normalized = [];
  for (const [index, state] of edits) {
    if (!Number.isInteger(index) || index < 0 || index >= SECTION_VOLUME) continue;
    normalized.push([index, normalizeBlockState(state)]);
  }
  return normalized;
}

function upsertRecordEntry(entries, key, value) {
  const existingIndex = entries.findIndex(([entryKey]) => entryKey === key);
  if (existingIndex === -1) {
    entries.push([key, value]);
    return;
  }

  entries[existingIndex] = [key, value];
}

function removeRecordEntry(entries, key) {
  const existingIndex = entries.findIndex(([entryKey]) => entryKey === key);
  if (existingIndex !== -1) entries.splice(existingIndex, 1);
}

function chunkCoordsForPosition(position) {
  return {
    cx: floorDiv(Math.floor(position[0]), CHUNK_SIZE),
    cz: floorDiv(Math.floor(position[2]), CHUNK_SIZE),
  };
}

function chunkTerrainRenderable(chunk) {
  return isChunkTerrainDrawable(chunk);
}

function entityTerrainRenderable(world, entity) {
  if (!world || !entity?.position) return false;

  const { cx, cz } = chunkCoordsForPosition(entity.position);
  return chunkTerrainRenderable(world.getChunk(cx, cz));
}

function entityChunkActivityClass(chunk) {
  switch (chunk?.activityClass) {
    case ChunkActivityClass.HARD:
    case ChunkActivityClass.PRELOAD:
    case ChunkActivityClass.RETAINED:
    case ChunkActivityClass.INACTIVE:
      return chunk.activityClass;
    default:
      return ChunkActivityClass.INACTIVE;
  }
}

function chunkHasExplicitActivityHint(chunk) {
  return Boolean(
    chunk &&
    (
      chunk.activityClassSource !== "none" ||
      chunk.activityClassFrame >= 0 ||
      chunk.activityClassVersion > 0
    )
  );
}

function chunkIsExplicitHardScope(chunk) {
  return chunkHasExplicitActivityHint(chunk) &&
    entityChunkActivityClass(chunk) === ChunkActivityClass.HARD;
}

function chunkLightingSkipReason(chunk) {
  if (!chunk) return LIGHT_WORK_SKIPPED_INACTIVE;
  if (chunkHasUnsavedDirtyState(chunk)) return null;
  if (!chunkHasExplicitActivityHint(chunk)) return null;

  switch (entityChunkActivityClass(chunk)) {
    case ChunkActivityClass.HARD:
    case ChunkActivityClass.PRELOAD:
      return null;
    case ChunkActivityClass.RETAINED:
      return LIGHT_WORK_SKIPPED_RETAINED;
    case ChunkActivityClass.INACTIVE:
    default:
      return LIGHT_WORK_SKIPPED_INACTIVE;
  }
}

function chunkEffectiveLightWorkLane(chunk, requestedWorkLane) {
  if (chunkHasUnsavedDirtyState(chunk)) return CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  if (!chunkHasExplicitActivityHint(chunk)) return normalizeChunkWorkLane(requestedWorkLane);

  switch (entityChunkActivityClass(chunk)) {
    case ChunkActivityClass.HARD:
      return CHUNK_WORK_LANE_REQUIRED_VISIBLE;
    case ChunkActivityClass.PRELOAD:
      return CHUNK_WORK_LANE_PRELOAD;
    case ChunkActivityClass.RETAINED:
      return normalizeChunkWorkLane(requestedWorkLane);
    default:
      return normalizeChunkWorkLane(requestedWorkLane);
  }
}

function chunkLightWorkCategory(chunk, workLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE) {
  if (!chunk) return LIGHT_WORK_CATEGORY_INACTIVE;
  if (!chunkHasExplicitActivityHint(chunk)) {
    return normalizeChunkWorkLane(workLane) === CHUNK_WORK_LANE_PRELOAD
      ? LIGHT_WORK_CATEGORY_PRELOAD
      : LIGHT_WORK_CATEGORY_REQUIRED_VISIBLE;
  }
  if (chunkIsExplicitHardScope(chunk)) return LIGHT_WORK_CATEGORY_REQUIRED_VISIBLE;
  if (chunkHasUnsavedDirtyState(chunk)) return LIGHT_WORK_CATEGORY_DIRTY_SAVE;
  if (entityChunkActivityClass(chunk) === ChunkActivityClass.PRELOAD) return LIGHT_WORK_CATEGORY_PRELOAD;
  if (
    entityChunkActivityClass(chunk) === ChunkActivityClass.RETAINED ||
    entityChunkActivityClass(chunk) === ChunkActivityClass.INACTIVE
  ) {
    return LIGHT_WORK_CATEGORY_INACTIVE;
  }
  if (normalizeChunkWorkLane(workLane) === CHUNK_WORK_LANE_PRELOAD) return LIGHT_WORK_CATEGORY_PRELOAD;
  return LIGHT_WORK_CATEGORY_REQUIRED_VISIBLE;
}

function lightEntryChunk(world, entry) {
  if (!world || !entry) return null;
  return world.getChunk(floorDiv(entry.x, CHUNK_SIZE), floorDiv(entry.z, CHUNK_SIZE));
}

function lightBoundaryChunks(world, entry) {
  return {
    source: lightEntryChunk(world, entry),
    target: world?.getChunk?.(floorDiv(entry?.nx ?? 0, CHUNK_SIZE), floorDiv(entry?.nz ?? 0, CHUNK_SIZE)) ?? null,
  };
}

function lightBoundaryHasHardScopeChunk(world, entry) {
  const chunks = lightBoundaryChunks(world, entry);
  return chunkIsExplicitHardScope(chunks.source) || chunkIsExplicitHardScope(chunks.target);
}

function lightBoundarySkipReason(world, entry) {
  const chunks = lightBoundaryChunks(world, entry);
  if (chunkIsExplicitHardScope(chunks.source) || chunkIsExplicitHardScope(chunks.target)) return null;

  const sourceSkip = chunkLightingSkipReason(chunks.source);
  const targetSkip = chunkLightingSkipReason(chunks.target);
  if (sourceSkip === LIGHT_WORK_SKIPPED_RETAINED || targetSkip === LIGHT_WORK_SKIPPED_RETAINED) {
    return LIGHT_WORK_SKIPPED_RETAINED;
  }
  if (sourceSkip === LIGHT_WORK_SKIPPED_INACTIVE || targetSkip === LIGHT_WORK_SKIPPED_INACTIVE) {
    return LIGHT_WORK_SKIPPED_INACTIVE;
  }
  return null;
}

function lightBoundaryEffectiveWorkLane(world, entry, requestedWorkLane) {
  const chunks = lightBoundaryChunks(world, entry);
  if (chunkIsExplicitHardScope(chunks.source) || chunkIsExplicitHardScope(chunks.target)) {
    return CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  }
  if (chunkHasUnsavedDirtyState(chunks.source) || chunkHasUnsavedDirtyState(chunks.target)) {
    return CHUNK_WORK_LANE_REQUIRED_VISIBLE;
  }
  if (
    entityChunkActivityClass(chunks.source) === ChunkActivityClass.PRELOAD ||
    entityChunkActivityClass(chunks.target) === ChunkActivityClass.PRELOAD
  ) {
    return CHUNK_WORK_LANE_PRELOAD;
  }
  return normalizeChunkWorkLane(requestedWorkLane);
}

function lightBoundaryWorkCategory(world, entry, workLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE) {
  const chunks = lightBoundaryChunks(world, entry);
  if (chunkIsExplicitHardScope(chunks.source) || chunkIsExplicitHardScope(chunks.target)) {
    return LIGHT_WORK_CATEGORY_BOUNDARY_REQUIRED;
  }
  if (chunkHasUnsavedDirtyState(chunks.source) || chunkHasUnsavedDirtyState(chunks.target)) {
    return LIGHT_WORK_CATEGORY_DIRTY_SAVE;
  }
  if (
    entityChunkActivityClass(chunks.source) === ChunkActivityClass.PRELOAD ||
    entityChunkActivityClass(chunks.target) === ChunkActivityClass.PRELOAD ||
    normalizeChunkWorkLane(workLane) === CHUNK_WORK_LANE_PRELOAD
  ) {
    return LIGHT_WORK_CATEGORY_PRELOAD;
  }
  return LIGHT_WORK_CATEGORY_REQUIRED_VISIBLE;
}

function discardSkippedLocalLightEntry(world, queueName, entry) {
  if (!world || !entry) return;
  const key = entry.key ?? columnKey(entry.x, entry.z);
  if (queueName === "interactiveSkyLightColumnQueue") {
    world.queuedInteractiveSkyLightColumns.delete(key);
  } else if (queueName === "skyLightColumnQueue") {
    world.queuedSkyLightColumns.delete(key);
  }
}

function chunkReadyForMobSpawning(chunk, { requireTerrainRenderable = false } = {}) {
  if (!chunk || !isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)) return false;
  return !requireTerrainRenderable || chunkTerrainRenderable(chunk);
}

function spawnChunkNeedsRenderableTerrain(cx, cz, activeCenter) {
  if (!activeCenter) return false;

  const center = chunkCoordsForPosition(activeCenter);
  return Math.max(Math.abs(cx - center.cx), Math.abs(cz - center.cz)) <= 1;
}

function isBlockInsideSimulationDistance(x, z, activeCenter, simulationDistance = ENTITY_SIMULATION_DISTANCE) {
  if (!activeCenter) return true;

  const radius = Math.max(0, Math.floor(simulationDistance));
  const { cx, cz } = chunkCoordsForPosition(activeCenter);
  const bx = floorDiv(x, CHUNK_SIZE);
  const bz = floorDiv(z, CHUNK_SIZE);
  return Math.max(Math.abs(bx - cx), Math.abs(bz - cz)) <= radius;
}

function isChunkInsideSimulationDistance(cx, cz, activeCenter, simulationDistance = ENTITY_SIMULATION_DISTANCE) {
  if (!activeCenter) return true;

  const radius = Math.max(0, Math.floor(simulationDistance));
  const center = chunkCoordsForPosition(activeCenter);
  return Math.max(Math.abs(cx - center.cx), Math.abs(cz - center.cz)) <= radius;
}

function collectRetainedChunksOutsideSimulationScope(
  world,
  activeCenter,
  simulationDistance = ENTITY_SIMULATION_DISTANCE,
  out = new Set(),
) {
  if (!world?.chunks || !activeCenter) return out;

  for (const chunk of world.chunks.values()) {
    if (entityChunkActivityClass(chunk) !== ChunkActivityClass.RETAINED) continue;
    if (!isChunkInsideSimulationDistance(chunk.cx, chunk.cz, activeCenter, simulationDistance)) {
      out.add(chunkKey(chunk.cx, chunk.cz));
    }
  }
  return out;
}

function isPassiveMobGroundBlock(blockId) {
  return (
    blockId === BlockId.GRASS_BLOCK ||
    blockId === BlockId.DIRT ||
    blockId === BlockId.PODZOL ||
    blockId === BlockId.MYCELIUM ||
    blockId === BlockId.SNOW
  );
}

const NAVIGATION_DIRECTIONS = Object.freeze([
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]);

function normalizeNavigationTarget(value) {
  return [
    Number.isFinite(value?.[0]) ? value[0] : 0,
    Number.isFinite(value?.[1]) ? value[1] : 0,
    Number.isFinite(value?.[2]) ? value[2] : 0,
  ];
}

function navigationTargetKey(target) {
  const normalized = normalizeNavigationTarget(target);
  return `${Math.floor(normalized[0])},${Math.floor(normalized[1])},${Math.floor(normalized[2])}`;
}

function navigationCellFromPosition(position) {
  const target = normalizeNavigationTarget(position);
  return {
    x: Math.floor(target[0]),
    y: Math.floor(target[1]),
    z: Math.floor(target[2]),
  };
}

function navigationCellKey(x, y, z) {
  return `${x},${y},${z}`;
}

function steerEntityHorizontally(entity, target, speed) {
  const dx = target[0] - entity.position[0];
  const dz = target[2] - entity.position[2];
  const length = Math.hypot(dx, dz);
  if (length < 0.001) return;

  const acceleration = Math.max(0, Number(speed) || 0) * 0.08;
  entity.velocity[0] += dx / length * acceleration;
  entity.velocity[2] += dz / length * acceleration;
}

function clearEntityPath(entity) {
  if (!entity?.data) return;
  entity.data.path = [];
  entity.data.pathIndex = 0;
  entity.data.pathTargetKey = null;
  entity.data.pathExpiresTick = 0;
}

function entityHasNavigationPath(entity) {
  return Array.isArray(entity?.data?.path) && entity.data.path.length > 0;
}

function isEntityPathCacheValid(entity, tick, targetKey) {
  return (
    typeof targetKey === "string" &&
    Array.isArray(entity.data?.path) &&
    entity.data.path.length > 0 &&
    entity.data.pathTargetKey === targetKey &&
    (entity.data.pathExpiresTick ?? 0) >= tick
  );
}

function isEntityPathFailureOnCooldown(entity, tick, targetKey) {
  return (
    entity?.data?.pathFailureTargetKey === targetKey &&
    Number.isFinite(entity.data.pathFailureExpiresTick) &&
    entity.data.pathFailureExpiresTick > tick
  );
}

function recordEntityPathFailure(entity, tick, targetKey, reason = "failed") {
  if (!entity?.data) return;
  entity.data.pathFailureTargetKey = targetKey;
  entity.data.pathFailureExpiresTick = tick + PATH_FAILURE_COOLDOWN_TICKS;
  entity.data.pathFailureReason = reason;
}

function clearEntityPathFailure(entity, targetKey = null) {
  if (!entity?.data) return;
  if (targetKey != null && entity.data.pathFailureTargetKey !== targetKey) return;
  entity.data.pathFailureTargetKey = null;
  entity.data.pathFailureExpiresTick = 0;
  entity.data.pathFailureReason = null;
}

function isNavigationGoalOutsideLocalRadius(from, to) {
  const start = navigationCellFromPosition(from);
  const goal = navigationCellFromPosition(to);
  return (
    Math.abs(goal.x - start.x) > PATHFINDING_RADIUS ||
    Math.abs(goal.z - start.z) > PATHFINDING_RADIUS
  );
}

function buildNavigationPath(previous, startKey, goal, exactTarget) {
  const cells = [];
  let key = navigationCellKey(goal.x, goal.y, goal.z);
  while (key && key !== startKey) {
    const [x, y, z] = key.split(",").map(Number);
    cells.push([x + 0.5, y, z + 0.5]);
    key = previous.get(key);
  }
  cells.reverse();
  if (cells.length > 0) cells[cells.length - 1] = normalizeNavigationTarget(exactTarget);
  return cells;
}

function chunkPriority(dx, dz, priorityDirection = null, priorityContext = null) {
  return scoreChunkPriority(dx, dz, priorityDirection, { priorityContext });
}

function takeBestPriorityQueueEntry(queue, compare, canTake = null, onDiscard = null) {
  let bestIndex = -1;
  for (let index = 0; index < queue.length; index += 1) {
    const entry = queue[index];
    const takeState = canTake ? canTake(entry) : "take";
    if (takeState === "discard") {
      onDiscard?.(entry);
      removeQueueEntryAt(queue, index);
      index -= 1;
      continue;
    }
    if (takeState === false || takeState === "skip") continue;

    if (bestIndex < 0 || compare(entry, queue[bestIndex]) < 0) {
      bestIndex = index;
    }
  }

  if (bestIndex < 0) return null;
  return removeQueueEntryAt(queue, bestIndex) ?? null;
}

function removeQueueEntryAt(queue, index) {
  const entry = queue[index];
  for (let next = index + 1; next < queue.length; next += 1) {
    queue[next - 1] = queue[next];
  }
  queue.length = Math.max(0, queue.length - 1);
  return entry;
}

function compareChunkQueueRequest(a, b) {
  return (
    chunkWorkLanePriority(b?.lane) - chunkWorkLanePriority(a?.lane) ||
    a.priority - b.priority ||
    a.sequence - b.sequence
  );
}

function activeQueueLength(queue, readIndex = 0) {
  return Math.max(0, queue.length - Math.max(0, readIndex || 0));
}

function normalizeQueueBudget(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return Infinity;
  return Math.max(0, Math.floor(number));
}

function normalizeRetentionCap(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return Infinity;
  return Math.max(0, Math.floor(number));
}

function chunkHasRetainedDirtyState(chunk) {
  return Boolean(
    chunk?.dirty ||
    chunk?.lightDirty ||
    chunk?.hasDirtySections?.(SectionDirtyFlag.ALL),
  );
}

function chunkHasUnsavedDirtyState(chunk) {
  return Boolean(
    chunk?.saveDirty ||
    chunk?.hasDirtySections?.(SectionDirtyFlag.SAVE),
  );
}

function createUnloadProtectionReasonCounts() {
  return {
    unsavedDirty: 0,
    requiredVisible: 0,
    requiredWorker: 0,
    policy: 0,
  };
}

function chunkUnloadProtectionDetails(chunk, protectChunk, context = {}) {
  const reasons = {
    unsavedDirty: chunkHasUnsavedDirtyState(chunk),
    requiredVisible: false,
    requiredWorker: false,
    policy: false,
  };

  if (protectChunk) {
    const protection = protectChunk(chunk, context);
    if (protection === true) {
      reasons.policy = true;
    } else if (typeof protection === "string") {
      assignUnloadProtectionReason(reasons, protection);
    } else if (protection && typeof protection === "object") {
      const hadReason = Boolean(
        protection.unsavedDirty ||
        protection.requiredVisible ||
        protection.requiredWorker ||
        protection.reason,
      );
      if (protection.unsavedDirty === true) reasons.unsavedDirty = true;
      if (protection.requiredVisible === true) reasons.requiredVisible = true;
      if (protection.requiredWorker === true) reasons.requiredWorker = true;
      if (protection.policy === true || (protection.protected === true && !hadReason)) {
        reasons.policy = true;
      }
      if (typeof protection.reason === "string") {
        assignUnloadProtectionReason(reasons, protection.reason);
      }
    }
  }

  const protectedFromUnload =
    reasons.unsavedDirty ||
    reasons.requiredVisible ||
    reasons.requiredWorker ||
    reasons.policy;

  return { protected: protectedFromUnload, reasons };
}

function chunkUnloadProtected(chunk, protectChunk, context = {}) {
  return chunkUnloadProtectionDetails(chunk, protectChunk, context).protected;
}

function retainedEvictionBlockedReasonCode(reason) {
  switch (reason) {
    case "none":
      return 0;
    case "all-protected":
      return 12;
    case "unload-budget":
      return 5;
    case "unload-second-pass":
      return 6;
    case "no-candidates":
      return 13;
    case "retained-over-target":
      return 10;
    default:
      return 99;
  }
}

function assignUnloadProtectionReason(reasons, reason) {
  switch (reason) {
    case "unsaved-dirty":
    case "unsavedDirty":
    case "dirty":
      reasons.unsavedDirty = true;
      break;
    case "required-visible":
    case "requiredVisible":
    case "hard-scope":
      reasons.requiredVisible = true;
      break;
    case "required-worker":
    case "requiredWorker":
      reasons.requiredWorker = true;
      break;
    case "policy":
    case "policy-protected":
    default:
      reasons.policy = true;
      break;
  }
}

function addUnloadProtectionReasonCounts(target, details) {
  if (!details?.protected) return;
  if (details.reasons.unsavedDirty) target.unsavedDirty += 1;
  if (details.reasons.requiredVisible) target.requiredVisible += 1;
  if (details.reasons.requiredWorker) target.requiredWorker += 1;
  if (details.reasons.policy) target.policy += 1;
}

function isUnloadProtectedOnlyByUnsavedDirty(details) {
  const reasons = details?.reasons;
  return Boolean(
    details?.protected &&
    reasons?.unsavedDirty &&
    !reasons.requiredVisible &&
    !reasons.requiredWorker &&
    !reasons.policy,
  );
}

function normalizeChunkKeySet(value) {
  if (!value) return null;
  const source = value instanceof Set
    ? value
    : Array.isArray(value)
      ? value
      : null;
  if (!source) return null;

  const keys = new Set();
  for (const entry of source) {
    if (typeof entry === "string") {
      keys.add(entry);
    } else if (entry && Number.isInteger(entry.cx) && Number.isInteger(entry.cz)) {
      keys.add(chunkKey(entry.cx, entry.cz));
    }
  }
  return keys.size > 0 ? keys : null;
}

function normalizeLightQueueLane(lane) {
  return lane === LIGHT_QUEUE_INTERACTIVE ? LIGHT_QUEUE_INTERACTIVE : LIGHT_QUEUE_BACKGROUND;
}

function normalizeChunkWorkLane(lane) {
  return lane === CHUNK_WORK_LANE_PRELOAD
    ? CHUNK_WORK_LANE_PRELOAD
    : CHUNK_WORK_LANE_REQUIRED_VISIBLE;
}

function chunkWorkLanePriority(lane) {
  return normalizeChunkWorkLane(lane) === CHUNK_WORK_LANE_REQUIRED_VISIBLE ? 1 : 0;
}

function promoteChunkWorkLane(currentLane, nextLane) {
  return chunkWorkLanePriority(nextLane) > chunkWorkLanePriority(currentLane)
    ? normalizeChunkWorkLane(nextLane)
    : normalizeChunkWorkLane(currentLane);
}

function countChunkQueueEntriesByLane(entries, lane) {
  const normalizedLane = normalizeChunkWorkLane(lane);
  let count = 0;
  for (const entry of entries || []) {
    if (normalizeChunkWorkLane(entry?.lane) === normalizedLane) count += 1;
  }
  return count;
}

function compactQueue(owner, queueName, readName, force = false) {
  const queue = owner[queueName];
  const readIndex = owner[readName] || 0;
  if (readIndex <= 0) return queue;

  if (readIndex >= queue.length) {
    queue.length = 0;
    owner[readName] = 0;
    return queue;
  }

  if (force || (readIndex >= LIGHT_QUEUE_COMPACT_THRESHOLD && readIndex * 2 >= queue.length)) {
    for (let index = readIndex; index < queue.length; index += 1) {
      queue[index - readIndex] = queue[index];
    }
    queue.length -= readIndex;
    owner[readName] = 0;
  }
  return queue;
}

function dequeueQueue(owner, queueName, readName) {
  const queue = owner[queueName];
  let readIndex = owner[readName] || 0;
  if (readIndex >= queue.length) {
    queue.length = 0;
    owner[readName] = 0;
    return null;
  }

  const entry = queue[readIndex];
  readIndex += 1;
  owner[readName] = readIndex;
  compactQueue(owner, queueName, readName);
  return entry;
}

function dequeueLightQueueEntryByWorkLane(owner, queueName, readName, workLane) {
  const queue = owner[queueName];
  const readIndex = owner[readName] || 0;
  if (readIndex >= queue.length) return null;
  const normalizedLane = normalizeChunkWorkLane(workLane);
  const entry = queue[readIndex];
  if (normalizeChunkWorkLane(entry?.workLane) !== normalizedLane) return null;
  return dequeueQueue(owner, queueName, readName);
}

function enqueueLightQueueEntry(owner, queueName, readName, entry) {
  const queue = owner[queueName];
  const readIndex = owner[readName] || 0;
  const priority = chunkWorkLanePriority(entry?.workLane);
  if (priority <= 0 || readIndex >= queue.length) {
    queue.push(entry);
    return entry;
  }
  if (chunkWorkLanePriority(queue[queue.length - 1]?.workLane) >= priority) {
    queue.push(entry);
    return entry;
  }

  let insertIndex = readIndex;
  while (
    insertIndex < queue.length &&
    chunkWorkLanePriority(queue[insertIndex]?.workLane) >= priority
  ) {
    insertIndex += 1;
  }
  queue.push(queue[queue.length - 1]);
  for (let index = queue.length - 2; index > insertIndex; index -= 1) {
    queue[index] = queue[index - 1];
  }
  queue[insertIndex] = entry;
  return entry;
}

function moveQueueEntryToWorkLanePosition(queue, index, readIndex) {
  if (index <= readIndex) return;
  const entry = queue[index];
  const priority = chunkWorkLanePriority(entry?.workLane);
  let insertIndex = readIndex;
  while (
    insertIndex < index &&
    chunkWorkLanePriority(queue[insertIndex]?.workLane) >= priority
  ) {
    insertIndex += 1;
  }
  if (insertIndex >= index) return;
  for (let current = index; current > insertIndex; current -= 1) {
    queue[current] = queue[current - 1];
  }
  queue[insertIndex] = entry;
}

function filterQueue(owner, queueName, readName, keepEntry) {
  const queue = owner[queueName];
  const readIndex = owner[readName] || 0;
  let writeIndex = 0;
  for (let index = readIndex; index < queue.length; index += 1) {
    const entry = queue[index];
    if (!keepEntry(entry)) continue;
    queue[writeIndex] = entry;
    writeIndex += 1;
  }
  queue.length = writeIndex;
  owner[readName] = 0;
  return queue;
}

function shouldDespawnHostileMob(entity, activeCenter) {
  if (!activeCenter) return false;
  const dx = entity.position[0] - activeCenter[0];
  const dz = entity.position[2] - activeCenter[2];
  return dx * dx + dz * dz > HOSTILE_MOB_DESPAWN_DISTANCE * HOSTILE_MOB_DESPAWN_DISTANCE;
}

function isBlockBreakableByExplosion(blockId) {
  if (blockId === BlockId.AIR) return false;
  const block = getBlock(blockId);
  if (!block || block.fluid) return false;
  if (!Number.isFinite(block.hardness) || !Number.isFinite(block.resistance)) return false;
  return block.resistance < 600;
}

function explosionDamageForImpact(impact, radius) {
  const clampedImpact = Math.max(0, Math.min(1, Number(impact) || 0));
  const normalizedRadius = Math.max(0, Number(radius) || 0);
  return Math.floor(((clampedImpact * clampedImpact + clampedImpact) / 2) * 8 * normalizedRadius + 1);
}

function isHostileSpawnBiomeBlocked(biomeId) {
  return [BiomeId.OCEAN, BiomeId.DEEP_OCEAN, BiomeId.MUSHROOM_ISLAND].includes(biomeId);
}

function hostileSpawnWeightForBiome(mobType, biome, y) {
  let weight = getHostileMobSpawnWeight(mobType);
  if (weight <= 0) return 0;

  switch (mobType) {
    case HostileMobType.SLIME:
      if (biome.id === BiomeId.SWAMP) weight *= 4;
      else if (y < 40) weight *= 2;
      else weight *= 0.35;
      break;
    case HostileMobType.WITCH:
      if (biome.id === BiomeId.SWAMP) weight *= 4;
      else weight *= 0.5;
      break;
    case HostileMobType.ENDERMAN:
      if (biome.category === BiomeCategory.DRY_WARM || biome.id === BiomeId.EXTREME_HILLS) weight *= 1.5;
      break;
    case HostileMobType.SPIDER:
      if ([BiomeId.FOREST, BiomeId.ROOFED_FOREST, BiomeId.JUNGLE, BiomeId.SWAMP].includes(biome.id)) weight *= 1.35;
      break;
    default:
      break;
  }

  return weight;
}

function selectHostileMobTypeForSpawn(seed, x, y, z, attempt, biome) {
  let totalWeight = 0;
  const weighted = [];
  for (const mobType of getHostileMobTypes()) {
    const weight = hostileSpawnWeightForBiome(mobType, biome, y);
    if (weight <= 0) continue;
    totalWeight += weight;
    weighted.push({ mobType, totalWeight });
  }

  if (weighted.length === 0) return HostileMobType.ZOMBIE;

  const roll = hash2(x, z, seed + attempt * 251 + 7301) * totalWeight;
  for (const entry of weighted) {
    if (roll < entry.totalWeight) return entry.mobType;
  }
  return weighted[weighted.length - 1].mobType;
}

function createHostileSpawnResult() {
  return {
    spawned: 0,
    checked: 0,
    attempts: 0,
    skippedBiome: 0,
    blockedByCrowding: 0,
    failedPlacement: 0,
    spawnedByType: {},
  };
}

function addHostileSpawnTypeCount(stats, mobType, count = 1) {
  if (!stats.spawnedByType || typeof stats.spawnedByType !== "object") stats.spawnedByType = {};
  stats.spawnedByType[mobType] = (stats.spawnedByType[mobType] ?? 0) + count;
}

function isMetadataBitSet(metadata, bit) {
  return (normalizeBlockMetadata(metadata) & bit) === bit;
}

function toggleMetadataBit(metadata, bit) {
  return normalizeBlockMetadata(metadata) ^ bit;
}

function isPowerableBlock(blockId) {
  return blockId === BlockId.STONE_BUTTON ||
    blockId === BlockId.LEVER ||
    blockId === BlockId.STONE_PRESSURE_PLATE;
}

function isInteractiveBlock(blockId) {
  return blockId === BlockId.OAK_DOOR || isPowerableBlock(blockId);
}

function isDoorUpperHalf(metadata) {
  return isMetadataBitSet(metadata, DOOR_UPPER_METADATA);
}

function isRedstoneWire(blockId) {
  return blockId === BlockId.REDSTONE_WIRE;
}

function isRedstoneLamp(blockId) {
  return blockId === BlockId.REDSTONE_LAMP || blockId === BlockId.LIT_REDSTONE_LAMP;
}

function isRedstoneSourceBlock(blockId) {
  return blockId === BlockId.REDSTONE_TORCH ||
    blockId === BlockId.LEVER ||
    blockId === BlockId.STONE_BUTTON ||
    blockId === BlockId.STONE_PRESSURE_PLATE;
}

function isRedstoneReactiveBlock(blockId) {
  return blockId === BlockId.OAK_DOOR || isRedstoneLamp(blockId);
}

function isRedstoneComponent(blockId) {
  return isRedstoneWire(blockId) ||
    isRedstoneSourceBlock(blockId) ||
    isRedstoneReactiveBlock(blockId);
}

function isRedstoneTickBlock(blockId) {
  return isRedstoneWire(blockId) ||
    blockId === BlockId.REDSTONE_TORCH ||
    isRedstoneReactiveBlock(blockId);
}

function redstoneOutputPowerForState(state) {
  if (state.id === BlockId.REDSTONE_TORCH) return REDSTONE_MAX_POWER;
  if (isPowerableBlock(state.id) && isMetadataBitSet(state.metadata, INTERACTABLE_POWERED_METADATA)) {
    return REDSTONE_MAX_POWER;
  }
  if (state.id === BlockId.REDSTONE_WIRE) return Math.max(0, Math.min(REDSTONE_MAX_POWER, state.metadata | 0));
  return 0;
}

function playerIntersectsPlate(player, x, y, z) {
  const radius = Math.max(0.1, Number(player?.radius) || 0.3);
  const px = Number(player?.position?.[0]);
  const py = Number(player?.position?.[1]);
  const pz = Number(player?.position?.[2]);
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) return false;
  return (
    px + radius > x &&
    px - radius < x + 1 &&
    pz + radius > z &&
    pz - radius < z + 1 &&
    py >= y &&
    py <= y + 1.25
  );
}

export class World {
  constructor(seed = Date.now() & 0x7fffffff, options = {}) {
    this.seed = seed;
    this.loadedWorldgenVersion = WORLDGEN_VERSION;
    this.loadedWorldgenSaveCompatibilityPolicy = WORLDGEN_SAVE_COMPATIBILITY_POLICY;
    this.structureGenerationEnabled = options?.structures !== false;
    this.terrainQuality = normalizeTerrainQuality(
      options?.terrainQuality ?? options?.worldgenSettings?.terrainQuality ?? options?.worldgen?.terrainQuality,
    );
    this.worldgenSettings = terrainQualityWorldgenSettings(this.terrainQuality);
    this.chunks = new Map();
    this.renderLatencyFrame = 0;
    this.editRenderLatencyChunks = new Set();
    this.modifications = new Map();
    this.biomeModifications = new Map();
    this.caveSystemCache = new Map();
    this.lakeCandidateCache = new Map();
    this.retainedChunkFrames = new Map();
    this.spawnEvaluation = null;
    this.blockEntityData = new Map();
    this.chunkSectionRecords = new Map();
    this.dirtyChunkSectionKeys = new Set();
    this.dirtyChunkSectionFirstSeenMs = new Map();
    this.generationQueue = [];
    this.queuedGenerationChunks = new Map();
    this.decorationQueue = [];
    this.queuedDecorationChunks = new Map();
    this.saveQueue = [];
    this.queuedSaveSections = new Map();
    this.inFlightSaveSections = new Map();
    this.retainedCleanupSavePriorityChunkKeys = new Set();
    this.lastSaveStats = createSaveStats();
    this.lastQueueWorkStats = {
      generationBudget: 0,
      generationProcessed: 0,
      decorationBudget: 0,
      decorationProcessed: 0,
      lightingBudget: 0,
      lightingProcessed: 0,
      unloadBudget: 0,
      unloadProcessed: 0,
      unloadMarked: 0,
      unloadRemoved: 0,
      unloadEntitiesRemoved: 0,
      unloadEntitiesRemovedHardUnload: 0,
      unloadEntitiesRemovedRetainedEviction: 0,
    };
    this.lastGenerationArtifactStats = createGenerationArtifactStats();
    this.lastUnloadStats = {
      budget: 0,
      processed: 0,
      marked: 0,
      removed: 0,
      queue: 0,
      retainedChunks: 0,
      retainedUsefulChunks: 0,
      retainedEstimatedBytes: 0,
      retainedOverCap: 0,
      retainedMemoryOverCapBytes: 0,
      retainedResourceReleases: 0,
      retainedEvictionQueue: 0,
      retainedProtectedChunks: 0,
      retainedEvictionProtected: 0,
      retainedEvictionBlockedReason: "none",
      retainedEvictionBlockedReasonCode: 0,
      retainedEvictionBlockedCount: 0,
      retainedCleanupSavePriorityChunks: 0,
      retainedCleanupSavePriorityRecords: 0,
      protectedChunks: 0,
      protectedByReason: createUnloadProtectionReasonCounts(),
      retainedProtectedByReason: createUnloadProtectionReasonCounts(),
      protectedUnsavedDirtyChunks: 0,
      protectedRequiredVisibleChunks: 0,
      protectedRequiredWorkerChunks: 0,
      protectedPolicyChunks: 0,
      retainedProtectedUnsavedDirtyChunks: 0,
      retainedProtectedRequiredVisibleChunks: 0,
      retainedProtectedRequiredWorkerChunks: 0,
      retainedProtectedPolicyChunks: 0,
      retainedEvictionProcessed: 0,
      retainedEvictionMarked: 0,
      retainedEvictionRemoved: 0,
      entitiesRemoved: 0,
      entitiesRemovedHardUnload: 0,
      entitiesRemovedRetainedEviction: 0,
    };
    this.chunkRequestSequence = 0;
    this.chunkDecorationSequence = 0;
    this.chunkSaveSequence = 0;
    this.chunkScopeGeneration = 0;
    this.entities = new Map();
    this.entitiesByChunk = new Map();
    this.entityIdsByType = new Map();
    this.entityIdCounter = 0;
    this.entityTickList = [];
    this.entityRetainedTickChunkKeys = new Set();
    this.entityRetainedSkippedChunkKeys = new Set();
    this.droppedItemGcQueue = [];
    this.droppedItemGcQueueRead = 0;
    this.droppedItemGcQueuedIds = new Set();
    this.lastDroppedItemGcStats = createDroppedItemGcStats();
    this.entityDeathEvents = [];
    this.activeSimulationChunks = [];
    this.entityUpdateOptions = {
      activeCenter: null,
      entitySimulationDistance: ENTITY_SIMULATION_DISTANCE,
      player: null,
      gameMode: undefined,
      difficulty: undefined,
      hostileMobsEnabled: true,
      droppedItemGcBudget: DROPPED_ITEM_GC_CHECKS_PER_TICK,
    };
    this.entityTickContext = {
      world: this,
      dt: 0,
      player: null,
      hostileMobsEnabled: true,
      rules: {
        gameMode: undefined,
        difficulty: undefined,
      },
    };
    this.entityRenderContext = {
      world: this,
    };
    this.scheduledBlockTickUpdateOptions = {
      activeCenter: null,
      simulationDistance: ENTITY_SIMULATION_DISTANCE,
    };
    this.passiveMobSpawnOptions = {
      simulationDistance: ENTITY_SIMULATION_DISTANCE,
    };
    this.hostileMobSpawnOptions = {
      budget: HOSTILE_MOB_SPAWN_BUDGET,
      gameMode: undefined,
      difficulty: undefined,
      enabled: true,
      simulationDistance: ENTITY_SIMULATION_DISTANCE,
    };
    this.spawnedPassiveMobChunks = new Set();
    this.pathfindingJobsRemaining = PATHFINDING_JOBS_PER_TICK;
    this.cachedEntityPathIds = new Set();
    this.cachedEntityPathCount = 0;
    this.lastNavigationStats = {
      budget: PATHFINDING_JOBS_PER_TICK,
      jobs: 0,
      cacheHits: 0,
      direct: 0,
      failed: 0,
      skipped: 0,
      skippedBudget: 0,
      skippedFailedCooldown: 0,
      skippedTooFar: 0,
      pathCacheChecks: 0,
      pathCacheCleaned: 0,
      cachedPaths: 0,
    };
    this.lastEntityStats = {
      total: 0,
      active: 0,
      inactive: 0,
      chunkCells: 0,
      ticked: 0,
      removed: 0,
      droppedItemGc: { ...this.lastDroppedItemGcStats },
      droppedItemGcTotal: 0,
      droppedItemGcChecked: 0,
      droppedItemGcEligible: 0,
      droppedItemGcRemoved: 0,
      droppedItemGcSkippedByBudget: 0,
      droppedItemGcOldestAgeTicks: 0,
      droppedItemGcOldestAgeSeconds: 0,
      chunkUnloadRemoved: 0,
      chunkUnloadHardRemoved: 0,
      chunkUnloadRetainedRemoved: 0,
    };
    this.lastEntityRenderStats = {
      rendered: 0,
      skippedTerrainNotDrawable: 0,
      skippedPreloadChunk: 0,
      skippedRetainedChunk: 0,
    };
    this.lastSimulationStats = {
      skippedRetainedChunks: 0,
      retainedTickedChunks: 0,
    };
    this.lastExplosionStats = {
      active: false,
      source: "none",
      x: 0,
      y: 0,
      z: 0,
      radius: 0,
      damageRadius: 0,
      blocksDestroyed: 0,
      blockDrops: 0,
      entitiesDamaged: 0,
    };
    this.lastHostileSpawnStats = {
      spawned: 0,
      despawned: 0,
      checked: 0,
      attempts: 0,
      skippedBiome: 0,
      blockedByCrowding: 0,
      failedPlacement: 0,
      cap: HOSTILE_MOB_WORLD_CAP,
      total: 0,
      spawnedByType: {},
    };
    this.lightUpdateQueue = [];
    this.lightUpdateQueueRead = 0;
    this.queuedLightSections = new Set();
    this.interactiveLightUpdateQueue = [];
    this.interactiveLightUpdateQueueRead = 0;
    this.queuedInteractiveLightSections = new Set();
    this.pendingLightSections = new Set();
    this.blockLightIncreaseQueue = [];
    this.blockLightIncreaseQueueRead = 0;
    this.blockLightRemovalQueue = [];
    this.blockLightRemovalQueueRead = 0;
    this.skyLightIncreaseQueue = [];
    this.skyLightIncreaseQueueRead = 0;
    this.skyLightRemovalQueue = [];
    this.skyLightRemovalQueueRead = 0;
    this.skyLightColumnQueue = [];
    this.skyLightColumnQueueRead = 0;
    this.queuedSkyLightColumns = new Set();
    this.interactiveBlockLightIncreaseQueue = [];
    this.interactiveBlockLightIncreaseQueueRead = 0;
    this.interactiveBlockLightRemovalQueue = [];
    this.interactiveBlockLightRemovalQueueRead = 0;
    this.interactiveSkyLightIncreaseQueue = [];
    this.interactiveSkyLightIncreaseQueueRead = 0;
    this.interactiveSkyLightRemovalQueue = [];
    this.interactiveSkyLightRemovalQueueRead = 0;
    this.interactiveSkyLightColumnQueue = [];
    this.interactiveSkyLightColumnQueueRead = 0;
    this.queuedInteractiveSkyLightColumns = new Set();
    this.lightBoundaryQueue = [];
    this.lightBoundaryQueueRead = 0;
    this.interactiveLightBoundaryQueue = [];
    this.interactiveLightBoundaryQueueRead = 0;
    this.deferredLightBoundaryQueue = [];
    this.deferredLightBoundaryQueueRead = 0;
    this.queuedLightBoundaries = new Set();
    this.activeLightQueueLane = LIGHT_QUEUE_BACKGROUND;
    this.activeChunkWorkLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
    this.lastProcessedLightWorkLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
    this.lastProcessedLightWorkCategory = LIGHT_WORK_CATEGORY_REQUIRED_VISIBLE;
    this.nextLightQueuePhaseByLane = {
      [LIGHT_QUEUE_BACKGROUND]: LIGHT_QUEUE_PHASE_SECTION,
      [LIGHT_QUEUE_INTERACTIVE]: LIGHT_QUEUE_PHASE_SECTION,
    };
    this.staleLightBoundaryEntries = 0;
    this.skippedInactiveLightEntries = 0;
    this.localLightPropagationRuns = 0;
    this.fullRecoveryRelights = 0;
    this.lastFullRecoveryRelightReason = "";
    this.lastLightStats = {
      queue: 0,
      sectionQueue: 0,
      blockQueue: 0,
      skyQueue: 0,
      boundaryQueue: 0,
      activeBoundaryQueue: 0,
      deferredBoundaryQueue: 0,
      inactiveBoundaryQueue: 0,
      lightSourceListSize: 0,
      staleBoundaryEntries: 0,
      skippedInactiveTotal: 0,
      localPropagationRuns: 0,
      fullRecoveryRelights: 0,
      fullRecoveryRelightReason: "",
      dirtyChunks: 0,
      dirtySections: 0,
      processed: 0,
      processedNodes: 0,
      processedSections: 0,
      processedBlockNodes: 0,
      processedSkyNodes: 0,
      processedInteractive: 0,
      processedBackground: 0,
      processedRequiredVisible: 0,
      processedPreload: 0,
      processedInteractiveNodes: 0,
      processedBackgroundNodes: 0,
      skippedInactive: 0,
      skippedPreload: 0,
      skippedRetained: 0,
      boundaryHardScopeRuns: 0,
    };
    this.timeTicks = Math.floor(WORLD_TICKS_PER_DAY * 0.23);
    this.weatherActive = false;
    this.weatherSequence = 0;
    this.weatherDurationTicks = weatherDurationTicks(this.seed, this.weatherActive, this.weatherSequence);
    this.weatherTicksRemaining = this.weatherDurationTicks;
    this.weatherIntensity = 0;
    this.simulationTick = 0;
    this.cropGrowthRandom = typeof options?.cropGrowthRandom === "function"
      ? options.cropGrowthRandom
      : null;
    this.scheduledBlockTickQueue = [];
    this.queuedScheduledBlockTicks = new Set();
    this.scheduledBlockTickSequence = 0;
    this.scheduledBlockTickHandlers = new Map();
    this.lastScheduledBlockTickStats = {
      queue: 0,
      processed: 0,
      skipped: 0,
      due: 0,
      activeDue: 0,
      inactiveDue: 0,
      inactive: 0,
    };
    this.lastBlockEntityStats = {
      totalChunks: 0,
      activeChunks: 0,
      inactiveChunks: 0,
      ticked: 0,
      updated: 0,
    };
    this.registerDefaultScheduledBlockTickHandlers();
  }

  update(dt, options = {}) {
    this.setTimeTicks(this.timeTicks + dt / DAY_LENGTH_SECONDS * WORLD_TICKS_PER_DAY);
    this.advanceWeather(dt);
    this.simulationTick += 1;
    const blockEntitySimulationDistance = options.blockEntitySimulationDistance ?? options.entitySimulationDistance;
    const entitySimulationDistance = options.entitySimulationDistance;
    const scheduledBlockTickOptions = this.scheduledBlockTickUpdateOptions;
    scheduledBlockTickOptions.activeCenter = options.activeCenter;
    scheduledBlockTickOptions.simulationDistance = blockEntitySimulationDistance;
    this.processScheduledBlockTicks(options.scheduledBlockTickBudget, scheduledBlockTickOptions);
    this.tickBlockEntities(dt, options);
    this.beginNavigationTick(options.pathfindingBudget ?? PATHFINDING_JOBS_PER_TICK);
    const hostileMobsEnabled = shouldSpawnHostileMobs(options.gameMode, options.difficulty);
    const entityUpdateOptions = this.entityUpdateOptions;
    entityUpdateOptions.activeCenter = options.activeCenter;
    entityUpdateOptions.entitySimulationDistance = options.entitySimulationDistance;
    entityUpdateOptions.player = options.player;
    entityUpdateOptions.gameMode = options.gameMode;
    entityUpdateOptions.difficulty = options.difficulty;
    entityUpdateOptions.hostileMobsEnabled = hostileMobsEnabled;
    entityUpdateOptions.droppedItemGcBudget = options.droppedItemGcBudget ?? DROPPED_ITEM_GC_CHECKS_PER_TICK;
    this.tickEntities(dt, entityUpdateOptions);
    this.updatePressurePlatesAround(options.activeCenter, options.player);
    const passiveMobSpawnOptions = this.passiveMobSpawnOptions;
    passiveMobSpawnOptions.simulationDistance = entitySimulationDistance;
    this.spawnPassiveMobsAround(
      options.activeCenter,
      options.passiveMobSpawnBudget ?? PASSIVE_MOB_SPAWN_BUDGET,
      passiveMobSpawnOptions,
    );
    const hostileMobSpawnOptions = this.hostileMobSpawnOptions;
    hostileMobSpawnOptions.budget = options.hostileMobSpawnBudget ?? HOSTILE_MOB_SPAWN_BUDGET;
    hostileMobSpawnOptions.gameMode = options.gameMode;
    hostileMobSpawnOptions.difficulty = options.difficulty;
    hostileMobSpawnOptions.enabled = hostileMobsEnabled;
    hostileMobSpawnOptions.simulationDistance = entitySimulationDistance;
    this.spawnHostileMobsAround(options.activeCenter, hostileMobSpawnOptions);
    scheduledBlockTickOptions.activeCenter = null;
    entityUpdateOptions.activeCenter = null;
    entityUpdateOptions.player = null;
    this.entityTickContext.player = null;
  }

  get timeOfDay() {
    return ((this.timeTicks % WORLD_TICKS_PER_DAY) + WORLD_TICKS_PER_DAY) % WORLD_TICKS_PER_DAY / WORLD_TICKS_PER_DAY;
  }

  set timeOfDay(value) {
    const normalized = Number.isFinite(value) ? value : 0;
    this.timeTicks = (((normalized % 1) + 1) % 1) * WORLD_TICKS_PER_DAY;
  }

  setTimeTicks(ticks) {
    const value = Number.isFinite(ticks) ? ticks : 0;
    this.timeTicks = ((value % WORLD_TICKS_PER_DAY) + WORLD_TICKS_PER_DAY) % WORLD_TICKS_PER_DAY;
  }

  advanceWeather(dt) {
    const tickDelta = Math.max(0, Number(dt) || 0) / DAY_LENGTH_SECONDS * WORLD_TICKS_PER_DAY;
    if (tickDelta <= 0) return;

    this.weatherTicksRemaining -= tickDelta;
    while (this.weatherTicksRemaining <= 0) {
      this.weatherActive = !this.weatherActive;
      this.weatherSequence += 1;
      this.weatherDurationTicks = weatherDurationTicks(
        this.seed,
        this.weatherActive,
        this.weatherSequence,
      );
      this.weatherTicksRemaining += this.weatherDurationTicks;
    }

    const targetIntensity = this.weatherActive ? 1 : 0;
    const transitionStep = Math.min(1, tickDelta / WEATHER_TRANSITION_TICKS);
    if (this.weatherIntensity < targetIntensity) {
      this.weatherIntensity = Math.min(targetIntensity, this.weatherIntensity + transitionStep);
    } else if (this.weatherIntensity > targetIntensity) {
      this.weatherIntensity = Math.max(targetIntensity, this.weatherIntensity - transitionStep);
    }
  }

  setWeather({
    active = this.weatherActive,
    ticksRemaining = null,
    durationTicks = null,
    intensity = null,
    sequence = this.weatherSequence,
  } = {}) {
    this.weatherActive = Boolean(active);
    this.weatherSequence = Math.max(0, Math.floor(Number.isFinite(sequence) ? sequence : this.weatherSequence));
    this.weatherDurationTicks = normalizeWeatherTicks(
      durationTicks,
      weatherDurationTicks(this.seed, this.weatherActive, this.weatherSequence),
    );
    this.weatherTicksRemaining = normalizeWeatherTicks(ticksRemaining, this.weatherDurationTicks);
    this.weatherIntensity = normalizeWeatherIntensity(
      intensity,
      this.weatherActive ? 1 : 0,
    );
  }

  getWeatherIntensity() {
    return normalizeWeatherIntensity(this.weatherIntensity, this.weatherActive ? 1 : 0);
  }

  getStormSkyFactor() {
    return Math.max(0.45, 1 - this.getWeatherIntensity() * WEATHER_SKY_DARKENING);
  }

  getWeatherState(out = null) {
    const intensity = this.getWeatherIntensity();
    const state = out ?? {};
    state.version = WEATHER_VERSION;
    state.active = this.weatherActive;
    state.precipitation = intensity > 0.02;
    state.intensity = intensity;
    state.ticksRemaining = Math.ceil(Math.max(0, this.weatherTicksRemaining));
    state.durationTicks = Math.ceil(Math.max(1, this.weatherDurationTicks));
    state.sequence = this.weatherSequence;
    state.skyFactor = this.getStormSkyFactor();
    return state;
  }

  getSunAngle() {
    return this.timeOfDay * Math.PI * 2;
  }

  getSkyBrightness() {
    const daylight = Math.sin(this.getSunAngle()) * 0.5 + 0.55;
    return Math.max(0.05, Math.min(1, daylight) * this.getStormSkyFactor());
  }

  getAmbientBrightness() {
    return 0.04 + this.getSkyBrightness() * 0.16;
  }

  getSkyColor(out = null) {
    const daylight = this.getSkyBrightness();
    const storm = this.getWeatherIntensity();
    const color = out ?? [];
    color[0] = (0.33 * daylight + 0.015) * (1 - storm * 0.22) + storm * 0.08;
    color[1] = (0.56 * daylight + 0.02) * (1 - storm * 0.2) + storm * 0.09;
    color[2] = (0.86 * daylight + 0.04) * (1 - storm * 0.18) + storm * 0.1;
    return color;
  }

  getFogColor(out = null) {
    const daylight = this.getSkyBrightness();
    const storm = this.getWeatherIntensity();
    const color = out ?? [];
    color[0] = (0.31 * daylight + 0.018) * (1 - storm * 0.28) + storm * 0.09;
    color[1] = (0.52 * daylight + 0.024) * (1 - storm * 0.25) + storm * 0.1;
    color[2] = (0.78 * daylight + 0.04) * (1 - storm * 0.22) + storm * 0.11;
    return color;
  }

  getMobSpawningLightContext(x, y, z) {
    const weather = this.getWeatherState();
    const skyBrightness = this.getSkyBrightness();
    const skyLight = this.getSkyLight(x, y, z);
    const blockLight = this.getBlockLight(x, y, z);
    const effectiveSkyLight = Math.floor(skyLight * skyBrightness);
    const effectiveLight = Math.max(blockLight, effectiveSkyLight);
    return {
      timeTicks: this.timeTicks,
      timeOfDay: this.timeOfDay,
      skyBrightness,
      weatherIntensity: weather.intensity,
      storming: weather.precipitation,
      skyLight,
      blockLight,
      effectiveSkyLight,
      effectiveLight,
      hostileLightLimit: HOSTILE_MOB_LIGHT_LIMIT,
      canSpawnHostileByLight: effectiveLight <= HOSTILE_MOB_LIGHT_LIMIT,
      isNight: skyBrightness < 0.35,
    };
  }

  getEntityRenderLightContext(x, y, z) {
    const sampleX = Math.floor(Number(x) || 0);
    const sampleY = Math.floor(Number(y) || 0);
    const sampleZ = Math.floor(Number(z) || 0);
    const skyBrightness = this.getSkyBrightness();
    const ambientBrightness = this.getAmbientBrightness();
    const skyLight = clampLightLevel(this.getSkyLight(sampleX, sampleY, sampleZ));
    const blockLight = clampLightLevel(this.getBlockLight(sampleX, sampleY, sampleZ));
    const effectiveSkyLight = (skyLight / 15) * skyBrightness;
    const effectiveBlockLight = blockLight / 15;
    const brightness = Math.max(ambientBrightness, effectiveSkyLight, effectiveBlockLight);

    return {
      skyBrightness,
      ambientBrightness,
      skyLight,
      blockLight,
      effectiveSkyLight,
      effectiveBlockLight,
      brightness: Math.max(0, Math.min(1, brightness)),
    };
  }

  registerScheduledBlockTickHandler(blockId, handler) {
    if (!Number.isInteger(blockId) || typeof handler !== "function") return false;
    this.scheduledBlockTickHandlers.set(blockId, handler);
    return true;
  }

  unregisterScheduledBlockTickHandler(blockId) {
    return this.scheduledBlockTickHandlers.delete(blockId);
  }

  scheduleBlockTick(x, y, z, delayTicks = 1, options = {}) {
    const bx = normalizeBlockCoord(x);
    const by = normalizeBlockCoord(y);
    const bz = normalizeBlockCoord(z);
    if (bx == null || by == null || bz == null || by < 0 || by >= WORLD_HEIGHT) return false;
    if (this.scheduledBlockTickQueue.length >= MAX_SCHEDULED_BLOCK_TICKS) return false;

    const blockId = Number.isInteger(options.blockId) ? options.blockId : this.getBlock(bx, by, bz);
    const dueTick = this.simulationTick + normalizeTickDelay(delayTicks);
    const key = scheduledBlockTickKey(bx, by, bz, dueTick, blockId);
    if (this.queuedScheduledBlockTicks.has(key)) return false;

    const priority = Number.isFinite(options.priority) ? Math.floor(options.priority) : 0;
    this.scheduledBlockTickSequence += 1;
    this.scheduledBlockTickQueue.push({
      key,
      x: bx,
      y: by,
      z: bz,
      blockId,
      dueTick,
      priority,
      sequence: this.scheduledBlockTickSequence,
    });
    this.queuedScheduledBlockTicks.add(key);
    return true;
  }

  processScheduledBlockTicks(maxTicks = SCHEDULED_BLOCK_TICKS_PER_SIMULATION_TICK, {
    activeCenter = null,
    simulationDistance = ENTITY_SIMULATION_DISTANCE,
  } = {}) {
    const budget = Math.max(0, Math.floor(Number.isFinite(maxTicks) ? maxTicks : SCHEDULED_BLOCK_TICKS_PER_SIMULATION_TICK));
    if (budget <= 0 || this.scheduledBlockTickQueue.length === 0) {
      const dueStats = this.countDueScheduledBlockTicks({ activeCenter, simulationDistance });
      this.lastScheduledBlockTickStats = {
        queue: this.scheduledBlockTickQueue.length,
        processed: 0,
        skipped: 0,
        due: dueStats.due,
        activeDue: dueStats.activeDue,
        inactiveDue: dueStats.inactiveDue,
        inactive: dueStats.inactive,
      };
      return 0;
    }

    this.scheduledBlockTickQueue.sort(compareScheduledBlockTicks);

    let processed = 0;
    let skipped = 0;
    let attempted = 0;
    for (let index = 0; index < this.scheduledBlockTickQueue.length && attempted < budget;) {
      const entry = this.scheduledBlockTickQueue[index];
      if (entry.dueTick > this.simulationTick) break;

      if (!this.hasLoadedChunkAt(entry.x, entry.z)) {
        index += 1;
        continue;
      }

      if (!isBlockInsideSimulationDistance(entry.x, entry.z, activeCenter, simulationDistance)) {
        index += 1;
        continue;
      }

      removeQueueEntryAt(this.scheduledBlockTickQueue, index);
      this.queuedScheduledBlockTicks.delete(entry.key);
      attempted += 1;

      if (this.runScheduledBlockTick(entry)) {
        processed += 1;
      } else {
        skipped += 1;
      }
    }

    const dueStats = this.countDueScheduledBlockTicks({ activeCenter, simulationDistance });
    this.lastScheduledBlockTickStats = {
      queue: this.scheduledBlockTickQueue.length,
      processed,
      skipped,
      due: dueStats.due,
      activeDue: dueStats.activeDue,
      inactiveDue: dueStats.inactiveDue,
      inactive: dueStats.inactive,
    };
    return processed;
  }

  runScheduledBlockTick(entry) {
    if (this.getBlock(entry.x, entry.y, entry.z) !== entry.blockId) return false;

    const handler = this.scheduledBlockTickHandlers.get(entry.blockId);
    if (!handler) return false;

    return handler({
      world: this,
      x: entry.x,
      y: entry.y,
      z: entry.z,
      blockId: entry.blockId,
      dueTick: entry.dueTick,
      simulationTick: this.simulationTick,
    }) !== false;
  }

  hasLoadedChunkAt(x, z) {
    return this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)) != null;
  }

  countDueScheduledBlockTicks({
    activeCenter = null,
    simulationDistance = ENTITY_SIMULATION_DISTANCE,
  } = {}) {
    let due = 0;
    let activeDue = 0;
    let inactiveDue = 0;
    for (const entry of this.scheduledBlockTickQueue) {
      if (entry.dueTick > this.simulationTick) continue;
      due += 1;
      if (isBlockInsideSimulationDistance(entry.x, entry.z, activeCenter, simulationDistance)) {
        activeDue += 1;
      } else {
        inactiveDue += 1;
      }
    }
    return {
      due,
      activeDue,
      inactiveDue,
      inactive: this.scheduledBlockTickQueue.length - activeDue,
    };
  }

  getScheduledBlockTickStats() {
    return {
      ...this.lastScheduledBlockTickStats,
      queue: this.scheduledBlockTickQueue.length,
      max: MAX_SCHEDULED_BLOCK_TICKS,
    };
  }

  registerDefaultScheduledBlockTickHandlers() {
    this.registerScheduledBlockTickHandler(BlockId.WATER, ({ x, y, z }) => this.tickFluidBlock(x, y, z, BlockId.WATER));
    this.registerScheduledBlockTickHandler(BlockId.LAVA, ({ x, y, z }) => this.tickFluidBlock(x, y, z, BlockId.LAVA));
    this.registerScheduledBlockTickHandler(BlockId.FARMLAND, ({ x, y, z }) => this.tickFarmlandBlock(x, y, z));
    this.registerScheduledBlockTickHandler(BlockId.WHEAT_CROP, ({ x, y, z }) => this.tickWheatCropBlock(x, y, z));
    this.registerScheduledBlockTickHandler(BlockId.STONE_BUTTON, ({ x, y, z }) => this.releasePoweredBlock(x, y, z, BlockId.STONE_BUTTON));
    this.registerScheduledBlockTickHandler(BlockId.STONE_PRESSURE_PLATE, ({ x, y, z }) => this.releasePoweredBlock(x, y, z, BlockId.STONE_PRESSURE_PLATE));
    this.registerScheduledBlockTickHandler(BlockId.TORCH, ({ x, y, z }) => this.tickTorchBlock(x, y, z, BlockId.TORCH));
    this.registerScheduledBlockTickHandler(BlockId.REDSTONE_WIRE, ({ x, y, z }) => this.tickRedstoneWireBlock(x, y, z));
    this.registerScheduledBlockTickHandler(BlockId.REDSTONE_TORCH, ({ x, y, z }) => this.tickRedstoneTorchBlock(x, y, z));
    this.registerScheduledBlockTickHandler(BlockId.OAK_DOOR, ({ x, y, z }) => this.tickRedstoneDoorBlock(x, y, z));
    this.registerScheduledBlockTickHandler(BlockId.REDSTONE_LAMP, ({ x, y, z }) => this.tickRedstoneLampBlock(x, y, z));
    this.registerScheduledBlockTickHandler(BlockId.LIT_REDSTONE_LAMP, ({ x, y, z }) => this.tickRedstoneLampBlock(x, y, z));
  }

  scheduleFluidTick(x, y, z, id = this.getBlock(x, y, z), delayTicks = fluidTickDelay(id)) {
    if (!isFluidBlock(id)) return false;
    return this.scheduleBlockTick(x, y, z, delayTicks, { blockId: id });
  }

  tickFluidBlock(x, y, z, id) {
    const state = this.getBlockState(x, y, z);
    if (state.id !== id || !isFluidBlock(id)) return false;

    if (this.resolveFluidInteractions(x, y, z, id, state.metadata)) {
      return true;
    }

    let level = normalizeFluidMetadata(state.metadata, id);
    if (level !== FLUID_SOURCE_METADATA) {
      const expectedLevel = this.expectedFluidLevel(x, y, z, id);
      if (expectedLevel == null || expectedLevel > fluidMaxFlowMetadata(id)) {
        this.setBlock(x, y, z, BlockId.AIR);
        return true;
      }

      if (expectedLevel !== level) {
        this.setBlockMetadata(x, y, z, expectedLevel);
        level = expectedLevel;
      }
    }

    const downwardFlow = this.tryFlowInto(x, y - 1, z, id, Math.min(level + 1, fluidMaxFlowMetadata(id)));
    if (downwardFlow) {
      return true;
    }

    const nextLevel = level + 1;
    if (nextLevel > fluidMaxFlowMetadata(id)) return true;

    let changed = false;
    for (let directionIndex = 0; directionIndex < FLUID_DIRECTIONS.length; directionIndex += 1) {
      const direction = FLUID_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const flowResult = this.tryFlowInto(x + dx, y + dy, z + dz, id, nextLevel);
      changed = Boolean(flowResult) || changed;
    }

    if (changed) this.scheduleFluidTick(x, y, z, id);
    return true;
  }

  scheduleFarmlandTick(x, y, z, delayTicks = FARMLAND_TICK_DELAY) {
    if (this.getBlock(x, y, z) !== BlockId.FARMLAND) return false;
    return this.scheduleBlockTick(x, y, z, delayTicks, { blockId: BlockId.FARMLAND });
  }

  scheduleFarmlandHydrationAround(x, y, z, delayTicks = 1) {
    let scheduled = 0;
    for (let dz = -4; dz <= 4; dz += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        if (this.scheduleFarmlandTick(x + dx, y, z + dz, delayTicks)) scheduled += 1;
        if (this.scheduleFarmlandTick(x + dx, y - 1, z + dz, delayTicks)) scheduled += 1;
      }
    }
    return scheduled;
  }

  scheduleWheatGrowthTick(x, y, z, delayTicks = WHEAT_GROWTH_TICK_DELAY) {
    if (this.getBlock(x, y, z) !== BlockId.WHEAT_CROP) return false;
    return this.scheduleBlockTick(x, y, z, delayTicks, { blockId: BlockId.WHEAT_CROP });
  }

  isFluidSourceBlock(x, y, z, id = null) {
    const state = this.getBlockState(x, y, z);
    if (!isFluidBlock(state.id)) return false;
    if (id != null && state.id !== id) return false;
    return normalizeFluidMetadata(state.metadata, state.id) === FLUID_SOURCE_METADATA;
  }

  collectFluidSource(x, y, z, id = null) {
    const state = this.getBlockState(x, y, z);
    if (!isFluidBlock(state.id)) return null;
    if (id != null && state.id !== id) return null;
    if (normalizeFluidMetadata(state.metadata, state.id) !== FLUID_SOURCE_METADATA) return null;
    return this.setBlock(x, y, z, BlockId.AIR) ? state.id : null;
  }

  placeFluidSource(x, y, z, id, options = {}) {
    if (!isFluidBlock(id)) return false;
    if (!this.canPlaceBlockAt(x, y, z, id, options)) return false;
    return this.placeBlock(x, y, z, id, FLUID_SOURCE_METADATA, options);
  }

  tillBlock(x, y, z) {
    if (!isTillableBlock(this.getBlock(x, y, z))) return false;
    if (this.getBlock(x, y + 1, z) !== BlockId.AIR) return false;
    const tilled = this.setBlock(x, y, z, BlockId.FARMLAND, this.getFarmlandHydration(x, y, z));
    if (tilled) this.scheduleFarmlandTick(x, y, z);
    return tilled;
  }

  plantWheat(x, y, z) {
    if (this.getBlock(x, y, z) !== BlockId.AIR) return false;
    if (this.getBlock(x, y - 1, z) !== BlockId.FARMLAND) return false;
    const planted = this.setBlock(x, y, z, BlockId.WHEAT_CROP, 0);
    if (planted) this.scheduleWheatGrowthTick(x, y, z);
    return planted;
  }

  interactBlock(x, y, z) {
    const state = this.getBlockState(x, y, z);
    if (state.id === BlockId.OAK_DOOR) {
      const baseY = isDoorUpperHalf(state.metadata) ? y - 1 : y;
      const lowerState = this.getBlockState(x, baseY, z);
      if (lowerState.id !== BlockId.OAK_DOOR) return false;

      const nextOpen = !isMetadataBitSet(lowerState.metadata, DOOR_OPEN_METADATA);
      const lowerMetadata = nextOpen
        ? (lowerState.metadata | DOOR_OPEN_METADATA)
        : (lowerState.metadata & ~DOOR_OPEN_METADATA);
      let changed = this.setBlockMetadata(x, baseY, z, lowerMetadata);

      const upperState = this.getBlockState(x, baseY + 1, z);
      if (upperState.id === BlockId.OAK_DOOR) {
        const upperMetadata = nextOpen
          ? ((upperState.metadata | DOOR_OPEN_METADATA) | DOOR_UPPER_METADATA)
          : ((upperState.metadata & ~DOOR_OPEN_METADATA) | DOOR_UPPER_METADATA);
        changed = this.setBlockMetadata(x, baseY + 1, z, upperMetadata) || changed;
      }

      if (changed) {
        this.queueNeighborUpdates(x, baseY, z);
        this.queueNeighborUpdates(x, baseY + 1, z);
      }
      return changed;
    }

    if (state.id === BlockId.LEVER) {
      const changed = this.setBlockMetadata(x, y, z, toggleMetadataBit(state.metadata, INTERACTABLE_POWERED_METADATA));
      if (changed) this.queueNeighborUpdates(x, y, z);
      return changed;
    }

    if (state.id === BlockId.STONE_BUTTON) {
      const changed = this.setPoweredBlock(x, y, z, true);
      if (changed) this.scheduleBlockTick(x, y, z, BUTTON_RELEASE_TICK_DELAY, { blockId: BlockId.STONE_BUTTON });
      return changed;
    }

    if (state.id === BlockId.STONE_PRESSURE_PLATE) {
      const changed = this.setPoweredBlock(x, y, z, true);
      if (changed) this.scheduleBlockTick(x, y, z, PRESSURE_PLATE_RELEASE_TICK_DELAY, { blockId: BlockId.STONE_PRESSURE_PLATE });
      return changed;
    }

    return false;
  }

  setPoweredBlock(x, y, z, powered) {
    const state = this.getBlockState(x, y, z);
    if (!isPowerableBlock(state.id)) return false;
    const nextMetadata = powered
      ? (state.metadata | INTERACTABLE_POWERED_METADATA)
      : (state.metadata & ~INTERACTABLE_POWERED_METADATA);
    if (nextMetadata === state.metadata) return false;
    const changed = this.setBlockMetadata(x, y, z, nextMetadata);
    if (changed) this.queueNeighborUpdates(x, y, z);
    return changed;
  }

  releasePoweredBlock(x, y, z, blockId) {
    if (this.getBlock(x, y, z) !== blockId) return false;
    return this.setPoweredBlock(x, y, z, false);
  }

  updatePressurePlatesAround(activeCenter = null, player = null) {
    if (!activeCenter && !player) return 0;
    const center = player?.position ?? activeCenter;
    const baseX = Math.floor(center[0]);
    const baseY = Math.floor(center[1]);
    const baseZ = Math.floor(center[2]);
    let changed = 0;

    for (let y = baseY - 1; y <= baseY; y += 1) {
      for (let z = baseZ - 1; z <= baseZ + 1; z += 1) {
        for (let x = baseX - 1; x <= baseX + 1; x += 1) {
          if (this.getBlock(x, y, z) !== BlockId.STONE_PRESSURE_PLATE) continue;
          const pressed = player ? playerIntersectsPlate(player, x, y, z) : false;
          if (this.setPoweredBlock(x, y, z, pressed)) changed += 1;
          if (pressed) {
            this.scheduleBlockTick(x, y, z, PRESSURE_PLATE_RELEASE_TICK_DELAY, {
              blockId: BlockId.STONE_PRESSURE_PLATE,
            });
          }
        }
      }
    }
    return changed;
  }

  tickFarmlandBlock(x, y, z) {
    const hydration = this.getFarmlandHydration(x, y, z);
    const current = this.getBlockMetadata(x, y, z);
    if (hydration !== current) this.setBlockMetadata(x, y, z, hydration);

    if (hydration === FARMLAND_DRY_METADATA && this.getBlock(x, y + 1, z) !== BlockId.WHEAT_CROP) {
      return this.setBlock(x, y, z, BlockId.DIRT);
    }

    this.scheduleFarmlandTick(x, y, z);
    return true;
  }

  tickWheatCropBlock(x, y, z) {
    if (this.getBlock(x, y - 1, z) !== BlockId.FARMLAND) {
      this.dropBlockStateItems(x, y, z, this.getBlockState(x, y, z));
      return this.setBlock(x, y, z, BlockId.AIR);
    }

    const age = Math.min(WHEAT_MAX_AGE, this.getBlockMetadata(x, y, z));
    if (age < WHEAT_MAX_AGE) {
      const hydrated = this.getBlockMetadata(x, y - 1, z) > FARMLAND_DRY_METADATA ||
        this.getFarmlandHydration(x, y - 1, z) > FARMLAND_DRY_METADATA;
      if (this.shouldGrowWheatCrop(x, y, z, age, hydrated)) {
        this.setBlockMetadata(x, y, z, Math.min(WHEAT_MAX_AGE, age + 1));
      }
      if (this.getBlockMetadata(x, y, z) < WHEAT_MAX_AGE) this.scheduleWheatGrowthTick(x, y, z);
    }

    this.scheduleFarmlandTick(x, y - 1, z);
    return true;
  }

  shouldGrowWheatCrop(x, y, z, age, hydrated) {
    const chance = this.getWheatGrowthChance(x, y, z, hydrated);
    return this.cropGrowthRoll(x, y, z, age, hydrated) < chance;
  }

  getWheatGrowthChance(x, y, z, hydrated = null) {
    const growth = Math.max(1, this.getWheatGrowthRate(x, y, z, hydrated));
    return 1 / (Math.floor(25 / growth) + 1);
  }

  getWheatGrowthRate(x, y, z, hydrated = null) {
    let growth = 1;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (this.getBlock(x + dx, y - 1, z + dz) !== BlockId.FARMLAND) continue;
        const hydratedFarmland = dx === 0 && dz === 0 && hydrated != null
          ? hydrated
          : this.getBlockMetadata(x + dx, y - 1, z + dz) > FARMLAND_DRY_METADATA ||
            this.getFarmlandHydration(x + dx, y - 1, z + dz) > FARMLAND_DRY_METADATA;
        let contribution = hydratedFarmland ? 3 : 1;
        if (dx !== 0 || dz !== 0) contribution /= 4;
        growth += contribution;
      }
    }

    const northSouth = this.getBlock(x, y, z - 1) === BlockId.WHEAT_CROP ||
      this.getBlock(x, y, z + 1) === BlockId.WHEAT_CROP;
    const eastWest = this.getBlock(x - 1, y, z) === BlockId.WHEAT_CROP ||
      this.getBlock(x + 1, y, z) === BlockId.WHEAT_CROP;
    const diagonal = this.getBlock(x - 1, y, z - 1) === BlockId.WHEAT_CROP ||
      this.getBlock(x + 1, y, z - 1) === BlockId.WHEAT_CROP ||
      this.getBlock(x - 1, y, z + 1) === BlockId.WHEAT_CROP ||
      this.getBlock(x + 1, y, z + 1) === BlockId.WHEAT_CROP;
    if ((northSouth && eastWest) || diagonal) growth /= 2;
    return growth;
  }

  cropGrowthRoll(x, y, z, age, hydrated) {
    if (this.cropGrowthRandom) {
      const roll = Number(this.cropGrowthRandom(x, y, z, age, hydrated, this.simulationTick));
      return Number.isFinite(roll) ? Math.max(0, Math.min(1, roll)) : 1;
    }

    const tickSalt = Math.floor(this.simulationTick / Math.max(1, WHEAT_GROWTH_TICK_DELAY));
    return hash3(x, y + age * 17, z + tickSalt, this.seed + (hydrated ? 0x4f1b : 0x7a53));
  }

  getFarmlandHydration(x, y, z) {
    for (let dz = -4; dz <= 4; dz += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        if (this.getBlock(x + dx, y, z + dz) === BlockId.WATER) return FARMLAND_HYDRATED_METADATA;
        if (this.getBlock(x + dx, y + 1, z + dz) === BlockId.WATER) return FARMLAND_HYDRATED_METADATA;
      }
    }
    return FARMLAND_DRY_METADATA;
  }

  tickRedstoneWireBlock(x, y, z) {
    if (this.getBlock(x, y, z) !== BlockId.REDSTONE_WIRE) return false;
    if (!isBlockCollidable(this.getBlock(x, y - 1, z))) {
      this.dropBlockStateItems(x, y, z, this.getBlockState(x, y, z));
      return this.setBlock(x, y, z, BlockId.AIR);
    }

    const power = this.computeRedstoneWirePower(x, y, z);
    if (this.getBlockMetadata(x, y, z) === power) return true;

    const changed = this.setBlockMetadata(x, y, z, power);
    if (changed) this.queueRedstoneUpdates(x, y, z);
    return changed;
  }

  tickTorchBlock(x, y, z, blockId = BlockId.TORCH) {
    if (this.getBlock(x, y, z) !== blockId) return false;
    if (this.hasTorchSupportForMetadata(x, y, z, this.getBlockMetadata(x, y, z))) return true;
    this.dropBlockStateItems(x, y, z, this.getBlockState(x, y, z));
    return this.setBlock(x, y, z, BlockId.AIR);
  }

  tickRedstoneTorchBlock(x, y, z) {
    return this.tickTorchBlock(x, y, z, BlockId.REDSTONE_TORCH);
  }

  computeRedstoneWirePower(x, y, z) {
    let power = 0;
    for (let directionIndex = 0; directionIndex < FLUID_DIRECTIONS_WITH_VERTICAL.length; directionIndex += 1) {
      const direction = FLUID_DIRECTIONS_WITH_VERTICAL[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const state = this.getBlockState(x + dx, y + dy, z + dz);
      const neighborPower = redstoneOutputPowerForState(state);
      if (state.id === BlockId.REDSTONE_WIRE) {
        power = Math.max(power, Math.max(0, neighborPower - 1));
      } else if (neighborPower > 0) {
        power = Math.max(power, neighborPower);
      }
    }
    return Math.max(0, Math.min(REDSTONE_MAX_POWER, power));
  }

  isRedstonePoweredAt(x, y, z) {
    for (let directionIndex = 0; directionIndex < FLUID_DIRECTIONS_WITH_VERTICAL.length; directionIndex += 1) {
      const direction = FLUID_DIRECTIONS_WITH_VERTICAL[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      if (redstoneOutputPowerForState(this.getBlockState(x + dx, y + dy, z + dz)) > 0) return true;
    }
    return false;
  }

  isDoorRedstonePowered(baseX, baseY, baseZ) {
    return this.isRedstonePoweredAt(baseX, baseY, baseZ) ||
      this.isRedstonePoweredAt(baseX, baseY + 1, baseZ);
  }

  tickRedstoneDoorBlock(x, y, z) {
    const state = this.getBlockState(x, y, z);
    if (state.id !== BlockId.OAK_DOOR) return false;
    const baseY = isDoorUpperHalf(state.metadata) ? y - 1 : y;
    const lowerState = this.getBlockState(x, baseY, z);
    if (lowerState.id !== BlockId.OAK_DOOR) return false;

    const powered = this.isDoorRedstonePowered(x, baseY, z);
    const wasRedstonePowered = isMetadataBitSet(lowerState.metadata, DOOR_REDSTONE_POWERED_METADATA);
    if (!powered && !wasRedstonePowered) return true;

    const lowerMetadata = powered
      ? ((lowerState.metadata | DOOR_OPEN_METADATA) | DOOR_REDSTONE_POWERED_METADATA)
      : ((lowerState.metadata & ~DOOR_OPEN_METADATA) & ~DOOR_REDSTONE_POWERED_METADATA);
    let changed = this.setBlockMetadata(x, baseY, z, lowerMetadata);

    const upperState = this.getBlockState(x, baseY + 1, z);
    if (upperState.id === BlockId.OAK_DOOR) {
      const upperMetadata = powered
        ? (((upperState.metadata | DOOR_OPEN_METADATA) | DOOR_REDSTONE_POWERED_METADATA) | DOOR_UPPER_METADATA)
        : (((upperState.metadata & ~DOOR_OPEN_METADATA) & ~DOOR_REDSTONE_POWERED_METADATA) | DOOR_UPPER_METADATA);
      changed = this.setBlockMetadata(x, baseY + 1, z, upperMetadata) || changed;
    }

    if (changed) this.queueRedstoneUpdates(x, baseY, z);
    return true;
  }

  tickRedstoneLampBlock(x, y, z) {
    const state = this.getBlockState(x, y, z);
    if (!isRedstoneLamp(state.id)) return false;
    const powered = this.isRedstonePoweredAt(x, y, z);
    const targetId = powered ? BlockId.LIT_REDSTONE_LAMP : BlockId.REDSTONE_LAMP;
    if (state.id === targetId) return true;
    const changed = this.setBlock(x, y, z, targetId, powered ? INTERACTABLE_POWERED_METADATA : DEFAULT_BLOCK_METADATA);
    if (changed) this.queueRedstoneUpdates(x, y, z);
    return changed;
  }

  dropBlockStateItems(x, y, z, state) {
    const drops = getBlockStateDrops(state);
    let dropped = false;
    for (const drop of drops) {
      const stack = createItemStack(drop.itemId, drop.count ?? 1);
      if (!stack) continue;
      const entity = this.spawnItemEntity(stack, {
        position: [x + 0.5, y + 0.45, z + 0.5],
        velocity: [
          (hash2(x, z, this.seed + y * 31) - 0.5) * 0.8,
          1.5,
          (hash2(z, x, this.seed + y * 37) - 0.5) * 0.8,
        ],
        pickupDelayTicks: 10,
      });
      dropped = Boolean(entity) || dropped;
    }
    return dropped;
  }

  expectedFluidLevel(x, y, z, id) {
    const above = this.getBlockState(x, y + 1, z);
    if (above.id === id) return Math.min(normalizeFluidMetadata(above.metadata, id) + 1, fluidMaxFlowMetadata(id));

    let best = Infinity;
    for (let directionIndex = 0; directionIndex < FLUID_DIRECTIONS.length; directionIndex += 1) {
      const direction = FLUID_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const neighbor = this.getBlockState(x + dx, y + dy, z + dz);
      if (neighbor.id !== id) continue;
      const neighborLevel = normalizeFluidMetadata(neighbor.metadata, id);
      if (neighborLevel === FLUID_SOURCE_METADATA) {
        best = Math.min(best, 1);
      } else {
        best = Math.min(best, neighborLevel + 1);
      }
    }

    return Number.isFinite(best) ? best : null;
  }

  tryFlowInto(x, y, z, id, level) {
    if (y <= 0 || y >= WORLD_HEIGHT) return false;
    if (this.resolveFluidInteractionsAt(x, y, z, id, level)) return "interaction";

    const target = this.getBlockState(x, y, z);
    if (target.id === id) {
      const currentLevel = normalizeFluidMetadata(target.metadata, id);
      if (currentLevel !== FLUID_SOURCE_METADATA && level < currentLevel) {
        return this.setBlockMetadata(x, y, z, level) ? "flow" : false;
      }
      return false;
    }

    if (!canFluidReplace(target.id)) return false;
    return this.setBlock(x, y, z, id, level) ? "flow" : false;
  }

  resolveFluidInteractions(x, y, z, id, metadata) {
    if (id !== BlockId.LAVA && id !== BlockId.WATER) return false;
    const otherId = id === BlockId.LAVA ? BlockId.WATER : BlockId.LAVA;
    let changed = false;
    for (let directionIndex = 0; directionIndex < FLUID_DIRECTIONS_WITH_VERTICAL.length; directionIndex += 1) {
      const direction = FLUID_DIRECTIONS_WITH_VERTICAL[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const neighborX = x + dx;
      const neighborY = y + dy;
      const neighborZ = z + dz;
      const neighbor = this.getBlockState(neighborX, neighborY, neighborZ);
      if (neighbor.id !== otherId) continue;

      if (id === BlockId.LAVA) {
        this.setBlock(x, y, z, fluidMixResultForLavaLevel(metadata));
        return true;
      }

      changed = this.setBlock(neighborX, neighborY, neighborZ, fluidMixResultForLavaLevel(neighbor.metadata)) || changed;
    }
    return changed;
  }

  resolveFluidInteractionsAt(x, y, z, incomingId, incomingLevel) {
    const targetId = this.getBlock(x, y, z);
    if (!isFluidInteraction(incomingId, targetId)) return false;

    const result = targetId === BlockId.LAVA
      ? fluidMixResultForLavaLevel(this.getBlockMetadata(x, y, z))
      : fluidMixResultForLavaLevel(incomingLevel);
    return this.setBlock(x, y, z, result);
  }

  getChunk(cx, cz) {
    return this.chunks.get(chunkKey(cx, cz)) || null;
  }

  markChunkScopeChanged() {
    this.chunkScopeGeneration += 1;
    return this.chunkScopeGeneration;
  }

  getChunkScopeGeneration() {
    return this.chunkScopeGeneration;
  }

  ensureChunk(cx, cz) {
    const key = chunkKey(cx, cz);
    let chunk = this.chunks.get(key);
    if (!chunk) {
      this.removeChunkRequest(cx, cz);
      this.removeDecorationRequest(cx, cz);
      chunk = this.generateChunk(cx, cz);
      chunk.workLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE;
      this.chunks.set(key, chunk);
      this.markChunkScopeChanged();
      this.markChunkBoundaryNeighborsDirty(cx, cz);
      this.wakeDeferredLightBoundariesForChunk(cx, cz);
      this.queueLightForChunk(chunk);
    }
    return chunk;
  }

  promoteChunkWorkLane(cx, cz, lane = CHUNK_WORK_LANE_REQUIRED_VISIBLE) {
    const normalizedLane = normalizeChunkWorkLane(lane);
    const key = chunkKey(cx, cz);
    const chunk = this.chunks.get(key);
    if (chunk) {
      chunk.workLane = promoteChunkWorkLane(chunk.workLane, normalizedLane);
    }

    const generationRequest = this.queuedGenerationChunks.get(key);
    if (generationRequest) {
      generationRequest.lane = promoteChunkWorkLane(generationRequest.lane, normalizedLane);
    }

    const decorationRequest = this.queuedDecorationChunks.get(key);
    if (decorationRequest) {
      decorationRequest.lane = promoteChunkWorkLane(decorationRequest.lane, normalizedLane);
    }

    this.promoteQueuedLightWorkForChunk(cx, cz, normalizedLane);
    return Boolean(chunk || generationRequest || decorationRequest);
  }

  ensureChunksAround(position, radius, maxCreates = Infinity, {
    canCreateChunk = null,
    canRequestChunk = null,
    maxRequests = Infinity,
    priorityDirection = null,
    priorityContext = null,
    lane = CHUNK_WORK_LANE_REQUIRED_VISIBLE,
  } = {}) {
    const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
    const chunkRadius = Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
    const requestBudget = normalizeQueueBudget(maxRequests);
    let loaded = 0;
    let requested = 0;
    let total = 0;

    for (let dz = -chunkRadius; dz <= chunkRadius; dz += 1) {
      for (let dx = -chunkRadius; dx <= chunkRadius; dx += 1) {
        total += 1;
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = chunkKey(cx, cz);
        if (this.chunks.has(key)) {
          loaded += 1;
          continue;
        }

        const priority = chunkPriority(dx, dz, priorityDirection, priorityContext);
        const existing = this.queuedGenerationChunks.get(key);
        if (existing) {
          existing.priority = priority;
          existing.lane = promoteChunkWorkLane(existing.lane, lane);
          continue;
        }
        if (canRequestChunk && !canRequestChunk(cx, cz)) continue;
        if (requested >= requestBudget) continue;

        if (this.requestChunk(cx, cz, priority, { lane })) requested += 1;
      }
    }

    const created = this.processGenerationQueue(maxCreates, { canCreateChunk });
    loaded += created;

    return {
      created,
      requested,
      loaded,
      total,
      queued: this.queuedGenerationChunks.size,
      complete: loaded === total,
    };
  }

  requestChunk(cx, cz, priority = 0, { lane = CHUNK_WORK_LANE_REQUIRED_VISIBLE } = {}) {
    const key = chunkKey(cx, cz);
    if (this.chunks.has(key)) return false;
    const normalizedLane = normalizeChunkWorkLane(lane);

    const existing = this.queuedGenerationChunks.get(key);
    if (existing) {
      existing.priority = priority;
      existing.lane = promoteChunkWorkLane(existing.lane, normalizedLane);
      return false;
    }

    const request = {
      key,
      cx,
      cz,
      priority,
      lane: normalizedLane,
      sequence: this.chunkRequestSequence,
    };
    this.chunkRequestSequence += 1;
    this.queuedGenerationChunks.set(key, request);
    this.generationQueue.push(request);
    return true;
  }

  removeChunkRequest(cx, cz) {
    const key = chunkKey(cx, cz);
    if (!this.queuedGenerationChunks.delete(key)) return false;

    this.generationQueue = this.generationQueue.filter((request) => request.key !== key);
    return true;
  }

  requeueGenerationRequest(key) {
    const request = this.queuedGenerationChunks.get(key);
    if (!request || this.chunks.has(key)) return false;
    if (this.generationQueue.some((entry) => entry.key === key)) return false;

    this.generationQueue.push(request);
    return true;
  }

  processGenerationQueue(maxCreates = Infinity, { canCreateChunk = null } = {}) {
    const budget = normalizeQueueBudget(maxCreates);
    this.lastQueueWorkStats.generationBudget = budget;
    this.lastQueueWorkStats.generationProcessed = 0;
    if (budget <= 0 || this.generationQueue.length === 0) return 0;

    let created = 0;
    while (created < budget && this.generationQueue.length > 0) {
      const request = takeBestPriorityQueueEntry(
        this.generationQueue,
        compareChunkQueueRequest,
        (entry) => {
          if (this.chunks.has(entry.key)) return "discard";
          if (canCreateChunk && !canCreateChunk(entry.cx, entry.cz)) return "skip";
          return "take";
        },
        (entry) => this.queuedGenerationChunks.delete(entry.key),
      );
      if (!request) break;
      const chunk = this.generateChunk(request.cx, request.cz, { decorate: false });
      chunk.workLane = normalizeChunkWorkLane(request.lane);
      this.chunks.set(request.key, chunk);
      this.markChunkScopeChanged();
      this.wakeDeferredLightBoundariesForChunk(chunk.cx, chunk.cz);
      this.enqueueDecorationChunk(chunk, request.priority, { lane: request.lane });
      this.queuedGenerationChunks.delete(request.key);
      created += 1;
    }

    this.lastQueueWorkStats.generationProcessed = created;
    return created;
  }

  takeGenerationRequests(maxStarts = Infinity, { canCreateChunk = null } = {}) {
    const budget = normalizeQueueBudget(maxStarts);
    this.lastQueueWorkStats.generationBudget = budget;
    this.lastQueueWorkStats.generationProcessed = 0;
    if (budget <= 0 || this.generationQueue.length === 0) return [];

    const requests = [];
    while (requests.length < budget && this.generationQueue.length > 0) {
      const request = takeBestPriorityQueueEntry(
        this.generationQueue,
        compareChunkQueueRequest,
        (entry) => {
          if (this.chunks.has(entry.key)) return "discard";
          if (canCreateChunk && !canCreateChunk(entry.cx, entry.cz)) return "skip";
          return "take";
        },
        (entry) => this.queuedGenerationChunks.delete(entry.key),
      );
      if (!request) break;
      requests.push(request);
    }

    this.lastQueueWorkStats.generationProcessed = requests.length;
    return requests;
  }

  acceptGeneratedChunkData(data) {
    const key = chunkKey(data?.cx, data?.cz);
    const request = this.queuedGenerationChunks.get(key);
    if (!request || this.chunks.has(key)) return false;

    const chunk = this.chunkFromGeneratedData(data);
    if (!chunk) {
      this.requeueGenerationRequest(key);
      return false;
    }

    this.chunks.set(key, chunk);
    chunk.workLane = promoteChunkWorkLane(chunk.workLane, request.lane);
    this.markChunkScopeChanged();
    this.wakeDeferredLightBoundariesForChunk(chunk.cx, chunk.cz);
    this.enqueueDecorationChunk(chunk, request.priority, { lane: request.lane });
    this.queuedGenerationChunks.delete(key);
    this.generationQueue = this.generationQueue.filter((queuedRequest) => queuedRequest.key !== key);
    return true;
  }

  chunkFromGeneratedData(data) {
    if (!data || data.schemaVersion !== GENERATION_WORKER_SCHEMA_VERSION) return null;
    if (data.worldgenVersion !== WORLDGEN_VERSION) return null;
    if (data.seed !== this.seed) return null;
    if (!Number.isInteger(data.cx) || !Number.isInteger(data.cz)) return null;
    const dataTerrainQuality = normalizeTerrainQuality(data.terrainQuality ?? data.worldgenSettings?.terrainQuality);
    if (dataTerrainQuality !== this.terrainQuality) return null;

    const chunk = new Chunk(data.cx, data.cz);
    if (data.biomes) chunk.biomes.set(uint8View(data.biomes).slice(0, chunk.biomes.length));
    if (data.terrainDensity) {
      const terrainDensity = deserializeTerrainDensityArtifact(data.terrainDensity);
      if (!terrainDensity) return null;
      chunk.terrainGenerationMode = "density";
      chunk.terrainDensity = terrainDensity;
      chunk.terrainHeightmap = terrainDensity.heightmap;
    } else if (data.terrainMode === "density") {
      return null;
    } else {
      chunk.terrainGenerationMode = "heightmap";
    }

    if (data.generationArtifacts) {
      const generationArtifacts = deserializeChunkGenerationArtifacts(data.generationArtifacts);
      if (!generationArtifacts) return null;
      if (
        generationArtifacts.worldgenVersion !== WORLDGEN_VERSION ||
        normalizeTerrainQuality(generationArtifacts.worldgenSettings?.terrainQuality ?? dataTerrainQuality) !== this.terrainQuality ||
        generationArtifacts.seed !== this.seed ||
        generationArtifacts.cx !== data.cx ||
        generationArtifacts.cz !== data.cz
      ) {
        return null;
      }
      chunk.generationArtifacts = generationArtifacts;
      if (!chunk.terrainHeightmap) {
        chunk.terrainHeightmap = generationArtifacts.preliminaryHeightmap;
      }
    }

    for (const sectionData of data.sections || []) {
      if (!Number.isInteger(sectionData?.sy)) continue;
      chunk.replaceSectionData(sectionData.sy, {
        blocks: sectionData.blocks ? uint8View(sectionData.blocks) : null,
        metadata: sectionData.metadata ? uint8View(sectionData.metadata) : null,
      }, SectionDirtyFlag.GENERATED, SectionDirtyReason.GENERATION);
    }

    if (this.applyLightSourceCandidatesToChunk(chunk, chunk.generationArtifacts?.lightSourceCandidates) == null) {
      this.rebuildChunkLightSourceLists(chunk);
    }

    chunk.postTerrainStats = clonePostTerrainStats(data.postTerrainStats);
    this.lastGenerationArtifactStats = createGenerationArtifactStats();
    if (chunk.generationArtifacts) {
      this.lastGenerationArtifactStats.worldgenSettings = { ...this.worldgenSettings };
      this.lastGenerationArtifactStats.stageTimings = cloneGenerationStageTimings(chunk.generationArtifacts.stageTimings);
      this.lastGenerationArtifactStats.payloadBytes = generationArtifactsPayloadBytes(chunk.generationArtifacts);
      this.lastGenerationArtifactStats.generatedPayloadBytes = this.lastGenerationArtifactStats.payloadBytes;
      this.lastGenerationArtifactStats.artifacts = {
        oreCandidates: chunk.generationArtifacts.oreCandidates.length,
        decorationCandidates: chunk.generationArtifacts.decorationCandidates.length / DECORATION_CANDIDATE_STRIDE,
        structureCandidates: chunk.generationArtifacts.structureCandidates.length / STRUCTURE_CANDIDATE_STRIDE,
        lightSourceCandidates: chunk.generationArtifacts.lightSourceCandidates.length,
      };
    }
    chunk.setLifecycleState(ChunkLifecycleState.GENERATED);
    return chunk;
  }

  serializeGeneratedChunk(chunk) {
    const sections = [];
    const transferables = [];

    chunk.forEachAllocatedSection((section, sy) => {
      // Generated data is copied into message-owned buffers so the worker can
      // transfer ownership without detaching live chunk storage.
      const blocks = new Uint8Array(section.blocks);
      const metadata = new Uint8Array(section.metadata);
      sections.push({
        sy,
        blocks: blocks.buffer,
        metadata: metadata.buffer,
      });
      transferables.push(blocks.buffer, metadata.buffer);
    });

    const biomes = new Uint8Array(chunk.biomes);
    transferables.push(biomes.buffer);
    const densitySnapshot = serializeTerrainDensityArtifact(chunk.terrainDensity);
    if (densitySnapshot) transferables.push(...densitySnapshot.transferables);
    const generationArtifactSnapshot = serializeChunkGenerationArtifacts(chunk.generationArtifacts);
    if (generationArtifactSnapshot) transferables.push(...generationArtifactSnapshot.transferables);
    const generationArtifactBytes = generationArtifactsPayloadBytes(generationArtifactSnapshot?.data);
    const generatedPayloadBytes = transferables.reduce((total, buffer) => total + (buffer?.byteLength ?? 0), 0);

    return {
      data: {
        schemaVersion: GENERATION_WORKER_SCHEMA_VERSION,
        worldgenVersion: WORLDGEN_VERSION,
        terrainQuality: this.terrainQuality,
        worldgenSettings: { ...this.worldgenSettings },
        seed: this.seed,
        cx: chunk.cx,
        cz: chunk.cz,
        terrainMode: chunk.terrainGenerationMode || "heightmap",
        biomes: biomes.buffer,
        terrainDensity: densitySnapshot?.data ?? null,
        generationArtifacts: generationArtifactSnapshot?.data ?? null,
        generationStageTimings: cloneGenerationStageTimings(chunk.generationArtifacts?.stageTimings),
        generationArtifactPayloadBytes: generationArtifactBytes,
        generatedPayloadBytes,
        postTerrainStats: clonePostTerrainStats(chunk.postTerrainStats),
        sections,
      },
      transferables,
    };
  }

  enqueueDecorationChunk(chunk, priority = 0, { lane = chunk?.workLane ?? CHUNK_WORK_LANE_REQUIRED_VISIBLE } = {}) {
    if (!chunk || isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED)) return false;

    const key = chunkKey(chunk.cx, chunk.cz);
    const normalizedLane = normalizeChunkWorkLane(lane);
    chunk.workLane = promoteChunkWorkLane(chunk.workLane, normalizedLane);
    const existing = this.queuedDecorationChunks.get(key);
    if (existing) {
      existing.priority = priority;
      existing.lane = promoteChunkWorkLane(existing.lane, normalizedLane);
      return false;
    }

    const request = {
      key,
      cx: chunk.cx,
      cz: chunk.cz,
      priority,
      lane: normalizedLane,
      sequence: this.chunkDecorationSequence,
    };
    this.chunkDecorationSequence += 1;
    this.queuedDecorationChunks.set(key, request);
    this.decorationQueue.push(request);
    return true;
  }

  removeDecorationRequest(cx, cz) {
    const key = chunkKey(cx, cz);
    if (!this.queuedDecorationChunks.delete(key)) return false;

    this.decorationQueue = this.decorationQueue.filter((request) => request.key !== key);
    return true;
  }

  processDecorationQueue(maxDecorations = Infinity, {
    priorityPosition = null,
    priorityDirection = null,
    priorityContext = null,
  } = {}) {
    const budget = normalizeQueueBudget(maxDecorations);
    this.lastQueueWorkStats.decorationBudget = budget;
    this.lastQueueWorkStats.decorationProcessed = 0;
    if (budget <= 0 || this.decorationQueue.length === 0) return 0;

    if (priorityPosition) {
      const center = chunkCoordsForPosition(priorityPosition);
      for (const request of this.decorationQueue) {
        request.priority = chunkPriority(
          request.cx - center.cx,
          request.cz - center.cz,
          priorityDirection,
          priorityContext,
        );
      }
    }

    let decorated = 0;
    while (decorated < budget && this.decorationQueue.length > 0) {
      const request = takeBestPriorityQueueEntry(
        this.decorationQueue,
        compareChunkQueueRequest,
        (entry) => {
          const chunk = this.getChunk(entry.cx, entry.cz);
          if (!chunk || isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED)) return "discard";
          return "take";
        },
        (entry) => this.queuedDecorationChunks.delete(entry.key),
      );
      if (!request) break;
      const chunk = this.getChunk(request.cx, request.cz);

      chunk.workLane = promoteChunkWorkLane(chunk.workLane, request.lane);
      this.decorateChunk(chunk);
      this.queueLightForChunk(chunk, { lane: request.lane });
      this.queuedDecorationChunks.delete(request.key);
      decorated += 1;
    }

    this.lastQueueWorkStats.decorationProcessed = decorated;
    return decorated;
  }

  pruneChunksAround(position, keepRadius, disposeChunk = null, {
    maxUnloads = Infinity,
    retainedCountCap = Infinity,
    retainedMemoryBytesCap = Infinity,
    getRetainedChunkInfo = null,
    shouldProtectChunk = null,
    releaseRetainedResources = false,
    frame = null,
  } = {}) {
    const { cx: pcx, cz: pcz } = chunkCoordsForPosition(position);
    const unloadBudget = normalizeQueueBudget(maxUnloads);
    const retainedChunkCap = normalizeRetentionCap(retainedCountCap);
    const retainedMemoryCap = normalizeRetentionCap(retainedMemoryBytesCap);
    const retainedInfoForChunk = typeof getRetainedChunkInfo === "function" ? getRetainedChunkInfo : null;
    const protectChunk = typeof shouldProtectChunk === "function" ? shouldProtectChunk : null;
    const retainedFrame = Number.isFinite(Number(frame))
      ? Math.max(0, Math.floor(Number(frame)))
      : Math.max(0, Math.floor(Number(this.renderLatencyFrame) || 0));
    const shouldReleaseRetainedResources = releaseRetainedResources === true &&
      typeof disposeChunk === "function";
    let removed = 0;
    let marked = 0;
    let processed = 0;
    let queue = 0;
    let retainedChunks = 0;
    let retainedUsefulChunks = 0;
    let retainedEstimatedBytes = 0;
    let retainedResourceReleases = 0;
    let retainedEvictionQueue = 0;
    let retainedEvictionMarked = 0;
    let retainedEvictionRemoved = 0;
    let retainedEvictionProtected = 0;
    let retainedEvictionBlockedReason = "none";
    let retainedEvictionBlockedCount = 0;
    let retainedCleanupSavePriorityChunks = 0;
    let retainedCleanupSavePriorityRecords = 0;
    let protectedChunks = 0;
    let retainedProtectedChunks = 0;
    let entitiesRemoved = 0;
    let entitiesRemovedHardUnload = 0;
    let entitiesRemovedRetainedEviction = 0;
    const protectedByReason = createUnloadProtectionReasonCounts();
    const retainedProtectedByReason = createUnloadProtectionReasonCounts();
    const retainedCandidates = [];
    const outsideUnloadCandidates = [];
    const retainedEvictionKeys = new Set();
    this.retainedCleanupSavePriorityChunkKeys.clear();
    const processUnloadCandidate = (key, chunk, { retainedEviction = false, cause = "hard-unload" } = {}) => {
      if (processed >= unloadBudget) return "budget";
      if (!chunk || !this.chunks.has(key)) return "missing";

      if (chunk.lifecycleState !== ChunkLifecycleState.UNLOADING) {
        chunk.lifecycleStateBeforeUnload = chunk.lifecycleState;
        chunk.markRenderableSectionCacheDirty?.("chunk-unload");
        chunk.setLifecycleState(ChunkLifecycleState.UNLOADING);
        this.syncBlockEntitiesForChunk(chunk);
        this.syncDirtyChunkSectionsForChunk(chunk);
        this.dropLightQueueForChunk(chunk.cx, chunk.cz);
        this.markChunkBoundaryNeighborsDirty(chunk.cx, chunk.cz);
        if (disposeChunk) disposeChunk(chunk, { cause, retained: retainedEviction, key });
        if (retainedEviction) retainedEvictionMarked += 1;
        marked += 1;
        processed += 1;
        return "marked";
      }

      const removedEntitiesForChunk = this.removeEntitiesForChunk(chunk.cx, chunk.cz);
      entitiesRemoved += removedEntitiesForChunk;
      if (retainedEviction) {
        entitiesRemovedRetainedEviction += removedEntitiesForChunk;
      } else {
        entitiesRemovedHardUnload += removedEntitiesForChunk;
      }
      if (disposeChunk && (chunk.renderState || chunk.meshQueued)) {
        disposeChunk(chunk, { cause, retained: retainedEviction, key });
      }
      this.chunks.delete(key);
      this.markChunkScopeChanged();
      this.editRenderLatencyChunks.delete(chunk);
      this.retainedChunkFrames.delete(key);
      this.dropLightQueueForChunk(chunk.cx, chunk.cz);
      chunk.lifecycleStateBeforeUnload = null;
      if (retainedEviction) retainedEvictionRemoved += 1;
      removed += 1;
      processed += 1;
      return "removed";
    };

    for (const [key, chunk] of this.chunks) {
      const dx = Math.abs(chunk.cx - pcx);
      const dz = Math.abs(chunk.cz - pcz);
      if (Math.max(dx, dz) <= keepRadius) {
        const retainedInfo = retainedInfoForChunk ? retainedInfoForChunk(chunk) : null;
        const protectionDetails = chunkUnloadProtectionDetails(chunk, protectChunk, {
          key,
          dx,
          dz,
          retained: Boolean(retainedInfo),
          inKeepRadius: true,
        });
        const protectedFromUnload = protectionDetails.protected;
        if (chunk.lifecycleState === ChunkLifecycleState.UNLOADING && !retainedInfo) {
          chunk.setLifecycleState(chunk.lifecycleStateBeforeUnload ?? ChunkLifecycleState.LIT);
          chunk.lifecycleStateBeforeUnload = null;
          this.markChunkBoundaryNeighborsDirty(chunk.cx, chunk.cz);
        }
        if (retainedInfo) {
          let retainedFrameInfo = this.retainedChunkFrames.get(key);
          if (!retainedFrameInfo) {
            retainedFrameInfo = {
              firstSeenFrame: retainedFrame,
              lastSeenFrame: retainedFrame,
            };
            this.retainedChunkFrames.set(key, retainedFrameInfo);
          } else {
            retainedFrameInfo.lastSeenFrame = retainedFrame;
          }
          const estimatedBytes = Math.max(0, Math.floor(Number(retainedInfo.estimatedBytes ?? retainedInfo.bytes) || 0));
          const distance = Number.isFinite(Number(retainedInfo.distance))
            ? Number(retainedInfo.distance)
            : Math.max(dx, dz);
          retainedChunks += 1;
          if (retainedInfo.useful === true) retainedUsefulChunks += 1;
          if (protectedFromUnload) {
            retainedProtectedChunks += 1;
            addUnloadProtectionReasonCounts(protectedByReason, protectionDetails);
            addUnloadProtectionReasonCounts(retainedProtectedByReason, protectionDetails);
            if (isUnloadProtectedOnlyByUnsavedDirty(protectionDetails)) {
              const dirtyRecords = this.countUnsavedDirtyRecordsForChunk(chunk);
              if (dirtyRecords > 0) {
                this.retainedCleanupSavePriorityChunkKeys.add(key);
                retainedCleanupSavePriorityChunks += 1;
                retainedCleanupSavePriorityRecords += dirtyRecords;
              }
            }
          }
          retainedEstimatedBytes += estimatedBytes;
          if (shouldReleaseRetainedResources && !protectedFromUnload && (chunk.renderState || chunk.meshQueued)) {
            disposeChunk(chunk, { cause: "demotion", retained: true, key });
            retainedResourceReleases += 1;
          }
          retainedCandidates.push({
            key,
            chunk,
            estimatedBytes,
            distance,
            dirty: chunkHasRetainedDirtyState(chunk),
            protected: protectedFromUnload,
            unloading: chunk.lifecycleState === ChunkLifecycleState.UNLOADING,
            firstSeenFrame: retainedFrameInfo.firstSeenFrame,
            lastSeenFrame: retainedFrameInfo.lastSeenFrame,
          });
        } else {
          this.retainedChunkFrames.delete(key);
        }
        continue;
      }

      this.retainedChunkFrames.delete(key);
      queue += 1;
      const protectionDetails = chunkUnloadProtectionDetails(chunk, protectChunk, {
        key,
        dx,
        dz,
        retained: false,
        inKeepRadius: false,
      });
      if (protectionDetails.protected) {
        protectedChunks += 1;
        addUnloadProtectionReasonCounts(protectedByReason, protectionDetails);
        if (chunk.lifecycleState === ChunkLifecycleState.UNLOADING) {
          chunk.setLifecycleState(chunk.lifecycleStateBeforeUnload ?? ChunkLifecycleState.LIT);
          chunk.lifecycleStateBeforeUnload = null;
          this.markChunkBoundaryNeighborsDirty(chunk.cx, chunk.cz);
        }
        continue;
      }
      outsideUnloadCandidates.push({ key, chunk });
    }

    const retainedOverCap = Math.max(0, retainedChunks - retainedChunkCap);
    const retainedMemoryOverCapBytes = Math.max(0, retainedEstimatedBytes - retainedMemoryCap);
    if ((retainedOverCap > 0 || retainedMemoryOverCapBytes > 0) && retainedCandidates.length > 0) {
      const evictableRetainedCandidates = retainedCandidates.filter((candidate) => !candidate.protected);
      retainedEvictionProtected = retainedCandidates.length - evictableRetainedCandidates.length;
      evictableRetainedCandidates.sort((a, b) => (
        Number(b.unloading) - Number(a.unloading) ||
        Number(a.dirty) - Number(b.dirty) ||
        b.distance - a.distance ||
        a.firstSeenFrame - b.firstSeenFrame ||
        a.lastSeenFrame - b.lastSeenFrame
      ));

      let projectedChunks = retainedChunks;
      let projectedBytes = retainedEstimatedBytes;
      const evictionKeys = [];
      for (const candidate of evictableRetainedCandidates) {
        if (projectedChunks <= retainedChunkCap && projectedBytes <= retainedMemoryCap) break;
        evictionKeys.push(candidate.key);
        projectedChunks -= 1;
        projectedBytes = Math.max(0, projectedBytes - candidate.estimatedBytes);
      }

      retainedEvictionQueue = evictionKeys.length;
      const selectedRetainedEvictionKeys = new Set(evictionKeys);
      for (const candidate of retainedCandidates) {
        if (
          selectedRetainedEvictionKeys.has(candidate.key) ||
          candidate.chunk.lifecycleState !== ChunkLifecycleState.UNLOADING
        ) {
          continue;
        }
        candidate.chunk.setLifecycleState(candidate.chunk.lifecycleStateBeforeUnload ?? ChunkLifecycleState.LIT);
        candidate.chunk.lifecycleStateBeforeUnload = null;
        this.markChunkBoundaryNeighborsDirty(candidate.chunk.cx, candidate.chunk.cz);
      }
      for (const key of evictionKeys) {
        const chunk = this.chunks.get(key);
        if (!chunk) continue;
        const result = processUnloadCandidate(key, chunk, {
          retainedEviction: true,
          cause: "retained-eviction",
        });
        if (result === "budget") break;
        if (result === "marked" || result === "removed") retainedEvictionKeys.add(key);
      }
    } else {
      for (const candidate of retainedCandidates) {
        if (candidate.chunk.lifecycleState !== ChunkLifecycleState.UNLOADING) continue;
        candidate.chunk.setLifecycleState(candidate.chunk.lifecycleStateBeforeUnload ?? ChunkLifecycleState.LIT);
        candidate.chunk.lifecycleStateBeforeUnload = null;
        this.markChunkBoundaryNeighborsDirty(candidate.chunk.cx, candidate.chunk.cz);
      }
    }

    for (const { key, chunk } of outsideUnloadCandidates) {
      if (processUnloadCandidate(key, chunk, { cause: "hard-unload" }) === "budget") break;
    }

    const retainedEvictionProcessed = retainedEvictionMarked + retainedEvictionRemoved;
    if (retainedOverCap > 0 || retainedMemoryOverCapBytes > 0) {
      if (retainedCandidates.length === 0) {
        retainedEvictionBlockedReason = "no-candidates";
        retainedEvictionBlockedCount = Math.max(retainedOverCap, retainedMemoryOverCapBytes > 0 ? 1 : 0);
      } else if (retainedEvictionQueue === 0 && retainedEvictionProtected > 0) {
        retainedEvictionBlockedReason = "all-protected";
        retainedEvictionBlockedCount = retainedEvictionProtected;
      } else if (retainedEvictionQueue > retainedEvictionProcessed) {
        retainedEvictionBlockedReason = "unload-budget";
        retainedEvictionBlockedCount = retainedEvictionQueue - retainedEvictionProcessed;
      } else if (retainedEvictionRemoved === 0 && retainedEvictionMarked > 0) {
        retainedEvictionBlockedReason = "unload-second-pass";
        retainedEvictionBlockedCount = retainedEvictionMarked;
      } else if (retainedEvictionProcessed === 0) {
        retainedEvictionBlockedReason = "retained-over-target";
        retainedEvictionBlockedCount = Math.max(retainedOverCap, retainedMemoryOverCapBytes > 0 ? 1 : 0);
      }
    }

    const keepGenerationRequest = (request) => (
      !retainedEvictionKeys.has(request.key) &&
      Math.max(Math.abs(request.cx - pcx), Math.abs(request.cz - pcz)) <= keepRadius
    );
    this.generationQueue = this.generationQueue.filter(keepGenerationRequest);
    for (const [key, request] of this.queuedGenerationChunks) {
      if (!keepGenerationRequest(request)) this.queuedGenerationChunks.delete(key);
    }
    this.decorationQueue = this.decorationQueue.filter((request) => {
      const keep = !retainedEvictionKeys.has(request.key) &&
        Math.max(Math.abs(request.cx - pcx), Math.abs(request.cz - pcz)) <= keepRadius;
      if (!keep) this.queuedDecorationChunks.delete(request.key);
      return keep;
    });

    this.lastUnloadStats = {
      budget: unloadBudget,
      processed,
      marked,
      removed,
      queue,
      retainedChunks,
      retainedUsefulChunks,
      retainedEstimatedBytes,
      retainedOverCap,
      retainedMemoryOverCapBytes,
      retainedResourceReleases,
      retainedEvictionQueue,
      retainedProtectedChunks,
      retainedEvictionProtected,
      retainedEvictionBlockedReason,
      retainedEvictionBlockedReasonCode: retainedEvictionBlockedReasonCode(retainedEvictionBlockedReason),
      retainedEvictionBlockedCount,
      retainedCleanupSavePriorityChunks,
      retainedCleanupSavePriorityRecords,
      protectedChunks,
      protectedByReason,
      retainedProtectedByReason,
      protectedUnsavedDirtyChunks: protectedByReason.unsavedDirty,
      protectedRequiredVisibleChunks: protectedByReason.requiredVisible,
      protectedRequiredWorkerChunks: protectedByReason.requiredWorker,
      protectedPolicyChunks: protectedByReason.policy,
      retainedProtectedUnsavedDirtyChunks: retainedProtectedByReason.unsavedDirty,
      retainedProtectedRequiredVisibleChunks: retainedProtectedByReason.requiredVisible,
      retainedProtectedRequiredWorkerChunks: retainedProtectedByReason.requiredWorker,
      retainedProtectedPolicyChunks: retainedProtectedByReason.policy,
      retainedEvictionProcessed,
      retainedEvictionMarked,
      retainedEvictionRemoved,
      entitiesRemoved,
      entitiesRemovedHardUnload,
      entitiesRemovedRetainedEviction,
    };
    this.lastQueueWorkStats.unloadBudget = unloadBudget;
    this.lastQueueWorkStats.unloadProcessed = processed;
    this.lastQueueWorkStats.unloadMarked = marked;
    this.lastQueueWorkStats.unloadRemoved = removed;
    this.lastQueueWorkStats.unloadEntitiesRemoved = entitiesRemoved;
    this.lastQueueWorkStats.unloadEntitiesRemovedHardUnload = entitiesRemovedHardUnload;
    this.lastQueueWorkStats.unloadEntitiesRemovedRetainedEviction = entitiesRemovedRetainedEviction;
    this.lastSaveStats.retainedCleanupPriorityChunks = retainedCleanupSavePriorityChunks;
    this.lastSaveStats.retainedCleanupPriorityRecords = retainedCleanupSavePriorityRecords;

    return removed;
  }

  heightAt(x, z) {
    const column = normalizeWorldColumnCoords(x, z);
    if (!column) return SEA_LEVEL;

    return this.blendedBiomeHeightAt(column.x, column.z);
  }

  createTerrainDensityArtifact(cx, cz) {
    return createCoarseTerrainDensityArtifact({
      cx,
      cz,
      sampleDensity: (x, y, z) => this.terrainDensityAt(x, y, z),
    });
  }

  terrainDensityAt(x, y, z) {
    if (y <= 0) return Number.POSITIVE_INFINITY;
    if (y >= WORLD_HEIGHT) return Number.NEGATIVE_INFINITY;

    const columnX = Math.floor(x);
    const columnZ = Math.floor(z);
    const height = this.blendedBiomeHeightAt(columnX, columnZ);
    const broadVariation = fbm2(x / 112, z / 112, this.seed + 6101, 3) - 0.5;
    const volumeVariation = fbm3(x / 72, y / 48, z / 72, this.seed + 6111, 2) - 0.5;
    const caveFriendlyBand = Math.max(0, 1 - Math.abs(y - 48) / 96);

    return height - y + broadVariation * 1.5 + volumeVariation * caveFriendlyBand * 2.0;
  }

  preliminaryHeightAt(x, z) {
    const continent = fbm2(x / 160, z / 160, this.seed, 5);
    const detail = fbm2(x / 48, z / 48, this.seed + 71, 3);
    const ridge = Math.abs(fbm2(x / 96, z / 96, this.seed + 171, 4) - 0.5) * 2;
    const height = SEA_LEVEL - 18 + continent * 58 + (detail - 0.5) * 16 + ridge * ridge * 18;
    return Math.max(24, Math.min(WORLD_HEIGHT - 24, Math.floor(height)));
  }

  biomeHeightAt(x, z, biomeId) {
    const biome = getBiome(biomeId);
    const profile = terrainDetailProfileForBiome(biomeId);
    const continent = fbm2(x / 192, z / 192, this.seed + 17, 5) - 0.5;
    const roll = profile.rollBase === 0 && profile.rollVariation === 0
      ? 0
      : fbm2(x / profile.rollScale, z / profile.rollScale, this.seed + 151, 3) - 0.5;
    const detail = fbm2(x / profile.detailScale, z / profile.detailScale, this.seed + 91, 3) - 0.5;
    const roughness = fbm2(x / profile.roughnessScale, z / profile.roughnessScale, this.seed + 191, 2) - 0.5;
    const ridge = Math.abs(fbm2(x / 78, z / 78, this.seed + 277, 4) - 0.5) * 2;
    const variation = Math.max(0, Number.isFinite(biome.heightVariation) ? biome.heightVariation : 0);
    let height =
      SEA_LEVEL +
      biome.baseHeight * 18 +
      continent * (18 + variation * 36) +
      roll * (profile.rollBase + variation * profile.rollVariation) +
      detail * (profile.detailBase + variation * profile.detailVariation) +
      roughness * variation * profile.roughnessVariation;

    if (isExtremeHillsBiome(biomeId)) {
      height = shapeExtremeHillsHeight(height, this.seed, x, z, {
        biomeId,
        continent,
        detail,
        ridge,
      });
    } else if (biomeId === BiomeId.MESA || biomeId === BiomeId.MESA_PLATEAU) {
      if (biomeId === BiomeId.MESA_PLATEAU) {
        height = shapePlateauHeight(height, this.seed, x, z, {
          biomeId,
          continent,
          detail,
          ridge,
        });
      } else {
        height += ridge * 18;
      }
    } else if (biomeId === BiomeId.SAVANNA_PLATEAU) {
      height = shapePlateauHeight(height, this.seed, x, z, {
        biomeId,
        continent,
        detail,
        ridge,
      });
    } else if (biomeId === BiomeId.SWAMP) {
      height = SEA_LEVEL - 1 + detail * 3;
    } else if (biomeId === BiomeId.OCEAN) {
      height = Math.min(height, SEA_LEVEL - 8 + detail * 4);
    } else if (biomeId === BiomeId.DEEP_OCEAN) {
      height = Math.min(height, SEA_LEVEL - 24 + detail * 6);
    }

    return Math.max(8, Math.min(WORLD_HEIGHT - 24, Math.floor(height)));
  }

  blendedBiomeHeightAt(x, z) {
    const column = normalizeWorldColumnCoords(x, z);
    if (!column) return SEA_LEVEL;

    const centerBiomeId = this.computeBiomeIdAt(column.x, column.z);
    let weightedHeight = 0;
    let weightTotal = 0;

    for (let oz = -HEIGHT_BLEND_RADIUS; oz <= HEIGHT_BLEND_RADIUS; oz += 1) {
      for (let ox = -HEIGHT_BLEND_RADIUS; ox <= HEIGHT_BLEND_RADIUS; ox += 1) {
        const sampleBiomeId = this.computeBiomeIdAt(
          column.x + ox * HEIGHT_BLEND_SAMPLE_SPACING,
          column.z + oz * HEIGHT_BLEND_SAMPLE_SPACING,
        );
        if (!canBlendBiomeHeights(centerBiomeId, sampleBiomeId)) continue;

        const distanceSq = ox * ox + oz * oz;
        const weight = distanceSq === 0 ? 4 : 1 / distanceSq;
        weightedHeight += this.biomeHeightAt(column.x, column.z, sampleBiomeId) * weight;
        weightTotal += weight;
      }
    }

    const height = weightTotal <= 0
      ? this.biomeHeightAt(column.x, column.z, centerBiomeId)
      : weightedHeight / weightTotal;
    return this.shapeRiverAndShoreHeightAt(column.x, column.z, height, centerBiomeId);
  }

  shapeRiverAndShoreHeightAt(x, z, height, biomeId) {
    if (this.biomeModifications.has(columnKey(x, z))) {
      return clampWorldHeight(height);
    }

    let shaped = height;
    const preliminaryHeight = this.preliminaryHeightAt(x, z);
    const riverLayer = riverLayerAt(this.seed, x, z, preliminaryHeight);
    if (riverLayer.valleyStrength > 0) {
      const floorNoise = fbm2(x / 38, z / 38, this.seed + 7401, 2) - 0.5;
      const shoulderTarget = RIVER_SHOULDER_TARGET_Y + floorNoise * 4;
      const channelTarget = RIVER_CHANNEL_TARGET_Y + floorNoise * 2;
      const shoulderStrength = riverLayer.valleyStrength * (1 - riverLayer.channelStrength) * 0.72;
      if (shoulderTarget < shaped && shoulderStrength > 0) {
        shaped = lerp(shaped, shoulderTarget, shoulderStrength);
      }

      const channelStrength = biomeId === BiomeId.RIVER
        ? Math.max(0.9, riverLayer.channelStrength)
        : riverLayer.channelStrength;
      if (biomeId === BiomeId.RIVER && channelStrength > 0) {
        shaped = lerp(shaped, channelTarget, channelStrength);
      } else if (channelTarget < shaped && channelStrength > 0) {
        shaped = lerp(shaped, channelTarget, channelStrength);
      }
    }

    if (biomeId === BiomeId.BEACH || biomeId === BiomeId.COLD_BEACH) {
      const shoreNoise = fbm2(x / 32, z / 32, this.seed + 7411, 2) - 0.5;
      const shoreTarget = SEA_LEVEL + shoreNoise * 2;
      shaped = clamp(lerp(shaped, shoreTarget, 0.82), SEA_LEVEL - 1, SEA_LEVEL + 2);
    } else if (biomeId === BiomeId.STONE_BEACH) {
      const shoreNoise = fbm2(x / 28, z / 28, this.seed + 7421, 3) - 0.5;
      const roughTarget = SEA_LEVEL + 3 + shoreNoise * 9;
      shaped = Math.min(shaped, roughTarget);
      shaped = clamp(shaped, SEA_LEVEL - 1, SEA_LEVEL + 11);
    } else if (this.canApplyCommonShoreShoulder(biomeId)) {
      const shoreStrength = 1 - smoothstep(SEA_LEVEL + 2, SEA_LEVEL + 12, preliminaryHeight);
      if (shoreStrength > 0) {
        const shoreNoise = fbm2(x / 40, z / 40, this.seed + 7431, 2) - 0.5;
        const shoreTarget = SEA_LEVEL + 3 + shoreNoise * 3;
        if (shoreTarget < shaped) shaped = lerp(shaped, shoreTarget, shoreStrength * 0.58);
      }
    }

    return clampWorldHeight(shaped);
  }

  canApplyCommonShoreShoulder(biomeId) {
    const category = getBiomeCategory(biomeId);
    if (category === BiomeCategory.OCEAN || category === BiomeCategory.RIVER || category === BiomeCategory.BEACH) {
      return false;
    }
    return !(
      isExtremeHillsBiome(biomeId) ||
      biomeId === BiomeId.MESA ||
      biomeId === BiomeId.MESA_PLATEAU ||
      biomeId === BiomeId.SAVANNA_PLATEAU ||
      biomeId === BiomeId.ICE_PLAINS_SPIKES
    );
  }

  explainTerrainColumn(x, z, { y = null } = {}) {
    const column = normalizeWorldColumnCoords(x, z);
    if (!column) {
      return null;
    }

    const height = this.heightAt(column.x, column.z);
    const preliminaryHeight = this.preliminaryHeightAt(column.x, column.z);
    const biomeId = this.computeBiomeIdAt(column.x, column.z);
    const biome = getBiome(biomeId);
    const biomeLayers = selectBiomeLayers(this.seed, column.x, column.z, preliminaryHeight);
    const sampleY = Math.max(0, Math.min(WORLD_HEIGHT - 1, Math.floor(Number.isFinite(y) ? y : height)));
    const localSlope = this.terrainLocalSlopeAt(column.x, column.z, height);
    const surfaceDepth = this.surfaceDepthAt(column.x, column.z, biomeId);
    const densityValue = this.terrainDensityAt(column.x + 0.5, sampleY + 0.5, column.z + 0.5);
    const depthBelowSurface = height - sampleY;
    const baseSurfaceBlockId = this.surfaceReplacementBlockForColumn(
      column.x,
      height,
      column.z,
      height,
      biomeId,
      this.baseTerrainBlockForColumn(height, height),
    );
    const topBlockId = this.postTerrainFeatureBlockAt(column.x, height, column.z);
    const sampleBlockId = this.postTerrainFeatureBlockAt(column.x, sampleY, column.z);
    const carvedBlockId = this.carvedBlockAt(column.x, sampleY, column.z, height);
    const caveAtSampleY = this.caveCarveAt(column.x, sampleY, column.z, height);
    const ravineAtSampleY = this.ravineCarveAt(column.x, sampleY, column.z, height);
    const caveNearSurface = this.hasCarverNearSurface(column.x, column.z, height, "cave");
    const ravineNearSurface = this.hasCarverNearSurface(column.x, column.z, height, "ravine");
    const caveCellX = floorDiv(column.x, CAVE_SYSTEM_CELL_SIZE);
    const caveCellZ = floorDiv(column.z, CAVE_SYSTEM_CELL_SIZE);
    const caveSystem = this.getCaveSystemCandidate(caveCellX, caveCellZ);
    const shoreMask = terrainShoreMask(preliminaryHeight, biomeId, biomeLayers.landOcean?.kind, this.canApplyCommonShoreShoulder(biomeId));
    const mountainMask = terrainMountainMaskAt(this.seed, column.x, column.z, biomeId);
    const plateauMask = terrainPlateauMaskAt(this.seed, column.x, column.z, biomeId);

    return {
      x: column.x,
      z: column.z,
      sampleY,
      height,
      preliminaryHeight,
      localSlope,
      biome: {
        id: biomeId,
        key: biome.key,
        name: biome.name,
        category: getBiomeCategory(biomeId),
        baseHeight: biome.baseHeight,
        heightVariation: biome.heightVariation,
      },
      biomeLayers: summarizeBiomeLayers(biomeLayers),
      density: {
        sample: densityValue,
        depthBelowSurface,
        surfaceDepth,
      },
      river: {
        distance: biomeLayers.riverLayer.distance,
        channelStrength: biomeLayers.riverLayer.channelStrength,
        valleyStrength: biomeLayers.riverLayer.valleyStrength,
        isRiver: biomeLayers.riverLayer.isRiver,
      },
      shore: {
        kind: biomeLayers.landOcean?.kind ?? "land",
        mask: shoreMask,
        shoreBiomeKey: biomeKeyForId(biomeLayers.shoreBiomeId),
      },
      mountain: {
        mask: mountainMask,
        plateauMask,
      },
      surface: {
        surfaceDepth,
        baseSurfaceBlock: blockSummary(baseSurfaceBlockId),
        topBlock: blockSummary(topBlockId),
        sampleBlock: blockSummary(sampleBlockId),
      },
      carver: {
        atSampleY: terrainCarverName(caveAtSampleY, ravineAtSampleY),
        carvedBlock: carvedBlockId == null ? null : blockSummary(carvedBlockId),
        caveAtSampleY,
        ravineAtSampleY,
        caveNearSurface,
        ravineNearSurface,
        caveSystemId: caveSystem ? `${caveCellX},${caveCellZ}` : null,
        caveSystemHasEntrance: caveSystem?.hasEntrance ?? false,
      },
      factors: terrainExplanationFactors({
        biome,
        localSlope,
        riverLayer: biomeLayers.riverLayer,
        shoreMask,
        mountainMask,
        plateauMask,
        caveAtSampleY,
        ravineAtSampleY,
        caveNearSurface,
        ravineNearSurface,
        topBlockId,
      }),
    };
  }

  terrainLocalSlopeAt(x, z, height = this.heightAt(x, z)) {
    let slope = 0;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dz === 0) continue;
        slope = Math.max(slope, Math.abs(height - this.heightAt(x + dx, z + dz)));
      }
    }
    return slope;
  }

  hasCarverNearSurface(x, z, height, type) {
    const minY = Math.max(CAVE_MIN_Y + 1, height - 12);
    const maxY = Math.min(WORLD_HEIGHT - 2, height);
    for (let y = minY; y <= maxY; y += 1) {
      if (type === "ravine" && this.ravineCarveAt(x, y, z, height)) return true;
      if (type === "cave" && this.caveCarveAt(x, y, z, height)) return true;
    }
    return false;
  }

  biomeAt(x, z) {
    return this.getBiomeNameAt(x, z);
  }

  getBiomeNameAt(x, z) {
    return getBiomeName(this.getBiomeIdAt(x, z));
  }

  getBiomeIdAt(x, z) {
    const column = normalizeWorldColumnCoords(x, z);
    if (!column) return DEFAULT_BIOME_ID;

    const cx = floorDiv(column.x, CHUNK_SIZE);
    const cz = floorDiv(column.z, CHUNK_SIZE);
    const chunk = this.getChunk(cx, cz);
    if (chunk) {
      return normalizeBiomeId(chunk.getBiomeLocal(localCoord(column.x), localCoord(column.z)));
    }

    return this.computeBiomeIdAt(column.x, column.z);
  }

  computeBiomeIdAt(x, z) {
    const column = normalizeWorldColumnCoords(x, z);
    if (!column) return DEFAULT_BIOME_ID;

    const key = columnKey(column.x, column.z);
    if (this.biomeModifications.has(key)) return this.biomeModifications.get(key);

    return selectBiomeId(this.seed, column.x, column.z, this.preliminaryHeightAt(column.x, column.z));
  }

  baseBlockAt(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return BlockId.AIR;

    const height = this.heightAt(x, z);
    const biomeId = this.getBiomeIdAt(x, z);
    const baseId = this.baseTerrainBlockForColumn(y, height);
    const surfacedId = this.surfaceReplacementBlockForColumn(x, y, z, height, biomeId, baseId);
    const carvedId = this.carvedBlockAt(x, y, z, height);
    let id = carvedId ?? surfacedId;
    if (id === BlockId.STONE) id = this.oreCandidateBlockAt(x, y, z, biomeId) ?? id;
    return id;
  }

  baseTerrainBlockForColumn(y, height) {
    if (y < 0 || y >= WORLD_HEIGHT) return BlockId.AIR;
    if (y === 0) return BlockId.BEDROCK;
    if (y > height) return y <= SEA_LEVEL ? BlockId.WATER : BlockId.AIR;
    return BlockId.STONE;
  }

  blockForColumn(y, height, biomeId, x = 0, z = 0) {
    const baseId = this.baseTerrainBlockForColumn(y, height);
    return this.surfaceReplacementBlockForColumn(x, y, z, height, biomeId, baseId);
  }

  surfaceDepthAt(x, z, biomeId) {
    const biome = getBiome(biomeId);
    const surface = biome.surface || {};
    const baseDepth = Number.isFinite(surface.baseDepth) ? surface.baseDepth : 3;
    const depthNoise = fbm2(x / 24, z / 24, this.seed + 7301, 3) - 0.5;
    const patchNoise = fbm2(x / 9, z / 9, this.seed + 7302, 2) - 0.5;
    return Math.max(
      SURFACE_DEPTH_MIN,
      Math.min(SURFACE_DEPTH_MAX, Math.floor(baseDepth + depthNoise * 3 + patchNoise * 1.5)),
    );
  }

  surfaceReplacementBlockForColumn(x, y, z, height, biomeId, baseId = this.baseTerrainBlockForColumn(y, height)) {
    if (baseId === BlockId.BEDROCK || baseId === BlockId.LAVA) return baseId;
    if (baseId === BlockId.AIR) {
      return this.shouldPlaceSnowLayerAt(x, y, z, height, biomeId) ? BlockId.SNOW : BlockId.AIR;
    }
    if (baseId === BlockId.WATER) {
      return this.shouldFreezeWaterAt(x, y, z, height, biomeId) ? BlockId.ICE : BlockId.WATER;
    }
    if (baseId !== BlockId.STONE) return baseId;

    const biome = getBiome(biomeId);
    const surface = biome.surface || {};
    const depth = this.surfaceDepthAt(x, z, biomeId);
    const belowSurface = height - y;

    if (height <= SEA_LEVEL - 2) {
      if (belowSurface === 0) return surface.oceanFloor ?? surface.underwaterTop ?? BlockId.GRAVEL;
      if (belowSurface < depth) return surface.filler ?? surface.oceanFloor ?? BlockId.GRAVEL;
      return surface.deepFiller ?? BlockId.STONE;
    }

    if (height <= SEA_LEVEL + 1) {
      if (belowSurface === 0) return surface.underwaterTop ?? surface.top ?? BlockId.SAND;
      if (belowSurface < depth) return surface.filler ?? BlockId.DIRT;
      if (surface.deepFiller && belowSurface < depth + 4) return surface.deepFiller;
      return BlockId.STONE;
    }

    const exposedMountainStone = surface.exposedStone &&
      belowSurface < depth &&
      this.shouldExposeMountainStoneAt(x, z, height, biomeId);

    if (belowSurface === 0) {
      return exposedMountainStone ? BlockId.STONE : this.surfaceTopBlockAt(x, z, biomeId, surface);
    }
    if (surface.mesaBands && y >= SEA_LEVEL - 8) return this.mesaBandBlockAt(x, y, z);
    if (exposedMountainStone) return BlockId.STONE;
    if (belowSurface < depth) return surface.filler ?? BlockId.DIRT;
    if (surface.deepFiller && belowSurface < depth + 4) return surface.deepFiller;
    if (surface.mesaBands && y >= SEA_LEVEL - 16) return this.mesaBandBlockAt(x, y, z);
    return BlockId.STONE;
  }

  surfaceTopBlockAt(x, z, biomeId, surface = getBiome(biomeId).surface || {}) {
    if (
      surface.coarseDirtPatches &&
      hash2(Math.floor(x / 5), Math.floor(z / 5), this.seed + 7311) > 0.72
    ) {
      return BlockId.DIRT;
    }
    return surface.top ?? BlockId.GRASS;
  }

  shouldExposeMountainStoneAt(x, z, height, biomeId) {
    if (!isExtremeHillsBiome(biomeId)) return false;
    if (height >= 112) return true;
    if (height < SEA_LEVEL + 18) return false;

    const localSlope = Math.max(
      Math.abs(height - this.heightAt(x + 1, z)),
      Math.abs(height - this.heightAt(x - 1, z)),
      Math.abs(height - this.heightAt(x, z + 1)),
      Math.abs(height - this.heightAt(x, z - 1)),
    );
    const altitudeExposure = smoothstep(SEA_LEVEL + 18, SEA_LEVEL + 46, height);
    const slopeExposure = smoothstep(1, 4, localSlope);
    const patchNoise = fbm2(x / 29, z / 29, this.seed + 7331, 3);

    return patchNoise + altitudeExposure * 0.35 + slopeExposure * 0.25 > 0.78;
  }

  mesaBandBlockAt(x, y, z) {
    const shift = Math.floor((fbm2(x / 48, z / 48, this.seed + 7321, 2) - 0.5) * 4);
    return mesaBandBlock(y + shift);
  }

  shouldPlaceSnowLayerAt(x, y, z, height, biomeId) {
    if (y !== height + 1 || height < SEA_LEVEL || y >= WORLD_HEIGHT) return false;

    const biome = getBiome(biomeId);
    if (biome.surface?.snowLayer) return true;
    return biome.temperature <= 0.15 || (biome.temperature <= 0.25 && height >= 96);
  }

  shouldFreezeWaterAt(x, y, z, height, biomeId) {
    if (y !== SEA_LEVEL || height >= SEA_LEVEL) return false;

    const biome = getBiome(biomeId);
    return Boolean(biome.surface?.freezesWater) || biome.temperature <= 0.15;
  }

  blockForDensityColumn(densityArtifact, x, y, z, height, biomeId) {
    const kind = densityBaseBlockKind(densityArtifact, x, y, z);
    const baseId = kind === "solid"
      ? this.baseTerrainBlockForColumn(Math.min(y, height), height)
      : kind === "water"
        ? BlockId.WATER
        : BlockId.AIR;
    return this.surfaceReplacementBlockForColumn(x, y, z, height, biomeId, baseId);
  }

  caveCarveAt(x, y, z, height = this.heightAt(x, z)) {
    if (y <= CAVE_MIN_Y || y > height || y >= WORLD_HEIGHT - 8) return false;
    if (y < height - CAVE_SURFACE_CLEARANCE && this.caveNoiseCarveAt(x, y, z, height)) return true;
    return this.caveSystemCarveAt(x, y, z, height);
  }

  caveNoiseCarveAt(x, y, z, height = this.heightAt(x, z)) {
    if (y <= CAVE_MIN_Y || y >= height - CAVE_SURFACE_CLEARANCE || y >= WORLD_HEIGHT - 8) return false;
    const vertical = Math.max(0, 1 - Math.abs(y - 34) / 38);
    if (vertical <= 0) return false;

    const gate = fbm3(x / 104, y / 42, z / 104, this.seed + 3001, 3);
    if (gate < 0.56) return false;

    const tunnelA = Math.abs(fbm3(x / 42, y / 18, z / 42, this.seed + 3011, 3) - 0.5);
    const tunnelB = Math.abs(fbm3((x + 91) / 48, z / 48, y / 20, this.seed + 3021, 3) - 0.5);
    const tunnel = Math.min(tunnelA, tunnelB);
    return tunnel < 0.035 + vertical * 0.018;
  }

  caveSystemCarveAt(x, y, z, height = this.heightAt(x, z)) {
    if (y <= CAVE_MIN_Y || y > height || y >= WORLD_HEIGHT - 8) return false;

    const cellX = floorDiv(x, CAVE_SYSTEM_CELL_SIZE);
    const cellZ = floorDiv(z, CAVE_SYSTEM_CELL_SIZE);
    for (let dz = -CAVE_SYSTEM_SEARCH_RADIUS; dz <= CAVE_SYSTEM_SEARCH_RADIUS; dz += 1) {
      for (let dx = -CAVE_SYSTEM_SEARCH_RADIUS; dx <= CAVE_SYSTEM_SEARCH_RADIUS; dx += 1) {
        if (this.caveSystemCandidateCarvesAt(cellX + dx, cellZ + dz, x, y, z, height)) return true;
      }
    }
    return false;
  }

  caveSystemCandidateCarvesAt(cellX, cellZ, x, y, z, height) {
    const system = this.getCaveSystemCandidate(cellX, cellZ);
    if (!system) return false;

    const { originX, originY, originZ, originHeight, hasEntrance } = system;
    if (Math.abs(x - originX) > CAVE_SYSTEM_MAX_REACH || Math.abs(z - originZ) > CAVE_SYSTEM_MAX_REACH) return false;
    if (y < originY - 38 || y > originY + 38) return false;

    if (hasEntrance && y >= originHeight - 15 && y <= height) {
      const depth = Math.max(0, originHeight - y);
      const radius = system.entranceRadius + (1 - depth / 15) * 1.8;
      const dx = (x + 0.5 - originX) / radius;
      const dz = (z + 0.5 - originZ) / radius;
      if (dx * dx + dz * dz <= 1) return true;
    }

    if (system.roomRadius > 0 && y < height - 1) {
      const radius = system.roomRadius;
      const dx = (x + 0.5 - originX) / radius;
      const dy = (y + 0.5 - originY) / (radius * 0.72);
      const dz = (z + 0.5 - originZ) / radius;
      if (dx * dx + dy * dy + dz * dz <= 1) return true;
    }

    for (const trunk of system.trunks) {
      if (this.caveTunnelCarvesAt(x, y, z, height, trunk)) return true;
      for (const branch of trunk.branches) {
        if (this.caveTunnelCarvesAt(x, y, z, height, branch)) return true;
      }
    }

    return false;
  }

  getCaveSystemCandidate(cellX, cellZ) {
    const key = `${cellX},${cellZ}`;
    if (this.caveSystemCache.has(key)) return this.caveSystemCache.get(key);

    const systemRoll = hash2(cellX, cellZ, this.seed + 5101);
    if (systemRoll > 0.58) {
      if (this.caveSystemCache.size > CAVE_SYSTEM_CACHE_LIMIT) this.caveSystemCache.clear();
      this.caveSystemCache.set(key, null);
      return null;
    }

    const originX = cellX * CAVE_SYSTEM_CELL_SIZE + 16 + hash2(cellX, cellZ, this.seed + 5111) * (CAVE_SYSTEM_CELL_SIZE - 32);
    const originZ = cellZ * CAVE_SYSTEM_CELL_SIZE + 16 + hash2(cellX, cellZ, this.seed + 5121) * (CAVE_SYSTEM_CELL_SIZE - 32);
    const originHeight = this.heightAt(originX, originZ);
    const hasEntrance = originHeight > SEA_LEVEL + 8 && hash2(cellX, cellZ, this.seed + 5131) < 0.85;
    const lowY = 16 + hash2(cellX, cellZ, this.seed + 5141) * 36;
    const entranceY = originHeight - (3 + hash2(cellX, cellZ, this.seed + 5151) * 9);
    const originY = hasEntrance
      ? clamp(entranceY, CAVE_MIN_Y + 8, Math.min(originHeight, 72))
      : clamp(lowY, CAVE_MIN_Y + 8, Math.min(originHeight - CAVE_SURFACE_CLEARANCE, 68));
    const roomRoll = hash2(cellX, cellZ, this.seed + 5161);
    const system = {
      originX,
      originY,
      originZ,
      originHeight,
      hasEntrance,
      entranceRadius: 3.6 + hash2(cellX, cellZ, this.seed + 5152) * 2.8,
      roomRadius: roomRoll < 0.82 ? 4.5 + hash2(cellX, cellZ, this.seed + 5162) * 4.5 : 0,
      trunks: [],
    };

    const trunkCount = hash2(cellX, cellZ, this.seed + 5171) > 0.45 ? 2 : 1;
    for (let trunk = 0; trunk < trunkCount; trunk += 1) {
      const yaw = hash2(cellX, cellZ, this.seed + 5181 + trunk * 37) * Math.PI * 2;
      const entrancePitch = hasEntrance && trunk === 0
        ? -0.18 - hash2(cellX, cellZ, this.seed + 5191) * 0.18
        : 0;
      const pitch = entrancePitch + (hash2(cellX, cellZ, this.seed + 5201 + trunk * 37) - 0.5) * 0.22;
      const length = 64 + hash2(cellX, cellZ, this.seed + 5211 + trunk * 37) * 48;
      const radius = 2.8 + hash2(cellX, cellZ, this.seed + 5221 + trunk * 37) * 1.7;
      const phase = hash2(cellX, cellZ, this.seed + 5231 + trunk * 37) * Math.PI * 2;
      const phaseY = hash2(cellX, cellZ, this.seed + 5241 + trunk * 37) * Math.PI * 2;
      const bend = 3 + hash2(cellX, cellZ, this.seed + 5251 + trunk * 37) * 7;
      const trunkDescriptor = {
        originX,
        originY,
        originZ,
        yaw,
        pitch,
        length,
        radius,
        phase,
        phaseY,
        bend,
        allowSurfaceEntrance: hasEntrance && trunk === 0,
        branches: [],
      };

      const branchCount = 3 + Math.floor(hash2(cellX, cellZ, this.seed + 5261 + trunk * 37) * 3);
      for (let branch = 0; branch < branchCount; branch += 1) {
        if (hash2(cellX, cellZ, this.seed + 5271 + trunk * 101 + branch * 17) > 0.86) continue;
        const branchT = 0.3 + branch * 0.18 + hash2(cellX, cellZ, this.seed + 5281 + trunk * 101 + branch * 17) * 0.12;
        const branchX = cavePathX(originX, yaw, length, bend, phase, branchT);
        const branchY = cavePathY(originY, pitch, length, phaseY, branchT);
        const branchZ = cavePathZ(originZ, yaw, length, bend, phase, branchT);
        const branchYaw = yaw + (hash2(cellX, cellZ, this.seed + 5291 + trunk * 101 + branch * 17) < 0.5 ? -1 : 1) *
          (0.72 + hash2(cellX, cellZ, this.seed + 5301 + trunk * 101 + branch * 17) * 0.82);
        const branchPitch = (hash2(cellX, cellZ, this.seed + 5311 + trunk * 101 + branch * 17) - 0.5) * 0.28;
        const branchLength = 24 + hash2(cellX, cellZ, this.seed + 5321 + trunk * 101 + branch * 17) * 34;
        const branchRadius = radius * (0.65 + hash2(cellX, cellZ, this.seed + 5331 + trunk * 101 + branch * 17) * 0.25);
        const branchPhase = hash2(cellX, cellZ, this.seed + 5341 + trunk * 101 + branch * 17) * Math.PI * 2;
        const branchPhaseY = hash2(cellX, cellZ, this.seed + 5351 + trunk * 101 + branch * 17) * Math.PI * 2;
        const branchBend = 2 + hash2(cellX, cellZ, this.seed + 5361 + trunk * 101 + branch * 17) * 4;
        trunkDescriptor.branches.push({
          originX: branchX,
          originY: branchY,
          originZ: branchZ,
          yaw: branchYaw,
          pitch: branchPitch,
          length: branchLength,
          radius: branchRadius,
          phase: branchPhase,
          phaseY: branchPhaseY,
          bend: branchBend,
          allowSurfaceEntrance: false,
        });
      }
      system.trunks.push(trunkDescriptor);
    }

    if (this.caveSystemCache.size > CAVE_SYSTEM_CACHE_LIMIT) this.caveSystemCache.clear();
    this.caveSystemCache.set(key, system);
    return system;
  }

  caveTunnelCarvesAt(x, y, z, height, tunnel) {
    if (!tunnel.allowSurfaceEntrance && y >= height - CAVE_SURFACE_CLEARANCE) return false;
    if (tunnel.allowSurfaceEntrance && y > height) return false;

    const px = x + 0.5;
    const py = y + 0.5;
    const pz = z + 0.5;
    let previousX = tunnel.originX;
    let previousY = tunnel.originY;
    let previousZ = tunnel.originZ;

    for (let segment = 1; segment <= CAVE_SYSTEM_SEGMENTS; segment += 1) {
      const t = segment / CAVE_SYSTEM_SEGMENTS;
      const currentX = cavePathX(tunnel.originX, tunnel.yaw, tunnel.length, tunnel.bend, tunnel.phase, t);
      const currentY = cavePathY(tunnel.originY, tunnel.pitch, tunnel.length, tunnel.phaseY, t);
      const currentZ = cavePathZ(tunnel.originZ, tunnel.yaw, tunnel.length, tunnel.bend, tunnel.phase, t);
      const midT = (segment - 0.5) / CAVE_SYSTEM_SEGMENTS;
      const taper = 0.45 + Math.sin(midT * Math.PI) * 0.55;
      const segmentRadius = tunnel.radius * taper;

      if (
        Math.abs(px - (previousX + currentX) * 0.5) <= segmentRadius + tunnel.length / CAVE_SYSTEM_SEGMENTS + 1 &&
        Math.abs(py - (previousY + currentY) * 0.5) <= segmentRadius + tunnel.length / CAVE_SYSTEM_SEGMENTS + 1 &&
        Math.abs(pz - (previousZ + currentZ) * 0.5) <= segmentRadius + tunnel.length / CAVE_SYSTEM_SEGMENTS + 1 &&
        distanceToSegment3Sq(px, py, pz, previousX, previousY, previousZ, currentX, currentY, currentZ) <= segmentRadius * segmentRadius
      ) {
        return true;
      }

      previousX = currentX;
      previousY = currentY;
      previousZ = currentZ;
    }

    return false;
  }

  ravineCarveAt(x, y, z, height = this.heightAt(x, z)) {
    if (y <= CAVE_MIN_Y || y >= height - 3) return false;

    const cellX = floorDiv(x, RAVINE_CELL_SIZE);
    const cellZ = floorDiv(z, RAVINE_CELL_SIZE);

    for (let dz = -RAVINE_SEARCH_RADIUS; dz <= RAVINE_SEARCH_RADIUS; dz += 1) {
      for (let dx = -RAVINE_SEARCH_RADIUS; dx <= RAVINE_SEARCH_RADIUS; dx += 1) {
        const rx = cellX + dx;
        const rz = cellZ + dz;
        if (hash2(rx, rz, this.seed + 4101) > 0.075) continue;

        const centerX = rx * RAVINE_CELL_SIZE + 16 + hash2(rx, rz, this.seed + 4111) * (RAVINE_CELL_SIZE - 32);
        const centerZ = rz * RAVINE_CELL_SIZE + 16 + hash2(rx, rz, this.seed + 4121) * (RAVINE_CELL_SIZE - 32);
        const angle = hash2(rx, rz, this.seed + 4131) * Math.PI * 2;
        const length = 88 + hash2(rx, rz, this.seed + 4141) * 104;
        const halfLength = length * 0.5;
        const ax = centerX - Math.cos(angle) * halfLength;
        const az = centerZ - Math.sin(angle) * halfLength;
        const bx = centerX + Math.cos(angle) * halfLength;
        const bz = centerZ + Math.sin(angle) * halfLength;
        const segment = distanceToSegment2(x + 0.5, z + 0.5, ax, az, bx, bz);
        if (segment.along < 0 || segment.along > length) continue;

        const taper = Math.sin(segment.t * Math.PI);
        if (taper <= 0.05) continue;

        const centerY = 24 + hash2(rx, rz, this.seed + 4151) * 36;
        const width = (4 + hash2(rx, rz, this.seed + 4161) * 5) * taper;
        const verticalRadius = (12 + hash2(rx, rz, this.seed + 4171) * 14) * taper;
        const horizontal = segment.distance / Math.max(0.1, width);
        const verticalDistance = (y - centerY) / Math.max(0.1, verticalRadius);
        if (horizontal * horizontal + verticalDistance * verticalDistance < 1) return true;
      }
    }

    return false;
  }

  carvedBlockAt(x, y, z, height = this.heightAt(x, z)) {
    if (!this.caveCarveAt(x, y, z, height) && !this.ravineCarveAt(x, y, z, height)) return null;
    if (y <= LAVA_LEVEL) return BlockId.LAVA;
    if (height <= SEA_LEVEL + 1 && y <= SEA_LEVEL) return BlockId.WATER;
    return BlockId.AIR;
  }

  oreBlockAt(x, y, z, biomeId = this.computeBiomeIdAt(x, z)) {
    const height = this.heightAt(x, z);
    const carvedId = this.carvedBlockAt(x, y, z, height);
    const baseId = carvedId ?? this.blockForColumn(y, height, biomeId);
    if (baseId !== BlockId.STONE) return null;
    return this.oreCandidateBlockAt(x, y, z, biomeId);
  }

  oreCandidateBlockAt(x, y, z, biomeId = this.computeBiomeIdAt(x, z)) {
    for (const ore of ORE_DEFINITIONS) {
      if (y < ore.minY || y > ore.maxY) continue;
      if (ore.emeraldBiomeOnly && !isEmeraldOreBiome(biomeId)) continue;

      let bandFactor = 1;
      if (ore.peakY != null && ore.peakRange != null) {
        bandFactor = 1 - Math.abs(y - ore.peakY) / ore.peakRange;
        if (bandFactor <= 0) continue;
      }

      const gate = fbm3(
        x / ore.gateScale,
        y / (ore.gateScale * 0.5),
        z / ore.gateScale,
        this.seed + ore.seedOffset,
        2,
      );
      if (gate < ore.gateThreshold + (1 - bandFactor) * 0.08) continue;

      const veinA = Math.abs(fbm3(
        x / ore.horizontalScale,
        y / ore.verticalScale,
        z / ore.horizontalScale,
        this.seed + ore.seedOffset + 101,
        3,
      ) - 0.5);
      const veinB = Math.abs(fbm3(
        (x + 37) / (ore.horizontalScale * 0.9),
        z / (ore.horizontalScale * 0.9),
        y / ore.verticalScale,
        this.seed + ore.seedOffset + 211,
        3,
      ) - 0.5);
      const vein = Math.min(veinA, veinB);
      if (vein < ore.veinWidth * bandFactor) return ore.id;
    }

    return null;
  }

  generateChunk(cx, cz, {
    decorate = true,
    terrainMode = "heightmap",
    terrainDensity = null,
  } = {}) {
    const generationStartedAt = currentGenerationTimeMs();
    const chunk = new Chunk(cx, cz);
    chunk.postTerrainStats = createPostTerrainStats();
    const useDensityTerrain = terrainMode === "density";
    const densityArtifact = useDensityTerrain
      ? terrainDensity ?? this.createTerrainDensityArtifact(cx, cz)
      : null;
    const generationArtifacts = createChunkGenerationArtifacts({
      seed: this.seed,
      cx,
      cz,
      worldgenVersion: WORLDGEN_VERSION,
      worldgenSettings: this.worldgenSettings,
      terrainMode: useDensityTerrain ? "density" : "heightmap",
    });
    chunk.generationArtifacts = generationArtifacts;

    if (densityArtifact) {
      chunk.terrainGenerationMode = "density";
      chunk.terrainDensity = densityArtifact;
      chunk.terrainHeightmap = densityArtifact.heightmap;
    } else {
      chunk.terrainGenerationMode = "heightmap";
    }

    const heightmap = densityArtifact ? densityArtifact.heightmap : new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    runGenerationStage(generationArtifacts, "terrain", () => {
      for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
        for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
          const x = cx * CHUNK_SIZE + lx;
          const z = cz * CHUNK_SIZE + lz;
          const columnIndex = lz * CHUNK_SIZE + lx;
          const height = densityArtifact ? densityHeightAt(densityArtifact, lx, lz) : this.heightAt(x, z);
          const biomeId = this.computeBiomeIdAt(x, z);
          chunk.setBiomeLocal(lx, lz, biomeId);
          heightmap[columnIndex] = height;
          generationArtifacts.preliminaryHeightmap[columnIndex] = height;
          generationArtifacts.finalHeightmap[columnIndex] = height;
          generationArtifacts.biomeMap[columnIndex] = biomeId;

          const topY = Math.min(WORLD_HEIGHT - 1, Math.max(height, SEA_LEVEL));

          for (let y = 0; y <= topY; y += 1) {
            const id = densityArtifact
              ? this.baseTerrainBlockForDensityColumn(densityArtifact, x, y, z, height)
              : this.baseTerrainBlockForColumn(y, height);
            if (id !== BlockId.AIR) {
              chunk.setLocal(lx, y, lz, id, DEFAULT_BLOCK_METADATA, SectionDirtyFlag.GENERATED, SectionDirtyReason.GENERATION);
            }
          }
        }
      }
    });
    if (!densityArtifact) chunk.terrainHeightmap = heightmap;

    runGenerationStage(generationArtifacts, "surface", () => {
      this.applySurfaceReplacement(chunk, densityArtifact);
      this.writeGenerationSurfaceMap(chunk, generationArtifacts);
    });
    runGenerationStage(generationArtifacts, "carver", () => {
      this.applyTerrainCarvers(chunk, generationArtifacts);
    });
    runGenerationStage(generationArtifacts, "ore", () => {
      this.applyOreReplacement(chunk, generationArtifacts);
    });
    runGenerationStage(generationArtifacts, "decoration", () => {
      this.getDecorationCandidatesForChunk(chunk);
    });
    runGenerationStage(generationArtifacts, "structure", () => {
      this.getGeneratedStructureCandidatesForChunk(chunk);
    });
    runGenerationStage(generationArtifacts, "lightSources", () => {
      this.rebuildChunkLightSourceLists(chunk);
      this.collectGenerationLightSourceArtifacts(chunk, generationArtifacts);
    });
    generationArtifacts.stageTimings.total = Math.max(0, currentGenerationTimeMs() - generationStartedAt);
    finalizeChunkGenerationArtifacts(generationArtifacts);
    this.recordLastGenerationArtifactStats(chunk);

    chunk.setLifecycleState(ChunkLifecycleState.GENERATED);
    if (decorate) this.decorateChunk(chunk);
    return chunk;
  }

  baseTerrainBlockForDensityColumn(densityArtifact, x, y, z, height) {
    const kind = densityBaseBlockKind(densityArtifact, x, y, z);
    if (kind === "solid") return this.baseTerrainBlockForColumn(Math.min(y, height), height);
    if (kind === "water") return BlockId.WATER;
    return BlockId.AIR;
  }

  applySurfaceReplacement(chunk, densityArtifact = null) {
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = chunk.cx * CHUNK_SIZE + lx;
        const z = chunk.cz * CHUNK_SIZE + lz;
        const height = densityArtifact ? densityHeightAt(densityArtifact, lx, lz) : this.heightAt(x, z);
        const biomeId = chunk.getBiomeLocal(lx, lz);
        const topY = Math.min(WORLD_HEIGHT - 1, Math.max(height + 1, SEA_LEVEL));

        for (let y = 0; y <= topY; y += 1) {
          const current = chunk.getLocal(lx, y, lz);
          const next = this.surfaceReplacementBlockForColumn(x, y, z, height, biomeId, current);
          if (next !== current) {
            chunk.setLocal(lx, y, lz, next, DEFAULT_BLOCK_METADATA, SectionDirtyFlag.GENERATED, SectionDirtyReason.GENERATION);
          }
        }
      }
    }
  }

  applyTerrainCarvers(chunk, generationArtifacts = null) {
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = chunk.cx * CHUNK_SIZE + lx;
        const z = chunk.cz * CHUNK_SIZE + lz;
        const height = chunk.terrainHeightmap?.[lz * CHUNK_SIZE + lx] ?? this.heightAt(x, z);
        const topY = Math.min(WORLD_HEIGHT - 1, Math.max(height, SEA_LEVEL));

        for (let y = CAVE_MIN_Y + 1; y <= topY; y += 1) {
          const carvedId = this.carvedBlockAt(x, y, z, height);
          if (carvedId == null) continue;
          if (generationArtifacts) {
            if (this.ravineCarveAt(x, y, z, height)) setGenerationMaskBit(generationArtifacts.ravineMask, lx, y, lz);
            else setGenerationMaskBit(generationArtifacts.caveMask, lx, y, lz);
          }
          chunk.setLocal(lx, y, lz, carvedId, DEFAULT_BLOCK_METADATA, SectionDirtyFlag.GENERATED, SectionDirtyReason.GENERATION);
        }
      }
    }
  }

  applyOreReplacement(chunk, generationArtifacts = null) {
    const stats = ensurePostTerrainStats(chunk);
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = chunk.cx * CHUNK_SIZE + lx;
        const z = chunk.cz * CHUNK_SIZE + lz;
        const biomeId = chunk.getBiomeLocal(lx, lz);
        const maxY = Math.min(128, chunk.terrainHeightmap?.[lz * CHUNK_SIZE + lx] ?? this.heightAt(x, z));

        for (let y = 1; y <= maxY; y += 1) {
          if (chunk.getLocal(lx, y, lz) !== BlockId.STONE) continue;
          const oreId = this.oreCandidateBlockAt(x, y, z, biomeId);
          if (oreId != null) {
            stats.ores.candidates += 1;
            if (generationArtifacts) generationArtifacts.oreCandidates.push(packBlockCandidate(lx, y, lz, oreId));
            if (chunk.setLocal(lx, y, lz, oreId, DEFAULT_BLOCK_METADATA, SectionDirtyFlag.GENERATED, SectionDirtyReason.GENERATION)) {
              stats.ores.placed += 1;
            }
          }
        }
      }
    }
  }

  writeGenerationSurfaceMap(chunk, generationArtifacts = chunk?.generationArtifacts) {
    if (!chunk || !generationArtifacts) return;

    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const columnIndex = lz * CHUNK_SIZE + lx;
        let topId = BlockId.AIR;
        let topY = 0;
        for (let y = WORLD_HEIGHT - 1; y >= 0; y -= 1) {
          const id = chunk.getLocal(lx, y, lz);
          if (id === BlockId.AIR) continue;
          topId = id;
          topY = y;
          break;
        }
        generationArtifacts.surfaceMap[columnIndex] = topId;
        generationArtifacts.finalHeightmap[columnIndex] = topY;
      }
    }
  }

  collectGenerationLightSourceArtifacts(chunk, generationArtifacts = chunk?.generationArtifacts) {
    if (!chunk || !generationArtifacts) return 0;

    generationArtifacts.lightSourceCandidates = [];
    let count = 0;
    chunk.forEachAllocatedSection((section, sy) => {
      const baseY = sy * CHUNK_SECTION_SIZE;
      section.forEachBlockLightSource((lx, ly, lz, id) => {
        if ((BLOCK_LIGHT_EMISSION[id] ?? 0) <= 0) return;
        generationArtifacts.lightSourceCandidates.push(packBlockCandidate(lx, baseY + ly, lz, id));
        count += 1;
      });
    });
    generationArtifacts.postProcessingQueues.lightSources = count;
    return count;
  }

  rebuildChunkLightSourceLists(chunk) {
    if (!chunk) return 0;
    let total = 0;
    chunk.forEachAllocatedSection((section) => {
      total += section.rebuildBlockLightSources((id) => (BLOCK_LIGHT_EMISSION[id] ?? 0) > 0);
    });
    return total;
  }

  applyLightSourceCandidatesToChunk(chunk, candidates) {
    if (!chunk || !candidates) return null;
    for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
      chunk.getSection(sy)?.clearBlockLightSources();
    }

    let total = 0;
    for (const packed of candidates) {
      const candidate = unpackBlockCandidate(packed);
      const section = chunk.getSection(sectionIndexForY(candidate.y));
      if (!section) continue;
      const ly = sectionLocalY(candidate.y);
      const id = section.getLocal(candidate.lx, ly, candidate.lz);
      if ((BLOCK_LIGHT_EMISSION[id] ?? 0) <= 0) continue;
      section.setBlockLightSourceLocal(candidate.lx, ly, candidate.lz, true);
      total += 1;
    }
    return total;
  }

  updateSectionLightSourceForBlock(x, y, z, previousState, nextState) {
    const chunk = this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    const section = chunk?.getSection(sectionIndexForY(y));
    if (!section) return false;

    const previousEmission = BLOCK_LIGHT_EMISSION[previousState?.id] ?? 0;
    const nextEmission = BLOCK_LIGHT_EMISSION[nextState?.id] ?? 0;
    if (previousEmission <= 0 && nextEmission <= 0) return false;

    section.setBlockLightSourceLocal(localCoord(x), sectionLocalY(y), localCoord(z), nextEmission > 0);
    return true;
  }

  decorateChunk(chunk) {
    if (!chunk || isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED)) return false;

    ensurePostTerrainStats(chunk);
    this.addGeneratedLakes(chunk);
    this.addGeneratedStructures(chunk);
    this.addBiomeDecorations(chunk);
    this.applyChunkSectionRecords(chunk);
    this.applyModifications(chunk);
    this.applyBlockEntities(chunk);
    this.rebuildChunkLightSourceLists(chunk);
    this.wakeDeferredLightBoundariesForChunk(chunk.cx, chunk.cz);
    chunk.setLifecycleState(ChunkLifecycleState.DECORATED);
    return true;
  }

  getLakeCandidatesForChunk(chunk) {
    if (!chunk) return [];

    const minX = chunk.cx * CHUNK_SIZE;
    const minZ = chunk.cz * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1;
    const maxZ = minZ + CHUNK_SIZE - 1;
    const startCellX = floorDiv(minX - LAKE_MAX_RADIUS_XZ, LAKE_CELL_SIZE);
    const endCellX = floorDiv(maxX + LAKE_MAX_RADIUS_XZ, LAKE_CELL_SIZE);
    const startCellZ = floorDiv(minZ - LAKE_MAX_RADIUS_XZ, LAKE_CELL_SIZE);
    const endCellZ = floorDiv(maxZ + LAKE_MAX_RADIUS_XZ, LAKE_CELL_SIZE);
    const candidates = [];

    for (let cellZ = startCellZ; cellZ <= endCellZ; cellZ += 1) {
      for (let cellX = startCellX; cellX <= endCellX; cellX += 1) {
        const candidate = this.getLakeCandidate(cellX, cellZ);
        if (candidate && boxesOverlapXZ(candidate.bounds, { minX, maxX, minZ, maxZ })) {
          candidates.push(candidate);
        }
      }
    }

    candidates.sort(compareGeneratedFeatureCandidates);
    return candidates;
  }

  getLakeCandidate(cellX, cellZ) {
    const key = `${cellX},${cellZ}`;
    if (this.lakeCandidateCache.has(key)) return this.lakeCandidateCache.get(key);

    const biomeId = this.computeBiomeIdAt(
      cellX * LAKE_CELL_SIZE + Math.floor(LAKE_CELL_SIZE / 2),
      cellZ * LAKE_CELL_SIZE + Math.floor(LAKE_CELL_SIZE / 2),
    );
    const category = getBiomeCategory(biomeId);
    if (
      category === BiomeCategory.OCEAN ||
      category === BiomeCategory.RIVER ||
      category === BiomeCategory.BEACH
    ) {
      this.cacheLakeCandidate(key, null);
      return null;
    }

    const lavaRoll = hash2(cellX, cellZ, this.seed + 7601);
    const waterRoll = hash2(cellX, cellZ, this.seed + 7602);
    const fluidId = lavaRoll < LAVA_LAKE_CHANCE
      ? BlockId.LAVA
      : waterRoll < waterLakeChanceForBiome(biomeId)
        ? BlockId.WATER
        : null;
    if (fluidId == null) {
      this.cacheLakeCandidate(key, null);
      return null;
    }

    const centerX = cellX * LAKE_CELL_SIZE + 4 + Math.floor(hash2(cellX, cellZ, this.seed + 7611) * (LAKE_CELL_SIZE - 8));
    const centerZ = cellZ * LAKE_CELL_SIZE + 4 + Math.floor(hash2(cellX, cellZ, this.seed + 7621) * (LAKE_CELL_SIZE - 8));
    const surfaceY = this.heightAt(centerX, centerZ);
    if (surfaceY <= SEA_LEVEL + 3) {
      this.cacheLakeCandidate(key, null);
      return null;
    }

    const radiusX = 4.5 + hash2(cellX, cellZ, this.seed + 7631) * 2.8;
    const radiusZ = 4.5 + hash2(cellX, cellZ, this.seed + 7641) * 2.8;
    const radiusY = 2.2 + hash2(cellX, cellZ, this.seed + 7651) * 1.5;
    const nearSurface = fluidId === BlockId.WATER && hash2(cellX, cellZ, this.seed + 7661) < 0.38;
    const centerY = nearSurface
      ? clamp(surfaceY - (2 + Math.floor(hash2(cellX, cellZ, this.seed + 7671) * 3)), SEA_LEVEL + 1, surfaceY - 2)
      : deterministicLakeSubsurfaceY(this.seed, cellX, cellZ, fluidId, surfaceY);
    if (centerY == null) {
      this.cacheLakeCandidate(key, null);
      return null;
    }

    const candidate = Object.freeze({
      id: `lake:${fluidId}:${cellX},${cellZ}`,
      type: fluidId === BlockId.LAVA ? "lava_lake" : "water_lake",
      cellX,
      cellZ,
      fluidId,
      centerX,
      centerY,
      centerZ,
      radiusX,
      radiusY,
      radiusZ,
      bounds: Object.freeze({
        minX: Math.floor(centerX - radiusX - 1),
        maxX: Math.ceil(centerX + radiusX + 1),
        minY: Math.max(1, Math.floor(centerY - radiusY - 1)),
        maxY: Math.min(WORLD_HEIGHT - 2, Math.ceil(centerY + radiusY + 1)),
        minZ: Math.floor(centerZ - radiusZ - 1),
        maxZ: Math.ceil(centerZ + radiusZ + 1),
      }),
    });
    this.cacheLakeCandidate(key, candidate);
    return candidate;
  }

  cacheLakeCandidate(key, candidate) {
    if (this.lakeCandidateCache.size > LAKE_CANDIDATE_CACHE_LIMIT) this.lakeCandidateCache.clear();
    this.lakeCandidateCache.set(key, candidate);
  }

  addGeneratedLakes(chunk) {
    const stats = ensurePostTerrainStats(chunk);
    let changed = 0;

    for (const candidate of this.getLakeCandidatesForChunk(chunk)) {
      stats.lakes.candidates += 1;
      if (candidate.fluidId === BlockId.LAVA) stats.lakes.lavaCandidates += 1;
      else stats.lakes.waterCandidates += 1;
      changed += this.applyGeneratedLake(chunk, candidate);
    }

    return changed;
  }

  applyGeneratedLake(chunk, candidate) {
    const minX = Math.max(candidate.bounds.minX, chunk.cx * CHUNK_SIZE);
    const maxX = Math.min(candidate.bounds.maxX, chunk.cx * CHUNK_SIZE + CHUNK_SIZE - 1);
    const minZ = Math.max(candidate.bounds.minZ, chunk.cz * CHUNK_SIZE);
    const maxZ = Math.min(candidate.bounds.maxZ, chunk.cz * CHUNK_SIZE + CHUNK_SIZE - 1);
    const stats = ensurePostTerrainStats(chunk);
    let changed = 0;

    for (let y = candidate.bounds.minY; y <= candidate.bounds.maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const id = this.lakeBlockForCandidate(candidate, x, y, z);
          if (id == null) continue;
          const lx = localCoord(x);
          const lz = localCoord(z);
          if (chunk.getLocal(lx, y, lz) === BlockId.BEDROCK) continue;
          if (chunk.setLocal(lx, y, lz, id, DEFAULT_BLOCK_METADATA, SectionDirtyFlag.GENERATED, SectionDirtyReason.GENERATION)) {
            changed += 1;
            stats.lakes.placed += 1;
            if (id === BlockId.LAVA) stats.lakes.lavaPlaced += 1;
            else if (id === BlockId.WATER) stats.lakes.waterPlaced += 1;
          }
        }
      }
    }

    return changed;
  }

  generatedLakeBlockAt(x, y, z) {
    if (y <= 0 || y >= WORLD_HEIGHT) return null;
    const cellX = floorDiv(x, LAKE_CELL_SIZE);
    const cellZ = floorDiv(z, LAKE_CELL_SIZE);

    for (let dz = -LAKE_SEARCH_RADIUS; dz <= LAKE_SEARCH_RADIUS; dz += 1) {
      for (let dx = -LAKE_SEARCH_RADIUS; dx <= LAKE_SEARCH_RADIUS; dx += 1) {
        const candidate = this.getLakeCandidate(cellX + dx, cellZ + dz);
        const id = this.lakeBlockForCandidate(candidate, x, y, z);
        if (id != null) return id;
      }
    }

    return null;
  }

  lakeBlockForCandidate(candidate, x, y, z) {
    if (!candidate || y < candidate.bounds.minY || y > candidate.bounds.maxY) return null;
    if (x < candidate.bounds.minX || x > candidate.bounds.maxX || z < candidate.bounds.minZ || z > candidate.bounds.maxZ) {
      return null;
    }

    const dx = (x + 0.5 - candidate.centerX) / candidate.radiusX;
    const dy = (y + 0.5 - candidate.centerY) / candidate.radiusY;
    const dz = (z + 0.5 - candidate.centerZ) / candidate.radiusZ;
    if (dx * dx + dy * dy + dz * dz > 1) return null;
    return y <= candidate.centerY ? candidate.fluidId : BlockId.AIR;
  }

  postTerrainFeatureBlockAt(x, y, z) {
    const lakeId = this.generatedLakeBlockAt(x, y, z);
    return lakeId ?? this.baseBlockAt(x, y, z);
  }

  addBiomeDecorations(chunk) {
    const stats = ensurePostTerrainStats(chunk);
    const candidates = this.getDecorationCandidatesForChunk(chunk);
    const beforeTreeCandidates = stats.decorations.treeCandidates;
    const beforeSurfaceCandidates = stats.decorations.surfaceCandidates;
    stats.decorations.cachedCandidates += candidates.length;
    stats.decorations.cacheHits += 1;
    stats.decorations.repeatedScansAvoided += candidates.length;

    for (const candidate of candidates) {
      stats.decorations.candidates += 1;
      if (!this.isWorldColumnInChunk(chunk, candidate.x, candidate.z)) {
        stats.decorations.neighborWrites += 1;
      }
      this.maybeAddTree(chunk, candidate.x, candidate.z, candidate.biomeId);
      this.maybeAddSurfaceDecorations(chunk, candidate.x, candidate.z, candidate.biomeId);
    }

    stats.decorations.acceptedCandidates +=
      (stats.decorations.treeCandidates - beforeTreeCandidates) +
      (stats.decorations.surfaceCandidates - beforeSurfaceCandidates);
    chunk.dirty = true;
  }

  getDecorationCandidatesForChunk(chunk) {
    if (!chunk) return [];
    if (chunk.generationDecorationCandidates) return chunk.generationDecorationCandidates;

    const artifact = chunk.generationArtifacts;
    if (
      artifact?.decorationCandidates &&
      artifact.decorationCandidates.length >= DECORATION_CANDIDATE_STRIDE
    ) {
      const candidates = unpackDecorationCandidates(artifact.decorationCandidates);
      chunk.generationDecorationCandidates = candidates;
      return candidates;
    }

    const candidates = this.buildDecorationCandidatesForChunk(chunk);
    chunk.generationDecorationCandidates = candidates;
    if (artifact) {
      artifact.decorationCandidates = [];
      for (const candidate of candidates) {
        artifact.decorationCandidates.push(...packDecorationCandidate(candidate.x, candidate.z, candidate.biomeId));
      }
      artifact.postProcessingQueues.decoration = candidates.length;
    }
    return candidates;
  }

  buildDecorationCandidatesForChunk(chunk) {
    const minX = chunk.cx * CHUNK_SIZE;
    const minZ = chunk.cz * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1;
    const maxZ = minZ + CHUNK_SIZE - 1;
    const candidates = [];
    const step = Math.max(1, Math.floor(terrainQualitySettings(this.terrainQuality).decorationCandidateStep));

    for (let z = minZ - DECORATION_MARGIN; z <= maxZ + DECORATION_MARGIN; z += step) {
      for (let x = minX - DECORATION_MARGIN; x <= maxX + DECORATION_MARGIN; x += step) {
        candidates.push({
          x,
          z,
          biomeId: this.computeBiomeIdAt(x, z),
        });
      }
    }

    return candidates;
  }

  getGeneratedStructureCandidatesForChunk(chunk) {
    if (!chunk) return [];
    if (chunk.generationStructureCandidates) return chunk.generationStructureCandidates;

    const artifact = chunk.generationArtifacts;
    if (Array.isArray(artifact?.structureCandidateRecords)) {
      const candidates = artifact.structureCandidateRecords.map(materializeStructureCandidateRecord).filter(Boolean);
      chunk.generationStructureCandidates = candidates;
      return candidates;
    }

    const candidates = getStructureCandidatesForChunk(this, chunk);
    chunk.generationStructureCandidates = candidates;
    if (artifact) {
      artifact.structureCandidateRecords = candidates.map(cloneStructureCandidateForArtifact);
      artifact.structureCandidates = [];
      for (const candidate of candidates) artifact.structureCandidates.push(...packStructureCandidate(candidate));
      artifact.postProcessingQueues.structures = candidates.length;
    }
    return candidates;
  }

  addGeneratedStructures(chunk) {
    if (!this.structureGenerationEnabled) return 0;

    const stats = ensurePostTerrainStats(chunk);
    let changed = 0;
    const candidates = this.getGeneratedStructureCandidatesForChunk(chunk);
    stats.structures.cachedCandidates += candidates.length;
    stats.structures.cacheHits += 1;
    stats.structures.repeatedScansAvoided += candidates.length;
    stats.structures.candidates += candidates.length;
    for (const candidate of candidates) {
      if (candidate.type === StructureType.DUNGEON) {
        stats.structures.acceptedCandidates += 1;
        if (structureCrossesChunkBoundary(candidate)) stats.structures.neighborWrites += 1;
        stats.structures.dungeonCandidates += 1;
        changed += this.applyDungeonStructure(chunk, candidate);
      }
    }
    return changed;
  }

  applyDungeonStructure(chunk, candidate) {
    const minX = Math.max(candidate.bounds.minX, chunk.cx * CHUNK_SIZE);
    const maxX = Math.min(candidate.bounds.maxX, chunk.cx * CHUNK_SIZE + CHUNK_SIZE - 1);
    const minZ = Math.max(candidate.bounds.minZ, chunk.cz * CHUNK_SIZE);
    const maxZ = Math.min(candidate.bounds.maxZ, chunk.cz * CHUNK_SIZE + CHUNK_SIZE - 1);
    let changed = 0;

    for (let y = candidate.bounds.minY; y <= candidate.bounds.maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const state = getDungeonBlockState(candidate, x, y, z);
          if (!state) continue;
          if (this.placeGeneratedStructureBlock(chunk, x, y, z, state.id, state.metadata)) {
            changed += 1;
            ensurePostTerrainStats(chunk).structures.placed += 1;
          }
        }
      }
    }

    for (const chest of candidate.chests) {
      const y = candidate.floorY + 1;
      if (!this.isWorldColumnInChunk(chunk, chest.x, chest.z)) continue;
      if (chunk.getLocal(localCoord(chest.x), y, localCoord(chest.z)) !== BlockId.CHEST) continue;
      if (this.setGeneratedBlockEntityInChunk(
        chunk,
        chest.x,
        y,
        chest.z,
        { id: BlockId.CHEST, metadata: DEFAULT_BLOCK_METADATA },
        createDungeonChestData(candidate, chest.index),
      )) {
        ensurePostTerrainStats(chunk).structures.blockEntities += 1;
      }
    }

    const spawnerY = candidate.floorY + 1;
    if (
      this.isWorldColumnInChunk(chunk, candidate.centerX, candidate.centerZ) &&
      chunk.getLocal(localCoord(candidate.centerX), spawnerY, localCoord(candidate.centerZ)) === BlockId.MONSTER_SPAWNER
    ) {
      if (this.setGeneratedBlockEntityInChunk(
        chunk,
        candidate.centerX,
        spawnerY,
        candidate.centerZ,
        { id: BlockId.MONSTER_SPAWNER, metadata: DEFAULT_BLOCK_METADATA },
        createDungeonSpawnerData(candidate),
      )) {
        ensurePostTerrainStats(chunk).structures.blockEntities += 1;
      }
    }

    return changed;
  }

  placeGeneratedStructureBlock(chunk, x, y, z, id, metadata = DEFAULT_BLOCK_METADATA) {
    if (!this.isWorldColumnInChunk(chunk, x, z) || y <= 0 || y >= WORLD_HEIGHT) return false;
    return chunk.setLocal(
      localCoord(x),
      y,
      localCoord(z),
      id,
      metadata,
      SectionDirtyFlag.GENERATED,
      SectionDirtyReason.GENERATION,
    );
  }

  setGeneratedBlockEntityInChunk(chunk, x, y, z, state, data = {}) {
    const type = getBlockEntityTypeForBlock(state.id);
    if (!type) return null;

    const lx = localCoord(x);
    const lz = localCoord(z);
    const entity = createBlockEntity(type, {
      world: this,
      x,
      y,
      z,
      lx,
      lz,
      blockId: state.id,
      metadata: state.metadata ?? DEFAULT_BLOCK_METADATA,
      data,
    });
    chunk.setBlockEntityLocal(lx, y, lz, entity, 0);
    return entity;
  }

  isWorldColumnInChunk(chunk, x, z) {
    return floorDiv(x, CHUNK_SIZE) === chunk.cx && floorDiv(z, CHUNK_SIZE) === chunk.cz;
  }

  maybeAddTree(chunk, x, z, biomeId) {
    const roll = hash2(x, z, this.seed + 991);
    const heightRoll = hash2(x, z, this.seed + 992);
    const stats = ensurePostTerrainStats(chunk);
    switch (biomeId) {
      case BiomeId.FOREST:
      case BiomeId.FOREST_HILLS:
      case BiomeId.FLOWER_FOREST:
        if (roll < 0.04) {
          stats.decorations.treeCandidates += 1;
          this.addRoundTree(chunk, x, z, BlockId.OAK_LOG, BlockId.OAK_LEAVES, 4 + Math.floor(heightRoll * 3));
        }
        break;
      case BiomeId.BIRCH_FOREST:
      case BiomeId.BIRCH_FOREST_HILLS:
        if (roll < 0.045) {
          stats.decorations.treeCandidates += 1;
          this.addRoundTree(chunk, x, z, BlockId.BIRCH_LOG, BlockId.BIRCH_LEAVES, 5 + Math.floor(heightRoll * 3));
        }
        break;
      case BiomeId.ROOFED_FOREST:
        if (roll < 0.08) {
          stats.decorations.treeCandidates += 1;
          this.addDarkOakTree(chunk, x, z);
        }
        break;
      case BiomeId.SAVANNA:
      case BiomeId.SAVANNA_PLATEAU:
        if (roll < 0.024) {
          stats.decorations.treeCandidates += 1;
          this.addAcaciaTree(chunk, x, z);
        }
        break;
      case BiomeId.TAIGA:
      case BiomeId.COLD_TAIGA:
      case BiomeId.TAIGA_HILLS:
      case BiomeId.COLD_TAIGA_HILLS:
        if (roll < 0.04) {
          stats.decorations.treeCandidates += 1;
          this.addSpruceTree(chunk, x, z, false);
        }
        break;
      case BiomeId.MEGA_TAIGA:
        if (roll < 0.03) {
          stats.decorations.treeCandidates += 1;
          this.addSpruceTree(chunk, x, z, true);
        }
        break;
      case BiomeId.JUNGLE:
      case BiomeId.JUNGLE_EDGE:
        if (roll < 0.065) {
          stats.decorations.treeCandidates += 1;
          this.addJungleTree(chunk, x, z);
        }
        break;
      case BiomeId.SWAMP:
        if (roll < 0.025) {
          stats.decorations.treeCandidates += 1;
          this.addSwampTree(chunk, x, z);
        }
        break;
      case BiomeId.PLAINS:
      case BiomeId.SUNFLOWER_PLAINS:
        if (roll < 0.004) {
          stats.decorations.treeCandidates += 1;
          this.addRoundTree(chunk, x, z, BlockId.OAK_LOG, BlockId.OAK_LEAVES, 4 + Math.floor(heightRoll * 2));
        }
        break;
      default:
        break;
    }
  }

  maybeAddSurfaceDecorations(chunk, x, z, biomeId) {
    const stats = ensurePostTerrainStats(chunk);
    const y = this.heightAt(x, z);
    if (y <= 0 || y >= WORLD_HEIGHT - 2) return;

    const groundId = this.postTerrainFeatureBlockAt(x, y, z);
    const roll = hash2(x, z, this.seed + 1201);
    const rollB = hash2(x, z, this.seed + 1202);

    if (this.maybeAddSugarCane(chunk, x, y, z, groundId, biomeId, rollB)) return;

    if (
      biomeId === BiomeId.DESERT ||
      biomeId === BiomeId.DESERT_HILLS ||
      biomeId === BiomeId.MESA ||
      biomeId === BiomeId.MESA_PLATEAU
    ) {
      if (!isSandLikeGround(groundId)) return;
      if (roll < 0.012) {
        stats.decorations.surfaceCandidates += 1;
        this.addColumn(chunk, x, y + 1, z, BlockId.CACTUS, 2 + Math.floor(rollB * 3));
      } else if (roll < 0.055) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.DEAD_BUSH);
      }
      return;
    }

    if (biomeId === BiomeId.SWAMP) {
      if (this.postTerrainFeatureBlockAt(x, SEA_LEVEL, z) === BlockId.WATER && roll < 0.08) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, SEA_LEVEL + 1, z, BlockId.LILY_PAD);
      }
      if (isGrassLikeGround(groundId) && rollB < 0.025) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.BROWN_MUSHROOM);
      }
      return;
    }

    if (biomeId === BiomeId.JUNGLE || biomeId === BiomeId.JUNGLE_EDGE) {
      if (!isGrassLikeGround(groundId)) return;
      if (roll < 0.22) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.TALL_GRASS);
      } else if (roll < 0.27) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.MELON);
      }
      return;
    }

    if (biomeId === BiomeId.MEGA_TAIGA) {
      if (groundId === BlockId.PODZOL || groundId === BlockId.GRASS) {
        if (roll < 0.14) {
          stats.decorations.surfaceCandidates += 1;
          this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.FERN);
        } else if (roll < 0.17) {
          stats.decorations.surfaceCandidates += 1;
          this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.BROWN_MUSHROOM);
        } else if (roll < 0.19) {
          stats.decorations.surfaceCandidates += 1;
          this.addBoulder(chunk, x, y + 1, z);
        }
      }
      return;
    }

    if (
      biomeId === BiomeId.TAIGA ||
      biomeId === BiomeId.COLD_TAIGA ||
      biomeId === BiomeId.TAIGA_HILLS ||
      biomeId === BiomeId.COLD_TAIGA_HILLS
    ) {
      if (isGrassLikeGround(groundId)) {
        if (roll < 0.1) {
          stats.decorations.surfaceCandidates += 1;
          this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.FERN);
        }
        else if (
          (biomeId === BiomeId.COLD_TAIGA || biomeId === BiomeId.COLD_TAIGA_HILLS) &&
          rollB < 0.2
        ) {
          stats.decorations.surfaceCandidates += 1;
          this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.SNOW);
        }
      }
      return;
    }

    if (!isGrassLikeGround(groundId)) return;

    if (biomeId === BiomeId.PLAINS || biomeId === BiomeId.SUNFLOWER_PLAINS) {
      if (roll < 0.18) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.TALL_GRASS);
      } else if (roll < 0.22) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, rollB < 0.5 ? BlockId.POPPY : BlockId.DANDELION);
      } else if (roll < 0.225) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.PUMPKIN);
      }
    } else if (biomeId === BiomeId.FLOWER_FOREST) {
      if (roll < 0.28) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, rollB < 0.5 ? BlockId.POPPY : BlockId.DANDELION);
      } else if (roll < 0.38) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.TALL_GRASS);
      }
    } else if (
      biomeId === BiomeId.FOREST ||
      biomeId === BiomeId.FOREST_HILLS ||
      biomeId === BiomeId.BIRCH_FOREST ||
      biomeId === BiomeId.BIRCH_FOREST_HILLS ||
      biomeId === BiomeId.ROOFED_FOREST
    ) {
      if (roll < 0.12) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.TALL_GRASS);
      } else if (roll < 0.15) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, rollB < 0.5 ? BlockId.RED_MUSHROOM : BlockId.BROWN_MUSHROOM);
      }
    } else if (biomeId === BiomeId.SAVANNA || biomeId === BiomeId.SAVANNA_PLATEAU) {
      if (roll < 0.2) {
        stats.decorations.surfaceCandidates += 1;
        this.placeDecorationBlock(chunk, x, y + 1, z, BlockId.TALL_GRASS);
      }
    }
  }

  addRoundTree(chunk, x, z, logId, leafId, height) {
    const groundY = this.heightAt(x, z);
    if (!this.canPlantTreeAt(x, groundY, z)) return;
    for (let y = groundY + 1; y <= groundY + height; y += 1) {
      this.placeDecorationBlock(chunk, x, y, z, logId, { overwriteLeaves: true });
    }
    this.addLeafBlob(chunk, x, groundY + height, z, leafId, 2, 2);
  }

  addSpruceTree(chunk, x, z, large) {
    const groundY = this.heightAt(x, z);
    if (!this.canPlantTreeAt(x, groundY, z)) return;
    const height = large ? 10 + Math.floor(hash2(x, z, this.seed + 1301) * 5) : 6 + Math.floor(hash2(x, z, this.seed + 1302) * 3);
    for (let y = groundY + 1; y <= groundY + height; y += 1) {
      this.placeDecorationBlock(chunk, x, y, z, BlockId.SPRUCE_LOG, { overwriteLeaves: true });
      if (large) this.placeDecorationBlock(chunk, x + 1, y, z, BlockId.SPRUCE_LOG, { overwriteLeaves: true });
      if (large) this.placeDecorationBlock(chunk, x, y, z + 1, BlockId.SPRUCE_LOG, { overwriteLeaves: true });
      if (large) this.placeDecorationBlock(chunk, x + 1, y, z + 1, BlockId.SPRUCE_LOG, { overwriteLeaves: true });
    }
    for (let oy = 0; oy <= height; oy += 1) {
      const y = groundY + height - oy;
      const radius = Math.max(1, Math.min(large ? 4 : 3, Math.floor(oy / 2) + 1));
      if (y <= groundY + 2) break;
      this.addLeafDisc(chunk, x, y, z, BlockId.SPRUCE_LEAVES, radius);
    }
  }

  addJungleTree(chunk, x, z) {
    const groundY = this.heightAt(x, z);
    if (!this.canPlantTreeAt(x, groundY, z)) return;
    const height = 8 + Math.floor(hash2(x, z, this.seed + 1311) * 7);
    for (let y = groundY + 1; y <= groundY + height; y += 1) {
      this.placeDecorationBlock(chunk, x, y, z, BlockId.JUNGLE_LOG, { overwriteLeaves: true });
    }
    this.addLeafBlob(chunk, x, groundY + height, z, BlockId.JUNGLE_LEAVES, 3, 3);
  }

  addAcaciaTree(chunk, x, z) {
    const groundY = this.heightAt(x, z);
    if (!this.canPlantTreeAt(x, groundY, z)) return;
    const height = 5 + Math.floor(hash2(x, z, this.seed + 1321) * 3);
    const leanX = hash2(x, z, this.seed + 1322) < 0.5 ? -1 : 1;
    const leanZ = hash2(x, z, this.seed + 1323) < 0.5 ? -1 : 1;
    let tx = x;
    let tz = z;
    for (let step = 1; step <= height; step += 1) {
      if (step > height - 2) {
        tx = x + leanX;
        tz = z + leanZ;
      }
      this.placeDecorationBlock(chunk, tx, groundY + step, tz, BlockId.ACACIA_LOG, { overwriteLeaves: true });
    }
    this.addLeafDisc(chunk, tx, groundY + height, tz, BlockId.ACACIA_LEAVES, 3);
    this.addLeafDisc(chunk, tx - leanX, groundY + height - 1, tz, BlockId.ACACIA_LEAVES, 2);
  }

  addDarkOakTree(chunk, x, z) {
    const groundY = this.heightAt(x, z);
    if (!this.canPlantTreeAt(x, groundY, z)) return;
    const height = 5 + Math.floor(hash2(x, z, this.seed + 1331) * 3);
    for (let y = groundY + 1; y <= groundY + height; y += 1) {
      this.placeDecorationBlock(chunk, x, y, z, BlockId.DARK_OAK_LOG, { overwriteLeaves: true });
      this.placeDecorationBlock(chunk, x + 1, y, z, BlockId.DARK_OAK_LOG, { overwriteLeaves: true });
      this.placeDecorationBlock(chunk, x, y, z + 1, BlockId.DARK_OAK_LOG, { overwriteLeaves: true });
      this.placeDecorationBlock(chunk, x + 1, y, z + 1, BlockId.DARK_OAK_LOG, { overwriteLeaves: true });
    }
    this.addLeafBlob(chunk, x, groundY + height, z, BlockId.DARK_OAK_LEAVES, 3, 2);
  }

  addSwampTree(chunk, x, z) {
    const groundY = this.heightAt(x, z);
    if (!this.canPlantSwampTreeAt(x, groundY, z)) return;
    const height = 4 + Math.floor(hash2(x, z, this.seed + 1341) * 3);
    for (let y = groundY + 1; y <= groundY + height; y += 1) {
      this.placeDecorationBlock(chunk, x, y, z, BlockId.OAK_LOG, { overwriteLeaves: true, overwriteWater: true });
    }
    this.addLeafBlob(chunk, x, groundY + height, z, BlockId.OAK_LEAVES, 3, 2);
  }

  addBoulder(chunk, x, y, z) {
    for (let oy = 0; oy <= 1; oy += 1) {
      const radius = oy === 0 ? 2 : 1;
      for (let oz = -radius; oz <= radius; oz += 1) {
        for (let ox = -radius; ox <= radius; ox += 1) {
          if (Math.abs(ox) + Math.abs(oz) > radius + 1) continue;
          this.placeDecorationBlock(chunk, x + ox, y + oy, z + oz, BlockId.COBBLESTONE);
        }
      }
    }
  }

  addLeafBlob(chunk, x, y, z, leafId, radius, height) {
    for (let oy = -height; oy <= height; oy += 1) {
      const layerRadius = Math.max(1, radius - Math.max(0, Math.abs(oy) - 1));
      this.addLeafDisc(chunk, x, y + oy, z, leafId, layerRadius);
    }
  }

  addLeafDisc(chunk, x, y, z, leafId, radius) {
    for (let oz = -radius; oz <= radius; oz += 1) {
      for (let ox = -radius; ox <= radius; ox += 1) {
        if (Math.abs(ox) + Math.abs(oz) > radius + 1) continue;
        this.placeDecorationBlock(chunk, x + ox, y, z + oz, leafId);
      }
    }
  }

  addColumn(chunk, x, y, z, id, height) {
    for (let offset = 0; offset < height; offset += 1) {
      this.placeDecorationBlock(chunk, x, y + offset, z, id);
    }
  }

  maybeAddSugarCane(chunk, x, y, z, groundId, biomeId, roll) {
    if (y < SEA_LEVEL || !isSugarCaneGround(groundId) || !this.hasAdjacentWater(x, y, z)) return false;

    const chance = biomeId === BiomeId.JUNGLE || biomeId === BiomeId.JUNGLE_EDGE || biomeId === BiomeId.SWAMP ? 0.35 : 0.16;
    if (roll >= chance) return false;

    ensurePostTerrainStats(chunk).decorations.surfaceCandidates += 1;
    const height = 2 + Math.floor(hash2(x, z, this.seed + 1203) * 2);
    let placed = false;
    for (let offset = 0; offset < height; offset += 1) {
      placed = this.placeDecorationBlock(chunk, x, y + 1 + offset, z, BlockId.SUGAR_CANE) || placed;
    }
    return placed;
  }

  canPlantTreeAt(x, y, z) {
    if (y < SEA_LEVEL || y >= WORLD_HEIGHT - 16) return false;
    return isGrassLikeGround(this.postTerrainFeatureBlockAt(x, y, z));
  }

  canPlantSwampTreeAt(x, y, z) {
    if (y < SEA_LEVEL - 2 || y >= WORLD_HEIGHT - 16) return false;
    const groundId = this.postTerrainFeatureBlockAt(x, y, z);
    return isGrassLikeGround(groundId) || groundId === BlockId.SAND || groundId === BlockId.GRAVEL;
  }

  hasAdjacentWater(x, y, z) {
    return (
      this.postTerrainFeatureBlockAt(x + 1, y, z) === BlockId.WATER ||
      this.postTerrainFeatureBlockAt(x - 1, y, z) === BlockId.WATER ||
      this.postTerrainFeatureBlockAt(x, y, z + 1) === BlockId.WATER ||
      this.postTerrainFeatureBlockAt(x, y, z - 1) === BlockId.WATER
    );
  }

  placeDecorationBlock(chunk, x, y, z, id, { overwriteLeaves = false, overwriteWater = false } = {}) {
    if (y <= 0 || y >= WORLD_HEIGHT) return false;
    const minX = chunk.cx * CHUNK_SIZE;
    const minZ = chunk.cz * CHUNK_SIZE;
    if (x < minX || x >= minX + CHUNK_SIZE || z < minZ || z >= minZ + CHUNK_SIZE) return false;

    const lx = localCoord(x);
    const lz = localCoord(z);
    const current = chunk.getLocal(lx, y, lz);
    const canReplace = isReplaceableDecoration(current) || (
      overwriteLeaves && (
        current === BlockId.OAK_LEAVES ||
        current === BlockId.BIRCH_LEAVES ||
        current === BlockId.SPRUCE_LEAVES ||
        current === BlockId.JUNGLE_LEAVES ||
        current === BlockId.ACACIA_LEAVES ||
        current === BlockId.DARK_OAK_LEAVES
      )
    ) || (
      overwriteWater && current === BlockId.WATER
    );
    if (!canReplace) return false;

    const changed = chunk.setLocal(lx, y, lz, id, DEFAULT_BLOCK_METADATA, SectionDirtyFlag.GENERATED, SectionDirtyReason.GENERATION);
    if (changed) ensurePostTerrainStats(chunk).decorations.placed += 1;
    return changed;
  }

  applyModifications(chunk) {
    const minX = chunk.cx * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1;
    const minZ = chunk.cz * CHUNK_SIZE;
    const maxZ = minZ + CHUNK_SIZE - 1;

    for (const [key, state] of this.modifications) {
      const { x, y, z } = parseBlockKey(key);
      if (x < minX || x > maxX || z < minZ || z > maxZ || y < 0 || y >= WORLD_HEIGHT) {
        continue;
      }

      chunk.setLocal(localCoord(x), y, localCoord(z), state.id, state.metadata, SectionDirtyFlag.RENDER, SectionDirtyReason.LOAD);
    }
  }

  applyChunkSectionRecords(chunk) {
    for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
      const record = this.chunkSectionRecords.get(chunkSectionKey(chunk.cx, chunk.cz, sy));
      if (!record) continue;

      this.applyChunkSectionRecord(chunk, record);
    }
  }

  applyChunkSectionRecord(chunk, record) {
    if (record.empty === true && !record.blocks) {
      chunk.clearSectionData(record.sy, SectionDirtyFlag.RENDER | SectionDirtyFlag.LIGHT, SectionDirtyReason.LOAD);
    }

    if (record.blocks || record.metadata || record.skyLight || record.blockLight) {
      chunk.replaceSectionData(record.sy, {
        blocks: record.blocks || new Array(SECTION_VOLUME).fill(0),
        metadata: record.metadata || new Array(SECTION_VOLUME).fill(DEFAULT_BLOCK_METADATA),
        skyLight: record.skyLight,
        blockLight: record.blockLight,
      }, SectionDirtyFlag.RENDER | SectionDirtyFlag.LIGHT, SectionDirtyReason.LOAD);
    }

    for (const [index, state] of record.edits || []) {
      const { lx, ly, lz } = localCoordsFromSectionIndex(index);
      chunk.setLocal(lx, record.sy * CHUNK_SECTION_SIZE + ly, lz, state.id, state.metadata, SectionDirtyFlag.RENDER, SectionDirtyReason.LOAD);
    }

    if (record.sy === 0) {
      for (const [key, biomeId] of record.biomes || []) {
        const [lx, lz] = String(key).split(",").map(Number);
        if (!Number.isInteger(lx) || !Number.isInteger(lz)) continue;
        chunk.setBiomeLocal(lx, lz, biomeId);
      }
    }

    chunk.getSection(record.sy)?.rebuildBlockLightSources((id) => (BLOCK_LIGHT_EMISSION[id] ?? 0) > 0);
    if (chunk.getSection(record.sy)) {
      this.wakeDeferredLightBoundariesForSection(chunk.cx, chunk.cz, record.sy);
    }
  }

  applyBlockEntities(chunk) {
    const minX = chunk.cx * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1;
    const minZ = chunk.cz * CHUNK_SIZE;
    const maxZ = minZ + CHUNK_SIZE - 1;
    const staleGeneratedEntities = [];

    chunk.forEachBlockEntity((entity, lx, y, lz) => {
      const state = chunk.getStateLocal(lx, y, lz);
      if (getBlockEntityTypeForBlock(state.id) !== entity.type) {
        staleGeneratedEntities.push([lx, y, lz]);
      }
    });
    for (const [lx, y, lz] of staleGeneratedEntities) {
      chunk.removeBlockEntityLocal(lx, y, lz, 0);
    }

    for (const [key, payload] of this.blockEntityData) {
      const { x, y, z } = parseBlockKey(key);
      if (x < minX || x > maxX || z < minZ || z > maxZ || y < 0 || y >= WORLD_HEIGHT) {
        continue;
      }

      const state = chunk.getStateLocal(localCoord(x), y, localCoord(z));
      if (getBlockEntityTypeForBlock(state.id) !== payload.type) {
        this.blockEntityData.delete(key);
        continue;
      }

      chunk.setBlockEntityLocal(localCoord(x), y, localCoord(z), loadBlockEntity({
        ...payload,
        blockId: state.id,
        metadata: state.metadata,
      }), 0);
    }

    this.ensureBlockEntitiesForStatefulBlocks(chunk, minX, maxX, minZ, maxZ);
  }

  ensureBlockEntitiesForStatefulBlocks(chunk, minX, maxX, minZ, maxZ) {
    for (const [key, state] of this.modifications) {
      const { x, y, z } = parseBlockKey(key);
      if (x < minX || x > maxX || z < minZ || z > maxZ || y < 0 || y >= WORLD_HEIGHT) {
        continue;
      }

      const type = getBlockEntityTypeForBlock(state.id);
      if (!type || chunk.getBlockEntityLocal(localCoord(x), y, localCoord(z))) continue;

      this.createBlockEntityInChunk(chunk, x, y, z, state);
    }

    for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
      const record = this.chunkSectionRecords.get(chunkSectionKey(chunk.cx, chunk.cz, sy));
      if (!record) continue;

      if (record.blocks) {
        for (let index = 0; index < record.blocks.length; index += 1) {
          const id = record.blocks[index];
          if (!getBlockEntityTypeForBlock(id)) continue;

          const { lx, ly, lz } = localCoordsFromSectionIndex(index);
          const y = sy * CHUNK_SECTION_SIZE + ly;
          if (chunk.getBlockEntityLocal(lx, y, lz)) continue;
          this.createBlockEntityInChunk(chunk, chunk.cx * CHUNK_SIZE + lx, y, chunk.cz * CHUNK_SIZE + lz, {
            id,
            metadata: record.metadata?.[index] ?? DEFAULT_BLOCK_METADATA,
          });
        }
        continue;
      }

      for (const [index, state] of record.edits || []) {
        if (!getBlockEntityTypeForBlock(state.id)) continue;

        const { lx, ly, lz } = localCoordsFromSectionIndex(index);
        const y = sy * CHUNK_SECTION_SIZE + ly;
        if (chunk.getBlockEntityLocal(lx, y, lz)) continue;
        this.createBlockEntityInChunk(chunk, chunk.cx * CHUNK_SIZE + lx, y, chunk.cz * CHUNK_SIZE + lz, state);
      }
    }
  }

  getBlock(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return BlockId.AIR;

    const key = blockKey(x, y, z);
    if (this.modifications.has(key)) return this.modifications.get(key).id;

    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) {
      const savedState = this.getChunkSectionRecordState(x, y, z);
      return savedState ? savedState.id : this.baseBlockAt(x, y, z);
    }

    return chunk.getLocal(localCoord(x), y, localCoord(z));
  }

  getBlockMetadata(x, y, z) {
    return this.getBlockState(x, y, z).metadata;
  }

  getSkyLight(x, y, z) {
    return this.getLightLevel("sky", x, y, z);
  }

  getBlockLight(x, y, z) {
    return this.getLightLevel("block", x, y, z);
  }

  getLightLevel(type, x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return 0;
    if (type === "sky" && this.isOpenToSky(x, y, z)) return 15;

    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const chunk = this.getChunk(cx, cz);
    if (chunk) {
      const lx = localCoord(x);
      const lz = localCoord(z);
      return type === "sky"
        ? chunk.getSkyLightLocal(lx, y, lz)
        : chunk.getBlockLightLocal(lx, y, lz);
    }

    return this.getChunkSectionRecordLight(type, x, y, z);
  }

  isOpenToSky(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const chunk = this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    if (!chunk) return false;

    const lx = localCoord(x);
    const lz = localCoord(z);
    for (let scanY = WORLD_HEIGHT - 1; scanY >= y; scanY -= 1) {
      if (!isLightTransparentBlock(chunk.getLocal(lx, scanY, lz))) return false;
    }
    return true;
  }

  getChunkSectionRecordState(x, y, z) {
    const sy = sectionIndexForY(y);
    const record = this.chunkSectionRecords.get(chunkSectionKey(
      floorDiv(x, CHUNK_SIZE),
      floorDiv(z, CHUNK_SIZE),
      sy,
    ));
    if (!record) return null;

    const index = sectionLocalIndex(localCoord(x), sectionLocalY(y), localCoord(z));
    for (let editIndex = (record.edits || []).length - 1; editIndex >= 0; editIndex -= 1) {
      const edit = record.edits[editIndex];
      if (edit[0] === index) return serializeBlockState(edit[1]);
    }

    if (record.empty === true && !record.blocks) {
      return {
        id: BlockId.AIR,
        metadata: DEFAULT_BLOCK_METADATA,
      };
    }

    if (!record.blocks) return null;
    return {
      id: record.blocks[index] ?? BlockId.AIR,
      metadata: record.metadata?.[index] ?? DEFAULT_BLOCK_METADATA,
    };
  }

  getChunkSectionRecordLight(type, x, y, z) {
    const sy = sectionIndexForY(y);
    const record = this.chunkSectionRecords.get(chunkSectionKey(
      floorDiv(x, CHUNK_SIZE),
      floorDiv(z, CHUNK_SIZE),
      sy,
    ));
    if (!record) return 0;

    const source = type === "sky" ? record.skyLight : record.blockLight;
    if (!source) return 0;

    const index = sectionLocalIndex(localCoord(x), sectionLocalY(y), localCoord(z));
    return readNibble(source, index);
  }

  getBlockState(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) {
      return { id: BlockId.AIR, metadata: DEFAULT_BLOCK_METADATA };
    }

    const key = blockKey(x, y, z);
    if (this.modifications.has(key)) return serializeBlockState(this.modifications.get(key));

    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) {
      const savedState = this.getChunkSectionRecordState(x, y, z);
      if (savedState) return savedState;

      return {
        id: this.baseBlockAt(x, y, z),
        metadata: DEFAULT_BLOCK_METADATA,
      };
    }

    return chunk.getStateLocal(localCoord(x), y, localCoord(z));
  }

  setBlock(x, y, z, id, metadata = DEFAULT_BLOCK_METADATA, options = {}) {
    return this.setBlockState(x, y, z, { id, metadata }, options);
  }

  placeBlock(x, y, z, id, metadata = DEFAULT_BLOCK_METADATA, options = {}) {
    if (!this.canPlaceBlockAt(x, y, z, id, options)) return false;

    if (id === BlockId.TORCH || id === BlockId.REDSTONE_TORCH) {
      const torchMetadata = this.resolveTorchPlacementMetadata(x, y, z, options.normal);
      if (torchMetadata == null) return false;
      return this.setBlock(x, y, z, id, torchMetadata, options);
    }

    if (id === BlockId.OAK_DOOR) {
      const baseMetadata = normalizeBlockMetadata(metadata);
      const lowerMetadata = baseMetadata & ~DOOR_UPPER_METADATA;
      const upperMetadata = baseMetadata | DOOR_UPPER_METADATA;
      if (!this.setBlock(x, y, z, id, lowerMetadata, options)) return false;
      if (this.setBlock(x, y + 1, z, id, upperMetadata, options)) return true;
      this.setBlock(x, y, z, BlockId.AIR, DEFAULT_BLOCK_METADATA, options);
      return false;
    }

    return this.setBlock(x, y, z, id, metadata, options);
  }

  canPlaceBlockAt(x, y, z, id, options = {}) {
    if (y <= 0 || y >= WORLD_HEIGHT) return false;
    const currentId = this.getBlock(x, y, z);
    if (currentId !== BlockId.AIR && (!isFluidBlock(id) || !canFluidReplace(currentId))) return false;
    if (id === BlockId.WHEAT_CROP) return this.getBlock(x, y - 1, z) === BlockId.FARMLAND;
    if (id === BlockId.TORCH) return this.isValidTorchPlacement(x, y, z, options);
    if (id === BlockId.REDSTONE_TORCH) return this.isValidTorchPlacement(x, y, z, options);
    if (id === BlockId.REDSTONE_WIRE) return y > 0 && isBlockCollidable(this.getBlock(x, y - 1, z));
    if (id === BlockId.OAK_DOOR) {
      return y < WORLD_HEIGHT - 1 &&
        this.getBlock(x, y + 1, z) === BlockId.AIR &&
        isBlockCollidable(this.getBlock(x, y - 1, z));
    }
    if (id === BlockId.STONE_PRESSURE_PLATE) {
      return y > 0 && isBlockCollidable(this.getBlock(x, y - 1, z));
    }
    if (id === BlockId.STONE_BUTTON || id === BlockId.LEVER) return this.hasButtonOrLeverSupport(x, y, z);
    return true;
  }

  isValidTorchPlacement(x, y, z, { normal = null } = {}) {
    return this.resolveTorchPlacementMetadata(x, y, z, normal) != null;
  }

  resolveTorchPlacementMetadata(x, y, z, preferredNormal = null) {
    const preferredRule = TORCH_PLACEMENT_RULES.find((rule) => normalMatches(preferredNormal, rule.normal));
    if (preferredRule && this.hasTorchSupportForRule(x, y, z, preferredRule)) {
      return preferredRule.metadata;
    }

    const fallbackRule = TORCH_PLACEMENT_RULES.find((rule) => this.hasTorchSupportForRule(x, y, z, rule));
    return fallbackRule?.metadata ?? null;
  }

  hasTorchSupportForMetadata(x, y, z, metadata) {
    return this.hasTorchSupportForRule(x, y, z, torchPlacementRuleForMetadata(metadata));
  }

  hasTorchSupportForRule(x, y, z, rule) {
    const [dx, dy, dz] = rule.support;
    return isTorchSupportBlock(this.getBlock(x + dx, y + dy, z + dz));
  }

  hasButtonOrLeverSupport(x, y, z) {
    if (y > 0 && isBlockCollidable(this.getBlock(x, y - 1, z))) return true;
    return isBlockCollidable(this.getBlock(x + 1, y, z)) ||
      isBlockCollidable(this.getBlock(x - 1, y, z)) ||
      isBlockCollidable(this.getBlock(x, y, z + 1)) ||
      isBlockCollidable(this.getBlock(x, y, z - 1));
  }

  setBlockMetadata(x, y, z, metadata) {
    const current = this.getBlockState(x, y, z);
    if (current.id === BlockId.AIR) return false;

    return this.setBlockState(x, y, z, {
      id: current.id,
      metadata,
    });
  }

  setBlockState(x, y, z, state, { allowChunkGeneration = true } = {}) {
    if (y <= 0 || y >= WORLD_HEIGHT) return false;
    const previousState = this.getBlockState(x, y, z);
    const normalizedState = normalizeBlockState(state);
    const previousSkyLight = this.getSkyLight(x, y, z);
    const previousBlockLight = this.getBlockLight(x, y, z);
    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const chunk = allowChunkGeneration ? this.ensureChunk(cx, cz) : this.getChunk(cx, cz);
    if (!chunk) return false;
    const lx = localCoord(x);
    const lz = localCoord(z);
    const sy = sectionIndexForY(y);
    const hadSection = Boolean(chunk.getSection(sy));
    const changed = chunk.setLocal(
      lx,
      y,
      lz,
      normalizedState.id,
      normalizedState.metadata,
      BLOCK_EDIT_DIRTY_FLAGS,
      SectionDirtyReason.BLOCK_EDIT,
    );
    if (!changed) return false;
    const allocatedSection = !hadSection && Boolean(chunk.getSection(sy));

    this.updateSectionLightSourceForBlock(x, y, z, previousState, normalizedState);
    this.markChunkSectionRecordDirty(cx, cz, sy);
    this.updateBlockEntityForBlockChange(x, y, z, previousState, normalizedState);
    this.markDirtyAround(x, y, z);
    const previousLightQueueLane = this.activeLightQueueLane;
    this.activeLightQueueLane = LIGHT_QUEUE_INTERACTIVE;
    try {
      this.promoteBlockEditLightSectionsToInteractive(x, z);
      if (allocatedSection) {
        this.wakeDeferredLightBoundariesForSection(cx, cz, sy);
        this.enqueueLightSection(cx, cz, sy, { lane: LIGHT_QUEUE_INTERACTIVE });
      }
      this.queueLocalLightUpdate(x, y, z, previousState, normalizedState, {
        previousSkyLight,
        previousBlockLight,
        lane: LIGHT_QUEUE_INTERACTIVE,
      });
    } finally {
      this.activeLightQueueLane = previousLightQueueLane;
    }
    this.recordEditRenderLatency(chunk, sy);
    this.handleFluidBlockChange(x, y, z, previousState, normalizedState);
    this.handleFarmingBlockChange(x, y, z, previousState, normalizedState);
    this.handleInteractableBlockChange(x, y, z, previousState, normalizedState);
    this.handleRedstoneBlockChange(x, y, z, previousState, normalizedState);
    this.handleSupportedAttachmentBlockChange(x, y, z);
    return true;
  }

  setRenderLatencyFrame(frame) {
    this.renderLatencyFrame = Math.max(0, Math.floor(Number.isFinite(frame) ? Number(frame) : 0));
  }

  recordEditRenderLatency(chunk, sy) {
    if (!chunk?.recordEditRenderLatency?.(sy, {
      timeMs: currentWorldTimeMs(),
      frame: this.renderLatencyFrame,
    })) {
      return false;
    }
    this.editRenderLatencyChunks.add(chunk);
    if (!chunk.lightDirty && !this.hasLightPropagationPendingForChunk(chunk)) {
      chunk.recordEditRenderLightReady?.({
        timeMs: currentWorldTimeMs(),
        frame: this.renderLatencyFrame,
      });
    }
    return true;
  }

  promoteBlockEditLightSectionsToInteractive(x, z) {
    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const lx = localCoord(x);
    const lz = localCoord(z);

    this.promoteChunkLightSectionsToInteractive(cx, cz);
    if (lx === 0) this.promoteChunkLightSectionsToInteractive(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.promoteChunkLightSectionsToInteractive(cx + 1, cz);
    if (lz === 0) this.promoteChunkLightSectionsToInteractive(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.promoteChunkLightSectionsToInteractive(cx, cz + 1);
  }

  promoteChunkLightSectionsToInteractive(cx, cz) {
    let promoted = 0;
    filterQueue(this, "lightUpdateQueue", "lightUpdateQueueRead", (entry) => {
      if (entry.cx !== cx || entry.cz !== cz) return true;

      const key = lightQueueKey(entry.cx, entry.cz, entry.sy);
      this.queuedLightSections.delete(key);
      if (!this.queuedInteractiveLightSections.has(key)) {
        this.queuedInteractiveLightSections.add(key);
        enqueueLightQueueEntry(
          this,
          "interactiveLightUpdateQueue",
          "interactiveLightUpdateQueueRead",
          entry,
        );
        promoted += 1;
      }
      return false;
    });
    return promoted;
  }

  handleInteractableBlockChange(x, y, z, previousState, nextState) {
    if (isInteractiveBlock(previousState.id) || isInteractiveBlock(nextState.id)) {
      this.queueNeighborUpdates(x, y, z);
    }
    if (previousState.id === BlockId.OAK_DOOR && nextState.id !== BlockId.OAK_DOOR) {
      const otherY = isDoorUpperHalf(previousState.metadata) ? y - 1 : y + 1;
      const otherState = this.getBlockState(x, otherY, z);
      if (otherState.id === BlockId.OAK_DOOR) {
        this.setBlock(x, otherY, z, BlockId.AIR);
      }
    }
  }

  handleRedstoneBlockChange(x, y, z, previousState, nextState) {
    if (!isRedstoneComponent(previousState.id) && !isRedstoneComponent(nextState.id)) return;

    if (isRedstoneTickBlock(nextState.id)) {
      this.scheduleBlockTick(x, y, z, REDSTONE_UPDATE_TICK_DELAY, {
        blockId: nextState.id,
        priority: -1,
      });
    }
    this.queueRedstoneUpdates(x, y, z);
  }

  handleSupportedAttachmentBlockChange(x, y, z) {
    const supportedBlockId = this.getBlock(x, y + 1, z);
    if (
      supportedBlockId === BlockId.REDSTONE_WIRE ||
      supportedBlockId === BlockId.REDSTONE_TORCH ||
      supportedBlockId === BlockId.TORCH
    ) {
      this.scheduleBlockTick(x, y + 1, z, REDSTONE_UPDATE_TICK_DELAY, {
        blockId: supportedBlockId,
        priority: -1,
      });
    }

    for (const rule of TORCH_PLACEMENT_RULES) {
      if (rule.support[1] !== 0) continue;
      const tx = x - rule.support[0];
      const tz = z - rule.support[2];
      const torchBlockId = this.getBlock(tx, y, tz);
      if (torchBlockId !== BlockId.TORCH && torchBlockId !== BlockId.REDSTONE_TORCH) continue;
      this.scheduleBlockTick(tx, y, tz, REDSTONE_UPDATE_TICK_DELAY, {
        blockId: torchBlockId,
        priority: -1,
      });
    }
  }

  handleFarmingBlockChange(x, y, z, previousState, nextState) {
    if (nextState.id === BlockId.FARMLAND) this.scheduleFarmlandTick(x, y, z);
    if (nextState.id === BlockId.WHEAT_CROP) this.scheduleWheatGrowthTick(x, y, z);
    if (previousState.id !== nextState.id) {
      if (this.getBlock(x, y - 1, z) === BlockId.FARMLAND) this.scheduleFarmlandTick(x, y - 1, z, 1);
      if (this.getBlock(x, y + 1, z) === BlockId.WHEAT_CROP) this.scheduleWheatGrowthTick(x, y + 1, z, 1);
    }
  }

  handleFluidBlockChange(x, y, z, previousState, nextState) {
    if (isFluidBlock(nextState.id)) this.scheduleFluidTick(x, y, z, nextState.id);
    if (isFluidBlock(previousState.id) && previousState.id !== nextState.id) {
      this.scheduleAdjacentFluidTicks(x, y, z, previousState.id);
    }
    this.scheduleAdjacentFluidTicks(x, y, z, nextState.id);
    if (previousState.id === BlockId.WATER || nextState.id === BlockId.WATER) {
      this.scheduleFarmlandHydrationAround(x, y, z, 1);
    }
  }

  scheduleAdjacentFluidTicks(x, y, z, preferredId = BlockId.AIR) {
    const candidates = [
      [0, 1, 0],
      [0, -1, 0],
      ...FLUID_DIRECTIONS,
    ];

    for (const [dx, dy, dz] of candidates) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      const id = this.getBlock(nx, ny, nz);
      if (isFluidBlock(id)) {
        this.scheduleFluidTick(nx, ny, nz, id);
      }
    }

    if (isFluidBlock(preferredId)) this.scheduleFluidTick(x, y, z, preferredId);
  }

  getBlockEntityAt(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return null;

    const chunk = this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    if (!chunk) return null;

    return chunk.getBlockEntityLocal(localCoord(x), y, localCoord(z));
  }

  createBlockEntityAt(x, y, z, state = this.getBlockState(x, y, z)) {
    const type = getBlockEntityTypeForBlock(state.id);
    if (!type) return null;

    const chunk = this.ensureChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    return this.createBlockEntityInChunk(chunk, x, y, z, state);
  }

  createBlockEntityInChunk(chunk, x, y, z, state) {
    const type = getBlockEntityTypeForBlock(state.id);
    if (!type) return null;

    const lx = localCoord(x);
    const lz = localCoord(z);
    const existing = chunk.getBlockEntityLocal(lx, y, lz);
    if (existing?.type === type) return existing;

    const entity = createBlockEntity(type, {
      world: this,
      x,
      y,
      z,
      lx,
      lz,
      blockId: state.id,
      metadata: state.metadata,
    });
    chunk.setBlockEntityLocal(lx, y, lz, entity);
    this.syncBlockEntityToSaveData(x, y, z, entity);
    return entity;
  }

  removeBlockEntityAt(x, y, z) {
    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const sy = sectionIndexForY(y);
    const chunk = this.getChunk(cx, cz);
    const entity = chunk?.removeBlockEntityLocal(localCoord(x), y, localCoord(z)) || null;
    const key = blockKey(x, y, z);
    const payload = this.blockEntityData.get(key);

    if (entity || payload) {
      runBlockEntityRemove(entity || loadBlockEntity(payload), { world: this, x, y, z });
      this.removeBlockEntityFromSaveData(key, cx, cz, sy);
    }

    return entity || payload || null;
  }

  updateBlockEntityForBlockChange(x, y, z, previousState, nextState) {
    const previousType = getBlockEntityTypeForBlock(previousState.id);
    const nextType = getBlockEntityTypeForBlock(nextState.id);
    const current = this.getBlockEntityAt(x, y, z);

    if (previousType && (!nextType || previousType !== nextType)) {
      this.removeBlockEntityAt(x, y, z);
    }

    if (!nextType) return;

    if (!current || current.type !== nextType) {
      this.createBlockEntityAt(x, y, z, nextState);
      return;
    }

    current.blockId = nextState.id;
    current.metadata = nextState.metadata;
    this.syncBlockEntityToSaveData(x, y, z, current);
  }

  interactBlockEntity(x, y, z, context = {}) {
    const entity = this.getBlockEntityAt(x, y, z);
    if (!entity) return false;

    const handled = runBlockEntityInteract(entity, {
      ...context,
      world: this,
      x,
      y,
      z,
    });
    this.syncBlockEntityToSaveData(x, y, z, entity);
    return handled;
  }

  tickBlockEntities(dt, {
    activeCenter = null,
    blockEntitySimulationDistance = null,
    entitySimulationDistance = ENTITY_SIMULATION_DISTANCE,
  } = {}) {
    const simulationDistance = blockEntitySimulationDistance ?? entitySimulationDistance;
    const activeChunks = this.collectActiveSimulationChunks(
      activeCenter,
      simulationDistance,
      this.activeSimulationChunks,
    );
    let ticked = 0;
    let updated = 0;

    for (const chunk of activeChunks) {
      if (!chunk) continue;

      chunk.forEachBlockEntity((entity, lx, y, lz) => {
        const x = chunk.cx * CHUNK_SIZE + lx;
        const z = chunk.cz * CHUNK_SIZE + lz;
        ticked += 1;
        if (tickBlockEntity(entity, { world: this, chunk, x, y, z, lx, lz, dt })) {
          this.syncBlockEntityToSaveData(x, y, z, entity);
          updated += 1;
        }
      });
    }

    this.lastBlockEntityStats = {
      totalChunks: this.chunks.size,
      activeChunks: activeChunks.length,
      inactiveChunks: Math.max(0, this.chunks.size - activeChunks.length),
      ticked,
      updated,
    };
  }

  collectActiveSimulationChunks(activeCenter = null, simulationDistance = ENTITY_SIMULATION_DISTANCE, out = null) {
    const chunks = out ?? [];
    chunks.length = 0;

    if (!activeCenter) {
      for (const chunk of this.chunks.values()) {
        chunks.push(chunk);
      }
      return chunks;
    }

    const radius = Math.max(0, Math.floor(simulationDistance));
    const { cx: centerX, cz: centerZ } = chunkCoordsForPosition(activeCenter);

    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const chunk = this.getChunk(centerX + dx, centerZ + dz);
        if (chunk) chunks.push(chunk);
      }
    }

    return chunks;
  }

  getBlockEntityStats() {
    return {
      ...this.lastBlockEntityStats,
      totalChunks: this.chunks.size,
      inactiveChunks: Math.max(0, this.chunks.size - this.lastBlockEntityStats.activeChunks),
    };
  }

  syncBlockEntityToSaveData(x, y, z, entity) {
    this.blockEntityData.set(blockKey(x, y, z), saveBlockEntity(entity));
    this.markChunkSectionRecordDirty(
      floorDiv(x, CHUNK_SIZE),
      floorDiv(z, CHUNK_SIZE),
      sectionIndexForY(y),
    );
  }

  removeBlockEntityFromSaveData(key, cx, cz, sy) {
    this.blockEntityData.delete(key);

    const record = this.getOrCreateSparseChunkSectionRecord(cx, cz, sy);
    removeRecordEntry(record.blockEntities, key);
    this.markChunkSectionRecordDirty(cx, cz, sy);
  }

  syncBlockEntitiesForChunk(chunk) {
    chunk.forEachBlockEntity((entity, lx, y, lz) => {
      const x = chunk.cx * CHUNK_SIZE + lx;
      const z = chunk.cz * CHUNK_SIZE + lz;
      this.syncBlockEntityToSaveData(x, y, z, entity);
    });
  }

  serializeBlockEntities() {
    for (const chunk of this.chunks.values()) {
      this.syncBlockEntitiesForChunk(chunk);
    }

    return [...this.blockEntityData.entries()];
  }

  markChunkSectionRecordDirty(cx, cz, sy) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;

    const key = chunkSectionKey(cx, cz, sy);
    this.dirtyChunkSectionKeys.add(key);
    if (!this.dirtyChunkSectionFirstSeenMs.has(key)) {
      this.dirtyChunkSectionFirstSeenMs.set(key, currentSaveTimeMs());
    }
    this.enqueueSaveSection(cx, cz, sy);
    return true;
  }

  enqueueSaveSection(cx, cz, sy, priority = 0) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;

    const key = chunkSectionKey(cx, cz, sy);
    const existing = this.queuedSaveSections.get(key);
    if (existing) {
      existing.priority = priority;
      return false;
    }

    const request = {
      key,
      cx,
      cz,
      sy,
      priority,
      sequence: this.chunkSaveSequence,
      queuedAt: currentSaveTimeMs(),
    };
    this.chunkSaveSequence += 1;
    if (!this.dirtyChunkSectionFirstSeenMs.has(key)) {
      this.dirtyChunkSectionFirstSeenMs.set(key, request.queuedAt);
    }
    this.queuedSaveSections.set(key, request);
    this.saveQueue.push(request);
    return true;
  }

  removeSaveSection(cx, cz, sy) {
    const key = chunkSectionKey(cx, cz, sy);
    if (!this.queuedSaveSections.delete(key)) return false;

    this.saveQueue = this.saveQueue.filter((request) => request.key !== key);
    return true;
  }

  countUnsavedDirtyRecordsForChunk(chunk) {
    if (!chunk) return 0;

    const keys = new Set();
    for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
      const key = chunkSectionKey(chunk.cx, chunk.cz, sy);
      const section = chunk.getSection(sy);
      if (
        section?.saveDirty ||
        this.dirtyChunkSectionKeys.has(key) ||
        this.queuedSaveSections.has(key) ||
        this.inFlightSaveSections.has(key)
      ) {
        keys.add(key);
      }
    }
    return keys.size;
  }

  chunkHasUnsavedDirtyForKey(key) {
    const chunk = this.chunks.get(key);
    if (chunkHasUnsavedDirtyState(chunk)) return true;

    const parts = String(key).split(",");
    if (parts.length !== 2) return false;
    const cx = Number(parts[0]);
    const cz = Number(parts[1]);
    if (!Number.isInteger(cx) || !Number.isInteger(cz)) return false;

    for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
      const sectionKey = chunkSectionKey(cx, cz, sy);
      if (
        this.dirtyChunkSectionKeys.has(sectionKey) ||
        this.queuedSaveSections.has(sectionKey) ||
        this.inFlightSaveSections.has(sectionKey)
      ) {
        return true;
      }
    }
    return false;
  }

  getRetainedCleanupSavePriorityChunkKeys() {
    return new Set(this.retainedCleanupSavePriorityChunkKeys);
  }

  refreshSaveQueue({
    priorityPosition = null,
    priorityDirection = null,
    priorityContext = null,
    priorityChunkKeys = null,
  } = {}) {
    const priorityCenter = priorityPosition ? chunkCoordsForPosition(priorityPosition) : null;
    const priorityChunkKeySet = normalizeChunkKeySet(priorityChunkKeys);
    const priorityFor = (cx, cz) => {
      const positionPriority = priorityCenter
        ? chunkPriority(cx - priorityCenter.cx, cz - priorityCenter.cz, priorityDirection, priorityContext)
        : 0;
      return priorityChunkKeySet?.has(chunkKey(cx, cz))
        ? positionPriority - 1_000_000
        : positionPriority;
    };

    for (const key of this.dirtyChunkSectionKeys) {
      if (this.inFlightSaveSections.has(key) && !this.queuedSaveSections.has(key)) continue;
      const { cx, cz, sy } = parseChunkSectionKey(key);
      if (!Number.isInteger(cx) || !Number.isInteger(cz) || !Number.isInteger(sy)) continue;
      this.enqueueSaveSection(cx, cz, sy, priorityFor(cx, cz));
    }

    for (const chunk of this.chunks.values()) {
      chunk.forEachAllocatedSection((section, sy) => {
        const key = chunkSectionKey(chunk.cx, chunk.cz, sy);
        if (
          section.saveDirty &&
          (!this.inFlightSaveSections.has(key) || this.queuedSaveSections.has(key))
        ) {
          this.enqueueSaveSection(chunk.cx, chunk.cz, sy, priorityFor(chunk.cx, chunk.cz));
        }
      });
    }

    if ((priorityCenter || priorityChunkKeySet) && this.saveQueue.length > 1) {
      this.saveQueue.sort(compareChunkQueueRequest);
    }
    return this.saveQueue.length;
  }

  syncDirtyChunkSectionsForChunk(chunk) {
    const chunkPrefix = `${chunk.cx},${chunk.cz},`;

    for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
      const section = chunk.getSection(sy);
      const key = chunkSectionKey(chunk.cx, chunk.cz, sy);
      if (!section?.saveDirty && !this.dirtyChunkSectionKeys.has(key)) continue;

      this.syncChunkSectionRecord(chunk, sy);
    }

    for (const key of this.dirtyChunkSectionKeys) {
      if (!key.startsWith(chunkPrefix)) continue;

      const { sy } = parseChunkSectionKey(key);
      this.syncChunkSectionRecord(chunk, sy);
    }
  }

  syncDirtyChunkSectionRecords() {
    for (const chunk of this.chunks.values()) {
      this.syncDirtyChunkSectionsForChunk(chunk);
    }
  }

  syncChunkSectionRecord(chunk, sy) {
    const key = chunkSectionKey(chunk.cx, chunk.cz, sy);
    const record = this.createChunkSectionRecord(chunk, sy, this.chunkSectionRecords.get(key));
    this.chunkSectionRecords.set(key, record);
    this.markChunkSectionRecordDirty(chunk.cx, chunk.cz, sy);
    return record;
  }

  syncQueuedChunkSectionRecord(key) {
    const { cx, cz, sy } = parseChunkSectionKey(key);
    if (!Number.isInteger(cx) || !Number.isInteger(cz) || !Number.isInteger(sy)) return null;

    const chunk = this.getChunk(cx, cz);
    if (chunk) return this.syncChunkSectionRecord(chunk, sy);
    return this.chunkSectionRecords.get(key) || null;
  }

  markChunkSectionRecordSaveInFlight(record) {
    if (!record) return false;
    const key = chunkSectionKey(record.cx, record.cz, record.sy);
    this.removeSaveSection(record.cx, record.cz, record.sy);
    this.inFlightSaveSections.set(key, {
      key,
      cx: record.cx,
      cz: record.cz,
      sy: record.sy,
      bytes: record._estimatedBytes ?? estimateChunkSectionStorageRecordBytes(record),
      saveVersion: record._saveVersion,
      startedAt: currentSaveTimeMs(),
    });
    this.lastSaveStats.queue = this.saveQueue.length;
    this.lastSaveStats.inFlightRecords = this.inFlightSaveSections.size;
    this.lastSaveStats.inFlightBytes = this.getInFlightSaveBytes();
    return true;
  }

  getInFlightSaveBytes() {
    let bytes = 0;
    for (const request of this.inFlightSaveSections.values()) {
      bytes += request.bytes ?? 0;
    }
    return bytes;
  }

  getSaveQueueAgeStats(now = currentSaveTimeMs()) {
    let oldestQueuedAgeMs = 0;
    let oldestDirtyAgeMs = 0;
    let oldestInFlightAgeMs = 0;
    const dirtyChunks = new Set();

    for (const request of this.saveQueue) {
      oldestQueuedAgeMs = Math.max(
        oldestQueuedAgeMs,
        Math.max(0, now - (Number(request.queuedAt) || now)),
      );
    }
    for (const request of this.inFlightSaveSections.values()) {
      oldestInFlightAgeMs = Math.max(
        oldestInFlightAgeMs,
        Math.max(0, now - (Number(request.startedAt) || now)),
      );
    }
    for (const key of this.dirtyChunkSectionKeys) {
      const { cx, cz } = parseChunkSectionKey(key);
      if (Number.isInteger(cx) && Number.isInteger(cz)) dirtyChunks.add(`${cx},${cz}`);
      oldestDirtyAgeMs = Math.max(
        oldestDirtyAgeMs,
        Math.max(0, now - (Number(this.dirtyChunkSectionFirstSeenMs.get(key)) || now)),
      );
    }

    return {
      dirtyRecords: this.dirtyChunkSectionKeys.size,
      dirtyChunks: dirtyChunks.size,
      oldestQueuedAgeMs,
      oldestDirtyAgeMs,
      oldestInFlightAgeMs,
    };
  }

  createChunkSectionRecord(chunk, sy, previousRecord = null) {
    const section = chunk.getSection(sy);
    const blockEntities = [];

    chunk.forEachBlockEntity((entity, lx, y, lz) => {
      if (sectionIndexForY(y) !== sy) return;

      const x = chunk.cx * CHUNK_SIZE + lx;
      const z = chunk.cz * CHUNK_SIZE + lz;
      blockEntities.push([blockKey(x, y, z), saveBlockEntity(entity)]);
    });

    const sparsePayload = section
      ? null
      : preserveSparseChunkSectionRecord(previousRecord);

    return {
      version: CHUNK_SECTION_RECORD_VERSION,
      dimensionId: DEFAULT_DIMENSION_ID,
      cx: chunk.cx,
      cz: chunk.cz,
      sy,
      empty: section ? false : sparsePayload?.empty ?? true,
      blocks: section ? Array.from(section.blocks) : sparsePayload?.blocks ?? null,
      metadata: section ? Array.from(section.metadata) : sparsePayload?.metadata ?? null,
      skyLight: section?.hasLightData ? Array.from(section.skyLight) : null,
      blockLight: section?.hasLightData ? Array.from(section.blockLight) : null,
      edits: sparsePayload?.edits ?? [],
      blockEntities: section || blockEntities.length > 0 ? blockEntities : sparsePayload?.blockEntities ?? [],
      biomes: sy === 0 ? this.getBiomeRecordEntriesForChunk(chunk.cx, chunk.cz) : sparsePayload?.biomes ?? [],
      saveVersion: section?.saveVersion ?? previousRecord?.saveVersion ?? 0,
    };
  }

  getBiomeRecordEntriesForChunk(cx, cz) {
    const minX = cx * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1;
    const minZ = cz * CHUNK_SIZE;
    const maxZ = minZ + CHUNK_SIZE - 1;
    const entries = [];

    for (const [key, biomeId] of this.biomeModifications) {
      const [x, z] = String(key).split(",").map(Number);
      if (x < minX || x > maxX || z < minZ || z > maxZ) continue;

      entries.push([`${localCoord(x)},${localCoord(z)}`, biomeId]);
    }

    return entries;
  }

  serializeDirtyChunkSectionRecords({
    worldId = "default",
    dimensionId = DEFAULT_DIMENSION_ID,
    maxRecords = Infinity,
    maxBytes = Infinity,
    maxMilliseconds = Infinity,
    maxMs = maxMilliseconds,
    priorityPosition = null,
    priorityDirection = null,
    priorityContext = null,
    priorityChunkKeys = null,
  } = {}) {
    const priorityChunkKeySet = normalizeChunkKeySet(priorityChunkKeys);
    this.refreshSaveQueue({
      priorityPosition,
      priorityDirection,
      priorityContext,
      priorityChunkKeys: priorityChunkKeySet,
    });
    const recordLimit = Number.isFinite(maxRecords) ? Math.max(0, Math.floor(maxRecords)) : Infinity;
    const byteLimit = normalizeSaveSerializationLimit(maxBytes);
    const timeLimitMs = normalizeSaveSerializationLimit(maxMs);
    const startedAt = currentSaveTimeMs();

    const records = [];
    let serializedBytes = 0;
    let retainedCleanupSerializedRecords = 0;
    for (const { key } of [...this.saveQueue]) {
      if (records.length >= recordLimit) break;
      if (records.length > 0 && currentSaveTimeMs() - startedAt >= timeLimitMs) break;

      const recordStartedAt = currentSaveTimeMs();
      const record = this.syncQueuedChunkSectionRecord(key);
      if (!record) continue;

      const storageRecord = this.toStorageChunkSectionRecord(record, worldId, dimensionId);
      const recordBytes = estimateChunkSectionStorageRecordBytes(storageRecord);
      if (records.length > 0 && serializedBytes + recordBytes > byteLimit) break;

      Object.defineProperty(storageRecord, "_estimatedBytes", {
        value: recordBytes,
        enumerable: false,
      });
      if (priorityChunkKeySet?.has(chunkKey(record.cx, record.cz))) {
        Object.defineProperty(storageRecord, "_retainedCleanupPriority", {
          value: true,
          enumerable: false,
        });
        retainedCleanupSerializedRecords += 1;
      }
      records.push(storageRecord);
      serializedBytes += recordBytes;
      this.markChunkSectionRecordSaveInFlight(storageRecord);
      this.lastSaveStats.largestSerializationStepMs = Math.max(
        this.lastSaveStats.largestSerializationStepMs,
        currentSaveTimeMs() - recordStartedAt,
      );
    }
    if (records.length > 0) this.lastSaveStats.batches += 1;
    this.lastSaveStats.queue = this.saveQueue.length;
    this.lastSaveStats.inFlightRecords = this.inFlightSaveSections.size;
    this.lastSaveStats.inFlightBytes = this.getInFlightSaveBytes();
    this.lastSaveStats.serializedRecords = records.length;
    this.lastSaveStats.serializedBytes = serializedBytes;
    this.lastSaveStats.retainedCleanupSerializedRecords = retainedCleanupSerializedRecords;
    this.lastSaveStats.largestSerializedBytes = Math.max(
      this.lastSaveStats.largestSerializedBytes,
      serializedBytes,
    );
    return records;
  }

  serializeAllChunkSectionRecords({
    worldId = "default",
    dimensionId = DEFAULT_DIMENSION_ID,
  } = {}) {
    this.syncDirtyChunkSectionRecords();

    return [...this.chunkSectionRecords.values()].map((record) => (
      this.toStorageChunkSectionRecord(record, worldId, dimensionId)
    ));
  }

  toStorageChunkSectionRecord(record, worldId, dimensionId = DEFAULT_DIMENSION_ID) {
    const storageRecord = {
      id: `${worldId}:${dimensionId}:${record.cx},${record.cz},${record.sy}`,
      worldId,
      dimensionId,
      version: record.version ?? CHUNK_SECTION_RECORD_VERSION,
      cx: record.cx,
      cz: record.cz,
      sy: record.sy,
      empty: record.empty === true,
      blocks: record.blocks ? [...record.blocks] : null,
      metadata: record.metadata ? [...record.metadata] : null,
      skyLight: record.skyLight ? [...record.skyLight] : null,
      blockLight: record.blockLight ? [...record.blockLight] : null,
      edits: (record.edits || []).map(([index, state]) => [index, serializeBlockState(state)]),
      blockEntities: [...(record.blockEntities || [])],
      biomes: [...(record.biomes || [])],
    };
    Object.defineProperty(storageRecord, "_saveVersion", {
      value: record.saveVersion ?? 0,
      enumerable: false,
    });
    return storageRecord;
  }

  markChunkSectionRecordsSaved(records) {
    let savedRecords = 0;
    let staleRecords = 0;
    let retainedCleanupAcknowledgedRecords = 0;
    const retainedCleanupAcknowledgedChunkKeys = new Set();
    for (const record of records) {
      const key = chunkSectionKey(record.cx, record.cz, record.sy);
      const recordChunkKey = chunkKey(record.cx, record.cz);
      const retainedCleanupPriority =
        record._retainedCleanupPriority === true ||
        this.retainedCleanupSavePriorityChunkKeys.has(recordChunkKey);
      this.inFlightSaveSections.delete(key);
      const chunk = this.getChunk(record.cx, record.cz);
      const section = chunk?.getSection(record.sy);
      const savedVersion = record._saveVersion;
      if (section && Number.isInteger(savedVersion) && section.saveVersion !== savedVersion) {
        this.dirtyChunkSectionKeys.add(key);
        this.enqueueSaveSection(record.cx, record.cz, record.sy);
        staleRecords += 1;
        continue;
      }

      this.dirtyChunkSectionKeys.delete(key);
      this.dirtyChunkSectionFirstSeenMs.delete(key);
      this.removeSaveSection(record.cx, record.cz, record.sy);

      if (section) {
        section.clearDirty(SectionDirtyFlag.SAVE);
        chunk.pruneEmptySection(record.sy);
      }
      if (chunk && !chunk.hasDirtySections(SectionDirtyFlag.SAVE)) {
        chunk.clearDirty(SectionDirtyFlag.SAVE);
      }
      savedRecords += 1;
      if (retainedCleanupPriority) {
        retainedCleanupAcknowledgedRecords += 1;
        retainedCleanupAcknowledgedChunkKeys.add(recordChunkKey);
      }
    }
    let retainedCleanupEvictableChunks = 0;
    for (const key of retainedCleanupAcknowledgedChunkKeys) {
      if (this.chunkHasUnsavedDirtyForKey(key)) continue;
      this.retainedCleanupSavePriorityChunkKeys.delete(key);
      retainedCleanupEvictableChunks += 1;
    }
    if (records.length > 0) this.lastSaveStats.completedBatches += 1;
    this.lastSaveStats.queue = this.saveQueue.length;
    this.lastSaveStats.inFlightRecords = this.inFlightSaveSections.size;
    this.lastSaveStats.inFlightBytes = this.getInFlightSaveBytes();
    this.lastSaveStats.savedRecords += savedRecords;
    this.lastSaveStats.acknowledgedRecords += savedRecords;
    this.lastSaveStats.staleRecords += staleRecords;
    this.lastSaveStats.retainedCleanupAcknowledgedRecords += retainedCleanupAcknowledgedRecords;
    this.lastSaveStats.retainedCleanupAcknowledgedChunks += retainedCleanupAcknowledgedChunkKeys.size;
    this.lastSaveStats.retainedCleanupEvictableChunks += retainedCleanupEvictableChunks;
  }

  recordChunkSectionSaveRetry(records) {
    if (!records?.length) return;

    this.lastSaveStats.retries += 1;
    this.lastSaveStats.retryRecords += records.length;
  }

  markChunkSectionRecordsSaveFailed(records, { countRetry = true } = {}) {
    let failedRecords = 0;
    for (const record of records || []) {
      const key = chunkSectionKey(record.cx, record.cz, record.sy);
      this.inFlightSaveSections.delete(key);
      this.dirtyChunkSectionKeys.add(key);
      this.enqueueSaveSection(record.cx, record.cz, record.sy);
      failedRecords += 1;
    }

    if (failedRecords > 0) {
      this.lastSaveStats.failedBatches += 1;
      this.lastSaveStats.failedRecords += failedRecords;
      if (countRetry) this.recordChunkSectionSaveRetry(records);
    }
    this.lastSaveStats.queue = this.saveQueue.length;
    this.lastSaveStats.inFlightRecords = this.inFlightSaveSections.size;
    this.lastSaveStats.inFlightBytes = this.getInFlightSaveBytes();
  }

  createEntity(type, context = {}) {
    const id = context.id || this.nextEntityId(type);
    const entityContext = type === EntityType.ITEM && !Number.isFinite(context.spawnTick)
      ? { ...context, id, spawnTick: this.simulationTick }
      : { ...context, id };
    const entity = createEntity(type, entityContext);
    return this.addEntity(entity);
  }

  addEntity(entity) {
    if (!entity?.id || !isKnownEntityType(entity.type)) return null;

    if (this.entities.has(entity.id)) {
      this.removeEntity(entity.id);
    }

    if (
      entityHasNavigationPath(entity) &&
      !isEntityPathCacheValid(entity, this.simulationTick, entity.data?.pathTargetKey)
    ) {
      clearEntityPath(entity);
    }
    this.prepareEntityForWorld(entity);

    this.entities.set(entity.id, entity);
    this.indexEntity(entity);
    this.indexEntityType(entity);
    if (entityHasNavigationPath(entity)) {
      this.cachedEntityPathIds.add(entity.id);
      this.cachedEntityPathCount = this.cachedEntityPathIds.size;
      this.lastNavigationStats.cachedPaths = this.cachedEntityPathCount;
    }
    if (entity.type === EntityType.ITEM) {
      this.registerDroppedItemForGc(entity);
    }
    this.syncEntityCounterFromId(entity.id);
    this.lastEntityStats = this.getEntityStats();
    return entity;
  }

  getEntity(id) {
    return this.entities.get(id) || null;
  }

  removeEntity(id) {
    const entity = this.entities.get(id);
    if (!entity) return null;

    this.unindexEntity(entity);
    this.unindexEntityType(entity);
    if (this.cachedEntityPathIds.delete(entity.id) || entityHasNavigationPath(entity)) {
      this.cachedEntityPathCount = this.cachedEntityPathIds.size;
      this.lastNavigationStats.cachedPaths = this.cachedEntityPathCount;
    }
    if (entity.type === EntityType.ITEM) {
      this.droppedItemGcQueuedIds.delete(entity.id);
    }
    this.entities.delete(id);
    this.lastEntityStats = this.getEntityStats();
    return entity;
  }

  removeEntitiesForChunk(cx, cz) {
    const key = chunkKey(cx, cz);
    this.spawnedPassiveMobChunks.delete(key);
    const bucket = this.entitiesByChunk.get(key);
    if (!bucket || bucket.size === 0) return 0;

    let removed = 0;
    for (const id of [...bucket]) {
      if (this.removeEntity(id)) removed += 1;
    }
    return removed;
  }

  prepareEntityForWorld(entity) {
    if (entity?.type !== EntityType.ITEM) return;
    entity.data = entity.data || {};
    if (!Number.isFinite(entity.data.spawnTick)) {
      const ageTicks = Math.max(0, Math.floor(Number(entity.data.ageTicks) || 0));
      entity.data.spawnTick = Math.max(0, this.simulationTick - ageTicks);
    }
  }

  compactDroppedItemGcQueue(force = false) {
    const read = this.droppedItemGcQueueRead;
    if (read <= 0) return;
    if (read >= this.droppedItemGcQueue.length) {
      this.droppedItemGcQueue.length = 0;
      this.droppedItemGcQueueRead = 0;
      return;
    }
    if (
      force ||
      (
        read >= DROPPED_ITEM_GC_QUEUE_COMPACT_THRESHOLD &&
        read * 2 >= this.droppedItemGcQueue.length
      )
    ) {
      this.droppedItemGcQueue = this.droppedItemGcQueue.slice(read);
      this.droppedItemGcQueueRead = 0;
    }
  }

  insertDroppedItemGcQueueEntry(entry) {
    this.compactDroppedItemGcQueue();
    const queue = this.droppedItemGcQueue;
    const start = this.droppedItemGcQueueRead;
    const end = queue.length;
    if (end <= start || entry.eligibleTick >= (queue[end - 1]?.eligibleTick ?? -Infinity)) {
      queue.push(entry);
      return;
    }

    let low = start;
    let high = end;
    while (low < high) {
      const mid = (low + high) >> 1;
      if ((queue[mid]?.eligibleTick ?? 0) <= entry.eligibleTick) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    queue.splice(low, 0, entry);
  }

  registerDroppedItemForGc(entity) {
    if (entity?.type !== EntityType.ITEM || !entity.id) return false;
    if (this.droppedItemGcQueuedIds.has(entity.id)) return false;
    this.prepareEntityForWorld(entity);
    const ageTicks = getDroppedItemGcAgeTicks(entity, this.simulationTick);
    const remainingTicks = Math.max(0, DROPPED_ITEM_GC_WAIT_TICKS - ageTicks);
    const eligibleTick = Math.max(0, Math.floor(this.simulationTick + remainingTicks));
    this.droppedItemGcQueuedIds.add(entity.id);
    this.insertDroppedItemGcQueueEntry({
      entityId: entity.id,
      eligibleTick,
    });
    return true;
  }

  hasDroppedItemGcWorkSkippedByBudget(simulationTick) {
    const entry = this.droppedItemGcQueue[this.droppedItemGcQueueRead];
    if (!entry) return false;
    if (!this.droppedItemGcQueuedIds.has(entry.entityId)) return true;
    const entity = this.entities.get(entry.entityId);
    if (!entity || entity.type !== EntityType.ITEM) return true;
    return entry.eligibleTick <= simulationTick || isDroppedItemGarbageCollectible(entity, simulationTick);
  }

  collectGarbageCollectibleDroppedItems({
    simulationTick = this.simulationTick,
    budget = DROPPED_ITEM_GC_CHECKS_PER_TICK,
  } = {}) {
    const ids = this.entityIdsByType.get(EntityType.ITEM);
    if (!ids || ids.size === 0) {
      this.droppedItemGcQueue.length = 0;
      this.droppedItemGcQueueRead = 0;
      this.droppedItemGcQueuedIds.clear();
      this.lastDroppedItemGcStats = createDroppedItemGcStats();
      return 0;
    }

    const maxChecks = Number.isFinite(budget)
      ? Math.max(0, Math.floor(budget))
      : DROPPED_ITEM_GC_CHECKS_PER_TICK;
    let checked = 0;
    let eligible = 0;
    let removed = 0;
    let oldestAgeTicks = 0;

    while (checked < maxChecks && this.droppedItemGcQueueRead < this.droppedItemGcQueue.length) {
      const entry = this.droppedItemGcQueue[this.droppedItemGcQueueRead];
      const id = entry?.entityId;
      const entity = id ? this.entities.get(id) : null;
      checked += 1;

      if (!id || !this.droppedItemGcQueuedIds.has(id) || !entity || entity.type !== EntityType.ITEM) {
        if (id) this.droppedItemGcQueuedIds.delete(id);
        this.droppedItemGcQueueRead += 1;
        continue;
      }

      this.prepareEntityForWorld(entity);
      const ageTicks = getDroppedItemGcAgeTicks(entity, simulationTick);
      oldestAgeTicks = Math.max(oldestAgeTicks, ageTicks);
      if (
        entry.eligibleTick > simulationTick &&
        ageTicks < DROPPED_ITEM_GC_WAIT_TICKS &&
        entity.alive !== false
      ) {
        break;
      }

      this.droppedItemGcQueueRead += 1;
      this.droppedItemGcQueuedIds.delete(id);
      const ageEligible = isDroppedItemGarbageCollectible(entity, simulationTick);
      if (entity.alive === false || ageEligible) {
        if (ageEligible) eligible += 1;
        this.removeEntity(id);
        removed += 1;
      } else {
        this.registerDroppedItemForGc(entity);
      }
    }

    const skippedByBudget = checked >= maxChecks && this.hasDroppedItemGcWorkSkippedByBudget(simulationTick)
      ? Math.max(1, this.droppedItemGcQueue.length - this.droppedItemGcQueueRead)
      : 0;
    this.compactDroppedItemGcQueue();
    this.lastDroppedItemGcStats = {
      total: this.entityIdsByType.get(EntityType.ITEM)?.size ?? 0,
      checked,
      eligible,
      removed,
      skippedByBudget,
      oldestAgeTicks,
      oldestAgeSeconds: oldestAgeTicks / 20,
      queue: Math.max(0, this.droppedItemGcQueue.length - this.droppedItemGcQueueRead),
      budget: maxChecks,
    };
    return removed;
  }

  getDroppedItemGcStats() {
    return { ...this.lastDroppedItemGcStats };
  }

  getDroppedItemGcEntityStats() {
    const stats = this.lastDroppedItemGcStats || createDroppedItemGcStats();
    return {
      droppedItemGc: { ...stats },
      droppedItemGcTotal: stats.total ?? 0,
      droppedItemGcChecked: stats.checked ?? 0,
      droppedItemGcEligible: stats.eligible ?? 0,
      droppedItemGcRemoved: stats.removed ?? 0,
      droppedItemGcSkippedByBudget: stats.skippedByBudget ?? 0,
      droppedItemGcOldestAgeTicks: stats.oldestAgeTicks ?? 0,
      droppedItemGcOldestAgeSeconds: stats.oldestAgeSeconds ?? 0,
    };
  }

  forEachEntity(callback) {
    for (const entity of this.entities.values()) {
      callback(entity);
    }
  }

  raycastLivingEntity(origin, direction, maxDistance = 3, {
    maxBlockDistance = Number.POSITIVE_INFINITY,
  } = {}) {
    let best = null;
    const reach = Math.max(0, Number(maxDistance) || 0);
    const rawBlockLimit = Number(maxBlockDistance);
    const blockLimit = Number.isFinite(rawBlockLimit)
      ? Math.max(0, rawBlockLimit)
      : Number.POSITIVE_INFINITY;
    const limit = Math.min(reach, blockLimit);

    for (const entity of this.entities.values()) {
      if (!isLivingEntity(entity)) continue;

      const distance = raycastEntityAabb(entity, origin, direction, limit);
      if (distance == null) continue;
      if (!best || distance < best.distance) {
        best = { entity, distance };
      }
    }

    return best;
  }

  damageLivingEntity(entityOrId, amount, options = {}) {
    const entity = typeof entityOrId === "string" ? this.getEntity(entityOrId) : entityOrId;
    return runDamageLivingEntity(entity, amount, options);
  }

  shearSheep(entityOrId, {
    pickupDelayTicks = 10,
  } = {}) {
    const entity = typeof entityOrId === "string" ? this.getEntity(entityOrId) : entityOrId;
    const result = runShearSheep(entity, { world: this });
    return this.spawnShearDrops(entity, result, { pickupDelayTicks });
  }

  shearChicken(entityOrId, {
    pickupDelayTicks = 10,
  } = {}) {
    const entity = typeof entityOrId === "string" ? this.getEntity(entityOrId) : entityOrId;
    const result = runShearChicken(entity, { world: this });
    return this.spawnShearDrops(entity, result, { pickupDelayTicks });
  }

  shearPassiveMob(entityOrId, {
    pickupDelayTicks = 10,
  } = {}) {
    const entity = typeof entityOrId === "string" ? this.getEntity(entityOrId) : entityOrId;
    const result = runShearPassiveMob(entity, { world: this });
    return this.spawnShearDrops(entity, result, { pickupDelayTicks });
  }

  spawnShearDrops(entity, result, {
    pickupDelayTicks = 10,
  } = {}) {
    if (!result?.sheared || !entity) return result;
    for (const drop of result.drops) {
      const stack = createItemStack(drop.itemId, drop.count ?? 1);
      this.spawnItemEntity(stack, {
        position: [
          entity.position[0],
          entity.position[1] + 0.7,
          entity.position[2],
        ],
        velocity: [
          (hash2(entity.position[0], entity.position[2], this.seed + drop.itemId * 11) - 0.5) * 0.7,
          1.0,
          (hash2(entity.position[2], entity.position[0], this.seed + drop.itemId * 17) - 0.5) * 0.7,
        ],
        pickupDelayTicks,
      });
    }
    return result;
  }

  explodeAt(x, y, z, {
    radius = 3,
    damageRadius = radius * 2,
    source = "explosion",
    attackerId = null,
    excludedEntityId = null,
    breakBlocks = true,
    dropBlocks = true,
  } = {}) {
    const normalizedRadius = Math.max(0, Number(radius) || 0);
    const normalizedDamageRadius = Math.max(normalizedRadius, Number(damageRadius) || 0);
    const origin = [
      Number.isFinite(x) ? x : 0,
      Number.isFinite(y) ? y : 0,
      Number.isFinite(z) ? z : 0,
    ];
    const blockStats = breakBlocks
      ? this.destroyBlocksInExplosion(origin[0], origin[1], origin[2], normalizedRadius, { dropBlocks })
      : { blocksDestroyed: 0, blockDrops: 0 };
    const entitiesDamaged = this.damageLivingEntitiesInExplosion(
      origin[0],
      origin[1],
      origin[2],
      normalizedDamageRadius,
      {
        attackerId,
        excludedEntityId,
      },
    );

    this.lastExplosionStats = {
      active: true,
      source,
      x: origin[0],
      y: origin[1],
      z: origin[2],
      radius: normalizedRadius,
      damageRadius: normalizedDamageRadius,
      blocksDestroyed: blockStats.blocksDestroyed,
      blockDrops: blockStats.blockDrops,
      entitiesDamaged,
    };
    return this.lastExplosionStats;
  }

  destroyBlocksInExplosion(x, y, z, radius, { dropBlocks = true } = {}) {
    const normalizedRadius = Math.max(0, Number(radius) || 0);
    if (normalizedRadius <= 0) return { blocksDestroyed: 0, blockDrops: 0 };

    const minX = Math.floor(x - normalizedRadius);
    const maxX = Math.floor(x + normalizedRadius);
    const minY = Math.max(1, Math.floor(y - normalizedRadius));
    const maxY = Math.min(WORLD_HEIGHT - 1, Math.floor(y + normalizedRadius));
    const minZ = Math.floor(z - normalizedRadius);
    const maxZ = Math.floor(z + normalizedRadius);
    const radiusSq = normalizedRadius * normalizedRadius;
    const dropChance = Math.min(1, 1 / Math.max(1, normalizedRadius));
    let blocksDestroyed = 0;
    let blockDrops = 0;

    for (let by = minY; by <= maxY; by += 1) {
      for (let bz = minZ; bz <= maxZ; bz += 1) {
        for (let bx = minX; bx <= maxX; bx += 1) {
          const dx = bx + 0.5 - x;
          const dy = by + 0.5 - y;
          const dz = bz + 0.5 - z;
          if (dx * dx + dy * dy + dz * dz > radiusSq) continue;

          const state = this.getBlockState(bx, by, bz);
          if (!isBlockBreakableByExplosion(state.id)) continue;

          if (dropBlocks && hash3(bx, by, bz, this.seed + 8317) <= dropChance) {
            if (this.dropBlockStateItems(bx, by, bz, state)) blockDrops += 1;
          }
          if (this.setBlock(bx, by, bz, BlockId.AIR)) blocksDestroyed += 1;
        }
      }
    }

    return { blocksDestroyed, blockDrops };
  }

  damageLivingEntitiesInExplosion(x, y, z, radius, {
    attackerId = null,
    excludedEntityId = null,
  } = {}) {
    const normalizedRadius = Math.max(0, Number(radius) || 0);
    if (normalizedRadius <= 0) return 0;

    let damaged = 0;
    for (const entity of this.entities.values()) {
      if (!isLivingEntity(entity) || entity.id === excludedEntityId) continue;

      const aabb = entity.aabb || { min: [0, 0, 0], max: [0, 1, 0] };
      const centerY = entity.position[1] + ((aabb.min?.[1] ?? 0) + (aabb.max?.[1] ?? 1)) * 0.5;
      const distance = Math.hypot(
        entity.position[0] - x,
        centerY - y,
        entity.position[2] - z,
      );
      if (distance > normalizedRadius) continue;

      const impact = Math.max(0, 1 - distance / normalizedRadius);
      const amount = explosionDamageForImpact(impact, normalizedRadius);
      if (amount <= 0) continue;
      if (this.damageLivingEntity(entity, amount, {
        attackerId,
        attackerPosition: [x, y, z],
        knockback: Math.max(0, impact * 6),
      })) {
        damaged += 1;
      }
    }
    return damaged;
  }

  meleeAttackLivingEntity(origin, direction, itemOrStack = null, {
    reach = 3,
    maxBlockDistance = Number.POSITIVE_INFINITY,
    attackerId = null,
    attackerPosition = null,
    knockback = undefined,
    hurtTime = undefined,
  } = {}) {
    const hit = this.raycastLivingEntity(origin, direction, reach, { maxBlockDistance });
    if (!hit) {
      return {
        entity: null,
        distance: null,
        damage: 0,
        damaged: false,
      };
    }

    const damage = getAttackDamage(itemOrStack);
    const damageOptions = { attackerId, attackerPosition };
    if (knockback !== undefined) damageOptions.knockback = knockback;
    if (hurtTime !== undefined) damageOptions.hurtTime = hurtTime;
    const damaged = this.damageLivingEntity(hit.entity, damage, damageOptions);
    return {
      entity: hit.entity,
      distance: hit.distance,
      damage,
      damaged,
    };
  }

  beginNavigationTick(pathfindingBudget = PATHFINDING_JOBS_PER_TICK) {
    const budget = Math.max(0, Math.floor(Number.isFinite(pathfindingBudget)
      ? pathfindingBudget
      : PATHFINDING_JOBS_PER_TICK));
    this.pathfindingJobsRemaining = budget;
    this.lastNavigationStats = {
      budget,
      jobs: 0,
      cacheHits: 0,
      direct: 0,
      failed: 0,
      skipped: 0,
      skippedBudget: 0,
      skippedFailedCooldown: 0,
      skippedTooFar: 0,
      pathCacheChecks: 0,
      pathCacheCleaned: 0,
      cachedPaths: this.cachedEntityPathCount,
    };
    this.cleanupExpiredEntityPathCaches(PATH_CACHE_CLEANUP_PER_TICK);
  }

  steerEntityToward(entity, target, {
    speed = 1,
    stoppingDistance = 0.6,
  } = {}) {
    if (!entity || entity.alive === false || !target) return false;

    const goal = normalizeNavigationTarget(target);
    const dx = goal[0] - entity.position[0];
    const dz = goal[2] - entity.position[2];
    const distance = Math.hypot(dx, dz);
    if (distance <= stoppingDistance) {
      this.clearTrackedEntityPath(entity);
      return true;
    }

    const pathTargetKey = navigationTargetKey(goal);
    if (
      entityHasNavigationPath(entity) &&
      !isEntityPathCacheValid(entity, this.simulationTick, pathTargetKey)
    ) {
      this.clearTrackedEntityPath(entity);
    }
    if (isEntityPathCacheValid(entity, this.simulationTick, pathTargetKey)) {
      this.lastNavigationStats.cacheHits += 1;
      return this.followEntityPath(entity, speed);
    }

    if (this.hasNavigationLineOfSight(entity.position, goal)) {
      this.lastNavigationStats.direct += 1;
      this.clearTrackedEntityPath(entity);
      clearEntityPathFailure(entity, pathTargetKey);
      steerEntityHorizontally(entity, goal, speed);
      return true;
    }

    if (isEntityPathFailureOnCooldown(entity, this.simulationTick, pathTargetKey)) {
      this.lastNavigationStats.skipped += 1;
      this.lastNavigationStats.skippedFailedCooldown += 1;
      return false;
    }

    if (isNavigationGoalOutsideLocalRadius(entity.position, goal)) {
      this.lastNavigationStats.skipped += 1;
      this.lastNavigationStats.skippedTooFar += 1;
      this.clearTrackedEntityPath(entity);
      recordEntityPathFailure(entity, this.simulationTick, pathTargetKey, "tooFar");
      return false;
    }

    if (this.pathfindingJobsRemaining <= 0) {
      this.lastNavigationStats.skipped += 1;
      this.lastNavigationStats.skippedBudget += 1;
      return false;
    }

    this.pathfindingJobsRemaining -= 1;
    this.lastNavigationStats.jobs += 1;
    const path = this.findLocalNavigationPath(entity.position, goal);
    if (!path || path.length === 0) {
      this.lastNavigationStats.failed += 1;
      this.clearTrackedEntityPath(entity);
      recordEntityPathFailure(entity, this.simulationTick, pathTargetKey);
      return false;
    }

    this.setTrackedEntityPath(entity, path, pathTargetKey);
    clearEntityPathFailure(entity, pathTargetKey);
    this.lastNavigationStats.cachedPaths = this.cachedEntityPathCount;
    return this.followEntityPath(entity, speed);
  }

  followEntityPath(entity, speed = 1) {
    const path = Array.isArray(entity.data.path) ? entity.data.path : [];
    let index = Math.max(0, Math.floor(entity.data.pathIndex ?? 0));
    while (index < path.length) {
      const waypoint = path[index];
      if (!this.isNavigationWaypointOpen(waypoint)) {
        this.clearTrackedEntityPath(entity);
        this.lastNavigationStats.failed += 1;
        return false;
      }

      const dx = waypoint[0] - entity.position[0];
      const dz = waypoint[2] - entity.position[2];
      if (Math.hypot(dx, dz) > 0.05) break;
      index += 1;
    }

    entity.data.pathIndex = index;
    if (index >= path.length) {
      this.clearTrackedEntityPath(entity);
      return false;
    }

    steerEntityHorizontally(entity, this.adjustNavigationWaypointForClearance(path[index]), speed);
    return true;
  }

  hasNavigationLineOfSight(from, to) {
    const dx = to[0] - from[0];
    const dz = to[2] - from[2];
    const distance = Math.hypot(dx, dz);
    if (distance < 0.001) return true;

    const steps = Math.max(1, Math.ceil(distance / 0.45));
    const y = Math.floor(from[1]);
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const x = Math.floor(from[0] + dx * t);
      const z = Math.floor(from[2] + dz * t);
      if (!this.isNavigationCellOpen(x, y, z)) return false;
    }
    return true;
  }

  findLocalNavigationPath(from, to) {
    const start = navigationCellFromPosition(from);
    const goal = navigationCellFromPosition(to);
    const startKey = navigationCellKey(start.x, start.y, start.z);
    const goalKey = navigationCellKey(goal.x, goal.y, goal.z);
    if (startKey === goalKey) return [[to[0], to[1], to[2]]];
    if (
      Math.abs(goal.x - start.x) > PATHFINDING_RADIUS ||
      Math.abs(goal.z - start.z) > PATHFINDING_RADIUS
    ) {
      return null;
    }
    if (!this.isNavigationCellOpen(start.x, start.y, start.z)) return null;
    if (!this.isNavigationCellOpen(goal.x, goal.y, goal.z)) return null;

    const queue = [start];
    const visited = new Set([startKey]);
    const previous = new Map();
    let cursor = 0;

    while (cursor < queue.length && visited.size < PATHFINDING_MAX_NODES) {
      const current = queue[cursor];
      cursor += 1;
      const currentKey = navigationCellKey(current.x, current.y, current.z);

      for (let directionIndex = 0; directionIndex < NAVIGATION_DIRECTIONS.length; directionIndex += 1) {
        const direction = NAVIGATION_DIRECTIONS[directionIndex];
        const nextX = current.x + direction[0];
        const nextY = current.y;
        const nextZ = current.z + direction[1];
        if (
          Math.abs(nextX - start.x) > PATHFINDING_RADIUS ||
          Math.abs(nextZ - start.z) > PATHFINDING_RADIUS
        ) {
          continue;
        }
        if (!this.isNavigationCellOpen(nextX, nextY, nextZ)) continue;

        const key = navigationCellKey(nextX, nextY, nextZ);
        if (visited.has(key)) continue;
        visited.add(key);
        previous.set(key, currentKey);
        if (key === goalKey) return buildNavigationPath(previous, startKey, goal, to);
        queue.push({ x: nextX, y: nextY, z: nextZ });
      }
    }
    return null;
  }

  isNavigationCellOpen(x, y, z) {
    return (
      this.getBlock(x, y - 1, z) !== BlockId.AIR &&
      !this.isCollidable(x, y, z) &&
      !this.isCollidable(x, y + 1, z)
    );
  }

  isNavigationWaypointOpen(waypoint) {
    const cell = navigationCellFromPosition(waypoint);
    return this.isNavigationCellOpen(cell.x, cell.y, cell.z);
  }

  adjustNavigationWaypointForClearance(waypoint) {
    const adjusted = normalizeNavigationTarget(waypoint);
    const cell = navigationCellFromPosition(waypoint);
    const offset = 0.35;
    if (this.isCollidable(cell.x - 1, cell.y, cell.z)) adjusted[0] += offset;
    if (this.isCollidable(cell.x + 1, cell.y, cell.z)) adjusted[0] -= offset;
    if (this.isCollidable(cell.x, cell.y, cell.z - 1)) adjusted[2] += offset;
    if (this.isCollidable(cell.x, cell.y, cell.z + 1)) adjusted[2] -= offset;
    return adjusted;
  }

  clearTrackedEntityPath(entity) {
    if (!entity?.data) return false;
    const hadPath = entityHasNavigationPath(entity);
    const wasTracked = this.cachedEntityPathIds.delete(entity.id);
    clearEntityPath(entity);
    if (hadPath || wasTracked) {
      this.cachedEntityPathCount = this.cachedEntityPathIds.size;
      this.lastNavigationStats.cachedPaths = this.cachedEntityPathCount;
    }
    return hadPath;
  }

  setTrackedEntityPath(entity, path, targetKey) {
    if (!entity?.data) return;
    if (!Array.isArray(path) || path.length === 0) {
      this.clearTrackedEntityPath(entity);
      return;
    }
    entity.data.path = path;
    entity.data.pathIndex = 0;
    entity.data.pathTargetKey = targetKey;
    entity.data.pathExpiresTick = this.simulationTick + PATH_CACHE_TICKS;
    this.cachedEntityPathIds.add(entity.id);
    this.cachedEntityPathCount = this.cachedEntityPathIds.size;
    this.lastNavigationStats.cachedPaths = this.cachedEntityPathCount;
  }

  countCachedEntityPaths() {
    return this.cachedEntityPathCount;
  }

  cleanupExpiredEntityPathCaches(maxChecks = PATH_CACHE_CLEANUP_PER_TICK) {
    const limit = Math.min(
      this.cachedEntityPathIds.size,
      Math.max(0, Math.floor(Number.isFinite(maxChecks) ? maxChecks : PATH_CACHE_CLEANUP_PER_TICK)),
    );
    let checked = 0;
    let cleaned = 0;

    for (let index = 0; index < limit; index += 1) {
      const next = this.cachedEntityPathIds.values().next();
      if (next.done) break;

      const id = next.value;
      const entity = this.entities.get(id);
      checked += 1;

      if (
        !entity ||
        !isEntityPathCacheValid(entity, this.simulationTick, entity.data?.pathTargetKey)
      ) {
        this.cachedEntityPathIds.delete(id);
        if (entity) clearEntityPath(entity);
        cleaned += 1;
        continue;
      }

      this.cachedEntityPathIds.delete(id);
      this.cachedEntityPathIds.add(id);
    }

    this.cachedEntityPathCount = this.cachedEntityPathIds.size;
    this.lastNavigationStats.pathCacheChecks = (this.lastNavigationStats.pathCacheChecks ?? 0) + checked;
    this.lastNavigationStats.pathCacheCleaned = (this.lastNavigationStats.pathCacheCleaned ?? 0) + cleaned;
    this.lastNavigationStats.cachedPaths = this.cachedEntityPathCount;
    return {
      checked,
      cleaned,
      cachedPaths: this.cachedEntityPathCount,
    };
  }

  getNavigationStats() {
    return {
      ...this.lastNavigationStats,
      budgetRemaining: this.pathfindingJobsRemaining,
    };
  }

  spawnPassiveMob(mobType, {
    position = [0, 0, 0],
    velocity = [0, 0, 0],
    health = null,
    navigationTarget = null,
    eggLayTicks = null,
    sheared = false,
    woolRegrowTicks = null,
    featherRegrowTicks = null,
  } = {}) {
    return this.createEntity(EntityType.PASSIVE_MOB, {
      mobType,
      position,
      velocity,
      health,
      navigationTarget,
      eggLayTicks,
      sheared,
      woolRegrowTicks,
      featherRegrowTicks,
    });
  }

  spawnTestLivingEntity({
    position = [0, 0, 0],
    velocity = [0, 0, 0],
    health = 20,
  } = {}) {
    return this.createEntity(EntityType.TEST, { position, velocity, health, maxHealth: health });
  }

  tickEntities(dt, {
    activeCenter = null,
    entitySimulationDistance = ENTITY_SIMULATION_DISTANCE,
    player = null,
    gameMode = undefined,
    difficulty = undefined,
    hostileMobsEnabled = true,
    droppedItemGcBudget = DROPPED_ITEM_GC_CHECKS_PER_TICK,
  } = {}) {
    let removed = this.collectGarbageCollectibleDroppedItems({ budget: droppedItemGcBudget });
    const activeIds = this.collectActiveEntityIds(activeCenter, entitySimulationDistance);
    const retainedSkippedChunkKeys = this.entityRetainedSkippedChunkKeys;
    retainedSkippedChunkKeys.clear();
    collectRetainedChunksOutsideSimulationScope(
      this,
      activeCenter,
      entitySimulationDistance,
      retainedSkippedChunkKeys,
    );
    let active = 0;
    let ticked = 0;
    const retainedTickedChunkKeys = this.entityRetainedTickChunkKeys;
    retainedTickedChunkKeys.clear();
    const tickContext = this.entityTickContext;
    tickContext.dt = dt;
    tickContext.player = player;
    tickContext.hostileMobsEnabled = hostileMobsEnabled;
    tickContext.rules.gameMode = gameMode;
    tickContext.rules.difficulty = difficulty;

    for (const id of activeIds) {
      const entity = this.entities.get(id);
      if (!entity) continue;
      const entityChunk = this.getEntityChunk(entity);

      if (entity.alive === false) {
        this.recordEntityDeathEvent(entity);
        this.dropEntityDeathItems(entity);
        this.removeEntity(id);
        removed += 1;
        continue;
      }

      if (
        entityChunk &&
        chunkHasExplicitActivityHint(entityChunk) &&
        !canSimulateChunk(entityChunk, {
          inSimulationScope: isChunkInsideSimulationDistance(
            entityChunk.cx,
            entityChunk.cz,
            activeCenter,
            entitySimulationDistance,
          ),
        })
      ) {
        if (entityChunkActivityClass(entityChunk) === ChunkActivityClass.RETAINED) {
          retainedSkippedChunkKeys.add(chunkKey(entityChunk.cx, entityChunk.cz));
        }
        continue;
      }

      active += 1;
      if (tickEntity(entity, tickContext)) {
        ticked += 1;
        if (entityChunkActivityClass(entityChunk) === ChunkActivityClass.RETAINED) {
          retainedTickedChunkKeys.add(chunkKey(entityChunk.cx, entityChunk.cz));
        }
      }

      if (entity.alive === false) {
        this.recordEntityDeathEvent(entity);
        this.dropEntityDeathItems(entity);
        this.removeEntity(id);
        active -= 1;
        removed += 1;
        continue;
      }

      this.reindexEntity(entity);
    }

    this.lastEntityStats = {
      total: this.entities.size,
      active,
      inactive: Math.max(0, this.entities.size - active),
      chunkCells: this.entitiesByChunk.size,
      ticked,
      removed,
      ...this.getDroppedItemGcEntityStats(),
      chunkUnloadRemoved: this.lastUnloadStats.entitiesRemoved ?? 0,
      chunkUnloadHardRemoved: this.lastUnloadStats.entitiesRemovedHardUnload ?? 0,
      chunkUnloadRetainedRemoved: this.lastUnloadStats.entitiesRemovedRetainedEviction ?? 0,
    };
    this.lastSimulationStats = {
      skippedRetainedChunks: retainedSkippedChunkKeys.size,
      retainedTickedChunks: retainedTickedChunkKeys.size,
    };

    return this.lastEntityStats;
  }

  spawnHostileMob(mobType, {
    position = [0, 0, 0],
    velocity = [0, 0, 0],
    health = null,
    navigationTarget = null,
  } = {}) {
    return this.createEntity(EntityType.HOSTILE_MOB, {
      mobType,
      position,
      velocity,
      health,
      navigationTarget,
    });
  }

  spawnPassiveMobsAround(activeCenter, budget = PASSIVE_MOB_SPAWN_BUDGET, {
    simulationDistance = PASSIVE_MOB_SPAWN_RADIUS,
  } = {}) {
    if (!activeCenter) return 0;

    const maxSpawns = Math.max(0, Math.floor(Number.isFinite(budget) ? budget : PASSIVE_MOB_SPAWN_BUDGET));
    if (maxSpawns <= 0) return 0;

    const { cx, cz } = chunkCoordsForPosition(activeCenter);
    const spawnRadius = Math.min(
      PASSIVE_MOB_SPAWN_RADIUS,
      Math.max(0, Math.floor(Number.isFinite(simulationDistance) ? simulationDistance : PASSIVE_MOB_SPAWN_RADIUS)),
    );
    let spawned = 0;
    for (let dz = -spawnRadius; dz <= spawnRadius && spawned < maxSpawns; dz += 1) {
      for (let dx = -spawnRadius; dx <= spawnRadius && spawned < maxSpawns; dx += 1) {
        const chunkX = cx + dx;
        const chunkZ = cz + dz;
        const key = chunkKey(chunkX, chunkZ);
        if (this.spawnedPassiveMobChunks.has(key)) continue;
        if (!this.canSpawnMobsInChunk(chunkX, chunkZ, { activeCenter })) continue;
        if (this.countPassiveMobsInChunk(chunkX, chunkZ) >= PASSIVE_MOB_MAX_PER_CHUNK) {
          this.spawnedPassiveMobChunks.add(key);
          continue;
        }

        const chunkSpawns = this.spawnPassiveMobsForChunk(chunkX, chunkZ, maxSpawns - spawned, {
          activeCenter,
        });
        if (chunkSpawns > 0) {
          this.spawnedPassiveMobChunks.add(key);
          spawned += chunkSpawns;
        }
      }
    }
    return spawned;
  }

  spawnPassiveMobsForChunk(cx, cz, budget = PASSIVE_MOB_MAX_PER_CHUNK, {
    activeCenter = null,
  } = {}) {
    const currentCount = this.countPassiveMobsInChunk(cx, cz);
    const remainingChunkCapacity = Math.max(0, PASSIVE_MOB_MAX_PER_CHUNK - currentCount);
    const maxSpawns = Math.max(0, Math.min(remainingChunkCapacity, Math.floor(Number.isFinite(budget) ? budget : PASSIVE_MOB_MAX_PER_CHUNK)));
    if (maxSpawns <= 0) return 0;

    const requireTerrainRenderable = spawnChunkNeedsRenderableTerrain(cx, cz, activeCenter);
    if (!this.canSpawnMobsInChunk(cx, cz, { requireTerrainRenderable })) return 0;

    let spawned = 0;
    for (let attempt = 0; attempt < 8 && spawned < maxSpawns; attempt += 1) {
      const x = cx * CHUNK_SIZE + Math.floor(hash2(cx, cz, this.seed + attempt * 97 + 6101) * CHUNK_SIZE);
      const z = cz * CHUNK_SIZE + Math.floor(hash2(cz, cx, this.seed + attempt * 131 + 6201) * CHUNK_SIZE);
      const biome = getBiome(this.getBiomeIdAt(x, z));
      const mobTypes = getPassiveMobTypesForBiomeSpawns(biome.spawns);
      if (mobTypes.length === 0) continue;

      const y = this.heightAt(x, z);
      if (!this.canSpawnPassiveMobAt(x, y, z, { requireTerrainRenderable })) continue;
      const mobIndex = Math.floor(hash2(x, z, this.seed + attempt * 173 + 6301) * mobTypes.length) % mobTypes.length;
      const mobType = mobTypes[mobIndex];
      const entity = this.spawnPassiveMob(mobType, {
        position: [x + 0.5, y + 1, z + 0.5],
      });
      spawned += entity ? 1 : 0;
    }
    return spawned;
  }

  canSpawnPassiveMobAt(x, y, z, {
    requireTerrainRenderable = false,
  } = {}) {
    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    if (!this.canSpawnMobsInChunk(cx, cz, { requireTerrainRenderable })) return false;

    const ground = this.getBlock(x, y, z);
    if (!isPassiveMobGroundBlock(ground)) return false;
    return (
      this.getBlock(x, y + 1, z) === BlockId.AIR &&
      this.getBlock(x, y + 2, z) === BlockId.AIR
    );
  }

  spawnHostileMobsAround(activeCenter, {
    budget = HOSTILE_MOB_SPAWN_BUDGET,
    gameMode = undefined,
    difficulty = undefined,
    enabled = shouldSpawnHostileMobs(gameMode, difficulty),
    simulationDistance = HOSTILE_MOB_SPAWN_RADIUS,
  } = {}) {
    const stats = {
      spawned: 0,
      despawned: this.despawnHostileMobs(activeCenter, { enabled }),
      checked: 0,
      attempts: 0,
      skippedBiome: 0,
      blockedByCrowding: 0,
      failedPlacement: 0,
      cap: HOSTILE_MOB_WORLD_CAP,
      total: this.countEntitiesByType(EntityType.HOSTILE_MOB),
      spawnedByType: {},
    };
    this.lastHostileSpawnStats = stats;
    if (!activeCenter || !enabled) return 0;

    const maxSpawns = Math.max(0, Math.floor(Number.isFinite(budget) ? budget : HOSTILE_MOB_SPAWN_BUDGET));
    if (maxSpawns <= 0 || stats.total >= HOSTILE_MOB_WORLD_CAP) return 0;

    const { cx, cz } = chunkCoordsForPosition(activeCenter);
    const spawnRadius = Math.min(
      HOSTILE_MOB_SPAWN_RADIUS,
      Math.max(0, Math.floor(Number.isFinite(simulationDistance) ? simulationDistance : HOSTILE_MOB_SPAWN_RADIUS)),
    );
    let spawned = 0;
    for (let dz = -spawnRadius; dz <= spawnRadius && spawned < maxSpawns; dz += 1) {
      for (let dx = -spawnRadius; dx <= spawnRadius && spawned < maxSpawns; dx += 1) {
        if (stats.total + spawned >= HOSTILE_MOB_WORLD_CAP) break;
        const chunkX = cx + dx;
        const chunkZ = cz + dz;
        if (!this.canSpawnMobsInChunk(chunkX, chunkZ, { activeCenter })) continue;

        const remaining = Math.min(maxSpawns - spawned, HOSTILE_MOB_WORLD_CAP - stats.total - spawned);
        const result = this.spawnHostileMobsForChunk(chunkX, chunkZ, {
          budget: remaining,
          activeCenter,
        });
        spawned += result.spawned;
        stats.checked += result.checked ?? 0;
        stats.attempts += result.attempts ?? 0;
        stats.skippedBiome += result.skippedBiome ?? 0;
        stats.blockedByCrowding += result.blockedByCrowding ?? 0;
        stats.failedPlacement += result.failedPlacement ?? 0;
        for (const [mobType, count] of Object.entries(result.spawnedByType ?? {})) {
          addHostileSpawnTypeCount(stats, mobType, count);
        }
      }
    }

    stats.spawned = spawned;
    stats.total = this.countEntitiesByType(EntityType.HOSTILE_MOB);
    this.lastHostileSpawnStats = stats;
    return spawned;
  }

  spawnHostileMobsForChunk(cx, cz, {
    budget = HOSTILE_MOB_MAX_PER_CHUNK,
    activeCenter = null,
  } = {}) {
    const result = createHostileSpawnResult();
    const maxSpawns = Math.max(0, Math.min(
      HOSTILE_MOB_MAX_PER_CHUNK,
      HOSTILE_MOB_MAX_PER_CHUNK_SPAWN_PASS,
      Math.floor(Number.isFinite(budget) ? budget : HOSTILE_MOB_MAX_PER_CHUNK),
    ));
    if (maxSpawns <= 0 || this.countHostileMobsInChunk(cx, cz) >= HOSTILE_MOB_MAX_PER_CHUNK) {
      return result;
    }

    const requireTerrainRenderable = spawnChunkNeedsRenderableTerrain(cx, cz, activeCenter);
    if (!this.canSpawnMobsInChunk(cx, cz, { requireTerrainRenderable })) {
      return result;
    }

    for (let attempt = 0; attempt < 12 && result.spawned < maxSpawns; attempt += 1) {
      const x = cx * CHUNK_SIZE + Math.floor(hash2(cx, cz, this.seed + attempt * 191 + 7101) * CHUNK_SIZE);
      const z = cz * CHUNK_SIZE + Math.floor(hash2(cz, cx, this.seed + attempt * 223 + 7201) * CHUNK_SIZE);
      const y = this.selectHostileSpawnY(x, z, attempt);
      const biome = getBiome(this.getBiomeIdAt(x, z));
      result.attempts += 1;
      if (isHostileSpawnBiomeBlocked(biome.id)) {
        result.skippedBiome += 1;
        continue;
      }
      const mobType = selectHostileMobTypeForSpawn(this.seed, x, y, z, attempt, biome);
      result.checked += 1;
      if (this.hasHostileMobNearSpawnSpot(x, y, z)) {
        result.blockedByCrowding += 1;
        continue;
      }
      if (!this.canSpawnHostileMobAt(x, y, z, activeCenter, mobType)) {
        result.failedPlacement += 1;
        continue;
      }

      const entity = this.spawnHostileMob(mobType, {
        position: [x + 0.5, y + 1, z + 0.5],
      });
      if (entity) {
        result.spawned += 1;
        addHostileSpawnTypeCount(result, mobType);
      }
    }
    return result;
  }

  selectHostileSpawnY(x, z, attempt = 0) {
    const surfaceY = this.heightAt(x, z);
    if (attempt % 3 === 0 || surfaceY <= 8) return surfaceY;

    const minY = 4;
    const maxY = Math.max(minY, Math.min(surfaceY - 2, WORLD_HEIGHT - 4));
    const range = Math.max(1, maxY - minY + 1);
    return minY + Math.floor(hash2(x, z, this.seed + attempt * 277 + 7401) * range);
  }

  canSpawnHostileMobAt(x, y, z, activeCenter = null, mobType = HostileMobType.ZOMBIE) {
    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    if (!this.canSpawnMobsInChunk(cx, cz, {
      requireTerrainRenderable: spawnChunkNeedsRenderableTerrain(cx, cz, activeCenter),
    })) {
      return false;
    }

    if (activeCenter) {
      const dx = x + 0.5 - activeCenter[0];
      const dz = z + 0.5 - activeCenter[2];
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < HOSTILE_MOB_MIN_PLAYER_DISTANCE * HOSTILE_MOB_MIN_PLAYER_DISTANCE) return false;
    }

    if (this.hasHostileMobAtSpawnSpot(x, y, z)) return false;
    if (this.hasHostileMobNearSpawnSpot(x, y, z)) return false;

    const biome = getBiome(this.getBiomeIdAt(x, z));
    if (isHostileSpawnBiomeBlocked(biome.id)) return false;
    const ground = this.getBlock(x, y, z);
    if (ground === BlockId.AIR || !isBlockCollidable(ground)) return false;
    const clearance = Math.max(2, getHostileMobSpawnHeight(mobType));
    for (let dy = 1; dy <= clearance; dy += 1) {
      if (this.getBlock(x, y + dy, z) !== BlockId.AIR) return false;
    }
    return this.getEffectiveHostileSpawnLight(x, y + 1, z) <= HOSTILE_MOB_LIGHT_LIMIT;
  }

  hasHostileMobNearSpawnSpot(x, y, z, radius = HOSTILE_MOB_MIN_SPAWN_SEPARATION) {
    const radiusSq = radius * radius;
    const spawnX = x + 0.5;
    const spawnY = y + 1;
    const spawnZ = z + 0.5;
    const minChunkX = floorDiv(Math.floor(spawnX - radius), CHUNK_SIZE);
    const maxChunkX = floorDiv(Math.floor(spawnX + radius), CHUNK_SIZE);
    const minChunkZ = floorDiv(Math.floor(spawnZ - radius), CHUNK_SIZE);
    const maxChunkZ = floorDiv(Math.floor(spawnZ + radius), CHUNK_SIZE);
    for (let chunkZ = minChunkZ; chunkZ <= maxChunkZ; chunkZ += 1) {
      for (let chunkX = minChunkX; chunkX <= maxChunkX; chunkX += 1) {
        const bucket = this.entitiesByChunk.get(chunkKey(chunkX, chunkZ));
        if (!bucket) continue;
        for (const id of bucket) {
          const entity = this.entities.get(id);
          if (entity?.type !== EntityType.HOSTILE_MOB || entity.alive === false) continue;
          const dy = Math.abs(entity.position[1] - spawnY);
          if (dy > 3) continue;
          const dx = entity.position[0] - spawnX;
          const dz = entity.position[2] - spawnZ;
          if (dx * dx + dz * dz <= radiusSq) return true;
        }
      }
    }
    return false;
  }

  hasHostileMobAtSpawnSpot(x, y, z) {
    const bucket = this.entitiesByChunk.get(chunkKey(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)));
    if (!bucket) return false;
    const spawnY = y + 1;
    for (const id of bucket) {
      const entity = this.entities.get(id);
      if (entity?.type !== EntityType.HOSTILE_MOB || entity.alive === false) continue;
      if (
        Math.floor(entity.position[0]) === x &&
        Math.floor(entity.position[1]) === spawnY &&
        Math.floor(entity.position[2]) === z
      ) {
        return true;
      }
    }
    return false;
  }

  getEffectiveHostileSpawnLight(x, y, z) {
    return this.getMobSpawningLightContext(x, y, z).effectiveLight;
  }

  despawnHostileMobs(activeCenter = null, { enabled = true } = {}) {
    let removed = 0;
    for (const id of [...(this.entityIdsByType.get(EntityType.HOSTILE_MOB) ?? [])]) {
      const entity = this.entities.get(id);
      if (!entity) continue;
      if (!enabled || shouldDespawnHostileMob(entity, activeCenter)) {
        entity.data.dropsEmitted = true;
        this.removeEntity(entity.id);
        removed += 1;
      }
    }
    return removed;
  }

  countEntitiesByType(type) {
    let count = 0;
    const ids = this.entityIdsByType.get(type);
    if (!ids) return 0;

    for (const id of ids) {
      const entity = this.entities.get(id);
      if (entity?.alive !== false) count += 1;
    }
    return count;
  }

  countHostileMobsInChunk(cx, cz) {
    const bucket = this.entitiesByChunk.get(chunkKey(cx, cz));
    if (!bucket) return 0;
    let count = 0;
    for (const id of bucket) {
      const entity = this.entities.get(id);
      if (entity?.type === EntityType.HOSTILE_MOB && entity.alive !== false) count += 1;
    }
    return count;
  }

  countPassiveMobsInChunk(cx, cz) {
    const bucket = this.entitiesByChunk.get(chunkKey(cx, cz));
    if (!bucket) return 0;
    let count = 0;
    for (const id of bucket) {
      const entity = this.entities.get(id);
      if (entity?.type === EntityType.PASSIVE_MOB && entity.alive !== false) count += 1;
    }
    return count;
  }

  getHostileMobStats() {
    return {
      ...this.lastHostileSpawnStats,
      total: this.countEntitiesByType(EntityType.HOSTILE_MOB),
    };
  }

  recordEntityDeathEvent(entity) {
    if (![EntityType.PASSIVE_MOB, EntityType.HOSTILE_MOB].includes(entity?.type)) return false;

    this.entityDeathEvents.push({
      entityId: entity.id,
      entityType: entity.type,
      mobType: entity.data?.mobType ?? null,
      ownerId: entity.data?.lastDamageOwnerId ?? null,
      tick: this.simulationTick,
    });
    return true;
  }

  consumeEntityDeathEvents() {
    if (this.entityDeathEvents.length === 0) return [];

    const events = this.entityDeathEvents;
    this.entityDeathEvents = [];
    return events;
  }

  queueNeighborUpdates(x, y, z) {
    let queued = 0;
    for (let directionIndex = 0; directionIndex < FLUID_DIRECTIONS_WITH_VERTICAL.length; directionIndex += 1) {
      const direction = FLUID_DIRECTIONS_WITH_VERTICAL[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      const blockId = this.getBlock(nx, ny, nz);
      if (blockId === BlockId.AIR) continue;
      if (blockId === BlockId.STONE_BUTTON || blockId === BlockId.STONE_PRESSURE_PLATE) continue;
      if (this.scheduleBlockTick(nx, ny, nz, 1, { blockId, priority: -1 })) queued += 1;
    }
    this.markDirtyAround(x, y, z);
    return queued;
  }

  queueRedstoneUpdates(x, y, z) {
    let queued = 0;
    for (let directionIndex = 0; directionIndex < FLUID_DIRECTIONS_WITH_VERTICAL.length; directionIndex += 1) {
      const direction = FLUID_DIRECTIONS_WITH_VERTICAL[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      const blockId = this.getBlock(nx, ny, nz);
      if (!isRedstoneTickBlock(blockId)) continue;
      if (this.scheduleBlockTick(nx, ny, nz, REDSTONE_UPDATE_TICK_DELAY, {
        blockId,
        priority: -1,
      })) {
        queued += 1;
      }
    }
    this.markDirtyAround(x, y, z);
    return queued;
  }

  dropEntityDeathItems(entity) {
    const drops = getEntityDrops(entity);
    if (drops.length === 0) return false;

    let dropped = false;
    for (const drop of drops) {
      const stack = createItemStack(drop.itemId, drop.count ?? 1);
      if (!stack) continue;
      const itemEntity = this.spawnItemEntity(stack, {
        position: [
          entity.position[0],
          entity.position[1] + 0.35,
          entity.position[2],
        ],
        velocity: [
          (hash2(entity.position[0], entity.position[2], this.seed + drop.itemId) - 0.5) * 1.2,
          1.8,
          (hash2(entity.position[2], entity.position[0], this.seed + drop.itemId * 3) - 0.5) * 1.2,
        ],
        pickupDelayTicks: 10,
      });
      dropped = Boolean(itemEntity) || dropped;
    }
    entity.data.dropsEmitted = true;
    return dropped;
  }

  forEachRenderableEntity(callback, options = {}) {
    if (!options) options = {};
    const {
      activeCenter = null,
      entitySimulationDistance = ENTITY_SIMULATION_DISTANCE,
      terrainRenderChunkKeys = null,
    } = options;
    const activeIds = this.collectActiveEntityIds(activeCenter, entitySimulationDistance);
    let rendered = 0;
    let skippedTerrainNotDrawable = 0;
    let skippedPreloadChunk = 0;
    let skippedRetainedChunk = 0;

    for (const id of activeIds) {
      const entity = this.entities.get(id);
      if (!entity) continue;
      const entityChunk = this.getEntityChunk(entity);
      const activityClass = entityChunkActivityClass(entityChunk);
      if (activityClass === ChunkActivityClass.PRELOAD) {
        skippedPreloadChunk += 1;
        continue;
      }
      if (activityClass === ChunkActivityClass.RETAINED) {
        skippedRetainedChunk += 1;
        continue;
      }
      if (
        terrainRenderChunkKeys &&
        typeof terrainRenderChunkKeys.has === "function" &&
        !terrainRenderChunkKeys.has(this.entityChunkKey(entity))
      ) {
        skippedTerrainNotDrawable += 1;
        continue;
      }
      if (!this.isEntityTerrainRenderable(entity)) {
        skippedTerrainNotDrawable += 1;
        continue;
      }

      const renderState = renderEntity(entity, this.entityRenderContext);
      if (renderState) {
        rendered += 1;
        callback(renderState, entity);
      }
    }

    this.lastEntityRenderStats = {
      rendered,
      skippedTerrainNotDrawable,
      skippedPreloadChunk,
      skippedRetainedChunk,
    };
    options.entitiesSkippedTerrainNotDrawable = skippedTerrainNotDrawable;
    options.entitiesSkippedPreloadChunk = skippedPreloadChunk;
    options.entitiesSkippedRetainedChunk = skippedRetainedChunk;
    options.entitiesRendered = rendered;
  }

  isEntityTerrainRenderable(entity) {
    return entityTerrainRenderable(this, entity);
  }

  isChunkTerrainRenderable(cx, cz) {
    return chunkTerrainRenderable(this.getChunk(cx, cz));
  }

  getEntityChunk(entity) {
    if (!entity?.position) return null;
    const { cx, cz } = chunkCoordsForPosition(entity.position);
    return this.getChunk(cx, cz);
  }

  canSpawnMobsInChunk(cx, cz, {
    activeCenter = null,
    requireTerrainRenderable = spawnChunkNeedsRenderableTerrain(cx, cz, activeCenter),
  } = {}) {
    return chunkReadyForMobSpawning(this.getChunk(cx, cz), { requireTerrainRenderable });
  }

  collectActiveEntityIds(activeCenter, entitySimulationDistance = ENTITY_SIMULATION_DISTANCE) {
    const ids = this.entityTickList;
    ids.length = 0;

    if (!activeCenter) {
      for (const id of this.entities.keys()) {
        ids.push(id);
      }
      return ids;
    }

    const radius = Math.max(0, Math.floor(entitySimulationDistance));
    const { cx: centerX, cz: centerZ } = chunkCoordsForPosition(activeCenter);

    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const bucket = this.entitiesByChunk.get(chunkKey(centerX + dx, centerZ + dz));
        if (!bucket) continue;

        for (const id of bucket) {
          ids.push(id);
        }
      }
    }

    return ids;
  }

  indexEntity(entity) {
    const key = this.entityChunkKey(entity);
    let bucket = this.entitiesByChunk.get(key);
    if (!bucket) {
      bucket = new Set();
      this.entitiesByChunk.set(key, bucket);
    }

    bucket.add(entity.id);
    entity.chunkKey = key;
  }

  indexEntityType(entity) {
    let bucket = this.entityIdsByType.get(entity.type);
    if (!bucket) {
      bucket = new Set();
      this.entityIdsByType.set(entity.type, bucket);
    }
    bucket.add(entity.id);
  }

  unindexEntity(entity) {
    const key = entity.chunkKey || this.entityChunkKey(entity);
    const bucket = this.entitiesByChunk.get(key);
    if (!bucket) return;

    bucket.delete(entity.id);
    if (bucket.size === 0) {
      this.entitiesByChunk.delete(key);
    }
    delete entity.chunkKey;
  }

  unindexEntityType(entity) {
    const bucket = this.entityIdsByType.get(entity.type);
    if (!bucket) return;

    bucket.delete(entity.id);
    if (bucket.size === 0) this.entityIdsByType.delete(entity.type);
  }

  reindexEntity(entity) {
    const nextKey = this.entityChunkKey(entity);
    if (entity.chunkKey === nextKey) return;

    this.unindexEntity(entity);
    let bucket = this.entitiesByChunk.get(nextKey);
    if (!bucket) {
      bucket = new Set();
      this.entitiesByChunk.set(nextKey, bucket);
    }
    bucket.add(entity.id);
    entity.chunkKey = nextKey;
  }

  entityChunkKey(entity) {
    const { cx, cz } = chunkCoordsForPosition(entity.position);
    return chunkKey(cx, cz);
  }

  nextEntityId(type) {
    let id;
    do {
      this.entityIdCounter += 1;
      id = `${type}:${this.entityIdCounter}`;
    } while (this.entities.has(id));
    return id;
  }

  spawnItemEntity(stack, {
    position = [0, 0, 0],
    velocity = [0, 0, 0],
    pickupDelayTicks = 20,
  } = {}) {
    const context = createItemEntityContext(stack, { position, velocity, pickupDelayTicks });
    if (!context.stack) return null;
    return this.createEntity(EntityType.ITEM, context);
  }

  spawnArrowEntity({
    position = [0, 0, 0],
    velocity = [0, 0, 0],
    damage = 2,
    ownerId = null,
    pickupDelayTicks = 10,
    pickupAllowed = true,
  } = {}) {
    return this.createEntity(EntityType.ARROW, {
      position,
      velocity,
      damage,
      ownerId,
      pickupDelayTicks,
      pickupAllowed,
    });
  }

  spawnChargedArrow({
    origin = [0, 0, 0],
    direction = [0, 0, 1],
    shooterVelocity = [0, 0, 0],
    chargeTicks = 0,
    ownerId = null,
    pickupAllowed = true,
  } = {}) {
    const profile = bowChargeProfile(chargeTicks);
    const look = normalizeDirectionVector(direction);
    if (!profile || !look) return null;

    return this.spawnArrowEntity({
      position: [
        (Number(origin[0]) || 0) + look[0] * 0.4,
        (Number(origin[1]) || 0) + look[1] * 0.4,
        (Number(origin[2]) || 0) + look[2] * 0.4,
      ],
      velocity: [
        look[0] * profile.speed + (Number(shooterVelocity?.[0]) || 0) * 0.2,
        look[1] * profile.speed + (Number(shooterVelocity?.[1]) || 0) * 0.2,
        look[2] * profile.speed + (Number(shooterVelocity?.[2]) || 0) * 0.2,
      ],
      damage: profile.damage,
      ownerId,
      pickupDelayTicks: 10,
      pickupAllowed,
    });
  }

  spawnEnderPearl({
    origin = [0, 0, 0],
    direction = [0, 0, 1],
    shooterVelocity = [0, 0, 0],
    ownerId = "player",
  } = {}) {
    const look = normalizeDirectionVector(direction);
    if (!look) return null;

    const speed = 18;
    return this.createEntity(EntityType.ENDER_PEARL, {
      position: [
        (Number(origin[0]) || 0) + look[0] * 0.35,
        (Number(origin[1]) || 0) + look[1] * 0.35,
        (Number(origin[2]) || 0) + look[2] * 0.35,
      ],
      velocity: [
        look[0] * speed + (Number(shooterVelocity?.[0]) || 0) * 0.2,
        look[1] * speed + (Number(shooterVelocity?.[1]) || 0) * 0.2,
        look[2] * speed + (Number(shooterVelocity?.[2]) || 0) * 0.2,
      ],
      ownerId,
    });
  }

  spawnFishingBobber({
    position = [0, 0, 0],
    velocity = [0, 0, 0],
    ownerId = "player",
    lure = 0,
    luck = 0,
    waitTicks = undefined,
  } = {}) {
    this.removeFishingBobberForOwner(ownerId);
    return this.createEntity(EntityType.FISHING_BOBBER, {
      position,
      velocity,
      ownerId,
      lure,
      luck,
      waitTicks,
    });
  }

  getFishingBobberForOwner(ownerId = "player") {
    const ids = this.entityIdsByType.get(EntityType.FISHING_BOBBER);
    if (!ids) return null;

    for (const id of ids) {
      const entity = this.entities.get(id);
      if (entity?.alive !== false && entity.data?.ownerId === ownerId) return entity;
    }
    return null;
  }

  removeFishingBobberForOwner(ownerId = "player") {
    const ids = this.entityIdsByType.get(EntityType.FISHING_BOBBER);
    if (!ids) return null;

    let firstRemoved = null;
    for (const id of [...ids]) {
      const entity = this.entities.get(id);
      if (entity?.data?.ownerId !== ownerId) continue;
      const removed = this.removeEntity(id);
      if (!firstRemoved) firstRemoved = removed;
    }
    return firstRemoved;
  }

  reelFishingBobber(ownerId = "player", {
    playerPosition = null,
  } = {}) {
    const bobber = this.getFishingBobberForOwner(ownerId);
    if (!bobber) return null;

    let loot = null;
    let itemEntity = null;
    if (bobber.data?.catchReady) {
      loot = rollFishingLoot({
        seed: this.seed,
        x: bobber.position[0],
        z: bobber.position[2],
        ageTicks: bobber.data.ageTicks ?? 0,
        luck: bobber.data.luck ?? 0,
      });
      if (loot?.stack) {
        itemEntity = this.spawnItemEntity(loot.stack, {
          position: [
            bobber.position[0],
            bobber.position[1] + 0.1,
            bobber.position[2],
          ],
          velocity: fishingReelVelocity(bobber.position, playerPosition),
          pickupDelayTicks: 10,
        });
      }
    }

    this.removeFishingBobberForOwner(ownerId);
    return {
      caught: Boolean(loot?.stack),
      class: loot?.class ?? null,
      stack: loot?.stack ?? null,
      itemEntity,
    };
  }

  syncEntityCounterFromId(id) {
    const suffixStart = id.lastIndexOf(":") + 1;
    const suffix = Number(id.slice(suffixStart));
    if (Number.isInteger(suffix) && suffix > this.entityIdCounter) {
      this.entityIdCounter = suffix;
    }
  }

  serializeEntities() {
    return [...this.entities.values()].map((entity) => saveEntity(entity));
  }

  getEntityStats() {
    return {
      ...this.lastEntityStats,
      total: this.entities.size,
      inactive: Math.max(0, this.entities.size - this.lastEntityStats.active),
      chunkCells: this.entitiesByChunk.size,
      rendered: this.lastEntityRenderStats.rendered,
      skippedTerrainNotDrawable: this.lastEntityRenderStats.skippedTerrainNotDrawable,
      skippedPreloadChunk: this.lastEntityRenderStats.skippedPreloadChunk,
      skippedRetainedChunk: this.lastEntityRenderStats.skippedRetainedChunk,
      ...this.getDroppedItemGcEntityStats(),
      chunkUnloadRemoved: this.lastUnloadStats.entitiesRemoved ?? 0,
      chunkUnloadHardRemoved: this.lastUnloadStats.entitiesRemovedHardUnload ?? 0,
      chunkUnloadRetainedRemoved: this.lastUnloadStats.entitiesRemovedRetainedEviction ?? 0,
    };
  }

  getSimulationStats() {
    return {
      ...this.lastSimulationStats,
      skippedRetainedChunks: this.lastSimulationStats.skippedRetainedChunks ?? 0,
      retainedTickedChunks: this.lastSimulationStats.retainedTickedChunks ?? 0,
    };
  }

  markDirtyAround(x, y, z) {
    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const lx = localCoord(x);
    const lz = localCoord(z);
    const affected = [[cx, cz]];

    if (lx === 0) affected.push([cx - 1, cz]);
    if (lx === CHUNK_SIZE - 1) affected.push([cx + 1, cz]);
    if (lz === 0) affected.push([cx, cz - 1]);
    if (lz === CHUNK_SIZE - 1) affected.push([cx, cz + 1]);

    for (const [ax, az] of affected) {
      const chunk = this.getChunk(ax, az);
      if (!chunk) continue;
      let reason = SectionDirtyReason.BLOCK_EDIT;
      if (ax < cx) reason = SectionDirtyReason.NEIGHBOR_X;
      if (ax > cx) reason = SectionDirtyReason.NEIGHBOR_X;
      if (az < cz) reason = SectionDirtyReason.NEIGHBOR_Z;
      if (az > cz) reason = SectionDirtyReason.NEIGHBOR_Z;
      chunk.markSectionDirtyAt(y, SectionDirtyFlag.RENDER, reason);
      const sectionLocalY = y % CHUNK_SECTION_SIZE;
      if (sectionLocalY === 0) chunk.markSectionDirtyAt(y - 1, SectionDirtyFlag.RENDER, SectionDirtyReason.NEIGHBOR_Y);
      if (sectionLocalY === CHUNK_SECTION_SIZE - 1) {
        chunk.markSectionDirtyAt(y + 1, SectionDirtyFlag.RENDER, SectionDirtyReason.NEIGHBOR_Y);
      }
    }
  }

  markChunkBoundaryNeighborsDirty(cx, cz) {
    const neighbors = [
      [cx - 1, cz],
      [cx + 1, cz],
      [cx, cz - 1],
      [cx, cz + 1],
    ];

    for (const [nx, nz] of neighbors) {
      const neighbor = this.getChunk(nx, nz);
      if (!neighbor || neighbor.lifecycleState === ChunkLifecycleState.UNLOADING) continue;

      neighbor.forEachAllocatedSection((section, sy) => {
        if (section.nonAirCount === 0) return;
        neighbor.markSectionDirty(sy, SectionDirtyFlag.RENDER, SectionDirtyReason.LOAD);
      });
    }
  }

  markLightDirtyAround(x, y, z) {
    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const minCx = floorDiv(x - LIGHT_PROPAGATION_RADIUS, CHUNK_SIZE);
    const maxCx = floorDiv(x + LIGHT_PROPAGATION_RADIUS, CHUNK_SIZE);
    const minCz = floorDiv(z - LIGHT_PROPAGATION_RADIUS, CHUNK_SIZE);
    const maxCz = floorDiv(z + LIGHT_PROPAGATION_RADIUS, CHUNK_SIZE);
    const minSy = Math.max(0, sectionIndexForY(Math.max(0, y - LIGHT_PROPAGATION_RADIUS)));
    const maxSy = Math.min(CHUNK_SECTION_COUNT - 1, sectionIndexForY(Math.min(WORLD_HEIGHT - 1, y + LIGHT_PROPAGATION_RADIUS)));

    for (let chunkZ = minCz; chunkZ <= maxCz; chunkZ += 1) {
      for (let chunkX = minCx; chunkX <= maxCx; chunkX += 1) {
        for (let sectionY = minSy; sectionY <= maxSy; sectionY += 1) {
          this.enqueueLightSection(chunkX, chunkZ, sectionY);
        }
      }
    }

    this.enqueueLightSection(cx, cz, sectionIndexForY(y));
  }

  queueLightForChunk(chunk, { lane = chunk?.workLane ?? CHUNK_WORK_LANE_REQUIRED_VISIBLE } = {}) {
    let queued = 0;
    const normalizedLane = normalizeChunkWorkLane(lane);
    if (chunk) chunk.workLane = promoteChunkWorkLane(chunk.workLane, normalizedLane);
    chunk.forEachAllocatedSection((_section, sy) => {
      if (this.enqueueLightSection(chunk.cx, chunk.cz, sy, { workLane: normalizedLane })) queued += 1;
    });
    if (queued === 0 && !chunk.lightDirty && isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED)) {
      chunk.setLifecycleState(ChunkLifecycleState.LIT);
    }
    return queued;
  }

  enqueueLightSection(cx, cz, sy, {
    lane = this.activeLightQueueLane,
    workLane = this.activeChunkWorkLane,
  } = {}) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;

    const chunk = this.getChunk(cx, cz);
    if (!chunk) return false;

    const section = chunk.getSection(sy);
    if (!section) return false;
    const key = lightQueueKey(cx, cz, sy);
    const normalizedLane = normalizeLightQueueLane(lane);
    const normalizedWorkLane = normalizeChunkWorkLane(workLane ?? chunk.workLane);
    chunk.workLane = promoteChunkWorkLane(chunk.workLane, normalizedWorkLane);
    const queuedSections = normalizedLane === LIGHT_QUEUE_INTERACTIVE
      ? this.queuedInteractiveLightSections
      : this.queuedLightSections;
    if (queuedSections.has(key)) {
      this.promoteQueuedLightSectionWorkLane(key, normalizedWorkLane);
      return false;
    }

    const sectionDirtyChanged = section.markDirty(SectionDirtyFlag.LIGHT, SectionDirtyReason.LIGHT);
    chunk.markDirty(SectionDirtyFlag.LIGHT, { bumpRenderVersion: sectionDirtyChanged });
    queuedSections.add(key);
    if (normalizedLane === LIGHT_QUEUE_INTERACTIVE) {
      enqueueLightQueueEntry(
        this,
        "interactiveLightUpdateQueue",
        "interactiveLightUpdateQueueRead",
        { cx, cz, sy, workLane: normalizedWorkLane },
      );
    } else {
      enqueueLightQueueEntry(
        this,
        "lightUpdateQueue",
        "lightUpdateQueueRead",
        { cx, cz, sy, workLane: normalizedWorkLane },
      );
    }
    return true;
  }

  promoteQueuedLightSectionWorkLane(key, lane = CHUNK_WORK_LANE_REQUIRED_VISIBLE) {
    const normalizedLane = normalizeChunkWorkLane(lane);
    for (const [queue, readIndex] of [
      [this.lightUpdateQueue, this.lightUpdateQueueRead || 0],
      [this.interactiveLightUpdateQueue, this.interactiveLightUpdateQueueRead || 0],
    ]) {
      for (let index = readIndex; index < queue.length; index += 1) {
        const entry = queue[index];
        if (lightQueueKey(entry.cx, entry.cz, entry.sy) !== key) continue;
        const previousLane = entry.workLane;
        entry.workLane = promoteChunkWorkLane(entry.workLane, normalizedLane);
        if (entry.workLane !== previousLane) {
          moveQueueEntryToWorkLanePosition(queue, index, readIndex);
        }
        return true;
      }
    }
    return false;
  }

  promoteQueuedLightWorkForChunk(cx, cz, lane = CHUNK_WORK_LANE_REQUIRED_VISIBLE) {
    const normalizedLane = normalizeChunkWorkLane(lane);
    let promoted = 0;
    for (const [queue, readIndex] of [
      [this.lightUpdateQueue, this.lightUpdateQueueRead || 0],
      [this.interactiveLightUpdateQueue, this.interactiveLightUpdateQueueRead || 0],
      [this.skyLightColumnQueue, this.skyLightColumnQueueRead || 0],
      [this.interactiveSkyLightColumnQueue, this.interactiveSkyLightColumnQueueRead || 0],
      [this.blockLightIncreaseQueue, this.blockLightIncreaseQueueRead || 0],
      [this.interactiveBlockLightIncreaseQueue, this.interactiveBlockLightIncreaseQueueRead || 0],
      [this.blockLightRemovalQueue, this.blockLightRemovalQueueRead || 0],
      [this.interactiveBlockLightRemovalQueue, this.interactiveBlockLightRemovalQueueRead || 0],
      [this.skyLightIncreaseQueue, this.skyLightIncreaseQueueRead || 0],
      [this.interactiveSkyLightIncreaseQueue, this.interactiveSkyLightIncreaseQueueRead || 0],
      [this.skyLightRemovalQueue, this.skyLightRemovalQueueRead || 0],
      [this.interactiveSkyLightRemovalQueue, this.interactiveSkyLightRemovalQueueRead || 0],
      [this.lightBoundaryQueue, this.lightBoundaryQueueRead || 0],
      [this.interactiveLightBoundaryQueue, this.interactiveLightBoundaryQueueRead || 0],
      [this.deferredLightBoundaryQueue, this.deferredLightBoundaryQueueRead || 0],
    ]) {
      for (let index = readIndex; index < queue.length; index += 1) {
        const entry = queue[index];
        const sourceCx = Number.isFinite(entry.cx) ? entry.cx : floorDiv(entry.x ?? entry.nx, CHUNK_SIZE);
        const sourceCz = Number.isFinite(entry.cz) ? entry.cz : floorDiv(entry.z ?? entry.nz, CHUNK_SIZE);
        const targetCx = Number.isFinite(entry.nx) ? floorDiv(entry.nx, CHUNK_SIZE) : sourceCx;
        const targetCz = Number.isFinite(entry.nz) ? floorDiv(entry.nz, CHUNK_SIZE) : sourceCz;
        if ((sourceCx !== cx || sourceCz !== cz) && (targetCx !== cx || targetCz !== cz)) continue;
        const previousLane = entry.workLane;
        entry.workLane = promoteChunkWorkLane(entry.workLane, normalizedLane);
        if (entry.workLane !== previousLane) {
          promoted += 1;
          moveQueueEntryToWorkLanePosition(queue, index, readIndex);
        }
      }
    }
    return promoted;
  }

  queueLocalLightUpdate(x, y, z, previousState, nextState, {
    previousSkyLight = this.getSkyLight(x, y, z),
    previousBlockLight = this.getBlockLight(x, y, z),
    lane = this.activeLightQueueLane,
    workLane = this.activeChunkWorkLane,
  } = {}) {
    const previousLane = this.activeLightQueueLane;
    const previousWorkLane = this.activeChunkWorkLane;
    this.activeLightQueueLane = normalizeLightQueueLane(lane);
    this.activeChunkWorkLane = normalizeChunkWorkLane(workLane);
    const previousTransparent = isLightTransparentBlock(previousState.id);
    const nextTransparent = isLightTransparentBlock(nextState.id);
    const previousEmission = BLOCK_LIGHT_EMISSION[previousState.id] ?? 0;
    const nextEmission = BLOCK_LIGHT_EMISSION[nextState.id] ?? 0;

    try {
      if (
        previousEmission !== nextEmission ||
        previousTransparent !== nextTransparent ||
        previousBlockLight > 0
      ) {
        const nextBlockLight = nextEmission;
        if (previousBlockLight > nextBlockLight || !nextTransparent) {
          if (previousBlockLight > 0) {
            this.setLoadedBlockLight(x, y, z, nextTransparent ? nextBlockLight : 0);
            this.enqueueBlockLightRemoval(x, y, z, previousBlockLight);
          }
        }

        if (nextBlockLight > 0) {
          this.setLoadedBlockLight(x, y, z, nextBlockLight);
          this.enqueueBlockLightIncrease(x, y, z);
        }

        if (nextTransparent) {
          this.enqueueNeighborBlockLightIncreases(x, y, z);
        }
      }

      const skyTransparencyChanged = previousTransparent !== nextTransparent;
      const skyColumnOpen = skyTransparencyChanged
        ? this.skyLightColumnOpenToSkyAt(x, z, y)
        : false;
      if (skyTransparencyChanged && (previousSkyLight > 0 || skyColumnOpen)) {
        this.enqueueSkyLightColumn(x, z, y);
      }
      if (skyTransparencyChanged || previousSkyLight > 0) {
        if (nextTransparent) {
          this.enqueueNeighborSkyLightIncreases(x, y, z);
        }
      }
    } finally {
      this.activeLightQueueLane = previousLane;
      this.activeChunkWorkLane = previousWorkLane;
    }
  }

  enqueueNeighborBlockLightIncreases(x, y, z) {
    for (let directionIndex = 0; directionIndex < LIGHT_DIRECTIONS.length; directionIndex += 1) {
      const direction = LIGHT_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT) continue;
      if (this.getBlockLight(nx, ny, nz) <= 1) continue;
      this.enqueueBlockLightIncrease(nx, ny, nz);
    }
  }

  enqueueNeighborSkyLightIncreases(x, y, z) {
    for (let directionIndex = 0; directionIndex < LIGHT_DIRECTIONS.length; directionIndex += 1) {
      const direction = LIGHT_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT) continue;
      if (this.getSkyLight(nx, ny, nz) <= 1) continue;
      this.enqueueSkyLightIncrease(nx, ny, nz);
    }
  }

  enqueueBlockLightIncrease(x, y, z, {
    lane = this.activeLightQueueLane,
    workLane = this.activeChunkWorkLane,
  } = {}) {
    if (!this.isLoadedColumn(x, z) || y < 0 || y >= WORLD_HEIGHT) return false;
    this.markPendingLightAt(x, y, z);
    const entry = { x, y, z, workLane: normalizeChunkWorkLane(workLane) };
    if (normalizeLightQueueLane(lane) === LIGHT_QUEUE_INTERACTIVE) {
      enqueueLightQueueEntry(
        this,
        "interactiveBlockLightIncreaseQueue",
        "interactiveBlockLightIncreaseQueueRead",
        entry,
      );
    } else {
      enqueueLightQueueEntry(this, "blockLightIncreaseQueue", "blockLightIncreaseQueueRead", entry);
    }
    return true;
  }

  enqueueBlockLightRemoval(x, y, z, level, {
    lane = this.activeLightQueueLane,
    workLane = this.activeChunkWorkLane,
  } = {}) {
    if (!this.isLoadedColumn(x, z) || y < 0 || y >= WORLD_HEIGHT || level <= 0) return false;
    this.markPendingLightAt(x, y, z);
    const entry = { x, y, z, level, workLane: normalizeChunkWorkLane(workLane) };
    if (normalizeLightQueueLane(lane) === LIGHT_QUEUE_INTERACTIVE) {
      enqueueLightQueueEntry(
        this,
        "interactiveBlockLightRemovalQueue",
        "interactiveBlockLightRemovalQueueRead",
        entry,
      );
    } else {
      enqueueLightQueueEntry(this, "blockLightRemovalQueue", "blockLightRemovalQueueRead", entry);
    }
    return true;
  }

  enqueueSkyLightIncrease(x, y, z, {
    lane = this.activeLightQueueLane,
    workLane = this.activeChunkWorkLane,
  } = {}) {
    if (!this.isLoadedColumn(x, z) || y < 0 || y >= WORLD_HEIGHT) return false;
    this.markPendingLightAt(x, y, z);
    const entry = { x, y, z, workLane: normalizeChunkWorkLane(workLane) };
    if (normalizeLightQueueLane(lane) === LIGHT_QUEUE_INTERACTIVE) {
      enqueueLightQueueEntry(
        this,
        "interactiveSkyLightIncreaseQueue",
        "interactiveSkyLightIncreaseQueueRead",
        entry,
      );
    } else {
      enqueueLightQueueEntry(this, "skyLightIncreaseQueue", "skyLightIncreaseQueueRead", entry);
    }
    return true;
  }

  enqueueSkyLightRemoval(x, y, z, level, {
    lane = this.activeLightQueueLane,
    workLane = this.activeChunkWorkLane,
  } = {}) {
    if (!this.isLoadedColumn(x, z) || y < 0 || y >= WORLD_HEIGHT || level <= 0) return false;
    this.markPendingLightAt(x, y, z);
    const entry = { x, y, z, level, workLane: normalizeChunkWorkLane(workLane) };
    if (normalizeLightQueueLane(lane) === LIGHT_QUEUE_INTERACTIVE) {
      enqueueLightQueueEntry(
        this,
        "interactiveSkyLightRemovalQueue",
        "interactiveSkyLightRemovalQueueRead",
        entry,
      );
    } else {
      enqueueLightQueueEntry(this, "skyLightRemovalQueue", "skyLightRemovalQueueRead", entry);
    }
    return true;
  }

  skyLightColumnStartY(x, z, changedY = null, fullColumn = false) {
    if (fullColumn) return WORLD_HEIGHT - 1;
    if (Number.isInteger(changedY)) {
      return clamp(changedY, 0, WORLD_HEIGHT - 1);
    }
    return WORLD_HEIGHT - 1;
  }

  skyLightColumnOpenToSkyAt(x, z, y, fullColumn = false) {
    if (fullColumn || y >= WORLD_HEIGHT - 1) return true;
    return this.isOpenToSky(x, y + 1, z);
  }

  skyLightColumnMinY(startY, openToSky, fullColumn = false) {
    if (fullColumn || openToSky) return 0;
    return Math.max(0, startY - LIGHT_PROPAGATION_RADIUS);
  }

  findQueuedSkyLightColumnEntryIndex(queue, readIndex, key) {
    const start = Math.max(0, readIndex || 0);
    for (let index = start; index < queue.length; index += 1) {
      const entry = queue[index];
      const entryKey = entry.key ?? columnKey(entry.x, entry.z);
      if (entryKey === key) return index;
    }
    return -1;
  }

  findQueuedSkyLightColumnEntry(queue, readIndex, key) {
    const index = this.findQueuedSkyLightColumnEntryIndex(queue, readIndex, key);
    return index >= 0 ? queue[index] : null;
  }

  updateQueuedSkyLightColumnEntry(queue, readIndex, key, startY, openToSky, minY, workLane = null) {
    const index = this.findQueuedSkyLightColumnEntryIndex(queue, readIndex, key);
    const entry = index >= 0 ? queue[index] : null;
    if (!entry) return false;
    if (startY > entry.y) {
      entry.y = startY;
      entry.openToSky = openToSky;
    } else if (startY === entry.y) {
      entry.openToSky = openToSky;
    }
    entry.minY = Math.min(entry.minY ?? 0, minY);
    entry.key = key;
    if (workLane != null) {
      const previousLane = entry.workLane;
      entry.workLane = promoteChunkWorkLane(entry.workLane, workLane);
      if (entry.workLane !== previousLane) {
        moveQueueEntryToWorkLanePosition(queue, index, readIndex || 0);
      }
    }
    return true;
  }

  removeQueuedSkyLightColumnEntry(queueName, readName, queuedColumns, key) {
    let removed = false;
    filterQueue(this, queueName, readName, (entry) => {
      const entryKey = entry.key ?? columnKey(entry.x, entry.z);
      const keep = entryKey !== key;
      if (!keep) removed = true;
      return keep;
    });
    if (removed || queuedColumns.has(key)) queuedColumns.delete(key);
    return removed;
  }

  enqueueSkyLightColumn(x, z, changedY = null, {
    lane = this.activeLightQueueLane,
    fullColumn = false,
    workLane = this.activeChunkWorkLane,
  } = {}) {
    if (!this.isLoadedColumn(x, z)) return false;
    const key = columnKey(x, z);
    const normalizedLane = normalizeLightQueueLane(lane);
    const normalizedWorkLane = normalizeChunkWorkLane(workLane);
    const startY = this.skyLightColumnStartY(x, z, changedY, fullColumn);
    const openToSky = this.skyLightColumnOpenToSkyAt(x, z, startY, fullColumn);
    const minY = this.skyLightColumnMinY(startY, openToSky, fullColumn);
    this.markPendingLightAt(x, startY, z);

    if (normalizedLane === LIGHT_QUEUE_INTERACTIVE) {
      if (this.queuedInteractiveSkyLightColumns.has(key)) {
        this.updateQueuedSkyLightColumnEntry(
          this.interactiveSkyLightColumnQueue,
          this.interactiveSkyLightColumnQueueRead,
          key,
          startY,
          openToSky,
          minY,
          normalizedWorkLane,
        );
        return false;
      }

      if (this.queuedSkyLightColumns.has(key)) {
        const backgroundEntry = this.findQueuedSkyLightColumnEntry(
          this.skyLightColumnQueue,
          this.skyLightColumnQueueRead,
          key,
        );
        if (backgroundEntry) {
          const promotedY = Math.max(backgroundEntry.y, startY);
          const promotedOpenToSky = backgroundEntry.y >= startY
            ? backgroundEntry.openToSky
            : openToSky;
          this.removeQueuedSkyLightColumnEntry("skyLightColumnQueue", "skyLightColumnQueueRead", this.queuedSkyLightColumns, key);
          this.queuedInteractiveSkyLightColumns.add(key);
          enqueueLightQueueEntry(
            this,
            "interactiveSkyLightColumnQueue",
            "interactiveSkyLightColumnQueueRead",
            {
              key,
              x,
              z,
              y: promotedY,
              openToSky: promotedOpenToSky,
              minY: Math.min(backgroundEntry.minY ?? 0, minY),
              workLane: promoteChunkWorkLane(backgroundEntry.workLane, normalizedWorkLane),
            },
          );
          return true;
        }
        this.removeQueuedSkyLightColumnEntry("skyLightColumnQueue", "skyLightColumnQueueRead", this.queuedSkyLightColumns, key);
      }
    } else {
      if (this.queuedInteractiveSkyLightColumns.has(key)) {
        this.updateQueuedSkyLightColumnEntry(
          this.interactiveSkyLightColumnQueue,
          this.interactiveSkyLightColumnQueueRead,
          key,
          startY,
          openToSky,
          minY,
          normalizedWorkLane,
        );
        return false;
      }

      if (this.queuedSkyLightColumns.has(key)) {
        this.updateQueuedSkyLightColumnEntry(
          this.skyLightColumnQueue,
          this.skyLightColumnQueueRead,
          key,
          startY,
          openToSky,
          minY,
          normalizedWorkLane,
        );
        return false;
      }
    }

    const entry = { key, x, z, y: startY, openToSky, minY, workLane: normalizedWorkLane };
    if (normalizedLane === LIGHT_QUEUE_INTERACTIVE) {
      this.queuedInteractiveSkyLightColumns.add(key);
      enqueueLightQueueEntry(
        this,
        "interactiveSkyLightColumnQueue",
        "interactiveSkyLightColumnQueueRead",
        entry,
      );
    } else {
      this.queuedSkyLightColumns.add(key);
      enqueueLightQueueEntry(this, "skyLightColumnQueue", "skyLightColumnQueueRead", entry);
    }
    return true;
  }

  enqueueLightBoundary(type, mode, x, y, z, nx, ny, nz, level, {
    lane = this.activeLightQueueLane,
    workLane = this.activeChunkWorkLane,
  } = {}) {
    if (ny < 0 || ny >= WORLD_HEIGHT || level <= 0) return false;
    if (!isLightBoundaryCrossing(x, y, z, nx, ny, nz)) return false;
    if (this.hasLoadedLightSection(nx, ny, nz)) return false;

    const key = boundaryLightQueueKey(type, mode, x, y, z, nx, ny, nz);
    if (this.queuedLightBoundaries.has(key)) return false;

    this.queuedLightBoundaries.add(key);
    enqueueLightQueueEntry(this, "deferredLightBoundaryQueue", "deferredLightBoundaryQueueRead", {
      key,
      type,
      mode,
      x,
      y,
      z,
      nx,
      ny,
      nz,
      level,
      lane: normalizeLightQueueLane(lane),
      workLane: normalizeChunkWorkLane(workLane),
    });
    return true;
  }

  wakeDeferredLightBoundariesForChunk(cx, cz) {
    return this.wakeDeferredLightBoundaries((entry) => (
      floorDiv(entry.nx, CHUNK_SIZE) === cx &&
      floorDiv(entry.nz, CHUNK_SIZE) === cz
    ));
  }

  wakeDeferredLightBoundariesForSection(cx, cz, sy) {
    return this.wakeDeferredLightBoundaries((entry) => (
      floorDiv(entry.nx, CHUNK_SIZE) === cx &&
      floorDiv(entry.nz, CHUNK_SIZE) === cz &&
      sectionIndexForY(entry.ny) === sy
    ));
  }

  wakeDeferredLightBoundaries(matchesTarget) {
    compactQueue(this, "deferredLightBoundaryQueue", "deferredLightBoundaryQueueRead", true);
    const queue = this.deferredLightBoundaryQueue;
    let writeIndex = 0;
    let moved = 0;

    for (let index = 0; index < queue.length; index += 1) {
      const entry = queue[index];
      if (!this.isLoadedColumn(entry.x, entry.z)) {
        this.discardLightBoundaryEntry(entry);
        continue;
      }

      if (matchesTarget(entry) && this.hasLoadedLightSection(entry.nx, entry.ny, entry.nz)) {
        this.markPendingLightAt(entry.nx, entry.ny, entry.nz);
        if (normalizeLightQueueLane(entry.lane) === LIGHT_QUEUE_INTERACTIVE) {
          enqueueLightQueueEntry(
            this,
            "interactiveLightBoundaryQueue",
            "interactiveLightBoundaryQueueRead",
            entry,
          );
        } else {
          enqueueLightQueueEntry(this, "lightBoundaryQueue", "lightBoundaryQueueRead", entry);
        }
        moved += 1;
        continue;
      }

      queue[writeIndex] = entry;
      writeIndex += 1;
    }

    queue.length = writeIndex;
    this.deferredLightBoundaryQueueRead = 0;
    return moved;
  }

  hasLoadedLightSection(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const chunk = this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    return Boolean(chunk?.getSection(sectionIndexForY(y)));
  }

  markPendingLightAt(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const cx = floorDiv(x, CHUNK_SIZE);
    const cz = floorDiv(z, CHUNK_SIZE);
    const sy = sectionIndexForY(y);
    const chunk = this.getChunk(cx, cz);
    const section = chunk?.getSection(sy);
    if (!chunk || !section) return false;

    const key = lightQueueKey(cx, cz, sy);
    if (this.pendingLightSections.has(key)) return false;
    // Pending propagation is queue pressure, not a hard LIGHT-dirty render gate.
    // Actual light writes mark render/save dirtiness when they land.
    this.pendingLightSections.add(key);
    return true;
  }

  dequeueLightUpdate(
    priorityCenter = null,
    priorityDirection = null,
    lane = LIGHT_QUEUE_BACKGROUND,
    priorityContext = null,
  ) {
    const normalizedLane = normalizeLightQueueLane(lane);
    const queueName = normalizedLane === LIGHT_QUEUE_INTERACTIVE
      ? "interactiveLightUpdateQueue"
      : "lightUpdateQueue";
    const readName = normalizedLane === LIGHT_QUEUE_INTERACTIVE
      ? "interactiveLightUpdateQueueRead"
      : "lightUpdateQueueRead";
    const queuedSections = normalizedLane === LIGHT_QUEUE_INTERACTIVE
      ? this.queuedInteractiveLightSections
      : this.queuedLightSections;

    if (priorityCenter) {
      compactQueue(this, queueName, readName);
      const queue = this[queueName];
      const readIndex = this[readName] || 0;
      if (readIndex >= queue.length) {
        queue.length = 0;
        this[readName] = 0;
        return null;
      }

      const end = Math.min(queue.length, readIndex + LIGHT_PRIORITY_SCAN_LIMIT);
      let bestIndex = readIndex;
      for (let index = readIndex + 1; index < end; index += 1) {
        const candidate = queue[index];
        const best = queue[bestIndex];
        const candidateLanePriority = chunkWorkLanePriority(candidate.workLane);
        const bestLanePriority = chunkWorkLanePriority(best.workLane);
        if (
          candidateLanePriority > bestLanePriority ||
          (
            candidateLanePriority === bestLanePriority &&
            chunkPriority(
              candidate.cx - priorityCenter.cx,
              candidate.cz - priorityCenter.cz,
              priorityDirection,
              priorityContext,
            ) <
            chunkPriority(
              best.cx - priorityCenter.cx,
              best.cz - priorityCenter.cz,
              priorityDirection,
              priorityContext,
            )
          )
        ) {
          bestIndex = index;
        }
      }

      if (bestIndex !== readIndex) {
        const entry = queue[readIndex];
        queue[readIndex] = queue[bestIndex];
        queue[bestIndex] = entry;
      }
    }

    const update = dequeueQueue(this, queueName, readName);
    if (update) {
      queuedSections.delete(lightQueueKey(update.cx, update.cz, update.sy));
    }

    return update;
  }

  activeLightSectionQueueLength(lane = LIGHT_QUEUE_BACKGROUND) {
    return normalizeLightQueueLane(lane) === LIGHT_QUEUE_INTERACTIVE
      ? activeQueueLength(this.interactiveLightUpdateQueue, this.interactiveLightUpdateQueueRead)
      : activeQueueLength(this.lightUpdateQueue, this.lightUpdateQueueRead);
  }

  processLightSectionQueueNode(
    lane,
    priorityCenter = null,
    priorityDirection = null,
    priorityContext = null,
    { allowPreloadWork = true } = {},
  ) {
    const update = this.dequeueLightUpdate(priorityCenter, priorityDirection, lane, priorityContext);
    if (!update) return null;

    const chunk = this.getChunk(update.cx, update.cz);
    const section = chunk?.getSection(update.sy);
    const requestedWorkLane = normalizeChunkWorkLane(update.workLane ?? chunk?.workLane);
    const workLane = chunkEffectiveLightWorkLane(chunk, requestedWorkLane);
    this.lastProcessedLightWorkLane = workLane;
    this.lastProcessedLightWorkCategory = chunkLightWorkCategory(chunk, workLane);
    if (!chunk || !section) {
      if (chunk && !chunk.hasDirtySections(SectionDirtyFlag.LIGHT)) {
        chunk.clearDirty(SectionDirtyFlag.LIGHT);
      }
      this.lastProcessedLightWorkCategory = LIGHT_WORK_CATEGORY_INACTIVE;
      return LIGHT_WORK_SKIPPED_INACTIVE;
    }

    if (workLane === CHUNK_WORK_LANE_PRELOAD && !allowPreloadWork) {
      const normalizedLane = normalizeLightQueueLane(lane);
      const queueName = normalizedLane === LIGHT_QUEUE_INTERACTIVE
        ? "interactiveLightUpdateQueue"
        : "lightUpdateQueue";
      const readName = normalizedLane === LIGHT_QUEUE_INTERACTIVE
        ? "interactiveLightUpdateQueueRead"
        : "lightUpdateQueueRead";
      const queuedSections = normalizedLane === LIGHT_QUEUE_INTERACTIVE
        ? this.queuedInteractiveLightSections
        : this.queuedLightSections;
      update.workLane = CHUNK_WORK_LANE_PRELOAD;
      queuedSections.add(lightQueueKey(update.cx, update.cz, update.sy));
      enqueueLightQueueEntry(this, queueName, readName, update);
      return LIGHT_WORK_BLOCKED_PRELOAD;
    }

    const skipReason = chunkLightingSkipReason(chunk);
    if (skipReason) {
      if (skipReason === LIGHT_WORK_SKIPPED_RETAINED) {
        section.clearDirty(SectionDirtyFlag.LIGHT);
        if (!chunk.hasDirtySections(SectionDirtyFlag.LIGHT)) {
          chunk.clearDirty(SectionDirtyFlag.LIGHT);
        }
      }
      return skipReason;
    }

    const previousLane = this.activeLightQueueLane;
    const previousWorkLane = this.activeChunkWorkLane;
    this.activeLightQueueLane = normalizeLightQueueLane(lane);
    this.activeChunkWorkLane = workLane;
    try {
      this.processLightSectionUpdate(chunk, update.sy);
    } finally {
      this.activeLightQueueLane = previousLane;
      this.activeChunkWorkLane = previousWorkLane;
    }
    if (!chunk.hasDirtySections(SectionDirtyFlag.LIGHT)) {
      chunk.clearDirty(SectionDirtyFlag.LIGHT);
      chunk.markProvisionalMeshSectionsDirty?.(SectionDirtyReason.LIGHT);
      if (isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED)) {
        chunk.setLifecycleState(ChunkLifecycleState.LIT);
      }
    } else if (!this.pendingLightSections.has(lightQueueKey(update.cx, update.cz, update.sy))) {
      this.markSettledProvisionalMeshSectionDirty(chunk, update.sy);
    }
    return "section";
  }

  processLightingQueue(maxSections = Infinity, {
    priorityPosition = null,
    priorityDirection = null,
    priorityContext = null,
    preloadBudget = Infinity,
  } = {}) {
    const maxNodes = normalizeQueueBudget(maxSections);
    const maxPreloadNodes = normalizeQueueBudget(preloadBudget);
    this.lastQueueWorkStats.lightingBudget = maxNodes;
    this.lastQueueWorkStats.lightingProcessed = 0;
    this.getLightStats({ includeExpensive: false, out: this.lastLightStats });
    this.lastLightStats.processed = 0;
    this.lastLightStats.processedNodes = 0;
    this.lastLightStats.processedSections = 0;
    this.lastLightStats.processedBlockNodes = 0;
    this.lastLightStats.processedSkyNodes = 0;
    this.lastLightStats.processedInteractive = 0;
    this.lastLightStats.processedBackground = 0;
    this.lastLightStats.processedRequiredVisible = 0;
    this.lastLightStats.processedBoundaryRequired = 0;
    this.lastLightStats.processedDirtySaveConsistency = 0;
    this.lastLightStats.processedNonCritical = 0;
    this.lastLightStats.processedPreload = 0;
    this.lastLightStats.processedInteractiveNodes = 0;
    this.lastLightStats.processedBackgroundNodes = 0;
    this.lastLightStats.skippedInactive = 0;
    this.lastLightStats.skippedPreload = 0;
    this.lastLightStats.skippedRetained = 0;
    this.lastLightStats.boundaryHardScopeRuns = 0;
    if (maxNodes <= 0 || (!this.hasQueuedLightingWork() && this.getLightBoundaryQueueSize() === 0)) {
      this.updateEditRenderLightReadyStats();
      return 0;
    }

    let priorityCenter = null;
    if (priorityPosition) {
      priorityCenter = chunkCoordsForPosition(priorityPosition);
    }

    let processed = 0;
    let processedSections = 0;
    let processedBlockNodes = 0;
    let processedSkyNodes = 0;
    let processedInteractive = 0;
    let processedBackground = 0;
    let processedRequiredVisible = 0;
    let processedBoundaryRequired = 0;
    let processedDirtySaveConsistency = 0;
    let processedNonCritical = 0;
    let processedPreload = 0;
    let processedInteractiveNodes = 0;
    let processedBackgroundNodes = 0;
    let skippedInactive = 0;
    let skippedPreload = 0;
    let skippedRetained = 0;

    const recordSkipped = (type) => {
      if (type === LIGHT_WORK_SKIPPED_PRELOAD || type === LIGHT_WORK_BLOCKED_PRELOAD) {
        skippedPreload += 1;
        return true;
      }
      if (type === LIGHT_WORK_SKIPPED_RETAINED) {
        skippedRetained += 1;
        return true;
      }
      if (type === LIGHT_WORK_SKIPPED_INACTIVE) {
        skippedInactive += 1;
        return true;
      }
      return false;
    };

    const recordProcessed = (lane, type, { node = false } = {}) => {
      if (lane === LIGHT_QUEUE_INTERACTIVE) {
        processedInteractive += 1;
        if (node) processedInteractiveNodes += 1;
      } else {
        processedBackground += 1;
        if (node) processedBackgroundNodes += 1;
      }
      switch (this.lastProcessedLightWorkCategory) {
        case LIGHT_WORK_CATEGORY_BOUNDARY_REQUIRED:
          processedBoundaryRequired += 1;
          processedRequiredVisible += 1;
          break;
        case LIGHT_WORK_CATEGORY_DIRTY_SAVE:
          processedDirtySaveConsistency += 1;
          break;
        case LIGHT_WORK_CATEGORY_PRELOAD:
          processedPreload += 1;
          break;
        case LIGHT_WORK_CATEGORY_NONCRITICAL:
          processedNonCritical += 1;
          break;
        case LIGHT_WORK_CATEGORY_INACTIVE:
          break;
        case LIGHT_WORK_CATEGORY_REQUIRED_VISIBLE:
        default:
          if (chunkWorkLanePriority(this.lastProcessedLightWorkLane) > 0) {
            processedRequiredVisible += 1;
          } else {
            processedPreload += 1;
          }
          break;
      }
      if (type === "section") processedSections += 1;
      if (type === "block") processedBlockNodes += 1;
      if (type === "sky") processedSkyNodes += 1;
    };

    const processSectionWork = (normalizedLane) => {
      if (this.activeLightSectionQueueLength(normalizedLane) <= 0) return false;
      const type = this.processLightSectionQueueNode(
        normalizedLane,
        priorityCenter,
        priorityDirection,
        priorityContext,
        { allowPreloadWork: processedPreload < maxPreloadNodes },
      );
      if (!type) return false;
      if (type === LIGHT_WORK_BLOCKED_PRELOAD) {
        recordSkipped(type);
        return false;
      }
      processed += 1;
      if (recordSkipped(type)) {
        recordProcessed(normalizedLane, type);
        return true;
      }
      recordProcessed(normalizedLane, "section");
      return true;
    };

    const processLocalWork = (normalizedLane) => {
      if (!this.hasLocalLightWork(normalizedLane)) return false;
      const type = this.processLocalLightNode(normalizedLane, {
        allowPreloadWork: processedPreload < maxPreloadNodes,
      });
      if (!type) return false;
      if (type === LIGHT_WORK_BLOCKED_PRELOAD) {
        recordSkipped(type);
        return false;
      }
      if (recordSkipped(type)) {
        processed += 1;
        recordProcessed(normalizedLane, type, { node: true });
        return true;
      }
      processed += 1;
      recordProcessed(normalizedLane, type, { node: true });
      return true;
    };

    const processLane = (lane, laneBudget) => {
      const normalizedLane = normalizeLightQueueLane(lane);
      let laneProcessed = 0;
      while (
        processed < maxNodes &&
        laneProcessed < laneBudget &&
        (
          this.activeLightSectionQueueLength(normalizedLane) > 0 ||
          this.hasLocalLightWork(normalizedLane)
        )
      ) {
        const preferredPhase = this.nextLightQueuePhaseByLane[normalizedLane] ?? LIGHT_QUEUE_PHASE_SECTION;
        let didWork = false;
        if (preferredPhase === LIGHT_QUEUE_PHASE_LOCAL) {
          didWork = processLocalWork(normalizedLane);
          if (didWork) {
            this.nextLightQueuePhaseByLane[normalizedLane] = LIGHT_QUEUE_PHASE_SECTION;
          } else {
            didWork = processSectionWork(normalizedLane);
            this.nextLightQueuePhaseByLane[normalizedLane] = LIGHT_QUEUE_PHASE_LOCAL;
          }
        } else {
          didWork = processSectionWork(normalizedLane);
          if (didWork) {
            this.nextLightQueuePhaseByLane[normalizedLane] = LIGHT_QUEUE_PHASE_LOCAL;
          } else {
            didWork = processLocalWork(normalizedLane);
            this.nextLightQueuePhaseByLane[normalizedLane] = LIGHT_QUEUE_PHASE_SECTION;
          }
        }
        if (!didWork) break;
        laneProcessed += 1;
      }

      return laneProcessed;
    };

    const interactiveBudget = Number.isFinite(maxNodes)
      ? Math.min(maxNodes, INTERACTIVE_LIGHT_RESERVED_BUDGET)
      : INTERACTIVE_LIGHT_RESERVED_BUDGET;
    processLane(LIGHT_QUEUE_INTERACTIVE, interactiveBudget);
    processLane(LIGHT_QUEUE_BACKGROUND, Infinity);
    if (processed < maxNodes && !this.hasQueuedLightingWork(LIGHT_QUEUE_BACKGROUND) && !this.hasLocalLightWork(LIGHT_QUEUE_BACKGROUND)) {
      processLane(LIGHT_QUEUE_INTERACTIVE, Infinity);
    }

    if (!this.hasQueuedLocalLightNodes()) {
      this.clearPendingLightSections();
    }
    this.updateEditRenderLightReadyStats();
    if (processedSections > 0 || processedBlockNodes > 0 || processedSkyNodes > 0) {
      this.localLightPropagationRuns += 1;
    }

    this.getLightStats({ includeExpensive: false, out: this.lastLightStats });
    this.lastLightStats.processed = processed;
    this.lastLightStats.processedNodes = processedBlockNodes + processedSkyNodes;
    this.lastLightStats.processedSections = processedSections;
    this.lastLightStats.processedBlockNodes = processedBlockNodes;
    this.lastLightStats.processedSkyNodes = processedSkyNodes;
    this.lastLightStats.processedInteractive = processedInteractive;
    this.lastLightStats.processedBackground = processedBackground;
    this.lastLightStats.processedRequiredVisible = processedRequiredVisible;
    this.lastLightStats.processedBoundaryRequired = processedBoundaryRequired;
    this.lastLightStats.processedDirtySaveConsistency = processedDirtySaveConsistency;
    this.lastLightStats.processedNonCritical = processedNonCritical;
    this.lastLightStats.processedPreload = processedPreload;
    this.lastLightStats.processedInteractiveNodes = processedInteractiveNodes;
    this.lastLightStats.processedBackgroundNodes = processedBackgroundNodes;
    this.lastLightStats.skippedInactive = skippedInactive;
    this.lastLightStats.skippedPreload = skippedPreload;
    this.lastLightStats.skippedRetained = skippedRetained;
    this.lastQueueWorkStats.lightingProcessed = processed;
    return processed;
  }

  updateEditRenderLightReadyStats() {
    if (this.editRenderLatencyChunks.size === 0) return 0;
    const now = currentWorldTimeMs();
    let ready = 0;
    for (const chunk of this.editRenderLatencyChunks) {
      if (!chunk || chunk.lightDirty) continue;
      if (this.hasLightPropagationPendingForChunk(chunk)) continue;
      if (chunk.recordEditRenderLightReady?.({ timeMs: now, frame: this.renderLatencyFrame })) {
        ready += 1;
      }
    }
    return ready;
  }

  hasLocalLightWork(lane = null) {
    return this.hasQueuedLocalLightNodes(lane) ||
      this.getLightBoundaryQueueSize(lane) > 0;
  }

  hasQueuedLocalLightNodes(lane = null) {
    if (lane === LIGHT_QUEUE_INTERACTIVE) {
      return activeQueueLength(this.interactiveBlockLightRemovalQueue, this.interactiveBlockLightRemovalQueueRead) > 0 ||
        activeQueueLength(this.interactiveSkyLightColumnQueue, this.interactiveSkyLightColumnQueueRead) > 0 ||
        activeQueueLength(this.interactiveSkyLightRemovalQueue, this.interactiveSkyLightRemovalQueueRead) > 0 ||
        activeQueueLength(this.interactiveBlockLightIncreaseQueue, this.interactiveBlockLightIncreaseQueueRead) > 0 ||
        activeQueueLength(this.interactiveSkyLightIncreaseQueue, this.interactiveSkyLightIncreaseQueueRead) > 0;
    }
    if (lane === LIGHT_QUEUE_BACKGROUND) {
      return activeQueueLength(this.blockLightRemovalQueue, this.blockLightRemovalQueueRead) > 0 ||
        activeQueueLength(this.skyLightColumnQueue, this.skyLightColumnQueueRead) > 0 ||
        activeQueueLength(this.skyLightRemovalQueue, this.skyLightRemovalQueueRead) > 0 ||
        activeQueueLength(this.blockLightIncreaseQueue, this.blockLightIncreaseQueueRead) > 0 ||
        activeQueueLength(this.skyLightIncreaseQueue, this.skyLightIncreaseQueueRead) > 0;
    }
    return this.hasQueuedLocalLightNodes(LIGHT_QUEUE_INTERACTIVE) ||
      this.hasQueuedLocalLightNodes(LIGHT_QUEUE_BACKGROUND);
  }

  hasQueuedLightingWork(lane = null) {
    if (lane === LIGHT_QUEUE_INTERACTIVE || lane === LIGHT_QUEUE_BACKGROUND) {
      return this.activeLightSectionQueueLength(lane) > 0 ||
        this.hasQueuedLocalLightNodes(lane);
    }
    return this.hasQueuedLightingWork(LIGHT_QUEUE_INTERACTIVE) ||
      this.hasQueuedLightingWork(LIGHT_QUEUE_BACKGROUND);
  }

  getLightQueueSize({ exactSkyColumns = true, lane = null } = {}) {
    if (lane === LIGHT_QUEUE_INTERACTIVE) {
      return activeQueueLength(this.interactiveLightUpdateQueue, this.interactiveLightUpdateQueueRead) +
        activeQueueLength(this.interactiveBlockLightRemovalQueue, this.interactiveBlockLightRemovalQueueRead) +
        activeQueueLength(this.interactiveBlockLightIncreaseQueue, this.interactiveBlockLightIncreaseQueueRead) +
        (exactSkyColumns
          ? this.getQueuedSkyColumnNodeCount(LIGHT_QUEUE_INTERACTIVE)
          : activeQueueLength(this.interactiveSkyLightColumnQueue, this.interactiveSkyLightColumnQueueRead)) +
        activeQueueLength(this.interactiveSkyLightRemovalQueue, this.interactiveSkyLightRemovalQueueRead) +
        activeQueueLength(this.interactiveSkyLightIncreaseQueue, this.interactiveSkyLightIncreaseQueueRead);
    }
    if (lane === LIGHT_QUEUE_BACKGROUND) {
      return activeQueueLength(this.lightUpdateQueue, this.lightUpdateQueueRead) +
        activeQueueLength(this.blockLightRemovalQueue, this.blockLightRemovalQueueRead) +
        activeQueueLength(this.blockLightIncreaseQueue, this.blockLightIncreaseQueueRead) +
        (exactSkyColumns
          ? this.getQueuedSkyColumnNodeCount(LIGHT_QUEUE_BACKGROUND)
          : activeQueueLength(this.skyLightColumnQueue, this.skyLightColumnQueueRead)) +
        activeQueueLength(this.skyLightRemovalQueue, this.skyLightRemovalQueueRead) +
        activeQueueLength(this.skyLightIncreaseQueue, this.skyLightIncreaseQueueRead);
    }
    return this.getLightQueueSize({ exactSkyColumns, lane: LIGHT_QUEUE_INTERACTIVE }) +
      this.getLightQueueSize({ exactSkyColumns, lane: LIGHT_QUEUE_BACKGROUND });
  }

  getLightBoundaryQueueSize(lane = null) {
    if (lane === LIGHT_QUEUE_INTERACTIVE) {
      return activeQueueLength(this.interactiveLightBoundaryQueue, this.interactiveLightBoundaryQueueRead);
    }
    if (lane === LIGHT_QUEUE_BACKGROUND) {
      return activeQueueLength(this.lightBoundaryQueue, this.lightBoundaryQueueRead);
    }
    return activeQueueLength(this.lightBoundaryQueue, this.lightBoundaryQueueRead) +
      activeQueueLength(this.interactiveLightBoundaryQueue, this.interactiveLightBoundaryQueueRead);
  }

  getDeferredLightBoundaryQueueSize() {
    return activeQueueLength(this.deferredLightBoundaryQueue, this.deferredLightBoundaryQueueRead);
  }

  countLightQueueWorkByChunkLane(workLane = CHUNK_WORK_LANE_REQUIRED_VISIBLE, {
    exactSkyColumns = true,
  } = {}) {
    const normalizedWorkLane = normalizeChunkWorkLane(workLane);
    const matches = (entry) => normalizeChunkWorkLane(entry?.workLane) === normalizedWorkLane;
    let total = 0;
    const addEntries = (queue, readIndex = 0) => {
      const start = Math.max(0, readIndex || 0);
      for (let index = start; index < queue.length; index += 1) {
        if (matches(queue[index])) total += 1;
      }
    };
    const addSkyColumns = (queue, readIndex = 0) => {
      const start = Math.max(0, readIndex || 0);
      for (let index = start; index < queue.length; index += 1) {
        const entry = queue[index];
        if (!matches(entry)) continue;
        total += exactSkyColumns
          ? Math.max(0, entry.y - (entry.minY ?? 0) + 1)
          : 1;
      }
    };

    addEntries(this.interactiveLightUpdateQueue, this.interactiveLightUpdateQueueRead);
    addEntries(this.lightUpdateQueue, this.lightUpdateQueueRead);
    addEntries(this.interactiveBlockLightRemovalQueue, this.interactiveBlockLightRemovalQueueRead);
    addEntries(this.blockLightRemovalQueue, this.blockLightRemovalQueueRead);
    addEntries(this.interactiveBlockLightIncreaseQueue, this.interactiveBlockLightIncreaseQueueRead);
    addEntries(this.blockLightIncreaseQueue, this.blockLightIncreaseQueueRead);
    addEntries(this.interactiveSkyLightRemovalQueue, this.interactiveSkyLightRemovalQueueRead);
    addEntries(this.skyLightRemovalQueue, this.skyLightRemovalQueueRead);
    addEntries(this.interactiveSkyLightIncreaseQueue, this.interactiveSkyLightIncreaseQueueRead);
    addEntries(this.skyLightIncreaseQueue, this.skyLightIncreaseQueueRead);
    addSkyColumns(this.interactiveSkyLightColumnQueue, this.interactiveSkyLightColumnQueueRead);
    addSkyColumns(this.skyLightColumnQueue, this.skyLightColumnQueueRead);
    addEntries(this.interactiveLightBoundaryQueue, this.interactiveLightBoundaryQueueRead);
    addEntries(this.lightBoundaryQueue, this.lightBoundaryQueueRead);
    return total;
  }

  isLightSectionPropagationPending(cx, cz, sy) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;

    return this.pendingLightSections.has(lightQueueKey(cx, cz, sy)) ||
      this.hasQueuedSkyLightColumnForSection(cx, cz, sy) ||
      this.hasActiveLightBoundaryTargetSection(cx, cz, sy);
  }

  isLightSectionPropagationPendingForMeshSection(cx, cz, sy) {
    if (this.isLightSectionPropagationPending(cx, cz, sy)) return true;
    if (this.isLightSectionPropagationPending(cx, cz, sy - 1)) return true;
    if (this.isLightSectionPropagationPending(cx, cz, sy + 1)) return true;

    return this.isLightSectionPropagationPending(cx - 1, cz, sy) ||
      this.isLightSectionPropagationPending(cx + 1, cz, sy) ||
      this.isLightSectionPropagationPending(cx, cz - 1, sy) ||
      this.isLightSectionPropagationPending(cx, cz + 1, sy);
  }

  hasLightPropagationPendingForChunk(chunk) {
    if (!chunk) return false;
    for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
      if (this.isLightSectionPropagationPending(chunk.cx, chunk.cz, sy)) return true;
    }
    return false;
  }

  hasActiveLightBoundaryTargetSection(cx, cz, sy) {
    return this.queueHasBoundaryTargetSection(this.interactiveLightBoundaryQueue, this.interactiveLightBoundaryQueueRead, cx, cz, sy) ||
      this.queueHasBoundaryTargetSection(this.lightBoundaryQueue, this.lightBoundaryQueueRead, cx, cz, sy);
  }

  hasQueuedSkyLightColumnForSection(cx, cz, sy) {
    return this.queueHasSkyLightColumnForSection(this.interactiveSkyLightColumnQueue, this.interactiveSkyLightColumnQueueRead, cx, cz, sy) ||
      this.queueHasSkyLightColumnForSection(this.skyLightColumnQueue, this.skyLightColumnQueueRead, cx, cz, sy);
  }

  queueHasSkyLightColumnForSection(queue, readIndex, cx, cz, sy) {
    if (sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;
    const sectionMinY = sy * CHUNK_SECTION_SIZE;
    const sectionMaxY = Math.min(WORLD_HEIGHT - 1, sectionMinY + CHUNK_SECTION_SIZE - 1);
    const start = Math.max(0, readIndex || 0);
    for (let index = start; index < queue.length; index += 1) {
      const entry = queue[index];
      if (floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz) continue;
      const entryMaxY = Math.max(0, Math.min(WORLD_HEIGHT - 1, entry.y));
      const entryMinY = Math.max(0, Math.min(WORLD_HEIGHT - 1, entry.minY ?? 0));
      if (entryMaxY >= sectionMinY && entryMinY <= sectionMaxY) return true;
    }
    return false;
  }

  queueHasBoundaryTargetSection(queue, readIndex, cx, cz, sy) {
    const start = Math.max(0, readIndex || 0);
    for (let index = start; index < queue.length; index += 1) {
      const entry = queue[index];
      if (
        floorDiv(entry.nx, CHUNK_SIZE) === cx &&
        floorDiv(entry.nz, CHUNK_SIZE) === cz &&
        sectionIndexForY(entry.ny) === sy
      ) {
        return true;
      }
    }
    return false;
  }

  hasReadyLightBoundaryWork() {
    for (const [queue, readIndex] of [
      [this.interactiveLightBoundaryQueue, this.interactiveLightBoundaryQueueRead || 0],
      [this.lightBoundaryQueue, this.lightBoundaryQueueRead || 0],
    ]) {
      for (let index = readIndex; index < queue.length; index += 1) {
        const takeState = this.lightBoundaryTakeState(queue[index]);
        if (takeState === "take" || takeState === "discard") return true;
      }
    }
    return false;
  }

  getQueuedSkyColumnNodeCount(lane = null) {
    if (lane === LIGHT_QUEUE_INTERACTIVE) {
      let total = 0;
      const readIndex = this.interactiveSkyLightColumnQueueRead || 0;
      for (let index = readIndex; index < this.interactiveSkyLightColumnQueue.length; index += 1) {
        const entry = this.interactiveSkyLightColumnQueue[index];
        total += Math.max(0, entry.y - (entry.minY ?? 0) + 1);
      }
      return total;
    }
    if (lane !== LIGHT_QUEUE_BACKGROUND) {
      return this.getQueuedSkyColumnNodeCount(LIGHT_QUEUE_INTERACTIVE) +
        this.getQueuedSkyColumnNodeCount(LIGHT_QUEUE_BACKGROUND);
    }
    let total = 0;
    const readIndex = this.skyLightColumnQueueRead || 0;
    for (let index = readIndex; index < this.skyLightColumnQueue.length; index += 1) {
      const entry = this.skyLightColumnQueue[index];
      total += Math.max(0, entry.y - (entry.minY ?? 0) + 1);
    }
    return total;
  }

  processLocalLightNode(lane = LIGHT_QUEUE_BACKGROUND, { allowPreloadWork = true } = {}) {
    const normalizedLane = normalizeLightQueueLane(lane);
    const previousLane = this.activeLightQueueLane;
    const previousWorkLane = this.activeChunkWorkLane;
    this.activeLightQueueLane = normalizedLane;
    const processEntry = (entry, process, queueName, readName) => {
      const requestedWorkLane = normalizeChunkWorkLane(entry?.workLane ?? this.activeChunkWorkLane);
      const workLane = chunkEffectiveLightWorkLane(lightEntryChunk(this, entry), requestedWorkLane);
      this.activeChunkWorkLane = workLane;
      this.lastProcessedLightWorkLane = workLane;
      this.lastProcessedLightWorkCategory = chunkLightWorkCategory(lightEntryChunk(this, entry), workLane);
      if (workLane === CHUNK_WORK_LANE_PRELOAD && !allowPreloadWork) {
        entry.workLane = CHUNK_WORK_LANE_PRELOAD;
        enqueueLightQueueEntry(this, queueName, readName, entry);
        return LIGHT_WORK_BLOCKED_PRELOAD;
      }
      const skipReason = chunkLightingSkipReason(lightEntryChunk(this, entry));
      if (skipReason) {
        discardSkippedLocalLightEntry(this, queueName, entry);
        return skipReason;
      }
      process(entry);
      return null;
    };
    const processPreferredEntry = (queueName, readName, type, process) => {
      const entry = dequeueLightQueueEntryByWorkLane(
        this,
        queueName,
        readName,
        CHUNK_WORK_LANE_REQUIRED_VISIBLE,
      );
      if (!entry) return null;
      return processEntry(entry, process, queueName, readName) || type;
    };
    const processNextEntry = (queueName, readName, type, process) => {
      if (activeQueueLength(this[queueName], this[readName]) <= 0) return null;
      const entry = dequeueQueue(this, queueName, readName);
      if (!entry) return null;
      return processEntry(entry, process, queueName, readName) || type;
    };
    const processPreferredBoundary = () => this.processReadyLightBoundaryEntry(
      normalizedLane,
      CHUNK_WORK_LANE_REQUIRED_VISIBLE,
      { allowPreloadWork },
    );
    try {
      if (normalizedLane === LIGHT_QUEUE_INTERACTIVE) {
        const preferredType = processPreferredEntry(
          "interactiveSkyLightColumnQueue",
          "interactiveSkyLightColumnQueueRead",
          "sky",
          (entry) => this.processSkyLightColumn(entry, normalizedLane),
        ) || processPreferredEntry(
          "interactiveBlockLightRemovalQueue",
          "interactiveBlockLightRemovalQueueRead",
          "block",
          (entry) => this.processBlockLightRemoval(entry),
        ) || processPreferredEntry(
          "interactiveSkyLightRemovalQueue",
          "interactiveSkyLightRemovalQueueRead",
          "sky",
          (entry) => this.processSkyLightRemoval(entry),
        ) || processPreferredEntry(
          "interactiveBlockLightIncreaseQueue",
          "interactiveBlockLightIncreaseQueueRead",
          "block",
          (entry) => this.processBlockLightIncrease(entry),
        ) || processPreferredEntry(
          "interactiveSkyLightIncreaseQueue",
          "interactiveSkyLightIncreaseQueueRead",
          "sky",
          (entry) => this.processSkyLightIncrease(entry),
        ) || processPreferredBoundary();
        if (preferredType) return preferredType;

        const nextType = processNextEntry(
          "interactiveSkyLightColumnQueue",
          "interactiveSkyLightColumnQueueRead",
          "sky",
          (entry) => this.processSkyLightColumn(entry, normalizedLane),
        ) || processNextEntry(
          "interactiveBlockLightRemovalQueue",
          "interactiveBlockLightRemovalQueueRead",
          "block",
          (entry) => this.processBlockLightRemoval(entry),
        ) || processNextEntry(
          "interactiveSkyLightRemovalQueue",
          "interactiveSkyLightRemovalQueueRead",
          "sky",
          (entry) => this.processSkyLightRemoval(entry),
        ) || processNextEntry(
          "interactiveBlockLightIncreaseQueue",
          "interactiveBlockLightIncreaseQueueRead",
          "block",
          (entry) => this.processBlockLightIncrease(entry),
        ) || processNextEntry(
          "interactiveSkyLightIncreaseQueue",
          "interactiveSkyLightIncreaseQueueRead",
          "sky",
          (entry) => this.processSkyLightIncrease(entry),
        );
        if (nextType) return nextType;

        if (this.getLightBoundaryQueueSize(normalizedLane) > 0) {
          return this.processReadyLightBoundaryEntry(normalizedLane, null, { allowPreloadWork });
        }

        return null;
      }

      const preferredType = processPreferredEntry(
        "skyLightColumnQueue",
        "skyLightColumnQueueRead",
        "sky",
        (entry) => this.processSkyLightColumn(entry, normalizedLane),
      ) || processPreferredEntry(
        "blockLightRemovalQueue",
        "blockLightRemovalQueueRead",
        "block",
        (entry) => this.processBlockLightRemoval(entry),
      ) || processPreferredEntry(
        "skyLightRemovalQueue",
        "skyLightRemovalQueueRead",
        "sky",
        (entry) => this.processSkyLightRemoval(entry),
      ) || processPreferredEntry(
        "blockLightIncreaseQueue",
        "blockLightIncreaseQueueRead",
        "block",
        (entry) => this.processBlockLightIncrease(entry),
      ) || processPreferredEntry(
        "skyLightIncreaseQueue",
        "skyLightIncreaseQueueRead",
        "sky",
        (entry) => this.processSkyLightIncrease(entry),
      ) || processPreferredBoundary();
      if (preferredType) return preferredType;

      const nextType = processNextEntry(
        "skyLightColumnQueue",
        "skyLightColumnQueueRead",
        "sky",
        (entry) => this.processSkyLightColumn(entry, normalizedLane),
      ) || processNextEntry(
        "blockLightRemovalQueue",
        "blockLightRemovalQueueRead",
        "block",
        (entry) => this.processBlockLightRemoval(entry),
      ) || processNextEntry(
        "skyLightRemovalQueue",
        "skyLightRemovalQueueRead",
        "sky",
        (entry) => this.processSkyLightRemoval(entry),
      ) || processNextEntry(
        "blockLightIncreaseQueue",
        "blockLightIncreaseQueueRead",
        "block",
        (entry) => this.processBlockLightIncrease(entry),
      ) || processNextEntry(
        "skyLightIncreaseQueue",
        "skyLightIncreaseQueueRead",
        "sky",
        (entry) => this.processSkyLightIncrease(entry),
      );
      if (nextType) return nextType;

      if (this.getLightBoundaryQueueSize(normalizedLane) > 0) {
        return this.processReadyLightBoundaryEntry(normalizedLane, null, { allowPreloadWork });
      }

      return null;
    } finally {
      this.activeLightQueueLane = previousLane;
      this.activeChunkWorkLane = previousWorkLane;
    }
  }

  processLightSectionUpdate(chunk, sy) {
    const section = chunk?.getSection(sy);
    if (!chunk || !section) return false;

    const lightChanged = section.clearLight();
    if (lightChanged) {
      const sectionDirtyChanged = section.markDirty(
        SectionDirtyFlag.RENDER | SectionDirtyFlag.SAVE,
        SectionDirtyReason.LIGHT | SectionDirtyReason.SAVE,
      );
      chunk.markDirty(SectionDirtyFlag.RENDER | SectionDirtyFlag.SAVE, {
        bumpRenderVersion: sectionDirtyChanged,
      });
    }

    section.clearDirty(SectionDirtyFlag.LIGHT);
    if (!chunk.hasDirtySections(SectionDirtyFlag.LIGHT)) {
      chunk.clearDirty(SectionDirtyFlag.LIGHT);
    }

    this.seedSkyLightForSection(chunk, sy);
    this.seedBlockLightForSection(chunk, sy);
    this.seedBoundaryLightForSection(chunk, sy);
    return true;
  }

  seedSkyLightForSection(chunk, sy) {
    const minY = sy * CHUNK_SECTION_SIZE;
    const maxY = Math.min(WORLD_HEIGHT - 1, minY + CHUNK_SECTION_SIZE - 1);

    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = chunk.cx * CHUNK_SIZE + lx;
        const z = chunk.cz * CHUNK_SIZE + lz;
        const highestOpaqueY = this.highestOpaqueYInColumn(chunk, lx, lz, minY);

        for (let y = maxY; y >= minY; y -= 1) {
          if (y <= highestOpaqueY) break;
          if (!isLightTransparentBlock(chunk.getLocal(lx, y, lz))) break;
          if (this.setLoadedSkyLight(x, y, z, MAX_LIGHT_LEVEL)) {
            this.enqueueSkyLightIncrease(x, y, z);
          }
        }
      }
    }
  }

  highestOpaqueYInColumn(chunk, lx, lz, minY) {
    for (let y = WORLD_HEIGHT - 1; y >= minY; y -= 1) {
      if (!isLightTransparentBlock(chunk.getLocal(lx, y, lz))) return y;
    }
    return -1;
  }

  seedBlockLightForSection(chunk, sy) {
    const section = chunk?.getSection(sy);
    if (!section || section.blockLightSourceCount === 0) return;

    const baseY = sy * CHUNK_SECTION_SIZE;
    section.forEachBlockLightSource((lx, ly, lz, id) => {
      const level = BLOCK_LIGHT_EMISSION[id] ?? 0;
      if (level <= 0) return;

      const x = chunk.cx * CHUNK_SIZE + lx;
      const y = baseY + ly;
      const z = chunk.cz * CHUNK_SIZE + lz;
      if (this.setLoadedBlockLight(x, y, z, level)) {
        this.enqueueBlockLightIncrease(x, y, z);
      }
    });
  }

  seedBoundaryLightForSection(chunk, sy) {
    const section = chunk?.getSection(sy);
    if (!section) return;

    const minY = sy * CHUNK_SECTION_SIZE;
    const maxY = Math.min(WORLD_HEIGHT - 1, minY + CHUNK_SECTION_SIZE - 1);

    for (let ly = 0; ly < CHUNK_SECTION_SIZE; ly += 1) {
      const y = minY + ly;
      if (y > maxY) break;
      for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
        this.seedBoundaryLightAt(chunk, 0, y, lz, [-1, 0, 0]);
        this.seedBoundaryLightAt(chunk, CHUNK_SIZE - 1, y, lz, [1, 0, 0]);
      }
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        this.seedBoundaryLightAt(chunk, lx, y, 0, [0, 0, -1]);
        this.seedBoundaryLightAt(chunk, lx, y, CHUNK_SIZE - 1, [0, 0, 1]);
      }
    }

    if (sy > 0) {
      for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
        for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
          this.seedBoundaryLightAt(chunk, lx, minY, lz, [0, -1, 0]);
        }
      }
    }
    if (sy < CHUNK_SECTION_COUNT - 1) {
      for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
        for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
          this.seedBoundaryLightAt(chunk, lx, maxY, lz, [0, 1, 0]);
        }
      }
    }
  }

  seedBoundaryLightAt(chunk, lx, y, lz, direction) {
    if (!isLightTransparentBlock(chunk.getLocal(lx, y, lz))) return;

    const x = chunk.cx * CHUNK_SIZE + lx;
    const z = chunk.cz * CHUNK_SIZE + lz;
    const nx = x + direction[0];
    const ny = y + direction[1];
    const nz = z + direction[2];
    if (ny < 0 || ny >= WORLD_HEIGHT) return;
    if (!isLightBoundaryCrossing(x, y, z, nx, ny, nz)) return;

    const blockLevel = this.getBlockLight(nx, ny, nz);
    if (blockLevel > 1 && this.getBlockLight(x, y, z) < blockLevel - 1) {
      if (this.setLoadedBlockLight(x, y, z, blockLevel - 1)) {
        this.enqueueBlockLightIncrease(x, y, z);
      }
    }

    const skyLevel = this.getSkyLight(nx, ny, nz);
    if (skyLevel > 1 && this.getSkyLight(x, y, z) < skyLevel - 1) {
      if (this.setLoadedSkyLight(x, y, z, skyLevel - 1)) {
        this.enqueueSkyLightIncrease(x, y, z);
      }
    }
  }

  processReadyLightBoundaryEntry(
    lane = LIGHT_QUEUE_BACKGROUND,
    preferredWorkLane = null,
    { allowPreloadWork = true } = {},
  ) {
    const normalizedLane = normalizeLightQueueLane(lane);
    const preferredLane = preferredWorkLane == null ? null : normalizeChunkWorkLane(preferredWorkLane);
    const queueName = normalizedLane === LIGHT_QUEUE_INTERACTIVE
      ? "interactiveLightBoundaryQueue"
      : "lightBoundaryQueue";
    const readName = normalizedLane === LIGHT_QUEUE_INTERACTIVE
      ? "interactiveLightBoundaryQueueRead"
      : "lightBoundaryQueueRead";
    compactQueue(this, queueName, readName);
    const queue = this[queueName];
    const readIndex = this[readName] || 0;
    if (readIndex >= queue.length) {
      queue.length = 0;
      this[readName] = 0;
      return null;
    }

    const end = Math.min(queue.length, readIndex + LIGHT_BOUNDARY_SCAN_LIMIT);

    for (let index = readIndex; index < end; index += 1) {
      const candidate = queue[index];
      if (preferredLane != null && normalizeChunkWorkLane(candidate?.workLane) !== preferredLane) continue;
      const takeState = this.lightBoundaryTakeState(candidate);

      if (index !== readIndex) {
        queue[index] = queue[readIndex];
        queue[readIndex] = candidate;
      }
      const entry = dequeueQueue(this, queueName, readName);
      if (!entry) return null;

      if (takeState === "discard") {
        this.discardLightBoundaryEntry(entry);
        this.lastProcessedLightWorkLane = normalizeChunkWorkLane(entry.workLane);
        this.lastProcessedLightWorkCategory = LIGHT_WORK_CATEGORY_INACTIVE;
        return LIGHT_WORK_SKIPPED_INACTIVE;
      }

      if (takeState === "skip") {
        enqueueLightQueueEntry(this, "deferredLightBoundaryQueue", "deferredLightBoundaryQueueRead", entry);
        this.skippedInactiveLightEntries += 1;
        this.lastProcessedLightWorkLane = normalizeChunkWorkLane(entry.workLane);
        this.lastProcessedLightWorkCategory = LIGHT_WORK_CATEGORY_INACTIVE;
        return LIGHT_WORK_SKIPPED_INACTIVE;
      }

      this.queuedLightBoundaries.delete(entry.key);
      const previousWorkLane = this.activeChunkWorkLane;
      const requestedWorkLane = normalizeChunkWorkLane(entry.workLane);
      const workLane = lightBoundaryEffectiveWorkLane(this, entry, requestedWorkLane);
      this.activeChunkWorkLane = workLane;
      this.lastProcessedLightWorkLane = workLane;
      this.lastProcessedLightWorkCategory = lightBoundaryWorkCategory(this, entry, workLane);
      if (workLane === CHUNK_WORK_LANE_PRELOAD && !allowPreloadWork) {
        entry.workLane = CHUNK_WORK_LANE_PRELOAD;
        this.queuedLightBoundaries.add(entry.key);
        enqueueLightQueueEntry(this, queueName, readName, entry);
        this.activeChunkWorkLane = previousWorkLane;
        return LIGHT_WORK_BLOCKED_PRELOAD;
      }
      const skipReason = lightBoundarySkipReason(this, entry);
      if (skipReason) {
        this.activeChunkWorkLane = previousWorkLane;
        return skipReason;
      }
      if (lightBoundaryHasHardScopeChunk(this, entry)) {
        this.lastLightStats.boundaryHardScopeRuns = (this.lastLightStats.boundaryHardScopeRuns ?? 0) + 1;
      }
      try {
        return this.processLightBoundaryEntry(entry);
      } finally {
        this.activeChunkWorkLane = previousWorkLane;
      }
    }

    return null;
  }

  lightBoundaryTakeState(entry) {
    if (!this.isLoadedColumn(entry.x, entry.z)) return "discard";
    return this.hasLoadedLightSection(entry.nx, entry.ny, entry.nz) ? "take" : "skip";
  }

  discardLightBoundaryEntry(entry) {
    this.queuedLightBoundaries.delete(entry.key);
    this.staleLightBoundaryEntries += 1;
  }

  processLightBoundaryEntry(entry) {
    if (!isLightTransparentBlock(this.getBlock(entry.nx, entry.ny, entry.nz))) return entry.type;

    if (entry.mode === "increase") {
      const sourceLevel = entry.type === "sky"
        ? this.getSkyLight(entry.x, entry.y, entry.z)
        : this.getBlockLight(entry.x, entry.y, entry.z);
      const nextLevel = Math.min(entry.level, sourceLevel) - 1;
      if (nextLevel <= 0) {
        this.staleLightBoundaryEntries += 1;
        return entry.type;
      }
      const previous = entry.type === "sky"
        ? this.getSkyLight(entry.nx, entry.ny, entry.nz)
        : this.getBlockLight(entry.nx, entry.ny, entry.nz);
      if (previous >= nextLevel) return entry.type;
      const changed = entry.type === "sky"
        ? this.setLoadedSkyLight(entry.nx, entry.ny, entry.nz, nextLevel)
        : this.setLoadedBlockLight(entry.nx, entry.ny, entry.nz, nextLevel);
      if (changed) {
        if (entry.type === "sky") this.enqueueSkyLightIncrease(entry.nx, entry.ny, entry.nz);
        else this.enqueueBlockLightIncrease(entry.nx, entry.ny, entry.nz);
      }
      return entry.type;
    }

    const neighborLevel = entry.type === "sky"
      ? this.getSkyLight(entry.nx, entry.ny, entry.nz)
      : this.getBlockLight(entry.nx, entry.ny, entry.nz);
    if (neighborLevel <= 0) return entry.type;
    if (neighborLevel < entry.level) {
      const changed = entry.type === "sky"
        ? this.setLoadedSkyLight(entry.nx, entry.ny, entry.nz, 0)
        : this.setLoadedBlockLight(entry.nx, entry.ny, entry.nz, 0);
      if (changed) {
        if (entry.type === "sky") this.enqueueSkyLightRemoval(entry.nx, entry.ny, entry.nz, neighborLevel);
        else this.enqueueBlockLightRemoval(entry.nx, entry.ny, entry.nz, neighborLevel);
      }
    } else if (entry.type === "sky") {
      this.enqueueSkyLightIncrease(entry.nx, entry.ny, entry.nz);
    } else {
      this.enqueueBlockLightIncrease(entry.nx, entry.ny, entry.nz);
    }
    return entry.type;
  }

  processBlockLightIncrease({ x, y, z }) {
    const level = this.getBlockLight(x, y, z);
    if (level <= 1) return;

    for (let directionIndex = 0; directionIndex < LIGHT_DIRECTIONS.length; directionIndex += 1) {
      const direction = LIGHT_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT) continue;
      if (!this.hasLoadedLightSection(nx, ny, nz)) {
        this.enqueueLightBoundary("block", "increase", x, y, z, nx, ny, nz, level);
        continue;
      }
      if (!isLightTransparentBlock(this.getBlock(nx, ny, nz))) continue;

      const nextLevel = level - 1;
      if (this.getBlockLight(nx, ny, nz) >= nextLevel) continue;
      if (this.setLoadedBlockLight(nx, ny, nz, nextLevel)) {
        this.enqueueBlockLightIncrease(nx, ny, nz);
      }
    }
  }

  processBlockLightRemoval({ x, y, z, level }) {
    for (let directionIndex = 0; directionIndex < LIGHT_DIRECTIONS.length; directionIndex += 1) {
      const direction = LIGHT_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT) continue;
      if (!this.hasLoadedLightSection(nx, ny, nz)) {
        this.enqueueLightBoundary("block", "removal", x, y, z, nx, ny, nz, level);
        continue;
      }

      const neighborLevel = this.getBlockLight(nx, ny, nz);
      if (neighborLevel <= 0) continue;
      if (neighborLevel < level) {
        if (this.setLoadedBlockLight(nx, ny, nz, 0)) {
          this.enqueueBlockLightRemoval(nx, ny, nz, neighborLevel);
        }
      } else {
        this.enqueueBlockLightIncrease(nx, ny, nz);
      }
    }
  }

  processSkyLightColumn(entry, lane = this.activeLightQueueLane) {
    const normalizedLane = normalizeLightQueueLane(lane);
    const { x, z, y, openToSky } = entry;
    const key = entry.key ?? columnKey(x, z);
    const minY = Math.max(0, entry.minY ?? 0);
    if (!this.isLoadedColumn(x, z) || y < minY) {
      if (normalizedLane === LIGHT_QUEUE_INTERACTIVE) {
        this.queuedInteractiveSkyLightColumns.delete(key);
      } else {
        this.queuedSkyLightColumns.delete(key);
      }
      return;
    }

    const id = this.getBlock(x, y, z);
    const transparent = isLightTransparentBlock(id);
    const desired = openToSky && transparent ? 15 : 0;
    const previous = this.getStoredSkyLight(x, y, z);

    if (desired < previous) {
      if (this.setLoadedSkyLight(x, y, z, desired)) {
        this.enqueueSkyLightRemoval(x, y, z, previous);
      }
    } else if (desired > previous) {
      if (this.setLoadedSkyLight(x, y, z, desired)) {
        this.enqueueSkyLightIncrease(x, y, z);
      }
    }

    const nextOpenToSky = openToSky && transparent;
    if (y <= minY) {
      if (normalizedLane === LIGHT_QUEUE_INTERACTIVE) {
        this.queuedInteractiveSkyLightColumns.delete(key);
      } else {
        this.queuedSkyLightColumns.delete(key);
      }
      return;
    }

    const nextEntry = {
      key,
      x,
      z,
      y: y - 1,
      openToSky: nextOpenToSky,
      minY,
      workLane: normalizeChunkWorkLane(entry.workLane ?? this.activeChunkWorkLane),
    };
    if (normalizedLane === LIGHT_QUEUE_INTERACTIVE) {
      enqueueLightQueueEntry(
        this,
        "interactiveSkyLightColumnQueue",
        "interactiveSkyLightColumnQueueRead",
        nextEntry,
      );
    } else {
      enqueueLightQueueEntry(this, "skyLightColumnQueue", "skyLightColumnQueueRead", nextEntry);
    }
  }

  processSkyLightIncrease({ x, y, z }) {
    const level = this.getSkyLight(x, y, z);
    if (level <= 1) return;

    for (let directionIndex = 0; directionIndex < LIGHT_DIRECTIONS.length; directionIndex += 1) {
      const direction = LIGHT_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT) continue;
      if (!this.hasLoadedLightSection(nx, ny, nz)) {
        this.enqueueLightBoundary("sky", "increase", x, y, z, nx, ny, nz, level);
        continue;
      }
      if (!isLightTransparentBlock(this.getBlock(nx, ny, nz))) continue;

      const nextLevel = level - 1;
      if (this.getSkyLight(nx, ny, nz) >= nextLevel) continue;
      if (this.setLoadedSkyLight(nx, ny, nz, nextLevel)) {
        this.enqueueSkyLightIncrease(nx, ny, nz);
      }
    }
  }

  processSkyLightRemoval({ x, y, z, level }) {
    for (let directionIndex = 0; directionIndex < LIGHT_DIRECTIONS.length; directionIndex += 1) {
      const direction = LIGHT_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT) continue;
      if (!this.hasLoadedLightSection(nx, ny, nz)) {
        this.enqueueLightBoundary("sky", "removal", x, y, z, nx, ny, nz, level);
        continue;
      }

      const neighborLevel = this.getSkyLight(nx, ny, nz);
      if (neighborLevel <= 0) continue;
      if (neighborLevel < level) {
        if (this.setLoadedSkyLight(nx, ny, nz, 0)) {
          this.enqueueSkyLightRemoval(nx, ny, nz, neighborLevel);
        }
      } else {
        this.enqueueSkyLightIncrease(nx, ny, nz);
      }
    }
  }

  runFullRecoveryRelight(reason = "explicit-recovery") {
    return this.recomputeLoadedLight({ reason, countRecovery: true });
  }

  recomputeLoadedLight(options = {}) {
    const {
      reason = "direct",
      countRecovery = true,
    } = options && typeof options === "object"
      ? options
      : { reason: String(options || "direct"), countRecovery: true };

    if (countRecovery) {
      this.fullRecoveryRelights += 1;
      this.lastFullRecoveryRelightReason = String(reason || "direct");
    }

    const snapshots = new Map();
    for (const chunk of this.chunks.values()) {
      chunk.forEachAllocatedSection((section, sy) => {
        snapshots.set(chunkSectionKey(chunk.cx, chunk.cz, sy), {
          section,
          skyLight: new Uint8Array(section.skyLight),
          blockLight: new Uint8Array(section.blockLight),
        });
        section.clearLight();
      });
    }

    this.initializeSkyLight();
    this.propagateBlockLight();

    for (const [key, snapshot] of snapshots) {
      const { cx, cz, sy } = parseChunkSectionKey(key);
      const chunk = this.getChunk(cx, cz);
      const section = chunk?.getSection(sy);
      if (!chunk || !section) continue;
      if (
        byteArraysEqual(snapshot.skyLight, section.skyLight) &&
        byteArraysEqual(snapshot.blockLight, section.blockLight)
      ) {
        continue;
      }

      const sectionDirtyChanged = section.markDirty(
        SectionDirtyFlag.RENDER | SectionDirtyFlag.SAVE,
        SectionDirtyReason.LIGHT | SectionDirtyReason.SAVE,
      );
      chunk.markDirty(SectionDirtyFlag.RENDER | SectionDirtyFlag.SAVE, {
        bumpRenderVersion: sectionDirtyChanged,
      });
    }
  }

  initializeSkyLight() {
    const queue = [];
    for (const chunk of this.chunks.values()) {
      for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
        for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
          const x = chunk.cx * CHUNK_SIZE + lx;
          const z = chunk.cz * CHUNK_SIZE + lz;
          let openToSky = true;
          for (let y = WORLD_HEIGHT - 1; y >= 0; y -= 1) {
            const id = chunk.getLocal(lx, y, lz);
            if (openToSky && isLightTransparentBlock(id)) {
              if (chunk.getSection(sectionIndexForY(y))) {
                this.setLoadedSkyLight(x, y, z, 15);
                queue.push({ x, y, z, level: 15 });
              }
              continue;
            }

            if (!isLightTransparentBlock(id)) openToSky = false;
          }
        }
      }
    }

    this.propagateLightQueue(queue, "sky");
  }

  propagateBlockLight() {
    const queue = [];
    for (const chunk of this.chunks.values()) {
      chunk.forEachAllocatedSection((section, sy) => {
        if (section.blockLightSourceCount === 0) return;
        const baseY = sy * CHUNK_SECTION_SIZE;
        section.forEachBlockLightSource((lx, ly, lz, id) => {
          const level = BLOCK_LIGHT_EMISSION[id] ?? 0;
          if (level <= 0) return;

          const x = chunk.cx * CHUNK_SIZE + lx;
          const y = baseY + ly;
          const z = chunk.cz * CHUNK_SIZE + lz;
          this.setLoadedBlockLight(x, y, z, level);
          queue.push({ x, y, z, level });
        });
      });
    }

    this.propagateLightQueue(queue, "block");
  }

  propagateLightQueue(queue, type) {
    for (let index = 0; index < queue.length; index += 1) {
      const { x, y, z, level } = queue[index];
      if (level <= 1) continue;

      for (const [dx, dy, dz] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        if (ny < 0 || ny >= WORLD_HEIGHT) continue;
        if (!this.hasLoadedLightSection(nx, ny, nz)) {
          this.enqueueLightBoundary(type, "increase", x, y, z, nx, ny, nz, level);
          continue;
        }
        if (!isLightTransparentBlock(this.getBlock(nx, ny, nz))) continue;

        const nextLevel = level - 1;
        const previous = type === "sky" ? this.getSkyLight(nx, ny, nz) : this.getBlockLight(nx, ny, nz);
        if (previous >= nextLevel) continue;

        if (type === "sky") {
          if (!this.setLoadedSkyLight(nx, ny, nz, nextLevel)) continue;
        } else if (!this.setLoadedBlockLight(nx, ny, nz, nextLevel)) {
          continue;
        }
        queue.push({ x: nx, y: ny, z: nz, level: nextLevel });
      }
    }
  }

  isLoadedColumn(x, z) {
    return Boolean(this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)));
  }

  getStoredSkyLight(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return 0;
    const chunk = this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    if (chunk) return chunk.getSkyLightLocal(localCoord(x), y, localCoord(z));
    return this.getChunkSectionRecordLight("sky", x, y, z);
  }

  setLoadedSkyLight(x, y, z, level) {
    const chunk = this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    if (!chunk?.getSection(sectionIndexForY(y))) return false;
    const changed = chunk.setSkyLightLocal(localCoord(x), y, localCoord(z), level, SectionDirtyFlag.RENDER | SectionDirtyFlag.SAVE);
    if (changed) this.markRenderDirtyForLightChange(x, y, z);
    return changed;
  }

  setLoadedBlockLight(x, y, z, level) {
    const chunk = this.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    if (!chunk?.getSection(sectionIndexForY(y))) return false;
    const changed = chunk.setBlockLightLocal(localCoord(x), y, localCoord(z), level, SectionDirtyFlag.RENDER | SectionDirtyFlag.SAVE);
    if (changed) this.markRenderDirtyForLightChange(x, y, z);
    return changed;
  }

  markRenderDirtyForLightChange(x, y, z) {
    for (let directionIndex = 0; directionIndex < LIGHT_DIRECTIONS.length; directionIndex += 1) {
      const direction = LIGHT_DIRECTIONS[directionIndex];
      const dx = direction[0];
      const dy = direction[1];
      const dz = direction[2];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT) continue;
      const chunk = this.getChunk(floorDiv(nx, CHUNK_SIZE), floorDiv(nz, CHUNK_SIZE));
      if (!chunk) continue;
      chunk.markSectionDirtyAt(ny, SectionDirtyFlag.RENDER, SectionDirtyReason.LIGHT);
    }
  }

  clearLightUpdateQueue() {
    this.lightUpdateQueue.length = 0;
    this.lightUpdateQueueRead = 0;
    this.queuedLightSections.clear();
    this.interactiveLightUpdateQueue.length = 0;
    this.interactiveLightUpdateQueueRead = 0;
    this.queuedInteractiveLightSections.clear();
    this.clearLocalLightQueues();
    this.clearLightBoundaryQueue();
    this.clearPendingLightSections();
  }

  dropLightQueueForChunk(cx, cz) {
    filterQueue(this, "lightUpdateQueue", "lightUpdateQueueRead", (entry) => {
      const keep = entry.cx !== cx || entry.cz !== cz;
      if (!keep) this.queuedLightSections.delete(lightQueueKey(entry.cx, entry.cz, entry.sy));
      return keep;
    });
    filterQueue(this, "interactiveLightUpdateQueue", "interactiveLightUpdateQueueRead", (entry) => {
      const keep = entry.cx !== cx || entry.cz !== cz;
      if (!keep) this.queuedInteractiveLightSections.delete(lightQueueKey(entry.cx, entry.cz, entry.sy));
      return keep;
    });
    this.clearPendingLightSectionsForChunk(cx, cz);
    filterQueue(this, "blockLightIncreaseQueue", "blockLightIncreaseQueueRead", (entry) => floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz);
    filterQueue(this, "blockLightRemovalQueue", "blockLightRemovalQueueRead", (entry) => floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz);
    filterQueue(this, "skyLightIncreaseQueue", "skyLightIncreaseQueueRead", (entry) => floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz);
    filterQueue(this, "skyLightRemovalQueue", "skyLightRemovalQueueRead", (entry) => floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz);
    filterQueue(this, "skyLightColumnQueue", "skyLightColumnQueueRead", (entry) => {
      const keep = floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz;
      if (!keep) this.queuedSkyLightColumns.delete(entry.key ?? columnKey(entry.x, entry.z));
      return keep;
    });
    filterQueue(this, "interactiveBlockLightIncreaseQueue", "interactiveBlockLightIncreaseQueueRead", (entry) => floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz);
    filterQueue(this, "interactiveBlockLightRemovalQueue", "interactiveBlockLightRemovalQueueRead", (entry) => floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz);
    filterQueue(this, "interactiveSkyLightIncreaseQueue", "interactiveSkyLightIncreaseQueueRead", (entry) => floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz);
    filterQueue(this, "interactiveSkyLightRemovalQueue", "interactiveSkyLightRemovalQueueRead", (entry) => floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz);
    filterQueue(this, "interactiveSkyLightColumnQueue", "interactiveSkyLightColumnQueueRead", (entry) => {
      const keep = floorDiv(entry.x, CHUNK_SIZE) !== cx || floorDiv(entry.z, CHUNK_SIZE) !== cz;
      if (!keep) this.queuedInteractiveSkyLightColumns.delete(entry.key ?? columnKey(entry.x, entry.z));
      return keep;
    });
    filterQueue(this, "lightBoundaryQueue", "lightBoundaryQueueRead", (entry) => {
      const sourceChunkMatches = floorDiv(entry.x, CHUNK_SIZE) === cx && floorDiv(entry.z, CHUNK_SIZE) === cz;
      const targetChunkMatches = floorDiv(entry.nx, CHUNK_SIZE) === cx && floorDiv(entry.nz, CHUNK_SIZE) === cz;
      const keep = !sourceChunkMatches && !targetChunkMatches;
      if (!keep) this.queuedLightBoundaries.delete(entry.key);
      return keep;
    });
    filterQueue(this, "interactiveLightBoundaryQueue", "interactiveLightBoundaryQueueRead", (entry) => {
      const sourceChunkMatches = floorDiv(entry.x, CHUNK_SIZE) === cx && floorDiv(entry.z, CHUNK_SIZE) === cz;
      const targetChunkMatches = floorDiv(entry.nx, CHUNK_SIZE) === cx && floorDiv(entry.nz, CHUNK_SIZE) === cz;
      const keep = !sourceChunkMatches && !targetChunkMatches;
      if (!keep) this.queuedLightBoundaries.delete(entry.key);
      return keep;
    });
    filterQueue(this, "deferredLightBoundaryQueue", "deferredLightBoundaryQueueRead", (entry) => {
      const sourceChunkMatches = floorDiv(entry.x, CHUNK_SIZE) === cx && floorDiv(entry.z, CHUNK_SIZE) === cz;
      const targetChunkMatches = floorDiv(entry.nx, CHUNK_SIZE) === cx && floorDiv(entry.nz, CHUNK_SIZE) === cz;
      const keep = !sourceChunkMatches && !targetChunkMatches;
      if (!keep) this.queuedLightBoundaries.delete(entry.key);
      return keep;
    });
  }

  clearLocalLightQueues() {
    this.blockLightIncreaseQueue.length = 0;
    this.blockLightIncreaseQueueRead = 0;
    this.blockLightRemovalQueue.length = 0;
    this.blockLightRemovalQueueRead = 0;
    this.skyLightIncreaseQueue.length = 0;
    this.skyLightIncreaseQueueRead = 0;
    this.skyLightRemovalQueue.length = 0;
    this.skyLightRemovalQueueRead = 0;
    this.skyLightColumnQueue.length = 0;
    this.skyLightColumnQueueRead = 0;
    this.queuedSkyLightColumns.clear();
    this.interactiveBlockLightIncreaseQueue.length = 0;
    this.interactiveBlockLightIncreaseQueueRead = 0;
    this.interactiveBlockLightRemovalQueue.length = 0;
    this.interactiveBlockLightRemovalQueueRead = 0;
    this.interactiveSkyLightIncreaseQueue.length = 0;
    this.interactiveSkyLightIncreaseQueueRead = 0;
    this.interactiveSkyLightRemovalQueue.length = 0;
    this.interactiveSkyLightRemovalQueueRead = 0;
    this.interactiveSkyLightColumnQueue.length = 0;
    this.interactiveSkyLightColumnQueueRead = 0;
    this.queuedInteractiveSkyLightColumns.clear();
  }

  clearLightBoundaryQueue() {
    this.lightBoundaryQueue.length = 0;
    this.lightBoundaryQueueRead = 0;
    this.interactiveLightBoundaryQueue.length = 0;
    this.interactiveLightBoundaryQueueRead = 0;
    this.deferredLightBoundaryQueue.length = 0;
    this.deferredLightBoundaryQueueRead = 0;
    this.queuedLightBoundaries.clear();
  }

  clearPendingLightSections() {
    for (const key of this.pendingLightSections) {
      const { cx, cz, sy } = parseChunkSectionKey(key);
      const chunk = this.getChunk(cx, cz);
      const section = chunk?.getSection(sy);
      if (!chunk || !section) continue;
      if (this.queuedLightSections.has(key) || this.queuedInteractiveLightSections.has(key)) {
        this.pendingLightSections.delete(key);
        continue;
      }
      section.clearDirty(SectionDirtyFlag.LIGHT);
      if (!chunk.hasDirtySections(SectionDirtyFlag.LIGHT)) {
        chunk.clearDirty(SectionDirtyFlag.LIGHT);
        chunk.markProvisionalMeshSectionsDirty?.(SectionDirtyReason.LIGHT);
        if (chunk.lifecycleState === ChunkLifecycleState.DECORATED) {
          chunk.setLifecycleState(ChunkLifecycleState.LIT);
        }
      } else {
        this.markSettledProvisionalMeshSectionDirty(chunk, sy);
      }
    }
    this.pendingLightSections.clear();
  }

  markSettledProvisionalMeshSectionDirty(chunk, sy) {
    if (!chunk || sy < 0 || sy >= CHUNK_SECTION_COUNT) return false;
    if (chunk.isSectionDirty?.(sy, SectionDirtyFlag.LIGHT)) return false;
    if (!chunk.clearProvisionalMeshSections?.([sy])) return false;
    chunk.markSectionDirty(sy, SectionDirtyFlag.RENDER, SectionDirtyReason.LIGHT);
    return true;
  }

  clearPendingLightSectionsForChunk(cx, cz) {
    for (const key of [...this.pendingLightSections]) {
      const entry = parseChunkSectionKey(key);
      if (entry.cx !== cx || entry.cz !== cz) continue;

      const chunk = this.getChunk(entry.cx, entry.cz);
      const section = chunk?.getSection(entry.sy);
      if (section) section.clearDirty(SectionDirtyFlag.LIGHT);
      if (chunk && !chunk.hasDirtySections(SectionDirtyFlag.LIGHT)) chunk.clearDirty(SectionDirtyFlag.LIGHT);
      this.pendingLightSections.delete(key);
    }
  }

  getInactiveLightBoundaryCount() {
    let skipped = this.getDeferredLightBoundaryQueueSize();
    for (const [queue, readIndex] of [
      [this.interactiveLightBoundaryQueue, this.interactiveLightBoundaryQueueRead || 0],
      [this.lightBoundaryQueue, this.lightBoundaryQueueRead || 0],
    ]) {
      for (let index = readIndex; index < queue.length; index += 1) {
        if (this.lightBoundaryTakeState(queue[index]) === "skip") skipped += 1;
      }
    }
    return skipped;
  }

  getHardScopeLightBoundaryCount() {
    let count = 0;
    for (const [queue, readIndex] of [
      [this.interactiveLightBoundaryQueue, this.interactiveLightBoundaryQueueRead || 0],
      [this.lightBoundaryQueue, this.lightBoundaryQueueRead || 0],
      [this.deferredLightBoundaryQueue, this.deferredLightBoundaryQueueRead || 0],
    ]) {
      for (let index = readIndex; index < queue.length; index += 1) {
        if (lightBoundaryHasHardScopeChunk(this, queue[index])) count += 1;
      }
    }
    return count;
  }

  getLightStats({ includeExpensive = true, out = null } = {}) {
    let dirtyChunks = this.lastLightStats?.dirtyChunks ?? 0;
    let dirtySections = this.lastLightStats?.dirtySections ?? 0;
    let inactiveBoundaryQueue = this.lastLightStats?.inactiveBoundaryQueue ?? 0;
    let lightSourceListSize = this.lastLightStats?.lightSourceListSize ?? 0;

    if (includeExpensive) {
      dirtyChunks = 0;
      dirtySections = 0;
      for (const chunk of this.chunks.values()) {
        if (chunk.lightDirty) dirtyChunks += 1;
        chunk.forEachAllocatedSection((section) => {
          if (section.lightDirty) dirtySections += 1;
        });
      }
      inactiveBoundaryQueue = this.getInactiveLightBoundaryCount();
      lightSourceListSize = this.getLightSourceListSize();
    }

    const stats = out ?? {};
    stats.queue = this.getLightQueueSize({ exactSkyColumns: includeExpensive });
    stats.requiredVisibleQueue = this.countLightQueueWorkByChunkLane(CHUNK_WORK_LANE_REQUIRED_VISIBLE, { exactSkyColumns: includeExpensive });
    stats.preloadQueue = this.countLightQueueWorkByChunkLane(CHUNK_WORK_LANE_PRELOAD, { exactSkyColumns: includeExpensive });
    stats.interactiveQueue = this.getLightQueueSize({ exactSkyColumns: includeExpensive, lane: LIGHT_QUEUE_INTERACTIVE });
    stats.backgroundQueue = this.getLightQueueSize({ exactSkyColumns: includeExpensive, lane: LIGHT_QUEUE_BACKGROUND });
    stats.interactiveSectionQueue = activeQueueLength(this.interactiveLightUpdateQueue, this.interactiveLightUpdateQueueRead);
    stats.backgroundSectionQueue = activeQueueLength(this.lightUpdateQueue, this.lightUpdateQueueRead);
    stats.sectionQueue = stats.interactiveSectionQueue + stats.backgroundSectionQueue;
    stats.interactiveBlockQueue =
      activeQueueLength(this.interactiveBlockLightIncreaseQueue, this.interactiveBlockLightIncreaseQueueRead) +
      activeQueueLength(this.interactiveBlockLightRemovalQueue, this.interactiveBlockLightRemovalQueueRead);
    stats.backgroundBlockQueue =
      activeQueueLength(this.blockLightIncreaseQueue, this.blockLightIncreaseQueueRead) +
      activeQueueLength(this.blockLightRemovalQueue, this.blockLightRemovalQueueRead);
    stats.blockQueue = stats.interactiveBlockQueue + stats.backgroundBlockQueue;
    stats.interactiveSkyQueue = activeQueueLength(this.interactiveSkyLightIncreaseQueue, this.interactiveSkyLightIncreaseQueueRead) +
      activeQueueLength(this.interactiveSkyLightRemovalQueue, this.interactiveSkyLightRemovalQueueRead) +
      (includeExpensive
        ? this.getQueuedSkyColumnNodeCount(LIGHT_QUEUE_INTERACTIVE)
        : activeQueueLength(this.interactiveSkyLightColumnQueue, this.interactiveSkyLightColumnQueueRead));
    stats.backgroundSkyQueue = activeQueueLength(this.skyLightIncreaseQueue, this.skyLightIncreaseQueueRead) +
      activeQueueLength(this.skyLightRemovalQueue, this.skyLightRemovalQueueRead) +
      (includeExpensive
        ? this.getQueuedSkyColumnNodeCount(LIGHT_QUEUE_BACKGROUND)
        : activeQueueLength(this.skyLightColumnQueue, this.skyLightColumnQueueRead));
    stats.skyQueue = stats.interactiveSkyQueue + stats.backgroundSkyQueue;
    stats.sectionLightQueue = stats.sectionQueue;
    stats.localBlockQueue = stats.blockQueue;
    stats.localSkyQueue = stats.skyQueue;
    stats.skyColumnQueue = activeQueueLength(this.skyLightColumnQueue, this.skyLightColumnQueueRead) +
      activeQueueLength(this.interactiveSkyLightColumnQueue, this.interactiveSkyLightColumnQueueRead);
    stats.interactiveSkyColumnQueue = activeQueueLength(this.interactiveSkyLightColumnQueue, this.interactiveSkyLightColumnQueueRead);
    stats.backgroundSkyColumnQueue = activeQueueLength(this.skyLightColumnQueue, this.skyLightColumnQueueRead);
    stats.activeBoundaryQueue = this.getLightBoundaryQueueSize();
    stats.interactiveBoundaryQueue = this.getLightBoundaryQueueSize(LIGHT_QUEUE_INTERACTIVE);
    stats.backgroundBoundaryQueue = this.getLightBoundaryQueueSize(LIGHT_QUEUE_BACKGROUND);
    stats.deferredBoundaryQueue = this.getDeferredLightBoundaryQueueSize();
    stats.boundaryQueue = stats.activeBoundaryQueue;
    stats.boundaryHardScopeQueue = this.getHardScopeLightBoundaryCount();
    stats.inactiveBoundaryQueue = inactiveBoundaryQueue;
    stats.lightSourceListSize = lightSourceListSize;
    stats.staleBoundaryEntries = this.staleLightBoundaryEntries;
    stats.skippedInactiveTotal = this.skippedInactiveLightEntries;
    stats.localPropagationRuns = this.localLightPropagationRuns;
    stats.fullRecoveryRelights = this.fullRecoveryRelights;
    stats.fullRecoveryRelightReason = this.lastFullRecoveryRelightReason;
    stats.dirtyChunks = dirtyChunks;
    stats.dirtySections = dirtySections;
    stats.processed = this.lastLightStats?.processed ?? 0;
    stats.processedNodes = this.lastLightStats?.processedNodes ?? 0;
    stats.processedSections = this.lastLightStats?.processedSections ?? 0;
    stats.processedBlockNodes = this.lastLightStats?.processedBlockNodes ?? 0;
    stats.processedSkyNodes = this.lastLightStats?.processedSkyNodes ?? 0;
    stats.processedInteractive = this.lastLightStats?.processedInteractive ?? 0;
    stats.processedBackground = this.lastLightStats?.processedBackground ?? 0;
    stats.processedRequiredVisible = this.lastLightStats?.processedRequiredVisible ?? 0;
    stats.processedBoundaryRequired = this.lastLightStats?.processedBoundaryRequired ?? 0;
    stats.processedDirtySaveConsistency = this.lastLightStats?.processedDirtySaveConsistency ?? 0;
    stats.processedNonCritical = this.lastLightStats?.processedNonCritical ?? 0;
    stats.processedPreload = this.lastLightStats?.processedPreload ?? 0;
    stats.processedInteractiveNodes = this.lastLightStats?.processedInteractiveNodes ?? 0;
    stats.processedBackgroundNodes = this.lastLightStats?.processedBackgroundNodes ?? 0;
    stats.skippedInactive = this.lastLightStats?.skippedInactive ?? 0;
    stats.skippedPreload = this.lastLightStats?.skippedPreload ?? 0;
    stats.skippedRetained = this.lastLightStats?.skippedRetained ?? 0;
    stats.boundaryHardScopeRuns = this.lastLightStats?.boundaryHardScopeRuns ?? 0;
    return stats;
  }

  getEditRenderLatencyStats({ out = null } = {}) {
    const stats = out ?? {};
    stats.editCount = 0;
    stats.pendingChunks = 0;
    stats.lightReadyCount = 0;
    stats.meshQueuedCount = 0;
    stats.meshUploadedCount = 0;
    stats.completedCount = 0;
    stats.lastEditTimeMs = 0;
    stats.lastEditFrame = 0;
    stats.lastLightReadyTimeMs = null;
    stats.lastLightReadyFrame = null;
    stats.lastMeshQueuedTimeMs = null;
    stats.lastMeshQueuedFrame = null;
    stats.lastMeshUploadedTimeMs = null;
    stats.lastMeshUploadedFrame = null;
    stats.lastTotalLatencyMs = 0;
    stats.lastTotalLatencyFrames = 0;
    stats.maxTotalLatencyMs = 0;
    stats.maxTotalLatencyFrames = 0;
    stats.oldestPendingAgeMs = 0;
    stats.trackedChunks = this.editRenderLatencyChunks.size;

    const now = currentWorldTimeMs();
    for (const chunk of this.editRenderLatencyChunks) {
      const chunkStats = chunk?.getEditRenderLatencyStats?.(now);
      if (!chunkStats) continue;
      stats.editCount += chunkStats.editCount;
      stats.pendingChunks += chunkStats.pending;
      stats.lightReadyCount += chunkStats.lightReadyCount;
      stats.meshQueuedCount += chunkStats.meshQueuedCount;
      stats.meshUploadedCount += chunkStats.meshUploadedCount;
      stats.completedCount += chunkStats.completedCount;
      stats.maxTotalLatencyMs = Math.max(stats.maxTotalLatencyMs, chunkStats.maxTotalLatencyMs);
      stats.maxTotalLatencyFrames = Math.max(stats.maxTotalLatencyFrames, chunkStats.maxTotalLatencyFrames);
      stats.oldestPendingAgeMs = Math.max(stats.oldestPendingAgeMs, chunkStats.pendingAgeMs);
      if (chunkStats.lastEditTimeMs >= stats.lastEditTimeMs) {
        stats.lastEditTimeMs = chunkStats.lastEditTimeMs;
        stats.lastEditFrame = chunkStats.lastEditFrame;
      }
      if (chunkStats.lightReadyTimeMs != null && (
        stats.lastLightReadyTimeMs == null || chunkStats.lightReadyTimeMs >= stats.lastLightReadyTimeMs
      )) {
        stats.lastLightReadyTimeMs = chunkStats.lightReadyTimeMs;
        stats.lastLightReadyFrame = chunkStats.lightReadyFrame;
      }
      if (chunkStats.meshQueuedTimeMs != null && (
        stats.lastMeshQueuedTimeMs == null || chunkStats.meshQueuedTimeMs >= stats.lastMeshQueuedTimeMs
      )) {
        stats.lastMeshQueuedTimeMs = chunkStats.meshQueuedTimeMs;
        stats.lastMeshQueuedFrame = chunkStats.meshQueuedFrame;
      }
      if (chunkStats.meshUploadedTimeMs != null && (
        stats.lastMeshUploadedTimeMs == null || chunkStats.meshUploadedTimeMs >= stats.lastMeshUploadedTimeMs
      )) {
        stats.lastMeshUploadedTimeMs = chunkStats.meshUploadedTimeMs;
        stats.lastMeshUploadedFrame = chunkStats.meshUploadedFrame;
        stats.lastTotalLatencyMs = chunkStats.lastTotalLatencyMs;
        stats.lastTotalLatencyFrames = chunkStats.lastTotalLatencyFrames;
      }
    }

    return stats;
  }

  getLightSourceListSize() {
    let total = 0;
    for (const chunk of this.chunks.values()) {
      chunk.forEachAllocatedSection((section) => {
        total += section.blockLightSourceCount;
      });
    }
    return total;
  }

  getSaveStats({ refresh = true } = {}) {
    if (refresh) this.refreshSaveQueue();
    const ageStats = this.getSaveQueueAgeStats();
    return {
      ...this.lastSaveStats,
      ...ageStats,
      queue: this.saveQueue.length,
      inFlightRecords: this.inFlightSaveSections.size,
      inFlightBytes: this.getInFlightSaveBytes(),
    };
  }

  getQueueWorkStats() {
    return { ...this.lastQueueWorkStats };
  }

  getUnloadStats() {
    return { ...this.lastUnloadStats };
  }

  recordLastGenerationArtifactStats(chunk) {
    const artifact = chunk?.generationArtifacts;
    this.lastGenerationArtifactStats = createGenerationArtifactStats();
    if (!artifact) return this.lastGenerationArtifactStats;

    this.lastGenerationArtifactStats.stageTimings = cloneGenerationStageTimings(artifact.stageTimings);
    this.lastGenerationArtifactStats.worldgenSettings = { ...this.worldgenSettings };
    this.lastGenerationArtifactStats.payloadBytes = generationArtifactsPayloadBytes(artifact);
    this.lastGenerationArtifactStats.generatedPayloadBytes = this.lastGenerationArtifactStats.payloadBytes;
    this.lastGenerationArtifactStats.artifacts = {
      oreCandidates: artifact.oreCandidates.length,
      decorationCandidates: artifact.decorationCandidates.length / DECORATION_CANDIDATE_STRIDE,
      structureCandidates: artifact.structureCandidates.length / STRUCTURE_CANDIDATE_STRIDE,
      lightSourceCandidates: artifact.lightSourceCandidates.length,
    };
    return this.lastGenerationArtifactStats;
  }

  getGenerationArtifactStats() {
    return {
      stageTimings: cloneGenerationStageTimings(this.lastGenerationArtifactStats.stageTimings),
      worldgenSettings: { ...this.lastGenerationArtifactStats.worldgenSettings },
      payloadBytes: this.lastGenerationArtifactStats.payloadBytes,
      generatedPayloadBytes: this.lastGenerationArtifactStats.generatedPayloadBytes,
      artifacts: { ...this.lastGenerationArtifactStats.artifacts },
    };
  }

  getPostTerrainGenerationStats() {
    const stats = createPostTerrainStats();
    for (const chunk of this.chunks.values()) {
      mergePostTerrainStats(stats, chunk.postTerrainStats);
    }
    return stats;
  }

  getChunkLifecycleStats() {
    this.refreshSaveQueue();

    const states = Object.fromEntries(
      Object.values(ChunkLifecycleState).map((state) => [state, 0]),
    );
    states[ChunkLifecycleState.REQUESTED] = this.queuedGenerationChunks.size;
    let meshingQueue = 0;
    let unloadingQueue = 0;
    const dirtySections = {
      render: 0,
      light: 0,
      save: 0,
      simulation: 0,
    };
    const dirtyReasons = {};

    for (const chunk of this.chunks.values()) {
      states[chunk.lifecycleState] = (states[chunk.lifecycleState] ?? 0) + 1;
      if (chunk.lifecycleState === ChunkLifecycleState.UNLOADING) unloadingQueue += 1;
      const sectionStats = chunk.getDirtySectionStats();
      dirtySections.render += sectionStats.byFlag.render;
      dirtySections.light += sectionStats.byFlag.light;
      dirtySections.save += sectionStats.byFlag.save;
      dirtySections.simulation += sectionStats.byFlag.simulation;
      for (const [reason, count] of Object.entries(sectionStats.reasons)) {
        dirtyReasons[reason] = (dirtyReasons[reason] ?? 0) + count;
      }
      if (
        (chunk.dirty || !chunk.renderState) &&
        !chunk.lightDirty &&
        isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.LIT)
      ) {
        meshingQueue += 1;
      }
    }

    const generationRequiredVisible = countChunkQueueEntriesByLane(
      this.generationQueue,
      CHUNK_WORK_LANE_REQUIRED_VISIBLE,
    );
    const generationPreload = countChunkQueueEntriesByLane(
      this.generationQueue,
      CHUNK_WORK_LANE_PRELOAD,
    );
    const generationTotalRequiredVisible = countChunkQueueEntriesByLane(
      this.queuedGenerationChunks.values(),
      CHUNK_WORK_LANE_REQUIRED_VISIBLE,
    );
    const generationTotalPreload = countChunkQueueEntriesByLane(
      this.queuedGenerationChunks.values(),
      CHUNK_WORK_LANE_PRELOAD,
    );
    const decorationRequiredVisible = countChunkQueueEntriesByLane(
      this.decorationQueue,
      CHUNK_WORK_LANE_REQUIRED_VISIBLE,
    );
    const decorationPreload = countChunkQueueEntriesByLane(
      this.decorationQueue,
      CHUNK_WORK_LANE_PRELOAD,
    );
    const lightStats = this.getLightStats({ includeExpensive: false });

    return {
      states,
      queues: {
        generation: this.generationQueue.length,
        generationInFlight: Math.max(0, this.queuedGenerationChunks.size - this.generationQueue.length),
        generationRequiredVisible,
        generationPreload,
        generationInFlightRequiredVisible: Math.max(0, generationTotalRequiredVisible - generationRequiredVisible),
        generationInFlightPreload: Math.max(0, generationTotalPreload - generationPreload),
        decoration: this.decorationQueue.length,
        decorationRequiredVisible,
        decorationPreload,
        decorationInFlight: 0,
        lighting: lightStats.queue,
        lightingRequiredVisible: lightStats.requiredVisibleQueue,
        lightingPreload: lightStats.preloadQueue,
        lightingInFlight: 0,
        meshing: meshingQueue,
        meshingInFlight: 0,
        saving: this.saveQueue.length,
        savingInFlight: this.inFlightSaveSections.size,
        unloading: unloadingQueue,
        unloadingInFlight: 0,
        scheduledBlockTicks: this.scheduledBlockTickQueue.length,
      },
      dirtySections,
      dirtyReasons,
      processed: this.getQueueWorkStats(),
      unload: this.getUnloadStats(),
      save: this.getSaveStats({ refresh: false }),
      postTerrain: this.getPostTerrainGenerationStats(),
      generationArtifacts: this.getGenerationArtifactStats(),
    };
  }

  getSectionAllocationStats() {
    const stats = {
      possible: this.chunks.size * CHUNK_SECTION_COUNT,
      loaded: 0,
      empty: 0,
      skippedEmpty: 0,
      allocatedBytes: 0,
      allocations: 0,
      prunes: 0,
      skippedEmptyPayloads: 0,
    };

    for (const chunk of this.chunks.values()) {
      stats.loaded += chunk.allocatedSectionCount;
      stats.empty += chunk.emptyAllocatedSectionCount;
      const allocationStats = chunk.getSectionAllocationStats?.() ?? {};
      stats.allocations += allocationStats.allocations ?? 0;
      stats.prunes += allocationStats.prunes ?? 0;
      stats.skippedEmptyPayloads += allocationStats.skippedEmptyPayloads ?? 0;
    }

    stats.skippedEmpty = Math.max(0, stats.possible - stats.loaded);
    stats.allocatedBytes = stats.loaded * CHUNK_SECTION_BUFFER_BYTES;
    return stats;
  }

  isCollidable(x, y, z) {
    const state = this.getBlockState(x, y, z);
    if (state.id === BlockId.OAK_DOOR && isMetadataBitSet(state.metadata, DOOR_OPEN_METADATA)) {
      return false;
    }
    return isBlockCollidable(state.id);
  }

  getFluidContactForAabb(minX, minY, minZ, maxX, maxY, maxZ) {
    const contact = {
      inWater: false,
      inLava: false,
      fluidDrag: 1,
      lavaContact: false,
    };

    const startX = Math.floor(minX);
    const endX = Math.ceil(maxX) - 1;
    const startY = Math.max(0, Math.floor(minY));
    const endY = Math.min(WORLD_HEIGHT - 1, Math.ceil(maxY) - 1);
    const startZ = Math.floor(minZ);
    const endZ = Math.ceil(maxZ) - 1;

    for (let y = startY; y <= endY; y += 1) {
      for (let z = startZ; z <= endZ; z += 1) {
        for (let x = startX; x <= endX; x += 1) {
          const id = this.getBlock(x, y, z);
          if (id === BlockId.WATER) contact.inWater = true;
          if (id === BlockId.LAVA) {
            contact.inLava = true;
            contact.lavaContact = true;
          }
        }
      }
    }

    if (contact.inLava) contact.fluidDrag = 0.35;
    else if (contact.inWater) contact.fluidDrag = 0.55;
    return contact;
  }

  getSpawnPosition() {
    const evaluation = this.findSpawnCandidate();
    const selected = evaluation.selected;
    return [selected.x + 0.5, selected.y, selected.z + 0.5];
  }

  getSpawnStats() {
    return cloneSpawnEvaluation(this.findSpawnCandidate());
  }

  findSpawnCandidate({
    originX = 0,
    originZ = 0,
    searchRadius = SPAWN_SEARCH_RADIUS,
    searchStep = SPAWN_SEARCH_STEP,
  } = {}) {
    const cached = this.spawnEvaluation;
    if (
      cached &&
      cached.originX === originX &&
      cached.originZ === originZ &&
      cached.searchRadius === searchRadius &&
      cached.searchStep === searchStep
    ) {
      return cached;
    }

    const stats = createSpawnEvaluation({
      seed: this.seed,
      originX,
      originZ,
      searchRadius,
      searchStep,
    });
    let best = null;
    let leastBadDry = null;
    let leastBad = null;
    const context = {
      heightCache: new Map(),
      biomeCache: new Map(),
    };
    const evaluateAt = (x, z) => {
      const evaluated = this.evaluateSpawnCandidate(x, z, originX, originZ, context);
      stats.evaluated += 1;
      if (evaluated.accepted) {
        stats.accepted += 1;
        if (!best || evaluated.candidate.score < best.score) best = evaluated.candidate;
      } else {
        stats.rejected += 1;
        stats.rejectionReasons[evaluated.reason] = (stats.rejectionReasons[evaluated.reason] ?? 0) + 1;
        if (
          isDrySpawnCandidate(evaluated.candidate) &&
          (!leastBadDry || evaluated.candidate.score < leastBadDry.score)
        ) {
          leastBadDry = evaluated.candidate;
        }
        if (!leastBad || evaluated.candidate.score < leastBad.score) leastBad = evaluated.candidate;
      }
    };

    for (let radius = 0; radius <= searchRadius; radius += searchStep) {
      stats.completedRadius = radius;
      if (radius === 0) {
        evaluateAt(originX, originZ);
      } else {
        for (let offset = -radius; offset <= radius; offset += searchStep) {
          evaluateAt(originX + offset, originZ - radius);
          evaluateAt(originX + offset, originZ + radius);
          if (offset !== -radius && offset !== radius) {
            evaluateAt(originX - radius, originZ + offset);
            evaluateAt(originX + radius, originZ + offset);
          }
        }
      }
      if (best && stats.accepted >= SPAWN_ACCEPTED_SAMPLE_TARGET && radius >= SPAWN_MIN_SEARCH_RADIUS) break;
    }

    stats.selected = best ?? leastBadDry ?? leastBad ?? this.fallbackSpawnCandidate(originX, originZ);
    stats.fallback = !best;
    this.spawnEvaluation = stats;
    return stats;
  }

  evaluateSpawnCandidate(x, z, originX = 0, originZ = 0, context = null) {
    const biomeId = this.spawnCachedBiomeIdAt(context, x, z);
    const biome = getBiome(biomeId);
    const category = getBiomeCategory(biomeId);
    const height = this.spawnCachedHeightAt(context, x, z);
    let ground = null;
    let localSlope = 0;
    let footprint = { clearanceColumns: 0, maxDelta: 0 };
    let waterDistance = SPAWN_NEARBY_WATER_RADIUS + 1;
    let carverRisk = { cave: false, ravine: false };
    let treeCoverRisk = denseSpawnBiomePenalty(biomeId);
    let postTerrainGroundId = BlockId.AIR;
    let waterSafe = false;
    let postTerrainClearanceOk = false;
    const distanceFromOrigin = Math.hypot(x - originX, z - originZ);

    let reason = null;
    const commonLandBiome = isCommonSpawnLandBiome(biomeId);
    if (height <= SEA_LEVEL) reason = "water";
    else if (!commonLandBiome) reason = "biome";

    if (reason !== "water") {
      ground = this.findSpawnGroundAt(x, z, height, biomeId);
      if (!ground && !reason) reason = "ground";
    }

    const groundY = ground?.groundY ?? height;
    if (ground) {
      waterDistance = this.nearestSpawnFluidDistance(x, z, groundY, SPAWN_NEARBY_WATER_RADIUS, context);
      waterSafe = groundY > SEA_LEVEL && waterDistance >= SPAWN_MIN_WATER_DISTANCE;
      if (!waterSafe && !reason) reason = "water";
    }

    if (ground && waterSafe) {
      localSlope = this.spawnLocalSlopeAt(x, z, height, context);
      if (localSlope > SPAWN_MAX_LOCAL_SLOPE && !reason) reason = "slope";
    }

    if (ground && waterSafe) {
      footprint = this.spawnFootprintAt(x, z, groundY, context);
      if (
        (footprint.maxDelta > SPAWN_MAX_FOOTPRINT_DELTA ||
          footprint.clearanceColumns < SPAWN_MIN_CLEARANCE_COLUMNS) &&
        !reason
      ) {
        reason = "clearance";
      }
    }

    if (ground && waterSafe) {
      carverRisk = this.spawnCarverRiskAt(x, z, groundY, context);
      if (carverRisk.ravine && !reason) reason = "ravine";
      else if (carverRisk.cave && !reason) reason = "cave";
    }

    if (ground && waterSafe) {
      const clearance = this.spawnPostTerrainClearanceAt(x, z, groundY);
      postTerrainGroundId = clearance.groundBlockId;
      postTerrainClearanceOk = clearance.ok;
      if (clearance.reason === "water") waterSafe = false;
      if (!clearance.ok && !reason) reason = clearance.reason;
    }

    if (ground && waterSafe) {
      treeCoverRisk = this.spawnTreeCoverRiskAt(x, z, groundY, context);
      if (treeCoverRisk > 0 && !reason) reason = "clearance";
    }

    const candidate = {
      x,
      z,
      y: groundY + 2,
      groundY,
      height,
      groundBlockId: postTerrainGroundId || ground?.id || BlockId.AIR,
      biomeId,
      biomeKey: biome.key,
      biomeCategory: category,
      localSlope,
      footprintDelta: footprint.maxDelta,
      clearanceColumns: footprint.clearanceColumns,
      waterDistance,
      caveRisk: carverRisk.cave,
      ravineRisk: carverRisk.ravine,
      treeCoverRisk,
      waterSafe,
      postTerrainClearanceOk,
      distanceFromOrigin,
      score: 0,
    };

    candidate.score = spawnCandidateScore(candidate, reason);
    return {
      accepted: reason == null,
      reason: reason ?? "accepted",
      candidate,
    };
  }

  fallbackSpawnCandidate(x, z) {
    const height = this.heightAt(x, z);
    const biomeId = this.computeBiomeIdAt(x, z);
    const groundBlockId = this.postTerrainFeatureBlockAt(x, height, z);
    const waterDistance = this.nearestSpawnFluidDistance(x, z, height, SPAWN_NEARBY_WATER_RADIUS);
    const clearance = this.spawnPostTerrainClearanceAt(x, z, height);
    return {
      x,
      z,
      y: height + 2,
      groundY: height,
      height,
      groundBlockId,
      biomeId,
      biomeKey: getBiome(biomeId).key,
      biomeCategory: getBiomeCategory(biomeId),
      localSlope: this.spawnLocalSlopeAt(x, z, height),
      footprintDelta: 0,
      clearanceColumns: 0,
      waterDistance,
      caveRisk: false,
      ravineRisk: false,
      treeCoverRisk: 0,
      waterSafe: height > SEA_LEVEL &&
        waterDistance >= SPAWN_MIN_WATER_DISTANCE &&
        !isSpawnFluidBlock(groundBlockId) &&
        clearance.ok,
      postTerrainClearanceOk: clearance.ok,
      distanceFromOrigin: 0,
      score: Number.POSITIVE_INFINITY,
    };
  }

  spawnCachedHeightAt(context, x, z) {
    if (!context) return this.heightAt(x, z);
    const column = normalizeWorldColumnCoords(x, z);
    if (!column) return SEA_LEVEL;
    const key = columnKey(column.x, column.z);
    if (!context.heightCache.has(key)) context.heightCache.set(key, this.heightAt(column.x, column.z));
    return context.heightCache.get(key);
  }

  spawnCachedBiomeIdAt(context, x, z) {
    if (!context) return this.computeBiomeIdAt(x, z);
    const column = normalizeWorldColumnCoords(x, z);
    if (!column) return DEFAULT_BIOME_ID;
    const key = columnKey(column.x, column.z);
    if (!context.biomeCache.has(key)) context.biomeCache.set(key, this.computeBiomeIdAt(column.x, column.z));
    return context.biomeCache.get(key);
  }

  spawnSurfaceBlockAt(x, y, z, height, biomeId) {
    if (y < 0 || y >= WORLD_HEIGHT) return BlockId.AIR;
    const baseId = this.baseTerrainBlockForColumn(y, height);
    return this.surfaceReplacementBlockForColumn(x, y, z, height, biomeId, baseId);
  }

  findSpawnGroundAt(x, z, height = this.heightAt(x, z), biomeId = this.computeBiomeIdAt(x, z)) {
    const maxY = Math.min(WORLD_HEIGHT - 3, height);
    const minY = Math.max(1, height - 18);
    for (let y = maxY; y >= minY; y -= 1) {
      const id = this.spawnSurfaceBlockAt(x, y, z, height, biomeId);
      if (!isSpawnGroundBlock(id)) continue;
      if (!isSpawnPassableBlock(this.spawnSurfaceBlockAt(x, y + 1, z, height, biomeId))) continue;
      if (!isSpawnPassableBlock(this.spawnSurfaceBlockAt(x, y + 2, z, height, biomeId))) continue;
      return { groundY: y, id };
    }
    return null;
  }

  spawnLocalSlopeAt(x, z, height = this.heightAt(x, z), context = null) {
    let slope = 0;
    for (let dz = -2; dz <= 2; dz += 2) {
      for (let dx = -2; dx <= 2; dx += 2) {
        if (dx === 0 && dz === 0) continue;
        const distance = Math.max(Math.abs(dx), Math.abs(dz));
        const neighborHeight = this.spawnCachedHeightAt(context, x + dx, z + dz);
        slope = Math.max(slope, Math.abs(height - neighborHeight) / distance);
      }
    }
    return slope;
  }

  spawnFootprintAt(x, z, groundY, context = null) {
    let clearanceColumns = 0;
    let maxDelta = 0;

    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const sampleX = x + dx;
        const sampleZ = z + dz;
        const height = this.spawnCachedHeightAt(context, sampleX, sampleZ);
        const biomeId = this.spawnCachedBiomeIdAt(context, sampleX, sampleZ);
        const ground = this.findSpawnGroundAt(sampleX, sampleZ, height, biomeId);
        if (!ground) {
          maxDelta = Math.max(maxDelta, SPAWN_MAX_FOOTPRINT_DELTA + 1);
          continue;
        }
        const delta = Math.abs(ground.groundY - groundY);
        maxDelta = Math.max(maxDelta, delta);
        if (delta <= 1) clearanceColumns += 1;
      }
    }

    return { clearanceColumns, maxDelta };
  }

  nearestSpawnFluidDistance(x, z, groundY, radius, context = null) {
    let nearest = Infinity;
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const distance = Math.hypot(dx, dz);
        if (distance > radius || distance >= nearest) continue;
        if (this.hasSpawnSurfaceFluidAt(x + dx, z + dz, groundY, context)) nearest = distance;
      }
    }
    return Number.isFinite(nearest) ? nearest : radius + 1;
  }

  hasSpawnSurfaceFluidAt(x, z, groundY, context = null) {
    const height = this.spawnCachedHeightAt(context, x, z);
    const biomeId = this.spawnCachedBiomeIdAt(context, x, z);
    if (height <= SEA_LEVEL && isSpawnFluidBlock(this.spawnSurfaceBlockAt(x, SEA_LEVEL, z, height, biomeId))) return true;

    const minY = Math.max(1, Math.min(height, groundY) - 2);
    const maxY = Math.min(WORLD_HEIGHT - 2, Math.max(height, groundY) + 2);
    for (let y = minY; y <= maxY; y += 1) {
      if (isSpawnFluidBlock(this.spawnSurfaceBlockAt(x, y, z, height, biomeId))) return true;
    }
    return false;
  }

  spawnCarverRiskAt(x, z, groundY, context = null) {
    const risk = { cave: false, ravine: false };
    for (let dz = -SPAWN_CARVER_RISK_RADIUS; dz <= SPAWN_CARVER_RISK_RADIUS; dz += SPAWN_CARVER_RISK_RADIUS) {
      for (let dx = -SPAWN_CARVER_RISK_RADIUS; dx <= SPAWN_CARVER_RISK_RADIUS; dx += SPAWN_CARVER_RISK_RADIUS) {
        const sampleX = x + dx;
        const sampleZ = z + dz;
        const height = this.spawnCachedHeightAt(context, sampleX, sampleZ);
        const minY = Math.max(CAVE_MIN_Y + 1, groundY - SPAWN_CARVER_RISK_DEPTH);
        const maxY = Math.min(height, groundY + 1);
        for (let y = minY; y <= maxY; y += 2) {
          if (this.ravineCarveAt(sampleX, y, sampleZ, height)) risk.ravine = true;
          else if (this.caveCarveAt(sampleX, y, sampleZ, height)) risk.cave = true;
          if (risk.cave && risk.ravine) return risk;
        }
      }
    }
    return risk;
  }

  spawnPostTerrainClearanceAt(x, z, groundY) {
    const groundBlockId = this.postTerrainFeatureBlockAt(x, groundY, z);
    if (isSpawnFluidBlock(groundBlockId)) {
      return { ok: false, reason: "water", groundBlockId };
    }
    if (!isSpawnGroundBlock(groundBlockId)) {
      return { ok: false, reason: "ground", groundBlockId };
    }
    const footId = this.postTerrainFeatureBlockAt(x, groundY + 1, z);
    if (isSpawnFluidBlock(footId)) {
      return { ok: false, reason: "water", groundBlockId };
    }
    if (!isSpawnPassableBlock(footId)) {
      return { ok: false, reason: "clearance", groundBlockId };
    }
    const headId = this.postTerrainFeatureBlockAt(x, groundY + 2, z);
    if (isSpawnFluidBlock(headId)) {
      return { ok: false, reason: "water", groundBlockId };
    }
    if (!isSpawnPassableBlock(headId)) {
      return { ok: false, reason: "clearance", groundBlockId };
    }
    return { ok: true, reason: null, groundBlockId };
  }

  spawnTreeCoverRiskAt(x, z, groundY = this.heightAt(x, z), context = null) {
    let risk = denseSpawnBiomePenalty(this.spawnCachedBiomeIdAt(context, x, z));
    for (let oz = -4; oz <= 4; oz += 2) {
      for (let ox = -4; ox <= 4; ox += 2) {
        const originX = x + ox;
        const originZ = z + oz;
        if (!spawnTreeCandidateAt(this.seed, originX, originZ, this.spawnCachedBiomeIdAt(context, originX, originZ))) continue;
        const treeGroundY = this.spawnCachedHeightAt(context, originX, originZ);
        if (Math.abs(treeGroundY - groundY) > 3) continue;
        risk += 1;
      }
    }
    return risk;
  }

  loadChunkSectionRecords(records, {
    markDirty = false,
    skipExistingChunks = false,
    skipDirtyRecords = false,
  } = {}) {
    const result = { loaded: 0, skipped: 0 };
    for (const record of normalizeSavedChunkSections(records)) {
      if (this.addChunkSectionRecord(record, { markDirty, skipExistingChunks, skipDirtyRecords })) {
        result.loaded += 1;
      } else {
        result.skipped += 1;
      }
    }
    return result;
  }

  addChunkSectionRecord(record, {
    markDirty = false,
    skipExistingChunks = false,
    skipDirtyRecords = false,
  } = {}) {
    const key = chunkSectionKey(record.cx, record.cz, record.sy);
    if (skipExistingChunks && this.getChunk(record.cx, record.cz)) return false;
    if (skipDirtyRecords && this.dirtyChunkSectionKeys.has(key)) return false;

    this.chunkSectionRecords.set(key, record);

    for (const [entityKey, payload] of record.blockEntities || []) {
      this.blockEntityData.set(entityKey, payload);
    }

    if (record.sy === 0) {
      for (const [localKey, biomeId] of record.biomes || []) {
        const [lx, lz] = String(localKey).split(",").map(Number);
        if (
          !Number.isInteger(lx) ||
          !Number.isInteger(lz) ||
          lx < 0 ||
          lx >= CHUNK_SIZE ||
          lz < 0 ||
          lz >= CHUNK_SIZE
        ) {
          continue;
        }

        this.biomeModifications.set(columnKey(
          record.cx * CHUNK_SIZE + lx,
          record.cz * CHUNK_SIZE + lz,
        ), normalizeBiomeId(biomeId));
      }
    }

    const chunk = this.getChunk(record.cx, record.cz);
    if (chunk) {
      this.applyChunkSectionRecord(chunk, record);
      this.applyBlockEntities(chunk);
      this.wakeDeferredLightBoundariesForSection(record.cx, record.cz, record.sy);
      this.queueLightForChunk(chunk);
    }

    if (markDirty) this.dirtyChunkSectionKeys.add(key);
    return true;
  }

  migrateLegacyChunkData({
    modifications = [],
    blockEntities = [],
    biomeModifications = [],
  } = {}) {
    for (const [key, value] of normalizeSavedModifications(modifications)) {
      const { x, y, z } = parseBlockKey(key);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (y < 0 || y >= WORLD_HEIGHT) continue;

      const cx = floorDiv(x, CHUNK_SIZE);
      const cz = floorDiv(z, CHUNK_SIZE);
      const sy = sectionIndexForY(y);
      const record = this.getOrCreateSparseChunkSectionRecord(cx, cz, sy);
      record.edits.push([
        sectionLocalIndex(localCoord(x), sectionLocalY(y), localCoord(z)),
        serializeBlockState(value),
      ]);
      this.markChunkSectionRecordDirty(cx, cz, sy);
    }

    for (const [key, payload] of normalizeSavedBlockEntities(blockEntities)) {
      const { x, y, z } = parseBlockKey(key);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (y < 0 || y >= WORLD_HEIGHT) continue;

      const cx = floorDiv(x, CHUNK_SIZE);
      const cz = floorDiv(z, CHUNK_SIZE);
      const sy = sectionIndexForY(y);
      const record = this.getOrCreateSparseChunkSectionRecord(cx, cz, sy);
      upsertRecordEntry(record.blockEntities, key, payload);
      this.blockEntityData.set(key, payload);
      this.markChunkSectionRecordDirty(cx, cz, sy);
    }

    for (const [key, biomeId] of normalizeSavedBiomeColumns(biomeModifications)) {
      const [x, z] = String(key).split(",").map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;

      const column = normalizeWorldColumnCoords(x, z);
      if (!column) continue;

      const cx = floorDiv(column.x, CHUNK_SIZE);
      const cz = floorDiv(column.z, CHUNK_SIZE);
      const record = this.getOrCreateSparseChunkSectionRecord(cx, cz, 0);
      upsertRecordEntry(record.biomes, `${localCoord(column.x)},${localCoord(column.z)}`, biomeId);
      this.biomeModifications.set(columnKey(column.x, column.z), biomeId);
      this.markChunkSectionRecordDirty(cx, cz, 0);
    }
  }

  getOrCreateSparseChunkSectionRecord(cx, cz, sy) {
    const key = chunkSectionKey(cx, cz, sy);
    let record = this.chunkSectionRecords.get(key);
    if (!record) {
      record = {
        version: CHUNK_SECTION_RECORD_VERSION,
        dimensionId: DEFAULT_DIMENSION_ID,
        cx,
        cz,
        sy,
        blocks: null,
        metadata: null,
        skyLight: null,
        blockLight: null,
        edits: [],
        blockEntities: [],
        biomes: [],
      };
      this.chunkSectionRecords.set(key, record);
    }
    return record;
  }

  serialize({ includeChunkSections = false, worldId = "default" } = {}) {
    return {
      seed: this.seed,
      worldgenVersion: WORLDGEN_VERSION,
      worldgenSaveCompatibilityPolicy: WORLDGEN_SAVE_COMPATIBILITY_POLICY,
      terrainQuality: this.terrainQuality,
      worldgenSettings: { ...this.worldgenSettings },
      worldHeight: WORLD_HEIGHT,
      chunkSectionSize: CHUNK_SECTION_SIZE,
      blockStateVersion: 1,
      chunkStorage: "section-records",
      chunkSectionVersion: CHUNK_SECTION_RECORD_VERSION,
      blockEntityVersion: 1,
      entityVersion: 1,
      entityIdCounter: this.entityIdCounter,
      spawnedPassiveMobChunks: [...this.spawnedPassiveMobChunks],
      simulationTick: this.simulationTick,
      scheduledBlockTickVersion: SCHEDULED_BLOCK_TICK_VERSION,
      scheduledBlockTicks: this.serializeScheduledBlockTicks(),
      biomeStorage: "derived",
      biomeVersion: 7,
      lightStorage: "runtime-section-arrays",
      lightVersion: 1,
      structureGenerationVersion: STRUCTURE_GENERATION_VERSION,
      structureGeneration: {
        enabled: this.structureGenerationEnabled,
      },
      weather: this.getWeatherState(),
      biomeModifications: [],
      blockEntities: [],
      chunkSections: includeChunkSections
        ? this.serializeAllChunkSectionRecords({ worldId })
        : [],
      entities: this.serializeEntities(),
      timeTicks: this.timeTicks,
      timeOfDay: this.timeOfDay,
      modifications: [],
    };
  }

  import(data) {
    if (!data) return;
    this.seed = data.seed ?? this.seed;
    this.loadedWorldgenVersion = Number.isInteger(data.worldgenVersion)
      ? data.worldgenVersion
      : WORLDGEN_VERSION;
    this.loadedWorldgenSaveCompatibilityPolicy = data.worldgenSaveCompatibilityPolicy ||
      WORLDGEN_SAVE_COMPATIBILITY_POLICY;
    this.terrainQuality = normalizeTerrainQuality(data.terrainQuality ?? data.worldgenSettings?.terrainQuality ?? this.terrainQuality);
    this.worldgenSettings = terrainQualityWorldgenSettings(this.terrainQuality);
    this.structureGenerationEnabled = data.structureGeneration?.enabled ?? data.structureGenerationEnabled ?? this.structureGenerationEnabled;
    this.simulationTick = normalizeSimulationTick(data.simulationTick);
    if (Number.isFinite(data.timeTicks)) {
      this.setTimeTicks(data.timeTicks);
    } else {
      this.timeOfDay = data.timeOfDay ?? this.timeOfDay;
    }
    if (data.weather) {
      this.setWeather({
        active: data.weather.active,
        ticksRemaining: data.weather.ticksRemaining,
        durationTicks: data.weather.durationTicks,
        intensity: data.weather.intensity,
        sequence: data.weather.sequence,
      });
    } else {
      this.setWeather({ active: false, intensity: 0 });
    }
    this.modifications.clear();
    this.biomeModifications.clear();
    this.caveSystemCache.clear();
    this.lakeCandidateCache.clear();
    this.spawnEvaluation = null;
    this.blockEntityData.clear();
    this.chunkSectionRecords.clear();
    this.dirtyChunkSectionKeys.clear();
    this.dirtyChunkSectionFirstSeenMs.clear();
    this.generationQueue.length = 0;
    this.queuedGenerationChunks.clear();
    this.decorationQueue.length = 0;
    this.queuedDecorationChunks.clear();
    this.saveQueue.length = 0;
    this.queuedSaveSections.clear();
    this.inFlightSaveSections.clear();
    this.retainedCleanupSavePriorityChunkKeys.clear();
    this.lastSaveStats = createSaveStats();
    this.clearScheduledBlockTicks();
    this.loadScheduledBlockTicks(data.scheduledBlockTicks);
    this.loadChunkSectionRecords(data.chunkSections);
    this.migrateLegacyChunkData({
      modifications: data.modifications,
      blockEntities: data.blockEntities,
      biomeModifications: data.biomeModifications,
    });
    this.entities.clear();
    this.entitiesByChunk.clear();
    this.entityIdsByType.clear();
    this.droppedItemGcQueue.length = 0;
    this.droppedItemGcQueueRead = 0;
    this.droppedItemGcQueuedIds.clear();
    this.lastDroppedItemGcStats = createDroppedItemGcStats();
    this.cachedEntityPathIds.clear();
    this.cachedEntityPathCount = 0;
    this.lastNavigationStats.cachedPaths = 0;
    this.entityTickList.length = 0;
    this.entityDeathEvents.length = 0;
    this.activeSimulationChunks.length = 0;
    this.entityUpdateOptions.activeCenter = null;
    this.entityUpdateOptions.player = null;
    this.entityTickContext.player = null;
    this.scheduledBlockTickUpdateOptions.activeCenter = null;
    this.spawnedPassiveMobChunks = new Set(Array.isArray(data.spawnedPassiveMobChunks)
      ? data.spawnedPassiveMobChunks.filter((key) => typeof key === "string")
      : []);
    this.entityIdCounter = Number.isInteger(data.entityIdCounter) ? data.entityIdCounter : 0;
    for (const payload of normalizeSavedEntities(data.entities)) {
      this.addEntity(loadEntity(payload));
    }
    this.lastEntityStats = this.getEntityStats();
    this.clearLightUpdateQueue();
    this.chunks.clear();
    this.markChunkScopeChanged();
  }

  serializeScheduledBlockTicks() {
    return this.scheduledBlockTickQueue.map((entry) => ({
      x: entry.x,
      y: entry.y,
      z: entry.z,
      blockId: entry.blockId,
      dueTick: entry.dueTick,
      priority: entry.priority,
    }));
  }

  clearScheduledBlockTicks() {
    this.scheduledBlockTickQueue.length = 0;
    this.queuedScheduledBlockTicks.clear();
    this.scheduledBlockTickSequence = 0;
    this.lastScheduledBlockTickStats = {
      queue: 0,
      processed: 0,
      skipped: 0,
      due: 0,
      activeDue: 0,
      inactiveDue: 0,
      inactive: 0,
    };
  }

  loadScheduledBlockTicks(entries) {
    if (!Array.isArray(entries)) return;

    for (const entry of entries) {
      if (this.scheduledBlockTickQueue.length >= MAX_SCHEDULED_BLOCK_TICKS) break;
      const x = normalizeBlockCoord(entry?.x);
      const y = normalizeBlockCoord(entry?.y);
      const z = normalizeBlockCoord(entry?.z);
      const dueTick = normalizeSimulationTick(entry?.dueTick);
      if (x == null || y == null || z == null || y < 0 || y >= WORLD_HEIGHT) continue;
      if (!Number.isInteger(entry?.blockId)) continue;

      const key = scheduledBlockTickKey(x, y, z, dueTick, entry.blockId);
      if (this.queuedScheduledBlockTicks.has(key)) continue;

      this.scheduledBlockTickSequence += 1;
      this.scheduledBlockTickQueue.push({
        key,
        x,
        y,
        z,
        blockId: entry.blockId,
        dueTick,
        priority: Number.isFinite(entry.priority) ? Math.floor(entry.priority) : 0,
        sequence: this.scheduledBlockTickSequence,
      });
      this.queuedScheduledBlockTicks.add(key);
    }
  }
}
