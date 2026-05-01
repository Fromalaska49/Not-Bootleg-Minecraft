import assert from "node:assert/strict";
import { SEA_LEVEL, WORLD_HEIGHT } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { fbm2 } from "../src/world/noise.js";
import {
  BIOME_CATEGORY_IDS,
  BIOMES,
  CLIMATE_BIOME_CATEGORY_IDS,
  BiomeCategory,
  BiomeId,
  DEFAULT_BIOME_ID,
  areBiomeCategoriesCompatible,
  getBiome,
  getBiomeCategory,
  getBiomeName,
  normalizeBiomeId,
  riverLayerAt,
  selectBiomeId,
  selectBiomeLayers,
} from "../src/world/biomes.js";
import { World } from "../src/world/world.js";

const baselineBiomeIds = [
  BiomeId.PLAINS,
  BiomeId.SUNFLOWER_PLAINS,
  BiomeId.FOREST,
  BiomeId.FOREST_HILLS,
  BiomeId.FLOWER_FOREST,
  BiomeId.BIRCH_FOREST,
  BiomeId.BIRCH_FOREST_HILLS,
  BiomeId.ROOFED_FOREST,
  BiomeId.DESERT,
  BiomeId.DESERT_HILLS,
  BiomeId.SAVANNA,
  BiomeId.SAVANNA_PLATEAU,
  BiomeId.TAIGA,
  BiomeId.TAIGA_HILLS,
  BiomeId.COLD_TAIGA,
  BiomeId.COLD_TAIGA_HILLS,
  BiomeId.MEGA_TAIGA,
  BiomeId.EXTREME_HILLS,
  BiomeId.EXTREME_HILLS_PLUS,
  BiomeId.SWAMP,
  BiomeId.JUNGLE,
  BiomeId.JUNGLE_EDGE,
  BiomeId.OCEAN,
  BiomeId.DEEP_OCEAN,
  BiomeId.RIVER,
  BiomeId.BEACH,
  BiomeId.STONE_BEACH,
  BiomeId.COLD_BEACH,
  BiomeId.MESA,
  BiomeId.MESA_PLATEAU,
  BiomeId.ICE_PLAINS,
  BiomeId.ICE_PLAINS_SPIKES,
  BiomeId.MUSHROOM_ISLAND,
];

const COMMON_ROUGHNESS_BIOME_IDS = Object.freeze([
  BiomeId.PLAINS,
  BiomeId.SUNFLOWER_PLAINS,
  BiomeId.DESERT,
  BiomeId.FOREST,
  BiomeId.BIRCH_FOREST,
  BiomeId.ROOFED_FOREST,
  BiomeId.TAIGA,
  BiomeId.COLD_TAIGA,
  BiomeId.SAVANNA,
]);

for (const biomeId of baselineBiomeIds) {
  const biome = getBiome(biomeId);
  assert.equal(BIOMES[biomeId], biome, `registered biome ${biomeId}`);
  assert.notEqual(biome.name, "Unknown");
  assert.equal(typeof biome.temperature, "number");
  assert.equal(typeof biome.rainfall, "number");
  assert.equal(typeof biome.baseHeight, "number");
  assert.equal(typeof biome.heightVariation, "number");
  assert.ok(biome.surface?.top != null, `${biome.key} has a surface top`);
  assert.ok(Array.isArray(biome.decorations));
  assert.ok(Array.isArray(biome.spawns));
  assert.ok(Object.values(BiomeCategory).includes(getBiomeCategory(biomeId)));
}

