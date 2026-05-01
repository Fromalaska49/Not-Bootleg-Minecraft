import {
  CHUNK_SIZE,
  SEA_LEVEL,
  WORLD_HEIGHT,
} from "../core/config.js";
import { BlockId } from "./blocks.js";
import { createItemStack } from "./inventory.js";
import { ItemId } from "./items.js";
import { hash2 } from "./noise.js";

export const STRUCTURE_GENERATION_VERSION = 4;

export const StructureType = Object.freeze({
  DUNGEON: "dungeon",
  VILLAGE: "village",
  DESERT_PYRAMID: "desert_pyramid",
  JUNGLE_TEMPLE: "jungle_temple",
  WITCH_HUT: "witch_hut",
  MINESHAFT: "mineshaft",
  STRONGHOLD: "stronghold",
});

const DUNGEON_CELL_SIZE = CHUNK_SIZE;
const DUNGEON_CHANCE = 0.055;
const DUNGEON_HEIGHT = 6;
const DUNGEON_MIN_FLOOR_Y = 12;
const DUNGEON_MAX_FLOOR_Y = 48;
const DUNGEON_MAX_HALF_SIZE = 5;
const DUNGEON_LOOT_ROLLS = 8;
const DUNGEON_SEED_OFFSET = 7201;
const DUNGEON_MOBS = Object.freeze(["zombie", "zombie", "skeleton", "spider"]);
const DUNGEON_LOOT_TABLE = Object.freeze([
  Object.freeze({ itemId: ItemId.GUNPOWDER, min: 1, max: 4, weight: 10 }),
  Object.freeze({ itemId: ItemId.STRING, min: 1, max: 4, weight: 10 }),
  Object.freeze({ itemId: ItemId.WHEAT, min: 1, max: 4, weight: 10 }),
  Object.freeze({ itemId: ItemId.BREAD, min: 1, max: 1, weight: 10 }),
  Object.freeze({ itemId: ItemId.SADDLE, min: 1, max: 1, weight: 10 }),
  Object.freeze({ itemId: ItemId.IRON_INGOT, min: 1, max: 4, weight: 10 }),
  Object.freeze({ itemId: ItemId.BUCKET, min: 1, max: 1, weight: 10 }),
  Object.freeze({ itemId: ItemId.REDSTONE_DUST, min: 1, max: 4, weight: 10 }),
  Object.freeze({ itemId: ItemId.NAME_TAG, min: 1, max: 1, weight: 10 }),
  Object.freeze({ itemId: ItemId.GOLDEN_APPLE, min: 1, max: 1, weight: 1 }),
  Object.freeze({ itemId: ItemId.MUSIC_DISC_13, min: 1, max: 1, weight: 4 }),
  Object.freeze({ itemId: ItemId.MUSIC_DISC_CAT, min: 1, max: 1, weight: 4 }),
  Object.freeze({ itemId: ItemId.IRON_HORSE_ARMOR, min: 1, max: 1, weight: 5 }),
  Object.freeze({ itemId: ItemId.GOLDEN_HORSE_ARMOR, min: 1, max: 1, weight: 2 }),
  Object.freeze({ itemId: ItemId.DIAMOND_HORSE_ARMOR, min: 1, max: 1, weight: 1 }),
  Object.freeze({ itemId: ItemId.ENCHANTED_BOOK, min: 1, max: 1, weight: 1 }),
]);
const DUNGEON_LOOT_WEIGHT = DUNGEON_LOOT_TABLE.reduce((total, entry) => total + entry.weight, 0);

