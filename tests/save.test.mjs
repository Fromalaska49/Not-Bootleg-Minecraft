import assert from "node:assert/strict";
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  UnsupportedSaveSchemaError,
  combineSaveParts,
  createNewWorldMetadata,
  createWorld,
  deleteWorld,
  duplicateWorld,
  getStorageStats,
  listWorldMetadata,
  loadChunkSectionRecordsForChunk,
  loadGame,
  loadGameById,
  migrateLegacySave,
  renameWorld,
  recordChunkSectionLoadDeserialization,
  resetStorageStats,
  saveGame,
} from "../src/storage/save.js";
import { BlockId } from "../src/world/blocks.js";
import {
  WORLDGEN_SAVE_COMPATIBILITY_POLICY,
  WORLDGEN_VERSION,
  World,
} from "../src/world/world.js";

const METADATA_STORE_NAME = "worldMetadata";
const PAYLOAD_STORE_NAME = "worldPayloads";
const CHUNK_SECTION_STORE_NAME = "chunkSections";
const LEGACY_STORE_NAME = "saves";

class MemoryLocalStorage {
  constructor() {
    this.values = new Map();
  }

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }

  removeItem(key) {
    this.values.delete(key);
  }

  clear() {
    this.values.clear();
  }
}

class FakeObjectStore {
  constructor(records = []) {
    this.records = new Map(records.map((record) => [record.id, structuredClone(record)]));
    this.getAllCalls = 0;
  }

  get(id) {
    return makeRequest(this.records.has(id) ? structuredClone(this.records.get(id)) : undefined);
  }

  getAll() {
    this.getAllCalls += 1;
    return makeRequest([...this.records.values()].map((record) => structuredClone(record)));
  }

  put(record) {
    this.records.set(record.id, structuredClone(record));
    return makeRequest(record.id);
  }

  delete(id) {
    this.records.delete(id);
    return makeRequest(undefined);
  }

  clear() {
    this.records.clear();
    return makeRequest(undefined);
  }
}

class FakeDatabase {
  constructor(seedStores = {}) {
    this.stores = new Map();
    for (const [name, records] of Object.entries(seedStores)) {
      this.stores.set(name, new FakeObjectStore(records));
    }
    this.objectStoreNames = {
      contains: (name) => this.stores.has(name),
    };
  }

  createObjectStore(name) {
    const store = new FakeObjectStore();
    this.stores.set(name, store);
    return store;
  }

  transaction(storeNames) {
    const transaction = {
      objectStore: (name) => {
        if (!this.stores.has(name)) this.createObjectStore(name);
        return this.stores.get(name);
      },
      abort() {
        this.error = new Error("Transaction aborted.");
        this.onabort?.();
      },
      oncomplete: null,
      onerror: null,
      onabort: null,
      error: null,
      storeNames,
    };

    queueMicrotask(() => transaction.oncomplete?.());
    return transaction;
  }

  close() {}
}

class FakeIndexedDB {
  constructor(seedStores = {}) {
    this.db = new FakeDatabase(seedStores);
  }