assert.ok(BIOME_CATEGORY_IDS[BiomeCategory.SNOWY].includes(BiomeId.ICE_PLAINS));
assert.ok(BIOME_CATEGORY_IDS[BiomeCategory.COLD].includes(BiomeId.TAIGA));
assert.ok(BIOME_CATEGORY_IDS[BiomeCategory.MEDIUM].includes(BiomeId.FOREST));
assert.ok(BIOME_CATEGORY_IDS[BiomeCategory.DRY_WARM].includes(BiomeId.DESERT));
assertSetEqual(CLIMATE_BIOME_CATEGORY_IDS[BiomeCategory.SNOWY], [
  BiomeId.COLD_TAIGA,
  BiomeId.COLD_TAIGA_HILLS,
  BiomeId.ICE_PLAINS,
  BiomeId.ICE_PLAINS_SPIKES,
]);
assertSetEqual(CLIMATE_BIOME_CATEGORY_IDS[BiomeCategory.COLD], [
  BiomeId.TAIGA,
  BiomeId.TAIGA_HILLS,
  BiomeId.MEGA_TAIGA,
  BiomeId.EXTREME_HILLS,
  BiomeId.EXTREME_HILLS_PLUS,
]);
assertSetEqual(CLIMATE_BIOME_CATEGORY_IDS[BiomeCategory.MEDIUM], [
  BiomeId.PLAINS,
  BiomeId.SUNFLOWER_PLAINS,
  BiomeId.FOREST,
  BiomeId.FOREST_HILLS,
  BiomeId.FLOWER_FOREST,
  BiomeId.BIRCH_FOREST,
  BiomeId.BIRCH_FOREST_HILLS,
  BiomeId.ROOFED_FOREST,
  BiomeId.SWAMP,
  BiomeId.JUNGLE,
  BiomeId.JUNGLE_EDGE,
]);
assertSetEqual(CLIMATE_BIOME_CATEGORY_IDS[BiomeCategory.DRY_WARM], [
  BiomeId.DESERT,
  BiomeId.DESERT_HILLS,
  BiomeId.SAVANNA,
  BiomeId.SAVANNA_PLATEAU,
  BiomeId.MESA,
  BiomeId.MESA_PLATEAU,
]);
assert.equal(areBiomeCategoriesCompatible(BiomeCategory.SNOWY, BiomeCategory.DRY_WARM), false);
assert.equal(areBiomeCategoriesCompatible(BiomeCategory.COLD, BiomeCategory.DRY_WARM), false);
assert.equal(areBiomeCategoriesCompatible(BiomeCategory.SNOWY, BiomeCategory.COLD), true);
assert.equal(areBiomeCategoriesCompatible(BiomeCategory.MEDIUM, BiomeCategory.DRY_WARM), true);

assert.equal(normalizeBiomeId(BiomeId.FOREST), BiomeId.FOREST);
assert.equal(normalizeBiomeId(String(BiomeId.DESERT)), BiomeId.DESERT);
assert.equal(normalizeBiomeId(""), DEFAULT_BIOME_ID);
assert.equal(normalizeBiomeId(999), DEFAULT_BIOME_ID);

const seed = 123456;
assert.equal(selectBiomeId(seed, 45, -73, 72), selectBiomeId(seed, 45, -73, 72));
const layers = selectBiomeLayers(seed, 45, -73, 72);
assert.equal(layers.finalBiomeId, selectBiomeId(seed, 45, -73, 72));
assert.ok(layers.climate);
assert.ok(["land", "shore", "ocean", "deep_ocean"].includes(layers.landOcean.kind));
assert.equal(new World(seed).getBiomeIdAt(45, -73), new World(seed).getBiomeIdAt(45, -73));
const biomeSampleCounts = collectBiomeSampleCounts();
assert.deepEqual(new Set(biomeSampleCounts.keys()), new Set(baselineBiomeIds));
assert.ok((biomeSampleCounts.get(BiomeId.DESERT) || 0) > 100, "deserts are represented in layered climate output");
assert.ok((biomeSampleCounts.get(BiomeId.SAVANNA) || 0) > 1000, "savannas are represented in layered climate output");
assert.ok((biomeSampleCounts.get(BiomeId.MESA) || 0) > 100, "mesas are represented in layered climate output");
assert.equal(countIncompatibleClimateAdjacency(), 0);

const riverLayer = findLayerSample((sample) => sample.layers.riverBiomeId === BiomeId.RIVER);
assert.ok(riverLayer, "river layer is reachable");
assert.equal(riverLayer.layers.finalBiomeId, BiomeId.RIVER);
assert.ok(riverLayer.layers.riverLayer.channelStrength >= 0.28, "river layer exposes channel strength");
assert.ok(riverLayer.layers.riverLayer.valleyStrength >= riverLayer.layers.riverLayer.channelStrength);
assert.deepEqual(
  riverLayerAt(riverLayer.seed, riverLayer.x, riverLayer.z, riverLayer.height),
  riverLayer.layers.riverLayer,
  "river field is deterministic and reusable outside biome selection",
);

const riverWorld = new World(riverLayer.seed);
const riverHeight = riverWorld.heightAt(riverLayer.x, riverLayer.z);
assert.ok(riverHeight <= SEA_LEVEL, "river channel is water-fillable");
assert.ok(riverHeight >= SEA_LEVEL - 8, "river channel remains a river instead of a deep canyon");

