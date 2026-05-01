import {
  canStacksMerge,
  createItemStack,
  getStackMaxCount,
  normalizeItemStack,
  serializeItemStack,
} from "./inventory.js";
import { ItemId, getItemSwatch, getItemTextureId } from "./items.js";
import {
  FISHING_CATCH_WINDOW_TICKS,
  nextFishingWaitTicks,
} from "./fishing.js";
import { BlockId } from "./blocks.js";
import { hash3 } from "./noise.js";
import { writeDirectionFromYawPitch } from "../core/math.js";

export const EntityType = Object.freeze({
  ARROW: "arrow",
  ENDER_PEARL: "ender_pearl",
  FISHING_BOBBER: "fishing_bobber",
  HOSTILE_MOB: "hostile_mob",
  ITEM: "item",
  PASSIVE_MOB: "passive_mob",
  TEST: "test",
});

export const HostileMobType = Object.freeze({
  CREEPER: "creeper",
  ENDERMAN: "enderman",
  SKELETON: "skeleton",
  SLIME: "slime",
  SPIDER: "spider",
  WITCH: "witch",
  ZOMBIE: "zombie",
});

export const PassiveMobType = Object.freeze({
  CHICKEN: "chicken",
  COW: "cow",
  HORSE: "horse",
  PIG: "pig",
  SHEEP: "sheep",
});

const DEFAULT_AABB = Object.freeze({
  min: Object.freeze([-0.25, 0, -0.25]),
  max: Object.freeze([0.25, 0.5, 0.25]),
});
const ITEM_AABB = Object.freeze({
  min: Object.freeze([-0.18, 0, -0.18]),
  max: Object.freeze([0.18, 0.36, 0.18]),
});
const ITEM_GRAVITY = 18;
const ITEM_TERMINAL_VELOCITY = -14;
const ITEM_GROUND_DRAG = 0.72;
const ITEM_AIR_DRAG = 0.98;
const ITEM_PICKUP_DELAY_TICKS = 20;
export const DROPPED_ITEM_GC_WAIT_SECONDS = 180;
export const DROPPED_ITEM_GC_WAIT_TICKS = DROPPED_ITEM_GC_WAIT_SECONDS * 20;
const ITEM_DESPAWN_TICKS = DROPPED_ITEM_GC_WAIT_TICKS;
const ITEM_MERGE_RADIUS = 0.75;
const DEFAULT_LIVING_HEALTH = 20;
const LIVING_HURT_TIME_TICKS = 10;
const LIVING_KNOCKBACK_STRENGTH = 4;
const LIVING_KNOCKBACK_Y = 1.2;
const LIVING_DRAG = 0.82;
const ARROW_AABB = Object.freeze({
  min: Object.freeze([-0.06, -0.06, -0.06]),
  max: Object.freeze([0.06, 0.06, 0.06]),
});
const ARROW_GRAVITY = 18;
const ARROW_TERMINAL_VELOCITY = -40;
const ARROW_DESPAWN_TICKS = 1200;
const ARROW_PICKUP_DELAY_TICKS = 10;
const ARROW_STEP_DISTANCE = 0.2;
const ENDER_PEARL_AABB = Object.freeze({
  min: Object.freeze([-0.12, -0.12, -0.12]),
  max: Object.freeze([0.12, 0.12, 0.12]),
});
const ENDER_PEARL_GRAVITY = 18;
const ENDER_PEARL_TERMINAL_VELOCITY = -40;
const ENDER_PEARL_DESPAWN_TICKS = 1200;
const ENDER_PEARL_STEP_DISTANCE = 0.2;
const ENDER_PEARL_DAMAGE = 5;
const FISHING_BOBBER_AABB = Object.freeze({
  min: Object.freeze([-0.12, -0.12, -0.12]),
  max: Object.freeze([0.12, 0.12, 0.12]),
});
const FISHING_BOBBER_GRAVITY = 12;
const FISHING_BOBBER_TERMINAL_VELOCITY = -18;
const FISHING_BOBBER_DESPAWN_TICKS = 2400;
const FISHING_BOBBER_AIR_DRAG = 0.96;
const FISHING_BOBBER_WATER_DRAG = 0.72;
const PASSIVE_MOB_GRAVITY = 18;
const PASSIVE_MOB_TERMINAL_VELOCITY = -14;
const PASSIVE_MOB_GROUND_DRAG = 0.65;
const PASSIVE_MOB_AIR_DRAG = 0.92;
const PASSIVE_MOB_WALK_SPEED = 1.5;
const PASSIVE_MOB_WANDER_TICKS = 80;
const CHICKEN_EGG_MIN_TICKS = 6000;
const CHICKEN_EGG_RANDOM_TICKS = 6000;
const CHICKEN_EGG_PICKUP_DELAY_TICKS = 10;
const CHICKEN_FEATHER_REGROW_MIN_TICKS = 600;
const CHICKEN_FEATHER_REGROW_RANDOM_TICKS = 600;
const SHEEP_WOOL_REGROW_MIN_TICKS = 600;
const SHEEP_WOOL_REGROW_RANDOM_TICKS = 600;
const HOSTILE_MOB_GRAVITY = 18;
const HOSTILE_MOB_TERMINAL_VELOCITY = -14;
const HOSTILE_MOB_GROUND_DRAG = 0.68;
const HOSTILE_MOB_AIR_DRAG = 0.92;
const HOSTILE_MOB_MELEE_COOLDOWN_TICKS = 20;
const HOSTILE_MOB_RANGED_COOLDOWN_TICKS = 40;
const HOSTILE_MOB_TARGET_RANGE = 18;
const HOSTILE_MOB_SUNLIGHT_DAMAGE = 1;
const HOSTILE_MOB_SUNLIGHT_DAMAGE_COOLDOWN_TICKS = 20;
const HOSTILE_MOB_SUNLIGHT_SKY_BRIGHTNESS_THRESHOLD = 0.5;
const HOSTILE_MOB_SUNLIGHT_SKY_LIGHT_THRESHOLD = 15;
const CREEPER_FUSE_TICKS = 30;
const CREEPER_TRIGGER_RANGE = 3;
const CREEPER_CANCEL_RANGE = 7;
const CREEPER_TRIGGER_VERTICAL_RANGE = 3;
const CREEPER_EXPLOSION_RADIUS = 3;
const CREEPER_CHARGED_EXPLOSION_RADIUS = 6;
const ENDERMAN_STARE_RANGE = 64;
const ENDERMAN_STARE_EYE_HEIGHT = 2.55;
const ENDERMAN_ANGRY_TICKS = 600;
const ENDERMAN_TELEPORT_COOLDOWN_TICKS = 20;
const ENDERMAN_WET_DAMAGE_COOLDOWN_TICKS = 10;
const ENDERMAN_TELEPORT_ATTEMPTS = 32;
const ENDERMAN_WET_TELEPORT_MIN_DISTANCE = 4;
const ENDERMAN_WET_TELEPORT_MAX_DISTANCE = 16;
const ENDERMAN_AGGRO_TELEPORT_DISTANCE = 10;
const ENDERMAN_AGGRO_TELEPORT_MIN_DISTANCE = 3;
const ENDERMAN_AGGRO_TELEPORT_MAX_DISTANCE = 8;
const SKELETON_ARROW_SPEED = 18;
const HURT_MODEL_TINT = Object.freeze([1, 0.15, 0.1, 0.95]);
const CREEPER_FLASH_TINT = Object.freeze([1, 1, 1, 0.9]);
const ENTITY_FACING_EPSILON = 0.012;
const ENTITY_WALK_PHASE_SCALE = 7.5;
const ENTITY_WALK_AMOUNT_SCALE = 0.9;
const ENTITY_WALK_DISTANCE_WRAP = Math.PI * 2 * 128 / ENTITY_WALK_PHASE_SCALE;

const MOB_MODEL_COLORS = Object.freeze({
  black: Object.freeze([0.04, 0.035, 0.04, 1]),
  bone: Object.freeze([0.82, 0.82, 0.76, 1]),
  chickenBody: Object.freeze([0.95, 0.93, 0.78, 1]),
  chickenLeg: Object.freeze([0.85, 0.55, 0.16, 1]),
  chickenRed: Object.freeze([0.85, 0.12, 0.08, 1]),
  chickenBeak: Object.freeze([0.95, 0.68, 0.18, 1]),
  chickenSkin: Object.freeze([0.86, 0.56, 0.48, 1]),
  creeperBody: Object.freeze([0.24, 0.62, 0.28, 1]),
  creeperDark: Object.freeze([0.08, 0.16, 0.08, 1]),
  cowBrown: Object.freeze([0.38, 0.22, 0.14, 1]),
  cowDark: Object.freeze([0.12, 0.08, 0.06, 1]),
  cowHorn: Object.freeze([0.86, 0.8, 0.62, 1]),
  cowSpot: Object.freeze([0.88, 0.84, 0.74, 1]),
  cowUdder: Object.freeze([0.83, 0.48, 0.55, 1]),
  enderBody: Object.freeze([0.03, 0.025, 0.035, 1]),
  enderEye: Object.freeze([0.75, 0.16, 0.95, 1]),
  eye: Object.freeze([0.01, 0.01, 0.012, 1]),
  horseBrown: Object.freeze([0.48, 0.28, 0.13, 1]),
  horseDark: Object.freeze([0.18, 0.11, 0.07, 1]),
  hoof: Object.freeze([0.08, 0.06, 0.045, 1]),
  pig: Object.freeze([0.95, 0.54, 0.62, 1]),
  pigDark: Object.freeze([0.72, 0.32, 0.38, 1]),
  sheepFace: Object.freeze([0.18, 0.16, 0.15, 1]),
  sheepWool: Object.freeze([0.92, 0.9, 0.84, 1]),
  skeletonBow: Object.freeze([0.55, 0.32, 0.16, 1]),
  skeletonDark: Object.freeze([0.04, 0.035, 0.03, 1]),
  slime: Object.freeze([0.48, 0.82, 0.42, 0.85]),
  slimeCore: Object.freeze([0.22, 0.58, 0.22, 0.95]),
  spiderEye: Object.freeze([0.85, 0.05, 0.03, 1]),
  spiderFang: Object.freeze([0.76, 0.72, 0.62, 1]),
  witchHat: Object.freeze([0.12, 0.08, 0.16, 1]),
  witchNose: Object.freeze([0.24, 0.48, 0.28, 1]),
  witchRobe: Object.freeze([0.24, 0.16, 0.32, 1]),
  witchSkin: Object.freeze([0.38, 0.68, 0.42, 1]),
  zombieArm: Object.freeze([0.24, 0.56, 0.22, 1]),
  zombieBody: Object.freeze([0.16, 0.38, 0.58, 1]),
  zombieMouth: Object.freeze([0.05, 0.12, 0.08, 1]),
  zombieLeg: Object.freeze([0.18, 0.16, 0.42, 1]),
});

function modelPart(minX, minY, minZ, maxX, maxY, maxZ, color, options = null) {
  return Object.freeze(options
    ? { minX, minY, minZ, maxX, maxY, maxZ, color, ...options }
    : { minX, minY, minZ, maxX, maxY, maxZ, color });
}

function freezeModelParts(parts) {
  return Object.freeze(parts);
}

const ZOMBIE_MODEL_PARTS = freezeModelParts([
  modelPart(-0.24, 0.72, -0.14, 0.24, 1.38, 0.14, MOB_MODEL_COLORS.zombieBody, { name: "torso" }),
  modelPart(-0.2, 1.24, -0.16, 0.2, 1.38, 0.12, MOB_MODEL_COLORS.zombieArm, { name: "neck" }),
  modelPart(-0.26, 1.36, -0.26, 0.26, 1.8, 0.26, MOB_MODEL_COLORS.zombieArm, { name: "head" }),
  modelPart(-0.16, 1.58, -0.29, -0.06, 1.68, -0.25, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.06, 1.58, -0.29, 0.16, 1.68, -0.25, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.1, 1.46, -0.29, 0.1, 1.53, -0.25, MOB_MODEL_COLORS.zombieMouth, { name: "mouth" }),
  modelPart(-0.43, 0.78, -0.16, -0.25, 1.34, 0.08, MOB_MODEL_COLORS.zombieArm, { name: "left_upper_arm", walkPhase: Math.PI, walkScale: 0.45 }),
  modelPart(0.25, 0.78, -0.16, 0.43, 1.34, 0.08, MOB_MODEL_COLORS.zombieArm, { name: "right_upper_arm", walkPhase: 0, walkScale: 0.45 }),
  modelPart(-0.45, 0.9, -0.46, -0.27, 1.14, -0.12, MOB_MODEL_COLORS.zombieArm, { name: "left_reaching_arm", walkPhase: Math.PI, walkScale: 0.35 }),
  modelPart(0.27, 0.9, -0.46, 0.45, 1.14, -0.12, MOB_MODEL_COLORS.zombieArm, { name: "right_reaching_arm", walkPhase: 0, walkScale: 0.35 }),
  modelPart(-0.22, 0, -0.12, -0.03, 0.72, 0.12, MOB_MODEL_COLORS.zombieLeg, { name: "left_leg", walkPhase: 0 }),
  modelPart(0.03, 0, -0.12, 0.22, 0.72, 0.12, MOB_MODEL_COLORS.zombieLeg, { name: "right_leg", walkPhase: Math.PI }),
  modelPart(-0.21, 0, -0.2, -0.04, 0.16, 0.0, MOB_MODEL_COLORS.black, { name: "left_foot", walkPhase: 0 }),
  modelPart(0.04, 0, -0.2, 0.21, 0.16, 0.0, MOB_MODEL_COLORS.black, { name: "right_foot", walkPhase: Math.PI }),
]);

const SKELETON_MODEL_PARTS = freezeModelParts([
  modelPart(-0.18, 0.74, -0.08, 0.18, 1.36, 0.08, MOB_MODEL_COLORS.bone, { name: "spine" }),
  modelPart(-0.24, 1.36, -0.24, 0.24, 1.8, 0.24, MOB_MODEL_COLORS.bone, { name: "skull" }),
  modelPart(-0.16, 1.58, -0.27, -0.06, 1.68, -0.23, MOB_MODEL_COLORS.skeletonDark, { name: "left_eye" }),
  modelPart(0.06, 1.58, -0.27, 0.16, 1.68, -0.23, MOB_MODEL_COLORS.skeletonDark, { name: "right_eye" }),
  modelPart(-0.08, 1.46, -0.27, 0.08, 1.52, -0.23, MOB_MODEL_COLORS.skeletonDark, { name: "jaw" }),
  modelPart(-0.28, 1.18, -0.08, 0.28, 1.3, 0.08, MOB_MODEL_COLORS.bone, { name: "shoulders" }),
  modelPart(-0.22, 1.02, -0.09, 0.22, 1.1, 0.09, MOB_MODEL_COLORS.bone, { name: "upper_ribs" }),
  modelPart(-0.2, 0.88, -0.08, 0.2, 0.96, 0.08, MOB_MODEL_COLORS.bone, { name: "lower_ribs" }),
  modelPart(-0.34, 0.74, -0.08, -0.22, 1.34, 0.08, MOB_MODEL_COLORS.bone, { name: "left_arm", walkPhase: Math.PI, walkScale: 0.45 }),
  modelPart(0.22, 0.74, -0.08, 0.34, 1.34, 0.08, MOB_MODEL_COLORS.bone, { name: "right_arm", walkPhase: 0, walkScale: 0.45 }),
  modelPart(0.34, 0.86, -0.38, 0.43, 1.42, -0.28, MOB_MODEL_COLORS.skeletonBow, { name: "bow_grip" }),
  modelPart(0.29, 1.35, -0.42, 0.47, 1.48, -0.32, MOB_MODEL_COLORS.skeletonBow, { name: "bow_upper_curve" }),
  modelPart(0.29, 0.8, -0.42, 0.47, 0.93, -0.32, MOB_MODEL_COLORS.skeletonBow, { name: "bow_lower_curve" }),
  modelPart(0.37, 0.88, -0.46, 0.39, 1.42, -0.44, MOB_MODEL_COLORS.bone, { name: "bow_string" }),
  modelPart(-0.16, 0, -0.08, -0.03, 0.74, 0.08, MOB_MODEL_COLORS.bone, { name: "left_leg", walkPhase: 0 }),
  modelPart(0.03, 0, -0.08, 0.16, 0.74, 0.08, MOB_MODEL_COLORS.bone, { name: "right_leg", walkPhase: Math.PI }),
  modelPart(-0.15, 0, -0.16, -0.04, 0.12, 0.02, MOB_MODEL_COLORS.bone, { name: "left_foot", walkPhase: 0 }),
  modelPart(0.04, 0, -0.16, 0.15, 0.12, 0.02, MOB_MODEL_COLORS.bone, { name: "right_foot", walkPhase: Math.PI }),
]);

