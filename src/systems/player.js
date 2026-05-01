import {
  GRAVITY,
  SIMULATION_TICKS_PER_SECOND,
  WORLD_HEIGHT,
} from "../core/config.js";
import {
  clamp,
  writeDirectionFromYawPitch,
} from "../core/math.js";
import { Action } from "../input/actions.js";
import {
  Difficulty,
  isCreativeMode,
  normalizeDifficulty,
  shouldTakeDamage,
  shouldTakeSurvivalDamage,
  shouldUseHunger,
} from "../world/gameRules.js";
import { Inventory } from "../world/inventory.js";
import {
  createProgressionState,
  progressionSummary,
  recordAcquiredItem,
  recordDeath,
  recordDistanceTraveled,
  recordInventoryOpened,
  recordJump,
  recordKilledMob,
  recordMinedBlock,
  recordCraftedItem,
  recordPlayTime,
  serializeProgressionState,
} from "../world/progression.js";

export const DamageSource = Object.freeze({
  FALL: "fall",
  LAVA: "lava",
  DROWNING: "drowning",
  STARVATION: "starvation",
  MOB: "mob",
  PROJECTILE: "projectile",
});

const ARMOR_PROTECTED_DAMAGE_SOURCES = new Set([
  DamageSource.LAVA,
  DamageSource.MOB,
  DamageSource.PROJECTILE,
]);

const WALK_SPEED = 4.35;
const SPRINT_SPEED = 6.0;
const SNEAK_SPEED = WALK_SPEED * 0.3;
const FLIGHT_SPEED = 8.0;
const FLIGHT_SPRINT_SPEED = 14.0;
const DOUBLE_TAP_SPRINT_WINDOW = 0.3;
const DOUBLE_TAP_FLIGHT_WINDOW = 0.3;
const SPRINT_MIN_HUNGER = 6;
const MAX_HEALTH = 20;
const MAX_HUNGER = 20;
const INITIAL_SATURATION = 5;
const EXHAUSTION_THRESHOLD = 4;
const MAX_AIR_TICKS = 300;
const DAMAGE_INVULNERABILITY_TICKS = 10;
const LAVA_DAMAGE_INTERVAL_TICKS = 10;
const DROWNING_DAMAGE_INTERVAL_TICKS = 20;
const STARVATION_DAMAGE_INTERVAL_TICKS = 80;
const NATURAL_REGEN_INTERVAL_TICKS = 80;
const PEACEFUL_RESTORE_INTERVAL_TICKS = 10;
const SPRINT_EXHAUSTION_PER_BLOCK = 0.1;
const JUMP_EXHAUSTION = 0.2;
const SPRINT_JUMP_EXHAUSTION = 0.8;
const ATTACK_EXHAUSTION = 0.3;
const DAMAGE_EXHAUSTION = 0.1;
const HUNGER_EFFECT_EXHAUSTION_PER_TICK = 0.005;
const EXPERIENCE_PER_LEVEL = 7;
const SPEED_EFFECT_BONUS_PER_LEVEL = 0.2;
export const EATING_DURATION_TICKS = 32;
const ARMOR_PROTECTION_PER_POINT = 0.04;
const GROUND_CHECK_OFFSET = 0.05;
const FOOTPRINT_EPSILON = 0.001;
const THIRD_PERSON_DISTANCE = 4;

function armorProtectsAgainst(source) {
  return ARMOR_PROTECTED_DAMAGE_SOURCES.has(source);
}

function armorDurabilityDamageFor(amount) {
  return Math.max(1, Math.floor(Math.max(0, Number(amount) || 0) / 4));
}

export class Player {
  constructor(position) {
    this.position = [...position];
    this.velocity = [0, 0, 0];
    this.yaw = Math.PI * 0.18;
    this.pitch = -0.12;
    this.radius = 0.3;
    this.height = 1.8;
    this.eyeHeight = 1.62;
    this.grounded = false;
    this.health = MAX_HEALTH;
    this.hunger = MAX_HUNGER;
    this.saturation = INITIAL_SATURATION;
    this.exhaustion = 0;
    this.experience = 0;
    this.experienceLevel = 0;
    this.effects = {};
    this.regenerationTicks = 0;
    this.inventory = new Inventory();
    this.sneaking = false;
    this.sprinting = false;
    this.sprintActive = false;
    this.forwardTapTimer = 0;
    this.flying = false;
    this.flightTapTimer = 0;
    this.horizontalCollision = false;
    this.inWater = false;
    this.inLava = false;
    this.lavaContactTicks = 0;
    this.airTicks = MAX_AIR_TICKS;
    this.damageInvulnerabilityTicks = 0;
    this.fallDistance = 0;
    this.starvationTicks = 0;
    this.dead = false;
    this.deathSource = null;
    this.eatingTicks = 0;
    this.eatingItemId = null;
    this.eatingSlot = -1;
    this.progression = createProgressionState();
    this.pendingAchievementUnlocks = [];
    this.cameraLookDirection = [0, 0, 0];
    this.moveScratchPosition = [0, 0, 0];
    this.collisionScratchPosition = [0, 0, 0];
    this.sneakScratchPosition = [0, 0, 0];
    this.sprintMovement = {
      forward: 0,
      forwardDown: false,
      backDown: false,
      sneakDown: false,
      sprintDown: false,
      useHunger: true,
      flying: false,
    };
  }

