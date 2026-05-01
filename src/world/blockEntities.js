import { BlockId } from "./blocks.js";
import {
  createBrewingStandData,
  saveBrewingStandData,
  tickBrewingStandData,
} from "./brewing.js";
import {
  canEnchantItemStack,
  enchantItemStack,
} from "./enchantments.js";
import {
  createFurnaceData,
  saveFurnaceData,
  tickFurnaceData,
} from "./furnace.js";
import {
  normalizeItemStack,
  serializeItemStack,
} from "./inventory.js";

const SPAWNER_MOB_TYPES = Object.freeze(["zombie", "skeleton", "spider"]);

export const BlockEntityType = Object.freeze({
  CHEST: "chest",
  NOOP_TEST: "noop_test",
  FURNACE: "furnace",
  SPAWNER: "spawner",
  ENCHANTING_TABLE: "enchanting_table",
  BREWING_STAND: "brewing_stand",
});

const BLOCK_ENTITY_TYPE_BY_BLOCK = new Map([
  [BlockId.CHEST, BlockEntityType.CHEST],
  [BlockId.FURNACE, BlockEntityType.FURNACE],
  [BlockId.MONSTER_SPAWNER, BlockEntityType.SPAWNER],
  [BlockId.ENCHANTING_TABLE, BlockEntityType.ENCHANTING_TABLE],
  [BlockId.BREWING_STAND, BlockEntityType.BREWING_STAND],
]);

const BLOCK_ENTITY_DEFINITIONS = Object.freeze({
  [BlockEntityType.NOOP_TEST]: Object.freeze({
    create(context) {
      return {
        type: BlockEntityType.NOOP_TEST,
        blockId: context.blockId,
        metadata: context.metadata ?? 0,
        data: {
          ticks: 0,
          interactions: 0,
        },
      };
    },
    tick(entity) {
      entity.data.ticks = (entity.data.ticks ?? 0) + 1;
      return true;
    },
    interact(entity) {
      entity.data.interactions = (entity.data.interactions ?? 0) + 1;
      return false;
    },
    remove() {
      return false;
    },
    save(entity) {
      return {
        ticks: entity.data.ticks ?? 0,
        interactions: entity.data.interactions ?? 0,
      };
    },
    load(payload) {
      return {
        type: BlockEntityType.NOOP_TEST,
        blockId: payload.blockId,
        metadata: payload.metadata ?? 0,
        data: {
          ticks: payload.data?.ticks ?? 0,
          interactions: payload.data?.interactions ?? 0,
        },
      };
    },
  }),
  [BlockEntityType.CHEST]: Object.freeze({
    create(context) {
      return {
        type: BlockEntityType.CHEST,
        blockId: context.blockId,
        metadata: context.metadata ?? 0,
        data: createChestData(context.data),
      };
    },
    tick() {
      return false;
    },
    interact() {
      return false;
    },
    remove() {
      return false;
    },
    save(entity) {
      return saveChestData(entity.data);
    },
    load(payload) {
      return {
        type: BlockEntityType.CHEST,
        blockId: payload.blockId,
        metadata: payload.metadata ?? 0,
        data: createChestData(payload.data),
      };
    },
  }),
  [BlockEntityType.FURNACE]: Object.freeze({
    create(context) {
      return {
        type: BlockEntityType.FURNACE,
        blockId: context.blockId,
        metadata: context.metadata ?? 0,
        data: createFurnaceData(),
      };
    },
    tick(entity) {
      return tickFurnaceData(entity.data);
    },
    interact() {
      return false;
    },
    remove() {
      return false;
    },
    save(entity) {
      return saveFurnaceData(entity.data);
    },
    load(payload) {
      return {
        type: BlockEntityType.FURNACE,
        blockId: payload.blockId,
        metadata: payload.metadata ?? 0,
        data: createFurnaceData(payload.data),
      };
    },
  }),
  [BlockEntityType.SPAWNER]: Object.freeze({
    create(context) {
      return {
        type: BlockEntityType.SPAWNER,
        blockId: context.blockId,
        metadata: context.metadata ?? 0,
        data: createSpawnerData(context.data),
      };
    },
    tick() {
      return false;
    },
    interact() {
      return false;
    },
    remove() {
      return false;
    },
    save(entity) {
      return createSpawnerData(entity.data);
    },
    load(payload) {
      return {
        type: BlockEntityType.SPAWNER,
        blockId: payload.blockId,
        metadata: payload.metadata ?? 0,
        data: createSpawnerData(payload.data),
      };
    },
  }),
  [BlockEntityType.ENCHANTING_TABLE]: Object.freeze({
    create(context) {
      return {
        type: BlockEntityType.ENCHANTING_TABLE,
        blockId: context.blockId,
        metadata: context.metadata ?? 0,
        data: createEnchantingTableData(context.data),
      };
    },
    tick() {
      return false;
    },
    interact(entity, context = {}) {
      const player = context.player;
      const hotbarSlot = Number.isInteger(context.hotbarSlot) ? context.hotbarSlot : 0;
      const stack = player?.inventory?.getHotbarStack?.(hotbarSlot);
      if (!canEnchantItemStack(stack)) return false;
      const cost = Math.max(1, Math.floor(Number(context.levelCost) || 1));
      if (!context.creative && !player.spendExperienceLevels?.(cost)) return false;

      const seed = (context.world?.seed ?? 0) + context.x * 7349 + context.y * 193 + context.z * 3917;
      const enchanted = enchantItemStack(stack, { seed, levelCost: cost });
      if (!enchanted) return false;

      player.inventory.setHotbarStack(hotbarSlot, enchanted);
      entity.data.uses = (entity.data.uses ?? 0) + 1;
      return true;
    },
    remove() {
      return false;
    },
    save(entity) {
      return createEnchantingTableData(entity.data);
    },
    load(payload) {
      return {
        type: BlockEntityType.ENCHANTING_TABLE,
        blockId: payload.blockId,
        metadata: payload.metadata ?? 0,
        data: createEnchantingTableData(payload.data),
      };
    },
  }),
  [BlockEntityType.BREWING_STAND]: Object.freeze({
    create(context) {
      return {
        type: BlockEntityType.BREWING_STAND,
        blockId: context.blockId,
        metadata: context.metadata ?? 0,
        data: createBrewingStandData(context.data),
      };
    },
    tick(entity) {
      return tickBrewingStandData(entity.data);
    },
    interact() {
      return false;
    },
    remove() {
      return false;
    },
    save(entity) {
      return saveBrewingStandData(entity.data);
    },
    load(payload) {
      return {
        type: BlockEntityType.BREWING_STAND,
        blockId: payload.blockId,
        metadata: payload.metadata ?? 0,
        data: createBrewingStandData(payload.data),
      };
    },
  }),
});