const riverShoulderLayer = findRiverShoulderLoweringSample();
assert.ok(riverShoulderLayer, "river shoulder layer is reachable");
const riverShoulderWorld = new World(riverShoulderLayer.seed);
assert.ok(
  riverShoulderWorld.heightAt(riverShoulderLayer.x, riverShoulderLayer.z) <
    riverShoulderWorld.biomeHeightAt(riverShoulderLayer.x, riverShoulderLayer.z, riverShoulderLayer.layers.finalBiomeId),
  "river shoulders lower nearby common terrain without making it a river biome",
);

const shoreLayer = findLayerSample((sample) => sample.layers.shoreBiomeId != null);
assert.ok(shoreLayer, "shore layer is reachable");
assert.equal(shoreLayer.layers.finalBiomeId, shoreLayer.layers.shoreBiomeId);
assert.ok([BiomeId.BEACH, BiomeId.COLD_BEACH, BiomeId.STONE_BEACH].includes(shoreLayer.layers.shoreBiomeId));

const ordinaryBeachLayer = findLayerSample((sample) => (
  sample.layers.shoreBiomeId === BiomeId.BEACH ||
  sample.layers.shoreBiomeId === BiomeId.COLD_BEACH
));
assert.ok(ordinaryBeachLayer, "ordinary sand or cold beach layer is reachable");
const ordinaryBeachWorld = new World(ordinaryBeachLayer.seed);
assert.ok(
  Math.abs(ordinaryBeachWorld.heightAt(ordinaryBeachLayer.x, ordinaryBeachLayer.z) - SEA_LEVEL) <= 2,
  "ordinary beaches stay near sea level",
);
const ordinaryBeachDeltas = collectOrdinaryBeachDeltas();
assert.ok(ordinaryBeachDeltas.count > 0, "ordinary beach delta samples are collected");
assert.ok(ordinaryBeachDeltas.p95 <= 2, "ordinary beaches avoid frequent 3+ block ledges");

const stoneBeachLayer = findLayerSample((sample) => sample.layers.shoreBiomeId === BiomeId.STONE_BEACH);
assert.ok(stoneBeachLayer, "stone beach layer is reachable");
const stoneBeachWorld = new World(stoneBeachLayer.seed);
assert.ok(
  stoneBeachWorld.heightAt(stoneBeachLayer.x, stoneBeachLayer.z) <= SEA_LEVEL + 11,
  "stone beaches are bounded but can stay rougher than sand beaches",
);

const jungleEdgeLayer = findLayerSample((sample) => (
  sample.layers.edgeBiomeId === BiomeId.JUNGLE_EDGE &&
  sample.layers.finalBiomeId === BiomeId.JUNGLE_EDGE
));
assert.ok(jungleEdgeLayer, "jungle edge layer is reachable");
assert.equal(jungleEdgeLayer.layers.finalBiomeId, BiomeId.JUNGLE_EDGE);

const hillsLayer = findLayerSample((sample) => sample.layers.hillBiomeId != null);
assert.ok(hillsLayer, "hills and plateau layer is reachable");
assert.equal(
  getBiomeCategory(hillsLayer.layers.hillBiomeId),
  getBiomeCategory(hillsLayer.layers.baseBiomeId),
  "hill and plateau variants stay in the same climate group",
);
const mountainVariantLayer = findLayerSample((sample) => (
  sample.layers.rareBiomeId === BiomeId.EXTREME_HILLS_PLUS &&
  sample.layers.finalBiomeId === BiomeId.EXTREME_HILLS_PLUS
));
assert.ok(mountainVariantLayer, "rare Extreme Hills+ mountain variant is reachable");
assert.equal(mountainVariantLayer.layers.baseBiomeId, BiomeId.EXTREME_HILLS);

const world = new World(seed);
const chunk = world.ensureChunk(-1, 2);

for (let lz = 0; lz < 16; lz += 1) {
  for (let lx = 0; lx < 16; lx += 1) {
    const x = chunk.cx * 16 + lx;
    const z = chunk.cz * 16 + lz;
    assert.equal(world.getBiomeIdAt(x, z), chunk.getBiomeLocal(lx, lz));
    assert.equal(world.getBiomeIdAt(x + 0.75, z + 0.25), chunk.getBiomeLocal(lx, lz));
  }
}

