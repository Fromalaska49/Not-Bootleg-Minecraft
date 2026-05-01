import { SEA_LEVEL } from "../core/config.js";
import { fbm2, hash2 } from "./noise.js";
import { BlockId } from "./blocks.js";

export const BiomeCategory = Object.freeze({
  SNOWY: "snowy",
  COLD: "cold",
  MEDIUM: "medium",
  DRY_WARM: "dry_warm",
  OCEAN: "ocean",
  BEACH: "beach",
  RIVER: "river",
  RARE: "rare",
});

export const BiomeId = Object.freeze({
  PLAINS: 0,
  FOREST: 1,
  DESERT: 2,
  SUNFLOWER_PLAINS: 3,
  FLOWER_FOREST: 4,
  BIRCH_FOREST: 5,
  ROOFED_FOREST: 6,
  SAVANNA: 7,
  TAIGA: 8,
  COLD_TAIGA: 9,
  MEGA_TAIGA: 10,
  EXTREME_HILLS: 11,
  SWAMP: 12,
  JUNGLE: 13,
  OCEAN: 14,
  DEEP_OCEAN: 15,
  RIVER: 16,
  BEACH: 17,
  STONE_BEACH: 18,
  COLD_BEACH: 19,
  MESA: 20,
  ICE_PLAINS: 21,
  ICE_PLAINS_SPIKES: 22,
  MUSHROOM_ISLAND: 23,
  DESERT_HILLS: 24,
  FOREST_HILLS: 25,
  TAIGA_HILLS: 26,
  COLD_TAIGA_HILLS: 27,
  JUNGLE_EDGE: 28,
  SAVANNA_PLATEAU: 29,
  MESA_PLATEAU: 30,
  BIRCH_FOREST_HILLS: 31,
  EXTREME_HILLS_PLUS: 32,
});

export const DEFAULT_BIOME_ID = BiomeId.PLAINS;

const GRASS_SURFACE = Object.freeze({
  top: BlockId.GRASS,
  filler: BlockId.DIRT,
  underwaterTop: BlockId.SAND,
  oceanFloor: BlockId.GRAVEL,
  baseDepth: 3,
});
const SAND_SURFACE = Object.freeze({
  top: BlockId.SAND,
  filler: BlockId.SAND,
  deepFiller: BlockId.SANDSTONE,
  underwaterTop: BlockId.SAND,
  baseDepth: 4,
});
const RED_SAND_SURFACE = Object.freeze({
  top: BlockId.RED_SAND,
  filler: BlockId.HARDENED_CLAY,
  deepFiller: BlockId.HARDENED_CLAY,
  underwaterTop: BlockId.RED_SAND,
  mesaBands: true,
  baseDepth: 5,
});
const SNOW_SURFACE = Object.freeze({
  top: BlockId.GRASS,
  filler: BlockId.DIRT,
  underwaterTop: BlockId.SAND,
  oceanFloor: BlockId.GRAVEL,
  snowLayer: true,
  freezesWater: true,
  baseDepth: 3,
});
const STONE_SURFACE = Object.freeze({
  top: BlockId.STONE,
  filler: BlockId.STONE,
  underwaterTop: BlockId.STONE,
  oceanFloor: BlockId.STONE,
  baseDepth: 2,
});
const MOUNTAIN_SURFACE = Object.freeze({
  top: BlockId.GRASS,
  filler: BlockId.DIRT,
  underwaterTop: BlockId.GRAVEL,
  oceanFloor: BlockId.STONE,
  exposedStone: true,
  baseDepth: 3,
});
const PODZOL_SURFACE = Object.freeze({
  top: BlockId.PODZOL,
  filler: BlockId.DIRT,
  underwaterTop: BlockId.GRAVEL,
  oceanFloor: BlockId.GRAVEL,
  coarseDirtPatches: true,
  baseDepth: 3,
});
const MYCELIUM_SURFACE = Object.freeze({
  top: BlockId.MYCELIUM,
  filler: BlockId.DIRT,
  underwaterTop: BlockId.SAND,
  baseDepth: 3,
});
const OCEAN_SURFACE = Object.freeze({
  top: BlockId.GRAVEL,
  filler: BlockId.GRAVEL,
  deepFiller: BlockId.STONE,
  underwaterTop: BlockId.GRAVEL,
  oceanFloor: BlockId.GRAVEL,
  baseDepth: 3,
});