  update(dt, input, world, rules = {}) {
    const playTimeTicks = Math.max(0, Math.round(Math.max(0, Number(dt) || 0) * SIMULATION_TICKS_PER_SECOND));
    if (playTimeTicks > 0) {
      this.queueAchievementUnlocks(recordPlayTime(this.progression, playTimeTicks));
    }
    this.damageInvulnerabilityTicks = Math.max(0, this.damageInvulnerabilityTicks - 1);
    this.tickEffects(rules);
    if (this.dead) return;

    const [mouseDX, mouseDY] = input.consumePointerDelta();
    const sensitivity = 0.0024 * Math.max(0.1, Math.min(3, Number(rules.mouseSensitivity) || 1));
    const invertMouse = Boolean(rules.invertMouse);
    this.yaw -= mouseDX * sensitivity;
    this.pitch = clamp(this.pitch + mouseDY * sensitivity * (invertMouse ? 1 : -1), -1.48, 1.48);

    let forward = 0;
    let strafe = 0;
    const forwardDown = input.isActionDown(Action.FORWARD);
    const backDown = input.isActionDown(Action.BACK);
    const rightDown = input.isActionDown(Action.RIGHT);
    const leftDown = input.isActionDown(Action.LEFT);
    const sneakDown = input.isActionDown(Action.SNEAK);
    const sprintDown = input.isActionDown(Action.SPRINT);
    const jumpDown = input.isActionDown(Action.JUMP);
    const canFly = isCreativeMode(rules.gameMode);

    if (forwardDown) forward += 1;
    if (backDown) forward -= 1;
    if (rightDown) strafe += 1;
    if (leftDown) strafe -= 1;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let moveX = sin * forward - cos * strafe;
    let moveZ = cos * forward + sin * strafe;
    const moveLength = Math.hypot(moveX, moveZ);
    if (moveLength <= 0.00001) {
      moveX = 0;
      moveZ = 0;
    } else {
      moveX /= moveLength;
      moveZ /= moveLength;
    }

    const toggledFlightThisTick = this.updateFlightState(dt, input, canFly);
    const xBeforeMove = this.position[0];
    const yBeforeMove = this.position[1];
    const zBeforeMove = this.position[2];

    const sprintMovement = this.sprintMovement;
    sprintMovement.forward = forward;
    sprintMovement.forwardDown = forwardDown;
    sprintMovement.backDown = backDown;
    sprintMovement.sneakDown = sneakDown;
    sprintMovement.sprintDown = sprintDown;
    sprintMovement.useHunger = shouldUseHunger(rules.gameMode, rules.difficulty);
    sprintMovement.flying = this.flying;
    this.updateSprintState(dt, input, sprintMovement);

    const fluidContact = this.getFluidContact(world);
    this.inWater = fluidContact.inWater;
    this.inLava = fluidContact.inLava;
    this.tickDamageState(rules);
    if (this.dead) return;

    const speed = (this.flying
      ? (sprintDown ? FLIGHT_SPRINT_SPEED : FLIGHT_SPEED)
      : (this.sneaking ? SNEAK_SPEED : this.sprinting ? SPRINT_SPEED : WALK_SPEED) * fluidContact.fluidDrag)
      * this.getMovementSpeedMultiplier();
    this.velocity[0] = moveX * speed;
    this.velocity[2] = moveZ * speed;

    if (this.flying) {
      const vertical = (!toggledFlightThisTick && jumpDown ? 1 : 0) - (sneakDown ? 1 : 0);
      this.velocity[1] = vertical * speed;
      this.grounded = false;
    } else if (this.grounded && jumpDown) {
      this.velocity[1] = 8.2;
      this.grounded = false;
      this.recordJump();
      if (shouldUseHunger(rules.gameMode, rules.difficulty)) {
        this.addExhaustion(this.sprinting ? SPRINT_JUMP_EXHAUSTION : JUMP_EXHAUSTION);
      }
    } else if ((this.inWater || this.inLava) && jumpDown) {
      this.velocity[1] = Math.max(this.velocity[1], this.inLava ? 2.4 : 3.4);
    }

    if (!this.flying) {
      this.velocity[1] -= GRAVITY * dt * (this.inWater || this.inLava ? 0.35 : 1);
      if (this.inWater || this.inLava) {
        this.velocity[1] *= this.inLava ? 0.55 : 0.72;
      }
      if (this.velocity[1] < (this.inWater || this.inLava ? -4 : -28)) this.velocity[1] = this.inWater || this.inLava ? -4 : -28;
    }

    this.horizontalCollision = false;
    this.moveAxis(0, this.velocity[0] * dt, world, this.sneaking);
    this.moveAxis(2, this.velocity[2] * dt, world, this.sneaking);
    this.moveAxis(1, this.velocity[1] * dt, world);
    this.recordDistanceTraveled(Math.hypot(
      this.position[0] - xBeforeMove,
      this.position[2] - zBeforeMove,
    ));
    if (shouldUseHunger(rules.gameMode, rules.difficulty) && this.sprinting && this.grounded) {
      const dx = this.velocity[0] * dt;
      const dz = this.velocity[2] * dt;
      this.addExhaustion(Math.hypot(dx, dz) * SPRINT_EXHAUSTION_PER_BLOCK);
    }
    this.tickHungerState(rules);
    this.updateFallDamage(yBeforeMove, rules);
    if (this.horizontalCollision) {
      this.sprintActive = false;
      this.sprinting = false;
    }

    if (this.position[1] < -20) {
      const spawn = world.getSpawnPosition();
      this.position = spawn;
      this.velocity = [0, 0, 0];
      this.sneaking = false;
      this.sprinting = false;
      this.sprintActive = false;
      this.forwardTapTimer = 0;
      this.flying = false;
      this.flightTapTimer = 0;
      this.fallDistance = 0;
      this.cancelEating();
      this.horizontalCollision = false;
    }
  }