const SPIDER_MODEL_PARTS = freezeModelParts([
  modelPart(-0.32, 0.28, -0.62, 0.32, 0.66, -0.2, MOB_MODEL_COLORS.black, { name: "head" }),
  modelPart(-0.48, 0.22, -0.18, 0.48, 0.74, 0.42, MOB_MODEL_COLORS.black, { name: "thorax" }),
  modelPart(-0.52, 0.2, 0.18, 0.52, 0.7, 0.68, MOB_MODEL_COLORS.black, { name: "abdomen" }),
  modelPart(-0.22, 0.48, -0.66, -0.12, 0.58, -0.61, MOB_MODEL_COLORS.spiderEye, { name: "left_outer_eye" }),
  modelPart(-0.08, 0.5, -0.67, -0.01, 0.59, -0.62, MOB_MODEL_COLORS.spiderEye, { name: "left_inner_eye" }),
  modelPart(0.01, 0.5, -0.67, 0.08, 0.59, -0.62, MOB_MODEL_COLORS.spiderEye, { name: "right_inner_eye" }),
  modelPart(0.12, 0.48, -0.66, 0.22, 0.58, -0.61, MOB_MODEL_COLORS.spiderEye, { name: "right_outer_eye" }),
  modelPart(-0.1, 0.3, -0.68, -0.03, 0.46, -0.62, MOB_MODEL_COLORS.spiderFang, { name: "left_fang" }),
  modelPart(0.03, 0.3, -0.68, 0.1, 0.46, -0.62, MOB_MODEL_COLORS.spiderFang, { name: "right_fang" }),
  modelPart(-0.72, 0.2, -0.56, -0.3, 0.32, -0.46, MOB_MODEL_COLORS.black, { name: "left_front_leg_outer", walkPhase: 0, walkScale: 0.75 }),
  modelPart(-0.98, 0.06, -0.48, -0.68, 0.18, -0.38, MOB_MODEL_COLORS.black, { name: "left_front_leg_inner", walkPhase: 0, walkScale: 0.75 }),
  modelPart(0.3, 0.2, -0.56, 0.72, 0.32, -0.46, MOB_MODEL_COLORS.black, { name: "right_front_leg_outer", walkPhase: Math.PI, walkScale: 0.75 }),
  modelPart(0.68, 0.06, -0.48, 0.98, 0.18, -0.38, MOB_MODEL_COLORS.black, { name: "right_front_leg_inner", walkPhase: Math.PI, walkScale: 0.75 }),
  modelPart(-0.74, 0.18, -0.25, -0.34, 0.3, -0.15, MOB_MODEL_COLORS.black, { name: "left_mid_front_leg_outer", walkPhase: Math.PI * 0.5, walkScale: 0.75 }),
  modelPart(-1.02, 0.04, -0.18, -0.7, 0.16, -0.08, MOB_MODEL_COLORS.black, { name: "left_mid_front_leg_inner", walkPhase: Math.PI * 0.5, walkScale: 0.75 }),
  modelPart(0.34, 0.18, -0.25, 0.74, 0.3, -0.15, MOB_MODEL_COLORS.black, { name: "right_mid_front_leg_outer", walkPhase: Math.PI * 1.5, walkScale: 0.75 }),
  modelPart(0.7, 0.04, -0.18, 1.02, 0.16, -0.08, MOB_MODEL_COLORS.black, { name: "right_mid_front_leg_inner", walkPhase: Math.PI * 1.5, walkScale: 0.75 }),
  modelPart(-0.74, 0.18, 0.08, -0.34, 0.3, 0.18, MOB_MODEL_COLORS.black, { name: "left_mid_back_leg_outer", walkPhase: Math.PI * 1.5, walkScale: 0.75 }),
  modelPart(-1.02, 0.04, 0.16, -0.7, 0.16, 0.26, MOB_MODEL_COLORS.black, { name: "left_mid_back_leg_inner", walkPhase: Math.PI * 1.5, walkScale: 0.75 }),
  modelPart(0.34, 0.18, 0.08, 0.74, 0.3, 0.18, MOB_MODEL_COLORS.black, { name: "right_mid_back_leg_outer", walkPhase: Math.PI * 0.5, walkScale: 0.75 }),
  modelPart(0.7, 0.04, 0.16, 1.02, 0.16, 0.26, MOB_MODEL_COLORS.black, { name: "right_mid_back_leg_inner", walkPhase: Math.PI * 0.5, walkScale: 0.75 }),
  modelPart(-0.72, 0.2, 0.38, -0.3, 0.32, 0.48, MOB_MODEL_COLORS.black, { name: "left_back_leg_outer", walkPhase: Math.PI, walkScale: 0.75 }),
  modelPart(-0.98, 0.06, 0.48, -0.68, 0.18, 0.58, MOB_MODEL_COLORS.black, { name: "left_back_leg_inner", walkPhase: Math.PI, walkScale: 0.75 }),
  modelPart(0.3, 0.2, 0.38, 0.72, 0.32, 0.48, MOB_MODEL_COLORS.black, { name: "right_back_leg_outer", walkPhase: 0, walkScale: 0.75 }),
  modelPart(0.68, 0.06, 0.48, 0.98, 0.18, 0.58, MOB_MODEL_COLORS.black, { name: "right_back_leg_inner", walkPhase: 0, walkScale: 0.75 }),
]);

const CREEPER_MODEL_PARTS = freezeModelParts([
  modelPart(-0.28, 0.58, -0.22, 0.28, 1.42, 0.22, MOB_MODEL_COLORS.creeperBody, { name: "body" }),
  modelPart(-0.34, 1.34, -0.34, 0.34, 1.92, 0.34, MOB_MODEL_COLORS.creeperBody, { name: "head" }),
  modelPart(-0.2, 1.62, -0.37, -0.08, 1.76, -0.33, MOB_MODEL_COLORS.creeperDark, { name: "left_eye" }),
  modelPart(0.08, 1.62, -0.37, 0.2, 1.76, -0.33, MOB_MODEL_COLORS.creeperDark, { name: "right_eye" }),
  modelPart(-0.08, 1.44, -0.37, 0.08, 1.62, -0.33, MOB_MODEL_COLORS.creeperDark, { name: "mouth" }),
  modelPart(-0.24, 0, -0.32, -0.02, 0.62, -0.1, MOB_MODEL_COLORS.creeperBody, { name: "front_left_leg", walkPhase: 0, walkScale: 0.45 }),
  modelPart(0.02, 0, -0.32, 0.24, 0.62, -0.1, MOB_MODEL_COLORS.creeperBody, { name: "front_right_leg", walkPhase: Math.PI, walkScale: 0.45 }),
  modelPart(-0.24, 0, 0.1, -0.02, 0.62, 0.32, MOB_MODEL_COLORS.creeperBody, { name: "back_left_leg", walkPhase: Math.PI, walkScale: 0.45 }),
  modelPart(0.02, 0, 0.1, 0.24, 0.62, 0.32, MOB_MODEL_COLORS.creeperBody, { name: "back_right_leg", walkPhase: 0, walkScale: 0.45 }),
]);

const ENDERMAN_MODEL_PARTS = freezeModelParts([
  modelPart(-0.18, 1.18, -0.12, 0.18, 2.36, 0.12, MOB_MODEL_COLORS.enderBody, { name: "torso" }),
  modelPart(-0.28, 2.32, -0.28, 0.28, 2.82, 0.28, MOB_MODEL_COLORS.enderBody, { name: "head" }),
  modelPart(-0.18, 2.54, -0.31, -0.04, 2.64, -0.27, MOB_MODEL_COLORS.enderEye, { name: "left_eye" }),
  modelPart(0.04, 2.54, -0.31, 0.18, 2.64, -0.27, MOB_MODEL_COLORS.enderEye, { name: "right_eye" }),
  modelPart(-0.43, 0.58, -0.09, -0.25, 2.18, 0.09, MOB_MODEL_COLORS.enderBody, { name: "left_arm", walkPhase: Math.PI, walkScale: 0.35 }),
  modelPart(0.25, 0.58, -0.09, 0.43, 2.18, 0.09, MOB_MODEL_COLORS.enderBody, { name: "right_arm", walkPhase: 0, walkScale: 0.35 }),
  modelPart(-0.18, 0, -0.09, -0.04, 1.2, 0.09, MOB_MODEL_COLORS.enderBody, { name: "left_leg", walkPhase: 0, walkScale: 0.4 }),
  modelPart(0.04, 0, -0.09, 0.18, 1.2, 0.09, MOB_MODEL_COLORS.enderBody, { name: "right_leg", walkPhase: Math.PI, walkScale: 0.4 }),
]);

const SLIME_MODEL_PARTS = freezeModelParts([
  modelPart(-0.5, 0, -0.5, 0.5, 0.9, 0.5, MOB_MODEL_COLORS.slime, { name: "outer_cube", walkScale: 0.2 }),
  modelPart(-0.32, 0.18, -0.32, 0.32, 0.72, 0.32, MOB_MODEL_COLORS.slimeCore, { name: "core" }),
  modelPart(-0.24, 0.48, -0.52, -0.1, 0.62, -0.48, MOB_MODEL_COLORS.creeperDark, { name: "left_eye" }),
  modelPart(0.1, 0.48, -0.52, 0.24, 0.62, -0.48, MOB_MODEL_COLORS.creeperDark, { name: "right_eye" }),
  modelPart(-0.16, 0.3, -0.52, 0.16, 0.38, -0.48, MOB_MODEL_COLORS.creeperDark, { name: "mouth" }),
]);

const WITCH_MODEL_PARTS = freezeModelParts([
  modelPart(-0.26, 0.7, -0.18, 0.26, 1.42, 0.18, MOB_MODEL_COLORS.witchRobe, { name: "robe" }),
  modelPart(-0.24, 1.36, -0.24, 0.24, 1.78, 0.24, MOB_MODEL_COLORS.witchSkin, { name: "head" }),
  modelPart(-0.16, 1.56, -0.27, -0.06, 1.66, -0.23, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.06, 1.56, -0.27, 0.16, 1.66, -0.23, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.05, 1.42, -0.42, 0.05, 1.58, -0.24, MOB_MODEL_COLORS.witchNose, { name: "nose" }),
  modelPart(-0.4, 1.78, -0.4, 0.4, 1.92, 0.4, MOB_MODEL_COLORS.witchHat, { name: "hat_brim" }),
  modelPart(-0.26, 1.9, -0.26, 0.26, 2.24, 0.26, MOB_MODEL_COLORS.witchHat, { name: "hat_base" }),
  modelPart(-0.16, 2.2, -0.16, 0.16, 2.48, 0.16, MOB_MODEL_COLORS.witchHat, { name: "hat_tip" }),
  modelPart(-0.43, 0.78, -0.16, -0.25, 1.28, 0.08, MOB_MODEL_COLORS.witchSkin, { name: "left_arm", walkPhase: Math.PI, walkScale: 0.35 }),
  modelPart(0.25, 0.78, -0.16, 0.43, 1.28, 0.08, MOB_MODEL_COLORS.witchSkin, { name: "right_arm", walkPhase: 0, walkScale: 0.35 }),
  modelPart(-0.22, 0, -0.12, -0.03, 0.72, 0.12, MOB_MODEL_COLORS.witchRobe, { name: "left_leg", walkPhase: 0 }),
  modelPart(0.03, 0, -0.12, 0.22, 0.72, 0.12, MOB_MODEL_COLORS.witchRobe, { name: "right_leg", walkPhase: Math.PI }),
]);

const COW_MODEL_PARTS = freezeModelParts([
  modelPart(-0.38, 0.45, -0.48, 0.38, 1.05, 0.38, MOB_MODEL_COLORS.cowBrown, { name: "body" }),
  modelPart(-0.39, 0.72, -0.08, -0.37, 0.98, 0.22, MOB_MODEL_COLORS.cowSpot, { name: "left_spot" }),
  modelPart(0.37, 0.56, -0.34, 0.39, 0.84, -0.04, MOB_MODEL_COLORS.cowSpot, { name: "right_spot" }),
  modelPart(-0.18, 0.42, 0.04, 0.18, 0.55, 0.28, MOB_MODEL_COLORS.cowUdder, { name: "udder" }),
  modelPart(-0.25, 0.78, -0.78, 0.25, 1.24, -0.42, MOB_MODEL_COLORS.cowBrown, { name: "head" }),
  modelPart(-0.18, 0.88, -0.84, 0.18, 1.06, -0.74, MOB_MODEL_COLORS.cowSpot, { name: "muzzle" }),
  modelPart(-0.18, 1.02, -0.81, -0.08, 1.12, -0.79, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.08, 1.02, -0.81, 0.18, 1.12, -0.79, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.38, 0.98, -0.56, -0.25, 1.12, -0.42, MOB_MODEL_COLORS.cowBrown, { name: "left_ear" }),
  modelPart(0.25, 0.98, -0.56, 0.38, 1.12, -0.42, MOB_MODEL_COLORS.cowBrown, { name: "right_ear" }),
  modelPart(-0.37, 1.08, -0.66, -0.24, 1.2, -0.5, MOB_MODEL_COLORS.cowHorn),
  modelPart(0.24, 1.08, -0.66, 0.37, 1.2, -0.5, MOB_MODEL_COLORS.cowHorn),
  modelPart(-0.34, 0, -0.36, -0.16, 0.48, -0.18, MOB_MODEL_COLORS.cowDark, { name: "front_left_leg", walkPhase: 0 }),
  modelPart(0.16, 0, -0.36, 0.34, 0.48, -0.18, MOB_MODEL_COLORS.cowDark, { name: "front_right_leg", walkPhase: Math.PI }),
  modelPart(-0.34, 0, 0.18, -0.16, 0.48, 0.36, MOB_MODEL_COLORS.cowDark, { name: "back_left_leg", walkPhase: Math.PI }),
  modelPart(0.16, 0, 0.18, 0.34, 0.48, 0.36, MOB_MODEL_COLORS.cowDark, { name: "back_right_leg", walkPhase: 0 }),
  modelPart(-0.05, 0.68, 0.36, 0.05, 1.0, 0.47, MOB_MODEL_COLORS.cowDark, { name: "tail", walkPhase: Math.PI * 0.5, walkScale: 0.45 }),
]);

const PIG_MODEL_PARTS = freezeModelParts([
  modelPart(-0.38, 0.32, -0.44, 0.38, 0.76, 0.36, MOB_MODEL_COLORS.pig, { name: "body" }),
  modelPart(-0.28, 0.42, -0.74, 0.28, 0.82, -0.38, MOB_MODEL_COLORS.pig, { name: "head" }),
  modelPart(-0.14, 0.5, -0.82, 0.14, 0.66, -0.72, MOB_MODEL_COLORS.pigDark, { name: "snout" }),
  modelPart(-0.18, 0.66, -0.77, -0.1, 0.74, -0.75, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.1, 0.66, -0.77, 0.18, 0.74, -0.75, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.32, 0.7, -0.58, -0.22, 0.88, -0.42, MOB_MODEL_COLORS.pig, { name: "left_ear" }),
  modelPart(0.22, 0.7, -0.58, 0.32, 0.88, -0.42, MOB_MODEL_COLORS.pig, { name: "right_ear" }),
  modelPart(-0.31, 0, -0.32, -0.14, 0.34, -0.15, MOB_MODEL_COLORS.pig, { name: "front_left_leg", walkPhase: 0 }),
  modelPart(0.14, 0, -0.32, 0.31, 0.34, -0.15, MOB_MODEL_COLORS.pig, { name: "front_right_leg", walkPhase: Math.PI }),
  modelPart(-0.31, 0, 0.14, -0.14, 0.34, 0.31, MOB_MODEL_COLORS.pig, { name: "back_left_leg", walkPhase: Math.PI }),
  modelPart(0.14, 0, 0.14, 0.31, 0.34, 0.31, MOB_MODEL_COLORS.pig, { name: "back_right_leg", walkPhase: 0 }),
  modelPart(-0.04, 0.52, 0.36, 0.04, 0.64, 0.48, MOB_MODEL_COLORS.pigDark, { name: "tail", walkPhase: Math.PI * 0.5, walkScale: 0.5 }),
]);

const SHEEP_MODEL_PARTS = freezeModelParts([
  modelPart(-0.42, 0.36, -0.44, 0.42, 0.98, 0.38, MOB_MODEL_COLORS.sheepWool, { name: "body" }),
  modelPart(-0.45, 0.5, -0.34, 0.45, 0.9, 0.28, MOB_MODEL_COLORS.sheepWool, { name: "wool_fluff" }),
  modelPart(-0.28, 0.72, -0.76, 0.28, 1.1, -0.4, MOB_MODEL_COLORS.sheepFace, { name: "head" }),
  modelPart(-0.18, 0.92, -0.79, -0.08, 1.02, -0.77, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.08, 0.92, -0.79, 0.18, 1.02, -0.77, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.39, 0.84, -0.58, -0.28, 0.98, -0.42, MOB_MODEL_COLORS.sheepFace, { name: "left_ear" }),
  modelPart(0.28, 0.84, -0.58, 0.39, 0.98, -0.42, MOB_MODEL_COLORS.sheepFace, { name: "right_ear" }),
  modelPart(-0.32, 0, -0.3, -0.14, 0.38, -0.12, MOB_MODEL_COLORS.sheepFace, { name: "front_left_leg", walkPhase: 0 }),
  modelPart(0.14, 0, -0.3, 0.32, 0.38, -0.12, MOB_MODEL_COLORS.sheepFace, { name: "front_right_leg", walkPhase: Math.PI }),
  modelPart(-0.32, 0, 0.14, -0.14, 0.38, 0.32, MOB_MODEL_COLORS.sheepFace, { name: "back_left_leg", walkPhase: Math.PI }),
  modelPart(0.14, 0, 0.14, 0.32, 0.38, 0.32, MOB_MODEL_COLORS.sheepFace, { name: "back_right_leg", walkPhase: 0 }),
]);