assert.notEqual(getBiomeName(world.getBiomeIdAt(-0.25, 32.5)), "Unknown");

const terrainWorld = new World(1);
const oceanColumn = findBiomeColumn(terrainWorld, BiomeId.OCEAN);
const deepOceanColumn = findBiomeColumn(terrainWorld, BiomeId.DEEP_OCEAN);
assert.ok(oceanColumn, "ocean biome is reachable");
assert.ok(deepOceanColumn, "deep ocean biome is reachable");
assert.ok(
  terrainWorld.heightAt(deepOceanColumn.x, deepOceanColumn.z) <= terrainWorld.heightAt(oceanColumn.x, oceanColumn.z) - 8,
  "deep ocean height is meaningfully below ocean height",
);

const plainsStats = heightStatsFor(terrainWorld, BiomeId.PLAINS);
const forestStats = heightStatsFor(terrainWorld, BiomeId.FOREST);
const savannaStats = heightStatsFor(terrainWorld, BiomeId.SAVANNA);
const taigaStats = heightStatsFor(terrainWorld, BiomeId.TAIGA);
const desertStats = heightStatsFor(terrainWorld, BiomeId.DESERT);
const mesaStats = heightStatsFor(terrainWorld, BiomeId.MESA);
const mesaPlateauStats = heightStatsFor(terrainWorld, BiomeId.MESA_PLATEAU);
const swampStats = heightStatsFor(terrainWorld, BiomeId.SWAMP);
const hillsStats = heightStatsFor(terrainWorld, BiomeId.EXTREME_HILLS);
const hillsPlusStats = heightStatsFor(terrainWorld, BiomeId.EXTREME_HILLS_PLUS);
const savannaPlateauStats = heightStatsFor(terrainWorld, BiomeId.SAVANNA_PLATEAU);
const oceanStats = heightStatsFor(terrainWorld, BiomeId.OCEAN);
const deepOceanStats = heightStatsFor(terrainWorld, BiomeId.DEEP_OCEAN);
assert.ok(plainsStats.range <= 14, "plains stay comparatively flat");
assert.ok(plainsStats.range >= 6, "plains retain visible rolling variation");
assert.ok(forestStats.range > plainsStats.range, "forests roll more than plains");
assert.ok(forestStats.range >= 8, "forests retain rolling terrain after roughness retune");
assert.ok(savannaStats.average > plainsStats.average + 2, "savannas sit above plains");
assert.ok(savannaStats.range >= 8, "savannas retain local variation after roughness retune");
assert.ok(taigaStats.average > plainsStats.average, "taigas sit above plains");
assert.ok(mesaStats.range > desertStats.range + 8, "mesas vary more than deserts");
assert.ok(swampStats.range <= 4, "swamps stay near sea level");
assert.ok(hillsStats.average > plainsStats.average + 15, "extreme hills tower above plains");
assert.ok(hillsStats.range > plainsStats.range * 2, "extreme hills are much rougher than plains");
assert.ok(hillsStats.average - hillsStats.min >= 8, "extreme hills preserve lower valley pockets");
assert.ok(hillsStats.max - hillsStats.average >= 18, "extreme hills retain peak bands");
assert.ok(
  Math.abs(
    terrainWorld.biomeHeightAt(-168, -814, BiomeId.EXTREME_HILLS) -
      terrainWorld.biomeHeightAt(-168, -813, BiomeId.EXTREME_HILLS),
  ) >= 3,
  "extreme hills retain occasional local cliffs",
);
assert.ok(hillsPlusStats.average > hillsStats.average, "Extreme Hills+ sits above base Extreme Hills");
assert.ok(hillsPlusStats.range >= hillsStats.range, "Extreme Hills+ remains a rougher mountain variant");
assert.ok(mesaPlateauStats.average > mesaStats.average + 10, "mesa plateaus stay raised above ordinary mesas");
assert.ok(mesaPlateauStats.range < hillsStats.range, "mesa plateau tops stay flatter than mountain ranges");
assert.ok(savannaPlateauStats.average > savannaStats.average + 10, "savanna plateaus stay raised above ordinary savannas");
assert.ok(savannaPlateauStats.range < hillsStats.range, "savanna plateau tops stay flatter than mountain ranges");
assert.ok(deepOceanStats.average <= oceanStats.average - 12, "deep oceans average much deeper than oceans");
const commonSlopeStats = commonBiomeSlopeStatsFor(terrainWorld, currentBiomeHeightAt);
const legacyCommonSlopeStats = commonBiomeSlopeStatsFor(terrainWorld, legacyCommonBiomeHeightAt);
const ruggedSlopeStats = biomeSlopeStatsFor(terrainWorld, BiomeId.EXTREME_HILLS, currentBiomeHeightAt);
assert.ok(
  commonSlopeStats.average < legacyCommonSlopeStats.average * 0.8,
  "common biome high-frequency slope drops from the previous roughness formula",
);
assert.equal(commonSlopeStats.percentAbove1, 0, "common biomes avoid 2+ block one-step jumps in the fixed sample");
assert.ok(commonSlopeStats.percentAbove0 > 0.03, "common biomes retain occasional one-block local rises");
assert.ok(commonSlopeStats.heightRange >= 8, "common biome retune keeps rolling height variation");
assert.ok(
  ruggedSlopeStats.max > commonSlopeStats.max ||
    ruggedSlopeStats.average > commonSlopeStats.average * 2,
  "rugged biome slope is not constrained by a global common-biome clamp",
);

