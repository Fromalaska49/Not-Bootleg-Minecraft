import {
  CHUNK_SECTION_SIZE,
  CHUNK_SIZE,
  SEA_LEVEL,
  WORLD_HEIGHT,
} from "./config.js";
import { BLOCK_LIGHT_EMISSION, BlockId } from "../world/blocks.js";
import { ChunkLifecycleState, isChunkLifecycleAtLeast } from "../world/chunk.js";
import { hash2 } from "../world/noise.js";
import { World, WORLDGEN_VERSION } from "../world/world.js";

export const WORLDGEN_DETERMINISM_CHECK_VERSION = 2;

const RAVINE_CELL_SIZE = 128;
const RAVINE_SEARCH_RADIUS = 1;

export const WORLDGEN_DETERMINISM_FIXTURE = Object.freeze({
  seed: 1,
  chunks: freezeChunkCoords([
    [125, -32],
    [128, -34],
    [129, -34],
  ]),
  orders: Object.freeze([
    worldgenOrder("center-first", [
      [125, -32],
      [128, -34],
      [129, -34],
    ]),
    worldgenOrder("reverse", [
      [129, -34],
      [128, -34],
      [125, -32],
    ]),
  ]),
});

const ORE_BLOCK_IDS = new Set([
  BlockId.COAL_ORE,
  BlockId.IRON_ORE,
  BlockId.GOLD_ORE,
  BlockId.REDSTONE_ORE,
  BlockId.LAPIS_ORE,
  BlockId.DIAMOND_ORE,
  BlockId.EMERALD_ORE,
]);

const DECORATION_BLOCK_IDS = new Set([
  BlockId.OAK_LOG,
  BlockId.OAK_LEAVES,
  BlockId.BIRCH_LOG,
  BlockId.BIRCH_LEAVES,
  BlockId.SPRUCE_LOG,
  BlockId.SPRUCE_LEAVES,
  BlockId.JUNGLE_LOG,
  BlockId.JUNGLE_LEAVES,
  BlockId.ACACIA_LOG,
  BlockId.ACACIA_LEAVES,
  BlockId.DARK_OAK_LOG,
  BlockId.DARK_OAK_LEAVES,
  BlockId.TALL_GRASS,
  BlockId.FERN,
  BlockId.POPPY,
  BlockId.DANDELION,
  BlockId.RED_MUSHROOM,
  BlockId.BROWN_MUSHROOM,
  BlockId.CACTUS,
  BlockId.DEAD_BUSH,
  BlockId.LILY_PAD,
  BlockId.MELON,
  BlockId.PUMPKIN,
  BlockId.SNOW,
  BlockId.SUGAR_CANE,
  BlockId.COBBLESTONE,
  BlockId.MOSSY_COBBLESTONE,
  BlockId.CHEST,
  BlockId.MONSTER_SPAWNER,
]);

const STRUCTURE_BLOCK_IDS = new Set([
  BlockId.AIR,
  BlockId.CHEST,
  BlockId.COBBLESTONE,
  BlockId.MOSSY_COBBLESTONE,
  BlockId.MONSTER_SPAWNER,
]);

const CARVED_BLOCK_IDS = new Set([
  BlockId.AIR,
  BlockId.WATER,
  BlockId.LAVA,
]);

const SIGNATURE_CATEGORIES = Object.freeze([
  "biomes",
  "terrain",
  "surface",
  "caves",
  "ravines",
  "ores",
  "decorations",
  "structures",
  "structureCandidates",
  "lightSources",
  "boundaries",
]);

