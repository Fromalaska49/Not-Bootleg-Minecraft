import assert from "node:assert/strict";
import {
  HOTBAR_SLOT_COUNT,
  Inventory,
  createItemStack,
  hotbarSlotIndex,
} from "../src/world/inventory.js";
import { ItemId } from "../src/world/items.js";
import { getCreativeInventoryCategories } from "../src/world/creative.js";
import {
  CRAFTING_RECIPES_3X3,
  TABLE_CRAFTING_GRID_HEIGHT,
  TABLE_CRAFTING_GRID_WIDTH,
} from "../src/world/crafting.js";
import { InventoryInteractionController, InventoryUi } from "../src/ui/inventoryUi.js";

const inventory = new Inventory();
inventory.setSlot(0, createItemStack(ItemId.DIRT, 10));
inventory.setSlot(1, createItemStack(ItemId.STONE, 5));

const controller = new InventoryInteractionController(inventory);
assert.equal(controller.leftClickSlot(0), true);
assert.equal(controller.cursorStack.itemId, ItemId.DIRT);
assert.equal(controller.cursorStack.count, 10);
assert.equal(inventory.getSlot(0), null);

assert.equal(controller.rightClickSlot(1), true);
assert.equal(inventory.getSlot(1).itemId, ItemId.DIRT);
assert.equal(inventory.getSlot(1).count, 10);
assert.equal(controller.cursorStack.itemId, ItemId.STONE);
assert.equal(controller.cursorStack.count, 5);

assert.equal(controller.rightClickSlot(2), true);
assert.equal(inventory.getSlot(2).itemId, ItemId.STONE);
assert.equal(inventory.getSlot(2).count, 1);
assert.equal(controller.cursorStack.count, 4);

assert.equal(controller.leftClickSlot(2), true);
assert.equal(inventory.getSlot(2).itemId, ItemId.STONE);
assert.equal(inventory.getSlot(2).count, 5);
assert.equal(controller.cursorStack, null);

inventory.setSlot(3, createItemStack(ItemId.DIRT, 12));
assert.equal(controller.shiftClickSlot(3), true);
assert.equal(inventory.getSlot(3), null);
assert.equal(inventory.getSlot(hotbarSlotIndex(0)).itemId, ItemId.DIRT);
assert.equal(inventory.getSlot(hotbarSlotIndex(0)).count, 12);

inventory.setSlot(4, createItemStack(ItemId.COBBLESTONE, 7));
assert.equal(controller.numberSwapSlot(4, 1), true);
assert.equal(inventory.getSlot(4), null);
assert.equal(inventory.getSlot(hotbarSlotIndex(1)).itemId, ItemId.COBBLESTONE);
assert.equal(inventory.getSlot(hotbarSlotIndex(1)).count, 7);

const droppedOne = controller.dropFromSlot(hotbarSlotIndex(1));
assert.equal(droppedOne.itemId, ItemId.COBBLESTONE);
assert.equal(droppedOne.count, 1);
assert.equal(inventory.getSlot(hotbarSlotIndex(1)).count, 6);

const droppedAll = controller.dropFromSlot(hotbarSlotIndex(1), { all: true });
assert.equal(droppedAll.count, 6);
assert.equal(inventory.getSlot(hotbarSlotIndex(1)), null);