const SHEARED_SHEEP_MODEL_PARTS = freezeModelParts([
  modelPart(-0.36, 0.36, -0.38, 0.36, 0.86, 0.32, MOB_MODEL_COLORS.sheepFace, { name: "body" }),
  modelPart(-0.28, 0.72, -0.76, 0.28, 1.1, -0.4, MOB_MODEL_COLORS.sheepFace, { name: "head" }),
  modelPart(-0.18, 0.92, -0.79, -0.08, 1.02, -0.77, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.08, 0.92, -0.79, 0.18, 1.02, -0.77, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.39, 0.84, -0.58, -0.28, 0.98, -0.42, MOB_MODEL_COLORS.sheepFace, { name: "left_ear" }),
  modelPart(0.28, 0.84, -0.58, 0.39, 0.98, -0.42, MOB_MODEL_COLORS.sheepFace, { name: "right_ear" }),
  modelPart(-0.32, 0, -0.3, -0.14, 0.38, -0.12, MOB_MODEL_COLORS.sheepFace, { name: "front_left_leg", walkPhase: 0 }),
  modelPart(0.14, 0, -0.3, 0.32, 0.38, -0.12, MOB_MODEL_COLORS.sheepFace, { name: "front_right_leg", walkPhase: Math.PI }),
  modelPart(-0.32, 0, 0.14, -0.14, 0.38, 0.32, MOB_MODEL_COLORS.sheepFace, { name: "back_left_leg", walkPhase: Math.PI }),
  modelPart(0.14, 0, 0.14, 0.32, 0.38, 0.32, MOB_MODEL_COLORS.sheepFace, { name: "back_right_leg", walkPhase: 0 }),
]);

const CHICKEN_MODEL_PARTS = freezeModelParts([
  modelPart(-0.18, 0.2, -0.2, 0.18, 0.52, 0.18, MOB_MODEL_COLORS.chickenBody, { name: "body" }),
  modelPart(-0.16, 0.48, -0.34, 0.16, 0.7, -0.12, MOB_MODEL_COLORS.chickenBody, { name: "head" }),
  modelPart(-0.1, 0.54, -0.44, 0.1, 0.62, -0.34, MOB_MODEL_COLORS.chickenBeak, { name: "beak" }),
  modelPart(-0.1, 0.66, -0.28, 0.1, 0.76, -0.18, MOB_MODEL_COLORS.chickenRed, { name: "comb" }),
  modelPart(-0.1, 0.48, -0.36, 0.1, 0.56, -0.31, MOB_MODEL_COLORS.chickenRed, { name: "wattle" }),
  modelPart(-0.11, 0.6, -0.36, -0.04, 0.67, -0.34, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.04, 0.6, -0.36, 0.11, 0.67, -0.34, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.28, 0.28, -0.05, -0.18, 0.5, 0.16, MOB_MODEL_COLORS.chickenBody, { name: "left_wing", walkPhase: 0, walkScale: 0.35 }),
  modelPart(0.18, 0.28, -0.05, 0.28, 0.5, 0.16, MOB_MODEL_COLORS.chickenBody, { name: "right_wing", walkPhase: Math.PI, walkScale: 0.35 }),
  modelPart(-0.1, 0, -0.02, -0.03, 0.22, 0.05, MOB_MODEL_COLORS.chickenLeg, { name: "left_leg", walkPhase: 0, walkScale: 0.7 }),
  modelPart(0.03, 0, -0.02, 0.1, 0.22, 0.05, MOB_MODEL_COLORS.chickenLeg, { name: "right_leg", walkPhase: Math.PI, walkScale: 0.7 }),
]);

const SHEARED_CHICKEN_MODEL_PARTS = freezeModelParts([
  modelPart(-0.15, 0.2, -0.17, 0.15, 0.48, 0.15, MOB_MODEL_COLORS.chickenSkin, { name: "body" }),
  modelPart(-0.14, 0.48, -0.33, 0.14, 0.68, -0.13, MOB_MODEL_COLORS.chickenSkin, { name: "head" }),
  modelPart(-0.1, 0.54, -0.44, 0.1, 0.62, -0.34, MOB_MODEL_COLORS.chickenBeak, { name: "beak" }),
  modelPart(-0.1, 0.66, -0.28, 0.1, 0.76, -0.18, MOB_MODEL_COLORS.chickenRed, { name: "comb" }),
  modelPart(-0.1, 0.48, -0.36, 0.1, 0.56, -0.31, MOB_MODEL_COLORS.chickenRed, { name: "wattle" }),
  modelPart(-0.11, 0.6, -0.36, -0.04, 0.67, -0.34, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.04, 0.6, -0.36, 0.11, 0.67, -0.34, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.1, 0, -0.02, -0.03, 0.22, 0.05, MOB_MODEL_COLORS.chickenLeg, { name: "left_leg", walkPhase: 0, walkScale: 0.7 }),
  modelPart(0.03, 0, -0.02, 0.1, 0.22, 0.05, MOB_MODEL_COLORS.chickenLeg, { name: "right_leg", walkPhase: Math.PI, walkScale: 0.7 }),
]);

const HORSE_MODEL_PARTS = freezeModelParts([
  modelPart(-0.44, 0.62, -0.62, 0.44, 1.18, 0.5, MOB_MODEL_COLORS.horseBrown, { name: "body" }),
  modelPart(-0.08, 0.88, -0.68, 0.08, 1.3, -0.54, MOB_MODEL_COLORS.horseDark, { name: "mane" }),
  modelPart(-0.22, 0.98, -0.9, 0.22, 1.45, -0.58, MOB_MODEL_COLORS.horseBrown, { name: "neck" }),
  modelPart(-0.2, 1.2, -1.05, 0.2, 1.58, -0.78, MOB_MODEL_COLORS.horseBrown, { name: "head" }),
  modelPart(-0.12, 1.36, -1.08, -0.04, 1.45, -1.06, MOB_MODEL_COLORS.eye, { name: "left_eye" }),
  modelPart(0.04, 1.36, -1.08, 0.12, 1.45, -1.06, MOB_MODEL_COLORS.eye, { name: "right_eye" }),
  modelPart(-0.2, 1.54, -0.96, -0.1, 1.74, -0.82, MOB_MODEL_COLORS.horseBrown, { name: "left_ear" }),
  modelPart(0.1, 1.54, -0.96, 0.2, 1.74, -0.82, MOB_MODEL_COLORS.horseBrown, { name: "right_ear" }),
  modelPart(-0.34, 0, -0.48, -0.17, 0.64, -0.28, MOB_MODEL_COLORS.horseDark, { name: "front_left_leg", walkPhase: 0 }),
  modelPart(0.17, 0, -0.48, 0.34, 0.64, -0.28, MOB_MODEL_COLORS.horseDark, { name: "front_right_leg", walkPhase: Math.PI }),
  modelPart(-0.34, 0, 0.2, -0.17, 0.64, 0.42, MOB_MODEL_COLORS.horseDark, { name: "back_left_leg", walkPhase: Math.PI }),
  modelPart(0.17, 0, 0.2, 0.34, 0.64, 0.42, MOB_MODEL_COLORS.horseDark, { name: "back_right_leg", walkPhase: 0 }),
  modelPart(-0.32, 0, -0.48, -0.19, 0.14, -0.28, MOB_MODEL_COLORS.hoof, { name: "front_left_hoof", walkPhase: 0 }),
  modelPart(0.19, 0, -0.48, 0.32, 0.14, -0.28, MOB_MODEL_COLORS.hoof, { name: "front_right_hoof", walkPhase: Math.PI }),
  modelPart(-0.32, 0, 0.2, -0.19, 0.14, 0.42, MOB_MODEL_COLORS.hoof, { name: "back_left_hoof", walkPhase: Math.PI }),
  modelPart(0.19, 0, 0.2, 0.32, 0.14, 0.42, MOB_MODEL_COLORS.hoof, { name: "back_right_hoof", walkPhase: 0 }),
  modelPart(-0.08, 0.7, 0.5, 0.08, 1.1, 0.68, MOB_MODEL_COLORS.horseDark, { name: "tail", walkPhase: Math.PI * 0.5, walkScale: 0.45 }),
]);

const PASSIVE_MOB_ARCHETYPES = Object.freeze({
  [PassiveMobType.COW]: Object.freeze({
    maxHealth: 10,
    aabb: { min: [-0.45, 0, -0.45], max: [0.45, 1.35, 0.45] },
    color: [0.43, 0.28, 0.2, 0.95],
    modelParts: COW_MODEL_PARTS,
    drops: [
      { itemId: ItemId.RAW_BEEF, count: 1 },
      { itemId: ItemId.LEATHER, count: 1 },
    ],
  }),
  [PassiveMobType.PIG]: Object.freeze({
    maxHealth: 10,
    aabb: { min: [-0.42, 0, -0.42], max: [0.42, 0.9, 0.42] },
    color: [0.95, 0.54, 0.62, 0.95],
    modelParts: PIG_MODEL_PARTS,
    drops: [{ itemId: ItemId.RAW_PORKCHOP, count: 1 }],
  }),
  [PassiveMobType.SHEEP]: Object.freeze({
    maxHealth: 8,
    aabb: { min: [-0.42, 0, -0.42], max: [0.42, 1.15, 0.42] },
    color: [0.92, 0.9, 0.84, 0.95],
    modelParts: SHEEP_MODEL_PARTS,
    drops: [{ itemId: ItemId.WHITE_WOOL, count: 1 }],
  }),
  [PassiveMobType.CHICKEN]: Object.freeze({
    maxHealth: 4,
    aabb: { min: [-0.25, 0, -0.25], max: [0.25, 0.7, 0.25] },
    color: [0.95, 0.93, 0.78, 0.95],
    modelParts: CHICKEN_MODEL_PARTS,
    drops: [
      { itemId: ItemId.RAW_CHICKEN, count: 1 },
      { itemId: ItemId.FEATHER, count: 1 },
    ],
  }),
  [PassiveMobType.HORSE]: Object.freeze({
    maxHealth: 20,
    aabb: { min: [-0.55, 0, -0.55], max: [0.55, 1.6, 0.55] },
    color: [0.48, 0.31, 0.17, 0.95],
    modelParts: HORSE_MODEL_PARTS,
    drops: [{ itemId: ItemId.LEATHER, count: 1 }],
  }),
});

const HOSTILE_MOB_ARCHETYPES = Object.freeze({
  [HostileMobType.CREEPER]: Object.freeze({
    maxHealth: 20,
    aabb: { min: [-0.32, 0, -0.32], max: [0.32, 1.92, 0.32] },
    color: [0.24, 0.62, 0.28, 0.95],
    modelParts: CREEPER_MODEL_PARTS,
    speed: 1.65,
    attackDamage: 6,
    attackRange: 1.3,
    ranged: false,
    spawnWeight: 3,
    drops: [{ itemId: ItemId.GUNPOWDER, count: 1 }],
  }),
  [HostileMobType.ENDERMAN]: Object.freeze({
    maxHealth: 40,
    aabb: { min: [-0.3, 0, -0.3], max: [0.3, 2.9, 0.3] },
    color: [0.03, 0.025, 0.035, 0.95],
    modelParts: ENDERMAN_MODEL_PARTS,
    speed: 2.3,
    attackDamage: 5,
    attackRange: 1.5,
    ranged: false,
    spawnWeight: 1,
    drops: [{ itemId: ItemId.ENDER_PEARL, count: 1 }],
  }),
  [HostileMobType.ZOMBIE]: Object.freeze({
    maxHealth: 20,
    aabb: { min: [-0.32, 0, -0.32], max: [0.32, 1.8, 0.32] },
    color: [0.24, 0.56, 0.22, 0.95],
    modelParts: ZOMBIE_MODEL_PARTS,
    speed: 1.75,
    attackDamage: 3,
    attackRange: 1.25,
    ranged: false,
    spawnWeight: 5,
    drops: [{ itemId: ItemId.ROTTEN_FLESH, count: 1 }],
  }),
  [HostileMobType.SKELETON]: Object.freeze({
    maxHealth: 20,
    aabb: { min: [-0.3, 0, -0.3], max: [0.3, 1.8, 0.3] },
    color: [0.82, 0.82, 0.76, 0.95],
    modelParts: SKELETON_MODEL_PARTS,
    speed: 1.55,
    attackDamage: 4,
    attackRange: 10,
    ranged: true,
    spawnWeight: 4,
    drops: [
      { itemId: ItemId.BONE, count: 1 },
      { itemId: ItemId.ARROW, count: 1 },
    ],
  }),
  [HostileMobType.SLIME]: Object.freeze({
    maxHealth: 16,
    aabb: { min: [-0.5, 0, -0.5], max: [0.5, 0.9, 0.5] },
    color: [0.48, 0.82, 0.42, 0.85],
    modelParts: SLIME_MODEL_PARTS,
    speed: 1.45,
    attackDamage: 2,
    attackRange: 1.25,
    ranged: false,
    spawnWeight: 1,
    drops: [{ itemId: ItemId.SLIMEBALL, count: 1 }],
  }),
  [HostileMobType.SPIDER]: Object.freeze({
    maxHealth: 16,
    aabb: { min: [-0.7, 0, -0.7], max: [0.7, 0.9, 0.7] },
    color: [0.18, 0.16, 0.18, 0.95],
    modelParts: SPIDER_MODEL_PARTS,
    speed: 2.05,
    attackDamage: 2,
    attackRange: 1.35,
    ranged: false,
    spawnWeight: 3,
    drops: [
      { itemId: ItemId.STRING, count: 1 },
      { itemId: ItemId.SPIDER_EYE, count: 1 },
    ],
  }),
  [HostileMobType.WITCH]: Object.freeze({
    maxHealth: 26,
    aabb: { min: [-0.3, 0, -0.3], max: [0.3, 1.95, 0.3] },
    color: [0.24, 0.16, 0.32, 0.95],
    modelParts: WITCH_MODEL_PARTS,
    speed: 1.45,
    attackDamage: 3,
    attackRange: 9,
    ranged: true,
    spawnWeight: 1,
    drops: [
      { itemId: ItemId.SUGAR, count: 1 },
      { itemId: ItemId.GLASS_BOTTLE, count: 1 },
    ],
  }),
});

function entityRenderLight(entity, context) {
  const world = context?.world;
  if (!world || typeof world.getEntityRenderLightContext !== "function") return null;

  const position = entity?.position || [0, 0, 0];
  const aabb = entity?.aabb || DEFAULT_AABB;
  const sampleX = Math.floor(Number(position[0]) || 0);
  const sampleY = Math.floor((Number(position[1]) || 0) + (Number(aabb.max?.[1]) || DEFAULT_AABB.max[1]) * 0.75);
  const sampleZ = Math.floor(Number(position[2]) || 0);
  return world.getEntityRenderLightContext(sampleX, sampleY, sampleZ);
}

function attachEntityRenderLight(renderState, entity, context) {
  const light = entityRenderLight(entity, context);
  if (!light) return renderState;

  renderState.lightBrightness = clampUnit(light.brightness);
  renderState.skyLight = Math.max(0, Math.min(15, Math.floor(Number(light.skyLight) || 0)));
  renderState.blockLight = Math.max(0, Math.min(15, Math.floor(Number(light.blockLight) || 0)));
  renderState.skyBrightness = clampUnit(light.skyBrightness);
  renderState.ambientBrightness = clampUnit(light.ambientBrightness);
  return renderState;
}

