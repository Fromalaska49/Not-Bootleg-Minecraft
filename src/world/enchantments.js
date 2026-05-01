import { ItemUseAction, getItem } from "./items.js";

export const EnchantmentId = Object.freeze({
  EFFICIENCY: "efficiency",
  LUCK_OF_THE_SEA: "luck_of_the_sea",
  LURE: "lure",
  SHARPNESS: "sharpness",
  UNBREAKING: "unbreaking",
});

const VALID_ENCHANTMENTS = new Set(Object.values(EnchantmentId));
const MAX_ENCHANTMENT_LEVEL = 5;

export function normalizeEnchantments(value = []) {
  if (!Array.isArray(value) || value.length === 0) return [];

  const byId = new Map();
  for (const entry of value) {
    const id = typeof entry?.id === "string" ? entry.id : null;
    if (!VALID_ENCHANTMENTS.has(id)) continue;

    const level = Math.max(1, Math.min(MAX_ENCHANTMENT_LEVEL, Math.floor(Number(entry.level) || 1)));
    const previous = byId.get(id);
    if (!previous || level > previous.level) byId.set(id, { id, level });
  }

  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function enchantmentsEqual(first = [], second = []) {
  const a = normalizeEnchantments(first);
  const b = normalizeEnchantments(second);
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index].id !== b[index].id || a[index].level !== b[index].level) return false;
  }
  return true;
}

export function getStackEnchantments(stack) {
  return normalizeEnchantments(stack?.enchantments);
}

export function getEnchantmentLevel(stack, enchantmentId) {
  const enchantments = getStackEnchantments(stack);
  const entry = enchantments.find((enchantment) => enchantment.id === enchantmentId);
  return entry?.level ?? 0;
}

export function canEnchantItemId(itemId) {
  const item = getItem(itemId);
  return item.maxStack === 1 && (
    item.useAction === ItemUseAction.TOOL ||
    item.useAction === ItemUseAction.WEAPON ||
    item.useAction === ItemUseAction.ARMOR ||
    item.useAction === ItemUseAction.BOW ||
    item.useAction === ItemUseAction.FISHING_ROD
  );
}

export function canEnchantItemStack(stack) {
  return Boolean(stack?.itemId != null && canEnchantItemId(stack.itemId));
}

export function enchantItemStack(stack, {
  seed = 0,
  levelCost = 1,
} = {}) {
  if (!canEnchantItemStack(stack)) return null;

  const enchantment = chooseEnchantment(stack.itemId, seed);
  if (!enchantment) return null;

  const existing = getStackEnchantments(stack)
    .filter((entry) => entry.id !== enchantment.id);
  const level = Math.max(1, Math.min(MAX_ENCHANTMENT_LEVEL, Math.floor(levelCost) || 1));
  return {
    ...stack,
    count: 1,
    enchantments: normalizeEnchantments([
      ...existing,
      { id: enchantment.id, level: Math.min(enchantment.maxLevel, level) },
    ]),
  };
}

export function getEfficiencySpeedBonus(stack, effectiveTool) {
  if (!effectiveTool) return 0;
  const level = getEnchantmentLevel(stack, EnchantmentId.EFFICIENCY);
  return level > 0 ? level * level + 1 : 0;
}

export function getSharpnessDamageBonus(stack) {
  const level = getEnchantmentLevel(stack, EnchantmentId.SHARPNESS);
  return level > 0 ? level * 1.25 : 0;
}

function chooseEnchantment(itemId, seed) {
  const item = getItem(itemId);
  if (item.toolClass === "sword" || item.useAction === ItemUseAction.WEAPON) {
    return { id: EnchantmentId.SHARPNESS, maxLevel: 5 };
  }
  if (item.toolClass) {
    return { id: EnchantmentId.EFFICIENCY, maxLevel: 5 };
  }
  if (item.useAction === ItemUseAction.FISHING_ROD) {
    const choices = [
      { id: EnchantmentId.LURE, maxLevel: 3 },
      { id: EnchantmentId.LUCK_OF_THE_SEA, maxLevel: 3 },
      { id: EnchantmentId.UNBREAKING, maxLevel: 3 },
    ];
    return choices[Math.abs(Math.floor(seed)) % choices.length];
  }
  if (item.useAction === ItemUseAction.ARMOR || item.useAction === ItemUseAction.BOW) {
    return { id: EnchantmentId.UNBREAKING, maxLevel: 3 };
  }

  const choices = [
    { id: EnchantmentId.EFFICIENCY, maxLevel: 5 },
    { id: EnchantmentId.SHARPNESS, maxLevel: 5 },
    { id: EnchantmentId.UNBREAKING, maxLevel: 3 },
  ];
  return choices[Math.abs(Math.floor(seed)) % choices.length];
}