export function getStructureCandidatesForChunk(world, chunk) {
  if (!world?.structureGenerationEnabled || !chunk) return [];

  const chunkBounds = chunkWorldBounds(chunk.cx, chunk.cz);
  const startCellX = floorDiv(chunkBounds.minX - DUNGEON_MAX_HALF_SIZE, DUNGEON_CELL_SIZE);
  const endCellX = floorDiv(chunkBounds.maxX + DUNGEON_MAX_HALF_SIZE, DUNGEON_CELL_SIZE);
  const startCellZ = floorDiv(chunkBounds.minZ - DUNGEON_MAX_HALF_SIZE, DUNGEON_CELL_SIZE);
  const endCellZ = floorDiv(chunkBounds.maxZ + DUNGEON_MAX_HALF_SIZE, DUNGEON_CELL_SIZE);
  const candidates = [];

  for (let cellZ = startCellZ; cellZ <= endCellZ; cellZ += 1) {
    for (let cellX = startCellX; cellX <= endCellX; cellX += 1) {
      const dungeon = createDungeonCandidate(world, cellX, cellZ);
      if (dungeon && boxesOverlapXZ(dungeon.bounds, chunkBounds)) {
        candidates.push(dungeon);
      }
    }
  }

  candidates.sort(compareStructureCandidates);
  return candidates;
}

export function getDungeonBlockState(candidate, x, y, z) {
  if (candidate?.type !== StructureType.DUNGEON || !pointInsideBox(candidate.bounds, x, y, z)) {
    return null;
  }

  if (x === candidate.centerX && y === candidate.floorY + 1 && z === candidate.centerZ) {
    return { id: BlockId.MONSTER_SPAWNER, metadata: 0 };
  }

  for (const chest of candidate.chests) {
    if (x === chest.x && y === candidate.floorY + 1 && z === chest.z) {
      return { id: BlockId.CHEST, metadata: 0 };
    }
  }

  if (isCandidateWallOpening(candidate, x, y, z)) {
    return { id: BlockId.AIR, metadata: 0 };
  }

  if (y === candidate.floorY) {
    return { id: getDungeonFloorBlock(candidate, x, z), metadata: 0 };
  }

  const wall = x === candidate.bounds.minX ||
    x === candidate.bounds.maxX ||
    z === candidate.bounds.minZ ||
    z === candidate.bounds.maxZ ||
    y === candidate.bounds.minY ||
    y === candidate.bounds.maxY;

  return {
    id: wall ? BlockId.COBBLESTONE : BlockId.AIR,
    metadata: 0,
  };
}

export function createDungeonChestData(candidate, chestIndex = 0) {
  const slots = new Array(27).fill(null);

  for (let roll = 0; roll < DUNGEON_LOOT_ROLLS; roll += 1) {
    const entry = selectDungeonLoot(candidate, chestIndex, roll);
    const count = deterministicInt(candidate, 9300 + chestIndex * 31 + roll, entry.min, entry.max);
    const stack = createItemStack(entry.itemId, count);
    if (!stack) continue;

    const startSlot = deterministicInt(candidate, 9400 + chestIndex * 31 + roll, 0, slots.length - 1);
    for (let offset = 0; offset < slots.length; offset += 1) {
      const slot = (startSlot + offset) % slots.length;
      if (slots[slot]) continue;
      slots[slot] = stack;
      break;
    }
  }

  return { slots };
}

export function createDungeonSpawnerData(candidate) {
  const mobType = DUNGEON_MOBS[deterministicInt(candidate, 9500, 0, DUNGEON_MOBS.length - 1)];
  return {
    mobType,
    delayTicks: 20 + deterministicInt(candidate, 9501, 0, 79),
    minDelayTicks: 200,
    maxDelayTicks: 800,
    spawnCount: 4,
    requiredPlayerRange: 16,
  };
}

