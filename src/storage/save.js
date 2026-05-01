import { CHUNK_SECTION_COUNT, CHUNK_SECTION_SAVES_PER_BATCH } from "../core/config.js";
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_GAME_MODE,
  DEFAULT_KEEP_INVENTORY,
  normalizeDifficulty,
  normalizeGameMode,
  normalizeKeepInventory,
} from "../world/gameRules.js";
import {
  DEFAULT_TERRAIN_QUALITY,
  normalizeTerrainQuality,
  WORLDGEN_SAVE_COMPATIBILITY_POLICY,
  WORLDGEN_VERSION,
} from "../world/world.js";

const DB_NAME = "voxel-test";
const DB_VERSION = 3;
const LEGACY_STORE_NAME = "saves";
const METADATA_STORE_NAME = "worldMetadata";
const PAYLOAD_STORE_NAME = "worldPayloads";
const CHUNK_SECTION_STORE_NAME = "chunkSections";
const DEFAULT_WORLD_ID = "default";
const DEFAULT_DIMENSION_ID = "overworld";
const DEFAULT_WORLD_NAME = "New World";
const LEGACY_SAVE_KEY = "voxel-test-save-v1";
const METADATA_SAVE_KEY = "voxel-test-world-metadata-v1";
const PAYLOAD_SAVE_KEY = "voxel-test-world-payload-v1";
const LOCAL_CHUNK_SECTION_INDEX_KEY = "voxel-test-chunk-section-index-v1";
const LOCAL_CHUNK_SECTION_KEY_PREFIX = "voxel-test-chunk-section-v1:";
const LOCAL_WORLD_INDEX_KEY = "voxel-test-world-index-v1";
const LOCAL_WORLD_METADATA_KEY_PREFIX = "voxel-test-world-metadata-v1:";
const LOCAL_WORLD_PAYLOAD_KEY_PREFIX = "voxel-test-world-payload-v1:";

export const CURRENT_SAVE_SCHEMA_VERSION = 1;

export class UnsupportedSaveSchemaError extends Error {
  constructor(schemaVersion) {
    super(`Save schema ${schemaVersion} is newer than supported schema ${CURRENT_SAVE_SCHEMA_VERSION}.`);
    this.name = "UnsupportedSaveSchemaError";
    this.schemaVersion = schemaVersion;
  }
}

const SAVE_MIGRATIONS = Object.freeze({
  0: (parts) => normalizeSaveParts(parts),
  // Future migrations should be keyed by their source schema version.
});

function createStorageStats() {
  return {
    saveRequests: 0,
    saveBatches: 0,
    saveSerializedRecords: 0,
    saveSerializedBytes: 0,
    saveLastSerializedBytes: 0,
    saveLargestSerializedBytes: 0,
    saveLastChunkRecords: 0,
    saveLargestBatchRecords: 0,
    saveLastBudget: 0,
    saveLastByteBudget: 0,
    saveLastTimeBudgetMs: 0,
    saveLargestSerializationStepMs: 0,
    saveLastMetadataReadMs: 0,
    saveLargestMetadataReadMs: 0,
    saveLastMetadataReadStartedAtMs: 0,
    saveLastMetadataReadAsyncWaitMs: 0,
    saveLargestMetadataReadAsyncWaitMs: 0,
    saveLastMetadataReadSyncMs: 0,
    saveLargestMetadataReadSyncMs: 0,
    saveLastChunkSerializeMs: 0,
    saveLargestChunkSerializeMs: 0,
    saveLastMetadataSerializeMs: 0,
    saveLargestMetadataSerializeMs: 0,
    saveLastSerializationMs: 0,
    saveLargestSerializationMs: 0,
    saveLastWriteStartedAtMs: 0,
    saveLastWriteMs: 0,
    saveLargestWriteMs: 0,
    saveLastAsyncWriteMs: 0,
    saveLargestAsyncWriteMs: 0,
    saveLastSyncWriteMs: 0,
    saveLargestSyncWriteMs: 0,
    indexedDbWriteBatches: 0,
    indexedDbWriteRecords: 0,
    indexedDbWriteFailures: 0,
    saveInFlightWrites: 0,
    saveWriteRetries: 0,
    saveRetryRecords: 0,
    saveAcknowledgedRecords: 0,
    saveLastAcknowledgedRecords: 0,
    saveFailedRecords: 0,
    localStorageWriteBatches: 0,
    localStorageWriteRecords: 0,
    writeFallbacks: 0,
    chunkLoadRequests: 0,
    chunkLoadInFlight: 0,
    chunkLoadRecords: 0,
    chunkLoadReadStarts: 0,
    chunkLoadLastReadStartedAtMs: 0,
    chunkLoadLastRecords: 0,
    chunkLoadLargestBatchRecords: 0,
    chunkLoadLastReadMs: 0,
    chunkLoadLargestReadMs: 0,
    chunkLoadLastAsyncWaitMs: 0,
    chunkLoadLargestAsyncWaitMs: 0,
    chunkLoadLastSyncReadMs: 0,
    chunkLoadLargestSyncReadMs: 0,
    chunkLoadApplyBatches: 0,
    chunkLoadAppliedRecords: 0,
    chunkLoadLastAppliedRecords: 0,
    chunkLoadLastDeserializeMs: 0,
    chunkLoadLargestDeserializeMs: 0,
    chunkLoadIndexedReads: 0,
    chunkLoadLocalReads: 0,
    chunkLoadFallbacks: 0,
    localJsonParseCount: 0,
    localJsonParseBytes: 0,
    localJsonParseFailures: 0,
    localJsonLastParseMs: 0,
    localJsonLargestParseMs: 0,
    localJsonStringifyCount: 0,
    localJsonStringifyBytes: 0,
    localJsonLastStringifyMs: 0,
    localJsonLargestStringifyMs: 0,
    worldListRequests: 0,
    worldListRecords: 0,
    worldListLastReadStartedAtMs: 0,
    worldListLastReadMs: 0,
    worldListLargestReadMs: 0,
    worldListLastAsyncWaitMs: 0,
    worldListLargestAsyncWaitMs: 0,
    worldListLastSyncReadMs: 0,
    worldListLargestSyncReadMs: 0,
    lastSyncStorageStepMs: 0,
    largestSyncStorageStepMs: 0,
    frameSyncStorageStepMs: 0,
    frameSyncStorageSteps: 0,
    lastAsyncStorageWaitMs: 0,
    largestAsyncStorageWaitMs: 0,
  };
}

const storageStats = createStorageStats();

export function getStorageStats() {
  return { ...storageStats };
}

export function resetStorageStats() {
  Object.assign(storageStats, createStorageStats());
}

export function beginStorageFrameStats() {
  storageStats.frameSyncStorageStepMs = 0;
  storageStats.frameSyncStorageSteps = 0;
}

