import assert from "node:assert/strict";
import { Action } from "../src/input/actions.js";
import { DamageSource, Player } from "../src/systems/player.js";
import { createItemStack } from "../src/world/inventory.js";
import { ItemId, getFoodValues } from "../src/world/items.js";

class TestInput {
  constructor({ down = [], pressed = [], pointerDelta = [0, 0] } = {}) {
    this.down = new Set(down);
    this.pressed = new Set(pressed);
    this.pointerDelta = pointerDelta;
  }

  isActionDown(action) {
    return this.down.has(action);
  }

  consumeActionPress(action) {
    const pressed = this.pressed.has(action);
    this.pressed.delete(action);
    return pressed;
  }

  consumePointerDelta() {
    const delta = this.pointerDelta;
    this.pointerDelta = [0, 0];
    return delta;
  }

  set({ down = [...this.down], pressed = [] } = {}) {
    this.down = new Set(down);
    this.pressed = new Set(pressed);
  }
}

class TestWorld {
  constructor(collidable = () => false) {
    this.collidable = collidable;
  }

  isCollidable(x, y, z) {
    return this.collidable(x, y, z);
  }

  getSpawnPosition() {
    return [0, 4, 0];
  }
}

function updatePlayer(actions, options = {}) {
  const player = new Player([0.5, 4, 0.5]);
  player.yaw = options.yaw ?? 0;
  player.grounded = options.grounded ?? true;
  player.hunger = options.hunger ?? 20;
  player.flying = options.flying ?? false;

  const input = new TestInput({
    down: actions,
    pressed: options.pressed ?? [],
  });
  player.update(options.dt ?? 0.05, input, options.world ?? new TestWorld(), options.rules ?? {});
  return player;
}

function sign(value) {
  return Math.abs(value) < 0.000001 ? 0 : Math.sign(value);
}

const forward = updatePlayer([Action.FORWARD]);
assert.equal(sign(forward.velocity[2]), 1);
assert.equal(sign(forward.velocity[0]), 0);

const back = updatePlayer([Action.BACK]);
assert.equal(sign(back.velocity[2]), -1);
assert.equal(sign(back.velocity[0]), 0);

const left = updatePlayer([Action.LEFT]);
assert.equal(sign(left.velocity[0]), 1);
assert.equal(sign(left.velocity[2]), 0);

const right = updatePlayer([Action.RIGHT]);
assert.equal(sign(right.velocity[0]), -1);
assert.equal(sign(right.velocity[2]), 0);

const lookPlayer = new Player([0.5, 4, 0.5]);
lookPlayer.update(0.05, new TestInput({ pointerDelta: [10, 10] }), new TestWorld(), {
  mouseSensitivity: 2,
  invertMouse: true,
});
assert.equal(Math.sign(lookPlayer.yaw - Math.PI * 0.18), -1);
assert.equal(Math.sign(lookPlayer.pitch + 0.12), 1);
assert.equal(Math.round(lookPlayer.getCamera("firstPerson", { fov: Math.PI / 2 }).fov * 1000), Math.round(Math.PI / 2 * 1000));
const eyeScratch = [0, 0, 0];
const lookScratch = [0, 0, 0];
const cameraScratch = { position: [0, 0, 0], yaw: 0, pitch: 0, fov: 0 };
assert.equal(lookPlayer.writeEyePosition(eyeScratch), eyeScratch);
assert.deepEqual(eyeScratch, lookPlayer.getEyePosition());
assert.equal(lookPlayer.writeLookDirection(lookScratch), lookScratch);
assert.deepEqual(lookScratch, lookPlayer.getLookDirection());
assert.equal(lookPlayer.writeCamera("thirdPersonBack", { fov: Math.PI / 2 }, cameraScratch), cameraScratch);
assert.equal(cameraScratch.position.length, 3);
assert.equal(cameraScratch.fov, Math.PI / 2);
const reusedCameraPosition = cameraScratch.position;
lookPlayer.writeCamera("firstPerson", { fov: Math.PI / 3 }, cameraScratch);
assert.equal(cameraScratch.position, reusedCameraPosition);
assert.deepEqual(cameraScratch.position, lookPlayer.getEyePosition());