const ENTITY_DEFINITIONS = Object.freeze({
  [EntityType.ARROW]: Object.freeze({
	    create(context) {
	      return {
        id: context.id,
        type: EntityType.ARROW,
        position: normalizeVector3(context.position),
        velocity: normalizeVector3(context.velocity),
        aabb: ARROW_AABB,
        alive: true,
        data: {
          damage: Math.max(0, Number(context.damage) || 0),
          ageTicks: Math.max(0, context.ageTicks | 0),
          pickupDelayTicks: Math.max(0, context.pickupDelayTicks ?? ARROW_PICKUP_DELAY_TICKS),
          inGround: Boolean(context.inGround),
          ownerId: context.ownerId ?? null,
          pickupAllowed: context.pickupAllowed !== false,
        },
      };
    },
    tick(entity, context) {
      entity.data.ageTicks = (entity.data.ageTicks ?? 0) + 1;
      if (entity.data.ageTicks >= ARROW_DESPAWN_TICKS) {
        entity.alive = false;
        return true;
      }

      if (entity.data.inGround) {
        entity.data.pickupDelayTicks = Math.max(0, (entity.data.pickupDelayTicks ?? 0) - 1);
        tryPickupArrow(entity, context);
        return true;
      }

      tickArrowPhysics(entity, context);
      return true;
    },
    render(entity) {
      return {
        type: EntityType.ARROW,
        position: [...entity.position],
        aabb: entity.aabb,
        color: [0.9, 0.86, 0.72, 0.95],
      };
    },
    save(entity) {
      return {
        damage: Math.max(0, Number(entity.data.damage) || 0),
        ageTicks: entity.data.ageTicks ?? 0,
        pickupDelayTicks: entity.data.pickupDelayTicks ?? 0,
        inGround: Boolean(entity.data.inGround),
        ownerId: entity.data.ownerId ?? null,
        pickupAllowed: entity.data.pickupAllowed !== false,
      };
    },
    load(payload) {
      return {
        id: payload.id,
        type: EntityType.ARROW,
        position: normalizeVector3(payload.position),
        velocity: normalizeVector3(payload.velocity),
        aabb: normalizeAabb(payload.aabb || ARROW_AABB),
        alive: payload.alive !== false,
        data: {
          damage: Math.max(0, Number(payload.data?.damage) || 0),
          ageTicks: Math.max(0, payload.data?.ageTicks ?? 0),
          pickupDelayTicks: Math.max(0, payload.data?.pickupDelayTicks ?? 0),
          inGround: Boolean(payload.data?.inGround),
          ownerId: payload.data?.ownerId ?? null,
          pickupAllowed: payload.data?.pickupAllowed !== false,
        },
      };
    },
  }),
  [EntityType.ENDER_PEARL]: Object.freeze({
    create(context) {
      return {
        id: context.id,
        type: EntityType.ENDER_PEARL,
        position: normalizeVector3(context.position),
        velocity: normalizeVector3(context.velocity),
        aabb: ENDER_PEARL_AABB,
        alive: true,
        data: {
          ownerId: context.ownerId ?? "player",
          ageTicks: Math.max(0, context.ageTicks | 0),
          impacted: Boolean(context.impacted),
        },
      };
    },
    tick(entity, context) {
      entity.data.ageTicks = (entity.data.ageTicks ?? 0) + 1;
      if (entity.data.ageTicks >= ENDER_PEARL_DESPAWN_TICKS) {
        entity.alive = false;
        return true;
      }

      tickEnderPearlPhysics(entity, context);
      return true;
    },
    render(entity) {
      return {
        type: EntityType.ENDER_PEARL,
        position: [...entity.position],
        aabb: entity.aabb,
        color: [0.08, 0.82, 0.72, 0.95],
      };
    },
    save(entity) {
      return {
        ownerId: entity.data.ownerId ?? "player",
        ageTicks: entity.data.ageTicks ?? 0,
        impacted: Boolean(entity.data.impacted),
      };
    },
    load(payload) {
      return {
        id: payload.id,
        type: EntityType.ENDER_PEARL,
        position: normalizeVector3(payload.position),
        velocity: normalizeVector3(payload.velocity),
        aabb: normalizeAabb(payload.aabb || ENDER_PEARL_AABB),
        alive: payload.alive !== false,
        data: {
          ownerId: payload.data?.ownerId ?? "player",
          ageTicks: Math.max(0, payload.data?.ageTicks ?? 0),
          impacted: Boolean(payload.data?.impacted),
        },
      };
    },
  }),
  [EntityType.FISHING_BOBBER]: Object.freeze({
    create(context) {
      return {
        id: context.id,
        type: EntityType.FISHING_BOBBER,
        position: normalizeVector3(context.position),
        velocity: normalizeVector3(context.velocity),
        aabb: FISHING_BOBBER_AABB,
        alive: true,
        data: {
          ownerId: context.ownerId ?? null,
          ageTicks: Math.max(0, context.ageTicks | 0),
          lure: Math.max(0, Math.floor(Number(context.lure) || 0)),
          luck: Math.max(0, Math.floor(Number(context.luck) || 0)),
          inWater: Boolean(context.inWater),
          waitTicks: normalizeFishingWaitTicks(context.waitTicks),
          catchTicks: Math.max(0, context.catchTicks ?? 0),
          catchReady: Boolean(context.catchReady),
        },
      };
    },
    tick(entity, context) {
      entity.data.ageTicks = (entity.data.ageTicks ?? 0) + 1;
      if (entity.data.ageTicks >= FISHING_BOBBER_DESPAWN_TICKS) {
        entity.alive = false;
        return true;
      }

      tickFishingBobber(entity, context);
      return true;
    },
    render(entity) {
      return {
        type: EntityType.FISHING_BOBBER,
        position: [...entity.position],
        aabb: entity.aabb,
        color: entity.data.catchReady
          ? [1, 0.86, 0.34, 0.95]
          : [0.86, 0.92, 0.98, 0.95],
      };
    },
    save(entity) {
      return {
        ownerId: entity.data.ownerId ?? null,
        ageTicks: entity.data.ageTicks ?? 0,
        lure: Math.max(0, Math.floor(Number(entity.data.lure) || 0)),
        luck: Math.max(0, Math.floor(Number(entity.data.luck) || 0)),
        inWater: Boolean(entity.data.inWater),
        waitTicks: normalizeFishingWaitTicks(entity.data.waitTicks),
        catchTicks: Math.max(0, entity.data.catchTicks ?? 0),
        catchReady: Boolean(entity.data.catchReady),
      };
    },
    load(payload) {
      return {
        id: payload.id,
        type: EntityType.FISHING_BOBBER,
        position: normalizeVector3(payload.position),
        velocity: normalizeVector3(payload.velocity),
        aabb: normalizeAabb(payload.aabb || FISHING_BOBBER_AABB),
        alive: payload.alive !== false,
        data: {
          ownerId: payload.data?.ownerId ?? null,
          ageTicks: Math.max(0, payload.data?.ageTicks ?? 0),
          lure: Math.max(0, Math.floor(Number(payload.data?.lure) || 0)),
          luck: Math.max(0, Math.floor(Number(payload.data?.luck) || 0)),
          inWater: Boolean(payload.data?.inWater),
          waitTicks: normalizeFishingWaitTicks(payload.data?.waitTicks),
          catchTicks: Math.max(0, payload.data?.catchTicks ?? 0),
          catchReady: Boolean(payload.data?.catchReady),
        },
      };
    },
  }),
  [EntityType.HOSTILE_MOB]: Object.freeze({
    create(context) {
      const mobType = normalizeHostileMobType(context.mobType);
      const archetype = getHostileMobArchetype(mobType);
      return {
        id: context.id,
        type: EntityType.HOSTILE_MOB,
        position: normalizeVector3(context.position),
        velocity: normalizeVector3(context.velocity),
        aabb: normalizeAabb(context.aabb || archetype.aabb),
        alive: true,
        data: {
          mobType,
          ticks: 0,
          maxHealth: normalizePositiveNumber(context.maxHealth, archetype.maxHealth),
          health: normalizePositiveNumber(context.health, archetype.maxHealth),
          hurtTime: 0,
          deathTicks: 0,
          dropsEmitted: false,
          attackCooldownTicks: Math.max(0, context.attackCooldownTicks ?? 0),
          sunlightBurnCooldownTicks: Math.max(0, context.sunlightBurnCooldownTicks ?? 0),
          burningFromSunlight: false,
          creeperFuseTicks: Math.max(0, Math.floor(Number(context.creeperFuseTicks) || 0)),
          creeperIgnited: Boolean(context.creeperIgnited),
          charged: Boolean(context.charged),
          endermanAngry: Boolean(context.endermanAngry),
          endermanAngryTicks: Math.max(0, Math.floor(Number(context.endermanAngryTicks) || 0)),
          endermanTeleportCooldownTicks: Math.max(0, Math.floor(Number(context.endermanTeleportCooldownTicks) || 0)),
          endermanWetDamageCooldownTicks: Math.max(0, Math.floor(Number(context.endermanWetDamageCooldownTicks) || 0)),
          endermanLastTeleportTick: Math.max(0, Math.floor(Number(context.endermanLastTeleportTick) || 0)),
          yaw: normalizeFiniteNumber(context.yaw),
          walkDistance: normalizeWalkDistance(context.walkDistance),
          navigationTarget: normalizeNavigationTarget(context.navigationTarget),
          path: normalizeNavigationPath(context.path),
          pathIndex: Math.max(0, context.pathIndex ?? 0),
          pathTargetKey: typeof context.pathTargetKey === "string" ? context.pathTargetKey : null,
          pathExpiresTick: Math.max(0, context.pathExpiresTick ?? 0),
        },
      };
    },
    tick(entity, context) {
      tickHostileMob(entity, context);
      return true;
    },
    render(entity, context) {
      const archetype = getHostileMobArchetype(entity.data.mobType);
      const hurt = (entity.data.hurtTime ?? 0) > 0;
      const creeperFuseTicks = entity.data.mobType === HostileMobType.CREEPER
        ? Math.max(0, entity.data.creeperFuseTicks ?? 0)
        : 0;
      const creeperFlashing = creeperFuseTicks > 0 && Math.floor(creeperFuseTicks / 3) % 2 === 0;
      const tint = hurt ? HURT_MODEL_TINT : (creeperFlashing ? CREEPER_FLASH_TINT : null);
      return attachEntityRenderLight({
        type: EntityType.HOSTILE_MOB,
        mobType: entity.data.mobType,
        position: [...entity.position],
        aabb: entity.aabb,
        color: tint ?? archetype.color,
        modelParts: archetype.modelParts,
        modelTint: tint,
        yaw: modelYawForEntity(entity),
        walkPhase: modelWalkPhaseForEntity(entity),
        walkAmount: modelWalkAmountForEntity(entity),
        angry: entity.data.mobType === HostileMobType.ENDERMAN
          ? Boolean(entity.data.endermanAngry)
          : false,
        fuseProgress: entity.data.mobType === HostileMobType.CREEPER
          ? Math.min(1, creeperFuseTicks / CREEPER_FUSE_TICKS)
          : 0,
      }, entity, context);
    },
    save(entity) {
      return {
        mobType: normalizeHostileMobType(entity.data.mobType),
        ticks: entity.data.ticks ?? 0,
        maxHealth: normalizePositiveNumber(entity.data.maxHealth, getHostileMobArchetype(entity.data.mobType).maxHealth),
        health: Math.max(0, Number(entity.data.health) || 0),
        hurtTime: Math.max(0, entity.data.hurtTime ?? 0),
        deathTicks: Math.max(0, entity.data.deathTicks ?? 0),
        dropsEmitted: Boolean(entity.data.dropsEmitted),
        attackCooldownTicks: Math.max(0, entity.data.attackCooldownTicks ?? 0),
        sunlightBurnCooldownTicks: Math.max(0, entity.data.sunlightBurnCooldownTicks ?? 0),
        burningFromSunlight: Boolean(entity.data.burningFromSunlight),
        creeperFuseTicks: Math.max(0, Math.floor(Number(entity.data.creeperFuseTicks) || 0)),
        creeperIgnited: Boolean(entity.data.creeperIgnited),
        charged: Boolean(entity.data.charged),
        endermanAngry: Boolean(entity.data.endermanAngry),
        endermanAngryTicks: Math.max(0, Math.floor(Number(entity.data.endermanAngryTicks) || 0)),
        endermanTeleportCooldownTicks: Math.max(0, Math.floor(Number(entity.data.endermanTeleportCooldownTicks) || 0)),
        endermanWetDamageCooldownTicks: Math.max(0, Math.floor(Number(entity.data.endermanWetDamageCooldownTicks) || 0)),
        endermanLastTeleportTick: Math.max(0, Math.floor(Number(entity.data.endermanLastTeleportTick) || 0)),
        yaw: normalizeFiniteNumber(entity.data.yaw),
        walkDistance: normalizeWalkDistance(entity.data.walkDistance),
        navigationTarget: normalizeNavigationTarget(entity.data.navigationTarget),
        path: normalizeNavigationPath(entity.data.path),
        pathIndex: Math.max(0, entity.data.pathIndex ?? 0),
        pathTargetKey: typeof entity.data.pathTargetKey === "string" ? entity.data.pathTargetKey : null,
        pathExpiresTick: Math.max(0, entity.data.pathExpiresTick ?? 0),
      };
    },
    load(payload) {
      const mobType = normalizeHostileMobType(payload.data?.mobType);
      const archetype = getHostileMobArchetype(mobType);
      return {
        id: payload.id,
        type: EntityType.HOSTILE_MOB,
        position: normalizeVector3(payload.position),
        velocity: normalizeVector3(payload.velocity),
        aabb: normalizeAabb(payload.aabb || archetype.aabb),
        alive: payload.alive !== false,
        data: {
          mobType,
          ticks: payload.data?.ticks ?? 0,
          maxHealth: normalizePositiveNumber(payload.data?.maxHealth, archetype.maxHealth),
          health: Math.max(0, Number(payload.data?.health ?? archetype.maxHealth) || 0),
          hurtTime: Math.max(0, payload.data?.hurtTime ?? 0),
          deathTicks: Math.max(0, payload.data?.deathTicks ?? 0),
          dropsEmitted: Boolean(payload.data?.dropsEmitted),
          attackCooldownTicks: Math.max(0, payload.data?.attackCooldownTicks ?? 0),
          sunlightBurnCooldownTicks: Math.max(0, payload.data?.sunlightBurnCooldownTicks ?? 0),
          burningFromSunlight: Boolean(payload.data?.burningFromSunlight),
          creeperFuseTicks: Math.max(0, Math.floor(Number(payload.data?.creeperFuseTicks) || 0)),
          creeperIgnited: Boolean(payload.data?.creeperIgnited),
          charged: Boolean(payload.data?.charged),
          endermanAngry: Boolean(payload.data?.endermanAngry),
          endermanAngryTicks: Math.max(0, Math.floor(Number(payload.data?.endermanAngryTicks) || 0)),
          endermanTeleportCooldownTicks: Math.max(0, Math.floor(Number(payload.data?.endermanTeleportCooldownTicks) || 0)),
          endermanWetDamageCooldownTicks: Math.max(0, Math.floor(Number(payload.data?.endermanWetDamageCooldownTicks) || 0)),
          endermanLastTeleportTick: Math.max(0, Math.floor(Number(payload.data?.endermanLastTeleportTick) || 0)),
          yaw: normalizeFiniteNumber(payload.data?.yaw),
          walkDistance: normalizeWalkDistance(payload.data?.walkDistance),
          navigationTarget: normalizeNavigationTarget(payload.data?.navigationTarget),
          path: normalizeNavigationPath(payload.data?.path),
          pathIndex: Math.max(0, payload.data?.pathIndex ?? 0),
          pathTargetKey: typeof payload.data?.pathTargetKey === "string" ? payload.data.pathTargetKey : null,
          pathExpiresTick: Math.max(0, payload.data?.pathExpiresTick ?? 0),
        },
      };
    },
  }),
  [EntityType.ITEM]: Object.freeze({
    create(context) {
      return {
        id: context.id,
        type: EntityType.ITEM,
        position: normalizeVector3(context.position),
        velocity: normalizeVector3(context.velocity),
        aabb: ITEM_AABB,
        alive: true,
        data: {
          stack: normalizeItemStack(context.stack),
          ageTicks: Math.max(0, context.ageTicks | 0),
          spawnTick: normalizeItemSpawnTick(context.spawnTick),
          pickupDelayTicks: Math.max(0, context.pickupDelayTicks ?? ITEM_PICKUP_DELAY_TICKS),
        },
      };
    },
    tick(entity, context) {
      const stack = normalizeItemStack(entity.data.stack);
      if (!stack) {
        entity.alive = false;
        return true;
      }

      entity.data.stack = stack;
      entity.data.ageTicks = (entity.data.ageTicks ?? 0) + 1;
      entity.data.pickupDelayTicks = Math.max(0, (entity.data.pickupDelayTicks ?? 0) - 1);
      if (isDroppedItemGarbageCollectible(entity, context?.world?.simulationTick)) {
        entity.alive = false;
        return true;
      }

      tickItemPhysics(entity, context);
      mergeNearbyItems(entity, context);
      tryPickupItem(entity, context);
      return true;
    },
    render(entity, context) {
      const stack = normalizeItemStack(entity.data.stack);
      if (!stack) return null;
      return attachEntityRenderLight({
        type: EntityType.ITEM,
        position: [...entity.position],
        aabb: entity.aabb,
        itemIcon: true,
        itemStack: serializeItemStack(stack),
        itemTextureId: getItemTextureId(stack.itemId),
        ageTicks: entity.data.ageTicks ?? 0,
        color: colorToRgba(getItemSwatch(stack.itemId, stack.metadata), 0.9),
      }, entity, context);
    },
    save(entity) {
      return {
        stack: serializeItemStack(entity.data.stack),
        ageTicks: entity.data.ageTicks ?? 0,
        spawnTick: normalizeItemSpawnTick(entity.data.spawnTick, null),
        pickupDelayTicks: entity.data.pickupDelayTicks ?? 0,
      };
    },
    load(payload) {
      return {
        id: payload.id,
        type: EntityType.ITEM,
        position: normalizeVector3(payload.position),
        velocity: normalizeVector3(payload.velocity),
        aabb: normalizeAabb(payload.aabb || ITEM_AABB),
        alive: payload.alive !== false,
        data: {
          stack: normalizeItemStack(payload.data?.stack),
          ageTicks: Math.max(0, payload.data?.ageTicks ?? 0),
          spawnTick: normalizeItemSpawnTick(payload.data?.spawnTick, null),
          pickupDelayTicks: Math.max(0, payload.data?.pickupDelayTicks ?? 0),
        },
      };
    },
  }),
  [EntityType.PASSIVE_MOB]: Object.freeze({
    create(context) {
      const mobType = normalizePassiveMobType(context.mobType);
      const archetype = getPassiveMobArchetype(mobType);
      return {
        id: context.id,
        type: EntityType.PASSIVE_MOB,
        position: normalizeVector3(context.position),
        velocity: normalizeVector3(context.velocity),
        aabb: normalizeAabb(context.aabb || archetype.aabb),
        alive: true,
        data: {
          mobType,
          ticks: 0,
          maxHealth: normalizePositiveNumber(context.maxHealth, archetype.maxHealth),
          health: normalizePositiveNumber(context.health, archetype.maxHealth),
          hurtTime: 0,
          deathTicks: 0,
          dropsEmitted: false,
          eggLayTicks: mobType === PassiveMobType.CHICKEN
            ? normalizeChickenEggLayTicks(context.eggLayTicks, null)
            : null,
          sheared: isShearablePassiveMobType(mobType)
            ? Boolean(context.sheared)
            : false,
          woolRegrowTicks: mobType === PassiveMobType.SHEEP && context.sheared
            ? normalizeSheepWoolRegrowTicks(context.woolRegrowTicks, null)
            : null,
          featherRegrowTicks: mobType === PassiveMobType.CHICKEN && context.sheared
            ? normalizeChickenFeatherRegrowTicks(context.featherRegrowTicks, null)
            : null,
          wanderTicks: Math.max(0, context.wanderTicks | 0),
          wanderAngle: normalizeFiniteNumber(context.wanderAngle),
          yaw: normalizeFiniteNumber(context.yaw),
          walkDistance: normalizeWalkDistance(context.walkDistance),
          navigationTarget: normalizeNavigationTarget(context.navigationTarget),
          path: normalizeNavigationPath(context.path),
          pathIndex: Math.max(0, context.pathIndex ?? 0),
          pathTargetKey: typeof context.pathTargetKey === "string" ? context.pathTargetKey : null,
          pathExpiresTick: Math.max(0, context.pathExpiresTick ?? 0),
        },
      };
    },
    tick(entity, context) {
      tickPassiveMob(entity, context);
      return true;
    },
    render(entity, context) {
      const archetype = getPassiveMobArchetype(entity.data.mobType);
      const hurt = (entity.data.hurtTime ?? 0) > 0;
      const sheared = isShearablePassiveMobType(entity.data.mobType) && Boolean(entity.data.sheared);
      return attachEntityRenderLight({
        type: EntityType.PASSIVE_MOB,
        mobType: entity.data.mobType,
        sheared,
        position: [...entity.position],
        aabb: entity.aabb,
        color: hurt ? HURT_MODEL_TINT : archetype.color,
        modelParts: getPassiveMobModelParts(entity.data.mobType, sheared),
        modelTint: hurt ? HURT_MODEL_TINT : null,
        yaw: modelYawForEntity(entity),
        walkPhase: modelWalkPhaseForEntity(entity),
        walkAmount: modelWalkAmountForEntity(entity),
      }, entity, context);
    },
    save(entity) {
      return {
        mobType: normalizePassiveMobType(entity.data.mobType),
        ticks: entity.data.ticks ?? 0,
        maxHealth: normalizePositiveNumber(entity.data.maxHealth, getPassiveMobArchetype(entity.data.mobType).maxHealth),
        health: Math.max(0, Number(entity.data.health) || 0),
        hurtTime: Math.max(0, entity.data.hurtTime ?? 0),
        deathTicks: Math.max(0, entity.data.deathTicks ?? 0),
        dropsEmitted: Boolean(entity.data.dropsEmitted),
        eggLayTicks: entity.data.mobType === PassiveMobType.CHICKEN
          ? normalizeChickenEggLayTicks(entity.data.eggLayTicks, null)
          : null,
        sheared: isShearablePassiveMobType(entity.data.mobType)
          ? Boolean(entity.data.sheared)
          : false,
        woolRegrowTicks: entity.data.mobType === PassiveMobType.SHEEP && entity.data.sheared
          ? normalizeSheepWoolRegrowTicks(entity.data.woolRegrowTicks, null)
          : null,
        featherRegrowTicks: entity.data.mobType === PassiveMobType.CHICKEN && entity.data.sheared
          ? normalizeChickenFeatherRegrowTicks(entity.data.featherRegrowTicks, null)
          : null,
        wanderTicks: Math.max(0, entity.data.wanderTicks ?? 0),
        wanderAngle: normalizeFiniteNumber(entity.data.wanderAngle),
        yaw: normalizeFiniteNumber(entity.data.yaw),
        walkDistance: normalizeWalkDistance(entity.data.walkDistance),
        navigationTarget: normalizeNavigationTarget(entity.data.navigationTarget),
        path: normalizeNavigationPath(entity.data.path),
        pathIndex: Math.max(0, entity.data.pathIndex ?? 0),
        pathTargetKey: typeof entity.data.pathTargetKey === "string" ? entity.data.pathTargetKey : null,
        pathExpiresTick: Math.max(0, entity.data.pathExpiresTick ?? 0),
      };
    },
    load(payload) {
      const mobType = normalizePassiveMobType(payload.data?.mobType);
      const archetype = getPassiveMobArchetype(mobType);
      return {
        id: payload.id,
        type: EntityType.PASSIVE_MOB,
        position: normalizeVector3(payload.position),
        velocity: normalizeVector3(payload.velocity),
        aabb: normalizeAabb(payload.aabb || archetype.aabb),
        alive: payload.alive !== false,
        data: {
          mobType,
          ticks: payload.data?.ticks ?? 0,
          maxHealth: normalizePositiveNumber(payload.data?.maxHealth, archetype.maxHealth),
          health: Math.max(0, Number(payload.data?.health ?? archetype.maxHealth) || 0),
          hurtTime: Math.max(0, payload.data?.hurtTime ?? 0),
          deathTicks: Math.max(0, payload.data?.deathTicks ?? 0),
          dropsEmitted: Boolean(payload.data?.dropsEmitted),
          eggLayTicks: mobType === PassiveMobType.CHICKEN
            ? normalizeChickenEggLayTicks(payload.data?.eggLayTicks, null)
            : null,
          sheared: isShearablePassiveMobType(mobType)
            ? Boolean(payload.data?.sheared)
            : false,
          woolRegrowTicks: mobType === PassiveMobType.SHEEP && payload.data?.sheared
            ? normalizeSheepWoolRegrowTicks(payload.data?.woolRegrowTicks, null)
            : null,
          featherRegrowTicks: mobType === PassiveMobType.CHICKEN && payload.data?.sheared
            ? normalizeChickenFeatherRegrowTicks(payload.data?.featherRegrowTicks, null)
            : null,
          wanderTicks: Math.max(0, payload.data?.wanderTicks ?? 0),
          wanderAngle: normalizeFiniteNumber(payload.data?.wanderAngle),
          yaw: normalizeFiniteNumber(payload.data?.yaw),
          walkDistance: normalizeWalkDistance(payload.data?.walkDistance),
          navigationTarget: normalizeNavigationTarget(payload.data?.navigationTarget),
          path: normalizeNavigationPath(payload.data?.path),
          pathIndex: Math.max(0, payload.data?.pathIndex ?? 0),
          pathTargetKey: typeof payload.data?.pathTargetKey === "string" ? payload.data.pathTargetKey : null,
          pathExpiresTick: Math.max(0, payload.data?.pathExpiresTick ?? 0),
        },
      };
    },
  }),
  [EntityType.TEST]: Object.freeze({
    create(context) {
      return {
        id: context.id,
        type: EntityType.TEST,
        position: normalizeVector3(context.position),
        velocity: normalizeVector3(context.velocity),
        aabb: normalizeAabb(context.aabb),
        alive: true,
        data: {
          ticks: 0,
          maxHealth: normalizePositiveNumber(context.maxHealth, DEFAULT_LIVING_HEALTH),
          health: normalizePositiveNumber(context.health, DEFAULT_LIVING_HEALTH),
          hurtTime: 0,
          deathTicks: 0,
        },
      };
    },
    tick(entity, context) {
      entity.position[0] += entity.velocity[0] * context.dt;
      entity.position[1] += entity.velocity[1] * context.dt;
      entity.position[2] += entity.velocity[2] * context.dt;
      entity.velocity[0] *= LIVING_DRAG;
      entity.velocity[1] *= LIVING_DRAG;
      entity.velocity[2] *= LIVING_DRAG;
      entity.data.ticks = (entity.data.ticks ?? 0) + 1;
      entity.data.hurtTime = Math.max(0, (entity.data.hurtTime ?? 0) - 1);
      return true;
    },
    render(entity) {
      return {
        type: EntityType.TEST,
        position: [...entity.position],
        aabb: entity.aabb,
        color: (entity.data.hurtTime ?? 0) > 0
          ? [1, 0.15, 0.1, 0.95]
          : [0.15, 0.85, 1, 0.9],
      };
    },
    save(entity) {
      return {
        ticks: entity.data.ticks ?? 0,
        maxHealth: normalizePositiveNumber(entity.data.maxHealth, DEFAULT_LIVING_HEALTH),
        health: Math.max(0, Number(entity.data.health) || 0),
        hurtTime: Math.max(0, entity.data.hurtTime ?? 0),
        deathTicks: Math.max(0, entity.data.deathTicks ?? 0),
      };
    },
    load(payload) {
      return {
        id: payload.id,
        type: EntityType.TEST,
        position: normalizeVector3(payload.position),
        velocity: normalizeVector3(payload.velocity),
        aabb: normalizeAabb(payload.aabb),
        alive: payload.alive !== false,
        data: {
          ticks: payload.data?.ticks ?? 0,
          maxHealth: normalizePositiveNumber(payload.data?.maxHealth, DEFAULT_LIVING_HEALTH),
          health: Math.max(0, Number(payload.data?.health ?? DEFAULT_LIVING_HEALTH) || 0),
          hurtTime: Math.max(0, payload.data?.hurtTime ?? 0),
          deathTicks: Math.max(0, payload.data?.deathTicks ?? 0),
        },
      };
    },
  }),
});