export function runWorldgenDeterminismCheck({
  seed = WORLDGEN_DETERMINISM_FIXTURE.seed,
  chunks = WORLDGEN_DETERMINISM_FIXTURE.chunks,
  orders = WORLDGEN_DETERMINISM_FIXTURE.orders,
} = {}) {
  const normalizedChunks = freezeChunkCoords(chunks.map(normalizeChunkCoord));
  const normalizedOrders = orders.map((order) => ({
    id: String(order.id || "order"),
    chunks: freezeChunkCoords(order.chunks.map(normalizeChunkCoord)),
  }));
  const repeatResults = normalizedChunks.map((coord) => compareRepeatedDirectGeneration(seed, coord));
  const baseline = captureWorldgenOrder({
    seed,
    chunks: normalizedChunks,
    order: normalizedOrders[0],
  });
  const orderResults = normalizedOrders.map((order) => {
    const capture = order.id === baseline.orderId
      ? baseline
      : captureWorldgenOrder({ seed, chunks: normalizedChunks, order });
    return compareOrderCapture(baseline, capture);
  });

  const passed = repeatResults.every((result) => result.passed) &&
    orderResults.every((result) => result.passed);

  return {
    version: WORLDGEN_DETERMINISM_CHECK_VERSION,
    worldgenVersion: WORLDGEN_VERSION,
    seed,
    chunks: normalizedChunks,
    orders: normalizedOrders.map((order) => ({
      id: order.id,
      chunks: order.chunks,
    })),
    passed,
    repeatResults,
    orderResults,
    baseline: {
      orderId: baseline.orderId,
      generated: baseline.generated,
      decorated: baseline.decorated,
    },
  };
}

export function formatWorldgenDeterminismReport(result) {
  const lines = [
    `Worldgen determinism check v${result.version}`,
    `Worldgen version: ${result.worldgenVersion}`,
    `Seed: ${result.seed}`,
    `Chunks: ${result.chunks.map(formatCoord).join(" ")}`,
    `Orders: ${result.orders.map((order) => order.id).join(", ")}`,
    `${result.passed ? "PASS" : "FAIL"} deterministic world generation`,
    "Hash changes are deliberate only when paired with a worldgen version change.",
    "",
    "Repeat checks:",
  ];

  for (const repeat of result.repeatResults) {
    lines.push(`${repeat.passed ? "PASS" : "FAIL"} ${formatCoord(repeat.coord)} direct repeated generation`);
    for (const mismatch of repeat.mismatches) {
      lines.push(formatMismatchLine(`  ${mismatch.phase}.${mismatch.category}`, mismatch));
    }
  }

  lines.push("", "Load-order checks:");
  for (const order of result.orderResults) {
    lines.push(`${order.passed ? "PASS" : "FAIL"} ${order.orderId}`);
    for (const mismatch of order.mismatches) {
      lines.push(formatMismatchLine(`  ${mismatch.phase} ${mismatch.chunk}.${mismatch.category}`, mismatch));
    }
  }

  appendBaselineHashes(lines, "generated", result.baseline.orderId, result.baseline.generated);
  appendBaselineHashes(lines, "decorated", result.baseline.orderId, result.baseline.decorated);

  return lines.join("\n");
}

function compareRepeatedDirectGeneration(seed, coord) {
  const firstGenerated = directChunkSignature(seed, coord, { decorate: false });
  const secondGenerated = directChunkSignature(seed, coord, { decorate: false });
  const firstDecorated = directChunkSignature(seed, coord, { decorate: true });
  const secondDecorated = directChunkSignature(seed, coord, { decorate: true });
  const mismatches = [
    ...compareChunkSignatures(firstGenerated, secondGenerated, {
      phase: "generated",
      chunk: formatCoord(coord),
    }),
    ...compareChunkSignatures(firstDecorated, secondDecorated, {
      phase: "decorated",
      chunk: formatCoord(coord),
    }),
  ];

  return {
    coord,
    passed: mismatches.length === 0,
    generated: firstGenerated,
    decorated: firstDecorated,
    mismatches,
  };
}

function directChunkSignature(seed, coord, { decorate }) {
  const world = new World(seed);
  const chunk = world.generateChunk(coord.cx, coord.cz, { decorate });
  return createChunkSignature(world, chunk);
}

function captureWorldgenOrder({ seed, chunks, order }) {
  const world = new World(seed);

  for (let index = 0; index < order.chunks.length; index += 1) {
    const { cx, cz } = order.chunks[index];
    world.requestChunk(cx, cz, index);
    world.processGenerationQueue(1);
  }

  const generated = snapshotChunkSet(world, chunks);
  world.processDecorationQueue(Infinity);
  const decorated = snapshotChunkSet(world, chunks);

  return {
    orderId: order.id,
    generated,
    decorated,
  };
}