const blendWorld = new World(99);
seedBlendSamples(blendWorld, 0, 0, BiomeId.PLAINS, BiomeId.EXTREME_HILLS);
assert.ok(
  blendWorld.heightAt(0, 0) > blendWorld.biomeHeightAt(0, 0, BiomeId.PLAINS),
  "compatible neighbor biomes smooth border heights",
);
assert.ok(
  blendWorld.heightAt(0, 0) < blendWorld.biomeHeightAt(0, 0, BiomeId.EXTREME_HILLS),
  "compatible neighbor smoothing preserves the center biome influence",
);

seedBlendSamples(blendWorld, 32, 32, BiomeId.DESERT, BiomeId.COLD_TAIGA);
assert.equal(
  blendWorld.heightAt(32, 32),
  blendWorld.biomeHeightAt(32, 32, BiomeId.DESERT),
  "incompatible biome categories do not blend border heights",
);

assert.equal(terrainWorld.baseTerrainBlockForColumn(70, 70), BlockId.STONE);
assert.equal(terrainWorld.blockForColumn(70, 70, BiomeId.PLAINS, 0, 0), BlockId.GRASS);
assert.equal(terrainWorld.blockForColumn(70, 70, BiomeId.DESERT, 0, 0), BlockId.SAND);
assert.equal(
  terrainWorld.blockForColumn(70 - terrainWorld.surfaceDepthAt(0, 0, BiomeId.DESERT), 70, BiomeId.DESERT, 0, 0),
  BlockId.SANDSTONE,
);
assert.equal(terrainWorld.blockForColumn(70, 70, BiomeId.MESA, 0, 0), BlockId.RED_SAND);
assert.notEqual(terrainWorld.blockForColumn(65, 70, BiomeId.MESA, 0, 0), BlockId.STONE);
assert.equal(terrainWorld.blockForColumn(70, 70, BiomeId.BEACH, 0, 0), BlockId.SAND);
assert.equal(terrainWorld.blockForColumn(70, 70, BiomeId.STONE_BEACH, 0, 0), BlockId.STONE);
assert.equal(terrainWorld.blockForColumn(50, 50, BiomeId.DEEP_OCEAN, 0, 0), BlockId.GRAVEL);
assert.equal(terrainWorld.blockForColumn(70, 70, BiomeId.MEGA_TAIGA, 5, 5), BlockId.PODZOL);
assert.equal(terrainWorld.blockForColumn(70, 70, BiomeId.ICE_PLAINS, 0, 0), BlockId.GRASS);
assert.equal(terrainWorld.blockForColumn(71, 70, BiomeId.ICE_PLAINS, 0, 0), BlockId.SNOW);
assert.equal(terrainWorld.blockForColumn(SEA_LEVEL, 50, BiomeId.ICE_PLAINS, 0, 0), BlockId.ICE);
assert.equal(terrainWorld.blockForColumn(72, 72, BiomeId.EXTREME_HILLS, 0, 0), BlockId.GRASS);
assert.equal(terrainWorld.blockForColumn(120, 120, BiomeId.EXTREME_HILLS, 0, 0), BlockId.STONE);
assert.equal(terrainWorld.blockForColumn(120, 120, BiomeId.EXTREME_HILLS_PLUS, 0, 0), BlockId.STONE);
assertGeneratedSurfaceStageUsesBiomeMaterials();