export function createItemEntityContext(stack, {
  position = [0, 0, 0],
  velocity = [0, 0, 0],
  pickupDelayTicks = ITEM_PICKUP_DELAY_TICKS,
  spawnTick = null,
} = {}) {
  return {
    stack: normalizeItemStack(stack),
    position,
    velocity,
    pickupDelayTicks,
    spawnTick,
  };
}

function normalizeItemSpawnTick(value, fallback = 0) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

export function getDroppedItemGcAgeTicks(entity, simulationTick = null) {
  if (entity?.type !== EntityType.ITEM) return 0;
  const ageTicks = Math.max(0, Math.floor(Number(entity.data?.ageTicks) || 0));
  const spawnTick = normalizeItemSpawnTick(entity.data?.spawnTick, null);
  if (spawnTick == null || !Number.isFinite(simulationTick)) return ageTicks;
  return Math.max(ageTicks, Math.floor(simulationTick) - spawnTick);
}

export function isDroppedItemGarbageCollectible(entity, simulationTick = null) {
  return getDroppedItemGcAgeTicks(entity, simulationTick) >= DROPPED_ITEM_GC_WAIT_TICKS;
}

export function isKnownEntityType(type) {
  return Object.hasOwn(ENTITY_DEFINITIONS, type);
}

export function createEntity(type, context) {
  return getEntityDefinition(type).create(context);
}

export function loadEntity(payload) {
  const entity = getEntityDefinition(payload.type).load(payload);
  entity.id = payload.id;
  entity.type = payload.type;
  entity.position = normalizeVector3(entity.position);
  entity.velocity = normalizeVector3(entity.velocity);
  entity.aabb = normalizeAabb(entity.aabb);
  entity.alive = entity.alive !== false;
  entity.data = entity.data || {};
  return entity;
}

export function saveEntity(entity) {
  return {
    id: entity.id,
    type: entity.type,
    position: normalizeVector3(entity.position),
    velocity: normalizeVector3(entity.velocity),
    aabb: normalizeAabb(entity.aabb),
    alive: entity.alive !== false,
    data: getEntityDefinition(entity.type).save(entity),
  };
}

export function tickEntity(entity, context) {
  return getEntityDefinition(entity.type).tick(entity, context);
}

export function renderEntity(entity, context) {
  return getEntityDefinition(entity.type).render(entity, context);
}

export function isLivingEntity(entity) {
  return Boolean(
    entity &&
    entity.alive !== false &&
    Number.isFinite(entity.data?.health) &&
    Number.isFinite(entity.data?.maxHealth),
  );
}

export function isPassiveMobType(mobType) {
  return Object.hasOwn(PASSIVE_MOB_ARCHETYPES, mobType);
}

export function isShearablePassiveMobType(mobType) {
  return mobType === PassiveMobType.SHEEP || mobType === PassiveMobType.CHICKEN;
}

export function isHostileMobType(mobType) {
  return Object.hasOwn(HOSTILE_MOB_ARCHETYPES, mobType);
}

export function getHostileMobTypes() {
  return Object.values(HostileMobType).filter(isHostileMobType);
}

export function getHostileMobSpawnHeight(mobType) {
  return Math.ceil(getHostileMobArchetype(mobType).aabb.max[1]);
}

export function getHostileMobSpawnWeight(mobType) {
  return Math.max(0, Number(getHostileMobArchetype(mobType).spawnWeight) || 0);
}

export function getPassiveMobTypesForBiomeSpawns(spawns = []) {
  return [...new Set((Array.isArray(spawns) ? spawns : []).filter(isPassiveMobType))];
}

export function getEntityDrops(entity) {
  if (
    ![EntityType.PASSIVE_MOB, EntityType.HOSTILE_MOB].includes(entity?.type) ||
    (entity.data?.deathTicks ?? 0) <= 0 ||
    entity.data?.dropsEmitted
  ) {
    return [];
  }
  const archetype = entity.type === EntityType.HOSTILE_MOB
    ? getHostileMobArchetype(entity.data.mobType)
    : getPassiveMobArchetype(entity.data.mobType);
  if (entity.type === EntityType.PASSIVE_MOB && entity.data.sheared) {
    if (entity.data.mobType === PassiveMobType.SHEEP) {
      return archetype.drops.filter((drop) => drop.itemId !== ItemId.WHITE_WOOL).map((drop) => ({ ...drop }));
    }
    if (entity.data.mobType === PassiveMobType.CHICKEN) {
      return archetype.drops.filter((drop) => drop.itemId !== ItemId.FEATHER).map((drop) => ({ ...drop }));
    }
  }
  return archetype.drops.map((drop) => ({ ...drop }));
}

export function shearPassiveMob(entity, { world = null } = {}) {
  if (
    entity?.type !== EntityType.PASSIVE_MOB ||
    !isShearablePassiveMobType(entity.data?.mobType) ||
    entity.alive === false ||
    entity.data.sheared
  ) {
    return {
      sheared: false,
      drops: [],
      regrowTicks: entity?.data?.mobType === PassiveMobType.CHICKEN
        ? normalizeChickenFeatherRegrowTicks(entity?.data?.featherRegrowTicks, null)
        : normalizeSheepWoolRegrowTicks(entity?.data?.woolRegrowTicks, null),
    };
  }

  const tickSalt = Math.max(0, Math.floor(Number(entity.data.ticks) || 0));
  const isSheep = entity.data.mobType === PassiveMobType.SHEEP;
  const dropCount = isSheep
    ? sheepShearWoolCount(entity, world, tickSalt)
    : chickenShearFeatherCount(entity, world, tickSalt);
  const regrowTicks = isSheep
    ? nextSheepWoolRegrowTicks(entity, world, tickSalt + 1)
    : nextChickenFeatherRegrowTicks(entity, world, tickSalt + 1);
  entity.data.sheared = true;
  if (isSheep) {
    entity.data.woolRegrowTicks = regrowTicks;
    entity.data.featherRegrowTicks = null;
  } else {
    entity.data.featherRegrowTicks = regrowTicks;
    entity.data.woolRegrowTicks = null;
  }
  return {
    sheared: true,
    mobType: entity.data.mobType,
    drops: [{ itemId: isSheep ? ItemId.WHITE_WOOL : ItemId.FEATHER, count: dropCount }],
    regrowTicks,
  };
}

export function shearSheep(entity, options = {}) {
  if (entity?.data?.mobType !== PassiveMobType.SHEEP) {
    return {
      sheared: false,
      drops: [],
      regrowTicks: normalizeSheepWoolRegrowTicks(entity?.data?.woolRegrowTicks, null),
    };
  }
  return shearPassiveMob(entity, options);
}

export function shearChicken(entity, options = {}) {
  if (entity?.data?.mobType !== PassiveMobType.CHICKEN) {
    return {
      sheared: false,
      drops: [],
      regrowTicks: normalizeChickenFeatherRegrowTicks(entity?.data?.featherRegrowTicks, null),
    };
  }
  return shearPassiveMob(entity, options);
}

export function damageLivingEntity(entity, amount, {
  attackerId = null,
  attackerPosition = null,
  knockback = LIVING_KNOCKBACK_STRENGTH,
  hurtTime = LIVING_HURT_TIME_TICKS,
} = {}) {
  if (!isLivingEntity(entity)) return false;
  if ((entity.data.hurtTime ?? 0) > 0) return false;

  const damage = Math.max(0, Number(amount) || 0);
  if (damage <= 0) return false;

  entity.data.health = Math.max(0, (entity.data.health ?? entity.data.maxHealth) - damage);
  entity.data.hurtTime = Math.max(0, hurtTime | 0);
  if (attackerId != null) entity.data.lastDamageOwnerId = attackerId;
  applyLivingKnockback(entity, attackerPosition, knockback);

  if (entity.data.health <= 0) {
    entity.data.deathTicks = (entity.data.deathTicks ?? 0) + 1;
    entity.alive = false;
  }
  return true;
}

export function raycastEntityAabb(entity, origin, direction, maxDistance) {
  if (!entity || entity.alive === false) return null;
  const aabb = entity.aabb || DEFAULT_AABB;
  const min = [
    entity.position[0] + aabb.min[0],
    entity.position[1] + aabb.min[1],
    entity.position[2] + aabb.min[2],
  ];
  const max = [
    entity.position[0] + aabb.max[0],
    entity.position[1] + aabb.max[1],
    entity.position[2] + aabb.max[2],
  ];
  let tMin = 0;
  let tMax = maxDistance;

  for (let axis = 0; axis < 3; axis += 1) {
    const rayOrigin = origin[axis];
    const rayDirection = direction[axis];
    if (Math.abs(rayDirection) < 1e-8) {
      if (rayOrigin < min[axis] || rayOrigin > max[axis]) return null;
      continue;
    }

    const inv = 1 / rayDirection;
    let near = (min[axis] - rayOrigin) * inv;
    let far = (max[axis] - rayOrigin) * inv;
    if (near > far) {
      const temp = near;
      near = far;
      far = temp;
    }
    tMin = Math.max(tMin, near);
    tMax = Math.min(tMax, far);
    if (tMin > tMax) return null;
  }

  return tMin >= 0 && tMin <= maxDistance ? tMin : null;
}

function getEntityDefinition(type) {
  const definition = ENTITY_DEFINITIONS[type];
  if (!definition) {
    throw new Error(`Unknown entity type: ${type}`);
  }
  return definition;
}

function normalizeVector3(value) {
  return [
    normalizeFiniteNumber(value?.[0]),
    normalizeFiniteNumber(value?.[1]),
    normalizeFiniteNumber(value?.[2]),
  ];
}