function compareOrderCapture(baseline, capture) {
  const mismatches = [
    ...compareSnapshotMaps(baseline.generated, capture.generated, "generated"),
    ...compareSnapshotMaps(baseline.decorated, capture.decorated, "decorated"),
  ];

  return {
    orderId: capture.orderId,
    passed: mismatches.length === 0,
    mismatches,
  };
}

function snapshotChunkSet(world, chunks) {
  return Object.fromEntries(chunks.map((coord) => {
    const chunk = world.getChunk(coord.cx, coord.cz);
    return [formatCoord(coord), chunk ? createChunkSignature(world, chunk) : missingChunkSignature()];
  }));
}

function createChunkSignature(world, chunk) {
  const signatures = {
    biomes: createHashAccumulator(),
    terrain: createHashAccumulator(),
    surface: createHashAccumulator(),
    caves: createHashAccumulator(),
    ravines: createHashAccumulator(),
    ores: createHashAccumulator(),
    decorations: createHashAccumulator(),
    structures: createHashAccumulator(),
    structureCandidates: createHashAccumulator(),
    lightSources: createHashAccumulator(),
    boundaries: createHashAccumulator(),
  };
  const columnHeights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
  const includeGeneratedStructureBlocks = isChunkLifecycleAtLeast(chunk, ChunkLifecycleState.DECORATED);
  const structureBounds = includeGeneratedStructureBlocks
    ? structureCandidateBounds(world, chunk)
    : [];

  for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
    for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
      const x = chunk.cx * CHUNK_SIZE + lx;
      const z = chunk.cz * CHUNK_SIZE + lz;
      const biomeId = chunk.getBiomeLocal(lx, lz);
      const height = world.heightAt(x, z);
      const topY = Math.min(WORLD_HEIGHT - 1, Math.max(height, SEA_LEVEL));
      const topId = highestColumnBlock(chunk, lx, lz, topY);
      columnHeights[lz * CHUNK_SIZE + lx] = height;
      hashEvent(signatures.biomes, lx, lz, biomeId);
      hashEvent(signatures.surface, lx, lz, topY, topId, biomeId);
    }
  }

  chunk.forEachAllocatedSection((section, sy) => {
    hashInt(signatures.terrain, sy);
    const baseY = sy * CHUNK_SECTION_SIZE;
    for (let index = 0; index < section.blocks.length; index += 1) {
      const id = section.blocks[index];
      const metadata = section.metadata[index];
      const lx = index % CHUNK_SIZE;
      const lz = Math.floor(index / CHUNK_SIZE) % CHUNK_SIZE;
      const ly = Math.floor(index / (CHUNK_SIZE * CHUNK_SIZE));
      const y = baseY + ly;
      const x = chunk.cx * CHUNK_SIZE + lx;
      const z = chunk.cz * CHUNK_SIZE + lz;
      const height = columnHeights[lz * CHUNK_SIZE + lx];

      hashEvent(signatures.terrain, id, metadata);
      if (y <= height && CARVED_BLOCK_IDS.has(id)) {
        hashEvent(signatures.caves, lx, y, lz, id, metadata);
      }
      if (ORE_BLOCK_IDS.has(id)) hashEvent(signatures.ores, lx, y, lz, id, metadata);
      if (DECORATION_BLOCK_IDS.has(id)) hashEvent(signatures.decorations, lx, y, lz, id, metadata);
      if (
        includeGeneratedStructureBlocks &&
        STRUCTURE_BLOCK_IDS.has(id) &&
        blockBelongsToGeneratedStructure(structureBounds, x, y, z)
      ) {
        hashEvent(signatures.structures, lx, y, lz, id, metadata);
      }
      const emission = BLOCK_LIGHT_EMISSION[id] ?? 0;
      if (emission > 0) hashEvent(signatures.lightSources, lx, y, lz, id, metadata, emission);
      if (lx === 0 || lx === CHUNK_SIZE - 1 || lz === 0 || lz === CHUNK_SIZE - 1) {
        hashEvent(signatures.boundaries, lx, y, lz, id, metadata);
      }
    }
  });

  hashStructureCandidates(signatures.structureCandidates, world, chunk);
  hashRavineCandidates(signatures.ravines, world.seed, chunk);
  hashGenerationArtifacts(signatures, chunk.generationArtifacts);
  hashBlockEntities(signatures.structures, chunk);

  const stageHashes = Object.fromEntries(SIGNATURE_CATEGORIES.map((category) => [
    category,
    finalizeHash(signatures[category]),
  ]));
  const chunkHash = hashStageHashes(stageHashes);

  return {
    chunkHash,
    stageHashes,
    ...stageHashes,
  };
}