function createDungeonCandidate(world, cellX, cellZ) {
  const seed = world.seed | 0;
  if (hash2(cellX, cellZ, seed + DUNGEON_SEED_OFFSET) >= DUNGEON_CHANCE) return null;

  const cellMinX = cellX * DUNGEON_CELL_SIZE;
  const cellMinZ = cellZ * DUNGEON_CELL_SIZE;
  const centerX = cellMinX + deterministicCellInt(seed, cellX, cellZ, 1, 0, DUNGEON_CELL_SIZE - 1);
  const centerZ = cellMinZ + deterministicCellInt(seed, cellX, cellZ, 2, 0, DUNGEON_CELL_SIZE - 1);
  const width = 7 + deterministicCellInt(seed, cellX, cellZ, 3, 0, 1) * 2;
  const depth = 7 + deterministicCellInt(seed, cellX, cellZ, 4, 0, 1) * 2;
  const halfWidth = Math.floor(width / 2);
  const halfDepth = Math.floor(depth / 2);
  const surfaceY = Math.min(
    world.heightAt(centerX, centerZ),
    world.heightAt(centerX - halfWidth, centerZ - halfDepth),
    world.heightAt(centerX + halfWidth, centerZ - halfDepth),
    world.heightAt(centerX - halfWidth, centerZ + halfDepth),
    world.heightAt(centerX + halfWidth, centerZ + halfDepth),
  );
  const maxFloorY = Math.min(DUNGEON_MAX_FLOOR_Y, surfaceY - DUNGEON_HEIGHT - 3);
  if (maxFloorY < DUNGEON_MIN_FLOOR_Y || surfaceY <= SEA_LEVEL + 1) return null;

  const floorY = deterministicCellInt(seed, cellX, cellZ, 5, DUNGEON_MIN_FLOOR_Y, maxFloorY);
  const bounds = Object.freeze({
    minX: centerX - halfWidth,
    maxX: centerX + halfWidth,
    minY: floorY,
    maxY: Math.min(WORLD_HEIGHT - 2, floorY + DUNGEON_HEIGHT - 1),
    minZ: centerZ - halfDepth,
    maxZ: centerZ + halfDepth,
  });
  const openings = getDungeonWallOpenings(world, bounds, floorY);
  if (!isValidDungeonCandidate(world, bounds, floorY, openings)) return null;

  const chestCount = 1 + deterministicCellInt(seed, cellX, cellZ, 7, 0, 1);
  const chests = createDungeonChestPositions(seed, cellX, cellZ, bounds, openings, centerX, centerZ, chestCount);

  return Object.freeze({
    id: `${StructureType.DUNGEON}:${cellX},${cellZ}`,
    type: StructureType.DUNGEON,
    seed,
    cellX,
    cellZ,
    centerX,
    centerZ,
    floorY,
    width,
    depth,
    height: bounds.maxY - bounds.minY + 1,
    bounds,
    openings: Object.freeze(openings.map((opening) => Object.freeze(opening))),
    chests: Object.freeze(chests),
  });
}

function getDungeonFloorBlock(candidate, x, z) {
  const roll = hash2(
    x + candidate.cellX * 19,
    z - candidate.cellZ * 23,
    candidate.seed + DUNGEON_SEED_OFFSET + 97,
  );
  return roll < 0.75 ? BlockId.MOSSY_COBBLESTONE : BlockId.COBBLESTONE;
}

function isValidDungeonCandidate(world, bounds, floorY, openings) {
  for (let z = bounds.minZ; z <= bounds.maxZ; z += 1) {
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      if (!isGeneratedTerrainSolid(world, x, floorY - 1, z)) return false;
      if (!isGeneratedTerrainSolid(world, x, bounds.maxY + 1, z)) return false;
    }
  }

  return openings.length >= 1 && openings.length <= 5;
}

function getDungeonWallOpenings(world, bounds, floorY) {
  const openings = [];

  for (let z = bounds.minZ + 1; z <= bounds.maxZ - 1; z += 1) {
    if (isDungeonWallOpening(world, bounds.minX, floorY, z)) openings.push({ x: bounds.minX, z });
    if (isDungeonWallOpening(world, bounds.maxX, floorY, z)) openings.push({ x: bounds.maxX, z });
  }

  for (let x = bounds.minX + 1; x <= bounds.maxX - 1; x += 1) {
    if (isDungeonWallOpening(world, x, floorY, bounds.minZ)) openings.push({ x, z: bounds.minZ });
    if (isDungeonWallOpening(world, x, floorY, bounds.maxZ)) openings.push({ x, z: bounds.maxZ });
  }

  return openings;
}

function isCandidateWallOpening(candidate, x, y, z) {
  if (y !== candidate.floorY + 1 && y !== candidate.floorY + 2) return false;
  return candidate.openings?.some((opening) => opening.x === x && opening.z === z) ?? false;
}

function isDungeonWallOpening(world, x, floorY, z) {
  return world.baseBlockAt(x, floorY + 1, z) === BlockId.AIR &&
    world.baseBlockAt(x, floorY + 2, z) === BlockId.AIR;
}

