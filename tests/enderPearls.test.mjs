import assert from "node:assert/strict";
import { FIXED_TIMESTEP_SECONDS } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { EntityType, renderEntity } from "../src/world/entities.js";
import { Inventory, createItemStack } from "../src/world/inventory.js";
import { ItemId } from "../src/world/items.js";
import { throwEnderPearlFromInventory } from "../src/world/projectiles.js";
import { World } from "../src/world/world.js";

function createPearlPlayer(position) {
  return {
    position: [...position],
    velocity: [0, 0, 0],
    radius: 0.3,
    height: 1.8,
    dead: false,
    fallDistance: 12,
    damageEvents: [],
    damage(event) {
      this.damageEvents.push(event);
      return true;
    },
  };
}

const impactWorld = new World(5401);
impactWorld.ensureChunk(0, 0);
impactWorld.setBlock(0, 99, 0, BlockId.STONE);
impactWorld.setBlock(0, 100, 3, BlockId.STONE);
const impactPlayer = createPearlPlayer([0.5, 100, 0.5]);
const pearl = impactWorld.spawnEnderPearl({
  origin: [0.5, 101.2, 0.5],
  direction: [0, 0, 1],
  ownerId: "player",
});
assert.equal(pearl.type, EntityType.ENDER_PEARL);
assert.equal(renderEntity(pearl, { world: impactWorld }).type, EntityType.ENDER_PEARL);
for (let index = 0; index < 20 && impactWorld.getEntity(pearl.id); index += 1) {
  impactWorld.tickEntities(FIXED_TIMESTEP_SECONDS, { player: impactPlayer });
}
assert.equal(impactWorld.getEntity(pearl.id), null);
assert.ok(impactPlayer.position[2] > 1.5);
assert.equal(impactPlayer.velocity[0], 0);
assert.equal(impactPlayer.velocity[1], 0);
assert.equal(impactPlayer.velocity[2], 0);
assert.equal(impactPlayer.fallDistance, 0);
assert.equal(impactPlayer.damageEvents.length, 1);
assert.equal(impactPlayer.damageEvents[0].source, "ender_pearl");
assert.equal(impactPlayer.damageEvents[0].amount, 5);
assert.equal(impactPlayer.damageEvents[0].bypassInvulnerability, true);

const helperWorld = new World(5402);
const inventory = new Inventory();
inventory.setSlot(0, createItemStack(ItemId.ENDER_PEARL, 2));
const thrown = throwEnderPearlFromInventory(helperWorld, inventory, {
  origin: [0, 100, 0],
  direction: [0, 0, 1],
  ownerId: "player",
});
assert.equal(thrown.thrown, true);
assert.equal(thrown.consumedPearl, true);
assert.equal(thrown.pearl.type, EntityType.ENDER_PEARL);
assert.equal(inventory.countItem(ItemId.ENDER_PEARL), 1);

const emptyInventory = new Inventory();
const noPearl = throwEnderPearlFromInventory(helperWorld, emptyInventory, {
  origin: [0, 100, 0],
  direction: [0, 0, 1],
  ownerId: "player",
});
assert.equal(noPearl.thrown, false);
assert.equal(noPearl.reason, "no-pearl");

const creativeThrow = throwEnderPearlFromInventory(helperWorld, emptyInventory, {
  origin: [0, 100, 0],
  direction: [0, 0, 1],
  ownerId: "player",
  consumePearl: false,
});
assert.equal(creativeThrow.thrown, true);
assert.equal(creativeThrow.consumedPearl, false);

const savedWorld = new World(5403);
const savedPearl = savedWorld.spawnEnderPearl({
  origin: [1, 2, 3],
  direction: [0, 1, 0],
  ownerId: "player",
});
const saved = savedWorld.serialize();
const restored = new World(5404);
restored.import(saved);
const restoredPearl = restored.getEntity(savedPearl.id);
assert.equal(restoredPearl.type, EntityType.ENDER_PEARL);
assert.equal(restoredPearl.data.ownerId, "player");
assert.equal(restoredPearl.data.ageTicks, 0);

console.log("ender pearl tests ok");