export function getBlockEntityTypeForBlock(blockId) {
  return BLOCK_ENTITY_TYPE_BY_BLOCK.get(blockId) || null;
}

export function hasBlockEntity(blockId) {
  return getBlockEntityTypeForBlock(blockId) != null;
}

export function isKnownBlockEntityType(type) {
  return Object.hasOwn(BLOCK_ENTITY_DEFINITIONS, type);
}

export function createBlockEntity(type, context) {
  const definition = getBlockEntityDefinition(type);
  return definition.create(context);
}

export function loadBlockEntity(payload) {
  const definition = getBlockEntityDefinition(payload.type);
  const entity = definition.load(payload);
  entity.type = payload.type;
  entity.blockId = payload.blockId;
  entity.metadata = payload.metadata ?? entity.metadata ?? 0;
  entity.data = entity.data || {};
  return entity;
}

export function saveBlockEntity(entity) {
  const definition = getBlockEntityDefinition(entity.type);
  return {
    type: entity.type,
    blockId: entity.blockId,
    metadata: entity.metadata ?? 0,
    data: definition.save(entity),
  };
}

export function tickBlockEntity(entity, context) {
  return getBlockEntityDefinition(entity.type).tick(entity, context);
}

export function interactBlockEntity(entity, context) {
  return getBlockEntityDefinition(entity.type).interact(entity, context);
}

export function removeBlockEntity(entity, context) {
  return getBlockEntityDefinition(entity.type).remove(entity, context);
}

export const CHEST_SLOT_COUNT = 27;

export function createChestData(data = {}) {
  const sourceSlots = Array.isArray(data?.slots) ? data.slots : [];
  const slots = new Array(CHEST_SLOT_COUNT).fill(null);
  for (let index = 0; index < Math.min(sourceSlots.length, CHEST_SLOT_COUNT); index += 1) {
    slots[index] = normalizeItemStack(sourceSlots[index]);
  }
  return { slots };
}

export function saveChestData(data = {}) {
  return {
    slots: createChestData(data).slots.map((stack) => serializeItemStack(stack)),
  };
}

export function createSpawnerData(data = {}) {
  const mobType = SPAWNER_MOB_TYPES.includes(data?.mobType) ? data.mobType : "zombie";
  return {
    mobType,
    delayTicks: Math.max(0, Math.floor(Number.isFinite(data?.delayTicks) ? data.delayTicks : 20)),
    minDelayTicks: Math.max(0, Math.floor(Number.isFinite(data?.minDelayTicks) ? data.minDelayTicks : 200)),
    maxDelayTicks: Math.max(0, Math.floor(Number.isFinite(data?.maxDelayTicks) ? data.maxDelayTicks : 800)),
    spawnCount: Math.max(1, Math.floor(Number.isFinite(data?.spawnCount) ? data.spawnCount : 4)),
    requiredPlayerRange: Math.max(1, Math.floor(Number.isFinite(data?.requiredPlayerRange) ? data.requiredPlayerRange : 16)),
  };
}

export function createEnchantingTableData(data = {}) {
  return {
    uses: Math.max(0, Math.floor(Number.isFinite(data?.uses) ? data.uses : 0)),
  };
}

function getBlockEntityDefinition(type) {
  const definition = BLOCK_ENTITY_DEFINITIONS[type];
  if (!definition) {
    throw new Error(`Unknown block entity type: ${type}`);
  }
  return definition;
}