function isGeneratedTerrainSolid(world, x, y, z) {
  const id = world.baseBlockAt(x, y, z);
  return id !== BlockId.AIR && id !== BlockId.WATER && id !== BlockId.LAVA;
}

function createDungeonChestPositions(seed, cellX, cellZ, bounds, openings, centerX, centerZ, chestCount) {
  const candidates = [];
  for (let z = bounds.minZ + 1; z <= bounds.maxZ - 1; z += 1) {
    for (let x = bounds.minX + 1; x <= bounds.maxX - 1; x += 1) {
      if (x === centerX && z === centerZ) continue;
      if (countDungeonChestWallSupports(bounds, openings, x, z) !== 1) continue;
      candidates.push({ x, z });
    }
  }

  const chests = [];
  for (let attempt = 0; attempt < candidates.length * 2 && chests.length < chestCount; attempt += 1) {
    const candidate = candidates[deterministicCellInt(seed, cellX, cellZ, 600 + attempt, 0, candidates.length - 1)];
    if (!candidate) break;
    const { x, z } = candidate;
    if (chests.some((chest) => chest.x === x && chest.z === z)) continue;
    chests.push(Object.freeze({ index: chests.length, x, z }));
  }
  return Object.freeze(chests);
}

function countDungeonChestWallSupports(bounds, openings, x, z) {
  let supports = 0;
  if (isSolidDungeonWallForChest(bounds, openings, x + 1, z)) supports += 1;
  if (isSolidDungeonWallForChest(bounds, openings, x - 1, z)) supports += 1;
  if (isSolidDungeonWallForChest(bounds, openings, x, z + 1)) supports += 1;
  if (isSolidDungeonWallForChest(bounds, openings, x, z - 1)) supports += 1;
  return supports;
}

function isSolidDungeonWallForChest(bounds, openings, x, z) {
  const wall = x === bounds.minX ||
    x === bounds.maxX ||
    z === bounds.minZ ||
    z === bounds.maxZ;
  if (!wall) return false;
  return !openings.some((opening) => opening.x === x && opening.z === z);
}

function selectDungeonLoot(candidate, chestIndex, roll) {
  let pick = deterministicInt(candidate, 9200 + chestIndex * 37 + roll, 0, DUNGEON_LOOT_WEIGHT - 1);
  for (const entry of DUNGEON_LOOT_TABLE) {
    if (pick < entry.weight) return entry;
    pick -= entry.weight;
  }
  return DUNGEON_LOOT_TABLE[0];
}

function deterministicInt(candidate, salt, min, max) {
  return deterministicCellInt(candidate.seed, candidate.cellX, candidate.cellZ, salt, min, max);
}

function deterministicCellInt(seed, cellX, cellZ, salt, min, max) {
  const low = Math.ceil(min);
  const high = Math.floor(max);
  if (high <= low) return low;
  const value = hash2(cellX * 4099 + salt, cellZ * 8191 - salt, seed + DUNGEON_SEED_OFFSET + salt);
  return low + Math.floor(value * (high - low + 1));
}

function chunkWorldBounds(cx, cz) {
  return {
    minX: cx * CHUNK_SIZE,
    maxX: cx * CHUNK_SIZE + CHUNK_SIZE - 1,
    minZ: cz * CHUNK_SIZE,
    maxZ: cz * CHUNK_SIZE + CHUNK_SIZE - 1,
  };
}

function boxesOverlapXZ(a, b) {
  return a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minZ <= b.maxZ &&
    a.maxZ >= b.minZ;
}

function pointInsideBox(bounds, x, y, z) {
  return x >= bounds.minX &&
    x <= bounds.maxX &&
    y >= bounds.minY &&
    y <= bounds.maxY &&
    z >= bounds.minZ &&
    z <= bounds.maxZ;
}

function compareStructureCandidates(a, b) {
  return a.type.localeCompare(b.type) ||
    a.bounds.minY - b.bounds.minY ||
    a.bounds.minZ - b.bounds.minZ ||
    a.bounds.minX - b.bounds.minX ||
    a.id.localeCompare(b.id);
}

function floorDiv(value, divisor) {
  return Math.floor(value / divisor);
}
