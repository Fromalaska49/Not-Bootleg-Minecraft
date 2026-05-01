import { ItemId } from "./items.js";

export function fireBowFromInventory(world, inventory, {
  origin = [0, 0, 0],
  direction = [0, 0, 1],
  shooterVelocity = [0, 0, 0],
  chargeTicks = 0,
  ownerId = "player",
  consumeArrow = true,
  pickupAllowed = consumeArrow,
} = {}) {
  if (!world || typeof world.spawnChargedArrow !== "function" || !inventory) {
    return createBowFireResult("invalid", null, false);
  }

  if (consumeArrow && inventory.countItem(ItemId.ARROW) <= 0) {
    return createBowFireResult("no-arrow", null, false);
  }

  const arrow = world.spawnChargedArrow({
    origin,
    direction,
    shooterVelocity,
    chargeTicks,
    ownerId,
    pickupAllowed,
  });
  if (!arrow) return createBowFireResult("undercharged", null, false);

  if (consumeArrow) {
    const removed = inventory.removeItems(ItemId.ARROW, 1);
    if (removed < 1) {
      removeFailedBowArrow(world, arrow);
      return createBowFireResult("no-arrow", null, false);
    }
  }

  return createBowFireResult("fired", arrow, consumeArrow);
}

export function throwEnderPearlFromInventory(world, inventory, {
  origin = [0, 0, 0],
  direction = [0, 0, 1],
  shooterVelocity = [0, 0, 0],
  ownerId = "player",
  consumePearl = true,
} = {}) {
  if (!world || typeof world.spawnEnderPearl !== "function" || !inventory) {
    return createEnderPearlThrowResult("invalid", null, false);
  }

  if (consumePearl && inventory.countItem(ItemId.ENDER_PEARL) <= 0) {
    return createEnderPearlThrowResult("no-pearl", null, false);
  }

  const pearl = world.spawnEnderPearl({
    origin,
    direction,
    shooterVelocity,
    ownerId,
  });
  if (!pearl) return createEnderPearlThrowResult("invalid-direction", null, false);

  if (consumePearl) {
    const removed = inventory.removeItems(ItemId.ENDER_PEARL, 1);
    if (removed < 1) {
      removeFailedProjectile(world, pearl);
      return createEnderPearlThrowResult("no-pearl", null, false);
    }
  }

  return createEnderPearlThrowResult("thrown", pearl, consumePearl);
}

function createBowFireResult(reason, arrow, consumedArrow) {
  return {
    fired: reason === "fired",
    reason,
    arrow,
    consumedArrow,
  };
}

function createEnderPearlThrowResult(reason, pearl, consumedPearl) {
  return {
    thrown: reason === "thrown",
    reason,
    pearl,
    consumedPearl,
  };
}

function removeFailedBowArrow(world, arrow) {
  removeFailedProjectile(world, arrow);
}

function removeFailedProjectile(world, projectile) {
  if (typeof world.removeEntity === "function") {
    world.removeEntity(projectile.id);
    return;
  }
  projectile.alive = false;
}