  tickHungerState(rules = {}) {
    if (!shouldUseHunger(rules.gameMode, rules.difficulty)) {
      this.exhaustion = 0;
      if (isCreativeMode(rules.gameMode)) {
        this.hunger = MAX_HUNGER;
        this.saturation = INITIAL_SATURATION;
        this.regenerationTicks = 0;
        return;
      }

      if (normalizeDifficulty(rules.difficulty) === Difficulty.PEACEFUL) {
        const needsRestore = this.hunger < MAX_HUNGER || this.health < MAX_HEALTH;
        if (!needsRestore) {
          this.regenerationTicks = 0;
          return;
        }

        this.regenerationTicks += 1;
        if (this.regenerationTicks >= PEACEFUL_RESTORE_INTERVAL_TICKS) {
          this.regenerationTicks = 0;
          if (this.hunger < MAX_HUNGER) this.hunger = Math.min(MAX_HUNGER, this.hunger + 1);
          if (this.health < MAX_HEALTH) this.heal(1);
        }
        return;
      }

      this.regenerationTicks = 0;
      return;
    }

    while (this.exhaustion >= EXHAUSTION_THRESHOLD) {
      this.exhaustion -= EXHAUSTION_THRESHOLD;
      if (this.saturation > 0) {
        this.saturation = Math.max(0, this.saturation - 1);
      } else if (this.hunger > 0) {
        this.hunger -= 1;
      }
    }

    if (this.health < MAX_HEALTH && this.hunger >= 18) {
      this.regenerationTicks += 1;
      if (this.regenerationTicks >= NATURAL_REGEN_INTERVAL_TICKS) {
        this.regenerationTicks = 0;
        this.heal(1);
        this.addExhaustion(6);
      }
    } else {
      this.regenerationTicks = 0;
    }
  }