const EMPTY_DECORATIONS = Object.freeze([]);
const EMPTY_SPAWNS = Object.freeze([]);

const BIOME_DEFINITIONS = Object.freeze([
  biome(BiomeId.PLAINS, "plains", "Plains", BiomeCategory.MEDIUM, 0.8, 0.4, 0.125, 0.05, GRASS_SURFACE, {
    decorations: ["grass", "flowers"],
    spawns: ["sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.FOREST, "forest", "Forest", BiomeCategory.MEDIUM, 0.7, 0.8, 0.1, 0.2, GRASS_SURFACE, {
    decorations: ["oak_trees", "flowers"],
    spawns: ["sheep", "pig", "chicken", "cow", "wolf"],
  }),
  biome(BiomeId.FOREST_HILLS, "forest_hills", "Forest Hills", BiomeCategory.MEDIUM, 0.7, 0.8, 0.45, 0.35, GRASS_SURFACE, {
    decorations: ["oak_trees", "flowers"],
    spawns: ["sheep", "pig", "chicken", "cow", "wolf"],
  }),
  biome(BiomeId.DESERT, "desert", "Desert", BiomeCategory.DRY_WARM, 2.0, 0.0, 0.125, 0.05, SAND_SURFACE, {
    precipitation: false,
    decorations: ["cactus", "dead_bush"],
    spawns: ["rabbit"],
  }),
  biome(BiomeId.DESERT_HILLS, "desert_hills", "Desert Hills", BiomeCategory.DRY_WARM, 2.0, 0.0, 0.45, 0.3, SAND_SURFACE, {
    precipitation: false,
    decorations: ["cactus", "dead_bush"],
    spawns: ["rabbit"],
  }),
  biome(BiomeId.SUNFLOWER_PLAINS, "sunflower_plains", "Sunflower Plains", BiomeCategory.MEDIUM, 0.8, 0.4, 0.125, 0.05, GRASS_SURFACE, {
    decorations: ["grass", "sunflowers"],
    spawns: ["sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.FLOWER_FOREST, "flower_forest", "Flower Forest", BiomeCategory.MEDIUM, 0.7, 0.8, 0.1, 0.4, GRASS_SURFACE, {
    decorations: ["oak_trees", "birch_trees", "many_flowers"],
    spawns: ["sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.BIRCH_FOREST, "birch_forest", "Birch Forest", BiomeCategory.MEDIUM, 0.6, 0.6, 0.1, 0.2, GRASS_SURFACE, {
    decorations: ["birch_trees"],
    spawns: ["sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.BIRCH_FOREST_HILLS, "birch_forest_hills", "Birch Forest Hills", BiomeCategory.MEDIUM, 0.6, 0.6, 0.45, 0.35, GRASS_SURFACE, {
    decorations: ["birch_trees"],
    spawns: ["sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.ROOFED_FOREST, "roofed_forest", "Roofed Forest", BiomeCategory.MEDIUM, 0.7, 0.8, 0.1, 0.2, GRASS_SURFACE, {
    decorations: ["dark_oak_trees", "mushrooms"],
    spawns: ["sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.SAVANNA, "savanna", "Savanna", BiomeCategory.DRY_WARM, 1.2, 0.0, 0.28, 0.16, GRASS_SURFACE, {
    precipitation: false,
    decorations: ["acacia_trees", "tall_grass"],
    spawns: ["horse", "sheep", "cow"],
  }),
  biome(BiomeId.SAVANNA_PLATEAU, "savanna_plateau", "Savanna Plateau", BiomeCategory.DRY_WARM, 1.0, 0.0, 1.1, 0.35, GRASS_SURFACE, {
    precipitation: false,
    decorations: ["acacia_trees", "tall_grass"],
    spawns: ["horse", "sheep", "cow"],
  }),
  biome(BiomeId.TAIGA, "taiga", "Taiga", BiomeCategory.COLD, 0.25, 0.8, 0.2, 0.2, GRASS_SURFACE, {
    decorations: ["spruce_trees", "ferns"],
    spawns: ["wolf", "sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.TAIGA_HILLS, "taiga_hills", "Taiga Hills", BiomeCategory.COLD, 0.25, 0.8, 0.45, 0.35, GRASS_SURFACE, {
    decorations: ["spruce_trees", "ferns"],
    spawns: ["wolf", "sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.COLD_TAIGA, "cold_taiga", "Cold Taiga", BiomeCategory.SNOWY, -0.5, 0.4, 0.2, 0.2, SNOW_SURFACE, {
    decorations: ["snowy_spruce_trees", "ferns"],
    spawns: ["wolf", "rabbit"],
  }),
  biome(BiomeId.COLD_TAIGA_HILLS, "cold_taiga_hills", "Cold Taiga Hills", BiomeCategory.SNOWY, -0.5, 0.4, 0.45, 0.35, SNOW_SURFACE, {
    decorations: ["snowy_spruce_trees", "ferns"],
    spawns: ["wolf", "rabbit"],
  }),
  biome(BiomeId.MEGA_TAIGA, "mega_taiga", "Mega Taiga", BiomeCategory.COLD, 0.3, 0.8, 0.2, 0.4, PODZOL_SURFACE, {
    decorations: ["large_spruce_trees", "podzol", "ferns"],
    spawns: ["wolf", "sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.EXTREME_HILLS, "extreme_hills", "Extreme Hills", BiomeCategory.COLD, 0.2, 0.3, 1.0, 0.5, MOUNTAIN_SURFACE, {
    decorations: ["spruce_trees", "exposed_stone"],
    spawns: ["sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.EXTREME_HILLS_PLUS, "extreme_hills_plus", "Extreme Hills+", BiomeCategory.COLD, 0.2, 0.3, 1.15, 0.65, MOUNTAIN_SURFACE, {
    decorations: ["spruce_trees", "exposed_stone"],
    spawns: ["sheep", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.SWAMP, "swamp", "Swamp", BiomeCategory.MEDIUM, 0.8, 0.9, -0.2, 0.1, GRASS_SURFACE, {
    decorations: ["swamp_trees", "lily_pads", "mushrooms"],
    spawns: ["slime", "pig", "chicken", "cow"],
  }),
  biome(BiomeId.JUNGLE, "jungle", "Jungle", BiomeCategory.MEDIUM, 0.95, 0.9, 0.2, 0.4, GRASS_SURFACE, {
    decorations: ["jungle_trees", "vines", "melons"],
    spawns: ["ocelot", "chicken", "pig"],
  }),
  biome(BiomeId.JUNGLE_EDGE, "jungle_edge", "Jungle Edge", BiomeCategory.MEDIUM, 0.95, 0.8, 0.1, 0.2, GRASS_SURFACE, {
    decorations: ["jungle_trees", "melons"],
    spawns: ["ocelot", "chicken", "pig"],
  }),
  biome(BiomeId.OCEAN, "ocean", "Ocean", BiomeCategory.OCEAN, 0.5, 0.5, -1.0, 0.1, OCEAN_SURFACE, {
    spawns: ["squid"],
  }),
  biome(BiomeId.DEEP_OCEAN, "deep_ocean", "Deep Ocean", BiomeCategory.OCEAN, 0.5, 0.5, -1.8, 0.1, OCEAN_SURFACE, {
    spawns: ["squid"],
  }),
  biome(BiomeId.RIVER, "river", "River", BiomeCategory.RIVER, 0.5, 0.5, -0.5, 0.0, SAND_SURFACE, {
    spawns: ["squid"],
  }),
  biome(BiomeId.BEACH, "beach", "Beach", BiomeCategory.BEACH, 0.8, 0.4, 0.0, 0.025, SAND_SURFACE),
  biome(BiomeId.STONE_BEACH, "stone_beach", "Stone Beach", BiomeCategory.BEACH, 0.2, 0.3, 0.1, 0.8, STONE_SURFACE),
  biome(BiomeId.COLD_BEACH, "cold_beach", "Cold Beach", BiomeCategory.BEACH, 0.05, 0.3, 0.0, 0.025, SAND_SURFACE),
  biome(BiomeId.MESA, "mesa", "Mesa", BiomeCategory.DRY_WARM, 2.0, 0.0, 0.1, 0.2, RED_SAND_SURFACE, {
    precipitation: false,
    decorations: ["dead_bush"],
  }),
  biome(BiomeId.MESA_PLATEAU, "mesa_plateau", "Mesa Plateau", BiomeCategory.DRY_WARM, 2.0, 0.0, 1.0, 0.35, RED_SAND_SURFACE, {
    precipitation: false,
    decorations: ["dead_bush"],
  }),
  biome(BiomeId.ICE_PLAINS, "ice_plains", "Ice Plains", BiomeCategory.SNOWY, 0.0, 0.5, 0.125, 0.05, SNOW_SURFACE, {
    decorations: ["snow", "ice"],
    spawns: ["rabbit"],
  }),
  biome(BiomeId.ICE_PLAINS_SPIKES, "ice_plains_spikes", "Ice Plains Spikes", BiomeCategory.SNOWY, 0.0, 0.5, 0.425, 0.45, SNOW_SURFACE, {
    decorations: ["packed_ice_spikes"],
    spawns: ["rabbit"],
  }),
  biome(BiomeId.MUSHROOM_ISLAND, "mushroom_island", "Mushroom Island", BiomeCategory.RARE, 0.9, 1.0, 0.2, 0.3, MYCELIUM_SURFACE, {
    decorations: ["giant_mushrooms"],
    spawns: ["mooshroom"],
  }),
]);

export const BIOMES = [];
export const BIOMES_BY_KEY = new Map();
export const BIOMES_BY_CATEGORY = new Map();

for (const biomeDefinition of BIOME_DEFINITIONS) {
  BIOMES[biomeDefinition.id] = biomeDefinition;
  BIOMES_BY_KEY.set(biomeDefinition.key, biomeDefinition);
  const group = BIOMES_BY_CATEGORY.get(biomeDefinition.category) || [];
  group.push(biomeDefinition);
  BIOMES_BY_CATEGORY.set(biomeDefinition.category, group);
}

export const BIOME_CATEGORY_IDS = Object.freeze(
  Object.fromEntries([...BIOMES_BY_CATEGORY].map(([category, biomes]) => [
    category,
    Object.freeze(biomes.map((entry) => entry.id)),
  ])),
);

export const CLIMATE_BIOME_CATEGORY_IDS = Object.freeze({
  [BiomeCategory.SNOWY]: BIOME_CATEGORY_IDS[BiomeCategory.SNOWY] || Object.freeze([]),
  [BiomeCategory.COLD]: BIOME_CATEGORY_IDS[BiomeCategory.COLD] || Object.freeze([]),
  [BiomeCategory.MEDIUM]: BIOME_CATEGORY_IDS[BiomeCategory.MEDIUM] || Object.freeze([]),
  [BiomeCategory.DRY_WARM]: BIOME_CATEGORY_IDS[BiomeCategory.DRY_WARM] || Object.freeze([]),
});

export const UNKNOWN_BIOME = Object.freeze({
  id: -1,
  key: "unknown",
  name: "Unknown",
  category: BiomeCategory.MEDIUM,
  temperature: 0,
  rainfall: 0,
  baseHeight: 0,
  heightVariation: 0,
  surface: GRASS_SURFACE,
  precipitation: false,
  decorations: EMPTY_DECORATIONS,
  spawns: EMPTY_SPAWNS,
});

export function getBiome(id) {
  return BIOMES[id] || UNKNOWN_BIOME;
}

export function getBiomeByKey(key) {
  return BIOMES_BY_KEY.get(key) || UNKNOWN_BIOME;
}

export function getBiomeName(id) {
  return getBiome(id).name;
}

export function getBiomeCategory(id) {
  return getBiome(id).category;
}

export function isKnownBiomeId(id) {
  return Number.isInteger(id) && Boolean(BIOMES[id]);
}

export function areBiomeCategoriesCompatible(a, b) {
  if (a === b) return true;

  return !(
    (a === BiomeCategory.SNOWY && b === BiomeCategory.DRY_WARM) ||
    (a === BiomeCategory.DRY_WARM && b === BiomeCategory.SNOWY) ||
    (a === BiomeCategory.COLD && b === BiomeCategory.DRY_WARM) ||
    (a === BiomeCategory.DRY_WARM && b === BiomeCategory.COLD)
  );
}

export function normalizeBiomeId(id) {
  const numericId = typeof id === "string" && id.trim() !== "" ? Number(id) : id;
  return isKnownBiomeId(numericId) ? numericId : DEFAULT_BIOME_ID;
}

export function selectBiomeId(seed, x, z, height = SEA_LEVEL + 1) {
  return selectBiomeLayers(seed, x, z, height).finalBiomeId;
}

export function selectBiomeLayers(seed, x, z, height = SEA_LEVEL + 1) {
  const columnX = Math.floor(x);
  const columnZ = Math.floor(z);
  const climate = climateAt(seed, columnX, columnZ);
  const landOcean = landOceanLayer(seed, columnX, columnZ, height);

  if (landOcean.kind === "deep_ocean" || landOcean.kind === "ocean") {
    return freezeBiomeLayers({
      x: columnX,
      z: columnZ,
      height,
      climate,
      landOcean,
      riverLayer: riverLayerAt(seed, columnX, columnZ, height, landOcean),
      baseBiomeId: landOcean.biomeId,
      finalBiomeId: landOcean.biomeId,
    });
  }

  const baseBiomeId = chooseBaseLandBiome(seed, columnX, columnZ, climate);
  const edgeBiomeId = applyBiomeEdgeLayer(seed, columnX, columnZ, baseBiomeId, climate);
  const edgeOrBaseBiomeId = edgeBiomeId ?? baseBiomeId;
  const hillBiomeId = applyHillAndPlateauLayer(seed, columnX, columnZ, edgeOrBaseBiomeId);
  const hillOrBaseBiomeId = hillBiomeId ?? edgeOrBaseBiomeId;
  const rareBiomeId = applyRareVariantLayer(seed, columnX, columnZ, baseBiomeId, hillOrBaseBiomeId, climate);
  const variantBiomeId = rareBiomeId ?? hillOrBaseBiomeId;
  const riverLayer = riverLayerAt(seed, columnX, columnZ, height, landOcean);
  const riverBiomeId = riverLayer.isRiver ? BiomeId.RIVER : null;
  const shoreBiomeId = !riverBiomeId && landOcean.kind === "shore"
    ? beachBiomeForClimate(seed, columnX, columnZ, variantBiomeId, climate)
    : null;

  return freezeBiomeLayers({
    x: columnX,
    z: columnZ,
    height,
    climate,
    landOcean,
    baseBiomeId,
    edgeBiomeId,
    hillBiomeId,
    rareBiomeId,
    riverLayer,
    riverBiomeId,
    shoreBiomeId,
    finalBiomeId: riverBiomeId ?? shoreBiomeId ?? variantBiomeId,
  });
}

export function riverLayerAt(seed, x, z, height = SEA_LEVEL + 1, landOcean = null) {
  const canRiver = landOcean ? landOcean.canRiver : height > SEA_LEVEL - 2;
  if (!canRiver || height <= SEA_LEVEL - 2) {
    return freezeRiverLayer({
      distance: 1,
      channelStrength: 0,
      valleyStrength: 0,
      isRiver: false,
    });
  }

  const channelDistance = Math.abs(fbm2(x / 96, z / 96, seed + 4301, 4) - 0.5);
  const detailDistance = Math.abs(fbm2(x / 24, z / 24, seed + 4302, 2) - 0.5);
  const meanderDistance = Math.abs(fbm2((x + 37) / 192, (z - 53) / 192, seed + 4303, 2) - 0.5);
  const continuity = 1 - smoothstep(0.2, 0.36, detailDistance);
  const distance = channelDistance + Math.max(0, detailDistance - 0.18) * 0.12 + meanderDistance * 0.018;
  const channelStrength = clamp01((1 - smoothstep(0.012, 0.034, distance)) * continuity);
  const valleyStrength = clamp01((1 - smoothstep(0.034, 0.115, distance)) * (0.55 + continuity * 0.45));

  return freezeRiverLayer({
    distance,
    channelStrength,
    valleyStrength: Math.max(channelStrength, valleyStrength),
    isRiver: channelStrength >= 0.28,
  });
}

export function climateAt(seed, x, z) {
  const temperature = clamp01(
    fbm2(x / 512, z / 512, seed + 1201, 5) * 0.72 +
    fbm2(x / 96, z / 96, seed + 1202, 2) * 0.28,
  );
  const rainfall = clamp01(
    fbm2(x / 512, z / 512, seed + 2201, 5) * 0.72 +
    fbm2(x / 128, z / 128, seed + 2202, 2) * 0.28,
  );

  let category = BiomeCategory.MEDIUM;
  if (temperature < 0.2) {
    category = BiomeCategory.SNOWY;
  } else if (temperature < 0.42) {
    category = BiomeCategory.COLD;
  } else if (temperature > 0.62 && rainfall < 0.5) {
    category = BiomeCategory.DRY_WARM;
  }

  return { temperature, rainfall, category };
}

function landOceanLayer(seed, x, z, height) {
  const shoreNoise = fbm2(x / 192, z / 192, seed + 1801, 3) - 0.5;
  if (height <= SEA_LEVEL - 11) {
    return Object.freeze({
      kind: "deep_ocean",
      biomeId: BiomeId.DEEP_OCEAN,
      canRiver: false,
    });
  }
  if (height <= SEA_LEVEL - 3) {
    return Object.freeze({
      kind: "ocean",
      biomeId: BiomeId.OCEAN,
      canRiver: false,
    });
  }
  if (height <= SEA_LEVEL + 1 + shoreNoise * 3) {
    return Object.freeze({
      kind: "shore",
      biomeId: null,
      canRiver: true,
    });
  }
  return Object.freeze({
    kind: "land",
    biomeId: null,
    canRiver: true,
  });
}

function chooseBaseLandBiome(seed, x, z, climate) {
  const variant = hash2(Math.floor(x / 64), Math.floor(z / 64), seed + 3301);
  const local = fbm2(x / 144, z / 144, seed + 3302, 3);

  switch (climate.category) {
    case BiomeCategory.SNOWY:
      if (climate.rainfall > 0.62 || local > 0.72) return BiomeId.COLD_TAIGA;
      return BiomeId.ICE_PLAINS;
    case BiomeCategory.COLD:
      if (local > 0.78) return BiomeId.EXTREME_HILLS;
      if (variant > 0.78) return BiomeId.MEGA_TAIGA;
      return BiomeId.TAIGA;
    case BiomeCategory.DRY_WARM:
      if (climate.rainfall < 0.28 || (climate.rainfall < 0.34 && local > 0.52)) return BiomeId.DESERT;
      if (variant > 0.84) return BiomeId.MESA;
      return BiomeId.SAVANNA;
    case BiomeCategory.MEDIUM:
    default:
      if (climate.rainfall > 0.78 && climate.temperature > 0.55) return BiomeId.JUNGLE;
      if (climate.rainfall > 0.72 && local < 0.32) return BiomeId.SWAMP;
      if (climate.rainfall > 0.68 && variant > 0.72) return BiomeId.ROOFED_FOREST;
      if (climate.rainfall > 0.48 && local > 0.52) return BiomeId.BIRCH_FOREST;
      if (climate.rainfall > 0.45) return BiomeId.FOREST;
      return BiomeId.PLAINS;
  }
}

function applyBiomeEdgeLayer(seed, x, z, baseBiomeId, climate) {
  if (baseBiomeId !== BiomeId.JUNGLE) return null;

  const edgeNoise = fbm2(x / 56, z / 56, seed + 6201, 2);
  if (edgeNoise < 0.2) return BiomeId.JUNGLE_EDGE;

  let nonJungleNeighbors = 0;
  for (const [dx, dz] of [[32, 0], [-32, 0], [0, 32], [0, -32]]) {
    const nearbyClimate = climateAt(seed, x + dx, z + dz);
    if (nearbyClimate.category !== climate.category) {
      nonJungleNeighbors += 1;
      continue;
    }
    if (chooseBaseLandBiome(seed, x + dx, z + dz, nearbyClimate) !== BiomeId.JUNGLE) {
      nonJungleNeighbors += 1;
    }
  }

  return nonJungleNeighbors >= 3 ? BiomeId.JUNGLE_EDGE : null;
}

function applyHillAndPlateauLayer(seed, x, z, biomeId) {
  const cellRoll = hash2(Math.floor(x / 64), Math.floor(z / 64), seed + 5401);
  const local = fbm2(x / 112, z / 112, seed + 5402, 3);
  const hill = cellRoll > 0.82 || local > 0.76;
  const plateau = cellRoll > 0.72 || local > 0.68;

  switch (biomeId) {
    case BiomeId.DESERT:
      return hill ? BiomeId.DESERT_HILLS : null;
    case BiomeId.FOREST:
      return hill ? BiomeId.FOREST_HILLS : null;
    case BiomeId.BIRCH_FOREST:
      return hill ? BiomeId.BIRCH_FOREST_HILLS : null;
    case BiomeId.TAIGA:
      return hill ? BiomeId.TAIGA_HILLS : null;
    case BiomeId.COLD_TAIGA:
      return hill ? BiomeId.COLD_TAIGA_HILLS : null;
    case BiomeId.SAVANNA:
      return plateau ? BiomeId.SAVANNA_PLATEAU : null;
    case BiomeId.MESA:
      return plateau ? BiomeId.MESA_PLATEAU : null;
    default:
      return null;
  }
}

function applyRareVariantLayer(seed, x, z, baseBiomeId, biomeId, climate) {
  const cellX = Math.floor(x / 48);
  const cellZ = Math.floor(z / 48);
  const rare = hash2(cellX, cellZ, seed + 7201);
  const local = fbm2(x / 96, z / 96, seed + 7202, 2);

  if (rare > 0.994 && climate.temperature > 0.6 && climate.rainfall > 0.6) {
    return BiomeId.MUSHROOM_ISLAND;
  }
  if (baseBiomeId === BiomeId.PLAINS && rare > 0.9) return BiomeId.SUNFLOWER_PLAINS;
  if (
    (baseBiomeId === BiomeId.FOREST || biomeId === BiomeId.FOREST_HILLS) &&
    climate.rainfall > 0.58 &&
    rare > 0.78
  ) {
    return BiomeId.FLOWER_FOREST;
  }
  if (baseBiomeId === BiomeId.ICE_PLAINS && (rare > 0.94 || local > 0.82)) {
    return BiomeId.ICE_PLAINS_SPIKES;
  }
  if (baseBiomeId === BiomeId.EXTREME_HILLS && rare > 0.88) {
    return BiomeId.EXTREME_HILLS_PLUS;
  }

  return null;
}

function isRiverLayer(seed, x, z, height, landOcean) {
  return riverLayerAt(seed, x, z, height, landOcean).isRiver;
}

function beachBiomeForClimate(seed, x, z, biomeId, climate) {
  const category = getBiomeCategory(biomeId);
  if (category === BiomeCategory.SNOWY || category === BiomeCategory.COLD) return BiomeId.COLD_BEACH;
  if (
    biomeId === BiomeId.EXTREME_HILLS ||
    biomeId === BiomeId.EXTREME_HILLS_PLUS ||
    biomeId === BiomeId.MESA ||
    biomeId === BiomeId.MESA_PLATEAU
  ) {
    return BiomeId.STONE_BEACH;
  }
  if (climate.rainfall < 0.42 && hash2(Math.floor(x / 32), Math.floor(z / 32), seed + 5301) > 0.78) {
    return BiomeId.STONE_BEACH;
  }
  return BiomeId.BEACH;
}

function freezeBiomeLayers(layers) {
  return Object.freeze({
    edgeBiomeId: null,
    hillBiomeId: null,
    rareBiomeId: null,
    riverLayer: freezeRiverLayer(),
    riverBiomeId: null,
    shoreBiomeId: null,
    ...layers,
    climate: Object.freeze({ ...layers.climate }),
    riverLayer: freezeRiverLayer(layers.riverLayer),
  });
}

function freezeRiverLayer(layer = {}) {
  return Object.freeze({
    distance: Number.isFinite(layer.distance) ? layer.distance : 1,
    channelStrength: clamp01(layer.channelStrength ?? 0),
    valleyStrength: clamp01(layer.valleyStrength ?? 0),
    isRiver: Boolean(layer.isRiver),
  });
}

function biome(id, key, name, category, temperature, rainfall, baseHeight, heightVariation, surface, {
  precipitation = temperature <= 1.0,
  decorations = EMPTY_DECORATIONS,
  spawns = EMPTY_SPAWNS,
} = {}) {
  return Object.freeze({
    id,
    key,
    name,
    category,
    temperature,
    rainfall,
    baseHeight,
    heightVariation,
    surface,
    precipitation,
    decorations: Object.freeze([...decorations]),
    spawns: Object.freeze([...spawns]),
  });
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0, edge1, value) {
  if (edge0 === edge1) return value < edge0 ? 0 : 1;
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
