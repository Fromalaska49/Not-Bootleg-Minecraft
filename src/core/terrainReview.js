import {
  SEA_LEVEL,
  WORLD_HEIGHT,
} from "./config.js";
import {
  BiomeCategory,
  BiomeId,
  getBiome,
  getBiomeCategory,
} from "../world/biomes.js";
import { WORLDGEN_VERSION, World } from "../world/world.js";

export const TERRAIN_REVIEW_CHECK_VERSION = 1;

export const TERRAIN_REVIEW_BASELINE_SEEDS = Object.freeze([1, 2028, 5303]);

export const TERRAIN_REVIEW_TRANSITION_TYPES = Object.freeze([
  "riverbank",
  "shoreline",
  "biomeEdge",
  "mountainEdge",
  "mesaEdge",
  "ravineEdge",
]);

export const TERRAIN_REVIEW_RUGGEDNESS_GROUPS = Object.freeze([
  ruggednessGroup("extremeHills", "Extreme Hills", [BiomeId.EXTREME_HILLS, BiomeId.EXTREME_HILLS_PLUS]),
  ruggednessGroup("mesa", "Mesa", [BiomeId.MESA]),
  ruggednessGroup("savannaPlateau", "Savanna Plateau", [BiomeId.SAVANNA_PLATEAU]),
  ruggednessGroup("mutatedVariants", "Mutated and rare variants", [
    BiomeId.SUNFLOWER_PLAINS,
    BiomeId.FLOWER_FOREST,
    BiomeId.EXTREME_HILLS_PLUS,
    BiomeId.ICE_PLAINS_SPIKES,
    BiomeId.MUSHROOM_ISLAND,
    BiomeId.JUNGLE_EDGE,
  ]),
  ruggednessGroup("amplified", "Amplified world type", [], {
    available: false,
    note: "Amplified should remain an explicit world profile, not the Default terrain baseline.",
  }),
]);

export const TERRAIN_REVIEW_SCREENSHOT_CHECKLIST = Object.freeze([
  "Use the listed seed, position, yaw, and pitch without editing terrain.",
  "Capture the debug HUD with terrain explanation visible.",
  "Capture one view at eye level and one view angled down enough to show local slope and surface material.",
  "For cave and ravine routes, include the entrance or carved void plus surrounding uncarved terrain.",
  "Compare before/after screenshots against the route's expected concern, not against a global smoothness target.",
]);

export const TERRAIN_REVIEW_ROUTES = freezeRoutes([
  terrainRoute(
    "plains-spawn",
    "Plains Spawn",
    1,
    [16.5, 75, -15.5],
    0,
    18,
    "sunflower_plains",
    "Common-biome spawn safety, modest slope, and ordinary surface variation.",
  ),
  terrainRoute(
    "river-valley",
    "River Valley",
    1,
    [-31.5, 66, -15.5],
    90,
    18,
    "river",
    "Incised river channel and shoulder transition without a flat blue strip.",
  ),
  terrainRoute(
    "forest-hills",
    "Forest Hills",
    1,
    [80.5, 74, 144.5],
    45,
    16,
    "forest_hills",
    "Tree-covered rolling terrain and hill readability.",
  ),
  terrainRoute(
    "extreme-hills-edge",
    "Extreme Hills Edge",
    1,
    [-303.5, 92, 288.5],
    220,
    20,
    "extreme_hills_plus",
    "Mountain edge readability while preserving cliffs and exposed roughness.",
  ),
  terrainRoute(
    "mesa-plateau-edge",
    "Mesa Plateau Edge",
    1,
    [-863.5, 80, 64.5],
    135,
    18,
    "mesa",
    "Mesa banding and plateau edge shape.",
  ),
  terrainRoute(
    "savanna-plateau",
    "Savanna Plateau",
    1,
    [352.5, 86, -31.5],
    280,
    20,
    "savanna_plateau",
    "Raised savanna plateau identity without applying Amplified behavior.",
  ),
  terrainRoute(
    "cave-heavy-region",
    "Cave Heavy Region",
    1,
    [-1023.5, 56, -1023.5],
    35,
    28,
    "taiga",
    "Discoverable connected cave system and entrance readability.",
  ),
  terrainRoute(
    "ravine",
    "Ravine",
    1,
    [-991.5, 28, -1023.5],
    70,
    34,
    "taiga",
    "Ravine rarity, cross-section shape, and chunk-edge carving.",
  ),
  terrainRoute(
    "ocean-shore",
    "Ocean Shore",
    1,
    [-31.5, 64, 32.5],
    315,
    12,
    "ocean",
    "Ocean edge, shoreline height change, and water-level behavior.",
  ),
  terrainRoute(
    "stone-beach",
    "Stone Beach",
    1,
    [32.5, 75, -31.5],
    180,
    18,
    "stone_beach",
    "Rugged stone beach transition that is rougher than ordinary sand beaches.",
  ),
]);