  tickDamageState(rules = {}) {
    if (this.dead) return;

    if (this.inLava) {
      this.lavaContactTicks += 1;
    } else {
      this.lavaContactTicks = 0;
    }

    if (!shouldTakeSurvivalDamage(rules.gameMode, rules.difficulty)) {
      this.airTicks = MAX_AIR_TICKS;
      this.starvationTicks = 0;
      this.fallDistance = 0;
      return;
    }

    if (this.inLava) {
      if (this.lavaContactTicks % LAVA_DAMAGE_INTERVAL_TICKS === 1) {
        this.damage({ source: DamageSource.LAVA, amount: 4 }, rules);
      }
    }

    if (this.inWater) {
      this.airTicks -= 1;
      if (this.airTicks < 0 && Math.abs(this.airTicks) % DROWNING_DAMAGE_INTERVAL_TICKS === 1) {
        this.damage({ source: DamageSource.DROWNING, amount: 2 }, rules);
      }
    } else {
      this.airTicks = MAX_AIR_TICKS;
    }

    if (this.hunger <= 0 && this.shouldTakeStarvationDamage(rules.difficulty)) {
      this.starvationTicks += 1;
      if (this.starvationTicks % STARVATION_DAMAGE_INTERVAL_TICKS === 1) {
        this.damage({ source: DamageSource.STARVATION, amount: 1 }, rules);
      }
    } else {
      this.starvationTicks = 0;
    }
  }

  damage(event, rules = {}) {
    if (this.dead || !shouldTakeDamage(rules.gameMode, rules.difficulty, event?.source)) return false;

    const amount = Math.max(0, Number(event?.amount) || 0);
    if (amount <= 0) return false;
    if (this.damageInvulnerabilityTicks > 0 && !event?.bypassInvulnerability) return false;

    const protectedAmount = this.applyArmorReduction(amount, event?.source);
    this.health = Math.max(0, this.health - protectedAmount);
    if (
      event?.source !== DamageSource.STARVATION &&
      shouldUseHunger(rules.gameMode, rules.difficulty)
    ) {
      this.addExhaustion(DAMAGE_EXHAUSTION);
    }
    this.damageInvulnerabilityTicks = DAMAGE_INVULNERABILITY_TICKS;
    if (this.health <= 0) this.die(event?.source ?? "generic");
    return true;
  }

  applyArmorReduction(amount, source = "generic") {
    if (!armorProtectsAgainst(source)) return amount;

    const defense = Math.max(0, Math.min(20, this.inventory.getArmorDefense()));
    if (defense <= 0) return amount;

    this.inventory.damageArmor(armorDurabilityDamageFor(amount));
    return Math.max(0, amount * (1 - defense * ARMOR_PROTECTION_PER_POINT));
  }

  heal(amount) {
    if (this.dead) return false;

    const value = Math.max(0, Number(amount) || 0);
    if (value <= 0 || this.health >= MAX_HEALTH) return false;
    this.health = Math.min(MAX_HEALTH, this.health + value);
    return true;
  }

  addExhaustion(amount) {
    const value = Math.max(0, Number(amount) || 0);
    if (value <= 0) return;
    this.exhaustion = Math.min(40, this.exhaustion + value);
  }

  addExperience(amount) {
    let gained = Math.max(0, Math.floor(Number(amount) || 0));
    if (gained <= 0) return false;

    this.experience += gained;
    while (this.experience >= EXPERIENCE_PER_LEVEL) {
      this.experience -= EXPERIENCE_PER_LEVEL;
      this.experienceLevel += 1;
    }
    return true;
  }

  addExperienceLevels(levels) {
    const gained = Math.max(0, Math.floor(Number(levels) || 0));
    if (gained <= 0) return false;
    this.experienceLevel += gained;
    return true;
  }

  spendExperienceLevels(levels) {
    const cost = Math.max(0, Math.floor(Number(levels) || 0));
    if (cost <= 0) return true;
    if (this.experienceLevel < cost) return false;
    this.experienceLevel -= cost;
    return true;
  }

  applyEffect(effect) {
    const id = typeof effect?.id === "string" ? effect.id : null;
    if (!id) return false;

    const durationTicks = Math.max(0, Math.floor(Number(effect.durationTicks) || 0));
    if (durationTicks <= 0) return false;

    const amplifier = Math.max(0, Math.floor(Number(effect.amplifier) || 0));
    const current = this.effects[id];
    if (!current || amplifier > current.amplifier || durationTicks > current.durationTicks) {
      this.effects[id] = { durationTicks, amplifier };
    }
    return true;
  }