const sprint = updatePlayer([Action.FORWARD, Action.SPRINT]);
assert.equal(sprint.sprinting, true);
assert.ok(Math.abs(sprint.velocity[2]) > Math.abs(forward.velocity[2]));

const noSprintWhenBack = updatePlayer([Action.FORWARD, Action.BACK, Action.SPRINT]);
assert.equal(noSprintWhenBack.sprinting, false);

const noSprintWhenHungry = updatePlayer([Action.FORWARD, Action.SPRINT], { hunger: 6 });
assert.equal(noSprintWhenHungry.sprinting, false);

const peacefulSprintIgnoresHunger = updatePlayer([Action.FORWARD, Action.SPRINT], {
  hunger: 1,
  rules: { gameMode: "survival", difficulty: "peaceful" },
});
assert.equal(peacefulSprintIgnoresHunger.sprinting, true);

const creativeSprintIgnoresHunger = updatePlayer([Action.FORWARD, Action.SPRINT], {
  hunger: 6,
  rules: { gameMode: "creative" },
});
assert.equal(creativeSprintIgnoresHunger.sprinting, true);

const doubleTapInput = new TestInput({
  down: [Action.FORWARD],
  pressed: [Action.FORWARD],
});
const doubleTapPlayer = new Player([0.5, 4, 0.5]);
doubleTapPlayer.grounded = true;
doubleTapPlayer.yaw = 0;
doubleTapPlayer.update(0.05, doubleTapInput, new TestWorld());
assert.equal(doubleTapPlayer.sprinting, false);

doubleTapInput.set({
  down: [Action.FORWARD],
  pressed: [Action.FORWARD],
});
doubleTapPlayer.update(0.05, doubleTapInput, new TestWorld());
assert.equal(doubleTapPlayer.sprinting, true);

const creativeFlightInput = new TestInput({
  down: [Action.JUMP],
  pressed: [Action.JUMP],
});
const creativeFlightPlayer = new Player([0.5, 8, 0.5]);
creativeFlightPlayer.yaw = 0;
creativeFlightPlayer.update(0.05, creativeFlightInput, new TestWorld(), { gameMode: "creative" });
assert.equal(creativeFlightPlayer.flying, false);

creativeFlightInput.set({
  down: [Action.JUMP],
  pressed: [Action.JUMP],
});
creativeFlightPlayer.update(0.05, creativeFlightInput, new TestWorld(), { gameMode: "creative" });
assert.equal(creativeFlightPlayer.flying, true);
assert.equal(creativeFlightPlayer.velocity[1], 0);

creativeFlightInput.set({
  down: [Action.JUMP],
  pressed: [],
});
creativeFlightPlayer.update(0.05, creativeFlightInput, new TestWorld(), { gameMode: "creative" });
assert.ok(creativeFlightPlayer.velocity[1] > 0);

creativeFlightInput.set({
  down: [],
  pressed: [],
});
const flightY = creativeFlightPlayer.position[1];
creativeFlightPlayer.update(0.05, creativeFlightInput, new TestWorld(), { gameMode: "creative" });
assert.equal(creativeFlightPlayer.velocity[1], 0);
assert.equal(creativeFlightPlayer.position[1], flightY);

creativeFlightInput.set({
  down: [Action.SNEAK],
  pressed: [],
});
creativeFlightPlayer.update(0.05, creativeFlightInput, new TestWorld(), { gameMode: "creative" });
assert.ok(creativeFlightPlayer.velocity[1] < 0);
assert.equal(creativeFlightPlayer.sneaking, false);

const normalFlightSpeed = updatePlayer([Action.FORWARD], {
  rules: { gameMode: "creative" },
  flying: true,
});
const sprintFlightSpeed = updatePlayer([Action.FORWARD, Action.SPRINT], {
  rules: { gameMode: "creative" },
  flying: true,
});
assert.ok(Math.abs(sprintFlightSpeed.velocity[2]) > Math.abs(normalFlightSpeed.velocity[2]));