inventory.setSlot(5, createItemStack(ItemId.IRON_CHESTPLATE, 1));
assert.equal(controller.shiftClickSlot(5), true);
assert.equal(inventory.getSlot(5), null);
assert.equal(controller.getArmorSlot("chest").itemId, ItemId.IRON_CHESTPLATE);
assert.equal(controller.leftClickArmorSlot("chest"), true);
assert.equal(controller.cursorStack.itemId, ItemId.IRON_CHESTPLATE);
assert.equal(controller.getArmorSlot("chest"), null);
assert.equal(controller.leftClickArmorSlot("feet"), false);
assert.equal(controller.leftClickArmorSlot("chest"), true);
assert.equal(controller.cursorStack, null);
assert.equal(controller.dropFromArmorSlot("chest").itemId, ItemId.IRON_CHESTPLATE);
assert.equal(controller.getArmorSlot("chest"), null);
inventory.setHotbarStack(2, createItemStack(ItemId.IRON_HELMET, 1));
assert.equal(controller.numberSwapArmorSlot("head", 2), true);
assert.equal(controller.getArmorSlot("head").itemId, ItemId.IRON_HELMET);
assert.equal(inventory.getHotbarStack(2), null);
inventory.setHotbarStack(2, createItemStack(ItemId.DIRT, 1));
assert.equal(controller.numberSwapArmorSlot("head", 2), false);
assert.equal(controller.getArmorSlot("head").itemId, ItemId.IRON_HELMET);
assert.equal(inventory.getHotbarStack(2).itemId, ItemId.DIRT);

const fullInventory = new Inventory();
for (let index = 0; index < fullInventory.slots.length; index += 1) {
  fullInventory.setSlot(index, createItemStack(ItemId.STONE, 64));
}
const fullController = new InventoryInteractionController(fullInventory);
fullController.cursorStack = createItemStack(ItemId.DIRT, 3);
assert.equal(fullController.close(), false);
assert.equal(fullController.cursorStack.count, 3);

const partialInventory = new Inventory();
const partialController = new InventoryInteractionController(partialInventory);
partialController.cursorStack = createItemStack(ItemId.DIRT, 3);
assert.equal(partialController.close(), true);
assert.equal(partialController.cursorStack, null);
assert.equal(partialInventory.getSlot(0).count, 3);

const craftingInventory = new Inventory();
const craftingController = new InventoryInteractionController(craftingInventory);
craftingController.cursorStack = createItemStack(ItemId.STONE, 4);
assert.equal(craftingController.leftClickCraftingSlot(0), true);
assert.equal(craftingController.cursorStack, null);
assert.equal(craftingController.getCraftingSlot(0).count, 4);
assert.equal(craftingController.rightClickCraftingSlot(0), true);
assert.equal(craftingController.cursorStack.count, 2);
assert.equal(craftingController.getCraftingSlot(0).count, 2);
assert.equal(craftingController.close(), true);
assert.equal(craftingController.cursorStack, null);
assert.equal(craftingController.getCraftingSlot(0), null);
assert.equal(craftingInventory.getSlot(0).itemId, ItemId.STONE);
assert.equal(craftingInventory.getSlot(0).count, 4);

const craftingKeyboardInventory = new Inventory();
const craftingKeyboardController = new InventoryInteractionController(craftingKeyboardInventory);
craftingKeyboardInventory.setHotbarStack(0, createItemStack(ItemId.STONE, 5));
craftingKeyboardController.setCraftingSlot(0, createItemStack(ItemId.DIRT, 3));
const droppedCraftingOne = craftingKeyboardController.dropFromCraftingSlot(0);
assert.equal(droppedCraftingOne.itemId, ItemId.DIRT);
assert.equal(droppedCraftingOne.count, 1);
assert.equal(craftingKeyboardController.getCraftingSlot(0).count, 2);
assert.equal(craftingKeyboardController.numberSwapCraftingSlot(0, 0), true);
assert.equal(craftingKeyboardController.getCraftingSlot(0).itemId, ItemId.STONE);
assert.equal(craftingKeyboardController.getCraftingSlot(0).count, 5);
assert.equal(craftingKeyboardInventory.getHotbarStack(0).itemId, ItemId.DIRT);
assert.equal(craftingKeyboardInventory.getHotbarStack(0).count, 2);

