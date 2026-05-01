import assert from "node:assert/strict";
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_GAME_MODE,
  DEFAULT_KEEP_INVENTORY,
  Difficulty,
  GameMode,
  isCreativeMode,
  isSurvivalMode,
  normalizeDifficulty,
  normalizeGameMode,
  normalizeKeepInventory,
  shouldConsumeItems,
  shouldDamageTools,
  shouldDropInventoryOnDeath,
  shouldSpawnBlockDrops,
  shouldSpawnHostileMobs,
  shouldTakeDamage,
  shouldTakeSurvivalDamage,
  shouldUseHunger,
} from "../src/world/gameRules.js";

assert.equal(DEFAULT_GAME_MODE, GameMode.SURVIVAL);
assert.equal(DEFAULT_DIFFICULTY, Difficulty.NORMAL);
assert.equal(DEFAULT_KEEP_INVENTORY, false);
assert.equal(normalizeGameMode(GameMode.CREATIVE), GameMode.CREATIVE);
assert.equal(normalizeGameMode("invalid"), GameMode.SURVIVAL);
assert.equal(normalizeDifficulty(Difficulty.PEACEFUL), Difficulty.PEACEFUL);
assert.equal(normalizeDifficulty("invalid"), Difficulty.NORMAL);
assert.equal(normalizeKeepInventory(true), true);
assert.equal(normalizeKeepInventory("true"), false);

assert.equal(isCreativeMode(GameMode.CREATIVE), true);
assert.equal(isSurvivalMode(GameMode.SURVIVAL), true);

assert.equal(shouldConsumeItems(GameMode.SURVIVAL), true);
assert.equal(shouldConsumeItems(GameMode.CREATIVE), false);
assert.equal(shouldDropInventoryOnDeath(GameMode.SURVIVAL, false), true);
assert.equal(shouldDropInventoryOnDeath(GameMode.SURVIVAL, true), false);
assert.equal(shouldDropInventoryOnDeath(GameMode.CREATIVE, false), false);
assert.equal(shouldSpawnBlockDrops(GameMode.SURVIVAL), true);
assert.equal(shouldSpawnBlockDrops(GameMode.CREATIVE), false);
assert.equal(shouldDamageTools(GameMode.SURVIVAL), true);
assert.equal(shouldDamageTools(GameMode.CREATIVE), false);
assert.equal(shouldUseHunger(GameMode.SURVIVAL), true);
assert.equal(shouldUseHunger(GameMode.SURVIVAL, Difficulty.PEACEFUL), false);
assert.equal(shouldUseHunger(GameMode.CREATIVE), false);

assert.equal(shouldTakeSurvivalDamage(GameMode.SURVIVAL, Difficulty.NORMAL), true);
assert.equal(shouldTakeSurvivalDamage(GameMode.SURVIVAL, Difficulty.PEACEFUL), true);
assert.equal(shouldTakeSurvivalDamage(GameMode.CREATIVE, Difficulty.HARD), false);
assert.equal(shouldTakeDamage(GameMode.SURVIVAL, Difficulty.PEACEFUL, "fall"), true);
assert.equal(shouldTakeDamage(GameMode.SURVIVAL, Difficulty.PEACEFUL, "lava"), true);
assert.equal(shouldTakeDamage(GameMode.SURVIVAL, Difficulty.PEACEFUL, "drowning"), true);
assert.equal(shouldTakeDamage(GameMode.SURVIVAL, Difficulty.PEACEFUL, "mob"), false);
assert.equal(shouldTakeDamage(GameMode.SURVIVAL, Difficulty.PEACEFUL, "projectile"), false);
assert.equal(shouldTakeDamage(GameMode.SURVIVAL, Difficulty.PEACEFUL, "starvation"), false);
assert.equal(shouldTakeDamage(GameMode.CREATIVE, Difficulty.NORMAL, "fall"), false);
assert.equal(shouldSpawnHostileMobs(GameMode.SURVIVAL, Difficulty.NORMAL), true);
assert.equal(shouldSpawnHostileMobs(GameMode.SURVIVAL, Difficulty.PEACEFUL), false);
assert.equal(shouldSpawnHostileMobs(GameMode.CREATIVE, Difficulty.HARD), false);

console.log("game rule tests ok");