const survivalFlightInput = new TestInput({
  down: [Action.JUMP],
  pressed: [Action.JUMP],
});
const survivalFlightPlayer = new Player([0.5, 8, 0.5]);
survivalFlightPlayer.update(0.05, survivalFlightInput, new TestWorld(), { gameMode: "survival" });
survivalFlightInput.set({
  down: [Action.JUMP],
  pressed: [Action.JUMP],
});
survivalFlightPlayer.update(0.05, survivalFlightInput, new TestWorld(), { gameMode: "survival" });
assert.equal(survivalFlightPlayer.flying, false);

const importedSurvivalPlayer = new Player([0.5, 8, 0.5]);
importedSurvivalPlayer.flying = true;
importedSurvivalPlayer.update(0.05, new TestInput(), new TestWorld(), { gameMode: "survival" });
assert.equal(importedSurvivalPlayer.flying, false);

const groundBlockWorld = new TestWorld((x, y, z) => x === 0 && y === 0 && z === 0);

const sneaking = new Player([0.69, 1, 0.5]);
sneaking.yaw = 0;
sneaking.grounded = true;
sneaking.update(0.1, new TestInput({
  down: [Action.LEFT, Action.SNEAK],
}), groundBlockWorld);
assert.equal(sneaking.sneaking, true);
assert.ok(sneaking.position[0] <= 0.701);

const partiallyOverEdge = new Player([0.72, 1, 0.5]);
partiallyOverEdge.yaw = 0;
partiallyOverEdge.grounded = true;
partiallyOverEdge.update(0.1, new TestInput({
  down: [Action.LEFT, Action.SNEAK],
}), groundBlockWorld);
assert.equal(partiallyOverEdge.sneaking, true);
assert.ok(partiallyOverEdge.position[0] <= 0.721);

const damagedPlayer = new Player([0.5, 4, 0.5]);
assert.equal(damagedPlayer.damage({
  source: DamageSource.MOB,
  amount: 5,
}, { gameMode: "survival", difficulty: "normal" }), true);
assert.equal(damagedPlayer.health, 15);
assert.equal(damagedPlayer.damage({
  source: DamageSource.MOB,
  amount: 5,
}, { gameMode: "survival", difficulty: "normal" }), false);
assert.equal(damagedPlayer.health, 15);

const armoredPlayer = new Player([0.5, 4, 0.5]);
armoredPlayer.inventory.setArmorSlot("chest", createItemStack(ItemId.IRON_CHESTPLATE, 1));
assert.equal(armoredPlayer.damage({
  source: DamageSource.MOB,
  amount: 10,
}, { gameMode: "survival", difficulty: "normal" }), true);
assert.equal(armoredPlayer.health, 12.4);
assert.equal(armoredPlayer.inventory.getArmorSlot("chest").damage, 2);

const lavaArmoredPlayer = new Player([0.5, 4, 0.5]);
lavaArmoredPlayer.inventory.setArmorSlot("feet", createItemStack(ItemId.DIAMOND_BOOTS, 1));
assert.equal(lavaArmoredPlayer.damage({
  source: DamageSource.LAVA,
  amount: 10,
}, { gameMode: "survival", difficulty: "normal" }), true);
assert.equal(lavaArmoredPlayer.health, 11.2);
assert.equal(lavaArmoredPlayer.inventory.getArmorSlot("feet").damage, 2);

const fallArmoredPlayer = new Player([0.5, 4, 0.5]);
fallArmoredPlayer.inventory.setArmorSlot("feet", createItemStack(ItemId.DIAMOND_BOOTS, 1));
assert.equal(fallArmoredPlayer.damage({
  source: DamageSource.FALL,
  amount: 10,
}, { gameMode: "survival", difficulty: "normal" }), true);
assert.equal(fallArmoredPlayer.health, 10);
assert.equal(fallArmoredPlayer.inventory.getArmorSlot("feet").damage, 0);

const breakingArmorPlayer = new Player([0.5, 4, 0.5]);
breakingArmorPlayer.inventory.setArmorSlot("feet", createItemStack(ItemId.LEATHER_BOOTS, 1, {
  damage: 64,
}));
assert.equal(breakingArmorPlayer.damage({
  source: DamageSource.MOB,
  amount: 2,
}, { gameMode: "survival", difficulty: "normal" }), true);
assert.equal(breakingArmorPlayer.inventory.getArmorSlot("feet"), null);