const modified = new World(seed);
modified.migrateLegacyChunkData({
  biomeModifications: [
    ["5,7", BiomeId.DESERT],
    ["1000,1000", 999],
  ],
});
assert.equal(modified.getBiomeIdAt(5, 7), BiomeId.DESERT);
assert.equal(modified.getBiomeIdAt(5.9, 7.1), BiomeId.DESERT);
assert.equal(modified.getBiomeIdAt(1000, 1000), DEFAULT_BIOME_ID);

const modifiedChunk = modified.ensureChunk(0, 0);
assert.equal(modifiedChunk.getBiomeLocal(5, 7), BiomeId.DESERT);

const records = modified.serializeDirtyChunkSectionRecords({ worldId: "test" });
const biomeRecord = records.find((record) => record.cx === 0 && record.cz === 0 && record.sy === 0);
assert.ok(biomeRecord);
assert.deepEqual(biomeRecord.biomes.find(([key]) => key === "5,7"), ["5,7", BiomeId.DESERT]);

const restored = new World(seed);
restored.import({
  seed,
  chunkSections: records,
});
assert.equal(restored.getBiomeIdAt(5, 7), BiomeId.DESERT);
assert.equal(restored.ensureChunk(0, 0).getBiomeLocal(5, 7), BiomeId.DESERT);

console.log("biome tests ok");

function collectBiomeSampleCounts() {
  const counts = new Map();
  for (const sampleSeed of [1, 2, 3, 37, 2028, 3030, 5303, 9090, seed]) {
    const sampledWorld = new World(sampleSeed);
    for (let z = -4096; z <= 4096; z += 32) {
      for (let x = -4096; x <= 4096; x += 32) {
        const biomeId = sampledWorld.computeBiomeIdAt(x, z);
        counts.set(biomeId, (counts.get(biomeId) || 0) + 1);
      }
    }
  }
  return counts;
}

function findLayerSample(predicate) {
  return findLayerSamples(predicate, 1)[0] ?? null;
}

function findLayerSamples(predicate, limit = 8) {
  const samples = [];
  for (const sampleSeed of [1, 2, 3, 37, 2028, 3030, 5303, 9090, seed]) {
    const sampledWorld = new World(sampleSeed);
    for (let z = -4096; z <= 4096; z += 16) {
      for (let x = -4096; x <= 4096; x += 16) {
        const height = sampledWorld.preliminaryHeightAt(x, z);
        const layers = selectBiomeLayers(sampleSeed, x, z, height);
        const sample = { seed: sampleSeed, x, z, height, layers };
        if (!predicate(sample)) continue;
        samples.push(sample);
        if (samples.length >= limit) return samples;
      }
    }
  }
  return samples;
}

function findRiverShoulderLoweringSample() {
  for (const sample of findLayerSamples((candidate) => (
    candidate.layers.riverBiomeId == null &&
    candidate.layers.riverLayer.valleyStrength > 0.25 &&
    isCommonTravelBiome(candidate.layers.finalBiomeId)
  ), 64)) {
    const world = new World(sample.seed);
    if (world.heightAt(sample.x, sample.z) < world.biomeHeightAt(sample.x, sample.z, sample.layers.finalBiomeId)) {
      return sample;
    }
  }
  return null;
}

function findBiomeColumn(world, biomeId) {
  for (let z = -4096; z <= 4096; z += 16) {
    for (let x = -4096; x <= 4096; x += 16) {
      if (world.computeBiomeIdAt(x, z) === biomeId) return { x, z };
    }
  }
  return null;
}

function countIncompatibleClimateAdjacency() {
  let count = 0;
  for (const sampleSeed of [1, 2, 3, seed, 9090]) {
    const sampledWorld = new World(sampleSeed);
    for (let z = -512; z < 512; z += 16) {
      for (let x = -512; x < 512; x += 16) {
        const category = getBiomeCategory(sampledWorld.getBiomeIdAt(x, z));
        for (const [dx, dz] of [[16, 0], [0, 16]]) {
          const neighborCategory = getBiomeCategory(sampledWorld.getBiomeIdAt(x + dx, z + dz));
          if (!areBiomeCategoriesCompatible(category, neighborCategory)) count += 1;
        }
      }
    }
  }
  return count;
}