  open() {
    const request = {
      result: this.db,
      error: null,
      onupgradeneeded: null,
      onsuccess: null,
      onerror: null,
      onblocked: null,
    };

    queueMicrotask(() => {
      request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  }
}

function makeRequest(result) {
  const request = {
    result: undefined,
    error: null,
    onsuccess: null,
    onerror: null,
  };

  queueMicrotask(() => {
    request.result = result;
    request.onsuccess?.();
  });
  return request;
}

async function flushFakeIndexedDb() {
  await Promise.resolve();
  await Promise.resolve();
}

function sectionIndex(lx, ly, lz) {
  return ly * 16 * 16 + lz * 16 + lx;
}

globalThis.localStorage = new MemoryLocalStorage();

const legacy = {
  id: "custom-world",
  name: "Imported World",
  createdAt: "2026-01-01T00:00:00.000Z",
  savedAt: "2026-01-02T00:00:00.000Z",
  gameMode: "creative",
  difficulty: "peaceful",
  world: {
    seed: 123,
    modifications: [["1,2,3", 4]],
  },
  player: {
    position: [1, 2, 3],
  },
  hotbar: [1, 2, 3],
  selectedSlot: 2,
};

const migrated = migrateLegacySave(legacy, "2026-01-03T00:00:00.000Z");
assert.equal(migrated.metadata.id, "custom-world");
assert.equal(migrated.metadata.name, "Imported World");
assert.equal(migrated.metadata.seed, 123);
assert.equal(migrated.metadata.createdAt, "2026-01-01T00:00:00.000Z");
assert.equal(migrated.metadata.updatedAt, "2026-01-02T00:00:00.000Z");
assert.equal(migrated.metadata.schemaVersion, CURRENT_SAVE_SCHEMA_VERSION);
assert.equal(migrated.metadata.gameMode, "creative");
assert.equal(migrated.metadata.difficulty, "peaceful");
assert.equal(migrated.metadata.keepInventory, false);
assert.equal(migrated.payload.id, "custom-world");
assert.equal(migrated.payload.schemaVersion, CURRENT_SAVE_SCHEMA_VERSION);
assert.deepEqual(migrated.payload.hotbar, [1, 2, 3]);
assert.equal(migrated.payload.selectedSlot, 2);

const combined = combineSaveParts(migrated);
assert.equal(combined.id, "custom-world");
assert.equal(combined.schemaVersion, CURRENT_SAVE_SCHEMA_VERSION);
assert.equal(combined.savedAt, "2026-01-02T00:00:00.000Z");
assert.equal(combined.gameMode, "creative");
assert.equal(combined.difficulty, "peaceful");
assert.equal(combined.keepInventory, false);

const versionedWorld = new World(987);
const versionedWorldData = versionedWorld.serialize();
assert.equal(versionedWorldData.worldgenVersion, WORLDGEN_VERSION);
assert.equal(versionedWorldData.worldgenSaveCompatibilityPolicy, WORLDGEN_SAVE_COMPATIBILITY_POLICY);
assert.equal(versionedWorldData.terrainQuality, "balanced");
assert.deepEqual(versionedWorldData.worldgenSettings, { terrainQuality: "balanced" });

const importedLegacyWorld = new World(111);
importedLegacyWorld.import({ seed: 111 });
assert.equal(importedLegacyWorld.loadedWorldgenVersion, WORLDGEN_VERSION);
assert.equal(importedLegacyWorld.loadedWorldgenSaveCompatibilityPolicy, WORLDGEN_SAVE_COMPATIBILITY_POLICY);
assert.equal(importedLegacyWorld.terrainQuality, "balanced");

const importedQualityWorld = new World(222);
importedQualityWorld.import({ seed: 222, terrainQuality: "low" });
assert.equal(importedQualityWorld.terrainQuality, "low");

const payloadVersionWins = combineSaveParts({
  metadata: {
    id: "payload-version-wins",
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    seed: 987,
    worldgenVersion: 1,
    worldgenSaveCompatibilityPolicy: "legacy-policy",
  },
  payload: {
    id: "payload-version-wins",
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    world: versionedWorldData,
  },
});
assert.equal(payloadVersionWins.metadata.worldgenVersion, WORLDGEN_VERSION);
assert.equal(payloadVersionWins.metadata.worldgenSaveCompatibilityPolicy, WORLDGEN_SAVE_COMPATIBILITY_POLICY);

const creativeMetadata = createNewWorldMetadata({
  name: "Creative World",
  seed: 456,
  gameMode: "creative",
  difficulty: "peaceful",
  keepInventory: true,
  terrainQuality: "low",
});
assert.equal(creativeMetadata.gameMode, "creative");
assert.equal(creativeMetadata.difficulty, "peaceful");
assert.equal(creativeMetadata.keepInventory, true);
assert.equal(creativeMetadata.terrainQuality, "low");
assert.equal(creativeMetadata.worldgenVersion, WORLDGEN_VERSION);
assert.equal(creativeMetadata.worldgenSaveCompatibilityPolicy, WORLDGEN_SAVE_COMPATIBILITY_POLICY);

const normalizedMetadata = createNewWorldMetadata({
  gameMode: "spectator",
  difficulty: "nightmare",
});
assert.equal(normalizedMetadata.gameMode, "survival");
assert.equal(normalizedMetadata.difficulty, "normal");
assert.equal(normalizedMetadata.keepInventory, false);

assert.throws(() => combineSaveParts({
  metadata: {
    id: "future",
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION + 1,
  },
  payload: {
    id: "future",
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION + 1,
  },
}), UnsupportedSaveSchemaError);

delete globalThis.indexedDB;
globalThis.localStorage.clear();
resetStorageStats();

const localWorld = new World(321);
assert.equal(localWorld.setBlock(2, 20, 3, BlockId.TORCH, 5), true);
await saveGame({
  world: localWorld,
  player: { serialize: () => ({ position: [2, 21, 3] }) },
  hotbar: [],
  selectedSlot: 0,
  gameMode: "creative",
  difficulty: "peaceful",
  keepInventory: true,
});
let storageStats = getStorageStats();
assert.equal(storageStats.saveRequests, 1);
assert.equal(storageStats.saveBatches, 1);
assert.equal(storageStats.saveLastChunkRecords, 1);
assert.equal(storageStats.saveSerializedRecords, 1);
assert.ok(storageStats.saveLastSerializedBytes > 0);
assert.equal(storageStats.saveSerializedBytes, storageStats.saveLastSerializedBytes);
assert.ok(storageStats.saveLargestSerializedBytes >= storageStats.saveLastSerializedBytes);
assert.equal(storageStats.saveInFlightWrites, 0);
assert.equal(storageStats.saveAcknowledgedRecords, 1);
assert.equal(storageStats.saveLastAcknowledgedRecords, 1);
assert.equal(storageStats.localStorageWriteBatches, 1);
assert.equal(storageStats.localStorageWriteRecords, 1);
assert.ok(storageStats.saveLastSerializationMs >= 0);
assert.ok(storageStats.saveLargestSerializationMs >= storageStats.saveLastSerializationMs);
assert.equal(storageStats.saveLastAsyncWriteMs, 0);
assert.ok(storageStats.saveLastSyncWriteMs >= 0);
assert.ok(storageStats.lastSyncStorageStepMs >= 0);
assert.ok(storageStats.frameSyncStorageStepMs >= 0);
assert.ok(storageStats.localJsonStringifyCount > 0);

const localLoaded = await loadGame();
assert.equal(localLoaded.world.seed, 321);
assert.equal(localLoaded.world.worldgenVersion, WORLDGEN_VERSION);
assert.equal(localLoaded.world.worldgenSaveCompatibilityPolicy, WORLDGEN_SAVE_COMPATIBILITY_POLICY);
assert.equal(localLoaded.world.terrainQuality, "balanced");
assert.equal(localLoaded.metadata.terrainQuality, "balanced");
assert.equal(localLoaded.metadata.worldgenVersion, WORLDGEN_VERSION);
assert.equal(localLoaded.metadata.worldgenSaveCompatibilityPolicy, WORLDGEN_SAVE_COMPATIBILITY_POLICY);
assert.equal(localLoaded.gameMode, "creative");
assert.equal(localLoaded.difficulty, "peaceful");
assert.equal(localLoaded.keepInventory, true);
assert.equal(localLoaded.world.chunkSections.length, 0);

const localChunkSections = await loadChunkSectionRecordsForChunk({
  worldId: "default",
  cx: 0,
  cz: 0,
});
assert.equal(localChunkSections.length, 1);
storageStats = getStorageStats();
assert.equal(storageStats.chunkLoadRequests, 1);
assert.equal(storageStats.chunkLoadInFlight, 0);
assert.equal(storageStats.chunkLoadLocalReads, 1);
assert.equal(storageStats.chunkLoadReadStarts, 1);
assert.equal(storageStats.chunkLoadRecords, 1);
assert.equal(storageStats.chunkLoadLargestBatchRecords, 1);
assert.ok(storageStats.chunkLoadLargestReadMs >= storageStats.chunkLoadLastReadMs);
assert.equal(storageStats.chunkLoadLastAsyncWaitMs, 0);
assert.ok(storageStats.chunkLoadLastSyncReadMs >= 0);
recordChunkSectionLoadDeserialization({ records: 1, elapsedMs: 2.5 });
storageStats = getStorageStats();
assert.equal(storageStats.chunkLoadApplyBatches, 1);
assert.equal(storageStats.chunkLoadAppliedRecords, 1);
assert.equal(storageStats.chunkLoadLastAppliedRecords, 1);
assert.equal(storageStats.chunkLoadLastDeserializeMs, 2.5);
assert.equal(storageStats.chunkLoadLargestDeserializeMs, 2.5);
assert.equal(storageStats.lastSyncStorageStepMs, 2.5);
assert.ok(storageStats.largestSyncStorageStepMs >= 2.5);
assert.ok(storageStats.localJsonParseCount > 0);
const localRestored = new World(localLoaded.world.seed);
localRestored.loadChunkSectionRecords(localChunkSections);
assert.deepEqual(localRestored.getBlockState(2, 20, 3), {
  id: BlockId.TORCH,
  metadata: 5,
});

const budgetWorld = new World(654);
assert.equal(budgetWorld.setBlock(1, 20, 1, BlockId.TORCH, 1), true);
assert.equal(budgetWorld.setBlock(1, 40, 1, BlockId.TORCH, 2), true);
assert.equal(budgetWorld.getChunkLifecycleStats().queues.saving, 2);
await saveGame({
  world: budgetWorld,
  player: { serialize: () => ({ position: [1, 21, 1] }) },
  hotbar: [],
  selectedSlot: 0,
  gameMode: "creative",
  difficulty: "peaceful",
  keepInventory: true,
  worldId: "budget-test",
  maxChunkSectionRecords: 1,
});
assert.equal(budgetWorld.getChunkLifecycleStats().queues.saving, 1);
assert.equal((await loadChunkSectionRecordsForChunk({
  worldId: "budget-test",
  cx: 0,
  cz: 0,
})).length, 1);
await saveGame({
  world: budgetWorld,
  player: { serialize: () => ({ position: [1, 21, 1] }) },
  hotbar: [],
  selectedSlot: 0,
  gameMode: "creative",
  difficulty: "peaceful",
  keepInventory: true,
  worldId: "budget-test",
  maxChunkSectionRecords: 1,
});
assert.equal(budgetWorld.getChunkLifecycleStats().queues.saving, 0);
assert.equal((await loadChunkSectionRecordsForChunk({
  worldId: "budget-test",
  cx: 0,
  cz: 0,
})).length, 2);

const cleanupPrioritySaveWorld = new World(6550);
assert.equal(cleanupPrioritySaveWorld.setBlock(1, 20, 1, BlockId.TORCH, 1), true);
assert.equal(cleanupPrioritySaveWorld.setBlock(33, 20, 1, BlockId.TORCH, 1), true);
await saveGame({
  world: cleanupPrioritySaveWorld,
  player: { serialize: () => ({ position: [1, 21, 1] }) },
  hotbar: [],
  selectedSlot: 0,
  gameMode: "creative",
  difficulty: "peaceful",
  keepInventory: true,
  worldId: "cleanup-priority-save",
  maxChunkSectionRecords: 1,
  priorityChunkKeys: new Set(["2,0"]),
});
assert.equal(cleanupPrioritySaveWorld.getChunkLifecycleStats().queues.saving, 1);
assert.equal(cleanupPrioritySaveWorld.getSaveStats().retainedCleanupSerializedRecords, 1);
assert.equal(cleanupPrioritySaveWorld.getSaveStats().retainedCleanupAcknowledgedRecords, 1);
assert.equal(cleanupPrioritySaveWorld.getSaveStats().retainedCleanupEvictableChunks, 1);
assert.equal((await loadChunkSectionRecordsForChunk({
  worldId: "cleanup-priority-save",
  cx: 2,
  cz: 0,
})).length, 1);
assert.equal((await loadChunkSectionRecordsForChunk({
  worldId: "cleanup-priority-save",
  cx: 0,
  cz: 0,
})).length, 0);

const serializationBudgetWorld = new World(655);
assert.equal(serializationBudgetWorld.setBlock(1, 20, 1, BlockId.TORCH, 1), true);
assert.equal(serializationBudgetWorld.setBlock(1, 40, 1, BlockId.TORCH, 2), true);
assert.equal(serializationBudgetWorld.setBlock(1, 60, 1, BlockId.TORCH, 3), true);
const syncedSectionYs = [];
const originalSyncChunkSectionRecord = serializationBudgetWorld.syncChunkSectionRecord.bind(serializationBudgetWorld);
serializationBudgetWorld.syncChunkSectionRecord = (chunk, sy) => {
  syncedSectionYs.push(sy);
  return originalSyncChunkSectionRecord(chunk, sy);
};
const budgetedRecords = serializationBudgetWorld.serializeDirtyChunkSectionRecords({
  worldId: "serialization-budget",
  maxRecords: 1,
});
assert.equal(budgetedRecords.length, 1);
assert.equal(syncedSectionYs.length, 1);
assert.equal(serializationBudgetWorld.getSaveStats().serializedRecords, 1);
assert.ok(serializationBudgetWorld.getSaveStats().serializedBytes > 0);
assert.ok(serializationBudgetWorld.getSaveStats().largestSerializationStepMs >= 0);
assert.equal(serializationBudgetWorld.getChunkLifecycleStats().queues.saving, 2);
assert.equal(serializationBudgetWorld.getChunkLifecycleStats().queues.savingInFlight, 1);

serializationBudgetWorld.markChunkSectionRecordsSaveFailed(budgetedRecords);
assert.equal(serializationBudgetWorld.getChunkLifecycleStats().queues.saving, 3);
assert.equal(serializationBudgetWorld.getChunkLifecycleStats().queues.savingInFlight, 0);
assert.equal(serializationBudgetWorld.getSaveStats().failedRecords, 1);
assert.equal(serializationBudgetWorld.getSaveStats().retryRecords, 1);

const byteBudgetRecords = serializationBudgetWorld.serializeDirtyChunkSectionRecords({
  worldId: "serialization-byte-budget",
  maxRecords: 3,
  maxBytes: 1,
});
assert.equal(byteBudgetRecords.length, 1);
assert.equal(serializationBudgetWorld.getChunkLifecycleStats().queues.saving, 2);
assert.equal(serializationBudgetWorld.getChunkLifecycleStats().queues.savingInFlight, 1);
serializationBudgetWorld.markChunkSectionRecordsSaved(byteBudgetRecords);

const inFlightSaveWorld = new World(658);
assert.equal(inFlightSaveWorld.setBlock(1, 20, 1, BlockId.TORCH, 1), true);
assert.equal(inFlightSaveWorld.setBlock(1, 40, 1, BlockId.TORCH, 2), true);
assert.equal(inFlightSaveWorld.setBlock(1, 60, 1, BlockId.TORCH, 3), true);
const firstInFlightRecords = inFlightSaveWorld.serializeDirtyChunkSectionRecords({
  worldId: "in-flight-save",
  maxRecords: 1,
});
assert.equal(firstInFlightRecords.length, 1);
const secondInFlightRecords = inFlightSaveWorld.serializeDirtyChunkSectionRecords({
  worldId: "in-flight-save",
  maxRecords: 3,
});
assert.equal(secondInFlightRecords.length, 2);
assert.equal(
  secondInFlightRecords.some((record) => record.sy === firstInFlightRecords[0].sy),
  false,
);
assert.equal(inFlightSaveWorld.getChunkLifecycleStats().queues.saving, 0);
assert.equal(inFlightSaveWorld.getChunkLifecycleStats().queues.savingInFlight, 3);
inFlightSaveWorld.markChunkSectionRecordsSaved([...firstInFlightRecords, ...secondInFlightRecords]);
assert.equal(inFlightSaveWorld.getChunkLifecycleStats().queues.savingInFlight, 0);

const failingSaveWorld = new World(657);
assert.equal(failingSaveWorld.setBlock(1, 20, 1, BlockId.TORCH, 1), true);
await assert.rejects(() => saveGame({
  world: failingSaveWorld,
  player: { serialize: () => { throw new Error("player serialize failed"); } },
  hotbar: [],
  selectedSlot: 0,
  gameMode: "creative",
  difficulty: "peaceful",
  keepInventory: true,
  worldId: "failing-save",
  maxChunkSectionRecords: 1,
}), /player serialize failed/);
assert.equal(failingSaveWorld.getChunkLifecycleStats().queues.saving, 1);
assert.equal(failingSaveWorld.getChunkLifecycleStats().queues.savingInFlight, 0);
assert.equal(failingSaveWorld.getSaveStats().failedRecords, 1);
assert.equal(failingSaveWorld.getSaveStats().retryRecords, 1);

const staleSaveWorld = new World(656);
assert.equal(staleSaveWorld.setBlock(1, 20, 1, BlockId.TORCH, 1), true);
const staleRecords = staleSaveWorld.serializeDirtyChunkSectionRecords({
  worldId: "stale-save",
  maxRecords: 1,
});
assert.equal(staleRecords.length, 1);
assert.equal(staleSaveWorld.setBlock(2, 20, 1, BlockId.STONE), true);
staleSaveWorld.markChunkSectionRecordsSaved(staleRecords);
assert.equal(staleSaveWorld.getChunkLifecycleStats().queues.saving, 1);
assert.equal(staleSaveWorld.getChunk(0, 0).getSection(1).saveDirty, true);
assert.equal(staleSaveWorld.getSaveStats().staleRecords, 1);
const currentRecords = staleSaveWorld.serializeDirtyChunkSectionRecords({
  worldId: "stale-save",
  maxRecords: 1,
});
assert.equal(currentRecords.length, 1);
assert.equal(currentRecords[0].blocks[sectionIndex(2, 4, 1)], BlockId.STONE);
staleSaveWorld.markChunkSectionRecordsSaved(currentRecords);
assert.equal(staleSaveWorld.getChunkLifecycleStats().queues.saving, 0);

const firstMetadata = await createWorld({
  name: "First Local",
  seed: 111,
  gameMode: "survival",
  difficulty: "normal",
});
const secondMetadata = await createWorld({
  name: "Second Local",
  seed: 222,
  gameMode: "creative",
  difficulty: "peaceful",
});
let localWorlds = await listWorldMetadata();
assert.equal(localWorlds.some((metadata) => metadata.id === firstMetadata.id), true);
assert.equal(localWorlds.some((metadata) => metadata.id === secondMetadata.id), true);
assert.equal((await loadGameById(secondMetadata.id)).world.seed, 222);

const renamed = await renameWorld(secondMetadata.id, "Renamed Local");
assert.equal(renamed.name, "Renamed Local");
assert.equal((await loadGameById(secondMetadata.id)).metadata.name, "Renamed Local");

const duplicated = await duplicateWorld(secondMetadata.id);
assert.notEqual(duplicated.id, secondMetadata.id);
assert.equal((await loadGameById(duplicated.id)).world.seed, 222);

assert.equal(await deleteWorld(secondMetadata.id), true);
localWorlds = await listWorldMetadata();
assert.equal(localWorlds.some((metadata) => metadata.id === secondMetadata.id), false);

const fakeIndexedDb = new FakeIndexedDB({
  [METADATA_STORE_NAME]: [{
    id: "custom-world",
    name: "Indexed World",
    seed: 777,
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-02T00:00:00.000Z",
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    gameMode: "survival",
    difficulty: "normal",
    keepInventory: true,
  }],
  [PAYLOAD_STORE_NAME]: [{
    id: "custom-world",
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    world: {
      seed: 777,
      chunkSections: [],
    },
    player: {
      position: [4, 5, 6],
    },
    hotbar: [9],
    selectedSlot: 1,
  }],
  [CHUNK_SECTION_STORE_NAME]: [{
    id: "custom-world:overworld:0,0,0",
    worldId: "custom-world",
    dimensionId: "overworld",
    cx: 0,
    cz: 0,
    sy: 0,
  }, {
    id: "other-world:overworld:0,0,0",
    worldId: "other-world",
    dimensionId: "overworld",
    cx: 8,
    cz: 8,
    sy: 0,
  }],
  [LEGACY_STORE_NAME]: [],
});
globalThis.indexedDB = fakeIndexedDb;

const loaded = await loadGame();
assert.equal(loaded.id, "custom-world");
assert.equal(loaded.metadata.id, "custom-world");
assert.equal(loaded.schemaVersion, CURRENT_SAVE_SCHEMA_VERSION);
assert.equal(loaded.world.seed, 777);
assert.deepEqual(loaded.hotbar, [9]);
assert.equal(loaded.selectedSlot, 1);
assert.equal(loaded.keepInventory, true);
assert.equal(loaded.world.chunkSections.length, 0);
assert.equal(fakeIndexedDb.db.stores.get(CHUNK_SECTION_STORE_NAME).getAllCalls, 0);

resetStorageStats();
const indexedChunkSections = await loadChunkSectionRecordsForChunk({
  worldId: "custom-world",
  cx: 0,
  cz: 0,
});
assert.equal(indexedChunkSections.length, 1);
assert.equal(indexedChunkSections[0].worldId, "custom-world");
storageStats = getStorageStats();
assert.equal(storageStats.chunkLoadRequests, 1);
assert.equal(storageStats.chunkLoadInFlight, 0);
assert.equal(storageStats.chunkLoadIndexedReads, 1);
assert.equal(storageStats.chunkLoadReadStarts, 1);
assert.equal(storageStats.chunkLoadRecords, 1);
assert.equal(storageStats.chunkLoadLargestBatchRecords, 1);
assert.ok(storageStats.chunkLoadLastAsyncWaitMs >= 0);
assert.equal(storageStats.chunkLoadLastSyncReadMs, 0);

const indexedCreated = await createWorld({
  name: "Indexed Created",
  seed: 888,
  gameMode: "creative",
  difficulty: "peaceful",
});
assert.equal((await loadGameById(indexedCreated.id)).world.seed, 888);

const indexedRenamed = await renameWorld(indexedCreated.id, "Indexed Renamed");
assert.equal(indexedRenamed.name, "Indexed Renamed");
assert.equal((await loadGameById(indexedCreated.id)).metadata.name, "Indexed Renamed");

const indexedDuplicate = await duplicateWorld("custom-world");
assert.notEqual(indexedDuplicate.id, "custom-world");
const duplicateSections = await loadChunkSectionRecordsForChunk({
  worldId: indexedDuplicate.id,
  cx: 0,
  cz: 0,
});
assert.equal(duplicateSections.length, 1);
assert.equal(duplicateSections[0].worldId, indexedDuplicate.id);

const chunkGetAllCallsBeforeList = fakeIndexedDb.db.stores.get(CHUNK_SECTION_STORE_NAME).getAllCalls;
const payloadGetAllCallsBeforeList = fakeIndexedDb.db.stores.get(PAYLOAD_STORE_NAME).getAllCalls;
const indexedWorlds = await listWorldMetadata();
assert.equal(indexedWorlds.some((metadata) => metadata.id === indexedCreated.id), true);
assert.equal(indexedWorlds.some((metadata) => metadata.id === indexedDuplicate.id), true);
assert.equal(fakeIndexedDb.db.stores.get(CHUNK_SECTION_STORE_NAME).getAllCalls, chunkGetAllCallsBeforeList);
assert.equal(fakeIndexedDb.db.stores.get(PAYLOAD_STORE_NAME).getAllCalls, payloadGetAllCallsBeforeList);
storageStats = getStorageStats();
assert.ok(storageStats.worldListRequests > 0);
assert.ok(storageStats.worldListRecords >= 2);
assert.ok(storageStats.worldListLargestReadMs >= storageStats.worldListLastReadMs);

assert.equal(await deleteWorld("custom-world"), true);
await flushFakeIndexedDb();
assert.equal(fakeIndexedDb.db.stores.get(METADATA_STORE_NAME).records.has("custom-world"), false);
assert.equal(fakeIndexedDb.db.stores.get(PAYLOAD_STORE_NAME).records.has("custom-world"), false);
assert.equal(fakeIndexedDb.db.stores.get(CHUNK_SECTION_STORE_NAME).records.has("custom-world:overworld:0,0,0"), false);
assert.equal(fakeIndexedDb.db.stores.get(CHUNK_SECTION_STORE_NAME).records.has("other-world:overworld:0,0,0"), true);

console.log("save tests ok");