const recipeInventory = new Inventory();
const recipeController = new InventoryInteractionController(recipeInventory);
recipeController.setCraftingSlot(0, createItemStack(ItemId.OAK_LOG, 2));
assert.equal(recipeController.getCraftingOutput().itemId, ItemId.OAK_PLANKS);
assert.equal(recipeController.getCraftingOutput().count, 4);
assert.equal(recipeController.leftClickCraftingOutput(), true);
assert.equal(recipeController.cursorStack.itemId, ItemId.OAK_PLANKS);
assert.equal(recipeController.cursorStack.count, 4);
assert.equal(recipeController.getCraftingSlot(0).count, 1);
assert.equal(recipeController.leftClickSlot(0), true);
recipeController.setCraftingSlot(0, createItemStack(ItemId.OAK_PLANKS, 1));
recipeController.setCraftingSlot(2, createItemStack(ItemId.OAK_PLANKS, 1));
assert.equal(recipeController.leftClickCraftingOutput({ shiftKey: true }), true);
assert.equal(recipeInventory.getSlot(1).itemId, ItemId.STICK);
assert.equal(recipeInventory.getSlot(1).count, 4);
assert.equal(recipeController.getCraftingSlot(0), null);
assert.equal(recipeController.getCraftingSlot(2), null);

const fullCraftingInventory = new Inventory();
for (let index = 0; index < fullCraftingInventory.slots.length; index += 1) {
  fullCraftingInventory.setSlot(index, createItemStack(ItemId.STONE, 64));
}
const fullCraftingController = new InventoryInteractionController(fullCraftingInventory);
assert.equal(fullCraftingController.setCraftingSlot(0, createItemStack(ItemId.DIRT, 2)), true);
assert.equal(fullCraftingController.close(), false);
assert.equal(fullCraftingController.getCraftingSlot(0).count, 2);

const partialOutputInventory = new Inventory();
for (let index = 0; index < partialOutputInventory.slots.length; index += 1) {
  partialOutputInventory.setSlot(index, createItemStack(ItemId.STONE, 64));
}
partialOutputInventory.setSlot(0, createItemStack(ItemId.OAK_PLANKS, 62));
const partialOutputController = new InventoryInteractionController(partialOutputInventory);
partialOutputController.setCraftingSlot(0, createItemStack(ItemId.OAK_LOG, 1));
assert.equal(partialOutputController.leftClickCraftingOutput({ shiftKey: true }), false);
assert.equal(partialOutputInventory.getSlot(0).count, 62);
assert.equal(partialOutputController.getCraftingSlot(0).itemId, ItemId.OAK_LOG);

const tableInventory = new Inventory();
const tableController = new InventoryInteractionController(tableInventory, {
  craftingWidth: TABLE_CRAFTING_GRID_WIDTH,
  craftingHeight: TABLE_CRAFTING_GRID_HEIGHT,
  recipes: CRAFTING_RECIPES_3X3,
});
assert.equal(tableController.craftingSlots.length, 9);
tableController.setCraftingSlot(0, createItemStack(ItemId.COBBLESTONE, 1));
tableController.setCraftingSlot(1, createItemStack(ItemId.COBBLESTONE, 1));
tableController.setCraftingSlot(2, createItemStack(ItemId.COBBLESTONE, 1));
tableController.setCraftingSlot(3, createItemStack(ItemId.COBBLESTONE, 1));
tableController.setCraftingSlot(5, createItemStack(ItemId.COBBLESTONE, 1));
tableController.setCraftingSlot(6, createItemStack(ItemId.COBBLESTONE, 1));
tableController.setCraftingSlot(7, createItemStack(ItemId.COBBLESTONE, 1));
tableController.setCraftingSlot(8, createItemStack(ItemId.COBBLESTONE, 1));
assert.equal(tableController.getCraftingOutput().itemId, ItemId.FURNACE);
assert.equal(tableController.leftClickCraftingOutput(), true);
assert.equal(tableController.cursorStack.itemId, ItemId.FURNACE);
assert.equal(tableController.getCraftingSlot(0), null);
assert.equal(tableController.getCraftingSlot(4), null);

