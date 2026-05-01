import assert from "node:assert/strict";
import {
  HOTBAR_SLOT_COUNT,
  Inventory,
  MAIN_INVENTORY_SLOT_COUNT,
  canStacksMerge,
  createItemStack,
  damageItemStack,
  hotbarSlotIndex,
  mergeItemStacks,
  splitItemStack,
} from "../src/world/inventory.js";
import { ItemId } from "../src/world/items.js";

const clipped = createItemStack(ItemId.DIRT, 99);
assert.equal(clipped.count, 64);

const split = splitItemStack(createItemStack(ItemId.STONE, 10), 4);
assert.equal(split.source.count, 6);
assert.equal(split.split.count, 4);
assert.equal(split.split.itemId, ItemId.STONE);

const merged = mergeItemStacks(
  createItemStack(ItemId.DIRT, 60),
  createItemStack(ItemId.DIRT, 10),
);
assert.equal(merged.target.count, 64);
assert.equal(merged.remainder.count, 6);
assert.equal(merged.moved, 4);

assert.equal(
  canStacksMerge(
    createItemStack(ItemId.DIRT, 1, { metadata: 1 }),
    createItemStack(ItemId.DIRT, 1, { metadata: 2 }),
  ),
  false,
);

const inventory = Inventory.fromHotbarIds([ItemId.GRASS_BLOCK, ItemId.DIRT]);
assert.equal(inventory.slots.length, 27 + HOTBAR_SLOT_COUNT);
assert.equal(inventory.getHotbarStack(0).itemId, ItemId.GRASS_BLOCK);
assert.equal(inventory.getHotbarStack(0).count, 64);

inventory.setSlot(MAIN_INVENTORY_SLOT_COUNT - 1, createItemStack(ItemId.STONE, 7));
const lastMainSlot = inventory.getSlot(MAIN_INVENTORY_SLOT_COUNT - 1);
assert.equal(hotbarSlotIndex(-1), -1);
assert.equal(hotbarSlotIndex(HOTBAR_SLOT_COUNT), -1);
assert.equal(inventory.getHotbarStack(-1), null);
assert.equal(inventory.getHotbarStack(HOTBAR_SLOT_COUNT), null);
assert.equal(inventory.setHotbarStack(-1, createItemStack(ItemId.DIRT, 1)), false);
assert.equal(inventory.setHotbarStack(HOTBAR_SLOT_COUNT, createItemStack(ItemId.DIRT, 1)), false);
assert.equal(inventory.splitHotbarStack(-1, 1), null);
assert.equal(inventory.splitHotbarStack(HOTBAR_SLOT_COUNT, 1), null);
assert.deepEqual(inventory.getSlot(MAIN_INVENTORY_SLOT_COUNT - 1), lastMainSlot);

const taken = inventory.splitHotbarStack(0, 1);
assert.equal(taken.itemId, ItemId.GRASS_BLOCK);
assert.equal(taken.count, 1);
assert.equal(inventory.getHotbarStack(0).count, 63);

inventory.setSlot(0, createItemStack(ItemId.DIRT, 63));
const remainder = inventory.addStack(createItemStack(ItemId.DIRT, 5));
assert.equal(remainder, null);
assert.equal(inventory.getSlot(0).count, 64);
assert.equal(inventory.getSlot(1).count, 4);

inventory.swapSlots(1, hotbarSlotIndex(0));
assert.equal(inventory.getSlot(1).itemId, ItemId.GRASS_BLOCK);
assert.equal(inventory.getSlot(1).count, 63);
assert.equal(inventory.getHotbarStack(0).itemId, ItemId.DIRT);
assert.equal(inventory.getHotbarStack(0).count, 4);

const countInventory = Inventory.empty();
countInventory.setSlot(0, createItemStack(ItemId.ARROW, 64));
countInventory.setSlot(1, createItemStack(ItemId.ARROW, 4));
assert.equal(countInventory.countItem(ItemId.ARROW), 68);
assert.equal(countInventory.removeItems(ItemId.ARROW, 65), 65);
assert.equal(countInventory.countItem(ItemId.ARROW), 3);
assert.equal(countInventory.removeItems(ItemId.ARROW, 99), 3);
assert.equal(countInventory.countItem(ItemId.ARROW), 0);

const almostBroken = damageItemStack(createItemStack(ItemId.WOODEN_PICKAXE, 1), 58);
assert.equal(almostBroken.damage, 58);
assert.equal(damageItemStack(almostBroken, 1), null);

const durabilityInventory = Inventory.empty();
durabilityInventory.setHotbarStack(0, almostBroken);
assert.equal(durabilityInventory.damageSlot(hotbarSlotIndex(0), 1), null);
assert.equal(durabilityInventory.getHotbarStack(0), null);

durabilityInventory.setHotbarStack(1, createItemStack(ItemId.STONE_PICKAXE, 1));
assert.equal(durabilityInventory.damageSlot(hotbarSlotIndex(1), 1).damage, 1);
assert.equal(durabilityInventory.getHotbarStack(1).damage, 1);

const armorInventory = Inventory.empty();
assert.equal(armorInventory.setArmorSlot("head", createItemStack(ItemId.IRON_HELMET, 1)), true);
assert.equal(armorInventory.setArmorSlot("feet", createItemStack(ItemId.IRON_HELMET, 1)), false);
assert.equal(armorInventory.getArmorSlot("head").itemId, ItemId.IRON_HELMET);
assert.equal(armorInventory.getArmorDefense(), 2);
assert.equal(armorInventory.damageArmor(1), true);
assert.equal(armorInventory.getArmorSlot("head").damage, 1);
const savedArmorInventory = armorInventory.serialize();
const restoredArmorInventory = Inventory.deserialize(savedArmorInventory);
assert.deepEqual(restoredArmorInventory.serialize(), savedArmorInventory);

const fullArmorInventory = Inventory.empty();
fullArmorInventory.setArmorSlot("head", createItemStack(ItemId.DIAMOND_HELMET, 1));
fullArmorInventory.setArmorSlot("chest", createItemStack(ItemId.DIAMOND_CHESTPLATE, 1));
fullArmorInventory.setArmorSlot("legs", createItemStack(ItemId.DIAMOND_LEGGINGS, 1));
fullArmorInventory.setArmorSlot("feet", createItemStack(ItemId.DIAMOND_BOOTS, 1));
assert.equal(fullArmorInventory.getArmorDefense(), 20);

const deathDropInventory = Inventory.empty();
deathDropInventory.setSlot(0, createItemStack(ItemId.DIRT, 12));
deathDropInventory.setHotbarStack(0, createItemStack(ItemId.STONE, 3));
const drainedStacks = deathDropInventory.drainStacks();
assert.deepEqual(drainedStacks.map((stack) => [stack.itemId, stack.count]), [
  [ItemId.DIRT, 12],
  [ItemId.STONE, 3],
]);
assert.equal(deathDropInventory.getSlot(0), null);
assert.equal(deathDropInventory.getHotbarStack(0), null);

const saved = inventory.serialize();
const restored = Inventory.deserialize(saved);
assert.deepEqual(restored.serialize(), saved);

console.log("inventory tests ok");
