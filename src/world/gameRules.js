export const GameMode = Object.freeze({
  SURVIVAL: "survival",
  CREATIVE: "creative",
});

export const Difficulty = Object.freeze({
  PEACEFUL: "peaceful",
  EASY: "easy",
  NORMAL: "normal",
  HARD: "hard",
});

export const DEFAULT_GAME_MODE = GameMode.SURVIVAL;
export const DEFAULT_DIFFICULTY = Difficulty.NORMAL;
export const DEFAULT_KEEP_INVENTORY = false;

const GAME_MODES = new Set(Object.values(GameMode));
const DIFFICULTIES = new Set(Object.values(Difficulty));
const PEACEFUL_SUPPRESSED_DAMAGE_SOURCES = new Set([
  "mob",
  "projectile",
  "starvation",
]);

export function normalizeGameMode(value) {
  return GAME_MODES.has(value) ? value : DEFAULT_GAME_MODE;
}

export function normalizeDifficulty(value) {
  return DIFFICULTIES.has(value) ? value : DEFAULT_DIFFICULTY;
}

export function isCreativeMode(gameMode) {
  return normalizeGameMode(gameMode) === GameMode.CREATIVE;
}

export function isSurvivalMode(gameMode) {
  return normalizeGameMode(gameMode) === GameMode.SURVIVAL;
}

export function shouldConsumeItems(gameMode) {
  return isSurvivalMode(gameMode);
}

export function normalizeKeepInventory(value) {
  return typeof value === "boolean" ? value : DEFAULT_KEEP_INVENTORY;
}

export function shouldDropInventoryOnDeath(gameMode, keepInventory = DEFAULT_KEEP_INVENTORY) {
  return isSurvivalMode(gameMode) && !normalizeKeepInventory(keepInventory);
}

export function shouldSpawnBlockDrops(gameMode) {
  return isSurvivalMode(gameMode);
}

export function shouldDamageTools(gameMode) {
  return isSurvivalMode(gameMode);
}

export function shouldUseHunger(gameMode, difficulty = DEFAULT_DIFFICULTY) {
  return isSurvivalMode(gameMode) && normalizeDifficulty(difficulty) !== Difficulty.PEACEFUL;
}

export function shouldTakeSurvivalDamage(gameMode, difficulty = DEFAULT_DIFFICULTY) {
  return isSurvivalMode(gameMode);
}

export function shouldTakeDamage(gameMode, difficulty = DEFAULT_DIFFICULTY, source = "generic") {
  if (!isSurvivalMode(gameMode)) return false;
  return normalizeDifficulty(difficulty) !== Difficulty.PEACEFUL ||
    !PEACEFUL_SUPPRESSED_DAMAGE_SOURCES.has(source);
}

export function shouldSpawnHostileMobs(gameMode, difficulty = DEFAULT_DIFFICULTY) {
  return isSurvivalMode(gameMode) && normalizeDifficulty(difficulty) !== Difficulty.PEACEFUL;
}