export function recordChunkSectionLoadDeserialization({
  records = 0,
  elapsedMs = 0,
} = {}) {
  const recordCount = Math.max(0, Math.floor(Number(records) || 0));
  const elapsed = Math.max(0, Number(elapsedMs) || 0);
  storageStats.chunkLoadApplyBatches += 1;
  storageStats.chunkLoadLastAppliedRecords = recordCount;
  storageStats.chunkLoadAppliedRecords += recordCount;
  storageStats.chunkLoadLastDeserializeMs = elapsed;
  storageStats.chunkLoadLargestDeserializeMs = Math.max(
    storageStats.chunkLoadLargestDeserializeMs,
    elapsed,
  );
  storageStats.largestSyncStorageStepMs = Math.max(
    storageStats.largestSyncStorageStepMs,
    elapsed,
  );
  recordStorageSyncStep(elapsed);
}

function storageNowMs() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function recordDuration(lastKey, largestKey, startedAt) {
  const elapsed = Math.max(0, storageNowMs() - startedAt);
  storageStats[lastKey] = elapsed;
  storageStats[largestKey] = Math.max(storageStats[largestKey] ?? 0, elapsed);
  return elapsed;
}

function recordSyncDuration(lastKey, largestKey, startedAt) {
  const elapsed = recordDuration(lastKey, largestKey, startedAt);
  recordStorageSyncStep(elapsed);
  return elapsed;
}

function recordAsyncDuration(lastKey, largestKey, startedAt) {
  const elapsed = recordDuration(lastKey, largestKey, startedAt);
  storageStats.lastAsyncStorageWaitMs = elapsed;
  storageStats.largestAsyncStorageWaitMs = Math.max(
    storageStats.largestAsyncStorageWaitMs,
    elapsed,
  );
  return elapsed;
}

function recordStorageSyncStep(elapsedMs) {
  const elapsed = Math.max(0, Number(elapsedMs) || 0);
  storageStats.lastSyncStorageStepMs = elapsed;
  storageStats.largestSyncStorageStepMs = Math.max(
    storageStats.largestSyncStorageStepMs,
    elapsed,
  );
  storageStats.frameSyncStorageStepMs = Math.max(
    storageStats.frameSyncStorageStepMs,
    elapsed,
  );
  storageStats.frameSyncStorageSteps += elapsed > 0 ? 1 : 0;
}

function recordChunkLoadReadStart(startedAt) {
  storageStats.chunkLoadReadStarts += 1;
  storageStats.chunkLoadLastReadStartedAtMs = Math.max(0, Number(startedAt) || 0);
}

function recordChunkLoadSyncRead(startedAt) {
  const elapsed = recordSyncDuration("chunkLoadLastReadMs", "chunkLoadLargestReadMs", startedAt);
  storageStats.chunkLoadLastSyncReadMs = elapsed;
  storageStats.chunkLoadLargestSyncReadMs = Math.max(
    storageStats.chunkLoadLargestSyncReadMs,
    elapsed,
  );
  storageStats.chunkLoadLastAsyncWaitMs = 0;
  return elapsed;
}

function recordChunkLoadAsyncRead(startedAt) {
  const elapsed = recordAsyncDuration("chunkLoadLastReadMs", "chunkLoadLargestReadMs", startedAt);
  storageStats.chunkLoadLastAsyncWaitMs = elapsed;
  storageStats.chunkLoadLargestAsyncWaitMs = Math.max(
    storageStats.chunkLoadLargestAsyncWaitMs,
    elapsed,
  );
  storageStats.chunkLoadLastSyncReadMs = 0;
  return elapsed;
}

function recordSaveMetadataRead(startedAt, { sync = false } = {}) {
  storageStats.saveLastMetadataReadStartedAtMs = Math.max(0, Number(startedAt) || 0);
  if (sync) {
    const elapsed = recordSyncDuration("saveLastMetadataReadMs", "saveLargestMetadataReadMs", startedAt);
    storageStats.saveLastMetadataReadSyncMs = elapsed;
    storageStats.saveLargestMetadataReadSyncMs = Math.max(
      storageStats.saveLargestMetadataReadSyncMs,
      elapsed,
    );
    storageStats.saveLastMetadataReadAsyncWaitMs = 0;
    return elapsed;
  }

  const elapsed = recordAsyncDuration("saveLastMetadataReadMs", "saveLargestMetadataReadMs", startedAt);
  storageStats.saveLastMetadataReadAsyncWaitMs = elapsed;
  storageStats.saveLargestMetadataReadAsyncWaitMs = Math.max(
    storageStats.saveLargestMetadataReadAsyncWaitMs,
    elapsed,
  );
  storageStats.saveLastMetadataReadSyncMs = 0;
  return elapsed;
}

function recordSaveSyncWrite(startedAt) {
  storageStats.saveLastWriteStartedAtMs = Math.max(0, Number(startedAt) || 0);
  const elapsed = recordSyncDuration("saveLastWriteMs", "saveLargestWriteMs", startedAt);
  storageStats.saveLastSyncWriteMs = elapsed;
  storageStats.saveLargestSyncWriteMs = Math.max(storageStats.saveLargestSyncWriteMs, elapsed);
  storageStats.saveLastAsyncWriteMs = 0;
  return elapsed;
}

function recordSaveAsyncWrite(startedAt) {
  storageStats.saveLastWriteStartedAtMs = Math.max(0, Number(startedAt) || 0);
  const elapsed = recordAsyncDuration("saveLastWriteMs", "saveLargestWriteMs", startedAt);
  storageStats.saveLastAsyncWriteMs = elapsed;
  storageStats.saveLargestAsyncWriteMs = Math.max(storageStats.saveLargestAsyncWriteMs, elapsed);
  storageStats.saveLastSyncWriteMs = 0;
  return elapsed;
}

function recordWorldListRead(startedAt, { sync = false } = {}) {
  storageStats.worldListLastReadStartedAtMs = Math.max(0, Number(startedAt) || 0);
  if (sync) {
    const elapsed = recordSyncDuration("worldListLastReadMs", "worldListLargestReadMs", startedAt);
    storageStats.worldListLastSyncReadMs = elapsed;
    storageStats.worldListLargestSyncReadMs = Math.max(storageStats.worldListLargestSyncReadMs, elapsed);
    storageStats.worldListLastAsyncWaitMs = 0;
    return elapsed;
  }
  const elapsed = recordAsyncDuration("worldListLastReadMs", "worldListLargestReadMs", startedAt);
  storageStats.worldListLastAsyncWaitMs = elapsed;
  storageStats.worldListLargestAsyncWaitMs = Math.max(storageStats.worldListLargestAsyncWaitMs, elapsed);
  storageStats.worldListLastSyncReadMs = 0;
  return elapsed;
}

function recordChunkLoadBatch(records, elapsedMs, source) {
  const recordCount = records.length;
  storageStats.chunkLoadLastReadMs = elapsedMs;
  storageStats.chunkLoadLargestReadMs = Math.max(storageStats.chunkLoadLargestReadMs, elapsedMs);
  storageStats.chunkLoadLastRecords = recordCount;
  storageStats.chunkLoadLargestBatchRecords = Math.max(
    storageStats.chunkLoadLargestBatchRecords,
    recordCount,
  );
  storageStats.chunkLoadRecords += recordCount;
  if (source === "indexed") storageStats.chunkLoadIndexedReads += 1;
  if (source === "local") storageStats.chunkLoadLocalReads += 1;
}