function highestColumnBlock(chunk, lx, lz, startY) {
  for (let y = startY; y >= 0; y -= 1) {
    const id = chunk.getLocal(lx, y, lz);
    if (id !== BlockId.AIR) return id;
  }
  return BlockId.AIR;
}

function compareSnapshotMaps(expected, actual, phase) {
  const mismatches = [];
  for (const [chunk, expectedSignature] of Object.entries(expected)) {
    mismatches.push(...compareChunkSignatures(expectedSignature, actual[chunk], { phase, chunk }));
  }
  return mismatches;
}

function compareChunkSignatures(expected, actual, { phase, chunk }) {
  const mismatches = [];
  for (const category of SIGNATURE_CATEGORIES) {
    const expectedValue = signatureValue(stageSignature(expected, category));
    const actualValue = signatureValue(stageSignature(actual, category));
    if (expectedValue !== actualValue) {
      mismatches.push({
        phase,
        chunk,
        category,
        expected: expectedValue,
        actual: actualValue,
        expectedChunkHash: signatureValue(expected?.chunkHash),
        actualChunkHash: signatureValue(actual?.chunkHash),
      });
    }
  }
  return mismatches;
}

function missingChunkSignature() {
  const stageHashes = Object.fromEntries(SIGNATURE_CATEGORIES.map((category) => [
    category,
    { hash: "missing", count: 0 },
  ]));
  return {
    chunkHash: { hash: "missing", count: 0 },
    stageHashes,
    ...stageHashes,
  };
}

function stageSignature(signature, category) {
  return signature?.stageHashes?.[category] ?? signature?.[category] ?? null;
}

function appendBaselineHashes(lines, phase, orderId, snapshots) {
  lines.push("", `Baseline ${phase} hashes (${orderId}):`);
  for (const [chunkKey, signature] of Object.entries(snapshots)) {
    lines.push(`  ${chunkKey}: chunk=${signatureValue(signature.chunkHash)} stages ${SIGNATURE_CATEGORIES.map((category) => (
      `${category}=${signatureValue(stageSignature(signature, category))}`
    )).join(" ")}`);
  }
}

function formatMismatchLine(prefix, mismatch) {
  return `${prefix}: ${mismatch.expected} != ${mismatch.actual} ` +
    `(chunk ${mismatch.expectedChunkHash} != ${mismatch.actualChunkHash})`;
}

function hashStageHashes(stageHashes) {
  const accumulator = createHashAccumulator();
  for (const category of SIGNATURE_CATEGORIES) {
    hashString(accumulator, category);
    const signature = stageHashes[category];
    hashString(accumulator, signature?.hash ?? "missing");
    hashInt(accumulator, signature?.count ?? 0);
    accumulator.count += 1;
  }
  return finalizeHash(accumulator);
}

function hashStructureCandidates(accumulator, world, chunk) {
  const candidates = world.getGeneratedStructureCandidatesForChunk?.(chunk) ?? [];
  const sorted = [...candidates].sort(compareStructureCandidate);
  for (const candidate of sorted) {
    hashString(accumulator, candidate?.id ?? "");
    hashString(accumulator, candidate?.type ?? "");
    hashEvent(
      accumulator,
      candidate?.cellX,
      candidate?.cellZ,
      candidate?.centerX,
      candidate?.floorY,
      candidate?.centerZ,
      candidate?.bounds?.minX,
      candidate?.bounds?.minY,
      candidate?.bounds?.minZ,
      candidate?.bounds?.maxX,
      candidate?.bounds?.maxY,
      candidate?.bounds?.maxZ,
      candidate?.chests?.length ?? 0,
      candidate?.openings?.length ?? 0,
    );
  }
}