  tickEffects(rules = {}) {
    for (const [id, effect] of Object.entries(this.effects)) {
      const remaining = Math.max(0, Math.floor(Number(effect?.durationTicks) || 0) - 1);
      if (remaining <= 0) {
        delete this.effects[id];
      } else {
        effect.durationTicks = remaining;
        if (id === "hunger" && shouldUseHunger(rules.gameMode, rules.difficulty)) {
          const amplifier = Math.max(0, Math.floor(Number(effect.amplifier) || 0));
          this.addExhaustion((amplifier + 1) * HUNGER_EFFECT_EXHAUSTION_PER_TICK);
        }
      }
    }
  }

  getEffect(id) {
    const effect = this.effects[id];
    return effect ? { ...effect } : null;
  }

  getMovementSpeedMultiplier() {
    const speed = this.effects.speed;
    if (!speed) return 1;
    return 1 + (speed.amplifier + 1) * SPEED_EFFECT_BONUS_PER_LEVEL;
  }

  recordAttack(rules = {}) {
    if (!shouldUseHunger(rules.gameMode, rules.difficulty)) return false;

    this.addExhaustion(ATTACK_EXHAUSTION);
    return true;
  }

  eat(foodValues) {
    if (this.dead || !foodValues || this.hunger >= MAX_HUNGER) return false;

    const hunger = Math.max(0, Number(foodValues.hunger) || 0);
    const saturation = Math.max(0, Number(foodValues.saturation) || 0);
    if (hunger <= 0 && saturation <= 0) return false;

    this.hunger = Math.min(MAX_HUNGER, this.hunger + hunger);
    this.saturation = Math.min(this.hunger, this.saturation + saturation);
    if (Array.isArray(foodValues.effects)) {
      for (const effect of foodValues.effects) {
        this.applyEffect(effect);
      }
    }
    return true;
  }

  startEating(slot, itemId) {
    this.eatingTicks = EATING_DURATION_TICKS;
    this.eatingSlot = slot;
    this.eatingItemId = itemId;
  }

  cancelEating() {
    this.eatingTicks = 0;
    this.eatingSlot = -1;
    this.eatingItemId = null;
  }

  tickEating() {
    if (this.eatingTicks <= 0) return false;

    this.eatingTicks -= 1;
    return this.eatingTicks === 0;
  }

  die(source = "generic") {
    if (this.dead) return;
    this.dead = true;
    this.deathSource = source;
    this.health = 0;
    this.queueAchievementUnlocks(recordDeath(this.progression));
    this.effects = {};
    this.regenerationTicks = 0;
    this.velocity = [0, 0, 0];
    this.sneaking = false;
    this.sprinting = false;
    this.sprintActive = false;
    this.forwardTapTimer = 0;
    this.flying = false;
    this.flightTapTimer = 0;
    this.damageInvulnerabilityTicks = 0;
    this.fallDistance = 0;
    this.airTicks = MAX_AIR_TICKS;
    this.lavaContactTicks = 0;
    this.starvationTicks = 0;
    this.inWater = false;
    this.inLava = false;
    this.cancelEating();
    this.horizontalCollision = false;
  }

  recordInventoryOpen() {
    const unlocked = recordInventoryOpened(this.progression);
    this.queueAchievementUnlocks(unlocked);
    return unlocked;
  }

  recordMinedBlock(blockId, amount = 1) {
    const unlocked = recordMinedBlock(this.progression, blockId, amount);
    this.queueAchievementUnlocks(unlocked);
    return unlocked;
  }

  recordCraftedItem(itemId, amount = 1) {
    const unlocked = recordCraftedItem(this.progression, itemId, amount);
    this.queueAchievementUnlocks(unlocked);
    return unlocked;
  }

  recordAcquiredItem(itemId, amount = 1) {
    const unlocked = recordAcquiredItem(this.progression, itemId, amount);
    this.queueAchievementUnlocks(unlocked);
    return unlocked;
  }

  recordKilledMob(entityType, mobType, amount = 1) {
    const unlocked = recordKilledMob(this.progression, { entityType, mobType, amount });
    this.queueAchievementUnlocks(unlocked);
    return unlocked;
  }

  recordJump(amount = 1) {
    const unlocked = recordJump(this.progression, amount);
    this.queueAchievementUnlocks(unlocked);
    return unlocked;
  }

  recordDistanceTraveled(blocks) {
    if (!Number.isFinite(blocks) || blocks <= 0) return [];
    const unlocked = recordDistanceTraveled(this.progression, blocks);
    this.queueAchievementUnlocks(unlocked);
    return unlocked;
  }

  queueAchievementUnlocks(unlocked = []) {
    if (!Array.isArray(unlocked) || unlocked.length === 0) return;
    this.pendingAchievementUnlocks.push(...unlocked);
  }

