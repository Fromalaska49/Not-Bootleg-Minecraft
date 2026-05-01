import assert from "node:assert/strict";
import { CHUNK_SIZE, FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { TEXTURE_IDS, getTextureEntry } from "../src/assets/textureManifest.js";
import { Inventory, createItemStack } from "../src/world/inventory.js";
import { ItemId, getItemTextureId } from "../src/world/items.js";
import { BlockId } from "../src/world/blocks.js";
import {
  DROPPED_ITEM_GC_WAIT_TICKS,
  EntityType,
  renderEntity,
} from "../src/world/entities.js";
import { World } from "../src/world/world.js";

const physicsWorld = new World(3601);
physicsWorld.ensureChunk(0, 0);
physicsWorld.setBlock(0, 1, 0, BlockId.STONE);
const falling = physicsWorld.spawnItemEntity(createItemStack(ItemId.DIRT, 3), {
  position: [0.5, 4, 0.5],
  velocity: [0, 0, 0],
  pickupDelayTicks: 100,
});
for (let index = 0; index < 30; index += 1) {
  physicsWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
}
assert.ok(falling.position[1] >= 1.99);
assert.equal(falling.velocity[1], 0);
const renderState = renderEntity(falling, { world: physicsWorld });
assert.equal(renderState.type, EntityType.ITEM);
assert.deepEqual(renderState.aabb, falling.aabb);
assert.equal(renderState.itemIcon, true);
assert.equal(renderState.itemStack.itemId, ItemId.DIRT);
assert.equal(renderState.itemStack.count, 3);
assert.equal(renderState.itemTextureId, getItemTextureId(ItemId.DIRT));
assert.equal(renderState.ageTicks, falling.data.ageTicks);
assert.equal(renderState.color.length, 4);

const mobDropItemTextures = new Map([
  [ItemId.RAW_BEEF, TEXTURE_IDS.ITEM_RAW_BEEF],
  [ItemId.LEATHER, TEXTURE_IDS.ITEM_LEATHER],
  [ItemId.RAW_PORKCHOP, TEXTURE_IDS.ITEM_RAW_PORKCHOP],
  [ItemId.RAW_CHICKEN, TEXTURE_IDS.ITEM_RAW_CHICKEN],
  [ItemId.FEATHER, TEXTURE_IDS.ITEM_FEATHER],
  [ItemId.GUNPOWDER, TEXTURE_IDS.ITEM_GUNPOWDER],
  [ItemId.ENDER_PEARL, TEXTURE_IDS.ITEM_ENDER_PEARL],
  [ItemId.ROTTEN_FLESH, TEXTURE_IDS.ITEM_ROTTEN_FLESH],
  [ItemId.BONE, TEXTURE_IDS.ITEM_BONE],
  [ItemId.ARROW, TEXTURE_IDS.ITEM_ARROW],
  [ItemId.SLIMEBALL, TEXTURE_IDS.ITEM_SLIMEBALL],
  [ItemId.STRING, TEXTURE_IDS.ITEM_STRING],
  [ItemId.SPIDER_EYE, TEXTURE_IDS.ITEM_SPIDER_EYE],
  [ItemId.SUGAR, TEXTURE_IDS.ITEM_SUGAR],
  [ItemId.GLASS_BOTTLE, TEXTURE_IDS.ITEM_GLASS_BOTTLE],
  [ItemId.EGG, TEXTURE_IDS.ITEM_EGG],
  [ItemId.COOKED_BEEF, TEXTURE_IDS.ITEM_COOKED_BEEF],
  [ItemId.COOKED_PORKCHOP, TEXTURE_IDS.ITEM_COOKED_PORKCHOP],
  [ItemId.COOKED_CHICKEN, TEXTURE_IDS.ITEM_COOKED_CHICKEN],
]);

const mobDropIconWorld = new World(3607);
for (const [itemId, textureId] of mobDropItemTextures) {
  const item = mobDropIconWorld.spawnItemEntity(createItemStack(itemId, 1), {
    position: [0.5, 4, 0.5],
    pickupDelayTicks: 100,
  });
  const itemRenderState = renderEntity(item, { world: mobDropIconWorld });
  assert.equal(itemRenderState.itemIcon, true);
  assert.equal(itemRenderState.itemStack.itemId, itemId);
  assert.equal(itemRenderState.itemTextureId, textureId);
  assert.notEqual(itemRenderState.itemTextureId, TEXTURE_IDS.ITEM_GENERIC);
  assert.equal(getTextureEntry(itemRenderState.itemTextureId).pattern.type, "item_icon");
}

const inventoryDropIconWorld = new World(3608);
for (const itemId of [
  ItemId.DIAMOND_SWORD,
  ItemId.IRON_CHESTPLATE,
  ItemId.WATER_BUCKET,
  ItemId.BREAD,
  ItemId.BOW,
]) {
  const item = inventoryDropIconWorld.spawnItemEntity(createItemStack(itemId, 1), {
    position: [0.5, 4, 0.5],
    pickupDelayTicks: 100,
  });
  const itemRenderState = renderEntity(item, { world: inventoryDropIconWorld });
  assert.equal(itemRenderState.itemIcon, true);
  assert.equal(itemRenderState.itemStack.itemId, itemId);
  assert.notEqual(itemRenderState.itemTextureId, TEXTURE_IDS.ITEM_GENERIC);
  assert.equal(getTextureEntry(itemRenderState.itemTextureId).pattern.type, "item_icon");
}

const mergeWorld = new World(3602);
mergeWorld.ensureChunk(0, 0);
const first = mergeWorld.spawnItemEntity(createItemStack(ItemId.STONE, 20), {
  position: [0.5, 5, 0.5],
  pickupDelayTicks: 100,
});
const second = mergeWorld.spawnItemEntity(createItemStack(ItemId.STONE, 15), {
  position: [0.8, 5, 0.5],
  pickupDelayTicks: 100,
});
mergeWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
assert.equal(first.data.stack.count, 35);
assert.equal(second.alive, false);
mergeWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
assert.equal(mergeWorld.getEntity(second.id), null);

const pickupWorld = new World(3603);
pickupWorld.ensureChunk(0, 0);
const pickup = pickupWorld.spawnItemEntity(createItemStack(ItemId.COBBLESTONE, 5), {
  position: [0.5, 4, 0.5],
  pickupDelayTicks: 0,
});
const player = {
  position: [0.5, 4, 0.5],
  radius: 0.3,
  height: 1.8,
  inventory: new Inventory(),
};
pickupWorld.tickEntities(FIXED_TIMESTEP_SECONDS, { player });
assert.equal(pickup.alive, false);
assert.equal(player.inventory.getSlot(0).itemId, ItemId.COBBLESTONE);
assert.equal(player.inventory.getSlot(0).count, 5);

const delayWorld = new World(3604);
delayWorld.ensureChunk(0, 0);
const delayed = delayWorld.spawnItemEntity(createItemStack(ItemId.DIRT, 1), {
  position: [0.5, 4, 0.5],
  pickupDelayTicks: 2,
});
const delayPlayer = {
  position: [0.5, 4, 0.5],
  radius: 0.3,
  height: 1.8,
  inventory: new Inventory(),
};
delayWorld.tickEntities(FIXED_TIMESTEP_SECONDS, { player: delayPlayer });
assert.equal(delayed.alive, true);
assert.equal(delayPlayer.inventory.getSlot(0), null);
delayWorld.tickEntities(FIXED_TIMESTEP_SECONDS, { player: delayPlayer });
assert.equal(delayed.alive, false);
assert.equal(delayPlayer.inventory.getSlot(0).itemId, ItemId.DIRT);

const despawnWorld = new World(3605);
despawnWorld.ensureChunk(0, 0);
const despawn = despawnWorld.spawnItemEntity(createItemStack(ItemId.DIRT, 1), {
  position: [0.5, 4, 0.5],
  pickupDelayTicks: 100,
});
despawn.data.ageTicks = DROPPED_ITEM_GC_WAIT_TICKS - 1;
despawnWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
assert.equal(despawnWorld.getEntity(despawn.id), null);

const gcWaitWorld = new World(3609);
gcWaitWorld.ensureChunk(0, 0);
const tooYoung = gcWaitWorld.spawnItemEntity(createItemStack(ItemId.DIRT, 1), {
  position: [0.5, 4, 0.5],
  pickupDelayTicks: 100,
});
tooYoung.data.ageTicks = DROPPED_ITEM_GC_WAIT_TICKS - 2;
gcWaitWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
assert.equal(gcWaitWorld.getEntity(tooYoung.id), tooYoung);

const inactiveGcWorld = new World(3610);
inactiveGcWorld.ensureChunk(0, 0);
const inactiveYoung = inactiveGcWorld.spawnItemEntity(createItemStack(ItemId.STONE, 1), {
  position: [0.5, 4, 0.5],
  pickupDelayTicks: 100,
});
inactiveGcWorld.simulationTick = DROPPED_ITEM_GC_WAIT_TICKS - 1;
inactiveGcWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [CHUNK_SIZE * 8, 4, CHUNK_SIZE * 8],
  entitySimulationDistance: 0,
});
assert.equal(inactiveGcWorld.getEntity(inactiveYoung.id), inactiveYoung);
inactiveGcWorld.simulationTick = DROPPED_ITEM_GC_WAIT_TICKS;
const inactiveGcStats = inactiveGcWorld.tickEntities(FIXED_TIMESTEP_SECONDS, {
  activeCenter: [CHUNK_SIZE * 8, 4, CHUNK_SIZE * 8],
  entitySimulationDistance: 0,
});
assert.equal(inactiveGcWorld.getEntity(inactiveYoung.id), null);
assert.equal(inactiveGcStats.removed, 1);
assert.equal(inactiveGcStats.droppedItemGcRemoved, 1);