export const TERRAIN_REVIEW_FIXTURE = Object.freeze({
  seeds: TERRAIN_REVIEW_BASELINE_SEEDS,
  heightDeltaSpacings: Object.freeze([1, 2, 4, 16]),
  routes: TERRAIN_REVIEW_ROUTES,
  regions: freezeRegions([
    terrainRegion("northwest-climate-bands", -512, -512, 64),
    terrainRegion("mountain-edge", 256, -416, 64),
    terrainRegion("mesa-south", -256, 480, 64),
    terrainRegion("ravine-west", -1024, -1024, 64),
  ]),
  cave: Object.freeze({
    horizontalStep: 4,
    verticalStep: 4,
    minY: 8,
    maxY: 80,
    entranceDepth: 12,
  }),
});

export function runTerrainReview({
  seeds = TERRAIN_REVIEW_FIXTURE.seeds,
  regions = TERRAIN_REVIEW_FIXTURE.regions,
  heightDeltaSpacings = TERRAIN_REVIEW_FIXTURE.heightDeltaSpacings,
  cave = TERRAIN_REVIEW_FIXTURE.cave,
} = {}) {
  const normalizedSeeds = normalizeSeeds(seeds);
  const normalizedRegions = freezeRegions(regions.map(normalizeRegion));
  const normalizedSpacings = normalizeSpacings(heightDeltaSpacings);
  const normalizedCave = normalizeCaveConfig(cave);
  const aggregate = createTerrainAccumulator(normalizedSpacings);
  const runs = [];

  for (const seed of normalizedSeeds) {
    const world = new World(seed);
    for (const region of normalizedRegions) {
      const run = analyzeTerrainRegion(world, seed, region, normalizedSpacings, normalizedCave);
      mergeTerrainAccumulator(aggregate, run.accumulator);
      runs.push(summarizeTerrainRun(run));
    }
  }

  return {
    version: TERRAIN_REVIEW_CHECK_VERSION,
    worldgenVersion: WORLDGEN_VERSION,
    seeds: normalizedSeeds,
    routes: TERRAIN_REVIEW_ROUTES,
    screenshotChecklist: TERRAIN_REVIEW_SCREENSHOT_CHECKLIST,
    regions: normalizedRegions,
    heightDeltaSpacings: normalizedSpacings,
    caveSample: normalizedCave,
    aggregate: summarizeTerrainAccumulator(aggregate),
    runs,
  };
}

