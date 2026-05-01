import assert from "node:assert/strict";
import { BlockId } from "../src/world/blocks.js";
import {
  BREWING_STAND_BREW_TIME_TOTAL,
  PotionEffectId,
  PotionMetadata,
  createPotionStack,
  getBrewingRecipe,
  getPotionEffect,
} from "../src/world/brewing.js";
import {
  EnchantmentId,
  enchantItemStack,
  getEnchantmentLevel,
} from "../src/world/enchantments.js";
import {
  createItemStack,
  damageItemStack,
  normalizeItemStack,
  serializeItemStack,
} from "../src/world/inventory.js";
import { getItemStackDisplayName } from "../src/world/itemDisplay.js";
import { ItemId, getAttackDamage } from "../src/world/items.js";
import { getBlockBreakSeconds } from "../src/world/mining.js";
import { Player } from "../src/systems/player.js";
import { BlockEntityType } from "../src/world/blockEntities.js";
import { World } from "../src/world/world.js";

const efficiencyPickaxe = enchantItemStack(createItemStack(ItemId.IRON_PICKAXE, 1), {
  seed: 1,
  levelCost: 2,
});
assert.equal(getEnchantmentLevel(efficiencyPickaxe, EnchantmentId.EFFICIENCY), 2);
assert.ok(
  getBlockBreakSeconds(BlockId.STONE, efficiencyPickaxe) <
    getBlockBreakSeconds(BlockId.STONE, ItemId.IRON_PICKAXE),
);

const sharpSword = enchantItemStack(createItemStack(ItemId.IRON_SWORD, 1), {
  seed: 2,
  levelCost: 1,
});
assert.equal(getEnchantmentLevel(sharpSword, EnchantmentId.SHARPNESS), 1);
assert.ok(getAttackDamage(sharpSword) > getAttackDamage(ItemId.IRON_SWORD));
assert.match(getItemStackDisplayName(sharpSword), /Sharpness I/);

const unbreakingHelmet = enchantItemStack(createItemStack(ItemId.IRON_HELMET, 1), {
  seed: 3,
  levelCost: 3,
});
assert.equal(getEnchantmentLevel(unbreakingHelmet, EnchantmentId.UNBREAKING), 3);
assert.equal(damageItemStack(unbreakingHelmet, 1, { random: () => 0.99 }).damage, 0);
assert.equal(damageItemStack(unbreakingHelmet, 1, { random: () => 0 }).damage, 1);

const serialized = serializeItemStack(efficiencyPickaxe);
assert.deepEqual(normalizeItemStack(serialized).enchantments, efficiencyPickaxe.enchantments);

const enchantingWorld = new World(91);
assert.equal(enchantingWorld.setBlock(1, 20, 1, BlockId.ENCHANTING_TABLE), true);
const table = enchantingWorld.getBlockEntityAt(1, 20, 1);
assert.equal(table.type, BlockEntityType.ENCHANTING_TABLE);
const player = new Player([1.5, 21, 1.5]);
player.addExperienceLevels(1);
player.inventory.setHotbarStack(0, createItemStack(ItemId.IRON_SWORD, 1));
assert.equal(enchantingWorld.interactBlockEntity(1, 20, 1, {
  player,
  hotbarSlot: 0,
}), true);
assert.equal(player.experienceLevel, 0);
assert.ok(player.inventory.getHotbarStack(0).enchantments.length > 0);

assert.deepEqual(getBrewingRecipe(
  createPotionStack(PotionMetadata.WATER),
  createItemStack(ItemId.NETHER_WART, 1),
)?.output, createPotionStack(PotionMetadata.AWKWARD));

const brewingWorld = new World(92);
assert.equal(brewingWorld.setBlock(2, 20, 2, BlockId.BREWING_STAND), true);
const stand = brewingWorld.getBlockEntityAt(2, 20, 2);
assert.equal(stand.type, BlockEntityType.BREWING_STAND);
stand.data.bottles[0] = createPotionStack(PotionMetadata.WATER);
stand.data.ingredient = createItemStack(ItemId.NETHER_WART, 1);
for (let tick = 0; tick < BREWING_STAND_BREW_TIME_TOTAL; tick += 1) {
  brewingWorld.tickBlockEntities(0.05);
}
assert.equal(stand.data.bottles[0].metadata, PotionMetadata.AWKWARD);
assert.equal(stand.data.ingredient, null);

stand.data.ingredient = createItemStack(ItemId.SUGAR, 1);
for (let tick = 0; tick < BREWING_STAND_BREW_TIME_TOTAL; tick += 1) {
  brewingWorld.tickBlockEntities(0.05);
}
assert.equal(stand.data.bottles[0].metadata, PotionMetadata.SWIFTNESS);
const speedEffect = getPotionEffect(stand.data.bottles[0]);
assert.equal(speedEffect.id, PotionEffectId.SPEED);
assert.equal(getItemStackDisplayName(stand.data.bottles[0]), "Potion of Swiftness");

const effectPlayer = new Player([0.5, 4, 0.5]);
assert.equal(effectPlayer.applyEffect(speedEffect), true);
assert.ok(effectPlayer.getMovementSpeedMultiplier() > 1);
effectPlayer.tickEffects();
assert.equal(effectPlayer.getEffect(PotionEffectId.SPEED).durationTicks, speedEffect.durationTicks - 1);

console.log("enchanting and brewing tests ok");