  consumeAchievementUnlocks() {
    if (this.pendingAchievementUnlocks.length === 0) return [];
    const unlocked = this.pendingAchievementUnlocks;
    this.pendingAchievementUnlocks = [];
    return unlocked;
  }

  getProgressionSummary() {
    return progressionSummary(this.progression);
  }

  respawn(position) {
    this.position = [...position];
    this.velocity = [0, 0, 0];
    this.health = MAX_HEALTH;
    this.hunger = MAX_HUNGER;
    this.saturation = INITIAL_SATURATION;
    this.exhaustion = 0;
    this.effects = {};
    this.regenerationTicks = 0;
    this.dead = false;
    this.deathSource = null;
    this.damageInvulnerabilityTicks = 0;
    this.fallDistance = 0;
    this.airTicks = MAX_AIR_TICKS;
    this.lavaContactTicks = 0;
    this.starvationTicks = 0;
    this.inWater = false;
    this.inLava = false;
    this.sneaking = false;
    this.sprinting = false;
    this.sprintActive = false;
    this.forwardTapTimer = 0;
    this.flying = false;
    this.flightTapTimer = 0;
    this.cancelEating();
    this.horizontalCollision = false;
  }

  updateFallDamage(yBeforeMove, rules = {}) {
    if (this.flying || this.inWater || this.inLava) {
      this.fallDistance = 0;
      return;
    }

    const dropped = Math.max(0, yBeforeMove - this.position[1]);
    if (dropped > 0) this.fallDistance += dropped;
    if (!this.grounded) return;

    if (this.fallDistance > 3) {
      this.damage({
        source: DamageSource.FALL,
        amount: Math.floor(this.fallDistance - 3),
        bypassInvulnerability: true,
      }, rules);
    }
    this.fallDistance = 0;
  }

  shouldTakeStarvationDamage(difficulty) {
    const normalizedDifficulty = normalizeDifficulty(difficulty);
    if (normalizedDifficulty === Difficulty.PEACEFUL) return false;
    if (normalizedDifficulty === Difficulty.EASY) return this.health > 10;
    if (normalizedDifficulty === Difficulty.NORMAL) return this.health > 1;
    return true;
  }

  updateFlightState(dt, input, canFly) {
    this.flightTapTimer = Math.max(0, this.flightTapTimer - dt);

    if (!canFly) {
      this.flying = false;
      this.flightTapTimer = 0;
      return false;
    }

    if (!input.consumeActionPress(Action.JUMP)) return false;

    if (this.flightTapTimer > 0) {
      this.flying = !this.flying;
      this.velocity[1] = 0;
      this.flightTapTimer = 0;
      return true;
    }

    this.flightTapTimer = DOUBLE_TAP_FLIGHT_WINDOW;
    return false;
  }

  updateSprintState(dt, input, movement) {
    this.forwardTapTimer = Math.max(0, this.forwardTapTimer - dt);

    if (input.consumeActionPress(Action.FORWARD)) {
      if (this.forwardTapTimer > 0) {
        this.sprintActive = true;
      }
      this.forwardTapTimer = DOUBLE_TAP_SPRINT_WINDOW;
    }

    this.sneaking = movement.sneakDown && this.grounded && !movement.flying;

    const canSprint = (
      movement.forward > 0 &&
      movement.forwardDown &&
      !movement.backDown &&
      !this.sneaking &&
      !movement.flying &&
      (!movement.useHunger || this.hunger > SPRINT_MIN_HUNGER)
    );

    if (!canSprint) {
      this.sprintActive = false;
    }

    this.sprinting = canSprint && (movement.sprintDown || this.sprintActive);
  }

  getFluidContact(world) {
    if (typeof world.getFluidContactForAabb !== "function") {
      return {
        inWater: false,
        inLava: false,
        fluidDrag: 1,
        lavaContact: false,
      };
    }

    return world.getFluidContactForAabb(
      this.position[0] - this.radius,
      this.position[1],
      this.position[2] - this.radius,
      this.position[0] + this.radius,
      this.position[1] + this.height,
      this.position[2] + this.radius,
    );
  }