const boundedGcWorld = new World(3611);
const boundedItems = [];
for (let index = 0; index < 10; index += 1) {
  boundedItems.push(boundedGcWorld.spawnItemEntity(createItemStack(ItemId.DIRT, 1), {
    position: [index + 0.5, 4, 0.5],
    pickupDelayTicks: 100,
  }));
}
boundedGcWorld.simulationTick = DROPPED_ITEM_GC_WAIT_TICKS - 1;
assert.equal(boundedGcWorld.collectGarbageCollectibleDroppedItems({ budget: 3 }), 0);
let boundedGcStats = boundedGcWorld.getDroppedItemGcStats();
assert.ok(boundedGcStats.checked <= 3);
assert.equal(boundedGcStats.removed, 0);
assert.equal(boundedGcWorld.countEntitiesByType(EntityType.ITEM), 10);

boundedGcWorld.simulationTick = DROPPED_ITEM_GC_WAIT_TICKS;
assert.equal(boundedGcWorld.collectGarbageCollectibleDroppedItems({ budget: 3 }), 3);
boundedGcStats = boundedGcWorld.getDroppedItemGcStats();
assert.equal(boundedGcStats.checked, 3);
assert.equal(boundedGcStats.eligible, 3);
assert.equal(boundedGcStats.removed, 3);
assert.ok(boundedGcStats.skippedByBudget > 0);
assert.equal(boundedGcStats.total, 7);
assert.equal(boundedGcWorld.countEntitiesByType(EntityType.ITEM), 7);
const boundedEntityGcStats = boundedGcWorld.getEntityStats();
assert.equal(boundedEntityGcStats.droppedItemGc.total, boundedGcStats.total);
assert.equal(boundedEntityGcStats.droppedItemGc.checked, boundedGcStats.checked);
assert.equal(boundedEntityGcStats.droppedItemGc.eligible, boundedGcStats.eligible);
assert.equal(boundedEntityGcStats.droppedItemGc.removed, boundedGcStats.removed);
assert.equal(boundedEntityGcStats.droppedItemGc.skippedByBudget, boundedGcStats.skippedByBudget);
assert.equal(boundedEntityGcStats.droppedItemGcTotal, boundedGcStats.total);
assert.equal(boundedEntityGcStats.droppedItemGcChecked, boundedGcStats.checked);
assert.equal(boundedEntityGcStats.droppedItemGcEligible, boundedGcStats.eligible);
assert.equal(boundedEntityGcStats.droppedItemGcRemoved, boundedGcStats.removed);
assert.equal(boundedEntityGcStats.droppedItemGcSkippedByBudget, boundedGcStats.skippedByBudget);
assert.equal(boundedEntityGcStats.droppedItemGcOldestAgeSeconds, boundedGcStats.oldestAgeSeconds);

