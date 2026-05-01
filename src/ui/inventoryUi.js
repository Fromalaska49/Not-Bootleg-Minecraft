import {
  CHEST_SLOT_COUNT,
  createChestData,
} from "../world/blockEntities.js";
import {
  HOTBAR_SLOT_COUNT,
  INVENTORY_SLOT_COUNT,
  MAIN_INVENTORY_SLOT_COUNT,
  canStacksMerge,
  cloneItemStack,
  getStackMaxCount,
  hotbarSlotIndex,
  isArmorSlotName,
  isInventorySlotIndex,
  mergeItemStacks,
  normalizeItemStack,
  splitItemStack,
} from "../world/inventory.js";
import {
  CRAFTING_RECIPES_2X2,
  PLAYER_CRAFTING_GRID_HEIGHT,
  PLAYER_CRAFTING_GRID_WIDTH,
  consumeCraftingIngredients,
  getCraftingMatch,
  getCraftingResult,
} from "../world/crafting.js";
import { createFurnaceData } from "../world/furnace.js";
import {
  BREWING_STAND_BOTTLE_SLOT_COUNT,
  createBrewingStandData,
  isBrewingIngredient,
} from "../world/brewing.js";
import { getCreativeStack } from "../world/creative.js";
import { getItemStackDisplayName } from "../world/itemDisplay.js";
import { ItemId, getArmorValues } from "../world/items.js";
import { createItemIconElement } from "./itemIcon.js";

const EMPTY_CREATIVE_CATEGORIES = Object.freeze([]);
const ARMOR_DISPLAY_SLOT_NAMES = Object.freeze(["head", "chest", "legs", "feet"]);

export class InventoryInteractionController {
  constructor(inventory, {
    craftingWidth = PLAYER_CRAFTING_GRID_WIDTH,
    craftingHeight = PLAYER_CRAFTING_GRID_HEIGHT,
    recipes = CRAFTING_RECIPES_2X2,
    chestEntity = null,
    furnaceEntity = null,
    brewingStandEntity = null,
    creativeCategories = [],
    onCraft = null,
    onAcquire = null,
  } = {}) {
    this.inventory = inventory;
    this.cursorStack = null;
    this.craftingWidth = craftingWidth;
    this.craftingHeight = craftingHeight;
    this.recipes = recipes;
    this.chestEntity = chestEntity;
    this.furnaceEntity = furnaceEntity;
    this.brewingStandEntity = brewingStandEntity;
    this.creativeCategories = creativeCategories;
    this.onCraft = typeof onCraft === "function" ? onCraft : null;
    this.onAcquire = typeof onAcquire === "function" ? onAcquire : null;
    if (this.chestEntity) {
      this.chestEntity.data = createChestData(this.chestEntity.data);
    }
    if (this.furnaceEntity) {
      this.furnaceEntity.data = createFurnaceData(this.furnaceEntity.data);
    }
    if (this.brewingStandEntity) {
      this.brewingStandEntity.data = createBrewingStandData(this.brewingStandEntity.data);
    }
    this.craftingSlots = new Array(craftingWidth * craftingHeight).fill(null);
  }

  getSlot(index) {
    return this.inventory.getSlot(index);
  }

  setSlot(index, stack) {
    return this.inventory.setSlot(index, stack);
  }

  getArmorSlot(slotName) {
    return this.inventory.getArmorSlot(slotName);
  }

  setArmorSlot(slotName, stack) {
    return this.inventory.setArmorSlot(slotName, stack);
  }

  leftClickSlot(index, { shiftKey = false } = {}) {
    if (!isInventorySlotIndex(index)) return false;
    if (shiftKey) return this.shiftClickSlot(index);

    const slot = this.getSlot(index);
    if (!this.cursorStack) {
      this.cursorStack = slot;
      this.setSlot(index, null);
      return Boolean(slot);
    }

    if (!slot) {
      this.setSlot(index, this.cursorStack);
      this.cursorStack = null;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack)) {
      const result = mergeItemStacks(slot, this.cursorStack);
      this.setSlot(index, result.target);
      this.cursorStack = result.remainder;
      return result.moved > 0;
    }