function normalizeAabb(value) {
  return {
    min: normalizeVector3(value?.min || DEFAULT_AABB.min),
    max: normalizeVector3(value?.max || DEFAULT_AABB.max),
  };
}

function normalizeFiniteNumber(value) {
  return Number.isFinite(value) ? value : 0;
}

function clampUnit(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(1, number));
}

function normalizePositiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function normalizeWalkDistance(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0
    ? number % ENTITY_WALK_DISTANCE_WRAP
    : 0;
}

function normalizeNavigationTarget(value) {
  if (!Array.isArray(value)) return null;
  return [
    normalizeFiniteNumber(value[0]),
    normalizeFiniteNumber(value[1]),
    normalizeFiniteNumber(value[2]),
  ];
}

function normalizeNavigationPath(value) {
  return Array.isArray(value)
    ? value.map(normalizeNavigationTarget).filter(Boolean)
    : [];
}

function normalizePassiveMobType(value) {
  return isPassiveMobType(value) ? value : PassiveMobType.COW;
}

function normalizeChickenEggLayTicks(value, fallback = null) {
  const ticks = Number(value);
  if (!Number.isFinite(ticks)) return fallback;
  return Math.max(0, Math.floor(ticks));
}

function normalizeChickenFeatherRegrowTicks(value, fallback = null) {
  const ticks = Number(value);
  if (!Number.isFinite(ticks)) return fallback;
  return Math.max(0, Math.floor(ticks));
}

function normalizeSheepWoolRegrowTicks(value, fallback = null) {
  const ticks = Number(value);
  if (!Number.isFinite(ticks)) return fallback;
  return Math.max(0, Math.floor(ticks));
}

function nextChickenEggLayTicks(entity, world, salt = 0) {
  const seed = Math.floor(Number(world?.seed) || 0);
  const serial = entityNumericId(entity);
  const tickSalt = Math.max(0, Math.floor(Number(salt) || 0));
  const x = Math.floor((Number(entity?.position?.[0]) || 0) * 16);
  const y = Math.floor((Number(entity?.position?.[1]) || 0) * 16);
  const z = Math.floor((Number(entity?.position?.[2]) || 0) * 16);
  const roll = hash3(
    x + serial * 31,
    y + tickSalt * 17,
    z + serial * 43,
    seed + 0x5f3759df,
  );
  return CHICKEN_EGG_MIN_TICKS +
    Math.min(CHICKEN_EGG_RANDOM_TICKS - 1, Math.floor(roll * CHICKEN_EGG_RANDOM_TICKS));
}

function nextChickenFeatherRegrowTicks(entity, world, salt = 0) {
  const seed = Math.floor(Number(world?.seed) || 0);
  const serial = entityNumericId(entity);
  const tickSalt = Math.max(0, Math.floor(Number(salt) || 0));
  const x = Math.floor((Number(entity?.position?.[0]) || 0) * 16);
  const y = Math.floor((Number(entity?.position?.[1]) || 0) * 16);
  const z = Math.floor((Number(entity?.position?.[2]) || 0) * 16);
  const roll = hash3(
    x + serial * 29,
    y + tickSalt * 13,
    z + serial * 41,
    seed + 0xfea7ed,
  );
  return CHICKEN_FEATHER_REGROW_MIN_TICKS +
    Math.min(CHICKEN_FEATHER_REGROW_RANDOM_TICKS - 1, Math.floor(roll * CHICKEN_FEATHER_REGROW_RANDOM_TICKS));
}

function nextSheepWoolRegrowTicks(entity, world, salt = 0) {
  const seed = Math.floor(Number(world?.seed) || 0);
  const serial = entityNumericId(entity);
  const tickSalt = Math.max(0, Math.floor(Number(salt) || 0));
  const x = Math.floor((Number(entity?.position?.[0]) || 0) * 16);
  const y = Math.floor((Number(entity?.position?.[1]) || 0) * 16);
  const z = Math.floor((Number(entity?.position?.[2]) || 0) * 16);
  const roll = hash3(
    x + serial * 23,
    y + tickSalt * 19,
    z + serial * 37,
    seed + 0x51eabed,
  );
  return SHEEP_WOOL_REGROW_MIN_TICKS +
    Math.min(SHEEP_WOOL_REGROW_RANDOM_TICKS - 1, Math.floor(roll * SHEEP_WOOL_REGROW_RANDOM_TICKS));
}

function sheepShearWoolCount(entity, world, salt = 0) {
  const seed = Math.floor(Number(world?.seed) || 0);
  const serial = entityNumericId(entity);
  const tickSalt = Math.max(0, Math.floor(Number(salt) || 0));
  const x = Math.floor((Number(entity?.position?.[0]) || 0) * 16);
  const z = Math.floor((Number(entity?.position?.[2]) || 0) * 16);
  return 1 + Math.min(2, Math.floor(hash3(x + serial, tickSalt, z - serial, seed + 0x572001) * 3));
}

function chickenShearFeatherCount(entity, world, salt = 0) {
  const seed = Math.floor(Number(world?.seed) || 0);
  const serial = entityNumericId(entity);
  const tickSalt = Math.max(0, Math.floor(Number(salt) || 0));
  const x = Math.floor((Number(entity?.position?.[0]) || 0) * 16);
  const z = Math.floor((Number(entity?.position?.[2]) || 0) * 16);
  return 1 + Math.min(1, Math.floor(hash3(x - serial, tickSalt, z + serial, seed + 0xc7cafe) * 2));
}

function chickenEggVelocity(entity, world, salt = 0) {
  const seed = Math.floor(Number(world?.seed) || 0);
  const serial = entityNumericId(entity);
  const tickSalt = Math.max(0, Math.floor(Number(salt) || 0));
  const x = Math.floor((Number(entity?.position?.[0]) || 0) * 16);
  const z = Math.floor((Number(entity?.position?.[2]) || 0) * 16);
  return [
    (hash3(x, serial + tickSalt, z, seed + 0x1eed) - 0.5) * 0.08,
    0.08,
    (hash3(z, serial + tickSalt, x, seed + 0x2eed) - 0.5) * 0.08,
  ];
}