let gcPasses = 1;
while (boundedGcWorld.countEntitiesByType(EntityType.ITEM) > 0 && gcPasses < 10) {
  boundedGcWorld.collectGarbageCollectibleDroppedItems({ budget: 3 });
  gcPasses += 1;
}
assert.equal(boundedGcWorld.countEntitiesByType(EntityType.ITEM), 0);
assert.ok(gcPasses <= 4);

for (const item of boundedItems) {
  assert.equal(boundedGcWorld.getEntity(item.id), null);
}

const deadItemGcWorld = new World(3612);
const deadItem = deadItemGcWorld.spawnItemEntity(createItemStack(ItemId.DIRT, 1), {
  position: [0.5, 4, 0.5],
  pickupDelayTicks: 100,
});
deadItem.alive = false;
assert.equal(deadItemGcWorld.collectGarbageCollectibleDroppedItems({ budget: 1 }), 1);
const deadItemGcStats = deadItemGcWorld.getDroppedItemGcStats();
assert.equal(deadItemGcStats.removed, 1);
assert.equal(deadItemGcStats.eligible, 0);
assert.equal(deadItemGcWorld.getEntity(deadItem.id), null);

const saved = mergeWorld.serialize();
const savedItem = saved.entities.find((entity) => entity.id === first.id);
assert.equal(savedItem.type, EntityType.ITEM);
assert.equal(savedItem.data.stack.itemId, ItemId.STONE);
assert.equal(savedItem.data.stack.count, 35);

const restored = new World(3606);
restored.import(saved);
assert.equal(restored.getEntity(first.id).data.stack.count, 35);

console.log("item entity tests ok");