function hasIndexedDb() {
  return typeof indexedDB !== "undefined";
}

function hasLocalStorage() {
  return typeof localStorage !== "undefined";
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      ensureObjectStore(db, LEGACY_STORE_NAME);
      ensureObjectStore(db, METADATA_STORE_NAME);
      ensureObjectStore(db, PAYLOAD_STORE_NAME);
      ensureObjectStore(db, CHUNK_SECTION_STORE_NAME);
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open save database."));
    request.onblocked = () => reject(new Error("Save database upgrade was blocked by another tab."));
  });
}

function ensureObjectStore(db, name) {
  if (!db.objectStoreNames.contains(name)) {
    db.createObjectStore(name, { keyPath: "id" });
  }
}

async function withStores(storeNames, mode, callback) {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeNames, mode);
      const stores = {};
      let result;

      for (const storeName of storeNames) {
        stores[storeName] = transaction.objectStore(storeName);
      }

      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error("Save transaction failed."));
      transaction.onabort = () => reject(transaction.error || new Error("Save transaction aborted."));

      try {
        result = callback(stores);
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

function requestToPromise(request, fallback = null) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result ?? fallback);
    request.onerror = () => reject(request.error || new Error("Save request failed."));
  });
}

function requestDefaultOrFirst(store) {
  return Promise.all([
    requestToPromise(store.get(DEFAULT_WORLD_ID)),
    requestToPromise(store.getAll(), []),
  ]).then(([defaultRecord, records]) => defaultRecord || records[0] || null);
}

function requestByIdOrDefaultOrFirst(store, id = DEFAULT_WORLD_ID) {
  if (!id) return requestDefaultOrFirst(store);

  return Promise.all([
    requestToPromise(store.get(id)),
    requestToPromise(store.get(DEFAULT_WORLD_ID)),
    requestToPromise(store.getAll(), []),
  ]).then(([requestedRecord, defaultRecord, records]) => requestedRecord || defaultRecord || records[0] || null);
}

function resolveSaveSchemaVersion(parts) {
  const versions = [
    parts?.payload?.schemaVersion,
    parts?.metadata?.schemaVersion,
  ].filter((version) => Number.isInteger(version));

  if (versions.length === 0) return 0;

  const schemaVersion = Math.max(...versions);
  if (schemaVersion > CURRENT_SAVE_SCHEMA_VERSION) {
    throw new UnsupportedSaveSchemaError(schemaVersion);
  }
  return schemaVersion;
}

function readJson(key) {
  if (!hasLocalStorage()) return null;

  let raw = null;
  const startedAt = storageNowMs();
  try {
    raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    storageStats.localJsonParseCount += 1;
    storageStats.localJsonParseBytes += raw.length;
    recordSyncDuration("localJsonLastParseMs", "localJsonLargestParseMs", startedAt);
    return parsed;
  } catch {
    storageStats.localJsonParseFailures += 1;
    if (raw != null) {
      storageStats.localJsonParseBytes += String(raw).length;
    }
    recordSyncDuration("localJsonLastParseMs", "localJsonLargestParseMs", startedAt);
    return null;
  }
}

function writeJson(key, value) {
  const startedAt = storageNowMs();
  const raw = JSON.stringify(value);
  localStorage.setItem(key, raw);
  storageStats.localJsonStringifyCount += 1;
  storageStats.localJsonStringifyBytes += raw.length;
  recordSyncDuration("localJsonLastStringifyMs", "localJsonLargestStringifyMs", startedAt);
}

function removeLocalSaveKeys() {
  if (!hasLocalStorage()) return;

  for (const id of readLocalChunkSectionIndex()) {
    localStorage.removeItem(localChunkSectionStorageKey(id));
  }

  localStorage.removeItem(LEGACY_SAVE_KEY);
  localStorage.removeItem(METADATA_SAVE_KEY);
  localStorage.removeItem(PAYLOAD_SAVE_KEY);
  localStorage.removeItem(LOCAL_CHUNK_SECTION_INDEX_KEY);
  for (const id of readLocalWorldIndex()) {
    localStorage.removeItem(localWorldMetadataKey(id));
    localStorage.removeItem(localWorldPayloadKey(id));
  }
  localStorage.removeItem(LOCAL_WORLD_INDEX_KEY);
}

function currentTimestamp() {
  return new Date().toISOString();
}

