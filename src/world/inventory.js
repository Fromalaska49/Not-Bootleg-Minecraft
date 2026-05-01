import {
  ItemId,
  getArmorValues,
  getItem,
  isKnownItemId,
} from "./items.js";
import {
  EnchantmentId,
  enchantmentsEqual,
  getEnchantmentLevel,
  normalizeEnchantments,
} from "./enchantments.js";

export const MAIN_INVENTORY_SLOT_COUNT = 27;
export const HOTBAR_SLOT_COUNT = 9;
export const INVENTORY_SLOT_COUNT = MAIN_INVENTORY_SLOT_COUNT + HOTBAR_SLOT_COUNT;
export const ARMOR_SLOT_NAMES = Object.freeze(["feet", "legs", "chest", "head"]);
export const INVENTORY_VERSION = 1;
export const DEFAULT_ITEM_DAMAGE = 0;
export const DEFAULT_ITEM_METADATA = 0;

export class Inventory {
  constructor(slots = [], armorSlots = {}) {
    this.slots = normalizeInventorySlots(slots);
    this.armorSlots = normalizeArmorSlots(armorSlots);
  }

  static empty() {
    return new Inventory();
  }

  static fromHotbarIds(itemIds = []) {
    const inventory = new Inventory();
    itemIds.slice(0, HOTBAR_SLOT_COUNT).forEach((itemId, index) => {
      inventory.setHotbarStack(index, createFullItemStack(itemId));
    });
    return inventory;
  }

  static deserialize(data, legacyHotbar = null) {
    if (data instanceof Inventory) return data.clone();

    if (data?.slots) {
      return new Inventory(data.slots, data.armorSlots);
    }

    if (Array.isArray(data)) {
      return new Inventory(data);
    }

    if (Array.isArray(data?.hotbar)) {
      return Inventory.fromHotbarIds(data.hotbar);
    }

    if (Array.isArray(legacyHotbar)) {
      return Inventory.fromHotbarIds(legacyHotbar);
    }

    return new Inventory();
  }

  clone() {
    return new Inventory(this.slots, this.armorSlots);
  }

  serialize() {
    return {
      version: INVENTORY_VERSION,
      slots: this.slots.map((stack) => serializeItemStack(stack)),
      armorSlots: Object.fromEntries(
        ARMOR_SLOT_NAMES.map((slotName) => [
          slotName,
          serializeItemStack(this.armorSlots[slotName]),
        ]),
      ),
    };
  }

  getSlot(index) {
    if (!isInventorySlotIndex(index)) return null;
    return cloneItemStack(this.slots[index]);
  }

  setSlot(index, stack) {
    if (!isInventorySlotIndex(index)) return false;
    this.slots[index] = normalizeItemStack(stack);
    return true;
  }

  getHotbarStack(index) {
    if (!isHotbarSlotIndex(index)) return null;
    return this.getSlot(hotbarSlotIndex(index));
  }

  setHotbarStack(index, stack) {
    if (!isHotbarSlotIndex(index)) return false;
    return this.setSlot(hotbarSlotIndex(index), stack);
  }

  getHotbarStacks() {
    const stacks = [];
    for (let index = 0; index < HOTBAR_SLOT_COUNT; index += 1) {
      stacks.push(this.getHotbarStack(index));
    }
    return stacks;
  }

  splitSlot(index, amount) {
    if (!isInventorySlotIndex(index)) return null;

    const result = splitItemStack(this.slots[index], amount);
    this.slots[index] = result.source;
    return result.split;
  }

  splitHotbarStack(index, amount) {
    if (!isHotbarSlotIndex(index)) return null;
    return this.splitSlot(hotbarSlotIndex(index), amount);
  }

  mergeIntoSlot(index, stack) {
    if (!isInventorySlotIndex(index)) return normalizeItemStack(stack);

    const result = mergeItemStacks(this.slots[index], stack);
    this.slots[index] = result.target;
    return result.remainder;
  }

  addStack(stack) {
    let remainder = normalizeItemStack(stack);
    if (!remainder) return null;

    for (let index = 0; index < this.slots.length && remainder; index += 1) {
      if (!canStacksMerge(this.slots[index], remainder)) continue;
      remainder = this.mergeIntoSlot(index, remainder);
    }

    for (let index = 0; index < this.slots.length && remainder; index += 1) {
      if (this.slots[index]) continue;
      remainder = this.mergeIntoSlot(index, remainder);
    }

    return remainder;
  }

  countItem(itemId) {
    if (!isKnownItemId(itemId)) return 0;
    return this.slots.reduce((total, stack) => (
      stack?.itemId === itemId ? total + stack.count : total
    ), 0);
  }

  removeItems(itemId, count = 1) {
    if (!isKnownItemId(itemId)) return 0;

    let remaining = Math.max(0, Number(count) | 0);
    let removed = 0;
    for (let index = 0; index < this.slots.length && remaining > 0; index += 1) {
      const stack = this.slots[index];
      if (stack?.itemId !== itemId) continue;

      const moved = Math.min(stack.count, remaining);
      stack.count -= moved;
      remaining -= moved;
      removed += moved;
      if (stack.count <= 0) this.slots[index] = null;
    }
    return removed;
  }

