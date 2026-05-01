import assert from "node:assert/strict";
import { CHUNK_SIZE } from "../src/core/config.js";
import { BlockEntityType } from "../src/world/blockEntities.js";
import { BlockId } from "../src/world/blocks.js";
import { createItemStack } from "../src/world/inventory.js";
import { ItemId } from "../src/world/items.js";
import { StructureType } from "../src/world/structures.js";
import { World } from "../src/world/world.js";

const DUNGEON_SEED = 1;
const DUNGEON_CHUNK = { cx: 128, cz: -34 };
const DUNGEON_ID = "dungeon:128,-34";

const fixtureWorld = new World(DUNGEON_SEED);
const fixtureChunk = fixtureWorld.generateChunk(DUNGEON_CHUNK.cx, DUNGEON_CHUNK.cz, { decorate: false });
const dungeon = fixtureWorld.getGeneratedStructureCandidatesForChunk(fixtureChunk)
  .find((candidate) => candidate.id === DUNGEON_ID);

assert.ok(dungeon, "deterministic dungeon fixture exists");
assert.equal(dungeon.type, StructureType.DUNGEON);
assert.equal(dungeon.height, 6, "dungeon uses the expected 1.7-style room height");
assert.ok(crossesChunkBoundary(dungeon, DUNGEON_CHUNK), "fixture dungeon crosses a chunk boundary");
assert.ok(dungeon.openings.length >= 1 && dungeon.openings.length <= 5, "dungeon requires cave wall openings");

const overlapChunks = chunksForBounds(dungeon.bounds);
assert.ok(overlapChunks.length > 1, "cross-boundary dungeon overlaps multiple chunks");

const centerFirst = generateChunks(DUNGEON_SEED, overlapChunks);
const reverse = generateChunks(DUNGEON_SEED, [...overlapChunks].reverse());
assert.deepEqual(
  snapshotStructureArea(reverse, dungeon),
  snapshotStructureArea(centerFirst, dungeon),
  "dungeon blocks are independent of chunk load order",
);
const structureStats = centerFirst.getPostTerrainGenerationStats().structures;
assert.ok(structureStats.candidates > 0, "structure candidates are counted");
assert.ok(structureStats.cachedCandidates > 0, "cached structure candidates are counted");
assert.ok(structureStats.repeatedScansAvoided > 0, "structure candidate cache avoids repeated scans");
assert.ok(structureStats.acceptedCandidates > 0, "accepted structure candidates are counted");
assert.ok(structureStats.neighborWrites > 0, "cross-chunk structure writes are counted");
assert.ok(structureStats.dungeonCandidates > 0, "dungeon candidates are counted");
assert.ok(structureStats.placed > 0, "structure placements are counted");
assert.ok(structureStats.blockEntities > 0, "generated structure block entities are counted");

const spawner = centerFirst.getBlockEntityAt(dungeon.centerX, dungeon.floorY + 1, dungeon.centerZ);
assert.equal(centerFirst.getBlock(dungeon.centerX, dungeon.floorY + 1, dungeon.centerZ), BlockId.MONSTER_SPAWNER);
assert.equal(spawner.type, BlockEntityType.SPAWNER);
assert.match(spawner.data.mobType, /^(zombie|skeleton|spider)$/);
assertDungeonFloorMix(centerFirst, dungeon);
assertDungeonWallOpenings(centerFirst, dungeon);

const chest = dungeon.chests[0];
const chestY = dungeon.floorY + 1;
const chestEntity = centerFirst.getBlockEntityAt(chest.x, chestY, chest.z);
assertDungeonChestSupports(centerFirst, dungeon);
assert.equal(centerFirst.getBlock(chest.x, chestY, chest.z), BlockId.CHEST);
assert.equal(chestEntity.type, BlockEntityType.CHEST);
assert.ok(chestEntity.data.slots.some(Boolean), "generated dungeon chest contains loot");
assert.ok(
  chestEntity.data.slots.some((stack) => [
    ItemId.GUNPOWDER,
    ItemId.STRING,
    ItemId.WHEAT,
    ItemId.BREAD,
    ItemId.IRON_INGOT,
    ItemId.BUCKET,
    ItemId.REDSTONE_DUST,
  ].includes(stack?.itemId)),
  "generated dungeon chest includes MC1.7-style common dungeon loot",
);

chestEntity.data.slots[0] = createItemStack(ItemId.DIAMOND, 2);
centerFirst.syncBlockEntityToSaveData(chest.x, chestY, chest.z, chestEntity);
const records = centerFirst.serializeDirtyChunkSectionRecords({ worldId: "structures" });
const chestRecord = records.find((record) => record.blockEntities.some(([key]) => key === `${chest.x},${chestY},${chest.z}`));
assert.ok(chestRecord, "modified dungeon chest is included in dirty section records");