export function formatTerrainReviewReport(result) {
  const lines = [
    `Terrain generation review v${result.version}`,
    `Worldgen version: ${result.worldgenVersion}`,
    `Seeds: ${result.seeds.join(", ")}`,
    `Regions: ${result.regions.map((region) => `${region.id}[${region.minX},${region.minZ},${region.size}]`).join(" ")}`,
    "",
    "Review routes:",
    ...formatTerrainReviewRouteLines(result.routes ?? TERRAIN_REVIEW_ROUTES).map((line) => `  ${line}`),
    "",
    "Aggregate height deltas:",
  ];

  for (const spacing of result.heightDeltaSpacings) {
    const stats = result.aggregate.heightDeltas[String(spacing)]?.all ?? emptyStats();
    lines.push(`  ${spacing} block: avg=${formatNumber(stats.average)} p90=${formatNumber(stats.p90)} p95=${formatNumber(stats.p95)} p99=${formatNumber(stats.p99)} max=${stats.max} >1=${formatPercent(stats.percentAbove1)} >2=${formatPercent(stats.percentAbove2)} >4=${formatPercent(stats.percentAbove4)} count=${stats.count}`);
  }

  lines.push("", "Transition deltas:");
  for (const transition of TERRAIN_REVIEW_TRANSITION_TYPES) {
    const stats = result.aggregate.heightDeltas["1"]?.transitions?.[transition] ?? emptyStats();
    lines.push(`  ${transition}: avg=${formatNumber(stats.average)} p95=${formatNumber(stats.p95)} max=${stats.max} count=${stats.count}`);
  }

  lines.push("", "Ruggedness groups:");
  for (const [id, group] of Object.entries(result.aggregate.ruggedness)) {
    const available = group.available ? "available" : "pending";
    lines.push(`  ${id}: ${available} samples=${group.samples} heightP95=${formatNumber(group.height.p95)} slopeP95=${formatNumber(group.slope1.p95)} slopeMax=${group.slope1.max}${group.note ? ` (${group.note})` : ""}`);
  }

  const caves = result.aggregate.caves;
  lines.push(
    "",
    "Caves:",
    `  undergroundSamples=${caves.undergroundSamples} carvedDensity=${formatPercent(caves.carvedDensity)} caveDensity=${formatPercent(caves.caveDensity)} ravineDensity=${formatPercent(caves.ravineDensity)}`,
    `  entrances=${caves.entranceColumns} caveColumns=${caves.caveColumns} ravineColumns=${caves.ravineColumns}`,
    `  connectedRegions=${caves.connectedRegionCount} largestRegionSamples=${caves.largestConnectedRegionSamples} connectedEdgeLengthBlocks=${formatNumber(caves.connectedEdgeLengthBlocks)}`,
  );

  return lines.join("\n");
}

export function formatTerrainReviewRouteChecklist(routes = TERRAIN_REVIEW_ROUTES) {
  return [
    "Terrain review screenshot checklist:",
    ...TERRAIN_REVIEW_SCREENSHOT_CHECKLIST.map((item) => `- ${item}`),
    "",
    "Fixed routes:",
    ...formatTerrainReviewRouteLines(routes).map((line) => `- ${line}`),
  ].join("\n");
}

function formatTerrainReviewRouteLines(routes) {
  return [...routes].map((route) => (
    `${route.id}: seed=${route.seed} pos=${route.position.join(",")} yaw=${route.yaw} pitch=${route.pitch} biome=${route.expectedBiomeKey} concern=${route.expectedConcern}`
  ));
}

function analyzeTerrainRegion(world, seed, region, spacings, caveConfig) {
  const accumulator = createTerrainAccumulator(spacings);
  const maxSpacing = Math.max(...spacings);
  const maxX = region.minX + region.size + maxSpacing;
  const maxZ = region.minZ + region.size + maxSpacing;
  const columns = new Map();
  const ravineColumns = new Map();

  for (let z = region.minZ; z < maxZ; z += 1) {
    for (let x = region.minX; x < maxX; x += 1) {
      const biomeId = world.computeBiomeIdAt(x, z);
      const height = world.heightAt(x, z);
      const key = columnMapKey(x, z);
      columns.set(key, {
        x,
        z,
        height,
        biomeId,
        category: getBiomeCategory(biomeId),
      });
      recordHeightForRuggedness(accumulator, biomeId, height);
    }
  }

  for (let z = region.minZ; z < region.minZ + region.size; z += 1) {
    for (let x = region.minX; x < region.minX + region.size; x += 1) {
      const center = columns.get(columnMapKey(x, z));
      if (!center) continue;

      for (const spacing of spacings) {
        const east = columns.get(columnMapKey(x + spacing, z));
        const south = columns.get(columnMapKey(x, z + spacing));
        if (east) recordHeightDelta(world, accumulator, center, east, spacing, ravineColumns, caveConfig);
        if (south) recordHeightDelta(world, accumulator, center, south, spacing, ravineColumns, caveConfig);
      }
    }
  }

  const caveMetrics = analyzeCaveRegion(world, region, caveConfig);
  mergeCaveMetrics(accumulator.caves, caveMetrics);

  return {
    seed,
    region,
    accumulator,
  };
}