const furnaceInventory = new Inventory();
const furnaceEntity = {
  data: {
    input: null,
    fuel: null,
    output: createItemStack(ItemId.IRON_INGOT, 2),
    burnTime: 20,
    burnTimeTotal: 1600,
    cookTime: 40,
    cookTimeTotal: 200,
  },
};
const furnaceController = new InventoryInteractionController(furnaceInventory, { furnaceEntity });
furnaceController.cursorStack = createItemStack(ItemId.IRON_ORE, 3);
assert.equal(furnaceController.leftClickFurnaceSlot("input"), true);
assert.equal(furnaceController.cursorStack, null);
assert.equal(furnaceEntity.data.input.itemId, ItemId.IRON_ORE);
furnaceController.cursorStack = createItemStack(ItemId.COAL, 2);
assert.equal(furnaceController.rightClickFurnaceSlot("fuel"), true);
assert.equal(furnaceEntity.data.fuel.count, 1);
assert.equal(furnaceController.cursorStack.count, 1);
assert.equal(furnaceController.leftClickFurnaceSlot("output"), false);
furnaceController.cursorStack = null;
assert.equal(furnaceController.leftClickFurnaceSlot("output"), true);
assert.equal(furnaceController.cursorStack.itemId, ItemId.IRON_INGOT);
assert.equal(furnaceEntity.data.output, null);

const chestInventory = new Inventory();
const chestEntity = { data: { slots: [] } };
const chestController = new InventoryInteractionController(chestInventory, { chestEntity });
chestController.cursorStack = createItemStack(ItemId.DIRT, 10);
assert.equal(chestController.leftClickChestSlot(0), true);
assert.equal(chestController.cursorStack, null);
assert.equal(chestEntity.data.slots[0].itemId, ItemId.DIRT);
assert.equal(chestEntity.data.slots[0].count, 10);
assert.equal(chestController.rightClickChestSlot(0), true);
assert.equal(chestController.cursorStack.count, 5);
assert.equal(chestEntity.data.slots[0].count, 5);
assert.equal(chestController.leftClickSlot(0), true);
assert.equal(chestInventory.getSlot(0).itemId, ItemId.DIRT);
assert.equal(chestController.cursorStack, null);
assert.equal(chestController.shiftClickSlot(0), true);
assert.equal(chestInventory.getSlot(0), null);
assert.equal(chestEntity.data.slots[0].count, 10);
assert.equal(chestController.shiftClickChestSlot(0), true);
assert.equal(chestInventory.getSlot(0).count, 10);
assert.equal(chestEntity.data.slots[0], null);

const creativeInventory = new Inventory();
const creativeController = new InventoryInteractionController(creativeInventory, {
  creativeCategories: getCreativeInventoryCategories(),
});
assert.equal(creativeController.isCreativeMode(), true);
assert.equal(creativeController.takeCreativeItem(ItemId.STONE), true);
assert.equal(creativeController.cursorStack.itemId, ItemId.STONE);
assert.equal(creativeController.cursorStack.count, 64);
assert.equal(creativeController.takeCreativeItem(ItemId.DIRT), false);
assert.equal(creativeController.cursorStack.itemId, ItemId.STONE);

globalThis.document = {
  addEventListener() {},
  createElement: createFakeElement,
};

const tableLayoutUi = new InventoryUi(createFakeInventoryRoot());
tableLayoutUi.controller = new InventoryInteractionController(new Inventory(), {
  craftingWidth: TABLE_CRAFTING_GRID_WIDTH,
  craftingHeight: TABLE_CRAFTING_GRID_HEIGHT,
  recipes: CRAFTING_RECIPES_3X3,
});
const tableCraftingGroup = tableLayoutUi.renderCraftingGroup();
assert.equal(tableCraftingGroup.style.properties["--crafting-grid-width"], "4");
assert.equal(tableCraftingGroup.style.properties["--crafting-grid-height"], "3");
assert.equal(tableCraftingGroup.style.properties["--crafting-output-column"], "4");
assert.equal(tableCraftingGroup.style.properties["--crafting-output-row"], "3");
const tableCraftingSlots = tableCraftingGroup.children.filter((child) => (
  child.dataset?.craftingSlot != null
));
assert.equal(tableCraftingSlots.length, 9);
for (let index = 0; index < tableCraftingSlots.length; index += 1) {
  assert.equal(tableCraftingSlots[index].style.gridColumn, String((index % 3) + 1));
  assert.equal(tableCraftingSlots[index].style.gridRow, String(Math.floor(index / 3) + 2));
}