  swapSlots(firstIndex, secondIndex) {
    if (!isInventorySlotIndex(firstIndex) || !isInventorySlotIndex(secondIndex)) return false;
    if (firstIndex === secondIndex) return true;

    const first = this.slots[firstIndex];
    this.slots[firstIndex] = this.slots[secondIndex];
    this.slots[secondIndex] = first;
    return true;
  }

  damageSlot(index, amount = 1) {
    if (!isInventorySlotIndex(index)) return null;

    const damaged = damageItemStack(this.slots[index], amount);
    this.slots[index] = damaged;
    return cloneItemStack(damaged);
  }

  getArmorSlot(slotName) {
    if (!isArmorSlotName(slotName)) return null;
    return cloneItemStack(this.armorSlots[slotName]);
  }

  setArmorSlot(slotName, stack) {
    if (!isArmorSlotName(slotName)) return false;
    const normalized = normalizeArmorStackForSlot(slotName, stack);
    if (stack && !normalized) return false;
    this.armorSlots[slotName] = normalized;
    return true;
  }

  damageArmor(amount = 1) {
    let damaged = false;
    for (const slotName of ARMOR_SLOT_NAMES) {
      const current = this.armorSlots[slotName];
      if (!current) continue;
      this.armorSlots[slotName] = damageItemStack(current, amount);
      damaged = true;
    }
    return damaged;
  }

  getArmorDefense() {
    return ARMOR_SLOT_NAMES.reduce((total, slotName) => {
      const stack = this.armorSlots[slotName];
      if (!stack) return total;
      return total + (getArmorValues(stack.itemId)?.defense ?? 0);
    }, 0);
  }

  drainStacks() {
    const stacks = [
      ...this.slots.map((stack) => cloneItemStack(stack)),
      ...ARMOR_SLOT_NAMES.map((slotName) => cloneItemStack(this.armorSlots[slotName])),
    ].filter(Boolean);
    this.slots.fill(null);
    this.armorSlots = normalizeArmorSlots();
    return stacks;
  }
}

export function hotbarSlotIndex(index) {
  return isHotbarSlotIndex(index) ? MAIN_INVENTORY_SLOT_COUNT + index : -1;
}

export function isInventorySlotIndex(index) {
  return Number.isInteger(index) && index >= 0 && index < INVENTORY_SLOT_COUNT;
}

export function isHotbarSlotIndex(index) {
  return Number.isInteger(index) && index >= 0 && index < HOTBAR_SLOT_COUNT;
}

export function isArmorSlotName(slotName) {
  return ARMOR_SLOT_NAMES.includes(slotName);
}

export function createItemStack(
  itemId,
  count = 1,
  {
    damage = DEFAULT_ITEM_DAMAGE,
    metadata = DEFAULT_ITEM_METADATA,
    enchantments = [],
  } = {},
) {
  if (!Number.isInteger(itemId) || !isKnownItemId(itemId)) return null;

  const maxStack = getItemMaxStack(itemId);
  if (maxStack <= 0) return null;

  const normalizedCount = normalizeCount(count, maxStack);
  if (normalizedCount <= 0) return null;

  const stack = {
    itemId,
    count: normalizedCount,
    damage: normalizeDamage(damage, itemId),
    metadata: normalizeMetadata(metadata),
  };
  const normalizedEnchantments = normalizeEnchantments(enchantments);
  if (normalizedEnchantments.length > 0) {
    stack.enchantments = normalizedEnchantments;
  }
  return stack;
}

export function createFullItemStack(itemId, options = {}) {
  return createItemStack(itemId, getItemMaxStack(itemId), options);
}

export function normalizeItemStack(value) {
  if (!value) return null;
  if (typeof value === "number") return createFullItemStack(value);

  const itemId = Number.isInteger(value.itemId) ? value.itemId : value.id;
  return createItemStack(itemId, value.count ?? 1, {
    damage: value.damage ?? DEFAULT_ITEM_DAMAGE,
    metadata: value.metadata ?? DEFAULT_ITEM_METADATA,
    enchantments: value.enchantments ?? [],
  });
}

export function serializeItemStack(stack) {
  const normalized = normalizeItemStack(stack);
  if (!normalized) return null;

  return { ...normalized };
}

export function cloneItemStack(stack) {
  const normalized = normalizeItemStack(stack);
  return normalized ? { ...normalized } : null;
}

export function canStacksMerge(first, second) {
  const a = normalizeItemStack(first);
  const b = normalizeItemStack(second);
  if (!a || !b) return false;

  return (
    a.itemId === b.itemId &&
    a.damage === b.damage &&
    a.metadata === b.metadata &&
    enchantmentsEqual(a.enchantments, b.enchantments)
  );
}

