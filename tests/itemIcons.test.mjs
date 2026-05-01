import assert from "node:assert/strict";
import { createItemIconElement, getItemIconSpec } from "../src/ui/itemIcon.js";
import { createItemStack } from "../src/world/inventory.js";
import { BlockId } from "../src/world/blocks.js";
import { ItemId } from "../src/world/items.js";

globalThis.document = {
  createElement(tagName) {
    return {
      tagName: tagName.toUpperCase(),
      className: "",
      dataset: {},
      attributes: {},
      style: {
        properties: {},
        setProperty(name, value) {
          this.properties[name] = String(value);
        },
      },
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      },
    };
  },
};

assert.equal(getItemIconSpec(createItemStack(ItemId.DIRT, 1)).shape, "block");
assert.equal(getItemIconSpec(createItemStack(ItemId.IRON_PICKAXE, 1)).shape, "pickaxe");
assert.equal(getItemIconSpec(createItemStack(ItemId.DIAMOND_SWORD, 1)).primary, "#55d6d6");
assert.equal(getItemIconSpec(createItemStack(ItemId.GOLD_INGOT, 1)).shape, "ingot");
assert.equal(getItemIconSpec(createItemStack(ItemId.REDSTONE_DUST, 1)).shape, "dust");
assert.equal(getItemIconSpec(createItemStack(ItemId.BREAD, 1)).shape, "bread");
assert.equal(getItemIconSpec(createItemStack(ItemId.BOW, 1)).shape, "bow");
assert.equal(getItemIconSpec(createItemStack(ItemId.ARROW, 1)).shape, "arrow");
assert.equal(getItemIconSpec(createItemStack(ItemId.POTION, 1)).shape, "bottle");
assert.equal(getItemIconSpec(createItemStack(ItemId.GLASS_BOTTLE, 1)).shape, "bottle");
assert.equal(getItemIconSpec(createItemStack(ItemId.BUCKET, 1)).shape, "bucket");
assert.equal(getItemIconSpec(createItemStack(ItemId.WATER_BUCKET, 1)).shape, "bucket");
assert.equal(getItemIconSpec(createItemStack(ItemId.LAVA_BUCKET, 1)).shape, "bucket");
assert.equal(getItemIconSpec(createItemStack(ItemId.RAW_FISH, 1)).shape, "fish");
assert.equal(getItemIconSpec(createItemStack(ItemId.COOKED_SALMON, 1)).shape, "fish");
assert.equal(getItemIconSpec(createItemStack(ItemId.MELON_SLICE, 1)).shape, "melon");
assert.equal(getItemIconSpec(createItemStack(ItemId.CARROT, 1)).shape, "carrot");
assert.equal(getItemIconSpec(createItemStack(ItemId.PUMPKIN_PIE, 1)).shape, "pie");
assert.equal(getItemIconSpec(createItemStack(ItemId.COOKIE, 1)).shape, "cookie");
assert.equal(getItemIconSpec(createItemStack(ItemId.EGG, 1)).shape, "lump");
assert.equal(getItemIconSpec(createItemStack(ItemId.ROTTEN_FLESH, 1)).shape, "rotten_flesh");
assert.equal(getItemIconSpec(createItemStack(ItemId.ENDER_PEARL, 1)).shape, "pearl");
assert.equal(getItemIconSpec(createItemStack(ItemId.SLIMEBALL, 1)).shape, "slimeball");
assert.equal(getItemIconSpec(createItemStack(ItemId.SPIDER_EYE, 1)).shape, "spider_eye");
assert.equal(getItemIconSpec(createItemStack(ItemId.MUSIC_DISC_CAT, 1)).shape, "disc");
assert.equal(getItemIconSpec(createItemStack(BlockId.TORCH, 1)).shape, "torch");
assert.equal(getItemIconSpec(createItemStack(BlockId.POWERED_RAIL, 1)).shape, "rail");
assert.equal(getItemIconSpec(createItemStack(BlockId.OAK_DOOR, 1)).shape, "door");
assert.equal(getItemIconSpec(createItemStack(BlockId.POPPY, 1)).shape, "flower");
assert.equal(getItemIconSpec(createItemStack(BlockId.SUGAR_CANE, 1)).shape, "reed");
assert.equal(getItemIconSpec(createItemStack(BlockId.CHEST, 1)).shape, "chest");
assert.equal(getItemIconSpec(createItemStack(BlockId.HOPPER, 1)).shape, "hopper");
assert.equal(getItemIconSpec(createItemStack(BlockId.BREWING_STAND, 1)).shape, "brewing_stand");
assert.equal(getItemIconSpec(createItemStack(BlockId.ENCHANTING_TABLE, 1)).shape, "enchanting_table");

const dyedArmor = createItemStack(ItemId.LEATHER_CHESTPLATE, 1, { metadata: 0xb02e26 });
const dyedArmorSpec = getItemIconSpec(dyedArmor);
assert.equal(dyedArmorSpec.shape, "chestplate");
assert.equal(dyedArmorSpec.primary, "#b02e26");

const icon = createItemIconElement(createItemStack(ItemId.IRON_PICKAXE, 1));
assert.equal(icon.tagName, "SPAN");
assert.match(icon.className, /item-icon/);
assert.match(icon.className, /item-icon-pickaxe/);
assert.equal(icon.dataset.iconShape, "pickaxe");
assert.equal(icon.attributes["aria-hidden"], "true");
assert.equal(icon.style.properties["--item-icon-primary"], "#d8d8d8");
assert.equal(icon.style.backgroundColor, undefined);

const hotbarIcon = createItemIconElement(createItemStack(ItemId.GOLDEN_APPLE, 1), "hotbar-item-icon");
assert.match(hotbarIcon.className, /hotbar-item-icon/);
assert.match(hotbarIcon.className, /item-icon-apple/);
assert.equal(hotbarIcon.dataset.iconShape, "apple");

const enchantedIcon = createItemIconElement(createItemStack(ItemId.IRON_SWORD, 1, {
  enchantments: [{ id: "sharpness", level: 1 }],
}));
assert.match(enchantedIcon.className, /item-icon-enchanted/);

console.log("item icon tests ok");