const furnaceProgressUi = new InventoryUi(createFakeInventoryRoot());
furnaceProgressUi.controller = new InventoryInteractionController(new Inventory(), {
  furnaceEntity: {
    data: {
      burnTime: 80,
      burnTimeTotal: 160,
      cookTime: 50,
      cookTimeTotal: 200,
    },
  },
});
const furnaceProgress = furnaceProgressUi.renderFurnaceProgress();
assert.equal(furnaceProgress.style.properties["--furnace-burn-progress"], "0.500");
assert.equal(furnaceProgress.style.properties["--furnace-cook-progress"], "0.250");
assert.equal(furnaceProgress.attributes["aria-label"], "Cook 50/200 | Burn 80/160");
assert.equal(furnaceProgress.children[0].className, "inventory-furnace-flame");
assert.equal(furnaceProgress.children[0].children[0].className, "inventory-furnace-flame-fill");
assert.equal(furnaceProgress.children[1].className, "inventory-furnace-arrow");
assert.equal(furnaceProgress.children[1].children[0].className, "inventory-furnace-arrow-fill");

const furnaceClickInventory = new Inventory();
const furnaceClickEntity = { data: {} };
const furnaceClickUi = new InventoryUi(createFakeInventoryRoot());
furnaceClickUi.controller = new InventoryInteractionController(furnaceClickInventory, {
  furnaceEntity: furnaceClickEntity,
});
furnaceClickUi.controller.cursorStack = createItemStack(ItemId.COAL, 2);
let furnaceClickChanged = false;
furnaceClickUi.changed = () => {
  furnaceClickChanged = true;
};
furnaceClickUi.handleMouseDown(createFakeMouseEvent({
  button: 0,
  dataset: { furnaceSlot: "fuel" },
}));
assert.equal(furnaceClickChanged, true);
assert.equal(furnaceClickEntity.data.fuel.itemId, ItemId.COAL);
assert.equal(furnaceClickEntity.data.fuel.count, 2);
assert.equal(furnaceClickUi.controller.cursorStack, null);

const chestClickInventory = new Inventory();
const chestClickEntity = { data: { slots: [] } };
const chestClickUi = new InventoryUi(createFakeInventoryRoot());
chestClickUi.controller = new InventoryInteractionController(chestClickInventory, {
  chestEntity: chestClickEntity,
});
chestClickUi.controller.cursorStack = createItemStack(ItemId.STONE, 4);
let chestClickChanged = false;
chestClickUi.changed = () => {
  chestClickChanged = true;
};
chestClickUi.handleMouseDown(createFakeMouseEvent({
  button: 0,
  dataset: { chestSlot: "0" },
}));
assert.equal(chestClickChanged, true);
assert.equal(chestClickEntity.data.slots[0].itemId, ItemId.STONE);
assert.equal(chestClickEntity.data.slots[0].count, 4);
assert.equal(chestClickUi.controller.cursorStack, null);

const creativeClickInventory = new Inventory();
const creativeClickUi = new InventoryUi(createFakeInventoryRoot());
creativeClickUi.controller = new InventoryInteractionController(creativeClickInventory, {
  creativeCategories: getCreativeInventoryCategories(),
});
let creativeClickChanged = false;
creativeClickUi.changed = () => {
  creativeClickChanged = true;
};
creativeClickUi.handleMouseDown(createFakeMouseEvent({
  button: 0,
  dataset: { creativeItem: String(ItemId.TORCH) },
}));
assert.equal(creativeClickChanged, true);
assert.equal(creativeClickUi.controller.cursorStack.itemId, ItemId.TORCH);