const creativeDamagePlayer = new Player([0.5, 4, 0.5]);
assert.equal(creativeDamagePlayer.damage({
  source: DamageSource.FALL,
  amount: 40,
}, { gameMode: "creative", difficulty: "normal" }), false);
assert.equal(creativeDamagePlayer.health, 20);
assert.equal(creativeDamagePlayer.dead, false);

const peacefulMobDamagePlayer = new Player([0.5, 4, 0.5]);
assert.equal(peacefulMobDamagePlayer.damage({
  source: DamageSource.MOB,
  amount: 40,
}, { gameMode: "survival", difficulty: "peaceful" }), false);
assert.equal(peacefulMobDamagePlayer.dead, false);

const peacefulFallDamagePlayer = new Player([0.5, 4, 0.5]);
peacefulFallDamagePlayer.grounded = true;
peacefulFallDamagePlayer.fallDistance = 26;
peacefulFallDamagePlayer.updateFallDamage(peacefulFallDamagePlayer.position[1], {
  gameMode: "survival",
  difficulty: "peaceful",
});
assert.equal(peacefulFallDamagePlayer.dead, true);
assert.equal(peacefulFallDamagePlayer.deathSource, DamageSource.FALL);

const peacefulStarvationPlayer = new Player([0.5, 4, 0.5]);
peacefulStarvationPlayer.health = 1;
peacefulStarvationPlayer.hunger = 0;
peacefulStarvationPlayer.tickDamageState({ gameMode: "survival", difficulty: "peaceful" });
assert.equal(peacefulStarvationPlayer.dead, false);
assert.equal(peacefulStarvationPlayer.health, 1);

const peacefulDamageExhaustionPlayer = new Player([0.5, 4, 0.5]);
assert.equal(peacefulDamageExhaustionPlayer.damage({
  source: DamageSource.FALL,
  amount: 1,
}, { gameMode: "survival", difficulty: "peaceful" }), true);
assert.equal(peacefulDamageExhaustionPlayer.exhaustion, 0);

const fallDamagePlayer = new Player([0.5, 4, 0.5]);
fallDamagePlayer.grounded = true;
fallDamagePlayer.fallDistance = 26;
fallDamagePlayer.updateFallDamage(fallDamagePlayer.position[1], {
  gameMode: "survival",
  difficulty: "normal",
});
assert.equal(fallDamagePlayer.dead, true);
assert.equal(fallDamagePlayer.deathSource, DamageSource.FALL);

const lavaDamagePlayer = new Player([0.5, 4, 0.5]);
lavaDamagePlayer.health = 4;
lavaDamagePlayer.inLava = true;
lavaDamagePlayer.tickDamageState({ gameMode: "survival", difficulty: "normal" });
assert.equal(lavaDamagePlayer.dead, true);
assert.equal(lavaDamagePlayer.deathSource, DamageSource.LAVA);

const drowningDamagePlayer = new Player([0.5, 4, 0.5]);
drowningDamagePlayer.health = 2;
drowningDamagePlayer.inWater = true;
drowningDamagePlayer.airTicks = -20;
drowningDamagePlayer.tickDamageState({ gameMode: "survival", difficulty: "normal" });
assert.equal(drowningDamagePlayer.dead, true);
assert.equal(drowningDamagePlayer.deathSource, DamageSource.DROWNING);

const starvationDamagePlayer = new Player([0.5, 4, 0.5]);
starvationDamagePlayer.health = 1;
starvationDamagePlayer.hunger = 0;
starvationDamagePlayer.tickDamageState({ gameMode: "survival", difficulty: "hard" });
assert.equal(starvationDamagePlayer.dead, true);
assert.equal(starvationDamagePlayer.deathSource, DamageSource.STARVATION);