function recordHeightDelta(world, accumulator, a, b, spacing, ravineColumns, caveConfig) {
  const delta = Math.abs(a.height - b.height);
  const biomeKey = getBiome(a.biomeId).key;
  const spacingKey = String(spacing);
  const bucket = accumulator.heightDeltas[spacingKey];
  recordStat(bucket.all, delta);
  recordStat(mapStat(bucket.byBiome, biomeKey), delta);

  if (spacing === 1) {
    recordRuggednessSlope(accumulator, a.biomeId, delta);
    for (const transition of classifyTransition(world, a, b, ravineColumns, caveConfig)) {
      recordStat(bucket.transitions[transition], delta);
    }
  }
}

function classifyTransition(world, a, b, ravineColumns, caveConfig) {
  const transitions = [];
  const riverA = a.biomeId === BiomeId.RIVER || a.category === BiomeCategory.RIVER;
  const riverB = b.biomeId === BiomeId.RIVER || b.category === BiomeCategory.RIVER;
  const oceanA = a.category === BiomeCategory.OCEAN;
  const oceanB = b.category === BiomeCategory.OCEAN;
  const beachA = a.category === BiomeCategory.BEACH;
  const beachB = b.category === BiomeCategory.BEACH;
  const mountainA = isMountainBiome(a.biomeId);
  const mountainB = isMountainBiome(b.biomeId);
  const mesaA = a.biomeId === BiomeId.MESA;
  const mesaB = b.biomeId === BiomeId.MESA;

  if (riverA !== riverB) transitions.push("riverbank");
  if (oceanA !== oceanB || beachA !== beachB) transitions.push("shoreline");
  if (a.biomeId !== b.biomeId) transitions.push("biomeEdge");
  if (mountainA !== mountainB) transitions.push("mountainEdge");
  if (mesaA !== mesaB) transitions.push("mesaEdge");
  if (hasRavineColumn(world, a, ravineColumns, caveConfig) !== hasRavineColumn(world, b, ravineColumns, caveConfig)) {
    transitions.push("ravineEdge");
  }

  return transitions;
}

function isMountainBiome(biomeId) {
  return biomeId === BiomeId.EXTREME_HILLS || biomeId === BiomeId.EXTREME_HILLS_PLUS;
}

function hasRavineColumn(world, column, cache, caveConfig) {
  const key = columnMapKey(column.x, column.z);
  if (cache.has(key)) return cache.get(key);

  const maxY = Math.min(caveConfig.maxY, column.height - 3, WORLD_HEIGHT - 2);
  let hasRavine = false;
  for (let y = caveConfig.minY; y <= maxY; y += caveConfig.verticalStep * 2) {
    if (world.ravineCarveAt(column.x, y, column.z, column.height)) {
      hasRavine = true;
      break;
    }
  }
  cache.set(key, hasRavine);
  return hasRavine;
}

function analyzeCaveRegion(world, region, caveConfig) {
  const metrics = createCaveMetrics();
  const hStep = caveConfig.horizontalStep;
  const vStep = caveConfig.verticalStep;
  const xCount = Math.ceil(region.size / hStep);
  const zCount = Math.ceil(region.size / hStep);
  const yLevels = [];

  for (let y = caveConfig.minY; y <= caveConfig.maxY && y < WORLD_HEIGHT; y += vStep) {
    yLevels.push(y);
  }

  const carved = new Uint8Array(xCount * zCount * yLevels.length);
  const caveColumns = new Set();
  const ravineColumns = new Set();
  const entranceColumns = new Set();

  for (let iz = 0; iz < zCount; iz += 1) {
    const z = region.minZ + iz * hStep;
    for (let ix = 0; ix < xCount; ix += 1) {
      const x = region.minX + ix * hStep;
      const height = world.heightAt(x, z);
      const columnKey = columnMapKey(x, z);

      for (let iy = 0; iy < yLevels.length; iy += 1) {
        const y = yLevels[iy];
        if (y <= 0 || y >= height - 2) continue;

        metrics.undergroundSamples += 1;
        const cave = world.caveCarveAt(x, y, z, height);
        const ravine = world.ravineCarveAt(x, y, z, height);
        if (cave) {
          metrics.caveSamples += 1;
          caveColumns.add(columnKey);
        }
        if (ravine) {
          metrics.ravineSamples += 1;
          ravineColumns.add(columnKey);
        }
        if (cave || ravine) {
          metrics.carvedSamples += 1;
          carved[caveNodeIndex(ix, iz, iy, xCount, zCount)] = 1;
        }
      }

      const entranceMinY = Math.max(caveConfig.minY, height - caveConfig.entranceDepth);
      for (let y = entranceMinY; y < height; y += 1) {
        if (
          world.caveCarveAt(x, y, z, height) ||
          world.ravineCarveAt(x, y, z, height)
        ) {
          entranceColumns.add(columnKey);
          break;
        }
      }
    }
  }

  metrics.caveColumns = caveColumns.size;
  metrics.ravineColumns = ravineColumns.size;
  metrics.entranceColumns = entranceColumns.size;
  addCaveConnectivity(metrics, carved, xCount, zCount, yLevels.length, hStep, vStep);
  return metrics;
}