const armorClickInventory = new Inventory();
const armorClickUi = new InventoryUi(createFakeInventoryRoot());
armorClickUi.controller = new InventoryInteractionController(armorClickInventory);
armorClickUi.controller.cursorStack = createItemStack(ItemId.DIAMOND_BOOTS, 1);
let armorClickChanged = false;
armorClickUi.changed = () => {
  armorClickChanged = true;
};
armorClickUi.handleMouseDown(createFakeMouseEvent({
  button: 0,
  dataset: { armorSlot: "feet" },
}));
assert.equal(armorClickChanged, true);
assert.equal(armorClickUi.controller.getArmorSlot("feet").itemId, ItemId.DIAMOND_BOOTS);
assert.equal(armorClickUi.controller.cursorStack, null);
armorClickUi.hoveredArmorSlotName = "feet";
armorClickInventory.setHotbarStack(0, createItemStack(ItemId.GOLDEN_BOOTS, 1));
armorClickUi.handleKeyDown(createFakeKeyEvent("Digit1"));
assert.equal(armorClickUi.controller.getArmorSlot("feet").itemId, ItemId.GOLDEN_BOOTS);
assert.equal(armorClickInventory.getHotbarStack(0).itemId, ItemId.DIAMOND_BOOTS);

const armorOrderRoot = createFakeInventoryRoot();
const armorOrderUi = new InventoryUi(armorOrderRoot);
armorOrderUi.open(new Inventory());
const armorGroup = armorOrderRoot.children[0].children[0].children[0];
const armorSlots = armorGroup.children.filter((child) => child.dataset?.armorSlot != null);
assert.deepEqual(
  armorSlots.map((slot) => slot.dataset.armorSlot),
  ["head", "chest", "legs", "feet"],
);

const craftingKeyInventory = new Inventory();
const craftingKeyUi = new InventoryUi(createFakeInventoryRoot());
craftingKeyUi.controller = new InventoryInteractionController(craftingKeyInventory);
craftingKeyUi.controller.setCraftingSlot(0, createItemStack(ItemId.DIRT, 3));
craftingKeyInventory.setHotbarStack(0, createItemStack(ItemId.STONE, 4));
craftingKeyUi.hoveredCraftingSlotIndex = 0;
let craftingKeyDropped = null;
let craftingKeyChangeCount = 0;
craftingKeyUi.changed = () => {
  craftingKeyChangeCount += 1;
};
craftingKeyUi.onDrop = (stack) => {
  craftingKeyDropped = stack;
};
craftingKeyUi.handleKeyDown(createFakeKeyEvent("KeyQ"));
assert.equal(craftingKeyDropped.itemId, ItemId.DIRT);
assert.equal(craftingKeyDropped.count, 1);
assert.equal(craftingKeyUi.controller.getCraftingSlot(0).count, 2);
assert.equal(craftingKeyChangeCount, 1);
craftingKeyUi.handleKeyDown(createFakeKeyEvent("Digit1"));
assert.equal(craftingKeyUi.controller.getCraftingSlot(0).itemId, ItemId.STONE);
assert.equal(craftingKeyUi.controller.getCraftingSlot(0).count, 4);
assert.equal(craftingKeyInventory.getHotbarStack(0).itemId, ItemId.DIRT);
assert.equal(craftingKeyInventory.getHotbarStack(0).count, 2);
assert.equal(craftingKeyChangeCount, 2);