const deathCleanupPlayer = new Player([0.5, 4, 0.5]);
deathCleanupPlayer.startEating(2, ItemId.APPLE);
deathCleanupPlayer.forwardTapTimer = 0.2;
deathCleanupPlayer.flightTapTimer = 0.2;
deathCleanupPlayer.damageInvulnerabilityTicks = 12;
deathCleanupPlayer.fallDistance = 9;
deathCleanupPlayer.airTicks = -5;
deathCleanupPlayer.lavaContactTicks = 4;
deathCleanupPlayer.starvationTicks = 8;
deathCleanupPlayer.inWater = true;
deathCleanupPlayer.inLava = true;
deathCleanupPlayer.horizontalCollision = true;
deathCleanupPlayer.damage({
  source: DamageSource.PROJECTILE,
  amount: 30,
  bypassInvulnerability: true,
}, { gameMode: "survival", difficulty: "normal" });
assert.equal(deathCleanupPlayer.dead, true);
assert.equal(deathCleanupPlayer.eatingTicks, 0);
assert.equal(deathCleanupPlayer.eatingSlot, -1);
assert.equal(deathCleanupPlayer.forwardTapTimer, 0);
assert.equal(deathCleanupPlayer.flightTapTimer, 0);
assert.equal(deathCleanupPlayer.damageInvulnerabilityTicks, 0);
assert.equal(deathCleanupPlayer.fallDistance, 0);
assert.equal(deathCleanupPlayer.airTicks, 300);
assert.equal(deathCleanupPlayer.lavaContactTicks, 0);
assert.equal(deathCleanupPlayer.starvationTicks, 0);
assert.equal(deathCleanupPlayer.inWater, false);
assert.equal(deathCleanupPlayer.inLava, false);
assert.equal(deathCleanupPlayer.horizontalCollision, false);

const respawnedPlayer = new Player([0.5, 4, 0.5]);
respawnedPlayer.damage({
  source: DamageSource.PROJECTILE,
  amount: 30,
  bypassInvulnerability: true,
}, { gameMode: "survival", difficulty: "normal" });
respawnedPlayer.hunger = 0;
respawnedPlayer.inLava = true;
respawnedPlayer.airTicks = -5;
respawnedPlayer.forwardTapTimer = 0.2;
respawnedPlayer.respawn([7, 8, 9]);
assert.deepEqual(respawnedPlayer.position, [7, 8, 9]);
assert.equal(respawnedPlayer.health, 20);
assert.equal(respawnedPlayer.hunger, 20);
assert.equal(respawnedPlayer.dead, false);
assert.equal(respawnedPlayer.deathSource, null);
assert.equal(respawnedPlayer.inLava, false);
assert.equal(respawnedPlayer.airTicks, 300);
assert.equal(respawnedPlayer.forwardTapTimer, 0);

const exhaustedPlayer = new Player([0.5, 4, 0.5]);
exhaustedPlayer.saturation = 0;
exhaustedPlayer.addExhaustion(4);
exhaustedPlayer.tickHungerState({ gameMode: "survival", difficulty: "normal" });
assert.equal(exhaustedPlayer.hunger, 19);
assert.equal(exhaustedPlayer.exhaustion, 0);

const sprintHungerPlayer = new Player([0.5, 1, 0.5]);
sprintHungerPlayer.yaw = 0;
sprintHungerPlayer.grounded = true;
sprintHungerPlayer.saturation = 0;
const sprintHungerInput = new TestInput({
  down: [Action.FORWARD, Action.SPRINT],
});
const floorWorld = new TestWorld((x, y, z) => y === 0);
for (let tick = 0; tick < 160; tick += 1) {
  sprintHungerPlayer.update(0.05, sprintHungerInput, floorWorld, {
    gameMode: "survival",
    difficulty: "normal",
  });
}
assert.ok(sprintHungerPlayer.hunger < 20);

const foodPlayer = new Player([0.5, 4, 0.5]);
foodPlayer.hunger = 14;
foodPlayer.saturation = 0;
assert.equal(foodPlayer.eat(getFoodValues(ItemId.BREAD)), true);
assert.equal(foodPlayer.hunger, 19);
assert.equal(foodPlayer.saturation, 6);
assert.equal(foodPlayer.eat(getFoodValues(ItemId.BREAD)), true);
assert.equal(foodPlayer.hunger, 20);
assert.equal(foodPlayer.saturation, 12);

