import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { EntityType, renderEntity } from "../src/world/entities.js";
import { Inventory, createItemStack } from "../src/world/inventory.js";
import { ItemId } from "../src/world/items.js";
import { fireBowFromInventory } from "../src/world/projectiles.js";
import { World } from "../src/world/world.js";

const hitWorld = new World(5001);
const target = hitWorld.spawnTestLivingEntity({
  position: [0, 100, 3],
  health: 20,
});
const arrow = hitWorld.spawnArrowEntity({
  position: [0, 100.25, 0],
  velocity: [0, 0, 30],
  damage: 6,
});
assert.equal(arrow.type, EntityType.ARROW);
assert.equal(renderEntity(arrow, { world: hitWorld }).type, EntityType.ARROW);

for (let index = 0; index < 20 && hitWorld.getEntity(arrow.id); index += 1) {
  hitWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
}
assert.equal(hitWorld.getEntity(arrow.id), null);
assert.equal(target.data.health, 14);
assert.ok(target.data.hurtTime > 0);

const chargedWorld = new World(5007);
const chargedTarget = chargedWorld.spawnTestLivingEntity({
  position: [0, 100, 3],
  health: 20,
});
assert.equal(chargedWorld.spawnChargedArrow({
  origin: [0, 100.25, 0],
  direction: [0, 0, 1],
  chargeTicks: 2,
  ownerId: "player",
}), null);
const chargedArrow = chargedWorld.spawnChargedArrow({
  origin: [0, 100.25, 0],
  direction: [0, 0, 1],
  chargeTicks: 20,
  ownerId: "player",
});
assert.equal(chargedArrow.type, EntityType.ARROW);
for (let index = 0; index < 20 && chargedWorld.getEntity(chargedArrow.id); index += 1) {
  chargedWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
}
assert.equal(chargedWorld.getEntity(chargedArrow.id), null);
assert.equal(chargedTarget.data.health, 12);

const inventoryBowWorld = new World(5009);
const bowInventory = new Inventory();
bowInventory.setSlot(0, createItemStack(ItemId.ARROW, 2));
const underchargedShot = fireBowFromInventory(inventoryBowWorld, bowInventory, {
  origin: [0, 100.25, 0],
  direction: [0, 0, 1],
  chargeTicks: 2,
  ownerId: "player",
});
assert.equal(underchargedShot.fired, false);
assert.equal(underchargedShot.reason, "undercharged");
assert.equal(bowInventory.countItem(ItemId.ARROW), 2);

const survivalShot = fireBowFromInventory(inventoryBowWorld, bowInventory, {
  origin: [0, 100.25, 0],
  direction: [0, 0, 1],
  chargeTicks: 20,
  ownerId: "player",
});
assert.equal(survivalShot.fired, true);
assert.equal(survivalShot.consumedArrow, true);
assert.equal(survivalShot.arrow.data.pickupAllowed, true);
assert.equal(bowInventory.countItem(ItemId.ARROW), 1);

const emptyBowInventory = new Inventory();
const noArrowShot = fireBowFromInventory(inventoryBowWorld, emptyBowInventory, {
  origin: [0, 100.25, 0],
  direction: [0, 0, 1],
  chargeTicks: 20,
  ownerId: "player",
});
assert.equal(noArrowShot.fired, false);
assert.equal(noArrowShot.reason, "no-arrow");

const creativeShot = fireBowFromInventory(inventoryBowWorld, emptyBowInventory, {
  origin: [0, 100.25, 0],
  direction: [0, 0, 1],
  chargeTicks: 20,
  ownerId: "player",
  consumeArrow: false,
});
assert.equal(creativeShot.fired, true);
assert.equal(creativeShot.consumedArrow, false);
assert.equal(creativeShot.arrow.data.pickupAllowed, false);