const reopeningInventory = new Inventory();
const reopeningUi = new InventoryUi(createFakeInventoryRoot());
reopeningUi.render = () => {};
assert.equal(reopeningUi.open(reopeningInventory), true);
reopeningUi.controller.setCraftingSlot(0, createItemStack(ItemId.OAK_LOG, 1));
assert.equal(reopeningUi.open(reopeningInventory), true);
assert.equal(reopeningUi.controller.getCraftingSlot(0).itemId, ItemId.OAK_LOG);
assert.equal(reopeningUi.open(reopeningInventory, { title: "Survival inventory" }), true);
assert.equal(reopeningUi.controller.getCraftingSlot(0).itemId, ItemId.OAK_LOG);
assert.equal(reopeningUi.open(reopeningInventory, {
  craftingWidth: TABLE_CRAFTING_GRID_WIDTH,
  craftingHeight: TABLE_CRAFTING_GRID_HEIGHT,
  recipes: CRAFTING_RECIPES_3X3,
}), true);
assert.equal(reopeningInventory.getSlot(0).itemId, ItemId.OAK_LOG);
assert.equal(reopeningUi.controller.craftingSlots.length, 9);
reopeningUi.controller.setCraftingSlot(8, createItemStack(ItemId.DIRT, 1));
assert.equal(reopeningUi.open(reopeningInventory), true);
assert.equal(reopeningUi.controller.craftingSlots.length, 4);
assert.equal(reopeningInventory.getSlot(1).itemId, ItemId.DIRT);

const blockedReopenInventory = new Inventory();
for (let index = 0; index < blockedReopenInventory.slots.length; index += 1) {
  blockedReopenInventory.setSlot(index, createItemStack(ItemId.STONE, 64));
}
const blockedReopenUi = new InventoryUi(createFakeInventoryRoot());
blockedReopenUi.render = () => {};
assert.equal(blockedReopenUi.open(blockedReopenInventory), true);
blockedReopenUi.controller.setCraftingSlot(0, createItemStack(ItemId.OAK_LOG, 1));
assert.equal(blockedReopenUi.open(blockedReopenInventory, {
  craftingWidth: TABLE_CRAFTING_GRID_WIDTH,
  craftingHeight: TABLE_CRAFTING_GRID_HEIGHT,
  recipes: CRAFTING_RECIPES_3X3,
}), false);
assert.equal(blockedReopenUi.controller.craftingSlots.length, 4);
assert.equal(blockedReopenUi.controller.getCraftingSlot(0).itemId, ItemId.OAK_LOG);

assert.equal(HOTBAR_SLOT_COUNT, 9);
console.log("inventory UI tests ok");

function createFakeInventoryRoot() {
  return {
    children: [],
    classList: {
      add() {},
      remove() {},
    },
    addEventListener() {},
    setAttribute() {},
    replaceChildren(...children) {
      this.children = children;
    },
  };
}

function createFakeElement(tagName) {
  const element = {
    tagName: tagName.toUpperCase(),
    attributes: {},
    children: [],
    dataset: {},
    style: {
      properties: {},
      setProperty(name, value) {
        this.properties[name] = String(value);
      },
    },
    addEventListener() {},
    append(...children) {
      this.children.push(...children);
    },
    replaceChildren(...children) {
      this.children = children;
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
  };
  element.className = "";
  element.classList = {
    add(...classNames) {
      const classes = new Set(element.className.split(/\s+/).filter(Boolean));
      for (const className of classNames) classes.add(className);
      element.className = Array.from(classes).join(" ");
    },
    remove(...classNames) {
      const classes = new Set(element.className.split(/\s+/).filter(Boolean));
      for (const className of classNames) classes.delete(className);
      element.className = Array.from(classes).join(" ");
    },
  };
  return element;
}

function createFakeMouseEvent({ button, dataset }) {
  return {
    button,
    shiftKey: false,
    target: {
      closest() {
        return { dataset };
      },
    },
    preventDefault() {},
  };
}

function createFakeKeyEvent(code) {
  return {
    code,
    preventDefault() {},
    stopImmediatePropagation() {},
  };
}