function addCaveConnectivity(metrics, carved, xCount, zCount, yCount, hStep, vStep) {
  const visited = new Uint8Array(carved.length);
  let connectedEdgeLengthBlocks = 0;
  let connectedRegionCount = 0;
  let largestConnectedRegionSamples = 0;

  for (let iy = 0; iy < yCount; iy += 1) {
    for (let iz = 0; iz < zCount; iz += 1) {
      for (let ix = 0; ix < xCount; ix += 1) {
        const index = caveNodeIndex(ix, iz, iy, xCount, zCount);
        if (!carved[index]) continue;
        if (ix + 1 < xCount && carved[caveNodeIndex(ix + 1, iz, iy, xCount, zCount)]) connectedEdgeLengthBlocks += hStep;
        if (iz + 1 < zCount && carved[caveNodeIndex(ix, iz + 1, iy, xCount, zCount)]) connectedEdgeLengthBlocks += hStep;
        if (iy + 1 < yCount && carved[caveNodeIndex(ix, iz, iy + 1, xCount, zCount)]) connectedEdgeLengthBlocks += vStep;
        if (visited[index]) continue;

        connectedRegionCount += 1;
        const regionSamples = floodCaveRegion(carved, visited, ix, iz, iy, xCount, zCount, yCount);
        largestConnectedRegionSamples = Math.max(largestConnectedRegionSamples, regionSamples);
      }
    }
  }

  metrics.connectedEdgeLengthBlocks = connectedEdgeLengthBlocks;
  metrics.connectedRegionCount = connectedRegionCount;
  metrics.largestConnectedRegionSamples = largestConnectedRegionSamples;
}

function floodCaveRegion(carved, visited, startX, startZ, startY, xCount, zCount, yCount) {
  const queue = [[startX, startZ, startY]];
  let read = 0;
  let samples = 0;

  while (read < queue.length) {
    const [ix, iz, iy] = queue[read];
    read += 1;
    if (ix < 0 || ix >= xCount || iz < 0 || iz >= zCount || iy < 0 || iy >= yCount) continue;

    const index = caveNodeIndex(ix, iz, iy, xCount, zCount);
    if (!carved[index] || visited[index]) continue;
    visited[index] = 1;
    samples += 1;

    queue.push([ix + 1, iz, iy]);
    queue.push([ix - 1, iz, iy]);
    queue.push([ix, iz + 1, iy]);
    queue.push([ix, iz - 1, iy]);
    queue.push([ix, iz, iy + 1]);
    queue.push([ix, iz, iy - 1]);
  }

  return samples;
}

function caveNodeIndex(ix, iz, iy, xCount, zCount) {
  return iy * zCount * xCount + iz * xCount + ix;
}

function createTerrainAccumulator(spacings) {
  return {
    heightDeltas: Object.fromEntries(spacings.map((spacing) => [
      String(spacing),
      {
        all: createStatAccumulator(),
        byBiome: new Map(),
        transitions: Object.fromEntries(TERRAIN_REVIEW_TRANSITION_TYPES.map((type) => [
          type,
          createStatAccumulator(),
        ])),
      },
    ])),
    ruggedness: Object.fromEntries(TERRAIN_REVIEW_RUGGEDNESS_GROUPS.map((group) => [
      group.id,
      {
        ...group,
        height: createStatAccumulator(),
        slope1: createStatAccumulator(),
      },
    ])),
    caves: createCaveMetrics(),
  };
}

function createCaveMetrics() {
  return {
    undergroundSamples: 0,
    caveSamples: 0,
    ravineSamples: 0,
    carvedSamples: 0,
    caveColumns: 0,
    ravineColumns: 0,
    entranceColumns: 0,
    connectedRegionCount: 0,
    largestConnectedRegionSamples: 0,
    connectedEdgeLengthBlocks: 0,
  };
}