function createWorldId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `${DEFAULT_WORLD_ID}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function localWorldMetadataKey(id) {
  return `${LOCAL_WORLD_METADATA_KEY_PREFIX}${id}`;
}

function localWorldPayloadKey(id) {
  return `${LOCAL_WORLD_PAYLOAD_KEY_PREFIX}${id}`;
}

function readLocalWorldIndex() {
  const index = readJson(LOCAL_WORLD_INDEX_KEY);
  if (!Array.isArray(index)) return [];

  return index.filter((id) => typeof id === "string" && id.length > 0);
}

function writeLocalWorldIndex(index) {
  writeJson(LOCAL_WORLD_INDEX_KEY, [...new Set(index)].sort());
}

function addLocalWorldId(id) {
  writeLocalWorldIndex([...readLocalWorldIndex(), id]);
}

function removeLocalWorldId(id) {
  writeLocalWorldIndex(readLocalWorldIndex().filter((candidate) => candidate !== id));
}

function normalizeMetadata(metadata, payload, now = currentTimestamp()) {
  const seed = metadata?.seed ?? payload?.world?.seed ?? (Date.now() & 0x7fffffff);
  return {
    id: metadata?.id || payload?.id || DEFAULT_WORLD_ID,
    name: metadata?.name || DEFAULT_WORLD_NAME,
    seed,
    createdAt: metadata?.createdAt || metadata?.updatedAt || now,
    updatedAt: metadata?.updatedAt || now,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    worldgenVersion: payload?.world?.worldgenVersion ?? metadata?.worldgenVersion ?? WORLDGEN_VERSION,
    worldgenSaveCompatibilityPolicy: payload?.world?.worldgenSaveCompatibilityPolicy ??
      metadata?.worldgenSaveCompatibilityPolicy ??
      WORLDGEN_SAVE_COMPATIBILITY_POLICY,
    terrainQuality: normalizeTerrainQuality(
      payload?.world?.terrainQuality ??
        payload?.world?.worldgenSettings?.terrainQuality ??
        metadata?.terrainQuality,
    ),
    gameMode: normalizeGameMode(metadata?.gameMode),
    difficulty: normalizeDifficulty(metadata?.difficulty),
    keepInventory: normalizeKeepInventory(metadata?.keepInventory),
  };
}

function normalizePayload(payload, metadata) {
  return {
    id: payload?.id || metadata.id,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    world: payload?.world || null,
    player: payload?.player || null,
    hotbar: Array.isArray(payload?.hotbar) ? [...payload.hotbar] : [],
    selectedSlot: Number.isInteger(payload?.selectedSlot) ? payload.selectedSlot : 0,
  };
}

function normalizeSaveParts(parts) {
  const metadata = normalizeMetadata(parts?.metadata, parts?.payload);
  const payload = normalizePayload(parts?.payload, metadata);
  return {
    metadata: {
      ...metadata,
      seed: payload.world?.seed ?? metadata.seed,
    },
    payload: {
      ...payload,
      id: metadata.id,
    },
  };
}

function migrateSaveParts(parts) {
  let next = parts;
  let schemaVersion = resolveSaveSchemaVersion(next);

  while (schemaVersion < CURRENT_SAVE_SCHEMA_VERSION) {
    const migration = SAVE_MIGRATIONS[schemaVersion];
    if (!migration) {
      throw new Error(`No save migration exists for schema ${schemaVersion}.`);
    }
    next = migration(next);
    schemaVersion = resolveSaveSchemaVersion(next);
  }

  return normalizeSaveParts(next);
}

export function migrateLegacySave(legacy, now = currentTimestamp()) {
  if (!legacy) return null;

  const id = legacy.id || DEFAULT_WORLD_ID;
  const updatedAt = legacy.savedAt || legacy.updatedAt || now;
  return normalizeSaveParts({
    metadata: {
      id,
      name: legacy.name || DEFAULT_WORLD_NAME,
      seed: legacy.world?.seed,
      createdAt: legacy.createdAt || updatedAt,
      updatedAt,
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      gameMode: normalizeGameMode(legacy.gameMode),
      difficulty: normalizeDifficulty(legacy.difficulty),
    },
    payload: {
      id,
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      world: legacy.world || null,
      player: legacy.player || null,
      hotbar: legacy.hotbar || [],
      selectedSlot: legacy.selectedSlot ?? 0,
    },
  });
}

export function combineSaveParts(parts) {
  if (!parts) return null;

  const { metadata, payload } = migrateSaveParts(parts);
  return {
    id: metadata.id,
    schemaVersion: payload.schemaVersion,
    metadata,
    world: payload.world,
    player: payload.player,
    hotbar: payload.hotbar,
    selectedSlot: payload.selectedSlot,
    savedAt: metadata.updatedAt,
    gameMode: metadata.gameMode,
    difficulty: metadata.difficulty,
    keepInventory: metadata.keepInventory,
  };
}

function chunkSectionRecordId(worldId, dimensionId, cx, cz, sy) {
  return `${worldId}:${dimensionId}:${cx},${cz},${sy}`;
}

function localChunkSectionStorageKey(id) {
  return `${LOCAL_CHUNK_SECTION_KEY_PREFIX}${id}`;
}

function readLocalChunkSectionIndex() {
  const index = readJson(LOCAL_CHUNK_SECTION_INDEX_KEY);
  if (!Array.isArray(index)) return [];

  return index.filter((id) => typeof id === "string" && id.length > 0);
}

function writeLocalChunkSectionIndex(index) {
  writeJson(LOCAL_CHUNK_SECTION_INDEX_KEY, [...new Set(index)].sort());
}

function normalizeChunkSectionRecordForStorage(
  record,
  worldId = DEFAULT_WORLD_ID,
  dimensionId = DEFAULT_DIMENSION_ID,
) {
  const cx = Number(record?.cx);
  const cz = Number(record?.cz);
  const sy = Number(record?.sy);
  if (
    !Number.isInteger(cx) ||
    !Number.isInteger(cz) ||
    !Number.isInteger(sy) ||
    sy < 0 ||
    sy >= CHUNK_SECTION_COUNT
  ) {
    return null;
  }

  const normalizedWorldId = record.worldId || worldId;
  const normalizedDimensionId = record.dimensionId || dimensionId;
  return {
    ...record,
    id: record.id || chunkSectionRecordId(normalizedWorldId, normalizedDimensionId, cx, cz, sy),
    worldId: normalizedWorldId,
    dimensionId: normalizedDimensionId,
    cx,
    cz,
    sy,
  };
}

function getPayloadChunkSections(parts) {
  return Array.isArray(parts?.payload?.world?.chunkSections)
    ? parts.payload.world.chunkSections
    : [];
}

function stripPayloadChunkSections(payload) {
  return {
    ...payload,
    world: payload?.world
      ? {
        ...payload.world,
        chunkSections: [],
      }
      : null,
  };
}

function stripChunkSectionsFromParts(parts) {
  if (!parts) return parts;

  return {
    metadata: parts.metadata,
    payload: stripPayloadChunkSections(parts.payload),
  };
}

function writeLocalChunkSectionRecords(records = [], worldId = DEFAULT_WORLD_ID) {
  if (!hasLocalStorage() || records.length === 0) return [];

  const index = new Set(readLocalChunkSectionIndex());
  const written = [];
  for (const record of records) {
    const normalized = normalizeChunkSectionRecordForStorage(record, worldId);
    if (!normalized) continue;

    writeJson(localChunkSectionStorageKey(normalized.id), normalized);
    index.add(normalized.id);
    written.push(normalized);
  }

  writeLocalChunkSectionIndex(index);
  return written;
}

function readLocalChunkSectionRecordsByIds(ids) {
  if (!hasLocalStorage()) return [];

  const records = [];
  for (const id of ids) {
    const record = readJson(localChunkSectionStorageKey(id));
    if (record) records.push(record);
  }
  return records;
}

function readAllLocalChunkSectionRecords(worldId = DEFAULT_WORLD_ID) {
  if (!hasLocalStorage()) return [];

  const records = [];
  for (const id of readLocalChunkSectionIndex()) {
    const record = readJson(localChunkSectionStorageKey(id));
    if (!record || (record.worldId && record.worldId !== worldId)) continue;

    const normalized = normalizeChunkSectionRecordForStorage(record, worldId);
    if (normalized) records.push(normalized);
  }
  return records;
}

function persistEmbeddedLocalChunkSections(parts) {
  const embeddedChunkSections = getPayloadChunkSections(parts);
  if (embeddedChunkSections.length > 0) {
    writeLocalChunkSectionRecords(
      embeddedChunkSections,
      parts.metadata?.id || parts.payload?.id || DEFAULT_WORLD_ID,
    );
  }

  return stripChunkSectionsFromParts(parts);
}

function combineChunkSectionRecords(...recordLists) {
  const recordsById = new Map();
  for (const records of recordLists) {
    for (const record of records || []) {
      const normalized = normalizeChunkSectionRecordForStorage(
        record,
        record?.worldId || DEFAULT_WORLD_ID,
      );
      if (normalized) recordsById.set(normalized.id, normalized);
    }
  }
  return [...recordsById.values()];
}

async function readStoredMetadata() {
  return readStoredMetadataById(DEFAULT_WORLD_ID);
}

async function readStoredMetadataById(worldId = DEFAULT_WORLD_ID) {
  const validateMetadata = (metadata) => {
    if (metadata) resolveSaveSchemaVersion({ metadata });
    return metadata;
  };

  if (!hasIndexedDb()) {
    const metadata = readJson(localWorldMetadataKey(worldId)) ||
      (worldId === DEFAULT_WORLD_ID ? readJson(METADATA_SAVE_KEY) : null);
    return validateMetadata(metadata);
  }

  try {
    const metadata = await withStores([METADATA_STORE_NAME], "readonly", (stores) => (
      requestToPromise(stores[METADATA_STORE_NAME].get(worldId))
    ));
    return validateMetadata(metadata);
  } catch (error) {
    if (error instanceof UnsupportedSaveSchemaError) throw error;

    const metadata = readJson(localWorldMetadataKey(worldId)) ||
      (worldId === DEFAULT_WORLD_ID ? readJson(METADATA_SAVE_KEY) : null);
    return validateMetadata(metadata);
  }
}

function buildSaveParts(
  { world, player, hotbar, selectedSlot, gameMode, difficulty, keepInventory = DEFAULT_KEEP_INVENTORY },
  existingMetadata = null,
  { includeChunkSections = false } = {},
) {
  const now = currentTimestamp();
  const id = existingMetadata?.id || DEFAULT_WORLD_ID;
  const worldData = world.serialize({
    includeChunkSections,
    worldId: id,
  });
  const metadata = normalizeMetadata({
    ...existingMetadata,
    id,
    seed: worldData.seed,
    createdAt: existingMetadata?.createdAt || now,
    updatedAt: now,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    gameMode: normalizeGameMode(gameMode ?? existingMetadata?.gameMode),
    difficulty: normalizeDifficulty(difficulty ?? existingMetadata?.difficulty),
    keepInventory: normalizeKeepInventory(keepInventory ?? existingMetadata?.keepInventory),
  }, { world: worldData }, now);

  const payload = normalizePayload({
    id,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    world: worldData,
    player: player.serialize(),
    hotbar,
    selectedSlot,
  }, metadata);

  return { metadata, payload };
}

async function writeIndexedSaveParts(parts, chunkSections = []) {
  const storedParts = stripChunkSectionsFromParts(parts);
  await withStores(
    [METADATA_STORE_NAME, PAYLOAD_STORE_NAME, CHUNK_SECTION_STORE_NAME],
    "readwrite",
    (stores) => {
      stores[METADATA_STORE_NAME].put(storedParts.metadata);
      stores[PAYLOAD_STORE_NAME].put(storedParts.payload);
      for (const record of chunkSections) {
        const normalized = normalizeChunkSectionRecordForStorage(record, storedParts.metadata.id);
        if (normalized) stores[CHUNK_SECTION_STORE_NAME].put(normalized);
      }
    },
  );
}

function writeLocalSaveParts(parts) {
  if (!hasLocalStorage()) throw new Error("No browser storage is available.");

  const storedParts = stripChunkSectionsFromParts(parts);
  writeJson(localWorldMetadataKey(storedParts.metadata.id), storedParts.metadata);
  writeJson(localWorldPayloadKey(storedParts.metadata.id), storedParts.payload);
  addLocalWorldId(storedParts.metadata.id);
  if (storedParts.metadata.id === DEFAULT_WORLD_ID) {
    writeJson(METADATA_SAVE_KEY, storedParts.metadata);
    writeJson(PAYLOAD_SAVE_KEY, storedParts.payload);
  }
}

async function readIndexedSaveParts() {
  return readIndexedSavePartsById(null);
}

async function readIndexedSavePartsById(worldId = DEFAULT_WORLD_ID) {
  const parts = await withStores(
    [METADATA_STORE_NAME, PAYLOAD_STORE_NAME],
    "readonly",
    async (stores) => {
      const [metadata, payloads] = await Promise.all([
        worldId == null
          ? requestDefaultOrFirst(stores[METADATA_STORE_NAME])
          : requestToPromise(stores[METADATA_STORE_NAME].get(worldId)),
        requestToPromise(stores[PAYLOAD_STORE_NAME].getAll(), []),
      ]);

      const payload = payloads.find((candidate) => candidate?.id === metadata?.id) ||
        (worldId == null ? payloads.find((candidate) => candidate?.id === DEFAULT_WORLD_ID) : null) ||
        (worldId == null ? payloads[0] : null) ||
        null;
      if (!metadata || !payload) return null;

      return {
        metadata,
        payload,
      };
    },
  );

  return parts ? migrateSaveParts(parts) : null;
}

export async function loadChunkSectionRecordsForChunk({
  worldId = DEFAULT_WORLD_ID,
  dimensionId = DEFAULT_DIMENSION_ID,
  cx,
  cz,
} = {}) {
  const chunkX = Number(cx);
  const chunkZ = Number(cz);
  if (!Number.isInteger(chunkX) || !Number.isInteger(chunkZ)) return [];

  const ids = [];
  for (let sy = 0; sy < CHUNK_SECTION_COUNT; sy += 1) {
    ids.push(chunkSectionRecordId(worldId, dimensionId, chunkX, chunkZ, sy));
  }

  storageStats.chunkLoadRequests += 1;
  storageStats.chunkLoadInFlight += 1;

  try {
    if (!hasIndexedDb()) {
      const startedAt = storageNowMs();
      recordChunkLoadReadStart(startedAt);
      const records = readLocalChunkSectionRecordsByIds(ids);
      recordChunkLoadBatch(records, recordChunkLoadSyncRead(startedAt), "local");
      return records;
    }

    const startedAt = storageNowMs();
    recordChunkLoadReadStart(startedAt);
    try {
      const records = await withStores([CHUNK_SECTION_STORE_NAME], "readonly", async (stores) => {
        const loadedRecords = await Promise.all(ids.map((id) => (
          requestToPromise(stores[CHUNK_SECTION_STORE_NAME].get(id))
        )));
        return loadedRecords.filter(Boolean);
      });
      recordChunkLoadBatch(records, recordChunkLoadAsyncRead(startedAt), "indexed");
      return records;
    } catch {
      storageStats.chunkLoadFallbacks += 1;
      const fallbackStartedAt = storageNowMs();
      recordChunkLoadReadStart(fallbackStartedAt);
      const records = readLocalChunkSectionRecordsByIds(ids);
      recordChunkLoadBatch(records, recordChunkLoadSyncRead(fallbackStartedAt), "local");
      return records;
    }
  } finally {
    storageStats.chunkLoadInFlight = Math.max(0, storageStats.chunkLoadInFlight - 1);
  }
}

async function readIndexedLegacySave() {
  return withStores([LEGACY_STORE_NAME], "readonly", (stores) => (
    requestToPromise(stores[LEGACY_STORE_NAME].get(DEFAULT_WORLD_ID))
  ));
}

async function deleteIndexedLegacySave() {
  await withStores([LEGACY_STORE_NAME], "readwrite", (stores) => {
    stores[LEGACY_STORE_NAME].delete(DEFAULT_WORLD_ID);
  });
}

function readLocalSaveParts() {
  return readLocalSavePartsById(null);
}

function readLocalSavePartsById(worldId = DEFAULT_WORLD_ID) {
  if (worldId == null) {
    const firstId = readLocalWorldIndex()[0] || DEFAULT_WORLD_ID;
    return readLocalSavePartsById(firstId) || migrateLegacySave(readJson(LEGACY_SAVE_KEY));
  }

  const metadata = readJson(localWorldMetadataKey(worldId)) ||
    (worldId === DEFAULT_WORLD_ID ? readJson(METADATA_SAVE_KEY) : null);
  const payload = metadata ? (readJson(localWorldPayloadKey(metadata.id)) || readJson(PAYLOAD_SAVE_KEY)) : null;
  if (metadata && payload) return migrateSaveParts({ metadata, payload });

  return worldId === DEFAULT_WORLD_ID ? migrateLegacySave(readJson(LEGACY_SAVE_KEY)) : null;
}

function readAllLocalSaveParts() {
  const parts = [];
  const seen = new Set();
  for (const id of readLocalWorldIndex()) {
    const part = readLocalSavePartsById(id);
    if (part && !seen.has(part.metadata.id)) {
      parts.push(part);
      seen.add(part.metadata.id);
    }
  }

  const metadata = readJson(METADATA_SAVE_KEY);
  const payload = readJson(PAYLOAD_SAVE_KEY);
  if (metadata && payload && !seen.has(metadata.id || DEFAULT_WORLD_ID)) {
    const part = migrateSaveParts({ metadata, payload });
    parts.push(part);
    seen.add(part.metadata.id);
  }

  const legacy = migrateLegacySave(readJson(LEGACY_SAVE_KEY));
  if (legacy && !seen.has(legacy.metadata.id)) parts.push(legacy);
  return parts;
}

function readAllLocalWorldMetadataRecords() {
  const records = [];
  const seen = new Set();
  for (const id of readLocalWorldIndex()) {
    const metadata = readJson(localWorldMetadataKey(id));
    if (!metadata || seen.has(metadata.id || id)) continue;

    records.push(metadata);
    seen.add(metadata.id || id);
  }

  const defaultMetadata = readJson(METADATA_SAVE_KEY);
  if (defaultMetadata && !seen.has(defaultMetadata.id || DEFAULT_WORLD_ID)) {
    records.push(defaultMetadata);
    seen.add(defaultMetadata.id || DEFAULT_WORLD_ID);
  }

  return records;
}

async function migrateLegacyIntoIndexedDb() {
  const indexedLegacy = await readIndexedLegacySave();
  const localLegacy = readJson(LEGACY_SAVE_KEY);
  const migrated = migrateLegacySave(indexedLegacy || localLegacy);
  if (!migrated) return null;

  await writeIndexedSaveParts(migrated);
  await deleteIndexedLegacySave();
  if (hasLocalStorage()) localStorage.removeItem(LEGACY_SAVE_KEY);
  return migrated;
}

export async function saveGame({
  world,
  player,
  hotbar,
  selectedSlot,
  gameMode,
  difficulty,
  keepInventory,
  worldId = DEFAULT_WORLD_ID,
  maxChunkSectionRecords = Infinity,
  maxChunkSectionBytes = Infinity,
  maxChunkSectionSerializationMs = Infinity,
  priorityPosition = null,
  priorityDirection = null,
  priorityContext = null,
  priorityChunkKeys = null,
}) {
  storageStats.saveRequests += 1;
  storageStats.saveLastAcknowledgedRecords = 0;
  const metadataReadStartedAt = storageNowMs();
  const metadataReadSync = !hasIndexedDb();
  const existingMetadata = await readStoredMetadataById(worldId);
  recordSaveMetadataRead(metadataReadStartedAt, { sync: metadataReadSync });
  const id = existingMetadata?.id || worldId || DEFAULT_WORLD_ID;
  const metadataForSave = existingMetadata ?? { id };
  const batchSize = normalizeChunkSectionSaveBatchSize(maxChunkSectionRecords);
  const batchByteSize = normalizeChunkSectionSaveBudget(maxChunkSectionBytes);
  const batchTimeMs = normalizeChunkSectionSaveBudget(maxChunkSectionSerializationMs);
  const chunkSerializeStartedAt = storageNowMs();
  const chunkSections = world.serializeDirtyChunkSectionRecords({
    worldId: id,
    maxRecords: batchSize,
    maxBytes: batchByteSize,
    maxMilliseconds: batchTimeMs,
    priorityPosition,
    priorityDirection,
    priorityContext,
    priorityChunkKeys,
  });
  const saveStats = world.getSaveStats?.({ refresh: false }) ?? {};
  const chunkSerializeMs = recordSyncDuration(
    "saveLastChunkSerializeMs",
    "saveLargestChunkSerializeMs",
    chunkSerializeStartedAt,
  );
  const metadataSerializeStartedAt = storageNowMs();
  let parts;
  try {
    parts = buildSaveParts(
      { world, player, hotbar, selectedSlot, gameMode, difficulty, keepInventory },
      metadataForSave,
      { includeChunkSections: false },
    );
  } catch (error) {
    storageStats.saveFailedRecords += chunkSections.length;
    world.markChunkSectionRecordsSaveFailed?.(chunkSections);
    throw error;
  }
  const metadataSerializeMs = recordSyncDuration(
    "saveLastMetadataSerializeMs",
    "saveLargestMetadataSerializeMs",
    metadataSerializeStartedAt,
  );
  const serializationMs = chunkSerializeMs + metadataSerializeMs;
  storageStats.saveLastSerializationMs = serializationMs;
  storageStats.saveLargestSerializationMs = Math.max(
    storageStats.saveLargestSerializationMs,
    serializationMs,
  );
  storageStats.saveLastChunkRecords = chunkSections.length;
  storageStats.saveLargestBatchRecords = Math.max(
    storageStats.saveLargestBatchRecords,
    chunkSections.length,
  );
  storageStats.saveSerializedRecords += chunkSections.length;
  storageStats.saveLastSerializedBytes = Number(saveStats.serializedBytes ?? 0);
  storageStats.saveSerializedBytes += storageStats.saveLastSerializedBytes;
  storageStats.saveLargestSerializedBytes = Math.max(
    storageStats.saveLargestSerializedBytes,
    storageStats.saveLastSerializedBytes,
  );
  storageStats.saveLastBudget = Number.isFinite(batchSize) ? batchSize : 0;
  storageStats.saveLastByteBudget = Number.isFinite(batchByteSize) ? batchByteSize : 0;
  storageStats.saveLastTimeBudgetMs = Number.isFinite(batchTimeMs) ? batchTimeMs : 0;
  storageStats.saveLargestSerializationStepMs = Math.max(
    storageStats.saveLargestSerializationStepMs,
    Number(saveStats.largestSerializationStepMs ?? 0),
  );
  if (chunkSections.length > 0) storageStats.saveBatches += 1;

  if (!hasIndexedDb()) {
    const writeStartedAt = storageNowMs();
    storageStats.saveInFlightWrites += 1;
    try {
      writeLocalSaveParts(parts);
      writeLocalChunkSectionRecords(chunkSections, id);
      recordSaveSyncWrite(writeStartedAt);
      storageStats.localStorageWriteBatches += 1;
      storageStats.localStorageWriteRecords += chunkSections.length;
      storageStats.saveAcknowledgedRecords += chunkSections.length;
      storageStats.saveLastAcknowledgedRecords = chunkSections.length;
      world.markChunkSectionRecordsSaved(chunkSections);
      return parts.metadata.updatedAt;
    } catch (error) {
      storageStats.saveFailedRecords += chunkSections.length;
      world.markChunkSectionRecordsSaveFailed?.(chunkSections);
      throw error;
    } finally {
      storageStats.saveInFlightWrites = Math.max(0, storageStats.saveInFlightWrites - 1);
    }
  }

  storageStats.saveInFlightWrites += 1;
  try {
    const writeStartedAt = storageNowMs();
    await writeIndexedSaveParts(parts, chunkSections);
    recordSaveAsyncWrite(writeStartedAt);
    storageStats.indexedDbWriteBatches += 1;
    storageStats.indexedDbWriteRecords += chunkSections.length;
    storageStats.saveAcknowledgedRecords += chunkSections.length;
    storageStats.saveLastAcknowledgedRecords = chunkSections.length;
    world.markChunkSectionRecordsSaved(chunkSections);
    return parts.metadata.updatedAt;
  } catch {
    storageStats.indexedDbWriteFailures += 1;
    storageStats.writeFallbacks += 1;
    storageStats.saveWriteRetries += 1;
    storageStats.saveRetryRecords += chunkSections.length;
    world.recordChunkSectionSaveRetry?.(chunkSections);
    const writeStartedAt = storageNowMs();
    try {
      writeLocalSaveParts(parts);
      writeLocalChunkSectionRecords(chunkSections, id);
      recordSaveSyncWrite(writeStartedAt);
      storageStats.localStorageWriteBatches += 1;
      storageStats.localStorageWriteRecords += chunkSections.length;
      storageStats.saveAcknowledgedRecords += chunkSections.length;
      storageStats.saveLastAcknowledgedRecords = chunkSections.length;
      world.markChunkSectionRecordsSaved(chunkSections);
      return parts.metadata.updatedAt;
    } catch (error) {
      storageStats.saveFailedRecords += chunkSections.length;
      world.markChunkSectionRecordsSaveFailed?.(chunkSections, { countRetry: false });
      throw error;
    }
  } finally {
    storageStats.saveInFlightWrites = Math.max(0, storageStats.saveInFlightWrites - 1);
  }
}

function normalizeChunkSectionSaveBatchSize(value) {
  if (value == null) return Infinity;
  if (!Number.isFinite(value)) return Infinity;
  return Math.max(1, Math.floor(value || CHUNK_SECTION_SAVES_PER_BATCH));
}

function normalizeChunkSectionSaveBudget(value) {
  if (value == null) return Infinity;
  if (!Number.isFinite(value)) return Infinity;
  return Math.max(0, Number(value));
}

export async function loadGame() {
  return loadGameById(null);
}

export async function loadGameById(worldId = DEFAULT_WORLD_ID) {
  if (!hasIndexedDb()) {
    const localParts = readLocalSavePartsById(worldId);
    if (!localParts) return null;
    const storedParts = persistEmbeddedLocalChunkSections(localParts);
    writeLocalSaveParts(storedParts);
    if (hasLocalStorage()) localStorage.removeItem(LEGACY_SAVE_KEY);
    return combineSaveParts(storedParts);
  }

  try {
    const indexedParts = await readIndexedSavePartsById(worldId);
    if (indexedParts) {
      const embeddedChunkSections = getPayloadChunkSections(indexedParts);
      const storedParts = stripChunkSectionsFromParts(indexedParts);
      if (embeddedChunkSections.length > 0) {
        await writeIndexedSaveParts(storedParts, embeddedChunkSections);
      }
      return combineSaveParts(storedParts);
    }

    const migrated = await migrateLegacyIntoIndexedDb();
    if (migrated) return combineSaveParts(migrated);
  } catch (error) {
    if (error instanceof UnsupportedSaveSchemaError) throw error;

    const localParts = readLocalSavePartsById(worldId);
    if (!localParts) return null;

    const fallbackParts = persistEmbeddedLocalChunkSections(localParts);
    writeLocalSaveParts(fallbackParts);
    return combineSaveParts(fallbackParts);
  }

  const localParts = readLocalSavePartsById(worldId);
  if (!localParts) return null;
  const localWorldId = localParts.metadata?.id || localParts.payload?.id || DEFAULT_WORLD_ID;
  const localChunkSections = combineChunkSectionRecords(
    getPayloadChunkSections(localParts),
    readAllLocalChunkSectionRecords(localWorldId),
  );
  const storedParts = stripChunkSectionsFromParts(localParts);

  try {
    await writeIndexedSaveParts(
      storedParts,
      localChunkSections,
    );
  } catch {
    const fallbackParts = persistEmbeddedLocalChunkSections(localParts);
    writeLocalSaveParts(fallbackParts);
    return combineSaveParts(fallbackParts);
  }

  return combineSaveParts(storedParts);
}

function estimateJsonBytes(value) {
  if (value == null) return 0;
  try {
    return JSON.stringify(value).length;
  } catch {
    return 0;
  }
}

function metadataWithSizeEstimate(metadata, payload = null, chunkSections = []) {
  return {
    ...metadata,
    sizeEstimateBytes: estimateJsonBytes(metadata) +
      estimateJsonBytes(payload) +
      chunkSections.reduce((total, record) => total + estimateJsonBytes(record), 0),
  };
}

function recordWorldListStats(records, startedAt, { sync = false } = {}) {
  recordWorldListRead(startedAt, { sync });
  storageStats.worldListRecords = records.length;
  return records;
}

export async function listWorldMetadata() {
  storageStats.worldListRequests += 1;
  const startedAt = storageNowMs();

  if (!hasIndexedDb()) {
    const records = readAllLocalWorldMetadataRecords()
      .map((metadata) => {
        resolveSaveSchemaVersion({ metadata });
        return metadataWithSizeEstimate(
          normalizeMetadata(metadata, null, metadata.updatedAt),
        );
      })
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return recordWorldListStats(records, startedAt, { sync: true });
  }

  try {
    const records = await withStores(
      [METADATA_STORE_NAME],
      "readonly",
      async (stores) => {
        const metadataRecords = await requestToPromise(stores[METADATA_STORE_NAME].getAll(), []);
        return metadataRecords
          .map((metadata) => {
            resolveSaveSchemaVersion({ metadata });
            return metadataWithSizeEstimate(
              normalizeMetadata(metadata, null, metadata.updatedAt),
            );
          })
          .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      },
    );
    return recordWorldListStats(records, startedAt);
  } catch (error) {
    if (error instanceof UnsupportedSaveSchemaError) throw error;
    const records = readAllLocalWorldMetadataRecords()
      .map((metadata) => {
        resolveSaveSchemaVersion({ metadata });
        return metadataWithSizeEstimate(
          normalizeMetadata(metadata, null, metadata.updatedAt),
        );
      })
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return recordWorldListStats(records, startedAt, { sync: true });
  }
}

export async function createWorld(metadataOptions = {}) {
  const metadata = createNewWorldMetadata(metadataOptions);
  const payload = normalizePayload({
    id: metadata.id,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    world: {
      seed: metadata.seed,
      worldgenVersion: WORLDGEN_VERSION,
      worldgenSaveCompatibilityPolicy: WORLDGEN_SAVE_COMPATIBILITY_POLICY,
      terrainQuality: metadata.terrainQuality,
      worldgenSettings: { terrainQuality: metadata.terrainQuality },
      chunkSections: [],
    },
    player: null,
    hotbar: [],
    selectedSlot: 0,
  }, metadata);
  const parts = { metadata, payload };

  if (!hasIndexedDb()) {
    writeLocalSaveParts(parts);
    return metadata;
  }

  try {
    await writeIndexedSaveParts(parts);
  } catch {
    writeLocalSaveParts(parts);
  }
  return metadata;
}

export async function renameWorld(worldId, name) {
  const trimmedName = String(name ?? "").trim();
  if (!worldId || !trimmedName) return null;
  const parts = hasIndexedDb()
    ? await readIndexedSavePartsById(worldId).catch(() => null)
    : readLocalSavePartsById(worldId);
  if (!parts) return null;

  const metadata = normalizeMetadata({
    ...parts.metadata,
    name: trimmedName,
    updatedAt: currentTimestamp(),
  }, parts.payload);
  const renamedParts = { metadata, payload: parts.payload };

  if (!hasIndexedDb()) {
    writeLocalSaveParts(renamedParts);
    return metadata;
  }

  try {
    await writeIndexedSaveParts(renamedParts);
  } catch {
    writeLocalSaveParts(renamedParts);
  }
  return metadata;
}

function deleteLocalWorld(worldId) {
  if (!hasLocalStorage()) return;
  localStorage.removeItem(localWorldMetadataKey(worldId));
  localStorage.removeItem(localWorldPayloadKey(worldId));
  removeLocalWorldId(worldId);

  const nextChunkIndex = [];
  for (const id of readLocalChunkSectionIndex()) {
    const record = readJson(localChunkSectionStorageKey(id));
    if (record?.worldId === worldId || id.startsWith(`${worldId}:`)) {
      localStorage.removeItem(localChunkSectionStorageKey(id));
    } else {
      nextChunkIndex.push(id);
    }
  }
  writeLocalChunkSectionIndex(nextChunkIndex);

  if (worldId === DEFAULT_WORLD_ID) {
    localStorage.removeItem(METADATA_SAVE_KEY);
    localStorage.removeItem(PAYLOAD_SAVE_KEY);
  }
}

export async function deleteWorld(worldId) {
  if (!worldId) return false;
  deleteLocalWorld(worldId);
  if (!hasIndexedDb()) return true;

  await withStores(
    [METADATA_STORE_NAME, PAYLOAD_STORE_NAME, CHUNK_SECTION_STORE_NAME],
    "readwrite",
    (stores) => {
      stores[METADATA_STORE_NAME].delete(worldId);
      stores[PAYLOAD_STORE_NAME].delete(worldId);
      const request = stores[CHUNK_SECTION_STORE_NAME].getAll();
      request.onsuccess = () => {
        for (const record of request.result || []) {
          if (record?.worldId === worldId || record?.id?.startsWith(`${worldId}:`)) {
            stores[CHUNK_SECTION_STORE_NAME].delete(record.id);
          }
        }
      };
    },
  );
  return true;
}

export async function duplicateWorld(worldId) {
  if (!worldId) return null;
  const save = await loadGameById(worldId);
  if (!save) return null;

  const metadata = createNewWorldMetadata({
    name: `${save.metadata?.name || DEFAULT_WORLD_NAME} Copy`,
    seed: save.metadata?.seed ?? save.world?.seed,
    terrainQuality: save.metadata?.terrainQuality ?? save.world?.terrainQuality,
    gameMode: save.metadata?.gameMode,
    difficulty: save.metadata?.difficulty,
    keepInventory: save.metadata?.keepInventory,
  });
  const payload = normalizePayload({
    id: metadata.id,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    world: save.world ? {
      ...save.world,
      seed: metadata.seed,
      terrainQuality: metadata.terrainQuality,
      worldgenSettings: { ...(save.world.worldgenSettings || {}), terrainQuality: metadata.terrainQuality },
      chunkSections: [],
    } : null,
    player: save.player,
    hotbar: save.hotbar,
    selectedSlot: save.selectedSlot,
  }, metadata);
  const parts = { metadata, payload };
  const chunkSections = (hasIndexedDb()
    ? await loadAllChunkSectionRecordsForWorld(worldId)
    : readAllLocalChunkSectionRecords(worldId)
  ).map((record) => normalizeChunkSectionRecordForStorage({
    ...record,
    id: undefined,
    worldId: metadata.id,
  }, metadata.id)).filter(Boolean);

  if (!hasIndexedDb()) {
    writeLocalSaveParts(parts);
    writeLocalChunkSectionRecords(chunkSections, metadata.id);
    return metadata;
  }

  try {
    await writeIndexedSaveParts(parts, chunkSections);
  } catch {
    writeLocalSaveParts(parts);
    writeLocalChunkSectionRecords(chunkSections, metadata.id);
  }
  return metadata;
}

async function loadAllChunkSectionRecordsForWorld(worldId) {
  if (!hasIndexedDb()) return readAllLocalChunkSectionRecords(worldId);
  try {
    return await withStores([CHUNK_SECTION_STORE_NAME], "readonly", async (stores) => {
      const records = await requestToPromise(stores[CHUNK_SECTION_STORE_NAME].getAll(), []);
      return records.filter((record) => record?.worldId === worldId || record?.id?.startsWith(`${worldId}:`));
    });
  } catch {
    return readAllLocalChunkSectionRecords(worldId);
  }
}

export async function clearGame() {
  removeLocalSaveKeys();

  if (!hasIndexedDb()) return;

  await withStores(
    [LEGACY_STORE_NAME, METADATA_STORE_NAME, PAYLOAD_STORE_NAME, CHUNK_SECTION_STORE_NAME],
    "readwrite",
    (stores) => {
      stores[LEGACY_STORE_NAME].delete(DEFAULT_WORLD_ID);
      stores[METADATA_STORE_NAME].delete(DEFAULT_WORLD_ID);
      stores[PAYLOAD_STORE_NAME].delete(DEFAULT_WORLD_ID);
      stores[CHUNK_SECTION_STORE_NAME].clear();
    },
  );
}

export function createNewWorldMetadata({
  name = DEFAULT_WORLD_NAME,
  seed = (Date.now() & 0x7fffffff),
  gameMode = DEFAULT_GAME_MODE,
  difficulty = DEFAULT_DIFFICULTY,
  keepInventory = DEFAULT_KEEP_INVENTORY,
  terrainQuality = DEFAULT_TERRAIN_QUALITY,
} = {}) {
  const now = currentTimestamp();
  return {
    id: createWorldId(),
    name,
    seed,
    createdAt: now,
    updatedAt: now,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    worldgenVersion: WORLDGEN_VERSION,
    worldgenSaveCompatibilityPolicy: WORLDGEN_SAVE_COMPATIBILITY_POLICY,
    terrainQuality: normalizeTerrainQuality(terrainQuality),
    gameMode: normalizeGameMode(gameMode),
    difficulty: normalizeDifficulty(difficulty),
    keepInventory: normalizeKeepInventory(keepInventory),
  };
}