function collectOrdinaryBeachDeltas() {
  const values = [];
  const samples = findLayerSamples((sample) => (
    sample.layers.shoreBiomeId === BiomeId.BEACH ||
    sample.layers.shoreBiomeId === BiomeId.COLD_BEACH
  ), 6);

  for (const sample of samples) {
    const world = new World(sample.seed);
    for (let z = sample.z - 6; z <= sample.z + 6; z += 1) {
      for (let x = sample.x - 6; x <= sample.x + 6; x += 1) {
        const biomeId = world.computeBiomeIdAt(x, z);
        if (!isOrdinaryBeachOrCommonShoreBiome(biomeId)) continue;
        const height = world.heightAt(x, z);
        for (const [dx, dz] of [[1, 0], [0, 1]]) {
          const neighborBiomeId = world.computeBiomeIdAt(x + dx, z + dz);
          if (!isOrdinaryBeachOrCommonShoreBiome(neighborBiomeId)) continue;
          if (!isOrdinaryBeach(biomeId) && !isOrdinaryBeach(neighborBiomeId)) continue;
          values.push(Math.abs(height - world.heightAt(x + dx, z + dz)));
        }
      }
    }
  }

  values.sort((a, b) => a - b);
  return {
    count: values.length,
    p95: values.length > 0 ? values[Math.floor((values.length - 1) * 0.95)] : 0,
    max: values[values.length - 1] ?? 0,
  };
}

function isOrdinaryBeachOrCommonShoreBiome(biomeId) {
  return isOrdinaryBeach(biomeId) || isCommonTravelBiome(biomeId);
}

function isOrdinaryBeach(biomeId) {
  return biomeId === BiomeId.BEACH || biomeId === BiomeId.COLD_BEACH;
}

function isCommonTravelBiome(biomeId) {
  const category = getBiomeCategory(biomeId);
  if (category === BiomeCategory.OCEAN || category === BiomeCategory.RIVER || category === BiomeCategory.BEACH) {
    return false;
  }
  return ![
    BiomeId.EXTREME_HILLS,
    BiomeId.EXTREME_HILLS_PLUS,
    BiomeId.MESA,
    BiomeId.MESA_PLATEAU,
    BiomeId.SAVANNA_PLATEAU,
    BiomeId.ICE_PLAINS_SPIKES,
  ].includes(biomeId);
}

function heightStatsFor(world, biomeId) {
  const heights = [];
  for (let z = -256; z <= 256; z += 16) {
    for (let x = -256; x <= 256; x += 16) {
      heights.push(world.biomeHeightAt(x, z, biomeId));
    }
  }

  const min = Math.min(...heights);
  const max = Math.max(...heights);
  return {
    min,
    max,
    range: max - min,
    average: heights.reduce((total, height) => total + height, 0) / heights.length,
  };
}

function commonBiomeSlopeStatsFor(world, heightFn) {
  const values = [];
  const heights = [];
  for (const biomeId of COMMON_ROUGHNESS_BIOME_IDS) {
    for (let z = -128; z < 128; z += 2) {
      for (let x = -128; x < 128; x += 2) {
        const height = heightFn(world, x, z, biomeId);
        heights.push(height);
        values.push(Math.abs(height - heightFn(world, x + 1, z, biomeId)));
        values.push(Math.abs(height - heightFn(world, x, z + 1, biomeId)));
      }
    }
  }
  return summarizeSlopeStats(values, heights);
}

function biomeSlopeStatsFor(world, biomeId, heightFn) {
  const values = [];
  const heights = [];
  for (let z = -128; z < 128; z += 2) {
    for (let x = -128; x < 128; x += 2) {
      const height = heightFn(world, x, z, biomeId);
      heights.push(height);
      values.push(Math.abs(height - heightFn(world, x + 1, z, biomeId)));
      values.push(Math.abs(height - heightFn(world, x, z + 1, biomeId)));
    }
  }
  return summarizeSlopeStats(values, heights);
}

function summarizeSlopeStats(values, heights) {
  values.sort((a, b) => a - b);
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  let countAbove0 = 0;
  let countAbove1 = 0;
  for (const height of heights) {
    if (height < minHeight) minHeight = height;
    if (height > maxHeight) maxHeight = height;
  }
  for (const value of values) {
    if (value > 0) countAbove0 += 1;
    if (value > 1) countAbove1 += 1;
  }
  return {
    average: values.reduce((total, value) => total + value, 0) / values.length,
    p95: values[Math.floor((values.length - 1) * 0.95)],
    p99: values[Math.floor((values.length - 1) * 0.99)],
    max: values[values.length - 1],
    percentAbove0: countAbove0 / values.length,
    percentAbove1: countAbove1 / values.length,
    heightRange: maxHeight - minHeight,
  };
}