function mergeTerrainAccumulator(target, source) {
  for (const [spacing, sourceBucket] of Object.entries(source.heightDeltas)) {
    const targetBucket = target.heightDeltas[spacing];
    mergeStatAccumulator(targetBucket.all, sourceBucket.all);
    for (const [biome, stats] of sourceBucket.byBiome.entries()) {
      mergeStatAccumulator(mapStat(targetBucket.byBiome, biome), stats);
    }
    for (const transition of TERRAIN_REVIEW_TRANSITION_TYPES) {
      mergeStatAccumulator(targetBucket.transitions[transition], sourceBucket.transitions[transition]);
    }
  }

  for (const [id, sourceGroup] of Object.entries(source.ruggedness)) {
    mergeStatAccumulator(target.ruggedness[id].height, sourceGroup.height);
    mergeStatAccumulator(target.ruggedness[id].slope1, sourceGroup.slope1);
  }

  mergeCaveMetrics(target.caves, source.caves);
}

function mergeCaveMetrics(target, source) {
  target.undergroundSamples += source.undergroundSamples;
  target.caveSamples += source.caveSamples;
  target.ravineSamples += source.ravineSamples;
  target.carvedSamples += source.carvedSamples;
  target.caveColumns += source.caveColumns;
  target.ravineColumns += source.ravineColumns;
  target.entranceColumns += source.entranceColumns;
  target.connectedRegionCount += source.connectedRegionCount;
  target.largestConnectedRegionSamples = Math.max(
    target.largestConnectedRegionSamples,
    source.largestConnectedRegionSamples,
  );
  target.connectedEdgeLengthBlocks += source.connectedEdgeLengthBlocks;
}

function summarizeTerrainRun(run) {
  return {
    seed: run.seed,
    region: run.region,
    ...summarizeTerrainAccumulator(run.accumulator),
  };
}

function summarizeTerrainAccumulator(accumulator) {
  return {
    heightDeltas: Object.fromEntries(Object.entries(accumulator.heightDeltas).map(([spacing, bucket]) => [
      spacing,
      {
        all: summarizeStats(bucket.all),
        byBiome: Object.fromEntries([...bucket.byBiome.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([biome, stats]) => [
          biome,
          summarizeStats(stats),
        ])),
        transitions: Object.fromEntries(TERRAIN_REVIEW_TRANSITION_TYPES.map((type) => [
          type,
          summarizeStats(bucket.transitions[type]),
        ])),
      },
    ])),
    ruggedness: Object.fromEntries(Object.entries(accumulator.ruggedness).map(([id, group]) => [
      id,
      {
        label: group.label,
        available: group.available,
        note: group.note,
        samples: group.height.values.length,
        height: summarizeStats(group.height),
        slope1: summarizeStats(group.slope1),
      },
    ])),
    caves: summarizeCaves(accumulator.caves),
  };
}

function summarizeCaves(metrics) {
  return {
    ...metrics,
    caveDensity: ratio(metrics.caveSamples, metrics.undergroundSamples),
    ravineDensity: ratio(metrics.ravineSamples, metrics.undergroundSamples),
    carvedDensity: ratio(metrics.carvedSamples, metrics.undergroundSamples),
  };
}

function recordHeightForRuggedness(accumulator, biomeId, height) {
  for (const group of TERRAIN_REVIEW_RUGGEDNESS_GROUPS) {
    if (group.biomeIds.includes(biomeId)) recordStat(accumulator.ruggedness[group.id].height, height);
  }
}

function recordRuggednessSlope(accumulator, biomeId, delta) {
  for (const group of TERRAIN_REVIEW_RUGGEDNESS_GROUPS) {
    if (group.biomeIds.includes(biomeId)) recordStat(accumulator.ruggedness[group.id].slope1, delta);
  }
}

function createStatAccumulator() {
  return {
    values: [],
  };
}

function mapStat(map, key) {
  let stats = map.get(key);
  if (!stats) {
    stats = createStatAccumulator();
    map.set(key, stats);
  }
  return stats;
}

function recordStat(stats, value) {
  if (!Number.isFinite(value)) return;
  stats.values.push(value);
}