  moveAxis(axis, amount, world, preventEdge = false) {
    if (amount === 0) return;

    if (preventEdge && axis !== 1) {
      amount = this.resolveSneakEdgeMovement(axis, amount, world);
      if (amount === 0) {
        this.velocity[axis] = 0;
        return;
      }
    }

    const next = this.writeOffsetPosition(this.moveScratchPosition, axis, amount);

    if (this.collidesAt(next, world)) {
      const resolved = this.resolveAxisMovement(axis, amount, world);
      if (resolved !== 0) {
        this.position[axis] += resolved;
      }

      if (axis === 1) {
        if (amount < 0) this.grounded = true;
        this.velocity[1] = 0;
      } else {
        this.horizontalCollision = true;
        this.velocity[axis] = 0;
      }
      return;
    }

    if (axis === 1 && amount !== 0) {
      this.grounded = false;
    }

    this.position[axis] += amount;
  }

  resolveSneakEdgeMovement(axis, amount, world) {
    if (
      !this.hasGroundSupportAt(this.position, world) &&
      !this.hasAnyGroundSupportAt(this.position, world)
    ) {
      return amount;
    }

    const next = this.writeOffsetPosition(this.moveScratchPosition, axis, amount);
    if (this.hasGroundSupportAt(next, world)) {
      return amount;
    }

    let safe = 0;
    let blocked = 1;

    for (let i = 0; i < 10; i += 1) {
      const t = (safe + blocked) / 2;
      const candidate = this.writeOffsetPosition(this.sneakScratchPosition, axis, amount * t);

      if (this.hasGroundSupportAt(candidate, world)) {
        safe = t;
      } else {
        blocked = t;
      }
    }

    const resolved = amount * safe;
    return Math.abs(resolved) < 0.0001 ? 0 : resolved;
  }

