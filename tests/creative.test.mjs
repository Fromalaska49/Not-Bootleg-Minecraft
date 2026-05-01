import assert from "node:assert/strict";
import {
  getCreativeInventoryCategories,
  getPickBlockItemId,
  pickBlockIntoHotbar,
} from "../src/world/creative.js";
import { BlockId } from "../src/world/blocks.js";
import { Inventory, createItemStack } from "../src/world/inventory.js";
import { ItemId } from "../src/world/items.js";

const categories = getCreativeInventoryCategories();
assert.ok(categories.length > 0);
assert.ok(categories.some((category) => category.itemIds.includes(ItemId.STONE)));
assert.ok(categories.some((category) => category.itemIds.includes(ItemId.TORCH)));
assert.ok(categories.some((category) => category.itemIds.includes(ItemId.WOODEN_PICKAXE)));

const placeableItemIds = new Set(categories.flatMap((category) => category.itemIds));
assert.ok(placeableItemIds.has(ItemId.GRASS_BLOCK));
assert.ok(placeableItemIds.has(ItemId.FURNACE));

assert.equal(getPickBlockItemId(BlockId.STONE), ItemId.STONE);
assert.equal(getPickBlockItemId(BlockId.AIR), null);

const survivalInventory = new Inventory();
assert.equal(pickBlockIntoHotbar(survivalInventory, BlockId.DIRT, 0, { creative: false }), null);

survivalInventory.setHotbarStack(3, createItemStack(ItemId.DIRT, 1));
const survivalPick = pickBlockIntoHotbar(survivalInventory, BlockId.DIRT, 0, { creative: false });
assert.deepEqual(survivalPick, {
  selectedSlot: 3,
  inserted: false,
  itemId: ItemId.DIRT,
});

const creativeInventory = new Inventory();
const creativePick = pickBlockIntoHotbar(creativeInventory, BlockId.COBBLESTONE, 4, { creative: true });
assert.deepEqual(creativePick, {
  selectedSlot: 4,
  inserted: true,
  itemId: ItemId.COBBLESTONE,
});
assert.equal(creativeInventory.getHotbarStack(4).itemId, ItemId.COBBLESTONE);
assert.equal(creativeInventory.getHotbarStack(4).count, 64);

console.log("creative tests ok");