function mergeStatAccumulator(target, source) {
  target.values.push(...source.values);
}

function summarizeStats(stats) {
  const values = stats?.values ?? [];
  if (values.length === 0) return emptyStats();

  const sorted = [...values].sort((a, b) => a - b);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  return {
    count: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    average: total / sorted.length,
    p75: percentile(sorted, 0.75),
    p90: percentile(sorted, 0.9),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    percentAbove1: ratio(countAbove(sorted, 1), sorted.length),
    percentAbove2: ratio(countAbove(sorted, 2), sorted.length),
    percentAbove4: ratio(countAbove(sorted, 4), sorted.length),
  };
}

function emptyStats() {
  return {
    count: 0,
    min: 0,
    max: 0,
    average: 0,
    p75: 0,
    p90: 0,
    p95: 0,
    p99: 0,
    percentAbove1: 0,
    percentAbove2: 0,
    percentAbove4: 0,
  };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[index];
}

function countAbove(sorted, threshold) {
  let count = 0;
  for (const value of sorted) {
    if (value > threshold) count += 1;
  }
  return count;
}

function ratio(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : 0;
}

function normalizeSeeds(seeds) {
  const normalized = [...new Set((seeds || []).map((seed) => Number(seed)).filter(Number.isFinite))];
  return normalized.length > 0 ? Object.freeze(normalized) : TERRAIN_REVIEW_BASELINE_SEEDS;
}

function normalizeSpacings(spacings) {
  const normalized = [...new Set((spacings || []).map((spacing) => Math.floor(Number(spacing))).filter((spacing) => spacing > 0))];
  normalized.sort((a, b) => a - b);
  return Object.freeze(normalized.length > 0 ? normalized : [...TERRAIN_REVIEW_FIXTURE.heightDeltaSpacings]);
}

function normalizeRegion(region) {
  return terrainRegion(
    String(region.id || "region"),
    Math.floor(Number(region.minX)),
    Math.floor(Number(region.minZ)),
    Math.max(1, Math.floor(Number(region.size))),
  );
}

function normalizeCaveConfig(cave = {}) {
  return Object.freeze({
    horizontalStep: Math.max(1, Math.floor(Number(cave.horizontalStep ?? TERRAIN_REVIEW_FIXTURE.cave.horizontalStep))),
    verticalStep: Math.max(1, Math.floor(Number(cave.verticalStep ?? TERRAIN_REVIEW_FIXTURE.cave.verticalStep))),
    minY: Math.max(1, Math.floor(Number(cave.minY ?? TERRAIN_REVIEW_FIXTURE.cave.minY))),
    maxY: Math.min(WORLD_HEIGHT - 1, Math.max(1, Math.floor(Number(cave.maxY ?? TERRAIN_REVIEW_FIXTURE.cave.maxY)))),
    entranceDepth: Math.max(1, Math.floor(Number(cave.entranceDepth ?? TERRAIN_REVIEW_FIXTURE.cave.entranceDepth))),
  });
}

function terrainRegion(id, minX, minZ, size) {
  return Object.freeze({
    id,
    minX,
    minZ,
    size,
  });
}

function terrainRoute(id, label, seed, position, yaw, pitch, expectedBiomeKey, expectedConcern) {
  return Object.freeze({
    id,
    label,
    seed,
    position: Object.freeze(position.map((value) => Number(value))),
    yaw,
    pitch,
    expectedBiomeKey,
    expectedConcern,
  });
}

function freezeRegions(regions) {
  return Object.freeze(regions.map((region) => Object.freeze({ ...region })));
}

function freezeRoutes(routes) {
  return Object.freeze(routes.map((route) => Object.freeze({
    ...route,
    position: Object.freeze([...route.position]),
  })));
}

function ruggednessGroup(id, label, biomeIds, {
  available = true,
  note = "",
} = {}) {
  return Object.freeze({
    id,
    label,
    biomeIds: Object.freeze([...biomeIds]),
    available,
    note,
  });
}

function columnMapKey(x, z) {
  return `${x},${z}`;
}

function formatNumber(value) {
  return Number.isFinite(value) ? value.toFixed(2) : "0.00";
}

function formatPercent(value) {
  return `${(Number.isFinite(value) ? value * 100 : 0).toFixed(1)}%`;
}