function hashRavineCandidates(accumulator, seed, chunk) {
  const minX = chunk.cx * CHUNK_SIZE;
  const maxX = minX + CHUNK_SIZE - 1;
  const minZ = chunk.cz * CHUNK_SIZE;
  const maxZ = minZ + CHUNK_SIZE - 1;
  const startCellX = floorDiv(minX, RAVINE_CELL_SIZE) - RAVINE_SEARCH_RADIUS;
  const endCellX = floorDiv(maxX, RAVINE_CELL_SIZE) + RAVINE_SEARCH_RADIUS;
  const startCellZ = floorDiv(minZ, RAVINE_CELL_SIZE) - RAVINE_SEARCH_RADIUS;
  const endCellZ = floorDiv(maxZ, RAVINE_CELL_SIZE) + RAVINE_SEARCH_RADIUS;

  for (let rz = startCellZ; rz <= endCellZ; rz += 1) {
    for (let rx = startCellX; rx <= endCellX; rx += 1) {
      if (hash2(rx, rz, seed + 4101) > 0.075) continue;
      const centerX = rx * RAVINE_CELL_SIZE + 16 + hash2(rx, rz, seed + 4111) * (RAVINE_CELL_SIZE - 32);
      const centerZ = rz * RAVINE_CELL_SIZE + 16 + hash2(rx, rz, seed + 4121) * (RAVINE_CELL_SIZE - 32);
      const angle = hash2(rx, rz, seed + 4131) * Math.PI * 2;
      const length = 88 + hash2(rx, rz, seed + 4141) * 104;
      const centerY = 24 + hash2(rx, rz, seed + 4151) * 36;
      const width = 4 + hash2(rx, rz, seed + 4161) * 5;
      const verticalRadius = 12 + hash2(rx, rz, seed + 4171) * 14;
      hashEvent(
        accumulator,
        rx,
        rz,
        scaledHashValue(centerX),
        scaledHashValue(centerY),
        scaledHashValue(centerZ),
        scaledHashValue(angle),
        scaledHashValue(length),
        scaledHashValue(width),
        scaledHashValue(verticalRadius),
      );
    }
  }
}

function hashGenerationArtifacts(signatures, artifacts) {
  if (!artifacts) return;

  hashStableValue(signatures.terrain, artifacts.worldgenSettings ?? null);
  hashTypedArray(signatures.biomes, "artifact.biomeMap", artifacts.biomeMap);
  hashTypedArray(signatures.terrain, "artifact.preliminaryHeightmap", artifacts.preliminaryHeightmap);
  hashTypedArray(signatures.surface, "artifact.finalHeightmap", artifacts.finalHeightmap);
  hashTypedArray(signatures.surface, "artifact.surfaceMap", artifacts.surfaceMap);
  hashTypedArray(signatures.caves, "artifact.caveMask", artifacts.caveMask);
  hashTypedArray(signatures.ravines, "artifact.ravineMask", artifacts.ravineMask);
  hashTypedArray(signatures.ores, "artifact.oreCandidates", artifacts.oreCandidates);
  hashTypedArray(signatures.decorations, "artifact.decorationCandidates", artifacts.decorationCandidates);
  hashTypedArray(signatures.structureCandidates, "artifact.structureCandidates", artifacts.structureCandidates);
  hashTypedArray(signatures.lightSources, "artifact.lightSourceCandidates", artifacts.lightSourceCandidates);
}

function hashTypedArray(accumulator, label, value) {
  if (!ArrayBuffer.isView(value)) return;

  hashString(accumulator, label);
  hashString(accumulator, value.constructor?.name ?? "TypedArray");
  hashInt(accumulator, value.length);
  for (let index = 0; index < value.length; index += 1) {
    hashInt(accumulator, value[index]);
  }
  accumulator.count += value.length;
}

function hashBlockEntities(accumulator, chunk) {
  const entities = [];
  chunk.forEachBlockEntity((entity, lx, y, lz) => {
    entities.push({ entity, lx, y, lz });
  });
  entities.sort((a, b) => a.y - b.y || a.lz - b.lz || a.lx - b.lx);
  for (const { entity, lx, y, lz } of entities) {
    hashInt(accumulator, lx);
    hashInt(accumulator, y);
    hashInt(accumulator, lz);
    hashString(accumulator, entity?.type ?? "");
    hashStableValue(accumulator, entity?.data ?? null);
    accumulator.count += 1;
  }
}