const pufferfishPlayer = new Player([0.5, 4, 0.5]);
pufferfishPlayer.hunger = 10;
pufferfishPlayer.saturation = 0;
assert.equal(pufferfishPlayer.eat(getFoodValues(ItemId.PUFFERFISH)), true);
assert.equal(pufferfishPlayer.hunger, 11);
assert.equal(pufferfishPlayer.saturation, 0.2);
assert.equal(pufferfishPlayer.getEffect("hunger").amplifier, 2);
assert.equal(pufferfishPlayer.getEffect("poison").durationTicks, 1200);
assert.equal(pufferfishPlayer.getEffect("nausea").durationTicks, 300);
pufferfishPlayer.tickEffects({ gameMode: "survival", difficulty: "normal" });
assert.ok(pufferfishPlayer.exhaustion > 0);

const healthyPlayer = new Player([0.5, 4, 0.5]);
assert.equal(healthyPlayer.eat(getFoodValues(ItemId.APPLE)), false);

const regeneratingPlayer = new Player([0.5, 4, 0.5]);
regeneratingPlayer.health = 18;
regeneratingPlayer.hunger = 20;
regeneratingPlayer.saturation = 5;
for (let tick = 0; tick < 80; tick += 1) {
  regeneratingPlayer.tickHungerState({ gameMode: "survival", difficulty: "normal" });
}
assert.equal(regeneratingPlayer.health, 19);
assert.ok(regeneratingPlayer.exhaustion > 0);

const peacefulRestorePlayer = new Player([0.5, 4, 0.5]);
peacefulRestorePlayer.health = 18;
peacefulRestorePlayer.hunger = 17;
peacefulRestorePlayer.saturation = 0;
peacefulRestorePlayer.exhaustion = 8;
for (let tick = 0; tick < 10; tick += 1) {
  peacefulRestorePlayer.tickHungerState({ gameMode: "survival", difficulty: "peaceful" });
}
assert.equal(peacefulRestorePlayer.health, 19);
assert.equal(peacefulRestorePlayer.hunger, 18);
assert.equal(peacefulRestorePlayer.exhaustion, 0);

const attackingPlayer = new Player([0.5, 4, 0.5]);
assert.equal(attackingPlayer.recordAttack({ gameMode: "survival" }), true);
assert.ok(attackingPlayer.exhaustion > 0);
const attackExhaustion = attackingPlayer.exhaustion;
assert.equal(attackingPlayer.recordAttack({ gameMode: "survival", difficulty: "peaceful" }), false);
assert.equal(attackingPlayer.exhaustion, attackExhaustion);
assert.equal(attackingPlayer.recordAttack({ gameMode: "creative" }), false);
assert.equal(attackingPlayer.exhaustion, attackExhaustion);

const eatingTimerPlayer = new Player([0.5, 4, 0.5]);
eatingTimerPlayer.startEating(2, ItemId.APPLE);
for (let tick = 0; tick < 31; tick += 1) {
  assert.equal(eatingTimerPlayer.tickEating(), false);
}
assert.equal(eatingTimerPlayer.tickEating(), true);
assert.equal(eatingTimerPlayer.eatingTicks, 0);

const savedHungerPlayer = new Player([0.5, 4, 0.5]);
savedHungerPlayer.hunger = 12;
savedHungerPlayer.saturation = 3.5;
savedHungerPlayer.exhaustion = 1.25;
const loadedHungerPlayer = new Player([0.5, 4, 0.5]);
loadedHungerPlayer.import(savedHungerPlayer.serialize());
assert.equal(loadedHungerPlayer.hunger, 12);
assert.equal(loadedHungerPlayer.saturation, 3.5);
assert.equal(loadedHungerPlayer.exhaustion, 1.25);

const savedArmorPlayer = new Player([0.5, 4, 0.5]);
savedArmorPlayer.inventory.setArmorSlot("head", createItemStack(ItemId.GOLDEN_HELMET, 1, {
  damage: 12,
}));
const loadedArmorPlayer = new Player([0.5, 4, 0.5]);
loadedArmorPlayer.import(savedArmorPlayer.serialize());
assert.deepEqual(
  loadedArmorPlayer.inventory.getArmorSlot("head"),
  savedArmorPlayer.inventory.getArmorSlot("head"),
);

console.log("player tests ok");