  hasGroundSupportAt(position, world) {
    const y = Math.floor(position[1] - GROUND_CHECK_OFFSET);
    if (y < 0 || y >= WORLD_HEIGHT) return false;

    const minX = Math.floor(position[0] - this.radius + FOOTPRINT_EPSILON);
    const maxX = Math.floor(position[0] + this.radius - FOOTPRINT_EPSILON);
    const minZ = Math.floor(position[2] - this.radius + FOOTPRINT_EPSILON);
    const maxZ = Math.floor(position[2] + this.radius - FOOTPRINT_EPSILON);

    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (!world.isCollidable(x, y, z)) return false;
      }
    }

    return true;
  }

  hasAnyGroundSupportAt(position, world) {
    const y = Math.floor(position[1] - GROUND_CHECK_OFFSET);
    if (y < 0 || y >= WORLD_HEIGHT) return false;

    const minX = Math.floor(position[0] - this.radius + FOOTPRINT_EPSILON);
    const maxX = Math.floor(position[0] + this.radius - FOOTPRINT_EPSILON);
    const minZ = Math.floor(position[2] - this.radius + FOOTPRINT_EPSILON);
    const maxZ = Math.floor(position[2] + this.radius - FOOTPRINT_EPSILON);

    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (world.isCollidable(x, y, z)) return true;
      }
    }

    return false;
  }

  resolveAxisMovement(axis, amount, world) {
    let safe = 0;
    let blocked = 1;

    for (let i = 0; i < 10; i += 1) {
      const t = (safe + blocked) / 2;
      const candidate = this.writeOffsetPosition(this.collisionScratchPosition, axis, amount * t);

      if (this.collidesAt(candidate, world)) {
        blocked = t;
      } else {
        safe = t;
      }
    }

    return amount * safe;
  }

  writeOffsetPosition(out, axis, amount) {
    out[0] = this.position[0];
    out[1] = this.position[1];
    out[2] = this.position[2];
    out[axis] += amount;
    return out;
  }

  collidesAt(position, world) {
    const minX = Math.floor(position[0] - this.radius);
    const maxX = Math.floor(position[0] + this.radius);
    const minY = Math.floor(position[1]);
    const maxY = Math.floor(position[1] + this.height);
    const minZ = Math.floor(position[2] - this.radius);
    const maxZ = Math.floor(position[2] + this.radius);

    if (minY < 0 || maxY >= WORLD_HEIGHT) return true;

    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (world.isCollidable(x, y, z)) return true;
        }
      }
    }

    return false;
  }

  intersectsBlock(x, y, z) {
    const minX = this.position[0] - this.radius;
    const maxX = this.position[0] + this.radius;
    const minY = this.position[1];
    const maxY = this.position[1] + this.height;
    const minZ = this.position[2] - this.radius;
    const maxZ = this.position[2] + this.radius;

    return (
      minX < x + 1 &&
      maxX > x &&
      minY < y + 1 &&
      maxY > y &&
      minZ < z + 1 &&
      maxZ > z
    );
  }

  getEyePosition() {
    return this.writeEyePosition([0, 0, 0]);
  }

  writeEyePosition(out) {
    out[0] = this.position[0];
    out[1] = this.position[1] + this.eyeHeight;
    out[2] = this.position[2];
    return out;
  }

  getLookDirection() {
    return this.writeLookDirection([0, 0, 0]);
  }

  writeLookDirection(out) {
    return writeDirectionFromYawPitch(out, this.yaw, this.pitch);
  }

  getCamera(perspective = "firstPerson", options = {}) {
    return this.writeCamera(perspective, options, { position: [0, 0, 0] });
  }

  writeCamera(perspective = "firstPerson", options = {}, out = null) {
    const camera = out ?? { position: [0, 0, 0] };
    const position = camera.position ?? [0, 0, 0];
    camera.position = position;
    this.writeEyePosition(position);
    const look = this.writeLookDirection(this.cameraLookDirection);
    const fov = Number.isFinite(options.fov) ? options.fov : Math.PI / 3;

    if (perspective === "thirdPersonBack") {
      position[0] -= look[0] * THIRD_PERSON_DISTANCE;
      position[1] -= look[1] * THIRD_PERSON_DISTANCE;
      position[2] -= look[2] * THIRD_PERSON_DISTANCE;
      camera.yaw = this.yaw;
      camera.pitch = this.pitch;
      camera.fov = fov;
      return camera;
    }

    if (perspective === "thirdPersonFront") {
      position[0] += look[0] * THIRD_PERSON_DISTANCE;
      position[1] += look[1] * THIRD_PERSON_DISTANCE;
      position[2] += look[2] * THIRD_PERSON_DISTANCE;
      camera.yaw = this.yaw + Math.PI;
      camera.pitch = -this.pitch;
      camera.fov = fov;
      return camera;
    }

    camera.yaw = this.yaw;
    camera.pitch = this.pitch;
    camera.fov = fov;
    return camera;
  }

  serialize() {
    return {
      position: this.position,
      velocity: this.velocity,
      yaw: this.yaw,
      pitch: this.pitch,
      health: this.health,
      hunger: this.hunger,
      saturation: this.saturation,
      exhaustion: this.exhaustion,
      experience: this.experience,
      experienceLevel: this.experienceLevel,
      effects: serializeEffects(this.effects),
      flying: this.flying,
      dead: this.dead,
      deathSource: this.deathSource,
      progression: serializeProgressionState(this.progression),
      inventoryVersion: 1,
      inventory: this.inventory.serialize(),
    };
  }

  import(data) {
    if (!data) return;
    this.position = data.position ? [...data.position] : this.position;
    this.velocity = data.velocity ? [...data.velocity] : [0, 0, 0];
    this.yaw = data.yaw ?? this.yaw;
    this.pitch = data.pitch ?? this.pitch;
    this.health = data.health ?? this.health;
    this.hunger = data.hunger ?? this.hunger;
    this.saturation = data.saturation ?? this.saturation;
    this.exhaustion = data.exhaustion ?? this.exhaustion;
    this.experience = normalizeExperience(data.experience, this.experience);
    this.experienceLevel = normalizeExperience(data.experienceLevel, this.experienceLevel);
    this.effects = normalizeEffects(data.effects);
    this.flying = Boolean(data.flying);
    this.dead = Boolean(data.dead);
    this.deathSource = data.deathSource ?? null;
    this.progression = createProgressionState(data.progression);
    this.pendingAchievementUnlocks = [];
    if (data.inventory) {
      this.inventory = Inventory.deserialize(data.inventory);
    }
  }
}

function serializeEffects(effects = {}) {
  const out = {};
  for (const [id, effect] of Object.entries(effects)) {
    const durationTicks = Math.max(0, Math.floor(Number(effect?.durationTicks) || 0));
    if (durationTicks <= 0) continue;
    out[id] = {
      durationTicks,
      amplifier: Math.max(0, Math.floor(Number(effect?.amplifier) || 0)),
    };
  }
  return out;
}

function normalizeEffects(effects = {}) {
  const out = {};
  for (const [id, effect] of Object.entries(effects || {})) {
    if (typeof id !== "string") continue;
    const durationTicks = Math.max(0, Math.floor(Number(effect?.durationTicks) || 0));
    if (durationTicks <= 0) continue;
    out[id] = {
      durationTicks,
      amplifier: Math.max(0, Math.floor(Number(effect?.amplifier) || 0)),
    };
  }
  return out;
}

function normalizeExperience(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}