function currentBiomeHeightAt(world, x, z, biomeId) {
  return world.biomeHeightAt(x, z, biomeId);
}

function legacyCommonBiomeHeightAt(world, x, z, biomeId) {
  const biome = getBiome(biomeId);
  const continent = fbm2(x / 192, z / 192, world.seed + 17, 5) - 0.5;
  const detail = fbm2(x / 42, z / 42, world.seed + 91, 3) - 0.5;
  const roughness = fbm2(x / 18, z / 18, world.seed + 191, 2) - 0.5;
  const variation = Math.max(0, Number.isFinite(biome.heightVariation) ? biome.heightVariation : 0);
  const height =
    SEA_LEVEL +
    biome.baseHeight * 18 +
    continent * (18 + variation * 36) +
    detail * (5 + variation * 24) +
    roughness * variation * 8;
  return Math.max(8, Math.min(WORLD_HEIGHT - 24, Math.floor(height)));
}

function seedBlendSamples(world, x, z, centerBiomeId, neighborBiomeId) {
  for (let oz = -2; oz <= 2; oz += 1) {
    for (let ox = -2; ox <= 2; ox += 1) {
      const biomeId = ox === 0 && oz === 0 ? centerBiomeId : neighborBiomeId;
      world.biomeModifications.set(`${x + ox * 4},${z + oz * 4}`, biomeId);
    }
  }
}

function assertGeneratedSurfaceStageUsesBiomeMaterials() {
  const plains = forcedBiomeColumn(BiomeId.PLAINS);
  assert.equal(plains.chunk.getLocal(plains.lx, plains.height, plains.lz), BlockId.GRASS);
  assert.equal(plains.world.baseTerrainBlockForColumn(plains.height, plains.height), BlockId.STONE);

  const desert = forcedBiomeColumn(BiomeId.DESERT);
  const desertDepth = desert.world.surfaceDepthAt(desert.x, desert.z, BiomeId.DESERT);
  assert.equal(desert.chunk.getLocal(desert.lx, desert.height, desert.lz), BlockId.SAND);
  assert.equal(desert.chunk.getLocal(desert.lx, desert.height - desertDepth, desert.lz), BlockId.SANDSTONE);

  const mesa = forcedBiomeColumn(BiomeId.MESA);
  assert.equal(mesa.chunk.getLocal(mesa.lx, mesa.height, mesa.lz), BlockId.RED_SAND);
  assert.notEqual(mesa.chunk.getLocal(mesa.lx, mesa.height - 4, mesa.lz), BlockId.STONE);

  const stoneBeach = forcedBiomeColumn(BiomeId.STONE_BEACH);
  assert.equal(stoneBeach.chunk.getLocal(stoneBeach.lx, stoneBeach.height, stoneBeach.lz), BlockId.STONE);

  const snowy = forcedBiomeColumn(BiomeId.ICE_PLAINS);
  assert.equal(snowy.chunk.getLocal(snowy.lx, snowy.height, snowy.lz), BlockId.GRASS);
  assert.equal(snowy.chunk.getLocal(snowy.lx, snowy.height + 1, snowy.lz), BlockId.SNOW);
}

function forcedBiomeColumn(biomeId) {
  const world = new World(1);
  for (let z = -8; z < 24; z += 1) {
    for (let x = -8; x < 24; x += 1) {
      world.biomeModifications.set(`${x},${z}`, biomeId);
    }
  }
  const chunk = world.generateChunk(0, 0, { decorate: false });
  let sample = { lx: 0, lz: 0, height: world.heightAt(0, 0) };
  for (let lz = 0; lz < 16; lz += 1) {
    for (let lx = 0; lx < 16; lx += 1) {
      const height = world.heightAt(lx, lz);
      if (height > sample.height) sample = { lx, lz, height };
    }
  }
  return {
    world,
    chunk,
    x: sample.lx,
    z: sample.lz,
    ...sample,
  };
}

function assertSetEqual(actual, expected) {
  assert.deepEqual(new Set(actual), new Set(expected));
}