const pickupWorld = new World(5002);
pickupWorld.ensureChunk(0, 0);
pickupWorld.setBlock(0, 100, 2, BlockId.STONE);
const stuck = pickupWorld.spawnArrowEntity({
  position: [0.5, 100.5, 0.5],
  velocity: [0, 0, 30],
  damage: 2,
});

for (let index = 0; index < 20 && !stuck.data.inGround; index += 1) {
  pickupWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
}
assert.equal(stuck.alive, true);
assert.equal(stuck.data.inGround, true);
assert.deepEqual(stuck.velocity, [0, 0, 0]);

stuck.data.pickupDelayTicks = 0;
const player = {
  position: [...stuck.position],
  radius: 0.4,
  height: 1.8,
  inventory: new Inventory(),
};
pickupWorld.tickEntities(FIXED_TIMESTEP_SECONDS, { player });
assert.equal(pickupWorld.getEntity(stuck.id), null);
assert.equal(player.inventory.countItem(ItemId.ARROW), 1);

const blockedPickupWorld = new World(5008);
const blockedPickup = blockedPickupWorld.spawnArrowEntity({
  position: [0, 100.25, 0],
  velocity: [0, 0, 0],
  damage: 2,
  pickupAllowed: false,
});
blockedPickup.data.inGround = true;
blockedPickup.data.pickupDelayTicks = 0;
blockedPickupWorld.tickEntities(FIXED_TIMESTEP_SECONDS, { player: {
  position: [...blockedPickup.position],
  radius: 0.4,
  height: 1.8,
  inventory: new Inventory(),
} });
assert.equal(blockedPickupWorld.getEntity(blockedPickup.id), blockedPickup);

const savedWorld = new World(5003);
const savedArrow = savedWorld.spawnArrowEntity({
  position: [1, 2, 3],
  velocity: [4, 5, 6],
  damage: 3,
  ownerId: "player",
  pickupAllowed: false,
});
savedArrow.data.inGround = true;
const saved = savedWorld.serialize();
const restored = new World(5004);
restored.import(saved);
const restoredArrow = restored.getEntity(savedArrow.id);
assert.equal(restoredArrow.type, EntityType.ARROW);
assert.equal(restoredArrow.data.damage, 3);
assert.equal(restoredArrow.data.ownerId, "player");
assert.equal(restoredArrow.data.inGround, true);
assert.equal(restoredArrow.data.pickupAllowed, false);

const nearestWorld = new World(5005);
const farTarget = nearestWorld.spawnTestLivingEntity({
  position: [0, 100, 4],
  health: 20,
});
const nearTarget = nearestWorld.spawnTestLivingEntity({
  position: [0, 100, 2],
  health: 20,
});
const nearestArrow = nearestWorld.spawnArrowEntity({
  position: [0, 100.25, 0],
  velocity: [0, 0, 30],
  damage: 4,
});
for (let index = 0; index < 20 && nearestWorld.getEntity(nearestArrow.id); index += 1) {
  nearestWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
}
assert.equal(nearestWorld.getEntity(nearestArrow.id), null);
assert.equal(nearTarget.data.health, 16);
assert.equal(farTarget.data.health, 20);

const ownerWorld = new World(5006);
const owner = ownerWorld.spawnTestLivingEntity({
  position: [0, 100, 1],
  health: 20,
});
const victim = ownerWorld.spawnTestLivingEntity({
  position: [0, 100, 3],
  health: 20,
});
const ownerArrow = ownerWorld.spawnArrowEntity({
  position: [0, 100.25, 0],
  velocity: [0, 0, 30],
  damage: 4,
  ownerId: owner.id,
});
for (let index = 0; index < 20 && ownerWorld.getEntity(ownerArrow.id); index += 1) {
  ownerWorld.tickEntities(FIXED_TIMESTEP_SECONDS);
}
assert.equal(owner.data.health, 20);
assert.equal(victim.data.health, 16);
assert.equal(ownerWorld.getEntity(ownerArrow.id), null);

console.log("arrow tests ok");