    this.setSlot(index, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  rightClickSlot(index) {
    if (!isInventorySlotIndex(index)) return false;

    const slot = this.getSlot(index);
    if (!this.cursorStack) {
      if (!slot) return false;
      const result = splitItemStack(slot, Math.ceil(slot.count / 2));
      this.setSlot(index, result.source);
      this.cursorStack = result.split;
      return true;
    }

    if (!slot) {
      const result = splitItemStack(this.cursorStack, 1);
      this.setSlot(index, result.split);
      this.cursorStack = result.source;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack) && slot.count < getStackMaxCount(slot)) {
      this.setSlot(index, { ...slot, count: slot.count + 1 });
      const result = splitItemStack(this.cursorStack, 1);
      this.cursorStack = result.source;
      return true;
    }

    this.setSlot(index, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  shiftClickSlot(index) {
    const stack = this.getSlot(index);
    if (!stack) return false;

    if (this.isChestMode()) {
      const remainder = this.mergeIntoChest(stack);
      this.setSlot(index, remainder);
      return !stacksEqual(stack, remainder);
    }

    if (this.isBrewingStandMode()) {
      const remainder = this.mergeIntoBrewingStand(stack);
      this.setSlot(index, remainder);
      return !stacksEqual(stack, remainder);
    }

    const armorSlotName = getArmorSlotNameForStack(stack);
    if (armorSlotName && !this.getArmorSlot(armorSlotName)) {
      this.setArmorSlot(armorSlotName, stack);
      this.setSlot(index, null);
      return true;
    }

    const targetStart = index < MAIN_INVENTORY_SLOT_COUNT ? MAIN_INVENTORY_SLOT_COUNT : 0;
    const targetEnd = index < MAIN_INVENTORY_SLOT_COUNT
      ? INVENTORY_SLOT_COUNT
      : MAIN_INVENTORY_SLOT_COUNT;
    const remainder = mergeIntoSlotRange(this.inventory, stack, targetStart, targetEnd);
    this.setSlot(index, remainder);
    return !stacksEqual(stack, remainder);
  }

  numberSwapSlot(index, hotbarIndex) {
    if (!isInventorySlotIndex(index) || hotbarIndex < 0 || hotbarIndex >= HOTBAR_SLOT_COUNT) return false;
    const targetIndex = hotbarSlotIndex(hotbarIndex);
    if (index === targetIndex) return false;
    return this.inventory.swapSlots(index, targetIndex);
  }

  numberSwapArmorSlot(slotName, hotbarIndex) {
    if (!isArmorSlotName(slotName) || hotbarIndex < 0 || hotbarIndex >= HOTBAR_SLOT_COUNT) return false;

    const targetIndex = hotbarSlotIndex(hotbarIndex);
    const armorStack = this.getArmorSlot(slotName);
    const hotbarStack = this.getSlot(targetIndex);
    if (hotbarStack && !canStackEquipInArmorSlot(hotbarStack, slotName)) return false;

    this.setArmorSlot(slotName, hotbarStack);
    this.setSlot(targetIndex, armorStack);
    return Boolean(armorStack || hotbarStack);
  }

  numberSwapCraftingSlot(index, hotbarIndex) {
    if (!this.isCraftingSlotIndex(index) || hotbarIndex < 0 || hotbarIndex >= HOTBAR_SLOT_COUNT) return false;

    const targetIndex = hotbarSlotIndex(hotbarIndex);
    const craftingStack = this.getCraftingSlot(index);
    const hotbarStack = this.getSlot(targetIndex);
    this.setCraftingSlot(index, hotbarStack);
    this.setSlot(targetIndex, craftingStack);
    return Boolean(craftingStack || hotbarStack);
  }

  dropFromSlot(index, { all = false } = {}) {
    if (!isInventorySlotIndex(index)) return null;
    const stack = this.getSlot(index);
    if (!stack) return null;

    const result = splitItemStack(stack, all ? stack.count : 1);
    this.setSlot(index, result.source);
    return result.split;
  }

  leftClickArmorSlot(slotName, { shiftKey = false } = {}) {
    if (!isArmorSlotName(slotName)) return false;
    if (shiftKey) return this.shiftClickArmorSlot(slotName);

    const slot = this.getArmorSlot(slotName);
    if (!this.cursorStack) {
      this.cursorStack = slot;
      this.setArmorSlot(slotName, null);
      return Boolean(slot);
    }

    if (!canStackEquipInArmorSlot(this.cursorStack, slotName)) return false;

    this.setArmorSlot(slotName, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  rightClickArmorSlot(slotName) {
    return this.leftClickArmorSlot(slotName);
  }

  shiftClickArmorSlot(slotName) {
    const stack = this.getArmorSlot(slotName);
    if (!stack) return false;

    const remainder = this.inventory.addStack(stack);
    this.setArmorSlot(slotName, remainder);
    return remainder == null;
  }

  dropFromArmorSlot(slotName) {
    const stack = this.getArmorSlot(slotName);
    if (!stack) return null;
    this.setArmorSlot(slotName, null);
    return stack;
  }

  dropFromCraftingSlot(index, { all = false } = {}) {
    if (!this.isCraftingSlotIndex(index)) return null;
    const stack = this.getCraftingSlot(index);
    if (!stack) return null;

    const result = splitItemStack(stack, all ? stack.count : 1);
    this.setCraftingSlot(index, result.source);
    return result.split;
  }

  dropFromCursor({ all = false } = {}) {
    if (!this.cursorStack) return null;
    const result = splitItemStack(this.cursorStack, all ? this.cursorStack.count : 1);
    this.cursorStack = result.source;
    return result.split;
  }

  close() {
    if (this.cursorStack) this.cursorStack = this.inventory.addStack(this.cursorStack);
    for (let index = 0; index < this.craftingSlots.length; index += 1) {
      if (!this.craftingSlots[index]) continue;
      this.craftingSlots[index] = this.inventory.addStack(this.craftingSlots[index]);
    }
    return this.cursorStack == null && this.craftingSlots.every((stack) => stack == null);
  }

  getCraftingSlot(index) {
    return normalizeItemStack(this.craftingSlots[index]);
  }

  setCraftingSlot(index, stack) {
    if (!this.isCraftingSlotIndex(index)) return false;
    this.craftingSlots[index] = normalizeItemStack(stack);
    return true;
  }

  leftClickCraftingSlot(index) {
    if (!this.isCraftingSlotIndex(index)) return false;
    const slot = this.getCraftingSlot(index);
    if (!this.cursorStack) {
      this.cursorStack = slot;
      this.setCraftingSlot(index, null);
      return Boolean(slot);
    }

    if (!slot) {
      this.setCraftingSlot(index, this.cursorStack);
      this.cursorStack = null;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack)) {
      const result = mergeItemStacks(slot, this.cursorStack);
      this.setCraftingSlot(index, result.target);
      this.cursorStack = result.remainder;
      return result.moved > 0;
    }

    this.setCraftingSlot(index, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  rightClickCraftingSlot(index) {
    if (!this.isCraftingSlotIndex(index)) return false;
    const slot = this.getCraftingSlot(index);
    if (!this.cursorStack) {
      if (!slot) return false;
      const result = splitItemStack(slot, Math.ceil(slot.count / 2));
      this.setCraftingSlot(index, result.source);
      this.cursorStack = result.split;
      return true;
    }

    if (!slot) {
      const result = splitItemStack(this.cursorStack, 1);
      this.setCraftingSlot(index, result.split);
      this.cursorStack = result.source;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack) && slot.count < getStackMaxCount(slot)) {
      this.setCraftingSlot(index, { ...slot, count: slot.count + 1 });
      const result = splitItemStack(this.cursorStack, 1);
      this.cursorStack = result.source;
      return true;
    }

    this.setCraftingSlot(index, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  getCraftingOutput() {
    if (this.isFurnaceMode()) return null;
    return getCraftingResult(this.craftingSlots, this.getCraftingOptions());
  }

  leftClickCraftingOutput({ shiftKey = false } = {}) {
    if (shiftKey) return this.shiftClickCraftingOutput();
    return this.takeCraftingOutputToCursor();
  }

  rightClickCraftingOutput() {
    return this.takeCraftingOutputToCursor();
  }

  takeCraftingOutputToCursor() {
    const match = getCraftingMatch(this.craftingSlots, this.getCraftingOptions());
    if (!match?.result) return false;

    if (!this.cursorStack) {
      this.cursorStack = match.result;
      consumeCraftingIngredients(this.craftingSlots, match);
      this.recordCraft(match.result);
      return true;
    }

    if (!canStacksMerge(this.cursorStack, match.result)) return false;

    const result = mergeItemStacks(this.cursorStack, match.result);
    if (result.remainder) return false;

    this.cursorStack = result.target;
    consumeCraftingIngredients(this.craftingSlots, match);
    this.recordCraft(match.result);
    return true;
  }

  shiftClickCraftingOutput() {
    let crafted = false;
    while (true) {
      const match = getCraftingMatch(this.craftingSlots, this.getCraftingOptions());
      if (!match?.result) return crafted;

      if (!inventoryCanAcceptStack(this.inventory, match.result)) return crafted;
      const remainder = this.inventory.addStack(match.result);
      if (remainder) return crafted;

      consumeCraftingIngredients(this.craftingSlots, match);
      this.recordCraft(match.result);
      crafted = true;
    }
  }

  recordCraft(stack) {
    this.onCraft?.(stack);
  }

  getCraftingOptions() {
    return {
      width: this.craftingWidth,
      height: this.craftingHeight,
      recipes: this.recipes,
    };
  }

  isCraftingSlotIndex(index) {
    return Number.isInteger(index) && index >= 0 && index < this.craftingSlots.length;
  }

  isFurnaceMode() {
    return this.furnaceEntity != null;
  }

  isBrewingStandMode() {
    return this.brewingStandEntity != null;
  }

  isChestMode() {
    return this.chestEntity != null;
  }

  getChestSlot(index) {
    if (!this.isChestMode() || !isChestSlotIndex(index)) return null;
    return normalizeItemStack(this.chestEntity.data.slots[index]);
  }

  setChestSlot(index, stack) {
    if (!this.isChestMode() || !isChestSlotIndex(index)) return false;
    this.chestEntity.data.slots[index] = normalizeItemStack(stack);
    return true;
  }

  leftClickChestSlot(index, { shiftKey = false } = {}) {
    if (!this.isChestMode() || !isChestSlotIndex(index)) return false;
    if (shiftKey) return this.shiftClickChestSlot(index);

    const slot = this.getChestSlot(index);
    if (!this.cursorStack) {
      this.cursorStack = slot;
      this.setChestSlot(index, null);
      return Boolean(slot);
    }

    if (!slot) {
      this.setChestSlot(index, this.cursorStack);
      this.cursorStack = null;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack)) {
      const result = mergeItemStacks(slot, this.cursorStack);
      this.setChestSlot(index, result.target);
      this.cursorStack = result.remainder;
      return result.moved > 0;
    }

    this.setChestSlot(index, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  rightClickChestSlot(index) {
    if (!this.isChestMode() || !isChestSlotIndex(index)) return false;

    const slot = this.getChestSlot(index);
    if (!this.cursorStack) {
      if (!slot) return false;
      const result = splitItemStack(slot, Math.ceil(slot.count / 2));
      this.setChestSlot(index, result.source);
      this.cursorStack = result.split;
      return true;
    }

    if (!slot) {
      const result = splitItemStack(this.cursorStack, 1);
      this.setChestSlot(index, result.split);
      this.cursorStack = result.source;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack) && slot.count < getStackMaxCount(slot)) {
      this.setChestSlot(index, { ...slot, count: slot.count + 1 });
      const result = splitItemStack(this.cursorStack, 1);
      this.cursorStack = result.source;
      return true;
    }

    this.setChestSlot(index, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  shiftClickChestSlot(index) {
    const stack = this.getChestSlot(index);
    if (!stack || !inventoryCanAcceptStack(this.inventory, stack)) return false;
    const remainder = this.inventory.addStack(stack);
    this.setChestSlot(index, remainder);
    return !stacksEqual(stack, remainder);
  }

  dropFromChestSlot(index, { all = false } = {}) {
    if (!this.isChestMode() || !isChestSlotIndex(index)) return null;
    const stack = this.getChestSlot(index);
    if (!stack) return null;

    const result = splitItemStack(stack, all ? stack.count : 1);
    this.setChestSlot(index, result.source);
    return result.split;
  }

  mergeIntoChest(stack) {
    let remainder = cloneItemStack(stack);
    for (let index = 0; index < CHEST_SLOT_COUNT && remainder; index += 1) {
      const slot = this.getChestSlot(index);
      if (!canStacksMerge(slot, remainder)) continue;
      const result = mergeItemStacks(slot, remainder);
      this.setChestSlot(index, result.target);
      remainder = result.remainder;
    }
    for (let index = 0; index < CHEST_SLOT_COUNT && remainder; index += 1) {
      if (this.getChestSlot(index)) continue;
      const result = mergeItemStacks(null, remainder);
      this.setChestSlot(index, result.target);
      remainder = result.remainder;
    }
    return remainder;
  }

  mergeIntoBrewingStand(stack) {
    let remainder = cloneItemStack(stack);
    if (!remainder) return null;

    if (isBrewingIngredient(remainder)) {
      const slot = this.getBrewingStandSlot("ingredient");
      if (canStacksMerge(slot, remainder)) {
        const result = mergeItemStacks(slot, remainder);
        this.setBrewingStandSlot("ingredient", result.target);
        remainder = result.remainder;
      } else if (!slot) {
        const result = mergeItemStacks(null, remainder);
        this.setBrewingStandSlot("ingredient", result.target);
        remainder = result.remainder;
      }
      return remainder;
    }

    if (remainder.itemId === ItemId.POTION) {
      for (let index = 0; index < BREWING_STAND_BOTTLE_SLOT_COUNT && remainder; index += 1) {
        const name = `bottle${index}`;
        if (this.getBrewingStandSlot(name)) continue;
        const result = splitItemStack(remainder, 1);
        this.setBrewingStandSlot(name, result.split);
        remainder = result.source;
      }
    }

    return remainder;
  }

  getFurnaceSlot(name) {
    if (!this.isFurnaceMode() || !isFurnaceSlotName(name)) return null;
    return normalizeItemStack(this.furnaceEntity.data[name]);
  }

  setFurnaceSlot(name, stack) {
    if (!this.isFurnaceMode() || !isFurnaceSlotName(name)) return false;
    this.furnaceEntity.data[name] = normalizeItemStack(stack);
    return true;
  }

  leftClickFurnaceSlot(name, { shiftKey = false } = {}) {
    if (!this.isFurnaceMode() || !isFurnaceSlotName(name)) return false;
    if (name === "output") {
      return shiftKey ? this.shiftClickFurnaceOutput() : this.takeFurnaceOutputToCursor();
    }

    const slot = this.getFurnaceSlot(name);
    if (!this.cursorStack) {
      this.cursorStack = slot;
      this.setFurnaceSlot(name, null);
      return Boolean(slot);
    }

    if (!slot) {
      this.setFurnaceSlot(name, this.cursorStack);
      this.cursorStack = null;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack)) {
      const result = mergeItemStacks(slot, this.cursorStack);
      this.setFurnaceSlot(name, result.target);
      this.cursorStack = result.remainder;
      return result.moved > 0;
    }

    this.setFurnaceSlot(name, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  rightClickFurnaceSlot(name) {
    if (!this.isFurnaceMode() || !isFurnaceSlotName(name)) return false;
    if (name === "output") return this.takeFurnaceOutputToCursor();

    const slot = this.getFurnaceSlot(name);
    if (!this.cursorStack) {
      if (!slot) return false;
      const result = splitItemStack(slot, Math.ceil(slot.count / 2));
      this.setFurnaceSlot(name, result.source);
      this.cursorStack = result.split;
      return true;
    }

    if (!slot) {
      const result = splitItemStack(this.cursorStack, 1);
      this.setFurnaceSlot(name, result.split);
      this.cursorStack = result.source;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack) && slot.count < getStackMaxCount(slot)) {
      this.setFurnaceSlot(name, { ...slot, count: slot.count + 1 });
      const result = splitItemStack(this.cursorStack, 1);
      this.cursorStack = result.source;
      return true;
    }

    this.setFurnaceSlot(name, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  takeFurnaceOutputToCursor() {
    const output = this.getFurnaceSlot("output");
    if (!output) return false;

    if (!this.cursorStack) {
      this.cursorStack = output;
      this.setFurnaceSlot("output", null);
      this.recordAcquire(output);
      return true;
    }

    if (!canStacksMerge(this.cursorStack, output)) return false;
    const result = mergeItemStacks(this.cursorStack, output);
    this.cursorStack = result.target;
    this.setFurnaceSlot("output", result.remainder);
    if (result.moved > 0) {
      this.recordAcquire({ ...output, count: result.moved });
    }
    return result.moved > 0;
  }

  shiftClickFurnaceOutput() {
    const output = this.getFurnaceSlot("output");
    if (!output || !inventoryCanAcceptStack(this.inventory, output)) return false;
    const remainder = this.inventory.addStack(output);
    this.setFurnaceSlot("output", remainder);
    const moved = output.count - (remainder?.count ?? 0);
    if (moved > 0) {
      this.recordAcquire({ ...output, count: moved });
    }
    return moved > 0;
  }

  recordAcquire(stack) {
    this.onAcquire?.(stack);
  }

  getBrewingStandSlot(name) {
    if (!this.isBrewingStandMode()) return null;
    if (name === "ingredient") return normalizeItemStack(this.brewingStandEntity.data.ingredient);
    const bottleIndex = brewingBottleSlotIndex(name);
    if (bottleIndex == null) return null;
    return normalizeItemStack(this.brewingStandEntity.data.bottles[bottleIndex]);
  }

  setBrewingStandSlot(name, stack) {
    if (!this.isBrewingStandMode()) return false;
    const normalized = normalizeItemStack(stack);
    if (name === "ingredient") {
      this.brewingStandEntity.data.ingredient = normalized && isBrewingIngredient(normalized) ? normalized : null;
      return !normalized || this.brewingStandEntity.data.ingredient != null;
    }
    const bottleIndex = brewingBottleSlotIndex(name);
    if (bottleIndex == null) return false;
    this.brewingStandEntity.data.bottles[bottleIndex] = normalized?.itemId === ItemId.POTION
      ? { ...normalized, count: 1 }
      : null;
    return !normalized || this.brewingStandEntity.data.bottles[bottleIndex] != null;
  }

  leftClickBrewingStandSlot(name, { shiftKey = false } = {}) {
    if (!this.isBrewingStandMode() || !isBrewingStandSlotName(name)) return false;
    if (shiftKey) return this.shiftClickBrewingStandSlot(name);

    const slot = this.getBrewingStandSlot(name);
    if (!this.cursorStack) {
      this.cursorStack = slot;
      this.setBrewingStandSlot(name, null);
      return Boolean(slot);
    }

    if (!slot && this.canPlaceInBrewingStandSlot(name, this.cursorStack)) {
      const moved = this.takeOneForBrewingStandSlot(name, this.cursorStack);
      this.setBrewingStandSlot(name, moved.split);
      this.cursorStack = moved.source;
      return true;
    }

    if (slot && canStacksMerge(slot, this.cursorStack)) {
      const result = mergeItemStacks(slot, this.cursorStack);
      this.setBrewingStandSlot(name, result.target);
      this.cursorStack = result.remainder;
      return result.moved > 0;
    }

    if (!this.canPlaceInBrewingStandSlot(name, this.cursorStack)) return false;
    this.setBrewingStandSlot(name, this.cursorStack);
    this.cursorStack = slot;
    return true;
  }

  rightClickBrewingStandSlot(name) {
    if (!this.isBrewingStandMode() || !isBrewingStandSlotName(name)) return false;

    const slot = this.getBrewingStandSlot(name);
    if (!this.cursorStack) {
      if (!slot) return false;
      const result = splitItemStack(slot, Math.ceil(slot.count / 2));
      this.setBrewingStandSlot(name, result.source);
      this.cursorStack = result.split;
      return true;
    }

    if (!this.canPlaceInBrewingStandSlot(name, this.cursorStack)) return false;
    if (!slot) {
      const result = this.takeOneForBrewingStandSlot(name, this.cursorStack);
      this.setBrewingStandSlot(name, result.split);
      this.cursorStack = result.source;
      return true;
    }

    if (canStacksMerge(slot, this.cursorStack) && slot.count < getStackMaxCount(slot)) {
      this.setBrewingStandSlot(name, { ...slot, count: slot.count + 1 });
      const result = splitItemStack(this.cursorStack, 1);
      this.cursorStack = result.source;
      return true;
    }
    return false;
  }

  shiftClickBrewingStandSlot(name) {
    const stack = this.getBrewingStandSlot(name);
    if (!stack || !inventoryCanAcceptStack(this.inventory, stack)) return false;
    const remainder = this.inventory.addStack(stack);
    this.setBrewingStandSlot(name, remainder);
    return !stacksEqual(stack, remainder);
  }

  dropFromBrewingStandSlot(name, { all = false } = {}) {
    const stack = this.getBrewingStandSlot(name);
    if (!stack) return null;

    const result = splitItemStack(stack, all ? stack.count : 1);
    this.setBrewingStandSlot(name, result.source);
    return result.split;
  }

  canPlaceInBrewingStandSlot(name, stack) {
    const normalized = normalizeItemStack(stack);
    if (!normalized) return true;
    if (name === "ingredient") return isBrewingIngredient(normalized);
    return brewingBottleSlotIndex(name) != null && normalized.itemId === ItemId.POTION;
  }

  takeOneForBrewingStandSlot(name, stack) {
    if (name === "ingredient") return splitItemStack(stack, 1);
    return splitItemStack(stack, 1);
  }

  isCreativeMode() {
    return this.creativeCategories.length > 0;
  }

  takeCreativeItem(itemId) {
    if (this.cursorStack) return false;

    const stack = getCreativeStack(itemId);
    if (!stack) return false;
    this.cursorStack = stack;
    return true;
  }
}

export class InventoryUi {
  constructor(root, { onChange = null, onClose = null, onDrop = null } = {}) {
    this.root = root;
    this.onChange = onChange;
    this.onClose = onClose;
    this.onDrop = onDrop;
    this.controller = null;
    this.hoveredSlotIndex = null;
    this.hoveredArmorSlotName = null;
    this.hoveredCraftingSlotIndex = null;
    this.hoveredChestSlotIndex = null;
    this.hoveredBrewingStandSlotName = null;
    this.title = "Survival inventory";

    this.root.addEventListener("mousedown", (event) => this.handleMouseDown(event));
    this.root.addEventListener("contextmenu", (event) => event.preventDefault());
    document.addEventListener("keydown", (event) => this.handleKeyDown(event));
    this.renderClosed();
  }

  open(inventory, options = {}) {
    const nextOptions = normalizeInventoryUiOptions(options);
    if (this.controller) {
      if (this.controllerMatches(inventory, nextOptions)) {
        this.title = nextOptions.title;
        this.root.classList.remove("hidden");
        this.root.setAttribute("aria-hidden", "false");
        this.render();
        return true;
      }

      if (!this.controller.close()) {
        this.render();
        return false;
      }
    }

    this.title = nextOptions.title;
    this.controller = new InventoryInteractionController(inventory, nextOptions);
    this.root.classList.remove("hidden");
    this.root.setAttribute("aria-hidden", "false");
    this.render();
    return true;
  }

  close() {
    if (!this.controller) return;
    if (!this.controller.close()) {
      this.render();
      return;
    }
    this.controller = null;
    this.hoveredSlotIndex = null;
    this.hoveredArmorSlotName = null;
    this.hoveredCraftingSlotIndex = null;
    this.hoveredChestSlotIndex = null;
    this.hoveredBrewingStandSlotName = null;
    this.renderClosed();
    this.onChange?.();
  }

  isOpen() {
    return this.controller != null;
  }

  controllerMatches(inventory, options) {
    return this.controller?.inventory === inventory &&
      this.controller.craftingWidth === options.craftingWidth &&
      this.controller.craftingHeight === options.craftingHeight &&
      this.controller.recipes === options.recipes &&
      this.controller.chestEntity === (options.chestEntity ?? null) &&
      this.controller.furnaceEntity === (options.furnaceEntity ?? null) &&
      this.controller.brewingStandEntity === (options.brewingStandEntity ?? null) &&
      this.controller.creativeCategories === options.creativeCategories &&
      this.controller.onCraft === (options.onCraft ?? null) &&
      this.controller.onAcquire === (options.onAcquire ?? null);
  }

  handleMouseDown(event) {
    if (!this.controller) return;
    const slot = event.target.closest?.("[data-inventory-slot], [data-armor-slot], [data-crafting-slot], [data-crafting-output], [data-chest-slot], [data-furnace-slot], [data-brewing-slot], [data-creative-item]");
    if (!slot) return;

    let changed = false;
    if (slot.dataset.creativeItem != null) {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
      if (event.button === 0 || event.button === 2) {
        changed = this.controller.takeCreativeItem(Number(slot.dataset.creativeItem));
      }
    } else if (slot.dataset.craftingSlot != null) {
      const index = Number(slot.dataset.craftingSlot);
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = Number.isInteger(index) ? index : null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
      if (event.button === 0) {
        changed = this.controller.leftClickCraftingSlot(index);
      } else if (event.button === 2) {
        changed = this.controller.rightClickCraftingSlot(index);
      }
    } else if (slot.dataset.craftingOutput != null) {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
      if (event.button === 0) {
        changed = this.controller.leftClickCraftingOutput({ shiftKey: event.shiftKey });
      } else if (event.button === 2) {
        changed = this.controller.rightClickCraftingOutput();
      }
    } else if (slot.dataset.chestSlot != null) {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = Number(slot.dataset.chestSlot);
      this.hoveredBrewingStandSlotName = null;
      if (event.button === 0) {
        changed = this.controller.leftClickChestSlot(this.hoveredChestSlotIndex, { shiftKey: event.shiftKey });
      } else if (event.button === 2) {
        changed = this.controller.rightClickChestSlot(this.hoveredChestSlotIndex);
      }
    } else if (slot.dataset.furnaceSlot != null) {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
      const name = slot.dataset.furnaceSlot;
      if (event.button === 0) {
        changed = this.controller.leftClickFurnaceSlot(name, { shiftKey: event.shiftKey });
      } else if (event.button === 2) {
        changed = this.controller.rightClickFurnaceSlot(name);
      }
    } else if (slot.dataset.brewingSlot != null) {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = slot.dataset.brewingSlot;
      const name = slot.dataset.brewingSlot;
      if (event.button === 0) {
        changed = this.controller.leftClickBrewingStandSlot(name, { shiftKey: event.shiftKey });
      } else if (event.button === 2) {
        changed = this.controller.rightClickBrewingStandSlot(name);
      }
    } else if (slot.dataset.armorSlot != null) {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = slot.dataset.armorSlot;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
      const slotName = slot.dataset.armorSlot;
      if (event.button === 0) {
        changed = this.controller.leftClickArmorSlot(slotName, { shiftKey: event.shiftKey });
      } else if (event.button === 2) {
        changed = this.controller.rightClickArmorSlot(slotName);
      }
    } else {
      const index = Number(slot.dataset.inventorySlot);
      this.hoveredSlotIndex = Number.isInteger(index) ? index : null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
      if (event.button === 0) {
        changed = this.controller.leftClickSlot(index, { shiftKey: event.shiftKey });
      } else if (event.button === 2) {
        changed = this.controller.rightClickSlot(index);
      }
    }

    if (changed) this.changed();
    event.preventDefault();
  }

  handleKeyDown(event) {
    if (!this.controller) return;

    if (event.code === "Escape" || event.code === "KeyE") {
      this.onClose?.();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    if (event.code === "KeyQ") {
      const dropped = this.hoveredSlotIndex == null
        ? this.dropHoveredNonInventoryStack(event)
        : this.controller.dropFromSlot(this.hoveredSlotIndex, { all: event.shiftKey });
      if (dropped) {
        this.onDrop?.(dropped);
        this.changed();
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    const hotbarIndex = digitCodeToHotbarIndex(event.code);
    if (hotbarIndex != null && (
      this.hoveredSlotIndex != null ||
      this.hoveredArmorSlotName != null ||
      this.hoveredCraftingSlotIndex != null
    )) {
      const changed = this.hoveredArmorSlotName != null
        ? this.controller.numberSwapArmorSlot(this.hoveredArmorSlotName, hotbarIndex)
        : this.hoveredCraftingSlotIndex != null
          ? this.controller.numberSwapCraftingSlot(this.hoveredCraftingSlotIndex, hotbarIndex)
          : this.controller.numberSwapSlot(this.hoveredSlotIndex, hotbarIndex);
      if (changed) this.changed();
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  dropHoveredNonInventoryStack(event) {
    if (this.hoveredChestSlotIndex != null) {
      return this.controller.dropFromChestSlot(this.hoveredChestSlotIndex, { all: event.shiftKey });
    }
    if (this.hoveredBrewingStandSlotName != null) {
      return this.controller.dropFromBrewingStandSlot(this.hoveredBrewingStandSlotName, { all: event.shiftKey });
    }
    if (this.hoveredArmorSlotName != null) {
      return this.controller.dropFromArmorSlot(this.hoveredArmorSlotName);
    }
    if (this.hoveredCraftingSlotIndex != null) {
      return this.controller.dropFromCraftingSlot(this.hoveredCraftingSlotIndex, { all: event.shiftKey });
    }
    return this.controller.dropFromCursor({ all: event.shiftKey });
  }

  changed() {
    this.render();
    this.onChange?.();
  }

  renderClosed() {
    this.root.classList.add("hidden");
    this.root.setAttribute("aria-hidden", "true");
    this.root.replaceChildren();
  }

  render() {
    if (!this.controller) {
      this.renderClosed();
      return;
    }

    const panel = document.createElement("section");
    panel.className = "inventory-panel";
    panel.setAttribute("aria-label", this.title);

    const armor = renderSlotGroup("Armor", ARMOR_DISPLAY_SLOT_NAMES.map((slotName) => (
      this.renderArmorSlot(slotName)
    )), "inventory-armor");

    const crafting = this.controller.isChestMode()
      ? this.renderChestGroup()
      : this.controller.isFurnaceMode()
      ? this.renderFurnaceGroup()
      : this.controller.isBrewingStandMode()
      ? this.renderBrewingStandGroup()
      : this.renderCraftingGroup();

    const mainSlots = [];
    for (let index = 0; index < MAIN_INVENTORY_SLOT_COUNT; index += 1) {
      mainSlots.push(this.renderInventorySlot(index));
    }

    const hotbarSlots = [];
    for (let index = 0; index < HOTBAR_SLOT_COUNT; index += 1) {
      hotbarSlots.push(this.renderInventorySlot(hotbarSlotIndex(index), String(index + 1)));
    }

    const main = renderSlotGroup("Inventory", mainSlots, "inventory-main-grid");
    const hotbar = renderSlotGroup("Hotbar", hotbarSlots, "inventory-hotbar-grid");

    const body = document.createElement("div");
    body.className = `inventory-body${this.controller.isCreativeMode() ? " inventory-body-creative" : ""}`;
    body.append(armor, crafting, main, hotbar);
    if (this.controller.isCreativeMode()) {
      body.append(this.renderCreativeCatalog());
    }

    const cursor = renderStack(this.controller.cursorStack, "inventory-cursor-stack");
    panel.append(body, cursor);
    this.root.replaceChildren(panel);
  }

  renderInventorySlot(index, keyText = "") {
    const stack = this.controller.getSlot(index);
    const slot = renderBaseSlot(stack, keyText);
    slot.dataset.inventorySlot = String(index);
    slot.addEventListener("mouseenter", () => {
      this.hoveredSlotIndex = index;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
    });
    slot.addEventListener("mouseleave", () => {
      if (this.hoveredSlotIndex === index) this.hoveredSlotIndex = null;
    });
    return slot;
  }

  renderArmorSlot(slotName) {
    const stack = this.controller.getArmorSlot(slotName);
    const slot = renderBaseSlot(stack);
    slot.classList.add("inventory-placeholder-slot");
    slot.dataset.armorSlot = slotName;
    slot.title = stack ? getItemStackDisplayName(stack) : armorSlotLabel(slotName);
    if (!stack) slot.textContent = armorSlotLabel(slotName);
    slot.addEventListener("mouseenter", () => {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = slotName;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
    });
    slot.addEventListener("mouseleave", () => {
      if (this.hoveredArmorSlotName === slotName) this.hoveredArmorSlotName = null;
    });
    return slot;
  }

  renderCraftingSlot(stack, index) {
    const slot = renderBaseSlot(stack);
    slot.classList.add("inventory-placeholder-slot");
    slot.dataset.craftingSlot = String(index);
    slot.style.gridColumn = String((index % this.controller.craftingWidth) + 1);
    slot.style.gridRow = String(Math.floor(index / this.controller.craftingWidth) + 2);
    slot.title = `Crafting ${index + 1}`;
    slot.addEventListener("mouseenter", () => {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = index;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = null;
    });
    slot.addEventListener("mouseleave", () => {
      if (this.hoveredCraftingSlotIndex === index) this.hoveredCraftingSlotIndex = null;
    });
    return slot;
  }

  renderCraftingGroup() {
    const crafting = renderSlotGroup("Crafting", [
      ...this.controller.craftingSlots.map((stack, index) => this.renderCraftingSlot(stack, index)),
      this.renderCraftingOutputSlot(),
    ], "inventory-crafting");
    crafting.style.setProperty("--crafting-grid-width", String(this.controller.craftingWidth + 1));
    crafting.style.setProperty("--crafting-grid-height", String(this.controller.craftingHeight));
    crafting.style.setProperty("--crafting-output-column", String(this.controller.craftingWidth + 1));
    crafting.style.setProperty("--crafting-output-row", String(Math.ceil(this.controller.craftingHeight / 2) + 1));
    return crafting;
  }

  renderCraftingOutputSlot() {
    const stack = this.controller.getCraftingOutput();
    const slot = renderBaseSlot(stack);
    slot.classList.add("inventory-output-slot");
    slot.dataset.craftingOutput = "true";
    slot.title = stack ? `Craft ${getItemStackDisplayName(stack)}` : "Output";
    return slot;
  }

  renderFurnaceGroup() {
    const furnace = renderSlotGroup("Furnace", [
      this.renderFurnaceSlot("input", "Input"),
      this.renderFurnaceSlot("fuel", "Fuel"),
      this.renderFurnaceSlot("output", "Output"),
      this.renderFurnaceProgress(),
    ], "inventory-furnace");
    return furnace;
  }

  renderBrewingStandGroup() {
    const slots = [
      this.renderBrewingStandSlot("ingredient", "Ingredient"),
      this.renderBrewingStandSlot("bottle0", "Bottle"),
      this.renderBrewingStandSlot("bottle1", "Bottle"),
      this.renderBrewingStandSlot("bottle2", "Bottle"),
      this.renderBrewingProgress(),
    ];
    return renderSlotGroup("Brewing", slots, "inventory-brewing");
  }

  renderChestGroup() {
    const slots = [];
    for (let index = 0; index < CHEST_SLOT_COUNT; index += 1) {
      slots.push(this.renderChestSlot(index));
    }
    return renderSlotGroup("Chest", slots, "inventory-chest-grid");
  }

  renderChestSlot(index) {
    const stack = this.controller.getChestSlot(index);
    const slot = renderBaseSlot(stack);
    slot.dataset.chestSlot = String(index);
    slot.title = stack ? getItemStackDisplayName(stack) : "Empty";
    slot.addEventListener("mouseenter", () => {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = index;
      this.hoveredBrewingStandSlotName = null;
    });
    slot.addEventListener("mouseleave", () => {
      if (this.hoveredChestSlotIndex === index) this.hoveredChestSlotIndex = null;
    });
    return slot;
  }

  renderFurnaceSlot(name, label) {
    const stack = this.controller.getFurnaceSlot(name);
    const slot = renderBaseSlot(stack);
    slot.classList.add(`inventory-furnace-${name}`);
    slot.dataset.furnaceSlot = name;
    slot.title = stack ? getItemStackDisplayName(stack) : label;
    return slot;
  }

  renderFurnaceProgress() {
    const data = this.controller.furnaceEntity?.data ?? {};
    const progress = document.createElement("div");
    const cookTime = Math.floor(data.cookTime ?? 0);
    const cookTimeTotal = Math.floor(data.cookTimeTotal ?? 0);
    const burnTime = Math.floor(data.burnTime ?? 0);
    const burnTimeTotal = Math.floor(data.burnTimeTotal ?? 0);
    const cookProgress = progressRatio(cookTime, cookTimeTotal);
    const burnProgress = progressRatio(burnTime, burnTimeTotal);
    progress.className = "inventory-furnace-progress";
    progress.style.setProperty("--furnace-cook-progress", cookProgress.toFixed(3));
    progress.style.setProperty("--furnace-burn-progress", burnProgress.toFixed(3));
    progress.title = `Cook ${cookTime}/${cookTimeTotal || 0} | Burn ${burnTime}/${burnTimeTotal || 0}`;
    progress.setAttribute("aria-label", progress.title);

    const flame = document.createElement("div");
    flame.className = "inventory-furnace-flame";
    const flameFill = document.createElement("span");
    flameFill.className = "inventory-furnace-flame-fill";
    flame.append(flameFill);

    const arrow = document.createElement("div");
    arrow.className = "inventory-furnace-arrow";
    const arrowFill = document.createElement("span");
    arrowFill.className = "inventory-furnace-arrow-fill";
    arrow.append(arrowFill);

    progress.append(flame, arrow);
    return progress;
  }

  renderBrewingStandSlot(name, label) {
    const stack = this.controller.getBrewingStandSlot(name);
    const slot = renderBaseSlot(stack);
    slot.classList.add(`inventory-brewing-${name}`);
    slot.dataset.brewingSlot = name;
    slot.title = stack ? getItemStackDisplayName(stack) : label;
    slot.addEventListener("mouseenter", () => {
      this.hoveredSlotIndex = null;
      this.hoveredArmorSlotName = null;
      this.hoveredCraftingSlotIndex = null;
      this.hoveredChestSlotIndex = null;
      this.hoveredBrewingStandSlotName = name;
    });
    slot.addEventListener("mouseleave", () => {
      if (this.hoveredBrewingStandSlotName === name) this.hoveredBrewingStandSlotName = null;
    });
    return slot;
  }

  renderBrewingProgress() {
    const data = this.controller.brewingStandEntity?.data ?? {};
    const progress = document.createElement("div");
    progress.className = "inventory-brewing-progress";
    progress.textContent = `${Math.floor(data.brewTime ?? 0)}/${Math.floor(data.brewTimeTotal ?? 0)}`;
    return progress;
  }

  renderCreativeCatalog() {
    const catalog = document.createElement("div");
    catalog.className = "inventory-creative-catalog";

    for (const category of this.controller.creativeCategories) {
      const group = document.createElement("div");
      group.className = "inventory-creative-category";

      const label = document.createElement("div");
      label.className = "inventory-group-label";
      label.textContent = category.label;
      group.append(label);

      const grid = document.createElement("div");
      grid.className = "inventory-creative-grid";
      for (const itemId of category.itemIds) {
        const slot = renderBaseSlot(getCreativeStack(itemId));
        slot.dataset.creativeItem = String(itemId);
        slot.title = getItemStackDisplayName(itemId);
        grid.append(slot);
      }

      group.append(grid);
      catalog.append(group);
    }

    return catalog;
  }
}

function mergeIntoSlotRange(inventory, stack, start, end) {
  let remainder = cloneItemStack(stack);
  for (let index = start; index < end && remainder; index += 1) {
    const slot = inventory.getSlot(index);
    if (!canStacksMerge(slot, remainder)) continue;
    remainder = inventory.mergeIntoSlot(index, remainder);
  }
  for (let index = start; index < end && remainder; index += 1) {
    if (inventory.getSlot(index)) continue;
    remainder = inventory.mergeIntoSlot(index, remainder);
  }
  return remainder;
}

function normalizeInventoryUiOptions(options = {}) {
  return {
    title: options.title ?? "Survival inventory",
    craftingWidth: options.craftingWidth ?? PLAYER_CRAFTING_GRID_WIDTH,
    craftingHeight: options.craftingHeight ?? PLAYER_CRAFTING_GRID_HEIGHT,
    recipes: options.recipes ?? CRAFTING_RECIPES_2X2,
    chestEntity: options.chestEntity ?? null,
    furnaceEntity: options.furnaceEntity ?? null,
    brewingStandEntity: options.brewingStandEntity ?? null,
    creativeCategories: options.creativeCategories ?? EMPTY_CREATIVE_CATEGORIES,
    onCraft: typeof options.onCraft === "function" ? options.onCraft : null,
    onAcquire: typeof options.onAcquire === "function" ? options.onAcquire : null,
  };
}

function isChestSlotIndex(index) {
  return Number.isInteger(index) && index >= 0 && index < CHEST_SLOT_COUNT;
}

function isFurnaceSlotName(name) {
  return name === "input" || name === "fuel" || name === "output";
}

function isBrewingStandSlotName(name) {
  return name === "ingredient" || brewingBottleSlotIndex(name) != null;
}

function brewingBottleSlotIndex(name) {
  const match = /^bottle([0-2])$/.exec(String(name));
  return match ? Number(match[1]) : null;
}

function inventoryCanAcceptStack(inventory, stack) {
  let remaining = normalizeItemStack(stack)?.count ?? 0;
  if (remaining <= 0) return false;

  for (let index = 0; index < INVENTORY_SLOT_COUNT && remaining > 0; index += 1) {
    const slot = inventory.getSlot(index);
    if (!canStacksMerge(slot, stack)) continue;
    remaining -= Math.max(0, getStackMaxCount(slot) - slot.count);
  }

  for (let index = 0; index < INVENTORY_SLOT_COUNT && remaining > 0; index += 1) {
    if (inventory.getSlot(index)) continue;
    remaining -= getStackMaxCount(stack);
  }

  return remaining <= 0;
}

function stacksEqual(a, b) {
  const first = normalizeItemStack(a);
  const second = normalizeItemStack(b);
  if (!first && !second) return true;
  if (!first || !second) return false;
  return (
    first.itemId === second.itemId &&
    first.count === second.count &&
    first.damage === second.damage &&
    first.metadata === second.metadata
  );
}

function progressRatio(value, total) {
  const numerator = Math.max(0, Number(value) || 0);
  const denominator = Math.max(0, Number(total) || 0);
  if (denominator <= 0) return 0;
  return Math.max(0, Math.min(1, numerator / denominator));
}

function getArmorSlotNameForStack(stack) {
  return getArmorValues(normalizeItemStack(stack)?.itemId)?.slot ?? null;
}

function canStackEquipInArmorSlot(stack, slotName) {
  return getArmorSlotNameForStack(stack) === slotName;
}

function armorSlotLabel(slotName) {
  switch (slotName) {
    case "feet":
      return "Boots";
    case "legs":
      return "Leggings";
    case "chest":
      return "Chest";
    case "head":
      return "Helmet";
    default:
      return "Armor";
  }
}

function renderSlotGroup(labelText, children, className) {
  const group = document.createElement("div");
  group.className = `inventory-group ${className}`;

  const label = document.createElement("div");
  label.className = "inventory-group-label";
  label.textContent = labelText;
  group.append(label, ...children);
  return group;
}

function renderPlaceholderSlot(label, className = "") {
  const slot = document.createElement("div");
  slot.className = `inventory-slot inventory-placeholder-slot ${className}`.trim();
  slot.textContent = label;
  return slot;
}

function renderBaseSlot(stack, keyText = "") {
  const slot = document.createElement("button");
  slot.type = "button";
  slot.className = "inventory-slot";
  const normalized = normalizeItemStack(stack);
  slot.title = normalized ? getItemStackDisplayName(normalized) : "Empty";

  if (keyText) {
    const key = document.createElement("span");
    key.className = "inventory-slot-key";
    key.textContent = keyText;
    slot.append(key);
  }

  if (normalized) slot.append(renderStack(normalized));
  return slot;
}

function renderStack(stack, className = "inventory-stack") {
  const normalized = normalizeItemStack(stack);
  const wrapper = document.createElement("span");
  wrapper.className = `${className}${normalized?.enchantments?.length ? " inventory-stack-enchanted" : ""}`;
  if (!normalized) return wrapper;

  wrapper.append(createItemIconElement(normalized));

  if (normalized.count > 1) {
    const count = document.createElement("span");
    count.className = "inventory-stack-count";
    count.textContent = String(normalized.count);
    wrapper.append(count);
  }
  return wrapper;
}

function digitCodeToHotbarIndex(code) {
  if (!/^Digit[1-9]$/.test(code)) return null;
  return Number(code.slice(5)) - 1;
}