export function splitItemStack(stack, amount) {
  const source = normalizeItemStack(stack);
  const requested = Number.isFinite(amount) ? Math.max(0, amount | 0) : 0;
  if (!source || requested === 0) {
    return {
      source,
      split: null,
    };
  }

  const moved = Math.min(source.count, requested);
  const remaining = source.count - moved;
  return {
    source: remaining > 0 ? { ...source, count: remaining } : null,
    split: { ...source, count: moved },
  };
}

export function mergeItemStacks(target, incoming) {
  const targetStack = normalizeItemStack(target);
  const incomingStack = normalizeItemStack(incoming);
  if (!incomingStack) {
    return {
      target: targetStack,
      remainder: null,
      moved: 0,
    };
  }

  if (!targetStack) {
    return {
      target: incomingStack,
      remainder: null,
      moved: incomingStack.count,
    };
  }

  if (!canStacksMerge(targetStack, incomingStack)) {
    return {
      target: targetStack,
      remainder: incomingStack,
      moved: 0,
    };
  }

  const maxStack = getStackMaxCount(targetStack);
  const space = Math.max(0, maxStack - targetStack.count);
  const moved = Math.min(space, incomingStack.count);
  return {
    target: { ...targetStack, count: targetStack.count + moved },
    remainder: incomingStack.count > moved
      ? { ...incomingStack, count: incomingStack.count - moved }
      : null,
    moved,
  };
}

export function damageItemStack(stack, amount = 1, { random = Math.random } = {}) {
  const normalized = normalizeItemStack(stack);
  if (!normalized) return null;

  const durability = getItemDurability(normalized.itemId);
  if (durability <= 0) return normalized;

  const appliedDamage = getAppliedDurabilityDamage(normalized, amount, random);
  if (appliedDamage <= 0) return { ...normalized, count: 1 };

  const nextDamage = normalized.damage + appliedDamage;
  if (nextDamage >= durability) return null;

  return {
    ...normalized,
    count: 1,
    damage: nextDamage,
  };
}

function getAppliedDurabilityDamage(stack, amount, random) {
  const requested = Math.max(0, amount | 0);
  if (requested <= 0) return 0;

  const unbreakingLevel = getEnchantmentLevel(stack, EnchantmentId.UNBREAKING);
  if (unbreakingLevel <= 0) return requested;

  const damageChance = 1 / (unbreakingLevel + 1);
  let applied = 0;
  for (let index = 0; index < requested; index += 1) {
    if (random() < damageChance) applied += 1;
  }
  return applied;
}

export function getItemMaxStack(itemId) {
  return getItem(itemId).maxStack ?? 0;
}

export function getItemDurability(itemId) {
  return getItem(itemId).durability ?? 0;
}

export function getStackMaxCount(stack) {
  const normalized = normalizeItemStack(stack);
  return normalized ? getItemMaxStack(normalized.itemId) : 0;
}

export function normalizeInventorySlots(slots = []) {
  const normalized = new Array(INVENTORY_SLOT_COUNT).fill(null);
  for (let index = 0; index < Math.min(slots.length, INVENTORY_SLOT_COUNT); index += 1) {
    normalized[index] = normalizeItemStack(slots[index]);
  }
  return normalized;
}

export function normalizeArmorSlots(armorSlots = {}) {
  const source = Array.isArray(armorSlots)
    ? Object.fromEntries(ARMOR_SLOT_NAMES.map((slotName, index) => [slotName, armorSlots[index]]))
    : armorSlots;
  return Object.fromEntries(
    ARMOR_SLOT_NAMES.map((slotName) => [
      slotName,
      normalizeArmorStackForSlot(slotName, source?.[slotName]),
    ]),
  );
}

function normalizeArmorStackForSlot(slotName, stack) {
  const normalized = normalizeItemStack(stack);
  if (!normalized) return null;
  return getArmorValues(normalized.itemId)?.slot === slotName
    ? { ...normalized, count: 1 }
    : null;
}

export function createDefaultInventory(hotbarIds = []) {
  return Inventory.fromHotbarIds(
    hotbarIds.length > 0
      ? hotbarIds
      : [
        ItemId.GRASS_BLOCK,
        ItemId.DIRT,
        ItemId.STONE,
        ItemId.OAK_LOG,
        ItemId.OAK_LEAVES,
        ItemId.SAND,
        ItemId.WATER,
        ItemId.COBBLESTONE,
        ItemId.OAK_PLANKS,
      ],
  );
}

function normalizeCount(count, maxStack) {
  if (!Number.isFinite(count)) return 0;
  return Math.max(0, Math.min(maxStack, count | 0));
}

function normalizeDamage(damage, itemId) {
  const durability = getItemDurability(itemId);
  if (!Number.isFinite(damage) || durability <= 0) return DEFAULT_ITEM_DAMAGE;
  return Math.max(DEFAULT_ITEM_DAMAGE, Math.min(durability - 1, damage | 0));
}

function normalizeMetadata(metadata) {
  if (!Number.isFinite(metadata)) return DEFAULT_ITEM_METADATA;
  return Math.max(DEFAULT_ITEM_METADATA, metadata | 0);
}