function entityNumericId(entity) {
  const match = /:(\d+)$/.exec(String(entity?.id ?? ""));
  if (match) return Math.max(0, Number.parseInt(match[1], 10) || 0);
  let hash = 0;
  const id = String(entity?.id ?? "");
  for (let index = 0; index < id.length; index += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function normalizeHostileMobType(value) {
  return isHostileMobType(value) ? value : HostileMobType.ZOMBIE;
}

function normalizeFishingWaitTicks(value) {
  if (!Number.isFinite(value)) return -1;
  return Math.floor(value);
}

function getPassiveMobArchetype(mobType) {
  return PASSIVE_MOB_ARCHETYPES[normalizePassiveMobType(mobType)];
}

function getPassiveMobModelParts(mobType, sheared = false) {
  if (sheared && mobType === PassiveMobType.SHEEP) return SHEARED_SHEEP_MODEL_PARTS;
  if (sheared && mobType === PassiveMobType.CHICKEN) return SHEARED_CHICKEN_MODEL_PARTS;
  return getPassiveMobArchetype(mobType).modelParts;
}

function getHostileMobArchetype(mobType) {
  return HOSTILE_MOB_ARCHETYPES[normalizeHostileMobType(mobType)];
}

function modelYawForEntity(entity) {
  const yaw = Number(entity?.data?.yaw);
  return Number.isFinite(yaw) ? yaw : 0;
}

function modelWalkPhaseForEntity(entity) {
  const walkDistance = Math.max(0, Number(entity?.data?.walkDistance) || 0);
  return walkDistance * ENTITY_WALK_PHASE_SCALE;
}

function modelWalkAmountForEntity(entity) {
  const speed = Math.hypot(entity?.velocity?.[0] ?? 0, entity?.velocity?.[2] ?? 0);
  return Math.max(0, Math.min(1, speed * ENTITY_WALK_AMOUNT_SCALE));
}

function modelYawForDirection(dx, dz) {
  return Math.atan2(dx, -dz);
}

function faceEntityToward(entity, target) {
  if (!Array.isArray(target)) return false;
  const dx = normalizeFiniteNumber(target[0]) - entity.position[0];
  const dz = normalizeFiniteNumber(target[2]) - entity.position[2];
  if (Math.hypot(dx, dz) <= ENTITY_FACING_EPSILON) return false;
  entity.data.yaw = modelYawForDirection(dx, dz);
  return true;
}

function updateLivingModelMotion(entity, previousX, previousZ) {
  const dx = entity.position[0] - previousX;
  const dz = entity.position[2] - previousZ;
  const distance = Math.hypot(dx, dz);
  if (distance > ENTITY_FACING_EPSILON) {
    entity.data.yaw = modelYawForDirection(dx, dz);
    entity.data.walkDistance = normalizeWalkDistance((Number(entity.data.walkDistance) || 0) + distance);
  }
}

function applyLivingKnockback(entity, attackerPosition, strength) {
  const force = Math.max(0, Number(strength) || 0);
  if (force <= 0 || !Array.isArray(attackerPosition)) return;

  let dx = entity.position[0] - normalizeFiniteNumber(attackerPosition[0]);
  let dz = entity.position[2] - normalizeFiniteNumber(attackerPosition[2]);
  let length = Math.hypot(dx, dz);
  if (length < 0.001) {
    dx = 0;
    dz = 1;
    length = 1;
  }

  entity.velocity[0] += (dx / length) * force;
  entity.velocity[1] = Math.max(entity.velocity[1], LIVING_KNOCKBACK_Y);
  entity.velocity[2] += (dz / length) * force;
}

function tickItemPhysics(entity, { world, dt }) {
  entity.velocity[1] = Math.max(ITEM_TERMINAL_VELOCITY, entity.velocity[1] - ITEM_GRAVITY * dt);
  const grounded = moveEntityAxis(entity, 1, entity.velocity[1] * dt, world);
  moveEntityAxis(entity, 0, entity.velocity[0] * dt, world);
  moveEntityAxis(entity, 2, entity.velocity[2] * dt, world);

  const drag = grounded ? ITEM_GROUND_DRAG : ITEM_AIR_DRAG;
  entity.velocity[0] *= drag;
  entity.velocity[2] *= drag;
  if (grounded && entity.velocity[1] < 0) entity.velocity[1] = 0;
  if (entity.position[1] < -64) entity.alive = false;
}

function tickFishingBobber(entity, { world, dt }) {
  if (!world) return;

  const inWater = isFishingBobberInWater(entity, world);
  entity.data.inWater = inWater;

  if (inWater) {
    entity.velocity[0] *= FISHING_BOBBER_WATER_DRAG;
    entity.velocity[2] *= FISHING_BOBBER_WATER_DRAG;
    const waterY = Math.floor(entity.position[1]) + 0.72;
    entity.velocity[1] = entity.velocity[1] * 0.45 + (waterY - entity.position[1]) * 0.08;
    entity.position[0] += entity.velocity[0] * dt;
    entity.position[1] += entity.velocity[1] * dt;
    entity.position[2] += entity.velocity[2] * dt;
    updateFishingCatchState(entity, world);
    return;
  }

  entity.data.catchReady = false;
  entity.data.catchTicks = 0;
  entity.data.waitTicks = -1;
  entity.velocity[1] = Math.max(
    FISHING_BOBBER_TERMINAL_VELOCITY,
    entity.velocity[1] - FISHING_BOBBER_GRAVITY * dt,
  );
  const grounded = moveEntityAxis(entity, 1, entity.velocity[1] * dt, world);
  moveEntityAxis(entity, 0, entity.velocity[0] * dt, world);
  moveEntityAxis(entity, 2, entity.velocity[2] * dt, world);
  entity.velocity[0] *= FISHING_BOBBER_AIR_DRAG;
  entity.velocity[2] *= FISHING_BOBBER_AIR_DRAG;
  if (grounded && entity.velocity[1] < 0) entity.velocity[1] = 0;
  if (entity.position[1] < -64) entity.alive = false;
}

function updateFishingCatchState(entity, world) {
  if (entity.data.catchReady) {
    entity.data.catchTicks = Math.max(0, (entity.data.catchTicks ?? 0) - 1);
    if (entity.data.catchTicks <= 0) {
      entity.data.catchReady = false;
      entity.data.waitTicks = -1;
    }
    return;
  }

  if ((entity.data.waitTicks ?? -1) < 0) {
    entity.data.waitTicks = nextFishingWaitTicks({
      seed: world.seed ?? 0,
      x: entity.position[0],
      z: entity.position[2],
      ageTicks: entity.data.ageTicks ?? 0,
      lure: entity.data.lure ?? 0,
    });
  }

  entity.data.waitTicks = Math.max(0, (entity.data.waitTicks ?? 0) - 1);
  if (entity.data.waitTicks <= 0) {
    entity.data.catchReady = true;
    entity.data.catchTicks = FISHING_CATCH_WINDOW_TICKS;
  }
}

function isFishingBobberInWater(entity, world) {
  const x = Math.floor(entity.position[0]);
  const y = Math.floor(entity.position[1]);
  const z = Math.floor(entity.position[2]);
  if (world.getBlock?.(x, y, z) === BlockId.WATER) return true;

  const aabb = entity.aabb || FISHING_BOBBER_AABB;
  const contact = world.getFluidContactForAabb?.(
    entity.position[0] + aabb.min[0],
    entity.position[1] + aabb.min[1],
    entity.position[2] + aabb.min[2],
    entity.position[0] + aabb.max[0],
    entity.position[1] + aabb.max[1],
    entity.position[2] + aabb.max[2],
  );
  return Boolean(contact?.inWater);
}

function tickPassiveMob(entity, { world, dt }) {
  entity.data.ticks = (entity.data.ticks ?? 0) + 1;
  entity.data.hurtTime = Math.max(0, (entity.data.hurtTime ?? 0) - 1);
  tickChickenEggLaying(entity, world);
  tickChickenFeatherRegrowth(entity, world);
  tickSheepWoolRegrowth(entity, world);
  if (!entity.data.navigationTarget || !world?.steerEntityToward?.(entity, entity.data.navigationTarget, {
    speed: PASSIVE_MOB_WALK_SPEED,
  })) {
    updatePassiveMobWander(entity, world);
  }

  entity.velocity[1] = Math.max(
    PASSIVE_MOB_TERMINAL_VELOCITY,
    entity.velocity[1] - PASSIVE_MOB_GRAVITY * dt,
  );
  const previousX = entity.position[0];
  const previousZ = entity.position[2];
  const grounded = moveEntityAxis(entity, 1, entity.velocity[1] * dt, world);
  moveEntityAxis(entity, 0, entity.velocity[0] * dt, world);
  moveEntityAxis(entity, 2, entity.velocity[2] * dt, world);
  updateLivingModelMotion(entity, previousX, previousZ);

  const drag = grounded ? PASSIVE_MOB_GROUND_DRAG : PASSIVE_MOB_AIR_DRAG;
  entity.velocity[0] *= drag;
  entity.velocity[2] *= drag;
  if (grounded && entity.velocity[1] < 0) entity.velocity[1] = 0;
  if (entity.position[1] < -64) entity.alive = false;
}

function tickChickenEggLaying(entity, world) {
  if (entity.data.mobType !== PassiveMobType.CHICKEN) return;

  if (!Number.isFinite(entity.data.eggLayTicks)) {
    entity.data.eggLayTicks = nextChickenEggLayTicks(entity, world, 0);
    return;
  }

  entity.data.eggLayTicks = Math.max(0, Math.floor(entity.data.eggLayTicks) - 1);
  if (entity.data.eggLayTicks > 0) return;

  const tickSalt = Math.max(0, Math.floor(Number(entity.data.ticks) || 0));
  if (typeof world?.spawnItemEntity === "function") {
    world.spawnItemEntity(createItemStack(ItemId.EGG, 1), {
      position: [
        entity.position[0],
        entity.position[1] + 0.15,
        entity.position[2],
      ],
      velocity: chickenEggVelocity(entity, world, tickSalt),
      pickupDelayTicks: CHICKEN_EGG_PICKUP_DELAY_TICKS,
    });
  }
  entity.data.eggLayTicks = nextChickenEggLayTicks(entity, world, tickSalt + 1);
}

function tickChickenFeatherRegrowth(entity, world) {
  if (entity.data.mobType !== PassiveMobType.CHICKEN || !entity.data.sheared) return;

  if (!Number.isFinite(entity.data.featherRegrowTicks)) {
    entity.data.featherRegrowTicks = nextChickenFeatherRegrowTicks(entity, world, entity.data.ticks ?? 0);
    return;
  }

  entity.data.featherRegrowTicks = Math.max(0, Math.floor(entity.data.featherRegrowTicks) - 1);
  if (entity.data.featherRegrowTicks > 0) return;

  entity.data.sheared = false;
  entity.data.featherRegrowTicks = null;
}

function tickSheepWoolRegrowth(entity, world) {
  if (entity.data.mobType !== PassiveMobType.SHEEP || !entity.data.sheared) return;

  if (!Number.isFinite(entity.data.woolRegrowTicks)) {
    entity.data.woolRegrowTicks = nextSheepWoolRegrowTicks(entity, world, entity.data.ticks ?? 0);
    return;
  }

  entity.data.woolRegrowTicks = Math.max(0, Math.floor(entity.data.woolRegrowTicks) - 1);
  if (entity.data.woolRegrowTicks > 0) return;

  entity.data.sheared = false;
  entity.data.woolRegrowTicks = null;
}

function tickHostileMob(entity, { world, dt, player, hostileMobsEnabled = true, rules = {} }) {
  entity.data.ticks = (entity.data.ticks ?? 0) + 1;
  entity.data.hurtTime = Math.max(0, (entity.data.hurtTime ?? 0) - 1);
  entity.data.attackCooldownTicks = Math.max(0, (entity.data.attackCooldownTicks ?? 0) - 1);

  if (!hostileMobsEnabled) {
    entity.alive = false;
    entity.data.dropsEmitted = true;
    return;
  }

  tickHostileMobSunlightBurn(entity, world);
  if (entity.alive === false) return;

  const archetype = getHostileMobArchetype(entity.data.mobType);
  const target = player && !player.dead ? player.position : null;
  const targetDistanceSq = target ? squaredHorizontalDistance(entity.position, target) : Number.POSITIVE_INFINITY;
  const isEnderman = entity.data.mobType === HostileMobType.ENDERMAN;
  if (isEnderman && updateEndermanState(entity, world, player)) return;
  if (
    entity.data.mobType === HostileMobType.CREEPER &&
    entity.data.creeperIgnited &&
    targetDistanceSq > HOSTILE_MOB_TARGET_RANGE * HOSTILE_MOB_TARGET_RANGE &&
    !entity.data.navigationTarget &&
    updateCreeperFuse(entity, world, player, rules)
  ) {
    return;
  }

  const targetRange = isEnderman ? ENDERMAN_STARE_RANGE : HOSTILE_MOB_TARGET_RANGE;
  const canUseTarget = !isEnderman || Boolean(entity.data.endermanAngry);
  if (target && canUseTarget && targetDistanceSq <= targetRange * targetRange) {
    entity.data.navigationTarget = [target[0], target[1], target[2]];
    faceEntityToward(entity, target);
    if (entity.data.mobType === HostileMobType.CREEPER) {
      if (updateCreeperFuse(entity, world, player, rules)) return;
    } else if (archetype.ranged) {
      updateRangedHostileAttack(entity, archetype, world, player, rules);
    } else {
      updateMeleeAttack(entity, archetype, player, rules);
    }
    if (world?.steerEntityToward) {
      world.steerEntityToward(entity, entity.data.navigationTarget, {
        speed: archetype.speed,
        stoppingDistance: hostileMobStoppingDistance(entity, archetype),
      });
    }
  } else if (entity.data.navigationTarget && canUseTarget && world?.steerEntityToward) {
    if (entity.data.mobType === HostileMobType.CREEPER) {
      updateCreeperFuse(entity, world, player, rules);
      if (entity.alive === false) return;
    }
    faceEntityToward(entity, entity.data.navigationTarget);
    world.steerEntityToward(entity, entity.data.navigationTarget, { speed: archetype.speed * 0.75 });
  }

  entity.velocity[1] = Math.max(
    HOSTILE_MOB_TERMINAL_VELOCITY,
    entity.velocity[1] - HOSTILE_MOB_GRAVITY * dt,
  );
  const previousX = entity.position[0];
  const previousZ = entity.position[2];
  const grounded = moveEntityAxis(entity, 1, entity.velocity[1] * dt, world);
  moveEntityAxis(entity, 0, entity.velocity[0] * dt, world);
  moveEntityAxis(entity, 2, entity.velocity[2] * dt, world);
  updateLivingModelMotion(entity, previousX, previousZ);

  const drag = grounded ? HOSTILE_MOB_GROUND_DRAG : HOSTILE_MOB_AIR_DRAG;
  entity.velocity[0] *= drag;
  entity.velocity[2] *= drag;
  if (grounded && entity.velocity[1] < 0) entity.velocity[1] = 0;
  if (entity.position[1] < -64) entity.alive = false;
}

function hostileMobStoppingDistance(entity, archetype) {
  if (entity.data.mobType !== HostileMobType.CREEPER) return archetype.ranged ? 5 : 0.8;
  return (entity.data.creeperFuseTicks ?? 0) > 0 ? CREEPER_TRIGGER_RANGE * 0.85 : 1.75;
}

function tickHostileMobSunlightBurn(entity, world) {
  entity.data.sunlightBurnCooldownTicks = Math.max(0, (entity.data.sunlightBurnCooldownTicks ?? 0) - 1);
  if (!isSunlightBurningHostileMobType(entity.data.mobType) || !isHostileMobInBurningSunlight(entity, world)) {
    entity.data.burningFromSunlight = false;
    return false;
  }

  entity.data.burningFromSunlight = true;
  if ((entity.data.sunlightBurnCooldownTicks ?? 0) > 0) return false;

  const damaged = world?.damageLivingEntity?.(entity, HOSTILE_MOB_SUNLIGHT_DAMAGE, {
    attackerPosition: entity.position,
    knockback: 0,
    hurtTime: 0,
  }) ?? damageLivingEntity(entity, HOSTILE_MOB_SUNLIGHT_DAMAGE, {
    attackerPosition: entity.position,
    knockback: 0,
    hurtTime: 0,
  });

  if (damaged) {
    entity.data.sunlightBurnCooldownTicks = HOSTILE_MOB_SUNLIGHT_DAMAGE_COOLDOWN_TICKS;
  }
  return damaged;
}

function isSunlightBurningHostileMobType(mobType) {
  return mobType === HostileMobType.ZOMBIE || mobType === HostileMobType.SKELETON;
}

function isHostileMobInBurningSunlight(entity, world) {
  if (!world) return false;
  if ((world.getSkyBrightness?.() ?? 0) <= HOSTILE_MOB_SUNLIGHT_SKY_BRIGHTNESS_THRESHOLD) return false;
  if (isLivingEntityWet(entity, world)) return false;

  const aabb = entity.aabb || DEFAULT_AABB;
  const x = Math.floor(entity.position[0]);
  const y = Math.floor(entity.position[1] + (aabb.max?.[1] ?? DEFAULT_AABB.max[1]));
  const z = Math.floor(entity.position[2]);
  const hasSkyExposureCheck = typeof world.isOpenToSky === "function";
  const openToSky = hasSkyExposureCheck ? world.isOpenToSky(x, y, z) : false;
  if (hasSkyExposureCheck && !openToSky) return false;

  const skyLight = openToSky
    ? HOSTILE_MOB_SUNLIGHT_SKY_LIGHT_THRESHOLD
    : Math.max(0, Math.floor(Number(world.getSkyLight?.(x, y, z)) || 0));
  if (skyLight < HOSTILE_MOB_SUNLIGHT_SKY_LIGHT_THRESHOLD) return false;

  const weather = world.getWeatherState?.();
  if (weather?.precipitation && openToSky) return false;
  return true;
}

function isLivingEntityWet(entity, world) {
  if (!world) return false;
  const aabb = entity.aabb || DEFAULT_AABB;
  const contact = world.getFluidContactForAabb?.(
    entity.position[0] + aabb.min[0],
    entity.position[1] + aabb.min[1],
    entity.position[2] + aabb.min[2],
    entity.position[0] + aabb.max[0],
    entity.position[1] + aabb.max[1],
    entity.position[2] + aabb.max[2],
  );
  return Boolean(contact?.inWater);
}

function updateEndermanState(entity, world, player) {
  if (entity.data.mobType !== HostileMobType.ENDERMAN) return false;

  entity.data.endermanTeleportCooldownTicks = Math.max(0, (entity.data.endermanTeleportCooldownTicks ?? 0) - 1);
  entity.data.endermanWetDamageCooldownTicks = Math.max(0, (entity.data.endermanWetDamageCooldownTicks ?? 0) - 1);

  if (isEndermanWet(entity, world)) {
    damageWetEnderman(entity, world);
    if (entity.alive === false) return true;

    if ((entity.data.endermanTeleportCooldownTicks ?? 0) <= 0) {
      if (tryTeleportEnderman(entity, world, entity.position, {
        minDistance: ENDERMAN_WET_TELEPORT_MIN_DISTANCE,
        maxDistance: ENDERMAN_WET_TELEPORT_MAX_DISTANCE,
        reason: "wet",
      })) {
        entity.data.endermanTeleportCooldownTicks = ENDERMAN_TELEPORT_COOLDOWN_TICKS;
      }
    }
  }

  if (player && !player.dead && isPlayerLookingAtEnderman(player, entity, world)) {
    makeEndermanAngry(entity, player);
  } else if ((entity.data.endermanAngryTicks ?? 0) > 0) {
    entity.data.endermanAngryTicks = Math.max(0, (entity.data.endermanAngryTicks ?? 0) - 1);
  }

  if ((entity.data.endermanAngryTicks ?? 0) <= 0) {
    entity.data.endermanAngry = false;
    if (entity.data.navigationTarget) {
      entity.data.navigationTarget = null;
      world?.clearTrackedEntityPath?.(entity);
    }
    return false;
  }

  entity.data.endermanAngry = true;
  if (!player || player.dead) return false;

  const distanceSq = squaredHorizontalDistance(entity.position, player.position);
  if (
    distanceSq > ENDERMAN_AGGRO_TELEPORT_DISTANCE * ENDERMAN_AGGRO_TELEPORT_DISTANCE &&
    (entity.data.endermanTeleportCooldownTicks ?? 0) <= 0
  ) {
    if (tryTeleportEnderman(entity, world, player.position, {
      minDistance: ENDERMAN_AGGRO_TELEPORT_MIN_DISTANCE,
      maxDistance: ENDERMAN_AGGRO_TELEPORT_MAX_DISTANCE,
      reason: "aggro",
      biasTowardTarget: player.position,
    })) {
      entity.data.endermanTeleportCooldownTicks = ENDERMAN_TELEPORT_COOLDOWN_TICKS;
    }
  }

  return false;
}

function makeEndermanAngry(entity, player) {
  entity.data.endermanAngry = true;
  entity.data.endermanAngryTicks = ENDERMAN_ANGRY_TICKS;
  entity.data.navigationTarget = [player.position[0], player.position[1], player.position[2]];
}

function damageWetEnderman(entity, world) {
  if ((entity.data.endermanWetDamageCooldownTicks ?? 0) > 0) return false;
  const damaged = world?.damageLivingEntity?.(entity, 1, {
    attackerPosition: entity.position,
    knockback: 0,
  }) ?? damageLivingEntity(entity, 1, {
    attackerPosition: entity.position,
    knockback: 0,
  });
  entity.data.endermanWetDamageCooldownTicks = ENDERMAN_WET_DAMAGE_COOLDOWN_TICKS;
  return damaged;
}

function isEndermanWet(entity, world) {
  if (!world) return false;
  const aabb = entity.aabb || DEFAULT_AABB;
  const contact = world.getFluidContactForAabb?.(
    entity.position[0] + aabb.min[0],
    entity.position[1] + aabb.min[1],
    entity.position[2] + aabb.min[2],
    entity.position[0] + aabb.max[0],
    entity.position[1] + aabb.max[1],
    entity.position[2] + aabb.max[2],
  );
  if (contact?.inWater) return true;

  const weather = world.getWeatherState?.();
  if (!weather?.precipitation) return false;
  const x = Math.floor(entity.position[0]);
  const y = Math.floor(entity.position[1] + (aabb.max?.[1] ?? DEFAULT_AABB.max[1]));
  const z = Math.floor(entity.position[2]);
  return (world.getSkyLight?.(x, y, z) ?? 0) >= 15;
}

function isPlayerLookingAtEnderman(player, entity, world) {
  const playerEye = playerEyePosition(player);
  const endermanEye = [
    entity.position[0],
    entity.position[1] + ENDERMAN_STARE_EYE_HEIGHT,
    entity.position[2],
  ];
  const dx = endermanEye[0] - playerEye[0];
  const dy = endermanEye[1] - playerEye[1];
  const dz = endermanEye[2] - playerEye[2];
  const distance = Math.hypot(dx, dy, dz);
  if (distance <= 0.001 || distance > ENDERMAN_STARE_RANGE) return false;

  const look = playerLookDirection(player);
  const dot = look[0] * (dx / distance) + look[1] * (dy / distance) + look[2] * (dz / distance);
  if (dot <= 1 - 0.025 / distance) return false;
  return hasEntityLineOfSight(world, playerEye, endermanEye);
}

function playerEyePosition(player) {
  if (typeof player?.writeEyePosition === "function") return player.writeEyePosition([0, 0, 0]);
  if (typeof player?.getEyePosition === "function") return player.getEyePosition();
  return [
    player?.position?.[0] ?? 0,
    (player?.position?.[1] ?? 0) + (player?.eyeHeight ?? 1.62),
    player?.position?.[2] ?? 0,
  ];
}

function playerLookDirection(player) {
  if (typeof player?.writeLookDirection === "function") return player.writeLookDirection([0, 0, 0]);
  if (typeof player?.getLookDirection === "function") return player.getLookDirection();
  return writeDirectionFromYawPitch(
    [0, 0, 0],
    Number.isFinite(player?.yaw) ? player.yaw : 0,
    Number.isFinite(player?.pitch) ? player.pitch : 0,
  );
}

function hasEntityLineOfSight(world, from, to) {
  if (!world?.isCollidable) return true;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const distance = Math.hypot(dx, dy, dz);
  const steps = Math.max(1, Math.ceil(distance / 0.35));
  for (let step = 1; step < steps; step += 1) {
    const t = step / steps;
    if (world.isCollidable(
      Math.floor(from[0] + dx * t),
      Math.floor(from[1] + dy * t),
      Math.floor(from[2] + dz * t),
    )) {
      return false;
    }
  }
  return true;
}

function tryTeleportEnderman(entity, world, center, {
  minDistance = 4,
  maxDistance = 16,
  reason = "generic",
  biasTowardTarget = null,
} = {}) {
  if (!world || !center) return false;

  const ticks = Math.max(0, entity.data.ticks ?? 0);
  for (let attempt = 0; attempt < ENDERMAN_TELEPORT_ATTEMPTS; attempt += 1) {
    const seed = ticks * 4099 + attempt * 9173 + Math.floor(entity.position[0] * 31) + Math.floor(entity.position[2] * 47);
    const angle = endermanTeleportAngle(entity, center, biasTowardTarget, seed, attempt);
    const distance = minDistance + hash3(seed, attempt, Math.floor(center[0]), Math.floor(center[2])) *
      Math.max(0, maxDistance - minDistance);
    const x = Math.floor(center[0] + Math.sin(angle) * distance);
    const z = Math.floor(center[2] + Math.cos(angle) * distance);
    const candidate = findEndermanTeleportPosition(world, entity, x, z, Math.floor(center[1]));
    if (!candidate) continue;

    entity.position[0] = candidate[0];
    entity.position[1] = candidate[1];
    entity.position[2] = candidate[2];
    entity.velocity[0] = 0;
    entity.velocity[1] = Math.max(0, entity.velocity[1]);
    entity.velocity[2] = 0;
    entity.data.navigationTarget = null;
    entity.data.endermanLastTeleportTick = ticks;
    entity.data.endermanLastTeleportReason = reason;
    world.clearTrackedEntityPath?.(entity);
    return true;
  }
  return false;
}

function endermanTeleportAngle(entity, center, biasTowardTarget, seed, attempt) {
  if (biasTowardTarget) {
    const dx = biasTowardTarget[0] - entity.position[0];
    const dz = biasTowardTarget[2] - entity.position[2];
    if (Math.hypot(dx, dz) > 0.001) {
      const toward = Math.atan2(dx, dz);
      return toward + (hash3(seed, attempt, 13, 29) - 0.5) * Math.PI * 0.75;
    }
  }
  return hash3(seed, attempt, Math.floor(center[0]), Math.floor(center[2])) * Math.PI * 2;
}

function findEndermanTeleportPosition(world, entity, x, z, centerY) {
  for (let dy = 8; dy >= -8; dy -= 1) {
    const y = centerY + dy;
    if (isEndermanTeleportPositionSafe(world, entity, x, y, z)) {
      return [x + 0.5, y, z + 0.5];
    }
  }
  return null;
}

function isEndermanTeleportPositionSafe(world, entity, x, y, z) {
  if (y <= 1) return false;
  if (!world.isCollidable?.(x, y - 1, z)) return false;
  const height = Math.max(3, Math.ceil(entity.aabb?.max?.[1] ?? 2.9));
  for (let dy = 0; dy < height; dy += 1) {
    if (world.isCollidable?.(x, y + dy, z)) return false;
    const blockId = world.getBlock?.(x, y + dy, z);
    if (blockId === BlockId.WATER || blockId === BlockId.LAVA) return false;
  }
  return true;
}

function updateCreeperFuse(entity, world, player, rules) {
  if (entity.data.mobType !== HostileMobType.CREEPER) return false;

  const target = player && !player.dead ? player.position : null;
  const horizontalDistanceSq = target ? squaredHorizontalDistance(entity.position, target) : Number.POSITIVE_INFINITY;
  const verticalDistance = target ? Math.abs((target[1] ?? 0) - entity.position[1]) : Number.POSITIVE_INFINITY;
  const triggered = Boolean(entity.data.creeperIgnited) ||
    (
      horizontalDistanceSq <= CREEPER_TRIGGER_RANGE * CREEPER_TRIGGER_RANGE &&
      verticalDistance <= CREEPER_TRIGGER_VERTICAL_RANGE
    );

  if (triggered) {
    entity.data.creeperFuseTicks = Math.min(CREEPER_FUSE_TICKS, (entity.data.creeperFuseTicks ?? 0) + 1);
  } else if (
    horizontalDistanceSq > CREEPER_CANCEL_RANGE * CREEPER_CANCEL_RANGE ||
    verticalDistance > CREEPER_TRIGGER_VERTICAL_RANGE + 1
  ) {
    entity.data.creeperFuseTicks = Math.max(0, (entity.data.creeperFuseTicks ?? 0) - 1);
  }

  if ((entity.data.creeperFuseTicks ?? 0) < CREEPER_FUSE_TICKS) return false;
  explodeCreeper(entity, world, player, rules);
  return true;
}

function explodeCreeper(entity, world, player, rules) {
  const radius = entity.data.charged ? CREEPER_CHARGED_EXPLOSION_RADIUS : CREEPER_EXPLOSION_RADIUS;
  const explosionPosition = [
    entity.position[0],
    entity.position[1] + 0.5,
    entity.position[2],
  ];

  entity.alive = false;
  entity.data.deathTicks = Math.max(1, entity.data.deathTicks ?? 0);
  entity.data.dropsEmitted = true;
  entity.data.exploded = true;
  entity.data.creeperFuseTicks = CREEPER_FUSE_TICKS;

  const stats = world?.explodeAt?.(explosionPosition[0], explosionPosition[1], explosionPosition[2], {
    radius,
    damageRadius: radius * 2,
    source: "creeper",
    attackerId: entity.id,
    excludedEntityId: entity.id,
  }) ?? null;

  const playerDamaged = damagePlayerByExplosion(player, explosionPosition, radius * 2, rules);
  if (stats) stats.playerDamaged = playerDamaged;
  return stats;
}

function damagePlayerByExplosion(player, origin, radius, rules) {
  if (!player || player.dead || !player.damage) return false;

  const playerCenterY = player.position[1] + (player.height ?? 1.8) * 0.5;
  const distance = Math.hypot(
    player.position[0] - origin[0],
    playerCenterY - origin[1],
    player.position[2] - origin[2],
  );
  if (distance > radius) return false;

  const impact = Math.max(0, 1 - distance / Math.max(0.001, radius));
  const amount = explosionDamageForImpact(impact, radius);
  if (amount <= 0) return false;

  const hit = player.damage({
    source: "creeper",
    amount,
  }, rules);
  if (hit) applyPlayerKnockback(player, origin, Math.max(0, impact * 6));
  return Boolean(hit);
}

function explosionDamageForImpact(impact, radius) {
  const clampedImpact = Math.max(0, Math.min(1, Number(impact) || 0));
  const normalizedRadius = Math.max(0, Number(radius) || 0);
  return Math.floor(((clampedImpact * clampedImpact + clampedImpact) / 2) * 8 * normalizedRadius + 1);
}

function updateMeleeAttack(entity, archetype, player, rules) {
  if (!player || (entity.data.attackCooldownTicks ?? 0) > 0) return false;
  const distance = Math.sqrt(squaredHorizontalDistance(entity.position, player.position));
  const vertical = Math.abs((player.position?.[1] ?? 0) - entity.position[1]);
  if (distance > archetype.attackRange || vertical > 2.2) return false;

  const hit = player.damage?.({
    source: "mob",
    amount: archetype.attackDamage,
  }, rules);
  entity.data.attackCooldownTicks = HOSTILE_MOB_MELEE_COOLDOWN_TICKS;
  if (hit) applyPlayerKnockback(player, entity.position, 4);
  return Boolean(hit);
}

function updateRangedHostileAttack(entity, archetype, world, player) {
  if (!player || !world || (entity.data.attackCooldownTicks ?? 0) > 0) return false;
  const distance = Math.sqrt(squaredHorizontalDistance(entity.position, player.position));
  const vertical = Math.abs((player.position?.[1] ?? 0) - entity.position[1]);
  if (distance > archetype.attackRange || vertical > 4) return false;
  if (!world.hasNavigationLineOfSight?.(entity.position, player.position)) return false;

  const origin = [
    entity.position[0],
    entity.position[1] + 1.45,
    entity.position[2],
  ];
  const target = [
    player.position[0],
    player.position[1] + (player.eyeHeight ?? 1.62) * 0.7,
    player.position[2],
  ];
  const direction = normalizeDirection([
    target[0] - origin[0],
    target[1] - origin[1] + distance * 0.025,
    target[2] - origin[2],
  ]);

  world.spawnArrowEntity?.({
    position: [
      origin[0] + direction[0] * 0.35,
      origin[1] + direction[1] * 0.35,
      origin[2] + direction[2] * 0.35,
    ],
    velocity: [
      direction[0] * SKELETON_ARROW_SPEED,
      direction[1] * SKELETON_ARROW_SPEED,
      direction[2] * SKELETON_ARROW_SPEED,
    ],
    damage: archetype.attackDamage,
    ownerId: entity.id,
    pickupDelayTicks: 40,
    pickupAllowed: false,
  });
  entity.data.attackCooldownTicks = HOSTILE_MOB_RANGED_COOLDOWN_TICKS;
  return true;
}

function squaredHorizontalDistance(a, b) {
  const dx = (a?.[0] ?? 0) - (b?.[0] ?? 0);
  const dz = (a?.[2] ?? 0) - (b?.[2] ?? 0);
  return dx * dx + dz * dz;
}

function normalizeDirection(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length < 0.001) return [0, 0, 1];
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function applyPlayerKnockback(player, attackerPosition, strength) {
  if (!player?.velocity || !Array.isArray(attackerPosition)) return;
  let dx = player.position[0] - attackerPosition[0];
  let dz = player.position[2] - attackerPosition[2];
  let length = Math.hypot(dx, dz);
  if (length < 0.001) {
    dx = 0;
    dz = 1;
    length = 1;
  }
  player.velocity[0] += (dx / length) * strength;
  player.velocity[1] = Math.max(player.velocity[1], 1);
  player.velocity[2] += (dz / length) * strength;
}

function updatePassiveMobWander(entity, world) {
  entity.data.wanderTicks = Math.max(0, (entity.data.wanderTicks ?? 0) - 1);
  if (entity.data.wanderTicks <= 0) {
    const phase = (entity.data.ticks ?? 0) * 12.9898 +
      entity.position[0] * 78.233 +
      entity.position[2] * 37.719 +
      (world?.seed ?? 0) * 0.001;
    const roll = Math.sin(phase) * 43758.5453;
    const fraction = roll - Math.floor(roll);
    entity.data.wanderAngle = fraction * Math.PI * 2;
    entity.data.wanderTicks = PASSIVE_MOB_WANDER_TICKS + Math.floor(fraction * PASSIVE_MOB_WANDER_TICKS);
  }

  const speed = PASSIVE_MOB_WALK_SPEED * 0.08;
  entity.velocity[0] += Math.cos(entity.data.wanderAngle ?? 0) * speed;
  entity.velocity[2] += Math.sin(entity.data.wanderAngle ?? 0) * speed;
}

function tickArrowPhysics(entity, { world, dt, player, rules }) {
  if (!world) return;

  entity.velocity[1] = Math.max(ARROW_TERMINAL_VELOCITY, entity.velocity[1] - ARROW_GRAVITY * dt);
  const movement = [
    entity.velocity[0] * dt,
    entity.velocity[1] * dt,
    entity.velocity[2] * dt,
  ];
  const distance = Math.hypot(movement[0], movement[1], movement[2]);
  const steps = Math.max(1, Math.ceil(distance / ARROW_STEP_DISTANCE));

  for (let step = 0; step < steps && entity.alive !== false; step += 1) {
    const next = [
      entity.position[0] + movement[0] / steps,
      entity.position[1] + movement[1] / steps,
      entity.position[2] + movement[2] / steps,
    ];

    const playerHit = findArrowPlayerHit(entity, player, next);
    if (playerHit) {
      player.damage?.({
        source: "projectile",
        amount: entity.data.damage,
      }, rules);
      entity.alive = false;
      return;
    }

    const hit = findArrowLivingHit(entity, world, next);
    if (hit) {
      damageLivingEntity(hit, entity.data.damage, {
        attackerId: entity.data.ownerId ?? null,
        attackerPosition: entity.position,
        knockback: 1.5,
      });
      entity.alive = false;
      return;
    }

    if (entityCollidesAt(entity, next, world)) {
      entity.data.inGround = true;
      entity.data.pickupDelayTicks = Math.max(
        entity.data.pickupDelayTicks ?? 0,
        ARROW_PICKUP_DELAY_TICKS,
      );
      entity.velocity = [0, 0, 0];
      return;
    }

    entity.position = next;
  }

  if (entity.position[1] < -64) entity.alive = false;
}

function tickEnderPearlPhysics(entity, { world, dt, player, rules }) {
  if (!world) return;

  entity.velocity[1] = Math.max(
    ENDER_PEARL_TERMINAL_VELOCITY,
    entity.velocity[1] - ENDER_PEARL_GRAVITY * dt,
  );
  const movement = [
    entity.velocity[0] * dt,
    entity.velocity[1] * dt,
    entity.velocity[2] * dt,
  ];
  const distance = Math.hypot(movement[0], movement[1], movement[2]);
  const steps = Math.max(1, Math.ceil(distance / ENDER_PEARL_STEP_DISTANCE));

  for (let step = 0; step < steps && entity.alive !== false; step += 1) {
    const next = [
      entity.position[0] + movement[0] / steps,
      entity.position[1] + movement[1] / steps,
      entity.position[2] + movement[2] / steps,
    ];

    const hit = findEnderPearlLivingHit(entity, world, next);
    if (hit || entityCollidesAt(entity, next, world)) {
      impactEnderPearl(entity, world, player, hit ? next : entity.position, rules);
      return;
    }

    entity.position = next;
  }

  if (entity.position[1] < -64) entity.alive = false;
}

function findEnderPearlLivingHit(pearl, world, nextPosition) {
  let hit = null;
  let hitDistance = Number.POSITIVE_INFINITY;
  world.forEachEntity((entity) => {
    if (
      entity === pearl ||
      entity.id === pearl.data.ownerId ||
      !isLivingEntity(entity)
    ) {
      return;
    }

    const distance = raycastEntityAabb(entity, pearl.position, [
      nextPosition[0] - pearl.position[0],
      nextPosition[1] - pearl.position[1],
      nextPosition[2] - pearl.position[2],
    ], 1);
    if (distance != null && distance < hitDistance) {
      hit = entity;
      hitDistance = distance;
    }
  });
  return hit;
}

function impactEnderPearl(entity, world, player, impactPosition, rules = {}) {
  entity.data.impacted = true;
  entity.alive = false;

  const owner = enderPearlOwner(entity, world, player);
  if (!owner || owner.dead) return false;

  const teleportPosition = findSafeEnderPearlTeleportPosition(world, owner, impactPosition);
  owner.position[0] = teleportPosition[0];
  owner.position[1] = teleportPosition[1];
  owner.position[2] = teleportPosition[2];
  if (owner.velocity) {
    owner.velocity[0] = 0;
    owner.velocity[1] = 0;
    owner.velocity[2] = 0;
  }
  owner.fallDistance = 0;
  owner.damage?.({
    source: "ender_pearl",
    amount: ENDER_PEARL_DAMAGE,
    bypassInvulnerability: true,
  }, rules);
  return true;
}

function enderPearlOwner(entity, world, player) {
  if (entity.data.ownerId === "player") return player ?? null;
  return world?.getEntity?.(entity.data.ownerId) ?? null;
}

function findSafeEnderPearlTeleportPosition(world, owner, impactPosition) {
  const base = [
    Number.isFinite(impactPosition?.[0]) ? impactPosition[0] : 0,
    Number.isFinite(impactPosition?.[1]) ? impactPosition[1] : 0,
    Number.isFinite(impactPosition?.[2]) ? impactPosition[2] : 0,
  ];
  if (!world) return base;

  for (let dy = 0; dy <= 3; dy += 1) {
    const candidate = [base[0], base[1] + dy, base[2]];
    if (!ownerCollidesAt(owner, candidate, world)) return candidate;
  }
  return base;
}

function ownerCollidesAt(owner, position, world) {
  const radius = Math.max(0.1, Number(owner?.radius) || 0.3);
  const height = Math.max(0.5, Number(owner?.height) || 1.8);
  const minX = Math.floor(position[0] - radius);
  const maxX = Math.floor(position[0] + radius);
  const minY = Math.floor(position[1]);
  const maxY = Math.floor(position[1] + height);
  const minZ = Math.floor(position[2] - radius);
  const maxZ = Math.floor(position[2] + radius);
  for (let y = minY; y <= maxY; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (world.isCollidable?.(x, y, z)) return true;
      }
    }
  }
  return false;
}

