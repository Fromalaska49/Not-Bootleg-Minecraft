import { getPotionName } from "./brewing.js";
import { EnchantmentId, getStackEnchantments } from "./enchantments.js";
import { normalizeItemStack } from "./inventory.js";
import { ItemId, getItem } from "./items.js";

const ENCHANTMENT_DISPLAY_NAMES = Object.freeze({
  [EnchantmentId.EFFICIENCY]: "Efficiency",
  [EnchantmentId.LUCK_OF_THE_SEA]: "Luck of the Sea",
  [EnchantmentId.LURE]: "Lure",
  [EnchantmentId.SHARPNESS]: "Sharpness",
  [EnchantmentId.UNBREAKING]: "Unbreaking",
});

const ROMAN_LEVELS = Object.freeze(["", "I", "II", "III", "IV", "V"]);

export function getItemStackDisplayName(stackOrItemId) {
  const stack = normalizeItemStack(stackOrItemId);
  if (!stack) return "Empty";

  const baseName = stack.itemId === ItemId.POTION
    ? getPotionName(stack.metadata)
    : getItem(stack.itemId).name;

  const enchantmentLines = formatEnchantmentLines(stack);
  return enchantmentLines.length > 0
    ? `${baseName}\n${enchantmentLines.join("\n")}`
    : baseName;
}

export function formatEnchantmentLines(stack) {
  return getStackEnchantments(stack).map((enchantment) => {
    const name = ENCHANTMENT_DISPLAY_NAMES[enchantment.id] ?? enchantment.id;
    const level = ROMAN_LEVELS[enchantment.level] ?? String(enchantment.level);
    return `${name} ${level}`;
  });
}