const restored = new World(DUNGEON_SEED);
restored.import({ seed: DUNGEON_SEED, chunkSections: records });
for (const coord of overlapChunks) restored.ensureChunk(coord.cx, coord.cz);
const restoredChest = restored.getBlockEntityAt(chest.x, chestY, chest.z);
assert.equal(restored.getBlock(chest.x, chestY, chest.z), BlockId.CHEST);
assert.equal(restoredChest.data.slots[0].itemId, ItemId.DIAMOND);
assert.equal(restoredChest.data.slots[0].count, 2);

const disabled = new World(DUNGEON_SEED, { structures: false });
const disabledChunk = disabled.generateChunk(DUNGEON_CHUNK.cx, DUNGEON_CHUNK.cz, { decorate: false });
assert.deepEqual(disabled.getGeneratedStructureCandidatesForChunk(disabledChunk), []);

console.log("structure generation tests ok");

function generateChunks(seed, coords) {
  const world = new World(seed);
  for (const { cx, cz } of coords) world.ensureChunk(cx, cz);
  return world;
}

function snapshotStructureArea(world, candidate) {
  const blocks = [];
  for (let y = candidate.bounds.minY; y <= candidate.bounds.maxY; y += 1) {
    for (let z = candidate.bounds.minZ; z <= candidate.bounds.maxZ; z += 1) {
      for (let x = candidate.bounds.minX; x <= candidate.bounds.maxX; x += 1) {
        blocks.push([x, y, z, world.getBlock(x, y, z), world.getBlockMetadata(x, y, z)]);
      }
    }
  }
  return blocks;
}

function assertDungeonFloorMix(world, candidate) {
  let cobblestone = 0;
  let mossy = 0;
  for (let z = candidate.bounds.minZ; z <= candidate.bounds.maxZ; z += 1) {
    for (let x = candidate.bounds.minX; x <= candidate.bounds.maxX; x += 1) {
      const blockId = world.getBlock(x, candidate.floorY, z);
      if (blockId === BlockId.COBBLESTONE) cobblestone += 1;
      if (blockId === BlockId.MOSSY_COBBLESTONE) mossy += 1;
    }
  }
  assert.ok(cobblestone > 0, "dungeon floor retains some cobblestone");
  assert.ok(mossy > cobblestone, "dungeon floor is mostly mossy cobblestone");
}

function assertDungeonWallOpenings(world, candidate) {
  let preservedOpenings = 0;
  for (const opening of candidate.openings) {
    assert.equal(world.getBlock(opening.x, candidate.floorY + 1, opening.z), BlockId.AIR);
    assert.equal(world.getBlock(opening.x, candidate.floorY + 2, opening.z), BlockId.AIR);
    preservedOpenings += 1;
  }
  assert.ok(preservedOpenings >= 1 && preservedOpenings <= 5);
}

function assertDungeonChestSupports(world, candidate) {
  for (const chest of candidate.chests) {
    const y = candidate.floorY + 1;
    const wallSupports = [
      world.getBlock(chest.x + 1, y, chest.z),
      world.getBlock(chest.x - 1, y, chest.z),
      world.getBlock(chest.x, y, chest.z + 1),
      world.getBlock(chest.x, y, chest.z - 1),
    ].filter((blockId) => blockId === BlockId.COBBLESTONE).length;
    assert.equal(wallSupports, 1, "dungeon chest has exactly one wall support");
  }
}

function crossesChunkBoundary(candidate, chunkCoord) {
  const minX = chunkCoord.cx * CHUNK_SIZE;
  const minZ = chunkCoord.cz * CHUNK_SIZE;
  return candidate.bounds.minX < minX ||
    candidate.bounds.maxX >= minX + CHUNK_SIZE ||
    candidate.bounds.minZ < minZ ||
    candidate.bounds.maxZ >= minZ + CHUNK_SIZE;
}

function chunksForBounds(bounds) {
  const chunks = [];
  for (let cz = floorDiv(bounds.minZ, CHUNK_SIZE); cz <= floorDiv(bounds.maxZ, CHUNK_SIZE); cz += 1) {
    for (let cx = floorDiv(bounds.minX, CHUNK_SIZE); cx <= floorDiv(bounds.maxX, CHUNK_SIZE); cx += 1) {
      chunks.push({ cx, cz });
    }
  }
  return chunks;
}

function floorDiv(value, divisor) {
  return Math.floor(value / divisor);
}