function findArrowPlayerHit(arrow, player, nextPosition) {
  if (!player || player.dead || arrow.data.ownerId === "player") return false;
  const radius = Math.max(0.1, Number(player.radius) || 0.3);
  const height = Math.max(0.5, Number(player.height) || 1.8);
  const distance = raycastEntityAabb({
    alive: true,
    position: player.position,
    aabb: {
      min: [-radius, 0, -radius],
      max: [radius, height, radius],
    },
  }, arrow.position, [
    nextPosition[0] - arrow.position[0],
    nextPosition[1] - arrow.position[1],
    nextPosition[2] - arrow.position[2],
  ], 1);
  return distance != null;
}

function findArrowLivingHit(arrow, world, nextPosition) {
  let hit = null;
  let hitDistance = Number.POSITIVE_INFINITY;
  world.forEachEntity((entity) => {
    if (
      entity === arrow ||
      entity.id === arrow.data.ownerId ||
      !isLivingEntity(entity)
    ) {
      return;
    }

    const distance = raycastEntityAabb(entity, arrow.position, [
      nextPosition[0] - arrow.position[0],
      nextPosition[1] - arrow.position[1],
      nextPosition[2] - arrow.position[2],
    ], 1);
    if (distance != null && distance < hitDistance) {
      hit = entity;
      hitDistance = distance;
    }
  });
  return hit;
}

function moveEntityAxis(entity, axis, amount, world) {
  if (!world || amount === 0) return false;
  const next = [...entity.position];
  next[axis] += amount;
  if (!entityCollidesAt(entity, next, world)) {
    entity.position = next;
    return false;
  }

  let safe = 0;
  let blocked = 1;
  for (let index = 0; index < 8; index += 1) {
    const t = (safe + blocked) / 2;
    const candidate = [...entity.position];
    candidate[axis] += amount * t;
    if (entityCollidesAt(entity, candidate, world)) blocked = t;
    else safe = t;
  }

  entity.position[axis] += amount * safe;
  entity.velocity[axis] = 0;
  return axis === 1 && amount < 0;
}

function entityCollidesAt(entity, position, world) {
  const aabb = entity.aabb || ITEM_AABB;
  const minX = Math.floor(position[0] + aabb.min[0]);
  const maxX = Math.floor(position[0] + aabb.max[0]);
  const minY = Math.floor(position[1] + aabb.min[1]);
  const maxY = Math.floor(position[1] + aabb.max[1]);
  const minZ = Math.floor(position[2] + aabb.min[2]);
  const maxZ = Math.floor(position[2] + aabb.max[2]);

  for (let y = minY; y <= maxY; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (world.isCollidable(x, y, z)) return true;
      }
    }
  }
  return false;
}

function mergeNearbyItems(entity, { world }) {
  if (!world || entity.alive === false) return;

  world.forEachEntity((other) => {
    if (other === entity || other.type !== EntityType.ITEM || other.alive === false) return;
    const stack = normalizeItemStack(entity.data.stack);
    const otherStack = normalizeItemStack(other.data.stack);
    if (!canStacksMerge(stack, otherStack)) return;

    const dx = other.position[0] - entity.position[0];
    const dy = other.position[1] - entity.position[1];
    const dz = other.position[2] - entity.position[2];
    if (dx * dx + dy * dy + dz * dz > ITEM_MERGE_RADIUS * ITEM_MERGE_RADIUS) return;

    const max = getStackMaxCount(stack);
    const space = max - stack.count;
    if (space <= 0) return;

    const moved = Math.min(space, otherStack.count);
    entity.data.stack = { ...stack, count: stack.count + moved };
    other.data.stack = otherStack.count > moved ? { ...otherStack, count: otherStack.count - moved } : null;
    if (!other.data.stack) other.alive = false;
  });
}

function tryPickupItem(entity, { player }) {
  if (!player || entity.alive === false || (entity.data.pickupDelayTicks ?? 0) > 0) return;
  if (!entityIntersectsPlayer(entity, player)) return;

  const stack = normalizeItemStack(entity.data.stack);
  if (!stack) return;

  const remainder = player.inventory.addStack(stack);
  const acquiredCount = stack.count - (remainder?.count ?? 0);
  if (acquiredCount > 0) {
    player.recordAcquiredItem?.(stack.itemId, acquiredCount);
  }
  entity.data.stack = remainder;
  if (!remainder) entity.alive = false;
}

function tryPickupArrow(entity, { player }) {
  if (!player || entity.alive === false || (entity.data.pickupDelayTicks ?? 0) > 0) return;
  if (entity.data.pickupAllowed === false) return;
  if (!entityIntersectsPlayer(entity, player)) return;

  const arrowStack = createItemStack(ItemId.ARROW, 1);
  const remainder = player.inventory.addStack(arrowStack);
  if (!remainder) {
    player.recordAcquiredItem?.(ItemId.ARROW, 1);
  }
  if (!remainder) entity.alive = false;
}

function entityIntersectsPlayer(entity, player) {
  const aabb = entity.aabb || ITEM_AABB;
  const minX = entity.position[0] + aabb.min[0];
  const maxX = entity.position[0] + aabb.max[0];
  const minY = entity.position[1] + aabb.min[1];
  const maxY = entity.position[1] + aabb.max[1];
  const minZ = entity.position[2] + aabb.min[2];
  const maxZ = entity.position[2] + aabb.max[2];
  return (
    minX < player.position[0] + player.radius &&
    maxX > player.position[0] - player.radius &&
    minY < player.position[1] + player.height &&
    maxY > player.position[1] &&
    minZ < player.position[2] + player.radius &&
    maxZ > player.position[2] - player.radius
  );
}

function colorToRgba(hex, alpha = 1) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex));
  if (!match) return [1, 1, 1, alpha];
  const value = Number.parseInt(match[1], 16);
  return [
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
    alpha,
  ];
}