function scaledHashValue(value, scale = 1024) {
  return Math.round((Number(value) || 0) * scale);
}

function floorDiv(value, divisor) {
  return Math.floor(value / divisor);
}

function structureCandidateBounds(world, chunk) {
  return (world.getGeneratedStructureCandidatesForChunk?.(chunk) ?? [])
    .map((candidate) => candidate?.bounds)
    .filter(Boolean);
}

function blockBelongsToGeneratedStructure(boundsList, x, y, z) {
  for (const bounds of boundsList) {
    if (
      x >= bounds.minX &&
      x <= bounds.maxX &&
      y >= bounds.minY &&
      y <= bounds.maxY &&
      z >= bounds.minZ &&
      z <= bounds.maxZ
    ) {
      return true;
    }
  }
  return false;
}

function compareStructureCandidate(a, b) {
  return String(a?.id ?? "").localeCompare(String(b?.id ?? "")) ||
    String(a?.type ?? "").localeCompare(String(b?.type ?? "")) ||
    (a?.bounds?.minY ?? 0) - (b?.bounds?.minY ?? 0) ||
    (a?.bounds?.minX ?? 0) - (b?.bounds?.minX ?? 0) ||
    (a?.bounds?.minZ ?? 0) - (b?.bounds?.minZ ?? 0);
}

function hashStableValue(accumulator, value) {
  if (value == null) {
    hashString(accumulator, "null");
    return;
  }
  if (Array.isArray(value)) {
    hashString(accumulator, "array");
    hashInt(accumulator, value.length);
    for (const entry of value) hashStableValue(accumulator, entry);
    return;
  }
  if (typeof value === "object") {
    hashString(accumulator, "object");
    const keys = Object.keys(value).sort();
    hashInt(accumulator, keys.length);
    for (const key of keys) {
      hashString(accumulator, key);
      hashStableValue(accumulator, value[key]);
    }
    return;
  }
  if (typeof value === "number") {
    hashString(accumulator, "number");
    hashInt(accumulator, value);
    return;
  }
  if (typeof value === "boolean") {
    hashString(accumulator, value ? "true" : "false");
    return;
  }
  hashString(accumulator, String(value));
}

function hashString(accumulator, value) {
  const text = String(value);
  hashInt(accumulator, text.length);
  for (let index = 0; index < text.length; index += 1) {
    hashByte(accumulator, text.charCodeAt(index));
  }
}

function signatureValue(signature) {
  if (!signature) return "missing";
  return `${signature.hash}/${signature.count}`;
}

function createHashAccumulator() {
  return {
    hash: 0x811c9dc5,
    count: 0,
  };
}

function hashEvent(accumulator, ...values) {
  for (const value of values) hashInt(accumulator, value);
  accumulator.count += 1;
}

function hashInt(accumulator, value) {
  const normalized = Number.isFinite(value) ? value >>> 0 : 0;
  hashByte(accumulator, normalized & 0xff);
  hashByte(accumulator, (normalized >>> 8) & 0xff);
  hashByte(accumulator, (normalized >>> 16) & 0xff);
  hashByte(accumulator, (normalized >>> 24) & 0xff);
}

function hashByte(accumulator, value) {
  accumulator.hash ^= value & 0xff;
  accumulator.hash = Math.imul(accumulator.hash, 0x01000193) >>> 0;
}

function finalizeHash(accumulator) {
  return {
    hash: accumulator.hash.toString(16).padStart(8, "0"),
    count: accumulator.count,
  };
}

function worldgenOrder(id, chunks) {
  return Object.freeze({
    id,
    chunks: freezeChunkCoords(chunks),
  });
}

function freezeChunkCoords(chunks) {
  return Object.freeze(chunks.map(([cx, cz]) => Object.freeze({ cx, cz })));
}

function normalizeChunkCoord(coord) {
  if (Array.isArray(coord)) return [coord[0], coord[1]];
  return [coord.cx, coord.cz];
}

function formatCoord({ cx, cz }) {
  return `${cx},${cz}`;
}
