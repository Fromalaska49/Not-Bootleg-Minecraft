import assert from "node:assert/strict";
import { SEA_LEVEL } from "../src/core/config.js";
import { BiomeCategory, BiomeId, getBiomeCategory } from "../src/world/biomes.js";
import { BlockId, isBlockCollidable } from "../src/world/blocks.js";
import { World } from "../src/world/world.js";

const reviewSeeds = [1, 2028, 3030, 5303];

for (const seed of reviewSeeds) {
  const world = new World(seed);
  const chunksBefore = world.chunks.size;
  const position = world.getSpawnPosition();
  const stats = world.getSpawnStats();
  const selected = stats.selected;

  assert.equal(world.chunks.size, chunksBefore, `seed ${seed} spawn selection does not generate chunks`);
  assert.equal(stats.fallback, false, `seed ${seed} finds a natural accepted spawn`);
  assert.ok(stats.evaluated > 0, `seed ${seed} reports evaluated spawn candidates`);
  assert.ok(stats.accepted > 0, `seed ${seed} reports accepted spawn candidates`);
  assert.ok(selected, `seed ${seed} reports selected spawn candidate`);
  assert.deepEqual(position, [selected.x + 0.5, selected.y, selected.z + 0.5]);

  assert.ok(selected.groundY > SEA_LEVEL, `seed ${seed} spawn is above sea level`);
  assert.ok(selected.localSlope <= 4, `seed ${seed} spawn has modest local slope`);
  assert.ok(selected.footprintDelta <= 2, `seed ${seed} spawn avoids isolated ledges`);
  assert.ok(selected.clearanceColumns >= 6, `seed ${seed} spawn has local clearance`);
  assert.ok(selected.waterDistance >= 2, `seed ${seed} spawn avoids immediate water`);
  assert.equal(selected.waterSafe, true, `seed ${seed} spawn is marked water-safe`);
  assert.equal(selected.postTerrainClearanceOk, true, `seed ${seed} spawn has post-terrain clearance`);
  assert.equal(selected.caveRisk, false, `seed ${seed} spawn avoids near-surface cave holes`);
  assert.equal(selected.ravineRisk, false, `seed ${seed} spawn avoids ravines`);
  assert.equal(selected.treeCoverRisk, 0, `seed ${seed} spawn avoids dense tree cover`);

  const category = getBiomeCategory(selected.biomeId);
  assert.notEqual(category, BiomeCategory.OCEAN, `seed ${seed} spawn is not ocean`);
  assert.notEqual(category, BiomeCategory.RIVER, `seed ${seed} spawn is not river`);
  assert.notEqual(category, BiomeCategory.BEACH, `seed ${seed} spawn is not beach`);

  assert.notEqual(selected.groundBlockId, BlockId.WATER, `seed ${seed} spawn ground is not water`);
  assert.notEqual(selected.groundBlockId, BlockId.LAVA, `seed ${seed} spawn ground is not lava`);
  assert.ok(
    isBlockCollidable(world.postTerrainFeatureBlockAt(selected.x, selected.groundY, selected.z)),
    `seed ${seed} spawn ground remains solid in post-terrain view`,
  );
  assert.equal(
    isBlockCollidable(world.postTerrainFeatureBlockAt(selected.x, selected.groundY + 1, selected.z)),
    false,
    `seed ${seed} spawn foot space is clear`,
  );
  assert.equal(
    isBlockCollidable(world.postTerrainFeatureBlockAt(selected.x, selected.groundY + 2, selected.z)),
    false,
    `seed ${seed} spawn head space is clear`,
  );
}

const dryFallbackWorld = new World(88117);
const isFallbackDryPatch = (x, z) => Math.abs(x - 16) <= 8 && Math.abs(z) <= 8;
dryFallbackWorld.heightAt = (x, z) => isFallbackDryPatch(x, z) ? SEA_LEVEL + 8 : SEA_LEVEL - 4;
dryFallbackWorld.computeBiomeIdAt = (x, z) => isFallbackDryPatch(x, z)
  ? BiomeId.ROOFED_FOREST
  : BiomeId.OCEAN;
dryFallbackWorld.postTerrainFeatureBlockAt = (x, y, z) => {
  const height = dryFallbackWorld.heightAt(x, z);
  if (!isFallbackDryPatch(x, z)) return y <= SEA_LEVEL ? BlockId.WATER : BlockId.AIR;
  if (y > height) return BlockId.AIR;
  if (y === height) return BlockId.GRASS_BLOCK;
  return BlockId.STONE;
};
const dryFallbackStats = dryFallbackWorld.findSpawnCandidate({ searchRadius: 32, searchStep: 8 });
assert.equal(dryFallbackStats.fallback, true, "strict spawn rules should reject the non-common dry patch");
assert.ok(dryFallbackStats.selected.waterSafe, "fallback spawn prefers a dry candidate over water");
assert.equal(dryFallbackStats.selected.postTerrainClearanceOk, true, "fallback spawn has post-terrain clearance");
assert.ok(dryFallbackStats.selected.groundY > SEA_LEVEL, "fallback spawn is above sea level");
assert.notEqual(dryFallbackStats.selected.groundBlockId, BlockId.WATER, "fallback spawn ground is not water");
assert.notEqual(dryFallbackStats.selected.groundBlockId, BlockId.LAVA, "fallback spawn ground is not lava");

const blockedDryFallbackWorld = new World(88118);
const isBlockedDryPatch = (x, z) => Math.abs(x) <= 8 && Math.abs(z) <= 8;
const isSolidDryPatch = (x, z) => x >= 24 && x <= 40 && Math.abs(z) <= 8;
const isAnyDryPatch = (x, z) => isBlockedDryPatch(x, z) || isSolidDryPatch(x, z);
blockedDryFallbackWorld.heightAt = (x, z) => isAnyDryPatch(x, z) ? SEA_LEVEL + 8 : SEA_LEVEL - 4;
blockedDryFallbackWorld.computeBiomeIdAt = (x, z) => isAnyDryPatch(x, z)
  ? BiomeId.ROOFED_FOREST
  : BiomeId.OCEAN;
blockedDryFallbackWorld.postTerrainFeatureBlockAt = (x, y, z) => {
  const height = blockedDryFallbackWorld.heightAt(x, z);
  if (!isAnyDryPatch(x, z)) return y <= SEA_LEVEL ? BlockId.WATER : BlockId.AIR;
  if (y > height) return BlockId.AIR;
  if (isBlockedDryPatch(x, z)) return y === height ? BlockId.AIR : BlockId.STONE;
  if (y === height) return BlockId.GRASS_BLOCK;
  return BlockId.STONE;
};
const blockedDryFallbackStats = blockedDryFallbackWorld.findSpawnCandidate({ searchRadius: 40, searchStep: 8 });
assert.equal(blockedDryFallbackStats.fallback, true, "strict spawn rules should reject dry non-common fallback patches");
assert.ok(blockedDryFallbackStats.selected.x >= 24, "fallback skips dry-looking candidates without actual ground");
assert.equal(blockedDryFallbackStats.selected.waterSafe, true, "fallback still prefers a dry candidate");
assert.equal(blockedDryFallbackStats.selected.postTerrainClearanceOk, true, "fallback dry candidate has real clearance");
assert.notEqual(blockedDryFallbackStats.selected.groundBlockId, BlockId.WATER, "blocked fallback ground is not water");
assert.notEqual(blockedDryFallbackStats.selected.groundBlockId, BlockId.LAVA, "blocked fallback ground is not lava");

console.log("spawn guardrail tests ok");
